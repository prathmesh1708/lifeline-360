import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Pressable, StyleSheet, View } from 'react-native';
import { ArrowRight, ShieldCheck } from 'lucide-react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import T from './T';
import { CityscapeIllustration } from './role-select-art';
import { content } from '../api/content';
import { pictureSource } from '../api/pictures';

/** Building blocks of the driver role-selection screen (screens/auth/DriverKindScreen). */

export const roleColors = {
  teal: '#009F87',
  navy: '#101B4C',
  mint: '#E8FBF7',
  mintSoft: '#DDF8F0',
  muted: '#687795',
  border: '#C9EBE4',
  separator: '#A5E0D4',
};

/** Fades its children in, optionally sliding them up. Runs once, on the native driver. */
export function Reveal({ delay = 0, rise = 0, children, style }: { delay?: number; rise?: number; children: React.ReactNode; style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.timing(v, { toValue: 1, duration: 480, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Mint-to-white backdrop with two soft circles. */
export function RoleBackdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="roleBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={roleColors.mint} />
            <Stop offset="0.46" stopColor="#FFFFFF" />
            <Stop offset="1" stopColor={roleColors.mint} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#roleBg)" />
        <Circle cx="100%" cy="0" r="110" fill={roleColors.mintSoft} />
        <Circle cx="0" cy="34%" r="70" fill={roleColors.mintSoft} opacity={0.7} />
      </Svg>
    </View>
  );
}

export function LifelineBrandHeader({ logoSize }: { logoSize: number }) {
  const words = content('driver.choice.name').split(' ');
  const last = words.length > 1 ? words.pop() : '';
  return (
    <Reveal style={{ alignItems: 'center' }}>
      <View style={[styles.logo, { width: logoSize, height: logoSize }]}>
        <Image source={pictureSource(content('driver.choice.logo')) ?? require('../assets/images/lifeline-logo.png')} style={{ width: logoSize - 18, height: logoSize - 18 }} resizeMode="contain" />
      </View>
      <T w="extrabold" size={29} center color={roleColors.navy} style={{ marginTop: 12 }}>
        {words.join(' ')}{' '}
        <T w="extrabold" size={29} color={roleColors.teal}>
          {last}
        </T>
      </T>
      <T w="medium" size={14} color={roleColors.muted} style={{ marginTop: 2 }}>
        {content('driver.choice.tagline')}
      </T>
    </Reveal>
  );
}

export function WelcomeDriverSection({ gap }: { gap: number }) {
  return (
    <Reveal delay={100} style={{ alignItems: 'center', paddingHorizontal: 20, paddingTop: gap, paddingBottom: gap * 0.8 }}>
      <T w="bold" size={27} center color={roleColors.navy} accessibilityRole="header">
        {content('driver.choice.title')}
      </T>
      <T size={15} center color={roleColors.muted} style={{ marginTop: 4 }}>
        {content('driver.choice.text')}
      </T>
    </Reveal>
  );
}

/** One kind of driver to choose. The whole card, arrow included, is the button. */
export function ServiceSelectionCard({
  title,
  description,
  illustration,
  minHeight,
  delay,
  busy,
  disabled,
  onPress,
}: {
  title: string;
  description: string;
  illustration: React.ReactNode;
  minHeight: number;
  delay: number;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const press = useRef(new Animated.Value(0)).current;
  const [pressed, setPressed] = useState(false);
  const to = (toValue: number) => {
    setPressed(toValue === 1);
    Animated.spring(press, { toValue, speed: 40, bounciness: 4, useNativeDriver: true }).start();
  };
  return (
    <Reveal delay={delay} rise={24}>
      <Animated.View style={{ transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] }) }] }}>
        <Pressable
          onPress={onPress}
          onPressIn={() => to(1)}
          onPressOut={() => to(0)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${description}`}
          accessibilityState={{ disabled: !!disabled, busy: !!busy }}
          style={[styles.card, { minHeight }, pressed && { borderColor: roleColors.teal }]}>
          {illustration}
          <View style={styles.cardText}>
            <T w="bold" size={16} color={roleColors.navy}>
              {title}
            </T>
            <T size={12.5} lh={19} color={roleColors.muted} style={{ marginTop: 4 }}>
              {description}
            </T>
          </View>
          <Animated.View
            style={[
              styles.arrow,
              pressed && { backgroundColor: roleColors.teal },
              { transform: [{ translateX: press.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) }] },
            ]}>
            {busy ? <ActivityIndicator size="small" color={roleColors.teal} /> : <ArrowRight size={20} strokeWidth={2.4} color={pressed ? '#FFFFFF' : roleColors.teal} />}
          </Animated.View>
        </Pressable>
      </Animated.View>
    </Reveal>
  );
}

export function TrustedHealthcareFooter({ cityHeight, safeBottom }: { cityHeight: number; safeBottom: number }) {
  return (
    <Reveal delay={350} style={{ flexGrow: 1, justifyContent: 'space-between' }}>
      <View style={styles.trust}>
        <View style={styles.trustLine} />
        <ShieldCheck size={20} strokeWidth={2.2} color={roleColors.teal} />
        <T w="semibold" size={13} color={roleColors.navy}>
          {content('driver.choice.trust')}
        </T>
        <View style={styles.trustLine} />
      </View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <CityscapeIllustration height={cityHeight} />
        {/* The ground runs on under the gesture bar. */}
        <View style={{ height: safeBottom, backgroundColor: '#A6E2D3' }} />
      </View>
    </Reveal>
  );
}

const styles = StyleSheet.create({
  logo: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    borderWidth: 1,
    borderColor: '#DDF0F0',
    backgroundColor: '#FFFFFF',
    shadowColor: '#009F87',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 5,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: roleColors.border,
    backgroundColor: '#FFFFFF',
    shadowColor: '#101B4C',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 3,
  },
  cardText: {
    flex: 1,
    marginLeft: 10,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 6,
    borderLeftWidth: 1.5,
    borderLeftColor: roleColors.separator,
  },
  arrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: roleColors.mintSoft,
  },
  trust: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  trustLine: { flex: 1, height: 1, backgroundColor: '#BFE8DE' },
});
