import { hospitalTile, servicePath, serviceTiles, services } from './services'

/** Header navigation. `menu: true` opens the services panel on desktop. */
export const primaryNav = [
  { id: 'services', label: 'Services', to: '/services', menu: true },
  { id: 'membership', label: 'Membership', to: '/membership' },
  { id: 'partners', label: 'For partners', to: '/partners' },
  { id: 'about', label: 'About', to: '/about' },
  { id: 'contact', label: 'Contact', to: '/contact' },
]

/** Services panel / mobile accordion entries. */
export const serviceMenu = serviceTiles.map((service) => ({
  label: service.title,
  to: servicePath(service),
  icon: service.icon,
  tone: service.tone,
  description: service.summary,
  badge: service.badge,
}))

export const footerColumns = [
  {
    title: 'Services',
    links: [
      { label: hospitalTile.title, to: servicePath(hospitalTile) },
      ...services.map((service) => ({ label: service.title, to: servicePath(service) })),
      { label: 'Membership', to: '/membership' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About Lifeline 360', to: '/about' },
      { label: 'All services', to: '/services' },
      { label: 'Partner with us', to: '/partners' },
      { label: 'FAQs', to: '/faqs' },
      { label: 'Contact us', to: '/contact' },
    ],
  },
  {
    title: 'Log in',
    links: [
      { label: 'Patients', to: '/app' },
      { label: 'Pharmacies & caretakers', to: '/partner' },
      { label: 'Ambulance drivers', to: '/driver/ambulance' },
      { label: 'Laboratories', to: '/lab/login' },
      { label: 'Blood banks', to: '/blood-bank/login' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy Policy', to: '/privacy-policy' },
      { label: 'Terms & Conditions', to: '/terms' },
    ],
  },
]
