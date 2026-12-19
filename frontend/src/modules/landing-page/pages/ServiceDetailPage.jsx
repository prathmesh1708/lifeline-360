import { Link, useParams } from 'react-router-dom'
import Reveal from '@/components/motion/Reveal'
import Seo from '@/components/seo/Seo'
import Button from '@/components/ui/Button'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Icon from '@/components/ui/Icon'
import Photo from '@/components/ui/Photo'
import SectionHeading from '@/components/ui/SectionHeading'
import {
  useContent,
  useFaqs,
  useServiceEnabled,
  useServices,
} from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'
import CtaBand from '../components/common/CtaBand'
import FaqAccordion from '../components/common/FaqAccordion'
import FeatureGrid from '../components/common/FeatureGrid'
import JourneyTimeline from '../components/common/JourneyTimeline'
import PageHero from '../components/common/PageHero'
import {
  AmbulanceEtaCard,
  BloodAvailabilityCard,
  CareBookingCard,
  LabReportCard,
  MedicineOrderCard,
} from '../components/mockups/StatusCards'
import { hasServicePage, TONES } from '../data/services'
import NotFoundPage from './NotFoundPage'

/** The live-status card that floats over each service's hero photo. */
const HERO_CARDS = {
  ambulance: AmbulanceEtaCard,
  'nursing-caretaker': CareBookingCard,
  medicine: MedicineOrderCard,
  laboratory: LabReportCard,
  'blood-bank': BloodAvailabilityCard,
}

