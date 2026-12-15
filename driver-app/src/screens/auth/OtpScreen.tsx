import React, { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyRound, ShieldAlert } from 'lucide-react-native';
import { AppBar, Button, Card, Field } from '../../components/ui';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { authApi } from '../../api/auth';
import { ApiError } from '../../api/client';
import { registrationStack } from '../../navigation/registration';

export default function OtpScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { verifyOtp } = useDriverStore();
  const phone: string = route.params?.phone;
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number>(route.params?.resendAfter ?? 30);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const handleVerify = async () => {
    if (code.length < 6) {
      setError('Enter 6-digit verification code');
      return;
    }
    setBusy(true);
    try {
      const status = await verifyOtp(phone, code);
      // Still registering: open the first unfinished step (earlier ones stay underneath for Back).
      if (!status.isOnboarded) nav.reset(registrationStack(status.state));
      else nav.reset({ index: 0, routes: [{ name: status.kycStatus !== 'approved' ? 'KycPending' : 'MainTabs' }] });
    } catch (e) {
      const err = e as ApiError;
      // A number with no Driver-app login yet: ambulance or medicine delivery? The code stays valid.
      if (err.code === 'ROLE_REQUIRED') {
        nav.navigate('DriverKind', { phone, code });
        return;
      }
      setError(err.fieldErrors?.code || err.message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  // A real text goes out on every tap now, so block a second one while the first is in flight.
  const [resending, setResending] = useState(false);
  const [sent, setSent] = useState(false);

  const resend = async () => {
    if (resending) return;
    setResending(true);
    setError('');
    try {
      const { data } = await authApi.sendOtp(phone);
      setLeft(data.resendAfter);
      setSent(true);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setResending(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="Verify Phone" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }}>
        <T w="extrabold" size={22} style={{ marginBottom: 6 }}>
          Enter OTP Code
        </T>
        <T size={14} color={colors.muted} style={{ marginBottom: 24 }}>
          We sent a 6-digit verification code to +91 {phone}.
        </T>

        <Field
          label="Verification Code"
          placeholder="6-digit OTP"
          keyboardType="number-pad"
          maxLength={6}
          value={code}
          onChangeText={(t) => {
            setCode(t);
            setError('');
          }}
          error={error}
        />

        <View style={{ height: 12 }} />
        <Button title="Verify & Proceed" loading={busy} onPress={handleVerify} />

        <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 18, gap: 6 }}>
          <T size={13} color={colors.muted}>
            {sent ? 'Code sent again.' : 'Didn’t get it?'}
          </T>
          {left > 0 ? (
            <T w="semibold" size={13} color={colors.muted}>
              Resend in 0:{String(left).padStart(2, '0')}
            </T>
          ) : (
            <Pressable onPress={resend} disabled={resending}>
              <T w="bold" size={13} color={resending ? colors.muted : colors.teal}>
                {resending ? 'Sending…' : 'Resend code'}
              </T>
            </Pressable>
          )}
        </View>

      </ScrollView>
    </View>
  );
}

