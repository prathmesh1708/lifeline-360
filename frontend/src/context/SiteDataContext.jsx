import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import PageLoader from '@/components/ui/PageLoader'
import contentDefaults from '@/config/content-defaults.json'
import { env } from '@/config/env'
import { siteConfig as fallbackConfig } from '@/config/site'
import { faqCategories as fallbackFaqs } from '@/modules/landing-page/data/faqs'
import * as fallbackDirectory from '@/modules/landing-page/data/hospitals'
import {
  membershipBenefits as fallbackBenefits,
  membershipPlans as fallbackPlans,
} from '@/modules/landing-page/data/membership'
import { toService } from '@/modules/landing-page/data/services'

/**
 * Everything the admin panel can change on the website: texts, photos, links,
 * sections and animations (Admin → Web settings), contact details, social and
 * app links, service on/off switches, banners, notices, FAQs and membership
 * plans, plus the Ayushman hospital directory (loaded by the page that needs it).
 *
 * The built-in values (config/content-defaults.json, config/site.js,
 * data/faqs.js) are always complete, so the site works during pre-rendering and
 * when the backend is down. The last answer is kept in this browser and shown
 * straight away next time; a first-time visitor waits for the server a moment
 * (FIRST_VISIT_WAIT_MS at most) so old photos never flash up before new ones.
 */

const CACHE_KEY = 'lifeline360.website.v1'
const FIRST_VISIT_WAIT_MS = 1000
/** Coming back to the tab asks the server again, at most this often. */
const REFRESH_MS = 60_000

const SERVICE_KEY_BY_SLUG = {
  ambulance: 'ambulance',
  'nursing-caretaker': 'nursing',
  medicine: 'medicine',
  laboratory: 'lab',
  'blood-bank': 'blood',
  'ayushman-hospitals': 'ayushman',
  membership: 'membership',
}

const SOCIAL_NETWORKS = [
  { id: 'facebook', label: 'Facebook', brandColor: '#1877F2' },
  { id: 'instagram', label: 'Instagram', brandColor: '#E4405F' },
  { id: 'x', label: 'X', brandColor: '#000000' },
  { id: 'youtube', label: 'YouTube', brandColor: '#FF0000' },
  { id: 'linkedin', label: 'LinkedIn', brandColor: '#0A66C2' },
]

const telHref = (phone) => `tel:${phone.replace(/[^\d+]/g, '')}`

