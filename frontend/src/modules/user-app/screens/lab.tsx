import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, TextInput, View } from '@/modules/app-kit/rn';
import { Check, Clock, Download, Droplet, FileText, FlaskConical, Search, Share2, Trash2, Utensils } from 'lucide-react';
import T from '../components/T';
import { AppBar, BottomBar, Button, IconButton, InfoRow, RadioDot, Section, Segmented, StatusBadge, Timeline } from '../components/ui';
import { AddressSummary, PatientPicker } from '../components/pickers';
import { Fade } from '../components/brand';
import BannerCarousel from '../components/BannerCarousel';
import { content } from '../api/content';
import { pictureSource } from '../api/pictures';
import { colors, radius, service } from '../theme';
import { images, labItems, labSlots, nextDays } from '../data/catalog';
import { useStore } from '../store/AppStore';
import { rupees } from '../utils/format';
import { LAB_STEP, labApi, localDay, type LabBooking, type LabTotals } from '../api/phase9';
import { payForBooking } from '../api/payments';
import { ApiError } from '../api/client';
import { useCatalogVersion } from '../api/catalog';

const S = service.lab;

/** One booking = one lab: adding a test from another lab offers to replace the cart. */
function useAddToCart() {
  const { labCart, toggleLab, clearLabCart } = useStore();
  return (id: string) => {
    if (labCart.includes(id)) return toggleLab(id);
    const item = labItems.find((x) => x.id === id);
    const other = labCart.map((c) => labItems.find((x) => x.id === c)).find((x) => x && (x.labId || '') !== (item?.labId || ''));
    if (!other) return toggleLab(id);
    Alert.alert('Tests from another lab', `Your cart has tests from ${other.labName || 'Lifeline 360 partner labs'}. One booking can be from one lab only — replace them with ${item?.labName || 'Lifeline 360 partner labs'}?`, [
      { text: 'Keep cart', style: 'cancel' },
      { text: 'Replace', onPress: () => { clearLabCart(); toggleLab(id); } },
    ]);
  };
}

export const labBy = (l: { labName?: string }) => (l.labName ? `by ${l.labName}` : 'by Lifeline 360 partner labs');

