import Reveal from '@/components/motion/Reveal'
import Container from '@/components/ui/Container'
import ContentButton from '@/components/ui/ContentButton'
import ContentHeading from '@/components/ui/ContentHeading'
import Icon from '@/components/ui/Icon'
import { useContent, useFaqs, useSiteConfig } from '@/context/SiteDataContext'
import FaqAccordion from '../common/FaqAccordion'

export default function FaqSection() {
  const c = useContent()
  const siteConfig = useSiteConfig()
  const { featuredFaqs } = useFaqs()
  const { phone, phoneHref, whatsapp, whatsappHref, email, emailHref } =
    siteConfig.contact

  return (
    <section className="py-20 sm:py-28">
      <Container width="wide" className="grid gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col gap-8 lg:col-span-4">
          <ContentHeading name="web.home.faq" />

          <Reveal
            delay={0.1}
            className="flex flex-col gap-5 rounded-3xl bg-brand-50 p-6 ring-1 ring-brand-100 ring-inset"
          >
            <p className="font-display text-lg font-bold text-ink-900">
              {c('web.home.faq.contactTitle')}
            </p>
            <div className="flex flex-col gap-2.5 text-[0.9375rem]">
              <a
                href={phoneHref}
                className="flex items-center gap-2.5 font-medium text-ink-700 hover:text-brand-700"
              >
                <Icon name="phone" size={17} className="text-brand-600" />
                {phone}
              </a>
              {whatsapp ? (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 font-medium text-ink-700 hover:text-brand-700"
                >
                  <Icon name="message" size={17} className="text-brand-600" />
                  WhatsApp {whatsapp}
                </a>
              ) : null}
              <a
                href={emailHref}
                className="flex items-center gap-2.5 font-medium text-ink-700 hover:text-brand-700"
              >
                <Icon name="mail" size={17} className="text-brand-600" />
                {email}
              </a>
            </div>
            <ContentButton
              name="web.home.faq.button"
              variant="outline"
              icon="arrowRight"
              className="self-start"
            />
          </Reveal>
        </div>

        <Reveal delay={0.1} className="lg:col-span-8">
          <FaqAccordion items={featuredFaqs} />
        </Reveal>
      </Container>
    </section>
  )
}