/** One template for every service page, filled from Admin → Web settings → Service pages. */
export default function ServiceDetailPage() {
  const c = useContent()
  const { slug } = useParams()
  const services = useServices().filter(hasServicePage)
  const service = services.find((item) => item.slug === slug)
  const { getFaqsForService } = useFaqs()
  const enabled = useServiceEnabled(slug)

  if (!service) return <NotFoundPage />

  const tone = TONES[service.tone]
  const HeroCard = c('web.anim.heroCards') ? HERO_CARDS[service.slug] : null
  const others = services.filter((item) => item.slug !== service.slug)
  const faqs = getFaqsForService(service.slug)
  const isUrgent = service.tone === 'emergency'
  const emergencyNote = service.slug === 'ambulance' ? c('web.home.emergency.note') : ''

  return (
    <>
      <Seo title={service.title} description={service.summary} />

      <PageHero
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Services', to: '/services' },
          { label: service.name },
        ]}
        eyebrow={service.title}
        title={service.heroTitle || service.title}
        description={service.heroText || service.summary}
        image={service.image}
        imageAlt={service.imageAlt}
        actions={
          <>
            <ContentButton
              name="web.service.button"
              size="lg"
              variant={isUrgent ? 'emergency' : 'primary'}
              icon="arrowRight"
            />
            <ContentButton name="web.service.button2" size="lg" variant="outline" />
          </>
        }
        aside={
          HeroCard ? (
            <div className="absolute -bottom-8 left-4 sm:-left-6">
              <div className="animate-float-slow">
                <HeroCard />
              </div>
            </div>
          ) : null
        }
      >
        {!enabled ? (
          <p
            role="status"
            className="flex items-center gap-2 rounded-xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
          >
            <Icon name="info" size={16} />
            {service.name} is paused for now. Please check back soon or contact us for
            help.
          </p>
        ) : null}
        {emergencyNote ? (
          <p className="flex items-center gap-2 text-sm text-ink-500">
            <Icon name="info" size={16} className="text-emergency-600" />
            {emergencyNote}
          </p>
        ) : null}
      </PageHero>

      {service.features.length ? (
        <section className="py-20 sm:py-28">
          <Container width="wide" className="flex flex-col gap-12">
            <SectionHeading
              eyebrow={c('web.service.features.eyebrow')}
              title={c('web.service.features.title').replaceAll(
                '{service}',
                service.title
              )}
              description={service.summary}
            />
            <FeatureGrid features={service.features} tone={service.tone} />
          </Container>
        </section>
      ) : null}

      {service.steps.length ? (
        <section className="bg-ink-50/70 py-20 sm:py-28">
          <Container
            width="wide"
            className="grid items-start gap-12 lg:grid-cols-12 lg:gap-14"
          >
            <div className="flex flex-col gap-8 lg:col-span-5">
              <ContentHeading name="web.service.steps" />
              {service.secondaryImage ? (
                <Reveal>
                  <Photo
                    src={service.secondaryImage}
                    alt={service.secondaryImageAlt}
                    className="aspect-[4/3] rounded-4xl"
                  />
                </Reveal>
              ) : null}
            </div>

            <Reveal delay={0.1} className="lg:col-span-7">
              <div className="rounded-4xl bg-white p-6 shadow-card ring-1 ring-ink-200/70 sm:p-9">
                <JourneyTimeline steps={service.steps} tone={service.tone} />
              </div>
            </Reveal>
          </Container>
        </section>
      ) : null}

      {service.partnerText ? (
        <section className="py-20 sm:py-24">
          <Container width="wide">
            <Reveal className="relative flex flex-col gap-8 overflow-hidden rounded-5xl bg-ink-950 px-6 py-10 text-white sm:px-12 sm:py-12 lg:flex-row lg:items-center lg:justify-between">
              <div aria-hidden="true" className="absolute inset-0 bg-dots-dark" />
              <div
                aria-hidden="true"
                className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-brand-600/40 blur-3xl"
              />
              <div className="relative flex max-w-2xl gap-5">
                <span
                  className={cn(
                    'hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl sm:flex',
                    tone.solid
                  )}
                >
                  <Icon name={service.icon} size={26} />
                </span>
                <div>
                  <p className="text-[0.8125rem] font-semibold tracking-[0.14em] text-aqua-300 uppercase">
                    For {service.partnerLabel.toLowerCase()}
                  </p>
                  <p className="mt-2 font-display text-2xl font-bold">
                    {c('web.service.partner.title')}
                  </p>
                  <p className="mt-2 text-[0.9375rem] leading-relaxed text-white/70">
                    {service.partnerText}
                  </p>
                </div>
              </div>
              <ContentButton
                name="web.service.partner.button"
                variant="light"
                icon="arrowRight"
                className="relative self-start lg:self-center"
              />
            </Reveal>
          </Container>
        </section>
      ) : null}

      <section className={cn('pb-20 sm:pb-24', !service.partnerText && 'pt-20 sm:pt-24')}>
        <Container width="wide" className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col gap-6 lg:col-span-4">
            <ContentHeading name="web.service.faq" />
            <Reveal>
              <Button to="/faqs" variant="outline" icon="arrowRight">
                All FAQs
              </Button>
            </Reveal>
          </div>
          <Reveal delay={0.1} className="lg:col-span-8">
            <FaqAccordion items={faqs} />
          </Reveal>
        </Container>
      </section>

      <section className="border-t border-ink-100 bg-ink-50/50 py-16">
        <Container width="wide" className="flex flex-col gap-8">
          <p className="font-display text-xl font-bold text-ink-900">
            {c('web.service.others')}
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {others.map((item) => (
              <li key={item.slug}>
                <Link
                  to={item.to}
                  className="group flex items-center gap-3.5 rounded-2xl bg-white p-4 ring-1 ring-ink-200/70 transition-[box-shadow,translate] duration-300 ring-inset hover:-translate-y-0.5 hover:shadow-card"
                >
                  <span
                    className={cn(
                      'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset',
                      TONES[item.tone].chip
                    )}
                  >
                    <Icon name={item.icon} size={20} />
                  </span>
                  <span className="min-w-0 flex-1 font-display text-[0.9375rem] font-bold text-ink-900">
                    {item.title}
                  </span>
                  <Icon
                    name="arrowRight"
                    size={16}
                    className="text-ink-300 transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-brand-600"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <CtaBand />
    </>
  )
}
