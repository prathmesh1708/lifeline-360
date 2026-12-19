import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, Star, DollarSign } from 'lucide-react-native';
import { AppBar, Button, Card } from '../../components/ui';
import T from '../../components/T';
import { colors, radius } from '../../theme';
import { fareBreakdown, useDriverStore } from '../../store/DriverStore';
import { rupees } from '../../utils/format';

export default function TripCompleteModal() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { activeTrip, completeTrip } = useDriverStore();
  const req = activeTrip.request;

  const method = req?.paymentMethod ?? 'cash';
  const [cashCollected, setCashCollected] = useState(method === 'cash');
  // The customer can switch method until the trip is closed — follow it unless the driver already chose.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) setCashCollected(method === 'cash');
  }, [method, touched]);
  const [rating, setRating] = useState(5);

  if (!req) return null;

  const totalFare = req.estimatedFare;
  const driverShare = req.driverShare ?? totalFare;
  const parts = fareBreakdown(totalFare, req.fareBreakdown);
  const sharePercent = req.commissionPercent != null ? 100 - req.commissionPercent : Math.round((driverShare / Math.max(1, totalFare)) * 100);
  const choose = (cash: boolean) => {
    setTouched(true);
    setCashCollected(cash);
  };

  const handleFinish = async () => {
    if (await completeTrip(cashCollected, rating)) {
      nav.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="Trip Summary" onBack={handleFinish} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }}>
        {/* Celebration Header */}
        <View style={{ alignItems: 'center', marginVertical: 14 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: colors.greenSoft,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 10,
            }}>
            <CheckCircle2 size={38} color={colors.green} />
          </View>
          <T w="extrabold" size={22}>
            Emergency Trip Completed
          </T>
          <T size={13} color={colors.muted} style={{ marginTop: 2 }}>
            Ref: {req.bookingCode} · Delivered safely to {req.hospitalName}
          </T>
        </View>

        {/* Fare Breakdown Card */}
        <Card style={{ backgroundColor: colors.surface2, marginBottom: 16 }}>
          <T w="bold" size={15} style={{ marginBottom: 12 }}>
            Fare Breakdown
          </T>
          <View style={styles.billRow}>
            <T size={13} color={colors.muted}>
              Base Emergency Dispatch
            </T>
            <T size={13} color={colors.ink}>
              {rupees(parts.base)}
            </T>
          </View>
          <View style={styles.billRow}>
            <T size={13} color={colors.muted}>
              Transit Distance ({req.hospitalDistanceKm} km)
            </T>
            <T size={13} color={colors.ink}>
              {parts.distance ? rupees(parts.distance) : 'Included'}
            </T>
          </View>
          <View style={{ height: 1, backgroundColor: colors.lineStrong, marginVertical: 8 }} />
          <View style={styles.billRow}>
            <T w="extrabold" size={15}>
              Total Fare
            </T>
            <T w="extrabold" size={16} color={colors.ink}>
              {rupees(totalFare)}
            </T>
          </View>
          <View style={[styles.billRow, { marginTop: 6 }]}>
            <T w="bold" size={14} color={colors.teal}>
              Your Earnings ({sharePercent}%)
            </T>
            <T w="bold" size={16} color={colors.teal}>
              {rupees(driverShare)}
            </T>
          </View>
        </Card>

        {/* Payment: the customer chose this in their app (they can switch until the trip is done) */}
        <Card style={{ marginBottom: 16 }}>
          <T w="bold" size={14} style={{ marginBottom: 4 }}>
            Payment
          </T>
          <T size={12} color={colors.muted} style={{ marginBottom: 10 }}>
            Customer chose: {method === 'cash' ? 'Cash to the driver' : 'Pay online in the app'}
          </T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PayOption
              selected={!cashCollected}
              title={method === 'cash' ? 'Not collected' : 'Online (App)'}
              note={method === 'cash' ? 'Customer will pay in the app' : 'Customer pays after you finish'}
              onPress={() => choose(false)}
            />
            <PayOption
              selected={cashCollected}
              title={`Cash ${rupees(totalFare)}`}
              note={method === 'cash' ? 'Collected at ER' : 'Customer paid cash instead'}
              onPress={() => choose(true)}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start', marginTop: 10 }}>
            <DollarSign size={14} color={colors.muted} style={{ marginTop: 2 }} />
            <T size={11} color={colors.muted} style={{ flex: 1 }}>
              {cashCollected
                ? `You keep the ${rupees(totalFare)} cash; the platform's ${rupees(totalFare - driverShare)} is taken from your next earnings.`
                : 'Your earnings are added now. You\'ll see “Settled” in Trip history once the customer pays.'}
            </T>
          </View>
        </Card>

        {/* Rate Patient Attendant */}
        <Card style={{ alignItems: 'center', marginBottom: 24 }}>
          <T w="bold" size={14} style={{ marginBottom: 4 }}>
            Rate Patient Attendant
          </T>
          <T size={12} color={colors.muted} style={{ marginBottom: 12 }}>
            Was the location accessible and patient ready for boarding?
          </T>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {[1, 2, 3, 4, 5].map((s) => (
              <Pressable key={s} onPress={() => setRating(s)} hitSlop={6}>
                <Star
                  size={32}
                  color={s <= rating ? colors.amber : colors.faint}
                  fill={s <= rating ? colors.amber : 'transparent'}
                />
              </Pressable>
            ))}
          </View>
        </Card>

        {/* Complete button */}
        <Button
          title="Done & Return to Duty"
          variant="primary"
          onPress={handleFinish}
          style={{ width: '100%' }}
        />
      </ScrollView>
    </View>
  );
}

function PayOption({ selected, title, note, onPress }: { selected: boolean; title: string; note: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        padding: 12,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: selected ? colors.teal : colors.lineStrong,
        backgroundColor: selected ? colors.tealTint : colors.surface2,
        alignItems: 'center',
      }}>
      <T w={selected ? 'bold' : 'medium'} size={13} color={selected ? colors.tealDark : colors.ink}>
        {title}
      </T>
      <T size={11} color={colors.muted} style={{ marginTop: 2, textAlign: 'center' }}>
        {note}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
});

