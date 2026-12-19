import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import T from '../../components/T';
import { AmbulanceIllustration, MedicineDeliveryIllustration } from '../../components/role-select-art';
import {
  LifelineBrandHeader,
  RoleBackdrop,
  roleColors,
  ServiceSelectionCard,
  TrustedHealthcareFooter,
  WelcomeDriverSection,
} from '../../components/role-select-ui';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import type { DriverRole } from '../../api/auth';
import { ApiError } from '../../api/client';
import { registrationStack } from '../../navigation/registration';
import { useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';
import { pictureSource } from '../../api/pictures';

/** Drawn pictures, used until the admin uploads one. Titles and texts come from content('driver.choice.cards'). */
const ART: Record<DriverRole, typeof AmbulanceIllustration> = { driver: AmbulanceIllustration, medicine_delivery: MedicineDeliveryIllustration };

const clamp = (min: number, v: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * First sign-in of a new number: which kind of driver is this? Each kind has
 * its own account, so this is asked once — later sign-ins with the same
 * number go straight to the kind it registered as. Choosing creates the
 * account, so a tap is confirmed first.
 */
export default function DriverKindScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { verifyOtp } = useDriverStore();
  useAppConfig();
  const artWidth = clamp(82, width * 0.25, 112);
  const phone: string = route.params?.phone;
  const code: string = route.params?.code;
  const [error, setError] = useState('');
  const [busyRole, setBusyRole] = useState<DriverRole | null>(null);

  const continueAs = async (role: DriverRole) => {
    setBusyRole(role);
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
      setBusyRole(null);
    }
  };

  const choose = (role: DriverRole, title: string) =>
    Alert.alert(`Continue as ${title}?`, `This sets up your account for +91 ${phone}. You will sign in to the same place every time.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: () => continueAs(role) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: roleColors.mint }}>
      <RoleBackdrop />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + clamp(16, height * 0.035, 36) }}>
        <LifelineBrandHeader logoSize={clamp(72, height * 0.115, 100)} />
        <WelcomeDriverSection gap={clamp(16, height * 0.032, 30)} />

        <View style={{ gap: clamp(12, height * 0.02, 18), paddingHorizontal: clamp(14, width * 0.046, 20), width: '100%', maxWidth: 520, alignSelf: 'center' }}>
          {content('driver.choice.cards').map(({ id, title, text, image }, i) => {
            const role = id as DriverRole;
            const Art = ART[role];
            const picture = pictureSource(image);
            return (
              <ServiceSelectionCard
                key={role}
                title={title}
                description={text}
                illustration={picture ? <Image source={picture} style={{ width: artWidth, height: artWidth * 0.8 }} resizeMode="contain" /> : <Art width={artWidth} />}
                minHeight={clamp(112, height * 0.16, 140)}
                delay={180 + i * 90}
                busy={busyRole === role}
                disabled={busyRole !== null}
                onPress={() => choose(role, title)}
              />
            );
          })}
          {error ? (
            <T size={13} center color={colors.redText} accessibilityRole="alert">
              {error}
            </T>
          ) : null}
        </View>

        <TrustedHealthcareFooter cityHeight={clamp(96, height * 0.18, 176)} safeBottom={insets.bottom} />
      </ScrollView>

      {nav.canGoBack() ? (
        <Pressable
          onPress={() => nav.canGoBack() && nav.goBack()}
          disabled={busyRole !== null}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={{ position: 'absolute', top: insets.top + 8, left: 12, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
          <ArrowLeft size={20} color={roleColors.navy} />
        </Pressable>
      ) : null}
    </View>
  );
}
