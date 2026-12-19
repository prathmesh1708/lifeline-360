import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, CheckCircle2, Clock, Package, Store, Wallet } from 'lucide-react-native';
import T from '../../components/T';
import {
  ActiveDeliveryCard,
  DeliveryStatsCard,
  DriverAvailabilityCard,
  DriverHeader,
  EmptyState,
  OrderStatusBadge,
  RiderFadeIn,
  WelcomeSection,
} from '../../components/delivery-ui';
import { earningsApi } from '../../api/earnings';
import { useDriverStore } from '../../store/DriverStore';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { R } from '../../theme/deliveryTheme';
import { greeting, rupees } from '../../utils/format';
import BannerCarousel from '../../components/BannerCarousel';
import { useAppConfig } from '../../api/appConfig';
import { emptyScreen } from '../../api/content';

const isToday = (iso: string | null) =>
  Boolean(iso) && new Date(iso as string).toDateString() === new Date().toDateString();

/**
 * Redesigned Home Dashboard for Lifeline Driver (Medical Delivery Rider mode).
 * Connected to DeliveryStore, DriverStore, /partner/earnings, and /me/notifications.
 */
export default function DeliveryHomeScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { profile, kyc } = useDriverStore();
  useAppConfig();
  const empty = emptyScreen('driver.rider.empty', 'home');
  const {
    online,
    toggleOnline,
    offer,
    job,
    history,
    notifications,
    unreadCount,
    busy,
    sync,
    loadHistory,
    loadNotifications,
    markNotificationsRead,
  } = useDeliveryStore();

  const [refreshing, setRefreshing] = useState(false);
  const [serverTodayEarnings, setServerTodayEarnings] = useState<number | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const e = await earningsApi.get('/partner');
      setServerTodayEarnings(e.today);
      setWalletBalance(e.balance);
    } catch {
      // Fall back to today's completed jobs sum if ledger summary is offline
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      sync();
      loadHistory();
      loadNotifications();
      loadSummary();
    }, [sync, loadHistory, loadNotifications, loadSummary]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([sync(), loadHistory(), loadNotifications(), loadSummary()]);
    setRefreshing(false);
  };

  const todayJobs = history.filter((d) => isToday(d.pickedUpAt));
  const todayFromJobs = todayJobs.reduce((s, d) => s + (d.earning ?? d.deliveryFee ?? 0), 0);
  const earnedToday = serverTodayEarnings ?? todayFromJobs;
  const driverName = profile.name || kyc?.partner.displayName || 'Medical Rider';
  const zoneLabel = [kyc?.partner.area, kyc?.partner.city].filter(Boolean).join(', ');
  const recentCompleted = history.slice(0, 2);

  return (
    <View style={{ flex: 1, backgroundColor: R.bg }}>
      <DriverHeader
        unreadCount={unreadCount}
        notifications={notifications}
        onOpenNotifications={loadNotifications}
        onMarkAllRead={() => markNotificationsRead()}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: insets.bottom + 24,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <RiderFadeIn delay={0.02}>
          <WelcomeSection
            greetingText={greeting()}
            driverName={driverName}
            zoneLabel={zoneLabel || undefined}
          />
        </RiderFadeIn>

        <RiderFadeIn delay={0.06}>
          <DriverAvailabilityCard
            isOnline={online}
            busy={busy}
            lockedByOrder={job?.status === 'picked_up'}
            onToggle={toggleOnline}
          />
        </RiderFadeIn>

        {/* Statistics Cards */}
        <RiderFadeIn delay={0.1}>
          <View style={{ flexDirection: 'row', gap: 12, marginBottom: 18 }}>
            <DeliveryStatsCard
              label="Deliveries Today"
              value={String(todayJobs.length)}
              sublabel={todayJobs.length > 0 ? 'View orders' : 'Ready for orders'}
              icon={<Package size={20} color={R.teal} />}
              onPress={() => nav.navigate('Trips')}
            />
            <DeliveryStatsCard
              label="Earned Today"
              value={rupees(earnedToday)}
              sublabel={walletBalance != null ? `Balance ${rupees(walletBalance)}` : 'View earnings'}
              icon={<Wallet size={20} color={R.teal} />}
              onPress={() => nav.navigate('Earnings')}
            />
          </View>
        </RiderFadeIn>

        {/* Nearby Pharmacy Offer (if a live offer is currently assigned to this rider) */}
        {offer ? (
          <RiderFadeIn delay={0.12}>
            <View style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <T w="bold" size={14.5} color={R.text}>
                  Available Pharmacy Request
                </T>
                <OrderStatusBadge tone="new" labelOverride="New Offer" />
              </View>
              <Pressable
                onPress={() => nav.navigate('IncomingDelivery')}
                style={({ pressed }: { pressed: boolean }) => ({
                  borderRadius: R.radiusCard,
                  backgroundColor: R.blueSoft,
                  borderWidth: 1.5,
                  borderColor: '#C7D7FE',
                  padding: 15,
                  boxShadow: R.shadowCard,
                  opacity: pressed ? 0.92 : 1,
                })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                    <Store size={20} color={R.blue} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="bold" size={14} color={R.text} numberOfLines={1}>
                      {offer.pickup?.name || 'Pharmacy pickup'}
                    </T>
                    <T size={12} color={R.textBody} numberOfLines={1} style={{ marginTop: 2 }}>
                      {offer.orderCode || offer.code} → {offer.drop?.area || offer.drop?.city || 'Customer'} · Earn {rupees(offer.earning ?? offer.deliveryFee)}
                    </T>
                  </View>
                  <View style={{ backgroundColor: R.blue, paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.radiusPill, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <T w="bold" size={12} color="#FFFFFF">
                      Review
                    </T>
                    <ArrowRight size={13} color="#FFFFFF" />
                  </View>
                </View>
              </Pressable>
            </View>
          </RiderFadeIn>
        ) : null}

        {/* Current Active Delivery OR Empty State */}
        <RiderFadeIn delay={0.14}>
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <T w="bold" size={15.5} color={R.text}>
                Active Delivery
              </T>
              {job ? (
                <Pressable onPress={() => nav.navigate('Trips')}>
                  <T w="bold" size={12.5} color={R.teal}>
                    Manage →
                  </T>
                </Pressable>
              ) : null}
            </View>

            {job ? (
              <ActiveDeliveryCard job={job} onPress={() => nav.navigate('ActiveDelivery')} />
            ) : (
              <EmptyState
                image={empty.image}
                title={empty.title}
                subtitle={empty.text}
                actionLabel={online ? undefined : 'Go Online'}
                onAction={online ? undefined : toggleOnline}
              />
            )}
          </View>
        </RiderFadeIn>

        <BannerCarousel login="medicine_delivery" style={{ marginBottom: 18 }} />

        {/* Today's Delivery Progress */}
        <RiderFadeIn delay={0.18}>
          <View
            style={{
              borderRadius: R.radiusCard,
              backgroundColor: R.card,
              borderWidth: 1,
              borderColor: R.border,
              padding: 15,
              marginBottom: 18,
              boxShadow: R.shadowCard,
            }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <T w="bold" size={14} color={R.text}>
                Today's Delivery Progress
              </T>
              <T w="bold" size={12} color={R.teal}>
                {todayJobs.length} completed
              </T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: R.surfaceSoft, overflow: 'hidden' }}>
                <View
                  style={{
                    width: `${Math.min(100, Math.max(todayJobs.length > 0 ? 15 : 0, todayJobs.length * 10))}%`,
                    height: '100%',
                    borderRadius: 4,
                    backgroundImage: `linear-gradient(90deg, ${R.teal} 0%, ${R.success} 100%)`,
                  }}
                />
              </View>
              <T w="semibold" size={11.5} color={R.textSecondary}>
                {online ? 'Live' : 'Standby'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <CheckCircle2 size={13} color={R.success} />
                <T size={12} color={R.textBody}>
                  {history.length} total completed
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Clock size={13} color={R.teal} />
                <T size={12} color={R.textBody}>
                  Avg fee {todayJobs.length ? rupees(earnedToday / todayJobs.length) : rupees(0)}
                </T>
              </View>
            </View>
          </View>
        </RiderFadeIn>

        {/* Recent Completed Deliveries */}
        {recentCompleted.length > 0 ? (
          <RiderFadeIn delay={0.22}>
            <View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <T w="bold" size={15.5} color={R.text}>
                  Recent Deliveries
                </T>
                <Pressable onPress={() => nav.navigate('Trips')}>
                  <T w="bold" size={12.5} color={R.teal}>
                    See all →
                  </T>
                </Pressable>
              </View>
              <View style={{ gap: 10 }}>
                {recentCompleted.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => nav.navigate('Trips')}
                    style={({ pressed }: { pressed: boolean }) => ({
                      borderRadius: 18,
                      backgroundColor: R.card,
                      borderWidth: 1,
                      borderColor: R.border,
                      padding: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      boxShadow: R.shadowCard,
                      opacity: pressed ? 0.9 : 1,
                    })}>
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        backgroundColor: R.mintSoft,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Package size={18} color={R.teal} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T w="bold" size={13.5} color={R.text} numberOfLines={1}>
                        {item.orderCode || item.code} · {item.pickup?.name || 'Pharmacy'}
                      </T>
                      <T size={12} color={R.textSecondary} numberOfLines={1} style={{ marginTop: 2 }}>
                        To {item.drop?.area || item.drop?.city || 'Customer'}
                      </T>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <T w="extrabold" size={14} color={R.success}>
                        +{rupees(item.earning ?? item.deliveryFee)}
                      </T>
                      <T size={10.5} color={R.textSecondary} style={{ marginTop: 2 }}>
                        Delivered
                      </T>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          </RiderFadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}
