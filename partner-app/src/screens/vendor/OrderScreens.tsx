/**
 * Pharmacy dashboard, orders, the new-order alert, order detail and order history.
 *
 * Web presentation of the mobile VendorOrdersScreen family: the same store data,
 * the same API calls, the same order state transitions, accept timer and alert
 * behaviour — rebuilt on the pharmacy design system (../../theme/pharmacyTheme
 * and ../../components/pharmacy-ui).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StatusBar, Vibration, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from '@sayem314/react-native-keep-awake';
import {
  AlertTriangle,
  Banknote,
  Bike,
  ClipboardList,
  Clock,
  FileText,
  History,
  IndianRupee,
  MapPin,
  Package,
  Phone,
  ShoppingBag,
  Timer,
  User,
} from 'lucide-react-native';
import { CountdownRing, T, rupees, timeAgo } from '../../ui';
import { formatDayTime, formatTime } from '../../ui/utils/format';
import { earningsSummary, isLowStock, orderTotal, useNow, usePartnerStore } from '../../store/PartnerStore';
import { OrderStatus, VendorOrder } from '../../store/types';
import { errorText, partnerApi } from '../../api/partner';
import { currentLocation } from '../../api/caretaker';
import { useKyc } from '../../store/useKyc';
import { ReasonSheet, RxPaper } from '../../components/partner';
import { REJECT_REASONS } from '../../data/seed';
import { vendorEarning } from '../../api/vendor';
import BannerCarousel from '../../components/BannerCarousel';
import { useAppConfig } from '../../api/appConfig';
import { emptyScreen } from '../../api/content';
import { P } from '../../theme/pharmacyTheme';
import {
  InventoryAlertCard,
  LoadingSkeleton,
  MedicalBagIllustration,
  MoneyRow,
  OrderStatusBadge,
  OrderStatusTabs,
  OrderTimeline,
  PharmFadeIn,
  PharmacyAppBar,
  PharmacyBottomBar,
  PharmacyButton,
  PharmacyCard,
  PharmacyEmptyState,
  PharmacyHeader,
  PharmacySearch,
  SalesStatCard,
  SectionHeading,
  SoftBadge,
} from '../../components/pharmacy-ui';

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const itemSummary = (o: VendorOrder) => {
  if (!o.items.length) return 'Prescription only · quote needed';
  const [first, ...rest] = o.items;
  return `${first.name} ×${first.qty}${rest.length ? `, +${rest.length} more` : ''}`;
};

/** Unread notifications for this partner, for the header bell. */
function useUnreadCount() {
  const { notifications, session } = usePartnerStore();
  return notifications.filter((n) => !n.read && (n.role === 'all' || n.role === session.role)).length;
}

/* ---------------------------------------------------------------- Order card */

