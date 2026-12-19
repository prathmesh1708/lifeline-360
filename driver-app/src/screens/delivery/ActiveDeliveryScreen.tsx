import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, Linking, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  CheckSquare,
  MapPin,
  Navigation,
  Package,
  Phone,
  Square,
  Store,
  Wallet,
} from 'lucide-react-native';
import { AppBar, Button, Field } from '../../components/ui';
import { LiveMap } from '../../components/LiveMap';
import T from '../../components/T';
import { OrderStatusBadge } from '../../components/delivery-ui';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { onOwnLocation, type OwnPosition } from '../../api/dispatch';
import { ApiError } from '../../api/client';
import { R } from '../../theme/deliveryTheme';
import { rupees } from '../../utils/format';

const point = (p?: { lat: number; lng: number } | null) =>
  p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : null;

/** Opens turn-by-turn two-wheeler directions in Google Maps. */
function navigateTo(p: { lat: number; lng: number } | null, fallback: string) {
  const destination = p ? `${p.lat},${p.lng}` : fallback;
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler&dir_action=navigate`,
  ).catch(() => {});
}

/**
 * Active Medicine Delivery workflow:
 * 1) Head to pharmacy, inspect order code, pick up parcel.
 * 2) Navigate to customer, collect COD cash if required, verify 4-digit OTP.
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

  if (!job) return <View style={{ flex: 1, backgroundColor: R.bg }} />;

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
      Alert.alert(
        'Delivery Complete',
        `Order ${job.orderCode || job.code} is delivered. You earned ${rupees(job.earning ?? job.deliveryFee)}.`,
      );
    } catch (e) {
      const err = e as ApiError;
      setOtpError(err.fieldErrors?.otp || err.message);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: R.bg }}>
      <AppBar
        title={toStore ? 'Pharmacy Pickup' : 'Deliver to Customer'}
        subtitle={job.orderCode || job.code}
        right={<OrderStatusBadge tone={toStore ? 'accepted' : 'in_transit'} />}
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: safeBottom + 28, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Visual step progress */}
        <View
          style={{
            borderRadius: R.radiusCard,
            backgroundColor: R.card,
            borderWidth: 1,
            borderColor: R.border,
            padding: 14,
            boxShadow: R.shadowCard,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {[
              { label: 'Accepted', done: true },
              { label: 'Picked Up', done: !toStore },
              { label: 'Delivered', done: false },
            ].map((step, i) => (
              <View key={step.label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                  <View style={{ flex: 1, height: 2.5, backgroundColor: i === 0 ? 'transparent' : step.done ? R.teal : R.border }} />
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: step.done ? R.teal : R.card,
                      borderWidth: 2,
                      borderColor: step.done ? R.teal : R.border,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    {step.done ? <Check size={13} color="#FFFFFF" /> : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: R.border }} />}
                  </View>
                  <View style={{ flex: 1, height: 2.5, backgroundColor: i === 2 ? 'transparent' : step.done ? R.teal : R.border }} />
                </View>
                <T w={step.done ? 'bold' : 'medium'} size={11} color={step.done ? R.teal : R.textSecondary}>
                  {step.label}
                </T>
              </View>
            ))}
          </View>
        </View>

        {/* Live Map */}
        <View
          style={{
            borderRadius: R.radiusCard,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: R.border,
            backgroundColor: R.card,
            boxShadow: R.shadowCard,
          }}>
          <LiveMap
            height={220}
            pickup={shop}
            destination={home}
            destinationLabel="Customer"
            me={me ? { lat: me.lat, lng: me.lng } : null}
            fitDestination={!toStore}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderTopColor: R.border,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Package size={15} color={R.teal} />
              <T w="bold" size={12.5} color={R.text}>
                Earn {rupees(job.earning ?? job.deliveryFee)}
              </T>
              {job.distanceKm != null ? (
                <T size={12} color={R.textSecondary}>
                  · {job.distanceKm} km{job.etaMinutes != null ? ` (${job.etaMinutes} min)` : ''}
                </T>
              ) : null}
            </View>
            <T w="bold" size={11.5} color={R.teal}>
              {toStore ? 'Heading to pharmacy' : 'En route to customer'}
            </T>
          </View>
        </View>

        {toStore ? (
          <View
            style={{
              borderRadius: R.radiusCard,
              backgroundColor: R.card,
              borderWidth: 1,
              borderColor: R.border,
              padding: 16,
              boxShadow: R.shadowCard,
            }}>
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
              <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: R.mint, alignItems: 'center', justifyContent: 'center' }}>
                <Store size={21} color={R.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={11} color={R.textSecondary} style={{ letterSpacing: 0.5 }}>
                  PICK UP FROM PHARMACY
                </T>
                <T w="extrabold" size={17} color={R.text} style={{ marginTop: 1 }}>
                  {job.pickup?.name || 'Pharmacy'}
                </T>
                <T size={13} color={R.textBody} style={{ marginTop: 2 }}>
                  {[job.pickup?.line, job.pickup?.area].filter(Boolean).join(', ')}
                </T>
              </View>
            </View>

            <View
              style={{
                backgroundColor: R.mintSoft,
                borderWidth: 1,
                borderColor: R.mintBorder,
                borderRadius: R.radiusInner,
                padding: 14,
                marginBottom: 14,
              }}>
              <T size={12} color={R.tealDark} w="semibold">
                Ask the pharmacy counter for packed medicine order
              </T>
              <T w="extrabold" size={22} color={R.tealDeep} style={{ marginTop: 2 }}>
                {job.orderCode || job.code}
              </T>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              <Button
                title="Navigate"
                variant="soft"
                icon={<Navigation size={16} color={R.teal} />}
                onPress={() => navigateTo(shop, job.pickup?.line || '')}
                style={{ flex: 1 }}
              />
              {job.pickup?.phone ? (
                <Button
                  title="Call Pharmacy"
                  variant="soft"
                  icon={<Phone size={16} color={R.teal} />}
                  onPress={() => Linking.openURL(`tel:${job.pickup.phone}`).catch(() => {})}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>

            <Button title="I have picked up the order" loading={busy} onPress={pickup} />
          </View>
        ) : (
          <View
            style={{
              borderRadius: R.radiusCard,
              backgroundColor: R.card,
              borderWidth: 1,
              borderColor: R.border,
              padding: 16,
              boxShadow: R.shadowCard,
            }}>
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
              <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: R.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
                <MapPin size={21} color={R.blue} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={11} color={R.textSecondary} style={{ letterSpacing: 0.5 }}>
                  DELIVER TO CUSTOMER
                </T>
                <T w="extrabold" size={17} color={R.text} style={{ marginTop: 1 }}>
                  {job.drop?.line || 'Customer address'}
                </T>
                <T size={13} color={R.textBody} style={{ marginTop: 2 }}>
                  {[job.drop?.area, job.drop?.city, job.drop?.pincode].filter(Boolean).join(', ')}
                </T>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title="Navigate"
                variant="soft"
                icon={<Navigation size={16} color={R.teal} />}
                onPress={() => navigateTo(home, job.drop?.line || '')}
                style={{ flex: 1 }}
              />
              <Button
                title="Call Customer"
                variant="soft"
                icon={<Phone size={16} color={R.teal} />}
                onPress={() => nav.navigate('MaskedCall', { name: 'Customer', role: job.orderCode || job.code, call: { service: 'medicine', bookingId: job.id } })}
                style={{ flex: 1 }}
              />
            </View>

            <View
              style={{
                flexDirection: 'row',
                gap: 10,
                alignItems: 'center',
                marginTop: 14,
                marginBottom: 12,
                padding: 12,
                borderRadius: R.radiusInner,
                backgroundColor: job.collectAmount > 0 ? '#FFFBEB' : R.mintSoft,
                borderWidth: 1,
                borderColor: job.collectAmount > 0 ? '#FDE68A' : R.mintBorder,
              }}>
              <Wallet size={20} color={job.collectAmount > 0 ? '#D97706' : R.teal} />
              <T w="bold" size={13.5} color={R.text} style={{ flex: 1 }}>
                {job.collectAmount > 0
                  ? `Collect ${rupees(job.collectAmount)} in cash at doorstep`
                  : 'Paid online in the app — collect nothing'}
              </T>
            </View>

            {job.collectAmount > 0 ? (
              <Pressable
                onPress={() => setCash((c) => !c)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: cash }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                {cash ? <CheckSquare size={20} color={R.teal} /> : <Square size={20} color={R.textSecondary} />}
                <T size={13} w="semibold" color={R.text}>
                  I received {rupees(job.collectAmount)} cash from the customer
                </T>
              </Pressable>
            ) : null}

            <Field
              label="Customer's 4-digit delivery code"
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
            <Button title="Complete Delivery" loading={busy} onPress={handleDelivered} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}
