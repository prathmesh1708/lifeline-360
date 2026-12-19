import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from '@/modules/app-kit/rn';
import { useFocusEffect } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { Building2, CalendarX, ChevronRight, FileText } from 'lucide-react';
import T from '../components/T';
import { AppBar, Avatar, Button, Chip, EmptyState, InfoRow, Section, Segmented, ServiceBadge, StatusBadge, Timeline } from '../components/ui';
import { DuoIcon } from '../components/brand';
import { colors, radius, service, ServiceKey } from '../theme';
import { caretakers, doctors, labItems } from '../data/catalog';
import { Booking, useStore } from '../store/AppStore';
import { rupees } from '../utils/format';
import { ambulanceApi, type AmbulanceBooking } from '../api/ambulance';
import { MEDICINE_STEP, medicineApi } from '../api/medicine';
import { NURSING_STEP, nursingApi } from '../api/nursing';
import { HOSPITAL_STEP, hospitalApi } from '../api/hospital';
import { APPT_BADGE, BLOOD_BADGE, LAB_STEP, bloodApi, doctorApi, labApi, time12 } from '../api/phase9';

const dayLabel = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

const DONE = ['Completed', 'Delivered', 'Cancelled', 'Rejected', 'Report ready', 'Declined', 'Missed'];

export function openBooking(nav: any, b: Booking) {
  if (b.service === 'doctor') nav.navigate('AppointmentDetail', { id: b.id });
  else if (b.service === 'medicine') nav.navigate('OrderTracking', { id: b.id });
  else if (b.service === 'nursing' && b.meta?.serverId) nav.navigate('NursingTracking', { id: b.id });
  else if (b.service === 'blood') nav.navigate('BloodStatus', { id: b.id });
  else if (b.service === 'hospital') nav.navigate('HospitalRequestStatus', { id: b.meta?.serverId ?? b.id });
  else if (b.service === 'ambulance') {
    const stage = b.meta?.stage;
    if (b.status === 'Completed' || b.status === 'Cancelled') nav.navigate('BookingDetail', { id: b.id });
    else if (stage === 'searching' || stage === 'no_driver' || b.status === 'Finding ambulance' || b.status === 'No ambulance free') nav.navigate('AmbulanceSearching', { id: b.id });
    else nav.navigate('AmbulanceTracking', { id: b.id });
  }
  else if (b.service === 'lab' && b.meta?.serverId) nav.navigate('LabTracking', { id: b.id });
  else if (b.service === 'lab' && b.status === 'Report ready') nav.navigate('ReportView', { id: b.id });
  else if (b.service === 'membership') nav.navigate('Membership');
  else nav.navigate('BookingDetail', { id: b.id });
}

const AMB_LABEL: Record<AmbulanceBooking['status'], string> = {
  searching: 'Finding ambulance',
  accepted: 'On the way',
  arrived: 'Arrived',
  on_board: 'To hospital',
  reached: 'At hospital',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_driver: 'No ambulance free',
};

