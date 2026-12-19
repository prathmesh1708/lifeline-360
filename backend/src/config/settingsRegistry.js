import { APP_GROUPS } from './content/apps.js'
import { WEB_GROUPS } from './content/web.js'

/**
 * Every setting the admin panel can change, with its type and default.
 *
 * The admin screens draw their forms from this list (GET /admin/settings for
 * System → Settings, GET /admin/content for Web settings and App settings), and
 * GET /public/bootstrap returns the `public` ones to the website and apps.
 * To add a setting, add one field here — no other code needs to change.
 * Texts and pictures of the website and apps are in config/content/.
 *
 * Field: { key, label, type, default, help?, options?, public?, min?, max?, integer? }
 * Types: text | textarea | email | phone | url | number | boolean | select | multiselect
 * `public: true` → included in bootstrap. `apps` limits which clients receive it
 * (web, user, driver, partner); omitted = all.
 */

export const SERVICE_KEYS = [
  { key: 'ambulance', label: 'Ambulance' },
  { key: 'doctor', label: 'Doctor consultation' },
  { key: 'medicine', label: 'Medicine delivery' },
  { key: 'nursing', label: 'Nursing & caretakers' },
  { key: 'lab', label: 'Lab tests' },
  { key: 'blood', label: 'Blood bank' },
  { key: 'membership', label: 'Membership' },
  { key: 'ayushman', label: 'Ayushman hospitals' },
]

export const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
  { value: 'mr', label: 'मराठी (Marathi)' },
]

