import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, View } from '@/modules/app-kit/rn';
import { CheckCircle2, Clock, FileText, MapPin, Minus, PartyPopper, Pencil, Phone, Plus, Search, ShieldCheck, X, XCircle } from 'lucide-react';
import T from '../components/T';
import { AppBar, BottomBar, Button, Chip, Field, InfoRow, RadioDot, SearchBox, Section, StatusBadge, Timeline } from '../components/ui';
import BannerCarousel from '../components/BannerCarousel';
import { colors, radius, service } from '../theme';
import { bloodBanks, bloodComponents, bloodGroups, hospitals } from '../data/catalog';
import { newId, useStore } from '../store/AppStore';
import { BLOOD_BADGE, bloodApi, type BloodRequest } from '../api/phase9';
import { ApiError } from '../api/client';
import { API_URL } from '../api/config';
import { mapsApi, newSessionToken, type LatLng, type Suggestion } from '../api/maps';
import { currentLocation } from '../api/ambulance';

const S = service.blood;
const gl = (g: string) => g.replace('-', '−');

/*
 * Blood flow (web): Select blood bank → Select blood group → Check availability
 * → Raise request → Blood bank response → Confirmation. Banks answer from the
 * Blood Bank panel (/blood-bank), so stock and the "taking requests" switch are
 * read live from the API at steps 1 and 3, not from the cached catalogue.
 */

export type LiveBank = {
  id: string;
  name: string;
  area: string;
  city: string;
  address: string;
  phone: string;
  hours: string;
  /** Which groups the bank holds at all. Never the unit counts: see the API. */
  groups: string[];
  /** Answered by the server when the group and units are known. */
  hasGroup?: boolean;
  canSupply?: boolean;
  accepting: boolean;
  components: string[];
  distance?: string;
};

const fromCache = (): LiveBank[] =>
  bloodBanks.map((b: any) => ({
    id: b.id, name: b.name, area: b.area, city: '', address: '', phone: '', hours: b.open,
    groups: (b.groups || []) as string[],
    accepting: true, components: [], distance: b.distance,
  }));

/**
 * Live bank list. Passing the request (group + units) lets the server answer
 * `canSupply` per bank, so the app never receives the unit counts.
 * Falls back to the cached catalogue when offline.
 */
async function fetchBanks(ask?: { group: string; units: number }): Promise<{ banks: LiveBank[]; live: boolean }> {
  try {
    const q = ask ? `?group=${encodeURIComponent(ask.group)}&units=${ask.units}` : '';
    const res = await fetch(`${API_URL}/public/catalog/blood-banks${q}`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const json = await res.json();
    if (!res.ok || !Array.isArray(json.data)) throw new Error('bad response');
    const known = new Map(bloodBanks.map((b: any) => [b.id, b]));
    return {
      live: true,
      banks: json.data.map((x: any) => ({
        id: x.id,
        name: x.name,
        area: x.area || x.city || '',
        city: x.city || '',
        address: x.address || '',
        phone: x.phone || '',
        hours: x.hours || 'Open 24 hours',
        groups: x.groups || [],
        hasGroup: x.hasGroup,
        canSupply: x.canSupply,
        accepting: x.accepting !== false,
        components: x.components || [],
        distance: (known.get(x.id) as any)?.distance,
      })),
    };
  } catch {
    return { banks: fromCache(), live: false };
  }
}

const FLOW = ['Bank', 'Group', 'Availability', 'Request', 'Response', 'Confirmed'];

/** The six-step progress strip shown on every blood screen. */
export function FlowSteps({ current }: { current: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }} accessibilityLabel={`Step ${current + 1} of ${FLOW.length}: ${FLOW[current]}`}>
      {FLOW.map((label, i) => (
        <View key={label} style={{ flex: 1, gap: 5 }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= current ? S.fg : colors.lineStrong }} />
          <T size={9.5} w={i === current ? 'bold' : 'medium'} color={i === current ? S.text : colors.muted} center>{label}</T>
        </View>
      ))}
    </View>
  );
}

