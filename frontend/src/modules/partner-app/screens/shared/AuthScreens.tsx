import React, { useEffect, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from '@/modules/app-kit/rn';
import { useNavigation, useRoute } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { CheckCircle2, HeartPulse, Pill } from 'lucide-react';
import { AppBar, Button, Field, LifelineMark, T, Wordmark, colors, radius, service } from '../../ui';
import { sessionFromServer, usePartnerStore } from '../../store/PartnerStore';
import { partnerApi } from '../../api/partner';
import { PartnerRole } from '../../store/types';
import { homeRouteFor } from '../../navigation/routes';
import { OtpBoxes } from '../../components/partner';
import { authApi } from '../../api/auth';
import { ApiError } from '../../api/client';
import { configReady, useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';
import { pictureSource } from '../../api/pictures';

/* ------------------------------------------------------------------ Splash */

export function SplashScreen() {
  const nav = useNavigation<any>();
  const { hydrated, session, dispatch } = usePartnerStore();
  useAppConfig();
  const picture = pictureSource(content('partner.splash.image'));

  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const minDelay = new Promise<void>((r) => setTimeout(() => r(), 900));
    // Signed in: ask the server where onboarding stands (approved, sent back, suspended…), capped at 4 s.
    const latest = session.isLoggedIn
      ? Promise.race([partnerApi.me().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 4000))])
      : Promise.resolve(null);
    Promise.all([latest, minDelay, configReady(2500)]).then(([kyc]) => {
      if (cancelled) return;
      if (kyc) dispatch({ type: 'KYC_SYNC', kyc, now: Date.now() });
      nav.reset({ index: 0, routes: [{ name: homeRouteFor(kyc ? sessionFromServer(session, kyc) : session) }] });
    });
    return () => {
      cancelled = true;
    };
    // Route once, with the session as it was loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  return (
    <View style={{ flex: 1, backgroundColor: content('partner.splash.background'), alignItems: 'center', justifyContent: 'center' }}>
      {picture ? <Image source={picture} style={{ width: 220, height: 220 }} resizeMode="contain" /> : <LifelineMark size={76} />}
      <View style={{ height: 16 }} />
      <Wordmark size={26} light />
      <T size={14} color="#AEB4C8" w="semibold" style={{ marginTop: 8 }}>
        {content('partner.brand.tag')}
      </T>
      <T size={11} color="#AEB4C8" center style={{ position: 'absolute', bottom: 40, left: 24, right: 24 }}>
        {content('partner.splash.tagline')}
      </T>
    </View>
  );
}

/* ------------------------------------------------------------------- Login */

