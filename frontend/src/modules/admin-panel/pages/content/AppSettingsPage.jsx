import { useSearchParams } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { PageHeader, Tabs } from '../../components/common/ui'
import BannerManager from '../../components/content/BannerManager'
import ContentSections from '../../components/content/ContentSections'
import FaqManager from '../../components/content/FaqManager'
import LegalManager from '../../components/content/LegalManager'
import { useContentSettings } from '../../hooks/useContentSettings'

const only = { user: ['user'], driver: ['driver'], partner: ['partner'] }

const banners = (app, login) => ({
  key: login ? `banners-${login}` : 'banners',
  label: 'Posters & banners',
  render: () => <BannerManager key={login || app} apps={only[app]} login={login} />,
})
const faqs = (app) => ({ key: 'faqs', label: 'Help questions', render: () => <FaqManager audience={app} /> })
const legal = (slugs, note) => ({ key: 'legal', label: 'Terms & privacy', render: () => <LegalManager slugs={slugs} note={note} /> })

const APPS = [
  {
    key: 'user',
    label: 'User app',
    web: '/app',
    menu: [
      { heading: 'Opening the app', items: ['user_start', 'user_welcome', 'user_login'] },
      { heading: 'Screens', items: ['user_home', banners('user'), 'user_screens', 'user_empty'] },
      { heading: 'Help & policies', items: ['user_support', faqs('user'), legal(['terms', 'privacy-policy'], 'The User app and the website show the same terms and privacy policy.')] },
      { heading: 'App version', items: ['app_user'] },
    ],
  },
  {
    key: 'driver',
    label: 'Driver app',
    web: '/driver',
    menu: [
      { heading: 'Ambulance driver', items: ['driver_ambulance', banners('driver', 'driver')] },
      { heading: 'Medicine rider', items: ['driver_rider', banners('driver', 'medicine_delivery')] },
      { heading: 'Both', items: ['driver_start', 'driver_login', 'driver_support', faqs('driver'), legal(['driver-terms', 'driver-privacy']), 'app_driver'] },
    ],
  },
  {
    key: 'partner',
    label: 'Partner app',
    web: '/partner',
    menu: [
      { heading: 'Pharmacy', items: ['partner_vendor', banners('partner', 'vendor')] },
      { heading: 'Nurse & caretaker', items: ['partner_caretaker', banners('partner', 'caretaker')] },
      { heading: 'Both', items: ['partner_start', 'partner_login', 'partner_support', faqs('partner'), legal(['partner-terms', 'partner-privacy']), 'app_partner'] },
    ],
  },
]

/** Everything the User, Driver and Partner apps show, per app and per login. */
export default function AppSettingsPage() {
  const content = useContentSettings('apps')
  const [params, setParams] = useSearchParams()
  const app = APPS.find((a) => a.key === params.get('app')) ?? APPS[0]
  return (
    <>
      <PageHeader
        title="App settings"
        description="Change the pictures, posters, icons and texts of each app. People see them the next time they open the app; no new app release is needed."
        actions={<a href={app.web} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg border border-ink-200 bg-white px-3.5 text-sm font-semibold text-ink-800 hover:bg-ink-50"><ExternalLink size={16} /> Open {app.label}</a>}
      />
      <Tabs value={app.key} tabs={APPS} onChange={(key) => { content.clearNotice(); setParams({ app: key }) }} />
      <ContentSections key={app.key} menu={app.menu} content={content} />
    </>
  )
}
