import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { BadgeCheck, CheckCircle2, ChevronRight, Circle, Phone, ShieldCheck, Star } from 'lucide-react-native';
import T from '../components/T';
import { AppBar, Avatar, BottomBar, Button, InfoRow, RadioDot, Rating, Section, StatusBadge, Timeline } from '../components/ui';
import { AddressSummary, PatientPicker } from '../components/pickers';
import { Fade } from '../components/brand';
import BannerCarousel from '../components/BannerCarousel';
import { content } from '../api/content';
import { pictureSource } from '../api/pictures';
import { colors, radius, service } from '../theme';
import { caretakers, images, nextDays, nursingServices } from '../data/catalog';
import { rupees } from '../utils/format';
import { useStore } from '../store/AppStore';
import { NURSING_STEP, nursingApi, type Caretaker, type NursingBooking } from '../api/nursing';
import { getUserSocket } from '../api/ambulance';
import { payForBooking } from '../api/payments';
import { ApiError } from '../api/client';
import { useCatalogVersion } from '../api/catalog';

const S = service.nursing;

export function NursingHomeScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Nursing & caretakers" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <View style={{ backgroundColor: colors.white, padding: 16 }}>
          <View style={{ height: 150, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: S.bg }}>
            <Image source={pictureSource(content('user.nursing.image'))} style={{ position: 'absolute', right: 0, width: '62%', height: '100%' }} resizeMode="cover" />
            <Fade color={S.bg} stops={[0.4, 0.75]} />
            <View style={{ position: 'absolute', left: 16, top: 16, width: 180, gap: 6 }}>
              <T w="extrabold" size={20} color={S.text} lh={24}>{content('user.nursing.title')}</T>
              <T size={12} color={S.text} lh={17}>{content('user.nursing.text')}</T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 14 }}>
            {content('user.nursing.points').map((t) => (
              <View key={t} style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <ShieldCheck size={15} color={S.fg} />
                <T w="semibold" size={11} color={colors.ink2} style={{ flex: 1 }}>{t}</T>
              </View>
            ))}
          </View>
        </View>
        <BannerCarousel placement="nursing" navigation={navigation} style={{ marginVertical: 8 }} />
        <Section title="Choose a service">
          {nursingServices.map((s, i) => (
            <Pressable key={s.id} onPress={() => navigation.navigate('NursingService', { id: s.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: i === nursingServices.length - 1 ? 0 : 1, borderBottomColor: '#EEF0EF' }}>
              <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: S.bg, alignItems: 'center', justifyContent: 'center' }}>
                <T w="extrabold" size={16} color={S.fg}>{s.name[0]}</T>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T w="bold" size={15}>{s.name}</T>
                <T size={12} color={colors.muted}>{s.short}</T>
                <T w="semibold" size={12} color={S.text}>From {rupees(Math.min(...s.packages.map((p) => p.price)))}</T>
              </View>
              <ChevronRight size={18} color={colors.faint} />
            </Pressable>
          ))}
        </Section>
      </ScrollView>
    </View>
  );
}

const NURSING_TIMES = ['7:00 AM', '8:00 AM', '9:00 AM', '10:00 AM', '6:00 PM', '8:00 PM'];

function slotDateOf(dayDate: Date, timeLabel: string) {
  const [hm, ap] = timeLabel.split(' ');
  const [h, m] = hm.split(':').map(Number);
  const d = new Date(dayDate);
  d.setHours((h % 12) + (ap === 'PM' ? 12 : 0), m, 0, 0);
  return d;
}

const slotAvailable = (dayDate: Date, timeLabel: string) => slotDateOf(dayDate, timeLabel).getTime() >= Date.now() + 65 * 60000;

