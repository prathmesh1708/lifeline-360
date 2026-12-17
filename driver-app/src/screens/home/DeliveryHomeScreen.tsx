import React from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Package, ArrowRight, Wallet, Radio } from 'lucide-react-native';
import { LifelineMark, Wordmark } from '../../components/brand';
import T from '../../components/T';
import { Card } from '../../components/ui';
import { OnlineToggle, StatTile } from '../../components/driver-ui';
import { colors } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { firstName, greeting, rupees } from '../../utils/format';

const isToday = (iso: string | null) => Boolean(iso) && new Date(iso as string).toDateString() === new Date().toDateString();

/** Home tab for a medicine delivery rider: online switch, the delivery in hand, today's tally. */
export default function DeliveryHomeScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { profile } = useDriverStore();
  const { online, toggleOnline, job, history, busy } = useDeliveryStore();
  const today = history.filter((d) => isToday(d.pickedUpAt));
  const earned = today.reduce((s, d) => s + (d.earning ?? d.deliveryFee ?? 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: insets.bottom + 110 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <LifelineMark size={34} />
          <Wordmark />
        </View>
        <T size={13} color={colors.muted}>
          {greeting()},
        </T>
        <T w="extrabold" size={22} style={{ marginBottom: 16 }}>
          {firstName(profile.name)}
        </T>

        <OnlineToggle isOnline={online} onToggle={toggleOnline} disabled={busy || job?.status === 'picked_up'} />
        <T size={12} color={colors.muted} style={{ marginTop: 8, marginBottom: 16 }}>
          {online ? 'You will be offered packed orders from pharmacies near you.' : 'Go online to start receiving medicine deliveries.'}
        </T>

        {job ? (
          <Pressable onPress={() => nav.navigate('ActiveDelivery')}>
            <Card style={{ backgroundColor: colors.tealTint, borderColor: colors.tealLine, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Package size={22} color={colors.teal} />
                <View style={{ flex: 1 }}>
                  <T w="bold" size={15} color={colors.tealDark}>
                    {job.status === 'assigned' ? 'Pick up from the pharmacy' : 'On the way to the customer'}
                  </T>
                  <T size={12} color={colors.tealDeep}>
                    {job.orderCode || job.code} · {job.status === 'assigned' ? job.pickup?.name : job.drop?.area}
                  </T>
                </View>
                <ArrowRight size={18} color={colors.teal} />
              </View>
            </Card>
          </Pressable>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <StatTile label="Deliveries today" value={String(today.length)} icon={<Radio size={16} color={colors.teal} />} />
          </View>
          <View style={{ flex: 1 }}>
            <StatTile label="Earned today" value={rupees(earned)} icon={<Wallet size={16} color={colors.teal} />} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
