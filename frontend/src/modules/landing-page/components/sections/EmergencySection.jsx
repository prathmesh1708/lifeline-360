import Reveal from '@/components/motion/Reveal'
import StaggerGroup from '@/components/motion/StaggerGroup'
import StaggerItem from '@/components/motion/StaggerItem'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Icon from '@/components/ui/Icon'
import Photo from '@/components/ui/Photo'
import { useContent } from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'
import { isAmbulanceLink } from '@/lib/links'
import PulseLine from '../common/PulseLine'
import LiveTrackingCard from '../mockups/LiveTrackingCard'
import { MaskedCallCard } from '../mockups/StatusCards'

export default function EmergencySection() {
  const c = useContent()
  const floating = c('web.anim.heroCards')
  const note = c('web.home.emergency.note')

  return (
    <section className="relative overflow-hidden bg-ink-950 py-20 text-white sm:py-28">
      <div aria-hidden="true" className="absolute inset-0 bg-dots-dark" />
      <div
        aria-hidden="true"
        className="absolute -top-48 -left-40 h-[30rem] w-[30rem] rounded-full bg-emergency-600/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="absolute -right-40 -bottom-40 h-[34rem] w-[34rem] rounded-full bg-brand-600/30 blur-3xl"
      />
      <PulseLine tone="dark" className="absolute top-6 left-0 h-20 w-full opacity-70" />

      <Container
        width="wide"
        className="relative grid items-center gap-16 lg:grid-cols-12 lg:gap-12"
      >
        <div className="flex flex-col gap-8 lg:col-span-5">
          <ContentHeading name="web.home.emergency" tone="dark" />

          <StaggerGroup as="ul" className="grid gap-5 sm:grid-cols-2">
            {c('web.home.emergency.points').map((point) => (
              <StaggerItem as="li" key={point.id} className="flex gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/8 text-aqua-300 ring-1 ring-white/10 ring-inset">
                  <Icon name={point.icon} size={19} />
                </span>
                <div>
                  <p className="font-display text-base font-bold text-white">
                    {point.title}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-white/60">
                    {point.text}
                  </p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>

          <Reveal className="flex flex-col gap-4">
            <ContentButton
              name="web.home.emergency.button"
              variant={
                isAmbulanceLink(c('web.home.emergency.buttonLink'))
                  ? 'emergency'
                  : 'primary'
              }
              icon="arrowRight"
              className="self-start"
            />
            {note ? (
              <p className="flex items-center gap-2 text-sm text-white/60">
                <Icon name="info" size={16} className="text-emergency-400" />
                {note}
              </p>
            ) : null}
          </Reveal>
        </div>

        <Reveal
          variant="right"
          className={cn('relative lg:col-span-7 lg:pb-0', floating && 'pb-24')}
        >
          <Photo
            src={c('web.home.emergency.photo')}
            alt={c('web.home.emergency.photoAlt')}
            className="aspect-[16/11] rounded-5xl ring-1 ring-white/10"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-5xl bg-linear-to-tr from-ink-950/50 via-transparent to-transparent lg:bottom-0"
          />

          {floating ? (
            <>
              <div className="absolute bottom-0 left-3 w-[min(19rem,calc(100%-1.5rem))] sm:left-6 lg:-bottom-12 lg:-left-10">
                <div className="animate-float-slow">
                  <LiveTrackingCard />
                </div>
              </div>

              <div className="absolute top-5 right-5 hidden sm:block">
                <MaskedCallCard />
              </div>
            </>
          ) : null}
        </Reveal>
      </Container>
    </section>
  )
}
