import {
  useContent,
  useFaqs,
  useMembership,
  useServices,
} from '@/context/SiteDataContext'
import Reveal from '@/components/motion/Reveal'
import StaggerGroup from '@/components/motion/StaggerGroup'
import StaggerItem from '@/components/motion/StaggerItem'
import Seo from '@/components/seo/Seo'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Icon from '@/components/ui/Icon'
import Photo from '@/components/ui/Photo'
import { cn } from '@/lib/cn'
import ContentHero from '../components/common/ContentHero'
import CtaBand from '../components/common/CtaBand'
import FaqAccordion from '../components/common/FaqAccordion'
import FeatureGrid from '../components/common/FeatureGrid'
import JourneyTimeline from '../components/common/JourneyTimeline'
import MembershipCard from '../components/mockups/MembershipCard'
import { formatPlanPrice } from '../data/membership'

export default function MembershipPage() {
  const c = useContent()
  const { getFaqItems } = useFaqs()
  const service = useServices().find((item) => item.slug === 'membership')
  const { membershipPlans, membershipBenefits } = useMembership()
  return (
    <>
      <Seo page="membership" />

      <ContentHero
        name="web.membership"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Membership' }]}
        actions={
          <>
            <ContentButton name="web.membership.button" size="lg" icon="arrowRight" />
            <ContentButton name="web.membership.button2" size="lg" variant="outline" />
          </>
        }
        visual={
          <div className="relative mx-auto max-w-md py-4 lg:py-10">
            <div
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 h-[90%] w-[90%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-300/45 blur-3xl"
            />
            <MembershipCard className="relative" />
            <p className="relative mt-5 text-center text-xs text-ink-400">
              {c('web.membership.cardNote')}
            </p>
          </div>
        }
      />

      <section id="plans" className="scroll-mt-24 py-20 sm:py-28">
        <Container width="wide" className="flex flex-col gap-12">
          <ContentHeading name="web.membership.plans" align="center" />

          <StaggerGroup className="mx-auto grid w-full max-w-4xl gap-6 md:grid-cols-2">
            {membershipPlans.map((plan) => {
              const featured = Boolean(plan.featured)

              return (
                <StaggerItem
                  key={plan.id}
                  variant="rise"
                  className={cn(
                    'relative flex flex-col gap-6 overflow-hidden rounded-4xl p-8 transition-[box-shadow,translate] duration-500 hover:-translate-y-1 sm:p-10',
                    featured
                      ? 'bg-ink-950 text-white shadow-float'
                      : 'bg-white ring-1 ring-ink-200/80 ring-inset hover:shadow-card-hover'
                  )}
                >
                  {featured ? (
                    <div
                      aria-hidden="true"
                      className="absolute -top-20 -right-20 h-56 w-56 rounded-full bg-brand-600/50 blur-3xl"
                    />
                  ) : null}

                  <div className="relative flex items-center justify-between">
                    <p
                      className={cn(
                        'font-display text-2xl font-bold',
                        featured ? 'text-white' : 'text-ink-900'
                      )}
                    >
                      {plan.name}
                    </p>
                    {featured && c('web.membership.plans.highlight') ? (
                      <span className="rounded-full bg-aqua-400/15 px-3 py-1 text-xs font-semibold text-aqua-200 ring-1 ring-aqua-300/30 ring-inset">
                        {c('web.membership.plans.highlight')}
                      </span>
                    ) : null}
                  </div>

                  <div className="relative">
                    {plan.price != null && plan.price !== '' ? (
                      <p className="flex items-baseline gap-2">
                        <span className="font-display text-5xl font-extrabold">
                          {formatPlanPrice(plan.price)}
                        </span>
                        <span className={featured ? 'text-white/60' : 'text-ink-500'}>
                          {plan.cadence}
                        </span>
                      </p>
                    ) : (
                      <p
                        className={cn(
                          'font-display text-xl font-bold',
                          featured ? 'text-aqua-200' : 'text-brand-700'
                        )}
                      >
                        {c('web.membership.plans.noPrice')}
                      </p>
                    )}
                    <p
                      className={cn(
                        'mt-3 text-[0.9375rem] leading-relaxed',
                        featured ? 'text-white/70' : 'text-ink-500'
                      )}
                    >
                      {plan.description}
                    </p>
                  </div>

                  <ul className="relative flex flex-col gap-3">
                    {plan.points.map((point) => (
                      <li
                        key={point}
                        className={cn(
                          'flex items-center gap-2.5 text-[0.9375rem]',
                          featured ? 'text-white/85' : 'text-ink-700'
                        )}
                      >
                        <Icon
                          name="checkCircle"
                          size={18}
                          className={featured ? 'text-aqua-300' : 'text-success'}
                        />
                        {point}
                      </li>
                    ))}
                  </ul>

                  <ContentButton
                    name="web.membership.plans.button"
                    variant={featured ? 'light' : 'outline'}
                    icon="arrowRight"
                    className="relative mt-auto self-start"
                  />
                </StaggerItem>
              )
            })}
          </StaggerGroup>
        </Container>
      </section>

      <section className="bg-ink-50/70 py-20 sm:py-28">
        <Container width="wide" className="flex flex-col gap-12">
          <ContentHeading name="web.membership.includes" />
          <FeatureGrid features={c('web.membership.includes.items')} columns={4} />
        </Container>
      </section>

      <section className="py-20 sm:py-28">
        <Container width="wide" className="grid items-center gap-14 lg:grid-cols-2">
          <Reveal variant="left" className="relative order-2 lg:order-1">
            <Photo
              src={c('web.membership.benefits.photo')}
              alt={c('web.membership.benefits.photoAlt')}
              position="50% 30%"
              className="aspect-[4/3] rounded-5xl shadow-float"
            />
          </Reveal>

          <div className="order-1 flex flex-col gap-8 lg:order-2">
            <ContentHeading name="web.membership.benefits" />
            <StaggerGroup as="ul" className="flex flex-col gap-4">
              {membershipBenefits.map((benefit) => (
                <StaggerItem
                  as="li"
                  key={benefit.title}
                  className="flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-ink-200/70 ring-inset"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon name={benefit.icon} size={21} />
                  </span>
                  <div>
                    <p className="font-display text-base font-bold text-ink-900">
                      {benefit.title}
                    </p>
                    <p className="text-sm text-ink-500">{benefit.text}</p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </Container>
      </section>

      <section className="bg-ink-50/70 py-20 sm:py-28">
        <Container width="wide" className="grid items-start gap-12 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-5">
            <ContentHeading name="web.membership.steps" />
          </div>
          <Reveal delay={0.1} className="lg:col-span-7">
            <div className="rounded-4xl bg-white p-6 shadow-card ring-1 ring-ink-200/70 sm:p-9">
              <JourneyTimeline steps={service.steps} tone="brand" />
            </div>
          </Reveal>
        </Container>
      </section>

      <section className="py-20 sm:py-24">
        <Container width="wide" className="grid gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-4">
            <ContentHeading name="web.membership.faq" />
          </div>
          <Reveal delay={0.1} className="lg:col-span-8">
            <FaqAccordion items={getFaqItems('membership')} />
          </Reveal>
        </Container>
      </section>

      <CtaBand />
    </>
  )
}
