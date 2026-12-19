/**
 * Web-only Caretaker Home (Today tab) and Earnings tab: an enhanced layout
 * over exactly the same PartnerStore data, calculations and actions as the
 * mobile app's CaretakerTodayScreen (BookingScreens.tsx) and EarningsScreen
 * (AccountScreens.tsx). Those stay as the ported mobile screens; the vendor
 * role still uses EarningsScreen.
 *
 * This file is not in the mobile app, so the sync script never touches it:
 * when the mobile Today or Earnings screen changes, port the change here by hand.
 */
import React from 'react';
import { Pressable, ScrollView, Switch, View } from '@/modules/app-kit/rn';
import { useNavigation } from '@/modules/app-kit/navigation';
import { CalendarClock, CalendarDays, CalendarOff, ChartColumn, ChevronRight, Clock3, HeartPulse, Inbox, Landmark, MapPin, Star, Tags, Wallet } from 'lucide-react';
import { Avatar, Button, T, colors, greeting, rupees } from '../../ui';
import { formatDay, formatTime, isoDate } from '../../ui/utils/format';
import { bankLabel, earningsSummary, useNow, usePartnerStore } from '../../store/PartnerStore';
import { Booking } from '../../store/types';
import { SettlementNote, settlementOf } from '../../components/settlement';
import { mmss } from '../vendor/OrderScreens';
import BannerCarousel from '../../components/BannerCarousel';
import { useAppConfig } from '../../api/appConfig';
import { emptyScreen } from '../../api/content';
import { BookingCard } from './BookingScreens';
import { DashHeader, EmptyBookings, InfoChip, NavCard, StatStrip, StatusDot, TxnRow, WeeklyBars } from './DashboardParts';
import { CARD, P, PAGE, TINT } from './dashboardTokens';

/** Travel can start this long before the booking (same rule as CaretakerTodayScreen). */
const TRAVEL_WINDOW = 3 * 3600000;

const timeRange = (b: Booking) => `${formatTime(b.startAt)} – ${formatTime(b.startAt + b.hours * 3600000)}`;

/* ---------------------------------------------------------------- Home */

