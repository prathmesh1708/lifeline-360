import React, { useId, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import {
  ArrowRight,
  Bell,
  CheckCheck,
  Clock,
  MapPin,
  Navigation,
  Package,
  Phone,
  Pill,
  Power,
  ShieldCheck,
  Store,
  Wallet,
  X,
} from 'lucide-react-native';
import T from './T';
import { LifelineMark, Wordmark } from './brand';
import type { DeliveryJob, RiderNotice } from '../api/delivery';
import { pictureSource } from '../api/pictures';
import { ORDER_STATUS_STYLES, R, statusToTone, type OrderBadgeTone } from '../theme/deliveryTheme';
import { rupees } from '../utils/format';

/* ---------------------------------------------------------------- FadeIn */

export function RiderFadeIn({
  delay = 0,
  children,
}: {
  delay?: number;
  children: React.ReactNode;
}) {
  const progress = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 280,
      delay,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [delay, progress]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      }}>
      {children}
    </Animated.View>
  );
}

/* -------------------------------------------------------- Illustrations */

/** Custom vector medical delivery rider holding a sealed medicine parcel. */
export function MedicalRiderIllustration({ size = 84 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" accessibilityLabel="Medical delivery rider">
      <Defs>
        <LinearGradient id={`bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#DDF8F0" />
          <Stop offset="1" stopColor="#E6F1FF" />
        </LinearGradient>
        <LinearGradient id={`suit-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#009F87" />
          <Stop offset="1" stopColor="#007E6B" />
        </LinearGradient>
      </Defs>
      <Circle cx="48" cy="48" r="44" fill={`url(#bg-${uid})`} />
      {/* Subtle cross & pulse backdrop */}
      <Path d="M18 22h6M21 19v6" stroke="#009F87" strokeWidth="2.2" strokeLinecap="round" opacity="0.35" />
      <Path d="M75 68h6M78 65v6" stroke="#2455D6" strokeWidth="2.2" strokeLinecap="round" opacity="0.3" />
      {/* Rider shoulders / jacket */}
      <Path
        d="M27 77c2-14 10-22 21-22s19 8 21 22"
        fill={`url(#suit-${uid})`}
      />
      {/* Helmet + visor */}
      <Circle cx="45" cy="34" r="13.5" fill="#172554" />
      <Path d="M35 30c3-6 14-7 19-1" stroke="#34D399" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <Rect x="44" y="29" width="13" height="7" rx="3.5" fill="#93C5FD" />
      <Circle cx="44" cy="41" r="4" fill="#FDE68A" />
      {/* Sealed medicine delivery box */}
      <Rect x="49" y="49" width="29" height="23" rx="6" fill="#FFFFFF" stroke="#009F87" strokeWidth="2" />
      <Rect x="49" y="53" width="29" height="4" fill="#DDF8F0" />
      {/* Medical cross on box */}
      <Path d="M63.5 59.5v8M59.5 63.5h8" stroke="#EF4444" strokeWidth="2.4" strokeLinecap="round" />
      {/* Rider hand supporting box */}
      <Circle cx="49" cy="61" r="4.2" fill="#FCD34D" />
    </Svg>
  );
}

/** Healthcare-themed empty state icon (medical box with gentle cross). */
export function MedicalEmptyIllustration({ size = 76 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 88 88" accessibilityLabel="No active deliveries">
      <Circle cx="44" cy="44" r="40" fill="#ECFCF6" />
      <Circle cx="44" cy="44" r="30" fill="#DDF8F0" opacity="0.65" />
      <Rect x="25" y="30" width="38" height="30" rx="8" fill="#FFFFFF" stroke="#009F87" strokeWidth="2.2" />
      <Path d="M25 39h38" stroke="#AEEBD9" strokeWidth="2" />
      <Path d="M36 30l3-6h10l3 6" stroke="#009F87" strokeWidth="2.2" strokeLinejoin="round" fill="none" />
      <Path d="M44 45v10M39 50h10" stroke="#009F87" strokeWidth="2.6" strokeLinecap="round" />
    </Svg>
  );
}

/* ---------------------------------------------------------- DriverHeader */

export function DriverHeader({
  unreadCount = 0,
  notifications = [],
  onOpenNotifications,
  onMarkAllRead,
}: {
  unreadCount?: number;
  notifications?: RiderNotice[];
  onOpenNotifications?: () => void;
  onMarkAllRead?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  const handleOpen = () => {
    setOpen(true);
    onOpenNotifications?.();
  };

  return (
    <>
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: 10,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: R.bg,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1, minWidth: 0 }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 15,
              backgroundColor: R.card,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: R.border,
              boxShadow: R.shadowCard,
            }}>
            <LifelineMark size={28} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Wordmark size={18} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: R.teal }} />
              <T w="semibold" size={11.5} color={R.textSecondary} numberOfLines={1}>
                Medical Delivery Partner
              </T>
            </View>
          </View>
        </View>

        <Pressable
          onPress={handleOpen}
          accessibilityRole="button"
          accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          style={({ pressed }: { pressed: boolean }) => ({
            width: 44,
            height: 44,
            borderRadius: 15,
            backgroundColor: R.card,
            borderWidth: 1,
            borderColor: unreadCount > 0 ? R.mintBorder : R.border,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: R.shadowCard,
            opacity: pressed ? 0.78 : 1,
          })}>
          <Bell size={20} color={unreadCount > 0 ? R.teal : R.navy} strokeWidth={2} />
          {unreadCount > 0 ? (
            <View
              style={{
                position: 'absolute',
                top: 9,
                right: 10,
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: R.error,
                borderWidth: 1.5,
                borderColor: R.card,
              }}
            />
          ) : null}
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(23, 37, 84, 0.45)',
            justifyContent: 'flex-end',
          }}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} />
          <View
            style={{
              backgroundColor: R.card,
              borderTopLeftRadius: R.radiusSheet,
              borderTopRightRadius: R.radiusSheet,
              maxHeight: '76%',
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
                <T w="bold" size={17} color={R.text}>
                  Notifications
                </T>
                <T size={12} color={R.textSecondary}>
                  {unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {unreadCount > 0 && onMarkAllRead ? (
                  <Pressable
                    onPress={onMarkAllRead}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: R.radiusPill,
                      backgroundColor: R.mintSoft,
                    }}>
                    <CheckCheck size={14} color={R.teal} />
                    <T w="bold" size={12} color={R.teal}>
                      Mark read
                    </T>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setOpen(false)}
                  accessibilityLabel="Close notifications"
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
            </View>

            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              {notifications.length === 0 ? (
                <EmptyState
                  title="No notifications yet"
                  subtitle="Pharmacy order alerts and payout updates will appear here."
                />
              ) : (
                notifications.map((n) => (
                  <View
                    key={n.id}
                    style={{
                      padding: 14,
                      borderRadius: R.radiusInner,
                      backgroundColor: n.read ? R.card : R.mintSoft,
                      borderWidth: 1,
                      borderColor: n.read ? R.border : R.mintBorder,
                    }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <T w="bold" size={14} color={R.text} style={{ flex: 1 }}>
                        {n.title}
                      </T>
                      {!n.read ? (
                        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: R.teal }} />
                      ) : null}
                    </View>
                    <T size={12.5} color={R.textBody} style={{ marginTop: 4 }} lh={18}>
                      {n.body}
                    </T>
                    <T size={11} color={R.textSecondary} style={{ marginTop: 6 }}>
                      {new Date(n.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </T>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

/* -------------------------------------------------------- WelcomeSection */

export function WelcomeSection({
  greetingText,
  driverName,
  zoneLabel,
}: {
  greetingText: string;
  driverName: string;
  zoneLabel?: string;
}) {
  return (
    <View
      style={{
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 16,
        marginBottom: 14,
        overflow: 'hidden',
        boxShadow: R.shadowCard,
      }}>
      {/* Subtle healthcare pattern in top-left/background */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(240px 140px at 95% 20%, rgba(221, 248, 240, 0.85) 0%, rgba(255, 255, 255, 0) 70%)',
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: R.radiusPill,
                backgroundColor: R.mintSoft,
                borderWidth: 1,
                borderColor: R.mintBorder,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}>
              <Pill size={11} color={R.teal} />
              <T w="bold" size={10.5} color={R.teal}>
                PHARMACY FLEET
              </T>
            </View>
          </View>
          <T size={13.5} color={R.textSecondary} w="medium">
            {greetingText},
          </T>
          <T w="extrabold" size={22} color={R.text} numberOfLines={1} style={{ marginTop: 2 }}>
            {driverName}
          </T>
          {zoneLabel ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 }}>
              <MapPin size={13} color={R.teal} />
              <T size={12} color={R.textBody} w="medium" numberOfLines={1}>
                {zoneLabel}
              </T>
            </View>
          ) : null}
        </View>
        <MedicalRiderIllustration size={82} />
      </View>
    </View>
  );
}

/* ------------------------------------------------- DriverAvailabilityCard */

export function DriverAvailabilityCard({
  isOnline,
  busy,
  lockedByOrder,
  onToggle,
}: {
  isOnline: boolean;
  busy?: boolean;
  lockedByOrder?: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      onPress={onToggle}
      disabled={busy || lockedByOrder}
      accessibilityRole="switch"
      accessibilityState={{ checked: isOnline, disabled: Boolean(busy || lockedByOrder) }}
      accessibilityLabel={isOnline ? 'Online, tap to go offline' : 'Offline, tap to go online'}
      style={({ pressed }: { pressed: boolean }) => ({
        borderRadius: R.radiusCard,
        padding: 16,
        marginBottom: 14,
        borderWidth: 1.5,
        borderColor: isOnline ? '#7ADBC1' : R.border,
        backgroundColor: isOnline ? R.mint : '#F1F5F6',
        backgroundImage: isOnline
          ? 'linear-gradient(135deg, #DDF8F0 0%, #C7F3E5 55%, #E8FBF5 100%)'
          : 'linear-gradient(135deg, #F3F5F7 0%, #EAEFF2 100%)',
        boxShadow: isOnline ? R.shadowMint : R.shadowCard,
        opacity: busy || lockedByOrder ? 0.72 : pressed ? 0.92 : 1,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 12, height: 12, alignItems: 'center', justifyContent: 'center' }}>
              {isOnline ? (
                <View
                  style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(22, 185, 129, 0.55)' }}
                />
              ) : null}
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: isOnline ? R.success : R.textSecondary,
                }}
              />
            </View>
            <T w="extrabold" size={14.5} color={isOnline ? R.tealDeep : R.text} style={{ letterSpacing: 0.4 }}>
              {isOnline ? 'ONLINE · READY FOR CALLS' : 'OFFLINE'}
            </T>
          </View>
          <T size={12.5} color={isOnline ? R.tealDark : R.textSecondary} style={{ marginTop: 6 }} lh={18}>
            {lockedByOrder
              ? 'Complete your active medicine delivery before going offline.'
              : isOnline
              ? 'You will be offered packed orders from pharmacies near you.'
              : 'You will be offered packed orders from pharmacies near you once online.'}
          </T>
        </View>

        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            backgroundColor: isOnline ? R.teal : R.card,
            borderWidth: 1,
            borderColor: isOnline ? R.tealDark : R.border,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: isOnline ? '0px 6px 14px rgba(0, 159, 135, 0.25)' : 'none',
          }}>
          {busy ? (
            <ActivityIndicator size={20} color={isOnline ? '#FFFFFF' : R.teal} />
          ) : (
            <Power size={21} color={isOnline ? '#FFFFFF' : R.textSecondary} strokeWidth={2.2} />
          )}
        </View>
      </View>
    </Pressable>
  );
}

/* ----------------------------------------------------- DeliveryStatsCard */

export function DeliveryStatsCard({
  label,
  value,
  sublabel,
  icon,
  onPress,
}: {
  label: string;
  value: string;
  sublabel?: string;
  icon: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }: { pressed: boolean }) => ({
        flex: 1,
        minWidth: 140,
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 15,
        boxShadow: R.shadowCard,
        transform: [{ scale: pressed && onPress ? 0.985 : 1 }],
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 13,
            backgroundColor: R.mint,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {icon}
        </View>
        {onPress ? (
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: R.surfaceSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <ArrowRight size={14} color={R.teal} />
          </View>
        ) : null}
      </View>
      <T w="bold" size={11} color={R.textSecondary} style={{ letterSpacing: 0.6 }}>
        {label.toUpperCase()}
      </T>
      <T
        w="extrabold"
        size={24}
        color={R.text}
        numberOfLines={1}
        style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
      {sublabel ? (
        <T size={11.5} color={R.teal} w="semibold" numberOfLines={1} style={{ marginTop: 3 }}>
          {sublabel}
        </T>
      ) : null}
    </Pressable>
  );
}

/* ----------------------------------------------------- OrderStatusBadge */

export function OrderStatusBadge({
  tone,
  labelOverride,
}: {
  tone: OrderBadgeTone;
  labelOverride?: string;
}) {
  const s = ORDER_STATUS_STYLES[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: R.radiusPill,
        backgroundColor: s.bg,
        borderWidth: 1,
        borderColor: s.border,
      }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: s.dot }} />
      <T w="bold" size={11} color={s.fg}>
        {labelOverride || s.label}
      </T>
    </View>
  );
}

