/**
 * Pharmacy business analytics (web only) — the vendor "Analytics" tab.
 *
 * Replaces the shared EarningsScreen for pharmacies, and keeps everything that
 * screen did: the settlement balance, the withdraw action (REQUEST_PAYOUT) and
 * the transactions list. Every figure is derived from the real partner ledger
 * (`ledger.vendor`) and the real orders in the store — nothing is invented.
 *
 * Caretakers still get screens/shared/AccountScreens#EarningsScreen.
 */
import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from '@/modules/app-kit/rn';
import { useNavigation } from '@/modules/app-kit/navigation';
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgePercent,
  CalendarDays,
  CheckCircle2,
  Landmark,
  Pill,
  Receipt,
  ShoppingBag,
} from 'lucide-react';
import { Field, T, rupees } from '../../ui';
import { formatDate, formatDayTime, isoDate, startOfDay } from '../../ui/utils/format';
import { earningsSummary, useNow, usePartnerStore } from '../../store/PartnerStore';
import { LedgerEntry, VendorOrder } from '../../store/types';
import { COMMISSION } from '../../data/seed';
import { P } from '../../theme/pharmacyTheme';
import {
  OrderStatusTabs,
  PharmFadeIn,
  PharmacyBarChart,
  PharmacyButton,
  PharmacyCard,
  PharmacyEmptyState,
  PharmacyTabHeader,
  RevenueSummaryCard,
  SectionHeading,
  ShareBars,
} from '../../components/pharmacy-ui';

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type RangeKey = 'today' | '7d' | '30d' | 'custom';

/** Parses a YYYY-MM-DD typed by the partner; undefined when it isn't a real date. */
function parseDay(value: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const at = new Date(`${value}T00:00:00`).getTime();
  return Number.isFinite(at) ? at : undefined;
}

