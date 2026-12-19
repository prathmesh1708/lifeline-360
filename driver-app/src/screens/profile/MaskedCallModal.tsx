import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Phone, PhoneOff, ShieldCheck, X } from 'lucide-react-native';
import T from '../../components/T';
import { Avatar } from '../../components/ui';
import { colors } from '../../theme';
import { useBookingCall } from '../../api/calls';

export default function MaskedCallModal() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { name = 'Patient Attendant', role = 'Family Contact', call: target } = route.params || {};

  const call = useBookingCall(target, name);

  return (
    <View style={[styles.container, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 30 }]}>

      {/* Security pill */}
      <View style={styles.securePill}>
        <ShieldCheck size={14} color="#7FD3C7" />
        <T w="semibold" size={12} color="#AEE3DA">
          Lifeline Secure Masked Line · Phone numbers hidden
        </T>
      </View>

      {/* Contact info */}
      <View style={{ marginTop: 40, alignItems: 'center', gap: 10 }}>
        <Avatar name={name} size={100} />
        <T w="extrabold" size={22} color={colors.white}>
          {name}
        </T>
        <T size={14} color="#AEE3DA">
          {role}
        </T>
        <T w="semibold" size={16} color={colors.white} center style={{ marginTop: 8, paddingHorizontal: 32 }} lh={23}>
          {call.status}
        </T>
      </View>

      <View style={{ flex: 1 }} />

      {/* Action buttons */}
      <View style={{ flexDirection: 'row', gap: 28, alignItems: 'center' }}>
        {call.canRetry ? (
          <CallBtn label="Call again" bg={colors.teal} onPress={call.start}>
            <Phone size={28} color={colors.white} />
          </CallBtn>
        ) : null}
        <CallBtn
          label={call.live ? 'End call' : 'Close'}
          bg={call.live ? colors.red : 'rgba(255,255,255,0.14)'}
          disabled={call.busy}
          onPress={async () => {
            if (!call.live || (await call.end())) nav.goBack();
          }}>
          {call.live ? <PhoneOff size={28} color={colors.white} /> : <X size={28} color={colors.white} />}
        </CallBtn>
      </View>
    </View>
  );
}

function CallBtn({
  children,
  label,
  bg,
  disabled,
  onPress,
}: {
  children: React.ReactNode;
  label: string;
  bg: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: bg,
          opacity: disabled ? 0.5 : 1,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {children}
      </Pressable>
      <T size={12} color="#AEE3DA">
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.navy,
    alignItems: 'center',
  },
  securePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
});

