import React, { useMemo, useState } from 'react';
import { Dimensions, Image, ImageSourcePropType, Pressable, ScrollView, StatusBar, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, Bell, Calendar, ChevronDown, ChevronRight, MapPin, Mic, Search, X } from 'lucide-react-native';
import T from '../components/T';
import { meApi } from '../api/me';
import { AppBar, Avatar, EmptyState, ServiceBadge } from '../components/ui';
import { DuoIcon, Fade, LifelineMark, ProductThumb, Wordmark } from '../components/brand';
import BannerCarousel from '../components/BannerCarousel';
import { SosButton } from '../components/SosButton';
import { colors, radius, service, shadow } from '../theme';
import { doctors, images, labItems, medicines, medTint } from '../data/catalog';
import { serviceOn } from '../api/catalog';
import { useStore } from '../store/AppStore';
import { firstName, greeting, rupees, timeAgo } from '../utils/format';
import { useCatalogVersion } from '../api/catalog';
import { content, emptyScreen } from '../api/content';
import { pictureSource } from '../api/pictures';
import { bannerTone } from '../utils/tone';
import { mapsApi } from '../api/maps';
import { useMyLocation } from '../api/location';
import { LocationNotice } from '../components/LocationNotice';

const { width: W } = Dimensions.get('window');

/* ------------------------------------------------------------------ Home */

/** Colours and screen of each tile in Admin → App settings → Home: service tiles & icons. */
const TILES: Record<string, { k: 'hospital' | 'medicine' | 'lab' | 'nursing'; to: string }> = {
  ayushman: { k: 'hospital', to: 'HospitalHome' },
  medicine: { k: 'medicine', to: 'MedicineStore' },
  lab: { k: 'lab', to: 'LabHome' },
  nursing: { k: 'nursing', to: 'NursingHome' },
};
type QuickIcon = 'ambulance' | 'blood' | 'report' | 'membership';
const QUICK_TO: Record<string, string> = { ambulance: 'AmbulanceBook', blood: 'BloodRequest', report: 'Health', membership: 'Membership' };

