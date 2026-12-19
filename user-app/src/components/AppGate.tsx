import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import T from './T';
import { Button } from './ui';
import { LifelineMark } from './brand';
import { colors } from '../theme';
import { appConfig, catalogReady, emergencyNumber, refreshCatalog, useCatalogVersion } from '../api/catalog';
import { content } from '../api/content';
import { telLink } from '../api/help';
import { pictureSource } from '../api/pictures';
import { APP_VERSION, isOlder } from '../utils/appVersion';

/**
 * Admin → App settings → Version & maintenance. Covers the app while it is paused
 * or too old to use, and mentions once per start that a newer one is available.
 */
export default function AppGate({ children }: { children: React.ReactNode }) {
  useCatalogVersion();
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);
  const told = useRef(false);
  const s = appConfig.settings;
  const store = String(s[Platform.OS === 'ios' ? 'app.user.iosUrl' : 'app.user.androidUrl'] || '');
  // The web version is always the newest one.
  const phone = Platform.OS !== 'web';
  const paused = s['app.user.maintenance'] === true;
  const tooOld = phone && isOlder(APP_VERSION, s['app.user.minVersion']);
  const canUpdate = phone && !tooOld && Boolean(store) && isOlder(APP_VERSION, s['app.user.latestVersion']);
  const updateText = String(s['app.user.updateMessage'] || 'A new version is available.');
  const openStore = () => Linking.openURL(store).catch(() => {});

  useEffect(() => {
    catalogReady();
  }, []);
  useEffect(() => {
    if (!canUpdate || paused || told.current) return;
    told.current = true;
    Alert.alert('Update available', updateText, [
      { text: 'Later', style: 'cancel' },
      { text: 'Update', onPress: openStore },
    ]);
  });

  if (!paused && !tooOld) return <>{children}</>;
  const picture = pictureSource(content('user.maintenance.image'));
  const retry = () => {
    setChecking(true);
    refreshCatalog(0);
    catalogReady().finally(() => setChecking(false));
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', padding: 28, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28, gap: 14 }}>
      {picture ? <Image source={picture} style={{ width: '100%', height: 220 }} resizeMode="contain" /> : <LifelineMark size={88} />}
      <T w="extrabold" size={22} center>{paused ? 'We’ll be right back' : 'Please update the app'}</T>
      <T size={14} color={colors.ink2} center lh={21}>{paused ? String(s['app.user.maintenanceMessage'] || 'We are making improvements and will be back shortly.') : updateText}</T>
      {paused ? (
        <Button title="Try again" variant="outline" loading={checking} onPress={retry} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      ) : store ? (
        <Button title="Update now" onPress={openStore} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      ) : null}
      <T w="bold" size={14} color={colors.redText} center style={{ padding: 8 }} accessibilityRole="link" onPress={() => Linking.openURL(telLink(emergencyNumber())).catch(() => {})}>
        Emergency? Call {emergencyNumber()}
      </T>
    </View>
  );
}