export function LoginScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { session, dispatch } = usePartnerStore();
  useAppConfig();
  const photo = pictureSource(content('partner.login.image'));
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const clean = phone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(clean)) {
      setError('Enter a valid 10-digit mobile number');
      return;
    }
    setError('');
    setBusy(true);
    let resendAfter = 30;
    try {
      resendAfter = (await authApi.sendOtp(clean)).data.resendAfter;
    } catch (e) {
      const err = e as ApiError;
      if (err.code !== 'OTP_COOLDOWN') {
        setError(err.fieldErrors?.phone || err.message);
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    // A different number on this phone starts with a clean slate.
    if (session.phone && session.phone !== clean) dispatch({ type: 'LOGOUT', now: Date.now() });
    dispatch({ type: 'LOGIN_PHONE', phone: clean });
    nav.navigate('Otp', { phone: clean, resendAfter });
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.white }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 32, paddingHorizontal: 20, paddingBottom: insets.bottom + 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <LifelineMark size={40} />
          <View>
            <Wordmark size={18} />
            <T size={12} color={colors.muted} w="semibold">
              {content('partner.brand.tag')}
            </T>
          </View>
        </View>
        {photo ? <Image source={photo} style={{ width: '100%', height: 160, borderRadius: radius.xl, marginTop: 24 }} resizeMode="cover" /> : null}

        <T w="extrabold" size={26} style={{ marginTop: photo ? 24 : 36 }}>
          {content('partner.login.title')}
        </T>
        <T size={14} color={colors.muted} lh={21} style={{ marginTop: 6, marginBottom: 24 }}>
          {content('partner.login.text')}
        </T>

        <Field
          label="Mobile number"
          placeholder="10-digit number"
          keyboardType="phone-pad"
          maxLength={10}
          value={phone}
          onChangeText={(t) => {
            setPhone(t.replace(/\D/g, ''));
            setError('');
          }}
          onSubmitEditing={submit}
          error={error}
          left={
            <View style={{ paddingRight: 10, borderRightWidth: 1, borderRightColor: colors.line }}>
              <T w="bold" size={15}>
                +91
              </T>
            </View>
          }
        />
        <Button title="Get OTP" onPress={submit} loading={busy} style={{ marginTop: 16 }} disabled={phone.length < 10} />

        <View style={{ flex: 1, justifyContent: 'flex-end', marginTop: 32 }}>
          <T size={11.5} color={colors.muted} center lh={17}>
            {content('partner.login.terms')}
          </T>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/* --------------------------------------------------------------------- OTP */

export function OtpScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { session, dispatch } = usePartnerStore();
  const phone: string = route.params?.phone ?? session.phone;
  const [otp, setOtp] = useState('');
  const [wait, setWait] = useState<number>(route.params?.resendAfter ?? 30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const verify = async (code: string) => {
    if (code.length < 6 || busy) return;
    setBusy(true);
    setError('');
    try {
      const { user } = await authApi.verifyOtp(phone, code);
      const role = (user.roles.find((r) => r === 'vendor' || r === 'caretaker') ?? 'vendor') as PartnerRole;
      dispatch({ type: 'VERIFY_OTP', role });
      // Route from the server's record (details filled, KYC approved…), not this device's session: an
      // already-approved partner signing in on a new device must not be sent back to onboarding.
      const signedIn = { ...session, isLoggedIn: true, role };
      const kyc = await partnerApi.me().catch(() => null);
      if (kyc) dispatch({ type: 'KYC_SYNC', kyc, now: Date.now() });
      nav.reset({ index: 0, routes: [{ name: homeRouteFor(kyc ? sessionFromServer(signedIn, kyc) : signedIn) }] });
    } catch (e) {
      const err = e as ApiError;
      // First sign-in: choose vendor or caretaker; the same code finishes sign-in there.
      if (err.code === 'ROLE_REQUIRED') nav.navigate('RoleSelection', { phone, code });
      else {
        setError(err.fieldErrors?.code || err.message);
        setOtp('');
      }
    } finally {
      setBusy(false);
    }
  };

  // A real text goes out on every tap now, so block a second one while the first is in flight.
  const [resending, setResending] = useState(false);
  const [sent, setSent] = useState(false);

  const resend = async () => {
    if (resending) return;
    setResending(true);
    setError('');
    try {
      setWait((await authApi.sendOtp(phone)).data.resendAfter);
      setSent(true);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setResending(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar border={false} />
      <View style={{ paddingHorizontal: 20 }}>
        <T w="extrabold" size={24}>
          Enter the code
        </T>
        <T size={14} color={colors.muted} lh={21} style={{ marginTop: 6, marginBottom: 28 }}>
          Sent by SMS to +91 {phone.slice(0, 5)} {phone.slice(5)}.{' '}
          <T w="bold" size={14} color={colors.teal} onPress={() => nav.goBack()}>
            Change
          </T>
        </T>
        <OtpBoxes
          length={6}
          value={otp}
          onChange={(v) => {
            setOtp(v);
            if (v.length === 6) verify(v);
          }}
        />
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          {wait > 0 ? (
            <T size={13} color={colors.muted}>
              {sent ? 'Code sent again. ' : ''}Resend code in 0:{wait < 10 ? `0${wait}` : wait}
            </T>
          ) : (
            <T w="bold" size={13} color={resending ? colors.muted : colors.teal} onPress={resend}>
              {resending ? 'Sending…' : 'Resend code'}
            </T>
          )}
        </View>
        {error ? (
          <T size={13} color={colors.redText} center lh={18} style={{ marginTop: 20 }}>
            {error}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------- Role choice */

/** Icon and colour of each choice. Titles, texts and pictures come from content('partner.choice.cards'). */
const LOOK: Record<PartnerRole, { Icon: typeof Pill; tint: typeof service.medicine }> = {
  vendor: { Icon: Pill, tint: service.medicine },
  caretaker: { Icon: HeartPulse, tint: service.nursing },
};

export function RoleSelectionScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { session, dispatch } = usePartnerStore();
  useAppConfig();
  const [role, setRole] = useState<PartnerRole>(session.role ?? 'vendor');
  const [busy, setBusy] = useState(false);
  const pending: { phone: string; code: string } | undefined = route.params?.code ? route.params : undefined;

  const confirm = async () => {
    if (!pending) {
      dispatch({ type: 'SELECT_ROLE', role });
      nav.navigate('BasicDetails');
      return;
    }
    setBusy(true);
    try {
      await authApi.verifyOtp(pending.phone, pending.code, role);
      dispatch({ type: 'VERIFY_OTP', role });
      nav.reset({ index: 0, routes: [{ name: 'BasicDetails' }] });
    } catch (e) {
      Alert.alert('Could not continue', (e as ApiError).message, [{ text: 'OK', onPress: () => nav.reset({ index: 0, routes: [{ name: 'Login' }] }) }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title={content('partner.choice.title')} onBack={() => nav.reset({ index: 0, routes: [{ name: 'Login' }] })} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        {content('partner.choice.cards').map((card) => {
          const key = card.id as PartnerRole;
          const r = LOOK[key];
          const on = role === key;
          const picture = pictureSource(card.image);
          return (
            <Pressable
              key={key}
              onPress={() => setRole(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: on ? 2 : 1, borderColor: on ? r.tint.fg : colors.line, padding: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: r.tint.bg, alignItems: 'center', justifyContent: 'center' }}>
                  {picture ? <Image source={picture} style={{ width: 40, height: 40 }} resizeMode="contain" /> : <r.Icon size={22} color={r.tint.fg} />}
                </View>
                <View style={{ flex: 1 }}>
                  <T w="extrabold" size={16}>
                    {card.title}
                  </T>
                  <T size={12.5} color={colors.muted}>
                    {card.text}
                  </T>
                </View>
                {on ? <CheckCircle2 size={22} color={r.tint.fg} /> : <View style={styles.radio} />}
              </View>
              <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, gap: 6 }}>
                {card.points.map((p) => (
                  <View key={p} style={{ flexDirection: 'row', gap: 8 }}>
                    <T size={13} color={r.tint.fg}>
                      •
                    </T>
                    <T size={13} color={colors.ink2} style={{ flex: 1 }}>
                      {p}
                    </T>
                  </View>
                ))}
              </View>
            </Pressable>
          );
        })}
        <T size={12} color={colors.muted} lh={18} style={{ paddingHorizontal: 4 }}>
          {content('partner.choice.note')}
        </T>
      </ScrollView>
      <View style={{ padding: 16, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line }}>
        <Button title="Continue" loading={busy} onPress={confirm} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  demo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.md, borderWidth: 1.5, backgroundColor: colors.white },
  demoIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.lineStrong },
});
