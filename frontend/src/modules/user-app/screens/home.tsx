import React, { useMemo, useState } from 'react';
import { Dimensions, FlatList, Image, ImageSourcePropType, Linking, Pressable, ScrollView, StatusBar, TextInput, View } from '@/modules/app-kit/rn';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { ArrowRight, Bell, Calendar, ChevronDown, ChevronRight, MapPin, Mic, Search, X } from 'lucide-react';
import T from '../components/T';
import { meApi } from '../api/me';
import { AppBar, Avatar, EmptyState, SearchBox, SectionHeader, ServiceBadge } from '../components/ui';
import { DuoIcon, Fade, LifelineMark, ProductThumb } from '../components/brand';
import { SosButton } from '../components/SosButton';
import { colors, radius, service, shadow } from '../theme';
import { doctors, images, labItems, medicines, medTint } from '../data/catalog';
import { appConfig, serviceOn, type AppBanner } from '../api/catalog';
import { useStore } from '../store/AppStore';
import { firstName, greeting, rupees, timeAgo } from '../utils/format';
import { useCatalogVersion } from '../api/catalog';
import { mapsApi } from '../api/maps';
import { useMyLocation } from '../api/location';
import { LocationNotice } from '../components/LocationNotice';

const { width: W } = Dimensions.get('window');

/* ------------------------------------------------------------------ Home */

type HomeBanner = {
  key: string;
  img?: ImageSourcePropType;
  /** Admin-uploaded poster: shown full-bleed, as designed. */
  poster?: ImageSourcePropType;
  tint: string;
  tint2: string;
  title: string;
  accent: string;
  text: string;
  cta: string;
  go?: () => void;
};

/** Where each admin "Open a service" choice leads in the app. */
const SERVICE_SCREENS: Record<string, [string, object?]> = {
  doctor: ['FindDoctor', {}],
  medicine: ['MedicineStore'],
  lab: ['LabHome'],
  nursing: ['NursingHome'],
  ambulance: ['AmbulanceBook'],
  blood: ['BloodRequest'],
  membership: ['MembershipPlans'],
};

function bannerAction(b: AppBanner, navigation: any): (() => void) | undefined {
  if (b.linkType === 'url' && b.linkValue) return () => Linking.openURL(b.linkValue!);
  if (b.linkType === 'service' && b.linkValue && SERVICE_SCREENS[b.linkValue] && serviceOn(b.linkValue)) {
    const [screen, params] = SERVICE_SCREENS[b.linkValue];
    return () => navigation.navigate(screen, params);
  }
  return undefined;
}

