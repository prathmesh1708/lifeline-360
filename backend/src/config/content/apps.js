import { area, block, color, image, lines, list, sub, text } from './fields.js'

/**
 * Editable content of the three apps. `login` narrows a group to one of an
 * app's logins; the values are the same, only the admin screen sorts by it.
 */

const setting = (key, label, type, value, extra = {}) => ({ key, label, type, default: value, public: true, ...extra })
const SLIDE_ITEM = [sub('image', 'image', 'Photo', { required: true }), sub('text', 'title', 'Title', { required: true }), sub('textarea', 'text', 'Text')]
const EMPTY_ITEM = [sub('image', 'image', 'Picture', { help: 'Leave empty to keep the drawn icon.' }), sub('text', 'title', 'Title', { required: true }), sub('textarea', 'text', 'Text')]

/** The list of "nothing here yet" screens of one login. */
const emptyScreens = (key, rows) =>
  list(key, 'Screens shown when there is nothing yet', rows.map(([id, , title, description]) => ({ id, image: '', title, text: description })), {
    fixed: true,
    ordered: false,
    labels: Object.fromEntries(rows.map(([id, label]) => [id, label])),
    item: EMPTY_ITEM,
  })

/** Logo and name used in the app's headers. */
const brand = (app, name) => [
  image(`${app}.brand.logo`, 'Logo', '', { contain: true, help: 'Shown in headers and on the login screen. Leave empty to keep the drawn logo.' }),
  text(`${app}.brand.name`, 'Name next to the logo', name, { required: true, help: 'The last word is shown in colour.' }),
]

const versionGroup = (app, label) => ({
  key: `app_${app}`,
  app,
  label: 'Version & maintenance',
  description: `Ask people to update the ${label}, or pause it for a while. Store links are in Web settings → App & login links.`,
  permission: 'settings',
  fields: [
    ...block(
      'Version',
      setting(`app.${app}.latestVersion`, 'Latest version', 'text', '1.0.0', { apps: [app], help: 'Anyone below it is told an update is available.' }),
      setting(`app.${app}.minVersion`, 'Oldest version allowed', 'text', '1.0.0', { apps: [app], help: 'Anyone below it must update before using the app.' }),
      setting(`app.${app}.updateMessage`, 'Update message', 'textarea', 'A new version of Lifeline 360 is available with improvements and fixes.', { apps: [app] })
    ),
    ...block(
      'Maintenance',
      setting(`app.${app}.maintenance`, 'Maintenance mode', 'boolean', false, { apps: [app], help: 'Blocks the app with the message below. Bookings already running keep running.' }),
      setting(`app.${app}.maintenanceMessage`, 'Maintenance message', 'textarea', 'We are making improvements and will be back shortly.', { apps: [app] }),
      image(`${app}.maintenance.image`, 'Picture on the maintenance and update screens', '', { help: 'A GIF or animated WebP plays here.' })
    ),
  ],
})

