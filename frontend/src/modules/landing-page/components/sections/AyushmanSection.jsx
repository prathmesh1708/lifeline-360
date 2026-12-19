import Reveal from '@/components/motion/Reveal'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import HospitalLocator from '../hospitals/HospitalLocator'

/**
 * First section after the hero: search hospitals that treat Ayushman card
 * holders under PM-JAY, then book an ambulance or blood for one of them.
 * Carries the `ayushman-hospitals` anchor the hero links to.
 */
export default function AyushmanSection() {
  return (
    <section id="ayushman-hospitals" className="scroll-mt-20 py-20 sm:py-24">
      <Container width="wide" className="flex flex-col gap-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <ContentHeading name="web.home.ayushman" />
          <Reveal delay={0.1} className="shrink-0">
            <ContentButton
              name="web.home.ayushman.button"
              variant="outline"
              icon="arrowRight"
            />
          </Reveal>
        </div>

        <Reveal delay={0.1}>
          <HospitalLocator />
        </Reveal>
      </Container>
    </section>
  )
}
