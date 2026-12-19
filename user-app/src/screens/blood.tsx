import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Clock, FileText, MapPin, Minus, Phone, Plus } from 'lucide-react-native';
import T from '../components/T';
import { AppBar, BottomBar, Button, Chip, Field, InfoRow, RadioDot, Section, StatusBadge, Timeline } from '../components/ui';
import BannerCarousel from '../components/BannerCarousel';
import { colors, radius, service } from '../theme';
import { bloodBanks, bloodComponents, bloodGroups, hospitals } from '../data/catalog';
import { newId, useStore } from '../store/AppStore';
import { BLOOD_BADGE, bloodApi, type BankAnswer, type BloodRequest } from '../api/phase9';
import { ApiError } from '../api/client';

const S = service.blood;

/* --------------------------------------------------------------- Request */

export function BloodRequestScreen({ navigation }: any) {
  const { user } = useStore();
  const [group, setGroup] = useState<string>(user?.bloodGroup || 'O+');
  const [component, setComponent] = useState(bloodComponents[0]);
  const [units, setUnits] = useState(1);
  const [urgency, setUrgency] = useState<'Critical' | 'Urgent' | 'Planned'>('Urgent');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Find blood" subtitle="Check availability at nearby blood banks" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <BannerCarousel placement="blood" navigation={navigation} style={{ marginTop: 12 }} />
        <Section title="Blood group needed">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {bloodGroups.map((g) => {
              const on = g === group;
              return (
                <Pressable key={g} onPress={() => setGroup(g)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={{ width: '22.7%', height: 64, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? S.fg : colors.white, borderWidth: on ? 0 : 1, borderColor: colors.lineStrong }}>
                  <T w="extrabold" size={20} color={on ? colors.white : S.text}>{g.replace('-', '−')}</T>
                </Pressable>
              );
            })}
          </View>
        </Section>
        <Section title="Component">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {bloodComponents.map((c) => (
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
        <Button title="Check availability" style={{ flex: 1 }} onPress={() => navigation.navigate('BloodBanks', { group, component, units, urgency })} />
      </BottomBar>
    </View>
  );
}

/* ------------------------------------------------------------ Bank list */

/** What a bank can do for this request, in words. Unit counts are never shown. */
function bankAnswer(b: BankAnswer, component: string) {
  const no = { ok: false, bg: colors.redSoft, fg: colors.redText };
  if (b.accepting === false) return { ...no, t: 'Not taking requests', bg: colors.surface2, fg: colors.muted };
  if (b.components?.length && !b.components.includes(component)) return { ...no, t: `No ${component.toLowerCase()}` };
  if (b.canSupply) return { ok: true, t: 'Available', bg: colors.greenSoft, fg: colors.greenText };
  return { ...no, t: b.hasGroup ? 'Not enough units' : 'Not available' };
}

export function BloodBanksScreen({ navigation, route }: any) {
  const { group, component, units } = route.params;
  const [banks, setBanks] = useState<BankAnswer[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Stock changes through the day, so the server is asked each time, never the saved catalogue.
  useEffect(() => {
    let live = true;
    setBanks(null);
    setError('');
    bloodApi
      .banks(group, units)
      .then((r) => live && setBanks(r))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [group, units, attempt]);

  const list = useMemo(
    () => (banks ?? []).map((b) => ({ b, level: bankAnswer(b, component) })).sort((x, y) => Number(y.level.ok) - Number(x.level.ok)),
    [banks, component],
  );
  const retry = () => setAttempt((n) => n + 1);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={`${group.replace('-', '−')} blood banks`} subtitle={`${units} unit${units > 1 ? 's' : ''} · ${component}`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {error ? (
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 28 }}>
            <T w="bold" size={15} center>Couldn’t check availability</T>
            <T size={13} color={colors.ink2} center>{error}</T>
            <Button title="Try again" size="md" onPress={retry} />
          </View>
        ) : !banks ? (
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 28 }}>
            <ActivityIndicator color={S.fg} />
            <T w="semibold" size={13} color={colors.ink2}>Checking availability…</T>
          </View>
        ) : !list.length ? (
          <T size={13} color={colors.ink2} center style={{ paddingVertical: 28 }}>No blood banks are listed yet.</T>
        ) : null}
        {banks && list.length > 0 && !list.some((x) => x.level.ok) ? (
          <View style={{ gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line }}>
            <T size={13} color={colors.ink2} lh={19}>No blood bank can supply this right now. Availability changes through the day. Call a bank, try fewer units, or check again.</T>
            <Button title="Check again" size="sm" variant="outline" onPress={retry} />
          </View>
        ) : null}
        {list.map(({ b, level }) => {
          const saved = bloodBanks.find((x) => x.id === b.id);
          const place = [...new Set([b.area, saved?.distance || b.city].filter(Boolean))].join(' · ');
          return (
            <View key={b.id} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: S.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="extrabold" size={15} color={S.text}>{group.replace('-', '−')}</T>
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <T w="bold" size={15}>{b.name}</T>
                  {place ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <MapPin size={13} color={colors.muted} />
                      <T size={12} color={colors.muted}>{place}</T>
                    </View>
                  ) : null}
                  {b.hours ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Clock size={13} color={colors.muted} />
                      <T size={12} color={colors.muted}>{b.hours}</T>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flexShrink: 1, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: level.bg }}><T w="bold" size={12} color={level.fg}>{level.t}</T></View>
                {level.ok ? (
                  <Button title="Request" size="sm" onPress={() => navigation.navigate('BloodRaise', { ...route.params, bankId: b.id, bankName: b.name })} />
                ) : b.phone ? (
                  <Button title="Call bank" size="sm" variant="outline" onPress={() => Linking.openURL(`tel:${b.phone}`)} />
                ) : null}
              </View>
            </View>
          );
        })}
        {list.some((x) => x.level.ok) ? <T size={12} color={colors.muted} center style={{ marginTop: 4 }}>The blood bank confirms and reserves the units after you send a request.</T> : null}
      </ScrollView>
    </View>
  );
}

