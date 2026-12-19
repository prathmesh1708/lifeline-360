import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Linking, Modal, Pressable, ScrollView, StatusBar, View } from '@/modules/app-kit/rn';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { ArrowLeft, Check, ChevronDown, Hospital, LocateFixed, MapPin, MessageSquare, Phone, Share2, ShieldCheck, Siren, Star, X, XCircle } from 'lucide-react';
import T from '../components/T';
import { AppBar, Button, Chip, Field, RadioDot, SearchBox } from '../components/ui';
import { Fade } from '../components/brand';
import { LiveMap } from '../components/LiveMap';
import { mapsApi, newSessionToken, type Suggestion } from '../api/maps';
import { colors, radius, shadow } from '../theme';
import { ambulanceTypes, hospitals } from '../data/catalog';
import { useStore } from '../store/AppStore';
import { ambulanceApi, currentLocation, followBooking, rupees, type AmbulanceBooking, type DriverPosition, type LatLng, type TypeEstimate } from '../api/ambulance';
import { ApiError } from '../api/client';
import { payForBooking, paymentsApi, type Quote } from '../api/payments';
import { emergencyNumber, useCatalogVersion } from '../api/catalog';
import { telLink } from '../api/help';

/** "Eastern Ring Rd, Vijay Nagar, Indore, Madhya Pradesh, India" → "Eastern Ring Rd, Vijay Nagar". */
const shortArea = (secondary: string) => secondary.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 2).join(', ');

/** First field error, or the message. */
const errorText = (e: unknown) => {
  const err = e as ApiError;
  return err?.fieldErrors ? Object.values(err.fieldErrors)[0] : err?.message || 'Something went wrong.';
};

/** Ambulance payment choices: both are settled after the trip. */
const PAY_OPTIONS = [
  ['cash', 'Cash to the driver', 'Pay the driver at the hospital'],
  ['online', 'Pay online after the trip', 'UPI, card or net banking in the app'],
] as const;

/** Status label shown in the Bookings tab. */
const STATUS_LABEL: Record<AmbulanceBooking['status'], string> = {
  searching: 'Finding ambulance',
  accepted: 'On the way',
  arrived: 'Arrived',
  on_board: 'To hospital',
  reached: 'At hospital',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_driver: 'No ambulance free',
};

/** Keeps the local Bookings list in step with the server booking. */
function useSyncLocal() {
  const { updateBooking } = useStore();
  return (localId: string, b: AmbulanceBooking) =>
    updateBooking(localId, (x) => ({
      status: STATUS_LABEL[b.status],
      amount: b.fare?.final ?? x.amount,
      meta: { ...x.meta, stage: b.status, driver: b.driver?.name },
    }));
}

/* ------------------------------------------------------------------ Book */

