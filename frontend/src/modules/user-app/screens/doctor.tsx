import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StatusBar, View } from '@/modules/app-kit/rn';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { ArrowUpDown, BadgeCheck, Calendar, Clock, Heart, MapPin, MessageSquare, Mic, MicOff, PhoneOff, Search, Share2, Stethoscope, SwitchCamera, Video, VideoOff } from 'lucide-react';
import T from '../components/T';
import { AppBar, Avatar, BottomBar, Button, Chip, ChipRow, EmptyState, IconButton, InfoRow, RadioDot, Rating, Section, StatusBadge } from '../components/ui';
import { PatientPicker } from '../components/pickers';
import BannerCarousel from '../components/BannerCarousel';
import { colors, radius, shadow } from '../theme';
import { doctors, nextDays, slotsFor, specialties } from '../data/catalog';
import { useStore } from '../store/AppStore';
import { rupees } from '../utils/format';
import { APPT_BADGE, doctorApi, localDay, time12, type Appointment, type DoctorSlots } from '../api/phase9';
import { payForBooking } from '../api/payments';
import { ApiError } from '../api/client';
import { useCatalogVersion } from '../api/catalog';

/* ---------------------------------------------------------- Doctor list */

export function FindDoctorScreen({ navigation, route }: any) {
  const [spec, setSpec] = useState<string>(route.params?.specialty ?? 'all');
  const [today, setToday] = useState(false);
  const [video, setVideo] = useState(false);
  const [sort, setSort] = useState<'relevance' | 'fee' | 'exp'>('relevance');
  const catalogVersion = useCatalogVersion();

  const list = useMemo(() => {
    let l = doctors.filter((d) => spec === 'all' || d.specialty === spec);
    if (today) l = l.filter((d) => d.next.startsWith('Available today'));
    if (sort === 'fee') l = [...l].sort((a, b) => (video ? a.feeVideo - b.feeVideo : a.feeClinic - b.feeClinic));
    if (sort === 'exp') l = [...l].sort((a, b) => b.exp - a.exp);
    return l;
  }, [spec, today, sort, video, catalogVersion]);

  const tabs = [{ id: 'all', label: 'All' }, ...specialties];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar
        title={spec === 'all' ? 'Find doctors' : specialties.find((s) => s.id === spec)?.label}
        subtitle={`Bengaluru · ${list.length} doctors`}
        border={false}
        right={
          <IconButton label="Search" onPress={() => navigation.navigate('Search')}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
              <Search size={19} color={colors.teal} />
            </View>
          </IconButton>
        }
      />
      <View style={{ backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line, ...shadow.card }}>
        <ChipRow style={{ paddingTop: 2, paddingBottom: 6 }}>
          {tabs.map((t) => (
            <Chip key={t.id} label={t.label} active={t.id === spec} onPress={() => setSpec(t.id)} />
          ))}
        </ChipRow>
        <ChipRow style={{ paddingTop: 4, paddingBottom: 12 }}>
          <Chip
            icon={<ArrowUpDown size={14} color={colors.ink2} />}
            label={sort === 'relevance' ? 'Sort: Relevance' : sort === 'fee' ? 'Sort: Lowest fee' : 'Sort: Experience'}
            onPress={() => setSort(sort === 'relevance' ? 'fee' : sort === 'fee' ? 'exp' : 'relevance')}
            style={{ backgroundColor: colors.surface2, borderColor: colors.surface2 }}
          />
          <Chip icon={<Clock size={14} color={today ? colors.white : colors.ink2} />} label="Available today" active={today} onPress={() => setToday((v) => !v)} />
          <Chip icon={<Video size={14} color={video ? colors.white : colors.ink2} />} label="Video consult" active={video} onPress={() => setVideo((v) => !v)} />
        </ChipRow>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: 28 }}>
        <BannerCarousel placement="doctor" navigation={navigation} style={{ marginHorizontal: -16 }} />
        {list.length === 0 ? (
          <EmptyState icon={<Stethoscope size={30} color={colors.teal} />} title="No doctors match these filters" text="Try turning off “Available today”." />
        ) : null}
        {list.map((d) => (
          <View key={d.id} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 12, ...shadow.card }}>
            <Pressable onPress={() => navigation.navigate('DoctorProfile', { id: d.id, mode: video ? 'video' : 'clinic' })} style={{ flexDirection: 'row', gap: 14 }}>
              <View>
                <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: colors.tealTint }}>
                  <Avatar source={d.photo} name={d.name} size={80} rounded="md" />
                </View>
                <View style={{ position: 'absolute', right: -5, bottom: -5, backgroundColor: colors.white, borderRadius: 12, padding: 1.5 }}>
                  <BadgeCheck size={20} color={colors.white} fill={colors.teal} />
                </View>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <T w="extrabold" size={16} numberOfLines={1}>{d.name}</T>
                <T w="semibold" size={13} color={colors.teal}>{d.role}</T>
                <T size={12} color={colors.muted} numberOfLines={1}>{d.degree.split(' (')[0]} · {d.exp} yrs exp</T>
                <View style={{ marginTop: 4 }}>
                  <Rating value={d.rating} reviews={d.reviews} />
                </View>
              </View>
            </Pressable>
            <View style={{ gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface2 }}>
              <IconLine icon={<MapPin size={15} color={colors.muted} />} text={`${d.clinic}, ${d.area} · ${d.distance}`} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                {d.next ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
                    <Clock size={15} color={colors.green} />
                    <T w="semibold" size={12.5} color={colors.green} numberOfLines={1} style={{ flexShrink: 1 }}>{d.next}</T>
                  </View>
                ) : <View />}
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
                  <T w="extrabold" size={15}>{rupees(video ? d.feeVideo : d.feeClinic)}</T>
                  <T size={11} color={colors.muted}>{video ? 'video' : 'clinic'} fee</T>
                </View>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Video consult" variant="soft" size="md" style={{ flex: 1, paddingHorizontal: 8 }} onPress={() => navigation.navigate('DoctorProfile', { id: d.id, mode: 'video' })} />
              <Button title="Book clinic visit" size="md" style={{ flex: 1, paddingHorizontal: 8 }} onPress={() => navigation.navigate('DoctorProfile', { id: d.id, mode: 'clinic' })} />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function IconLine({ icon, text, color }: { icon: React.ReactNode; text: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icon}
      <T w={color ? 'semibold' : 'regular'} size={13} color={color ?? colors.ink2} style={{ flex: 1 }} numberOfLines={1}>
        {text}
      </T>
    </View>
  );
}

