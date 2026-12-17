import React, { useCallback, useState } from 'react';
import { View, FlatList, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Package } from 'lucide-react-native';
import { AppBar, Card } from '../../components/ui';
import T from '../../components/T';
import { colors } from '../../theme';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { rupees } from '../../utils/format';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

/** The rider's finished deliveries (the Trips tab, for riders). */
export default function DeliveriesListScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const { history, loadHistory } = useDeliveryStore();
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await loadHistory();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Deliveries" />
      <FlatList
        data={history}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: 16, paddingBottom: safeBottom + 110, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', paddingTop: 60, gap: 10 }}>
            <Package size={36} color={colors.faint} />
            <T size={14} color={colors.muted} center>
              Your finished deliveries will show here.
            </T>
          </View>
        }
        renderItem={({ item }) => (
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
              <T w="bold" size={15}>
                {item.orderCode || item.code}
              </T>
              <T w="bold" size={15} color={colors.greenText}>
                {rupees(item.earning ?? item.deliveryFee)}
              </T>
            </View>
            <T size={13} color={colors.ink2}>
              {item.pickup?.name || 'Pharmacy'} → {item.drop?.area || item.drop?.city || 'Customer'}
            </T>
            <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
              {when(item.pickedUpAt)} · {item.collectAmount > 0 ? `Cash ${rupees(item.collectAmount)}` : 'Paid in app'}
            </T>
          </Card>
        )}
      />
    </View>
  );
}
