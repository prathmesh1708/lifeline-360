import React, { useState } from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ambulance, Bike, Check } from 'lucide-react-native';
import { AppBar, Button } from '../../components/ui';
import T from '../../components/T';
import { colors, radius } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import type { DriverRole } from '../../api/auth';
import { ApiError } from '../../api/client';
import { registrationStack } from '../../navigation/registration';

const KINDS: { role: DriverRole; title: string; desc: string; Icon: typeof Ambulance }[] = [
  { role: 'driver', title: 'Ambulance driver', desc: 'Emergency trips and patient transport in your ambulance.', Icon: Ambulance },
  { role: 'medicine_delivery', title: 'Medicine delivery', desc: 'Pick up medicines from partner pharmacies and deliver them nearby.', Icon: Bike },
];

/**
 * First sign-in of a new number: which kind of driver is this? Each kind has
 * its own account, so this is asked once — later sign-ins with the same
 * number go straight to the kind it registered as.
 */
export default function DriverKindScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { verifyOtp } = useDriverStore();
  const phone: string = route.params?.phone;
  const code: string = route.params?.code;
  const [role, setRole] = useState<DriverRole | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleContinue = async () => {
    if (!role) {
      setError('Choose how you will work with Lifeline 360');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const status = await verifyOtp(phone, code, role);
      nav.reset(registrationStack(status.state));
    } catch (e) {
      const err = e as ApiError;
      // The code expired while choosing: back to the code screen for a fresh one.
      if (err.fieldErrors?.code) {
        nav.reset({ index: 0, routes: [{ name: 'PhoneLogin' }] });
        return;
      }
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="Choose your work" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }}>
        <T w="extrabold" size={22} style={{ marginBottom: 6 }}>
          How will you drive with us?
        </T>
        <T size={14} color={colors.muted} style={{ marginBottom: 24 }}>
          This sets up your account for +91 {phone}. You will sign in to the same place every time.
        </T>

        {KINDS.map(({ role: r, title, desc, Icon }) => {
          const active = role === r;
          return (
            <Pressable
              key={r}
              onPress={() => {
                setRole(r);
                setError('');
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                padding: 16,
                borderRadius: radius.md,
                borderWidth: 1.5,
                borderColor: active ? colors.teal : colors.lineStrong,
                backgroundColor: active ? colors.tealTint : colors.surface2,
                marginBottom: 12,
              }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? colors.white : colors.tealSoft }}>
                <Icon size={22} color={colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={16} color={active ? colors.tealDark : colors.ink}>
                  {title}
                </T>
                <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  {desc}
                </T>
              </View>
              {active ? <Check size={20} color={colors.teal} /> : null}
            </Pressable>
          );
        })}

        {error ? (
          <T size={13} color={colors.redText} style={{ marginTop: 4 }}>
            {error}
          </T>
        ) : null}
        <View style={{ height: 16 }} />
        <Button title="Continue" loading={busy} onPress={handleContinue} />
      </ScrollView>
    </View>
  );
}