export function OrderCard({ order, now, onPress }: { order: VendorOrder; now: number; onPress: () => void }) {
  const urgent = order.status === 'new';
  const paidOnline = order.payment === 'Paid online';
  return (
    <PharmacyCard
      onPress={onPress}
      accessibilityLabel={`Order ${order.code}, ${order.customerName}`}
      style={{
        padding: 14,
        borderColor: urgent ? '#C7D7FE' : P.border,
        boxShadow: urgent ? '0px 10px 26px -10px rgba(36, 85, 214, 0.28)' : P.shadowCard,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T w="extrabold" size={14.5} color={P.text}>
          {order.code}
        </T>
        {order.prescription ? <SoftBadge label="Rx" bg={P.mint} fg={P.teal} border={P.mintBorder} /> : null}
        <View style={{ flex: 1 }} />
        <OrderStatusBadge status={order.status} label={order.status === 'rejected' && order.rejectReason === 'Not accepted in time' ? 'Missed' : undefined} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7 }}>
        <User size={13} color={P.textFaint} strokeWidth={2} />
        <T size={12} color={P.textSecondary} numberOfLines={1} style={{ flex: 1 }}>
          {order.customerName} · {order.customerArea}
          {order.distanceKm ? ` · ${order.distanceKm} km` : ''}
        </T>
      </View>

      <View
        style={{
          marginTop: 10,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: P.surfaceSoft,
          borderRadius: 12,
          paddingVertical: 9,
          paddingHorizontal: 11,
        }}>
        <Package size={15} color={P.teal} strokeWidth={2} />
        <T w="semibold" size={12.5} color={P.textBody} numberOfLines={1} style={{ flex: 1 }}>
          {itemSummary(order)}
        </T>
        {order.items.length ? (
          <T w="semibold" size={11.5} color={P.textSecondary}>
            {order.items.length} item{order.items.length > 1 ? 's' : ''}
          </T>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 11, paddingTop: 11, borderTopWidth: 1, borderTopColor: P.borderSoft }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="extrabold" size={16} color={P.text}>
            {order.items.length ? rupees(orderTotal(order)) : '—'}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Banknote size={11} color={paidOnline ? P.success : P.warning} strokeWidth={2.2} />
            <T w="semibold" size={10.5} color={paidOnline ? P.successText : P.warningText}>
              {order.payment}
            </T>
          </View>
        </View>
        {urgent ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: P.errorSoft,
              borderRadius: P.radiusPill,
              paddingVertical: 5,
              paddingHorizontal: 10,
            }}>
            <Timer size={13} color={P.errorText} strokeWidth={2.2} />
            <T w="bold" size={12} color={P.errorText}>
              {mmss(order.acceptBy - now)}
            </T>
          </View>
        ) : (
          <T size={11.5} color={P.textFaint}>
            {order.status === 'completed' || order.status === 'rejected'
              ? formatDayTime(order.completedAt ?? order.placedAt, now)
              : timeAgo(order.placedAt)}
          </T>
        )}
      </View>
    </PharmacyCard>
  );
}

/* --------------------------------------------------------------- Orders tab */

type Tab = 'new' | 'packing' | 'ready' | 'done';
const TABS: { key: Tab; label: string; match: OrderStatus[] }[] = [
  { key: 'new', label: 'New', match: ['new', 'quote_sent'] },
  { key: 'packing', label: 'Packing', match: ['packing'] },
  { key: 'ready', label: 'Ready', match: ['ready'] },
  { key: 'done', label: 'Today’s completed', match: ['completed', 'rejected'] },
];

/**
 * A store with no saved map position only gets orders by matching city names,
 * so customers near it can be missed (and far ones matched). Ask for its GPS
 * position in one tap, from the shop counter.
 */
