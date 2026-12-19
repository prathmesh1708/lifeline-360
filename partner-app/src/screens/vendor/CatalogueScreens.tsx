/**
 * Pharmacy inventory: the medicine catalogue, the add/edit medicine form and
 * the customer-facing category order.
 *
 * Web presentation of the mobile CatalogueScreens: the same store actions
 * (UPSERT_MEDICINE, SET_IN_STOCK, category actions), the same validation and
 * the same approval rules, on the pharmacy design system.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Switch, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
  PackageX,
  Pill,
  Plus,
  Tags,
  TriangleAlert,
} from 'lucide-react-native';
import { Field, T, Toggle, rupees } from '../../ui';
import { isLowStock, usePartnerStore } from '../../store/PartnerStore';
import { Medicine } from '../../store/types';
import { Sheet } from '../../components/partner';
import { tintFor } from '../../data/seed';
import { P, STOCK_TONES, type StockTone } from '../../theme/pharmacyTheme';
import {
  InventoryEmptyIllustration,
  OrderStatusTabs,
  PharmFadeIn,
  PharmacyAppBar,
  PharmacyBottomBar,
  PharmacyButton,
  PharmacyCard,
  PharmacyEmptyState,
  PharmacySearch,
  PharmacyTabHeader,
  SectionHeading,
  SoftBadge,
  StockStatusBadge,
} from '../../components/pharmacy-ui';

/** The stock level of a medicine, in the colour language of the design system. */
export function stockToneOf(m: Medicine): StockTone {
  if (!m.inStock || m.stock === 0) return 'out';
  if (isLowStock(m)) return 'low';
  return 'in';
}

/* ---------------------------------------------------------------- Catalogue */

type Filter = 'all' | 'low' | 'out' | string;