export function HomeScreen({ navigation }: any) {
  useCatalogVersion(); // redraw when the admin changes banners, services or prices
  const insets = useSafeAreaInsets();
  const { user, addresses, addressId, bookings, notices, saveAddress, selectAddress } = useStore();
  const address = addresses.find((a) => a.id === addressId) ?? addresses[0];
  const loc = useMyLocation({ popup: 'So we can show hospitals near you and send an ambulance to the right place.' });
  // No saved address yet: save where the user is as their current location.
  const locating = !address && loc.status === 'loading';
  const here = loc.point;
  React.useEffect(() => {
    if (address || !here) return;
    let live = true;
    mapsApi
      .reverseGeocode(here)
      .catch(() => null)
      .then((p) => {
        if (!live || !p) return;
        const id = `loc-${Date.now()}`;
        saveAddress({ id, label: 'Current location', line: p.line, area: p.area, city: p.city, pincode: p.pincode, location: here });
        selectAddress(id);
      });
    return () => {
      live = false;
    };
  }, [address, here, saveAddress, selectAddress]);
  const unread = notices.filter((n) => !n.read).length;
  // Refresh the inbox (and its unread dot) whenever Home is shown.
  const syncInbox = useInboxSync();
  React.useEffect(() => navigation.addListener('focus', syncInbox), [navigation, syncInbox]);
  const upcoming = bookings.find((b) => b.service === 'doctor' && b.status === 'Confirmed');
  const upcomingDoc = upcoming ? doctors.find((d) => d.id === upcoming.meta.doctorId) : undefined;
  const activeOrder = bookings.find((b) => b.service === 'medicine' && !['Delivered', 'Cancelled'].includes(b.status));
  const readyReport = bookings.find((b) => b.service === 'lab' && b.status === 'Report ready');

  return (
    <View style={{ flex: 1, backgroundColor: '#F6F8F7' }}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360 }}>
          <Fade color="#DDF1EC" to="#F6F8F7" direction="vertical" fromOpacity={1} toOpacity={1} />
        </View>

        <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18 }}>
          {/* Brand bar */}
          <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <LifelineMark size={30} />
              <View>
                <Wordmark size={17} />
                <T w="bold" size={9} color={colors.ink2} style={{ letterSpacing: 2.2 }}>
                  {content('user.brand.tag')}
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                accessibilityLabel={`Notifications, ${unread} unread`}
                onPress={() => navigation.navigate('Notifications')}
                style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow.card }}>
                <Bell size={20} color={colors.ink} />
                {unread ? <View style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.red, borderWidth: 2, borderColor: colors.white }} /> : null}
              </Pressable>
              <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Profile">
                <View style={{ borderWidth: 2, borderColor: colors.white, borderRadius: 22 }}>
                  <Avatar name={user?.name || 'You'} size={40} tint={{ bg: colors.teal, fg: colors.white }} />
                </View>
              </Pressable>
            </View>
          </View>

          {/* Greeting */}
          <T w="extrabold" size={24} style={{ marginTop: 16 }}>
            {greeting()}, {firstName(user?.name)}
          </T>
          <Pressable onPress={() => navigation.navigate('Addresses', { select: true })} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, alignSelf: 'flex-start' }}>
            <MapPin size={15} color={colors.teal} />
            <T w="semibold" size={13} color={colors.ink2}>
              {address ? [address.area, address.city].filter(Boolean).join(', ') || address.label : locating ? 'Finding your location…' : 'Add your address'}
            </T>
            <ChevronDown size={14} color={colors.ink2} />
          </Pressable>

          {loc.status !== 'ok' && loc.status !== 'loading' ? (
            <LocationNotice text="Turn it on so help and services near you can be found." onEnable={loc.enable} style={{ marginTop: 12 }} />
          ) : null}

          {/* Search */}
          <Pressable
            onPress={() => navigation.navigate('Search')}
            style={{ marginTop: 14, height: 50, borderRadius: 14, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, gap: 10, ...shadow.raised }}>
            <Search size={19} color={colors.muted} />
            <T size={14} color={colors.faint} style={{ flex: 1 }}>
              {content('user.home.search')}
            </T>
            <View style={{ width: 1, height: 22, backgroundColor: colors.line }} />
            <View style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}>
              <Mic size={19} color={colors.teal} />
            </View>
          </Pressable>
        </View>

        {/* Hero carousel */}
        <BannerCarousel navigation={navigation} style={{ marginTop: 16 }} />

        <View style={{ paddingHorizontal: 18 }}>
          {/* Main services */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            {content('user.home.tiles')
              .filter((t) => t.on && TILES[t.id] && serviceOn(t.id))
              .map((t) => <PhotoService key={t.id} title={t.title} sub={t.text} img={pictureSource(t.image)} k={TILES[t.id].k} background={t.background} onPress={() => navigation.navigate(TILES[t.id].to)} />)}
          </View>

          {/* Quick services */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            {content('user.home.quick')
              .filter((t) => t.on && QUICK_TO[t.id] && serviceOn(t.id))
              .map((t) => <QuickTile key={t.id} label={t.title} icon={t.id as QuickIcon} image={t.image} badge={t.badge} emergency={t.id === 'ambulance'} onPress={() => navigation.navigate(QUICK_TO[t.id])} />)}
          </View>

          {/* Upcoming */}
          {upcoming && upcomingDoc ? (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 }}>
                <T w="bold" size={16}>
                  Upcoming appointment
                </T>
                <Pressable onPress={() => navigation.navigate('Bookings')}>
                  <T w="bold" size={13} color={colors.teal}>
                    View all
                  </T>
                </Pressable>
              </View>
              <Pressable
                onPress={() => navigation.navigate('AppointmentDetail', { id: upcoming.id })}
                style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: '#E6EBE9' }}>
                <Avatar source={upcomingDoc.photo} name={upcomingDoc.name} size={58} rounded="md" />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Calendar size={13} color={colors.teal} strokeWidth={2.4} />
                    <T w="bold" size={12} color={colors.teal}>
                      {upcoming.when}
                    </T>
                  </View>
                  <T w="bold" size={15} style={{ marginTop: 3 }}>
                    {upcomingDoc.name}
                  </T>
                  <T size={12} color={colors.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                    {upcomingDoc.role} · {upcoming.meta.mode === 'video' ? 'Video consultation' : upcomingDoc.clinic}
                  </T>
                </View>
                <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#E6EBE9', alignItems: 'center', justifyContent: 'center' }}>
                  <ChevronRight size={16} color={colors.ink} />
                </View>
              </Pressable>
            </>
          ) : null}

          {/* Activity */}
          {activeOrder || readyReport ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              {activeOrder ? (
                <Pressable onPress={() => navigation.navigate('OrderTracking', { id: activeOrder.id })} style={{ flex: 1, borderRadius: 18, backgroundColor: '#EAF7F0', padding: 14, gap: 8 }}>
                  <T w="bold" size={13}>
                    Medicine order
                  </T>
                  <T w="semibold" size={12} color={colors.greenText}>
                    {activeOrder.status}
                  </T>
                  <View style={{ height: 5, borderRadius: 3, backgroundColor: '#CDEBDB' }}>
                    <View style={{ width: `${Math.min(100, ((activeOrder.meta.step ?? 1) / 4) * 100)}%`, height: 5, borderRadius: 3, backgroundColor: colors.green }} />
                  </View>
                </Pressable>
              ) : null}
              {readyReport ? (
                <Pressable onPress={() => navigation.navigate('ReportView', { id: readyReport.id })} style={{ flex: 1, borderRadius: 18, backgroundColor: '#EAF3FC', padding: 14, gap: 8 }}>
                  <T w="bold" size={13}>
                    {readyReport.title}
                  </T>
                  <T w="semibold" size={12} color={colors.skyText}>
                    Report ready
                  </T>
                  <T w="bold" size={12} color={colors.skyText} style={{ textDecorationLine: 'underline' }}>
                    View report
                  </T>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Emergency: one hold alerts every free ambulance nearby — no form, no hospital to pick. */}
          {serviceOn('ambulance') ? <SosButton navigation={navigation} /> : null}

          {/* Popular checkups */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 }}>
            <T w="bold" size={16}>
              {content('user.home.checkups')}
            </T>
            <Pressable onPress={() => navigation.navigate('LabHome')}>
              <T w="bold" size={13} color={colors.teal}>
                See all
              </T>
            </Pressable>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 10, marginTop: 10 }}>
          {labItems
            .filter((l) => l.kind === 'package')
            .map((p) => (
              <Pressable key={p.id} onPress={() => navigation.navigate('LabTestDetail', { id: p.id })} style={{ width: 200, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: '#E6EBE9', padding: 12, gap: 6 }}>
                <T w="bold" size={14}>
                  {p.name}
                </T>
                <T size={12} color={colors.muted}>
                  {p.tests} tests · {p.tat}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
                  <T w="extrabold" size={16}>
                    {rupees(p.price)}
                  </T>
                  <T size={12} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>
                    {rupees(p.mrp)}
                  </T>
                </View>
              </Pressable>
            ))}
        </ScrollView>
      </ScrollView>
    </View>
  );
}

