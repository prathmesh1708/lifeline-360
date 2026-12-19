import React, { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ChevronRight,
  CreditCard,
  Package,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react-native';
import { BarChart } from '../../components/driver-ui';
import { Badge, Card } from '../../components/ui';
import T from '../../components/T';
import { EmptyState, LoadingSkeleton, RiderFadeIn } from '../../components/delivery-ui';
import {
  EarningsChart,
  EarningsSummaryCard,
  TransactionItem,
} from '../../components/delivery-finance-profile-ui';
import { colors, radius } from '../../theme';
import { R } from '../../theme/deliveryTheme';
import { rupees } from '../../utils/format';
import { useDriverStore } from '../../store/DriverStore';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { earningsApi, LEDGER_TITLE, type Earnings } from '../../api/earnings';
import { errorText } from '../../api/partner';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

export default function EarningsScreen() {
  const { isRider } = useDriverStore();
  return isRider ? <RiderEarningsScreen /> : <AmbulanceEarningsScreen />;
}

/* ----------------------------------------------------- Medical Rider View */

function RiderEarningsScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { kyc } = useDriverStore();
  const { history, loadHistory } = useDeliveryStore();
  const [data, setData] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [e] = await Promise.all([earningsApi.get('/partner'), loadHistory()]);
      setData(e);
      setError('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [loadHistory]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const monthEarnings = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    return (data?.entries ?? [])
      .filter((e) => {
        if (e.kind !== 'earning') return false;
        const dt = new Date(e.at);
        return dt.getFullYear() === y && dt.getMonth() === m;
      })
      .reduce((s, e) => s + e.amount, 0);
  }, [data?.entries]);

  const bank = kyc?.partner.bank;
  const owes = (data?.balance ?? 0) < 0;

  return (
    <View style={{ flex: 1, backgroundColor: R.bg }}>
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + 14,
          paddingHorizontal: 16,
          paddingBottom: 14,
          backgroundColor: R.card,
          borderBottomWidth: 1,
          borderBottomColor: R.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}>
        <View style={{ flex: 1 }}>
          <T w="extrabold" size={22} color={R.text}>
            My Earnings
          </T>
          <T size={12.5} color={R.textSecondary} style={{ marginTop: 2 }}>
            Track your delivery income.
          </T>
        </View>
        <Pressable
          onPress={onRefresh}
          accessibilityLabel="Refresh earnings"
          style={({ pressed }: { pressed: boolean }) => ({
            width: 40,
            height: 40,
            borderRadius: 14,
            backgroundColor: R.bg,
            borderWidth: 1,
            borderColor: R.border,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.7 : 1,
          })}>
          <RefreshCw size={17} color={R.teal} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        {error ? (
          <View
            style={{
              borderRadius: 16,
              backgroundColor: R.errorSoft,
              padding: 12,
              borderWidth: 1,
              borderColor: '#FECACA',
            }}>
            <T w="semibold" size={13} color={R.error}>
              {error}
            </T>
          </View>
        ) : null}

        {loading && !data ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <>
            {/* 2x2 Summary Cards */}
            <RiderFadeIn delay={0.02}>
              <View style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <EarningsSummaryCard
                    label="Today's Earnings"
                    value={rupees(data?.today ?? 0)}
                    sublabel="Net rider share"
                    icon={<Wallet size={18} color={R.teal} />}
                    tone="mint"
                  />
                  <EarningsSummaryCard
                    label="This Week"
                    value={rupees(data?.week ?? 0)}
                    sublabel="Last 7 days"
                    icon={<TrendingUp size={18} color={R.blue} />}
                    tone="blue"
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <EarningsSummaryCard
                    label="This Month"
                    value={rupees(monthEarnings)}
                    sublabel={new Date().toLocaleDateString('en-IN', { month: 'long' })}
                    icon={<Calendar size={18} color={R.teal} />}
                    tone="mint"
                  />
                  <EarningsSummaryCard
                    label="Deliveries"
                    value={String(history.length)}
                    sublabel="Completed orders"
                    icon={<Package size={18} color={R.navy} />}
                    tone="navy"
                  />
                </View>
              </View>
            </RiderFadeIn>

            {/* Interactive Chart */}
            {data ? (
              <RiderFadeIn delay={0.07}>
                <EarningsChart data={data} />
              </RiderFadeIn>
            ) : null}

            {/* Balance & Bank Payout Card */}
            <RiderFadeIn delay={0.11}>
              <Pressable
                onPress={() => nav.navigate('Payouts')}
                accessibilityRole="button"
                style={({ pressed }: { pressed: boolean }) => ({
                  borderRadius: R.radiusCard,
                  padding: 18,
                  backgroundColor: R.navy,
                  backgroundImage: 'linear-gradient(135deg, #172554 0%, #0F3A4A 100%)',
                  boxShadow: R.shadowCard,
                  opacity: pressed ? 0.92 : 1,
                })}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Wallet size={18} color="#34D399" />
                    <T w="bold" size={13.5} color="#FFFFFF">
                      {owes ? 'Cash Balance Owed' : 'Available Payout Balance'}
                    </T>
                  </View>
                  <ChevronRight size={18} color="#94A3B8" />
                </View>

                <T
                  w="extrabold"
                  size={27}
                  color="#FFFFFF"
                  style={{ marginTop: 8, fontVariant: ['tabular-nums'] }}>
                  {rupees(Math.abs(data?.balance ?? 0))}
                </T>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <CreditCard size={14} color="#94A3B8" />
                  <T size={12} color="#CBD5E1" style={{ flex: 1 }} numberOfLines={1}>
                    {bank?.last4
                      ? `${bank.bankName} · A/C •••• ${bank.last4}`
                      : 'Tap to add your bank account for payouts'}
                    {data?.pendingPayouts ? ` · ${rupees(data.pendingPayouts)} pending` : ''}
                  </T>
                </View>
              </Pressable>
              {owes ? (
                <T size={12} color={R.textSecondary} style={{ marginTop: 8, paddingHorizontal: 4 }} lh={17}>
                  You collected more COD cash from customers than your earned fees. It automatically adjusts against future earnings.
                </T>
              ) : null}
            </RiderFadeIn>

            {/* Transaction History */}
            <RiderFadeIn delay={0.15}>
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <T w="bold" size={16} color={R.text}>
                    Transaction History
                  </T>
                  {data?.entries?.length ? (
                    <T size={12} color={R.textSecondary}>
                      {data.entries.length} record{data.entries.length === 1 ? '' : 's'}
                    </T>
                  ) : null}
                </View>

                {!data || data.entries.length === 0 ? (
                  <EmptyState
                    title="No earnings transactions yet"
                    subtitle="Completed pharmacy deliveries and bank payouts will appear here automatically."
                  />
                ) : (
                  <View style={{ gap: 10 }}>
                    {data.entries.map((tx) => (
                      <TransactionItem key={tx.id} tx={tx} />
                    ))}
                  </View>
                )}
              </View>
            </RiderFadeIn>
          </>
        )}
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------ Ambulance Driver View */

function AmbulanceEarningsScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { kyc } = useDriverStore();
  const [data, setData] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await earningsApi.get('/driver'));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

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
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: 12,
          backgroundColor: colors.white,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        }}>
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }>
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

        <Pressable
          onPress={() => nav.navigate('Payouts')}
          accessibilityRole="button"
          style={({ pressed }) => [
            {
              backgroundColor: colors.navy,
              borderRadius: radius.lg,
              padding: 16,
              marginBottom: 16,
              opacity: pressed ? 0.85 : 1,
            },
          ]}>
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
          <View
            key={tx.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.white,
              padding: 14,
              borderRadius: radius.md,
              marginBottom: 8,
              borderWidth: 1,
              borderColor: colors.line,
            }}>
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: tx.amount > 0 ? colors.greenSoft : colors.surface2,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 12,
              }}>
              {tx.amount > 0 ? (
                <ArrowDownLeft size={18} color={colors.green} />
              ) : (
                <ArrowUpRight size={18} color={colors.muted} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={14} numberOfLines={1}>
                {LEDGER_TITLE[tx.kind]}
                {tx.bookingCode ? ` · ${tx.bookingCode}` : ''}
              </T>
              <T size={12} color={colors.muted} numberOfLines={2}>
                {tx.kind === 'earning' && tx.gross != null
                  ? `Fare ${rupees(tx.gross)} − ${tx.commissionPercent}% commission · `
                  : tx.note
                  ? `${tx.note} · `
                  : ''}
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