/* -------------------------------------------------------- Doctor profile */

export function DoctorProfileScreen({ navigation, route }: any) {
  const d = doctors.find((x) => x.id === route.params.id)!;
  const [mode, setMode] = useState<'clinic' | 'video'>(route.params.mode ?? 'clinic');
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<string | null>(null);
  const [patient, setPatient] = useState('Self');
  const [saved, setSaved] = useState(false);
  const { user, family, addBooking, notify } = useStore();
  const days = useMemo(() => nextDays(7), []);
  const [live, setLive] = useState<DoctorSlots | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [pay, setPay] = useState<'online' | 'cash'>('online');
  const [placing, setPlacing] = useState(false);
  const date = localDay(days[day].date);
  // Real slots from the doctor's consulting hours (falls back to the built-in sample if the server is unreachable).
  useEffect(() => {
    setLoadingSlots(true);
    doctorApi
      .slots(d.id, date)
      .then(setLive)
      .catch(() => setLive(null))
      .finally(() => setLoadingSlots(false));
  }, [d.id, date]);
  const groups = live ? live.groups.map((g) => ({ name: g.name, slots: g.slots.map((s) => ({ label: time12(s.time), time: s.time, taken: s.taken })) })) : [];
  const free = groups.reduce((n, g) => n + g.slots.filter((s) => !s.taken).length, 0);
  const baseFee = live ? (mode === 'video' ? live.doctor.feeVideo : live.doctor.feeClinic) : mode === 'video' ? d.feeVideo : d.feeClinic;
  const discount = live ? live.memberDiscount[mode] : 0;
  const fee = baseFee - discount;
  const videoOff = live ? !live.doctor.offersVideo : false;

  useEffect(() => setSlot(null), [day]);
  useEffect(() => {
    if (videoOff && mode === 'video') setMode('clinic');
  }, [videoOff, mode]);

  const book = async () => {
    const chosen = groups.flatMap((g) => g.slots).find((s) => s.label === slot);
    if (!chosen) return;
    const person = patient === 'Self' ? { name: user?.name || 'Self', relation: 'Self' } : family.find((f) => f.name === patient);
    setPlacing(true);
    try {
      const a = await doctorApi.book({
        doctor: d.id,
        mode,
        date,
        time: chosen.time,
        patient: { name: person?.name || patient, age: Number((person as any)?.age) || undefined, gender: (person as any)?.gender || undefined, relation: person?.relation },
        paymentMethod: mode === 'video' ? 'online' : pay,
      });
      addBooking({
        id: a.id,
        service: 'doctor',
        title: d.name,
        subtitle: `${d.role} · ${mode === 'video' ? 'Video consultation' : d.clinic}`,
        when: `${days[day].label}, ${slot}`,
        status: 'Confirmed',
        amount: a.total,
        createdAt: Date.now(),
        meta: { serverId: a.id, code: a.code, doctorId: d.id, mode, slot, day: date, patient, method: a.paymentMethod },
      });
      notify({ title: 'Appointment booked', text: `${d.name} · ${days[day].label}, ${slot}`, service: 'doctor' });
      // Video consults are paid now so the room can open on time.
      if (a.paymentMethod === 'online') await payForBooking('doctor', a.id).catch(() => false);
      navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'AppointmentDetail', params: { id: a.id } }] });
    } catch (e) {
      const fe = e instanceof ApiError ? (e as any).fieldErrors : null;
      Alert.alert('Couldn’t book', (fe && (Object.values(fe)[0] as string)) || (e as Error).message);
      if (fe?.time) doctorApi.slots(d.id, date).then(setLive).catch(() => undefined);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar
        border={false}
        right={
          <View style={{ flexDirection: 'row' }}>
            <IconButton label="Share" onPress={() => Alert.alert('Share', `Share ${d.name}'s profile link (available after launch).`)}>
              <Share2 size={20} color={colors.ink} />
            </IconButton>
            <IconButton label={saved ? 'Remove from saved' : 'Save doctor'} onPress={() => setSaved((v) => !v)}>
              <Heart size={20} color={saved ? colors.red : colors.ink} fill={saved ? colors.red : 'transparent'} />
            </IconButton>
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <View style={{ backgroundColor: colors.white, paddingHorizontal: 16, paddingBottom: 16, gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Avatar source={d.photo} name={d.name} size={84} rounded="md" />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <T w="bold" size={19}>{d.name}</T>
                <BadgeCheck size={18} color={colors.white} fill={colors.teal} />
              </View>
              <T size={13} color={colors.ink2}>{d.role} · {d.degree}</T>
              <T size={13} color={colors.ink2}>Speaks {d.languages}</T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: radius.md }}>
            <Stat value={`${d.exp} yrs`} label="Experience" />
            <Stat value={`${d.rating} ★`} label={`${d.reviews} reviews`} border />
            <Stat value={d.exp > 15 ? '8,000+' : '5,000+'} label="Consultations" border />
          </View>
          <T size={13} color={colors.ink2} lh={19}>{d.about}</T>
        </View>

        <Section title="Book appointment">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(['clinic', 'video'] as const).map((m) => {
              const on = m === mode;
              return (
                <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={{ flex: 1, height: 60, borderRadius: radius.md, paddingHorizontal: 14, justifyContent: 'center', gap: 2, borderWidth: on ? 1.5 : 1, borderColor: on ? colors.teal : colors.lineStrong, backgroundColor: on ? colors.tealTint : colors.white }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {m === 'video' ? <Video size={16} color={on ? colors.tealDark : colors.ink} /> : <MapPin size={16} color={on ? colors.tealDark : colors.ink} />}
                    <T w="bold" size={14} color={on ? colors.tealDeep : colors.ink}>{m === 'video' ? 'Video consult' : 'Clinic visit'}</T>
                  </View>
                  <T w="semibold" size={12} color={colors.ink2}>{rupees(m === 'video' ? d.feeVideo : d.feeClinic)} fee</T>
                </Pressable>
              );
            })}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 14 }}>
            {days.map((dd, i) => {
              const on = i === day;
              return (
                <Pressable key={dd.key} onPress={() => setDay(i)} style={{ width: 112, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.teal : colors.white, borderWidth: on ? 0 : 1, borderColor: colors.lineStrong }}>
                  <T w="bold" size={13} color={on ? colors.white : colors.ink}>{dd.label}</T>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ gap: 14, marginTop: 16 }}>
            {groups.map((g) => {
              const open = g.slots.filter((s) => !s.taken).length;
              return (
                <View key={g.name} style={{ gap: 10 }}>
                  <T w="bold" size={13} color={colors.ink2}>
                    {g.name} <T size={13} color={colors.muted}>{open} slots</T>
                  </T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {g.slots.map((s) => {
                      const on = s.label === slot;
                      return (
                        <Pressable key={s.label} disabled={s.taken} onPress={() => setSlot(s.label)}
                          accessibilityState={{ disabled: s.taken, selected: on }}
                          style={{ width: '23.3%', height: 38, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: s.taken ? colors.surface2 : on ? colors.teal : colors.white, borderWidth: s.taken || on ? 0 : 1, borderColor: colors.tealLine }}>
                          <T w="semibold" size={12} color={s.taken ? colors.faint : on ? colors.white : colors.teal} style={s.taken ? { textDecorationLine: 'line-through' } : undefined}>{s.label}</T>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            {loadingSlots ? <ActivityIndicator color={colors.teal} /> : null}
            {!loadingSlots && free === 0 ? <T size={13} color={colors.muted}>{live ? 'No slots on this day. Try another day.' : 'Couldn’t load slots. Check your connection.'}</T> : null}
          </View>
        </Section>

        <Section title="Who is this appointment for?">
          <PatientPicker value={patient} onChange={setPatient} />
        </Section>

        {mode === 'clinic' ? (
          <Section title="Clinic">
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ width: 52, height: 52, borderRadius: 10, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
                <MapPin size={22} color={colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={14}>{d.clinic}</T>
                <T size={12} color={colors.muted}>{d.area}, Bengaluru · {d.distance}</T>
              </View>
            </View>
            {([['online', 'Pay now in the app'], ['cash', 'Pay at the clinic']] as const).map(([id, label]) => (
              <Pressable key={id} onPress={() => setPay(id)} accessibilityRole="radio" accessibilityState={{ checked: pay === id }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12 }}>
                <T w="semibold" size={14} style={{ flex: 1 }}>{label}</T>
                <RadioDot on={pay === id} />
              </Pressable>
            ))}
          </Section>
        ) : (
          <Section title="Video consultation">
            <T size={13} color={colors.ink2} lh={19}>Pay now to confirm. Your private video room opens here 15 minutes before the appointment.</T>
          </Section>
        )}
      </ScrollView>
      <BottomBar>
        <View style={{ flexShrink: 1 }}>
          <T size={12} color={colors.muted} numberOfLines={1}>{slot ? `${days[day].label}, ${slot}` : 'Select a time slot'}</T>
          <T w="extrabold" size={18}>{rupees(fee)}{discount ? <T size={12} color={colors.green}>{'  '}member price</T> : null}</T>
        </View>
        <Button title={placing ? 'Booking…' : 'Book appointment'} disabled={!slot || placing} onPress={book} style={{ flex: 1 }} />
      </BottomBar>
    </View>
  );
}

function Stat({ value, label, border }: { value: string; label: string; border?: boolean }) {
  return (
    <View style={{ flex: 1, paddingVertical: 10, alignItems: 'center', gap: 2, borderLeftWidth: border ? 1 : 0, borderLeftColor: colors.line }}>
      <T w="extrabold" size={15}>{value}</T>
      <T size={11} color={colors.muted}>{label}</T>
    </View>
  );
}

/* ---------------------------------------------------- Appointment detail */

export function AppointmentDetailScreen(props: any) {
  const { bookings } = useStore();
  const b = bookings.find((x) => x.id === props.route.params.id);
  return b?.meta.serverId || !b ? <LiveAppointment {...props} /> : <DemoAppointment {...props} />;
}

function LiveAppointment({ route }: any) {
  const { updateBooking } = useStore();
  const id: string = route.params.id;
  const [a, setA] = useState<Appointment | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      doctorApi
        .get(id)
        .then((x) => {
          setA(x);
          setError('');
          updateBooking(x.id, { status: APPT_BADGE[x.status] });
        })
        .catch((e) => setError(e.message)),
    [id, updateBooking],
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 30000); // the video link appears 15 minutes before the start
    return () => clearInterval(t);
  }, [load]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!a) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Appointment" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={colors.teal} />}</View>
      </View>
    );
  }
  const start = new Date(a.startAt);
  const when = `${start.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time12(a.time)}`;
  const paid = a.payment?.status === 'paid';
  const video = a.mode === 'video';
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Appointment" subtitle={a.code} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Avatar name={a.doctor.name} size={64} rounded="md" />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="bold" size={17}>{a.doctor.name}</T>
              <T size={13} color={colors.ink2}>{a.doctor.role}</T>
              <View style={{ marginTop: 4 }}><StatusBadge status={APPT_BADGE[a.status]} /></View>
            </View>
          </View>
          <View style={{ marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.tealTint, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Calendar size={18} color={colors.tealDark} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={14} color={colors.tealDeep}>{when}</T>
              <T size={12} color={colors.tealDark}>{video ? 'Video consultation' : [a.doctor.clinic, a.doctor.area].filter(Boolean).join(', ')}</T>
            </View>
          </View>
          {a.cancelReason ? <T size={13} color={colors.redText} style={{ marginTop: 10 }}>{a.cancelReason}</T> : null}
        </Section>

        {video && a.status === 'booked' ? (
          <Section title="Video room">
            {a.videoUrl ? (
              <Button title="Join video consultation" icon={<Video size={18} color={colors.white} />} onPress={() => Linking.openURL(a.videoUrl!)} />
            ) : (
              <T size={13} color={colors.ink2} lh={19}>
                {paid ? `The room opens here at ${new Date(a.videoOpensAt!).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}, 15 minutes before your appointment.` : 'Pay to confirm — the room opens here 15 minutes before your appointment.'}
              </T>
            )}
          </Section>
        ) : null}

        {a.doctorNotes ? (
          <Section title="Doctor’s notes">
            <T size={13} color={colors.ink2} lh={20}>{a.doctorNotes}</T>
          </Section>
        ) : null}

        <Section title="Payment">
          <InfoRow label="Consultation fee" value={rupees(a.fee)} />
          {a.memberDiscount ? <InfoRow label="Member discount" value={'− ' + rupees(a.memberDiscount)} /> : null}
          <InfoRow label={paid ? 'Paid' : a.paymentMethod === 'cash' ? 'Pay at the clinic' : 'To pay'} value={rupees(a.total)} bold />
          {!paid && a.status === 'booked' && a.paymentMethod === 'online' ? <Button title={`Pay ${rupees(a.total)}`} disabled={busy} style={{ marginTop: 10 }} onPress={() => act(() => payForBooking('doctor', a.id))} /> : null}
        </Section>

        {a.status === 'booked' ? (
          <Section>
            <Button
              title="Cancel appointment"
              variant="ghost"
              disabled={busy}
              onPress={() =>
                Alert.alert('Cancel appointment?', paid ? 'Online payments are refunded to the original method.' : 'The slot will be released.', [
                  { text: 'Keep it', style: 'cancel' },
                  { text: 'Cancel appointment', style: 'destructive', onPress: () => act(() => doctorApi.cancel(a.id, 'Cancelled by patient')) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}

function DemoAppointment({ navigation, route }: any) {
  const { bookings, updateBooking, notify } = useStore();
  const b = bookings.find((x) => x.id === route.params.id);
  if (!b) return null;
  const d = doctors.find((x) => x.id === b.meta.doctorId)!;
  const video = b.meta.mode === 'video';
  const active = b.status === 'Confirmed';

  const cancel = () =>
    Alert.alert('Cancel appointment?', 'Your payment will be refunded to the original method in 5–7 days.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel appointment',
        style: 'destructive',
        onPress: () => {
          updateBooking(b.id, { status: 'Cancelled' });
          notify({ title: 'Appointment cancelled', text: `${d.name} · ${b.when}`, service: 'doctor' });
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Appointment" subtitle={b.id} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <Avatar source={d.photo} name={d.name} size={64} rounded="md" />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="bold" size={17}>{d.name}</T>
              <T size={13} color={colors.ink2}>{d.role}</T>
              <View style={{ marginTop: 4 }}><StatusBadge status={b.status} /></View>
            </View>
          </View>
          <View style={{ marginTop: 14, padding: 12, borderRadius: radius.md, backgroundColor: colors.tealTint, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Calendar size={18} color={colors.tealDark} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={14} color={colors.tealDeep}>{b.when}</T>
              <T size={12} color={colors.tealDark}>{video ? 'Video consultation in the app' : `${d.clinic}, ${d.area}`}</T>
            </View>
          </View>
          {active ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              {video ? (
                <Button title="Join video call" icon={<Video size={18} color={colors.white} />} style={{ flex: 1 }} onPress={() => navigation.navigate('VideoCall', { id: b.id })} />
              ) : (
                <Button title="Get directions" icon={<MapPin size={18} color={colors.white} />} style={{ flex: 1 }} onPress={() => Alert.alert('Directions', 'Opens Google Maps once the Maps key is configured.')} />
              )}
            </View>
          ) : null}
        </Section>
        <Section title="Details">
          <InfoRow label="Patient" value={b.meta.patient ?? 'Self'} />
          <InfoRow label="Consultation" value={video ? 'Video' : 'Clinic visit'} />
          <InfoRow label="Amount" value={b.meta.method === 'cash' ? `${rupees(b.amount)} at clinic` : `${rupees(b.amount)} paid`} />
          <InfoRow label="Booking ID" value={b.id} />
        </Section>
        <Section title="Before your visit">
          <T size={13} color={colors.ink2} lh={20}>
            • Keep previous prescriptions and reports handy.{'\n'}• {video ? 'Join from a quiet place with a stable internet connection.' : 'Reach 10 minutes early for registration.'}{'\n'}• You can upload reports from the Health tab.
          </T>
        </Section>
        {active ? (
          <Section>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Reschedule" variant="ghost" style={{ flex: 1 }} onPress={() => { updateBooking(b.id, { status: 'Cancelled' }); navigation.replace('DoctorProfile', { id: d.id, mode: b.meta.mode }); }} />
              <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={cancel} />
            </View>
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------ Video call */

export function VideoCallScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { bookings, updateBooking } = useStore();
  const b = bookings.find((x) => x.id === route.params.id)!;
  const d = doctors.find((x) => x.id === b.meta.doctorId)!;
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [secs, setSecs] = useState(0);
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    const j = setTimeout(() => setJoined(true), 2500);
    return () => clearTimeout(j);
  }, []);
  useEffect(() => {
    if (!joined) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [joined]);

  const end = () => {
    if (joined) updateBooking(b.id, { status: 'Completed' });
    navigation.goBack();
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#0E1426' }}>
      <StatusBar barStyle="light-content" />
      {d.photo ? <Image source={d.photo} style={{ position: 'absolute', width: '100%', height: '100%', opacity: joined ? 0.95 : 0.25 }} resizeMode="cover" blurRadius={joined ? 0 : 12} /> : null}
      <View style={{ position: 'absolute', top: insets.top + 12, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, padding: 10, borderRadius: radius.md, backgroundColor: 'rgba(14,20,38,0.6)' }}>
          <T w="bold" size={15} color={colors.white}>{d.name}</T>
          <T size={12} color="#C9CCDA">{joined ? `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')} · End-to-end encrypted` : 'Waiting for the doctor to join…'}</T>
        </View>
      </View>
      <View style={{ position: 'absolute', right: 16, top: insets.top + 90, width: 104, height: 148, borderRadius: radius.md, backgroundColor: cam ? '#2B3557' : '#1A2036', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)' }}>
        {cam ? <T w="bold" size={13} color="#C9CCDA">You</T> : <VideoOff size={22} color="#C9CCDA" />}
      </View>
      <View style={{ position: 'absolute', bottom: insets.bottom + 28, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
        <RoundBtn label={mic ? 'Mute' : 'Unmute'} onPress={() => setMic((v) => !v)} light={!mic}>{mic ? <Mic size={22} color={colors.white} /> : <MicOff size={22} color={colors.ink} />}</RoundBtn>
        <RoundBtn label={cam ? 'Camera off' : 'Camera on'} onPress={() => setCam((v) => !v)} light={!cam}>{cam ? <Video size={22} color={colors.white} /> : <VideoOff size={22} color={colors.ink} />}</RoundBtn>
        <RoundBtn label="Flip camera" onPress={() => {}}><SwitchCamera size={22} color={colors.white} /></RoundBtn>
        <RoundBtn label="Chat" onPress={() => Alert.alert('Chat', 'In-call chat will connect with the video provider.')}><MessageSquare size={22} color={colors.white} /></RoundBtn>
        <Pressable onPress={end} accessibilityLabel="End call" style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' }}>
          <PhoneOff size={24} color={colors.white} />
        </Pressable>
      </View>
    </View>
  );
}

function RoundBtn({ children, label, onPress, light }: { children: React.ReactNode; label: string; onPress: () => void; light?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: light ? colors.white : 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
      {children}
    </Pressable>
  );
}

