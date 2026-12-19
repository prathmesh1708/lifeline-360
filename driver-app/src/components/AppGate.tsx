import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import T from './T';
import { Button } from './ui';
import { LifelineMark } from './brand';
import { colors } from '../theme';
import { appConfig, configReady, refreshConfig, useAppConfig } from '../api/appConfig';
import { content } from '../api/content';
import { pictureSource } from '../api/pictures';
import { useDriverStore } from '../store/DriverStore';
import { useDeliveryStore } from '../store/DeliveryStore';
import { APP_VERSION, isOlder } from '../utils/appVersion';

/** These apps stay open for hours, so a pause reaches them without a restart. */
const CHECK_EVERY_MS = 60_000;

/**
 * Admin → App settings → Version & maintenance. Covers the app while it is paused
 * or too old to use, and mentions once per start that a newer one is available.
 * Never while work is in hand: a trip or delivery under way is finished first.
 */
export default function AppGate({ children }: { children: React.ReactNode }) {
  const { activeTrip } = useDriverStore();
  const { job } = useDeliveryStore();
  const busy = activeTrip.stage !== 'IDLE' || Boolean(job);
  useAppConfig();
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);
  const told = useRef(false);
  const s = appConfig.settings;
  const store = String(s[Platform.OS === 'ios' ? 'app.driver.iosUrl' : 'app.driver.androidUrl'] || '');
  // The web version is always the newest one.
  const phone = Platform.OS !== 'web';
  const paused = s['app.driver.maintenance'] === true;
  const tooOld = phone && isOlder(APP_VERSION, s['app.driver.minVersion']);
  const canUpdate = phone && !tooOld && Boolean(store) && isOlder(APP_VERSION, s['app.driver.latestVersion']);
  const updateText = String(s['app.driver.updateMessage'] || 'A new version is available.');
  const openStore = () => Linking.openURL(store).catch(() => {});

  useEffect(() => {
    refreshConfig();
    const timer = setInterval(() => refreshConfig(), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!canUpdate || paused || busy || told.current) return;
    told.current = true;
    Alert.alert('Update available', updateText, [
      { text: 'Later', style: 'cancel' },
      { text: 'Update', onPress: openStore },
    ]);
  });

  if (busy || (!paused && !tooOld)) return <>{children}</>;
  const picture = pictureSource(content('driver.maintenance.image'));
  const retry = () => {
    setChecking(true);
    refreshConfig(0);
    configReady().finally(() => setChecking(false));
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', padding: 28, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28, gap: 14 }}>
      {picture ? <Image source={picture} style={{ width: '100%', height: 220 }} resizeMode="contain" /> : <LifelineMark size={88} />}
      <T w="extrabold" size={22} center>{paused ? 'We’ll be right back' : 'Please update the app'}</T>
      <T size={14} color={colors.ink2} center lh={21}>{paused ? String(s['app.driver.maintenanceMessage'] || 'We are making improvements and will be back shortly.') : updateText}</T>
      {paused ? (
        <Button title="Try again" variant="outline" loading={checking} onPress={retry} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      ) : store ? (
        <Button title="Update now" onPress={openStore} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      ) : null}
    </View>
  );
}