export function VendorCatalogueScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { catalogue, categories, notifications, session, dispatch } = usePartnerStore();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const unread = notifications.filter((n) => !n.read && (n.role === 'all' || n.role === session.role)).length;

  // The dashboard's low-stock card opens this tab pre-filtered.
  useEffect(() => {
    if (route.params?.filter) {
      setFilter(route.params.filter);
      nav.setParams({ filter: undefined });
    }
  }, [route.params?.filter, nav]);

  const visible = categories.filter((c) => !c.hidden);
  const available = catalogue.filter((m) => m.inStock && m.stock > 0);
  const low = catalogue.filter(isLowStock);
  const out = catalogue.filter((m) => !m.inStock || m.stock === 0);

  const list = useMemo(
    () =>
      catalogue
        .filter((m) =>
          filter === 'all'
            ? true
            : filter === 'low'
              ? isLowStock(m) || !m.inStock || m.stock === 0
              : filter === 'out'
                ? !m.inStock || m.stock === 0
                : m.category === filter,
        )
        .filter((m) => !q || `${m.name} ${m.maker}`.toLowerCase().includes(q.toLowerCase())),
    [catalogue, filter, q],
  );

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyTabHeader
        title="Inventory"
        subtitle={`${catalogue.length} medicines · ${available.length} available to order`}
        unread={unread}
        onOpenNotifications={() => nav.navigate('Notifications')}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Categories"
            onPress={() => nav.navigate('Categories')}
            style={({ pressed }: { pressed: boolean }) => ({
              width: 42,
              height: 42,
              borderRadius: 14,
              backgroundColor: P.card,
              borderWidth: 1,
              borderColor: P.border,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: P.shadowCard,
              opacity: pressed ? 0.78 : 1,
            })}>
            <Tags size={19} color={P.navy} strokeWidth={2} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110, gap: 14 }}>
        {/* Inventory summary, from the real catalogue */}
        <PharmFadeIn>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <InventorySummaryCard
              label="Total"
              value={String(catalogue.length)}
              icon={<Boxes size={16} color={P.blue} strokeWidth={2.2} />}
              bg={P.blueSoft}
              border="#D7E2FE"
              onPress={() => setFilter('all')}
              active={filter === 'all'}
            />
            <InventorySummaryCard
              label="Available"
              value={String(available.length)}
              icon={<CheckCircle2 size={16} color={P.successText} strokeWidth={2.2} />}
              bg={P.successSoft}
              border="#BBF7D0"
            />
            <InventorySummaryCard
              label="Low stock"
              value={String(low.length)}
              icon={<TriangleAlert size={16} color={P.warningText} strokeWidth={2.2} />}
              bg={STOCK_TONES.low.bg}
              border={STOCK_TONES.low.border}
              onPress={() => setFilter('low')}
              active={filter === 'low'}
            />
            <InventorySummaryCard
              label="Out of stock"
              value={String(out.length)}
              icon={<PackageX size={16} color={P.errorText} strokeWidth={2.2} />}
              bg={STOCK_TONES.out.bg}
              border={STOCK_TONES.out.border}
              onPress={() => setFilter('out')}
              active={filter === 'out'}
            />
          </View>
        </PharmFadeIn>

        <View style={{ gap: 12 }}>
          <PharmacySearch value={q} onChangeText={setQ} placeholder="Search medicine or brand" />
          <OrderStatusTabs
            layoutId="pharmacy-inventory-tab"
            tabs={[
              { key: 'all', label: 'All' },
              { key: 'low', label: 'Low stock', count: low.length },
              { key: 'out', label: 'Out of stock', count: out.length },
              ...visible.map((c) => ({ key: c.id, label: c.label })),
            ]}
            active={String(filter)}
            onChange={setFilter}
          />
        </View>

        {list.length ? (
          <View style={{ gap: 10 }}>
            {list.map((m, i) => (
              <PharmFadeIn key={m.id} delay={Math.min(i, 8) * 0.03}>
                <MedicineCard
                  m={m}
                  onPress={() => nav.navigate('MedicineForm', { id: m.id })}
                  // With nothing in stock, "available" needs a stock count first: open the form at the stock field.
                  onToggle={(v) =>
                    v && m.stock === 0
                      ? nav.navigate('MedicineForm', { id: m.id, needStock: true })
                      : dispatch({ type: 'SET_IN_STOCK', id: m.id, inStock: v })
                  }
                />
              </PharmFadeIn>
            ))}
          </View>
        ) : (
          <PharmacyEmptyState
            illustration={<InventoryEmptyIllustration size={84} />}
            title="No medicines found"
            text="Try another search, or add the medicine to your catalogue."
            action="Add medicine"
            onAction={() => nav.navigate('MedicineForm')}
          />
        )}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add medicine"
        onPress={() => nav.navigate('MedicineForm')}
        style={({ pressed }: { pressed: boolean }) => ({
          position: 'absolute',
          right: 16,
          bottom: 18,
          height: 52,
          paddingHorizontal: 20,
          borderRadius: P.radiusPill,
          backgroundColor: P.teal,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          boxShadow: P.shadowMint,
          opacity: pressed ? 0.88 : 1,
        })}>
        <Plus size={20} color="#FFFFFF" strokeWidth={2.4} />
        <T w="bold" size={14} color="#FFFFFF">
          Add medicine
        </T>
      </Pressable>
    </View>
  );
}

/** One inventory statistic; the actionable ones double as a filter. */
function InventorySummaryCard({
  label,
  value,
  icon,
  bg,
  border,
  onPress,
  active,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  bg: string;
  border: string;
  onPress?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            backgroundColor: bg,
            borderWidth: 1,
            borderColor: border,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {icon}
        </View>
        <T w="extrabold" size={19} color={P.text}>
          {value}
        </T>
      </View>
      <T w="semibold" size={11.5} color={P.textSecondary} style={{ marginTop: 7 }} numberOfLines={1}>
        {label}
      </T>
    </>
  );
  const style = {
    flexGrow: 1,
    flexBasis: '46%' as const,
    minWidth: 0,
    backgroundColor: P.card,
    borderRadius: P.radiusInner,
    borderWidth: 1,
    borderColor: active ? P.mintBorder : P.border,
    padding: 12,
    boxShadow: P.shadowCard,
  };
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => [style, { opacity: pressed ? 0.85 : 1 }]}>
      {body}
    </Pressable>
  );
}

