import React from 'react';
import { DefaultTheme, NavigationContainer, createNavigationContainerRef } from '@/modules/app-kit/navigation';
import { createNativeStackNavigator } from '@/modules/app-kit/navigation';
import { BottomTabBarProps, createBottomTabNavigator } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import LumaBar from '@/components/ui/futuristic-nav';
import { Activity, CalendarDays, CreditCard, House, User } from 'lucide-react';
import { colors } from '../theme';
import { useStore } from '../store/AppStore';

import { LoginScreen, OnboardingScreen, OtpScreen, ProfileSetupScreen, SplashScreen } from '../screens/auth';
import { HomeScreen, NotificationsScreen, SearchScreen } from '../screens/home';
import { CallScreen, CheckoutScreen, PaymentProcessingScreen, SuccessScreen } from '../screens/checkout';
import { AppointmentDetailScreen, DoctorProfileScreen, FindDoctorScreen, VideoCallScreen } from '../screens/doctor';
import { CartScreen, MedicineStoreScreen, OrderTrackingScreen, ProductDetailScreen, UploadPrescriptionScreen } from '../screens/medicine';
import { NursingHomeScreen, NursingServiceScreen, NursingTrackingScreen } from '../screens/nursing';
import { AmbulanceBookScreen, AmbulanceSearchingScreen, AmbulanceTrackingScreen, TripCompleteScreen } from '../screens/ambulance';
import { LabHomeScreen, LabScheduleScreen, LabTestDetailScreen, LabTrackingScreen, ReportViewScreen } from '../screens/lab';
import { BloodAvailabilityScreen, BloodBanksScreen, BloodRaiseScreen, BloodRequestScreen, BloodStatusScreen } from '../screens/blood';
import { AyushmanVerifyScreen, HospitalDetailScreen, HospitalHomeScreen, HospitalRequestScreen, HospitalRequestStatusScreen } from '../screens/hospital';
import { MembershipPlansScreen, MembershipScreen } from '../screens/membership';
import { BookingDetailScreen, BookingsScreen } from '../screens/bookings';
import { HealthScreen } from '../screens/health';
import {
  AddressesScreen, AddressFormScreen, ComplaintScreen, SupportTicketScreen, SupportTicketsScreen, EditProfileScreen, EmergencyContactsScreen, FamilyScreen, HelpScreen, LanguageScreen, LegalScreen,
  MemberFormScreen, NotificationPrefsScreen, ProfileScreen,
} from '../screens/profile';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const TABS = [
  { name: 'Home', label: 'Home', Icon: House, component: HomeScreen },
  { name: 'Bookings', label: 'Bookings', Icon: CalendarDays, component: BookingsScreen },
  { name: 'Health', label: 'Health', Icon: Activity, component: HealthScreen },
  { name: 'Membership', label: 'Membership', Icon: CreditCard, component: MembershipScreen },
  { name: 'Profile', label: 'Profile', Icon: User, component: ProfileScreen },
];

/** Web: glassy floating pill (LumaBar) with a glow behind the active tab. Same tabs and behaviour as the app. */
function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <LumaBar
      placement="inline"
      ariaLabel="Lifeline 360"
      active={state.index}
      bottomInset={insets.bottom}
      glowFrom="#22DCEB"
      glowTo={colors.teal}
      activeColor={colors.teal}
      inactiveColor={colors.muted}
      hoverColor={colors.tealDark}
      items={state.routes.map((r, i) => {
        const tab = TABS.find((t) => t.name === r.name)!;
        const focused = state.index === i;
        return {
          key: r.key,
          label: tab.label,
          icon: <tab.Icon size={22} strokeWidth={focused ? 2.2 : 1.8} fill={focused && tab.name === 'Home' ? colors.teal : 'transparent'} />,
        };
      })}
      onSelect={(i) => {
        const r = state.routes[i];
        const e = navigation.emit({ type: 'tabPress', target: r.key, canPreventDefault: true });
        if (state.index !== i && !e.defaultPrevented) navigation.navigate(r.name);
      }}
    />
  );
}

const renderTabBar = (p: BottomTabBarProps) => <TabBar {...p} />;

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }} tabBar={renderTabBar}>
      {TABS.map((t) => (
        <Tab.Screen key={t.name} name={t.name} component={t.component} />
      ))}
    </Tab.Navigator>
  );
}

/** Web: the app lives at /app; every screen gets a URL (sign-in and live-flow screens are never reopened from a link). */
const LINKING = {
  basePath: '/app',
  skip: ['Splash', 'Onboarding', 'Login', 'Otp', 'ProfileSetup', 'AmbulanceSearching', 'PaymentProcessing', 'Success', 'TripComplete', 'VideoCall', 'Call'],
};
const TAB_GROUPS = { Main: TABS.map((t) => t.name) };

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.teal } };
const userNavRef = createNavigationContainerRef<any>();
const PUBLIC_USER_ROUTES = new Set(['Splash', 'Onboarding', 'Login', 'Otp']);