/** Working rules of the platform: System → Settings. */
const SYSTEM_GROUPS = [
  {
    key: 'services',
    label: 'Services on / off',
    description:
      'Switch a whole service off on the website and User app, e.g. while a city has no partners.',
    fields: [
      ...SERVICE_KEYS.map(({ key, label }) => ({
        key: `service.${key}.enabled`,
        label,
        type: 'boolean',
        default: true,
        public: true,
        apps: ['web', 'user'],
      })),
      {
        key: 'ayushman.requireVerifiedCard',
        label: 'Require a verified Ayushman card before an admission request',
        type: 'boolean',
        default: true,
        public: true,
        apps: ['user'],
        help: 'On: the customer’s card must be approved in the KYC queue first. Off: anyone can send a hospital an admission request.',
      },
      {
        key: 'ayushman.verificationFee',
        label: 'Ayushman card verification charge (₹)',
        type: 'number',
        integer: true,
        default: 299,
        min: 0,
        max: 5000,
        public: true,
        apps: ['web', 'user'],
        help: 'Charged once, after an admin approves the card — never for a card that is rejected. The customer pays it before they can send admission requests. Set to 0 to verify cards free of charge. Changing it does not alter a charge already raised.',
      },
    ],
  },
  {
    key: 'operations',
    label: 'Operations',
    description: 'Timers and limits the apps and dispatch use.',
    fields: [
      {
        key: 'ops.ambulanceRequestSeconds',
        label: 'Ambulance request countdown (seconds)',
        type: 'number',
        default: 30,
        min: 10,
        max: 120,
        public: true,
        apps: ['driver'],
      },
      {
        key: 'ops.orderAcceptMinutes',
        label: 'Vendor order accept time (minutes)',
        type: 'number',
        default: 5,
        min: 1,
        max: 30,
        public: true,
        apps: ['partner'],
      },
      {
        key: 'ops.caretakerRespondMinutes',
        label: 'Caretaker request respond time (minutes)',
        type: 'number',
        default: 15,
        min: 5,
        max: 120,
        public: true,
        apps: ['partner'],
      },
      {
        key: 'ops.maxDispatchRadiusKm',
        label: 'Ambulance search radius (km)',
        type: 'number',
        default: 15,
        min: 1,
        max: 100,
      },
      {
        key: 'ops.hospitalRadiusKm',
        label: 'Hospitals shown as nearby (km)',
        help: 'The hospital list shows hospitals within this distance of the customer. Searching by name finds any hospital.',
        type: 'number',
        default: 30,
        min: 1,
        max: 300,
      },
      {
        key: 'ops.ambulanceTypeFallback',
        label: 'Send a better ambulance when the booked type is busy',
        type: 'boolean',
        default: true,
        help: 'If no BLS is online, offer the job to an ALS or ICU crew instead, at the fare the customer was quoted. A lesser ambulance is never sent to a higher booking, and a mortuary van is never substituted.',
      },
      {
        key: 'calls.enabled',
        label: 'In-app calling',
        type: 'boolean',
        default: true,
        help: 'Lets a customer and their driver, delivery rider, caretaker or pharmacy call each other during a booking. Both see the Lifeline number, never each other’s.',
      },
      {
        key: 'calls.perJobLimit',
        label: 'Calls each person can place per booking (0 = no limit)',
        type: 'number',
        default: 10,
        min: 0,
        max: 100,
      },
      {
        key: 'ops.sosEnabled',
        label: 'Emergency SOS button',
        type: 'boolean',
        default: true,
        public: true,
        apps: ['user'],
        help: 'One tap in the User app alerts every free ambulance nearby at once, with no booking form.',
      },
      {
        key: 'ops.sosBroadcastSeconds',
        label: 'SOS alert window (seconds)',
        type: 'number',
        default: 45,
        min: 15,
        max: 180,
        public: true,
        apps: ['driver'],
        help: 'How long every nearby driver sees an SOS before it falls back to asking them one by one.',
      },
      {
        key: 'ops.sosRadiusKm',
        label: 'SOS search radius (km)',
        type: 'number',
        default: 25,
        min: 1,
        max: 100,
        help: 'Wider than the normal radius — an emergency takes whoever can come.',
      },
      {
        key: 'ops.deliveryRadiusKm',
        label: 'Medicine rider search radius (km)',
        type: 'number',
        default: 20,
        min: 1,
        max: 100,
        help: 'How far from the pharmacy a packed order looks for a Lifeline delivery rider.',
      },
      {
        key: 'ops.deliveryOfferSeconds',
        label: 'Medicine delivery offer countdown (seconds)',
        type: 'number',
        default: 45,
        min: 15,
        max: 180,
        public: true,
        apps: ['driver'],
      },
      {
        key: 'ops.sosDefaultAmbulanceType',
        label: 'SOS ambulance type',
        type: 'text',
        default: '',
        help: 'Ambulance type code used for an SOS. Leave empty to use the first active type.',
      },
    ],
  },
  {
    key: 'medicine',
    label: 'Medicine orders',
    description: 'Delivery charges and how far pharmacies deliver.',
    fields: [
      {
        key: 'medicine.deliveryFee',
        label: 'Delivery fee (₹)',
        type: 'number',
        integer: true,
        default: 30,
        min: 0,
        max: 500,
        public: true,
        apps: ['user', 'web'],
      },
      {
        key: 'medicine.freeDeliveryAbove',
        label: 'Free delivery above (₹, 0 = never)',
        type: 'number',
        integer: true,
        default: 499,
        min: 0,
        max: 100000,
        public: true,
        apps: ['user', 'web'],
      },
      {
        key: 'medicine.riderPayWhenFree',
        label: 'Rider pay when delivery is free (₹)',
        type: 'number',
        integer: true,
        default: 30,
        min: 0,
        max: 500,
        help: 'The customer pays nothing, so Lifeline pays the rider this much. When there is a delivery fee, the rider earns from the fee instead. The rider’s commission rate applies to both.',
      },
      {
        key: 'medicine.minOrder',
        label: 'Minimum order (₹)',
        type: 'number',
        integer: true,
        default: 0,
        min: 0,
        max: 100000,
        public: true,
        apps: ['user'],
      },
      {
        key: 'medicine.maxRadiusKm',
        label: 'Furthest pharmacy to route to (km)',
        type: 'number',
        default: 8,
        min: 1,
        max: 50,
      },
      {
        key: 'medicine.rxAutoRead',
        label: 'Read prescriptions automatically',
        type: 'boolean',
        default: true,
        help: 'Medicines on an uploaded prescription are pre-filled for the pharmacist to check. Uses free OCR (best on printed prescriptions); set ANTHROPIC_API_KEY on the server to read handwriting with AI.',
      },
    ],
  },
  {
    key: 'lab',
    label: 'Lab tests',
    description: 'Home sample collection.',
    fields: [
      {
        key: 'lab.slotCapacity',
        label: 'Bookings per collection slot per day',
        type: 'number',
        default: 20,
        min: 1,
        max: 500,
      },
      {
        key: 'lab.collectionFee',
        label: 'Home collection fee (₹)',
        type: 'number',
        integer: true,
        default: 0,
        min: 0,
        max: 2000,
        public: true,
        apps: ['user', 'web'],
      },
    ],
  },
  {
    key: 'doctor',
    label: 'Doctor consultations',
    description:
      'Booking rules and the video room. Each doctor’s days, hours and fees are in Catalogue → Doctors.',
    fields: [
      {
        key: 'doctor.minLeadMinutes',
        label: 'Earliest booking (minutes from now)',
        type: 'number',
        default: 30,
        min: 0,
        max: 1440,
      },
      {
        key: 'doctor.cancelBeforeMinutes',
        label: 'Customers can cancel up to (minutes before)',
        type: 'number',
        default: 60,
        min: 0,
        max: 2880,
        public: true,
        apps: ['user'],
      },
      {
        key: 'doctor.videoBaseUrl',
        label: 'Video room address',
        type: 'text',
        default: 'https://meet.jit.si/',
        hint: 'Each consult gets its own private room under this address.',
      },
    ],
  },
  {
    key: 'membership',
    label: 'Membership benefits',
    description: 'What members save. Plan prices and durations are in Membership.',
    fields: [
      {
        key: 'membership.labDiscountPercent',
        label: 'Member discount on lab tests (%)',
        type: 'number',
        default: 10,
        min: 0,
        max: 100,
        public: true,
        apps: ['user', 'web'],
      },
      {
        key: 'membership.labDiscountLabShare',
        label: 'Lab’s part of the member discount (%)',
        type: 'number',
        default: 50,
        min: 0,
        max: 100,
        help: 'Who pays for the member discount on tests of registered labs. 50 = half the lab, half Lifeline; 100 = all the lab; 0 = all Lifeline.',
      },
      {
        key: 'membership.consultDiscountPercent',
        label: 'Member discount on doctor consultations (%)',
        type: 'number',
        default: 10,
        min: 0,
        max: 100,
        public: true,
        apps: ['user', 'web'],
      },
    ],
  },
  {
    key: 'nursing',
    label: 'Nursing & caretakers',
    description: 'How far caretakers travel and how close they must be to check in.',
    fields: [
      {
        key: 'nursing.maxRadiusKm',
        label: 'Furthest caretaker to offer a booking to (km)',
        type: 'number',
        default: 15,
        min: 1,
        max: 100,
      },
      {
        key: 'nursing.checkInRadiusM',
        label: 'Check-in distance from the address (metres)',
        type: 'number',
        default: 300,
        min: 50,
        max: 5000,
        public: true,
        apps: ['partner'],
      },
    ],
  },
  {
    key: 'languages',
    label: 'Languages',
    description: 'Languages people can choose in the apps and on the website.',
    fields: [
      {
        key: 'lang.enabled',
        label: 'Enabled languages',
        type: 'multiselect',
        options: LANGUAGES,
        default: ['en', 'hi'],
        public: true,
      },
      {
        key: 'lang.default',
        label: 'Default language',
        type: 'select',
        options: LANGUAGES,
        default: 'en',
        public: true,
      },
    ],
  },
  {
    key: 'enquiries',
    label: 'Website enquiries',
    description: 'Where website form submissions are emailed.',
    fields: [
      {
        key: 'enquiry.notifyEmails',
        label: 'Notify these emails',
        type: 'textarea',
        default: '',
        help: 'One email per line. Empty = the MAIL_TO address in backend/.env.',
      },
    ],
  },
]

/**
 * Every group, with the admin screen it belongs to: `system` (System → Settings),
 * `web` (Web settings) or `apps` (App settings). Content of the last two lives in
 * config/content/.
 */
export const SETTINGS_GROUPS = [...SYSTEM_GROUPS.map((group) => ({ ...group, module: 'system' })), ...WEB_GROUPS, ...APP_GROUPS]

export const SETTINGS_FIELDS = SETTINGS_GROUPS.flatMap((group) => group.fields)
export const FIELD_BY_KEY = new Map(SETTINGS_FIELDS.map((field) => [field.key, field]))
