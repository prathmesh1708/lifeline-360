import { useId } from 'react'
import { Link } from 'react-router-dom'
import { useContent, useSiteConfig } from '@/context/SiteDataContext'
import { cn } from '@/lib/cn'
import { pictureUrl } from '@/lib/pictures'

/** The logo uploaded in Admin → Web settings → Brand, or '' for the built-in one. */
function useLogoPicture(tone) {
  const c = useContent()
  return pictureUrl((tone === 'dark' && c('web.brand.logoDark')) || c('web.brand.logo'))
}

/**
 * The Lifeline 360 mark: a heartbeat line inside an open ring, or the uploaded
 * logo in its place.
 *
 * The ring is drawn as an arc with a gap that ends in a dot, so it reads as
 * motion all the way round (the "360"); the pulse is the "lifeline". On hover
 * of the surrounding `group` the ring turns a full 360° while the pulse holds
 * still.
 */
export function LogoMark({ className, tone = 'light' }) {
  const gradientId = `l360-ring-${useId().replace(/:/g, '')}`
  const picture = useLogoPicture(tone)
  const onDark = tone === 'dark'

  if (picture)
    return (
      <img
        src={picture}
        alt=""
        className={cn(className, 'w-auto max-w-40 object-contain')}
      />
    )

  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient
          id={gradientId}
          x1="4"
          y1="36"
          x2="36"
          y2="4"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor={onDark ? '#93b8fd' : '#2453db'} />
          <stop offset="1" stopColor={onDark ? '#67d8e8' : '#10a2bc'} />
        </linearGradient>
      </defs>

      <g className="origin-center transition-transform duration-700 ease-out [transform-box:fill-box] group-hover:rotate-360">
        <circle
          cx="20"
          cy="20"
          r="16.5"
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="89.67 14"
          transform="rotate(-20 20 20)"
        />
        <circle cx="26.02" cy="4.64" r="2.4" fill={onDark ? '#67d8e8' : '#10a2bc'} />
      </g>

      <path
        d="M7.5 21H14l2.5-6 4 12 3-8.5 2 2.5h7"
        fill="none"
        stroke={onDark ? '#ffffff' : '#2453db'}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * The brand name, its last word in colour. Left out when the uploaded logo
 * already has the name in it.
 */
export function Wordmark({ tone = 'light', accent, className }) {
  const { name } = useSiteConfig()
  const picture = useLogoPicture(tone)
  const withName = useContent()('web.brand.logoWithName')
  const onDark = tone === 'dark'
  if (picture && !withName) return null

  const words = name.trim().split(/\s+/)
  const last = words.length > 1 ? words.pop() : ''
  return (
    <span className={cn('font-display font-extrabold', className)}>
      {words.join(' ')}
      {/* "Lifeline 360" is set as one word: Lifeline360. */}
      {last && !/^\d+$/.test(last) ? ' ' : ''}
      {last ? (
        <span className={accent ?? (onDark ? 'text-aqua-300' : 'text-brand-600')}>
          {last}
        </span>
      ) : null}
    </span>
  )
}

/** Mark + wordmark, linking home. */
export default function Logo({ tone = 'light', className, onClick }) {
  const { name } = useSiteConfig()

  return (
    <Link
      to="/"
      onClick={onClick}
      aria-label={`${name} — Home`}
      className={cn('group inline-flex items-center gap-2.5', className)}
    >
      <LogoMark tone={tone} className="h-9 w-9" />
      <Wordmark
        tone={tone}
        className={cn(
          'text-[1.3rem] leading-none tracking-[-0.035em]',
          tone === 'dark' ? 'text-white' : 'text-ink-900'
        )}
      />
    </Link>
  )
}
