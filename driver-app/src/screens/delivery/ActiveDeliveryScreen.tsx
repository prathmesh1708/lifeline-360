import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, Linking, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Store, MapPin, Navigation, Phone, Wallet, CheckSquare, Square } from 'lucide-react-native';
import { AppBar, Button, Card, Field } from '../../components/ui';
import { LiveMap } from '../../components/LiveMap';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { onOwnLocation, type OwnPosition } from '../../api/dispatch';
import { ApiError } from '../../api/client';
import { rupees } from '../../utils/format';

const point = (p?: { lat: number; lng: number } | null) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : null);

/** Opens turn-by-turn directions in Google Maps. */
function navigateTo(p: { lat: number; lng: number } | null, fallback: string) {
  const destination = p ? `${p.lat},${p.lng}` : fallback;
  Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler&dir_action=navigate`).catch(() => {});
}

/**
 * The delivery in hand: first to the pharmacy (ask for the order code), then
 * to the customer, who reads out a 4-digit code to complete it.
 */
export default function ActiveDeliveryScreen() {
  const nav = useNavigation<any>();
  const { bottom: safeBottom } = useSafeAreaInsets();
  const { job, pickup, deliver, busy } = useDeliveryStore();
  const [me, setMe] = useState<OwnPosition | null>(null);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState('');
  const [cash, setCash] = useState(true);

  useEffect(() => onOwnLocation(setMe), []);
  useEffect(() => {
    if (!job) nav.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  }, [job, nav]);
  if (!job) return <View style={{ flex: 1, backgroundColor: colors.white }} />;

  const toStore = job.status === 'assigned';
  const shop = point(job.pickup?.location);
  const home = point(job.drop?.location);

  const handleDelivered = async () => {
    if (!/^\d{4}$/.test(otp)) {
      setOtpError('Enter the 4-digit code from the customer');
      return;
    }
    try {
      await deliver(otp, job.collectAmount > 0 ? cash : false);
      Alert.alert('Delivered', `Order ${job.orderCode || job.code} is complete. You earned ${rupees(job.earning ?? job.deliveryFee)}.`);
    } catch (e) {
      const err = e as ApiError;
      setOtpError(err.fieldErrors?.otp || err.message);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title={toStore ? 'Go to the pharmacy' : 'Deliver to the customer'} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: safeBottom + 24 }} keyboardShouldPersistTaps="handled">
        <LiveMap height={220} pickup={shop} destination={home} destinationLabel="Customer" me={me ? { lat: me.lat, lng: me.lng } : null} fitDestination={!toStore} />
        <View style={{ height: 14 }} />

        {toStore ? (
          <Card>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              <Store size={20} color={colors.teal} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={16}>
                  {job.pickup?.name || 'Pharmacy'}
                </T>
                <T size={13} color={colors.muted}>
                  {[job.pickup?.line, job.pickup?.area].filter(Boolean).join(', ')}
                </T>
              </View>
            </View>
            <View style={{ backgroundColor: colors.tealTint, borderRadius: 10, padding: 12, marginBottom: 12 }}>
              <T size={12} color={colors.tealDeep}>
                Ask the counter for order
              </T>
              <T w="extrabold" size={20} color={colors.tealDark}>
                {job.orderCode || job.code}
              </T>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Navigate" variant="soft" icon={<Navigation size={16} color={colors.teal} />} onPress={() => navigateTo(shop, job.pickup?.line || '')} style={{ flex: 1 }} />
              {job.pickup?.phone ? (
                <Button title="Call" variant="soft" icon={<Phone size={16} color={colors.teal} />} onPress={() => Linking.openURL(`tel:${job.pickup.phone}`).catch(() => {})} style={{ flex: 1 }} />
              ) : null}
            </View>
            <View style={{ height: 14 }} />
            <Button title="I have picked up the order" loading={busy} onPress={pickup} />
          </Card>
        ) : (
          <Card>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
              <MapPin size={20} color={colors.amber} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={16}>
                  {job.drop?.line || 'Customer address'}
                </T>
                <T size={13} color={colors.muted}>
                  {[job.drop?.area, job.drop?.city, job.drop?.pincode].filter(Boolean).join(', ')}
                </T>
              </View>
            </View>
            <Button title="Navigate" variant="soft" icon={<Navigation size={16} color={colors.teal} />} onPress={() => navigateTo(home, job.drop?.line || '')} />
            <View style={{ height: 14 }} />

            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 }}>
              <Wallet size={20} color={job.collectAmount > 0 ? colors.green : colors.muted} />
              <T w="bold" size={14} style={{ flex: 1 }}>
                {job.collectAmount > 0 ? `Collect ${rupees(job.collectAmount)} in cash` : 'Paid in the app — collect nothing'}
              </T>
            </View>
            {job.collectAmount > 0 ? (
              <Pressable onPress={() => setCash((c) => !c)} accessibilityRole="checkbox" accessibilityState={{ checked: cash }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                {cash ? <CheckSquare size={20} color={colors.teal} /> : <Square size={20} color={colors.muted} />}
                <T size={13}>I received the cash</T>
              </Pressable>
            ) : null}

            <Field
              label="Customer's 4-digit code"
              placeholder="0000"
              keyboardType="number-pad"
              maxLength={4}
              value={otp}
              onChangeText={(t) => {
                setOtp(t.replace(/\D/g, ''));
                setOtpError('');
              }}
              error={otpError}
            />
            <Button title="Mark as delivered" loading={busy} onPress={handleDelivered} />
          </Card>
        )}
      </ScrollView>
    </View>
  );
}
