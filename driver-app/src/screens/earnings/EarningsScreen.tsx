import React, { useCallback, useState } from 'react';
import { View, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, CreditCard, Wallet } from 'lucide-react-native';
import { BarChart } from '../../components/driver-ui';
import { Badge, Card } from '../../components/ui';
import T from '../../components/T';
import { colors, radius } from '../../theme';
import { rupees } from '../../utils/format';
import { useDriverStore } from '../../store/DriverStore';
import { earningsApi, LEDGER_TITLE, type Earnings } from '../../api/earnings';
import { errorText } from '../../api/partner';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function EarningsScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { kyc, isRider } = useDriverStore();
  const [data, setData] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await earningsApi.get(isRider ? '/partner' : '/driver'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [isRider]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const chart = (data?.days ?? []).map((d, i, all) => ({
    label: new Date(d.date).toLocaleDateString('en-IN', { weekday: 'short' }),
    amount: d.amount,
    active: i === all.length - 1,
  }));
  const bank = kyc?.partner.bank;
  const owes = (data?.balance ?? 0) < 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <T size={12} color={colors.muted}>
          Last 7 days
        </T>
        <T w="extrabold" size={26} color={colors.teal}>
          {rupees(data?.week ?? 0)}
        </T>
        <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
          Today {rupees(data?.today ?? 0)} · your share after Lifeline 360 commission
        </T>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {error ? (
          <T size={13} color={colors.redText} style={{ marginBottom: 12 }}>
            {error}
          </T>
        ) : null}

        <Card style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <T w="bold" size={15}>
              Daily earnings
            </T>
            <Badge label="Last 7 days" variant="info" />
          </View>
          {chart.length ? <BarChart data={chart} height={140} /> : <T size={13} color={colors.muted}>Loading…</T>}
        </Card>

        {/* Balance + bank */}
        <Pressable
          onPress={() => nav.navigate('Payouts')}
          accessibilityRole="button"
          style={({ pressed }) => [{ backgroundColor: colors.navy, borderRadius: radius.lg, padding: 16, marginBottom: 16, opacity: pressed ? 0.85 : 1 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Wallet size={18} color={colors.teal} />
              <T w="bold" size={14} color={colors.white}>
                {owes ? 'You owe Lifeline 360' : 'Balance to be paid to you'}
              </T>
            </View>
            <ChevronRight size={18} color={colors.navyMuted} />
          </View>
          <T w="extrabold" size={24} color={colors.white}>
            {rupees(Math.abs(data?.balance ?? 0))}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <CreditCard size={14} color={colors.navyMuted} />
            <T size={12} color={colors.navyMuted}>
              {bank?.last4 ? `${bank.bankName} · A/C •••• ${bank.last4}` : 'Add your bank account to get paid'}
              {data?.pendingPayouts ? ` · ${rupees(data.pendingPayouts)} on the way` : ''}
            </T>
          </View>
        </Pressable>
        {owes ? (
          <T size={12} color={colors.muted} style={{ marginTop: -8, marginBottom: 16 }} lh={17}>
            You collected more cash from customers than you earned. It is taken from your next earnings.
          </T>
        ) : null}

        <T w="extrabold" size={16} style={{ marginBottom: 12 }}>
          Recent activity
        </T>
        {data && !data.entries.length ? (
          <T size={13} color={colors.muted}>
            Completed trips appear here.
          </T>
        ) : null}
        {(data?.entries ?? []).map((tx) => (
          <View key={tx.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, padding: 14, borderRadius: radius.md, marginBottom: 8, borderWidth: 1, borderColor: colors.line }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: tx.amount > 0 ? colors.greenSoft : colors.surface2, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              {tx.amount > 0 ? <ArrowDownLeft size={18} color={colors.green} /> : <ArrowUpRight size={18} color={colors.muted} />}
            </View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={14} numberOfLines={1}>
                {LEDGER_TITLE[tx.kind]}
                {tx.bookingCode ? ` · ${tx.bookingCode}` : ''}
              </T>
              <T size={12} color={colors.muted} numberOfLines={2}>
                {tx.kind === 'earning' && tx.gross != null ? `Fare ${rupees(tx.gross)} − ${tx.commissionPercent}% commission · ` : tx.note ? `${tx.note} · ` : ''}
                {when(tx.at)}
              </T>
            </View>
            <T w="bold" size={15} color={tx.amount > 0 ? colors.green : colors.ink}>
              {tx.amount > 0 ? '+' : '−'}
              {rupees(Math.abs(tx.amount))}
            </T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