function AddToggle({ id }: { id: string }) {
  const { labCart } = useStore();
  const add = useAddToCart();
  const on = labCart.includes(id);
  return (
    <Pressable onPress={() => add(id)} style={{ height: 34, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.teal, backgroundColor: on ? colors.teal : colors.white, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {on ? <Check size={14} color={colors.white} strokeWidth={3} /> : null}
      <T w="bold" size={13} color={on ? colors.white : colors.teal}>{on ? 'Added' : 'Add'}</T>
    </Pressable>
  );
}

function useLabCart() {
  const { labCart } = useStore();
  const items = labCart.map((id) => labItems.find((x) => x.id === id)!).filter(Boolean);
  return { items, total: items.reduce((n, x) => n + x.price, 0), mrp: items.reduce((n, x) => n + x.mrp, 0) };
}

/* ------------------------------------------------------------------ Home */

export function LabHomeScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const [tab, setTab] = useState<'package' | 'test'>('package');
  const [q, setQ] = useState('');
  const { items, total } = useLabCart();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return labItems.filter((l) => l.kind === tab && (!s || l.name.toLowerCase().includes(s)));
  }, [tab, q, catalogVersion]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Lab tests" subtitle="Sample pickup from home" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <View style={{ backgroundColor: colors.white, padding: 16, gap: 14 }}>
          <View style={{ height: 136, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: S.bg }}>
            <Image source={pictureSource(content('user.lab.image'))} style={{ position: 'absolute', right: 0, width: '60%', height: '100%' }} resizeMode="cover" />
            <Fade color={S.bg} stops={[0.42, 0.76]} />
            <View style={{ position: 'absolute', left: 16, top: 16, width: 180, gap: 6 }}>
              <T w="extrabold" size={19} color={S.text} lh={23}>{content('user.lab.title')}</T>
              <T size={12} color={S.text}>{content('user.lab.text')}</T>
            </View>
          </View>
          <View style={{ height: 46, borderRadius: radius.md, backgroundColor: colors.surface2, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
            <Search size={18} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search tests, e.g. thyroid, CBC" placeholderTextColor={colors.faint} style={{ flex: 1, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: colors.ink }} />
          </View>
          <Segmented options={[{ key: 'package', label: 'Health packages' }, { key: 'test', label: 'Single tests' }]} value={tab} onChange={setTab} />
        </View>
        <BannerCarousel placement="lab" navigation={navigation} style={{ marginVertical: 8 }} />
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {list.map((l) => (
            <Pressable key={l.id} onPress={() => navigation.navigate('LabTestDetail', { id: l.id })} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <T w="bold" size={15} style={{ flex: 1 }}>{l.name}</T>
                {l.kind === 'package' ? <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: S.bg }}><T w="bold" size={11} color={S.text}>{l.tests} tests</T></View> : null}
              </View>
              <T size={12} w="semibold" color={S.text} numberOfLines={1}>{labBy(l)}</T>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <Meta icon={<Clock size={13} color={colors.muted} />} text={l.tat} />
                <Meta icon={<Utensils size={13} color={colors.muted} />} text={l.prep} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                  <T w="extrabold" size={16}>{rupees(l.price)}</T>
                  <T size={12} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>{rupees(l.mrp)}</T>
                  <T w="bold" size={12} color={colors.green}>{Math.round((1 - l.price / l.mrp) * 100)}% off</T>
                </View>
                <AddToggle id={l.id} />
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      {items.length ? (
        <BottomBar>
          <View>
            <T size={12} color={colors.muted}>{items.length} selected</T>
            <T w="extrabold" size={18}>{rupees(total)}</T>
          </View>
          <Button title="Book home collection" style={{ flex: 1 }} onPress={() => navigation.navigate('LabSchedule')} />
        </BottomBar>
      ) : null}
    </View>
  );
}

function Meta({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}>
      {icon}
      <T size={12} color={colors.muted} numberOfLines={1}>{text}</T>
    </View>
  );
}

/* ---------------------------------------------------------------- Detail */

export function LabTestDetailScreen({ navigation, route }: any) {
  const catalogVersion = useCatalogVersion();
  const l = labItems.find((x) => x.id === route.params.id)!;
  const { labCart } = useStore();
  const add = useAddToCart();
  const on = labCart.includes(l.id);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={l.kind === 'package' ? 'Health package' : 'Lab test'} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <T w="extrabold" size={20}>{l.name}</T>
          <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{l.kind === 'package' ? `Includes ${l.tests} tests` : 'Single test'}</T>
          <T size={13} w="semibold" color={S.text} style={{ marginTop: 2 }}>{labBy(l)}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 10 }}>
            <T w="extrabold" size={22}>{rupees(l.price)}</T>
            <T size={13} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>{rupees(l.mrp)}</T>
            <T w="bold" size={13} color={colors.green}>{Math.round((1 - l.price / l.mrp) * 100)}% off</T>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Fact icon={<Droplet size={18} color={S.fg} />} label="Sample" value={l.sample} />
            <Fact icon={<Utensils size={18} color={S.fg} />} label="Preparation" value={l.prep} />
            <Fact icon={<FileText size={18} color={S.fg} />} label="Report" value={l.tat.replace('Reports in ', '')} />
          </View>
        </Section>
        <Section title={l.kind === 'package' ? 'What’s included' : 'Parameters'}>
          {l.includes.map((x) => (
            <View key={x} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 7 }}>
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: S.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Check size={12} color={S.fg} strokeWidth={3} />
              </View>
              <T size={14}>{x}</T>
            </View>
          ))}
        </Section>
        <Section title="How it works">
          <T size={13} color={colors.ink2} lh={20}>A trained phlebotomist visits at your chosen slot with a sealed, single-use kit. Your report appears in the Health tab, usually {l.tat.toLowerCase().replace('reports ', '')}.</T>
        </Section>
      </ScrollView>
      <BottomBar>
        <Button title={on ? 'Remove' : 'Add to cart'} variant={on ? 'ghost' : 'outline'} style={{ flex: 1 }} onPress={() => add(l.id)} />
        <Button title="Book now" style={{ flex: 1 }} onPress={() => { if (!on) add(l.id); navigation.navigate('LabSchedule'); }} />
      </BottomBar>
    </View>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={{ flex: 1, padding: 10, borderRadius: radius.md, backgroundColor: colors.surface2, gap: 4 }}>
      {icon}
      <T size={11} color={colors.muted}>{label}</T>
      <T w="bold" size={12}>{value}</T>
    </View>
  );
}

