import React from 'react';
import { View, ScrollView, Alert, Linking, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ShieldAlert, PhoneCall, Radio, AlertOctagon, HelpCircle } from 'lucide-react-native';
import { AppBar, Card, Button } from '../../components/ui';
import T from '../../components/T';
import { colors } from '../../theme';
import { useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';
import { driverHelpline, telLink } from '../../api/help';

export default function SosControlScreen() {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const nav = useNavigation<any>();
  useAppConfig();
  const points = content('driver.sos.points');

  const handleCallSOS = () => {
    Linking.openURL(telLink(driverHelpline())).catch(() => {
      Alert.alert(content('driver.sos.title'), `Call ${driverHelpline()} for Lifeline 360 Control Room assistance.`);
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title="SOS Control Room" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 24 }}>
        <View style={{ alignItems: 'center', marginVertical: 20 }}>
          <View
            style={{
              width: 80,
              height: 80,
              borderRadius: 40,
              backgroundColor: colors.redSoft,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            }}>
            <ShieldAlert size={44} color={colors.red} />
          </View>
          <T w="extrabold" size={22} color={colors.redText} center>
            {content('driver.sos.title')}
          </T>
          <T size={13} color={colors.muted} center style={{ marginTop: 4 }}>
            {content('driver.sos.text')}
          </T>
        </View>

        {points.length ? (
          <Card style={{ backgroundColor: colors.surface2, borderColor: colors.lineStrong, marginBottom: 20 }}>
            <T w="bold" size={14} style={{ marginBottom: 6 }}>
              When to trigger an SOS:
            </T>
            <T size={12} color={colors.muted} lh={18}>
              {points.map((p) => `• ${p}`).join('\n')}
            </T>
          </Card>
        ) : null}

        <Button
          title={`CALL CONTROL ROOM (${driverHelpline()})`}
          variant="danger"
          size="lg"
          icon={<PhoneCall size={20} color={colors.white} />}
          onPress={handleCallSOS}
          style={{ width: '100%', height: 56, marginBottom: 12 }}
        />

        <Button
          title="Return to Console"
          variant="outline"
          onPress={() => nav.goBack()}
          style={{ width: '100%' }}
        />
      </ScrollView>
    </View>
  );
}

