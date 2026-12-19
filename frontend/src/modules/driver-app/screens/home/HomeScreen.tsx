import React, { useState } from 'react';
import { View, ScrollView, Pressable } from '@/modules/app-kit/rn';
import { useNavigation } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { Star, Clock, Flame, ArrowRight, Radio, Activity, Wallet, Ambulance } from 'lucide-react';
import { LifelineMark, Wordmark } from '../../components/brand';
import T from '../../components/T';
import { useDriverStore } from '../../store/DriverStore';
import { rupees } from '../../utils/format';
import { AvailabilityCard, D, MiniStat, ShiftCard, StandbyZoneCard } from './DashboardParts';
import DeliveryHomeScreen from './DeliveryHomeScreen';
import BannerCarousel from '../../components/BannerCarousel';
import { useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';

/**
 * Driver dashboard (web). Enhanced layout over the same data and actions as the
 * mobile app's Home screen: everything comes from DriverStore.
 */
export default function HomeScreen() {
  const { isRider } = useDriverStore();
  // Medicine delivery riders get their own home; ambulance drivers the dashboard below.
  return isRider ? <DeliveryHomeScreen /> : <AmbulanceHomeScreen />;
}

function AmbulanceHomeScreen() {
  useAppConfig();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { profile, isOnline, toggleOnline, todayStats, activeTrip, kyc } = useDriverStore();

  // Visual feedback while the existing toggle talks to the server and starts/stops GPS.
  const [toggling, setToggling] = useState(false);
  const onToggle = async () => {
    if (toggling) return;
    setToggling(true);
    try {
      await toggleOnline();
    } finally {
      setToggling(false);
    }
  };

  // The driver's base area from onboarding, falling back to the default standby zone.
  const zone = [kyc?.partner.area, kyc?.partner.city].filter(Boolean).join(', ') || 'Indiranagar';
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <View style={{ flex: 1, backgroundColor: D.bg, backgroundImage: 'linear-gradient(180deg, #E3F3F1 0px, #F5F8FA 240px)' }}>
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 15,
              backgroundColor: D.card,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: D.border,
              boxShadow: '0px 4px 12px rgba(15, 23, 42, 0.06)',
            }}>
            <LifelineMark size={30} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Wordmark size={19} />
            <T size={12.5} color={D.muted} numberOfLines={2} style={{ marginTop: 2 }}>
              {profile.vehicleType} Ambulance · {profile.vehiclePlate}
            </T>
          </View>
        </View>
        <View
          accessibilityLabel={`Rating ${profile.rating ? profile.rating.toFixed(1) : 'New'}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            height: 32,
            paddingHorizontal: 11,
            borderRadius: 999,
            backgroundColor: '#FFFBEB',
            borderWidth: 1,
            borderColor: '#FDE68A',
          }}>
          <Star size={14} color="#F59E0B" fill="#F59E0B" />
          <T w="bold" size={13} color="#92400E">
            {profile.rating ? profile.rating.toFixed(1) : 'New'}
          </T>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {/* Active trip banner while an emergency is running */}
        {activeTrip.stage !== 'IDLE' ? (
          <Pressable
            onPress={() => nav.navigate('ActiveTrip')}
            style={({ pressed }: { pressed: boolean }) => ({
              backgroundColor: '#DC2626',
              backgroundImage: 'linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)',
              borderRadius: 20,
              padding: 16,
              marginBottom: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: '0px 10px 24px rgba(220, 38, 38, 0.28)',
              opacity: pressed ? 0.9 : 1,
            })}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Activity size={18} color="#FFFFFF" />
                <T w="extrabold" size={14} color="#FFFFFF">
                  EMERGENCY TRIP IN PROGRESS
                </T>
              </View>
              <T size={12} color="#FFFFFF" style={{ opacity: 0.9 }} numberOfLines={1}>
                {activeTrip.request?.patientName} ({activeTrip.request?.condition})
              </T>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T w="bold" size={12} color="#DC2626">
                RESUME
              </T>
              <ArrowRight size={14} color="#DC2626" />
            </View>
          </Pressable>
        ) : null}

        {/* Online / offline */}
        <AvailabilityCard isOnline={isOnline} busy={toggling} onToggle={onToggle} />

        <BannerCarousel login="driver" style={{ marginTop: 16 }} />

        {/* Current standby zone */}
        <StandbyZoneCard isOnline={isOnline} zone={zone} />

        {/* Today's shift summary */}
        <View style={{ marginTop: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
            <T w="extrabold" size={17} color={D.text}>
              Today's Shift Summary
            </T>
            <T w="semibold" size={12} color={D.muted}>
              {today}
            </T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <ShiftCard tone="green" label="TODAY EARNINGS" value={rupees(todayStats.earningsTotal)} sub="Net after commission" Icon={Wallet} />
            <ShiftCard tone="blue" label="COMPLETED TRIPS" value={`${todayStats.tripsCount}`} sub="100% completion" Icon={Ambulance} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
            <MiniStat label="ONLINE TIME" value={todayStats.hoursOnline} sub="Current shift" Icon={Clock} color={D.teal} />
            <MiniStat label="ACCEPTANCE RATE" value={`${todayStats.acceptanceRate}%`} sub="High priority tier" Icon={Flame} color="#F59E0B" />
          </View>
        </View>

        {/* Dispatch status: requests arrive on their own while online */}
        <View
          style={{
            marginTop: 16,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: isOnline ? '#A7E3DC' : D.border,
            backgroundColor: isOnline ? '#E6F6F4' : D.card,
          }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: isOnline ? '#CDEDEA' : '#F1F5F9' }}>
            <Radio size={18} color={isOnline ? D.teal : D.muted} />
          </View>
          <View style={{ flex: 1 }}>
            <T w="bold" size={13} color={isOnline ? '#0B6B65' : D.text}>
              {activeTrip.stage !== 'IDLE' ? 'On an emergency trip' : isOnline ? 'Waiting for emergency requests' : 'You are offline'}
            </T>
            <T size={11.5} color={D.muted} style={{ marginTop: 1 }}>
              {content('driver.ambulance.waiting')}
            </T>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
