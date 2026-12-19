/**
 * Pharmacy fulfilment: the prescription quote builder, the packing checklist and
 * the hand-over screen.
 *
 * Web presentation of the mobile FulfilScreens. Every piece of logic — the
 * prescription reading and matching, the quote, the packing state, the
 * substitution sheet and the delivery-code check — is unchanged; only the
 * chrome and the tokens are the pharmacy design system's.
 */
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Bike, CheckCircle2, Minus, Phone, Pill, Plus, Search, Sparkles, X } from 'lucide-react-native';
import { CheckBox, T, rupees } from '../../ui';
import { P } from '../../theme/pharmacyTheme';
import { PharmacyAppBar, PharmacyBottomBar, PharmacyButton } from '../../components/pharmacy-ui';
import { orderTotal, usePartnerStore } from '../../store/PartnerStore';
import { Medicine, OrderItem, RxReadLine } from '../../store/types';
import { errorText } from '../../api/partner';
import { OtpBoxes, RxPaper, Sheet } from '../../components/partner';
import { tintFor } from '../../data/seed';

const toItem = (m: Medicine, qty: number): OrderItem => ({
  medId: m.id, name: m.name, pack: m.pack, qty, price: m.price, rx: m.rx, packed: false, unavailable: false,
});

/** Catalogue matches for the brand names written on a prescription. */
function suggestFromRx(lines: string[], catalogue: Medicine[]): Medicine[] {
  return catalogue.filter((m) => m.inStock && m.stock > 0 && lines.some((l) => l.toLowerCase().includes(m.name.split(' ')[0].toLowerCase())));
}

/** Medicines the server matched with confidence and this store has in stock: pre-filled in the quote. */
function prefillFromRead(read: RxReadLine[] = [], catalogue: Medicine[]): OrderItem[] {
  const out: OrderItem[] = [];
  for (const l of read) {
    const m = l.status === 'matched' ? catalogue.find((c) => c.id === l.medicine) : undefined;
    if (m && m.inStock && m.stock > 0 && !out.some((i) => i.medId === m.id)) out.push(toItem(m, Math.min(l.qty || 1, m.stock)));
  }
  return out;
}

const words = (t = '') => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
/** Same word despite a typo or brand/generic stem: shares its first 5 letters (4 for short words). */
function nearWord(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i >= Math.min(5, Math.max(4, Math.min(a.length, b.length) - 1));
}

/**
 * In-stock catalogue options for a line the pharmacist must pick: the server's best guess and
 * alternatives, else this store's own medicines whose name or composition (maker field) is close
 * to the word on the prescription (e.g. "Voglibose" → "Voglimac MF").
 */
function optionsFor(l: RxReadLine, catalogue: Medicine[]): Medicine[] {
  const usable = (c: Medicine) => c.inStock && c.stock > 0;
  const fromServer = [l.medicine, ...l.alternatives].flatMap((id) => catalogue.filter((c) => c.id === id && usable(c)));
  if (fromServer.length) return fromServer;
  const first = words(l.text)[0] || '';
  if (first.length < 4) return [];
  return catalogue.filter((c) => usable(c) && [words(c.name)[0] || '', ...words(c.maker).filter((w) => w.length >= 5)].some((w) => nearWord(first, w))).slice(0, 3);
}

/* --------------------------------------------------------- Rx quote builder */