/** One medicine: image tile, identity, pricing, stock state and the availability switch. */
function MedicineCard({ m, onPress, onToggle }: { m: Medicine; onPress: () => void; onToggle: (v: boolean) => void }) {
  const tone = stockToneOf(m);
  const tint = tintFor(m.category);
  return (
    <PharmacyCard onPress={onPress} accessibilityLabel={`${m.name}, ${STOCK_TONES[tone].label}`} style={{ padding: 13 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 15,
            backgroundColor: tint.bg,
            borderWidth: 1,
            borderColor: P.borderSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Pill size={22} color={tint.fg} strokeWidth={1.9} />
        </View>

        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <T w="bold" size={14.5} color={P.text} numberOfLines={1} style={{ flex: 1 }}>
              {m.name}
            </T>
            <Switch
              accessibilityLabel={`${m.name} available`}
              value={m.inStock && m.stock > 0}
              onValueChange={onToggle}
              trackColor={{ true: P.teal, false: '#CBD5E1' }}
              thumbColor="#FFFFFF"
            />
          </View>
          <T size={11.5} color={P.textSecondary} numberOfLines={1} style={{ marginTop: 1 }}>
            {m.pack} · {m.maker}
          </T>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <T w="extrabold" size={14} color={P.text}>
              {rupees(m.price)}
            </T>
            {m.mrp > m.price ? (
              <T size={11.5} color={P.textFaint} style={{ textDecorationLine: 'line-through' }}>
                {rupees(m.mrp)}
              </T>
            ) : null}
            <StockStatusBadge
              tone={tone}
              label={tone === 'out' ? 'Out of stock' : tone === 'low' ? `${m.stock} left` : `${m.stock} in stock`}
            />
            {m.rx ? <SoftBadge label="Rx" bg={P.mint} fg={P.teal} border={P.mintBorder} /> : null}
          </View>

          {m.pending ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 }}>
              <AlertTriangle size={12} color={P.warningText} strokeWidth={2.2} />
              <T w="semibold" size={11.5} color={P.warningText} numberOfLines={1}>
                Waiting for Lifeline 360 approval
              </T>
            </View>
          ) : null}
        </View>
      </View>
    </PharmacyCard>
  );
}

/* -------------------------------------------------------- Add / edit medicine */