const USER = [
  {
    key: 'user_start',
    label: 'Logo & splash screen',
    description: 'The first screen people see while the app opens.',
    fields: [
      ...block('Logo in the app', brand('user', 'Lifeline 360'), text('user.brand.tag', 'Small line under the name', 'HEALTHCARE')),
      ...block(
        'Splash screen',
        image('user.splash.image', 'Picture', 'builtin:user/logo-mark.png', { contain: true, help: 'A GIF or animated WebP plays here.' }),
        text('user.splash.title', 'Title', 'LIFE LINE 360'),
        color('user.splash.titleColor', 'Title colour', '#701282'),
        text('user.splash.subtitle', 'Small line', 'SINCE 2026'),
        color('user.splash.subtitleColor', 'Small line colour', '#C62E57'),
        text('user.splash.tagline', 'Line at the bottom', 'Healthcare, one tap away'),
        color('user.splash.background', 'Background colour', '#FFFFFF')
      ),
    ],
  },
  {
    key: 'user_welcome',
    label: 'Welcome slides',
    description: 'Shown once, the first time someone opens the app.',
    fields: [
      list('user.welcome.slides', 'Slides', [
        { id: 'doctors', image: 'builtin:user/hero-care.jpg', title: 'Doctors you can trust', text: 'Book clinic visits or video consultations with verified doctors near you.' },
        { id: 'home-care', image: 'builtin:user/banner-nurse.jpg', title: 'Care that comes home', text: 'Nurses, caretakers, lab sample pickup and medicines delivered to your door.' },
        { id: 'emergency', image: 'builtin:user/banner-family.jpg', title: 'Help in an emergency', text: 'Book an ambulance in seconds, track it live and find blood when it matters.' },
      ], { item: SLIDE_ITEM, itemName: 'slide', min: 1, max: 6 }),
    ],
  },
  {
    key: 'user_login',
    label: 'Login screen',
    fields: [
      image('user.login.image', 'Photo at the top', '', { help: 'Leave empty for no photo.' }),
      text('user.login.title', 'Heading', 'Log in or sign up', { required: true }),
      area('user.login.text', 'Text', 'Enter your mobile number. We’ll send a 6-digit code — new here? Your account is created when you verify.'),
      text('user.login.terms', 'Line above the button', 'By continuing you agree to our Terms and Privacy Policy.'),
    ],
  },
  {
    key: 'user_home',
    label: 'Home: service tiles & icons',
    description: 'To switch a service off, use System → Settings → Services on / off.',
    fields: [
      text('user.home.search', 'Search box hint', 'Search doctors, medicines or tests', { required: true }),
      list('user.home.tiles', 'Photo tiles', [
        { id: 'ayushman', image: 'builtin:user/svc-hospital.jpg', title: 'Hospitals', text: 'Ayushman empanelled', background: '' },
        { id: 'medicine', image: 'builtin:user/svc-meds.jpg', title: 'Order medicines', text: 'Upload prescription', background: '' },
        { id: 'lab', image: 'builtin:user/svc-lab.jpg', title: 'Lab tests', text: 'Sample pickup at home', background: '' },
        { id: 'nursing', image: 'builtin:user/svc-nurse.jpg', title: 'Nursing care', text: 'Caretakers at home', background: '' },
      ], {
        fixed: true,
        hideable: true,
        labels: { ayushman: 'Hospitals', medicine: 'Medicines', lab: 'Lab tests', nursing: 'Nursing' },
        item: [sub('image', 'image', 'Photo', { required: true }), sub('text', 'title', 'Title', { required: true }), sub('text', 'text', 'Small text'), sub('color', 'background', 'Tile colour', { help: 'Empty = the service’s own colour.' })],
      }),
      list('user.home.quick', 'Small icon tiles', [
        { id: 'ambulance', image: '', title: 'Ambulance', badge: '24/7' },
        { id: 'blood', image: '', title: 'Blood bank', badge: '' },
        { id: 'report', image: '', title: 'Reports', badge: '' },
        { id: 'membership', image: '', title: 'Membership', badge: '' },
      ], {
        fixed: true,
        hideable: true,
        labels: { ambulance: 'Ambulance', blood: 'Blood bank', report: 'Reports', membership: 'Membership' },
        item: [sub('image', 'image', 'Icon picture', { contain: true, help: 'Leave empty to keep the drawn icon.' }), sub('text', 'title', 'Title', { required: true }), sub('text', 'badge', 'Badge', { help: 'For example “24/7”. Empty = no badge.', maxLength: 10 })],
      }),
      ...block(
        'Emergency button',
        text('user.sos.title', 'Title', 'Emergency ambulance', { required: true }),
        text('user.sos.text', 'Text', 'Hold to alert every free ambulance near you', { required: true })
      ),
      ...block('Health checkups', text('user.home.checkups', 'Heading', 'Popular health checkups', { required: true })),
    ],
  },
  {
    key: 'user_screens',
    label: 'Service screens',
    description: 'The photo and text at the top of these screens. For posters on any screen use Posters & banners.',
    fields: [
      ...block('Lab tests', image('user.lab.image', 'Photo', 'builtin:user/banner-lab.jpg', { required: true }), text('user.lab.title', 'Heading', 'Tests at home, reports in the app', { required: true }), text('user.lab.text', 'Text', 'NABL-accredited partner labs')),
      ...block(
        'Nursing & caretakers',
        image('user.nursing.image', 'Photo', 'builtin:user/banner-nurse.jpg', { required: true }),
        text('user.nursing.title', 'Heading', 'Trusted care at home', { required: true }),
        text('user.nursing.text', 'Text', 'Verified nurses and caretakers, background-checked and trained.'),
        lines('user.nursing.points', 'Points under the photo', ['ID & police verified', 'Trained staff', 'Replacement on request'], { max: 3 })
      ),
      ...block(
        'Membership',
        image('user.membership.image', 'Photo', 'builtin:user/banner-family.jpg', { required: true }),
        text('user.membership.title', 'Heading', 'One membership for the whole family', { required: true }),
        text('user.membership.text', 'Text', 'Consultation benefits and lab discounts across Lifeline 360.'),
        text('user.membership.note', 'Line under the button', 'Final benefit list and prices are announced at launch.')
      ),
    ],
  },
  {
    key: 'user_empty',
    label: 'Empty screens',
    description: 'What people see when they have no bookings, reports or messages yet.',
    fields: [
      emptyScreens('user.empty', [
        ['bookings', 'Bookings', 'No active bookings', 'Book a doctor, order medicines or schedule a test, and it will appear here.'],
        ['reports', 'Reports', 'No reports yet', 'Book a lab test and your digital report will appear here.'],
        ['cart', 'Medicine cart', 'Your cart is empty', 'Add medicines or upload a prescription and the pharmacist will add them for you.'],
        ['notifications', 'Notifications', 'You’re all caught up', 'Booking updates, reports and reminders will show up here.'],
      ]),
    ],
  },
  {
    key: 'user_support',
    label: 'Support & about',
    fields: [
      ...block(
        'Support',
        text('user.support.phone', 'Support phone', '', { format: 'phone', help: 'Empty = the support phone in Web settings → Contact & address.' }),
        text('user.support.whatsapp', 'WhatsApp number', '', { format: 'phone', help: 'Empty = the WhatsApp number in Web settings. With neither, “Chat” opens a request form.' }),
        text('user.support.email', 'Support email', '', { format: 'email', help: 'Empty = the support email in Web settings.' }),
        text('user.support.hours', 'Opening hours line', '')
      ),
      ...block('About', area('user.about.text', 'About Lifeline 360', 'Lifeline 360 brings doctor consultation, medicines, nursing and caretakers, ambulance, lab tests and blood bank services together in one app, with membership, calling support and live tracking. Since 2026.')),
    ],
  },
]