/**
 * Customers see whether a bank can meet the request, never how many units it
 * holds — the server does not send the counts at all, it answers the question.
 */
function stockLevel(bank: LiveBank) {
  if (bank.canSupply) return { t: 'Available', bg: colors.greenSoft, fg: colors.greenText };
  if (bank.hasGroup === false) return { t: 'Not available', bg: colors.redSoft, fg: colors.redText };
  return { t: 'Not enough units', bg: colors.redSoft, fg: colors.redText };
}

function BankHeader({ bank }: { bank: LiveBank }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: S.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ShieldCheck size={22} color={S.fg} />
      </View>
      <View style={{ flex: 1 }}>
        <T w="bold" size={15}>{bank.name}</T>
        <T size={12} color={colors.muted}>{[bank.area, bank.city].filter(Boolean).join(', ')} · {bank.hours}</T>
      </View>
    </View>
  );
}

/* ------------------------------------------------- Step 1 · Select blood bank */

export function BloodRequestScreen({ navigation }: any) {
  const [banks, setBanks] = useState<LiveBank[] | null>(null);
  const [live, setLive] = useState(true);
  const [q, setQ] = useState('');
  useEffect(() => {
    fetchBanks().then((r) => {
      setBanks(r.banks);
      setLive(r.live);
    });
  }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (banks || [])
      .filter((b) => !s || `${b.name} ${b.area} ${b.city}`.toLowerCase().includes(s))
      .sort((a, b) => Number(b.accepting) - Number(a.accepting));
  }, [banks, q]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Find blood" subtitle="Choose a blood bank near you" />
      <FlowSteps current={0} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
        <BannerCarousel placement="blood" navigation={navigation} style={{ marginHorizontal: -16 }} />
        <SearchBox placeholder="Search blood bank or area" value={q} onChangeText={setQ} />
        {!live ? <T size={12} color={colors.amberText}>You seem to be offline. We’ll check availability before you request.</T> : null}
        {!banks ? <ActivityIndicator color={S.fg} style={{ marginTop: 24 }} /> : null}
        {banks && !list.length ? (
          <View style={{ alignItems: 'center', padding: 24, gap: 6 }}>
            <Search size={24} color={colors.muted} />
            <T w="bold">No blood banks match “{q}”</T>
          </View>
        ) : null}
        {list.map((b) => {
          return (
            <Pressable key={b.id} onPress={() => navigation.navigate('BloodBanks', { bank: b })} accessibilityRole="button" accessibilityLabel={`Select ${b.name}`}
              style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 12, opacity: b.accepting ? 1 : 0.75 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T w="bold" size={15}>{b.name}</T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <MapPin size={13} color={colors.muted} />
                    <T size={12} color={colors.muted}>{[b.area, b.distance || b.city].filter(Boolean).join(' · ')}</T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Clock size={13} color={colors.muted} />
                    <T size={12} color={colors.muted}>{b.hours}</T>
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: b.accepting ? colors.greenSoft : colors.surface2 }}>
                    <T w="bold" size={11} color={b.accepting ? colors.greenText : colors.muted}>{b.accepting ? 'Taking requests' : 'Not taking requests'}</T>
                  </View>
                </View>
              </View>
            </Pressable>
          );
        })}
        <T size={12} color={colors.muted} center style={{ marginTop: 4 }}>Choose a bank, then your blood group. We check availability with the bank before you send a request.</T>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------- Step 2 · Select blood group */

