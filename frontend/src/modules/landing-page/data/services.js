/**
 * What belongs to the design of each service rather than its content: accent
 * colour, page address and the name of the partners who provide it. Titles,
 * texts, photos, icons and steps come from Admin → Web settings → Service pages
 * (read them with useServices()).
 *
 * `tone` picks the accent family: emergency (red) is reserved for the two
 * time-critical services, ambulance and blood bank.
 */
const DESIGN = {
  'ayushman-hospitals': { tone: 'brand', to: '/ayushman-hospitals' },
  ambulance: { tone: 'emergency', partnerLabel: 'Ambulance drivers' },
  'nursing-caretaker': { tone: 'aqua', partnerLabel: 'Nurses & caretakers' },
  medicine: { tone: 'brand', partnerLabel: 'Pharmacies' },
  laboratory: { tone: 'aqua', partnerLabel: 'Laboratories' },
  'blood-bank': { tone: 'emergency', partnerLabel: 'Blood banks' },
  membership: { tone: 'brand', to: '/membership' },
}

/** One service of the editable list, with its design. */
export const toService = (item) => {
  const { tone = 'brand', to, partnerLabel } = DESIGN[item.id] ?? {}
  return { ...item, slug: item.id, tone, to: to ?? `/services/${item.id}`, partnerLabel }
}

/** True for the services with a page at /services/<slug>. */
export const hasServicePage = (service) => service.to.startsWith('/services/')

/** Accent colours of the partner types. */
export const PARTNER_TONES = {
  pharmacy: 'brand',
  caretaker: 'aqua',
  ambulance: 'emergency',
  laboratory: 'aqua',
  'blood-bank': 'emergency',
}

/** Accent classes per tone, shared by every card and icon chip. */
export const TONES = {
  brand: {
    chip: 'bg-brand-50 text-brand-700 ring-brand-100',
    solid: 'bg-brand-600 text-white',
    text: 'text-brand-700',
    dot: 'bg-brand-500',
  },
  aqua: {
    chip: 'bg-aqua-50 text-aqua-700 ring-aqua-100',
    solid: 'bg-aqua-600 text-white',
    text: 'text-aqua-700',
    dot: 'bg-aqua-500',
  },
  emergency: {
    chip: 'bg-emergency-50 text-emergency-700 ring-emergency-100',
    solid: 'bg-emergency-600 text-white',
    text: 'text-emergency-700',
    dot: 'bg-emergency-500',
  },
}