export function CaretakerHomeScreen() {
  const nav = useNavigation<any>();
  useAppConfig();
  const empty = emptyScreen('partner.caretaker.empty', 'today');
  const now = useNow();
  const { caretakerProfile: p, isAvailable, bookings, ledger, reviews, leaveDates, dispatch } = usePartnerStore();
  const week = earningsSummary(ledger.caretaker, now);
  const live = bookings.find((b) => b.status === 'in_progress' || b.status === 'on_the_way');
  const request = bookings.find((b) => b.status === 'requested');
  const upcoming = bookings.filter((b) => b.status === 'accepted').sort((a, b) => a.startAt - b.startAt);
  const next = upcoming[0];
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.stars, 0) / reviews.length : 0;
  const onLeave = leaveDates.includes(isoDate(now));

  return (
    <View style={PAGE}>
      <DashHeader
        logo
        title={`${greeting(new Date(now))}, ${p.fullName.split(' ')[0]}`}
        subtitle={isAvailable ? 'Available for new requests' : 'Not taking new requests'}
        lead={<StatusDot on={isAvailable} />}
        right={
          <Switch
            accessibilityLabel="Available for requests"
            value={isAvailable}
            onValueChange={(available) => dispatch({ type: 'SET_AVAILABLE', available, now: Date.now() })}
            trackColor={{ true: P.purple, false: '#CBD5E1' }}
            thumbColor={colors.white}
          />
        }
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24, gap: 14 }} showsVerticalScrollIndicator={false}>
        {onLeave ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: '#FFF8E6', borderWidth: 1, borderColor: '#FCE7B2' }}>
            <CalendarOff size={18} color="#B45309" />
            <T size={13} w="semibold" color="#92400E" style={{ flex: 1 }}>
              You’ve marked today as leave. New requests are only for your open days.
            </T>
          </View>
        ) : null}

        {request ? (
          <Pressable
            onPress={() => nav.navigate('BookingDetail', { id: request.id })}
            style={({ pressed }: { pressed: boolean }) => [
              CARD,
              { backgroundColor: '#FFF5F5', borderColor: '#FBD0D2', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, opacity: pressed ? 0.9 : 1 },
            ]}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.redSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Inbox size={19} color={colors.redText} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="bold" size={14} color={colors.redText} numberOfLines={1}>
                New request · {request.serviceName}
              </T>
              <T size={12.5} color={colors.redText} numberOfLines={1} style={{ marginTop: 1 }}>
                {request.area} · respond in {mmss(request.respondBy - now)}
              </T>
            </View>
            <ChevronRight size={18} color={colors.redText} />
          </Pressable>
        ) : null}

        {live ? (
          <Pressable
            onPress={() => nav.navigate(live.status === 'in_progress' ? 'ActiveService' : 'BookingDetail', { id: live.id })}
            style={({ pressed }: { pressed: boolean }) => ({
              borderRadius: 22,
              padding: 18,
              backgroundColor: P.purple,
              backgroundImage: 'linear-gradient(135deg, #635BDB 0%, #4338CA 100%)',
              boxShadow: '0px 12px 28px rgba(67, 56, 202, 0.28)',
              opacity: pressed ? 0.92 : 1,
            })}>
            <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 24, borderRadius: 12, backgroundColor: 'rgba(255, 255, 255, 0.16)' }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#A7F3D0' }} />
              <T w="bold" size={11} color="#FFFFFF" style={{ letterSpacing: 0.6 }}>
                {live.status === 'in_progress' ? 'SHIFT IN PROGRESS' : 'ON THE WAY'}
              </T>
            </View>
            <T w="extrabold" size={18} color="#FFFFFF" style={{ marginTop: 10 }}>
              {live.patientName} · {live.serviceName}
            </T>
            <T size={13} color="#E0DEFF" style={{ marginTop: 3 }}>
              {live.status === 'in_progress'
                ? `Started ${formatTime(live.startedAt ?? now)} · ${live.tasks.filter((t) => t.done).length}/${live.tasks.length} tasks done`
                : `${live.address}`}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 }}>
              <T w="bold" size={13.5} color="#FFFFFF">
                {live.status === 'in_progress' ? 'Open care checklist' : 'Check in at the address'}
              </T>
              <ChevronRight size={16} color="#FFFFFF" />
            </View>
          </Pressable>
        ) : next ? (
          <View style={[CARD, { padding: 16 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T w="bold" size={11.5} color={P.muted} style={{ letterSpacing: 0.6 }}>
                NEXT BOOKING
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, height: 24, borderRadius: 12, backgroundColor: P.purpleSoft }}>
                <CalendarDays size={12} color={P.purple} />
                <T w="bold" size={11.5} color={P.purple}>
                  {formatDay(next.startAt, now)}
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}>
              <Avatar name={next.patientName} size={46} tint={{ bg: P.purpleSoft, fg: P.indigo }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="extrabold" size={16} color={P.text} numberOfLines={1}>
                  {next.patientName}, {next.patientAge}
                </T>
                <T size={12.5} color={P.muted} numberOfLines={1}>
                  {next.serviceName} · {next.packageLabel}
                </T>
              </View>
              <T w="extrabold" size={16} color={P.teal}>
                {rupees(next.payout)}
              </T>
            </View>
            <View style={{ gap: 8, marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: '#F8FAFC' }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Clock3 size={15} color={P.muted} />
                <T size={13} color={P.text} style={{ flex: 1 }}>
                  {formatDay(next.startAt, now)}, {timeRange(next)}
                </T>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <MapPin size={15} color={P.muted} />
                <T size={13} color={P.text} style={{ flex: 1 }} numberOfLines={1}>
                  {next.address} · {next.distanceKm} km
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Button title="Details" variant="ghost" size="md" onPress={() => nav.navigate('BookingDetail', { id: next.id })} style={{ flex: 1, borderColor: P.border }} />
              <Button
                title="Start travel"
                size="md"
                disabled={next.startAt - now > TRAVEL_WINDOW}
                onPress={() => {
                  dispatch({ type: 'START_TRAVEL', id: next.id });
                  nav.navigate('BookingDetail', { id: next.id });
                }}
                style={{ flex: 1.3 }}
              />
            </View>
            {next.startAt - now > TRAVEL_WINDOW ? (
              <T size={11.5} color={P.muted} center style={{ marginTop: 8 }}>
                You can start travel 3 hours before the booking.
              </T>
            ) : null}
          </View>
        ) : (
          <EmptyBookings
            icon={<HeartPulse size={30} color={P.purple} strokeWidth={2.2} />}
            image={empty.image}
            title={empty.title}
            text={isAvailable ? empty.text : 'Switch on availability to receive requests.'}
          />
        )}

        <BannerCarousel login="caretaker" />

        <StatStrip
          items={[
            { label: 'This week', value: rupees(week.weekNet), Icon: Wallet, tint: TINT.teal },
            { label: 'Upcoming', value: String(upcoming.length), Icon: CalendarClock, tint: TINT.purple },
            { label: 'Rating', value: avg ? avg.toFixed(1) : '—', Icon: Star, tint: TINT.amber },
          ]}
        />

        {upcoming.length > 1 ? (
          <View style={{ gap: 10 }}>
            <T w="extrabold" size={16} color={P.text} style={{ marginTop: 4 }}>
              Later
            </T>
            {upcoming.slice(1, 4).map((b) => (
              <BookingCard key={b.id} b={b} now={now} onPress={() => nav.navigate('BookingDetail', { id: b.id })} />
            ))}
          </View>
        ) : null}

        <View style={{ gap: 12 }}>
          <NavCard title="Availability" sub="Weekly slots and leave days" Icon={CalendarDays} tint={TINT.purple} onPress={() => nav.navigate('Availability')} />
          <NavCard title="Services & rates" sub="What you offer and what it pays" Icon={Tags} tint={TINT.purple} onPress={() => nav.navigate('ServicesRates')} />
          <NavCard title="Ratings & reviews" sub={`${reviews.length} reviews from families`} Icon={Star} tint={TINT.amber} onPress={() => nav.navigate('Ratings')} />
        </View>
      </ScrollView>
    </View>
  );
}

