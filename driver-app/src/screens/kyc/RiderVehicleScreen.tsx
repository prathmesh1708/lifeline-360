import React, { useState } from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Check } from 'lucide-react-native';
import { AppBar, Button, Field } from '../../components/ui';
import RegistrationNote from '../../components/RegistrationNote';
import T from '../../components/T';
import { colors, radius } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { partnerApi } from '../../api/partner';
import { ApiError } from '../../api/client';

const KINDS = [
  { key: 'bike', title: 'Motorbike', desc: 'Most deliveries' },
  { key: 'scooter', title: 'Scooter', desc: 'Including electric scooters' },
  { key: 'other', title: 'Other', desc: 'Any other registered two-wheeler' },
];

/** Step 2 for a medicine delivery rider: the bike or scooter they deliver on. */
export default function RiderVehicleScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { kyc, applyKyc } = useDriverStore();
  const p = kyc?.partner;
  const v = p?.details?.vehicle || {};

  const [kind, setKind] = useState<string>(v.kind || 'bike');
  const [plate, setPlate] = useState<string>(v.plate || '');
  const [model, setModel] = useState<string>(v.model || '');
  const [year, setYear] = useState<string>(v.year ? String(v.year) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const handleNext = async () => {
    if (!p?.profileCompleted) {
      nav.navigate('DriverDetails');
      return;
    }
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      applyKyc(
        await partnerApi.updateProfile({
          displayName: p.displayName,
          city: p.city,
          area: p.area,
          details: {
            ...p.details,
            vehicle: { kind, plate, model: model.trim(), ...(year ? { year: Number(year) } : {}) },
          },
        }),
      );
      nav.navigate('DocumentList');
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fieldErrors || {});
      setMessage(err.fieldErrors ? '' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="Vehicle Details (Step 2/3)" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }} keyboardShouldPersistTaps="handled">
        {kyc?.partner.status === 'draft' ? <RegistrationNote step={2} resumed={route.params?.resumed} /> : null}
        <T w="extrabold" size={20} style={{ marginBottom: 4 }}>
          Your Vehicle
        </T>
        <T size={13} color={colors.muted} style={{ marginBottom: 20 }}>
          The two-wheeler you will deliver medicines on. It must be registered in India.
        </T>

        <T w="semibold" size={13} color={colors.ink2} style={{ marginBottom: 8 }}>
          Vehicle Type
        </T>
        {KINDS.map((t) => {
          const active = kind === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setKind(t.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: 14,
                borderRadius: radius.md,
                borderWidth: 1.5,
                borderColor: active ? colors.teal : colors.lineStrong,
                backgroundColor: active ? colors.tealTint : colors.surface2,
                marginBottom: 10,
              }}>
              <View style={{ flex: 1 }}>
                <T w="bold" size={15} color={active ? colors.tealDark : colors.ink}>
                  {t.title}
                </T>
                <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  {t.desc}
                </T>
              </View>
              {active ? <Check size={20} color={colors.teal} /> : null}
            </Pressable>
          );
        })}
        {errors['details.vehicle.kind'] ? (
          <T size={12} color={colors.redText}>
            {errors['details.vehicle.kind']}
          </T>
        ) : null}

        <View style={{ height: 12 }} />
        <Field label="Registration Number" value={plate} onChangeText={setPlate} autoCapitalize="characters" placeholder="DL05AB1234" error={errors['details.vehicle.plate']} />
        <Field label="Make & Model" value={model} onChangeText={setModel} placeholder="Hero Splendor" error={errors['details.vehicle.model']} />
        <Field label="Year (optional)" value={year} onChangeText={(t) => setYear(t.replace(/\D/g, '').slice(0, 4))} keyboardType="numeric" error={errors['details.vehicle.year']} />

        {message ? (
          <T size={13} color={colors.redText} style={{ marginTop: 8 }}>
            {message}
          </T>
        ) : null}
        <View style={{ height: 16 }} />
        <Button title="Continue to KYC Documents" loading={busy} onPress={handleNext} />
      </ScrollView>
    </View>
  );
}
