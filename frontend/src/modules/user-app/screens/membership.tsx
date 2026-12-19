import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StatusBar, View } from '@/modules/app-kit/rn';
import { useFocusEffect } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import Svg, { Circle, Rect } from '@/modules/app-kit/svg';
import { Check, FlaskConical, Plus, Sparkles, Stethoscope } from 'lucide-react';
import T from '../components/T';
import { AppBar, Avatar, BottomBar, Button, ListRow, RadioDot, Section, Toggle } from '../components/ui';
import { DuoIcon, Fade, LifelineMark } from '../components/brand';
import BannerCarousel from '../components/BannerCarousel';
import { content } from '../api/content';
import { pictureSource } from '../api/pictures';
import { colors, radius, shadow } from '../theme';
import { images, membershipBenefits, membershipPlans } from '../data/catalog';
import { useStore, type Membership as LocalMembership } from '../store/AppStore';
import { membershipApi, type Membership as ServerMembership } from '../api/phase9';
import { payForBooking } from '../api/payments';
import { rupees } from '../utils/format';
import { useCatalogVersion } from '../api/catalog';

const fmt = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
/** Server membership → the card the app already draws. */
const toLocal = (m: ServerMembership | null): LocalMembership | null =>
  m
    ? { plan: (m.plan.code === 'monthly' ? 'monthly' : 'annual') as LocalMembership['plan'], memberId: m.memberId, validTill: fmt(m.validTill), autoRenew: m.autoRenew, members: ['self', ...m.members.map((x) => x.name)], startedAt: m.startsAt ? Date.parse(m.startsAt) : Date.now() }
    : null;

/** Keeps the card in step with the server whenever the screen is shown. */
function useMembershipSync() {
  const { user, setMembership } = useStore();
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      membershipApi.mine().then((r) => setMembership(toLocal(r.active))).catch(() => undefined);
    }, [user, setMembership]),
  );
}

const BENEFIT_ICON: Record<string, { icon: React.ReactNode; bg: string }> = {
  consult: { icon: <Stethoscope size={18} color={colors.teal} />, bg: colors.tealTint },
  lab: { icon: <FlaskConical size={18} color={colors.sky} />, bg: colors.skySoft },
};
/** Benefits come from Admin → Membership, so one may have no icon of its own here. */
const benefitIcon = (id: string) => BENEFIT_ICON[id] ?? { icon: <Check size={18} color={colors.green} />, bg: colors.greenSoft };

function CheckDot() {
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Check size={14} color={colors.green} strokeWidth={3} />
    </View>
  );
}

/** Static QR-style mark for the card; the real code is issued by the backend. */
function QrMark({ size = 46 }: { size?: number }) {
  const cells = [
    [8, 0], [10, 1], [9, 3], [12, 4], [8, 6], [0, 8], [3, 8], [8, 8], [13, 8], [16, 8], [18, 8], [1, 10], [5, 10], [10, 10], [15, 11], [19, 10],
    [4, 12], [8, 12], [13, 13], [17, 13], [9, 15], [14, 15], [19, 15], [8, 17], [11, 17], [17, 17], [19, 18], [10, 19], [14, 19],
  ];
  return (
    <Svg width={size} height={size} viewBox="0 0 21 21">
      {[[0, 0], [14, 0], [0, 14]].map(([x, y]) => (
        <React.Fragment key={`${x}${y}`}>
          <Rect x={x} y={y} width={7} height={7} fill={colors.ink} />
          <Rect x={x + 1} y={y + 1} width={5} height={5} fill={colors.white} />
          <Rect x={x + 2} y={y + 2} width={3} height={3} fill={colors.ink} />
        </React.Fragment>
      ))}
      {cells.map(([x, y]) => (
        <Rect key={`${x}-${y}`} x={x} y={y} width={2} height={1.4} fill={colors.ink} />
      ))}
    </Svg>
  );
}

