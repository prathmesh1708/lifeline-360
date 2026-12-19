import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, TextInput, View } from '@/modules/app-kit/rn';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import {
  BadgeCheck, Bell, ChevronDown, ChevronRight, ChevronUp, CircleHelp, FileText, Globe, Info, Lock, LogOut, Mail, MapPin, MessageSquare, Pencil, Phone, Plus, ShieldCheck, Trash2, UserPlus, Users,
} from 'lucide-react';
import T from '../components/T';
import { meApi, TICKET_STATUS, type Ticket } from '../api/me';
import { ayushmanApi, CARD_LABEL, type CardStatus } from '../api/hospital';
import { appConfig, serviceOn, useCatalogVersion } from '../api/catalog';
import { content } from '../api/content';
import { telLink, useFaqs, useLegalPage, whatsAppLink } from '../api/help';
import LegalText from '../components/LegalText';
import { APP_VERSION } from '../utils/appVersion';
import { AppBar, Avatar, BottomBar, Button, Chip, Field, IconButton, ListRow, RadioDot, Section, Toggle } from '../components/ui';
import { DuoIcon, Fade } from '../components/brand';
import { colors, radius, service, shadow } from '../theme';
import { bloodGroups } from '../data/catalog';
import { Address, Contact, Member, dobToApi, useStore } from '../store/AppStore';
import { authApi } from '../api/auth';
import { ApiError } from '../api/client';
import { AddressLocator } from '../components/AddressLocator';
import { mapsApi } from '../api/maps';

/* ------------------------------------------------------------- Profile tab */

/** The Ayushman card's state, so "verify it" is one tap from the profile. */
function AyushmanRow({ onPress }: { onPress: () => void }) {
  const [status, setStatus] = useState<CardStatus | null>(null);
  React.useEffect(() => {
    ayushmanApi
      .card()
      .then((c) => setStatus(c.status))
      .catch(() => setStatus('none'));
  }, []);
  const subtitle = status === 'verified' ? 'Verified — use it at empanelled hospitals' : status ? CARD_LABEL[status].text : 'Checking…';
  return (
    <ListRow
      icon={<BadgeCheck size={18} color={status === 'verified' ? service.hospital.fg : colors.teal} />}
      iconBg={status === 'verified' ? service.hospital.bg : undefined}
      title="Ayushman card"
      subtitle={subtitle}
      onPress={onPress}
    />
  );
}