export function NursingServiceScreen({ navigation, route }: any) {
  const catalogVersion = useCatalogVersion();
  const s = nursingServices.find((x) => x.id === route.params.id)!;
  const [pkg, setPkg] = useState(s.packages[0].id);
  const { user, family, addresses, addressId, addBooking, notify } = useStore();
  const [team, setTeam] = useState<Caretaker[] | null>(null);
  const [ct, setCt] = useState<string | null>(null); // null = nearest available
  const [pay, setPay] = useState<'online' | 'cash'>('online');
  const [placing, setPlacing] = useState(false);
  const [bookError, setBookError] = useState('');
  const [day, setDay] = useState(1);
  const [time, setTime] = useState('8:00 AM');
  const [patient, setPatient] = useState('Self');
  const [notes, setNotes] = useState('');
  const days = useMemo(() => nextDays(6), [catalogVersion]);
  const p = s.packages.find((x) => x.id === pkg)!;
  const c = team?.find((x) => x.id === ct);
  useEffect(() => {
    nursingApi.caretakers(s.id).then(setTeam).catch(() => setTeam([]));
  }, [s.id]);

  // Keep selected slot >= ~1 hour from now so bookings never fail with 422.
  useEffect(() => {
    const selectedDay = days[day];
    if (!selectedDay || slotAvailable(selectedDay.date, time)) return;
    const nextTime = NURSING_TIMES.find((t) => slotAvailable(selectedDay.date, t));
    if (nextTime) setTime(nextTime);
    else if (day === 0 && days[1]) {
      setDay(1);
      setTime('8:00 AM');
    }
  }, [days, day, time]);

  const startAt = () => slotDateOf(days[day].date, time);

  const book = async () => {
    setBookError('');
    const addr = addresses.find((a) => a.id === addressId);
    if (!addr) {
      setBookError('Choose an address where the care is needed.');
      Alert.alert('Add an address', 'Choose where the care is needed.');
      return;
    }
    if (addr.line.trim().length < 5 || addr.city.trim().length < 2) {
      setBookError('Please update your address (street needs 5+ characters, city needs 2+).');
      Alert.alert('Check address', 'Enter a complete street address and city.');
      return;
    }
    const person = patient === 'Self' ? { name: user?.name || 'Self', relation: 'Self' } : family.find((f) => f.name === patient);
    const patientName = (person?.name || patient).trim();
    if (patientName.length < 2) {
      setBookError('Enter the patient’s full name (at least 2 characters).');
      Alert.alert('Check patient name', 'Enter the patient’s full name (at least 2 characters).');
      return;
    }
    if (!slotAvailable(days[day].date, time)) {
      setBookError('Choose a start time at least 1 hour from now.');
      Alert.alert('Choose another time', 'Start time must be at least 1 hour from now.');
      return;
    }
    setPlacing(true);
    try {
      // The chosen address's own point (the server geocodes the address when there is none) — not the phone's GPS,
      // which is wrong when ordering for another address.
      const location = addr.location ?? null;
      const b = await nursingApi.create({
        service: s.id,
        package: p.id,
        startAt: startAt().toISOString(),
        caretakerId: ct ?? undefined,
        patient: { name: patientName, age: Number((person as any)?.age) || undefined, gender: (person as any)?.gender || undefined, relation: person?.relation },
        notes: notes.trim(),
        address: { label: addr.label, line: addr.line.trim(), area: addr.area.trim(), city: addr.city.trim(), pincode: addr.pincode.trim(), location: location ?? undefined },
        paymentMethod: pay,
      });
      addBooking({
        id: b.id,
        service: 'nursing',
        title: `${s.name} · ${p.label}`,
        subtitle: `${b.code} · for ${patient === 'Self' ? 'you' : patient}`,
        when: `${days[day].label}, ${time}`,
        status: 'Confirmed',
        amount: b.amount,
        createdAt: Date.now(),
        meta: { serverId: b.id, code: b.code, serviceId: s.id, method: pay },
      });
      notify({ title: 'Booking placed', text: `${b.code} · finding your caretaker`, service: 'nursing' });
      navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'NursingTracking', params: { id: b.id } }] });
    } catch (e) {
      const fe = e instanceof ApiError ? (e as any).fieldErrors : null;
      const msg = (fe && (Object.values(fe)[0] as string)) || (e as Error).message;
      setBookError(msg);
      Alert.alert('Couldn’t book', msg);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={s.name} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <T size={13} color={colors.ink2} lh={20}>{s.about}</T>
        </Section>
        <Section title="Choose a plan">
          {s.packages.map((x) => {
            const on = x.id === pkg;
            return (
              <Pressable key={x.id} onPress={() => setPkg(x.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginBottom: 8, borderRadius: radius.md, borderWidth: on ? 1.5 : 1, borderColor: on ? S.fg : colors.lineStrong, backgroundColor: on ? '#F6F4FE' : colors.white }}>
                <RadioDot on={on} />
                <View style={{ flex: 1 }}>
                  <T w="bold" size={14}>{x.label}</T>
                  <T size={12} color={colors.muted}>{x.note}</T>
                </View>
                <T w="extrabold" size={15}>{rupees(x.price)}</T>
              </Pressable>
            );
          })}
        </Section>
        <Section title="Choose a caretaker">
          <Pressable onPress={() => setCt(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 8, borderRadius: radius.md, borderWidth: ct == null ? 1.5 : 1, borderColor: ct == null ? S.fg : colors.lineStrong }}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={14}>Nearest available</T>
              <T size={12} color={colors.muted}>Fastest — we match a verified caretaker near you</T>
            </View>
            <RadioDot on={ct == null} />
          </Pressable>
          {team == null ? <ActivityIndicator color={S.fg} /> : null}
          {team?.map((x) => {
            const on = x.id === ct;
            return (
              <Pressable key={x.id} onPress={() => setCt(x.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 8, borderRadius: radius.md, borderWidth: on ? 1.5 : 1, borderColor: on ? S.fg : colors.lineStrong, opacity: x.available ? 1 : 0.6 }}>
                <Avatar name={x.name} size={52} rounded="md" />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <T w="bold" size={14}>{x.name}</T>
                    <BadgeCheck size={16} color={colors.white} fill={S.fg} />
                  </View>
                  <T size={12} color={colors.muted}>{x.title} · {x.experienceYears} yrs{x.languages.length ? ` · ${x.languages.join(', ')}` : ''}</T>
                  {x.rating != null ? <Rating value={x.rating} reviews={x.reviews} /> : <T size={12} color={colors.muted}>New on Lifeline 360</T>}
                  {!x.available ? <T size={11.5} color={colors.amberText}>Not taking requests right now — we’ll find someone else if needed</T> : null}
                </View>
                <RadioDot on={on} />
              </Pressable>
            );
          })}
        </Section>
        <Section title="Start date & time">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((d, i) => (
              <Pressable key={d.key} onPress={() => setDay(i)} style={{ paddingHorizontal: 14, height: 44, borderRadius: radius.md, justifyContent: 'center', backgroundColor: i === day ? colors.teal : colors.white, borderWidth: i === day ? 0 : 1, borderColor: colors.lineStrong }}>
                <T w="bold" size={13} color={i === day ? colors.white : colors.ink}>{d.label}</T>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {NURSING_TIMES.map((t) => {
              const ok = slotAvailable(days[day].date, t);
              const on = t === time;
              return (
                <Pressable
                  key={t}
                  disabled={!ok}
                  onPress={() => {
                    setBookError('');
                    setTime(t);
                  }}
                  style={{ width: '31.5%', height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.teal : colors.white, borderWidth: on ? 0 : 1, borderColor: ok ? colors.tealLine : colors.line, opacity: ok ? 1 : 0.4 }}>
                  <T w="semibold" size={13} color={on ? colors.white : ok ? colors.teal : colors.muted}>{t}</T>
                </Pressable>
              );
            })}
          </View>
          {bookError ? <T size={12.5} color={colors.redText} style={{ marginTop: 10 }}>{bookError}</T> : null}
        </Section>
        <Section title="Patient">
          <PatientPicker value={patient} onChange={setPatient} />
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Care notes: condition, medicines, mobility, diet (optional)"
            placeholderTextColor={colors.faint}
            multiline
            style={{ marginTop: 12, minHeight: 84, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, padding: 12, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: colors.ink, textAlignVertical: 'top' }}
          />
        </Section>
        <Section title="Service address">
          <AddressSummary />
        </Section>
        <Section title="Payment">
          {([['online', 'Pay online after the shift', 'UPI, card or net banking in the app'], ['cash', 'Cash to the caretaker', 'Pay at the end of the shift']] as const).map(([id, label, note]) => (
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
          <T size={12} color={colors.muted}>{p.label}</T>
          <T w="extrabold" size={18}>{rupees(p.price)}</T>
        </View>
        <Button title={placing ? 'Booking…' : 'Book now'} disabled={placing} style={{ flex: 1 }} onPress={book} />
      </BottomBar>
    </View>
  );
}

/* ---------------------------------------------------------- Live tracking */

const NURSING_STEPS = [
  { title: 'Booking placed', note: 'Matching a verified caretaker' },
  { title: 'Caretaker confirmed', note: 'You’ll see their name here' },
  { title: 'On the way', note: 'Heading to your address' },
  { title: 'Care in progress', note: 'Checked in at your address' },
  { title: 'Shift complete', note: 'Give the code to close the shift' },
];

export function NursingTrackingScreen({ navigation, route }: any) {
  const { updateBooking, notify } = useStore();
  const id: string = route.params.id;
  const [b, setB] = useState<NursingBooking | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState('');
  const lastStatus = useRef<string | null>(null);
  const terminalRef = useRef(false);

  const apply = useCallback(
    (next: NursingBooking) => {
      if (lastStatus.current && lastStatus.current !== next.status && ['accepted', 'in_progress', 'completed', 'no_caretaker'].includes(next.status)) {
        notify({ title: NURSING_STEP[next.status].title, text: `${next.service.name} · ${next.code}`, service: 'nursing' });
      }
      lastStatus.current = next.status;
      terminalRef.current = ['completed', 'cancelled', 'no_caretaker'].includes(next.status);
      setB(next);
      updateBooking(next.id, { status: NURSING_STEP[next.status].badge, subtitle: next.caretaker?.name ? `${next.code} · ${next.caretaker.name}` : next.code });
    },
    [notify, updateBooking],
  );
  const load = useCallback(
    () =>
      nursingApi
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
    const sock = getUserSocket();
    const onNursingUpdate = (next: NursingBooking) => {
      if (next?.id === id) apply(next);
    };
    sock.on('nursing:update', onNursingUpdate);
    const t = setInterval(() => {
      if (!terminalRef.current) load();
    }, 8000);
    return () => {
      sock.off('nursing:update', onNursingUpdate);
      clearInterval(t);
    };
  }, [id, load, apply]);

  const act = async (fn: () => Promise<NursingBooking | boolean>) => {
    setBusy(true);
    try {
      const r = await fn();
      if (typeof r === 'object') apply(r);
      else await load();
    } catch (e) {
      Alert.alert('Something went wrong', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!b) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Care booking" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={S.fg} />}</View>
      </View>
    );
  }
  const step = NURSING_STEP[b.status];
  const stopped = b.status === 'cancelled' || b.status === 'no_caretaker';
  const canCancel = ['searching', 'requested', 'accepted', 'on_the_way', 'no_caretaker'].includes(b.status);
  const payDue = b.status === 'completed' && b.paymentMethod === 'online' && b.payment?.status !== 'paid';
  const start = new Date(b.startAt);
  const done = b.tasks.filter((x) => x.done).length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Care booking" subtitle={b.code} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{step.title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>
                {b.service.name} · {b.package.label} · {start.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}, {start.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
              </T>
              {b.status === 'cancelled' && b.cancelReason ? <T size={13} color={colors.redText} style={{ marginTop: 4 }}>{b.cancelReason}</T> : null}
              {b.status === 'no_caretaker' ? <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{b.noMatchReason || 'Everyone nearby is booked for that time. Try again or pick another time.'}</T> : null}
            </View>
            <StatusBadge status={step.badge} />
          </View>
        </Section>

        {b.caretaker?.name ? (
          <Section title="Your caretaker">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={b.caretaker.name} size={48} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={15}>{b.caretaker.name}</T>
                <T size={12} color={colors.muted}>{b.caretaker.title || 'Verified caretaker'}</T>
              </View>
              {['accepted', 'on_the_way', 'in_progress'].includes(b.status) ? (
                <Button title="Call" size="sm" icon={<Phone size={14} color={colors.white} />} onPress={() => navigation.navigate('Call', { name: b.caretaker!.name, role: b.caretaker!.title || 'Caretaker', call: { service: 'nursing', bookingId: b.id } })} />
              ) : null}
            </View>
          </Section>
        ) : null}

        {b.completionOtp ? (
          <Section title="Shift completion code">
            <T w="extrabold" size={32} center style={{ letterSpacing: 10 }}>{b.completionOtp}</T>
            <T size={12.5} color={colors.muted} center style={{ marginTop: 4 }}>Give this code to the caretaker only when the shift is over.</T>
          </Section>
        ) : null}

        {b.status === 'in_progress' || b.status === 'completed' ? (
          <Section title={`Care tasks · ${done} of ${b.tasks.length}`}>
            {b.tasks.map((x) => (
              <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                {x.done ? <CheckCircle2 size={18} color={colors.green} /> : <Circle size={18} color={colors.faint} />}
                <T size={13.5} color={x.done ? colors.ink : colors.muted} style={{ flex: 1 }}>{x.label}</T>
                <T size={11.5} color={colors.muted}>{x.time}</T>
              </View>
            ))}
            {b.shiftNotes ? <T size={13} color={colors.ink2} style={{ marginTop: 8 }} lh={19}>Caretaker’s notes: {b.shiftNotes}</T> : null}
          </Section>
        ) : null}

        {payDue ? (
          <Section title="Payment">
            <Button title={`Pay ${rupees(b.amount)}`} disabled={busy} onPress={() => act(() => payForBooking('nursing', b.id))} />
          </Section>
        ) : null}

        {b.status === 'completed' ? (
          <Section title={b.rating ? 'Your rating' : 'Rate the care'}>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
              {[1, 2, 3, 4, 5].map((n) => {
                const on = (b.rating?.stars ?? stars) >= n;
                return (
                  <Pressable key={n} disabled={!!b.rating} accessibilityLabel={`${n} stars`} onPress={() => setStars(n)}>
                    <Star size={32} color={on ? '#F5A623' : colors.faint} fill={on ? '#F5A623' : 'transparent'} />
                  </Pressable>
                );
              })}
            </View>
            {b.rating ? (
              b.rating.text ? <T size={13} color={colors.ink2} center style={{ marginTop: 8 }}>{b.rating.text}</T> : null
            ) : (
              <>
                <TextInput value={review} onChangeText={setReview} placeholder="What went well? (optional)" placeholderTextColor={colors.faint} multiline style={{ marginTop: 12, minHeight: 70, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, padding: 12, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: colors.ink, textAlignVertical: 'top' }} />
                <Button title="Submit rating" disabled={!stars || busy} style={{ marginTop: 10 }} onPress={() => act(() => nursingApi.rate(b.id, stars, review.trim() || undefined))} />
              </>
            )}
          </Section>
        ) : null}

        {!stopped ? (
          <Section title="Status">
            <Timeline steps={NURSING_STEPS} current={b.status === 'completed' ? 5 : step.step} />
          </Section>
        ) : null}

        <Section title="Details">
          <InfoRow label="Patient" value={[b.patient.name, b.patient.age ? `${b.patient.age} yrs` : ''].filter(Boolean).join(', ')} />
          <InfoRow label="Hours" value={b.days > 1 ? `${b.hours} h/day · ${b.days} days` : `${b.hours} hours`} />
          <InfoRow label={b.payment?.status === 'paid' ? 'Paid' : b.paymentMethod === 'cash' ? 'Cash to caretaker' : 'Pay after the shift'} value={rupees(b.amount)} bold />
        </Section>

        {b.status === 'no_caretaker' ? (
          <Section>
            <Button title="Try again" disabled={busy} onPress={() => act(() => nursingApi.retry(b.id))} />
          </Section>
        ) : null}
        {canCancel ? (
          <Section>
            <Button
              title="Cancel booking"
              variant="ghost"
              disabled={busy}
              onPress={() =>
                Alert.alert('Cancel booking?', 'You can cancel until the caretaker checks in.', [
                  { text: 'Keep booking', style: 'cancel' },
                  { text: 'Cancel booking', style: 'destructive', onPress: () => act(() => nursingApi.cancel(b.id, 'Cancelled by customer')) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
