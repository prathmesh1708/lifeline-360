import React from 'react';
import { Pressable, View } from 'react-native';
import { MapPinOff } from 'lucide-react-native';
import T from './T';
import { colors, radius } from '../theme';

/** Bar shown while location is off, with the button that turns it on. */
export function LocationNotice({ text, onEnable, style }: { text: string; onEnable: () => void; style?: any }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.lg, backgroundColor: '#FFF6DA' }, style]}>
      <MapPinOff size={20} color="#7A5A00" />
      <View style={{ flex: 1 }}>
        <T w="bold" size={13} color="#7A5A00">Location is off</T>
        <T size={12} color={colors.ink2}>{text}</T>
      </View>
      <Pressable onPress={onEnable} accessibilityRole="button" accessibilityLabel="Turn on location" style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.md, backgroundColor: colors.teal }}>
        <T w="bold" size={13} color={colors.white}>Turn on</T>
      </Pressable>
    </View>
  );
}
