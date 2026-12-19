import { createRequire } from 'node:module'
import { ICON_ITEM, area, block, button, heading, image, lines, link, list, photo, select, sub, text, toggle } from './fields.js'

/** Today's service pages, partner types and feature lists, as the starting values. */
const lists = createRequire(import.meta.url)('./webLists.json')

const setting = (key, label, type, value, extra = {}) => ({ key, label, type, default: value, public: true, ...extra })
const storeLinks = (app, label) =>
  ['android', 'ios'].map((os) =>
    setting(`app.${app}.${os}Url`, `${label}: ${os === 'ios' ? 'App Store' : 'Play Store'} link`, 'url', '', { apps: ['web', app] })
  )
const withId = (prefix, rows) => rows.map((row, i) => ({ id: `${prefix}${i + 1}`, ...row }))
const LINK_ITEM = [sub('text', 'label', 'Text', { required: true }), sub('link', 'link', 'Opens', { required: true })]

/** Photo, small heading, heading and text at the top of a page. */
const hero = (key, eyebrow, title, description, picture) =>
  block('Top of the page', heading(`${key}.hero`, eyebrow, title, description), picture ? photo(`${key}.hero.photo`, 'Photo', ...picture) : [])

/** These two services have a page group of their own, so their texts for the shared service page are not used. */
const OWN_PAGE = { notFor: ['ayushman-hospitals', 'membership'] }

const SEO_ITEM = [sub('text', 'title', 'Page title', { required: true }), sub('textarea', 'text', 'Description')]

