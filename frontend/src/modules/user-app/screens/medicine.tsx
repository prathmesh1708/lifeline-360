import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from '@/modules/app-kit/rn';
import { Camera, FileText, Image as ImageIcon, MapPinOff, Minus, Phone, Plus, Search, ShoppingCart, Trash2, Upload } from 'lucide-react';
import T from '../components/T';
import { AppBar, Avatar, BottomBar, Button, Chip, ChipRow, EmptyState, IconButton, InfoRow, SearchBox, Section, StatusBadge, Timeline } from '../components/ui';
import { AddressSummary } from '../components/pickers';
import { Fade, ProductThumb } from '../components/brand';
import BannerCarousel from '../components/BannerCarousel';
import { emptyScreen } from '../api/content';
import { colors, radius, shadow } from '../theme';
import { medCategories, medicines, medTint } from '../data/catalog';
import { useStore } from '../store/AppStore';
import { rupees } from '../utils/format';
import { RadioDot } from '../components/ui';
import { MEDICINE_STEP, clearPrescription, currentPrescription, followDelivery, medicineApi, pickPrescriptionPhoto, riderPhoto, type Availability, type MedicineOrder, type RiderTrack, type RxRead } from '../api/medicine';
import { getUserSocket } from '../api/ambulance';
import { DeliveryMap } from '../components/DeliveryMap';
import { payForBooking } from '../api/payments';
import { ApiError } from '../api/client';
import { deliveryFor, useCatalogVersion } from '../api/catalog';

/* ---------------------------------------------------------- Availability */

const AVAILABILITY_TTL = 60_000;
const availabilityCache = new Map<string, { at: number; data: Availability }>();

/**
 * What partner pharmacies can deliver to the selected address right now.
 * `known` is false until it loads (or with no address / offline): then nothing
 * is marked unavailable, and the server still checks when the order is placed.
 */