function whatsAppHref(phone) {
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '')
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`
}

/** Puts {emergency}, {name} and {phone} into every text of a content value. */
function fill(value, tokens) {
  if (typeof value === 'string')
    return value.includes('{')
      ? value.replace(/\{(\w+)\}/g, (all, token) => tokens[token] ?? all)
      : value
  if (Array.isArray(value)) return value.map((item) => fill(item, tokens))
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, fill(item, tokens)])
    )
  return value
}

/** Turns bootstrap settings into the siteConfig shape the components already use. */
function toSiteConfig(s, content) {
  const pick = (key, fallback) => (s[key] ? s[key] : fallback)
  const phone = pick('contact.phone', fallbackConfig.contact.phone)
  const email = pick('contact.email', fallbackConfig.contact.email)
  const partnerEmail = pick('contact.partnerEmail', fallbackConfig.contact.partnerEmail)
  return {
    ...fallbackConfig,
    name: pick('brand.name', fallbackConfig.name),
    description: content['web.brand.description'] || fallbackConfig.description,
    contact: {
      phone,
      phoneHref: telHref(phone),
      email,
      emailHref: `mailto:${email}`,
      partnerEmail,
      partnerEmailHref: `mailto:${partnerEmail}`,
      whatsapp: s['contact.whatsapp'] || '',
      whatsappHref: s['contact.whatsapp'] ? whatsAppHref(s['contact.whatsapp']) : '',
      address: pick('contact.address', fallbackConfig.contact.address),
      mapHref: content['web.contact.mapLink'] || '',
    },
    appLinks: Object.fromEntries(
      ['user', 'driver', 'partner'].map((app) => [
        app,
        { android: s[`app.${app}.androidUrl`] || '', ios: s[`app.${app}.iosUrl`] || '' },
      ])
    ),
    emergencyNumber: pick('emergency.number', fallbackConfig.emergencyNumber),
    socials: SOCIAL_NETWORKS.filter((n) => s[`social.${n.id}`]).map((n) => ({
      ...n,
      href: s[`social.${n.id}`],
    })),
  }
}

/** What the pages read, from the server's answer (or from nothing at all). */
function fromBootstrap({
  settings = {},
  content: changed = {},
  services = {},
  banners = [],
}) {
  const merged = { ...contentDefaults, ...changed }
  const siteConfig = toSiteConfig(settings, merged)
  const content = fill(merged, {
    emergency: siteConfig.emergencyNumber,
    name: siteConfig.name,
    phone: siteConfig.contact.phone,
  })
  return {
    siteConfig: { ...siteConfig, description: content['web.brand.description'] },
    content,
    serviceTiles: content['web.services'].map(toService),
    services,
    banners,
    flags: {
      sampleDirectory: settings['web.ayushmanSample'] !== false,
      legalDraft: settings['web.legalDraftNotice'] !== false,
    },
  }
}

const DEFAULT = {
  ...fromBootstrap({}),
  faqCategories: fallbackFaqs,
  membershipPlans: fallbackPlans,
  membershipBenefits: fallbackBenefits,
}

const SiteDataContext = createContext(DEFAULT)

async function getJson(path) {
  const res = await fetch(`${env.apiUrl}${path}`, {
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`${path} → ${res.status}`)
  return (await res.json()).data
}

/** The last answer kept in this browser, if there is one. */
function cachedBootstrap() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY))
  } catch {
    return null
  }
}

function remember(boot) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(boot))
  } catch {
    // Private browsing or a full disk: the site simply asks the server next time.
  }
}

/** Every answer the website needs, as the pieces of state they change. */
async function loadSiteData() {
  const [boot, faqs, plans, benefits] = await Promise.allSettled([
    getJson('/public/bootstrap?app=web'),
    getJson('/public/faqs?app=web'),
    getJson('/public/catalog/membership-plans'),
    getJson('/public/catalog/membership-benefits'),
  ])
  const next = {}
  if (boot.status === 'fulfilled') {
    const { settings, content, services, banners } = boot.value
    next.boot = { settings, content, services, banners }
  }
  if (faqs.status === 'fulfilled' && faqs.value.categories.length)
    next.faqCategories = faqs.value.categories
  if (plans.status === 'fulfilled' && plans.value.length)
    next.membershipPlans = plans.value
  if (benefits.status === 'fulfilled' && benefits.value.length)
    next.membershipBenefits = benefits.value
  return next
}

export function SiteDataProvider({ children }) {
  const [cached] = useState(cachedBootstrap)
  const [state, setState] = useState(() =>
    cached ? { ...DEFAULT, ...fromBootstrap(cached) } : DEFAULT
  )
  const [ready, setReady] = useState(Boolean(cached))
  const shown = useRef('')

  useEffect(() => {
    let active = true
    let asked = 0

    const refresh = async () => {
      asked = Date.now()
      const next = await loadSiteData()
      if (!active) return
      // Nothing changed: leave the page alone.
      const answer = JSON.stringify(next)
      if (answer !== shown.current) {
        shown.current = answer
        const { boot, ...rest } = next
        if (boot) remember(boot)
        setState((prev) => ({ ...prev, ...(boot ? fromBootstrap(boot) : {}), ...rest }))
      }
      setReady(true)
    }
    const onReturn = () => {
      if (document.visibilityState === 'visible' && Date.now() - asked > REFRESH_MS)
        refresh()
    }

    refresh()
    const limit = setTimeout(() => active && setReady(true), FIRST_VISIT_WAIT_MS)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      active = false
      clearTimeout(limit)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [])

  return (
    <SiteDataContext.Provider value={state}>
      {ready ? children : <PageLoader />}
    </SiteDataContext.Provider>
  )
}

/**
 * Reads the website's editable content: const c = useContent(); c('web.home.hero.title')
 * Keys and their built-in values are in config/content-defaults.json.
 */
export function useContent() {
  const { content } = useContext(SiteDataContext)
  return (key) => content[key]
}

/** Every service (and membership) in the order the site lists them. */
export const useServices = () => useContext(SiteDataContext).serviceTiles

/** Banners the admin placed in one spot of the website. */
export function useBanners(placement) {
  const { banners, services } = useContext(SiteDataContext)
  return banners.filter(
    (banner) =>
      (banner.placement || 'home') === placement &&
      !(banner.linkType === 'service' && services[banner.linkValue] === false)
  )
}

export const useSiteConfig = () => useContext(SiteDataContext).siteConfig

/** The website slug of a service key used by the apps and the admin panel, e.g. 'lab' → 'laboratory'. */
export const slugOfService = (key) =>
  Object.keys(SERVICE_KEY_BY_SLUG).find((slug) => SERVICE_KEY_BY_SLUG[slug] === key)

/** True unless the admin switched this service off. Takes a website slug, e.g. 'nursing-caretaker'. */
export function useServiceEnabled(slug) {
  const { services } = useContext(SiteDataContext)
  const key = SERVICE_KEY_BY_SLUG[slug]
  return !key || services[key] !== false
}

/** FAQ categories plus the derived lists the pages need. */
export function useFaqs() {
  const { faqCategories } = useContext(SiteDataContext)
  return useMemo(() => {
    const all = faqCategories.flatMap((c) => c.items)
    return {
      faqCategories,
      featuredFaqs: all.filter((item) => item.featured),
      /** One category's questions (empty if an admin removed them all). */
      getFaqItems: (id) => faqCategories.find((c) => c.id === id)?.items ?? [],
      /** Questions for one service page: its own first, topped up with general ones. */
      getFaqsForService(slug, limit = 4) {
        const specific = all.filter((item) => item.services?.includes(slug))
        const general = (
          faqCategories.find((c) => c.id === 'general')?.items ?? []
        ).filter((item) => !specific.includes(item))
        return [...specific, ...general].slice(0, limit)
      },
    }
  }, [faqCategories])
}

/** A legal page from the admin panel, falling back to the built-in copy. */
export function useLegalPage(slug, fallback) {
  const [doc, setDoc] = useState(fallback)
  useEffect(() => {
    let active = true
    getJson(`/public/legal/${slug}`)
      .then((page) => active && setDoc(page))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [slug])
  return doc
}

/** Website notices switched in Admin → Web settings → Website notices. */
export const useWebsiteFlags = () => useContext(SiteDataContext).flags

/** Membership plans and benefits from Admin → Membership. */
export function useMembership() {
  const { membershipPlans, membershipBenefits } = useContext(SiteDataContext)
  return { membershipPlans, membershipBenefits }
}

/** Builds the lookups the hospital finder needs from a list of cities. */
function directoryFrom(hospitals, cities) {
  const states = [...new Set(cities.map((c) => c.state))].sort()
  const firstState = states.includes(fallbackDirectory.DEFAULT_LOCATION.state)
    ? fallbackDirectory.DEFAULT_LOCATION
    : { state: states[0], city: cities.find((c) => c.state === states[0])?.city }
  return {
    hospitals,
    cities,
    states,
    defaultLocation: firstState,
    citiesInState: (state) => cities.filter((c) => c.state === state).map((c) => c.city),
    cityCentre: (city) => cities.find((c) => c.city === city)?.centre,
  }
}

const FALLBACK_DIRECTORY = directoryFrom(
  fallbackDirectory.hospitals,
  fallbackDirectory.cities
)

/**
 * Ayushman (PM-JAY) hospitals from Admin → Hospitals, with the built-in sample
 * list as the fallback. Only hospitals with a map position are listed, because
 * the finder sorts by distance.
 */
export function useAyushmanDirectory() {
  const [directory, setDirectory] = useState(FALLBACK_DIRECTORY)
  useEffect(() => {
    let active = true
    Promise.all([
      getJson('/public/catalog/hospitals?ayushman=true'),
      getJson('/public/hospital-cities?ayushman=true'),
    ])
      .then(([list, cityRows]) => {
        const hospitals = list
          .filter((h) => h.location?.lat != null && h.location?.lng != null)
          .map((h) => ({
            id: h.id,
            name: h.name,
            state: h.state,
            city: h.city,
            area: h.area,
            coords: [h.location.lat, h.location.lng],
            phone: h.phone || '',
            beds: h.beds,
            specialities: h.specialities || [],
            emergency24x7: h.emergency24x7,
            bloodBank: h.bloodBank,
          }))
        const cities = cityRows.filter(
          (c) => c.centre && hospitals.some((h) => h.city === c.city)
        )
        if (active && hospitals.length && cities.length)
          setDirectory(directoryFrom(hospitals, cities))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  return directory
}
