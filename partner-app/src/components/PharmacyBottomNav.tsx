import React from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { BarChart3, Package, ShoppingBag, User } from 'lucide-react-native';
import { T } from '../ui';
import { P } from '../theme/pharmacyTheme';

export type PharmacyTabItem = {
  key: string;
  name: 'VendorOrders' | 'VendorCatalogue' | 'VendorEarnings' | 'VendorProfile';
  label: string;
  badge?: number;
};

const ICONS = {
  VendorOrders: ShoppingBag,
  VendorCatalogue: Package,
  VendorEarnings: BarChart3,
  VendorProfile: User,
} as const;

/** Matches the web bar's spring: quick, slightly eager, no overshoot wobble. */
const TIMING = { duration: 220, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true };

/** One tab: the mint pill fades in behind the active icon, which lifts a little. */
function Tab({
  item,
  active,
  onPress,
}: {
  item: PharmacyTabItem;
  active: boolean;
  onPress: () => void;
}) {
  const on = React.useRef(new Animated.Value(active ? 1 : 0)).current;

  React.useEffect(() => {
    const anim = Animated.timing(on, { toValue: active ? 1 : 0, ...TIMING });
    anim.start();
    return () => anim.stop();
  }, [active, on]);

  const Icon = ICONS[item.name] || ShoppingBag;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={item.badge ? `${item.label}, ${item.badge} pending` : item.label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 52,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 18,
        paddingVertical: 6,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}>
      {active ? (
        <Animated.View
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 18,
            opacity: on,
            backgroundImage: `linear-gradient(135deg, ${P.mint} 0%, ${P.mintSoft} 100%)`,
            borderWidth: 1,
            borderColor: P.mintBorder,
          }}
        />
      ) : null}

      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={{
            transform: [
              { translateY: on.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) },
              { scale: on.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) },
            ],
          }}>
          <Icon
            size={21}
            strokeWidth={active ? 2.25 : 1.8}
            color={active ? P.teal : P.textSecondary}
          />
        </Animated.View>
        {item.badge && item.badge > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: -4,
              right: -8,
              height: 16,
              minWidth: 16,
              paddingHorizontal: 4,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: P.error,
            }}>
            <T w="bold" size={10} color="#FFFFFF">
              {item.badge > 9 ? '9+' : String(item.badge)}
            </T>
          </View>
        ) : null}
      </View>

      <T
        w={active ? 'bold' : 'medium'}
        size={11}
        color={active ? P.teal : P.textSecondary}
        style={{ marginTop: 4 }}>
        {item.label}
      </T>
    </Pressable>
  );
}

/**
 * Floating pill bottom navigation for the pharmacy side of the Partner app.
 * Mint pill behind the selected tab, labels under the icons, and the device
 * safe area respected. Caretakers keep the flat partner bar.
 */
export default function PharmacyBottomNav({
  items,
  activeIndex,
  bottomInset = 0,
  onSelect,
}: {
  items: PharmacyTabItem[];
  activeIndex: number;
  bottomInset?: number;
  onSelect: (index: number) => void;
}) {
  return (
    <View
      style={{
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: Math.max(bottomInset, 12),
        backgroundColor: P.bg,
      }}>
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Pharmacy navigation"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderRadius: 24,
          borderWidth: 1,
          borderColor: P.border,
          backgroundColor: P.card,
          paddingHorizontal: 8,
          paddingVertical: 6,
          boxShadow: P.shadowRaised,
        }}>
        {items.map((item, idx) => (
          <Tab
            key={item.key}
            item={item}
            active={idx === activeIndex}
            onPress={() => onSelect(idx)}
          />
        ))}
      </View>
    </View>
  );
}
