import React, { useCallback, useState } from 'react';
import { View, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { FileText } from 'lucide-react-native';
import { AppBar, Button, Badge } from '../../components/ui';
import RegistrationNote from '../../components/RegistrationNote';
import T from '../../components/T';
import { colors, radius } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { errorText, isoToDmy, type DocState } from '../../api/partner';

const BADGE: Record<DocState, { label: string; variant: 'neutral' | 'success' | 'warning' | 'danger' }> = {
  missing: { label: 'Upload', variant: 'neutral' },
  pending: { label: 'In review', variant: 'warning' },
  approved: { label: 'Verified', variant: 'success' },
  rejected: { label: 'Re-upload', variant: 'danger' },
  expired: { label: 'Expired', variant: 'danger' },
};

export default function DocumentListScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { kyc, refreshKyc, submitKyc, isRider } = useDriverStore();
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      refreshKyc();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const docs = kyc?.documents ?? [];
  const todo = docs.filter((d) => d.required && ['missing', 'rejected', 'expired'].includes(d.state)).length;
  const status = kyc?.partner.status;

  const submit = async () => {
    setBusy(true);
    setMessage('');
    try {
      await submitKyc();
      nav.replace('KycPending');
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="KYC Verification (Step 3/3)" />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: safeBottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refreshKyc(); setRefreshing(false); }} />}>
        {kyc?.partner.status === 'draft' ? <RegistrationNote step={3} resumed={route.params?.resumed} /> : null}
        <T w="extrabold" size={20} style={{ marginBottom: 4 }}>
          Mandatory Fleet Documents
        </T>
        <T size={13} color={colors.muted} style={{ marginBottom: 16 }}>
          {isRider ? 'All documents must be verified before you can take deliveries.' : 'All documents must be verified before you can accept emergency trips.'}
        </T>

        {status === 'rejected' && kyc?.partner.rejectionReason ? (
          <View style={{ backgroundColor: colors.redSoft, borderRadius: radius.md, padding: 12, marginBottom: 12 }}>
            <T w="bold" size={13} color={colors.redText}>
              Please fix and resend
            </T>
            <T size={12} color={colors.redText} style={{ marginTop: 2 }}>
              {kyc.partner.rejectionReason}
            </T>
          </View>
        ) : null}

        {!kyc ? (
          <T size={13} color={colors.muted}>
            Loading your documents… Pull down to retry if this takes long.
          </T>
        ) : null}

        {docs.map((doc) => {
          const badge = BADGE[doc.state];
          const expiry = isoToDmy(doc.document?.expiryDate);
          return (
            <Pressable
              key={doc.type}
              onPress={() => nav.navigate('DocumentUpload', { docId: doc.type, title: doc.title })}
              accessibilityRole="button"
              accessibilityLabel={`${doc.title}, ${badge.label}`}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  padding: 16,
                  backgroundColor: colors.white,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: doc.state === 'rejected' || doc.state === 'expired' ? colors.red : colors.line,
                  marginBottom: 10,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.md,
                  backgroundColor: doc.state === 'approved' ? colors.greenSoft : colors.tealTint,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 12,
                }}>
                <FileText size={20} color={doc.state === 'approved' ? colors.green : colors.teal} />
              </View>
              <View style={{ flex: 1, marginRight: 8 }}>
                <T w="bold" size={14} numberOfLines={1}>
                  {doc.title}
                  {doc.required ? '' : ' (optional)'}
                </T>
                <T size={12} color={doc.document?.rejectionReason ? colors.redText : colors.muted} numberOfLines={2} style={{ marginTop: 2 }}>
                  {doc.document?.rejectionReason || doc.description}
                </T>
                {expiry ? (
                  <T size={11} color={colors.teal} style={{ marginTop: 2 }}>
                    Expires: {expiry}
                  </T>
                ) : null}
              </View>
              <Badge label={badge.label} variant={badge.variant} />
            </Pressable>
          );
        })}

        {message ? (
          <T size={13} color={colors.redText} style={{ marginTop: 6 }}>
            {message}
          </T>
        ) : null}
        <View style={{ height: 16 }} />
        {status === 'pending' ? (
          <Button title="View verification status" onPress={() => nav.replace('KycPending')} />
        ) : (
          <Button
            title={todo ? `Upload ${todo} more document${todo > 1 ? 's' : ''}` : 'Submit for verification'}
            disabled={!kyc || todo > 0}
            loading={busy}
            onPress={submit}
          />
        )}
      </ScrollView>
    </View>
  );
}
