import Reveal from '@/components/motion/Reveal'
import StaggerGroup from '@/components/motion/StaggerGroup'
import StaggerItem from '@/components/motion/StaggerItem'
import Seo from '@/components/seo/Seo'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Icon from '@/components/ui/Icon'
import { useContent } from '@/context/SiteDataContext'
import { isAmbulanceLink } from '@/lib/links'
import ContentHero from '../components/common/ContentHero'
import CtaBand from '../components/common/CtaBand'
import ServiceGrid from '../components/common/ServiceGrid'
import WebBanners from '../components/common/WebBanners'
import PhoneMockup from '../components/mockups/PhoneMockup'

export default function ServicesPage() {
  const c = useContent()
  const secondIsAmbulance = isAmbulanceLink(c('web.servicesPage.button2Link'))

  return (
    <>
      <Seo page="services" />

      <ContentHero
        name="web.servicesPage"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Services' }]}
        actions={
          <>
            <ContentButton name="web.servicesPage.button" size="lg" icon="arrowRight" />
            <ContentButton
              name="web.servicesPage.button2"
              size="lg"
              {...(secondIsAmbulance
                ? { variant: 'emergencySoft', icon: 'ambulance', iconPosition: 'left' }
                : { variant: 'outline' })}
            />
          </>
        }
      />

      <WebBanners placement="services" className="pb-0 sm:pb-0" />

      <section className="py-20 sm:py-24">
        <Container width="wide">
          <ServiceGrid />
        </Container>
      </section>

      <section className="pb-4">
        <Container width="wide">
          <div className="relative grid items-center gap-12 overflow-hidden rounded-5xl bg-linear-to-br from-brand-50 via-white to-aqua-50 px-6 py-12 ring-1 ring-brand-100 ring-inset sm:px-12 sm:py-16 lg:grid-cols-12">
            <div aria-hidden="true" className="absolute inset-0 bg-dots opacity-50" />

            <div className="relative flex flex-col gap-8 lg:col-span-7">
              <ContentHeading name="web.servicesPage.account" />
              <StaggerGroup as="ul" className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                {c('web.servicesPage.account.features').map((feature) => (
                  <StaggerItem as="li" key={feature.id} className="flex gap-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 shadow-card">
                      <Icon name={feature.icon} size={19} />
                    </span>
                    <div>
                      <p className="font-display text-base font-bold text-ink-900">
                        {feature.title}
                      </p>
                      <p className="text-sm text-ink-500">{feature.text}</p>
                    </div>
                  </StaggerItem>
                ))}
              </StaggerGroup>
            </div>

            <Reveal
              variant="right"
              className="relative hidden justify-center lg:col-span-5 lg:flex"
            >
              <PhoneMockup className="-rotate-3 transition-transform duration-700 ease-out hover:rotate-0" />
            </Reveal>
          </div>
        </Container>
      </section>

      <CtaBand />
    </>
  )
}
