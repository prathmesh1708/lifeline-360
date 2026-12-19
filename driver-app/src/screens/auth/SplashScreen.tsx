import React, { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LifelineMark, Wordmark } from '../../components/brand';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { registrationStack } from '../../navigation/registration';
import { configReady, useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';
import { pictureSource } from '../../api/pictures';
import { APP_VERSION } from '../../utils/appVersion';

export default function SplashScreen() {
  const nav = useNavigation<any>();
  const { session, hydrated, refreshKyc } = useDriverStore();
  useAppConfig();
  const picture = pictureSource(content('driver.splash.image'));

  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const minDelay = new Promise<void>((r) => setTimeout(() => r(), 1200));
    // Signed in: ask the server where onboarding stands (approved, suspended…), capped at 4 s.
    const latest = session.isLoggedIn
      ? Promise.race([refreshKyc(), new Promise<null>((r) => setTimeout(() => r(null), 4000))])
      : Promise.resolve(null);
    Promise.all([latest, minDelay, configReady(2500)]).then(([kyc]) => {
      if (cancelled) return;
      const status = kyc?.partner.status;
      if (!session.isLoggedIn) nav.replace('PhoneLogin');
      else if (status ? status === 'draft' : !session.isOnboarded) nav.reset(registrationStack(kyc));
      else if (status ? status !== 'approved' : session.kycStatus !== 'approved') nav.replace('KycPending');
      else nav.replace('MainTabs');
    });
    return () => {
      cancelled = true;
    };
    // Route once per launch, with the session as loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  return (
    <View style={[styles.container, { backgroundColor: content('driver.splash.background') }]}>
      <View style={styles.center}>
        {picture ? <Image source={picture} style={{ width: 220, height: 220 }} resizeMode="contain" /> : <LifelineMark size={72} />}
        <View style={{ height: 16 }} />
        <Wordmark size={24} light />
        <View style={{ height: 8 }} />
        <T size={13} color={colors.navyMuted} w="semibold">
          {content('driver.splash.tagline')}
        </T>
      </View>
      <View style={styles.footer}>
        <ActivityIndicator color={colors.teal} size="small" />
        <T size={11} color={colors.navyMuted} style={{ marginTop: 10 }}>
          Version {APP_VERSION}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: 50,
    alignItems: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footer: {
    alignItems: 'center',
  },
});