export function VendorAnalyticsScreen() {
  const nav = useNavigation<any>();
  const now = useNow(30000);
  const { ledger, orders, vendorProfile, notifications, session, dispatch } = usePartnerStore();
  const list = ledger.vendor;
  const s = earningsSummary(list, now);
  const bank = vendorProfile.bank;
  const unread = notifications.filter((n) => !n.read && (n.role === 'all' || n.role === session.role)).length;

  const [range, setRange] = useState<RangeKey>('7d');
  const [fromText, setFromText] = useState(isoDate(now - 6 * DAY));
  const [toText, setToText] = useState(isoDate(now));

  const period = useMemo(() => {
    const today = startOfDay(now);
    if (range === 'today') return { from: today, to: today + DAY, label: 'Today' };
    if (range === '7d') return { from: today - 6 * DAY, to: today + DAY, label: 'Last 7 days' };
    if (range === '30d') return { from: today - 29 * DAY, to: today + DAY, label: 'Last 30 days' };
    const from = parseDay(fromText);
    const to = parseDay(toText);
    if (from == null || to == null || to < from) return null;
    return { from, to: to + DAY, label: `${formatDate(from)} – ${formatDate(to)}` };
  }, [range, fromText, toText, now]);

  const inWindow = (at: number) => !!period && at >= period.from && at < period.to;
  const entries = list.filter((e) => e.kind !== 'payout' && inWindow(e.at));
  const windowOrders = orders.filter((o) => inWindow(o.completedAt ?? o.placedAt));

  const sum = (rows: LedgerEntry[], k: 'gross' | 'net' | 'commission') => rows.reduce((t, e) => t + e[k], 0);

  /**
   * A delivered order leaves the live `orders` list but keeps its ledger credit,
   * so completed orders are counted from the ledger and the rest from the live
   * list. Counting both from `orders` would under-report a busy week as zero.
   */
  const completedCount = entries.filter((e) => e.kind === 'order').length;
  const completed = windowOrders.filter((o) => o.status === 'completed');
  const cancelled = windowOrders.filter((o) => o.status === 'rejected');
  const pipeline = windowOrders.filter((o) => ['new', 'quote_sent', 'packing', 'ready'].includes(o.status));
  const totalCount = completedCount + pipeline.length + cancelled.length;

  /* Charts: three named windows, each over the real ledger. */
  const dailySeries = useMemo(() => {
    const today = startOfDay(now);
    return Array.from({ length: 7 }, (_, i) => {
      const from = today - (6 - i) * DAY;
      const rows = list.filter((e) => e.kind !== 'payout' && e.at >= from && e.at < from + DAY);
      return { label: new Date(from).toLocaleDateString(undefined, { weekday: 'short' }), amount: sum(rows, 'gross'), active: i === 6 };
    });
  }, [list, now]);

  const weeklySeries = useMemo(() => {
    const today = startOfDay(now);
    return Array.from({ length: 4 }, (_, i) => {
      const from = today - (3 - i) * 7 * DAY - 6 * DAY;
      const rows = list.filter((e) => e.kind !== 'payout' && e.at >= from && e.at < from + 7 * DAY);
      return { label: i === 3 ? 'This wk' : `W${i + 1}`, amount: sum(rows, 'net'), active: i === 3 };
    });
  }, [list, now]);

  const monthlySeries = useMemo(() => {
    const d = new Date(now);
    return Array.from({ length: 6 }, (_, i) => {
      const start = new Date(d.getFullYear(), d.getMonth() - (5 - i), 1).getTime();
      const end = new Date(d.getFullYear(), d.getMonth() - (4 - i), 1).getTime();
      const rows = list.filter((e) => e.kind !== 'payout' && e.at >= start && e.at < end);
      return { label: MONTHS[new Date(start).getMonth()], amount: sum(rows, 'net'), active: i === 5 };
    });
  }, [list, now]);

  /* Best sellers: units sold per medicine across delivered orders in the window. */
  const bestSellers = useMemo(() => {
    const tally = new Map<string, { name: string; units: number; value: number }>();
    for (const o of completed) {
      for (const i of o.items) {
        if (i.unavailable) continue;
        const cur = tally.get(i.name) ?? { name: i.name, units: 0, value: 0 };
        cur.units += i.qty;
        cur.value += i.qty * i.price;
        tally.set(i.name, cur);
      }
    }
    return [...tally.values()].sort((a, b) => b.units - a.units).slice(0, 5);
  }, [completed]);

  /* Status distribution, over the orders the pharmacy actually has in the window. */
  const statusRows = useMemo(() => {
    const count = (match: VendorOrder['status'][]) => windowOrders.filter((o) => match.includes(o.status)).length;
    return [
      { label: 'Completed', value: completedCount, color: P.success },
      { label: 'In progress', value: count(['packing', 'ready']), color: P.violet },
      { label: 'Awaiting action', value: count(['new', 'quote_sent']), color: P.blue },
      { label: 'Rejected / missed', value: count(['rejected']), color: P.error },
    ];
  }, [windowOrders, completedCount]);

  /** This calendar month's sales, before the Lifeline fee. */
  const monthGross = useMemo(() => {
    const d = new Date(now);
    const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    return sum(list.filter((e) => e.kind !== 'payout' && e.at >= start), 'gross');
  }, [list, now]);

  const recent = [...list].sort((a, b) => b.at - a.at).slice(0, 6);
  const windowSales = sum(entries, 'gross');
  const windowFee = sum(entries, 'commission');
  const windowNet = sum(entries, 'net');

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyTabHeader
        title="Analytics"
        subtitle={`Settled every Monday to ${bank.bank} ••${bank.last4}`}
        unread={unread}
        onOpenNotifications={() => nav.navigate('Notifications')}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 14 }}>
        {/* Date filter */}
        <View style={{ gap: 12 }}>
          <OrderStatusTabs
            layoutId="pharmacy-analytics-range"
            tabs={[
              { key: 'today', label: 'Today' },
              { key: '7d', label: 'Last 7 days' },
              { key: '30d', label: 'Last 30 days' },
              { key: 'custom', label: 'Custom range' },
            ]}
            active={range}
            onChange={(k) => setRange(k as RangeKey)}
          />
          {range === 'custom' ? (
            <PharmacyCard style={{ padding: 14, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <CalendarDays size={15} color={P.teal} strokeWidth={2.2} />
                <T w="bold" size={12.5} color={P.text}>
                  Pick the dates
                </T>
              </View>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Field label="From (YYYY-MM-DD)" value={fromText} onChangeText={setFromText} style={{ flex: 1 }} />
                <Field label="To (YYYY-MM-DD)" value={toText} onChangeText={setToText} style={{ flex: 1 }} />
              </View>
              {!period ? (
                <T size={12} color={P.errorText}>
                  Enter two real dates, with the end on or after the start.
                </T>
              ) : null}
            </PharmacyCard>
          ) : null}
        </View>

        {!period ? null : (
          <>
            {/* Headline for the chosen range */}
            <PharmFadeIn>
              <PharmacyCard style={{ padding: 16 }}>
                <T w="semibold" size={12} color={P.textSecondary}>
                  {period.label} · sales
                </T>
                <T w="extrabold" size={29} color={P.text} style={{ marginTop: 2 }}>
                  {rupees(windowSales)}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <ArrowUpRight size={14} color={P.successText} strokeWidth={2.4} />
                    <T w="semibold" size={12} color={P.successText}>
                      {rupees(windowNet)} after fee
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <ArrowDownRight size={14} color={P.textSecondary} strokeWidth={2.4} />
                    <T w="semibold" size={12} color={P.textSecondary}>
                      {rupees(windowFee)} Lifeline fee
                    </T>
                  </View>
                </View>
              </PharmacyCard>
            </PharmFadeIn>

            {/* Summary cards */}
            <PharmFadeIn delay={0.04}>
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <RevenueSummaryCard
                    label="Today’s sales"
                    value={rupees(s.todayGross)}
                    note={`${s.todayJobs} orders`}
                    icon={<Receipt size={14} color={P.teal} strokeWidth={2.3} />}
                  />
                  <RevenueSummaryCard
                    label="Weekly sales"
                    value={rupees(s.weekGross)}
                    note="last 7 days"
                    accent={P.blue}
                    icon={<CalendarDays size={14} color={P.blue} strokeWidth={2.3} />}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <RevenueSummaryCard
                    label="Monthly sales"
                    value={rupees(monthGross)}
                    note="this calendar month"
                    accent={P.violet}
                    icon={<BadgePercent size={14} color={P.violet} strokeWidth={2.3} />}
                  />
                  <RevenueSummaryCard
                    label={`Lifeline fee (${COMMISSION.vendor * 100}%)`}
                    value={rupees(windowFee)}
                    note={period.label.toLowerCase()}
                    accent={P.warning}
                    icon={<BadgePercent size={14} color={P.warning} strokeWidth={2.3} />}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <RevenueSummaryCard
                    label="Total orders"
                    value={String(totalCount)}
                    note={period.label.toLowerCase()}
                    icon={<ShoppingBag size={14} color={P.teal} strokeWidth={2.3} />}
                  />
                  <RevenueSummaryCard
                    label="Completed"
                    value={String(completedCount)}
                    note={`${cancelled.length} rejected / missed`}
                    accent={P.success}
                    icon={<CheckCircle2 size={14} color={P.success} strokeWidth={2.3} />}
                  />
                </View>
              </View>
            </PharmFadeIn>

            {/* Charts */}
            <PharmFadeIn delay={0.08}>
              <PharmacyCard style={{ padding: 16, gap: 12 }}>
                <SectionHeading title="Daily sales" />
                <T size={11.5} color={P.textSecondary} style={{ marginTop: -6 }}>
                  Last 7 days, before the Lifeline fee
                </T>
                <PharmacyBarChart data={dailySeries} height={140} />
              </PharmacyCard>
            </PharmFadeIn>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PharmacyCard style={{ flex: 1, minWidth: 0, padding: 14, gap: 10 }}>
                <T w="extrabold" size={14} color={P.text}>
                  Weekly revenue
                </T>
                <T size={11} color={P.textSecondary} style={{ marginTop: -6 }}>
                  4 weeks, after fee
                </T>
                <PharmacyBarChart data={weeklySeries} height={100} accent={P.blue} />
              </PharmacyCard>
              <PharmacyCard style={{ flex: 1, minWidth: 0, padding: 14, gap: 10 }}>
                <T w="extrabold" size={14} color={P.text}>
                  Monthly revenue
                </T>
                <T size={11} color={P.textSecondary} style={{ marginTop: -6 }}>
                  6 months, after fee
                </T>
                <PharmacyBarChart data={monthlySeries} height={100} accent={P.violet} />
              </PharmacyCard>
            </View>

            <PharmFadeIn delay={0.1}>
              <PharmacyCard style={{ padding: 16, gap: 14 }}>
                <SectionHeading title="Order status" />
                {totalCount ? (
                  <ShareBars rows={statusRows} total={totalCount} />
                ) : (
                  <T size={12.5} color={P.textSecondary} lh={18}>
                    No orders in {period.label.toLowerCase()}.
                  </T>
                )}
              </PharmacyCard>
            </PharmFadeIn>

            <PharmFadeIn delay={0.12}>
              <PharmacyCard style={{ padding: 16, gap: 14 }}>
                <SectionHeading title="Best-selling medicines" />
                {bestSellers.length ? (
                  <ShareBars
                    rows={bestSellers.map((b, i) => ({
                      label: b.name,
                      value: b.units,
                      color: [P.teal, P.blue, P.violet, P.success, P.warning][i % 5],
                      note: `${b.units} · ${rupees(b.value)}`,
                    }))}
                    total={bestSellers[0].units}
                  />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Pill size={18} color={P.textFaint} strokeWidth={2} />
                    <T size={12.5} color={P.textSecondary} style={{ flex: 1 }} lh={18}>
                      Delivered orders in this range will rank your medicines here.
                    </T>
                  </View>
                )}
              </PharmacyCard>
            </PharmFadeIn>
          </>
        )}

        {/* Settlement — kept from the shared earnings screen */}
        <PharmacyCard style={{ padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: P.mint, alignItems: 'center', justifyContent: 'center' }}>
            <Landmark size={19} color={P.teal} strokeWidth={2} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={12} color={P.textSecondary} w="semibold">
              Balance to be settled
            </T>
            <T w="extrabold" size={19} color={P.text}>
              {rupees(Math.max(0, s.balance))}
            </T>
          </View>
          <PharmacyButton
            title="Withdraw"
            variant="secondary"
            disabled={s.balance <= 0}
            style={{ minHeight: 42, paddingHorizontal: 16 }}
            onPress={() =>
              Alert.alert(
                'Withdraw now?',
                `${rupees(s.balance)} will be sent to ${bank.bank} ••${bank.last4}. Early withdrawals are free twice a month.`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Withdraw', onPress: () => dispatch({ type: 'REQUEST_PAYOUT', now: Date.now() }) },
                ],
              )
            }
          />
        </PharmacyCard>

        <PharmacyCard style={{ paddingHorizontal: 15, paddingTop: 14, paddingBottom: 4 }}>
          <SectionHeading title="Transactions" action="See all" onAction={() => nav.navigate('Transactions')} />
          {recent.length ? (
            recent.map((e, i) => <LedgerRow key={e.id} e={e} now={now} last={i === recent.length - 1} />)
          ) : (
            <T size={12.5} color={P.textSecondary} style={{ paddingVertical: 14 }}>
              Your settlements and order credits will appear here.
            </T>
          )}
        </PharmacyCard>

        {!list.length ? (
          <PharmacyEmptyState
            title="No sales yet"
            text="Accept your first order and your sales, charts and settlements fill in here."
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

/** One ledger line: what it was, when, and what it added to the balance. */
function LedgerRow({ e, last, now }: { e: LedgerEntry; last?: boolean; now: number }) {
  const payout = e.kind === 'payout';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: P.borderSoft,
      }}>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          backgroundColor: payout ? P.blueSoft : P.mint,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {payout ? <Landmark size={16} color={P.blue} strokeWidth={2.2} /> : <ShoppingBag size={16} color={P.teal} strokeWidth={2.2} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={13.5} color={P.text} numberOfLines={1}>
          {e.title}
        </T>
        <T size={11.5} color={P.textSecondary} numberOfLines={1}>
          {e.ref} · {formatDayTime(e.at, now)}
        </T>
      </View>
      <T w="bold" size={13.5} color={e.net >= 0 ? P.successText : P.textBody}>
        {e.net >= 0 ? '+' : '−'}
        {rupees(Math.abs(e.net))}
      </T>
    </View>
  );
}

/** Kept for parity with the shared screen's named export. */
export const VendorEarningsScreen = VendorAnalyticsScreen;