export function HomeScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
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

  const builtInBanners: HomeBanner[] = [
    { key: 'hero', img: images.heroCare, tint: '#D4EFE9', tint2: '#ECF8F5', title: 'Care made', accent: 'simple', text: 'Doctors, medicines and lab tests, right at your doorstep.', cta: 'Explore services', go: () => navigation.navigate('FindDoctor', {}) },
    { key: 'member', img: images.bannerFamily, tint: '#FFEFC2', tint2: '#FFF8E4', title: 'One membership,', accent: 'whole family', text: 'Consultation and lab benefits together.', cta: 'View plans', go: () => navigation.navigate('MembershipPlans') },
    { key: 'lab', img: images.bannerLab, tint: '#D9E6FB', tint2: '#EEF4FD', title: 'Lab tests', accent: 'at home', text: 'Sample pickup from home, digital reports in the app.', cta: 'Book a test', go: () => navigation.navigate('LabHome') },
  ];
  // Banners from Admin → App content → Banners replace the built-in ones when any are live.
  const banners: HomeBanner[] = useMemo(() => {
    const live = appConfig.banners.filter((b) => (b.placement || 'home') === 'home');
    if (!live.length) return builtInBanners;
    return live.map((b) => ({
      key: `admin-${b.id}`,
      poster: b.imageUrl ? { uri: b.imageUrl } : undefined,
      tint: '#D4EFE9',
      tint2: '#ECF8F5',
      title: b.title,
      accent: '',
      text: b.subtitle || '',
      cta: 'Learn more',
      go: bannerAction(b, navigation),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogVersion, navigation]);
  const [slide, setSlide] = useState(0);
  const cardW = Math.min(W, 430) - 36;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }}>
          <Fade color="#CDEDE6" to={colors.bg} direction="vertical" fromOpacity={1} toOpacity={1} />
        </View>

        <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18 }}>
          {/* Brand bar */}
          <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow.card }}>
                <LifelineMark size={28} />
              </View>
              <View>
                <T w="extrabold" size={17}>
                  Lifeline <T w="extrabold" size={17} color={colors.teal}>360</T>
                </T>
                <T w="bold" size={9} color={colors.muted} style={{ letterSpacing: 2.2 }}>
                  HEALTHCARE
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                accessibilityLabel={`Notifications, ${unread} unread`}
                onPress={() => navigation.navigate('Notifications')}
                style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1, ...shadow.card })}>
                <Bell size={20} color={colors.ink} />
                {unread ? <View style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.red, borderWidth: 2, borderColor: colors.white }} /> : null}
              </Pressable>
              <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Profile">
                <View style={{ borderWidth: 2, borderColor: colors.white, borderRadius: 23, ...shadow.card }}>
                  <Avatar name={user?.name || 'You'} size={40} tint={{ bg: colors.teal, fg: colors.white }} />
                </View>
              </Pressable>
            </View>
          </View>

          {/* Greeting */}
          <T w="extrabold" size={25} lh={31} style={{ marginTop: 18 }}>
            {greeting()}, <T w="extrabold" size={25} color={colors.teal}>{firstName(user?.name)}</T>
          </T>
          <Pressable
            onPress={() => navigation.navigate('Addresses', { select: true })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8, alignSelf: 'flex-start', height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.75)' }}>
            <MapPin size={14} color={colors.teal} strokeWidth={2.4} />
            <T w="semibold" size={12.5} color={colors.ink2} numberOfLines={1} style={{ maxWidth: 240 }}>
              {address ? [address.area, address.city].filter(Boolean).join(', ') || address.label : locating ? 'Finding your location…' : 'Add your address'}
            </T>
            <ChevronDown size={14} color={colors.ink2} />
          </Pressable>

          {loc.status !== 'ok' && loc.status !== 'loading' ? (
            <LocationNotice text="Turn it on so help and services near you can be found." onEnable={loc.enable} style={{ marginTop: 12 }} />
          ) : null}

          {/* Search */}
          <SearchBox
            placeholder="Search doctors, medicines or tests"
            onPress={() => navigation.navigate('Search')}
            style={{ marginTop: 16, height: 52, ...shadow.raised }}
            right={
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
                <Mic size={18} color={colors.teal} />
              </View>
            }
          />
        </View>

        {/* Hero carousel */}
        <FlatList
          data={banners}
          horizontal
          snapToInterval={cardW + 10}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 18, gap: 10, marginTop: 18 }}
          keyExtractor={(b) => b.key}
          onMomentumScrollEnd={(e) => setSlide(Math.round(e.nativeEvent.contentOffset.x / (cardW + 10)))}
          renderItem={({ item }) =>
            item.poster ? (
              <Pressable onPress={item.go} disabled={!item.go} accessibilityRole={item.go ? 'button' : 'image'} accessibilityLabel={item.title} style={{ width: cardW, height: 158, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: item.tint, ...shadow.card }}>
                <Image source={item.poster} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              </Pressable>
            ) : (
            <Pressable onPress={item.go} accessibilityRole="button" accessibilityLabel={item.cta} style={{ width: cardW, height: 158, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: item.tint, ...shadow.card }}>
              <Fade color={item.tint2} to={item.tint} fromOpacity={1} toOpacity={1} />
              {item.img ? <Image source={item.img} style={{ position: 'absolute', right: 0, top: 0, width: '60%', height: '100%' }} resizeMode="cover" /> : null}
              <Fade color={item.tint2} stops={[0.38, 0.72]} />
              <View style={{ position: 'absolute', left: 18, top: 18, bottom: 18, width: 180, justifyContent: 'space-between' }}>
                <View style={{ gap: 6 }}>
                  <T w="extrabold" size={22} color={colors.tealDeep} lh={26}>
                    {item.title} <T w="extrabold" size={22} color={colors.teal}>{item.accent}</T>
                  </T>
                  <T size={12} color={colors.ink2} lh={17}>
                    {item.text}
                  </T>
                </View>
                {item.go ? (
                <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.teal, ...shadow.card }}>
                  <T w="bold" size={12} color={colors.white}>
                    {item.cta}
                  </T>
                  <ArrowRight size={13} color={colors.white} strokeWidth={2.6} />
                </View>
                ) : null}
              </View>
            </Pressable>
            )
          }
        />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: 10 }}>
          {banners.map((b, k) => (
            <View key={b.key} style={{ width: k === slide ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: k === slide ? colors.teal : '#C9D6D3' }} />
          ))}
        </View>

        <View style={{ paddingHorizontal: 18 }}>
          {/* Main services */}
          <SectionHeader title="Our services" style={{ marginTop: 18 }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, marginTop: 12 }}>
            {serviceOn('ayushman') ? <PhotoService title="Hospitals" sub="Ayushman empanelled" img={images.svcHospital} k="hospital" onPress={() => navigation.navigate('HospitalHome')} /> : null}
            {serviceOn('medicine') ? <PhotoService title="Order medicines" sub="Upload prescription" img={images.svcMeds} k="medicine" onPress={() => navigation.navigate('MedicineStore')} /> : null}
            {serviceOn('lab') ? <PhotoService title="Lab tests" sub="Sample pickup at home" img={images.svcLab} k="lab" onPress={() => navigation.navigate('LabHome')} /> : null}
            {serviceOn('nursing') ? <PhotoService title="Nursing care" sub="Caretakers at home" img={images.svcNurse} k="nursing" onPress={() => navigation.navigate('NursingHome')} /> : null}
          </View>

          {/* Quick services */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, padding: 10, borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, ...shadow.card }}>
            {serviceOn('ambulance') ? <QuickTile label="Ambulance" icon="ambulance" emergency onPress={() => navigation.navigate('AmbulanceBook')} /> : null}
            {serviceOn('blood') ? <QuickTile label="Blood bank" icon="blood" onPress={() => navigation.navigate('BloodRequest')} /> : null}
            <QuickTile label="Health records" icon="report" onPress={() => navigation.navigate('Health')} />
            {serviceOn('membership') ? <QuickTile label="Membership" icon="membership" onPress={() => navigation.navigate('Membership')} /> : null}
          </View>

          {/* Upcoming */}
          {upcoming && upcomingDoc ? (
            <>
              <SectionHeader title="Upcoming appointment" action="View all" onAction={() => navigation.navigate('Bookings')} style={{ marginTop: 24 }} />
              <Pressable
                onPress={() => navigation.navigate('AppointmentDetail', { id: upcoming.id })}
                style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, ...shadow.card }}>
                <Avatar source={upcomingDoc.photo} name={upcomingDoc.name} size={58} rounded="md" />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: colors.tealTint }}>
                    <Calendar size={12} color={colors.teal} strokeWidth={2.4} />
                    <T w="bold" size={11.5} color={colors.tealDark}>
                      {upcoming.when}
                    </T>
                  </View>
                  <T w="bold" size={15} style={{ marginTop: 5 }}>
                    {upcomingDoc.name}
                  </T>
                  <T size={12} color={colors.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                    {upcomingDoc.role} · {upcoming.meta.mode === 'video' ? 'Video consultation' : upcomingDoc.clinic}
                  </T>
                </View>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <ChevronRight size={16} color={colors.ink} />
                </View>
              </Pressable>
            </>
          ) : null}

          {/* Activity */}
          {activeOrder || readyReport ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              {activeOrder ? (
                <Pressable onPress={() => navigation.navigate('OrderTracking', { id: activeOrder.id })} style={{ flex: 1, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 8, ...shadow.card }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue }} />
                    <T w="bold" size={13}>
                      Medicine order
                    </T>
                  </View>
                  <T w="semibold" size={12} color={colors.blue}>
                    {activeOrder.status}
                  </T>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: service.medicine.bg }}>
                    <View style={{ width: `${Math.min(100, ((activeOrder.meta.step ?? 1) / 4) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.blue }} />
                  </View>
                </Pressable>
              ) : null}
              {readyReport ? (
                <Pressable onPress={() => navigation.navigate('ReportView', { id: readyReport.id })} style={{ flex: 1, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 8, ...shadow.card }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green }} />
                    <T w="bold" size={13} numberOfLines={1} style={{ flex: 1 }}>
                      {readyReport.title}
                    </T>
                  </View>
                  <T w="semibold" size={12} color={colors.greenText}>
                    Report ready
                  </T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <T w="bold" size={12} color={colors.teal}>
                      View report
                    </T>
                    <ArrowRight size={12} color={colors.teal} strokeWidth={2.6} />
                  </View>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Emergency: one hold alerts every free ambulance nearby — no form, no hospital to pick. */}
          {serviceOn('ambulance') ? <SosButton navigation={navigation} /> : null}

          {/* Popular checkups */}
          <SectionHeader title="Popular health checkups" action="See all" onAction={() => navigation.navigate('LabHome')} style={{ marginTop: 24 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 10, paddingTop: 12, paddingBottom: 6 }}>
          {labItems
            .filter((l) => l.kind === 'package')
            .map((p) => (
              <Pressable key={p.id} onPress={() => navigation.navigate('LabTestDetail', { id: p.id })} style={{ width: 210, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 6, ...shadow.card }}>
                <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: service.lab.bg, alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
                  <DuoIcon name="report" size={22} />
                </View>
                <T w="bold" size={14} numberOfLines={1}>
                  {p.name}
                </T>
                <T size={12} color={colors.muted}>
                  {p.tests} tests · {p.tat}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
                  <T w="extrabold" size={16}>
                    {rupees(p.price)}
                  </T>
                  {p.mrp > p.price ? (
                    <T size={12} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>
                      {rupees(p.mrp)}
                    </T>
                  ) : null}
                </View>
              </Pressable>
            ))}
        </ScrollView>
      </ScrollView>
    </View>
  );
}

function PhotoService({ title, sub, img, k, onPress }: { title: string; sub: string; img: ImageSourcePropType; k: 'hospital' | 'medicine' | 'lab' | 'nursing'; onPress: () => void }) {
  const s = service[k];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => ({ width: '48.4%', height: 122, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: s.bg, borderWidth: 1, borderColor: colors.white, opacity: pressed ? 0.9 : 1, ...shadow.card })}>
      <Image source={img} style={{ position: 'absolute', right: 0, top: 0, width: '56%', height: '100%' }} resizeMode="cover" />
      <Fade color={s.bg} stops={[0.4, 0.76]} />
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: s.fg }} />
      <View style={{ position: 'absolute', left: 14, top: 14, bottom: 14, width: 100, justifyContent: 'space-between' }}>
        <View style={{ gap: 4 }}>
          <T w="extrabold" size={14.5} color={s.text} lh={18}>
            {title}
          </T>
          <T w="semibold" size={11} color={s.text} style={{ opacity: 0.75 }} lh={14}>
            {sub}
          </T>
        </View>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: s.fg, alignItems: 'center', justifyContent: 'center' }}>
          <ArrowRight size={13} color={colors.white} strokeWidth={3} />
        </View>
      </View>
    </Pressable>
  );
}

const QUICK_BG: Record<'ambulance' | 'blood' | 'report' | 'membership', string> = {
  ambulance: service.ambulance.bg,
  blood: service.blood.bg,
  report: service.lab.bg,
  membership: service.membership.bg,
};

function QuickTile({ label, icon, emergency, onPress }: { label: string; icon: 'ambulance' | 'blood' | 'report' | 'membership'; emergency?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        paddingVertical: 8,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        opacity: pressed ? 0.75 : 1,
      })}>
      <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: QUICK_BG[icon], alignItems: 'center', justifyContent: 'center' }}>
        <DuoIcon name={icon} size={28} />
        {emergency ? (
          <View style={{ position: 'absolute', top: -6, right: -10, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 99, backgroundColor: colors.red, borderWidth: 2, borderColor: colors.white }}>
            <T w="extrabold" size={9} color={colors.white}>
              24/7
            </T>
          </View>
        ) : null}
      </View>
      <T w={emergency ? 'bold' : 'semibold'} size={11} color={emergency ? colors.redText : colors.ink} center numberOfLines={2} lh={14}>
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
        <EmptyState icon={<Bell size={30} color={colors.teal} />} title="You’re all caught up" text="Booking updates, reports and reminders will show up here." />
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
                    <ProductThumb tint={medTint(m.category)} size={44} />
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
