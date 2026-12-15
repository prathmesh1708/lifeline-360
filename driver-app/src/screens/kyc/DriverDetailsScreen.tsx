import React, { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppBar, Button, Field } from '../../components/ui';
import RegistrationNote from '../../components/RegistrationNote';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { partnerApi } from '../../api/partner';
import { ApiError } from '../../api/client';

export default function DriverDetailsScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { profile, kyc, applyKyc, logout, isRider } = useDriverStore();
  // Step 1 is opened with reset() after sign-in, so there is no screen to go back to: Back signs out and returns to login.
  const signOut = () => {
    logout();
    nav.reset({ index: 0, routes: [{ name: 'PhoneLogin' }] });
  };
  const p = kyc?.partner;

  const [name, setName] = useState(p?.displayName || profile.name || '');
  const [email, setEmail] = useState(p?.details?.email ?? profile.email ?? '');
  const [exp, setExp] = useState(String(p?.details?.experienceYears ?? profile.experienceYears ?? ''));
  const [city, setCity] = useState(p?.city || '');
  const [area, setArea] = useState(p?.area || '');
  const [dob, setDob] = useState<string>(p?.details?.dob || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const handleNext = async () => {
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      applyKyc(
        await partnerApi.updateProfile({
          displayName: name.trim(),
          city: city.trim(),
          area: area.trim(),
          // Riders: date of birth instead of ambulance experience.
          details: isRider
            ? { ...(p?.details || {}), email: email.trim(), dob: dob.trim() }
            : { ...(p?.details || {}), email: email.trim(), experienceYears: Number(exp) || 0 },
        }),
      );
      nav.navigate(isRider ? 'RiderVehicle' : 'VehicleDetails');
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
      <AppBar title="Personal Details (Step 1/3)" onBack={nav.canGoBack() ? undefined : signOut} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }} keyboardShouldPersistTaps="handled">
        {!p || p.status === 'draft' ? <RegistrationNote step={1} resumed={route.params?.resumed} /> : null}
        <T w="extrabold" size={20} style={{ marginBottom: 4 }}>
          Driver Information
        </T>
        <T size={13} color={colors.muted} style={{ marginBottom: 20 }}>
          Enter your legal name as on your driving licence.
        </T>

        <Field label="Full Legal Name" value={name} onChangeText={setName} error={errors.displayName} autoCapitalize="words" />
        <Field label="Email Address (optional)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={errors['details.email']} />
        {isRider ? (
          <Field
            label="Date of Birth (YYYY-MM-DD)"
            value={dob}
            onChangeText={(t) => setDob(t.replace(/[^\d-]/g, '').slice(0, 10))}
            keyboardType="numbers-and-punctuation"
            placeholder="1995-04-02"
            error={errors['details.dob']}
          />
        ) : (
          <Field label="Ambulance Driving Experience (Years)" value={exp} onChangeText={(t) => setExp(t.replace(/\D/g, ''))} keyboardType="numeric" error={errors['details.experienceYears']} />
        )}
        <Field label="City / Base Station" value={city} onChangeText={setCity} error={errors.city} />
        <Field label="Area (optional)" value={area} onChangeText={setArea} error={errors.area} />

        {message ? (
          <T size={13} color={colors.redText} style={{ marginTop: 8 }}>
            {message}
          </T>
        ) : null}
        <View style={{ height: 16 }} />
        <Button title={isRider ? 'Continue to Bike Details' : 'Continue to Vehicle Details'} loading={busy} onPress={handleNext} />
      </ScrollView>
    </View>
  );
}
