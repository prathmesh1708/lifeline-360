import Icon from '@/components/ui/Icon'
import { useSiteConfig } from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'

const PLATFORMS = [
  { id: 'android', label: 'Android', action: 'Get it on', store: 'Google Play' },
  { id: 'ios', label: 'iOS', action: 'Download on the', store: 'App Store' },
]

/**
 * Where to get one of the apps. A store without a link in Admin → Web settings
 * → App & login links says "Coming soon" and is not a link.
 *
 * @param {'user'|'driver'|'partner'} [props.app='user']
 * @param {boolean} [props.liveOnly] - show nothing for a store without a link
 */
export default function StoreBadges({
  app = 'user',
  liveOnly = false,
  tone = 'light',
  className,
}) {
  const links = useSiteConfig().appLinks[app]
  const dark = tone === 'dark'
  const platforms = liveOnly ? PLATFORMS.filter(({ id }) => links[id]) : PLATFORMS
  if (!platforms.length) return null

  return (
    <ul className={cn('flex flex-wrap gap-3', className)}>
      {platforms.map((platform) => {
        const href = links[platform.id]
        const Badge = href ? 'a' : 'div'

        return (
          <li key={platform.id}>
            <Badge
              {...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {})}
              className={cn(
                'flex min-w-[9.5rem] items-center gap-3 rounded-2xl px-4 py-2.5 ring-1 ring-inset transition-transform duration-300 hover:-translate-y-0.5',
                dark
                  ? 'bg-white/8 text-white ring-white/15'
                  : 'bg-ink-900 text-white ring-ink-900'
              )}
            >
              <Icon name="smartphone" size={22} className="text-aqua-300" />
              <span className="flex flex-col leading-tight">
                <span className="text-[0.6875rem] font-medium tracking-wide text-white/60 uppercase">
                  {href ? platform.action : 'Coming soon on'}
                </span>
                <span className="font-display text-base font-bold">
                  {href ? platform.store : platform.label}
                </span>
              </span>
            </Badge>
          </li>
        )
      })}
    </ul>
  )
}
