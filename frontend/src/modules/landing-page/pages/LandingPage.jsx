import Seo from '@/components/seo/Seo'
import { useContent } from '@/context/SiteDataContext'
import CtaBand from '../components/common/CtaBand'
import WebBanners from '../components/common/WebBanners'
import AyushmanSection from '../components/sections/AyushmanSection'
import EmergencySection from '../components/sections/EmergencySection'
import FaqSection from '../components/sections/FaqSection'
import HeroSection from '../components/sections/HeroSection'
import HowItWorksSection from '../components/sections/HowItWorksSection'
import MembershipSection from '../components/sections/MembershipSection'
import ServicesSection from '../components/sections/ServicesSection'
import TrustSection from '../components/sections/TrustSection'

const SECTIONS = {
  banners: () => <WebBanners placement="home" />,
  ayushman: AyushmanSection,
  services: ServicesSection,
  how: HowItWorksSection,
  emergency: EmergencySection,
  trust: TrustSection,
  membership: MembershipSection,
  faq: FaqSection,
  download: CtaBand,
}

/**
 * The home page (/). Hero, then the sections in the order set in Admin → Web
 * settings → Home page. Out of the box that is the order a family would ask:
 * which hospital takes my Ayushman card, what can I get, how does it work,
 * what about emergencies, can I trust it, is there a plan, what else should I
 * know, and where do I get the app.
 */
export default function LandingPage() {
  const c = useContent()

  return (
    <>
      <Seo page="home" />
      <HeroSection />
      {c('web.home.sections').map(({ id, on }) => {
        const Section = on ? SECTIONS[id] : null
        return Section ? <Section key={id} /> : null
      })}
    </>
  )
}
