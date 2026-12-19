import { env } from './env'

/**
 * Brand and contact details used until the server answers. The live values
 * come from Admin → Web settings → Contact & address (see SiteDataContext).
 */
export const siteConfig = {
  name: 'Lifeline 360',
  description:
    'Lifeline 360 helps you find hospitals that accept your Ayushman card and brings ambulance booking, home nursing and caretakers, medicine delivery, lab tests with home sample collection and blood bank requests together in one app.',
  url: env.siteUrl,

  contact: {
    phone: '+91 98765 43210',
    phoneHref: 'tel:+919876543210',
    email: 'care@lifeline360.in',
    emailHref: 'mailto:care@lifeline360.in',
    partnerEmail: 'partners@lifeline360.in',
    partnerEmailHref: 'mailto:partners@lifeline360.in',
    address: 'Lifeline 360 Healthcare, New Delhi, India',
  },

  /** India's national emergency number, shown wherever we talk about emergencies. */
  emergencyNumber: '112',

  socials: [],
}
