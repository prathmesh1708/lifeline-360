import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { BadgeCheck, BedDouble, Building2, Camera, CheckCircle2, ChevronRight, Clock, Hourglass, Image as ImageIcon, MapPin, Navigation, Phone, Search, ShieldAlert, Stethoscope } from 'lucide-react-native';
import T from '../components/T';
import { AppBar, BottomBar, Button, Chip, EmptyState, Field, RadioDot, Section, StatusBadge, Timeline } from '../components/ui';
import BannerCarousel from '../components/BannerCarousel';
import { colors, radius, service } from '../theme';
import { newId, useStore } from '../store/AppStore';
import { payForBooking } from '../api/payments';
import {
  ayushmanApi,
  CARD_LABEL,
  HOSPITAL_STEP,
  hospitalApi,
  pickDocumentPhoto,
  type AyushmanCard,
  type AyushmanDoc,
  type CardStatus,
  type Hospital,
  type HospitalRequest,
} from '../api/hospital';
import { ApiError } from '../api/client';
import { useMyLocation } from '../api/location';
import { directionsUrl, mapsApi, newSessionToken, placeUrl, type RoadRoute, type Suggestion } from '../api/maps';
import { LiveMap } from '../components/LiveMap';
import { LocationNotice } from '../components/LocationNotice';

/**
 * Ayushman Bharat (PM-JAY) hospitals.
 *
 * The card comes first: a customer photographs their PM-JAY card, Lifeline 360
 * staff verify it, and only then can they ask an empanelled hospital for
 * admission. Hospitals that have registered with Lifeline answer in the app;
 * the rest are directory listings with a call button.
 */

const S = service.hospital;

const CARD_TONE: Record<CardStatus, { bg: string; fg: string; icon: React.ReactNode }> = {
  none: { bg: S.bg, fg: S.text, icon: <ShieldAlert size={22} color={S.fg} /> },
  pending: { bg: '#FFF6DA', fg: '#7A5A00', icon: <Hourglass size={22} color="#C99A12" /> },
  verified: { bg: colors.greenSoft, fg: colors.greenText, icon: <BadgeCheck size={22} color={colors.green} /> },
  rejected: { bg: colors.redSoft, fg: colors.redText, icon: <ShieldAlert size={22} color={colors.red} /> },
};

/* ------------------------------------------------------------------ list */

/** Where "nearby" is measured from: the phone's position, or the chosen address while location is off. */
function useNear(me: ReturnType<typeof useMyLocation>): { lat: number; lng: number; label: string } | null {
  const { addresses, addressId } = useStore();
  if (me.point) return { ...me.point, label: 'you' };
  const a = addresses.find((x) => x.id === addressId) ?? addresses[0];
  if (me.status === 'loading' || !a?.location) return null;
  return { ...a.location, label: [a.area, a.city].filter(Boolean).join(', ') || a.label };
}

