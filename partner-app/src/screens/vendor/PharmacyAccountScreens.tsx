/**
 * Pharmacy profile (web only) — the vendor "Profile" tab and the pharmacy
 * information editor behind the PharmacyProfile route.
 *
 * Replaces the shared ProfileScreen / PharmacyProfileScreen for pharmacies and
 * keeps what they did: the same navigation targets, the same SAVE_VENDOR_PROFILE
 * patch, the same logout (authApi.logout + LOGOUT + reset to Login).
 *
 * Caretakers still get screens/shared/AccountScreens#ProfileScreen.
 */
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  Bell,
  BadgeInfo,
  Clock3,
  FileCheck2,
  HelpCircle,
  History,
  Landmark,
  LogOut,
  MapPin,
  ShieldCheck,
  Store,
  Tags,
  Truck,
} from 'lucide-react-native';
import { Field, T } from '../../ui';
import { usePartnerStore } from '../../store/PartnerStore';
import { authApi } from '../../api/auth';
import { content } from '../../api/content';
import { APP_VERSION } from '../../utils/appVersion';
import { P } from '../../theme/pharmacyTheme';
import {
  PharmacyAppBar,
  PharmacyBottomBar,
  PharmacyButton,
  PharmacyCard,
  PharmacyProfileHeader,
  PharmacyTabHeader,
  ProfileMenuItem,
  SectionHeading,
} from '../../components/pharmacy-ui';

/* ------------------------------------------------------------ Profile tab */

export function PharmacyProfileTabScreen() {
  const nav = useNavigation<any>();
  const { session, vendorProfile: v, isStoreOpen, notifications, dispatch } = usePartnerStore();
  const unread = notifications.filter((n) => !n.read && (n.role === 'all' || n.role === session.role)).length;

  /** Store settings. Each row goes to a screen that already exists. */
  const storeRows = [
    { key: 'PharmacyProfile', label: 'Pharmacy information', sub: 'Pharmacist, shop address, licence', Icon: Store, to: 'PharmacyProfile' },
    { key: 'Hours', label: 'Operating hours & delivery', sub: `${v.opensAt} – ${v.closesAt} · ${v.deliveryRadiusKm} km radius`, Icon: Clock3, to: 'PharmacyProfile' },
    { key: 'Categories', label: 'Categories', sub: 'What customers see first', Icon: Tags, to: 'Categories' },
    { key: 'OrderHistory', label: 'Order history', sub: 'Delivered and rejected orders', Icon: History, to: 'OrderHistory' },
  ];

  const businessRows = [
    { key: 'DocumentsStatus', label: 'Licence & documents', sub: 'Drug licence, GSTIN, pharmacist registration', Icon: FileCheck2, to: 'DocumentsStatus' },
    { key: 'PayoutAccount', label: 'Bank details', sub: v.bank.last4 ? `${v.bank.bank} ••${v.bank.last4}` : 'Not added yet', Icon: Landmark, to: 'PayoutAccount' },
  ];

  const appRows = [
    { key: 'Settings', label: 'Notification settings', sub: 'Order alerts, accept timer, language', Icon: Bell, to: 'Settings' },
    { key: 'Help', label: 'Help & support', sub: 'Partner support and FAQs', Icon: HelpCircle, to: 'Help' },
    { key: 'Legal', label: 'About Lifeline 360', sub: 'Terms and privacy', Icon: BadgeInfo, to: 'Legal' },
  ];

  const group = (title: string, rows: typeof storeRows) => (
    <View style={{ gap: 10 }}>
      <SectionHeading title={title} />
      <PharmacyCard>
        {rows.map((r, i) => (
          <ProfileMenuItem
            key={r.key}
            icon={<r.Icon size={17} color={P.teal} strokeWidth={2.1} />}
            label={r.label}
            sub={r.sub}
            last={i === rows.length - 1}
            onPress={() => nav.navigate(r.to)}
          />
        ))}
      </PharmacyCard>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyTabHeader
        title="Profile"
        subtitle="Your pharmacy on Lifeline 360"
        unread={unread}
        onOpenNotifications={() => nav.navigate('Notifications')}
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 28 }}>
        <PharmacyProfileHeader
          storeName={v.storeName}
          area={`${v.area}, ${v.city}`}
          phone={`+91 ${session.phone.slice(0, 5)} ${session.phone.slice(5)}`}
          verified={session.kycStatus === 'approved'}
          isOpen={isStoreOpen}
          rating={v.rating}
        />

        {group('Store', storeRows)}
        {group('Business', businessRows)}
        {group('App', appRows)}

        <PharmacyCard>
          <ProfileMenuItem
            icon={<LogOut size={17} color={P.errorText} strokeWidth={2.1} />}
            label="Log out"
            tone="danger"
            last
            onPress={() =>
              Alert.alert('Log out?', 'Demo data on this phone is reset when you log out.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Log out',
                  style: 'destructive',
                  onPress: () => {
                    authApi.logout();
                    dispatch({ type: 'LOGOUT', now: Date.now() });
                    nav.reset({ index: 0, routes: [{ name: 'Login' }] });
                  },
                },
              ])
            }
          />
        </PharmacyCard>

        <T size={11.5} color={P.textFaint} center>
          {content('partner.brand.name')} {content('partner.brand.tag')} · version {APP_VERSION}
        </T>
      </ScrollView>
    </View>
  );
}