export function ProfileScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user, membership, logout } = useStore();
  const confirmLogout = () =>
    Alert.alert('Log out?', 'You can log back in with your mobile number.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => { logout(); navigation.reset({ index: 0, routes: [{ name: 'Login' }] }); } },
    ]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 32 }}>
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 4, gap: 14 }}>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 170 + insets.top }}>
            <Fade color="#CDEDE6" to={colors.bg} direction="vertical" fromOpacity={1} toOpacity={1} />
          </View>
          <T w="extrabold" size={18}>Profile</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, ...shadow.card }}>
            <View style={{ borderRadius: 34, borderWidth: 3, borderColor: colors.tealTint }}>
              <Avatar name={user?.name || 'You'} size={62} tint={{ bg: colors.teal, fg: colors.white }} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="extrabold" size={18} numberOfLines={1}>{user?.name || 'Your profile'}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Phone size={13} color={colors.muted} />
                <T size={13} color={colors.ink2}>+91 {user?.phone?.slice(0, 5)} {user?.phone?.slice(5)}</T>
              </View>
            </View>
            <IconButton label="Edit profile" onPress={() => navigation.navigate('EditProfile')}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
                <Pencil size={17} color={colors.teal} />
              </View>
            </IconButton>
          </View>
          <Pressable
            onPress={() => navigation.navigate(membership ? 'Membership' : 'MembershipPlans')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: membership ? colors.tealDeep : '#FFF1C9', opacity: pressed ? 0.92 : 1, ...shadow.card })}>
            {membership ? <Fade color={colors.teal} to={colors.tealDeep} fromOpacity={1} toOpacity={1} /> : <Fade color="#FFF6D9" to="#FFE7A6" fromOpacity={1} toOpacity={1} />}
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: membership ? 'rgba(255,255,255,0.14)' : colors.white, alignItems: 'center', justifyContent: 'center' }}>
              <DuoIcon name="membership" size={28} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="extrabold" size={14.5} color={membership ? colors.white : colors.amberText}>{membership ? `${membership.plan === 'annual' ? 'Annual' : 'Monthly'} member` : 'Become a member'}</T>
              <T size={12} color={membership ? '#BDE7DF' : colors.amberText}>{membership ? `Active · valid till ${membership.validTill}` : 'Benefits for the whole family'}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: membership ? 'rgba(255,255,255,0.16)' : colors.amberText }}>
              <T w="bold" size={12} color={colors.white}>{membership ? 'View card' : 'Join'}</T>
              <ChevronRight size={14} color={colors.white} strokeWidth={2.6} />
            </View>
          </Pressable>
        </View>
        <Section card title="Account">
          {serviceOn('ayushman') ? <AyushmanRow onPress={() => navigation.navigate('AyushmanVerify')} /> : null}
          <ListRow icon={<MapPin size={18} color={colors.teal} />} title="Saved addresses" subtitle="Home, work and other places" onPress={() => navigation.navigate('Addresses', {})} />
          <ListRow icon={<Users size={18} color={service.nursing.fg} />} iconBg={service.nursing.bg} title="Family members" subtitle="Book care for the people you love" onPress={() => navigation.navigate('Family')} />
          <ListRow icon={<Phone size={18} color={colors.red} />} iconBg={colors.redSoft} title="Emergency contacts" subtitle="Alerted when you book an ambulance" last onPress={() => navigation.navigate('EmergencyContacts')} />
        </Section>
        <Section card title="Settings">
          <ListRow icon={<Bell size={18} color={colors.blue} />} iconBg={colors.skySoft} title="Notifications" subtitle="Bookings, reports and offers" onPress={() => navigation.navigate('NotificationPrefs')} />
          <ListRow icon={<Globe size={18} color={colors.blue} />} iconBg={colors.skySoft} title="Language" subtitle="English" last onPress={() => navigation.navigate('Language')} />
        </Section>
        <Section card title="Support">
          <ListRow icon={<CircleHelp size={18} color={colors.teal} />} title="Help & support" onPress={() => navigation.navigate('Help')} />
          <ListRow icon={<FileText size={18} color={colors.teal} />} title="Terms & conditions" onPress={() => navigation.navigate('Legal', { kind: 'terms' })} />
          <ListRow icon={<Lock size={18} color={colors.teal} />} title="Privacy policy" onPress={() => navigation.navigate('Legal', { kind: 'privacy' })} />
          <ListRow icon={<Info size={18} color={colors.teal} />} title="About Lifeline 360" last onPress={() => navigation.navigate('Legal', { kind: 'about' })} />
        </Section>
        <Section card>
          <ListRow icon={<LogOut size={18} color={colors.redText} />} iconBg={colors.redSoft} title="Log out" danger last onPress={confirmLogout} />
        </Section>
        <T size={12} color={colors.faint} center>{content('user.brand.name')} · version {APP_VERSION}</T>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------- Edit profile */

export function EditProfileScreen({ navigation }: any) {
  const { user, saveProfile } = useStore();
  const [name, setName] = useState(user?.name ?? '');
  const [gender, setGender] = useState(user?.gender ?? '');
  const [dob, setDob] = useState(user?.dob ?? '');
  const [blood, setBlood] = useState(user?.bloodGroup ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saving, setSaving] = useState(false);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppBar title="Edit profile" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="Mobile number" value={`+91 ${user?.phone ?? ''}`} editable={false} hint="To change your number, contact support." />
        <View style={{ gap: 8 }}>
          <T w="semibold" size={13} color={colors.ink2}>Gender</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['Female', 'Male', 'Other'].map((g) => <Chip key={g} label={g} active={gender === g} onPress={() => setGender(g)} style={{ flex: 1, justifyContent: 'center', height: 44 }} />)}
          </View>
        </View>
        <Field label="Date of birth" value={dob} onChangeText={setDob} placeholder="DD/MM/YYYY" keyboardType="number-pad" />
        <View style={{ gap: 8 }}>
          <T w="semibold" size={13} color={colors.ink2}>Blood group</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {bloodGroups.map((g) => <Chip key={g} label={g} active={blood === g} onPress={() => setBlood(g)} />)}
          </View>
        </View>
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      </ScrollView>
      <BottomBar>
        <Button
          title="Save changes"
          style={{ flex: 1 }}
          disabled={name.trim().length < 2}
          loading={saving}
          onPress={async () => {
            const profile = { name: name.trim(), gender, dob, bloodGroup: blood, email: email.trim() };
            setSaving(true);
            try {
              await authApi.updateMe({ ...profile, gender: gender as 'Male' | 'Female' | 'Other' | '', dob: dobToApi(dob) });
              saveProfile(profile);
              navigation.goBack();
            } catch (e) {
              const err = e as ApiError;
              Alert.alert('Could not save', err.fieldErrors ? Object.values(err.fieldErrors)[0] : err.message);
            } finally {
              setSaving(false);
            }
          }}
        />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

