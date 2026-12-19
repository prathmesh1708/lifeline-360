import React, { useCallback, useEffect, useState } from 'react';
import { Linking, View, ScrollView, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Clock, ShieldCheck, PhoneCall, AlertTriangle, Ban } from 'lucide-react-native';
import { AppBar, Button, Card } from '../../components/ui';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { driverHelpline, telLink } from '../../api/help';

/** How often to re-check while waiting for the admin's decision. */
const POLL_MS = 30000;

export default function KycPendingScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const { kyc, refreshKyc, isRider } = useDriverStore();
  const [refreshing, setRefreshing] = useState(false);
  const status = kyc?.partner.status;

  // Check now and every 30 s while this screen is open; push notifications replace this in Phase 10.
  useFocusEffect(
    useCallback(() => {
      refreshKyc();
      const t = setInterval(refreshKyc, POLL_MS);
      return () => clearInterval(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  useEffect(() => {
    if (status === 'approved') nav.reset({ index: 0, routes: [{ name: 'WelcomeApproved' }] });
  }, [status, nav]);

  const sentBack = status === 'rejected';
  const suspended = status === 'suspended';

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="KYC Status" onBack={() => nav.navigate('DocumentList')} />
      <ScrollView
        contentContainerStyle={{ padding: 24, alignItems: 'center', paddingBottom: safeBottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refreshKyc(); setRefreshing(false); }} />}>
        <View
          style={{
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: sentBack || suspended ? colors.redSoft : colors.amberSoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 20,
            marginBottom: 20,
          }}>
          {suspended ? <Ban size={42} color={colors.red} /> : sentBack ? <AlertTriangle size={42} color={colors.red} /> : <Clock size={42} color={colors.amber} />}
        </View>

        <T w="extrabold" size={22} center style={{ marginBottom: 8 }}>
          {suspended ? 'Account Suspended' : sentBack ? 'Changes Needed' : 'Verification in Progress'}
        </T>
        <T size={14} color={colors.muted} center lh={22} style={{ marginBottom: 20 }}>
          {suspended
            ? kyc?.partner.rejectionReason || 'Contact dispatch support for details.'
            : sentBack
              ? kyc?.partner.rejectionReason || 'Some documents need to be uploaded again.'
              : 'Your documents are with the Lifeline 360 fleet team. We will let you know here as soon as they are checked.'}
        </T>

        {sentBack ? (
          <Button title="Fix documents" onPress={() => nav.navigate('DocumentList')} style={{ width: '100%', marginBottom: 16 }} />
        ) : !suspended ? (
          <Card style={{ width: '100%', backgroundColor: colors.surface2, marginBottom: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <ShieldCheck size={18} color={colors.teal} />
              <T w="bold" size={14}>
                What happens next?
              </T>
            </View>
            <T size={12} color={colors.muted} lh={18}>
              1. The fleet team checks each document.{'\n'}
              2. If anything needs fixing, you will see it here.{'\n'}
              {isRider ? '3. Once approved, you can go online and receive medicine deliveries.' : '3. Once approved, you can go online and receive emergency trips.'}
            </T>
          </Card>
        ) : null}

        <Button
          title="Call Dispatch Support"
          variant="outline"
          icon={<PhoneCall size={18} color={colors.teal} />}
          onPress={() => Linking.openURL(telLink(driverHelpline())).catch(() => {})}
          style={{ width: '100%' }}
        />
      </ScrollView>
    </View>
  );
}