export function HospitalHomeScreen({ navigation }: any) {
  const [card, setCard] = useState<AyushmanCard | null>(null);
  const [list, setList] = useState<Hospital[] | null>(null);
  const [error, setError] = useState('');
  const [speciality, setSpeciality] = useState('');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [google, setGoogle] = useState<Suggestion[]>([]);
  const me = useMyLocation();
  const near = useNear(me);
  const session = useRef(newSessionToken());
  /** Only the latest request may fill the list: an older, slower answer is dropped. */
  const latest = useRef(0);
  const q = search.trim();
  const { lat, lng } = near ?? {};
  const locating = me.status === 'loading';

  const load = useCallback(async () => {
    const mine = ++latest.current;
    const at = lat != null && lng != null ? { lat, lng } : undefined;
    ayushmanApi.card().then(setCard).catch(() => {});
    // Nowhere to look around and nothing typed: ask for a location or a search instead of listing the whole country.
    if (!at && !q) {
      setList(locating ? null : []);
      setGoogle([]);
      return;
    }
    // Google's hospitals are extra: without them the list still works.
    const extra = q.length >= 2 ? mapsApi.autocomplete(q, session.current, at, 'hospital') : at && !q ? mapsApi.hospitals(at) : Promise.resolve([]);
    extra.catch(() => []).then((g) => mine === latest.current && setGoogle(g));
    try {
      const h = await hospitalApi.list({ speciality, search: q, ...at });
      if (mine !== latest.current) return;
      setList(h);
      setError('');
    } catch (e) {
      if (mine === latest.current) setError((e as Error).message);
    }
  }, [speciality, q, lat, lng, locating]);

  // Typing waits for a pause, so each keystroke isn't a request.
  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const more = useMemo(() => {
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const listed = (list || []).map((h) => plain(h.name));
    return google.filter((g) => !listed.some((n) => plain(g.main).startsWith(n) || n.startsWith(plain(g.main)))).slice(0, 10);
  }, [google, list]);

  // Specialities the hospitals on the list actually offer, so no filter comes back empty.
  const specialities = useMemo(() => [...new Set((list || []).flatMap((h) => h.specialities))].slice(0, 12), [list]);
  const tone = CARD_TONE[card?.status || 'none'];
  const base = CARD_LABEL[card?.status || 'none'];
  // Approved but unpaid is not "ready": say what is still owed, or the patient
  // fills in an admission form and is refused at the end of it.
  const feeDue = card?.status === 'verified' && card.fee?.status === 'due';
  const label = feeDue
    ? { title: 'One step left on your card', text: `Pay the ₹${(card?.fee?.amount || 0).toLocaleString('en-IN')} verification charge to start sending admission requests.` }
    : base;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Hospitals" subtitle="Treatment on your Ayushman card" />
      <ScrollView
        contentContainerStyle={{ gap: 8, paddingBottom: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([load(), me.refresh()]);
              setRefreshing(false);
            }}
          />
        }>
        <BannerCarousel placement="hospital" navigation={navigation} style={{ marginTop: 12 }} />
        <Section>
          <Pressable
            onPress={() => navigation.navigate('AyushmanVerify')}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: feeDue ? '#FFF6DA' : tone.bg }}>
            {feeDue ? <Hourglass size={22} color="#C99A12" /> : tone.icon}
            <View style={{ flex: 1 }}>
              <T w="bold" size={14} color={feeDue ? '#7A5A00' : tone.fg}>
                {label.title}
              </T>
              <T size={12} color={colors.ink2} style={{ marginTop: 2 }}>
                {card?.status === 'rejected' && card.rejectionReason ? card.rejectionReason : label.text}
              </T>
              {card?.status === 'verified' && card.number ? (
                <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  Card {card.number}
                </T>
              ) : null}
            </View>
            <ChevronRight size={18} color={colors.muted} />
          </Pressable>
        </Section>

        <Section title="Find a hospital">
          {me.status !== 'ok' && me.status !== 'loading' ? (
            <LocationNotice
              text={near ? `Showing hospitals near ${near.label}. Turn it on for hospitals near you.` : 'Turn it on to see hospitals near you, or search below.'}
              onEnable={me.enable}
              style={{ marginBottom: 12 }}
            />
          ) : null}
          <Field placeholder="Search any hospital, area or city" value={search} onChangeText={setSearch} autoCorrect={false} left={<Search size={16} color={colors.muted} />} />
          {specialities.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
              <Chip label="All" active={!speciality} onPress={() => setSpeciality('')} />
              {specialities.map((s) => (
                <Chip key={s} label={s} active={s === speciality} onPress={() => setSpeciality(s === speciality ? '' : s)} />
              ))}
            </ScrollView>
          ) : null}
        </Section>

        <Section title={list && (q || near) ? `${list.length} hospital${list.length === 1 ? '' : 's'} ${q ? 'found' : 'nearby'}` : 'Hospitals'}>
          {!list ? (
            error ? (
              <T color={colors.redText}>{error}</T>
            ) : (
              <ActivityIndicator color={S.fg} />
            )
          ) : list.length ? (
            <View style={{ gap: 10 }}>
              {list.map((h) => (
                <HospitalCard key={h.id} h={h} onPress={() => navigation.navigate('HospitalDetail', { id: h.id })} />
              ))}
            </View>
          ) : (
            <EmptyState icon={<Building2 size={28} color={colors.muted} />} title={q || near ? 'No hospitals here yet' : 'Where are you?'} text={q || near ? 'We’re adding hospitals city by city. Try a different search.' : 'Turn on your location or search for a hospital, area or city.'} />
          )}
        </Section>
        {more.length && !speciality ? (
          <Section title={q ? 'More from Google Maps' : 'More hospitals near you'}>
            <T size={12} color={colors.muted} style={{ marginBottom: 10 }}>
              These are from Google Maps. Ask the hospital whether it accepts the Ayushman card.
            </T>
            <View style={{ gap: 10 }}>
              {more.map((g) => (
                <Pressable
                  key={g.placeId}
                  onPress={() => Linking.openURL(placeUrl(g))}
                  accessibilityRole="button"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14 }}>
                  <MapPin size={18} color={S.fg} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T w="bold" size={14}>{g.main}</T>
                    <T size={12} color={colors.muted} numberOfLines={2}>{[g.secondary, g.distanceKm != null ? `${g.distanceKm} km` : ''].filter(Boolean).join(' · ')}</T>
                  </View>
                  <Navigation size={18} color={colors.teal} />
                </Pressable>
              ))}
            </View>
          </Section>
        ) : null}
        <T size={12} color={colors.muted} center style={{ marginTop: 4, paddingHorizontal: 24 }}>
          Ayushman Bharat (PM-JAY) is a Government of India scheme. Lifeline 360 helps you reach empanelled hospitals; the hospital decides and admits.
        </T>
      </ScrollView>
    </View>
  );
}