/* ---------------------------------------------------------------- Addresses */

export function AddressesScreen({ navigation, route }: any) {
  const select = !!route.params?.select;
  const { addresses, addressId, selectAddress, removeAddress } = useStore();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={select ? 'Choose address' : 'Saved addresses'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {addresses.map((a) => {
          const on = a.id === addressId;
          return (
            <Pressable key={a.id} onPress={() => { selectAddress(a.id); if (select) navigation.goBack(); }} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: on ? 1.5 : 1, borderColor: on ? colors.teal : colors.line, padding: 14, flexDirection: 'row', gap: 12 }}>
              <RadioDot on={on} />
              <View style={{ flex: 1, gap: 2 }}>
                <T w="bold" size={15}>{a.label}</T>
                <T size={13} color={colors.ink2} lh={18}>{a.line}, {a.area}, {a.city} {a.pincode}</T>
              </View>
              <IconButton label="Edit address" onPress={() => navigation.navigate('AddressForm', { id: a.id })} style={{ width: 36, height: 36 }}><Pencil size={17} color={colors.muted} /></IconButton>
              <IconButton label="Delete address" onPress={() => Alert.alert('Delete address?', a.label, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeAddress(a.id) }])} style={{ width: 36, height: 36 }}><Trash2 size={17} color={colors.muted} /></IconButton>
            </Pressable>
          );
        })}
        <Button title="Add new address" variant="outline" icon={<Plus size={18} color={colors.teal} />} onPress={() => navigation.navigate('AddressForm', {})} />
      </ScrollView>
    </View>
  );
}