function StoreLocationBanner() {
  const { kyc, apply } = useKyc();
  const [busy, setBusy] = useState(false);
  if (!kyc || kyc.partner.details?.location?.lat != null) return null;
  const save = async () => {
    setBusy(true);
    try {
      const here = await currentLocation();
      if (!here) return; // currentLocation has already offered to turn it on
      apply(await partnerApi.setLocation(here));
      Alert.alert('Location saved', 'Nearby customers’ orders will now reach your store.');
    } catch (e) {
      Alert.alert('Couldn’t save the location', errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ backgroundColor: P.warningSoft, borderWidth: 1, borderColor: '#FDE4B4', borderRadius: P.radiusInner, padding: 13, gap: 11 }}>
      <View style={{ flexDirection: 'row', gap: 11, alignItems: 'flex-start' }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <MapPin size={17} color={P.warningText} strokeWidth={2.2} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T w="bold" size={13.5} color="#9A3412">
            Set your store’s location
          </T>
          <T size={12} color={P.warningText} lh={17.5}>
            Orders go to the nearest pharmacy that has the medicines. Without your location on the map, nearby customers
            may not reach you. Do this from inside your shop.
          </T>
        </View>
      </View>
      <PharmacyButton
        title={busy ? 'Getting your location…' : 'Use my current location'}
        variant="secondary"
        disabled={busy}
        onPress={save}
        style={{ minHeight: 42 }}
      />
    </View>
  );
}

export function VendorOrdersScreen() {
  const nav = useNavigation<any>();
  useAppConfig();
  const empty = emptyScreen('partner.vendor.empty', 'orders');
  const now = useNow();
  const { vendorProfile, isStoreOpen, orders, catalogue, ledger, hydrated, dispatch } = usePartnerStore();
  const unread = useUnreadCount();
  const summary = earningsSummary(ledger.vendor, now);
  const lowStock = catalogue.filter(isLowStock);
  const outOfStock = catalogue.filter((m) => !m.inStock || m.stock === 0);
  const todayStart = new Date(now).setHours(0, 0, 0, 0);

  const counts = TABS.map((t) =>
    orders.filter((o) => t.match.includes(o.status) && (t.key !== 'done' || (o.completedAt ?? o.placedAt) >= todayStart)).length,
  );
  const [tab, setTab] = useState<Tab>(() => TABS[Math.max(0, counts.findIndex((c, i) => c > 0 && i < 3))].key);
  const active = TABS.find((t) => t.key === tab)!;
  const list = orders
    .filter((o) => active.match.includes(o.status) && (tab !== 'done' || (o.completedAt ?? o.placedAt) >= todayStart))
    .sort((a, b) => (tab === 'done' ? (b.completedAt ?? 0) - (a.completedAt ?? 0) : a.placedAt - b.placedAt));

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyHeader
        storeName={vendorProfile.storeName}
        statusLine={isStoreOpen ? `Open · ${vendorProfile.area} · till ${vendorProfile.closesAt}` : 'Closed · not receiving orders'}
        isOpen={isStoreOpen}
        onToggleOpen={(open) => dispatch({ type: 'SET_OPEN', open, now: Date.now() })}
        unread={unread}
        onOpenNotifications={() => nav.navigate('Notifications')}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 14 }}>
        <StoreLocationBanner />

        {!isStoreOpen ? (
          <View
            style={{
              backgroundColor: P.card,
              borderWidth: 1,
              borderColor: P.border,
              borderRadius: P.radiusInner,
              padding: 13,
              flexDirection: 'row',
              gap: 11,
              alignItems: 'center',
            }}>
            <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: P.surfaceSoft, alignItems: 'center', justifyContent: 'center' }}>
              <AlertTriangle size={17} color={P.textSecondary} strokeWidth={2.2} />
            </View>
            <T size={12.5} color={P.textBody} style={{ flex: 1 }} lh={18}>
              Your store is closed. Customers can’t order from you until you switch it on.
            </T>
          </View>
        ) : null}

        {/* Business statistics */}
        <PharmFadeIn>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <SalesStatCard label="Sales today" value={rupees(summary.todayGross)} tone="mint" icon={<IndianRupee size={17} color={P.teal} strokeWidth={2.2} />} />
            <SalesStatCard label="Orders today" value={String(summary.todayJobs)} tone="blue" icon={<ShoppingBag size={17} color={P.blue} strokeWidth={2.2} />} />
            <SalesStatCard label="In progress" value={String(counts[0] + counts[1] + counts[2])} tone="warning" icon={<Clock size={17} color={P.warning} strokeWidth={2.2} />} />
          </View>
        </PharmFadeIn>

        <BannerCarousel login="vendor" />

        {lowStock.length || outOfStock.length ? (
          <PharmFadeIn delay={0.05}>
            <InventoryAlertCard
              lowCount={lowStock.length}
              outCount={outOfStock.length}
              names={[...lowStock, ...outOfStock].slice(0, 3).map((m) => m.name)}
              onPress={() => nav.navigate('VendorCatalogue', { filter: 'low' })}
            />
          </PharmFadeIn>
        ) : null}

        <View style={{ gap: 12 }}>
          <SectionHeading title="Orders" action="History" onAction={() => nav.navigate('OrderHistory')} />
          <OrderStatusTabs
            tabs={TABS.map((t, i) => ({ key: t.key, label: t.label, count: counts[i] }))}
            active={tab}
            onChange={(k) => setTab(k as Tab)}
          />

          {!hydrated ? (
            <View style={{ gap: 10 }}>
              <LoadingSkeleton height={88} radius={P.radiusCard} />
              <LoadingSkeleton height={88} radius={P.radiusCard} />
            </View>
          ) : list.length ? (
            <View style={{ gap: 12 }}>
              {list.map((o, i) => (
                <PharmFadeIn key={o.id} delay={Math.min(i, 6) * 0.04}>
                  <OrderCard order={o} now={now} onPress={() => nav.navigate('OrderDetail', { id: o.id })} />
                </PharmFadeIn>
              ))}
            </View>
          ) : (
            <PharmacyEmptyState
              image={tab === 'new' && isStoreOpen ? empty.image : undefined}
              illustration={<MedicalBagIllustration size={96} />}
              title={tab === 'new' ? (isStoreOpen ? empty.title : 'Store is closed') : 'Nothing here'}
              text={
                tab === 'new'
                  ? isStoreOpen
                    ? empty.text
                    : 'Switch the store on to start receiving orders.'
                  : 'Orders move here as you work on them.'
              }
              secondaryAction="Order history"
              onSecondaryAction={() => nav.navigate('OrderHistory')}
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

/* --------------------------------------------------------- New order alert */

export function OrderAlertScreen() {
  useKeepAwake();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const now = useNow(500);
  const { orders, settings, dispatch } = usePartnerStore();
  const order = orders.find((o) => o.id === route.params?.id);
  const live = order?.status === 'new';

  useEffect(() => {
    if (!live || !settings.alertVibration) return;
    Vibration.vibrate([0, 500, 300, 500, 1500], true);
    return () => Vibration.cancel();
  }, [live, settings.alertVibration]);

  const close = () => {
    if (order) dispatch({ type: 'MARK_SEEN', id: order.id });
    nav.goBack();
  };

  if (!order || !live) {
    return (
      <View style={{ flex: 1, backgroundColor: P.navy, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T w="extrabold" size={20} color="#FFFFFF" center>
          This order is no longer available
        </T>
        <PharmacyButton title="Back to orders" onPress={() => nav.goBack()} style={{ marginTop: 20, alignSelf: 'stretch' }} />
      </View>
    );
  }

  const total = Math.round((order.acceptBy - order.placedAt) / 1000);
  const left = Math.max(0, Math.ceil((order.acceptBy - now) / 1000));
  // Under ten seconds the ring and the timer turn red: the order is about to pass on.
  const expiring = left <= 10;

  return (
    <View style={{ flex: 1, backgroundColor: P.navy, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}>
      <StatusBar barStyle="light-content" />
      <View style={{ alignItems: 'center', paddingHorizontal: 20 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: expiring ? 'rgba(239,68,68,0.18)' : 'rgba(0,159,135,0.18)',
            borderWidth: 1,
            borderColor: expiring ? 'rgba(239,68,68,0.45)' : 'rgba(0,159,135,0.5)',
            borderRadius: P.radiusPill,
            paddingVertical: 6,
            paddingHorizontal: 12,
          }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: expiring ? '#FCA5A5' : '#5EEAD4' }} />
          <T w="bold" size={11} color={expiring ? '#FECACA' : '#99F6E4'}>
            {order.prescription ? 'NEW PRESCRIPTION ORDER' : 'NEW ORDER'}
          </T>
        </View>

        <T w="extrabold" size={30} color="#FFFFFF" style={{ marginTop: 14 }}>
          {order.items.length ? rupees(orderTotal(order)) : 'Quote needed'}
        </T>
        <T size={13} color="#94A3B8" style={{ marginTop: 4 }}>
          {order.code} · {order.payment}
        </T>
        <View style={{ marginTop: 20 }}>
          <CountdownRing seconds={left} maxSeconds={total} size={120} />
        </View>
        {expiring ? (
          <T w="bold" size={12.5} color="#FCA5A5" style={{ marginTop: 10 }}>
            About to pass to another pharmacy
          </T>
        ) : null}
      </View>

      <View
        style={{
          margin: 20,
          backgroundColor: '#1E293B',
          borderRadius: P.radiusCard,
          borderWidth: 1,
          borderColor: '#334155',
          padding: 16,
          gap: 11,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <MapPin size={16} color="#94A3B8" />
          <T size={13.5} color="#E2E8F0" w="semibold" style={{ flex: 1 }}>
            {order.customerArea} · {order.distanceKm} km away
          </T>
        </View>
        {order.items.length ? (
          order.items.map((i) => (
            <View key={i.medId} style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
              <View style={{ minWidth: 28, height: 22, borderRadius: 7, backgroundColor: '#334155', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                <T w="bold" size={11.5} color="#99F6E4">
                  {i.qty}×
                </T>
              </View>
              <T size={13.5} color="#E2E8F0" style={{ flex: 1 }} numberOfLines={1}>
                {i.name}
              </T>
              {i.rx ? (
                <T size={11} w="bold" color="#5EEAD4">
                  Rx
                </T>
              ) : null}
            </View>
          ))
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
            <FileText size={16} color="#5EEAD4" />
            <T size={13.5} color="#E2E8F0" style={{ flex: 1 }}>
              Customer uploaded a prescription. Build a quote from it.
            </T>
          </View>
        )}
      </View>

      <View style={{ flex: 1 }} />
      <View style={{ paddingHorizontal: 20, gap: 10 }}>
        <PharmacyButton
          title={order.prescription ? 'Review prescription' : 'View & accept'}
          onPress={() => {
            dispatch({ type: 'MARK_SEEN', id: order.id });
            nav.replace(order.prescription ? 'RxQuote' : 'OrderDetail', { id: order.id });
          }}
        />
        <PharmacyButton
          title="Later"
          onPress={close}
          style={{ backgroundColor: 'transparent', borderColor: '#334155' }}
          variant="ghost"
        />
      </View>
    </View>
  );
}

/* -------------------------------------------------------------- Order detail */

/** Where this order stands on the pharmacy's own pipeline. */
function timelineFor(order: VendorOrder, now: number) {
  const steps = [
    { title: 'Order placed', note: formatDayTime(order.placedAt, now) },
    {
      title: order.prescription && order.status === 'quote_sent' ? 'Quote sent' : 'Accepted by you',
      note: order.quoteSentAt ? `Quote sent ${formatTime(order.quoteSentAt)}` : undefined,
    },
    { title: 'Packing', note: order.status === 'packing' ? 'In progress at your counter' : undefined },
    { title: 'Ready for pickup', note: order.readyAt ? formatTime(order.readyAt) : undefined },
    { title: 'Delivered', note: order.completedAt ? formatTime(order.completedAt) : undefined },
  ];
  const current =
    order.status === 'new'
      ? 1
      : order.status === 'quote_sent'
        ? 1
        : order.status === 'packing'
          ? 2
          : order.status === 'ready'
            ? 3
            : order.status === 'completed'
              ? 5
              : 1;
  return { steps, current };
}

export function OrderDetailScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const now = useNow();
  const { orders, commissionPercent, dispatch, run } = usePartnerStore();
  const order = orders.find((o) => o.id === route.params?.id);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!order) return null;

  const accepted = !['new', 'rejected'].includes(order.status);
  const total = orderTotal(order);
  const commission = order.serverCommission ?? 0;
  const commissionPct = order.serverCommissionPercent ?? commissionPercent ?? 0;
  const call = (name: string, label: string, service: 'medicine_order' | 'medicine_pickup') =>
    nav.navigate('MaskedCall', { name, label, call: { service, bookingId: order.id } });
  const { steps, current } = timelineFor(order, now);

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar
        title={order.code}
        subtitle={`Placed ${formatDayTime(order.placedAt, now)}`}
        onBack={() => nav.goBack()}
        right={
          <View style={{ paddingRight: 6 }}>
            <OrderStatusBadge
              status={order.status}
              label={order.status === 'rejected' && order.rejectReason === 'Not accepted in time' ? 'Missed' : undefined}
            />
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        {order.status === 'new' ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 11,
              backgroundColor: P.errorSoft,
              borderWidth: 1,
              borderColor: '#FECACA',
              borderRadius: P.radiusInner,
              padding: 13,
            }}>
            <Timer size={18} color={P.errorText} strokeWidth={2.2} />
            <T w="bold" size={13} color={P.errorText} style={{ flex: 1 }} lh={18}>
              Accept within {mmss(order.acceptBy - now)} or the order goes to another pharmacy.
            </T>
          </View>
        ) : null}

        {order.status === 'rejected' ? (
          <View style={{ backgroundColor: P.surfaceSoft, borderRadius: P.radiusInner, padding: 13 }}>
            <T w="bold" size={13} color={P.textBody}>
              {order.rejectReason === 'Not accepted in time' ? 'Missed: not accepted in time' : `Rejected: ${order.rejectReason}`}
            </T>
          </View>
        ) : null}

        {/* Customer */}
        <PharmacyCard style={{ padding: 15 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: P.mint, alignItems: 'center', justifyContent: 'center' }}>
              <User size={19} color={P.teal} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={15} color={P.text}>
                {order.customerName}
              </T>
              <T size={12.5} color={P.textSecondary} style={{ marginTop: 2 }} lh={18}>
                {accepted ? order.address : `${order.customerArea} · full address after you accept`}
              </T>
            </View>
            {accepted && order.status !== 'completed' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Call customer"
                onPress={() => call(order.customerName, 'Customer', 'medicine_order')}
                style={({ pressed }: { pressed: boolean }) => ({
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  backgroundColor: P.mint,
                  borderWidth: 1,
                  borderColor: P.mintBorder,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.8 : 1,
                })}>
                <Phone size={18} color={P.teal} strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <SoftBadge label={`${order.distanceKm} km away`} />
            <SoftBadge
              label={order.payment}
              bg={order.payment === 'Paid online' ? P.successSoft : P.warningSoft}
              fg={order.payment === 'Paid online' ? P.successText : P.warningText}
            />
          </View>
        </PharmacyCard>

        {order.prescription ? (
          <View style={{ gap: 9 }}>
            <SectionHeading title="Prescription" />
            <RxPaper rx={order.prescription} patient={order.customerName} compact />
          </View>
        ) : null}

        {order.items.length ? (
          <PharmacyCard style={{ padding: 15 }}>
            <SectionHeading title={`Items (${order.items.length})`} />
            <View style={{ marginTop: 6 }}>
              {order.items.map((i) => (
                <View
                  key={i.medId}
                  style={{ flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: P.borderSoft, gap: 11, alignItems: 'center' }}>
                  <View style={{ minWidth: 30, height: 26, borderRadius: 9, backgroundColor: P.mint, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                    <T w="extrabold" size={12} color={P.teal}>
                      {i.qty}×
                    </T>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T
                      w="semibold"
                      size={13.5}
                      color={i.unavailable ? P.textFaint : P.text}
                      style={i.unavailable ? { textDecorationLine: 'line-through' } : undefined}>
                      {i.name}
                      {i.rx ? (
                        <T size={11} w="bold" color={P.teal}>
                          {'  '}Rx
                        </T>
                      ) : null}
                    </T>
                    <T size={11.5} color={P.textSecondary}>
                      {i.unavailable ? (i.substitute ? `Substitute suggested: ${i.substitute}` : 'Not available, removed') : i.pack}
                    </T>
                  </View>
                  <T w="bold" size={13.5} color={i.unavailable ? P.textFaint : P.text}>
                    {rupees(i.qty * i.price)}
                  </T>
                </View>
              ))}
            </View>
            <View style={{ marginTop: 6 }}>
              <MoneyRow label="Delivery" value={order.deliveryFee ? rupees(order.deliveryFee) : 'Free'} />
              <MoneyRow label="Order total" value={rupees(total)} bold />
              {order.status === 'completed' ? (
                <>
                  <MoneyRow label={`Lifeline commission (${commissionPct}% of medicines)`} value={`− ${rupees(commission)}`} />
                  {order.rider ? <MoneyRow label="Delivery fee (to the Lifeline rider)" value={`− ${rupees(order.deliveryFee)}`} /> : null}
                  <View style={{ marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: P.borderSoft }}>
                    <MoneyRow label="You earn" value={rupees(vendorEarning(order))} bold tone={P.teal} />
                  </View>
                </>
              ) : null}
            </View>
          </PharmacyCard>
        ) : null}

        {/* Status timeline */}
        {order.status !== 'rejected' ? (
          <PharmacyCard style={{ padding: 15 }}>
            <SectionHeading title="Order status" />
            <View style={{ marginTop: 12 }}>
              <OrderTimeline steps={steps} current={current} />
            </View>
          </PharmacyCard>
        ) : null}

        {order.status === 'ready' || order.status === 'completed' ? (
          <PharmacyCard style={{ padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: P.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Bike size={20} color={P.blue} strokeWidth={2} />
            </View>
            {order.rider ? (
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="bold" size={14} color={P.text}>
                  {order.rider.name}
                </T>
                <T size={12} color={P.textSecondary} lh={17}>
                  {order.status === 'completed'
                    ? `Delivered at ${formatTime(order.completedAt ?? now)}`
                    : order.riderHasIt
                      ? `Picked up · on the way to the customer${order.rider.vehicle ? ` · ${order.rider.vehicle}` : ''}`
                      : `Lifeline rider coming to collect${order.rider.vehicle ? ` · ${order.rider.vehicle}` : ''}`}
                </T>
              </View>
            ) : (
              <T size={13} color={P.textBody} style={{ flex: 1 }} lh={18}>
                {order.status === 'completed'
                  ? `Delivered at ${formatTime(order.completedAt ?? now)}`
                  : 'Deliver with your own staff. Ask the customer for their delivery code.'}
              </T>
            )}
            {order.rider && order.status === 'ready' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Call rider"
                onPress={() => call(order.rider!.name, 'Lifeline rider', 'medicine_pickup')}
                style={({ pressed }: { pressed: boolean }) => ({
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  backgroundColor: P.mint,
                  borderWidth: 1,
                  borderColor: P.mintBorder,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.8 : 1,
                })}>
                <Phone size={18} color={P.teal} strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </PharmacyCard>
        ) : null}
      </ScrollView>

      {order.status === 'new' ? (
        <PharmacyBottomBar>
          <PharmacyButton title="Reject" variant="danger" onPress={() => setRejecting(true)} style={{ flex: 1 }} />
          {order.prescription ? (
            <PharmacyButton title="Build quote" onPress={() => nav.navigate('RxQuote', { id: order.id })} style={{ flex: 2 }} />
          ) : (
            <PharmacyButton
              title={busy ? 'Accepting…' : 'Accept order'}
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await run({ type: 'ACCEPT_ORDER', id: order.id });
                  nav.replace('Packing', { id: order.id });
                } catch (e) {
                  Alert.alert('Couldn’t accept', errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
              style={{ flex: 2 }}
            />
          )}
        </PharmacyBottomBar>
      ) : null}

      {order.status === 'quote_sent' ? (
        <PharmacyBottomBar>
          <ActivityIndicator color={P.teal} />
          <T size={13} color={P.textBody} style={{ flex: 1 }} lh={18}>
            Quote of {rupees(total)} sent. Waiting for {order.customerName.split(' ')[0]} to approve it.
          </T>
        </PharmacyBottomBar>
      ) : null}

      {order.status === 'packing' ? (
        <PharmacyBottomBar>
          <PharmacyButton
            title="Open packing checklist"
            icon={<ClipboardList size={18} color="#FFFFFF" strokeWidth={2.2} />}
            onPress={() => nav.navigate('Packing', { id: order.id })}
            style={{ flex: 1 }}
          />
        </PharmacyBottomBar>
      ) : null}

      {order.status === 'ready' && order.rider ? (
        <PharmacyBottomBar>
          <T size={13} color={P.textBody} style={{ flex: 1 }} lh={18}>
            {order.riderHasIt
              ? `${order.rider.name} has the order and is delivering it.`
              : `Hand order ${order.code} to ${order.rider.name}. The customer gives them the delivery code.`}
          </T>
        </PharmacyBottomBar>
      ) : order.status === 'ready' ? (
        <PharmacyBottomBar>
          <PharmacyButton title="Mark delivered" onPress={() => nav.navigate('Handover', { id: order.id })} style={{ flex: 1 }} />
        </PharmacyBottomBar>
      ) : null}

      <ReasonSheet
        visible={rejecting}
        onClose={() => setRejecting(false)}
        title="Why are you rejecting?"
        reasons={REJECT_REASONS.vendor}
        confirmLabel="Reject order"
        onConfirm={(reason) => {
          dispatch({ type: 'REJECT_ORDER', id: order.id, reason, now: Date.now() });
          setRejecting(false);
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------------- Order history */

export function OrderHistoryScreen() {
  const noOrders = emptyScreen('partner.vendor.empty', 'history');
  const nav = useNavigation<any>();
  const now = useNow(30000);
  const { orders } = usePartnerStore();
  const [filter, setFilter] = useState<'all' | 'completed' | 'rejected'>('all');
  const [q, setQ] = useState('');
  const list = useMemo(
    () =>
      orders
        .filter((o) => (filter === 'all' ? o.status === 'completed' || o.status === 'rejected' : o.status === filter))
        .filter((o) => !q || `${o.code} ${o.customerName}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => (b.completedAt ?? b.placedAt) - (a.completedAt ?? a.placedAt)),
    [orders, filter, q],
  );
  const delivered = orders.filter((o) => o.status === 'completed');
  const earned = delivered.reduce((s, o) => s + vendorEarning(o), 0);

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar title="Order history" subtitle={`${delivered.length} delivered · ${rupees(earned)} earned`} onBack={() => nav.goBack()} />
      <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 12 }}>
        <PharmacySearch value={q} onChangeText={setQ} placeholder="Search order ID or customer" />
        <OrderStatusTabs
          layoutId="pharmacy-history-tab"
          tabs={[
            { key: 'all', label: 'All' },
            { key: 'completed', label: 'Delivered' },
            { key: 'rejected', label: 'Rejected' },
          ]}
          active={filter}
          onChange={(k) => setFilter(k as 'all' | 'completed' | 'rejected')}
        />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        {list.length ? (
          list.map((o, i) => (
            <PharmFadeIn key={o.id} delay={Math.min(i, 6) * 0.04}>
              <OrderCard order={o} now={now} onPress={() => nav.navigate('OrderDetail', { id: o.id })} />
            </PharmFadeIn>
          ))
        ) : (
          <PharmacyEmptyState
            illustration={<History size={40} color={P.teal} strokeWidth={1.6} />}
            image={noOrders.image}
            title={noOrders.title}
            text={noOrders.text}
          />
        )}
      </ScrollView>
    </View>
  );
}