function useAvailability() {
  const { addresses, addressId } = useStore();
  const addr = addresses.find((a) => a.id === addressId);
  const key = addr ? JSON.stringify([addr.location?.lat, addr.location?.lng, addr.city.trim().toLowerCase(), addr.pincode]) : '';
  const [data, setData] = useState<Availability | null>(() => (key ? availabilityCache.get(key)?.data ?? null : null));
  useEffect(() => {
    if (!addr) {
      setData(null);
      return undefined;
    }
    const hit = availabilityCache.get(key);
    setData(hit?.data ?? null);
    if (hit && Date.now() - hit.at < AVAILABILITY_TTL) return undefined;
    let live = true;
    medicineApi
      .availability({ city: addr.city, pincode: addr.pincode, location: addr.location })
      .then((d) => {
        availabilityCache.set(key, { at: Date.now(), data: d });
        if (live) setData(d);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const available = useMemo(() => new Set(data?.available ?? []), [data]);
  return {
    known: Boolean(data),
    /** No pharmacy reaches the address at all (closed / out of range). */
    noStore: Boolean(data && data.stores === 0),
    message: data?.message ?? '',
    isAvailable: (id: string) => !data || available.has(id),
  };
}

/** Shown instead of "Add" for a medicine no nearby pharmacy stocks. */
function NotNearby({ small }: { small?: boolean }) {
  return (
    <View style={{ paddingHorizontal: small ? 0 : 4, maxWidth: small ? 84 : undefined }}>
      <T w="bold" size={small ? 10.5 : 12} color={colors.muted} lh={small ? 13 : 16} center={small}>Not available near you</T>
    </View>
  );
}

function useCart() {
  const { medCart } = useStore();
  const items = Object.entries(medCart)
    .map(([id, qty]) => ({ m: medicines.find((x) => x.id === id)!, qty }))
    .filter((x) => x.m);
  const count = items.reduce((n, x) => n + x.qty, 0);
  const total = items.reduce((n, x) => n + x.qty * x.m.price, 0);
  const mrp = items.reduce((n, x) => n + x.qty * x.m.mrp, 0);
  const needsRx = items.some((x) => x.m.rx);
  return { items, count, total, mrp, needsRx };
}

function Stepper({ id }: { id: string }) {
  const { medCart, setCartQty } = useStore();
  const qty = medCart[id] ?? 0;
  if (!qty)
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Add to cart" onPress={() => setCartQty(id, 1)} style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: colors.teal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, opacity: pressed ? 0.85 : 1 })}>
        <Plus size={14} color={colors.white} strokeWidth={2.8} />
        <T w="bold" size={13} color={colors.white}>Add</T>
      </Pressable>
    );
  return (
    <View style={{ height: 34, flexDirection: 'row', alignItems: 'center', borderRadius: radius.sm, backgroundColor: colors.tealDark }}>
      <Pressable accessibilityLabel="Decrease" onPress={() => setCartQty(id, qty - 1)} style={{ width: 32, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <Minus size={15} color={colors.white} strokeWidth={2.6} />
      </Pressable>
      <T w="bold" size={13} color={colors.white} style={{ minWidth: 18, textAlign: 'center' }}>{qty}</T>
      <Pressable accessibilityLabel="Increase" onPress={() => setCartQty(id, qty + 1)} style={{ width: 32, height: 34, alignItems: 'center', justifyContent: 'center' }}>
        <Plus size={15} color={colors.white} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

function CartButton({ navigation }: any) {
  const { count } = useCart();
  return (
    <IconButton label={`Cart, ${count} items`} onPress={() => navigation.navigate('Cart')}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' }}>
        <ShoppingCart size={19} color={colors.teal} />
      </View>
      {count ? (
        <View style={{ position: 'absolute', top: 2, right: 1, minWidth: 18, borderWidth: 2, borderColor: colors.white, height: 18, borderRadius: 9, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <T w="bold" size={10} color={colors.white}>{count}</T>
        </View>
      ) : null}
    </IconButton>
  );
}

/* ----------------------------------------------------------------- Store */

export function MedicineStoreScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const { count, total } = useCart();
  const { medCart } = useStore();
  const near = useAvailability();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    // What nearby pharmacies can deliver comes first.
    return medicines
      .filter((m) => (!cat || m.category === cat) && (!s || m.name.toLowerCase().includes(s)))
      .sort((a, b) => Number(near.isAvailable(b.id)) - Number(near.isAvailable(a.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, q, catalogVersion, near.known, near.message]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Medicines" subtitle="Delivered from partner pharmacies" border={false} right={<CartButton navigation={navigation} />} />
      <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ backgroundColor: colors.white, paddingHorizontal: 16, paddingBottom: 14, gap: 12 }}>
          <SearchBox placeholder="Search medicines and health products" value={q} onChangeText={setQ} />
          <Pressable onPress={() => navigation.navigate('UploadPrescription')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#DDF3E8', borderWidth: 1, borderColor: '#C6EBD8', opacity: pressed ? 0.9 : 1 })}>
            <Fade color="#EAF8F1" to="#D3EFE1" fromOpacity={1} toOpacity={1} />
            <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow.card }}>
              <FileText size={22} color={colors.green} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="extrabold" size={14.5} color="#0B4A33">Order with prescription</T>
              <T size={12} color={colors.greenText} lh={16}>Upload a photo, the pharmacist adds the medicines</T>
            </View>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' }}>
              <Upload size={17} color={colors.white} strokeWidth={2.4} />
            </View>
          </Pressable>
          <BannerCarousel placement="medicine" navigation={navigation} style={{ marginHorizontal: -16 }} />
        </View>
        <View style={{ backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line }}>
          <ChipRow>
            <Chip label="All" active={!cat} onPress={() => setCat(null)} />
            {medCategories.map((c) => (
              <Chip key={c.id} label={c.label} active={cat === c.id} onPress={() => setCat(c.id)} />
            ))}
          </ChipRow>
        </View>
        {near.noStore ? (
          <View style={{ margin: 16, marginBottom: 0, padding: 12, borderRadius: radius.md, backgroundColor: colors.amberSoft, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <MapPinOff size={18} color={colors.amberText} />
            <T size={12.5} w="semibold" color={colors.amberText} style={{ flex: 1 }} lh={17}>{near.message} You can change the delivery address in the cart.</T>
          </View>
        ) : null}
        <View style={{ padding: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>
          {list.map((m) => {
            const here = near.isAvailable(m.id);
            return (
            <Pressable key={m.id} onPress={() => navigation.navigate('ProductDetail', { id: m.id })} style={({ pressed }) => ({ width: '48.4%', backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 10, gap: 6, opacity: pressed ? 0.92 : here ? 1 : 0.6, ...shadow.card })}>
              <View style={{ alignItems: 'center', justifyContent: 'center', height: 96, borderRadius: radius.md, backgroundColor: medTint(m.category).bg }}>
                <ProductThumb tint={medTint(m.category)} image={m.image} size={84} />
                {m.mrp > m.price ? (
                  <View style={{ position: 'absolute', top: 6, left: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: colors.green }}>
                    <T w="bold" size={9.5} color={colors.white}>{Math.round(((m.mrp - m.price) / m.mrp) * 100)}% OFF</T>
                  </View>
                ) : null}
              </View>
              <View style={{ paddingHorizontal: 2, gap: 3 }}>
                {m.rx ? <T w="bold" size={10} color={colors.purple} numberOfLines={1}>Rx · prescription needed</T> : <T w="semibold" size={10.5} color={colors.muted} numberOfLines={1}>{m.maker}</T>}
                <T w="bold" size={13} numberOfLines={2} lh={17} style={{ minHeight: 34 }}>{m.name}</T>
                <T size={11} color={colors.muted} numberOfLines={1}>{m.pack}</T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2, marginTop: 2 }}>
                <View>
                  <T w="extrabold" size={15}>{rupees(m.price)}</T>
                  {m.mrp > m.price ? <T size={11} color={colors.faint} style={{ textDecorationLine: 'line-through' }}>{rupees(m.mrp)}</T> : null}
                </View>
                {here || medCart[m.id] ? <Stepper id={m.id} /> : <NotNearby small />}
              </View>
            </Pressable>
            );
          })}
          {list.length === 0 ? <View style={{ width: '100%' }}><EmptyState icon={<Search size={28} color={colors.teal} />} title="No products found" text="Try another name or category." /></View> : null}
        </View>
      </ScrollView>
      {count ? (
        <BottomBar>
          <View>
            <T size={12} color={colors.muted}>{count} item{count > 1 ? 's' : ''}</T>
            <T w="extrabold" size={18}>{rupees(total)}</T>
          </View>
          <Button title="View cart" style={{ flex: 1 }} onPress={() => navigation.navigate('Cart')} />
        </BottomBar>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------- Product page */

export function ProductDetailScreen({ navigation, route }: any) {
  const catalogVersion = useCatalogVersion();
  const m = medicines.find((x) => x.id === route.params.id)!;
  const { count } = useCart();
  const { medCart } = useStore();
  const near = useAvailability();
  const here = near.isAvailable(m.id);
  const off = Math.round(((m.mrp - m.price) / m.mrp) * 100);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="" right={<CartButton navigation={navigation} />} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <View style={{ backgroundColor: colors.white, padding: 16, gap: 10 }}>
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <ProductThumb tint={medTint(m.category)} image={m.image} size={180} />
          </View>
          <T size={12} color={colors.muted}>{m.maker}</T>
          <T w="extrabold" size={20}>{m.name}</T>
          <T size={13} color={colors.ink2}>{m.pack}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <T w="extrabold" size={22}>{rupees(m.price)}</T>
            {off > 0 ? (
              <>
                <T size={13} color={colors.muted} style={{ textDecorationLine: 'line-through' }}>MRP {rupees(m.mrp)}</T>
                <T w="bold" size={13} color={colors.green}>{off}% off</T>
              </>
            ) : null}
          </View>
          <T size={11} color={colors.muted}>Inclusive of all taxes</T>
          {!here ? (
            <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.amberSoft, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <MapPinOff size={18} color={colors.amberText} />
              <T w="semibold" size={12} color={colors.amberText} style={{ flex: 1 }} lh={17}>
                {near.noStore ? near.message : 'No partner pharmacy near your delivery address has this in stock right now.'}
              </T>
            </View>
          ) : null}
          {m.rx ? (
            <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: '#ECE9FB', flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <FileText size={18} color="#5B4BB7" />
              <T w="semibold" size={12} color="#3A2E86" style={{ flex: 1 }}>A valid prescription is needed for this medicine. You can upload it at checkout.</T>
            </View>
          ) : null}
        </View>
        <Section title="About this product">
          <T size={13} color={colors.ink2} lh={20}>{m.about}</T>
        </Section>
        <Section title="Safety information">
          <T size={13} color={colors.ink2} lh={20}>Read the label before use. Keep out of reach of children. Consult your doctor if symptoms persist.</T>
        </Section>
      </ScrollView>
      <BottomBar>
        {here || medCart[m.id] ? <Stepper id={m.id} /> : <NotNearby />}
        <Button title={count ? 'Go to cart' : 'Add to cart'} disabled={!count && !here} style={{ flex: 1 }} onPress={() => navigation.navigate('Cart')} />
      </BottomBar>
    </View>
  );
}

/* ------------------------------------------------------------------ Cart */

/** Polls what was read off the uploaded prescription until reading finishes (about a minute at most). */
function useRxRead(fileId?: string) {
  const [read, setRead] = useState<RxRead | null>(null);
  useEffect(() => {
    setRead(null);
    if (!fileId) return;
    let alive = true;
    let tries = 0;
    const tick = async () => {
      try {
        const r = await medicineApi.prescriptionRead(fileId);
        if (!alive) return;
        setRead(r);
        if (r.status !== 'pending') return;
      } catch {
        if (!alive) return;
      }
      if (++tries < 40) setTimeout(tick, 1500);
      else setRead((cur) => (cur?.status === 'pending' ? { ...cur, status: 'failed' } : cur));
    };
    tick();
    return () => {
      alive = false;
    };
  }, [fileId]);
  return read;
}

/** The medicines read off a prescription-only order, shown in the cart before ordering. */
function RxReadCard({ read }: { read: RxRead | null }) {
  const box = { marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, gap: 8 } as const;
  if (!read || read.status === 'pending')
    return (
      <View style={[box, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
        <ActivityIndicator size="small" color={colors.teal} />
        <T size={12.5} color={colors.muted} style={{ flex: 1 }}>Reading your prescription…</T>
      </View>
    );
  const found = read.lines.filter((l) => l.status !== 'unmatched' && l.name);
  const other = read.lines.filter((l) => l.status === 'unmatched' || !l.name);
  if (read.status !== 'done' || !read.lines.length)
    return (
      <View style={box}>
        <T size={12.5} color={colors.muted}>
          {read.status === 'done' && !read.isPrescription ? 'This doesn’t look like a prescription. Check the photo, or the pharmacist will review it.' : 'We couldn’t read the medicines automatically. The pharmacist will read the prescription and add them.'}
        </T>
      </View>
    );
  return (
    <View style={box}>
      <T w="bold" size={13.5}>We found {read.lines.length} medicine{read.lines.length > 1 ? 's' : ''}</T>
      {found.map((l, i) => (
        <View key={`f${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13}>{l.name}{l.status === 'suggested' ? ' (to be confirmed)' : ''}</T>
            <T size={11.5} color={colors.muted}>{[`${l.qty} × ${l.pack || 'pack'}`, l.dosage, l.days ? `${l.days} days` : ''].filter(Boolean).join(' · ')}</T>
          </View>
          {l.price ? <T w="bold" size={13}>{rupees(l.price * l.qty)}</T> : null}
        </View>
      ))}
      {other.map((l, i) => (
        <View key={`o${i}`}>
          <T w="semibold" size={13}>{l.text}</T>
          <T size={11.5} color={colors.muted}>The pharmacist will find this one</T>
        </View>
      ))}
      <T size={11.5} color={colors.muted}>Read automatically. The pharmacist checks it and sends the final price for you to approve.</T>
    </View>
  );
}

export function CartScreen({ navigation }: any) {
  const { items, count, total, mrp, needsRx } = useCart();
  const { rxUploaded: rxFlag, setCartQty, addresses, addressId, addBooking, clearMedCart, notify } = useStore();
  const rxUploaded = rxFlag && Boolean(currentPrescription());
  const [pay, setPay] = useState<'cod' | 'online'>('cod');
  const [placing, setPlacing] = useState(false);
  // Prescription-only order: show what was read off it and an estimated total (the pharmacy's quote is final).
  const rx = useRxRead(rxUploaded && !count ? currentPrescription()?.fileId : undefined);
  const rxEstimate = !count && rx?.status === 'done' ? rx.estimate : 0;
  const goods = total + rxEstimate;
  useCatalogVersion(); // redraw when the admin changes a price or the delivery charge
  // Shown as an estimate; the server works out the final delivery fee from the same settings.
  const { fee: delivery, toFree } = deliveryFor(goods);
  const addr = addresses.find((a) => a.id === addressId);
  const near = useAvailability();
  const missing = items.filter((x) => !near.isAvailable(x.m.id));
  // Nothing in the cart can reach this address (or no pharmacy reaches it at all): don't let the order fail after it's placed.
  const blocked = near.known && (near.noStore || (items.length > 0 && missing.length === items.length));
  const blockedText = near.noStore ? near.message : 'No pharmacy near this address has these medicines in stock right now. Remove them or change the delivery address.';

  if (!count && !rxUploaded)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Cart" />
        <EmptyState icon={<ShoppingCart size={30} color={colors.teal} />} {...emptyScreen('cart')} action="Browse medicines" onAction={() => navigation.navigate('MedicineStore')} />
      </View>
    );

  const checkout = async () => {
    if (!addr) {
      Alert.alert('Add an address', 'Choose where the medicines should be delivered.');
      return;
    }
    setPlacing(true);
    try {
      // The chosen address's own point (the server geocodes the address when there is none) — not the phone's GPS,
      // which is wrong when ordering for another address.
      const location = addr.location ?? null;
      const rxId = currentPrescription()?.fileId;
      const o = await medicineApi.create({
        items: items.map((x) => ({ medicine: x.m.id, qty: x.qty })),
        address: { label: addr.label, line: addr.line, area: addr.area, city: addr.city, pincode: addr.pincode, location: location ?? undefined },
        paymentMethod: pay,
        prescriptionFileId: rxId || undefined,
      });
      addBooking({
        id: o.id,
        service: 'medicine',
        title: count ? `Medicine order · ${count} item${count > 1 ? 's' : ''}` : 'Prescription medicine order',
        subtitle: o.code,
        when: 'Finding the nearest pharmacy',
        status: 'Confirmed',
        amount: o.totals.total,
        createdAt: Date.now(),
        meta: { serverId: o.id, code: o.code, method: pay === 'cod' ? 'cash' : 'online', address: `${addr.line}, ${addr.area}` },
      });
      clearMedCart();
      clearPrescription();
      notify({ title: 'Order placed', text: `${o.code} · we’re finding the nearest pharmacy`, service: 'medicine' });
      navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'OrderTracking', params: { id: o.id } }] });
    } catch (e) {
      const fe = e instanceof ApiError ? (e as any).fieldErrors : null;
      Alert.alert('Couldn’t place the order', (fe && (fe.prescriptionFileId || fe.items || Object.values(fe)[0])) || (e as Error).message);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Cart" subtitle={count ? `${count} item${count > 1 ? 's' : ''}` : 'Prescription order'} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        {items.length ? (
          <Section padded>
            {items.map(({ m, qty }, i) => (
              <View key={m.id} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: i === items.length - 1 ? 0 : 1, borderBottomColor: '#EEF0EF' }}>
                <ProductThumb tint={medTint(m.category)} image={m.image} size={56} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T w="bold" size={14}>{m.name}</T>
                  <T size={12} color={colors.muted}>{m.pack}</T>
                  {m.rx ? <T w="bold" size={11} color="#5B4BB7">Prescription needed</T> : null}
                  {!near.isAvailable(m.id) ? <T w="bold" size={11} color={colors.redText}>Not available near this address</T> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                    <T w="extrabold" size={14}>{rupees(m.price * qty)}</T>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <IconButton label="Remove" onPress={() => setCartQty(m.id, 0)} style={{ width: 34, height: 34 }}>
                        <Trash2 size={17} color={colors.muted} />
                      </IconButton>
                      <Stepper id={m.id} />
                    </View>
                  </View>
                </View>
              </View>
            ))}
          </Section>
        ) : null}
        {needsRx || rxUploaded ? (
          <Section title="Prescription">
            <Pressable onPress={() => navigation.navigate('UploadPrescription')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderStyle: rxUploaded ? 'solid' : 'dashed', borderColor: rxUploaded ? colors.green : '#B9AEF0', backgroundColor: rxUploaded ? colors.greenSoft : '#F6F4FE' }}>
              <FileText size={22} color={rxUploaded ? colors.green : '#5B4BB7'} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={14}>{rxUploaded ? 'Prescription attached' : 'Upload prescription'}</T>
                <T size={12} color={colors.muted}>{rxUploaded ? (count ? 'The pharmacist will verify it before packing' : 'The pharmacist will add medicines and send a quote') : 'Needed for medicines marked Rx'}</T>
              </View>
              <T w="bold" size={13} color={colors.teal}>{rxUploaded ? 'Change' : 'Upload'}</T>
            </Pressable>
            {rxUploaded && !count ? <RxReadCard read={rx} /> : null}
          </Section>
        ) : null}
        {near.known && missing.length && !blocked ? (
          <View style={{ marginHorizontal: 16, padding: 12, borderRadius: radius.md, backgroundColor: colors.amberSoft, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <MapPinOff size={18} color={colors.amberText} />
            <T size={12.5} w="semibold" color={colors.amberText} style={{ flex: 1 }} lh={17}>
              {missing.map((x) => x.m.name).join(', ')} {missing.length > 1 ? 'aren’t' : 'isn’t'} available near this address. The pharmacy will mark {missing.length > 1 ? 'them' : 'it'} unavailable, or you can remove {missing.length > 1 ? 'them' : 'it'}.
            </T>
          </View>
        ) : null}
        <Section title="Deliver to">
          <AddressSummary />
        </Section>
        <Section title="Payment">
          {([['cod', 'Cash on delivery', 'Pay the delivery person in cash or UPI'], ['online', 'Pay online after delivery', 'UPI, card or net banking in the app']] as const).map(([id, label, note]) => (
            <Pressable key={id} onPress={() => setPay(id)} accessibilityRole="radio" accessibilityState={{ checked: pay === id }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={14}>{label}</T>
                <T size={12} color={colors.muted}>{note}</T>
              </View>
              <RadioDot on={pay === id} />
            </Pressable>
          ))}
        </Section>
        <Section title="Bill summary">
          {rxEstimate ? (
            <InfoRow label="Medicines from prescription (est.)" value={rupees(rxEstimate)} />
          ) : (
            <>
              <InfoRow label="Item total (MRP)" value={rupees(mrp)} />
              <InfoRow label="Discount" value={'− ' + rupees(mrp - total)} />
            </>
          )}
          <InfoRow label="Delivery fee" value={delivery ? rupees(delivery) : 'Free'} />
          <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 8 }} />
          <InfoRow label={rxEstimate ? 'Estimated total' : 'To pay'} value={rupees(goods + delivery)} bold />
          {toFree && !rxEstimate ? <T size={12} color={colors.green} style={{ marginTop: 6 }}>Add {rupees(toFree)} more for free delivery</T> : null}
          <T size={12} color={colors.muted} style={{ marginTop: 6 }}>The pharmacy may adjust prices or suggest substitutes. You approve any change before it’s packed.</T>
        </Section>
      </ScrollView>
      {blocked ? (
        <View style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.redSoft, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <MapPinOff size={18} color={colors.redText} />
          <T size={12.5} w="semibold" color={colors.redText} style={{ flex: 1 }} lh={17}>{blockedText}</T>
        </View>
      ) : null}
      <BottomBar>
        <View>
          <T size={12} color={colors.muted}>{rxEstimate ? 'Estimated' : 'To pay'}</T>
          <T w="extrabold" size={18}>{rupees(goods + delivery)}</T>
        </View>
        <Button title={needsRx && !rxUploaded ? 'Upload prescription' : placing ? 'Placing order…' : 'Place order'} disabled={placing || blocked} style={{ flex: 1 }} onPress={needsRx && !rxUploaded ? () => navigation.navigate('UploadPrescription') : checkout} />
      </BottomBar>
    </View>
  );
}

/* --------------------------------------------------- Upload prescription */

export function UploadPrescriptionScreen({ navigation }: any) {
  const { medCart, setRxUploaded } = useStore();
  const [file, setFile] = useState<string | null>(currentPrescription()?.name ?? null);
  const [busy, setBusy] = useState(false);
  const pick = async (src: 'camera' | 'gallery') => {
    const photo = await pickPrescriptionPhoto(src);
    if (!photo) return;
    setBusy(true);
    try {
      await medicineApi.uploadPrescription(photo);
      setFile(photo.name);
    } catch (e) {
      Alert.alert('Upload failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Upload prescription" />
      <ScrollView contentContainerStyle={{ gap: 8 }}>
        <Section>
          <T size={13} color={colors.ink2} lh={20}>Upload a clear photo of a valid prescription. It should show the doctor’s name, date, patient name and medicines.</T>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Pressable onPress={() => pick('camera')} style={{ flex: 1, height: 96, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Camera size={26} color={colors.teal} />
              <T w="semibold" size={13}>Take photo</T>
            </Pressable>
            <Pressable onPress={() => pick('gallery')} style={{ flex: 1, height: 96, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <ImageIcon size={26} color={colors.teal} />
              <T w="semibold" size={13}>From gallery</T>
            </Pressable>
          </View>
          {busy ? <T size={13} color={colors.muted} style={{ marginTop: 14 }}>Uploading securely…</T> : null}
          {file && !busy ? (
            <View style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.greenSoft }}>
              <FileText size={20} color={colors.green} />
              <T w="semibold" size={13} style={{ flex: 1 }}>{file}</T>
              <Pressable onPress={() => { clearPrescription(); setRxUploaded(false); setFile(null); }}><T w="bold" size={13} color={colors.redText}>Remove</T></Pressable>
            </View>
          ) : null}
        </Section>
        <Section title="What happens next">
          <Timeline current={-1} steps={[{ title: 'Place your order', note: 'Add the medicines from the prescription to your cart' }, { title: 'Pharmacist checks your prescription', note: 'You approve any change before packing' }, { title: 'Packed and delivered', note: 'Live tracking in the app' }]} />
        </Section>
      </ScrollView>
      <BottomBar>
        <Button
          title="Use this prescription"
          style={{ flex: 1 }}
          disabled={!file}
          onPress={() => {
            setRxUploaded(true);
            if (Object.keys(medCart).length === 0) navigation.replace('Cart');
            else navigation.goBack();
          }}
        />
      </BottomBar>
    </View>
  );
}

/* --------------------------------------------------------- Order tracking */

const ORDER_STEPS = [
  { title: 'Order placed', status: 'Confirmed', note: 'Sent to Sri Sai Medicals' },
  { title: 'Pharmacist verified', status: 'Preparing', note: 'Prescription and stock checked' },
  { title: 'Packed', status: 'Preparing', note: 'Ready for pickup' },
  { title: 'Out for delivery', status: 'Out for delivery', note: 'Ravi is on the way' },
  { title: 'Delivered', status: 'Delivered', note: 'Hand-delivered at your door' },
];

export function OrderTrackingScreen(props: any) {
  const { bookings } = useStore();
  const b = bookings.find((x) => x.id === props.route.params.id);
  return b?.meta.serverId || !b ? <LiveOrderTracking {...props} /> : <DemoOrderTracking {...props} />;
}

const LIVE_STEPS = [
  { title: 'Order placed', note: 'Sent to the nearest pharmacy' },
  { title: 'Pharmacy accepted', note: 'Prices and stock checked' },
  { title: 'Pharmacist verified · packing', note: 'Prescription checked if needed' },
  { title: 'Out for delivery', note: 'Give the delivery code at your door' },
  { title: 'Delivered', note: 'Thanks for ordering with Lifeline 360' },
];

function LiveOrderTracking({ navigation, route }: any) {
  const { updateBooking, notify } = useStore();
  const id: string = route.params.id;
  const [o, setO] = useState<MedicineOrder | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastStatus = useRef<string | null>(null);
  const terminalRef = useRef(false);

  const apply = useCallback(
    (next: MedicineOrder) => {
      if (lastStatus.current && lastStatus.current !== next.status && ['quote_sent', 'ready', 'picked_up', 'delivered', 'no_vendor'].includes(next.status)) {
        notify({ title: MEDICINE_STEP[next.status].title, text: `Order ${next.code}`, service: 'medicine' });
      }
      lastStatus.current = next.status;
      terminalRef.current = ['delivered', 'cancelled', 'no_vendor'].includes(next.status);
      setO(next);
      updateBooking(next.id, { status: MEDICINE_STEP[next.status].badge, amount: next.totals.total, subtitle: next.vendor?.name ? `${next.code} · ${next.vendor.name}` : next.code, when: MEDICINE_STEP[next.status].title });
    },
    [notify, updateBooking],
  );
  const load = useCallback(
    () =>
      medicineApi
        .get(id)
        .then(apply)
        .then(() => setError(''))
        .catch((e) => {
          if (e instanceof ApiError && (e.status === 401 || e.status === 404)) terminalRef.current = true;
          setError(e.message);
        }),
    [id, apply],
  );

  // Live socket updates + 5 s polling fallback while the order is open.
  useEffect(() => {
    terminalRef.current = false;
    lastStatus.current = null;
    load();
    const sock = getUserSocket();
    const onOrderUpdate = (next: MedicineOrder) => {
      if (next?.id === id) apply(next);
    };
    sock.on('order:update', onOrderUpdate);
    const t = setInterval(() => {
      if (!terminalRef.current) load();
    }, 5000);
    return () => {
      sock.off('order:update', onOrderUpdate);
      clearInterval(t);
    };
  }, [id, load, apply]);

  // While a Lifeline rider has the order, follow their position on the map.
  const [track, setTrack] = useState<RiderTrack | null>(null);
  const followId = o?.deliveryId && o.rider && ['ready', 'picked_up'].includes(o.status) ? o.deliveryId : null;
  useEffect(() => {
    setTrack(null);
    if (!followId) return;
    return followDelivery(id, followId, setTrack);
    // The status too: the route changes once the medicines are picked up.
  }, [id, followId, o?.status]);

  const act = async (fn: () => Promise<MedicineOrder | boolean>) => {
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

  if (!o) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <AppBar title="Track order" />
        <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>{error ? <T color={colors.redText}>{error}</T> : <ActivityIndicator color={colors.teal} />}</View>
      </View>
    );
  }
  const step = MEDICINE_STEP[o.status];
  const stopped = o.status === 'cancelled' || o.status === 'no_vendor';
  const canCancel = ['searching', 'new', 'quote_sent', 'no_vendor'].includes(o.status);
  const payDue = o.status === 'delivered' && o.paymentMethod === 'online' && o.payment?.status !== 'paid';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Track order" subtitle={o.code} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{step.title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>
                {o.status === 'no_vendor'
                  ? o.noVendorMessage || 'No nearby pharmacy has these medicines right now.'
                  : o.status === 'cancelled'
                    ? o.cancelReason || 'This order was cancelled.'
                    : o.rider && o.status === 'ready'
                      ? `${o.rider.name} is collecting it from ${o.vendor?.name || 'the pharmacy'}`
                      : o.rider && o.status === 'picked_up'
                        ? `${o.rider.name} is bringing your medicines`
                        : o.vendor?.name
                          ? `${o.vendor.name}${o.vendor.area ? `, ${o.vendor.area}` : ''}`
                          : 'Matching you with the nearest pharmacy'}
              </T>
            </View>
            <StatusBadge status={step.badge} />
          </View>
          {!stopped ? (
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 14 }}>
              <View style={{ width: `${(step.step / 4) * 100}%`, height: 6, borderRadius: 3, backgroundColor: colors.green }} />
            </View>
          ) : null}
        </Section>

        {o.status === 'quote_sent' ? (
          <Section title="The pharmacy changed your order">
            <T size={13} color={colors.ink2} lh={19}>Check the items below. Approve to start packing, or decline to cancel the order.</T>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Button title="Decline" variant="ghost" disabled={busy} style={{ flex: 1 }} onPress={() => act(() => medicineApi.respondToQuote(o.id, false))} />
              <Button title={`Approve ${rupees(o.totals.total)}`} disabled={busy} style={{ flex: 1.4 }} onPress={() => act(() => medicineApi.respondToQuote(o.id, true))} />
            </View>
          </Section>
        ) : null}

        {o.rider && ['ready', 'picked_up'].includes(o.status) ? (
          <Section title="Your delivery partner">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar source={riderPhoto(o.rider)} name={o.rider.name} size={64} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={16}>{o.rider.name}</T>
                <T size={13} color={colors.ink2} style={{ marginTop: 2 }}>{[o.rider.vehicle ? o.rider.vehicle.charAt(0).toUpperCase() + o.rider.vehicle.slice(1) : '', o.rider.plate].filter(Boolean).join(' · ')}</T>
              </View>
            </View>
            {o.deliveryId ? (
              <Button title="Call delivery partner" variant="outline" size="md" icon={<Phone size={16} color={colors.teal} />} style={{ marginTop: 10 }} onPress={() => navigation.navigate('Call', { name: o.rider!.name, role: 'Delivery partner', photo: riderPhoto(o.rider), call: { service: 'medicine', bookingId: o.deliveryId } })} />
            ) : null}
            <View style={{ height: 10 }} />
            {track?.etaMinutes != null ? (
              <T w="bold" size={15} style={{ marginBottom: 8 }}>{`Arriving in about ${track.etaMinutes} min${track.distanceKm != null ? ` · ${track.distanceKm} km away` : ''}`}</T>
            ) : null}
            <DeliveryMap height={260} track={track} home={o.address?.location ?? null} />
            <T size={12} color={colors.muted} style={{ marginTop: 6 }}>
              {!track ? 'Their location appears here once they are on the move.' : track.via ? 'Live location. They collect your medicines from the pharmacy, then come to you.' : 'Live location of your delivery partner.'}
            </T>
          </Section>
        ) : null}

        {o.deliveryOtp ? (
          <Section title="Delivery code">
            <T w="extrabold" size={32} center style={{ letterSpacing: 10 }}>{o.deliveryOtp}</T>
            <T size={12.5} color={colors.muted} center style={{ marginTop: 4 }}>Share this code only when the medicines reach you.</T>
          </Section>
        ) : null}

        {payDue ? (
          <Section title="Payment">
            <Button
              title={`Pay ${rupees(o.totals.total)}`}
              disabled={busy}
              onPress={() => act(() => payForBooking('medicine', o.id))}
            />
          </Section>
        ) : null}

        {!stopped ? (
          <Section title="Order status">
            <Timeline steps={LIVE_STEPS} current={o.status === 'delivered' ? 5 : step.step} />
          </Section>
        ) : null}

        <Section title="Items">
          {o.items.map((i) => (
            <View key={i.medicine} style={{ paddingVertical: 4 }}>
              <InfoRow label={`${i.qty} × ${i.name}`} value={i.unavailable ? 'Not available' : rupees(i.price * i.qty)} />
              {i.unavailable && i.substitute ? <T size={12} color={colors.amberText}>Pharmacy suggests {i.substitute}</T> : null}
            </View>
          ))}
          <InfoRow label="Delivery fee" value={o.totals.deliveryFee ? rupees(o.totals.deliveryFee) : 'Free'} />
          <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 8 }} />
          <InfoRow label={o.payment?.status === 'paid' ? 'Paid' : o.paymentMethod === 'cod' ? 'Pay on delivery' : 'To pay after delivery'} value={rupees(o.totals.total)} bold />
        </Section>

        {o.status === 'no_vendor' ? (
          <Section>
            <Button title="Try again" disabled={busy} onPress={() => act(() => medicineApi.retry(o.id))} />
          </Section>
        ) : null}
        {canCancel ? (
          <Section>
            <Button
              title="Cancel order"
              variant="ghost"
              disabled={busy}
              onPress={() =>
                Alert.alert('Cancel order?', 'You can cancel until the pharmacy starts packing.', [
                  { text: 'Keep order', style: 'cancel' },
                  { text: 'Cancel order', style: 'destructive', onPress: () => act(() => medicineApi.cancel(o.id, 'Cancelled by customer')) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Bookings made before Phase 7 (demo data on this phone). */
function DemoOrderTracking({ route }: any) {
  const { bookings, updateBooking, notify } = useStore();
  const b = bookings.find((x) => x.id === route.params.id);
  const step: number = b?.meta.step ?? 0;

  useEffect(() => {
    if (!b || b.status === 'Cancelled' || step >= ORDER_STEPS.length - 1) return;
    const t = setTimeout(() => {
      const next = step + 1;
      updateBooking(b.id, (x) => ({ status: ORDER_STEPS[next].status, meta: { ...x.meta, step: next }, when: next === 4 ? 'Delivered just now' : x.when }));
      if (next === 3 || next === 4) notify({ title: ORDER_STEPS[next].title, text: `Order ${b.id}`, service: 'medicine' });
    }, 6000);
    return () => clearTimeout(t);
  }, [b, step, updateBooking, notify]);

  if (!b) return null;
  const items: [string, number][] = b.meta.items ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Track order" subtitle={b.id} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T w="extrabold" size={20}>{b.status === 'Cancelled' ? 'Order cancelled' : ORDER_STEPS[step].title}</T>
              <T size={13} color={colors.ink2} style={{ marginTop: 4 }}>{step >= 4 ? 'Thanks for ordering with Lifeline 360' : 'Estimated arrival in about 2 hours'}</T>
            </View>
            <StatusBadge status={b.status} />
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 14 }}>
            <View style={{ width: `${(step / 4) * 100}%`, height: 6, borderRadius: 3, backgroundColor: colors.green }} />
          </View>
        </Section>
        {step === 3 ? (
          <Section title="Delivery partner">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name="Ravi Kumar" size={48} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={15}>Ravi Kumar</T>
              </View>
            </View>
          </Section>
        ) : null}
        <Section title="Order status">
          <Timeline steps={ORDER_STEPS} current={b.status === 'Cancelled' ? -1 : step >= 4 ? 5 : step} />
        </Section>
        <Section title="Items">
          {items.map(([id, qty]) => {
            const m = medicines.find((x) => x.id === id);
            if (!m) return null;
            return <InfoRow key={id} label={`${qty} × ${m.name}`} value={rupees(m.price * qty)} />;
          })}
          <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 8 }} />
          <InfoRow label={b.meta.method === 'cash' ? 'Pay on delivery' : 'Paid'} value={rupees(b.amount)} bold />
        </Section>
        {step < 2 && b.status !== 'Cancelled' ? (
          <Section>
            <Button
              title="Cancel order"
              variant="ghost"
              onPress={() =>
                Alert.alert('Cancel order?', 'You can cancel until the order is packed.', [
                  { text: 'Keep order', style: 'cancel' },
                  { text: 'Cancel order', style: 'destructive', onPress: () => updateBooking(b.id, { status: 'Cancelled' }) },
                ])
              }
            />
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}