export function AddressFormScreen({ navigation, route }: any) {
  const { addresses, saveAddress, selectAddress } = useStore();
  const existing = addresses.find((a) => a.id === route.params?.id);
  const [a, setA] = useState<Address>(existing ?? { id: String(Date.now()), label: 'Home', line: '', area: '', city: 'Bengaluru', pincode: '' });
  const set = (k: keyof Address) => (v: string) => setA((x) => ({ ...x, [k]: v }));
  const lineShort = a.line.trim().length > 0 && a.line.trim().length < 5;
  const cityShort = a.city.trim().length > 0 && a.city.trim().length < 2;
  const ok = a.line.trim().length >= 5 && a.area.trim().length >= 1 && a.city.trim().length >= 2 && /^\d{6}$/.test(a.pincode);
  const [saving, setSaving] = useState(false);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppBar title={existing ? 'Edit address' : 'Add address'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {['Home', 'Work', 'Parents', 'Other'].map((l) => <Chip key={l} label={l} active={a.label === l} onPress={() => set('label')(l)} />)}
        </View>
        <AddressLocator
          location={a.location}
          onPlace={(p) => setA((x) => ({ ...x, line: p.line || x.line, area: p.area || x.area, city: p.city || x.city, pincode: p.pincode || x.pincode, location: p.location }))}
          onMove={(location) => setA((x) => ({ ...x, location }))}
        />
        <Field label="House / flat, street" value={a.line} onChangeText={set('line')} placeholder="12th Main, HAL 2nd Stage" hint={lineShort ? 'Enter at least 5 characters' : undefined} />
        <Field label="Area / locality" value={a.area} onChangeText={set('area')} placeholder="Indiranagar" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field label="City" value={a.city} onChangeText={set('city')} style={{ flex: 1 }} hint={cityShort ? 'Enter full city name' : undefined} />
          <Field label="Pincode" value={a.pincode} onChangeText={(t) => set('pincode')(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" style={{ flex: 1 }} />
        </View>
      </ScrollView>
      <BottomBar>
        <Button
          title="Save address"
          style={{ flex: 1 }}
          disabled={!ok}
          loading={saving}
          onPress={async () => {
            const clean = { ...a, line: a.line.trim(), area: a.area.trim(), city: a.city.trim(), pincode: a.pincode.trim() };
            // Typed by hand without a pin: place it from the text (best effort; bookings geocode again if this fails).
            if (!clean.location) {
              setSaving(true);
              const p = await mapsApi.geocode(`${clean.line}, ${clean.area}, ${clean.city} ${clean.pincode}`).catch(() => null);
              setSaving(false);
              if (p) clean.location = p.location;
            }
            saveAddress(clean);
            selectAddress(clean.id);
            navigation.goBack();
          }}
        />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

/* ------------------------------------------------------------------- Family */

export function FamilyScreen({ navigation }: any) {
  const { family, user, removeMember } = useStore();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Family members" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={user?.name || 'You'} size={46} tint={{ bg: colors.teal, fg: colors.white }} />
          <View style={{ flex: 1 }}>
            <T w="bold" size={15}>{user?.name || 'You'}</T>
            <T size={12} color={colors.muted}>Self · account holder</T>
          </View>
        </View>
        {family.map((m) => (
          <View key={m.id} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={m.name} size={46} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={15}>{m.name}</T>
              <T size={12} color={colors.muted}>{m.relation} · {m.age} yrs · {m.gender}</T>
            </View>
            <IconButton label="Edit" onPress={() => navigation.navigate('MemberForm', { id: m.id })} style={{ width: 36, height: 36 }}><Pencil size={17} color={colors.muted} /></IconButton>
            <IconButton label="Remove" onPress={() => Alert.alert('Remove member?', m.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => removeMember(m.id) }])} style={{ width: 36, height: 36 }}><Trash2 size={17} color={colors.muted} /></IconButton>
          </View>
        ))}
        <Button title="Add family member" variant="outline" icon={<UserPlus size={18} color={colors.teal} />} onPress={() => navigation.navigate('MemberForm', {})} />
      </ScrollView>
    </View>
  );
}

export function MemberFormScreen({ navigation, route }: any) {
  const { family, saveMember } = useStore();
  const existing = family.find((m) => m.id === route.params?.id);
  const [m, setM] = useState<Member>(existing ?? { id: String(Date.now()), name: '', relation: 'Spouse', age: '', gender: 'Female' });
  const ok = m.name.trim().length > 1 && m.age;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppBar title={existing ? 'Edit member' : 'Add family member'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Field label="Full name" value={m.name} onChangeText={(v) => setM({ ...m, name: v })} autoCapitalize="words" />
        <View style={{ gap: 8 }}>
          <T w="semibold" size={13} color={colors.ink2}>Relation</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Other'].map((r) => <Chip key={r} label={r} active={m.relation === r} onPress={() => setM({ ...m, relation: r })} />)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field label="Age" value={m.age} onChangeText={(v) => setM({ ...m, age: v.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" style={{ flex: 1 }} />
          <View style={{ flex: 2, gap: 8 }}>
            <T w="semibold" size={13} color={colors.ink2}>Gender</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {['Female', 'Male'].map((g) => <Chip key={g} label={g} active={m.gender === g} onPress={() => setM({ ...m, gender: g })} style={{ flex: 1, justifyContent: 'center', height: 48 }} />)}
            </View>
          </View>
        </View>
      </ScrollView>
      <BottomBar>
        <Button title="Save member" style={{ flex: 1 }} disabled={!ok} onPress={() => { saveMember({ ...m, name: m.name.trim() }); navigation.goBack(); }} />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

/* --------------------------------------------------------- Emergency contacts */

export function EmergencyContactsScreen() {
  const { contacts, saveContact, removeContact } = useStore();
  const [c, setC] = useState<Contact>({ id: '', name: '', relation: '', phone: '' });
  const ok = c.name.trim().length > 1 && c.phone.length === 10;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppBar title="Emergency contacts" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.redSoft }}>
          <ShieldCheck size={18} color={colors.redText} />
          <T size={12} color={colors.redText} style={{ flex: 1 }} lh={17}>These contacts get an SMS with your live location when you book an ambulance.</T>
        </View>
        {contacts.map((x) => (
          <View key={x.id} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={x.name} size={44} tint={{ bg: colors.redSoft, fg: colors.redText }} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={15}>{x.name}</T>
              <T size={12} color={colors.muted}>{x.relation || 'Contact'} · +91 {x.phone}</T>
            </View>
            <IconButton label="Remove" onPress={() => removeContact(x.id)} style={{ width: 36, height: 36 }}><Trash2 size={17} color={colors.muted} /></IconButton>
          </View>
        ))}
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 12, marginTop: 6 }}>
          <T w="bold" size={15}>Add a contact</T>
          <Field placeholder="Name" value={c.name} onChangeText={(v) => setC({ ...c, name: v })} autoCapitalize="words" />
          <Field placeholder="Relation (e.g. Brother)" value={c.relation} onChangeText={(v) => setC({ ...c, relation: v })} />
          <Field placeholder="Mobile number" value={c.phone} onChangeText={(v) => setC({ ...c, phone: v.replace(/\D/g, '').slice(0, 10) })} keyboardType="number-pad" />
          <Button title="Add contact" disabled={!ok} onPress={() => { saveContact({ ...c, id: String(Date.now()) }); setC({ id: '', name: '', relation: '', phone: '' }); }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/* ----------------------------------------------------------- Notification prefs */

export function NotificationPrefsScreen() {
  const { prefs, setPref } = useStore();
  const rows: { k: keyof typeof prefs; t: string; s: string }[] = [
    { k: 'bookings', t: 'Booking updates', s: 'Confirmations, assignments and status changes' },
    { k: 'reminders', t: 'Reminders', s: 'Appointments, medicines and renewals' },
    { k: 'reports', t: 'Reports', s: 'When a lab report is ready' },
    { k: 'whatsapp', t: 'WhatsApp updates', s: 'Receive updates on WhatsApp too' },
    { k: 'offers', t: 'Offers & promotions', s: 'Health checkup deals and membership offers' },
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Notifications" />
      <Section style={{ marginTop: 8 }}>
        {rows.map((r, i) => <ListRow key={r.k} title={r.t} subtitle={r.s} last={i === rows.length - 1} right={<Toggle label={r.t} value={prefs[r.k]} onChange={(v) => setPref(r.k, v)} />} />)}
      </Section>
      <T size={12} color={colors.muted} style={{ padding: 16 }}>Emergency alerts and OTPs are always sent.</T>
    </View>
  );
}

/* ------------------------------------------------------------------ Language */

export function LanguageScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Language" />
      <Section style={{ marginTop: 8 }}>
        <ListRow title="English" subtitle="Current language" right={<RadioDot on />} />
        <ListRow title="हिन्दी (Hindi)" subtitle="Coming soon" last right={<RadioDot on={false} />} />
      </Section>
    </View>
  );
}