export function MembershipScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const insets = useSafeAreaInsets();
  const { membership, user, family, updateMembership } = useStore();
  useMembershipSync();
  const setAutoRenew = (v: boolean) => {
    updateMembership({ autoRenew: v });
    membershipApi.setAutoRenew(v).catch((e) => {
      updateMembership({ autoRenew: !v });
      Alert.alert('Couldn’t update', e.message);
    });
  };

  const title = content('user.membership.title').split(' '); // its last two words are coloured
  if (!membership)
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <StatusBar barStyle="dark-content" />
        <ScrollView contentContainerStyle={{ paddingBottom: 28, gap: 14 }}>
          <View style={{ paddingTop: insets.top }}>
            <View style={{ height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
              <View style={{ flex: 1 }}>
                <T w="extrabold" size={18}>Family membership</T>
                <T size={12} color={colors.muted}>Lifeline 360 care plan</T>
              </View>
            </View>
          </View>
          <View style={{ marginHorizontal: 16, height: 300, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#FFF1C9', ...shadow.raised }}>
            <Image source={pictureSource(content('user.membership.image'))} style={{ position: 'absolute', right: 0, top: 0, width: '100%', height: '78%' }} resizeMode="cover" />
            <Fade color="#FFF6D9" direction="vertical" fromOpacity={0} toOpacity={1} stops={[0.28, 0.62]} />
            <Fade color="#FFF6D9" to="#D4EFE9" direction="horizontal" fromOpacity={0} toOpacity={0.55} />
            <View style={{ position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.9)' }}>
              <DuoIcon name="membership" size={18} />
              <T w="bold" size={11} color={colors.amberText}>FAMILY PLAN</T>
            </View>
            <View style={{ position: 'absolute', left: 18, right: 18, bottom: 18, gap: 6 }}>
              <T w="extrabold" size={24} color={colors.tealDeep} lh={29}>{title.slice(0, -2).join(' ')} <T w="extrabold" size={24} color={colors.teal}>{title.slice(-2).join(' ')}</T></T>
              <T size={13} color={colors.ink2} lh={19}>{content('user.membership.text')}</T>
            </View>
          </View>
          <BannerCarousel placement="membership" navigation={navigation} />
          <Section card title="What you get">
            {membershipBenefits.map((b) => (
              <ListRow key={b.id} icon={benefitIcon(b.id).icon} iconBg={benefitIcon(b.id).bg} title={b.title} subtitle={b.text} right={<CheckDot />} />
            ))}
            <ListRow icon={<Plus size={18} color={colors.amberText} />} iconBg={colors.amberSoft} title="Add your family members" subtitle="Everyone shares the same benefits" last right={<CheckDot />} />
          </Section>
          <View style={{ paddingHorizontal: 16 }}>
            <Button title="See plans" icon={<Sparkles size={17} color={colors.white} />} onPress={() => navigation.navigate('MembershipPlans')} />
            <T size={12} color={colors.muted} center style={{ marginTop: 10 }}>{content('user.membership.note')}</T>
          </View>
        </ScrollView>
      </View>
    );

  const covered = [{ id: 'self', name: user?.name || 'You', relation: 'You' }, ...family];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top }}>
        <View style={{ height: 60, justifyContent: 'center', paddingHorizontal: 16 }}>
          <T w="extrabold" size={18}>Membership</T>
          <T size={12} color={colors.muted}>Your family care plan</T>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 28 }}>
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ height: 208, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.tealDeep, padding: 18, justifyContent: 'space-between', ...shadow.raised }}>
            <Fade color="#128078" to="#0B3B3A" fromOpacity={1} toOpacity={1} />
            <View style={{ position: 'absolute', right: -60, top: -80 }}>
              <Svg width={240} height={240}><Circle cx={120} cy={120} r={120} fill="#FFFFFF" opacity={0.06} /></Svg>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <LifelineMark size={26} />
                <T w="bold" size={14} color={colors.white}>{content('user.brand.name')}</T>
              </View>
              <T w="bold" size={12} color="#F5CB4E">{membership.plan === 'annual' ? 'ANNUAL PLAN' : 'MONTHLY PLAN'}</T>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View style={{ gap: 12 }}>
                <View>
                  <T size={11} color="#AEE3DA">Member</T>
                  <T w="bold" size={18} color={colors.white}>{user?.name || 'Member'}</T>
                </View>
                <View style={{ flexDirection: 'row', gap: 22 }}>
                  <View>
                    <T size={11} color="#AEE3DA">Member ID</T>
                    <T w="bold" size={13} color={colors.white} style={{ letterSpacing: 0.8 }}>{membership.memberId}</T>
                  </View>
                  <View>
                    <T size={11} color="#AEE3DA">Valid till</T>
                    <T w="bold" size={13} color={colors.white}>{membership.validTill}</T>
                  </View>
                </View>
              </View>
              <View style={{ width: 58, height: 58, borderRadius: 10, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                <QrMark />
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: colors.greenSoft, borderWidth: 1, borderColor: '#C9EBDC' }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green }} />
            <T w="bold" size={13} color="#0E4A31">Active</T>
            <T size={12} color={colors.greenText} style={{ marginLeft: 'auto' }}>Show this card at partner counters</T>
          </View>
        </View>

        <Section card title="Members covered" action="+ Add member" onAction={() => navigation.navigate('MemberForm', {})}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingVertical: 10 }}>
            {covered.map((m) => (
              <View key={m.id} style={{ alignItems: 'center', gap: 4, width: 60 }}>
                <Avatar name={m.name} size={46} />
                <T size={11} color={colors.ink2} numberOfLines={1}>{m.relation}</T>
              </View>
            ))}
          </ScrollView>
        </Section>

        <Section card title="Your benefits">
          {membershipBenefits.map((b) => (
            <ListRow key={b.id} icon={benefitIcon(b.id).icon} iconBg={benefitIcon(b.id).bg} title={b.title} subtitle={b.text} />
          ))}
          <ListRow title="Auto-renew" subtitle={membership.autoRenew ? `Renews on ${membership.validTill}` : `Expires on ${membership.validTill}. We’ll remind you first.`} last right={<Toggle label="Auto-renew" value={membership.autoRenew} onChange={setAutoRenew} />} />
        </Section>

        <Section card>
          <ListRow title="Compare plans" onPress={() => navigation.navigate('MembershipPlans')} />
          <ListRow title="Membership history" subtitle={`Started ${new Date(membership.startedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`} last onPress={() => navigation.navigate('Bookings')} />
        </Section>
      </ScrollView>
    </View>
  );
}