export function BookingsScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user, bookings, upsertBookings } = useStore();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [filter, setFilter] = useState<ServiceKey | 'all'>('all');

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      Promise.allSettled([ambulanceApi.list(), nursingApi.list(), medicineApi.list(), hospitalApi.requests(), labApi.list(), doctorApi.list(), bloodApi.list()]).then(([amb, nur, med, hosp, lab, doc, blood]) => {
        const synced: Booking[] = [];
        if (amb.status === 'fulfilled') {
          for (const b of amb.value) {
            synced.push({
              id: b.code,
              service: 'ambulance',
              title: `${b.ambulanceTypeName} ambulance`,
              subtitle: `To ${b.hospital?.name || 'hospital'}`,
              when: 'Now',
              status: AMB_LABEL[b.status],
              amount: b.fare?.final ?? null,
              createdAt: Date.parse(b.createdAt) || Date.now(),
              meta: { serverId: b.id, typeId: b.ambulanceType, hospitalId: b.hospital?.code, pickup: b.pickup?.address, stage: b.status, driver: b.driver?.name },
            });
          }
        }
        if (nur.status === 'fulfilled') {
          for (const b of nur.value) {
            synced.push({
              id: b.id,
              service: 'nursing',
              title: `${b.service.name} · ${b.package.label}`,
              subtitle: b.caretaker?.name ? `${b.code} · ${b.caretaker.name}` : b.code,
              when: new Date(b.startAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
              status: NURSING_STEP[b.status].badge,
              amount: b.amount,
              createdAt: Date.parse(b.createdAt) || Date.now(),
              meta: { serverId: b.id, code: b.code, serviceId: b.service.code, method: b.paymentMethod },
            });
          }
        }
        if (med.status === 'fulfilled') {
          for (const o of med.value) {
            synced.push({
              id: o.id,
              service: 'medicine',
              title: o.items.length ? `Medicine order · ${o.items.length} item${o.items.length > 1 ? 's' : ''}` : 'Prescription medicine order',
              subtitle: o.vendor?.name ? `${o.code} · ${o.vendor.name}` : o.code,
              when: MEDICINE_STEP[o.status].title,
              status: MEDICINE_STEP[o.status].badge,
              amount: o.totals.total,
              createdAt: Date.parse(o.createdAt) || Date.now(),
              meta: { serverId: o.id, code: o.code, method: o.paymentMethod === 'cod' ? 'cash' : 'online' },
            });
          }
        }
        if (hosp.status === 'fulfilled') {
          for (const r of hosp.value) {
            synced.push({
              id: r.id,
              service: 'hospital',
              title: `Admission · ${r.speciality || 'General'}`,
              subtitle: `${r.code} · ${r.hospital.name}`,
              when: r.response?.admitDate || r.preferredDate || HOSPITAL_STEP[r.status].title,
              status: HOSPITAL_STEP[r.status].badge,
              amount: null,
              createdAt: Date.parse(r.createdAt) || Date.now(),
              meta: { serverId: r.id, code: r.code, hospital: r.hospital.name, speciality: r.speciality, patient: r.patient?.name },
            });
          }
        }
        if (lab.status === 'fulfilled') {
          for (const b of lab.value) {
            synced.push({
              id: b.id,
              service: 'lab',
              title: b.items.length > 1 ? `${b.items[0].name} + ${b.items.length - 1} more` : b.items[0]?.name || 'Lab test',
              subtitle: `${b.code} · home sample collection`,
              when: `${dayLabel(b.slotDate)}, ${b.slotLabel}`,
              status: LAB_STEP[b.status].badge,
              amount: b.totals.total,
              createdAt: Date.parse(b.createdAt || '') || Date.now(),
              meta: { serverId: b.id, code: b.code, patient: b.patient?.name, method: b.paymentMethod },
            });
          }
        }
        if (doc.status === 'fulfilled') {
          for (const a of doc.value) {
            synced.push({
              id: a.id,
              service: 'doctor',
              title: a.doctor.name,
              subtitle: [a.doctor.role, a.mode === 'video' ? 'Video consultation' : a.doctor.clinic].filter(Boolean).join(' · '),
              when: `${dayLabel(a.date)}, ${time12(a.time)}`,
              status: APPT_BADGE[a.status],
              amount: a.total,
              createdAt: Date.parse(a.createdAt || '') || Date.now(),
              meta: { serverId: a.id, code: a.code, doctorId: a.doctor.code, mode: a.mode, slot: time12(a.time), day: a.date, patient: a.patient?.name, method: a.paymentMethod },
            });
          }
        }
        if (blood.status === 'fulfilled') {
          for (const r of blood.value) {
            synced.push({
              id: r.id,
              service: 'blood',
              title: `${r.group.replace('-', '−')} · ${r.units} unit${r.units > 1 ? 's' : ''} ${r.component.toLowerCase()}`,
              subtitle: r.bank.name,
              when: r.urgency === 'Critical' ? 'Needed within hours' : r.urgency === 'Urgent' ? 'Needed today' : 'Planned',
              status: BLOOD_BADGE[r.status],
              amount: null,
              createdAt: Date.parse(r.createdAt || '') || Date.now(),
              meta: { serverId: r.id, code: r.code, group: r.group, component: r.component, units: r.units, urgency: r.urgency, bankId: r.bank.code, patient: r.patient, hospital: r.hospital },
            });
          }
        }
        if (synced.length) upsertBookings(synced);
      });
    }, [user, upsertBookings]),
  );
  const list = useMemo(
    () =>
      bookings
        .filter((b) => (tab === 'upcoming' ? !DONE.includes(b.status) : DONE.includes(b.status)))
        .filter((b) => filter === 'all' || b.service === filter)
        .sort((a, b) => b.createdAt - a.createdAt),
    [bookings, tab, filter],
  );
  const filters: (ServiceKey | 'all')[] = ['all', 'hospital', 'medicine', 'lab', 'nursing', 'ambulance', 'blood', 'doctor'];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ height: 56, justifyContent: 'center', paddingHorizontal: 16 }}>
          <T w="bold" size={18}>My bookings</T>
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 12 }}>
          <Segmented options={[{ key: 'upcoming', label: 'Active' }, { key: 'past', label: 'Past' }]} value={tab} onChange={setTab} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {filters.map((f) => (
              <Chip key={f} label={f === 'all' ? 'All' : service[f].label} active={filter === f} onPress={() => setFilter(f)} />
            ))}
          </ScrollView>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {list.length === 0 ? (
          <EmptyState icon={<CalendarX size={30} color={colors.teal} />} title={tab === 'upcoming' ? 'No active bookings' : 'Nothing here yet'} text="Book a doctor, order medicines or schedule a test, and it will appear here." action="Book a service" onAction={() => navigation.navigate('Home')} />
        ) : null}
        {list.map((b) => (
          <BookingCard key={b.id} b={b} onPress={() => openBooking(navigation, b)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function BookingCard({ b, onPress }: { b: Booking; onPress: () => void }) {
  const s = service[b.service];
  const doc = b.service === 'doctor' ? doctors.find((d) => d.id === b.meta.doctorId) : undefined;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <ServiceBadge kind={b.service} />
        <StatusBadge status={b.status} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {doc ? (
          <Avatar source={doc.photo} name={doc.name} size={46} rounded="md" />
        ) : (
          <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: s.bg, alignItems: 'center', justifyContent: 'center' }}>
            {b.service === 'ambulance' ? <DuoIcon name="ambulance" size={28} /> : b.service === 'blood' ? <DuoIcon name="blood" size={28} /> : b.service === 'hospital' ? <Building2 size={26} color={s.fg} /> : b.service === 'lab' ? <DuoIcon name="report" size={28} /> : b.service === 'membership' ? <DuoIcon name="membership" size={28} /> : <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: s.fg }} />}
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <T w="bold" size={15} numberOfLines={1}>{b.title}</T>
          <T size={12} color={colors.muted} numberOfLines={1}>{b.subtitle}</T>
          <T w="semibold" size={12} color={colors.ink2}>{b.when}</T>
        </View>
        <ChevronRight size={18} color={colors.faint} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#EEF0EF', paddingTop: 10 }}>
        <T size={12} color={colors.muted}>{b.id}</T>
        <T w="bold" size={13}>{b.amount == null ? (b.service === 'ambulance' ? 'Pay after trip' : '—') : rupees(b.amount)}</T>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------- Generic booking detail */

const STEPS: Partial<Record<ServiceKey, { title: string; note?: string }[]>> = {
  nursing: [{ title: 'Booking confirmed' }, { title: 'Caretaker assigned', note: 'Profile shared by SMS' }, { title: 'Service started', note: 'Caretaker checks in on arrival' }, { title: 'Service completed' }],
  lab: [{ title: 'Booking confirmed' }, { title: 'Phlebotomist assigned' }, { title: 'Sample collected' }, { title: 'Processing at lab' }, { title: 'Report ready' }],
  ambulance: [{ title: 'Requested' }, { title: 'Driver assigned' }, { title: 'Picked up' }, { title: 'Reached hospital' }],
};

export function BookingDetailScreen({ navigation, route }: any) {
  const { bookings, updateBooking } = useStore();
  const b = bookings.find((x) => x.id === route.params.id);
  if (!b) return null;
  const steps = STEPS[b.service] ?? [{ title: 'Confirmed' }, { title: 'Completed' }];
  const done = ['Completed', 'Report ready', 'Delivered'].includes(b.status);
  const current = b.status === 'Cancelled' ? -1 : done ? steps.length : Math.max(1, b.meta.step ?? 1);
  const ct = b.service === 'nursing' ? caretakers.find((c) => c.id === b.meta.caretakerId) : undefined;
  const tests = b.service === 'lab' ? (b.meta.items as string[]).map((id) => labItems.find((l) => l.id === id)?.name).filter(Boolean) : [];
  const cancellable = !done && b.status !== 'Cancelled' && b.service !== 'ambulance';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={service[b.service].label} subtitle={b.id} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={18}>{b.title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 3 }}>{b.subtitle}</T>
              <T w="semibold" size={13} color={colors.teal} style={{ marginTop: 3 }}>{b.when}</T>
            </View>
            <StatusBadge status={b.status} />
          </View>
        </Section>
        {ct ? (
          <Section title="Your caretaker">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar source={ct.photo} name={ct.name} size={52} rounded="md" />
              <View style={{ flex: 1 }}>
                <T w="bold" size={15}>{ct.name}</T>
                <T size={12} color={colors.muted}>{ct.role} · {ct.exp} yrs · {ct.languages}</T>
              </View>
            </View>
          </Section>
        ) : null}
        {b.status !== 'Cancelled' ? (
          <Section title="Status">
            <Timeline steps={steps} current={current} />
          </Section>
        ) : null}
        <Section title="Details">
          {b.meta.patient ? <InfoRow label="Patient" value={b.meta.patient} /> : null}
          {tests.length ? <InfoRow label="Tests" value={tests.join(', ')} /> : null}
          {b.meta.notes ? <InfoRow label="Care notes" value={b.meta.notes} /> : null}
          {b.meta.pickup ? <InfoRow label="Pickup" value={b.meta.pickup} /> : null}
          <InfoRow label="Amount" value={b.amount == null ? '—' : rupees(b.amount)} bold />
        </Section>
        {b.service === 'lab' && b.status === 'Report ready' ? (
          <Section>
            <Button title="View report" icon={<FileText size={18} color={colors.white} />} onPress={() => navigation.navigate('ReportView', { id: b.id })} />
          </Section>
        ) : null}
        {cancellable ? (
          <Section>
            <Button
              title="Cancel booking"
              variant="ghost"
              onPress={() =>
                Alert.alert('Cancel booking?', 'A full refund goes back to your payment method in 5–7 days.', [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Cancel booking', style: 'destructive', onPress: () => updateBooking(b.id, { status: 'Cancelled' }) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
