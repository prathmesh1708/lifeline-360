/**
 * Lifeline Medical Partner — pharmacy UI kit (web only).
 *
 * Presentation components for the vendor (pharmacy) side of the Partner app.
 * Every one of these is pure presentation: the data, actions and navigation all
 * stay in the screens and the existing PartnerStore / partner API.
 *
 * Tokens come from ../theme/pharmacyTheme; the caretaker tabs and the native
 * app are untouched by anything in this file.
 */
import React, { useId, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  ChevronRight,
  Clock,
  Search,
  ShieldCheck,
  Store,
} from 'lucide-react-native';
import { T, rupees } from '../ui';
import EmptyPicture from './EmptyPicture';
import { ORDER_TONES, P, STOCK_TONES, type StockTone } from '../theme/pharmacyTheme';

/* ------------------------------------------------------------------ Motion */

/** Card fade-in. Honours reduced motion through the app-wide MotionConfig. */
export function PharmFadeIn({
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

/* ----------------------------------------------------------- Illustrations */

/** Medical shopping bag: the "waiting for orders" empty state. */
export function MedicalBagIllustration({ size = 96 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96" accessibilityLabel="Waiting for pharmacy orders">
      <Defs>
        <LinearGradient id={`pbg-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#DDF8F0" />
          <Stop offset="1" stopColor="#E9F1FF" />
        </LinearGradient>
        <LinearGradient id={`pbag-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#F2FBF8" />
        </LinearGradient>
      </Defs>
      <Circle cx="48" cy="48" r="44" fill={`url(#pbg-${uid})`} />
      <Path d="M20 24h6M23 21v6" stroke="#009F87" strokeWidth="2.2" strokeLinecap="round" opacity="0.4" />
      <Path d="M72 70h6M75 67v6" stroke="#2455D6" strokeWidth="2.2" strokeLinecap="round" opacity="0.32" />
      {/* Bag handles */}
      <Path d="M38 38v-5a10 10 0 0 1 20 0v5" stroke="#009F87" strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* Bag body */}
      <Path
        d="M26 38h44l-3.5 30a7 7 0 0 1-7 6.2H36.5a7 7 0 0 1-7-6.2L26 38Z"
        fill={`url(#pbag-${uid})`}
        stroke="#009F87"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* Medical cross */}
      <Path d="M48 48v16M40 56h16" stroke="#16B981" strokeWidth="3.4" strokeLinecap="round" />
      {/* Capsule resting against the bag */}
      <Rect x="62" y="56" width="18" height="9" rx="4.5" transform="rotate(-24 62 56)" fill="#FFFFFF" stroke="#2455D6" strokeWidth="1.8" />
    </Svg>
  );
}

/** Pharmacy storefront: profile header and sign-posting. */
export function PharmacyStoreIllustration({ size = 72 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 88 88" accessibilityLabel="Pharmacy">
      <Circle cx="44" cy="44" r="40" fill="#ECFCF6" />
      <Circle cx="44" cy="44" r="29" fill="#DDF8F0" opacity="0.7" />
      <Path d="M24 38h40v28a4 4 0 0 1-4 4H28a4 4 0 0 1-4-4V38Z" fill="#FFFFFF" stroke="#009F87" strokeWidth="2.2" strokeLinejoin="round" />
      <Path d="M22 38l5-12h34l5 12" fill="#DDF8F0" stroke="#009F87" strokeWidth="2.2" strokeLinejoin="round" />
      <Path d="M44 44v12M38 50h12" stroke="#16B981" strokeWidth="3" strokeLinecap="round" />
      <Rect x="36" y="60" width="16" height="10" rx="2" fill="#DDF8F0" stroke="#009F87" strokeWidth="1.6" />
    </Svg>
  );
}

/** Empty inventory / nothing-found illustration. */
export function InventoryEmptyIllustration({ size = 76 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 88 88" accessibilityLabel="No medicines found">
      <Circle cx="44" cy="44" r="40" fill="#ECFCF6" />
      <Rect x="22" y="30" width="44" height="32" rx="8" fill="#FFFFFF" stroke="#009F87" strokeWidth="2.2" />
      <Path d="M22 40h44" stroke="#AEEBD9" strokeWidth="2" />
      <Rect x="31" y="46" width="12" height="9" rx="4.5" fill="#DDF8F0" stroke="#009F87" strokeWidth="1.6" />
      <Rect x="47" y="46" width="12" height="9" rx="4.5" fill="#EEF3FF" stroke="#2455D6" strokeWidth="1.6" />
      <Path d="M37 30l2-5h10l2 5" stroke="#009F87" strokeWidth="2.2" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/* ---------------------------------------------------------- Pharmacy header */

/**
 * Dashboard header: pharmacy mark, name, live status line, open/closed toggle
 * and the notification bell with its unread count.
 */
export function PharmacyHeader({
  storeName,
  statusLine,
  isOpen,
  onToggleOpen,
  unread = 0,
  onOpenNotifications,
}: {
  storeName: string;
  statusLine: string;
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  unread?: number;
  onOpenNotifications?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: P.bg, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 16,
            backgroundColor: isOpen ? P.mint : P.surfaceSoft,
            borderWidth: 1,
            borderColor: isOpen ? P.mintBorder : P.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Store size={22} color={isOpen ? P.teal : P.textSecondary} strokeWidth={2} />
        </View>

        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="extrabold" size={18} color={P.text} numberOfLines={1}>
            {storeName}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isOpen ? P.success : P.textFaint }} />
            <T w="semibold" size={11.5} color={P.textSecondary} numberOfLines={1}>
              {statusLine}
            </T>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
          onPress={onOpenNotifications}
          style={({ pressed }: { pressed: boolean }) => ({
            width: 44,
            height: 44,
            borderRadius: 15,
            backgroundColor: P.card,
            borderWidth: 1,
            borderColor: unread > 0 ? P.mintBorder : P.border,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: P.shadowCard,
            opacity: pressed ? 0.78 : 1,
          })}>
          <Bell size={20} color={unread > 0 ? P.teal : P.navy} strokeWidth={2} />
          {unread > 0 ? (
            <View
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                minWidth: 17,
                height: 17,
                paddingHorizontal: 4,
                borderRadius: 9,
                backgroundColor: P.error,
                borderWidth: 1.5,
                borderColor: P.card,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <T w="bold" size={9.5} color="#FFFFFF">
                {unread > 9 ? '9+' : unread}
              </T>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View
        style={{
          marginTop: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: P.card,
          borderWidth: 1,
          borderColor: isOpen ? P.mintBorder : P.border,
          borderRadius: P.radiusInner,
          paddingVertical: 10,
          paddingHorizontal: 14,
          boxShadow: P.shadowCard,
        }}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={13.5} color={isOpen ? P.teal : P.textSecondary}>
            {isOpen ? 'Accepting orders' : 'Not accepting orders'}
          </T>
          <T size={11.5} color={P.textSecondary} style={{ marginTop: 1 }}>
            {isOpen ? 'Customers nearby can order from you now' : 'Switch on to appear to customers nearby'}
          </T>
        </View>
        <Switch
          accessibilityLabel="Store open"
          value={isOpen}
          onValueChange={onToggleOpen}
          trackColor={{ true: P.teal, false: '#CBD5E1' }}
          thumbColor="#FFFFFF"
        />
      </View>
    </View>
  );
}

/* --------------------------------------------------------- Simple top bars */

/** Premium sub-screen header: back arrow, title, optional subtitle and right slot. */
export function PharmacyAppBar({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: P.card,
        paddingTop: insets.top + 8,
        paddingBottom: 12,
        paddingHorizontal: 12,
        borderBottomWidth: 1,
        borderBottomColor: P.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={({ pressed }: { pressed: boolean }) => ({
            width: 40,
            height: 40,
            borderRadius: 13,
            backgroundColor: P.surfaceSoft,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.7 : 1,
          })}>
          <ArrowLeft size={19} color={P.navy} strokeWidth={2.2} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, paddingLeft: onBack ? 2 : 6 }}>
        <T w="extrabold" size={17} color={P.text} numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T size={12} color={P.textSecondary} numberOfLines={1} style={{ marginTop: 1 }}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** Tab-screen header: large title, subtitle, right slot and the notification bell. */
export function PharmacyTabHeader({
  title,
  subtitle,
  right,
  unread = 0,
  onOpenNotifications,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  unread?: number;
  onOpenNotifications?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: P.bg, paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="extrabold" size={25} color={P.text} numberOfLines={1}>
            {title}
          </T>
          {subtitle ? (
            <T size={12.5} color={P.textSecondary} numberOfLines={1} style={{ marginTop: 3 }}>
              {subtitle}
            </T>
          ) : null}
        </View>
        {right}
        {onOpenNotifications ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            onPress={onOpenNotifications}
            style={({ pressed }: { pressed: boolean }) => ({
              width: 42,
              height: 42,
              borderRadius: 14,
              backgroundColor: P.card,
              borderWidth: 1,
              borderColor: unread > 0 ? P.mintBorder : P.border,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: P.shadowCard,
              opacity: pressed ? 0.78 : 1,
            })}>
            <Bell size={19} color={unread > 0 ? P.teal : P.navy} strokeWidth={2} />
            {unread > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: 7,
                  right: 8,
                  width: 9,
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: P.error,
                  borderWidth: 1.5,
                  borderColor: P.card,
                }}
              />
            ) : null}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/* --------------------------------------------------------------- Stat cards */

/** One business statistic: mint icon tile, label, large value, optional note. */
export function SalesStatCard({
  label,
  value,
  note,
  icon,
  tone = 'mint',
  flex = 1,
}: {
  label: string;
  value: string;
  note?: string;
  icon: React.ReactNode;
  tone?: 'mint' | 'blue' | 'warning';
  flex?: number;
}) {
  const tile =
    tone === 'blue'
      ? { bg: P.blueSoft, border: '#D7E2FE' }
      : tone === 'warning'
        ? { bg: P.warningSoft, border: '#FDE4B4' }
        : { bg: P.mint, border: P.mintBorder };
  return (
    <View
      style={{
        flex,
        minWidth: 0,
        backgroundColor: P.card,
        borderRadius: P.radiusInner,
        borderWidth: 1,
        borderColor: P.border,
        padding: 12,
        boxShadow: P.shadowCard,
      }}>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          backgroundColor: tile.bg,
          borderWidth: 1,
          borderColor: tile.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {icon}
      </View>
      <T w="semibold" size={11} color={P.textSecondary} style={{ marginTop: 10 }} numberOfLines={1}>
        {label}
      </T>
      <T w="extrabold" size={19} color={P.text} style={{ marginTop: 2 }} numberOfLines={1}>
        {value}
      </T>
      {note ? (
        <T size={10.5} color={P.textFaint} numberOfLines={1}>
          {note}
        </T>
      ) : null}
    </View>
  );
}

/** A wide metric card used on the analytics screen. */
export function RevenueSummaryCard({
  label,
  value,
  note,
  icon,
  accent = P.teal,
}: {
  label: string;
  value: string;
  note?: string;
  icon: React.ReactNode;
  accent?: string;
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        backgroundColor: P.card,
        borderRadius: P.radiusInner,
        borderWidth: 1,
        borderColor: P.border,
        padding: 13,
        boxShadow: P.shadowCard,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 9,
            backgroundColor: `${accent}14`,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {icon}
        </View>
        <T w="semibold" size={11} color={P.textSecondary} numberOfLines={1} style={{ flex: 1 }}>
          {label}
        </T>
      </View>
      <T w="extrabold" size={20} color={P.text} style={{ marginTop: 8 }} numberOfLines={1}>
        {value}
      </T>
      {note ? (
        <T size={11} color={P.textFaint} numberOfLines={1}>
          {note}
        </T>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------- Inventory alert */

/** Peach stock-alert card. Counts and names come from the real catalogue. */
export function InventoryAlertCard({
  lowCount,
  outCount,
  names,
  onPress,
}: {
  lowCount: number;
  outCount: number;
  names: string[];
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${lowCount} running low, ${outCount} out of stock. Open inventory.`}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: P.warningPeach,
        borderWidth: 1,
        borderColor: '#FED7AA',
        borderRadius: P.radiusInner,
        padding: 13,
        opacity: pressed ? 0.85 : 1,
      })}>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <AlertTriangle size={18} color="#C2410C" strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={13.5} color="#9A3412" numberOfLines={1}>
          {lowCount} running low · {outCount} out of stock
        </T>
        {names.length ? (
          <T size={11.5} color="#B45309" numberOfLines={1} style={{ marginTop: 1 }}>
            {names.join(', ')}
          </T>
        ) : null}
      </View>
      <ChevronRight size={18} color="#C2410C" />
    </Pressable>
  );
}

/* ------------------------------------------------------------ Status badges */

/** Pill for an order status, with a tone dot. */
export function OrderStatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = ORDER_TONES[status] ?? ORDER_TONES.rejected;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
        borderRadius: P.radiusPill,
        paddingVertical: 4,
        paddingHorizontal: 9,
      }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.dot }} />
      <T w="bold" size={11} color={tone.fg}>
        {label ?? tone.label}
      </T>
    </View>
  );
}

/** Pill for a stock level: green in stock, orange low, red out. */
export function StockStatusBadge({ tone, label }: { tone: StockTone; label?: string }) {
  const s = STOCK_TONES[tone];
  return (
    <View
      style={{
        backgroundColor: s.bg,
        borderWidth: 1,
        borderColor: s.border,
        borderRadius: P.radiusPill,
        paddingVertical: 3,
        paddingHorizontal: 8,
      }}>
      <T w="bold" size={10.5} color={s.fg}>
        {label ?? s.label}
      </T>
    </View>
  );
}

/** Neutral/branded chip-sized badge for Rx, pending approval and the like. */
export function SoftBadge({
  label,
  bg = P.surfaceSoft,
  fg = P.textBody,
  border,
  icon,
}: {
  label: string;
  bg?: string;
  fg?: string;
  border?: string;
  icon?: React.ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: bg,
        borderWidth: border ? 1 : 0,
        borderColor: border,
        borderRadius: P.radiusPill,
        paddingVertical: 3,
        paddingHorizontal: 8,
      }}>
      {icon}
      <T w="bold" size={10.5} color={fg}>
        {label}
      </T>
    </View>
  );
}

/* ------------------------------------------------------------ Segmented tabs */

export type StatusTab = { key: string; label: string; count?: number };

/** Horizontally scrollable segmented tabs with an animated mint selection. */
export function OrderStatusTabs({
  tabs,
  active,
  onChange,
  layoutId = 'pharmacy-status-tab',
}: {
  tabs: StatusTab[];
  active: string;
  onChange: (key: string) => void;
  layoutId?: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.count ? `${t.label}, ${t.count}` : t.label}
            onPress={() => onChange(t.key)}
            style={({ pressed }: { pressed: boolean }) => ({
              position: 'relative',
              borderRadius: P.radiusPill,
              overflow: 'hidden',
              opacity: pressed ? 0.85 : 1,
            })}>
            {on ? (
              <View
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: 999,
                  backgroundColor: P.mint,
                  borderWidth: 1,
                  borderColor: P.mintBorder,
                }}
              />
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingVertical: 9,
                paddingHorizontal: 14,
                borderRadius: P.radiusPill,
                borderWidth: on ? 0 : 1,
                borderColor: P.border,
                backgroundColor: on ? 'transparent' : P.card,
              }}>
              <T w="bold" size={12.5} color={on ? P.teal : P.textSecondary}>
                {t.label}
              </T>
              {t.count ? (
                <View
                  style={{
                    minWidth: 19,
                    height: 19,
                    paddingHorizontal: 5,
                    borderRadius: 10,
                    backgroundColor: on ? P.teal : P.surfaceSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <T w="bold" size={10.5} color={on ? '#FFFFFF' : P.textSecondary}>
                    {t.count}
                  </T>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* ------------------------------------------------------------- Search field */

export function PharmacySearch({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        height: 46,
        borderRadius: P.radiusInner,
        backgroundColor: P.card,
        borderWidth: 1,
        borderColor: P.border,
        paddingHorizontal: 13,
        boxShadow: P.shadowCard,
      }}>
      <Search size={18} color={P.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={P.textFaint}
        style={{ flex: 1, fontFamily: 'PlusJakartaSans-Medium', fontSize: 14, color: P.text }}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- Surfaces */

/** Rounded white card: the base surface for every grouped block. */
export function PharmacyCard({
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  style?: any;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const base = {
    backgroundColor: P.card,
    borderRadius: P.radiusCard,
    borderWidth: 1,
    borderColor: P.border,
    boxShadow: P.shadowCard,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => [base, { opacity: pressed ? 0.88 : 1 }, style]}>
      {children}
    </Pressable>
  );
}

/** Section heading with an optional trailing action. */
export function SectionHeading({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T w="extrabold" size={16} color={P.text} style={{ flex: 1 }}>
        {title}
      </T>
      {action ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction} hitSlop={6}>
          <T w="bold" size={12.5} color={P.teal}>
            {action}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------- Empty states */

export function PharmacyEmptyState({
  image,
  illustration,
  title,
  text,
  action,
  onAction,
  secondaryAction,
  onSecondaryAction,
}: {
  /** A picture from the admin panel; without one the illustration shows. */
  image?: string;
  illustration?: React.ReactNode;
  title: string;
  text: string;
  action?: string;
  onAction?: () => void;
  secondaryAction?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <View
      style={{
        alignItems: 'center',
        paddingVertical: 34,
        paddingHorizontal: 24,
        backgroundColor: P.card,
        borderRadius: P.radiusCard,
        borderWidth: 1,
        borderColor: P.border,
        boxShadow: P.shadowCard,
      }}>
      <EmptyPicture value={image}>{illustration ?? <MedicalBagIllustration size={92} />}</EmptyPicture>
      <T w="extrabold" size={17} color={P.text} center style={{ marginTop: 16 }}>
        {title}
      </T>
      <T size={13} color={P.textSecondary} center lh={20} style={{ marginTop: 6, maxWidth: 280 }}>
        {text}
      </T>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          onPress={onAction}
          style={({ pressed }: { pressed: boolean }) => ({
            marginTop: 18,
            backgroundColor: P.teal,
            borderRadius: P.radiusPill,
            paddingVertical: 11,
            paddingHorizontal: 22,
            boxShadow: P.shadowMint,
            opacity: pressed ? 0.88 : 1,
          })}>
          <T w="bold" size={13.5} color="#FFFFFF">
            {action}
          </T>
        </Pressable>
      ) : null}
      {secondaryAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={secondaryAction}
          onPress={onSecondaryAction}
          style={({ pressed }: { pressed: boolean }) => ({
            marginTop: 10,
            borderRadius: P.radiusPill,
            paddingVertical: 10,
            paddingHorizontal: 18,
            borderWidth: 1,
            borderColor: P.border,
            backgroundColor: P.card,
            opacity: pressed ? 0.8 : 1,
          })}>
          <T w="bold" size={13} color={P.teal}>
            {secondaryAction}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------ Skeletons */

/** Loading skeleton block with a gentle shimmer. */
export function LoadingSkeleton({
  height = 16,
  width = '100%',
  radius = 10,
  style,
}: {
  height?: number;
  width?: number | string;
  radius?: number;
  style?: any;
}) {
  return (
    <View
      aria-hidden
      style={{ width: width as any, height, borderRadius: radius, backgroundColor: P.surfaceSoft, ...(style ?? {}) }}
    />
  );
}

/** Three stacked card skeletons, used while a list is still loading. */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={{
            backgroundColor: P.card,
            borderRadius: P.radiusCard,
            borderWidth: 1,
            borderColor: P.border,
            padding: 14,
            gap: 10,
          }}>
          <LoadingSkeleton height={14} width="40%" />
          <LoadingSkeleton height={12} width="70%" />
          <LoadingSkeleton height={12} width="55%" />
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------ Profile rows */

/** Navigation card row for the profile screen. */
export function ProfileMenuItem({
  icon,
  label,
  sub,
  onPress,
  tone = 'default',
  last,
}: {
  icon: React.ReactNode;
  label: string;
  sub?: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  last?: boolean;
}) {
  const danger = tone === 'danger';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 13,
        paddingHorizontal: 14,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: P.borderSoft,
        opacity: pressed ? 0.7 : 1,
      })}>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: danger ? P.errorSoft : P.mint,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {icon}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={14} color={danger ? P.errorText : P.text} numberOfLines={1}>
          {label}
        </T>
        {sub ? (
          <T size={11.5} color={P.textSecondary} numberOfLines={1} style={{ marginTop: 1 }}>
            {sub}
          </T>
        ) : null}
      </View>
      {!danger ? <ChevronRight size={17} color={P.textFaint} /> : null}
    </Pressable>
  );
}

/** Pharmacy identity block for the profile tab. */
export function PharmacyProfileHeader({
  storeName,
  area,
  phone,
  verified,
  isOpen,
  rating,
}: {
  storeName: string;
  area: string;
  phone: string;
  verified: boolean;
  isOpen: boolean;
  rating?: number | string;
}) {
  return (
    <PharmacyCard style={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <PharmacyStoreIllustration size={66} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="extrabold" size={18} color={P.text} numberOfLines={1}>
            {storeName}
          </T>
          <T size={12.5} color={P.textSecondary} numberOfLines={1} style={{ marginTop: 2 }}>
            {area}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {verified ? (
              <SoftBadge
                label="Verified"
                bg={P.successSoft}
                fg={P.successText}
                border="#BBF7D0"
                icon={<ShieldCheck size={11} color={P.successText} strokeWidth={2.4} />}
              />
            ) : null}
            <SoftBadge
              label={isOpen ? 'Open now' : 'Closed'}
              bg={isOpen ? P.mint : P.surfaceSoft}
              fg={isOpen ? P.teal : P.textSecondary}
              border={isOpen ? P.mintBorder : P.border}
              icon={<Clock size={11} color={isOpen ? P.teal : P.textSecondary} strokeWidth={2.4} />}
            />
            {rating ? <SoftBadge label={`★ ${rating}`} bg={P.warningSoft} fg={P.warningText} border="#FDE4B4" /> : null}
          </View>
        </View>
      </View>
      <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: P.borderSoft }}>
        <T size={12} color={P.textSecondary}>
          Registered contact ·{' '}
          <T w="bold" size={12} color={P.textBody}>
            {phone}
          </T>
        </T>
      </View>
    </PharmacyCard>
  );
}

/* ------------------------------------------------------------- Order timeline */

/** Vertical status timeline for the order detail screen. */
export function OrderTimeline({ steps, current }: { steps: { title: string; note?: string }[]; current: number }) {
  return (
    <View style={{ gap: 0 }}>
      {steps.map((s, i) => {
        const done = i < current;
        const now = i === current;
        const active = done || now;
        return (
          <View key={s.title} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ alignItems: 'center', width: 22 }}>
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: done ? P.teal : now ? P.mint : P.surfaceSoft,
                  borderWidth: now ? 2 : 0,
                  borderColor: P.teal,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {done ? <Check size={12} color="#FFFFFF" strokeWidth={3} /> : null}
              </View>
              {i < steps.length - 1 ? (
                <View style={{ width: 2, flex: 1, minHeight: 20, backgroundColor: done ? P.mintBorder : P.border }} />
              ) : null}
            </View>
            <View style={{ flex: 1, paddingBottom: i < steps.length - 1 ? 16 : 0 }}>
              <T w={active ? 'bold' : 'semibold'} size={13.5} color={active ? P.text : P.textFaint}>
                {s.title}
              </T>
              {s.note ? (
                <T size={11.5} color={P.textSecondary} style={{ marginTop: 1 }}>
                  {s.note}
                </T>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ Charts */

/** Animated vertical bar chart. Values are drawn as-is; no scaling tricks. */
export function PharmacyBarChart({
  data,
  height = 150,
  accent = P.teal,
  format = (v: number) => rupees(v),
}: {
  data: { label: string; amount: number; active?: boolean }[];
  height?: number;
  accent?: string;
  format?: (v: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.amount));
  const [focus, setFocus] = useState<number | null>(null);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height }}>
        {data.map((d, i) => {
          const on = focus === i || (focus === null && d.active);
          return (
            <Pressable
              key={`${d.label}-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`${d.label}: ${format(d.amount)}`}
              onPress={() => setFocus((f) => (f === i ? null : i))}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 6 }}>
              {on ? (
                <T w="bold" size={10} color={accent} numberOfLines={1}>
                  {format(d.amount)}
                </T>
              ) : null}
              <View
                style={{
                  width: '100%',
                  minHeight: 4,
                  borderRadius: 8,
                  backgroundColor: on ? accent : `${accent}2E`,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {data.map((d, i) => (
          <T
            key={`${d.label}-label-${i}`}
            w={focus === i || (focus === null && d.active) ? 'bold' : 'medium'}
            size={10.5}
            color={focus === i || (focus === null && d.active) ? P.text : P.textFaint}
            center
            style={{ flex: 1 }}
            numberOfLines={1}>
            {d.label}
          </T>
        ))}
      </View>
    </View>
  );
}

/** Horizontal share bars: order status split, best sellers. */
export function ShareBars({
  rows,
  total,
}: {
  rows: { label: string; value: number; color: string; note?: string }[];
  total: number;
}) {
  const denom = Math.max(1, total);
  return (
    <View style={{ gap: 12 }}>
      {rows.map((r, i) => (
        <View key={r.label} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: r.color }} />
            <T w="semibold" size={12.5} color={P.textBody} style={{ flex: 1 }} numberOfLines={1}>
              {r.label}
            </T>
            <T w="bold" size={12.5} color={P.text}>
              {r.note ?? r.value}
            </T>
          </View>
          <View style={{ height: 7, borderRadius: 4, backgroundColor: P.surfaceSoft, overflow: 'hidden' }}>
            <View
              style={{ height: '100%', borderRadius: 4, backgroundColor: r.color }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------ Action button */

/** Primary / secondary / danger pharmacy action button. */
export function PharmacyButton({
  title,
  onPress,
  variant = 'primary',
  disabled,
  icon,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: any;
  accessibilityLabel?: string;
}) {
  const look =
    variant === 'secondary'
      ? { bg: P.mint, fg: P.teal, border: P.mintBorder, shadow: 'none' }
      : variant === 'danger'
        ? { bg: P.errorSoft, fg: P.errorText, border: '#FECACA', shadow: 'none' }
        : variant === 'ghost'
          ? { bg: P.card, fg: P.textBody, border: P.border, shadow: 'none' }
          : { bg: P.teal, fg: '#FFFFFF', border: P.teal, shadow: P.shadowMint };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => [
        {
          minHeight: 48,
          borderRadius: P.radiusInner,
          backgroundColor: look.bg,
          borderWidth: 1,
          borderColor: look.border,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          paddingHorizontal: 18,
          boxShadow: disabled ? 'none' : look.shadow,
          opacity: disabled ? 0.45 : pressed ? 0.88 : 1,
          transform: pressed && !disabled ? [{ scale: 0.985 }] : undefined,
        },
        style,
      ]}>
      {icon}
      <T w="bold" size={14.5} color={look.fg}>
        {title}
      </T>
    </Pressable>
  );
}

/** Sticky action bar at the bottom of a sub-screen. */
export function PharmacyBottomBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: Math.max(insets.bottom, 12),
        backgroundColor: P.card,
        borderTopWidth: 1,
        borderTopColor: P.border,
        boxShadow: '0px -6px 20px -8px rgba(23, 37, 84, 0.12)',
      }}>
      {children}
    </View>
  );
}

/** Label / value row inside a priced breakdown. */
export function MoneyRow({ label, value, bold, tone }: { label: string; value: string; bold?: boolean; tone?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <T w={bold ? 'bold' : 'medium'} size={bold ? 13.5 : 12.5} color={bold ? P.text : P.textSecondary} style={{ flex: 1 }}>
        {label}
      </T>
      <T w={bold ? 'extrabold' : 'semibold'} size={bold ? 14.5 : 13} color={tone ?? (bold ? P.text : P.textBody)}>
        {value}
      </T>
    </View>
  );
}