function PhotoService({ title, sub, img, k, background, onPress }: { title: string; sub: string; img?: ImageSourcePropType; k: 'hospital' | 'medicine' | 'lab' | 'nursing'; background?: string; onPress: () => void }) {
  const own = service[k];
  const tone = background ? bannerTone(background, { title: own.text, accent: own.fg, text: own.text, tint: own.bg }) : null;
  const s = { fg: own.fg, bg: tone?.right ?? own.bg, text: tone?.title ?? own.text };
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ width: (W - 46) / 2, height: 100, borderRadius: 16, overflow: 'hidden', backgroundColor: s.bg, opacity: pressed ? 0.9 : 1 })}>
      <Image source={img} style={{ position: 'absolute', right: 0, top: 0, width: '54%', height: '100%' }} resizeMode="cover" />
      <Fade color={s.bg} stops={[0.42, 0.76]} />
      <View style={{ position: 'absolute', left: 12, top: 12, bottom: 12, width: 96, justifyContent: 'space-between' }}>
        <View style={{ gap: 3 }}>
          <T w="extrabold" size={14} color={s.text} lh={17}>
            {title}
          </T>
          <T w="semibold" size={11} color={s.text} style={{ opacity: 0.8 }} lh={14}>
            {sub}
          </T>
        </View>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: s.fg, alignItems: 'center', justifyContent: 'center' }}>
          <ArrowRight size={12} color={colors.white} strokeWidth={3} />
        </View>
      </View>
    </Pressable>
  );
}