/* ---------------------------------------------------------------------- Help */

const FAQS = [
  { q: 'How do I cancel a booking?', a: 'Open the booking from the Bookings tab and tap Cancel. Refunds reach your original payment method in 5–7 working days.' },
  { q: 'Are calls with drivers and partners private?', a: 'Yes. Calls go through a masked number, so neither side sees the other’s personal number.' },
  { q: 'When will I get my lab report?', a: 'Most reports are ready within 24 hours of sample collection. You’ll get a notification and can view it in the Health tab.' },
  { q: 'Can I book for my family?', a: 'Yes. Add family members under Profile → Family members and choose them while booking.' },
  { q: 'How does the membership work?', a: 'A membership adds consultation benefits and lab discounts for you and the family members your plan covers.' },
];

export function HelpScreen({ navigation }: any) {
  useCatalogVersion();
  const [open, setOpen] = useState<number | null>(0);
  const faqs = useFaqs('user', FAQS);
  const phone = content('user.support.phone') || String(appConfig.settings['contact.phone'] || '');
  const whatsApp = content('user.support.whatsapp') || String(appConfig.settings['contact.whatsapp'] || '');
  const email = content('user.support.email') || String(appConfig.settings['contact.email'] || '');
  const openLink = (url: string) => Linking.openURL(url).catch(() => Alert.alert('Couldn’t open', 'There is no app on this phone for that.'));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Help & support" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        <View style={{ flexDirection: 'row', gap: 10, padding: 16, backgroundColor: colors.white }}>
          {phone ? <ContactTile icon={<Phone size={20} color={colors.teal} />} label="Call us" onPress={() => openLink(telLink(phone))} /> : null}
          <ContactTile icon={<MessageSquare size={20} color={colors.teal} />} label="Chat" onPress={() => (whatsApp ? openLink(whatsAppLink(whatsApp)) : navigation.navigate('Complaint'))} />
          {email ? <ContactTile icon={<Mail size={20} color={colors.teal} />} label="Email" onPress={() => openLink(`mailto:${email}`)} /> : null}
        </View>
        {content('user.support.hours') ? <T size={12} color={colors.muted} center>{content('user.support.hours')}</T> : null}
        <Section title="Frequently asked">
          {faqs.map((f, i) => (
            <Pressable key={f.q} onPress={() => setOpen(open === i ? null : i)} style={{ paddingVertical: 14, borderBottomWidth: i === faqs.length - 1 ? 0 : 1, borderBottomColor: '#EEF0EF', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T w="semibold" size={14} style={{ flex: 1 }}>{f.q}</T>
                {open === i ? <ChevronUp size={18} color={colors.muted} /> : <ChevronDown size={18} color={colors.muted} />}
              </View>
              {open === i ? <T size={13} color={colors.ink2} lh={19}>{f.a}</T> : null}
            </Pressable>
          ))}
        </Section>
        <Section title="Still need help?">
          <Button title="Raise a request" variant="outline" onPress={() => navigation.navigate('Complaint')} />
          <Button title="My requests" variant="ghost" style={{ marginTop: 8 }} onPress={() => navigation.navigate('SupportTickets')} />
        </Section>
      </ScrollView>
    </View>
  );
}

function ContactTile({ icon, label, onPress }: { icon: React.ReactNode; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1, height: 76, borderRadius: radius.md, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {icon}
      <T w="semibold" size={13} color={colors.tealDeep}>{label}</T>
    </Pressable>
  );
}

const TOPIC_CATEGORY: Record<string, string> = { 'Booking issue': 'booking', 'Payment / refund': 'payment', 'Partner behaviour': 'safety', 'App problem': 'other', Other: 'other' };

export function ComplaintScreen({ navigation }: any) {
  const { bookings } = useStore();
  const [topic, setTopic] = useState('Booking issue');
  const [booking, setBooking] = useState<string | null>(bookings[0]?.id ?? null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const submit = async () => {
    const b = bookings.find((x) => x.id === booking);
    setSending(true);
    try {
      const t = await meApi.createTicket({
        category: TOPIC_CATEGORY[topic] ?? 'other',
        subject: b ? `${topic} · ${b.title}`.slice(0, 120) : topic,
        message: text.trim(),
        booking: b ? { service: b.service, id: String(b.meta?.serverId ?? b.id), code: b.meta?.code ?? b.id } : undefined,
      });
      navigation.replace('SupportTicket', { id: t.id });
    } catch (e) {
      Alert.alert('Couldn’t send', (e as Error).message);
    } finally {
      setSending(false);
    }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppBar title="Raise a complaint" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 8 }}>
          <T w="semibold" size={13} color={colors.ink2}>Topic</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Booking issue', 'Payment / refund', 'Partner behaviour', 'App problem', 'Other'].map((t) => <Chip key={t} label={t} active={topic === t} onPress={() => setTopic(t)} />)}
          </View>
        </View>
        {bookings.length ? (
          <View style={{ gap: 8 }}>
            <T w="semibold" size={13} color={colors.ink2}>Related booking</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {bookings.slice(0, 6).map((b) => <Chip key={b.id} label={b.id} active={booking === b.id} onPress={() => setBooking(b.id)} />)}
            </ScrollView>
          </View>
        ) : null}
        <View style={{ gap: 8 }}>
          <T w="semibold" size={13} color={colors.ink2}>Tell us what happened</T>
          <TextInput value={text} onChangeText={setText} multiline placeholder="Describe the issue" placeholderTextColor={colors.faint} style={{ minHeight: 120, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.white, padding: 12, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: colors.ink, textAlignVertical: 'top' }} />
        </View>
      </ScrollView>
      <BottomBar>
        <Button
          title="Submit"
          style={{ flex: 1 }}
          disabled={text.trim().length < 10 || sending}
          onPress={submit}
        />
      </BottomBar>
    </KeyboardAvoidingView>
  );
}

