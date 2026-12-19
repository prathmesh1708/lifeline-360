import Reveal from '@/components/motion/Reveal'
import Container from '@/components/ui/Container'
import SmartLink from '@/components/ui/SmartLink'
import { slugOfService, useBanners } from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'
import WebBannerCard from './WebBannerCard'

/** Where a banner leads on the website, or '' when it only informs. */
function linkOf(banner) {
  if (banner.linkType === 'url') return banner.linkValue
  if (banner.linkType !== 'service') return ''
  const slug = slugOfService(banner.linkValue)
  if (!slug) return ''
  return slug === 'membership' || slug === 'ayushman-hospitals'
    ? `/${slug}`
    : `/services/${slug}`
}

/**
 * Banners placed here in Admin → Web settings → Posters & banners; nothing at
 * all when there are none. One fills the row, two or more sit side by side and
 * slide on small screens.
 */
export default function WebBanners({ placement, className }) {
  const banners = useBanners(placement)
  if (!banners.length) return null
  const single = banners.length === 1

  return (
    <section aria-label="Announcements" className={cn('py-10 sm:py-14', className)}>
      <Container width="wide">
        <Reveal>
          <ul
            className={cn(
              'flex gap-5',
              !single &&
                '-mx-5 snap-x snap-mandatory scroll-px-5 overflow-x-auto px-5 pb-4 sm:mx-0 sm:scroll-px-0 sm:px-0'
            )}
          >
            {banners.map((banner) => {
              const link = linkOf(banner)
              const card = (
                <WebBannerCard banner={banner} wide={single} hasLink={Boolean(link)} />
              )

              return (
                <li
                  key={banner.id}
                  className={
                    single
                      ? 'w-full'
                      : 'w-[88%] shrink-0 snap-start sm:w-[calc(50%-0.625rem)]'
                  }
                >
                  {link ? (
                    <SmartLink
                      link={link}
                      className="block h-full rounded-4xl transition-[translate] duration-500 hover:-translate-y-1"
                    >
                      {card}
                    </SmartLink>
                  ) : (
                    card
                  )}
                </li>
              )
            })}
          </ul>
        </Reveal>
      </Container>
    </section>
  )
}
