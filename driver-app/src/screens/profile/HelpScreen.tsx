import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, FileText, Mail, MessageCircle, Phone, ShieldCheck } from 'lucide-react-native';
import { AppBar, Card, ListRow } from '../../components/ui';
import LegalText from '../../components/LegalText';
import T from '../../components/T';
import { colors, radius } from '../../theme';
import { useDriverStore } from '../../store/DriverStore';
import { setting, useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';
import { driverHelpline, telLink, useFaqs, useLegalPage, whatsAppLink, type Faq } from '../../api/help';

/** Shown until the server has answered, and when it can't be reached. */
const QUESTIONS: Faq[] = [
  { q: 'Why can’t I go online yet?', a: 'The Lifeline team checks your documents first. You can go online as soon as they are approved.' },
  { q: 'When do I get paid?', a: 'Lifeline sends your balance to your bank account. Earnings shows what is due and any payout on its way.' },
];

/** Contact, common questions and policies, from Admin → App settings → Driver app. */
export default function HelpScreen() {
  const nav = useNavigation<any>();
  const { bottom } = useSafeAreaInsets();
  const { isRider } = useDriverStore();
  const faqs = useFaqs('driver', QUESTIONS, isRider ? 'medicine_delivery' : 'driver');
  const [open, setOpen] = useState(0);
  useAppConfig();
  const phone = driverHelpline();
  const whatsapp = content('driver.support.whatsapp');
  const email = content('driver.support.email') || setting('contact.partnerEmail');
  const hours = content('driver.support.hours');
  const ways = [
    { label: 'Call', sub: phone, Icon: Phone, url: telLink(phone) },
    ...(whatsapp ? [{ label: 'Chat', sub: 'WhatsApp', Icon: MessageCircle, url: whatsAppLink(whatsapp) }] : []),
    ...(email ? [{ label: 'Email', sub: 'Write to us', Icon: Mail, url: `mailto:${email}` }] : []),
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Help & support" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: bottom + 24, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {ways.map((w) => (
            <Pressable
              key={w.label}
              onPress={() => Linking.openURL(w.url).catch(() => {})}
              accessibilityRole="link"
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 6, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, opacity: pressed ? 0.8 : 1 })}>
              <w.Icon size={20} color={colors.teal} />
              <T w="bold" size={13}>
                {w.label}
              </T>
              <T size={11} color={colors.muted} center>
                {w.sub}
              </T>
            </Pressable>
          ))}
        </View>
        {hours ? (
          <T size={12} color={colors.muted} center>
            {hours}
          </T>
        ) : null}
        <T w="bold" size={15}>
          Common questions
        </T>
        <Card style={{ paddingVertical: 2 }}>
          {faqs.map((f, i) => (
            <Pressable
              key={f.q}
              onPress={() => setOpen(open === i ? -1 : i)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === i }}
              style={{ paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T w="semibold" size={14} style={{ flex: 1 }}>
                  {f.q}
                </T>
                <ChevronRight size={16} color={colors.faint} style={{ transform: [{ rotate: open === i ? '90deg' : '0deg' }] }} />
              </View>
              {open === i ? (
                <T size={13} color={colors.ink2} lh={19} style={{ marginTop: 6 }}>
                  {f.a}
                </T>
              ) : null}
            </Pressable>
          ))}
        </Card>
        <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, overflow: 'hidden' }}>
          <ListRow icon={<FileText size={18} color={colors.teal} />} title="Driver terms" onPress={() => nav.navigate('Legal', { kind: 'terms' })} />
          <ListRow icon={<ShieldCheck size={18} color={colors.teal} />} title="Privacy policy" onPress={() => nav.navigate('Legal', { kind: 'privacy' })} last />
        </View>
      </ScrollView>
    </View>
  );
}

export function LegalScreen() {
  const { bottom } = useSafeAreaInsets();
  const terms = useRoute<any>().params?.kind !== 'privacy';
  const page = useLegalPage(terms ? 'driver-terms' : 'driver-privacy');
  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <AppBar title={page?.title ?? (terms ? 'Driver terms' : 'Privacy policy')} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: bottom + 24 }}>
        {page ? (
          <LegalText page={page} />
        ) : page === undefined ? (
          <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} />
        ) : (
          <T size={14} color={colors.muted} center lh={21} style={{ marginTop: 40 }}>
            This page can’t be loaded right now. Check your internet connection and open it again.
          </T>
        )}
      </ScrollView>
    </View>
  );
}
