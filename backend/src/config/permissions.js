/**
 * Every admin permission key, grouped by the admin-panel section it unlocks.
 * Roles store a subset of these keys; `super_admin` bypasses checks entirely.
 *
 * Add keys here as later phases add sections — the Roles screen reads this
 * list from GET /api/v1/admin/roles/permissions, so it never needs editing.
 */
export const PERMISSION_GROUPS = [
  { key: 'dashboard', label: 'Dashboard', permissions: ['dashboard.view'] },
  { key: 'operations', label: 'Live operations', permissions: ['operations.view', 'operations.dispatch'] },
  { key: 'users', label: 'Customers', permissions: ['users.view', 'users.write', 'users.block'] },
  { key: 'drivers', label: 'Drivers & fleet', permissions: ['drivers.view', 'drivers.write'] },
  { key: 'vendors', label: 'Medicine vendors', permissions: ['vendors.view', 'vendors.write'] },
  { key: 'caretakers', label: 'Nurses / caretakers', permissions: ['caretakers.view', 'caretakers.write'] },
  { key: 'labs', label: 'Laboratories', permissions: ['labs.view', 'labs.write'] },
  { key: 'bloodBanks', label: 'Blood banks', permissions: ['bloodBanks.view', 'bloodBanks.write'] },
  { key: 'hospitals', label: 'Hospitals', permissions: ['hospitals.view', 'hospitals.write'] },
  { key: 'kyc', label: 'KYC queue', permissions: ['kyc.view', 'kyc.approve'] },
  { key: 'bookings', label: 'Bookings & orders', permissions: ['bookings.view', 'bookings.write'] },
  { key: 'catalog', label: 'Catalogue', permissions: ['catalog.view', 'catalog.write'] },
  { key: 'membership', label: 'Membership', permissions: ['membership.view', 'membership.write'] },
  { key: 'pricing', label: 'Pricing & commission', permissions: ['pricing.view', 'pricing.write'] },
  { key: 'payments', label: 'Payments & payouts', permissions: ['payments.view', 'payments.payout'] },
  { key: 'offers', label: 'Offers & coupons', permissions: ['offers.view', 'offers.write'] },
  { key: 'content', label: 'Website & app content', permissions: ['content.view', 'content.write'] },
  { key: 'enquiries', label: 'Enquiries', permissions: ['enquiries.view', 'enquiries.write'] },
  { key: 'notifications', label: 'Notifications', permissions: ['notifications.view', 'notifications.send'] },
  { key: 'support', label: 'Support & reviews', permissions: ['support.view', 'support.write'] },
  { key: 'reports', label: 'Reports', permissions: ['reports.view', 'reports.export'] },
  { key: 'settings', label: 'Settings', permissions: ['settings.view', 'settings.write'] },
  { key: 'staff', label: 'Admin staff & roles', permissions: ['staff.view', 'staff.write', 'roles.write'] },
  { key: 'audit', label: 'Audit log', permissions: ['audit.view'] },
]

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((group) => group.permissions)

/** Partner-scoped roles required by StaffPage and /panel/* routes — cannot be edited or deleted. */
export const SCOPED_ROLE_KEYS = ['lab_staff', 'blood_bank_staff', 'hospital_staff']

/** Roles created by the seed script. Editable later from the panel (except super_admin). */
export const DEFAULT_ROLES = [
  { key: 'super_admin', name: 'Super Admin', description: 'Full access to everything.', permissions: [], isSystem: true },
  {
    key: 'operations',
    name: 'Operations',
    description: 'Runs live dispatch, bookings and partners.',
    permissions: [
      'dashboard.view', 'operations.view', 'operations.dispatch', 'users.view', 'drivers.view',
      'vendors.view', 'caretakers.view', 'labs.view', 'bloodBanks.view', 'hospitals.view', 'bookings.view', 'bookings.write',
    ],
  },
  {
    key: 'kyc_reviewer',
    name: 'KYC Reviewer',
    description: 'Verifies partner documents.',
    permissions: ['dashboard.view', 'kyc.view', 'kyc.approve', 'drivers.view', 'vendors.view', 'caretakers.view', 'labs.view', 'bloodBanks.view', 'hospitals.view'],
  },
  {
    key: 'support',
    name: 'Support',
    description: 'Handles customers, complaints and enquiries.',
    permissions: ['dashboard.view', 'users.view', 'bookings.view', 'support.view', 'support.write', 'enquiries.view', 'enquiries.write'],
  },
  {
    key: 'content_editor',
    name: 'Content Editor',
    description: 'Edits the website, app content and catalogue.',
    permissions: ['dashboard.view', 'content.view', 'content.write', 'catalog.view', 'catalog.write', 'offers.view', 'offers.write'],
  },
  {
    key: 'blood_bank_staff',
    name: 'Blood bank staff',
    description: 'Partner blood bank: answers requests for their own bank and keeps its stock up to date. Give them a blood bank when creating the login.',
    permissions: ['bloodBanks.view', 'bloodBanks.write'],
  },
  {
    key: 'lab_staff',
    name: 'Laboratory staff',
    description: 'Partner lab: processes the samples sent to their lab and uploads reports. Give them a laboratory when creating the login.',
    permissions: ['labs.view', 'labs.write'],
  },
  {
    key: 'hospital_staff',
    name: 'Hospital staff',
    description: 'Partner hospital: answers admission requests for their own hospital and keeps its beds up to date. Give them a hospital when creating the login.',
    permissions: ['hospitals.view', 'hospitals.write'],
  },
  {
    key: 'finance',
    name: 'Finance',
    description: 'Payments, payouts, commission and reports.',
    permissions: ['dashboard.view', 'payments.view', 'payments.payout', 'pricing.view', 'pricing.write', 'reports.view', 'reports.export'],
  },
]
