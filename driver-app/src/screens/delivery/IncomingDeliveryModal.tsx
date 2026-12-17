import React, { useEffect, useState } from 'react';
import { View, ScrollView, Vibration, Pressable } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useKeepAwake } from '@sayem314/react-native-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Store, MapPin, Wallet, X, Package } from 'lucide-react-native';
import T from '../../components/T';
import { CountdownRing, SwipeToConfirm } from '../../components/driver-ui';
import { Card } from '../../components/ui';
import { colors } from '../../theme';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { rupees } from '../../utils/format';

/** A packed medicine order near the rider: accept before the countdown ends, or it goes to the next rider. */
export default function IncomingDeliveryModal() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { offer, accept, decline, busy } = useDeliveryStore();
  const [maxSeconds] = useState(() => (offer?.offer?.expiresAt ? Math.max(1, Math.round((Date.parse(offer.offer.expiresAt) - Date.now()) / 1000)) : 45));
  const [secondsLeft, setSecondsLeft] = useState(maxSeconds);
  const focused = useIsFocused();
  useKeepAwake();

  useEffect(() => {
    if (!focused) return;
    Vibration.vibrate([0, 400, 600, 400], true);
    return () => Vibration.cancel();
  }, [focused]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  // Time ran out: the server passes it to the next rider on its own clock.
  useEffect(() => {
    if (secondsLeft <= 0 && nav.canGoBack()) nav.goBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  // The offer went away (taken back, or the order no longer needs a rider).
  useEffect(() => {
    if (!offer && nav.canGoBack()) nav.goBack();
  }, [offer, nav]);
  if (!offer) return <View style={{ flex: 1, backgroundColor: colors.navy }} />;

  const handleAccept = async () => {
    if (await accept()) nav.replace('ActiveDelivery');
  };
  const handleDecline = async () => {
    await decline('Not available');
    if (nav.canGoBack()) nav.goBack();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.navy, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.tealSoft, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 }}>
          <Package size={16} color={colors.tealDark} />
          <T w="extrabold" size={12} color={colors.tealDark}>
            NEW MEDICINE DELIVERY
          </T>
        </View>
        <Pressable onPress={handleDecline} hitSlop={10} accessibilityLabel="Decline">
          <X size={22} color={colors.navyMuted} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'stretch' }}>
        <View style={{ alignItems: 'center', marginBottom: 18 }}>
          <CountdownRing seconds={secondsLeft} maxSeconds={maxSeconds} size={110} />
          <T size={13} color={colors.navyText} style={{ marginTop: 10 }}>
            {offer.distanceKm != null ? `${offer.distanceKm} km to the pharmacy` : 'A pharmacy near you'}
            {offer.etaMinutes != null ? ` · about ${offer.etaMinutes} min` : ''}
          </T>
        </View>

        <Card style={{ backgroundColor: colors.navyCard, borderColor: colors.navyLine, marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Store size={20} color={colors.teal} />
            <View style={{ flex: 1 }}>
              <T size={11} color={colors.navyMuted}>
                PICK UP
              </T>
              <T w="bold" size={15} color={colors.navyText}>
                {offer.pickup?.name || 'Pharmacy'}
              </T>
              <T size={12} color={colors.navyMuted}>
                {[offer.pickup?.line, offer.pickup?.area].filter(Boolean).join(', ')}
              </T>
            </View>
          </View>
        </Card>

        <Card style={{ backgroundColor: colors.navyCard, borderColor: colors.navyLine, marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MapPin size={20} color={colors.amber} />
            <View style={{ flex: 1 }}>
              <T size={11} color={colors.navyMuted}>
                DELIVER TO
              </T>
              <T w="bold" size={15} color={colors.navyText}>
                {offer.drop?.area || offer.drop?.city || 'Customer'}
              </T>
              <T size={12} color={colors.navyMuted}>
                {offer.drop?.city}
              </T>
            </View>
          </View>
        </Card>

        <Card style={{ backgroundColor: colors.navyCard, borderColor: colors.navyLine }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Wallet size={20} color={colors.green} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={14} color={colors.navyText}>
                {offer.collectAmount > 0 ? `Collect ${rupees(offer.collectAmount)} in cash` : 'Paid in the app — collect nothing'}
              </T>
              <T size={12} color={colors.navyMuted}>
                You earn {rupees(offer.earning ?? offer.deliveryFee)} for this delivery
              </T>
            </View>
          </View>
        </Card>
      </ScrollView>

      <View style={{ paddingHorizontal: 20, gap: 10 }}>
        <SwipeToConfirm title="SWIPE TO ACCEPT" onConfirm={handleAccept} disabled={busy} />
        <Pressable onPress={handleDecline} style={{ alignItems: 'center', paddingVertical: 10 }}>
          <T w="semibold" size={14} color={colors.navyMuted}>
            Decline
          </T>
        </Pressable>
      </View>
    </View>
  );
}