export function MedicineFormScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { catalogue, categories, dispatch } = usePartnerStore();
  const existing = catalogue.find((m) => m.id === route.params?.id);

  const [name, setName] = useState(existing?.name ?? '');
  const [maker, setMaker] = useState(existing?.maker ?? '');
  const [pack, setPack] = useState(existing?.pack ?? '');
  const [category, setCategory] = useState(existing?.category ?? categories[0]?.id ?? '');
  const [mrp, setMrp] = useState(existing ? String(existing.mrp) : '');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [stock, setStock] = useState(existing ? String(existing.stock) : '');
  const [lowAt, setLowAt] = useState(existing ? String(existing.lowStockAt) : '10');
  const [rx, setRx] = useState(existing?.rx ?? false);
  // Opened from the list's switch on a medicine with 0 stock: the pharmacy wants it available.
  const needStock = Boolean(route.params?.needStock);
  const [inStock, setInStock] = useState(needStock || (existing?.inStock ?? true));

  const nMrp = Number(mrp);
  const nPrice = Number(price);
  const priceError = price && mrp && nPrice > nMrp ? 'Selling price can’t be more than MRP' : undefined;
  // Customers can only order what's in stock, so "available" with 0 units would silently save as unavailable.
  const stockError = inStock && stock !== '' && Number(stock) === 0 ? 'Enter how many units you have. With 0 in stock, customers can’t order it.' : undefined;
  const valid = name.trim() && maker.trim() && pack.trim() && category && nMrp > 0 && nPrice > 0 && !priceError && stock !== '' && !stockError;

  const save = () => {
    if (!valid) return;
    const s = Number(stock) || 0;
    dispatch({
      type: 'UPSERT_MEDICINE',
      medicine: {
        id: existing?.id ?? `m-${Date.now()}`,
        name: name.trim(),
        maker: maker.trim(),
        pack: pack.trim(),
        category,
        mrp: nMrp,
        price: nPrice,
        stock: s,
        lowStockAt: Number(lowAt) || 0,
        rx,
        inStock: inStock && s > 0,
        pending: existing?.pending,
        priceLocked: existing?.priceLocked,
      },
    });
    nav.goBack();
  };

  const digits = (fn: (v: string) => void) => (t: string) => fn(t.replace(/\D/g, ''));

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar title={existing ? 'Edit medicine' : 'Add medicine'} subtitle={existing ? existing.name : 'New catalogue entry'} onBack={() => nav.goBack()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        {!existing || existing.pending ? (
          <View
            style={{
              flexDirection: 'row',
              gap: 11,
              backgroundColor: P.warningSoft,
              borderWidth: 1,
              borderColor: '#FDE4B4',
              borderRadius: P.radiusInner,
              padding: 13,
            }}>
            <AlertTriangle size={17} color={P.warningText} strokeWidth={2.2} />
            <T size={12.5} color={P.warningText} lh={18} style={{ flex: 1 }}>
              {existing
                ? 'Waiting for Lifeline 360 approval. You can still correct the details until it’s approved.'
                : 'New medicines are checked by Lifeline 360 before customers can see them. Your price and stock are saved now.'}
            </T>
          </View>
        ) : null}

        <PharmacyCard style={{ padding: 15, gap: 14 }}>
          <SectionHeading title="Medicine details" />
          <Field label="Medicine name" placeholder="e.g. Dolo 650 Tablet" value={name} onChangeText={setName} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Manufacturer" value={maker} onChangeText={setMaker} style={{ flex: 1 }} />
            <Field label="Pack" placeholder="Strip of 15" value={pack} onChangeText={setPack} style={{ flex: 1 }} />
          </View>
          <View style={{ gap: 8 }}>
            <T w="semibold" size={13} color={P.textBody}>
              Category
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {categories.map((c) => {
                const on = category === c.id;
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={c.label}
                    onPress={() => setCategory(c.id)}
                    style={({ pressed }: { pressed: boolean }) => ({
                      borderRadius: P.radiusPill,
                      paddingVertical: 8,
                      paddingHorizontal: 13,
                      backgroundColor: on ? P.mint : P.card,
                      borderWidth: 1,
                      borderColor: on ? P.mintBorder : P.border,
                      opacity: pressed ? 0.85 : 1,
                    })}>
                    <T w="bold" size={12.5} color={on ? P.teal : P.textSecondary}>
                      {c.label}
                    </T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </PharmacyCard>

        <PharmacyCard style={{ padding: 15, gap: 14 }}>
          <SectionHeading title="Pricing" />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="MRP (₹)" value={mrp} onChangeText={digits(setMrp)} keyboardType="number-pad" style={{ flex: 1 }} />
            <Field label="Selling price (₹)" value={price} onChangeText={digits(setPrice)} keyboardType="number-pad" editable={!existing?.priceLocked} style={{ flex: 1 }} error={priceError} />
          </View>
          {existing?.priceLocked ? (
            <T size={12} color={P.textSecondary} lh={17}>
              Lifeline 360 sets the price of this medicine. You can change your stock.
            </T>
          ) : null}
          {nMrp > 0 && nPrice > 0 && !priceError ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 }}>
              <CheckCircle2 size={14} color={P.successText} strokeWidth={2.2} />
              <T w="semibold" size={12} color={P.successText}>
                {Math.round(((nMrp - nPrice) / nMrp) * 100)}% off MRP for the customer
              </T>
            </View>
          ) : null}
        </PharmacyCard>

        <PharmacyCard style={{ padding: 15, gap: 14 }}>
          <SectionHeading title="Stock" />
          {needStock && Number(stock) === 0 ? (
            <View style={{ backgroundColor: P.warningSoft, borderRadius: 12, padding: 12 }}>
              <T size={12.5} color={P.warningText} lh={18}>
                To make this medicine available, enter how many units you have in stock below, then save.
              </T>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Stock (units)" value={stock} onChangeText={digits(setStock)} keyboardType="number-pad" style={{ flex: 1 }} error={stockError} autoFocus={needStock} />
            <Field label="Alert when below" value={lowAt} onChangeText={digits(setLowAt)} keyboardType="number-pad" style={{ flex: 1 }} />
          </View>
        </PharmacyCard>

        <PharmacyCard style={{ paddingHorizontal: 15 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: P.borderSoft, gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={14} color={P.text}>
                Prescription required
              </T>
              <T size={12} color={P.textSecondary} lh={17}>
                Customers must upload an Rx to order
              </T>
            </View>
            <Toggle label="Prescription required" value={rx} onChange={setRx} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T w="bold" size={14} color={P.text}>
                Available to order
              </T>
              <T size={12} color={P.textSecondary} lh={17}>
                Customers near you can order it while you have stock. Turn off to hide it without deleting.
              </T>
            </View>
            <Toggle label="Available to order" value={inStock} onChange={setInStock} />
          </View>
        </PharmacyCard>
      </ScrollView>
      <PharmacyBottomBar>
        <PharmacyButton title={existing ? 'Save changes' : 'Add to catalogue'} disabled={!valid} onPress={save} style={{ flex: 1 }} />
      </PharmacyBottomBar>
    </KeyboardAvoidingView>
  );
}

/* --------------------------------------------------------------- Categories */

export function CategoriesScreen() {
  const nav = useNavigation<any>();
  const { categories, catalogue, dispatch } = usePartnerStore();
  const [editing, setEditing] = useState<{ id?: string; label: string } | null>(null);

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar
        title="Categories"
        subtitle="The order customers see in the app"
        onBack={() => nav.goBack()}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add category"
            onPress={() => setEditing({ label: '' })}
            style={({ pressed }: { pressed: boolean }) => ({
              width: 40,
              height: 40,
              borderRadius: 13,
              backgroundColor: P.mint,
              borderWidth: 1,
              borderColor: P.mintBorder,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 6,
              opacity: pressed ? 0.8 : 1,
            })}>
            <Plus size={20} color={P.teal} strokeWidth={2.4} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <T size={12.5} color={P.textSecondary} lh={18}>
          This order is how categories appear to customers in the User app. Hidden categories stay in your catalogue but
          aren’t shown.
        </T>
        <PharmacyCard>
          {categories.map((c, i) => (
            <View
              key={c.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingLeft: 14,
                paddingRight: 4,
                paddingVertical: 8,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: P.borderSoft,
              }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: tintFor(c.id).fg,
                  marginRight: 12,
                  opacity: c.hidden ? 0.3 : 1,
                }}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="bold" size={14} color={c.hidden ? P.textFaint : P.text} numberOfLines={1}>
                  {c.label}
                </T>
                <T size={11.5} color={P.textSecondary}>
                  {catalogue.filter((m) => m.category === c.id).length} medicines{c.hidden ? ' · hidden' : ''}
                </T>
              </View>
              <IconBtn label="Move up" disabled={i === 0} onPress={() => dispatch({ type: 'MOVE_CATEGORY', id: c.id, dir: -1 })}>
                <ArrowUp size={17} color={i === 0 ? P.border : P.textBody} />
              </IconBtn>
              <IconBtn label="Move down" disabled={i === categories.length - 1} onPress={() => dispatch({ type: 'MOVE_CATEGORY', id: c.id, dir: 1 })}>
                <ArrowDown size={17} color={i === categories.length - 1 ? P.border : P.textBody} />
              </IconBtn>
              <IconBtn label={c.hidden ? 'Show' : 'Hide'} onPress={() => dispatch({ type: 'TOGGLE_CATEGORY', id: c.id })}>
                {c.hidden ? <EyeOff size={17} color={P.textFaint} /> : <Eye size={17} color={P.textBody} />}
              </IconBtn>
              <IconBtn label="Rename" onPress={() => setEditing({ id: c.id, label: c.label })}>
                <Pencil size={16} color={P.textBody} />
              </IconBtn>
            </View>
          ))}
        </PharmacyCard>
      </ScrollView>
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Rename category' : 'New category'}>
        {editing ? (
          <>
            <Field value={editing.label} onChangeText={(t: string) => setEditing({ ...editing, label: t })} placeholder="Category name" autoFocus />
            <PharmacyButton
              title="Save"
              disabled={!editing.label.trim()}
              onPress={() => {
                const label = editing.label.trim();
                if (editing.id) dispatch({ type: 'RENAME_CATEGORY', id: editing.id, label });
                else dispatch({ type: 'ADD_CATEGORY', label, now: Date.now() });
                setEditing(null);
              }}
              style={{ marginTop: 14 }}
            />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function IconBtn({ children, onPress, label, disabled }: { children: React.ReactNode; onPress: () => void; label: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => ({
        width: 38,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}>
      {children}
    </Pressable>
  );
}
