import React, { useEffect, useMemo } from 'react';
import { StatusBar } from '@/modules/app-kit/rn';
import LumaBar from '@/components/ui/futuristic-nav';
import PharmacyBottomNav, { PharmacyTabItem } from '../components/PharmacyBottomNav';
import { DefaultTheme, NavigationContainer, createNavigationContainerRef } from '@/modules/app-kit/navigation';
import { createNativeStackNavigator } from '@/modules/app-kit/navigation';
import { BottomTabBarProps, createBottomTabNavigator } from '@/modules/app-kit/navigation';
import { useSafeAreaInsets } from '@/modules/app-kit/safe-area';
import { BarChart3, CalendarDays, ChartColumn, House, Package, ShoppingBag, User } from 'lucide-react';
import { colors } from '../ui';
import { usePartnerStore } from '../store/PartnerStore';

import { LoginScreen, OtpScreen, RoleSelectionScreen, SplashScreen } from '../screens/shared/AuthScreens';
import { BasicDetailsScreen, DocumentUploadScreen, KycDocumentsScreen, KycPendingScreen, WelcomeScreen } from '../screens/shared/OnboardingScreens';
import {
  DocumentsStatusScreen,
  EditCaretakerProfileScreen,
  HelpScreen,
  LegalScreen,
  MaskedCallScreen,
  NotificationsScreen,
  PayoutAccountScreen,
  ProfileScreen,
  SettingsScreen,
  TransactionsScreen,
} from '../screens/shared/AccountScreens';
import { OrderAlertScreen, OrderDetailScreen, OrderHistoryScreen, VendorOrdersScreen } from '../screens/vendor/OrderScreens';
import { HandoverScreen, PackingScreen, RxQuoteScreen } from '../screens/vendor/FulfilScreens';
import { CategoriesScreen, MedicineFormScreen, VendorCatalogueScreen } from '../screens/vendor/CatalogueScreens';
import { VendorAnalyticsScreen } from '../screens/vendor/AnalyticsScreen';
import { PharmacyProfileScreen, PharmacyProfileTabScreen } from '../screens/vendor/PharmacyAccountScreens';
import { BookingDetailScreen, CaretakerRequestsScreen, RequestAlertScreen } from '../screens/caretaker/BookingScreens';
import { ActiveServiceScreen, AvailabilityScreen, CheckInScreen, CompleteServiceScreen, RatingsScreen, ServicesRatesScreen } from '../screens/caretaker/ShiftScreens';
import { CaretakerEarningsScreen, CaretakerHomeScreen } from '../screens/caretaker/DashboardScreens';
import { P } from '../screens/caretaker/dashboardTokens';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
export const navigationRef = createNavigationContainerRef<any>();

const DARK_SCREENS = new Set(['Splash', 'OrderAlert', 'RequestAlert', 'MaskedCall']);
function syncStatusBar() {
  const current = navigationRef.getCurrentRoute()?.name;
  StatusBar.setBarStyle(current && DARK_SCREENS.has(current) ? 'light-content' : 'dark-content', true);
}

type TabDef = { name: string; label: string; Icon: typeof ShoppingBag; component: React.ComponentType<any> };

/**
 * Web: the pharmacy tabs use the redesigned pharmacy screens (same store data,
 * same API calls, new presentation). Orders keeps the dashboard, Catalogue is
 * presented as Inventory, Earnings as Analytics.
 */
const VENDOR_TABS: TabDef[] = [
  { name: 'VendorOrders', label: 'Orders', Icon: ShoppingBag, component: VendorOrdersScreen },
  { name: 'VendorCatalogue', label: 'Inventory', Icon: Package, component: VendorCatalogueScreen },
  { name: 'VendorEarnings', label: 'Analytics', Icon: BarChart3, component: VendorAnalyticsScreen },
  { name: 'VendorProfile', label: 'Profile', Icon: User, component: PharmacyProfileTabScreen },
];

/**
 * Web: Today and Earnings use the enhanced dashboards (DashboardScreens.tsx) over the
 * same store data as the mobile CaretakerTodayScreen / EarningsScreen.
 */
const CARETAKER_TABS: TabDef[] = [
  { name: 'CaretakerToday', label: 'Today', Icon: House, component: CaretakerHomeScreen },
  { name: 'CaretakerRequests', label: 'Bookings', Icon: CalendarDays, component: CaretakerRequestsScreen },
  { name: 'CaretakerEarnings', label: 'Earnings', Icon: ChartColumn, component: CaretakerEarningsScreen },
  { name: 'CaretakerProfile', label: 'Profile', Icon: User, component: ProfileScreen },
];

