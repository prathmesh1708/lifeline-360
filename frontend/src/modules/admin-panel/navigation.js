import {
  Activity,
  Ambulance,
  Bike,
  BadgePercent,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  Crown,
  Droplet,
  FileCheck2,
  FlaskConical,
  Globe,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  LifeBuoy,
  Map as MapIcon,
  Bell,
  Pill,
  ScrollText,
  Settings,
  ShieldCheck,
  Siren,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react'

/**
 * The Master Admin sidebar — every section from docs/BACKEND-MASTER-PLAN.md §2.
 * `permission` hides an item from staff without it. `phase` marks sections not
 * built yet: they open a "coming in Phase N" page so the full structure is
 * visible from day one.
 */
export const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
      { to: 'emergency', label: 'Emergency (SOS)', icon: Siren, permission: 'operations.view' },
      { to: 'operations', label: 'Live operations', icon: Activity, permission: 'operations.view' },
    ],
  },
  {
    label: 'People',
    items: [
      { to: 'users', label: 'App users', icon: Users, permission: 'users.view' },
      { to: 'drivers', label: 'Drivers & fleet', icon: Ambulance, permission: 'drivers.view' },
      { to: 'delivery-riders', label: 'Delivery riders', icon: Bike, permission: 'drivers.view' },
      { to: 'vendors', label: 'Medicine vendors', icon: Pill, permission: 'vendors.view' },
      { to: 'caretakers', label: 'Nurses & caretakers', icon: HeartHandshake, permission: 'caretakers.view' },
      { to: 'labs', label: 'Laboratories', icon: FlaskConical, permission: 'labs.view' },
      { to: 'blood-banks', label: 'Blood banks', icon: Droplet, permission: 'bloodBanks.view' },
      { to: 'hospitals-partners', label: 'Hospitals', icon: Building2, permission: 'hospitals.view' },
      { to: 'kyc', label: 'KYC queue', icon: FileCheck2, permission: 'kyc.view' },
    ],
  },
  {
    label: 'Services',
    items: [
      { to: 'bookings', label: 'Bookings & orders', icon: CalendarCheck, permission: 'bookings.view' },
      { to: 'catalog', label: 'Catalogue', icon: BookOpen, permission: 'catalog.view' },
      { to: 'hospitals', label: 'Hospital & blood bank directory', icon: MapIcon, permission: 'catalog.view' },
      { to: 'membership', label: 'Membership', icon: Crown, permission: 'membership.view' },
    ],
  },
  {
    label: 'Money',
    items: [
      { to: 'pricing', label: 'Pricing & commission', icon: HandCoins, permission: 'pricing.view' },
      { to: 'payments', label: 'Payments & payouts', icon: Wallet, permission: 'payments.view' },
      { to: 'offers', label: 'Offers & coupons', icon: BadgePercent, permission: 'offers.view' },
    ],
  },
  {
    label: 'Content & engagement',
    items: [
      { to: 'web-settings', label: 'Web settings', icon: Globe, permission: 'content.view' },
      { to: 'app-settings', label: 'App settings', icon: Smartphone, permission: 'content.view' },
      { to: 'notifications', label: 'Notifications', icon: Bell, permission: 'notifications.view' },
      { to: 'support', label: 'Support', icon: LifeBuoy, permission: 'support.view' },
      { to: 'reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' },
    ],
  },
  {
    label: 'System',
    items: [
      { to: 'settings', label: 'Settings', icon: Settings, permission: 'settings.view' },
      { to: 'staff', label: 'Admin staff', icon: ShieldCheck, permission: 'staff.view' },
      { to: 'roles', label: 'Roles & permissions', icon: ScrollText, permission: ['staff.view', 'roles.write'] },
    ],
  },
]

/** Where someone lands after signing in: partner staff go straight to their own panel. */
export const homePath = (admin) => (admin?.scope?.kind === 'lab' ? '/admin/labs' : admin?.scope?.kind === 'blood_bank' ? '/admin/blood-banks' : '/admin/dashboard')

export const PLACEHOLDER_SECTIONS = NAV_GROUPS.flatMap((g) => g.items).filter((item) => item.phase)
