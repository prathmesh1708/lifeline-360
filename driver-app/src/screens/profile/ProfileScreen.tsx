import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, View, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Ambulance,
  Bell,
  Bike,
  ChevronRight,
  FileText,
  HelpCircle,
  Info,
  Landmark,
  LogOut,
  Phone,
  Power,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  User,
  X,
} from 'lucide-react-native';
import { Avatar, Badge, Button, Card, ListRow } from '../../components/ui';
import T from '../../components/T';
import { DriverAvailabilityCard, RiderFadeIn } from '../../components/delivery-ui';
import { DriverProfileHeader, ProfileMenuItem } from '../../components/delivery-finance-profile-ui';
import { colors, radius } from '../../theme';
import { R } from '../../theme/deliveryTheme';
import { useDriverStore } from '../../store/DriverStore';
import { useDeliveryStore } from '../../store/DeliveryStore';
import { vehicleKindLabel } from '../../api/delivery';
import { useAppConfig } from '../../api/appConfig';
import { content } from '../../api/content';
import { driverHelpline, telLink } from '../../api/help';
import { APP_VERSION } from '../../utils/appVersion';


export default function ProfileScreen() {
  useAppConfig();
  const { isRider } = useDriverStore();
  return isRider ? <RiderProfileScreen /> : <AmbulanceProfileScreen />;
}

/* ----------------------------------------------------- Medical Rider View */

type ActiveSheet = null | 'vehicle' | 'availability' | 'support' | 'about' | 'logout';

function RiderProfileScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { profile, logout, kyc } = useDriverStore();
  const { online, toggleOnline, job, history, busy } = useDeliveryStore();
  const [sheet, setSheet] = useState<ActiveSheet>(null);

  const riderVehicle = kyc?.partner.details?.vehicle || {};
  const bank = kyc?.partner.bank;
  const docs = kyc?.documents ?? [];
  const approvedDocs = docs.filter((d) => d.state === 'approved').length;
  const vehicleLabel = [
    vehicleKindLabel(riderVehicle.kind) || 'Two-wheeler',
    riderVehicle.model,
    riderVehicle.plate,
  ]
    .filter(Boolean)
    .join(' · ');

  const confirmLogout = () => {
    setSheet(null);
    logout();
    nav.reset({ index: 0, routes: [{ name: 'PhoneLogin' }] });
  };

  return (
    <View style={{ flex: 1, backgroundColor: R.bg }}>
      <View
        style={{
          paddingTop: insets.top + 14,
          paddingHorizontal: 16,
          paddingBottom: 14,
          backgroundColor: R.card,
          borderBottomWidth: 1,
          borderBottomColor: R.border,
        }}>
        <T w="extrabold" size={22} color={R.text}>
          My Profile
        </T>
        <T size={12.5} color={R.textSecondary} style={{ marginTop: 2 }}>
          Medical delivery partner account & preferences.
        </T>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28, gap: 16 }}
        showsVerticalScrollIndicator={false}>
        <RiderFadeIn delay={0.02}>
          <DriverProfileHeader
            name={profile.name || kyc?.partner.displayName || 'Medical Rider'}
            phone={profile.phone}
            partnerStatus={kyc?.partner.status}
            vehicleSummary={vehicleLabel}
            completedCount={history.length}
          />
        </RiderFadeIn>

        {/* Account & Fleet Group */}
        <RiderFadeIn delay={0.06}>
          <T w="bold" size={12} color={R.textSecondary} style={{ marginBottom: 8, marginLeft: 4, letterSpacing: 0.6 }}>
            ACCOUNT & VEHICLE
          </T>
          <View
            style={{
              borderRadius: R.radiusCard,
              backgroundColor: R.card,
              borderWidth: 1,
              borderColor: R.border,
              overflow: 'hidden',
              boxShadow: R.shadowCard,
            }}>
            <ProfileMenuItem
              icon={<User size={18} color={R.teal} />}
              title="Personal Information"
              subtitle={[kyc?.partner.area, kyc?.partner.city].filter(Boolean).join(', ') || 'Name, DOB and base area'}
              onPress={() => nav.navigate('DriverDetails')}
            />
            <ProfileMenuItem
              icon={<Bike size={18} color={R.teal} />}
              title="Vehicle Information"
              subtitle={vehicleLabel || 'Add your bike or scooter'}
              onPress={() => setSheet('vehicle')}
            />
            <ProfileMenuItem
              icon={<FileText size={18} color={R.teal} />}
              title="Documents and Verification"
              subtitle={docs.length ? `${approvedDocs}/${docs.length} verified` : 'Driving licence, RC & ID'}
              badge={kyc?.partner.status === 'approved' ? 'Verified' : undefined}
              onPress={() => nav.navigate('DocumentList')}
            />
            <ProfileMenuItem
              icon={<Landmark size={18} color={R.teal} />}
              title="Bank Account Details"
              subtitle={bank?.last4 ? `${bank.bankName} · •••• ${bank.last4}` : 'Set up payout account'}
              last
              onPress={() => nav.navigate('Payouts')}
            />
          </View>
        </RiderFadeIn>

        {/* Preferences & Support Group */}
        <RiderFadeIn delay={0.1}>
          <T w="bold" size={12} color={R.textSecondary} style={{ marginBottom: 8, marginLeft: 4, letterSpacing: 0.6 }}>
            PREFERENCES & SUPPORT
          </T>
          <View
            style={{
              borderRadius: R.radiusCard,
              backgroundColor: R.card,
              borderWidth: 1,
              borderColor: R.border,
              overflow: 'hidden',
              boxShadow: R.shadowCard,
            }}>
            <ProfileMenuItem
              icon={<Power size={18} color={online ? R.success : R.textSecondary} />}
              title="Availability Settings"
              subtitle={online ? 'Currently Online for pharmacy orders' : 'Currently Offline'}
              badge={online ? 'Online' : 'Offline'}
              onPress={() => setSheet('availability')}
            />
            <ProfileMenuItem
              icon={<Bell size={18} color={R.teal} />}
              title="Notification Settings"
              subtitle="Order alerts, vibration & navigation"
              onPress={() => nav.navigate('Settings')}
            />
            <ProfileMenuItem
              icon={<HelpCircle size={18} color={R.blue} />}
              title="Help and Support"
              subtitle="24×7 pharmacy delivery partner desk"
              onPress={() => setSheet('support')}
            />
            <ProfileMenuItem
              icon={<Info size={18} color={R.textSecondary} />}
              title="About Lifeline"
              subtitle={`${content('driver.brand.name')} · v${APP_VERSION}`}
              last
              onPress={() => setSheet('about')}
            />
          </View>
        </RiderFadeIn>

        {/* Logout Card */}
        <RiderFadeIn delay={0.14}>
          <View
            style={{
              borderRadius: R.radiusCard,
              backgroundColor: R.card,
              borderWidth: 1,
              borderColor: '#FECACA',
              overflow: 'hidden',
              boxShadow: R.shadowCard,
            }}>
            <ProfileMenuItem
              icon={<LogOut size={18} color={R.error} />}
              title="Logout"
              subtitle="Sign out from this device"
              danger
              last
              onPress={() => setSheet('logout')}
            />
          </View>
        </RiderFadeIn>
      </ScrollView>

      {/* Modals for Vehicle, Availability, Support, About, Logout */}
      <Modal
        visible={sheet !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSheet(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(23, 37, 84, 0.48)', justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setSheet(null)} />
          <View
            style={{
              backgroundColor: R.card,
              borderTopLeftRadius: R.radiusSheet,
              borderTopRightRadius: R.radiusSheet,
              padding: 20,
              paddingBottom: Math.max(insets.bottom, 20),
              borderTopWidth: 1,
              borderColor: R.border,
              gap: 14,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T w="extrabold" size={18} color={R.text}>
                {sheet === 'vehicle'
                  ? 'Vehicle Information'
                  : sheet === 'availability'
                  ? 'Availability Settings'
                  : sheet === 'support'
                  ? 'Help & Support'
                  : sheet === 'about'
                  ? 'About Lifeline Driver'
                  : 'Logout Confirmation'}
              </T>
              <Pressable
                onPress={() => setSheet(null)}
                accessibilityLabel="Close"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: R.surfaceSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <X size={18} color={R.text} />
              </Pressable>
            </View>

            {sheet === 'vehicle' ? (
              <>
                <View
                  style={{
                    borderRadius: R.radiusInner,
                    backgroundColor: R.bg,
                    borderWidth: 1,
                    borderColor: R.border,
                    padding: 14,
                    gap: 10,
                  }}>
                  {[
                    ['Vehicle Type', vehicleKindLabel(riderVehicle.kind) || 'Two-wheeler'],
                    ['Registration Plate', riderVehicle.plate || 'Not set'],
                    ['Make & Model', riderVehicle.model || 'Not set'],
                    ['Model Year', riderVehicle.year ? String(riderVehicle.year) : 'Not set'],
                  ].map(([k, v]) => (
                    <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <T size={13} color={R.textSecondary}>
                        {k}
                      </T>
                      <T w="bold" size={13} color={R.text}>
                        {v}
                      </T>
                    </View>
                  ))}
                </View>
                <Button
                  title="Update Vehicle Details"
                  onPress={() => {
                    setSheet(null);
                    nav.navigate('RiderVehicle');
                  }}
                />
              </>
            ) : null}

            {sheet === 'availability' ? (
              <>
                <DriverAvailabilityCard
                  isOnline={online}
                  busy={busy}
                  lockedByOrder={job?.status === 'picked_up'}
                  onToggle={toggleOnline}
                />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
                  <T size={12.5} color={R.textSecondary}>
                    Primary Delivery Zone
                  </T>
                  <T w="bold" size={12.5} color={R.text}>
                    {[kyc?.partner.area, kyc?.partner.city].filter(Boolean).join(', ') || 'Auto via GPS'}
                  </T>
                </View>
              </>
            ) : null}

            {sheet === 'support' ? (
              <>
                <View
                  style={{
                    borderRadius: R.radiusInner,
                    backgroundColor: R.mintSoft,
                    borderWidth: 1,
                    borderColor: R.mintBorder,
                    padding: 14,
                    gap: 6,
                  }}>
                  <T w="bold" size={14} color={R.tealDeep}>
                    {content('driver.rider.support.title')}
                  </T>
                  <T size={12.5} color={R.tealDark} lh={18}>
                    {content('driver.rider.support.text')}
                  </T>
                </View>
                <Button
                  title={`Call Helpline (${driverHelpline()})`}
                  icon={<Phone size={16} color="#FFFFFF" />}
                  onPress={() => Linking.openURL(telLink(driverHelpline())).catch(() => {})}
                />
                <Button
                  title="Questions, contact & policies"
                  variant="soft"
                  onPress={() => {
                    setSheet(null);
                    nav.navigate('Help');
                  }}
                />
              </>
            ) : null}

            {sheet === 'about' ? (
              <>
                <View
                  style={{
                    borderRadius: R.radiusInner,
                    backgroundColor: R.bg,
                    borderWidth: 1,
                    borderColor: R.border,
                    padding: 14,
                    gap: 8,
                  }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ShieldCheck size={18} color={R.teal} />
                    <T w="bold" size={14} color={R.text} style={{ flex: 1 }}>
                      {content('driver.rider.about.title')}
                    </T>
                  </View>
                  <T size={12.5} color={R.textBody} lh={19}>
                    {content('driver.rider.about.text')}
                  </T>
                  <T size={11.5} color={R.textSecondary}>
                    Version {APP_VERSION}
                  </T>
                </View>
                <Button title="Done" variant="soft" onPress={() => setSheet(null)} />
              </>
            ) : null}

            {sheet === 'logout' ? (
              <>
                <T size={13.5} color={R.textBody} lh={20}>
                  Are you sure you want to sign out of your Lifeline Medical Delivery account? You will stop receiving new pharmacy requests on this device.
                </T>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button
                    title="Cancel"
                    variant="ghost"
                    style={{ flex: 1 }}
                    onPress={() => setSheet(null)}
                  />
                  <Button
                    title="Logout"
                    variant="danger"
                    style={{ flex: 1 }}
                    onPress={confirmLogout}
                  />
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* ------------------------------------------------ Ambulance Driver View */

function AmbulanceProfileScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { profile, logout } = useDriverStore();

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out from the Driver Console?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: () => {
          logout();
          nav.replace('PhoneLogin');
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: 16,
          backgroundColor: colors.white,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={profile.name} size={60} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="extrabold" size={18}>
                {profile.name}
              </T>
              <Badge label="Verified Driver" variant="success" />
            </View>
            <T size={12} color={colors.muted} style={{ marginTop: 2 }}>
              ID: {profile.id} · {profile.phone}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Star size={13} color={colors.amber} fill={colors.amber} />
                <T w="bold" size={12}>
                  {profile.rating ? profile.rating.toFixed(1) : 'New'}
                </T>
              </View>
              <T size={12} color={colors.muted}>
                {profile.totalTrips} Total Trips
              </T>
              <T size={12} color={colors.muted}>
                {profile.experienceYears}y Exp
              </T>
            </View>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Card style={{ marginBottom: 14 }} onPress={() => nav.navigate('VehicleProfile')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.md,
                  backgroundColor: colors.tealTint,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <Ambulance size={20} color={colors.teal} />
              </View>
              <View>
                <T w="bold" size={15}>
                  {profile.vehicleType} Ambulance
                </T>
                <T size={12} color={colors.muted}>
                  {profile.vehiclePlate} · {profile.vehicleModel}
                </T>
              </View>
            </View>
            <ChevronRight size={18} color={colors.muted} />
          </View>
        </Card>

        <View
          style={{
            backgroundColor: colors.white,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.line,
            overflow: 'hidden',
            marginBottom: 16,
          }}>
          <ListRow
            icon={<FileText size={18} color={colors.teal} />}
            title="KYC Documents & Licences"
            subtitle="Driving licence, RC, permit, and renewals"
            onPress={() => nav.navigate('DocumentList')}
          />
          <ListRow
            icon={<ShieldAlert size={18} color={colors.red} />}
            title="SOS Dispatch Emergency"
            subtitle="Direct line to Lifeline 360 Control Room"
            onPress={() => nav.navigate('SosControl')}
          />
          <ListRow
            icon={<Settings size={18} color={colors.ink} />}
            title="App Settings"
            subtitle="Audio alarms, vibration & GPS navigation"
            onPress={() => nav.navigate('Settings')}
          />
          <ListRow
            icon={<HelpCircle size={18} color={colors.muted} />}
            title="Help & support"
            subtitle="Contact us, common questions and policies"
            onPress={() => nav.navigate('Help')}
            last
          />
        </View>

        <Button
          title="Sign Out of Driver Account"
          variant="outline"
          icon={<LogOut size={16} color={colors.teal} />}
          onPress={handleLogout}
        />

        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <T size={11} color={colors.muted}>
            {content('driver.brand.name')} · v{APP_VERSION}
          </T>
        </View>
      </ScrollView>
    </View>
  );
}
