import Logo from '@/components/brand/Logo'
import Container from '@/components/ui/Container'
import Icon from '@/components/ui/Icon'
import SmartLink from '@/components/ui/SmartLink'
import SocialIcons from '@/components/ui/SocialIcons'
import { useContent, useServices, useSiteConfig } from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'
import StoreBadges from '../components/common/StoreBadges'

/** Services, the first column of the admin's own, log-in links, then the rest. */
function useFooterColumns() {
  const c = useContent()
  const services = useServices()
  const [first, ...rest] = c('web.footer.columns')

  return [
    c('web.footer.services') && {
      id: 'services',
      title: 'Services',
      links: services.map((service) => ({
        id: service.slug,
        label: service.slug === 'membership' ? service.name : service.title,
        link: service.to,
      })),
    },
    first,
    { id: 'logins', title: c('web.footer.loginTitle'), links: c('web.logins') },
    ...rest,
  ].filter((column) => column?.links.length)
}

export default function SiteFooter() {
  const c = useContent()
  const siteConfig = useSiteConfig()
  const columns = useFooterColumns()
  const { phone, phoneHref, whatsapp, whatsappHref, email, emailHref, address, mapHref } =
    siteConfig.contact
  const emergency = c('web.footer.emergency')

  return (
    <footer className="relative overflow-hidden bg-ink-950 text-white/65">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-brand-600/20 blur-3xl"
      />

      <Container width="wide" className="relative">
        <div className="grid gap-12 py-16 lg:grid-cols-12 lg:gap-8">
          <div className="flex flex-col gap-6 lg:col-span-3">
            <Logo tone="dark" />
            <p className="max-w-sm text-[0.9375rem] leading-relaxed">
              {siteConfig.description}
            </p>

            <ul className="flex flex-col gap-3 text-[0.9375rem]">
              <li>
                <a
                  href={phoneHref}
                  className="group inline-flex items-center gap-3 transition-colors hover:text-white"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/8 text-aqua-300 transition-colors group-hover:bg-white/14">
                    <Icon name="phone" size={16} />
                  </span>
                  {phone}
                </a>
              </li>
              {whatsapp ? (
                <li>
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-3 transition-colors hover:text-white"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/8 text-aqua-300 transition-colors group-hover:bg-white/14">
                      <Icon name="message" size={16} />
                    </span>
                    WhatsApp {whatsapp}
                  </a>
                </li>
              ) : null}
              <li>
                <a
                  href={emailHref}
                  className="group inline-flex items-center gap-3 transition-colors hover:text-white"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/8 text-aqua-300 transition-colors group-hover:bg-white/14">
                    <Icon name="mail" size={16} />
                  </span>
                  {email}
                </a>
              </li>
              <li>
                <SmartLink
                  link={mapHref}
                  className={cn(
                    'inline-flex items-center gap-3',
                    mapHref && 'group transition-colors hover:text-white'
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/8 text-aqua-300">
                    <Icon name="mapPin" size={16} />
                  </span>
                  <span className="whitespace-pre-line">{address}</span>
                </SmartLink>
              </li>
            </ul>

            <SocialIcons />
          </div>

          <div className="grid grid-cols-2 gap-10 sm:grid-cols-4 lg:col-span-6">
            {columns.map((column) => (
              <div key={column.id}>
                <h2 className="mb-4 font-sans text-xs font-semibold tracking-[0.16em] text-white uppercase">
                  {column.title}
                </h2>
                <ul className="flex flex-col gap-2.5 text-[0.9375rem]">
                  {column.links.map((link) => (
                    <li key={link.id}>
                      <SmartLink
                        link={link.link}
                        className="inline-block transition-[color,translate] duration-200 hover:translate-x-0.5 hover:text-white"
                      >
                        {link.label}
                      </SmartLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-4 lg:col-span-3">
            <h2 className="font-sans text-xs font-semibold tracking-[0.16em] text-white uppercase">
              {c('web.footer.appTitle')}
            </h2>
            <p className="text-[0.9375rem] leading-relaxed">{c('web.footer.appText')}</p>
            <StoreBadges tone="dark" />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-white/10 py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          {emergency ? (
            <p className="flex items-center gap-2 text-white/80">
              <Icon name="siren" size={16} className="text-emergency-400" />
              {emergency}
            </p>
          ) : null}
          <p>
            © {new Date().getFullYear()} {c('web.footer.copyright')}
          </p>
        </div>
      </Container>
    </footer>
  )
}