function QuickTile({ label, icon, image, badge, emergency, onPress }: { label: string; icon: QuickIcon; image?: string; badge?: string; emergency?: boolean; onPress: () => void }) {
  const picture = pictureSource(image);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        height: 78,
        borderRadius: 16,
        backgroundColor: emergency ? '#FFF1F1' : colors.white,
        borderWidth: 1,
        borderColor: emergency ? '#F7D0D2' : '#E6EBE9',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        opacity: pressed ? 0.85 : 1,
      })}>
      {badge ? (
        <View style={{ position: 'absolute', top: -7, right: -3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 99, backgroundColor: colors.red, borderWidth: 2, borderColor: '#F6F8F7' }}>
          <T w="extrabold" size={9.5} color={colors.white}>
            {badge}
          </T>
        </View>
      ) : null}
      {picture ? <Image source={picture} style={{ width: 34, height: 34 }} resizeMode="contain" /> : <DuoIcon name={icon} size={30} />}
      <T w={emergency ? 'bold' : 'semibold'} size={11.5} color={emergency ? colors.redText : colors.ink}>
        {label}
      </T>
    </Pressable>
  );
}

/* --------------------------------------------------------- Notifications */

const SERVICE_KEYS = ['doctor', 'medicine', 'nursing', 'lab', 'ambulance', 'blood', 'membership'];
const OPEN_ROUTE: Record<string, string> = { medicine: 'OrderTracking', nursing: 'NursingTracking', lab: 'LabTracking', doctor: 'AppointmentDetail', blood: 'BloodStatus', ambulance: 'AmbulanceTracking', support: 'SupportTicket' };

/** Server inbox → the phone's list (the badge on Home reads it). */
export function useInboxSync() {
  const { user, setNotices } = useStore();
  return React.useCallback(
    () => {
      if (!user) return Promise.resolve();
      return meApi
        .notifications()
        .then((r) =>
          setNotices(
            r.data.map((n) => ({ id: n.id, title: n.title, text: n.body, at: Date.parse(n.createdAt), read: n.read, service: SERVICE_KEYS.includes(n.service) ? (n.service as any) : undefined, ref: n.ref })),
          ),
        )
        .catch(() => undefined);
    },
    [user, setNotices],
  );
}