function SelectGroup({ navigation, route }: any) {
  const { user } = useStore();
  const bank: LiveBank = route.params.bank;
  const components = bank.components?.length ? bloodComponents.filter((c) => bank.components.includes(c)) : bloodComponents;
  const [group, setGroup] = useState<string>(user?.bloodGroup && bloodGroups.includes(user.bloodGroup) ? user.bloodGroup : 'O+');
  const [component, setComponent] = useState(components[0] ?? bloodComponents[0]);
  const [units, setUnits] = useState(1);
  const [urgency, setUrgency] = useState<'Critical' | 'Urgent' | 'Planned'>('Urgent');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Select blood group" subtitle={bank.name} />
      <FlowSteps current={1} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <BankHeader bank={bank} />
        </Section>
        <Section title="Blood group needed">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {bloodGroups.map((g) => {
              const on = g === group;
              return (
                <Pressable key={g} onPress={() => setGroup(g)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={g}
                  style={{ width: '22.7%', height: 70, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: on ? S.fg : colors.white, borderWidth: on ? 0 : 1, borderColor: colors.lineStrong }}>
                  <T w="extrabold" size={20} color={on ? colors.white : S.text}>{gl(g)}</T>
                </Pressable>
              );
            })}
          </View>
        </Section>
        <Section title="Component">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {components.map((c) => (
              <Chip key={c} label={c} active={c === component} onPress={() => setComponent(c)} />
            ))}
          </View>
        </Section>
        <Section title="Units">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Pressable accessibilityLabel="Fewer units" onPress={() => setUnits((u) => Math.max(1, u - 1))} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
              <Minus size={18} color={colors.ink} />
            </Pressable>
            <T w="extrabold" size={24}>{units}</T>
            <Pressable accessibilityLabel="More units" onPress={() => setUnits((u) => Math.min(10, u + 1))} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
              <Plus size={18} color={colors.ink} />
            </Pressable>
            <T size={13} color={colors.muted}>unit{units > 1 ? 's' : ''} of {component.toLowerCase()}</T>
          </View>
        </Section>
        <Section title="How urgent is it?">
          {(['Critical', 'Urgent', 'Planned'] as const).map((u) => (
            <Pressable key={u} onPress={() => setUrgency(u)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <RadioDot on={urgency === u} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={14} color={u === 'Critical' ? colors.redText : colors.ink}>{u}</T>
                <T size={12} color={colors.muted}>{u === 'Critical' ? 'Needed within hours' : u === 'Urgent' ? 'Needed today' : 'Scheduled surgery or transfusion'}</T>
              </View>
            </Pressable>
          ))}
        </Section>
      </ScrollView>
      <BottomBar>
        <Button title="Check availability" style={{ flex: 1 }} onPress={() => navigation.navigate('BloodAvailability', { bank, group, component, units, urgency })} />
      </BottomBar>
    </View>
  );
}

/* ------------------------------------------------- Step 3 · Check availability */

function CheckAvailability({ navigation, route }: any) {
  const { group, component, units, urgency } = route.params;
  const [bank, setBank] = useState<LiveBank>(route.params.bank);
  const [others, setOthers] = useState<LiveBank[]>([]);
  const [checking, setChecking] = useState(true);

  const check = useCallback(() => {
    setChecking(true);
    // The server is asked the question directly, so no bank's unit counts are
    // sent to the app — and there is nothing to order the banks by but name.
    fetchBanks({ group, units }).then(({ banks }) => {
      const fresh = banks.find((b) => b.id === route.params.bank.id);
      if (fresh) setBank(fresh);
      setOthers(banks.filter((b) => b.id !== route.params.bank.id && b.canSupply).slice(0, 4));
      setChecking(false);
    });
  }, [route.params.bank.id, group, units]);
  useEffect(check, [check]);

  const ok = Boolean(bank.canSupply) && (!bank.components.length || bank.components.includes(component));
  const reason = !bank.accepting
    ? `${bank.name} isn’t taking new requests right now.`
    : bank.components.length && !bank.components.includes(component)
      ? `${bank.name} doesn’t supply ${component.toLowerCase()}.`
      : bank.hasGroup === false
        ? `${bank.name} doesn’t have ${gl(group)} available right now.`
        : `${bank.name} can’t supply ${units} unit${units > 1 ? 's' : ''} of ${gl(group)} right now. Try fewer units or another bank.`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Availability" subtitle={`${units} × ${gl(group)} · ${component}`} />
      <FlowSteps current={2} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          {checking ? (
            <View style={{ alignItems: 'center', paddingVertical: 28, gap: 12 }}>
              <ActivityIndicator color={S.fg} />
              <T w="semibold" color={colors.ink2}>Checking availability at {bank.name}…</T>
            </View>
          ) : (
            <View style={{ alignItems: 'center', paddingVertical: 14, gap: 8 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: ok ? colors.greenSoft : colors.redSoft, alignItems: 'center', justifyContent: 'center' }}>
                {ok ? <CheckCircle2 size={34} color={colors.green} /> : <XCircle size={34} color={colors.red} />}
              </View>
              <T w="extrabold" size={20} center>{ok ? 'Available' : 'Not available here'}</T>
              <T size={14} color={colors.ink2} center lh={20}>
                {ok ? `${gl(group)} is available at ${bank.name}. Send a request — the bank confirms and reserves your units.` : reason}
              </T>
            </View>
          )}
        </Section>
        <Section title="Blood bank">
          <BankHeader bank={bank} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
            <T size={13} color={colors.muted}>{units} × {gl(group)}</T>
            {(() => {
              const l = stockLevel(bank);
              return (
                <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: l.bg }}>
                  <T w="bold" size={12} color={l.fg}>{l.t}</T>
                </View>
              );
            })()}
          </View>
        </Section>
        {!checking && !ok && others.length ? (
          <Section title={`Other banks with ${gl(group)}`}>
            {others.map((b) => (
              <Pressable key={b.id} onPress={() => navigation.navigate('BloodAvailability', { ...route.params, bank: b })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={14}>{b.name}</T>
                  <T size={12} color={colors.muted}>{[b.area, b.distance].filter(Boolean).join(' · ')}</T>
                </View>
                <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: colors.greenSoft }}>
                  <T w="bold" size={12} color={colors.greenText}>Available</T>
                </View>
              </Pressable>
            ))}
          </Section>
        ) : null}
        {!checking && !ok && !others.length ? (
          <Section>
            <T size={13} color={colors.ink2} lh={19}>No other bank has enough {gl(group)} available right now. Call the bank — availability changes through the day — or try fewer units.</T>
          </Section>
        ) : null}
      </ScrollView>
      <BottomBar>
        {ok ? (
          <Button title="Raise request" style={{ flex: 1 }} disabled={checking} onPress={() => navigation.navigate('BloodRaise', { bank, group, component, units, urgency })} />
        ) : (
          <>
            {bank.phone ? <Button title="Call bank" variant="outline" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${bank.phone}`)} /> : null}
            <Button title={checking ? 'Checking…' : 'Check again'} variant="dark" style={{ flex: 1 }} disabled={checking} onPress={check} />
          </>
        )}
      </BottomBar>
    </View>
  );
}

/* ------------------------------------------------- Hospital picker */

type ChosenHospital = { name: string; area: string };

/** "Sector 10, Dwarka, New Delhi, Delhi, India" → "Sector 10, Dwarka". */
const shortArea = (secondary: string) => secondary.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 2).join(', ');
const km = (d?: number | null) => (d == null ? '' : d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`);

/**
 * Where the patient is admitted: type to search Google for hospitals near the
 * user's location (nearest first), pick one of the suggested hospitals, or use
 * the typed name when it isn't on Google.
 */
function HospitalPicker({ value, onChange }: { value: ChosenHospital | null; onChange: (h: ChosenHospital | null) => void }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const session = useRef(newSessionToken());
  // The user's position, asked for once, the first time they search (so nobody gets a location prompt just for opening the form).
  const where = useRef<Promise<LatLng | null> | null>(null);
  const near = () => (where.current ??= currentLocation().catch(() => null));

  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let live = true;
    const t = setTimeout(async () => {
      const loc = await near();
      mapsApi
        .autocomplete(q, session.current, loc ?? undefined, 'hospital')
        .then((r) => live && setHits(r))
        .catch(() => live && setHits([]))
        .finally(() => live && setSearching(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const choose = (h: ChosenHospital) => {
    onChange(h);
    setQuery('');
    session.current = newSessionToken();
  };

  if (value) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.green, backgroundColor: colors.greenSoft }}>
        <RadioDot on />
        <View style={{ flex: 1 }}>
          <T w="semibold" size={14}>{value.name}</T>
          {value.area ? <T size={12} color={colors.muted}>{value.area}</T> : null}
        </View>
        <Pressable onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel="Change hospital" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6 }}>
          <Pencil size={14} color={S.fg} />
          <T w="bold" size={12} color={S.fg}>Change</T>
        </Pressable>
      </View>
    );
  }

  const listed = (q ? hospitals.filter((h) => `${h.name} ${h.area}`.toLowerCase().includes(q.toLowerCase())) : hospitals).slice(0, 4);
  const row = (key: string, name: string, area: string, distance?: string) => (
    <Pressable key={key} onPress={() => choose({ name, area })} accessibilityRole="button" accessibilityLabel={`Choose ${name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <RadioDot on={false} />
      <View style={{ flex: 1 }}>
        <T w="semibold" size={14}>{name}</T>
        {area ? <T size={12} color={colors.muted}>{area}</T> : null}
      </View>
      {distance ? <T size={12} w="semibold" color={colors.muted}>{distance}</T> : null}
    </Pressable>
  );

  return (
    <View style={{ gap: 4 }}>
      <SearchBox
        placeholder="Search hospital name or area"
        value={query}
        onChangeText={setQuery}
        right={
          query ? (
            <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search" hitSlop={8} style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
              <X size={16} color={colors.muted} />
            </Pressable>
          ) : null
        }
      />
      {q.length >= 2 ? (
        <>
          {searching ? <ActivityIndicator color={S.fg} style={{ marginVertical: 10 }} /> : null}
          {hits.map((h) => row(h.placeId, h.main, shortArea(h.secondary), km(h.distanceKm)))}
          {!searching && !hits.length ? (
            <T size={12} color={colors.muted} style={{ paddingVertical: 8 }}>No hospitals found on the map for “{q}”.</T>
          ) : null}
          {!searching ? (
            <Pressable onPress={() => choose({ name: q, area: '' })} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
              <Plus size={18} color={S.fg} />
              <T w="semibold" size={14} color={S.fg} style={{ flex: 1 }}>Use “{q}” as the hospital name</T>
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          <T size={12} color={colors.muted} style={{ marginTop: 6 }}>Type to search hospitals near you, or choose one below.</T>
          {listed.map((h) => row(h.id, h.name, h.area))}
        </>
      )}
    </View>
  );
}

/* ------------------------------------------------- Step 4 · Raise request */

function RaiseRequest({ navigation, route }: any) {
  const { group, component, units, urgency } = route.params;
  const bank: LiveBank = route.params.bank;
  const { user, addBooking, notify } = useStore();
  const [patient, setPatient] = useState('');
  const [hospital, setHospital] = useState<ChosenHospital | null>(null);
  const [rx, setRx] = useState(false);
  const [phone, setPhone] = useState((user?.phone ?? '').replace(/\D/g, '').slice(-10));
  const [sending, setSending] = useState(false);
  const ok = patient.trim().length > 1 && Boolean(hospital) && rx && phone.length === 10 && !sending;

  const submit = async () => {
    if (!hospital) return;
    // The server keeps up to 160 characters for the hospital.
    const where = [hospital.name, hospital.area].filter(Boolean).join(', ').slice(0, 160);
    setSending(true);
    let id = newId('B');
    try {
      const r = await bloodApi.create({ bank: bank.id, group, component, units, urgency, patient: patient.trim(), hospital: where, hasPrescription: rx, contactPhone: phone });
      id = r.id;
    } catch (e) {
      const fe = e instanceof ApiError ? (e as any).fieldErrors : null;
      Alert.alert('Couldn’t send the request', (fe && (Object.values(fe)[0] as string)) || (e as Error).message);
      setSending(false);
      return;
    }
    addBooking({
      id,
      service: 'blood',
      title: `${gl(group)} · ${units} unit${units > 1 ? 's' : ''} ${component.toLowerCase()}`,
      subtitle: bank.name,
      when: urgency === 'Critical' ? 'Needed within hours' : urgency === 'Urgent' ? 'Needed today' : 'Planned',
      status: 'Pending',
      amount: null,
      createdAt: Date.now(),
      meta: { serverId: id, group, component, units, urgency, bankId: bank.id, patient: patient.trim(), hospital: where },
    });
    notify({ title: 'Blood request sent', text: `${bank.name} will respond shortly`, service: 'blood' });
    navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'BloodStatus', params: { id } }] });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Raise request" subtitle={bank.name} />
      <FlowSteps current={3} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <Section>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pill label="Group" value={gl(group)} />
            <Pill label="Units" value={String(units)} />
            <Pill label="Urgency" value={urgency} />
          </View>
          <T size={12} color={colors.muted} style={{ marginTop: 10 }}>{component} · {bank.name}</T>
        </Section>
        <Section title="Patient details">
          <View style={{ gap: 14 }}>
            <Field label="Patient name" value={patient} onChangeText={setPatient} placeholder="Full name" autoCapitalize="words" />
            <Field label="Contact number" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" hint="The blood bank calls this number to confirm." />
          </View>
        </Section>
        <Section title="Admitted at">
          <HospitalPicker value={hospital} onChange={setHospital} />
        </Section>
        <Section title="Doctor’s requisition">
          <Pressable onPress={() => setRx((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: rx }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderStyle: rx ? 'solid' : 'dashed', borderColor: rx ? colors.green : '#F2A9BF', backgroundColor: rx ? colors.greenSoft : '#FFF6F9' }}>
            <FileText size={22} color={rx ? colors.green : S.fg} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={14}>{rx ? 'I have the signed requisition form' : 'Confirm you have the requisition form'}</T>
              <T size={12} color={colors.muted}>Signed by the treating doctor. Bring the original when collecting.</T>
            </View>
          </Pressable>
        </Section>
      </ScrollView>
      <BottomBar>
        <Button title={sending ? 'Sending…' : 'Send request'} disabled={!ok} style={{ flex: 1 }} onPress={submit} />
      </BottomBar>
    </View>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, padding: 10, borderRadius: radius.md, backgroundColor: S.bg }}>
      <T size={11} color={S.text}>{label}</T>
      <T w="extrabold" size={15} color={S.text}>{value}</T>
    </View>
  );
}

/** Steps 2–4 need the bank chosen in step 1; a bare link (no history state) starts over. */
function needsBank(Screen: React.ComponentType<any>) {
  return function Guarded(props: any) {
    if (props.route?.params?.bank?.id) return <Screen {...props} />;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Find blood" />
        <View style={{ padding: 24, gap: 14, alignItems: 'center' }}>
          <T w="bold" size={16} center>Choose a blood bank first</T>
          <Button title="See blood banks" onPress={() => props.navigation.replace('BloodRequest')} />
        </View>
      </View>
    );
  };
}
export const BloodBanksScreen = needsBank(SelectGroup);
export const BloodAvailabilityScreen = needsBank(CheckAvailability);
export const BloodRaiseScreen = needsBank(RaiseRequest);

/* ---------------------------------------------------------------- Status */

export function BloodStatusScreen(props: any) {
  const { bookings } = useStore();
  const b = bookings.find((x) => x.id === props.route.params.id);
  return b?.meta.serverId || !b ? <LiveBloodStatus {...props} /> : <DemoBloodStatus {...props} />;
}

const BLOOD_STEPS = [
  { title: 'Request sent', note: 'To the blood bank you chose' },
  { title: 'Bank reviewing', note: 'The bank checks stock and may call you' },
  { title: 'Confirmed · units reserved', note: 'Show your collection code at the counter' },
  { title: 'Collected', note: 'Take the units to the hospital' },
];

function LiveBloodStatus({ route, navigation }: any) {
  const { updateBooking, notify } = useStore();
  const id: string = route.params.id;
  const [r, setR] = useState<BloodRequest | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Last status seen, so a change (the bank's response) raises an in-app notice once.
  // Kept outside the state updater: updating the store while React renders is not allowed.
  const lastStatus = useRef<string | null>(null);
  const apply = useCallback(
    (next: BloodRequest) => {
      const prev = lastStatus.current;
      lastStatus.current = next.status;
      setR(next);
      if (prev && prev !== next.status && ['accepted', 'declined'].includes(next.status)) {
        notify({ title: next.status === 'accepted' ? 'Blood units reserved' : 'Blood bank couldn’t help', text: next.bank.name, service: 'blood' });
      }
      updateBooking(next.id, { status: BLOOD_BADGE[next.status] });
    },
    [notify, updateBooking],
  );
  const load = useCallback(() => bloodApi.get(id).then(apply).then(() => setError('')).catch((e) => setError(e.message)), [id, apply]);
  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);
  const act = async (fn: () => Promise<BloodRequest>) => {
    setBusy(true);
    try {
      apply(await fn());
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!r) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Blood request" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={S.fg} />}</View>
      </View>
    );
  }
  const step = r.status === 'pending' ? 1 : r.status === 'accepted' ? 2 : r.status === 'collected' ? 4 : -1;
  const title = { pending: 'Waiting for the blood bank', accepted: 'Confirmed — units reserved', declined: 'The bank couldn’t reserve these units', collected: 'Collected', cancelled: 'Request cancelled' }[r.status];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Blood request" subtitle={r.code} />
      {r.status !== 'cancelled' ? <FlowSteps current={r.status === 'pending' || r.status === 'declined' ? 4 : 5} /> : null}
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        {r.status === 'accepted' && r.collectCode ? (
          <Section>
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 6 }}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle2 size={30} color={colors.green} />
              </View>
              <T w="extrabold" size={18} center>{r.bank.name} confirmed your request</T>
              <T size={13} color={colors.ink2} center>Show this code at the blood bank counter to collect {r.units} × {gl(r.group)}</T>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }} accessibilityLabel={`Collection code ${r.collectCode.split('').join(' ')}`}>
                {r.collectCode.split('').map((d, i) => (
                  <View key={i} style={{ width: 52, height: 62, borderRadius: 14, backgroundColor: S.bg, borderWidth: 1, borderColor: '#F2A9BF', alignItems: 'center', justifyContent: 'center' }}>
                    <T w="extrabold" size={30} color={S.text}>{d}</T>
                  </View>
                ))}
              </View>
              <T size={12} color={colors.muted} center style={{ marginTop: 6 }}>Bring the doctor’s requisition form and a photo ID.</T>
            </View>
          </Section>
        ) : null}
        {r.status === 'collected' ? (
          <Section>
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
              <PartyPopper size={34} color={S.fg} />
              <T w="extrabold" size={18} center>Blood collected</T>
              <T size={13} color={colors.ink2} center>{r.units} × {gl(r.group)} {r.component.toLowerCase()} from {r.bank.name}. We hope {r.patient} recovers soon.</T>
            </View>
          </Section>
        ) : null}
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{r.units} × {r.group.replace('-', '−')} {r.component.toLowerCase()} · {r.bank.name}</T>
              {r.reservedUntil && r.status === 'accepted' ? <T w="semibold" size={13} color={S.text} style={{ marginTop: 6 }}>Held until {new Date(r.reservedUntil).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</T> : null}
              {r.bankNote ? <T size={13} color={colors.ink2} style={{ marginTop: 6 }}>Bank: {r.bankNote}</T> : null}
              {r.status === 'declined' ? <T size={13} color={colors.ink2} style={{ marginTop: 6 }}>Try another blood bank from the list.</T> : null}
              {r.status === 'pending' ? <T size={13} color={colors.ink2} style={{ marginTop: 6 }}>Most banks respond within minutes. We’ll notify you the moment they do.</T> : null}
            </View>
            <StatusBadge status={BLOOD_BADGE[r.status]} />
          </View>
          {r.bank.phone ? (
            <Button title="Call bank" size="md" icon={<Phone size={16} color={colors.white} />} style={{ marginTop: 14 }} onPress={() => Linking.openURL(`tel:${r.bank.phone}`)} />
          ) : null}
        </Section>
        {step > 0 ? (
          <Section title="Status">
            <Timeline steps={BLOOD_STEPS} current={step} />
          </Section>
        ) : null}
        <Section title="Details">
          <InfoRow label="Patient" value={r.patient} />
          <InfoRow label="Hospital" value={r.hospital} />
          <InfoRow label="Urgency" value={r.urgency} />
          {r.bank.address || r.bank.area ? <InfoRow label="Bank address" value={r.bank.address || [r.bank.area, r.bank.city].filter(Boolean).join(', ')} /> : null}
        </Section>
        {r.status === 'accepted' ? (
          <Section>
            <Button title="I’ve collected the units" disabled={busy} onPress={() => act(() => bloodApi.collected(r.id))} />
          </Section>
        ) : null}
        {r.status === 'declined' ? (
          <Section>
            <Button title="Find another blood bank" onPress={() => navigation.navigate('BloodRequest')} />
          </Section>
        ) : null}
        {['pending', 'accepted'].includes(r.status) ? (
          <Section>
            <Button
              title="Cancel request"
              variant="ghost"
              disabled={busy}
              onPress={() =>
                Alert.alert('Cancel request?', r.status === 'accepted' ? 'The reserved units go back to the bank for others.' : 'The bank will stop looking for units.', [
                  { text: 'Keep request', style: 'cancel' },
                  { text: 'Cancel request', style: 'destructive', onPress: () => act(() => bloodApi.cancel(r.id, 'Cancelled by requester')) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}

function DemoBloodStatus({ navigation, route }: any) {
  const { bookings, updateBooking, notify } = useStore();
  const b = bookings.find((x) => x.id === route.params.id);
  const bank = bloodBanks.find((x) => x.id === b?.meta.bankId) ?? bloodBanks[0];

  useEffect(() => {
    if (!b || b.status !== 'Pending') return;
    const t = setTimeout(() => {
      updateBooking(b.id, { status: 'Accepted' });
      notify({ title: 'Blood request accepted', text: `${bank.name} has reserved your units`, service: 'blood' });
    }, 5000);
    return () => clearTimeout(t);
  }, [b, bank.name, notify, updateBooking]);

  if (!b) return null;
  const step = b.status === 'Pending' ? 1 : b.status === 'Accepted' ? 2 : b.status === 'Completed' ? 4 : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Blood request" subtitle={b.id} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{b.status === 'Pending' ? 'Waiting for the blood bank' : b.status === 'Accepted' ? 'Units reserved for you' : b.status}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{b.title}</T>
            </View>
            <StatusBadge status={b.status} />
          </View>
          {b.status === 'Accepted' ? (
            <View style={{ marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.greenSoft }}>
              <T w="semibold" size={13} color={colors.greenText} lh={19}>Collect within 6 hours with the requisition form and a donor card or replacement donor, as required by the bank.</T>
            </View>
          ) : null}
        </Section>
        <Section title="Progress">
          <Timeline current={step} steps={[{ title: 'Request sent', note: 'Shared with the blood bank' }, { title: 'Blood bank reviewing', note: 'Checking stock and requisition' }, { title: 'Accepted', note: 'Units reserved' }, { title: 'Collected', note: 'Picked up from the bank' }]} />
        </Section>
        <Section title="Blood bank">
          <T w="bold" size={15}>{bank.name}</T>
          <T size={13} color={colors.muted} style={{ marginTop: 2 }}>{bank.area} · {bank.distance} · {bank.open}</T>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Button title="Directions" size="md" variant="outline" style={{ flex: 1 }} onPress={() => Alert.alert('Directions', 'Opens Google Maps once the Maps key is configured.')} />
          </View>
        </Section>
        <Section title="Request details">
          <InfoRow label="Patient" value={b.meta.patient} />
          <InfoRow label="Hospital" value={b.meta.hospital} />
          <InfoRow label="Urgency" value={b.meta.urgency} />
        </Section>
        {b.status === 'Accepted' ? (
          <Section>
            <Button title="Mark as collected" variant="ghost" onPress={() => updateBooking(b.id, { status: 'Completed' })} />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
