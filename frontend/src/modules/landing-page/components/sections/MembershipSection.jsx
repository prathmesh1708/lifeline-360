import { useContent, useMembership } from '@/context/SiteDataContext'
import Reveal from '@/components/motion/Reveal'
import StaggerGroup from '@/components/motion/StaggerGroup'
import StaggerItem from '@/components/motion/StaggerItem'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Icon from '@/components/ui/Icon'
import PlanToggle from '../common/PlanToggle'
import MembershipCard from '../mockups/MembershipCard'

export default function MembershipSection() {
  const c = useContent()
  const { membershipBenefits } = useMembership()
  return (
    <section className="relative overflow-hidden bg-ink-50/70 py-20 sm:py-28">
      <Container
        width="wide"
        className="grid items-center gap-16 lg:grid-cols-2 lg:gap-14"
      >
        <Reveal variant="left" className="relative order-2 lg:order-1">
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 h-[80%] w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-300/40 blur-3xl"
          />
          <MembershipCard className="relative mx-auto max-w-md" />
          <p className="relative mt-5 text-center text-xs text-ink-400">
            {c('web.home.membership.cardNote')}
          </p>
        </Reveal>

        <div className="order-1 flex flex-col gap-8 lg:order-2">
          <ContentHeading name="web.home.membership" />

          <div className="flex flex-col gap-3">
            <p className="text-xs font-semibold tracking-[0.14em] text-ink-400 uppercase">
              {c('web.home.membership.benefitsLabel')}
            </p>
            <StaggerGroup as="ul" className="grid gap-3 sm:grid-cols-2">
              {membershipBenefits.map((benefit) => (
                <StaggerItem
                  as="li"
                  key={benefit.title}
                  className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-ink-200/70 ring-inset"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon name={benefit.icon} size={18} />
                  </span>
                  <p className="font-display text-[0.9375rem] leading-snug font-bold text-ink-900">
                    {benefit.title}
                  </p>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>

          <Reveal delay={0.1}>
            <PlanToggle />
          </Reveal>

          <Reveal delay={0.15}>
            <ContentButton name="web.home.membership.button" icon="arrowRight" />
          </Reveal>
        </div>
      </Container>
    </section>
  )
}