export function NotificationsScreen({ navigation }: any) {
  const { user, notices, markNoticesRead } = useStore();
  const sync = useInboxSync();
  React.useEffect(() => {
    if (!user) return;
    sync().then(() => {
      // Seen: mark read on the server, then locally after a moment so the dots are visible first.
      meApi.markRead().catch(() => undefined);
    });
    const t = setTimeout(markNoticesRead, 1500);
    return () => clearTimeout(t);
  }, [user, markNoticesRead, sync]);
  const open = (n: (typeof notices)[number]) => {
    const route = n.ref && OPEN_ROUTE[n.ref.type];
    if (route && n.ref) navigation.navigate(route, { id: n.ref.id });
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Notifications" />
      {notices.length === 0 ? (
        <EmptyState icon={<Bell size={30} color={colors.teal} />} {...emptyScreen('notifications')} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
          {notices.map((n) => (
            <Pressable key={n.id} onPress={() => open(n)} disabled={!n.ref} style={{ flexDirection: 'row', gap: 12, padding: 16, backgroundColor: n.read ? colors.white : '#F1FAF8', borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: n.read ? 'transparent' : colors.teal }} />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <T w="bold" size={14} style={{ flex: 1 }}>
                    {n.title}
                  </T>
                  <T size={11} color={colors.muted}>
                    {timeAgo(n.at)}
                  </T>
                </View>
                <T size={13} color={colors.ink2} lh={18}>
                  {n.text}
                </T>
                {n.service ? <View style={{ marginTop: 4 }}><ServiceBadge kind={n.service} /></View> : null}
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Search */

export function SearchScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return null;
    return {
      doctors: doctors.filter((d) => (d.name + d.role + d.clinic).toLowerCase().includes(s)),
      meds: medicines.filter((m) => (m.name + m.maker).toLowerCase().includes(s)),
      labs: labItems.filter((l) => l.name.toLowerCase().includes(s)),
    };
  }, [q, catalogVersion]);
  const total = results ? results.doctors.length + results.meds.length + results.labs.length : 0;
  const suggestions = ['Cardiologist', 'Dolo 650', 'Full body checkup', 'Thyroid', 'Pediatrician', 'Vitamin D'];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Pressable onPress={() => navigation.goBack()} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Back">
          <X size={22} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1, height: 46, borderRadius: radius.md, backgroundColor: colors.surface2, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
          <Search size={18} color={colors.muted} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="Doctors, medicines, lab tests"
            placeholderTextColor={colors.faint}
            style={{ flex: 1, fontFamily: 'PlusJakartaSans-Medium', fontSize: 15, color: colors.ink }}
            returnKeyType="search"
          />
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18 }}>
        {!results ? (
          <View style={{ gap: 12 }}>
            <T w="bold" size={14} color={colors.ink2}>
              Popular searches
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {suggestions.map((s) => (
                <Pressable key={s} onPress={() => setQ(s)} style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.white, justifyContent: 'center' }}>
                  <T w="semibold" size={13}>
                    {s}
                  </T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : total === 0 ? (
          <EmptyState icon={<Search size={28} color={colors.teal} />} title="No matches" text={`We couldn’t find anything for “${q}”. Try a doctor name, specialty, medicine or test.`} />
        ) : (
          <>
            {results.doctors.length ? (
              <ResultGroup title="Doctors">
                {results.doctors.map((d) => (
                  <Pressable key={d.id} onPress={() => navigation.navigate('DoctorProfile', { id: d.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                    <Avatar source={d.photo} name={d.name} size={44} rounded="md" />
                    <View style={{ flex: 1 }}>
                      <T w="bold" size={14}>{d.name}</T>
                      <T size={12} color={colors.muted}>{d.role} · {d.area}</T>
                    </View>
                    <ChevronRight size={18} color={colors.faint} />
                  </Pressable>
                ))}
              </ResultGroup>
            ) : null}
            {results.meds.length ? (
              <ResultGroup title="Medicines">
                {results.meds.map((m) => (
                  <Pressable key={m.id} onPress={() => navigation.navigate('ProductDetail', { id: m.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                    <ProductThumb tint={medTint(m.category)} image={m.image} size={44} />
                    <View style={{ flex: 1 }}>
                      <T w="bold" size={14}>{m.name}</T>
                      <T size={12} color={colors.muted}>{m.pack}</T>
                    </View>
                    <T w="bold" size={14}>{rupees(m.price)}</T>
                  </Pressable>
                ))}
              </ResultGroup>
            ) : null}
            {results.labs.length ? (
              <ResultGroup title="Lab tests">
                {results.labs.map((l) => (
                  <Pressable key={l.id} onPress={() => navigation.navigate('LabTestDetail', { id: l.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: service.lab.bg, alignItems: 'center', justifyContent: 'center' }}>
                      <DuoIcon name="report" size={26} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T w="bold" size={14}>{l.name}</T>
                      <T size={12} color={colors.muted}>{l.kind === 'package' ? `${l.tests} tests` : l.sample}</T>
                    </View>
                    <T w="bold" size={14}>{rupees(l.price)}</T>
                  </Pressable>
                ))}
              </ResultGroup>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function ResultGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: colors.line }}>
      <T w="bold" size={12} color={colors.muted} style={{ marginTop: 8, marginBottom: 2, letterSpacing: 0.6 }}>
        {title.toUpperCase()}
      </T>
      {children}
    </View>
  );
}