type TabBarLook = { activeColor: string; glowFrom: string; inactiveColor?: string; indicator?: 'glow' | 'soft'; indicatorColor?: string; className?: string };

/**
 * Web: floating pill (LumaBar). Vendor: glow behind the active tab; caretaker: soft
 * lavender pill. Same tabs, badges and behaviour as the app.
 */
function PartnerTabBar({ state, navigation, tabs, activeColor, glowFrom, inactiveColor = colors.muted, indicator, indicatorColor, className }: BottomTabBarProps & TabBarLook & { tabs: TabDef[] }) {
  const insets = useSafeAreaInsets();
  const { orders, bookings } = usePartnerStore();
  const badges: Record<string, number> = {
    VendorOrders: orders.filter((o) => o.status === 'new').length,
    CaretakerRequests: bookings.filter((b) => b.status === 'requested').length,
  };
  return (
    <LumaBar
      placement="inline"
      ariaLabel="Lifeline 360 Partner"
      active={state.index}
      bottomInset={insets.bottom}
      className={className}
      indicator={indicator}
      indicatorColor={indicatorColor}
      glowFrom={glowFrom}
      glowTo={activeColor}
      activeColor={activeColor}
      inactiveColor={inactiveColor}
      hoverColor={activeColor}
      items={state.routes.map((route, index) => {
        const tab = tabs.find((t) => t.name === route.name) ?? tabs[0];
        const focused = state.index === index;
        return { key: route.key, label: tab.label, badge: badges[route.name] ?? 0, icon: <tab.Icon size={22} strokeWidth={focused ? 2.2 : 1.8} /> };
      })}
      onSelect={(index) => {
        const route = state.routes[index];
        const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name);
      }}
    />
  );
}

/** Pharmacies get the mint pill bar with labels; caretakers keep the LumaBar. */
function VendorTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { orders } = usePartnerStore();
  const newOrders = orders.filter((o) => o.status === 'new').length;
  return (
    <PharmacyBottomNav
      activeIndex={state.index}
      bottomInset={insets.bottom}
      items={state.routes.map((route) => {
        const tab = VENDOR_TABS.find((t) => t.name === route.name) ?? VENDOR_TABS[0];
        return {
          key: route.key,
          name: route.name as PharmacyTabItem['name'],
          label: tab.label,
          badge: route.name === 'VendorOrders' ? newOrders : undefined,
        };
      })}
      onSelect={(index) => {
        const route = state.routes[index];
        const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name);
      }}
    />
  );
}

const renderVendorTabBar = (p: BottomTabBarProps) => <VendorTabBar {...p} />;
const renderCaretakerTabBar = (p: BottomTabBarProps) => (
  <PartnerTabBar {...p} tabs={CARETAKER_TABS} activeColor={P.purple} glowFrom={P.purple} inactiveColor={P.muted} indicator="soft" indicatorColor={P.purpleSoft} className="bg-[#F5F7FA]" />
);

function VendorTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }} tabBar={renderVendorTabBar}>
      {VENDOR_TABS.map((t) => (
        <Tab.Screen key={t.name} name={t.name} component={t.component} />
      ))}
    </Tab.Navigator>
  );
}

function CaretakerTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }} tabBar={renderCaretakerTabBar}>
      {CARETAKER_TABS.map((t) => (
        <Tab.Screen key={t.name} name={t.name} component={t.component} />
      ))}
    </Tab.Navigator>
  );
}

/** Screens where an incoming alert must not interrupt the partner. */
const NO_INTERRUPT = new Set(['OrderAlert', 'RequestAlert', 'MaskedCall', 'Handover', 'CompleteService', 'CheckIn', 'Packing', 'RxQuote']);

/** Opens the full-screen alert when a new order or booking request arrives. */
function AlertWatcher() {
  const { session, orders, bookings } = usePartnerStore();
  const pendingOrder = orders.find((o) => o.status === 'new' && !o.seen);
  const pendingRequest = bookings.find((b) => b.status === 'requested' && !b.seen);
  const id = session.role === 'vendor' ? pendingOrder?.id : session.role === 'caretaker' ? pendingRequest?.id : undefined;

  useEffect(() => {
    if (!id || session.kycStatus !== 'approved' || !navigationRef.isReady()) return;
    const current = navigationRef.getCurrentRoute()?.name ?? '';
    const inApp = navigationRef.getRootState()?.routes.some((r) => r.name === 'VendorTabs' || r.name === 'CaretakerTabs');
    if (!inApp || NO_INTERRUPT.has(current)) return;
    navigationRef.navigate(session.role === 'vendor' ? 'OrderAlert' : 'RequestAlert', { id });
  }, [id, session.role, session.kycStatus]);
  return null;
}