export function MembershipPlansScreen({ navigation }: any) {
  const catalogVersion = useCatalogVersion();
  const { membership, setMembership, notify } = useStore();
  const [plan, setPlan] = useState<'monthly' | 'annual'>(membership?.plan ?? 'annual');
  const [busy, setBusy] = useState(false);
  const p = membershipPlans.find((x) => x.id === plan)!;
  const buy = async () => {
    setBusy(true);
    try {
      const m = await membershipApi.start(plan, []);
      const paid = await payForBooking('membership', m.id);
      if (!paid) return;
      const r = await membershipApi.mine();
      setMembership(toLocal(r.active));
      notify({ title: membership ? 'Membership renewed' : 'Membership active', text: `Valid till ${fmt(r.active?.validTill)}`, service: 'membership' });
      navigation.reset({ index: 0, routes: [{ name: 'Main', params: { screen: 'Membership' } }] });
    } catch (e) {
      Alert.alert('Couldn’t complete', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppBar title="Choose a plan" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        {membershipPlans.map((x) => {
          const on = x.id === plan;
          return (
            <Pressable key={x.id} onPress={() => setPlan(x.id as 'monthly' | 'annual')} style={{ borderRadius: radius.lg, borderWidth: on ? 2 : 1, borderColor: on ? colors.amber : colors.line, backgroundColor: on ? colors.amberSoft : colors.white, padding: 16, gap: 8, ...shadow.card }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <RadioDot on={on} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T w="extrabold" size={17}>{x.name}</T>
                    {x.featured ? <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.teal }}><T w="bold" size={10} color={colors.white}>BEST VALUE</T></View> : null}
                  </View>
                  <T size={12} color={colors.ink2}>{x.note}</T>
                </View>
                <T w="bold" size={13} color={colors.amberText}>{x.price != null ? rupees(x.price) : 'Price at launch'}</T>
              </View>
            </Pressable>
          );
        })}
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 10, ...shadow.card }}>
          <T w="bold" size={15}>Every plan includes</T>
          {['Digital membership card', ...membershipBenefits.map((b) => b.title), ...(p.familyMembers > 1 ? [`You and up to ${p.familyMembers - 1} family member${p.familyMembers > 2 ? 's' : ''}`] : []), 'Renewal reminders before expiry'].map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Check size={16} color={colors.green} strokeWidth={3} />
              <T size={14}>{t}</T>
            </View>
          ))}
        </View>
      </ScrollView>
      <BottomBar>
        <Button
          title={p.price == null ? 'Price announced at launch' : busy ? 'Please wait…' : `${membership ? 'Renew' : 'Join'} · ${rupees(p.price)}`}
          disabled={p.price == null || busy}
          style={{ flex: 1 }}
          onPress={buy}
        />
      </BottomBar>
    </View>
  );
}
