import Reveal from '@/components/motion/Reveal'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import ServiceGrid from '../common/ServiceGrid'

export default function ServicesSection() {
  return (
    <section id="services" className="scroll-mt-24 py-20 sm:py-28">
      <Container width="wide">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <ContentHeading name="web.home.services" />
          <Reveal delay={0.1} className="shrink-0">
            <ContentButton
              name="web.home.services.button"
              variant="outline"
              icon="arrowRight"
            />
          </Reveal>
        </div>

        <ServiceGrid className="mt-12" />
      </Container>
    </section>
  )
}
