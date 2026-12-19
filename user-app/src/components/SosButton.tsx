import React, { useCallback, useRef, useState } from 'react';
import { Alert, Animated, Easing, Linking, Platform, Pressable, Vibration, View } from 'react-native';
import { Phone, Siren } from 'lucide-react-native';
import T from './T';
import { emergencyNumber } from '../api/catalog';
import { content } from '../api/content';
import { telLink } from '../api/help';
import { colors, shadow } from '../theme';
import { ambulanceApi, quickLocation } from '../api/ambulance';
import { ApiError } from '../api/client';
import { useStore } from '../store/AppStore';

/**
 * The emergency button (Home).
 *
 * One press-and-hold sends an SOS: no form, no hospital to choose, no payment
 * screen. Holding — rather than a tap plus a confirm dialog — is deliberate:
 * a pocket tap must not call an ambulance, but a frightened person must not
 * have to read a dialog either. The hold is short and the ring shows progress.
 *
 * GPS is raced against a short timeout. An SOS never waits for a location fix;
 * the server falls back to the saved address and reverse-geocodes afterwards.
 */
const HOLD_MS = 1200;

export function SosButton({ navigation }: { navigation: any }) {
  const { addresses, addressId, addBooking, notify } = useStore();
  const [busy, setBusy] = useState(false);
  const [holding, setHolding] = useState(false);
  const fill = useRef(new Animated.Value(0)).current;
  const anim = useRef<Animated.CompositeAnimation | null>(null);

  const address = addresses.find((a) => a.id === addressId) ?? addresses[0];

  const send = useCallback(async () => {
    setBusy(true);
    Vibration.vibrate(Platform.OS === 'android' ? [0, 60, 60, 60] : 400);
    try {
      const location = await quickLocation();
      const b = await ambulanceApi.sos({
        location: location ?? undefined,
        address: address ? `${address.line}, ${address.area}, ${address.city}` : undefined,
      });
      addBooking({
        id: b.code,
        service: 'ambulance',
        title: 'Emergency ambulance',
        subtitle: b.hospital?.name ? `To ${b.hospital.name}` : 'Nearest hospital',
        when: 'Now',
        status: 'Finding ambulance',
        amount: null,
        createdAt: Date.now(),
        meta: { serverId: b.id, typeId: b.ambulanceType, hospitalId: b.hospital?.code, pickup: b.pickup?.address, stage: b.status, method: 'cash', emergency: true },
      });
      notify({ title: 'Emergency SOS sent', text: 'Alerting every ambulance near you', service: 'ambulance' });
      navigation.navigate('AmbulanceSearching', { id: b.code });
    } catch (e) {
      const err = e as ApiError;
      Alert.alert('Could not send the SOS', `${err.message}\n\nCall ${emergencyNumber()} now if this is life-threatening.`, [
        { text: 'Close', style: 'cancel' },
        { text: `Call ${emergencyNumber()}`, onPress: () => Linking.openURL(telLink(emergencyNumber())) },
      ]);
    } finally {
      setBusy(false);
      fill.setValue(0);
      setHolding(false);
    }
  }, [address, addBooking, fill, navigation, notify]);

  const start = () => {
    if (busy) return;
    setHolding(true);
    Vibration.vibrate(20);
    anim.current = Animated.timing(fill, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false });
    anim.current.start(({ finished }) => {
      if (finished) send();
    });
  };

  const stop = () => {
    anim.current?.stop();
    if (!busy) {
      setHolding(false);
      Animated.timing(fill, { toValue: 0, duration: 160, useNativeDriver: false }).start();
    }
  };

  return (
    <View style={{ marginTop: 12, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.redSoft, borderWidth: 1, borderColor: '#F3C9CB', ...shadow.card }}>
      {/* Fills as you hold; reaching the end is what sends the SOS. */}
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: '#F8D3D4', width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }}
      />
      <Pressable
        onPressIn={start}
        onPressOut={stop}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Emergency ambulance. Press and hold to send an SOS."
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}
      >
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' }}>
          <Siren size={24} color={colors.white} />
        </View>
        <View style={{ flex: 1 }}>
          <T w="extrabold" size={15} color={colors.redText}>
            {busy ? 'Sending SOS…' : content('user.sos.title')}
          </T>
          <T size={12} color={colors.redText} style={{ marginTop: 2 }} lh={16}>
            {busy ? 'Alerting ambulances near you' : holding ? 'Keep holding…' : content('user.sos.text')}
          </T>
        </View>
        <Pressable
          onPress={() => Linking.openURL(telLink(emergencyNumber()))}
          hitSlop={8}
          accessibilityLabel={`Call ${emergencyNumber()}`}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#F3C9CB' }}
        >
          <Phone size={18} color={colors.redText} />
        </Pressable>
      </Pressable>
    </View>
  );
}

export default SosButton;