const GROUPS = [
  {
    key: 'web_brand',
    label: 'Brand & logo',
    description: 'The name and logo on every page of the website.',
    fields: [
      setting('brand.name', 'Brand name', 'text', 'Lifeline 360', { required: true, help: 'Also shown in the apps.' }),
      area('web.brand.description', 'Short description', 'Lifeline 360 helps you find hospitals that accept your Ayushman card and brings ambulance booking, home nursing and caretakers, medicine delivery, lab tests with home sample collection and blood bank requests together in one app.', { help: 'Shown in the footer and in Google results.' }),
      image('web.brand.logo', 'Logo', '', { contain: true, help: 'Leave empty to keep the drawn heartbeat logo.' }),
      image('web.brand.logoDark', 'Logo for dark backgrounds', '', { contain: true, help: 'Used in the footer. Empty = the logo above.' }),
      toggle('web.brand.logoWithName', 'Show the brand name next to the logo', true, { help: 'Turn off if your logo already has the name in it.' }),
      image('web.brand.favicon', 'Browser tab icon', '', { contain: true, help: 'A square PNG. Leave empty to keep today’s icon.' }),
    ],
  },
  {
    key: 'web_contact',
    label: 'Contact & address',
    description: 'Phone numbers, emails, office address and social pages. The apps use the support phone and email too.',
    fields: [
      ...block(
        'Contact',
        setting('contact.phone', 'Support phone', 'phone', '+91 98765 43210'),
        setting('contact.whatsapp', 'WhatsApp number', 'phone', '', { help: 'Leave empty to hide WhatsApp.' }),
        setting('contact.email', 'Support email', 'email', 'care@lifeline360.in'),
        setting('contact.partnerEmail', 'Partner email', 'email', 'partners@lifeline360.in'),
        setting('emergency.number', 'National emergency number', 'phone', '112', { help: 'Shown wherever emergencies are mentioned.' })
      ),
      ...block(
        'Office',
        setting('contact.address', 'Office address', 'textarea', 'Lifeline 360 Healthcare, New Delhi, India'),
        link('web.contact.mapLink', 'Map link', '', { help: 'A Google Maps link. The address then opens the map.' })
      ),
      ...block(
        'Social pages (empty = hidden)',
        ['facebook', 'instagram', 'x', 'youtube', 'linkedin'].map((n) =>
          setting(`social.${n}`, n === 'x' ? 'X (Twitter)' : n === 'youtube' ? 'YouTube' : n === 'linkedin' ? 'LinkedIn' : n[0].toUpperCase() + n.slice(1), 'url', '', { apps: ['web', 'user'] })
        )
      ),
    ],
  },
  {
    key: 'web_links',
    label: 'App & login links',
    description: 'Where “Get the app” and “Log in” lead. A store without a link says “Coming soon”.',
    fields: [
      ...block('User app', storeLinks('user', 'User app')),
      ...block('Driver app (ambulance drivers and medicine riders)', storeLinks('driver', 'Driver app')),
      ...block('Partner app (pharmacies, nurses and caretakers)', storeLinks('partner', 'Partner app')),
      ...block(
        'Log-in links',
        list('web.logins', 'Log-in links in the footer', withId('login', [
          { label: 'Patients', link: '/app' },
          { label: 'Pharmacies', link: '/partner/pharmacy' },
          { label: 'Nurses & caretakers', link: '/partner/nursing' },
          { label: 'Ambulance drivers', link: '/driver/ambulance' },
          { label: 'Medicine riders', link: '/driver/rider' },
          { label: 'Laboratories', link: '/lab/login' },
          { label: 'Blood banks', link: '/blood-bank/login' },
          { label: 'Hospitals', link: '/hospital/login' },
        ]), { item: LINK_ITEM, itemName: 'link', max: 12 })
      ),
    ],
  },
  {
    key: 'web_home',
    label: 'Home page',
    description: 'Every section of the home page, its photos, and the order they appear in.',
    fields: [
      ...block(
        'Sections: order and on/off',
        list('web.home.sections', 'Sections under the top banner', ['banners', 'ayushman', 'services', 'how', 'emergency', 'trust', 'membership', 'faq', 'download'].map((id) => ({ id, on: true })), {
          item: [],
          fixed: true,
          hideable: true,
          labels: { banners: 'Website banners', ayushman: 'Ayushman hospital search', services: 'Our services', how: 'How it works', emergency: 'Emergency ambulance', trust: 'Why choose us', membership: 'Membership', faq: 'Questions', download: 'Get the app & partners' },
        })
      ),
      ...block(
        'Top of the page',
        photo('web.home.hero.photo', 'Main photo', 'builtin:web/hero-doctor-patient.webp', 'A doctor listening to an elderly patient’s heartbeat with a stethoscope', { help: 'Square works best. A GIF or animated WebP plays here too.' }),
        text('web.home.hero.badge', 'Small line above the heading', '6 healthcare services. 1 app.'),
        text('web.home.hero.title', 'Heading, first line', 'Care that reaches you,', { required: true }),
        text('web.home.hero.title2', 'Heading, second line (in colour)', 'the moment you need it.'),
        area('web.home.hero.text', 'Text', 'Find hospitals that accept your Ayushman card, book an ambulance, home nursing, medicine delivery, lab tests at home and blood in one app, with live tracking, verified partners and support in Hindi and English.'),
        button('web.home.hero.button', 'First button', 'Explore services', '/services'),
        button('web.home.hero.button2', 'Second button', 'Book an ambulance', '/services/ambulance'),
        text('web.home.hero.shortcutLabel', 'Shortcut card: small text', 'New · Ayushman card (PM-JAY)'),
        button('web.home.hero.shortcut', 'Shortcut card', 'Find PM-JAY hospitals near you', '#ayushman-hospitals'),
        list('web.home.hero.points', 'Points under the buttons', withId('point', [
          { icon: 'badgeCheck', title: 'KYC-verified partners' },
          { icon: 'locate', title: 'Live GPS tracking' },
          { icon: 'lock', title: 'Masked calling' },
          { icon: 'languages', title: 'Hindi & English' },
        ]), { item: [ICON_ITEM[0], ICON_ITEM[1]], itemName: 'point', max: 6 })
      ),
      ...block(
        'Ayushman hospital search',
        heading('web.home.ayushman', 'Ayushman Bharat · PM-JAY', 'Find hospitals that accept your Ayushman card', 'Search private hospitals that treat patients under PM-JAY by state and city, see how far they are and how to reach them, then book an ambulance or request blood in one tap.'),
        button('web.home.ayushman.button', 'Button', 'How PM-JAY works', '/ayushman-hospitals')
      ),
      ...block(
        'Our services',
        heading('web.home.services', 'Our services', 'Everything your family needs, in one app', 'Six healthcare services and a membership plan, from finding a hospital that accepts your Ayushman card to tracking an ambulance to your door.'),
        button('web.home.services.button', 'Button', 'View all services', '/services')
      ),
      ...block('How it works', heading('web.home.how', 'How it works', 'From a tap to care at your door', 'Every service follows a clear path from request to result, and you can see each step as it happens. Pick a service to watch its journey.')),
      ...block(
        'Emergency ambulance',
        heading('web.home.emergency', 'Emergency ambulance', 'When every minute counts, watch help arrive', 'Request an ambulance from the app, see a verified driver accept and follow the ambulance on a live map all the way to your door.'),
        photo('web.home.emergency.photo', 'Photo', 'builtin:web/ambulance-pune.webp', 'An advanced life support ambulance driving along a hillside road near Pune'),
        list('web.home.emergency.points', 'Points', withId('point', [
          { icon: 'siren', title: 'Request with pickup and hospital', text: 'Your location and destination hospital go straight to the driver.' },
          { icon: 'userCheck', title: 'A verified driver accepts', text: 'You are notified the moment a driver is assigned.' },
          { icon: 'locate', title: 'Live GPS and trip status', text: 'Watch the ambulance approach on the map.' },
          { icon: 'lock', title: 'Private, masked calls', text: 'Talk to the driver without sharing numbers.' },
        ]), { item: ICON_ITEM, itemName: 'point', max: 8 }),
        button('web.home.emergency.button', 'Button', 'How ambulance booking works', '/services/ambulance'),
        text('web.home.emergency.note', 'Note under the button', 'In a life-threatening emergency, also call {emergency}.')
      ),
      ...block(
        'Why choose us',
        heading('web.home.trust', 'Why Lifeline 360', 'Built for trust at every step', 'Safety and visibility are part of every service: who you deal with, how you talk to them and what is happening right now.'),
        text('web.home.trust.noteTitle', 'Dark card: heading', 'One team watching over it all', { help: 'Leave empty to hide the card.' }),
        area('web.home.trust.noteText', 'Dark card: text', 'Every booking, order and request is monitored from the Lifeline 360 admin panel, along with partner verification, payments, complaints and support.'),
        list('web.home.trust.features', 'Reasons', lists.trust, { item: ICON_ITEM, itemName: 'reason', max: 12 })
      ),
      ...block(
        'Membership',
        heading('web.home.membership', 'Membership', 'One membership, benefits across services', 'Choose a monthly or annual plan, pay online and carry your digital membership card in the app, with a reminder before it expires.'),
        text('web.home.membership.cardNote', 'Note under the card', 'Sample card. Your own name, plan and validity appear in the app.'),
        text('web.home.membership.benefitsLabel', 'Heading above the benefits', 'Benefits being planned'),
        button('web.home.membership.button', 'Button', 'Explore membership', '/membership')
      ),
      ...block(
        'Questions',
        heading('web.home.faq', 'FAQs', 'Questions, answered', 'The things families ask us most about Lifeline 360.'),
        text('web.home.faq.contactTitle', 'Contact card: heading', 'Still have a question?'),
        button('web.home.faq.button', 'Button', 'See all FAQs', '/faqs')
      ),
      ...block(
        'Get the app (shown on most pages)',
        heading('web.home.download', 'Get the app', 'Every service, one app, in your language.', 'Sign in with your mobile number, choose Hindi or English and book any Lifeline 360 service in a few taps.'),
        lines('web.home.download.points', 'Points', ['Mobile number + OTP sign-in', 'Live tracking and instant updates', 'Every booking and order in one history'], { max: 8 })
      ),
      ...block(
        'Partner card (shown on most pages)',
        heading('web.home.partner', 'For partners', 'Partner with Lifeline 360', 'Receive requests, manage your work and track earnings in one place.'),
        button('web.home.partner.button', 'Button', 'Register as a partner', '/partners')
      ),
    ],
  },
  {
    key: 'web_services',
    label: 'Service pages',
    description: 'Photos, icons and text of each service. They appear on the home page, the menu and the service’s own page.',
    fields: [
      list('web.services', 'Services', lists.services, {
        fixed: true,
        help: 'To switch a service off, use System → Settings → Services on / off.',
        item: [
          sub('text', 'title', 'Title', { required: true }),
          sub('text', 'name', 'Short name', { required: true, notFor: ['ayushman-hospitals'] }),
          sub('icon', 'icon', 'Icon', { set: 'web', required: true }),
          sub('text', 'badge', 'Badge on the photo', { help: 'For example “New”. Empty = no badge.' }),
          sub('textarea', 'summary', 'Summary', { required: true }),
          sub('lines', 'highlights', 'Short points on the card', { max: 8 }),
          sub('image', 'image', 'Main photo', { required: true }),
          sub('text', 'imageAlt', 'Main photo: describe it'),
          sub('image', 'secondaryImage', 'Second photo', OWN_PAGE),
          sub('text', 'secondaryImageAlt', 'Second photo: describe it', OWN_PAGE),
          sub('text', 'heroTitle', 'Page heading', OWN_PAGE),
          sub('textarea', 'heroText', 'Page text', OWN_PAGE),
          sub('list', 'steps', 'How it works, step by step', { item: ICON_ITEM, itemName: 'step', max: 12 }),
          sub('list', 'features', 'What you can do', { item: ICON_ITEM, itemName: 'feature', max: 12, ...OWN_PAGE }),
          sub('textarea', 'partnerText', 'Text for partners', { help: 'Empty = no partner card on the page.', ...OWN_PAGE }),
        ],
      }),
      ...block(
        'Text shared by every service page',
        button('web.service.button', 'First button', 'Get the app', '/#download'),
        button('web.service.button2', 'Second button', 'Ask a question', '/contact'),
        text('web.service.features.eyebrow', '“What you can do”: small heading', 'What you can do'),
        text('web.service.features.title', '“What you can do”: heading', '{service}, the Lifeline 360 way', { required: true }),
        heading('web.service.steps', 'How it works', 'Step by step', 'Here is what happens from the moment you tap until the job is done.'),
        text('web.service.partner.title', 'Partner card: heading', 'Grow with Lifeline 360'),
        button('web.service.partner.button', 'Partner card button', 'Become a partner', '/partners#register'),
        heading('web.service.faq', 'FAQs', 'Good to know'),
        text('web.service.others', 'Heading above other services', 'Explore other services')
      ),
    ],
  },
  {
    key: 'web_page_services',
    label: 'Page: All services',
    fields: [
      ...hero('web.servicesPage', 'Healthcare services', 'Every service your family needs, in one app', 'Six healthcare services and a membership plan, from finding a hospital that accepts your Ayushman card to care at home. Book in a few taps, follow each request live and keep everything in one history.', ['builtin:web/doctor-consultation.webp', 'A doctor measuring a patient’s blood pressure during a consultation']),
      ...block('Top of the page', button('web.servicesPage.button', 'First button', 'Get the app', '/#download'), button('web.servicesPage.button2', 'Second button', 'Book an ambulance', '/services/ambulance')),
      ...block(
        'One account',
        heading('web.servicesPage.account', 'One account', 'Sign in once, use every service', 'Your Lifeline 360 account carries your details from one service to the next, so you never fill them in twice.'),
        list('web.servicesPage.account.features', 'Points', lists.account, { item: ICON_ITEM, itemName: 'point', max: 12 })
      ),
    ],
  },
  {
    key: 'web_page_ayushman',
    label: 'Page: Ayushman hospitals',
    description: 'The hospitals themselves are in Hospital & blood bank directory.',
    fields: [
      ...hero('web.ayushman', 'Ayushman Bharat · PM-JAY', 'Hospitals that accept your Ayushman card', 'Search private hospitals empanelled under PM-JAY by state and city, see how far they are and how to reach them, then book an ambulance or request blood for the one you choose.', ['builtin:web/hospital-help-desk.webp', 'Two hospital staff members at a reception desk, ready to help']),
      ...block('Top of the page', button('web.ayushman.button', 'First button', 'Search hospitals', '#locator'), button('web.ayushman.button2', 'Second button', 'Official PM-JAY portal', 'https://hospitals.pmjay.gov.in')),
      ...block(
        'What the card covers',
        heading('web.ayushman.facts', 'PM-JAY at a glance', 'What the Ayushman card covers', 'Ayushman Bharat Pradhan Mantri Jan Arogya Yojana is the government health cover run by the National Health Authority. Rules can change, so confirm the details on the official portal.'),
        list('web.ayushman.facts.items', 'Facts', lists.pmjay, { item: ICON_ITEM, itemName: 'fact', max: 8 })
      ),
      ...block(
        'How it works',
        heading('web.ayushman.steps', 'How it works', 'From search to the hospital door', 'Find the right hospital, check your cover with its Ayushman help desk, and get there by ambulance if you need to.'),
        photo('web.ayushman.steps.photo', 'Photo', 'builtin:web/hospital-entrance.webp', 'The emergency entrance of a hospital building')
      ),
      ...block('Questions', heading('web.ayushman.faq', 'FAQs', 'Ayushman card questions')),
    ],
  },
  {
    key: 'web_page_membership',
    label: 'Page: Membership',
    description: 'Plans, prices and benefits are in Membership.',
    fields: [
      ...hero('web.membership', 'Lifeline 360 Membership', 'One membership for every kind of care', 'Choose a monthly or annual plan, pay online and carry your digital membership card in the app. Benefits apply across Lifeline 360 services.'),
      ...block(
        'Top of the page',
        button('web.membership.button', 'First button', 'Get notified at launch', '/contact?topic=membership'),
        button('web.membership.button2', 'Second button', 'Compare plans', '#plans'),
        text('web.membership.cardNote', 'Note under the card', 'Sample card. Move your pointer over it.')
      ),
      ...block(
        'Plans',
        heading('web.membership.plans', 'Plans', 'Monthly or annual, your choice', 'Pricing and the final benefit list will be announced when membership launches.'),
        text('web.membership.plans.highlight', 'Label on the main plan', 'One payment a year'),
        text('web.membership.plans.noPrice', 'Shown when a plan has no price', 'Price announced at launch', { required: true }),
        button('web.membership.plans.button', 'Button on each plan', 'Get notified', '/contact?topic=membership')
      ),
      ...block(
        'Included with every plan',
        heading('web.membership.includes', 'Included with every plan', 'Your membership, always in your pocket'),
        list('web.membership.includes.items', 'Points', lists.membershipIncludes, { item: ICON_ITEM, itemName: 'point', max: 8 })
      ),
      ...block(
        'Benefits',
        heading('web.membership.benefits', 'Benefits being planned', 'More care for members', 'These are the benefits planned for membership. The final list will be confirmed at launch.'),
        photo('web.membership.benefits.photo', 'Photo', 'builtin:web/senior-couple.webp', 'A smiling senior couple standing together outdoors, one holding a rose')
      ),
      ...block('How it works', heading('web.membership.steps', 'How it works', 'From plan to benefits in four steps', 'Buy and manage membership entirely in the app.')),
      ...block('Questions', heading('web.membership.faq', 'FAQs', 'Membership questions')),
    ],
  },
  {
    key: 'web_page_about',
    label: 'Page: About us',
    fields: [
      ...hero('web.about', 'About Lifeline 360', 'Essential healthcare, brought together in one place', 'Lifeline 360 is an integrated healthcare platform. Ambulance booking, nursing and caretakers, medicine delivery, lab tests and blood bank requests share one app, one account and one standard of care.', ['builtin:web/doctor-lab-delhi.webp', 'A doctor in a white coat standing with arms folded in a modern diagnostic laboratory']),
      ...block('Top of the page', button('web.about.button', 'First button', 'Explore services', '/services'), button('web.about.button2', 'Second button', 'Talk to us', '/contact')),
      ...block(
        'Why we exist',
        heading('web.about.why', 'Why we exist', 'Getting help shouldn’t take six apps and ten phone calls', 'When someone in the family needs care, the hardest part is often the coordination: finding a hospital that accepts your Ayushman card, an ambulance, a nurse for the evening, the right medicines, a lab that will collect a sample at home, or a blood bank with the right group in stock.\n\nLifeline 360 brings those services onto one platform. Every partner is verified, every request can be followed as it happens, calls stay private, and the whole experience works in Hindi or English.'),
        list('web.about.facts', 'Numbers', lists.facts, { item: [sub('text', 'value', 'Number', { required: true }), sub('text', 'label', 'What it counts', { required: true })], itemName: 'number', max: 8 })
      ),
      ...block(
        'The platform',
        heading('web.about.platform', 'The platform', 'Seven apps and panels, working as one', 'Everyone involved in your care gets a tool built for their job, all connected to the same platform.'),
        list('web.about.platform.apps', 'Apps and panels', lists.apps, {
          itemName: 'app',
          max: 12,
          help: 'Items with the platform “Web” appear in the second row.',
          item: [sub('icon', 'icon', 'Icon', { set: 'web', required: true }), sub('text', 'name', 'Name', { required: true }), sub('text', 'platform', 'Platform'), sub('text', 'audience', 'For'), sub('textarea', 'text', 'Text')],
        })
      ),
      ...block(
        'What we stand for',
        heading('web.about.principles', 'What we stand for', 'The principles behind every service'),
        photo('web.about.principles.photo', 'Photo', 'builtin:web/doctors-xray.webp', 'Two doctors in lab coats reviewing an X-ray together'),
        text('web.about.principles.noteTitle', 'Card on the photo: heading', 'Every partner verified', { help: 'Leave empty to hide the card.' }),
        text('web.about.principles.noteText', 'Card on the photo: text', 'KYC & document checks before go-live'),
        list('web.about.principles.items', 'Principles', withId('principle', [
          { icon: 'badgeCheck', title: 'Verified before visible', text: 'No pharmacy, carer, driver, lab or blood bank goes live without KYC and document verification.' },
          { icon: 'lock', title: 'Private by design', text: 'Masked calling keeps personal numbers hidden, and partners see only what they need to help you.' },
          { icon: 'activity', title: 'Visible at every step', text: 'Live tracking, status updates and notifications for every booking, order and request.' },
          { icon: 'languages', title: 'Care in your language', text: 'Hindi and English across menus, service categories, buttons and notifications.' },
        ]), { item: ICON_ITEM, itemName: 'principle', max: 8 })
      ),
    ],
  },
  {
    key: 'web_page_partners',
    label: 'Page: For partners',
    fields: [
      ...hero('web.partners', 'For partners', 'Grow with Lifeline 360', 'Run a pharmacy, lab or blood bank, drive an ambulance or provide care at home? Join a platform that sends you requests, keeps calls private and tracks your earnings.', ['builtin:web/partners-phone.webp', 'Two healthcare workers in scrubs looking at a smartphone together']),
      ...block('Top of the page', button('web.partners.button', 'First button', 'Register now', '#register'), button('web.partners.button2', 'Second button', 'See partner tools', '#partner-types')),
      ...block(
        'Who can partner',
        heading('web.partners.types', 'Who can partner', 'Five ways to partner with us', 'Each partner type gets its own app or web panel, built around the work it does.'),
        list('web.partners.types.items', 'Partner types', lists.partners.map((p) => ({
          ...p,
          link: { pharmacy: '/partner/pharmacy', caretaker: '/partner/nursing', ambulance: '/driver/ambulance', laboratory: '/lab/login', 'blood-bank': '/blood-bank/login' }[p.id],
        })), {
          fixed: true,
          item: [
            sub('icon', 'icon', 'Icon', { set: 'web', required: true }),
            sub('text', 'title', 'Title', { required: true }),
            sub('text', 'workspace', 'App or panel they get'),
            sub('textarea', 'text', 'Text'),
            sub('lines', 'tools', 'Their tools', { max: 12 }),
            sub('link', 'link', 'Log-in link', { help: 'Opens from “Log in or sign up”. Empty = no button.' }),
          ],
        })
      ),
      ...block(
        'Onboarding steps',
        heading('web.partners.onboarding', 'Onboarding', 'From registration to your first request', 'Every partner follows the same four steps, including verification, before going live.'),
        list('web.partners.onboarding.steps', 'Steps', lists.onboarding, { item: ICON_ITEM, itemName: 'step', max: 8 })
      ),
      ...block(
        'Registration form',
        heading('web.partners.register', 'Register', 'Register your interest', 'Tell us about yourself and we’ll take it from there. Registering starts the verification process.'),
        lines('web.partners.register.next', 'What happens next', ['Our partner team reviews your details', 'We call you to explain verification and the documents needed', 'You get access to your partner app or web panel'], { max: 8 })
      ),
      ...block('Questions', heading('web.partners.faq', 'FAQs', 'Partner questions')),
    ],
  },
  {
    key: 'web_page_contact',
    label: 'Page: Contact',
    description: 'The phone, emails and address are in Contact & address.',
    fields: [
      ...hero('web.contact', 'Contact', 'Talk to the Lifeline 360 team', 'Questions about a service, membership or partnering with us? Send a message or reach us directly. We’re glad to help.', ['builtin:web/support-agent.webp', 'A smiling support agent wearing a headset']),
      ...block(
        'Contact cards',
        text('web.contact.phoneNote', 'Under the phone number', 'Services, bookings and support'),
        text('web.contact.whatsappNote', 'Under the WhatsApp number', 'Chat with our team'),
        text('web.contact.emailNote', 'Under the email', 'Questions and feedback'),
        text('web.contact.partnerNote', 'Under the partner email', 'Pharmacies, carers, drivers, labs, blood banks'),
        text('web.contact.officeNote', 'Under the address', 'Corporate office')
      ),
      ...block('Message form', text('web.contact.form.title', 'Heading', 'Send us a message', { required: true }), area('web.contact.form.text', 'Text', 'Share a few details and the right person on our team will get back to you.')),
      ...block(
        'Emergency card',
        text('web.contact.emergency.title', 'Heading', 'Need an ambulance now?', { help: 'Leave empty to hide the card.' }),
        area('web.contact.emergency.text', 'Text', 'Book from the Lifeline 360 app and follow it live. In a life-threatening emergency, call {emergency}.'),
        button('web.contact.emergency.button', 'Button', 'How ambulance booking works', '/services/ambulance')
      ),
      ...block(
        'Questions card',
        text('web.contact.faq.title', 'Heading', 'Looking for a quick answer?', { help: 'Leave empty to hide the card.' }),
        area('web.contact.faq.text', 'Text', 'Most questions about services, membership and partnering are answered in our FAQs.'),
        button('web.contact.faq.button', 'Button', 'Browse FAQs', '/faqs')
      ),
    ],
  },
  {
    key: 'web_page_faq',
    label: 'Page: FAQs & not found',
    description: 'The questions themselves are in Help questions.',
    fields: [
      ...hero('web.faqPage', 'Help centre', 'Frequently asked questions', 'Answers about our services, ambulance booking, membership, partnering and privacy.'),
      ...block(
        'Card under the questions',
        text('web.faqPage.more.title', 'Heading', 'Didn’t find your answer?', { help: 'Leave empty to hide the card.' }),
        text('web.faqPage.more.text', 'Text', 'Our team is happy to help with anything else.'),
        button('web.faqPage.more.button', 'Button', 'Contact us', '/contact')
      ),
      ...block('Page not found', text('web.notFound.title', 'Heading', 'We couldn’t find that page', { required: true }), area('web.notFound.text', 'Text', 'The link may be broken, or the page may have moved. One of these should help.')),
    ],
  },
  {
    key: 'web_menu',
    label: 'Menu & footer',
    description: 'Links at the top and bottom of every page. Log-in links are in App & login links.',
    fields: [
      ...block(
        'Top menu',
        list('web.menu.items', 'Menu', withId('menu', [
          { label: 'Services', link: '/services' },
          { label: 'Membership', link: '/membership' },
          { label: 'For partners', link: '/partners' },
          { label: 'About', link: '/about' },
          { label: 'Contact', link: '/contact' },
        ]), { item: LINK_ITEM, itemName: 'link', min: 1, max: 7, help: 'The link that opens /services also drops down the list of services.' }),
        button('web.menu.ambulance', 'Red button', 'Ambulance', '/services/ambulance'),
        button('web.menu.login', 'Log-in button', 'Log in', '/app'),
        button('web.menu.app', 'App button', 'Get the app', '/#download')
      ),
      ...block(
        'Footer',
        toggle('web.footer.services', 'Show a column with every service', true),
        list('web.footer.columns', 'Other columns', [
          {
            id: 'company',
            title: 'Company',
            links: withId('link', [
              { label: 'About Lifeline 360', link: '/about' },
              { label: 'All services', link: '/services' },
              { label: 'Partner with us', link: '/partners' },
              { label: 'FAQs', link: '/faqs' },
              { label: 'Contact us', link: '/contact' },
            ]),
          },
          { id: 'legal', title: 'Legal', links: withId('link', [{ label: 'Privacy Policy', link: '/privacy-policy' }, { label: 'Terms & Conditions', link: '/terms' }]) },
        ], { itemName: 'column', max: 3, item: [sub('text', 'title', 'Heading', { required: true }), sub('list', 'links', 'Links', { item: LINK_ITEM, itemName: 'link', max: 12 })] }),
        text('web.footer.loginTitle', 'Heading above the log-in links', 'Log in', { required: true }),
        text('web.footer.appTitle', 'App column: heading', 'Get the app', { required: true }),
        area('web.footer.appText', 'App column: text', 'Every service, one account. Launching on Android and iOS.'),
        text('web.footer.emergency', 'Emergency line', 'In a life-threatening emergency, call {emergency}.'),
        text('web.footer.copyright', 'Copyright line', '{name}. All rights reserved.', { help: 'The © sign and the year are added for you.' })
      ),
    ],
  },
  {
    key: 'web_anim',
    label: 'Animations',
    description: 'Movement on the website. Visitors who ask their device for less motion never see it.',
    fields: [
      select('web.anim.entrance', 'How sections appear while scrolling', 'up', {
        options: [
          { value: 'up', label: 'Slide up (today)' },
          { value: 'fade', label: 'Fade in' },
          { value: 'zoom', label: 'Zoom in' },
          { value: 'left', label: 'Slide in from the left' },
          { value: 'none', label: 'No animation' },
        ],
      }),
      toggle('web.anim.heroCards', 'Floating cards over the photos', true, { help: 'The small “ambulance on the way” style cards on the home and service pages.' }),
      toggle('web.anim.heroRing', 'Turning ring around the main photo', true),
      toggle('web.anim.pulseLine', 'Moving heartbeat line', true),
    ],
  },
  {
    key: 'web_seo',
    label: 'Search & sharing',
    description: 'The title and text of each page in Google and when a link is shared. Service pages use their own title and summary.',
    fields: [
      list('web.seo.pages', 'Pages', [
        { id: 'home', title: '{name} — Ayushman hospitals, ambulance, nursing, medicine, lab tests & blood bank in one app', text: '' },
        { id: 'services', title: 'Healthcare services', text: 'Ayushman card hospital search, ambulance booking, nursing and caretakers, medicine delivery, lab tests with home sample collection, blood bank requests and membership, all in the Lifeline 360 app.' },
        { id: 'ayushman', title: 'Ayushman card hospitals (PM-JAY)', text: 'Find private hospitals that treat Ayushman card holders under PM-JAY by state and city, see distance and contact details, and book an ambulance or blood.' },
        { id: 'membership', title: 'Membership', text: 'Monthly and annual Lifeline 360 membership plans with a digital membership card, renewal reminders and benefits across services.' },
        { id: 'partners', title: 'Partner with us', text: 'Pharmacies, nurses and caretakers, ambulance drivers, laboratories and blood banks can register to partner with Lifeline 360.' },
        { id: 'about', title: 'About us', text: 'Lifeline 360 is an integrated healthcare platform bringing ambulance booking, nursing and caretakers, medicine delivery, lab tests and blood bank requests into one app.' },
        { id: 'contact', title: 'Contact us', text: 'Contact the Lifeline 360 team about our healthcare services, membership or partnering with us.' },
        { id: 'faqs', title: 'FAQs', text: 'Answers to common questions about Lifeline 360 services, ambulance booking, membership, partnering, payments and privacy.' },
      ], {
        fixed: true,
        ordered: false,
        item: SEO_ITEM,
        labels: { home: 'Home', services: 'All services', ayushman: 'Ayushman hospitals', membership: 'Membership', partners: 'For partners', about: 'About us', contact: 'Contact', faqs: 'FAQs' },
        help: 'The home page uses its title as it is; other pages get the brand name added.',
      }),
      image('web.seo.image', 'Picture shown when a link is shared', '', { help: 'About 1200 × 630 pixels.' }),
    ],
  },
  {
    key: 'web_notices',
    label: 'Website notices',
    fields: [
      setting('web.ayushmanSample', 'Mark the Ayushman hospital list as sample data', 'boolean', true, { apps: ['web'], help: 'Shows “Sample listing” and hides call buttons. Turn off once the real PM-JAY list is loaded.' }),
      setting('web.legalDraftNotice', 'Show “Draft” notice on legal pages', 'boolean', true, { apps: ['web'], help: 'Turn off once legal counsel has approved the Privacy Policy and Terms.' }),
      setting('enquiry.formsOpen', 'Accept website forms', 'boolean', true, { apps: ['web'], help: 'Contact, partner, ambulance and blood request forms.' }),
    ],
  },
]

export const WEB_GROUPS = GROUPS.map((group) => ({
  ...group,
  module: 'web',
  fields: group.fields.map((f) => (f.content ? { ...f, apps: ['web'] } : f)),
}))