export function AmbulanceBookScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const insets = useSafeAreaInsets();
  const { addresses, addressId, addBooking, notify, bookings } = useStore();
  const addr = addresses.find((a) => a.id === addressId) ?? addresses[0];
  const [type, setType] = useState(ambulanceTypes.find((x) => x.id === 'bls')?.id ?? ambulanceTypes[0]?.id);
  const [hospital, setHospital] = useState(hospitals[0]?.id);
  const [condition, setCondition] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'online' | 'cash'>('cash');
  const [pickHospital, setPickHospital] = useState(false);
  /** A hospital found through the map search (not in our list); the server looks up its position from the place id. */
  const [placeHospital, setPlaceHospital] = useState<{ placeId: string; name: string; area: string } | null>(null);
  const [hospitalQuery, setHospitalQuery] = useState('');
  const [hospitalHits, setHospitalHits] = useState<Suggestion[]>([]);
  const [searchingHospitals, setSearchingHospitals] = useState(false);
  /** Groups one search's keystrokes into a single billed Places session. */
  const hospitalSession = useRef(newSessionToken());
  const [loc, setLoc] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(true);
  /** Where the map should centre: the GPS fix, or a saved address the user picked. */
  const [center, setCenter] = useState<LatLng | null>(null);
  /** The point under the map's centre pin — the pickup sent with the booking. */
  const [pin, setPin] = useState<LatLng | null>(null);
  const [pinAddress, setPinAddress] = useState<string | null>(null);
  const [trip, setTrip] = useState<{ km: number | null; min: number | null }>({ km: null, min: null });
  const [estimates, setEstimates] = useState<Record<string, TypeEstimate>>({});
  const firstAddressId = useRef(addressId);
  /** The user picked a hospital themselves: stop auto-choosing the nearest. */
  const choseHospital = useRef(false);
  const settled = useRef(0);
  const geoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState(false);
  const h = hospitals.find((x) => x.id === hospital) ?? hospitals[0];
  /** Where the patient goes: the searched hospital if one was picked, else the listed one. */
  const dest = placeHospital ?? (h ? { name: h.name, area: h.area } : null);
  const t = ambulanceTypes.find((x) => x.id === type) ?? ambulanceTypes[0];

  // Pickup position from the phone's GPS (booking still works without it).
  const locate = () => {
    setLocating(true);
    currentLocation()
      .then(async (p) => {
        setLoc(p);
        // No GPS: start from the saved address instead (the user can still drag the pin).
        const start = p ?? addr?.location ?? (addr ? (await mapsApi.geocode(`${addr.line}, ${addr.area}, ${addr.city} ${addr.pincode}`).catch(() => null))?.location ?? null : null);
        if (start) {
          setCenter(start);
          setPin(start);
        }
      })
      .finally(() => setLocating(false));
  };
  useEffect(locate, []);

  // A saved address chosen from the list: move the map (and pin) there.
  useEffect(() => {
    if (!addr || addressId === firstAddressId.current) return;
    firstAddressId.current = addressId;
    if (addr.location) {
      setCenter(addr.location);
      setPin(addr.location);
      return;
    }
    mapsApi
      .geocode(`${addr.line}, ${addr.area}, ${addr.city} ${addr.pincode}`)
      .then((p) => {
        if (!p) return;
        setCenter(p.location);
        setPin(p.location);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressId]);

  // The pin settled: look up the street address under it (debounced).
  const onPick = (p: LatLng) => {
    if (settled.current++ === 0 && !center) return; // the map's first settle at the default view isn't a choice
    setPin(p);
    if (geoTimer.current) clearTimeout(geoTimer.current);
    geoTimer.current = setTimeout(() => {
      mapsApi
        .reverseGeocode(p)
        .then((place) => setPinAddress(place?.formattedAddress?.replace(/, India$/, '') ?? null))
        .catch(() => {});
    }, 400);
  };

  // Hospitals nearest the pickup first (straight line); road time for the chosen one comes from the estimate.
  const kmTo = (x: (typeof hospitals)[number]) => {
    if (!pin || !x.location) return null;
    const rad = Math.PI / 180;
    const a = Math.sin(((x.location.lat - pin.lat) * rad) / 2) ** 2 + Math.cos(pin.lat * rad) * Math.cos(x.location.lat * rad) * Math.sin(((x.location.lng - pin.lng) * rad) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a));
  };
  const nearby = [...hospitals].sort((a, b) => (kmTo(a) ?? Infinity) - (kmTo(b) ?? Infinity));
  useEffect(() => {
    if (!pin || choseHospital.current || !nearby[0] || kmTo(nearby[0]) == null) return;
    if (nearby[0].id !== hospital) setHospital(nearby[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, catalogVersion]);

  // Fares for this pickup → hospital by road, from the admin's ambulance prices.
  useEffect(() => {
    const t = setTimeout(() => {
      ambulanceApi
        .estimate(placeHospital ? undefined : hospital, pin ?? undefined, placeHospital?.placeId)
        .then((r) => {
          setEstimates(r.distanceKm == null ? {} : Object.fromEntries(r.types.map((x) => [x.id, x])));
          setTrip({ km: r.distanceKm, min: r.durationMinutes });
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [hospital, placeHospital, pin]);

  // Hospitals from Google as the user types in the sheet, nearest the pickup first (debounced).
  const q = hospitalQuery.trim();
  useEffect(() => {
    if (q.length < 2) {
      setHospitalHits([]);
      setSearchingHospitals(false);
      return;
    }
    setSearchingHospitals(true);
    const t = setTimeout(() => {
      mapsApi
        .autocomplete(q, hospitalSession.current, pin ?? loc ?? undefined, 'hospital')
        .then(setHospitalHits)
        .catch(() => setHospitalHits([]))
        .finally(() => setSearchingHospitals(false));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const listedMatches = q ? nearby.filter((x) => `${x.name} ${x.area}`.toLowerCase().includes(q.toLowerCase())) : nearby;
  const closeHospitalSheet = () => {
    setPickHospital(false);
    setHospitalQuery('');
    hospitalSession.current = newSessionToken();
  };
  const chooseListed = (id: string) => {
    choseHospital.current = true;
    setPlaceHospital(null);
    setHospital(id);
    closeHospitalSheet();
  };
  const chooseSearched = (s: Suggestion) => {
    choseHospital.current = true;
    setPlaceHospital({ placeId: s.placeId, name: s.main, area: shortArea(s.secondary) });
    closeHospitalSheet();
  };

  const book = async () => {
    setBusy(true);
    try {
      const body = {
        ambulanceType: t.id,
        ...(placeHospital ? { hospitalPlaceId: placeHospital.placeId } : { hospital: h.id }),
        pickup: { address: pinAddress ?? (addr ? `${addr.line}, ${addr.area}, ${addr.city}` : 'Current location'), location: pin ?? loc ?? undefined },
        patient: { condition: condition ?? '' },
        paymentMethod: payMethod,
      };
      // An emergency booking shouldn't fail on a blip: try once more if the server couldn't be reached.
      // If the first try did go through, the retry gets ACTIVE_BOOKING, which offers to open that booking.
      const b = await ambulanceApi.create(body).catch(async (e) => {
        if (!['UNREACHABLE', 'NETWORK'].includes((e as ApiError).code ?? '')) throw e;
        await new Promise((r) => setTimeout(r, 2000));
        return ambulanceApi.create(body);
      });
      addBooking({
        id: b.code,
        service: 'ambulance',
        title: `${t.name} ambulance`,
        subtitle: `To ${dest?.name ?? 'hospital'}`,
        when: 'Now',
        status: STATUS_LABEL[b.status],
        amount: null,
        createdAt: Date.now(),
        meta: { serverId: b.id, typeId: t.id, hospitalId: placeHospital ? undefined : h.id, condition, pickup: b.pickup.address, stage: b.status, method: payMethod },
      });
      notify({ title: 'Ambulance requested', text: `Finding the nearest ${t.short} ambulance`, service: 'ambulance' });
      navigation.replace('AmbulanceSearching', { id: b.code });
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'ACTIVE_BOOKING') {
        const open = bookings.find((x) => x.service === 'ambulance' && x.meta?.serverId && !['completed', 'cancelled', 'no_driver'].includes(x.meta.stage));
        Alert.alert('Ambulance already booked', err.message, [
          { text: 'OK', style: 'cancel' },
          ...(open ? [{ text: 'Open it', onPress: () => navigation.replace(open.meta.stage === 'searching' ? 'AmbulanceSearching' : 'AmbulanceTracking', { id: open.id }) }] : []),
        ]);
      } else {
        Alert.alert('Could not book', `${err.message}\n\nIn a life-threatening emergency, also call ${emergencyNumber()}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#EEF0EE' }}>
      <StatusBar barStyle="dark-content" />
      <View style={{ height: 300 }}>
        <LiveMap pick pickup={center} onPick={onPick} height={300} />
        <Pressable onPress={locate} accessibilityLabel="Use my location" style={{ position: 'absolute', bottom: 32, right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow.raised }}>
          <LocateFixed size={20} color={loc ? colors.teal : colors.muted} />
        </Pressable>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 90 }}>
          <Fade color="#FFFFFF" direction="vertical" fromOpacity={0.7} toOpacity={0} />
        </View>
        <Pressable onPress={() => navigation.goBack()} accessibilityLabel="Back" style={{ position: 'absolute', top: insets.top + 8, left: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow.raised }}>
          <ArrowLeft size={20} color={colors.ink} />
        </Pressable>
        <View style={{ position: 'absolute', top: insets.top + 12, right: 16, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, height: 36, borderRadius: 18, backgroundColor: colors.red, ...shadow.raised }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.white, borderWidth: 2, borderColor: '#F6B3B8' }} />
          <T w="bold" size={12} color={colors.white}>Emergency · 24/7</T>
        </View>
      </View>
      <View style={{ flex: 1, marginTop: -24, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.white, ...shadow.sheet }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginTop: 10 }} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 12, gap: 14, paddingBottom: 20 }}>
          <View>
            <T w="extrabold" size={20}>Book an ambulance</T>
            <T size={12.5} color={colors.muted} style={{ marginTop: 2 }}>Nearest verified ambulance is dispatched right away</T>
          </View>
          <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface2 }}>
            <Pressable onPress={() => navigation.navigate('Addresses', { select: true })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.teal, borderWidth: 2, borderColor: colors.white }} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={11} color={colors.muted}>Pickup{locating ? ' · finding your location…' : pin ? ' · move the map to adjust the pin' : ' · location off'}</T>
                <T w="semibold" size={14} numberOfLines={1}>{pinAddress ?? (addr ? `${addr.line}, ${addr.area}` : 'Current location')}</T>
              </View>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                <LocateFixed size={17} color={loc ? colors.teal : colors.muted} />
              </View>
            </Pressable>
            <View style={{ height: 1, backgroundColor: colors.line, marginLeft: 58 }} />
            <Pressable onPress={() => setPickHospital(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.redSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Hospital size={17} color={colors.red} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={11} color={colors.muted}>Hospital{trip.km != null ? ` · ${trip.km} km${trip.min != null ? ` · ~${trip.min} min by road` : ''}` : ''}</T>
                <T w="semibold" size={14} numberOfLines={1}>{dest ? [dest.name, dest.area].filter(Boolean).join(', ') : 'Choose a hospital'}</T>
              </View>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                <ChevronDown size={17} color={colors.ink2} />
              </View>
            </Pressable>
          </View>

          <T w="extrabold" size={15}>Ambulance type</T>
          {ambulanceTypes.map((x) => {
            const on = x.id === type;
            const est = estimates[x.id];
            return (
              <Pressable key={x.id} onPress={() => setType(x.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.lg, borderWidth: on ? 1.5 : 1, borderColor: on ? colors.red : colors.line, backgroundColor: on ? '#FFF5F5' : colors.white, ...(on ? shadow.card : null) }}>
                <View style={{ width: 54, height: 46, borderRadius: 14, backgroundColor: on ? colors.red : colors.redSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="extrabold" size={x.short.length > 3 ? 10 : 13} color={on ? colors.white : colors.redText}>{x.short}</T>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T w="bold" size={14}>{x.name}</T>
                  <T size={12} color={colors.muted} numberOfLines={2}>{x.note}</T>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <T w="extrabold" size={13} color={colors.ink}>{est ? rupees(est.estimate) : x.fare}</T>
                  <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: on ? 0 : 1.5, borderColor: colors.lineStrong, backgroundColor: on ? colors.red : colors.white, alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <Check size={12} color={colors.white} strokeWidth={3} /> : null}
                  </View>
                </View>
              </Pressable>
            );
          })}

          <T w="extrabold" size={15}>Patient condition <T size={13} color={colors.muted}>(optional)</T></T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Chest pain', 'Breathing difficulty', 'Accident / injury', 'Unconscious', 'Pregnancy', 'Other'].map((c) => (
              <Chip key={c} label={c} active={condition === c} onPress={() => setCondition(condition === c ? null : c)} />
            ))}
          </View>
          <T w="extrabold" size={15}>Payment</T>
          <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 4 }}>
            {PAY_OPTIONS.map(([id, label, note]) => (
              <Pressable key={id} onPress={() => setPayMethod(id)} accessibilityRole="radio" accessibilityState={{ checked: payMethod === id }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={14}>{label}</T>
                  <T size={12} color={colors.muted}>{note}</T>
                </View>
                <RadioDot on={payMethod === id} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: colors.tealTint }}>
            <ShieldCheck size={16} color={colors.teal} />
            <T size={12} color={colors.muted} style={{ flex: 1 }}>You pay only after the trip, and can change how until then. In a life-threatening emergency, also call {emergencyNumber()}.</T>
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 14, borderTopWidth: 1, borderTopColor: colors.line }}>
          <Button title={`Book ${t?.short ?? ''} ambulance now`} variant="danger" icon={<Siren size={18} color={colors.white} />} loading={busy} disabled={!t || !dest} onPress={book} style={{ height: 54, borderRadius: radius.lg, ...shadow.raised }} />
        </View>
      </View>

      <Modal visible={pickHospital} transparent animationType="slide" onRequestClose={closeHospitalSheet}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(14,20,38,0.45)' }} onPress={closeHospitalSheet} />
        <View style={{ height: '78%', backgroundColor: colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: insets.bottom + 16 }}>
          <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginBottom: 10 }} />
          <T w="bold" size={17} style={{ marginBottom: 10 }}>Choose hospital</T>
          <SearchBox
            placeholder="Search any hospital"
            value={hospitalQuery}
            onChangeText={setHospitalQuery}
            right={
              hospitalQuery ? (
                <Pressable onPress={() => setHospitalQuery('')} accessibilityLabel="Clear search" hitSlop={8} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                  <X size={17} color={colors.muted} />
                </Pressable>
              ) : null
            }
            style={{ shadowOpacity: 0, elevation: 0, marginBottom: 4 }}
          />
          <ScrollView keyboardShouldPersistTaps="handled">
            {placeHospital && !q ? (
              <Pressable onPress={closeHospitalSheet} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#EEF0EF' }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={14}>{placeHospital.name}</T>
                  <T size={12} color={colors.muted} numberOfLines={1}>{placeHospital.area ? `${placeHospital.area} · ` : ''}From map search</T>
                </View>
                <RadioDot on />
              </Pressable>
            ) : null}
            {listedMatches.map((x) => (
              <Pressable key={x.id} onPress={() => chooseListed(x.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#EEF0EF' }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={14}>{x.name}</T>
                  <T size={12} color={colors.muted}>{x.area}{kmTo(x) != null ? ` · ${kmTo(x)!.toFixed(1)} km` : x.distance && x.distance !== x.area ? ` · ${x.distance}` : ''}</T>
                </View>
                <RadioDot on={!placeHospital && x.id === hospital} />
              </Pressable>
            ))}
            {q.length >= 2 ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 16, paddingBottom: 4 }}>
                  <T w="bold" size={12} color={colors.muted} style={{ flex: 1, letterSpacing: 0.4 }}>MORE HOSPITALS ON THE MAP</T>
                  {searchingHospitals ? <ActivityIndicator size="small" color={colors.teal} /> : null}
                </View>
                {hospitalHits.map((s) => (
                  <Pressable key={s.placeId} onPress={() => chooseSearched(s)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#EEF0EF' }}>
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.redSoft, alignItems: 'center', justifyContent: 'center' }}>
                      <MapPin size={15} color={colors.red} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T w="semibold" size={14}>{s.main}</T>
                      <T size={12} color={colors.muted} numberOfLines={1}>{s.distanceKm != null ? `${s.distanceKm} km · ` : ''}{s.secondary}</T>
                    </View>
                  </Pressable>
                ))}
                {!searchingHospitals && !hospitalHits.length && !listedMatches.length ? (
                  <T size={13} color={colors.muted} center style={{ paddingVertical: 20 }}>No hospital found for “{q}”. Try another name or area.</T>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

/* ------------------------------------------------------------- Searching */

const findLocalBooking = (bookings: any[], paramId: string) => bookings.find((x) => x.id === paramId || x.meta?.serverId === paramId);
const resolveServerId = (local: any, paramId: string) =>
  local?.meta?.serverId ?? (/^[a-f\d]{24}$/i.test(String(paramId || '')) ? String(paramId) : undefined);

export function AmbulanceSearchingScreen({ navigation, route }: any) {
  const { bookings } = useStore();
  const local = findLocalBooking(bookings, route.params.id);
  const serverId = resolveServerId(local, route.params.id);
  const localId = local?.id ?? route.params.id;
  const sync = useSyncLocal();
  const [noDriver, setNoDriver] = useState(false);
  const [busy, setBusy] = useState(false);
  // An SOS from the emergency button reads differently: no booking was made, help is being called.
  const [sos, setSos] = useState<boolean>(Boolean(local?.meta?.emergency));
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    if (!serverId) return;
    return followBooking(
      serverId,
      (b) => {
        if (local) sync(localId, b);
        setNoDriver(b.status === 'no_driver');
        if (b.emergency) setSos(true);
        if (['accepted', 'arrived', 'on_board', 'reached'].includes(b.status)) navigation.replace('AmbulanceTracking', { id: localId });
        else if (b.status === 'completed') navigation.replace('TripComplete', { id: localId });
        else if (b.status === 'cancelled') navigation.goBack();
      },
      () => {},
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  const cancel = async () => {
    if (!serverId) return navigation.goBack();
    setBusy(true);
    try {
      sync(route.params.id, await ambulanceApi.cancel(serverId, 'Cancelled while searching'));
      navigation.goBack();
    } catch (e) {
      Alert.alert('Could not cancel', (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    if (!serverId) return;
    setBusy(true);
    try {
      const b = await ambulanceApi.retry(serverId);
      sync(route.params.id, b);
      setNoDriver(b.status === 'no_driver');
    } catch (e) {
      Alert.alert('Could not search again', (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const ring = (delay: number) => ({
    position: 'absolute' as const,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.red,
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25 - delay, 0] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3 + delay, 1.1] }) }],
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ width: 240, height: 240, alignItems: 'center', justifyContent: 'center' }}>
        {noDriver ? null : <Animated.View style={ring(0)} />}
        {noDriver ? null : <Animated.View style={ring(0.15)} />}
        <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' }}>
          <T w="extrabold" size={20} color={colors.white}>SOS</T>
        </View>
      </View>
      {noDriver ? (
        <>
          <T w="extrabold" size={22} center style={{ marginTop: 20 }}>No ambulance is free right now</T>
          <T size={14} color={colors.ink2} center style={{ marginTop: 8 }} lh={20}>Our team has been alerted. Try again, or call {emergencyNumber()} if this is life-threatening.</T>
          <Button title="Try again" variant="danger" loading={busy} style={{ marginTop: 28, alignSelf: 'stretch' }} onPress={retry} />
        </>
      ) : sos ? (
        <>
          <T w="extrabold" size={22} center style={{ marginTop: 20 }}>Help is on its way</T>
          <T size={14} color={colors.ink2} center style={{ marginTop: 8 }} lh={20}>
            Every free ambulance near you has been alerted — the first to accept comes straight to you. Stay on this screen.
          </T>
        </>
      ) : (
        <>
          <T w="extrabold" size={22} center style={{ marginTop: 20 }}>Finding the nearest ambulance</T>
          <T size={14} color={colors.ink2} center style={{ marginTop: 8 }} lh={20}>Alerting ambulances near you. This usually takes under a minute.</T>
        </>
      )}
      {/* Always within reach while we search: an app can fail, the emergency number should not have to wait for it. */}
      <Button title={`Call ${emergencyNumber()} now`} variant="danger" style={{ marginTop: 24, alignSelf: 'stretch' }} onPress={() => Linking.openURL(telLink(emergencyNumber()))} />
      <Button title="Cancel request" variant="ghost" disabled={busy} style={{ marginTop: 8, alignSelf: 'stretch' }} onPress={cancel} />
    </View>
  );
}

/* -------------------------------------------------------------- Tracking */

/** Trip progress bar: where each stage starts (the live route fills in between). */
const PROGRESS: Partial<Record<AmbulanceBooking['status'], number>> = { accepted: 0.15, arrived: 0.35, on_board: 0.65, reached: 1, completed: 1 };

export function AmbulanceTrackingScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { bookings, notify } = useStore();
  const local = findLocalBooking(bookings, route.params.id);
  const serverId = resolveServerId(local, route.params.id);
  const localId = local?.id ?? route.params.id;
  const sync = useSyncLocal();
  const [b, setB] = useState<AmbulanceBooking | null>(null);
  const [pos, setPos] = useState<DriverPosition | null>(null);
  const lastStatus = useRef<string | null>(null);

  useEffect(() => {
    if (!serverId) return;
    return followBooking(
      serverId,
      (next) => {
        setB(next);
        if (local) sync(localId, next);
        if (lastStatus.current && lastStatus.current !== next.status && next.status === 'arrived') {
          notify({ title: 'Ambulance has arrived', text: `${next.driver?.name ?? 'Your driver'} is at your pickup point`, service: 'ambulance' });
        }
        lastStatus.current = next.status;
        if (next.status === 'searching' || next.status === 'no_driver') navigation.replace('AmbulanceSearching', { id: localId });
        if (next.status === 'completed') navigation.replace('TripComplete', { id: localId });
        if (next.status === 'cancelled') {
          Alert.alert('Ambulance cancelled', next.cancelReason || 'This trip was cancelled.');
          navigation.navigate('Main');
        }
      },
      setPos,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  if (!local && !b) return null;
  const status = b?.status ?? (local?.meta?.stage as AmbulanceBooking['status']) ?? 'accepted';
  const toPickup = status === 'accepted';
  const eta = pos?.etaMinutes ?? b?.eta?.minutes;
  const kmLeft = pos?.distanceKm ?? b?.eta?.distanceKm;
  const vehicle = pos ?? b?.driverLocation ?? null;
  const liveLeg = toPickup ? 'to_pickup' : 'to_hospital';
  const routeLine = b?.liveRoute?.leg === liveLeg ? b.liveRoute.polyline : status === 'arrived' || status === 'on_board' ? b?.tripRoute?.polyline : null;
  // Fill the bar within the current leg from the distance left on the live route.
  const legKm = b?.liveRoute?.leg === liveLeg ? b.liveRoute.distanceMeters / 1000 : null;
  const legShare = legKm && kmLeft != null ? Math.max(0, Math.min(1, 1 - kmLeft / legKm)) : 0;
  const progress = status === 'accepted' ? 0.15 + 0.2 * legShare : status === 'on_board' ? 0.65 + 0.35 * legShare : PROGRESS[status] ?? 0.15;
  const hospitalName = b?.hospital?.name ?? hospitals.find((x) => x.id === local?.meta?.hospitalId)?.name ?? 'hospital';
  const headline =
    status === 'arrived' ? 'Ambulance has arrived' : status === 'reached' ? 'Reached the hospital' : toPickup ? (eta ? `Arriving in ${eta} min` : 'Driver is on the way') : eta ? `Reaching hospital in ${eta} min` : 'On the way to hospital';
  const driverName = b?.driver?.name ?? local?.meta?.driver ?? 'Your driver';
  const initials = driverName.split(' ').map((w: string) => w[0]).slice(0, 2).join('').toUpperCase();
  const canCancel = ['searching', 'accepted', 'arrived'].includes(status);

  const switchPayment = () => {
    if (!serverId || !b) return;
    const next = b.paymentMethod === 'online' ? 'cash' : 'online';
    Alert.alert('Change payment?', next === 'cash' ? 'Pay the driver in cash at the hospital instead?' : 'Pay online in the app after the trip instead of cash?', [
      { text: 'Keep', style: 'cancel' },
      {
        text: next === 'cash' ? 'Pay cash' : 'Pay online',
        onPress: async () => {
          try {
            const updated = await ambulanceApi.setPaymentMethod(serverId, next);
            setB(updated);
            sync(localId, updated);
          } catch (e) {
            Alert.alert('Could not change payment', errorText(e));
          }
        },
      },
    ]);
  };

  const cancel = () =>
    Alert.alert('Cancel ambulance?', 'Only cancel if help is no longer needed.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel ambulance',
        style: 'destructive',
        onPress: async () => {
          if (!serverId) return;
          try {
            sync(route.params.id, await ambulanceApi.cancel(serverId, 'Cancelled by customer'));
            navigation.navigate('Main');
          } catch (e) {
            Alert.alert('Could not cancel', (e as ApiError).message);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: '#EEF0EE' }}>
      <StatusBar barStyle="dark-content" />
      <LiveMap
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        pickup={b?.pickup?.location}
        destination={b?.hospital?.location}
        destinationLabel={hospitalName.split(' ').slice(0, 3).join(' ')}
        vehicle={vehicle}
        route={routeLine}
        fitDestination={!toPickup}
        edgePadding={{ top: insets.top + 70, right: 50, bottom: 400, left: 50 }}
      />
      <Pressable onPress={() => navigation.navigate('Main')} accessibilityLabel="Back to home" style={{ position: 'absolute', top: insets.top + 8, left: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow.raised }}>
        <ArrowLeft size={20} color={colors.ink} />
      </Pressable>
      <Pressable onPress={() => Alert.alert('Safety', `Lifeline 360 support is available 24/7. In a life-threatening emergency, also call ${emergencyNumber()}.`)} style={{ position: 'absolute', top: insets.top + 10, right: 16, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', gap: 6, ...shadow.raised }}>
        <ShieldCheck size={16} color={colors.teal} />
        <T w="bold" size={13}>Safety</T>
      </Pressable>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 16, gap: 14, ...shadow.sheet }}>
        <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T w="extrabold" size={22}>{headline}</T>
            <T size={13} color={colors.ink2} style={{ marginTop: 2 }}>
              {toPickup ? (kmLeft != null ? `${kmLeft} km away by road` : 'Live location appears once the driver moves') : status === 'on_board' && kmLeft != null ? `${kmLeft} km to ${hospitalName}` : `On the way to ${hospitalName}`}
            </T>
          </View>
          <View style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: colors.redSoft }}>
            <T w="extrabold" size={11} color={colors.redText}>EMERGENCY</T>
          </View>
        </View>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.line }}>
          <View style={{ width: `${Math.round(progress * 100)}%`, height: 4, borderRadius: 2, backgroundColor: colors.teal }} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.tealSoft ?? colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <T w="extrabold" size={17} color={colors.teal}>{initials}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T w="bold" size={15}>{driverName}</T>
            <T size={12} color={colors.muted}>{b?.ambulanceTypeName ?? 'Ambulance'}</T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 3 }}>
            {b?.driver?.plate ? (
              <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 6 }}>
                <T w="extrabold" size={12} style={{ letterSpacing: 0.5 }}>{b.driver.plate}</T>
              </View>
            ) : null}
            {b?.driver?.vehicleModel ? <T size={11} color={colors.muted}>{b.driver.vehicleModel}</T> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Action label="Call" icon={<Phone size={20} color={colors.teal} />} onPress={() => serverId && navigation.navigate('Call', { name: driverName, role: 'Ambulance driver', call: { service: 'ambulance', bookingId: serverId } })} />
          <Action label="Message" icon={<MessageSquare size={20} color={colors.teal} />} onPress={() => Alert.alert('Message', 'Messaging the driver is coming soon. You can call them instead.')} />
          <Action label="Share trip" icon={<Share2 size={20} color={colors.teal} />} onPress={() => Alert.alert('Share trip', 'Sharing live location with your contacts is coming soon.')} />
          {canCancel ? <Action label="Cancel" icon={<XCircle size={20} color={colors.redText} />} onPress={cancel} /> : null}
        </View>
        {b ? (
          <Pressable onPress={switchPayment} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.surface2 ?? colors.tealTint }}>
            <T size={13} color={colors.ink2} style={{ flex: 1 }}>
              Payment: <T w="bold" size={13}>{b.paymentMethod === 'online' ? 'Online after the trip' : 'Cash to the driver'}</T> · {rupees(b.fare?.final ?? b.fare?.estimate ?? 0)}
            </T>
            <T w="bold" size={13} color={colors.teal}>Change</T>
          </Pressable>
        ) : null}
        <T size={12} color={colors.muted}>Calls go through Lifeline 360, so the driver doesn’t see your number.</T>
      </View>
    </View>
  );
}

function Action({ label, icon, onPress }: { label: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flex: 1, height: 64, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', gap: 5, opacity: pressed ? 0.7 : 1 })}>
      {icon}
      <T w="semibold" size={12}>{label}</T>
    </Pressable>
  );
}

/* --------------------------------------------------------- Trip complete */

export function TripCompleteScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { bookings, updateBooking, user } = useStore();
  const local = findLocalBooking(bookings, route.params.id);
  const serverId = resolveServerId(local, route.params.id);
  const [b, setB] = useState<AmbulanceBooking | null>(null);
  const [stars, setStars] = useState(0);
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [couponError, setCouponError] = useState('');
  const [paying, setPaying] = useState(false);

  const load = () => {
    if (serverId) ambulanceApi.get(serverId).then(setB).catch(() => {});
  };
  useEffect(load, [serverId]);

  const paid = b?.payment?.status === 'paid';
  const paidCash = paid && b?.payment?.method === 'cash';
  const cashDue = !paid && b?.paymentMethod === 'cash';
  // Until it's paid, keep checking: the driver records cash, or a payment confirms from the gateway.
  useEffect(() => {
    if (!serverId || paid) return;
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [serverId, paid]);

  const payOnlineInstead = async () => {
    if (!serverId) return;
    try {
      setB(await ambulanceApi.setPaymentMethod(serverId, 'online'));
    } catch (e) {
      Alert.alert('Could not change payment', errorText(e));
    }
  };

  const applyCoupon = async () => {
    if (!serverId) return;
    setCouponError('');
    try {
      setQuote(await paymentsApi.quote('ambulance', serverId, coupon.trim()));
    } catch (e) {
      setQuote(null);
      setCouponError(errorText(e));
    }
  };

  const pay = async () => {
    if (!serverId) return;
    setPaying(true);
    try {
      const done = await payForBooking('ambulance', serverId, { couponCode: quote?.couponCode ?? undefined, phone: user?.phone, email: user?.email, name: user?.name });
      if (done) {
        const fresh = await ambulanceApi.get(serverId);
        setB(fresh);
        updateBooking(local!.id, { amount: fresh.payment?.amount ?? fresh.fare?.final ?? null, meta: { ...local!.meta, method: 'online' } });
      }
    } catch (e) {
      Alert.alert('Payment not completed', errorText(e));
    } finally {
      setPaying(false);
    }
  };

  if (!local) return null;
  const fare = b?.fare?.final ?? b?.fare?.estimate ?? 0;
  const due = quote?.amount ?? fare;
  const hospitalName = b?.hospital?.name ?? 'the hospital';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Trip completed" onBack={() => navigation.navigate('Main')} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.line }}>
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={30} color={colors.green} strokeWidth={3} />
          </View>
          <T w="extrabold" size={20} center>Reached {hospitalName}</T>
          <T size={13} color={colors.muted}>Booking {local.id}</T>
        </View>
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: colors.line, gap: 6 }}>
          <T w="bold" size={15} style={{ marginBottom: 4 }}>Fare</T>
          {b?.fare?.breakdown ? (
            <>
              <Row l={`${b?.ambulanceTypeName ?? 'Ambulance'} · base fare`} r={rupees(b.fare.breakdown.base)} />
              <Row l={`Distance${b.distanceKm != null ? ` (${b.distanceKm} km)` : ''}`} r={rupees(b.fare.breakdown.distance)} />
            </>
          ) : (
            <>
              <Row l={b?.ambulanceTypeName ?? 'Ambulance'} r={rupees(fare)} />
              {b?.distanceKm != null ? <Row l="Distance" r={`${b.distanceKm} km`} /> : null}
            </>
          )}
          {quote?.discount ? <Row l={`Coupon ${quote.couponCode}`} r={`− ${rupees(quote.discount)}`} /> : null}
          {paid && b?.payment?.discount ? <Row l="Coupon discount" r={`− ${rupees(b.payment.discount)}`} /> : null}
          <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 6 }} />
          <Row l={paidCash ? 'Paid in cash to the driver' : paid ? 'Paid online' : 'Amount due'} r={rupees(paid ? b?.payment?.amount ?? fare : due)} bold />
          {cashDue ? (
            <>
              <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.tealTint, marginTop: 8 }}>
                <T w="semibold" size={13}>Pay {rupees(fare)} in cash to {b?.driver?.name ?? 'the driver'}</T>
                <T size={12} color={colors.muted}>This updates to “Paid” once the driver confirms it.</T>
              </View>
              <Button title="Pay online instead" variant="ghost" style={{ marginTop: 4 }} onPress={payOnlineInstead} />
            </>
          ) : !paid && b ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Coupon code (optional)" value={coupon} onChangeText={(t) => { setCoupon(t.toUpperCase()); setCouponError(''); setQuote(null); }} autoCapitalize="characters" error={couponError || undefined} />
                </View>
                <Button title="Apply" variant="ghost" disabled={!coupon.trim()} style={{ marginTop: 22 }} onPress={applyCoupon} />
              </View>
              <Button title={`Pay ${rupees(due)}`} loading={paying} style={{ marginTop: 4 }} onPress={pay} />
            </>
          ) : null}
        </View>
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: colors.line, alignItems: 'center', gap: 10 }}>
          <T w="bold" size={15}>Rate {b?.driver?.name ?? 'your driver'}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setStars(n)} accessibilityLabel={`${n} star`}>
                <Star size={34} color={n <= stars ? '#E5A800' : colors.lineStrong} fill={n <= stars ? '#E5A800' : 'transparent'} />
              </Pressable>
            ))}
          </View>
          {stars ? <T size={13} color={colors.green} w="semibold">Thanks for your feedback</T> : null}
        </View>
        <Button title={paid || cashDue ? 'Done' : 'Pay later'} variant={paid || cashDue ? 'primary' : 'ghost'} onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Main' }] })} />
      </ScrollView>
    </View>
  );
}

function Row({ l, r, bold }: { l: string; r: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <T size={13} color={colors.ink2}>{l}</T>
      <T size={13} w={bold ? 'extrabold' : 'semibold'}>{r}</T>
    </View>
  );
}
