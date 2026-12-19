/**
 * Web-only building blocks for the enhanced Caretaker Home and Earnings tabs
 * (DashboardScreens.tsx): header with notification bell, empty bookings state,
 * three-column summary strip, navigation cards, the 7-day earnings chart and
 * ledger rows. Presentation only — every value and handler comes from the
 * PartnerStore via the screens.
 */
import React from 'react';
import { Pressable, View } from '@/modules/app-kit/rn';
import { useNavigation } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { Bell, ChevronRight, FileText, Landmark, Star } from 'lucide-react';
import EmptyPicture from '../../components/EmptyPicture';
import { LifelineMark, T, rupees } from '../../ui';
import { formatDayTime } from '../../ui/utils/format';
import { usePartnerStore } from '../../store/PartnerStore';
import { LedgerEntry } from '../../store/types';
import { CARD, P, TINT, Tint } from './dashboardTokens';

/* ------------------------------------------------------------- Header */

/** Bell with the unread count; same count and destination as the app's TabHeader. */
export function NotificationBell() {
  const nav = useNavigation<any>();
  const { notifications, session } = usePartnerStore();
  const unread = notifications.filter((n) => !n.read && (n.role === 'all' || n.role === session.role)).length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      onPress={() => nav.navigate('Notifications')}
      hitSlop={4}
      style={({ pressed }: { pressed: boolean }) => ({
        width: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: P.card,
        borderWidth: 1,
        borderColor: P.border,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0px 2px 8px rgba(15, 23, 42, 0.06)',
        opacity: pressed ? 0.8 : 1,
      })}>
      <Bell size={19} color={P.text} strokeWidth={2} />
      {unread > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            paddingHorizontal: 4,
            backgroundColor: '#EF4444',
            borderWidth: 2,
            borderColor: P.card,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <T w="bold" size={9.5} color="#FFFFFF">
            {unread > 9 ? '9+' : unread}
          </T>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Tab header on the lavender wash: optional logo tile, title, a subtitle with
 * an optional leading element (status dot), an optional line below it (meta),
 * extra controls, then the bell.
 */
export function DashHeader({
  title,
  subtitle,
  lead,
  meta,
  logo,
  right,
}: {
  title: string;
  subtitle?: string;
  lead?: React.ReactNode;
  meta?: React.ReactNode;
  logo?: boolean;
  right?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {logo ? (
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            backgroundColor: P.card,
            borderWidth: 1,
            borderColor: P.border,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0px 4px 12px rgba(15, 23, 42, 0.06)',
          }}>
          <LifelineMark size={28} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="extrabold" size={logo ? 17 : 24} color={P.text} numberOfLines={2} lh={logo ? 22 : 30}>
          {title}
        </T>
        {subtitle ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            {lead}
            <T size={12.5} color={P.muted} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
              {subtitle}
            </T>
          </View>
        ) : null}
        {meta}
      </View>
      {right}
      <NotificationBell />
    </View>
  );
}

/** Small pill with an icon, e.g. the masked payout account under the Earnings title. */
export function InfoChip({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 8,
        height: 28,
        paddingHorizontal: 10,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 255, 255, 0.85)',
        borderWidth: 1,
        borderColor: P.border,
      }}>
      {icon}
      <T w="semibold" size={12} color={P.text} numberOfLines={1} style={{ flexShrink: 1, minWidth: 0 }}>
        {text}
      </T>
    </View>
  );
}

/** Availability dot; pulses while the caretaker is taking requests. */
export function StatusDot({ on }: { on: boolean }) {
  return (
    <View style={{ width: 8, height: 8, alignItems: 'center', justifyContent: 'center' }}>
      {on ? <View className="ll-ping" style={{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(16, 185, 129, 0.45)' }} /> : null}
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: on ? P.green : P.faint }} />
    </View>
  );
}

/* ------------------------------------------------------- Empty state */

/** Spacious "no bookings" card with soft purple/mint washes behind a heartbeat icon. */
export function EmptyBookings({ image, title, text, icon }: { image?: string; title: string; text: string; icon: React.ReactNode }) {
  return (
    <View style={[CARD, { overflow: 'hidden', alignItems: 'center', paddingVertical: 36, paddingHorizontal: 28 }]}>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: -90, right: -70, width: 230, height: 230, borderRadius: 115, backgroundImage: 'radial-gradient(circle, rgba(99, 91, 219, 0.13) 0%, rgba(99, 91, 219, 0) 70%)' }}
      />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', bottom: -100, left: -80, width: 230, height: 230, borderRadius: 115, backgroundImage: 'radial-gradient(circle, rgba(16, 185, 129, 0.11) 0%, rgba(16, 185, 129, 0) 70%)' }}
      />
      <EmptyPicture value={image}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: '#F5F4FE', alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: 68,
              height: 68,
              borderRadius: 34,
              backgroundColor: P.purpleSoft,
              backgroundImage: 'linear-gradient(140deg, #E7E5FB 0%, #DDF3EF 100%)',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0px 6px 16px rgba(99, 91, 219, 0.16)',
            }}>
            {icon}
          </View>
        </View>
      </EmptyPicture>
      <T w="extrabold" size={17} color={P.text} center style={{ marginTop: 18 }}>
        {title}
      </T>
      <T size={13.5} color={P.muted} center lh={20} style={{ marginTop: 6, maxWidth: 270 }}>
        {text}
      </T>
    </View>
  );
}

