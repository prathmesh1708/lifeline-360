import React, { useCallback, useState } from 'react';
import { View, ScrollView, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Building, CheckCircle2, Clock, ShieldCheck } from 'lucide-react-native';
import { AppBar, Badge, Button, Card, Field } from '../../components/ui';
import T from '../../components/T';
import { colors } from '../../theme';
import { rupees } from '../../utils/format';
import { useDriverStore } from '../../store/DriverStore';
import { partnerApi } from '../../api/partner';
import { earningsApi, type Earnings } from '../../api/earnings';
import { ApiError } from '../../api/client';

const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export default function PayoutsScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const { kyc, applyKyc, isRider } = useDriverStore();
  const bank = kyc?.partner.bank;
  const [data, setData] = useState<Earnings | null>(null);
  const [editing, setEditing] = useState(!bank?.last4);
  const [form, setForm] = useState({ holder: bank?.holder ?? '', bankName: bank?.bankName ?? '', ifsc: bank?.ifsc ?? '', accountNumber: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await earningsApi.get(isRider ? '/partner' : '/driver'));
    } catch {}
  }, [isRider]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const saveBank = async () => {
    setBusy(true);
    setErrors({});
    try {
      applyKyc(await partnerApi.updateBank({ ...form, ifsc: form.ifsc.trim().toUpperCase(), accountNumber: form.accountNumber.trim() }));
      setEditing(false);
      setForm((f) => ({ ...f, accountNumber: '' }));
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fieldErrors || { _form: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="Bank & Payouts" />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <T w="extrabold" size={20} style={{ marginBottom: 4 }}>
          Bank account
        </T>
        <T size={13} color={colors.muted} style={{ marginBottom: 16 }}>
          Lifeline 360 sends your earnings here by bank transfer.
        </T>

        {editing ? (
          <View style={{ marginBottom: 20 }}>
            <Field label="Account holder name" value={form.holder} onChangeText={(t) => setForm({ ...form, holder: t })} autoCapitalize="characters" error={errors.holder} />
            <Field label="Bank name" value={form.bankName} onChangeText={(t) => setForm({ ...form, bankName: t })} error={errors.bankName} />
            <Field label="IFSC" value={form.ifsc} onChangeText={(t) => setForm({ ...form, ifsc: t.toUpperCase() })} autoCapitalize="characters" maxLength={11} placeholder="HDFC0001234" error={errors.ifsc} />
            <Field label="Account number" value={form.accountNumber} onChangeText={(t) => setForm({ ...form, accountNumber: t.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={18} error={errors.accountNumber} />
            {errors._form ? (
              <T size={13} color={colors.redText} style={{ marginBottom: 8 }}>
                {errors._form}
              </T>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
              <ShieldCheck size={14} color={colors.teal} />
              <T size={12} color={colors.muted} style={{ flex: 1 }}>
                Stored encrypted. Only the last 4 digits are ever shown again.
              </T>
            </View>
            <Button title="Save bank account" loading={busy} onPress={saveBank} />
            {bank?.last4 ? <Button title="Cancel" variant="outline" style={{ marginTop: 8 }} onPress={() => setEditing(false)} /> : null}
          </View>
        ) : (
          <Card style={{ backgroundColor: colors.surface2, borderColor: colors.lineStrong, marginBottom: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Building size={22} color={colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={15}>
                  {bank?.bankName}
                </T>
                <T size={12} color={colors.muted}>
                  {bank?.holder} · IFSC {bank?.ifsc} · •••• {bank?.last4}
                </T>
              </View>
            </View>
            <Button title="Change bank account" variant="outline" style={{ marginTop: 12 }} onPress={() => setEditing(true)} />
          </Card>
        )}

        <T w="extrabold" size={16} style={{ marginBottom: 4 }}>
          Payouts
        </T>
        <T size={13} color={colors.muted} style={{ marginBottom: 12 }}>
          Balance {rupees(data?.balance ?? 0)}
          {data?.pendingPayouts ? ` · ${rupees(data.pendingPayouts)} on the way` : ''}
        </T>
        {data && !data.payouts.length ? (
          <T size={13} color={colors.muted}>
            No payouts yet. Our finance team pays out your balance regularly.
          </T>
        ) : null}
        {(data?.payouts ?? []).map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            {p.status === 'paid' ? <CheckCircle2 size={20} color={colors.green} /> : <Clock size={20} color={colors.amber} />}
            <View style={{ flex: 1 }}>
              <T w="bold" size={14}>
                {rupees(p.amount)} to •••• {p.bankLast4}
              </T>
              <T size={12} color={colors.muted}>
                {p.status === 'paid' ? `Paid ${when(p.paidAt)} · Ref ${p.reference}` : p.status === 'pending' ? `Being processed · requested ${when(p.at)}` : `Cancelled · ${when(p.at)}`}
              </T>
            </View>
            <Badge label={p.status === 'paid' ? 'Paid' : p.status === 'pending' ? 'Processing' : 'Cancelled'} variant={p.status === 'paid' ? 'success' : p.status === 'pending' ? 'warning' : 'neutral'} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