const DRIVER = [
  {
    key: 'driver_start',
    label: 'Logo & splash screen',
    description: 'The same for ambulance drivers and medicine riders.',
    fields: [
      ...block('Logo in the app', brand('driver', 'Lifeline Driver')),
      ...block(
        'Splash screen',
        image('driver.splash.image', 'Picture', '', { contain: true, help: 'Empty = the logo. A GIF or animated WebP plays here.' }),
        text('driver.splash.tagline', 'Line under the name', 'Emergency Ambulance Fleet Partner'),
        color('driver.splash.background', 'Background colour', '#0B1B2B')
      ),
    ],
  },
  {
    key: 'driver_login',
    label: 'Login & role choice',
    description: 'Where a new driver chooses between ambulance and medicine delivery.',
    fields: [
      ...block(
        'Login screen',
        image('driver.login.image', 'Photo at the top', '', { help: 'Leave empty for no photo.' }),
        text('driver.login.tagline', 'Line under the logo', 'Emergency Driver Partner Network'),
        text('driver.login.title', 'Heading', 'Log in or sign up', { required: true }),
        area('driver.login.text', 'Text', 'Already registered? Sign in with your mobile number. New here? Signing up creates your login. You then add your vehicle and documents, and we verify them before you can take trips.'),
        text('driver.login.support', 'Support line', 'Need fleet support? Contact {phone}', { help: '{phone} is the driver helpline.' })
      ),
      ...block(
        'Role choice',
        image('driver.choice.logo', 'Logo', '', { contain: true, help: 'Leave empty to keep today’s logo.' }),
        text('driver.choice.name', 'Name', 'Lifeline 360', { required: true }),
        text('driver.choice.tagline', 'Line under the name', 'Care. Deliver. Save Lives.'),
        text('driver.choice.title', 'Heading', 'Welcome Driver!', { required: true }),
        text('driver.choice.text', 'Text', 'Choose how you want to continue'),
        list('driver.choice.cards', 'Choices', [
          { id: 'driver', image: '', title: 'Ambulance Driver', text: 'Emergency trips and patient transport' },
          { id: 'medicine_delivery', image: '', title: 'Medicine Delivery', text: 'Pick up medicines from partner pharmacies' },
        ], {
          fixed: true,
          labels: { driver: 'Ambulance driver', medicine_delivery: 'Medicine rider' },
          item: [sub('image', 'image', 'Picture', { contain: true, help: 'Leave empty to keep the drawn picture.' }), sub('text', 'title', 'Title', { required: true }), sub('text', 'text', 'Text')],
        }),
        text('driver.choice.trust', 'Line at the bottom', 'Trusted Healthcare Partner')
      ),
    ],
  },
  {
    key: 'driver_support',
    label: 'Support numbers',
    description: 'Used by both ambulance drivers and medicine riders.',
    fields: [
      setting('emergency.driverHelpline', 'Driver helpline', 'phone', '1800-360-911', { apps: ['driver'], help: 'The number behind every “Call support” button in the Driver app.' }),
      text('driver.support.whatsapp', 'WhatsApp number', '', { format: 'phone', help: 'Leave empty to hide WhatsApp.' }),
      text('driver.support.email', 'Support email', '', { format: 'email', help: 'Empty = the partner email in Web settings.' }),
      text('driver.support.hours', 'Opening hours line', ''),
    ],
  },
  {
    key: 'driver_ambulance',
    login: 'driver',
    label: 'Ambulance driver screens',
    fields: [
      ...block(
        'SOS control room',
        text('driver.sos.title', 'Heading', 'Emergency SOS Hotline', { required: true }),
        area('driver.sos.text', 'Text', 'Direct priority dispatch link to Central Emergency Operations Command.'),
        lines('driver.sos.points', 'When to trigger an SOS', [
          'Ambulance mechanical breakdown or accident while transporting a patient.',
          'Road rage, security incident, or violent encounter.',
          'Urgent hospital triage diversion requested.',
          'Critical equipment failure (ventilator / defibrillator failure).',
        ], { max: 10 })
      ),
      ...block('Home', text('driver.ambulance.waiting', 'Line while waiting for a request', 'Emergencies near you arrive here while you are online.')),
      ...block('Empty screens', emptyScreens('driver.ambulance.empty', [['trips', 'Trips', 'No trips yet', 'Completed emergency trips will appear here.']])),
    ],
  },
  {
    key: 'driver_rider',
    login: 'medicine_delivery',
    label: 'Medicine rider screens',
    fields: [
      ...block('Support', text('driver.rider.support.title', 'Heading', '24×7 Medical Rider Support', { required: true }), area('driver.rider.support.text', 'Text', 'Need help with a pharmacy pickup, masked customer OTP, or damaged medicine package? Contact the Lifeline 360 dispatch team.')),
      ...block('About', text('driver.rider.about.title', 'Heading', 'Lifeline 360 · Medical Courier Network', { required: true }), area('driver.rider.about.text', 'Text', 'Built for verified pharmacy delivery partners delivering prescriptions and essential medical supplies safely with OTP-verified doorstep handoff.')),
      ...block('Empty screens', emptyScreens('driver.rider.empty', [['home', 'Home: no active delivery', 'No active deliveries right now.', 'Stay online to receive new pharmacy orders.']])),
    ],
  },
]