/**
 * Web: the app lives under /partner, with the login's own segment — /partner/pharmacy or
 * /partner/nursing — supplied by index.tsx, so a link opens the login it names. Every screen
 * gets a URL (sign-in, onboarding and live alerts are never reopened from a link).
 */
const SKIP = ['Splash', 'Login', 'Otp', 'RoleSelection', 'BasicDetails', 'KycDocuments', 'DocumentUpload', 'KycPending', 'Welcome', 'OrderAlert', 'RequestAlert', 'MaskedCall', 'CheckIn', 'ActiveService', 'CompleteService', 'Handover', 'Packing', 'RxQuote'];
const TAB_GROUPS = { VendorTabs: VENDOR_TABS.map((t) => t.name), CaretakerTabs: CARETAKER_TABS.map((t) => t.name) };

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.teal } };

const PUBLIC_PARTNER_ROUTES = new Set(['Splash', 'Login', 'Otp', 'RoleSelection']);
function PartnerAuthWatcher() {
  const { hydrated, session } = usePartnerStore();
  useEffect(() => {
    if (!hydrated || session.isLoggedIn || !navigationRef.isReady()) return;
    const current = navigationRef.getCurrentRoute()?.name;
    if (current && !PUBLIC_PARTNER_ROUTES.has(current)) {
      navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
    }
  }, [hydrated, session.isLoggedIn]);
  return null;
}

export default function RootNavigator({ basePath = '/partner' }: { basePath?: string }) {
  const linking = useMemo(() => ({ basePath, skip: SKIP }), [basePath]);
  return (
    <NavigationContainer ref={navigationRef} theme={theme} onReady={syncStatusBar} onStateChange={syncStatusBar} linking={linking}>
      <PartnerAuthWatcher />
      <AlertWatcher />
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }} initialRouteName="Splash" tabGroups={TAB_GROUPS}>
        <Stack.Screen name="Splash" component={SplashScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Login" component={LoginScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Otp" component={OtpScreen} />
        <Stack.Screen name="RoleSelection" component={RoleSelectionScreen} />
        <Stack.Screen name="BasicDetails" component={BasicDetailsScreen} />
        <Stack.Screen name="KycDocuments" component={KycDocumentsScreen} />
        <Stack.Screen name="DocumentUpload" component={DocumentUploadScreen} />
        <Stack.Screen name="KycPending" component={KycPendingScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ animation: 'fade' }} />

        <Stack.Screen name="VendorTabs" component={VendorTabs} options={{ animation: 'fade' }} />
        <Stack.Screen name="CaretakerTabs" component={CaretakerTabs} options={{ animation: 'fade' }} />

        <Stack.Screen name="OrderAlert" component={OrderAlertScreen} options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
        <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
        <Stack.Screen name="RxQuote" component={RxQuoteScreen} />
        <Stack.Screen name="Packing" component={PackingScreen} />
        <Stack.Screen name="Handover" component={HandoverScreen} />
        <Stack.Screen name="OrderHistory" component={OrderHistoryScreen} />
        <Stack.Screen name="MedicineForm" component={MedicineFormScreen} />
        <Stack.Screen name="Categories" component={CategoriesScreen} />
        <Stack.Screen name="PharmacyProfile" component={PharmacyProfileScreen} />

        <Stack.Screen name="RequestAlert" component={RequestAlertScreen} options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
        <Stack.Screen name="BookingDetail" component={BookingDetailScreen} />
        <Stack.Screen name="CheckIn" component={CheckInScreen} />
        <Stack.Screen name="ActiveService" component={ActiveServiceScreen} />
        <Stack.Screen name="CompleteService" component={CompleteServiceScreen} />
        <Stack.Screen name="Availability" component={AvailabilityScreen} />
        <Stack.Screen name="ServicesRates" component={ServicesRatesScreen} />
        <Stack.Screen name="Ratings" component={RatingsScreen} />
        <Stack.Screen name="EditCaretakerProfile" component={EditCaretakerProfileScreen} />

        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        <Stack.Screen name="Transactions" component={TransactionsScreen} />
        <Stack.Screen name="MaskedCall" component={MaskedCallScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="DocumentsStatus" component={DocumentsStatusScreen} />
        <Stack.Screen name="PayoutAccount" component={PayoutAccountScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Help" component={HelpScreen} />
        <Stack.Screen name="Legal" component={LegalScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