function AuthWatcher() {
  const { hydrated, user } = useStore();
  React.useEffect(() => {
    if (!hydrated || user || !userNavRef.isReady()) return;
    const current = userNavRef.getCurrentRoute()?.name;
    if (current && !PUBLIC_USER_ROUTES.has(current)) {
      userNavRef.reset({ index: 0, routes: [{ name: 'Login' }] });
    }
  }, [hydrated, user]);
  return null;
}

export default function RootNavigator() {
  return (
    <NavigationContainer ref={userNavRef} theme={theme} linking={LINKING}>
      <AuthWatcher />
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }} initialRouteName="Splash" tabGroups={TAB_GROUPS}>
        <Stack.Screen name="Splash" component={SplashScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Login" component={LoginScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Otp" component={OtpScreen} />
        <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        <Stack.Screen name="Main" component={MainTabs} options={{ animation: 'fade' }} />

        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        <Stack.Screen name="Search" component={SearchScreen} options={{ animation: 'fade_from_bottom' }} />

        <Stack.Screen name="FindDoctor" component={FindDoctorScreen} />
        <Stack.Screen name="DoctorProfile" component={DoctorProfileScreen} />
        <Stack.Screen name="AppointmentDetail" component={AppointmentDetailScreen} />
        <Stack.Screen name="VideoCall" component={VideoCallScreen} options={{ animation: 'fade', orientation: 'portrait' }} />

        <Stack.Screen name="MedicineStore" component={MedicineStoreScreen} />
        <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
        <Stack.Screen name="Cart" component={CartScreen} />
        <Stack.Screen name="UploadPrescription" component={UploadPrescriptionScreen} options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="OrderTracking" component={OrderTrackingScreen} />

        <Stack.Screen name="NursingHome" component={NursingHomeScreen} />
        <Stack.Screen name="NursingService" component={NursingServiceScreen} />
        <Stack.Screen name="NursingTracking" component={NursingTrackingScreen} />

        <Stack.Screen name="AmbulanceBook" component={AmbulanceBookScreen} options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="AmbulanceSearching" component={AmbulanceSearchingScreen} options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="AmbulanceTracking" component={AmbulanceTrackingScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="TripComplete" component={TripCompleteScreen} options={{ gestureEnabled: false }} />

        <Stack.Screen name="LabHome" component={LabHomeScreen} />
        <Stack.Screen name="LabTestDetail" component={LabTestDetailScreen} />
        <Stack.Screen name="LabSchedule" component={LabScheduleScreen} />
        <Stack.Screen name="ReportView" component={ReportViewScreen} />
        <Stack.Screen name="LabTracking" component={LabTrackingScreen} />

        <Stack.Screen name="BloodRequest" component={BloodRequestScreen} />
        <Stack.Screen name="BloodBanks" component={BloodBanksScreen} />
        <Stack.Screen name="BloodAvailability" component={BloodAvailabilityScreen} />
        <Stack.Screen name="BloodRaise" component={BloodRaiseScreen} />
        <Stack.Screen name="BloodStatus" component={BloodStatusScreen} />

        <Stack.Screen name="HospitalHome" component={HospitalHomeScreen} />
        <Stack.Screen name="AyushmanVerify" component={AyushmanVerifyScreen} />
        <Stack.Screen name="HospitalDetail" component={HospitalDetailScreen} />
        <Stack.Screen name="HospitalRequest" component={HospitalRequestScreen} />
        <Stack.Screen name="HospitalRequestStatus" component={HospitalRequestStatusScreen} />

        <Stack.Screen name="MembershipPlans" component={MembershipPlansScreen} />

        <Stack.Screen name="Checkout" component={CheckoutScreen} />
        <Stack.Screen name="PaymentProcessing" component={PaymentProcessingScreen} options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="Success" component={SuccessScreen} options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="Call" component={CallScreen} options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="BookingDetail" component={BookingDetailScreen} />

        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="Addresses" component={AddressesScreen} />
        <Stack.Screen name="AddressForm" component={AddressFormScreen} />
        <Stack.Screen name="Family" component={FamilyScreen} />
        <Stack.Screen name="MemberForm" component={MemberFormScreen} />
        <Stack.Screen name="EmergencyContacts" component={EmergencyContactsScreen} />
        <Stack.Screen name="NotificationPrefs" component={NotificationPrefsScreen} />
        <Stack.Screen name="Language" component={LanguageScreen} />
        <Stack.Screen name="Help" component={HelpScreen} />
        <Stack.Screen name="SupportTickets" component={SupportTicketsScreen} />
        <Stack.Screen name="SupportTicket" component={SupportTicketScreen} />
        <Stack.Screen name="Complaint" component={ComplaintScreen} />
        <Stack.Screen name="Legal" component={LegalScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