/* ---------------------------------------------------- ActiveDeliveryCard */

export function ActiveDeliveryCard({
  job,
  onPress,
}: {
  job: DeliveryJob;
  onPress: () => void;
}) {
  const isPickup = job.status === 'assigned';
  const tone = statusToTone(job.status);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }: { pressed: boolean }) => ({
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1.5,
        borderColor: R.mintBorder,
        padding: 16,
        boxShadow: R.shadowMint,
        opacity: pressed ? 0.92 : 1,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: R.mint, alignItems: 'center', justifyContent: 'center' }}>
            <Package size={17} color={R.teal} />
          </View>
          <View>
            <T w="extrabold" size={14.5} color={R.text}>
              {job.orderCode || job.code}
            </T>
            <T size={11.5} color={R.textSecondary}>
              Active Medicine Delivery
            </T>
          </View>
        </View>
        <OrderStatusBadge tone={tone} />
      </View>

      <View
        style={{
          backgroundColor: R.bg,
          borderRadius: R.radiusInner,
          padding: 12,
          borderWidth: 1,
          borderColor: R.border,
          gap: 8,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Store size={15} color={R.teal} />
          <T w="semibold" size={13} color={R.text} numberOfLines={1} style={{ flex: 1 }}>
            {job.pickup?.name || 'Pharmacy pickup'}
            {job.pickup?.area ? ` · ${job.pickup.area}` : ''}
          </T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MapPin size={15} color={R.blue} />
          <T size={12.5} color={R.textBody} numberOfLines={1} style={{ flex: 1 }}>
            {[job.drop?.line, job.drop?.area, job.drop?.city].filter(Boolean).join(', ') || 'Customer delivery'}
          </T>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Wallet size={14} color={R.teal} />
          <T w="bold" size={13} color={R.teal}>
            Earn {rupees(job.earning ?? job.deliveryFee)}
          </T>
          {job.collectAmount > 0 ? (
            <T size={12} color={R.textSecondary}>
              · COD {rupees(job.collectAmount)}
            </T>
          ) : null}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            backgroundColor: R.teal,
            paddingHorizontal: 13,
            paddingVertical: 7,
            borderRadius: R.radiusPill,
          }}>
          <T w="bold" size={12} color="#FFFFFF">
            {isPickup ? 'Pick Up' : 'Deliver'}
          </T>
          <ArrowRight size={13} color="#FFFFFF" />
        </View>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------- OrderCard */