/* ---------------------------------------------------- Pharmacy information */

export function PharmacyProfileScreen() {
  const nav = useNavigation<any>();
  const { vendorProfile: v, dispatch } = usePartnerStore();
  const [opensAt, setOpensAt] = useState(v.opensAt);
  const [closesAt, setClosesAt] = useState(v.closesAt);
  const [radiusKm, setRadiusKm] = useState(v.deliveryRadiusKm);
  const [pharmacist, setPharmacist] = useState(v.pharmacistName);
  const [address, setAddress] = useState(v.address);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: P.bg }}>
      <PharmacyAppBar title="Pharmacy profile" subtitle={v.storeName} onBack={() => nav.goBack()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }}>
        <PharmacyCard style={{ padding: 15, gap: 14 }}>
          <SectionHeading title="Operating hours" />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Opens at" value={opensAt} onChangeText={setOpensAt} style={{ flex: 1 }} />
            <Field label="Closes at" value={closesAt} onChangeText={setClosesAt} style={{ flex: 1 }} />
          </View>
        </PharmacyCard>

        <PharmacyCard style={{ padding: 15, gap: 12 }}>
          <SectionHeading title="Delivery settings" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Truck size={15} color={P.teal} strokeWidth={2.2} />
            <T w="semibold" size={12.5} color={P.textBody}>
              Delivery radius
            </T>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {[2, 3, 5, 8].map((k) => {
              const on = radiusKm === k;
              return (
                <PharmacyButton
                  key={k}
                  title={`${k} km`}
                  variant={on ? 'secondary' : 'ghost'}
                  onPress={() => setRadiusKm(k)}
                  style={{ minHeight: 40, paddingHorizontal: 16 }}
                />
              );
            })}
          </View>
          <T size={12} color={P.textSecondary} lh={17}>
            Orders come from customers within this distance of your shop.
          </T>
        </PharmacyCard>

        <PharmacyCard style={{ padding: 15, gap: 14 }}>
          <SectionHeading title="Pharmacy information" />
          <Field label="Registered pharmacist" value={pharmacist} onChangeText={setPharmacist} />
          <Field label="Shop address" value={address} onChangeText={setAddress} multiline />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <MapPin size={14} color={P.textFaint} strokeWidth={2.2} />
            <T size={11.5} color={P.textSecondary} numberOfLines={1}>
              {v.area}, {v.city} {v.pincode}
            </T>
          </View>
        </PharmacyCard>

        <PharmacyCard style={{ padding: 15, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={16} color={P.teal} strokeWidth={2.2} />
            <T w="extrabold" size={15} color={P.text}>
              Licence details
            </T>
          </View>
          {[
            ['Drug licence', v.drugLicence],
            ['GSTIN', v.gstin],
            ['Pharmacist reg.', v.pharmacistReg],
          ].map(([label, value]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={12.5} color={P.textSecondary} style={{ flex: 1 }}>
                {label}
              </T>
              <T w="semibold" size={12.5} color={P.text}>
                {value}
              </T>
            </View>
          ))}
          <T size={11.5} color={P.textFaint} lh={17} style={{ marginTop: 2 }}>
            To change licence details, contact partner support. They are re-verified.
          </T>
        </PharmacyCard>
      </ScrollView>
      <PharmacyBottomBar>
        <PharmacyButton
          title="Save changes"
          style={{ flex: 1 }}
          onPress={() => {
            dispatch({
              type: 'SAVE_VENDOR_PROFILE',
              patch: { opensAt, closesAt, deliveryRadiusKm: radiusKm, pharmacistName: pharmacist, address },
            });
            nav.goBack();
          }}
        />
      </PharmacyBottomBar>
    </KeyboardAvoidingView>
  );
}