/* --------------------------------------------------------------------- Legal */

/** Written in Admin → App settings → Terms & privacy; the website shows the same pages. */
const LEGAL: Record<string, { title: string; slug?: string }> = {
  terms: { title: 'Terms & conditions', slug: 'terms' },
  privacy: { title: 'Privacy policy', slug: 'privacy-policy' },
  about: { title: 'About Lifeline 360' },
};

export function LegalScreen({ route }: any) {
  const l = LEGAL[route.params.kind] ?? LEGAL.about;
  const page = useLegalPage(l.slug);
  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title={page?.title || l.title} />
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {!l.slug ? (
          <T size={14} color={colors.ink2} lh={22}>{content('user.about.text')}</T>
        ) : page ? (
          <LegalText page={page} />
        ) : page === null ? (
          <T size={14} color={colors.ink2} lh={22}>We couldn’t load this page. Check your internet connection and open it again.</T>
        ) : (
          <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
        )}
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------ Support requests */

export function SupportTicketsScreen({ navigation }: any) {
  const [list, setList] = useState<Ticket[] | null>(null);
  const load = React.useCallback(() => meApi.tickets().then(setList).catch(() => setList([])), []);
  React.useEffect(() => {
    const unsub = navigation.addListener('focus', load);
    return unsub;
  }, [navigation, load]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="My requests" />
      {list == null ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      ) : list.length === 0 ? (
        <View style={{ padding: 24, gap: 12, alignItems: 'center' }}>
          <T size={14} color={colors.muted} center>No requests yet.</T>
          <Button title="Raise a request" onPress={() => navigation.navigate('Complaint')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
          {list.map((t) => (
            <Pressable key={t.id} onPress={() => navigation.navigate('SupportTicket', { id: t.id })} style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: t.unread ? colors.teal : colors.line, padding: 14, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <T w="bold" size={14} style={{ flex: 1 }} numberOfLines={1}>{t.unread ? '● ' : ''}{t.subject}</T>
                <T size={11} color={colors.muted}>{t.code}</T>
              </View>
              <T size={12.5} color={colors.muted} numberOfLines={1}>{t.messages[t.messages.length - 1]?.text}</T>
              <T w="semibold" size={12} color={t.status === 'waiting_customer' ? colors.teal : colors.ink2}>{TICKET_STATUS[t.status]}</T>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function SupportTicketScreen({ route }: any) {
  const id: string = route.params.id;
  const [t, setT] = useState<Ticket | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = React.useCallback(() => meApi.ticket(id).then(setT).catch(() => undefined), [id]);
  React.useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);
  const send = async () => {
    setBusy(true);
    try {
      setT(await meApi.reply(id, text.trim()));
      setText('');
    } catch (e) {
      Alert.alert('Couldn’t send', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!t) return <View style={{ flex: 1, backgroundColor: colors.bg }}><AppBar title="Request" /><ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} /></View>;
  const closed = t.status === 'closed';
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AppBar title={t.subject} subtitle={`${t.code} · ${TICKET_STATUS[t.status]}`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {t.messages.map((m, i) => {
          const mine = m.from === 'customer';
          return (
            <View key={i} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: mine ? colors.teal : colors.white, borderRadius: 14, borderWidth: mine ? 0 : 1, borderColor: colors.line, padding: 12, gap: 4 }}>
              <T size={14} color={mine ? colors.white : colors.ink} lh={20}>{m.text}</T>
              <T size={11} color={mine ? '#D6F1EC' : colors.muted}>{mine ? 'You' : m.name || 'Lifeline support'} · {new Date(m.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</T>
            </View>
          );
        })}
        {['resolved', 'closed'].includes(t.status) && !t.rating ? (
          <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, gap: 8, alignItems: 'center' }}>
            <T w="semibold" size={13}>How did we do?</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} accessibilityLabel={`${n} stars`} onPress={() => meApi.rate(id, n).then(setT).catch(() => undefined)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="bold" size={14} color={colors.tealDeep}>{n}</T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      {closed ? (
        <BottomBar><T size={13} color={colors.muted} style={{ flex: 1 }}>This request is closed. Raise a new one if you still need help.</T></BottomBar>
      ) : (
        <BottomBar>
          <TextInput value={text} onChangeText={setText} placeholder="Write a reply" placeholderTextColor={colors.faint} multiline style={{ flex: 1, maxHeight: 100, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 8, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: colors.ink }} />
          <Button title="Send" disabled={text.trim().length < 2 || busy} onPress={send} />
        </BottomBar>
      )}
    </KeyboardAvoidingView>
  );
}