export type OrderCardAction = {
  label: string;
  tone?: 'primary' | 'soft' | 'danger' | 'blue';
  icon?: React.ReactNode;
  loading?: boolean;
  onPress: () => void;
};

export function OrderCard({
  job,
  timestamp,
  actions = [],
  onPress,
}: {
  job: DeliveryJob;
  timestamp?: string;
  actions?: OrderCardAction[];
  onPress?: () => void;
}) {
  const tone = statusToTone(job.status);

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }: { pressed: boolean }) => ({
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 16,
        boxShadow: R.shadowCard,
        opacity: pressed && onPress ? 0.94 : 1,
      })}>
      {/* Top row: Order ID + Status */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T w="extrabold" size={15.5} color={R.text}>
              {job.orderCode || job.code}
            </T>
            {job.orderCode && job.code !== job.orderCode ? (
              <T size={11.5} color={R.textSecondary}>
                ({job.code})
              </T>
            ) : null}
          </View>
          {timestamp ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }}>
              <Clock size={12} color={R.textSecondary} />
              <T size={11.5} color={R.textSecondary}>
                {timestamp}
              </T>
            </View>
          ) : null}
        </View>
        <OrderStatusBadge tone={tone} />
      </View>

      {/* Route details */}
      <View
        style={{
          backgroundColor: R.bg,
          borderRadius: R.radiusInner,
          padding: 12,
          borderWidth: 1,
          borderColor: R.border,
          gap: 10,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
          <View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: R.mint, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
            <Store size={14} color={R.teal} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={10.5} color={R.textSecondary} style={{ letterSpacing: 0.4 }}>
              PHARMACY PICKUP
            </T>
            <T w="bold" size={13.5} color={R.text} numberOfLines={1} style={{ marginTop: 1 }}>
              {job.pickup?.name || 'Partner Pharmacy'}
            </T>
            {job.pickup?.line || job.pickup?.area ? (
              <T size={12} color={R.textBody} numberOfLines={2}>
                {[job.pickup?.line, job.pickup?.area].filter(Boolean).join(', ')}
              </T>
            ) : null}
          </View>
        </View>

        <View style={{ height: 1, backgroundColor: R.border }} />

        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
          <View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: R.blueSoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
            <MapPin size={14} color={R.blue} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={10.5} color={R.textSecondary} style={{ letterSpacing: 0.4 }}>
              CUSTOMER DROP
            </T>
            <T w="bold" size={13.5} color={R.text} numberOfLines={1} style={{ marginTop: 1 }}>
              {job.drop?.line || job.drop?.area || job.drop?.city || 'Customer delivery'}
            </T>
            <T size={12} color={R.textBody} numberOfLines={1}>
              {[job.drop?.area, job.drop?.city, job.drop?.pincode].filter(Boolean).join(', ') || 'Delivery address'}
            </T>
          </View>
        </View>
      </View>

      {/* Metrics row: Fee / Earnings / Payment */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          marginTop: 12,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <View
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: R.radiusPill,
              backgroundColor: R.mintSoft,
              borderWidth: 1,
              borderColor: R.mintBorder,
            }}>
            <T w="bold" size={11.5} color={R.teal}>
              Earning {rupees(job.earning ?? job.deliveryFee)}
            </T>
          </View>
          <View
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: R.radiusPill,
              backgroundColor: R.surfaceSoft,
            }}>
            <T w="semibold" size={11.5} color={R.textBody}>
              {job.collectAmount > 0 ? `COD ${rupees(job.collectAmount)}` : 'Paid Online'}
            </T>
          </View>
          {job.distanceKm != null ? (
            <T size={11.5} color={R.textSecondary} w="medium">
              {job.distanceKm} km
            </T>
          ) : null}
        </View>
        {onPress ? (
          <T w="bold" size={12} color={R.teal}>
            Details →
          </T>
        ) : null}
      </View>

      {/* Action buttons */}
      {actions.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: R.border }}>
          {actions.map((act, idx) => {
            const bg =
              act.tone === 'primary'
                ? R.teal
                : act.tone === 'blue'
                ? R.blue
                : act.tone === 'danger'
                ? R.errorSoft
                : R.mintSoft;
            const fg =
              act.tone === 'primary' || act.tone === 'blue'
                ? '#FFFFFF'
                : act.tone === 'danger'
                ? R.error
                : R.tealDark;
            return (
              <Pressable
                key={idx}
                disabled={act.loading}
                onPress={(e) => {
                  e.stopPropagation?.();
                  act.onPress();
                }}
                style={({ pressed }: { pressed: boolean }) => ({
                  flex: 1,
                  minWidth: 120,
                  height: 40,
                  borderRadius: 13,
                  backgroundColor: bg,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  paddingHorizontal: 12,
                  opacity: act.loading ? 0.65 : pressed ? 0.85 : 1,
                })}>
                {act.loading ? <ActivityIndicator size={14} color={fg} /> : act.icon}
                <T w="bold" size={12.5} color={fg} numberOfLines={1}>
                  {act.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Pressable>
  );
}

/* ------------------------------------------------------------ EmptyState */

export function EmptyState({
  image,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  /** A picture from the admin panel; without one the drawn illustration shows. */
  image?: string;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const picture = pictureSource(image);
  return (
    <View
      style={{
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        paddingVertical: 28,
        paddingHorizontal: 20,
        alignItems: 'center',
        boxShadow: R.shadowCard,
      }}>
      {picture ? <Image source={picture} style={{ width: 190, height: 120 }} resizeMode="contain" /> : <MedicalEmptyIllustration size={74} />}
      <T w="bold" size={15.5} color={R.text} center style={{ marginTop: 12 }}>
        {title}
      </T>
      <T size={13} color={R.textSecondary} center style={{ marginTop: 4, maxWidth: 270 }} lh={19}>
        {subtitle}
      </T>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }: { pressed: boolean }) => ({
            marginTop: 14,
            paddingHorizontal: 16,
            paddingVertical: 9,
            borderRadius: R.radiusPill,
            backgroundColor: R.mint,
            borderWidth: 1,
            borderColor: R.mintBorder,
            opacity: pressed ? 0.8 : 1,
          })}>
          <T w="bold" size={12.5} color={R.tealDark}>
            {actionLabel}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------- LoadingSkeleton */

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <View
          key={i}
          style={{
            borderRadius: R.radiusCard,
            backgroundColor: R.card,
            borderWidth: 1,
            borderColor: R.border,
            padding: 16,
            gap: 10,
          }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ width: 120, height: 14, borderRadius: 7, backgroundColor: R.surfaceSoft }} />
            <View style={{ width: 70, height: 22, borderRadius: 11, backgroundColor: R.mintSoft }} />
          </View>
          <View style={{ width: '92%', height: 12, borderRadius: 6, backgroundColor: R.surfaceSoft }} />
          <View style={{ width: '68%', height: 12, borderRadius: 6, backgroundColor: R.surfaceSoft }} />
        </View>
      ))}
    </View>
  );
}

/* Re-export shared icons helper if needed by detail modals */
export { Navigation, Phone, ShieldCheck };
