import { ExternalLink } from 'lucide-react'
import { PageHeader } from '../../components/common/ui'
import BannerManager from '../../components/content/BannerManager'
import ContentSections from '../../components/content/ContentSections'
import FaqManager from '../../components/content/FaqManager'
import LegalManager from '../../components/content/LegalManager'
import { useContentSettings } from '../../hooks/useContentSettings'

const WEB = ['web']
const LEGAL = ['privacy-policy', 'terms']

const MENU = [
  { heading: 'Whole website', items: ['web_brand', 'web_contact', 'web_links', 'web_menu', 'web_anim', 'web_seo', 'web_notices'] },
  {
    heading: 'Home page',
    items: ['web_home', { key: 'banners', label: 'Banners & posters', render: () => <BannerManager apps={WEB} /> }, 'web_services'],
  },
  { heading: 'Other pages', items: ['web_page_services', 'web_page_ayushman', 'web_page_membership', 'web_page_about', 'web_page_partners', 'web_page_contact', 'web_page_faq'] },
  {
    heading: 'Questions & policies',
    items: [
      { key: 'faqs', label: 'Questions & answers', render: () => <FaqManager audience="web" /> },
      { key: 'legal', label: 'Privacy policy & terms', render: () => <LegalManager slugs={LEGAL} /> },
    ],
  },
]

/** Everything the public website shows. Working rules (services on/off, timers, prices) are in Settings and Pricing. */
export default function WebSettingsPage() {
  const content = useContentSettings('web')
  return (
    <>
      <PageHeader
        title="Web settings"
        description="Change every picture, text, link, address and animation of the website."
        actions={<a href="/" target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg border border-ink-200 bg-white px-3.5 text-sm font-semibold text-ink-800 hover:bg-ink-50"><ExternalLink size={16} /> Open website</a>}
      />
      <ContentSections menu={MENU} content={content} />
    </>
  )
}