const PARTNER = [
  {
    key: 'partner_start',
    label: 'Logo & splash screen',
    description: 'The same for pharmacies and nurses.',
    fields: [
      ...block('Logo in the app', brand('partner', 'Lifeline 360'), text('partner.brand.tag', 'Small line under the name', 'Partner')),
      ...block(
        'Splash screen',
        image('partner.splash.image', 'Picture', '', { contain: true, help: 'Empty = the logo. A GIF or animated WebP plays here.' }),
        text('partner.splash.tagline', 'Line at the bottom', 'For pharmacies, nurses and caretakers'),
        color('partner.splash.background', 'Background colour', '#1C2340')
      ),
    ],
  },
  {
    key: 'partner_login',
    label: 'Login & role choice',
    description: 'Where a new partner chooses between pharmacy and nursing.',
    fields: [
      ...block(
        'Login screen',
        image('partner.login.image', 'Photo at the top', '', { help: 'Leave empty for no photo.' }),
        text('partner.login.title', 'Heading', 'Log in or sign up', { required: true }),
        area('partner.login.text', 'Text', 'For pharmacies and home-care nurses working with Lifeline 360. New here? Signing up creates your login. You then complete a short registration, and we verify it before you go live.'),
        text('partner.login.terms', 'Line at the bottom', 'By continuing you agree to the Partner Terms and Privacy Policy.')
      ),
      ...block(
        'Role choice',
        text('partner.choice.title', 'Heading', 'How will you work with us?', { required: true }),
        list('partner.choice.cards', 'Choices', [
          { id: 'vendor', image: '', title: 'Medicine vendor', text: 'Licensed pharmacy or chemist', points: ['Receive medicine and prescription orders', 'Manage your catalogue, prices and stock', 'Hand orders to Lifeline riders'], webText: 'Run your pharmacy: orders, catalogue and payouts.' },
          { id: 'caretaker', image: '', title: 'Nurse or caretaker', text: 'GNM / ANM / BSc nurse or trained caregiver', points: ['Get home-care booking requests near you', 'Set your weekly availability and rates', 'Check in, track care tasks, get paid weekly'], webText: 'Take home-care bookings for patients near you.' },
        ], {
          fixed: true,
          labels: { vendor: 'Pharmacy', caretaker: 'Nurse & caretaker' },
          item: [
            sub('image', 'image', 'Picture', { contain: true, help: 'Leave empty to keep the drawn picture.' }),
            sub('text', 'title', 'Title', { required: true }),
            sub('text', 'text', 'Text'),
            sub('lines', 'points', 'Points', { max: 6 }),
            sub('text', 'webText', 'Text on the website’s /partner page'),
          ],
        }),
        text('partner.choice.note', 'Note under the choices', 'One account works in one role. To offer both, register the second with another mobile number.')
      ),
      ...block(
        'Website’s /partner page',
        image('partner.choice.logo', 'Logo', '', { contain: true, help: 'Leave empty to keep today’s logo.' }),
        text('partner.choice.tagline', 'Line under the name', 'Care. Deliver. Save Lives.'),
        text('partner.choice.webTitle', 'Heading', 'Welcome Partner!', { required: true }),
        text('partner.choice.webText', 'Text', 'Which login are you signing in with?'),
        text('partner.choice.trust', 'Line at the bottom', 'Trusted Healthcare Partner')
      ),
    ],
  },
  {
    key: 'partner_support',
    label: 'Support numbers',
    description: 'Used by both pharmacies and nurses.',
    fields: [
      text('partner.support.phone', 'Support phone', '1800 360 911', { format: 'phone' }),
      text('partner.support.whatsapp', 'WhatsApp number', '+91 80456 70911', { format: 'phone', help: 'With the country code. Leave empty to hide WhatsApp.' }),
      text('partner.support.email', 'Support email', '', { format: 'email', help: 'Empty = the partner email in Web settings.' }),
      text('partner.support.hours', 'Opening hours line', 'Support is open 8 AM to 10 PM, every day.'),
    ],
  },
  {
    key: 'partner_vendor',
    login: 'vendor',
    label: 'Pharmacy screens',
    fields: [
      emptyScreens('partner.vendor.empty', [
        ['orders', 'Orders', 'Waiting for orders', 'New orders appear here with a sound and an accept timer.'],
        ['history', 'Order history', 'No orders found', 'Try another search or filter.'],
      ]),
    ],
  },
  {
    key: 'partner_caretaker',
    login: 'caretaker',
    label: 'Nurse & caretaker screens',
    fields: [
      emptyScreens('partner.caretaker.empty', [
        ['today', 'Today', 'No bookings yet', 'Requests that match your availability will appear here.'],
        ['requests', 'New requests', 'No new requests', 'Requests for your open slots arrive here with an alert.'],
      ]),
    ],
  },
]

const groupsOf = (app, groups) =>
  groups.map((group) => ({
    ...group,
    module: 'apps',
    app,
    fields: group.fields.map((f) => (f.content ? { ...f, apps: [app] } : f)),
  }))

export const APP_GROUPS = [
  ...groupsOf('user', [...USER, versionGroup('user', 'User app')]),
  ...groupsOf('driver', [...DRIVER, versionGroup('driver', 'Driver app')]),
  ...groupsOf('partner', [...PARTNER, versionGroup('partner', 'Partner app')]),
]
