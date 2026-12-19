import React, { useMemo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  ShieldCheck,
} from 'lucide-react-native';
import T from './T';
import type { Earnings, LedgerKind } from '../api/earnings';
import { R } from '../theme/deliveryTheme';
import { rupees } from '../utils/format';

/* ----------------------------------------------------- EarningsSummaryCard */

export function EarningsSummaryCard({
  label,
  value,
  sublabel,
  icon,
  tone = 'mint',
}: {
  label: string;
  value: string;
  sublabel?: string;
  icon: React.ReactNode;
  tone?: 'mint' | 'blue' | 'navy' | 'success';
}) {
  const iconBg =
    tone === 'blue' ? R.blueSoft : tone === 'navy' ? '#E8EDF7' : R.mint;
  return (
    <View
      style={{
        flex: 1,
        minWidth: 140,
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 14,
        boxShadow: R.shadowCard,
      }}>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: iconBg,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 10,
        }}>
        {icon}
      </View>
      <T w="bold" size={11} color={R.textSecondary} style={{ letterSpacing: 0.4 }}>
        {label}
      </T>
      <T
        w="extrabold"
        size={21}
        color={R.text}
        numberOfLines={1}
        style={{ marginTop: 3, fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
      {sublabel ? (
        <T size={11} color={R.textSecondary} numberOfLines={1} style={{ marginTop: 2 }}>
          {sublabel}
        </T>
      ) : null}
    </View>
  );
}

/* --------------------------------------------------------- EarningsChart */

export type ChartPeriod = 'daily' | 'weekly' | 'monthly';

type BarPoint = {
  key: string;
  label: string;
  fullLabel: string;
  amount: number;
};

function buildSeries(data: Earnings, period: ChartPeriod): BarPoint[] {
  if (period === 'daily') {
    return (data.days ?? []).map((d) => {
      const dt = new Date(d.date);
      return {
        key: d.date,
        label: dt.toLocaleDateString('en-IN', { weekday: 'short' }),
        fullLabel: dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
        amount: d.amount,
      };
    });
  }

  const earningEntries = (data.entries ?? []).filter((e) => e.kind === 'earning');

  if (period === 'weekly') {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekMs = 7 * 86400000;
    return [3, 2, 1, 0].map((offset) => {
      const end = todayStart + 86400000 - offset * weekMs;
      const start = end - weekMs;
      const amount = earningEntries
        .filter((e) => {
          const ts = Date.parse(e.at);
          return ts >= start && ts < end;
        })
        .reduce((sum, e) => sum + e.amount, 0);
      const startDate = new Date(start);
      const endDate = new Date(end - 86400000);
      const fmt = (dt: Date) => dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      return {
        key: `w-${offset}`,
        label: offset === 0 ? 'This wk' : `${offset}w ago`,
        fullLabel: `${fmt(startDate)} – ${fmt(endDate)}`,
        amount,
      };
    });
  }

  // Monthly (last 4 calendar months including current)
  const now = new Date();
  return [3, 2, 1, 0].map((offset) => {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const amount = earningEntries
      .filter((e) => {
        const dt = new Date(e.at);
        return dt.getFullYear() === y && dt.getMonth() === m;
      })
      .reduce((sum, e) => sum + e.amount, 0);
    return {
      key: `${y}-${m}`,
      label: d.toLocaleDateString('en-IN', { month: 'short' }),
      fullLabel: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      amount,
    };
  });
}