/* ------------------------------------------------------- Summary strip */

export type Stat = { label: string; value: string; sub?: string; Icon?: React.ComponentType<any>; tint?: Tint };

/** Three figures side by side in one card, split by inset dividers. */
export function StatStrip({ items }: { items: Stat[] }) {
  return (
    <View style={[CARD, { flexDirection: 'row', paddingVertical: 14 }]}>
      {items.map((s, i) => (
        <View key={s.label} style={{ flex: 1, minWidth: 0, paddingHorizontal: 10, borderLeftWidth: i ? 1 : 0, borderLeftColor: P.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {s.Icon && s.tint ? (
              <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: s.tint.bg, alignItems: 'center', justifyContent: 'center' }}>
                <s.Icon size={13} color={s.tint.fg} strokeWidth={2.4} />
              </View>
            ) : null}
            <T w="semibold" size={11.5} color={P.muted} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
              {s.label}
            </T>
          </View>
          <T w="extrabold" size={18} color={P.text} numberOfLines={1} style={{ marginTop: 8 }}>
            {s.value}
          </T>
          {s.sub ? (
            <T size={11} color={P.faint} numberOfLines={1} style={{ marginTop: 1 }}>
              {s.sub}
            </T>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------- Navigation card */

export function NavCard({ title, sub, Icon, tint, onPress }: { title: string; sub: string; Icon: React.ComponentType<any>; tint: Tint; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => [
        CARD,
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 14,
          transform: [{ scale: pressed ? 0.985 : 1 }],
          transition: 'transform 140ms ease',
        },
      ]}>
      <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: tint.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={21} color={tint.fg} strokeWidth={2.1} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="bold" size={15} color={P.text} numberOfLines={1}>
          {title}
        </T>
        <T size={12.5} color={P.muted} numberOfLines={1} style={{ marginTop: 2 }}>
          {sub}
        </T>
      </View>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
        <ChevronRight size={17} color={P.muted} />
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------- 7-day chart */

/**
 * Amount above a bar: full rupees, shortened ("₹12.3k") from ₹10,000 — or from
 * ₹1,000 when the columns are narrow (small phones) — so it fits the column.
 */
const barAmount = (n: number, narrow: boolean) => (n >= (narrow ? 1000 : 10000) ? `₹${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}k` : rupees(n));

/**
 * Vertical bars for the last 7 days: mint bars, today in a stronger teal.
 * `data` is earningsSummary().days, unchanged.
 */
export function WeeklyBars({ data, height = 168 }: { data: { label: string; amount: number; active?: boolean }[]; height?: number }) {
  const max = Math.max(...data.map((d) => d.amount), 1);
  const track = height - 50; // room for the amount above and the day label below
  const [width, setWidth] = React.useState(0);
  const narrow = width > 0 && width / data.length < 46;
  return (
    <View
      onLayout={(e: { nativeEvent: { layout: { width: number } } }) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="image"
      accessibilityLabel={`Daily earnings: ${data.map((d) => `${d.label} ${rupees(d.amount)}`).join(', ')}`}
      style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
      {data.map((d, i) => {
        const h = d.amount > 0 ? Math.max(10, (d.amount / max) * track) : 6;
        return (
          <View key={i} style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            <T w={d.active ? 'extrabold' : 'semibold'} size={10} color={d.active ? P.teal : P.muted} numberOfLines={1} style={{ marginBottom: 6 }}>
              {d.amount > 0 ? barAmount(d.amount, narrow) : '₹0'}
            </T>
            <View
              style={{
                width: '68%',
                maxWidth: 30,
                height: h,
                borderRadius: 8,
                backgroundColor: d.active ? P.teal : d.amount > 0 ? P.mint : '#EEF2F6',
                backgroundImage: d.active ? 'linear-gradient(180deg, #14B8A6 0%, #0F8B83 100%)' : 'none',
                boxShadow: d.active ? '0px 6px 14px rgba(15, 139, 131, 0.28)' : 'none',
                transition: 'height 400ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            />
            <View style={{ marginTop: 8, height: 22, paddingHorizontal: 7, borderRadius: 11, justifyContent: 'center', backgroundColor: d.active ? P.mintSoft : 'transparent' }}>
              <T w={d.active ? 'bold' : 'semibold'} size={11} color={d.active ? P.teal : P.muted}>
                {d.label}
              </T>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------- Ledger row */

/** One transaction: same fields as the app's ledger row (title, ref, time, net, fee). */
export function TxnRow({ e, now, last }: { e: LedgerEntry; now: number; last?: boolean }) {
  const payout = e.net < 0;
  const tint = payout ? TINT.indigo : e.kind === 'incentive' ? TINT.amber : TINT.green;
  const Icon = payout ? Landmark : e.kind === 'incentive' ? Star : FileText;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEF2F6' }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: tint.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={18} color={tint.fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" size={13.5} color={P.text} numberOfLines={1}>
          {e.title}
        </T>
        <T size={11.5} color={P.muted} numberOfLines={1} style={{ marginTop: 1 }}>
          {e.ref} · {formatDayTime(e.at, now)}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <T w="bold" size={14} color={payout ? P.text : '#059669'}>
          {payout ? `− ${rupees(-e.net)}` : `+ ${rupees(e.net)}`}
        </T>
        {e.commission ? (
          <T size={11} color={P.faint}>
            fee {rupees(e.commission)}
          </T>
        ) : null}
      </View>
    </View>
  );
}
