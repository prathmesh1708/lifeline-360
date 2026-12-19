/**
 * Where a banner can be shown, who can see it and which screens it can open.
 * The admin's banner form is drawn from this (GET /admin/banner-options) and
 * validation/contentSchemas.js checks against it, so add choices only here —
 * and only once the website or app really uses them.
 */

/** Login types inside the Driver and Partner apps. Values are the partner roles used everywhere else. */
export const LOGINS = [
  { value: 'driver', label: 'Ambulance driver', app: 'driver' },
  { value: 'medicine_delivery', label: 'Medicine rider', app: 'driver' },
  { value: 'vendor', label: 'Pharmacy', app: 'partner' },
  { value: 'caretaker', label: 'Nurse & caretaker', app: 'partner' },
]

export const PLACEMENTS = [
  { value: 'home', label: 'Home', apps: ['web', 'user', 'driver', 'partner'] },
  { value: 'services', label: 'Services page', apps: ['web'] },
  { value: 'doctor', label: 'Doctors screen', apps: ['user'] },
  { value: 'medicine', label: 'Medicines screen', apps: ['user'] },
  { value: 'lab', label: 'Lab tests screen', apps: ['user'] },
  { value: 'nursing', label: 'Nursing screen', apps: ['user'] },
  { value: 'blood', label: 'Blood bank screen', apps: ['user'] },
  { value: 'hospital', label: 'Hospitals screen', apps: ['user'] },
  { value: 'membership', label: 'Membership screen', apps: ['user'] },
]

/** Screens a banner can open. `value` is the screen's name in that app's navigator. */
export const SCREENS = [
  { value: 'Bookings', label: 'My bookings', app: 'user' },
  { value: 'Health', label: 'Health records', app: 'user' },
  { value: 'Addresses', label: 'Saved addresses', app: 'user' },
  { value: 'Family', label: 'Family members', app: 'user' },
  { value: 'Help', label: 'Help & support', app: 'user' },
]

export const BANNER_STYLES = [
  { value: 'photo', label: 'Photo with text' },
  { value: 'poster', label: 'Full poster' },
]