export function EarningsChart({ data }: { data: Earnings }) {
  const [period, setPeriod] = useState<ChartPeriod>('daily');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const series = useMemo(() => buildSeries(data, period), [data, period]);
  const max = Math.max(...series.map((s) => s.amount), 1);
  const activePoint =
    series.find((s) => s.key === selectedKey) ?? series[series.length - 1] ?? null;

  return (
    <View
      style={{
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 16,
        boxShadow: R.shadowCard,
      }}>
      {/* Title & timeframe switch */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <View>
          <T w="bold" size={15.5} color={R.text}>
            Earnings overview
          </T>
          {activePoint ? (
            <T size={12} color={R.textSecondary} style={{ marginTop: 2 }}>
              {activePoint.fullLabel}:{' '}
              <T w="bold" size={12} color={R.teal}>
                {rupees(activePoint.amount)}
              </T>
            </T>
          ) : null}
        </View>

        <View
          style={{
            flexDirection: 'row',
            backgroundColor: R.surfaceSoft,
            borderRadius: R.radiusPill,
            padding: 3,
            borderWidth: 1,
            borderColor: R.border,
          }}>
          {(
            [
              ['daily', 'Daily'],
              ['weekly', 'Weekly'],
              ['monthly', 'Monthly'],
            ] as const
          ).map(([key, label]) => {
            const active = period === key;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  setPeriod(key);
                  setSelectedKey(null);
                }}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 5,
                  borderRadius: R.radiusPill,
                  backgroundColor: active ? R.teal : 'transparent',
                }}>
                <T w="bold" size={11.5} color={active ? '#FFFFFF' : R.textSecondary}>
                  {label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Interactive bars */}
      <View style={{ height: 152, flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 18 }}>
        {series.map((item) => {
          const isActive = activePoint?.key === item.key;
          const pct = Math.max(8, Math.round((item.amount / max) * 100));
          return (
            <Pressable
              key={item.key}
              onPress={() => setSelectedKey(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`${item.fullLabel}: ${rupees(item.amount)}`}
              style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' }}>
              <T
                size={10}
                w={isActive ? 'bold' : 'medium'}
                color={isActive ? R.teal : R.textSecondary}
                numberOfLines={1}
                style={{ marginBottom: 6, fontVariant: ['tabular-nums'] }}>
                {item.amount > 0 ? rupees(item.amount) : '₹0'}
              </T>
              <View style={{ width: '100%', maxWidth: 34, height: 96, justifyContent: 'flex-end', alignItems: 'center' }}>
                <View
                  style={{
                    backgroundImage: isActive
                      ? `linear-gradient(180deg, ${R.teal} 0%, ${R.success} 100%)`
                      : `linear-gradient(180deg, ${R.mint} 0%, #CBEFE5 100%)`,
                    borderWidth: 1,
                    borderColor: isActive ? R.tealDark : R.mintBorder,
                  }}
                />
              </View>
              <T
                size={11}
                w={isActive ? 'bold' : 'medium'}
                color={isActive ? R.text : R.textSecondary}
                style={{ marginTop: 8 }}>
                {item.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/* --------------------------------------------------------- TransactionItem */

const TX_META: Record<
  LedgerKind,
  { title: string; badge: string; bg: string; fg: string }
> = {
  earning: { title: 'Medicine delivery earning', badge: 'Earned', bg: '#DCFCE7', fg: '#15803D' },
  cash_collected: { title: 'Cash collected at door', badge: 'COD Cash', bg: '#FFEDD5', fg: '#C2410C' },
  payout: { title: 'Bank transfer payout', badge: 'Paid Out', bg: '#EEF3FF', fg: '#2455D6' },
  adjustment: { title: 'Account adjustment', badge: 'Adjusted', bg: '#F1F5F6', fg: '#475569' },
};

export function TransactionItem({
  tx,
}: {
  tx: Earnings['entries'][number];
}) {
  const meta = TX_META[tx.kind] || TX_META.adjustment;
  const positive = tx.amount > 0;
  const formattedTime = new Date(tx.at).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderRadius: 18,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 14,
        boxShadow: R.shadowCard,
      }}>
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 14,
          backgroundColor: positive ? R.mint : R.surfaceSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {positive ? (
          <ArrowDownLeft size={18} color={R.teal} />
        ) : (
          <ArrowUpRight size={18} color={R.textSecondary} />
        )}
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <T w="bold" size={13.5} color={R.text} numberOfLines={1}>
            {tx.bookingCode ? tx.bookingCode : meta.title}
          </T>
          <View
            style={{
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: R.radiusPill,
              backgroundColor: meta.bg,
            }}>
            <T w="bold" size={10} color={meta.fg}>
              {meta.badge}
            </T>
          </View>
        </View>
        <T size={11.5} color={R.textSecondary} numberOfLines={2} style={{ marginTop: 3 }}>
          {tx.kind === 'earning' && tx.gross != null
            ? `Delivery fee ${rupees(tx.gross)} − ${tx.commissionPercent ?? 0}% platform fee · `
            : tx.note
            ? `${tx.note} · `
            : tx.bookingCode
            ? `${meta.title} · `
            : ''}
          {formattedTime}
        </T>
      </View>

      <T
        w="extrabold"
        size={15}
        color={positive ? R.success : R.text}
        style={{ fontVariant: ['tabular-nums'] }}>
        {positive ? '+' : '−'}
        {rupees(Math.abs(tx.amount))}
      </T>
    </View>
  );
}

/* ----------------------------------------------------- DriverProfileHeader */

export function DriverProfileHeader({
  name,
  phone,
  partnerStatus,
  photoSource,
  vehicleSummary,
  completedCount,
}: {
  name: string;
  phone: string;
  partnerStatus?: string;
  photoSource?: any;
  vehicleSummary?: string;
  completedCount: number;
}) {
  const verified = partnerStatus === 'approved';
  const initials = (name || 'Rider')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <View
      style={{
        borderRadius: R.radiusCard,
        backgroundColor: R.card,
        borderWidth: 1,
        borderColor: R.border,
        padding: 18,
        boxShadow: R.shadowCard,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {photoSource ? (
          <Image
            source={photoSource}
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              borderWidth: 2,
              borderColor: R.mint,
            }}
          />
        ) : (
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              backgroundColor: R.mint,
              borderWidth: 2,
              borderColor: R.mintBorder,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <T w="extrabold" size={22} color={R.teal}>
              {initials}
            </T>
          </View>
        )}

        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="extrabold" size={19} color={R.text} numberOfLines={1}>
            {name}
          </T>
          <T size={13} color={R.textSecondary} style={{ marginTop: 2 }}>
            {phone ? `+91 ${phone}` : 'Registered Medical Rider'}
          </T>

          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: R.radiusPill,
                backgroundColor: verified ? R.mint : '#FEF3C7',
              }}>
              {verified ? (
                <ShieldCheck size={12} color={R.teal} />
              ) : (
                <Clock size={12} color="#B45309" />
              )}
              <T w="bold" size={11} color={verified ? R.tealDark : '#B45309'}>
                {verified ? 'Verified Medical Rider' : 'Verification Pending'}
              </T>
            </View>
          </View>
        </View>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 14,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: R.border,
          gap: 10,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
          <CheckCircle2 size={14} color={R.teal} />
          <T size={12} color={R.textBody} w="medium" numberOfLines={1}>
            {vehicleSummary || 'Two-wheeler Medical Courier'}
          </T>
        </View>
        <T w="bold" size={12} color={R.teal}>
          {completedCount} Delivered
        </T>
      </View>
    </View>
  );
}

/* --------------------------------------------------------- ProfileMenuItem */

export function ProfileMenuItem({
  icon,
  title,
  subtitle,
  badge,
  danger,
  last,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  badge?: string;
  danger?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }: { pressed: boolean }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 14,
        backgroundColor: pressed ? R.bg : R.card,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: R.border,
      })}>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 12,
          backgroundColor: danger ? R.errorSoft : R.mintSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {icon}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={14} color={danger ? R.error : R.text} numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T size={12} color={R.textSecondary} numberOfLines={1} style={{ marginTop: 2 }}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {badge ? (
        <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.radiusPill, backgroundColor: R.mint }}>
          <T w="bold" size={11} color={R.tealDark}>
            {badge}
          </T>
        </View>
      ) : null}
      <ChevronRight size={17} color={danger ? R.error : R.textSecondary} />
    </Pressable>
  );
}