/* --------------------------------------------------------------- Schedule */

export function LabScheduleScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const { items, total, mrp } = useLabCart();
  const { toggleLab, user, family, addresses, addressId, addBooking, clearLabCart, notify } = useStore();
  const days = useMemo(() => nextDays(5).slice(1), [catalogVersion]);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<string | null>(null);
  const [slots, setSlots] = useState<{ id: string; label: string; left: number }[] | null>(null);
  const [totals, setTotals] = useState<LabTotals | null>(null);
  const [pay, setPay] = useState<'online' | 'cash'>('online');
  const [placing, setPlacing] = useState(false);
  const [patient, setPatient] = useState('Self');
  const date = localDay(days[day].date);
  const codes = items.map((x) => x.id).join(',');
  const labId = items[0]?.labId || '';
  useEffect(() => {
    setSlots(null);
    setSlot(null);
    labApi.slots(date, labId).then(setSlots).catch(() => setSlots([]));
  }, [date, labId]);
  useEffect(() => {
    if (codes) labApi.price(codes.split(',')).then(setTotals).catch(() => setTotals(null));
  }, [codes]);
  const fee = totals?.collectionFee ?? 0;
  const discount = totals?.memberDiscount ?? 0;
  const payable = totals?.total ?? total;
  const slotLabel = slots?.find((s) => s.id === slot)?.label;

  if (!items.length)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Book home collection" />
        <View style={{ padding: 32, alignItems: 'center', gap: 12 }}>
          <FlaskConical size={34} color={S.fg} />
          <T w="bold" size={16}>No tests selected</T>
          <Button title="Browse tests" onPress={() => navigation.navigate('LabHome')} />
        </View>
      </View>
    );

  const book = async () => {
    const addr = addresses.find((a) => a.id === addressId);
    if (!addr || !slot) {
      Alert.alert(addr ? 'Choose a slot' : 'Add an address', addr ? 'Pick a collection time.' : 'Choose where the sample should be collected.');
      return;
    }
    const person = patient === 'Self' ? { name: user?.name || 'Self', relation: 'Self' } : family.find((f) => f.name === patient);
    setPlacing(true);
    try {
      // The chosen address's own point (the server geocodes the address when there is none) — not the phone's GPS,
      // which is wrong when ordering for another address.
      const location = addr.location ?? null;
      const b = await labApi.create({
        items: items.map((x) => x.id),
        slotDate: date,
        slot,
        patient: { name: person?.name || patient, age: Number((person as any)?.age) || undefined, gender: (person as any)?.gender || undefined, relation: person?.relation },
        address: { label: addr.label, line: addr.line, area: addr.area, city: addr.city, pincode: addr.pincode, location: location ?? undefined },
        paymentMethod: pay,
      });
      addBooking({
        id: b.id,
        service: 'lab',
        title: items.length === 1 ? items[0].name : `${items[0].name} + ${items.length - 1} more`,
        subtitle: `${b.code} · home sample collection`,
        when: `${days[day].label}, ${b.slotLabel}`,
        status: 'Scheduled',
        amount: b.totals.total,
        createdAt: Date.now(),
        meta: { serverId: b.id, code: b.code, patient, method: pay },
      });
      clearLabCart();
      notify({ title: 'Lab test booked', text: `${b.code} · ${days[day].label}, ${b.slotLabel}`, service: 'lab' });
      navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'LabTracking', params: { id: b.id } }] });
    } catch (e) {
      const fe = e instanceof ApiError ? (e as any).fieldErrors : null;
      Alert.alert('Couldn’t book', (fe && (Object.values(fe)[0] as string)) || (e as Error).message);
      if (fe?.slot) labApi.slots(date, labId).then(setSlots).catch(() => undefined);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Book home collection" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section title="Selected tests">
          {items.map((x) => (
            <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
              <T w="semibold" size={14} style={{ flex: 1 }}>{x.name}</T>
              <T w="bold" size={14}>{rupees(x.price)}</T>
              <IconButton label="Remove" onPress={() => toggleLab(x.id)} style={{ width: 34, height: 34 }}>
                <Trash2 size={16} color={colors.muted} />
              </IconButton>
            </View>
          ))}
          <Pressable onPress={() => navigation.navigate('LabHome')}><T w="bold" size={13} color={colors.teal} style={{ marginTop: 4 }}>+ Add more tests</T></Pressable>
        </Section>
        <Section title="Patient">
          <PatientPicker value={patient} onChange={setPatient} />
        </Section>
        <Section title="Collection slot">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((d, i) => (
              <Pressable key={d.key} onPress={() => setDay(i)} style={{ paddingHorizontal: 14, height: 44, borderRadius: radius.md, justifyContent: 'center', backgroundColor: i === day ? colors.teal : colors.white, borderWidth: i === day ? 0 : 1, borderColor: colors.lineStrong }}>
                <T w="bold" size={13} color={i === day ? colors.white : colors.ink}>{d.label}</T>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {slots == null ? <ActivityIndicator color={colors.teal} /> : null}
            {slots?.map((s) => {
              const full = s.left < 1;
              return (
                <Pressable key={s.id} disabled={full} onPress={() => setSlot(s.id)} style={{ width: '48.6%', height: 42, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', opacity: full ? 0.45 : 1, backgroundColor: s.id === slot ? colors.teal : colors.white, borderWidth: s.id === slot ? 0 : 1, borderColor: colors.tealLine }}>
                  <T w="semibold" size={13} color={s.id === slot ? colors.white : colors.teal}>{full ? `${s.label} · full` : s.label}</T>
                </Pressable>
              );
            })}
          </View>
          <T size={12} color={colors.muted} style={{ marginTop: 10 }}>Morning slots are best for fasting tests.</T>
        </Section>
        <Section title="Collection address">
          <AddressSummary />
        </Section>
        <Section title="Bill summary">
          <InfoRow label="Tests (MRP)" value={rupees(mrp)} />
          <InfoRow label="Discount" value={rupees(-(mrp - total))} />
          {discount ? <InfoRow label="Member discount" value={'− ' + rupees(discount)} /> : null}
          <InfoRow label="Home collection" value={fee ? rupees(fee) : 'Free'} />
          <InfoRow label="To pay" value={rupees(payable)} bold />
        </Section>
        <Section title="Payment">
          {([['online', 'Pay online', 'UPI, card or net banking in the app'], ['cash', 'Cash at collection', 'Pay the collection agent']] as const).map(([id, label, note]) => (
            <Pressable key={id} onPress={() => setPay(id)} accessibilityRole="radio" accessibilityState={{ checked: pay === id }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={14}>{label}</T>
                <T size={12} color={colors.muted}>{note}</T>
              </View>
              <RadioDot on={pay === id} />
            </Pressable>
          ))}
        </Section>
      </ScrollView>
      <BottomBar>
        <View>
          <T size={12} color={colors.muted}>{slotLabel ? `${days[day].label}, ${slotLabel}` : 'Choose a slot'}</T>
          <T w="extrabold" size={18}>{rupees(payable)}</T>
        </View>
        <Button title={placing ? 'Booking…' : 'Book collection'} disabled={!slot || placing} style={{ flex: 1 }} onPress={book} />
      </BottomBar>
    </View>
  );
}

/* ---------------------------------------------------------------- Report */

const SAMPLE_RESULTS = [
  { name: 'Haemoglobin', value: '13.4', unit: 'g/dL', range: '12.0 – 15.5', flag: 'Normal' },
  { name: 'Total cholesterol', value: '212', unit: 'mg/dL', range: '< 200', flag: 'High' },
  { name: 'HDL cholesterol', value: '48', unit: 'mg/dL', range: '> 40', flag: 'Normal' },
  { name: 'HbA1c', value: '5.6', unit: '%', range: '< 5.7', flag: 'Normal' },
  { name: 'TSH', value: '2.1', unit: 'µIU/mL', range: '0.4 – 4.0', flag: 'Normal' },
  { name: 'Vitamin D (25-OH)', value: '18', unit: 'ng/mL', range: '30 – 100', flag: 'Low' },
];

export function ReportViewScreen(props: any) {
  const { bookings } = useStore();
  const b = bookings.find((x) => x.id === props.route.params.id);
  // Phase 9 bookings live on the server; their tracking screen opens the real report.
  return b?.meta.serverId || !b ? <LabTrackingScreen {...props} /> : <DemoReportView {...props} />;
}

function DemoReportView({ route }: any) {
  const { bookings, user } = useStore();
  const b = bookings.find((x) => x.id === route.params.id);
  if (!b) return null;
  const flagColor = (f: string) => (f === 'Normal' ? { bg: colors.greenSoft, fg: colors.greenText } : f === 'High' ? { bg: colors.redSoft, fg: colors.redText } : { bg: colors.amberSoft, fg: colors.amberText });
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar
        title="Lab report"
        subtitle={b.id}
        right={
          <View style={{ flexDirection: 'row' }}>
            <IconButton label="Share" onPress={() => Alert.alert('Share report', 'Share the PDF with your doctor or family.')}><Share2 size={20} color={colors.ink} /></IconButton>
            <IconButton label="Download" onPress={() => Alert.alert('Downloaded', 'Report saved to your phone (demo).')}><Download size={20} color={colors.ink} /></IconButton>
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <T w="extrabold" size={18}>{b.title}</T>
          <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{b.meta.patient === 'Self' || !b.meta.patient ? user?.name || 'You' : b.meta.patient} · Collected {b.when.split(',')[0]}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Summary n={SAMPLE_RESULTS.filter((r) => r.flag === 'Normal').length} label="Normal" c={colors.greenText} bg={colors.greenSoft} />
            <Summary n={SAMPLE_RESULTS.filter((r) => r.flag !== 'Normal').length} label="Need attention" c={colors.redText} bg={colors.redSoft} />
          </View>
        </Section>
        <Section title="Results">
          {SAMPLE_RESULTS.map((r, i) => {
            const fc = flagColor(r.flag);
            return (
              <View key={r.name} style={{ paddingVertical: 12, borderBottomWidth: i === SAMPLE_RESULTS.length - 1 ? 0 : 1, borderBottomColor: '#EEF0EF', gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <T w="semibold" size={14}>{r.name}</T>
                  <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: fc.bg }}><T w="bold" size={11} color={fc.fg}>{r.flag}</T></View>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T w="extrabold" size={16}>{r.value} <T size={12} color={colors.muted}>{r.unit}</T></T>
                  <T size={12} color={colors.muted}>Range {r.range}</T>
                </View>
              </View>
            );
          })}
        </Section>
        <Section>
          <T size={12} color={colors.muted} lh={18}>Sample report for the demo. Discuss results with your doctor before making any changes to treatment.</T>
        </Section>
      </ScrollView>
    </View>
  );
}

function Summary({ n, label, c, bg }: { n: number; label: string; c: string; bg: string }) {
  return (
    <View style={{ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: bg }}>
      <T w="extrabold" size={20} color={c}>{n}</T>
      <T w="semibold" size={12} color={c}>{label}</T>
    </View>
  );
}

/* ---------------------------------------------------------- Live tracking */

const LAB_STEPS = [
  { title: 'Booked', note: 'Home collection scheduled' },
  { title: 'Agent assigned', note: 'They’ll call before arriving' },
  { title: 'Sample collected', note: 'Sealed, single-use kit' },
  { title: 'Testing', note: 'At the partner lab' },
  { title: 'Report ready', note: 'Open it here any time' },
];

export function LabTrackingScreen({ route }: any) {
  const { updateBooking, notify } = useStore();
  const id: string = route.params.id;
  const [b, setB] = useState<LabBooking | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastStatus = useRef<string | null>(null);
  const terminalRef = useRef(false);

  const apply = useCallback(
    (next: LabBooking) => {
      if (lastStatus.current && lastStatus.current !== next.status && ['agent_assigned', 'sample_collected', 'report_ready'].includes(next.status)) {
        notify({ title: LAB_STEP[next.status].title, text: next.code, service: 'lab' });
      }
      lastStatus.current = next.status;
      terminalRef.current = ['report_ready', 'cancelled'].includes(next.status);
      setB(next);
      updateBooking(next.id, { status: LAB_STEP[next.status].badge, amount: next.totals.total });
    },
    [notify, updateBooking],
  );
  const load = useCallback(
    () =>
      labApi
        .get(id)
        .then(apply)
        .then(() => setError(''))
        .catch((e) => {
          if (e instanceof ApiError && (e.status === 401 || e.status === 404)) terminalRef.current = true;
          setError(e.message);
        }),
    [id, apply],
  );
  useEffect(() => {
    terminalRef.current = false;
    lastStatus.current = null;
    load();
    const t = setInterval(() => {
      if (!terminalRef.current) load();
    }, 15000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'code' in (r as object)) apply(r as LabBooking);
      else await load();
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const openReport = () =>
    act(async () => {
      const url = await labApi.reportLink(id);
      await Linking.openURL(url);
    });

  if (!b) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Lab booking" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={S.fg} />}</View>
      </View>
    );
  }
  const step = LAB_STEP[b.status];
  const payDue = b.status !== 'cancelled' && b.payment?.status !== 'paid' && b.paymentMethod === 'online';
  const prep = [...new Set(b.items.map((i) => i.preparation).filter(Boolean))];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Lab booking" subtitle={b.code} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{step.title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{b.slotDate} · {b.slotLabel}</T>
              {b.status === 'cancelled' && b.cancelReason ? <T size={13} color={colors.redText} style={{ marginTop: 4 }}>{b.cancelReason}</T> : null}
            </View>
            <StatusBadge status={step.badge} />
          </View>
        </Section>

        {b.hasReport ? (
          <Section title="Your report">
            {b.reportNote ? <T size={13} color={colors.ink2} style={{ marginBottom: 10 }} lh={19}>{b.reportNote}</T> : null}
            <Button title="Open report" icon={<FileText size={18} color={colors.white} />} disabled={busy} onPress={openReport} />
            <T size={12} color={colors.muted} style={{ marginTop: 8 }}>Opens in your phone’s viewer. Discuss results with your doctor.</T>
          </Section>
        ) : null}

        {b.agent ? (
          <Section title="Collection agent">
            <InfoRow label={b.agent.name} value={b.agent.phone} />
          </Section>
        ) : null}

        {prep.length && ['booked', 'agent_assigned'].includes(b.status) ? (
          <Section title="Before the collection">
            {prep.map((p) => <T key={p} size={13} color={colors.ink2} lh={20}>• {p}</T>)}
          </Section>
        ) : null}

        {payDue ? (
          <Section title="Payment">
            <Button title={`Pay ${rupees(b.totals.total)}`} disabled={busy} onPress={() => act(() => payForBooking('lab', b.id))} />
          </Section>
        ) : null}

        {b.status !== 'cancelled' ? (
          <Section title="Status">
            <Timeline steps={LAB_STEPS} current={b.status === 'report_ready' ? 5 : step.step} />
          </Section>
        ) : null}

        <Section title="Tests">
          {b.items.map((i) => <InfoRow key={i.test} label={i.name} value={rupees(i.price)} />)}
          {b.totals.memberDiscount ? <InfoRow label="Member discount" value={'− ' + rupees(b.totals.memberDiscount)} /> : null}
          {b.totals.collectionFee ? <InfoRow label="Home collection" value={rupees(b.totals.collectionFee)} /> : null}
          <InfoRow label={b.payment?.status === 'paid' ? 'Paid' : b.paymentMethod === 'cash' ? 'Cash at collection' : 'To pay'} value={rupees(b.totals.total)} bold />
        </Section>

        {['booked', 'agent_assigned'].includes(b.status) ? (
          <Section>
            <Button
              title="Cancel booking"
              variant="ghost"
              disabled={busy}
              onPress={() =>
                Alert.alert('Cancel booking?', 'You can cancel until the sample is collected.', [
                  { text: 'Keep booking', style: 'cancel' },
                  { text: 'Cancel booking', style: 'destructive', onPress: () => act(() => labApi.cancel(b.id, 'Cancelled by customer')) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
