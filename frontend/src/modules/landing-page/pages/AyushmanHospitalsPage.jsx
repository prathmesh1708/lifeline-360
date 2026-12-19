import { useContent, useFaqs, useServices } from '@/context/SiteDataContext'
import Reveal from '@/components/motion/Reveal'
import Seo from '@/components/seo/Seo'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Photo from '@/components/ui/Photo'
import ContentHero from '../components/common/ContentHero'
import CtaBand from '../components/common/CtaBand'
import FaqAccordion from '../components/common/FaqAccordion'
import FeatureGrid from '../components/common/FeatureGrid'
import JourneyTimeline from '../components/common/JourneyTimeline'
import HospitalLocator from '../components/hospitals/HospitalLocator'

export default function AyushmanHospitalsPage() {
  const c = useContent()
  const { getFaqItems } = useFaqs()
  const service = useServices().find((item) => item.slug === 'ayushman-hospitals')

  return (
    <>
      <Seo page="ayushman" />

      <ContentHero
        name="web.ayushman"
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Services', to: '/services' },
          { label: service.title },
        ]}
        actions={
          <>
            <ContentButton name="web.ayushman.button" size="lg" icon="arrowRight" />
            <ContentButton name="web.ayushman.button2" size="lg" variant="outline" />
          </>
        }
      />

      <section id="locator" className="scroll-mt-20 pt-4 pb-20 sm:pb-24">
        <Container width="wide">
          <HospitalLocator />
        </Container>
      </section>

      <section className="bg-ink-50/70 py-20 sm:py-28">
        <Container width="wide" className="flex flex-col gap-12">
          <ContentHeading name="web.ayushman.facts" />
          <FeatureGrid features={c('web.ayushman.facts.items')} columns={4} />
        </Container>
      </section>

      <section className="py-20 sm:py-28">
        <Container
          width="wide"
          className="grid items-start gap-12 lg:grid-cols-12 lg:gap-14"
        >
          <div className="flex flex-col gap-8 lg:col-span-5">
            <ContentHeading name="web.ayushman.steps" />
            <Reveal>
              <Photo
                src={c('web.ayushman.steps.photo')}
                alt={c('web.ayushman.steps.photoAlt')}
                className="aspect-[4/3] rounded-4xl"
              />
            </Reveal>
          </div>
          <Reveal delay={0.1} className="lg:col-span-7">
            <div className="rounded-4xl bg-white p-6 shadow-card ring-1 ring-ink-200/70 sm:p-9">
              <JourneyTimeline steps={service.steps} tone="brand" />
            </div>
          </Reveal>
        </Container>
      </section>

      <section className="bg-ink-50/70 py-20 sm:py-24">
        <Container width="wide" className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-4">
            <ContentHeading name="web.ayushman.faq" />
          </div>
          <Reveal delay={0.1} className="lg:col-span-8">
            <FaqAccordion items={getFaqItems('ayushman')} />
          </Reveal>
        </Container>
      </section>

      <CtaBand />
    </>
  )
}