/* ---------------------------------------------------------------- Earnings */

export function CaretakerEarningsScreen() {
  const nav = useNavigation<any>();
  const now = useNow(30000);
  const { session, ledger, balance, pendingPayouts, commissionPercent, vendorProfile, caretakerProfile } = usePartnerStore();
  const role = session.role ?? 'vendor';
  const list = ledger[role];
  const s = earningsSummary(list, now);
  const bank = role === 'vendor' ? vendorProfile.bank : caretakerProfile.bank;
  const recent = [...list].sort((a, b) => b.at - a.at).slice(0, 6);

  return (
    <View style={PAGE}>
      <DashHeader
        title="Earnings"
        subtitle="Paid out to"
        meta={<InfoChip icon={<Landmark size={13} color={P.purple} />} text={bankLabel(bank)} />}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24, gap: 14 }} showsVerticalScrollIndicator={false}>
        <View style={[CARD, { padding: 16 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semibold" size={12.5} color={P.muted}>
                Last 7 days, after Lifeline fee
              </T>
              <T w="extrabold" size={30} color={P.text} lh={38} style={{ marginTop: 4 }}>
                {rupees(s.weekNet)}
              </T>
            </View>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: P.mintSoft, alignItems: 'center', justifyContent: 'center' }}>
              <ChartColumn size={19} color={P.teal} strokeWidth={2.2} />
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: '#EEF2F6', marginTop: 14, marginBottom: 12 }} />
          <WeeklyBars data={s.days} />
        </View>

        <StatStrip
          items={[
            { label: 'Today', value: rupees(s.todayNet), sub: `${s.todayJobs} ${role === 'vendor' ? 'orders' : 'bookings'}` },
            { label: role === 'vendor' ? 'Week sales' : 'Families paid', value: rupees(s.weekGross), sub: 'last 7 days' },
            { label: commissionPercent == null ? 'Fee' : `Fee (${commissionPercent}%)`, value: rupees(s.weekCommission), sub: 'last 7 days' },
          ]}
        />

        <View style={[CARD, { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }]}>
          <View style={{ width: 48, height: 48, borderRadius: 15, backgroundColor: P.purpleSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Landmark size={22} color={P.purple} strokeWidth={2.1} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semibold" size={12.5} color={P.muted}>
              {settlementOf(balance).label}
            </T>
            <T w="extrabold" size={22} color={P.text} numberOfLines={1} style={{ marginTop: 2 }}>
              {settlementOf(balance).amount}
            </T>
            <SettlementNote balance={balance} pending={pendingPayouts} bank={bank} />
          </View>
        </View>

        <View style={[CARD, { paddingHorizontal: 16, paddingTop: 14, paddingBottom: recent.length ? 2 : 16 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T w="extrabold" size={16} color={P.text}>
              Transactions
            </T>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="See all transactions"
              onPress={() => nav.navigate('Transactions')}
              hitSlop={8}
              style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, opacity: pressed ? 0.7 : 1 })}>
              <T w="bold" size={13} color={P.teal}>
                See all
              </T>
              <ChevronRight size={15} color={P.teal} />
            </Pressable>
          </View>
          {recent.length ? (
            <View style={{ marginTop: 4 }}>
              {recent.map((e, i) => (
                <TxnRow key={e.id} e={e} now={now} last={i === recent.length - 1} />
              ))}
            </View>
          ) : (
            <T size={13} color={P.muted} style={{ marginTop: 8 }}>
              No transactions yet. Completed bookings and payouts show up here.
            </T>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