function HospitalCard({ h, onPress }: { h: Hospital; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: S.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Building2 size={22} color={S.fg} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T w="bold" size={15}>
            {h.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <MapPin size={13} color={colors.muted} />
            <T size={12} color={colors.muted}>
              {[h.area, h.city].filter(Boolean).join(', ')}
              {h.distanceKm != null ? ` · ${h.distanceKm} km` : ''}
            </T>
          </View>
          {h.specialities.length ? (
            <T size={12} color={colors.muted} numberOfLines={1}>
              {h.specialities.slice(0, 3).join(' · ')}
            </T>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {/* Whether the card works here at all comes first — it decides everything else. */}
        <Tag text={h.ayushman ? 'Ayushman accepted' : 'Ayushman not accepted'} tone={h.ayushman ? 'good' : 'warn'} />
        {h.registered ? (
          <Tag
            text={h.accepting ? (h.beds.available > 0 ? `${h.beds.available} bed${h.beds.available === 1 ? '' : 's'} free` : 'No free beds listed') : 'Not taking requests'}
            tone={h.accepting && h.beds.available > 0 ? 'good' : 'warn'}
          />
        ) : (
          <Tag text="Call to enquire" tone="plain" />
        )}
        {h.emergency24x7 ? <Tag text="24×7 emergency" tone="plain" /> : null}
        {h.bloodBank ? <Tag text="Blood bank" tone="plain" /> : null}
      </View>
      {h.ayushmanAdmissions > 0 ? (
        <T size={12} color={colors.muted}>
          {h.ayushmanAdmissions === 1
            ? '1 patient admitted here on an Ayushman card through Lifeline 360'
            : `${h.ayushmanAdmissions.toLocaleString('en-IN')} patients admitted here on an Ayushman card through Lifeline 360`}
        </T>
      ) : null}
    </Pressable>
  );
}

function Tag({ text, tone }: { text: string; tone: 'good' | 'warn' | 'plain' }) {
  const c = tone === 'good' ? { bg: colors.greenSoft, fg: colors.greenText } : tone === 'warn' ? { bg: colors.redSoft, fg: colors.redText } : { bg: colors.bg, fg: colors.ink2 };
  return (
    <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: c.bg }}>
      <T w="bold" size={12} color={c.fg}>
        {text}
      </T>
    </View>
  );
}

/* ---------------------------------------------------------------- detail */

export function HospitalDetailScreen({ navigation, route }: any) {
  const [h, setH] = useState<Hospital | null>(null);
  const [road, setRoad] = useState<RoadRoute | null>(null);
  const me = useMyLocation();
  const near = useNear(me);
  const { lat, lng } = near ?? {};
  useEffect(() => {
    if (!h?.location || lat == null || lng == null) return;
    let live = true;
    mapsApi.route({ lat, lng }, h.location).then((r) => live && setRoad(r)).catch(() => {});
    return () => {
      live = false;
    };
  }, [h, lat, lng]);
  const [card, setCard] = useState<AyushmanCard | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    hospitalApi
      .get(route.params.id)
      .then(setH)
      .catch((e) => setError(e.message));
    ayushmanApi.card().then(setCard).catch(() => {});
  }, [route.params.id]);

  if (!h) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Hospital" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={S.fg} />}</View>
      </View>
    );
  }
  const verified = card?.status === 'verified';
  // Approved but unpaid: the request would be refused, so send them to the card
  // screen to settle it rather than into a form that cannot be submitted.
  const feeDue = card?.fee?.status === 'due';
  const cardReady = verified && !feeDue;
  const canRequest = h.ayushman && h.registered && h.accepting;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={h.name} subtitle={[h.area, h.city].filter(Boolean).join(', ')} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Tag text={h.ayushman ? 'Ayushman empanelled' : 'Ayushman not accepted'} tone={h.ayushman ? 'good' : 'warn'} />
            {h.category ? <Tag text={h.category} tone="plain" /> : null}
            {h.accreditation ? <Tag text={h.accreditation} tone="plain" /> : null}
          </View>
          {h.about ? (
            <T size={13} color={colors.ink2} style={{ marginTop: 10 }}>
              {h.about}
            </T>
          ) : null}
          <T size={12} color={colors.muted} style={{ marginTop: 10 }}>
            {!h.ayushman
              ? 'This hospital is not PM-JAY empanelled, so your Ayushman card cannot be used here. You can still call them.'
              : h.ayushmanAdmissions > 0
                ? `${h.ayushmanAdmissions.toLocaleString('en-IN')} patient${h.ayushmanAdmissions === 1 ? ' has' : 's have'} been admitted here on an Ayushman card through Lifeline 360.`
                : 'No Lifeline 360 patient has been admitted here on the card yet.'}
          </T>
        </Section>

        <Section title="Beds">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Stat label="Free now" value={h.registered ? String(h.beds.available) : '—'} />
            <Stat label="Free ICU" value={h.registered ? String(h.beds.icu) : '—'} />
            <Stat label="In total" value={h.beds.total ? String(h.beds.total) : '—'} />
          </View>
          <T size={12} color={colors.muted} style={{ marginTop: 10 }}>
            {!h.registered
              ? 'This hospital isn’t on Lifeline 360 yet — call them to check.'
              : h.beds.updatedAt
                ? `The hospital updates these itself · last ${new Date(h.beds.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. Confirm when you call.`
                : 'The hospital hasn’t declared its free beds yet. Confirm when you call.'}
          </T>
        </Section>

        {h.specialities.length ? (
          <Section title="Specialities">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {h.specialities.map((s) => (
                <View key={s} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: S.bg }}>
                  <T w="semibold" size={12} color={S.text}>
                    {s}
                  </T>
                </View>
              ))}
            </View>
          </Section>
        ) : null}

        <Section title="Getting there">
          {h.location ? (
            <View style={{ marginBottom: 12, gap: 10 }}>
              <LiveMap height={200} style={{ borderRadius: radius.lg }} me={near} destination={h.location} destinationLabel={h.name} route={road?.polyline} edgePadding={{ top: 60, right: 40, bottom: 30, left: 40 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T w="bold" size={13} style={{ flex: 1 }}>
                  {road ? `${road.source === 'estimate' ? 'About ' : ''}${(road.distanceMeters / 1000).toFixed(1)} km${road.source === 'google' ? ` · ${Math.max(1, Math.round(road.durationSec / 60))} min drive` : ' in a straight line'}` : near ? 'Finding the route…' : 'Turn on your location to see the route'}
                </T>
                <Button title="Directions" size="sm" variant="outline" icon={<Navigation size={14} color={S.fg} />} onPress={() => Linking.openURL(directionsUrl(h.location!))} />
              </View>
            </View>
          ) : null}
          <View style={{ gap: 10 }}>
            <IconLine icon={<MapPin size={16} color={colors.muted} />} text={[h.address, h.area, h.city, h.state, h.pincode].filter(Boolean).join(', ')} />
            <IconLine icon={<Clock size={16} color={colors.muted} />} text={h.emergency24x7 ? 'Casualty open 24 hours' : 'Casualty hours vary — call first'} />
            {h.phone ? <IconLine icon={<Phone size={16} color={colors.muted} />} text={h.phone} /> : null}
            {h.emergencyPhone ? <IconLine icon={<Phone size={16} color={colors.red} />} text={`Emergency: ${h.emergencyPhone}`} /> : null}
          </View>
        </Section>
      </ScrollView>
      <BottomBar>
        {h.phone ? (
          <Button title="Call" variant="outline" icon={<Phone size={16} color={S.fg} />} style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${h.phone}`)} />
        ) : null}
        {canRequest ? (
          <Button
            title={cardReady ? 'Request admission' : feeDue ? `Pay ₹${(card?.fee?.amount || 0).toLocaleString('en-IN')} to request` : 'Verify card to request'}
            style={{ flex: 1.4 }}
            onPress={() => (cardReady ? navigation.navigate('HospitalRequest', { id: h.id, name: h.name, specialities: h.specialities }) : navigation.navigate('AyushmanVerify'))}
          />
        ) : !h.ayushman ? null : h.registered ? (
          <Button title="Not taking requests" disabled style={{ flex: 1.4 }} onPress={() => {}} />
        ) : null}
      </BottomBar>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: S.bg, alignItems: 'center' }}>
      <T w="extrabold" size={20} color={S.text}>
        {value}
      </T>
      <T size={11} color={S.text} style={{ marginTop: 2 }}>
        {label}
      </T>
    </View>
  );
}

function IconLine({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ paddingTop: 2 }}>{icon}</View>
      <T size={13} color={colors.ink2} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

/* --------------------------------------------------------- card verify */

export function AyushmanVerifyScreen({ navigation }: any) {
  const [card, setCard] = useState<AyushmanCard | null>(null);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const load = useCallback(() => ayushmanApi.card().then(setCard).catch((e) => setError(e.message)), []);

  /** Settles the one-off verification charge, then re-reads the card. */
  const payFee = async () => {
    if (!card) return;
    setPaying(true);
    setError('');
    try {
      if (await payForBooking('ayushman', card.customerId)) await load();
    } catch (e: any) {
      setError(e.message || 'That payment did not go through. Please try again.');
    } finally {
      setPaying(false);
    }
  };
  useEffect(() => {
    load();
  }, [load]);

  if (!card) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Ayushman card" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={S.fg} />}</View>
      </View>
    );
  }
  const tone = CARD_TONE[card.status];
  const label = CARD_LABEL[card.status];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Ayushman card" subtitle="Verified once, used for every hospital" />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: tone.bg }}>
            {tone.icon}
            <View style={{ flex: 1 }}>
              <T w="bold" size={15} color={tone.fg}>
                {label.title}
              </T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>
                {card.status === 'rejected' && card.rejectionReason ? card.rejectionReason : label.text}
              </T>
            </View>
          </View>
        </Section>

        {/* The verification charge. It exists only after an admin approves the
            card, so nobody is asked to pay for one that was turned down. */}
        {card.fee?.required && card.fee.status !== 'none' ? (
          <Section title="Verification charge">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T w="bold" size={15}>
                  ₹{(card.fee.amount || 0).toLocaleString('en-IN')}
                </T>
                <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  {card.fee.status === 'paid'
                    ? 'Paid — your card is ready to use at any empanelled hospital.'
                    : 'A one-off charge for verifying your card. Pay it to start sending admission requests.'}
                </T>
              </View>
              {card.fee.status === 'paid' ? (
                <Tag text="Paid" tone="good" />
              ) : (
                <Button title={paying ? 'Paying…' : 'Pay now'} disabled={paying} onPress={payFee} />
              )}
            </View>
            {error ? (
              <T size={12} color={colors.redText} style={{ marginTop: 8 }}>
                {error}
              </T>
            ) : null}
          </Section>
        ) : null}

        {card.documents.map((doc) => (
          <DocumentSection key={doc.type} doc={doc} onSaved={setCard} />
        ))}

        <Section>
          <T size={12} color={colors.muted}>
            Your card photo is private: only you and the Lifeline 360 team who verify it can open it. Hospitals see your name and card number on a request, not the photo.
          </T>
        </Section>
      </ScrollView>
      {card.status === 'verified' ? (
        <BottomBar>
          {card.fee?.status === 'due' ? (
            <Button title={paying ? 'Paying…' : `Pay ₹${(card.fee.amount || 0).toLocaleString('en-IN')} to finish`} disabled={paying} style={{ flex: 1 }} onPress={payFee} />
          ) : (
            <Button title="Find a hospital" style={{ flex: 1 }} onPress={() => navigation.navigate('HospitalHome')} />
          )}
        </BottomBar>
      ) : null}
    </View>
  );
}

const DOC_STATE: Record<AyushmanDoc['state'], { label: string; tone: 'good' | 'warn' | 'plain' }> = {
  missing: { label: 'Not sent', tone: 'plain' },
  pending: { label: 'Under review', tone: 'warn' },
  approved: { label: 'Verified', tone: 'good' },
  rejected: { label: 'Send again', tone: 'warn' },
  expired: { label: 'Expired', tone: 'warn' },
};

/** One document the admin asks for: its number, expiry and photo. */
function DocumentSection({ doc, onSaved }: { doc: AyushmanDoc; onSaved: (c: AyushmanCard) => void }) {
  const [number, setNumber] = useState(doc.document?.number || '');
  const [holderName, setHolderName] = useState(doc.document?.holderName || '');
  const [expiryDate, setExpiryDate] = useState(doc.document?.expiryDate || '');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const state = DOC_STATE[doc.state];

  const send = async (source: 'camera' | 'gallery') => {
    const file = await pickDocumentPhoto(source);
    if (!file) return;
    setBusy(true);
    setErrors({});
    try {
      onSaved(await ayushmanApi.upload(doc.type, file, { number, holderName, expiryDate }));
    } catch (e) {
      const fe = e instanceof ApiError ? e.fieldErrors : null;
      if (fe) setErrors(fe);
      else Alert.alert('Couldn’t send it', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={doc.title}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Tag text={state.label} tone={state.tone} />
        {!doc.required ? <T size={12} color={colors.muted}>Optional</T> : null}
      </View>
      {doc.description ? (
        <T size={13} color={colors.ink2} style={{ marginBottom: 12 }}>
          {doc.description}
        </T>
      ) : null}
      {doc.document?.rejectionReason ? (
        <T size={13} color={colors.redText} style={{ marginBottom: 12 }}>
          {doc.document.rejectionReason}
        </T>
      ) : null}
      <View style={{ gap: 14 }}>
        {doc.numberLabel ? <Field label={doc.numberLabel} value={number} onChangeText={setNumber} autoCapitalize="characters" error={errors.number} /> : null}
        <Field label="Name on the card" value={holderName} onChangeText={setHolderName} autoCapitalize="words" error={errors.holderName} />
        {doc.needsExpiry ? <Field label="Valid until (YYYY-MM-DD)" value={expiryDate} onChangeText={setExpiryDate} placeholder="2029-03-31" error={errors.expiryDate} /> : null}
        {errors.file ? <T size={12} color={colors.redText}>{errors.file}</T> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={busy ? 'Sending…' : 'Take photo'} size="md" disabled={busy} icon={<Camera size={16} color={colors.white} />} style={{ flex: 1 }} onPress={() => send('camera')} />
          <Button title="Choose file" variant="outline" size="md" disabled={busy} icon={<ImageIcon size={16} color={S.fg} />} style={{ flex: 1 }} onPress={() => send('gallery')} />
        </View>
        {doc.document?.uploadedAt ? (
          <T size={12} color={colors.muted}>
            Sent {new Date(doc.document.uploadedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            {doc.state === 'approved' ? ' · verified' : ''}
          </T>
        ) : null}
      </View>
    </Section>
  );
}

/* -------------------------------------------------------- raise request */

const URGENCIES = [
  { key: 'Planned', note: 'A scheduled admission or surgery' },
  { key: 'Urgent', note: 'Needed within a few days' },
  { key: 'Emergency', note: 'Needs a bed now' },
] as const;

export function HospitalRequestScreen({ navigation, route }: any) {
  const { id, name, specialities = [] } = route.params;
  const { user, addBooking, notify } = useStore();
  const [patient, setPatient] = useState(user?.name ?? '');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [relation, setRelation] = useState('Self');
  const [speciality, setSpeciality] = useState<string>(specialities[0] || '');
  const [reason, setReason] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [urgency, setUrgency] = useState<'Planned' | 'Urgent' | 'Emergency'>('Planned');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ok = patient.trim().length > 1 && reason.trim().length > 4 && phone.length === 10 && !sending;

  const attach = async () => {
    const file = await pickDocumentPhoto('gallery');
    if (!file) return;
    setUploading(true);
    try {
      const fileId = await hospitalApi.uploadAttachment(file);
      setAttachments((a) => [...a, fileId].slice(0, 5));
    } catch (e) {
      Alert.alert('Couldn’t attach it', (e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    setSending(true);
    setErrors({});
    let r: HospitalRequest;
    try {
      r = await hospitalApi.request(id, {
        patient: { name: patient.trim(), age: age ? Number(age) : undefined, gender, relation },
        speciality,
        reason: reason.trim(),
        preferredDate,
        urgency,
        contactPhone: phone.replace(/\D/g, '').slice(-10),
        attachments,
      });
    } catch (e) {
      const fe = e instanceof ApiError ? e.fieldErrors : null;
      if (fe) setErrors(fe);
      else Alert.alert('Couldn’t send the request', (e as Error).message);
      setSending(false);
      return;
    }
    addBooking({
      id: r.id || newId('H'),
      service: 'hospital',
      title: `Admission · ${speciality || 'General'}`,
      subtitle: name,
      when: preferredDate || (urgency === 'Emergency' ? 'Needs a bed now' : 'As soon as possible'),
      status: HOSPITAL_STEP[r.status].badge,
      amount: null,
      createdAt: Date.now(),
      meta: { serverId: r.id, hospitalId: id, hospital: name, speciality, urgency, patient: patient.trim() },
    });
    notify({ title: 'Admission request sent', text: `${name} will respond shortly`, service: 'hospital' });
    navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'HospitalRequestStatus', params: { id: r.id } }] });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Request admission" subtitle={name} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <Section title="Who needs treatment">
          <View style={{ gap: 14 }}>
            <Field label="Patient name" value={patient} onChangeText={setPatient} placeholder="Full name, as on the card" autoCapitalize="words" error={errors['patient.name']} />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Field label="Age" value={age} onChangeText={(t) => setAge(t.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" style={{ flex: 1 }} error={errors['patient.age']} />
              <View style={{ flex: 2, gap: 6 }}>
                <T w="semibold" size={13} color={colors.ink2}>
                  Gender
                </T>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {['Male', 'Female', 'Other'].map((g) => (
                    <Chip key={g} label={g} active={g === gender} onPress={() => setGender(g === gender ? '' : g)} />
                  ))}
                </View>
              </View>
            </View>
            <View style={{ gap: 6 }}>
              <T w="semibold" size={13} color={colors.ink2}>
                This is for
              </T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {['Self', 'Parent', 'Spouse', 'Child', 'Other'].map((r) => (
                  <Chip key={r} label={r} active={r === relation} onPress={() => setRelation(r)} />
                ))}
              </View>
            </View>
            <Field label="Contact number" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" hint="The hospital calls this number." error={errors.contactPhone} />
          </View>
        </Section>

        {specialities.length ? (
          <Section title="Department">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {specialities.map((s: string) => (
                <Chip key={s} label={s} active={s === speciality} onPress={() => setSpeciality(s === speciality ? '' : s)} />
              ))}
            </View>
          </Section>
        ) : null}

        <Section title="What is needed">
          <View style={{ gap: 14 }}>
            <Field
              label="Tell the hospital what’s wrong"
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Chest pain for two weeks, angiography advised by Dr. Rao"
              multiline
              style={{ minHeight: 90 }}
              error={errors.reason}
            />
            <Field label="Preferred date (optional)" value={preferredDate} onChangeText={setPreferredDate} placeholder="YYYY-MM-DD" error={errors.preferredDate} />
          </View>
        </Section>

        <Section title="How soon">
          {URGENCIES.map((u) => (
            <Pressable key={u.key} onPress={() => setUrgency(u.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <RadioDot on={urgency === u.key} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={14} color={u.key === 'Emergency' ? colors.redText : colors.ink}>
                  {u.key}
                </T>
                <T size={12} color={colors.muted}>
                  {u.note}
                </T>
              </View>
            </Pressable>
          ))}
          {urgency === 'Emergency' ? (
            <T size={12} color={colors.redText} style={{ marginTop: 6 }}>
              In a real emergency, call an ambulance or go straight to casualty — don’t wait for a reply here.
            </T>
          ) : null}
        </Section>

        <Section title="Earlier reports (optional)">
          <T size={13} color={colors.ink2} style={{ marginBottom: 12 }}>
            Attach a referral letter or any reports the doctor should see. Only this hospital and Lifeline 360 staff can open them.
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Button title={uploading ? 'Attaching…' : 'Attach a report'} variant="outline" size="md" disabled={uploading || attachments.length >= 5} onPress={attach} />
            {attachments.length ? (
              <T size={13} color={colors.greenText}>
                {attachments.length} attached
              </T>
            ) : null}
          </View>
        </Section>
      </ScrollView>
      <BottomBar>
        <Button title={sending ? 'Sending…' : 'Send request'} disabled={!ok} style={{ flex: 1 }} onPress={submit} />
      </BottomBar>
    </View>
  );
}

/* ---------------------------------------------------------------- status */

const STEPS = [
  { title: 'Request sent', note: 'To the hospital you chose' },
  { title: 'Hospital reviewing', note: 'Checking beds and the department' },
  { title: 'Admission confirmed', note: 'Come on the day they give you' },
  { title: 'Admitted', note: 'You’re in the hospital’s care' },
];

export function HospitalRequestStatusScreen({ route }: any) {
  const { updateBooking, notify } = useStore();
  const id: string = route.params.id;
  const [r, setR] = useState<HospitalRequest | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = useCallback(
    (next: HospitalRequest) => {
      setR((prev) => {
        if (prev && prev.status !== next.status && ['accepted', 'declined', 'admitted'].includes(next.status)) {
          notify({ title: HOSPITAL_STEP[next.status].title, text: next.hospital.name, service: 'hospital' });
        }
        return next;
      });
      updateBooking(next.id, { status: HOSPITAL_STEP[next.status].badge });
    },
    [notify, updateBooking],
  );
  const load = useCallback(
    () =>
      hospitalApi
        .getRequest(id)
        .then(apply)
        .then(() => setError(''))
        .catch((e) => setError(e.message)),
    [id, apply],
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  if (!r) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Admission request" />
        <View style={{ padding: 24, alignItems: 'center' }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={S.fg} />}</View>
      </View>
    );
  }
  const step = HOSPITAL_STEP[r.status].step;
  const cancel = () =>
    Alert.alert('Cancel this request?', 'The hospital will be told you no longer need the bed.', [
      { text: 'Keep it' },
      {
        text: 'Cancel request',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            apply(await hospitalApi.cancel(id, 'Not needed any more'));
          } catch (e) {
            Alert.alert('Something went wrong', (e as Error).message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Admission request" subtitle={r.code} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>
                {HOSPITAL_STEP[r.status].title}
              </T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>
                {r.patient.name} · {r.speciality || 'General'} · {r.hospital.name}
              </T>
              {r.status === 'declined' ? (
                <T size={13} color={colors.ink2} style={{ marginTop: 6 }}>
                  {r.declineReason || 'Try another hospital from the list.'}
                </T>
              ) : null}
            </View>
            <StatusBadge status={HOSPITAL_STEP[r.status].badge} />
          </View>
          {r.hospital.phone ? (
            <Button title="Call hospital" size="md" icon={<Phone size={16} color={colors.white} />} style={{ marginTop: 14 }} onPress={() => Linking.openURL(`tel:${r.hospital.phone}`)} />
          ) : null}
        </Section>

        {r.response?.respondedAt && r.status !== 'declined' ? (
          <Section title="When to come">
            <View style={{ gap: 10 }}>
              <IconLine icon={<CheckCircle2 size={16} color={colors.green} />} text={`Admission on ${r.response.admitDate}`} />
              {r.response.department ? <IconLine icon={<Stethoscope size={16} color={colors.muted} />} text={r.response.department} /> : null}
              {r.response.contactPerson ? <IconLine icon={<BedDouble size={16} color={colors.muted} />} text={`Ask for ${r.response.contactPerson}`} /> : null}
              {r.response.contactPhone ? <IconLine icon={<Phone size={16} color={colors.muted} />} text={r.response.contactPhone} /> : null}
              {r.response.message ? <IconLine icon={<Building2 size={16} color={colors.muted} />} text={r.response.message} /> : null}
              <IconLine icon={<MapPin size={16} color={colors.muted} />} text={[r.hospital.address, r.hospital.area, r.hospital.city].filter(Boolean).join(', ')} />
            </View>
            <T size={12} color={colors.muted} style={{ marginTop: 12 }}>
              Carry your Ayushman card, a photo ID and any earlier reports.
            </T>
          </Section>
        ) : null}

        {step > 0 ? (
          <Section title="Status">
            <Timeline steps={STEPS} current={step} />
          </Section>
        ) : null}

        {['pending', 'accepted'].includes(r.status) ? (
          <Section>
            <Button title={busy ? 'Cancelling…' : 'Cancel request'} variant="ghost" disabled={busy} onPress={cancel} />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