export function RxQuoteScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { orders, catalogue, dispatch } = usePartnerStore();
  const order = orders.find((o) => o.id === route.params?.id);
  const [items, setItems] = useState<OrderItem[]>(() => {
    const o = orders.find((x) => x.id === route.params?.id);
    const current = o?.items.filter((i) => !i.unavailable) ?? [];
    return current.length ? current : prefillFromRead(o?.prescription?.read, catalogue);
  });
  // The photo may finish reading after this screen opened: pre-fill once, while the quote is still empty.
  const read = order?.prescription?.read ?? [];
  const [prefilled, setPrefilled] = useState(items.length > 0);
  React.useEffect(() => {
    if (prefilled || !read.length) return;
    setPrefilled(true);
    setItems((cur) => (cur.length ? cur : prefillFromRead(read, catalogue)));
  }, [read, prefilled, catalogue]);
  const [q, setQ] = useState('');
  const [rxOpen, setRxOpen] = useState(true);

  const suggestions = useMemo(
    () => (!order?.prescription ? [] : read.length ? read.filter((l) => l.status !== 'unmatched').flatMap((l) => optionsFor(l, catalogue).slice(0, 1)) : suggestFromRx(order.prescription.lines, catalogue)),
    [order, read, catalogue],
  );
  const results = q.trim().length >= 2 ? catalogue.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];
  if (!order || !order.prescription) return null;

  const add = (m: Medicine) =>
    setItems((cur) => (cur.some((i) => i.medId === m.id) ? cur.map((i) => (i.medId === m.id ? { ...i, qty: i.qty + 1 } : i)) : [...cur, toItem(m, 1)]));
  const setQty = (id: string, d: number) =>
    setItems((cur) => cur.flatMap((i) => (i.medId !== id ? [i] : i.qty + d <= 0 ? [] : [{ ...i, qty: i.qty + d }])));
  const pending = suggestions.filter((m) => !items.some((i) => i.medId === m.id));
  const total = orderTotal({ items, deliveryFee: 0 });

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar title="Build quote" subtitle={`${order.code} · ${order.customerName}`} onBack={() => nav.goBack()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }}>
        <View>
          <Pressable onPress={() => setRxOpen((v) => !v)} style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            <T w="bold" size={14}>
              Prescription
            </T>
            <T w="bold" size={13} color={P.teal}>
              {rxOpen ? 'Hide' : 'Show'}
            </T>
          </Pressable>
          {rxOpen ? <RxPaper rx={order.prescription} patient={order.customerName} compact /> : null}
        </View>

        {order.prescription.readStatus === 'pending' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: P.mint, borderRadius: P.radiusInner, padding: 12 }}>
            <Sparkles size={15} color={P.teal} />
            <T size={13} color={P.teal}>Reading the prescription… medicines will be added here.</T>
          </View>
        ) : null}

        {read.length ? (
          <View style={{ backgroundColor: P.card, borderRadius: P.radiusInner, borderWidth: 1, borderColor: P.borderSoft, padding: 12, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Sparkles size={15} color={P.teal} />
              <T w="bold" size={13} style={{ flex: 1 }}>Read from the prescription · check each one</T>
            </View>
            {read.map((l, idx) => {
              const opts = optionsFor(l, catalogue);
              const added = items.find((i) => i.medId === l.medicine || l.alternatives.includes(i.medId) || opts.some((m) => m.id === i.medId));
              const state = added ? `Added: ${added.name}` : opts.length ? 'Pick the right one' : l.status === 'unmatched' ? 'Not in catalogue: search below' : 'Out of stock';
              return (
                <View key={idx} style={{ borderTopWidth: idx ? 1 : 0, borderTopColor: P.borderSoft, paddingTop: idx ? 8 : 0, gap: 4 }}>
                  <T w="semibold" size={13.5}>{l.text}{l.dosage ? ` · ${l.dosage}` : ''}{l.days ? ` · ${l.days} days` : ''}</T>
                  <T size={11.5} color={added ? P.teal : !opts.length ? '#B42318' : P.textSecondary}>{state}</T>
                  {!added && opts.length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {opts.map((m) => (
                        <Pressable key={m.id} onPress={() => setItems((cur) => [...cur, toItem(m, Math.min(l.qty || 1, m.stock))])} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: P.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 }}>
                          <Plus size={13} color={P.teal} />
                          <T size={12} w="semibold">{m.name}</T>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {!read.length && pending.length ? (
          <View style={{ backgroundColor: P.mint, borderRadius: P.radiusInner, padding: 12, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Sparkles size={15} color={P.teal} />
              <T w="bold" size={13} color={P.teal} style={{ flex: 1 }}>
                {pending.length} matching medicines in your stock
              </T>
              <T
                w="bold"
                size={13}
                color={P.teal}
                onPress={() => setItems((cur) => [...cur, ...pending.map((m) => toItem(m, m.category === 'heart' || m.category === 'diabetes' ? 2 : 1))])}>
                Add all
              </T>
            </View>
            <T size={12} color={P.teal}>
              {pending.map((m) => m.name).join(' · ')}
            </T>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: P.radiusInner, backgroundColor: P.card, borderWidth: 1, borderColor: P.border, paddingHorizontal: 12 }}>
          <Search size={18} color={P.textSecondary} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search your catalogue" placeholderTextColor={P.textFaint} style={{ flex: 1, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: P.text }} />
          {q ? (
            <Pressable onPress={() => setQ('')} accessibilityLabel="Clear search">
              <X size={18} color={P.textSecondary} />
            </Pressable>
          ) : null}
        </View>
        {results.length ? (
          <View style={{ backgroundColor: P.card, borderRadius: P.radiusInner, borderWidth: 1, borderColor: P.borderSoft }}>
            {results.map((m, i) => {
              const out = !m.inStock || m.stock === 0;
              return (
                <Pressable key={m.id} disabled={out} onPress={() => { add(m); setQ(''); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: P.borderSoft, opacity: out ? 0.5 : 1 }}>
                  <View style={{ flex: 1 }}>
                    <T w="semibold" size={13.5}>{m.name}</T>
                    <T size={11.5} color={P.textSecondary}>{m.pack} · {out ? 'Out of stock' : `${m.stock} in stock`}</T>
                  </View>
                  <T w="bold" size={13.5}>{rupees(m.price)}</T>
                  {!out ? <Plus size={18} color={P.teal} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={{ backgroundColor: P.card, borderRadius: P.radiusCard, borderWidth: 1, borderColor: P.borderSoft, padding: 14 }}>
          <T w="bold" size={14} style={{ marginBottom: 4 }}>
            Quote ({items.length})
          </T>
          {items.length ? (
            items.map((i) => (
              <View key={i.medId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: P.borderSoft }}>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={13.5}>{i.name}</T>
                  <T size={11.5} color={P.textSecondary}>{rupees(i.price)} · {i.pack}</T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: P.border, borderRadius: 8 }}>
                  <Pressable accessibilityLabel="Decrease" onPress={() => setQty(i.medId, -1)} style={{ padding: 8 }}>
                    <Minus size={14} color={P.text} />
                  </Pressable>
                  <T w="bold" size={13.5} style={{ minWidth: 20, textAlign: 'center' }}>{i.qty}</T>
                  <Pressable accessibilityLabel="Increase" onPress={() => setQty(i.medId, 1)} style={{ padding: 8 }}>
                    <Plus size={14} color={P.text} />
                  </Pressable>
                </View>
                <T w="bold" size={13.5} style={{ width: 62, textAlign: 'right' }}>{rupees(i.qty * i.price)}</T>
              </View>
            ))
          ) : (
            <T size={13} color={P.textSecondary} style={{ paddingVertical: 10 }}>
              Add the medicines written on the prescription.
            </T>
          )}
        </View>
      </ScrollView>
      <PharmacyBottomBar>
        <View style={{ flex: 1 }}>
          <T size={12} color={P.textSecondary}>Quote total</T>
          <T w="extrabold" size={18}>{rupees(total)}</T>
        </View>
        <PharmacyButton
          title="Send quote"
          disabled={!items.length}
          onPress={() => {
            dispatch({ type: 'SEND_QUOTE', id: order.id, items, now: Date.now() });
            nav.replace('OrderDetail', { id: order.id });
          }}
          style={{ flex: 1.4 }}
        />
      </PharmacyBottomBar>
    </View>
  );
}

/* --------------------------------------------------------- Packing checklist */

export function PackingScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { orders, catalogue, dispatch, run } = usePartnerStore();
  const order = orders.find((o) => o.id === route.params?.id);
  const [swapFor, setSwapFor] = useState<OrderItem | null>(null);
  const [busy, setBusy] = useState(false);
  if (!order) return null;

  const live = order.items.filter((i) => !i.unavailable);
  const packed = live.filter((i) => i.packed).length;
  const ready = live.length > 0 && packed === live.length;
  const swapMed = swapFor ? catalogue.find((m) => m.id === swapFor.medId) : undefined;
  const substitutes = swapMed ? catalogue.filter((m) => m.category === swapMed.category && m.id !== swapMed.id && m.inStock && m.stock > 0) : [];

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar title="Packing" subtitle={`${order.code} · ${packed} of ${live.length} packed`} onBack={() => nav.goBack()} />
      <View style={{ height: 4, backgroundColor: P.borderSoft }}>
        <View style={{ height: 4, width: `${live.length ? (packed / live.length) * 100 : 0}%`, backgroundColor: P.success }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        <T size={12.5} color={P.textSecondary} lh={18}>
          Tick each item as it goes into the bag. Check the batch and expiry on every strip.
        </T>
        {order.items.map((i) => {
          const m = catalogue.find((x) => x.id === i.medId);
          return (
            <View key={i.medId} style={{ backgroundColor: P.card, borderRadius: P.radiusCard, borderWidth: 1, borderColor: i.packed ? P.success : P.borderSoft, padding: 12, opacity: i.unavailable ? 0.6 : 1 }}>
              <Pressable disabled={i.unavailable} onPress={() => dispatch({ type: 'TOGGLE_PACKED', id: order.id, medId: i.medId })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 15,
                    backgroundColor: tintFor(m?.category ?? '').bg,
                    borderWidth: 1,
                    borderColor: P.borderSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Pill size={21} color={tintFor(m?.category ?? '').fg} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1 }}>
                  <T w="bold" size={14} style={i.unavailable ? { textDecorationLine: 'line-through' } : undefined}>
                    {i.qty} × {i.name}
                  </T>
                  <T size={12} color={P.textSecondary}>
                    {i.pack}
                    {i.rx ? ' · Rx' : ''}
                  </T>
                </View>
                {!i.unavailable ? <CheckBox on={i.packed} /> : null}
              </Pressable>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
                {i.unavailable ? (
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                    <T size={12} color={P.warningText} style={{ flex: 1 }}>
                      {i.substitute ? `Suggested ${i.substitute} to the customer` : 'Removed from the order'}
                    </T>
                    <T w="bold" size={12.5} color={P.teal} onPress={() => dispatch({ type: 'SET_UNAVAILABLE', id: order.id, medId: i.medId, unavailable: false })}>
                      Undo
                    </T>
                  </View>
                ) : (
                  <T w="bold" size={12.5} color={P.errorText} onPress={() => setSwapFor(i)}>
                    Not available?
                  </T>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
      <PharmacyBottomBar>
        <PharmacyButton
          title={busy ? 'Updating…' : ready ? 'Packed · ready for pickup' : `Pack ${live.length - packed} more`}
          disabled={!ready || busy}
          onPress={async () => {
            setBusy(true);
            try {
              await run({ type: 'MARK_READY', id: order.id, now: Date.now() });
              nav.replace('OrderDetail', { id: order.id });
            } catch (e) {
              Alert.alert('Couldn’t update', errorText(e));
            } finally {
              setBusy(false);
            }
          }}
          style={{ flex: 1 }}
        />
      </PharmacyBottomBar>

      <Sheet visible={!!swapFor} onClose={() => setSwapFor(null)} title={swapFor ? `${swapFor.name} not available` : ''}>
        <T size={13} color={P.textSecondary} lh={19} style={{ marginBottom: 8 }}>
          Suggest a substitute from the same category, or remove the item. The customer is refunded for removed items.
        </T>
        {substitutes.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => {
              if (!swapFor) return;
              dispatch({ type: 'SET_UNAVAILABLE', id: order.id, medId: swapFor.medId, unavailable: true, substitute: m.name });
              setSwapFor(null);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: P.borderSoft }}>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={14}>{m.name}</T>
              <T size={12} color={P.textSecondary}>{m.pack} · {m.stock} in stock</T>
            </View>
            <T w="bold" size={13.5}>{rupees(m.price)}</T>
          </Pressable>
        ))}
        <PharmacyButton
          title="Remove item from order"
          variant="ghost"
          onPress={() => {
            if (!swapFor) return;
            dispatch({ type: 'SET_UNAVAILABLE', id: order.id, medId: swapFor.medId, unavailable: true });
            setSwapFor(null);
          }}
          style={{ marginTop: 14 }}
        />
      </Sheet>
    </View>
  );
}

/* ---------------------------------------------------------------- Handover */

export function HandoverScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { orders, run } = usePartnerStore();
  const order = orders.find((o) => o.id === route.params?.id);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | false>(false);
  const [busy, setBusy] = useState(false);
  if (!order) return null;

  if (order.status === 'completed') {
    return (
      <View style={{ flex: 1, backgroundColor: P.card, padding: 24, justifyContent: 'center' }}>
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: P.successSoft, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
          <CheckCircle2 size={40} color={P.success} />
        </View>
        <T w="extrabold" size={22} center style={{ marginTop: 18 }}>
          Delivered
        </T>
        <T size={14} color={P.textSecondary} center lh={21} style={{ marginTop: 8 }}>
          {order.code} was delivered to {order.customerName}.{order.payment === 'Cash on delivery' ? ` Collect ${rupees(orderTotal(order))} in cash.` : ''} Your earnings are updated.
        </T>
        <PharmacyButton title="Back to orders" onPress={() => nav.navigate('VendorTabs', { screen: 'VendorOrders' })} style={{ marginTop: 28 }} />
      </View>
    );
  }

  const verify = async (v: string) => {
    if (v.length < 4 || busy) return;
    setBusy(true);
    try {
      await run({ type: 'HANDOVER', id: order.id, now: Date.now(), otp: v });
    } catch (e: any) {
      setError(e?.fieldErrors?.otp || e?.message || 'Could not mark delivered. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar title="Hand over" subtitle={order.code} onBack={() => nav.goBack()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16 }}>
        <View style={{ backgroundColor: P.card, borderRadius: P.radiusCard, borderWidth: 1, borderColor: P.borderSoft, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: P.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Bike size={22} color={P.blue} />
          </View>
          <View style={{ flex: 1 }}>
            <T w="bold" size={15}>{order.customerName}</T>
            <T size={12.5} color={P.textSecondary}>{order.address}</T>
          </View>
          <Pressable accessibilityLabel="Call customer" onPress={() => nav.navigate('MaskedCall', { name: order.customerName, label: 'Customer', call: { service: 'medicine_order', bookingId: order.id } })} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: P.mint, alignItems: 'center', justifyContent: 'center' }}>
            <Phone size={18} color={P.teal} />
          </Pressable>
        </View>

        <View style={{ backgroundColor: P.card, borderRadius: P.radiusCard, borderWidth: 1, borderColor: P.borderSoft, padding: 18, gap: 16 }}>
          <View>
            <T w="bold" size={16} center>
              Enter the customer’s delivery code
            </T>
            <T size={13} color={P.textSecondary} center style={{ marginTop: 4 }} lh={19}>
              Ask the customer for the 4-digit code shown in their Lifeline 360 app, then hand over the bag.
            </T>
          </View>
          <OtpBoxes
            value={code}
            error={!!error}
            onChange={(v) => {
              setCode(v);
              setError(false);
              verify(v);
            }}
          />
          {error ? (
            <T size={12.5} color={P.errorText} center>
              {error}
            </T>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
          <T size={13} color={P.textBody}>{order.items.filter((i) => !i.unavailable).length} items · {order.payment}</T>
          <T w="bold" size={13}>{rupees(orderTotal(order))}</T>
        </View>
      </ScrollView>
    </View>
  );
}
