import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  CheckCircle2,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  Store,
  Wallet,
  X,
} from 'lucide-react-native';
import T from '../../components/T';
import {
  EmptyState,
  LoadingSkeleton,
  OrderCard,
  OrderStatusBadge,
  RiderFadeIn,
  type OrderCardAction,
} from '../../components/delivery-ui';
import type { DeliveryJob } from '../../api/delivery';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { R, statusToTone } from '../../theme/deliveryTheme';
import { rupees } from '../../utils/format';

type OrderTab = 'new' | 'accepted' | 'in_progress' | 'completed';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : undefined;

const point = (p?: { lat: number; lng: number } | null) =>
  p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : null;

function openMaps(p: { lat: number; lng: number } | null | undefined, fallback: string) {
  const pts = point(p);
  const destination = pts ? `${pts.lat},${pts.lng}` : fallback;
  if (!destination) return;
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler&dir_action=navigate`,
  ).catch(() => {});
}

/**
 * Redesigned Orders Screen for Lifeline Medical Delivery riders.
 * Categories map cleanly to live DeliveryStore state: offer, assigned job, picked_up job, and completed jobs.
 */
export default function DeliveriesListScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const {
    online,
    offer,
    job,
    history,
    busy,
    sync,
    loadHistory,
    accept,
    decline,
    pickup,
  } = useDeliveryStore();

  const [tab, setTab] = useState<OrderTab>(() =>
    offer ? 'new' : job?.status === 'assigned' ? 'accepted' : job?.status === 'picked_up' ? 'in_progress' : 'completed',
  );
  const [userPickedTab, setUserPickedTab] = useState(false);
  const [loading, setLoading] = useState(history.length === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<DeliveryJob | null>(null);

  useEffect(() => {
    if (userPickedTab) return;
    if (offer) setTab('new');
    else if (job?.status === 'assigned') setTab('accepted');
    else if (job?.status === 'picked_up') setTab('in_progress');
  }, [offer, job?.status, userPickedTab]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([sync(), loadHistory()]).finally(() => {
        if (alive) setLoading(false);
      });
      return () => {
        alive = false;
      };
    }, [sync, loadHistory]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([sync(), loadHistory()]);
    setRefreshing(false);
  };

  const newItems: DeliveryJob[] = offer ? [offer] : [];
  const acceptedItems: DeliveryJob[] = job?.status === 'assigned' ? [job] : [];
  const inProgressItems: DeliveryJob[] = job?.status === 'picked_up' ? [job] : [];
  const completedItems: DeliveryJob[] = history;

  const tabs: { key: OrderTab; label: string; count: number }[] = [
    { key: 'new', label: 'New Requests', count: newItems.length },
    { key: 'accepted', label: 'Accepted', count: acceptedItems.length },
    { key: 'in_progress', label: 'In Progress', count: inProgressItems.length },
    { key: 'completed', label: 'Completed', count: completedItems.length },
  ];

  const list =
    tab === 'new'
      ? newItems
      : tab === 'accepted'
      ? acceptedItems
      : tab === 'in_progress'
      ? inProgressItems
      : completedItems;

  const actionsFor = (item: DeliveryJob): OrderCardAction[] => {
    if (item.status === 'offered') {
      return [
        {
          label: 'Accept Order',
          tone: 'primary',
          loading: busy,
          icon: <Check size={15} color="#FFFFFF" />,
          onPress: async () => {
            if (await accept()) {
              setSelected(null);
              nav.navigate('ActiveDelivery');
            }
          },
        },
        {
          label: 'Reject Order',
          tone: 'danger',
          icon: <X size={15} color={R.error} />,
          onPress: async () => {
            await decline('Not available');
            setSelected(null);
          },
        },
      ];
    }

    if (item.status === 'assigned') {
      return [
        {
          label: 'Navigate to Pharmacy',
          tone: 'soft',
          icon: <Navigation size={15} color={R.tealDark} />,
          onPress: () => openMaps(item.pickup?.location, item.pickup?.line || item.pickup?.name || ''),
        },
        {
          label: 'Mark as Picked Up',
          tone: 'primary',
          loading: busy,
          icon: <PackageCheck size={15} color="#FFFFFF" />,
          onPress: async () => {
            await pickup();
            setSelected(null);
            setUserPickedTab(false);
          },
        },
      ];
    }

    if (item.status === 'picked_up') {
      return [
        {
          label: 'Navigate to Customer',
          tone: 'soft',
          icon: <Navigation size={15} color={R.tealDark} />,
          onPress: () => openMaps(item.drop?.location, [item.drop?.line, item.drop?.area, item.drop?.city].filter(Boolean).join(', ')),
        },
        {
          label: 'Complete Delivery',
          tone: 'primary',
          icon: <CheckCircle2 size={15} color="#FFFFFF" />,
          onPress: () => {
            setSelected(null);
            nav.navigate('ActiveDelivery');
          },
        },
      ];
    }

    return [];
  };

  const emptyCopy: Record<OrderTab, { title: string; subtitle: string }> = {
    new: {
      title: online ? 'No new pharmacy requests' : 'You are currently offline',
      subtitle: online
        ? 'Packed orders from nearby pharmacies will pop up here as soon as they are ready.'
        : 'Go online from your Home dashboard to receive new pharmacy deliveries.',
    },
    accepted: {
      title: 'No orders waiting for pickup',
      subtitle: 'Accepted pharmacy orders appear here before you collect the parcel.',
    },
    in_progress: {
      title: 'No deliveries in transit',
      subtitle: 'Orders you have picked up from the pharmacy show here until delivered.',
    },
    completed: {
      title: 'No completed deliveries yet',
      subtitle: 'Your finished medicine deliveries and earnings will appear here.',
    },
  };

  return (
    <View style={{ flex: 1, backgroundColor: R.bg }}>
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + 14,
          paddingHorizontal: 16,
          paddingBottom: 14,
          backgroundColor: R.card,
          borderBottomWidth: 1,
          borderBottomColor: R.border,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T w="extrabold" size={22} color={R.text}>
              My Orders
            </T>
            <T size={12.5} color={R.textSecondary} style={{ marginTop: 2 }}>
              Manage your pharmacy deliveries.
            </T>
          </View>
          <Pressable
            onPress={onRefresh}
            accessibilityLabel="Refresh orders"
            style={({ pressed }: { pressed: boolean }) => ({
              width: 40,
              height: 40,
              borderRadius: 14,
              backgroundColor: R.bg,
              borderWidth: 1,
              borderColor: R.border,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}>
            <RefreshCw size={17} color={R.teal} />
          </Pressable>
        </View>

        {/* Segmented Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginTop: 14, paddingRight: 4 }}>
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => {
                  setUserPickedTab(true);
                  setTab(t.key);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 13,
                  paddingVertical: 8,
                  borderRadius: R.radiusPill,
                  backgroundColor: active ? R.teal : R.bg,
                  borderWidth: 1,
                  borderColor: active ? R.teal : R.border,
                }}>
                <T w="bold" size={12.5} color={active ? '#FFFFFF' : R.textBody}>
                  {t.label}
                </T>
                {t.count > 0 ? (
                  <View
                    style={{
                      minWidth: 18,
                      height: 18,
                      borderRadius: 9,
                      paddingHorizontal: 5,
                      backgroundColor: active ? 'rgba(255,255,255,0.22)' : R.mint,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <T w="bold" size={10.5} color={active ? '#FFFFFF' : R.tealDark}>
                      {t.count}
                    </T>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 12 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        {loading && list.length === 0 ? (
          <LoadingSkeleton rows={3} />
        ) : list.length === 0 ? (
          <EmptyState
            title={emptyCopy[tab].title}
            subtitle={emptyCopy[tab].subtitle}
            actionLabel={tab === 'new' && !online ? 'Go to Home' : undefined}
            onAction={tab === 'new' && !online ? () => nav.navigate('Home') : undefined}
          />
        ) : (
          list.map((item, idx) => (
            <RiderFadeIn key={item.id} delay={Math.min(0.25, idx * 0.04)}>
              <OrderCard
                job={item}
                timestamp={when(item.pickedUpAt) || (item.acceptBy ? `Respond before ${when(item.acceptBy)}` : undefined)}
                actions={actionsFor(item)}
                onPress={() => setSelected(item)}
              />
            </RiderFadeIn>
          ))
        )}
      </ScrollView>

      {/* Order Details Sheet */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(23, 37, 84, 0.48)', justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setSelected(null)} />
          {selected ? (
            <View
              style={{
                backgroundColor: R.card,
                borderTopLeftRadius: R.radiusSheet,
                borderTopRightRadius: R.radiusSheet,
                maxHeight: '85%',
                paddingBottom: Math.max(insets.bottom, 16),
                borderTopWidth: 1,
                borderColor: R.border,
              }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 18,
                  paddingVertical: 14,
                  borderBottomWidth: 1,
                  borderBottomColor: R.border,
                }}>
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T w="extrabold" size={17} color={R.text}>
                      {selected.orderCode || selected.code}
                    </T>
                    <OrderStatusBadge tone={statusToTone(selected.status)} />
                  </View>
                  <T size={12} color={R.textSecondary} style={{ marginTop: 2 }}>
                    Delivery Ref: {selected.code}
                  </T>
                </View>
                <Pressable
                  onPress={() => setSelected(null)}
                  accessibilityLabel="Close order details"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: R.surfaceSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <X size={18} color={R.text} />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
                {/* Progress Timeline */}
                <View
                  style={{
                    borderRadius: R.radiusInner,
                    backgroundColor: R.bg,
                    borderWidth: 1,
                    borderColor: R.border,
                    padding: 14,
                  }}>
                  <T w="bold" size={12.5} color={R.text} style={{ marginBottom: 10 }}>
                    Delivery Progress
                  </T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    {[
                      { label: 'Accepted', done: ['assigned', 'picked_up', 'delivered'].includes(selected.status) },
                      { label: 'Picked Up', done: ['picked_up', 'delivered'].includes(selected.status) },
                      { label: 'Delivered', done: selected.status === 'delivered' },
                    ].map((step, i) => (
                      <View key={step.label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                          <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : step.done ? R.teal : R.border }} />
                          <View
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 12,
                              backgroundColor: step.done ? R.teal : R.card,
                              borderWidth: 2,
                              borderColor: step.done ? R.teal : R.border,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}>
                            {step.done ? <Check size={13} color="#FFFFFF" /> : null}
                          </View>
                          <View style={{ flex: 1, height: 2, backgroundColor: i === 2 ? 'transparent' : step.done ? R.teal : R.border }} />
                        </View>
                        <T w={step.done ? 'bold' : 'medium'} size={11} color={step.done ? R.teal : R.textSecondary}>
                          {step.label}
                        </T>
                      </View>
                    ))}
                  </View>
                </View>

                {/* Pharmacy Pickup Info */}
                <View style={{ borderRadius: R.radiusInner, borderWidth: 1, borderColor: R.border, padding: 14, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Store size={17} color={R.teal} />
                      <T w="bold" size={13.5} color={R.text}>
                        Pharmacy Pickup
                      </T>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {selected.pickup?.phone ? (
                        <Pressable
                          onPress={() => Linking.openURL(`tel:${selected.pickup.phone}`).catch(() => {})}
                          style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: R.radiusPill, backgroundColor: R.mintSoft, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <Phone size={12} color={R.tealDark} />
                          <T w="bold" size={11.5} color={R.tealDark}>
                            Call
                          </T>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => openMaps(selected.pickup?.location, selected.pickup?.line || selected.pickup?.name || '')}
                        style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: R.radiusPill, backgroundColor: R.blueSoft, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Navigation size={12} color={R.blue} />
                        <T w="bold" size={11.5} color={R.blue}>
                          Map
                        </T>
                      </Pressable>
                    </View>
                  </View>
                  <T w="bold" size={14} color={R.text}>
                    {selected.pickup?.name || 'Partner Pharmacy'}
                  </T>
                  <T size={12.5} color={R.textBody}>
                    {[selected.pickup?.line, selected.pickup?.area].filter(Boolean).join(', ') || 'Pharmacy counter'}
                  </T>
                </View>

                {/* Customer Delivery Info */}
                <View style={{ borderRadius: R.radiusInner, borderWidth: 1, borderColor: R.border, padding: 14, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <MapPin size={17} color={R.blue} />
                      <T w="bold" size={13.5} color={R.text}>
                        Customer Delivery
                      </T>
                    </View>
                    <Pressable
                      onPress={() =>
                        openMaps(selected.drop?.location, [selected.drop?.line, selected.drop?.area, selected.drop?.city].filter(Boolean).join(', '))
                      }
                      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: R.radiusPill, backgroundColor: R.blueSoft, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Navigation size={12} color={R.blue} />
                      <T w="bold" size={11.5} color={R.blue}>
                        Map
                      </T>
                    </Pressable>
                  </View>
                  <T w="bold" size={14} color={R.text}>
                    {selected.drop?.line || selected.drop?.area || 'Customer address'}
                  </T>
                  <T size={12.5} color={R.textBody}>
                    {[selected.drop?.area, selected.drop?.city, selected.drop?.pincode].filter(Boolean).join(', ')}
                  </T>
                  <T size={11.5} color={R.textSecondary}>
                    Customer phone numbers remain masked for privacy. Ask the customer for their 4-digit delivery code on arrival.
                  </T>
                </View>

                {/* Payment & Earnings Breakdown */}
                <View style={{ borderRadius: R.radiusInner, borderWidth: 1, borderColor: R.border, padding: 14, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                    <Wallet size={17} color={R.teal} />
                    <T w="bold" size={13.5} color={R.text}>
                      Payment & Earnings
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T size={12.5} color={R.textSecondary}>
                      Customer Payment
                    </T>
                    <T w="bold" size={13} color={R.text}>
                      {selected.collectAmount > 0 ? `Collect ${rupees(selected.collectAmount)} cash` : 'Paid Online'}
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T size={12.5} color={R.textSecondary}>
                      Delivery Fee
                    </T>
                    <T w="semibold" size={13} color={R.text}>
                      {rupees(selected.deliveryFee)}
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 6, borderTopWidth: 1, borderTopColor: R.border }}>
                    <T w="bold" size={13} color={R.text}>
                      Your Net Earning
                    </T>
                    <T w="extrabold" size={15} color={R.teal}>
                      {rupees(selected.earning ?? selected.deliveryFee)}
                    </T>
                  </View>
                </View>

                {actionsFor(selected).length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                    {actionsFor(selected).map((act, idx) => {
                      const bg =
                        act.tone === 'primary'
                          ? R.teal
                          : act.tone === 'danger'
                          ? R.errorSoft
                          : R.mintSoft;
                      const fg =
                        act.tone === 'primary'
                          ? '#FFFFFF'
                          : act.tone === 'danger'
                          ? R.error
                          : R.tealDark;
                      return (
                        <Pressable
                          key={idx}
                          disabled={act.loading}
                          onPress={act.onPress}
                          style={{
                            flex: 1,
                            minWidth: 130,
                            height: 46,
                            borderRadius: 14,
                            backgroundColor: bg,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            paddingHorizontal: 14,
                          }}>
                          {act.icon}
                          <T w="bold" size={13} color={fg}>
                            {act.label}
                          </T>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