/* --------------------------------------------------------- Raise request */

export function BloodRaiseScreen({ navigation, route }: any) {
  // The name comes from the live list: a newly added bank may not be in the saved catalogue yet.
  const { group, component, units, urgency, bankId, bankName } = route.params;
  const { user, addBooking, notify } = useStore();
  const [patient, setPatient] = useState('');
  const [hospital, setHospital] = useState(hospitals[0].id);
  const [rx, setRx] = useState(false);
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [sending, setSending] = useState(false);
  const ok = patient.trim().length > 1 && rx && phone.length === 10 && !sending;

  const submit = async () => {
    const h = hospitals.find((x) => x.id === hospital)!;
    setSending(true);
    let id = newId('B');
    try {
      const r = await bloodApi.create({ bank: bankId, group, component, units, urgency, patient: patient.trim(), hospital: `${h.name}, ${h.area}`, hasPrescription: rx, contactPhone: phone.replace(/\D/g, '').slice(-10) });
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
      title: `${group.replace('-', '−')} · ${units} unit${units > 1 ? 's' : ''} ${component.toLowerCase()}`,
      subtitle: bankName,
      when: urgency === 'Critical' ? 'Needed within hours' : urgency === 'Urgent' ? 'Needed today' : 'Planned',
      status: 'Pending',
      amount: null,
      createdAt: Date.now(),
      meta: { serverId: id, group, component, units, urgency, bankId, patient: patient.trim(), hospital: `${h.name}, ${h.area}` },
    });
    notify({ title: 'Blood request sent', text: `${bankName} will respond shortly`, service: 'blood' });
    navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'BloodStatus', params: { id } }] });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Raise request" subtitle={bankName} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <Section>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pill label="Group" value={group.replace('-', '−')} />
            <Pill label="Units" value={String(units)} />
            <Pill label="Urgency" value={urgency} />
          </View>
        </Section>
        <Section title="Patient details">
          <View style={{ gap: 14 }}>
            <Field label="Patient name" value={patient} onChangeText={setPatient} placeholder="Full name" autoCapitalize="words" />
            <Field label="Contact number" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" hint="The blood bank calls through a masked number." />
          </View>
        </Section>
        <Section title="Admitted at">
          {hospitals.slice(0, 4).map((h) => (
            <Pressable key={h.id} onPress={() => setHospital(h.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <RadioDot on={hospital === h.id} />
              <View style={{ flex: 1 }}>
                <T w="semibold" size={14}>{h.name}</T>
                <T size={12} color={colors.muted}>{h.area}</T>
              </View>
            </Pressable>
          ))}
        </Section>
        <Section title="Doctor’s requisition">
          <Pressable onPress={() => setRx((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderStyle: rx ? 'solid' : 'dashed', borderColor: rx ? colors.green : '#F2A9BF', backgroundColor: rx ? colors.greenSoft : '#FFF6F9' }}>
            <FileText size={22} color={rx ? colors.green : S.fg} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={14}>{rx ? 'Requisition attached' : 'Upload requisition form'}</T>
              <T size={12} color={colors.muted}>Signed by the treating doctor. Required by blood banks.</T>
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

/* ---------------------------------------------------------------- Status */

export function BloodStatusScreen(props: any) {
  const { bookings } = useStore();
  const b = bookings.find((x) => x.id === props.route.params.id);
  return b?.meta.serverId || !b ? <LiveBloodStatus {...props} /> : <DemoBloodStatus {...props} />;
}

const BLOOD_STEPS = [
  { title: 'Request sent', note: 'To the blood bank you chose' },
  { title: 'Bank reviewing', note: 'Checking stock and your details' },
  { title: 'Units reserved', note: 'Collect before the hold ends' },
  { title: 'Collected', note: 'Take the units to the hospital' },
];

function LiveBloodStatus({ route }: any) {
  const { updateBooking, notify } = useStore();
  const id: string = route.params.id;
  const [r, setR] = useState<BloodRequest | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const apply = useCallback(
    (next: BloodRequest) => {
      setR((prev) => {
        if (prev && prev.status !== next.status && ['accepted', 'declined'].includes(next.status)) {
          notify({ title: next.status === 'accepted' ? 'Blood units reserved' : 'Blood bank couldn’t help', text: next.bank.name, service: 'blood' });
        }
        return next;
      });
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
  const title = { pending: 'Waiting for the blood bank', accepted: 'Units reserved for you', declined: 'The bank couldn’t reserve these units', collected: 'Collected', cancelled: 'Request cancelled' }[r.status];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Blood request" subtitle={r.code} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{r.units} × {r.group.replace('-', '−')} {r.component.toLowerCase()} · {r.bank.name}</T>
              {r.reservedUntil && r.status === 'accepted' ? <T w="semibold" size={13} color={S.text} style={{ marginTop: 6 }}>Held until {new Date(r.reservedUntil).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</T> : null}
              {r.bankNote ? <T size={13} color={colors.ink2} style={{ marginTop: 6 }}>Bank: {r.bankNote}</T> : null}
              {r.status === 'declined' ? <T size={13} color={colors.ink2} style={{ marginTop: 6 }}>Try another blood bank from the list.</T> : null}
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
