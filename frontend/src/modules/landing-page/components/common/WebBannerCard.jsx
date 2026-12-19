import { useState } from 'react'
import Icon from '@/components/ui/Icon'
import { cn } from '@/lib/cn'
import { pictureUrl } from '@/lib/pictures'
import { bannerTone } from '@/modules/user-app/utils/tone'

const BASE = { title: '#121B2D', accent: '#2453DB', text: '#475467', tint: '#EEF4FF' }

/**
 * One website banner: a photo with text, or a full poster. A photo banner's
 * height follows its text, so no words are cut off; only a very tall poster is
 * trimmed, so it cannot push the page away. The admin panel's preview draws this
 * same card; `wide` is for a banner that has the row to itself.
 */
export default function WebBannerCard({ banner, wide = false, hasLink = false }) {
  const [failedUrl, setFailedUrl] = useState('')
  const url = pictureUrl(banner.imageUrl)
  const picture = url && failedUrl !== url ? url : ''
  const onError = () => setFailedUrl(url)
  const label = [banner.title, banner.accent, banner.subtitle].filter(Boolean).join(' ')

  if (banner.style === 'poster' && picture)
    return (
      <img
        src={picture}
        alt={label}
        onError={onError}
        className={cn(
          'block w-full rounded-4xl object-cover shadow-card',
          wide ? 'max-h-[30rem]' : 'h-full max-h-80'
        )}
      />
    )

  const tone = bannerTone(banner.background, BASE)
  return (
    <div
      className="relative flex h-full flex-col overflow-hidden rounded-4xl shadow-card sm:flex-row"
      style={{ backgroundColor: tone.right }}
    >
      {picture ? (
        <div
          className={cn(
            'relative aspect-[16/9] sm:absolute sm:inset-y-0 sm:right-0 sm:aspect-auto',
            wide ? 'sm:w-3/5' : 'sm:w-1/2'
          )}
        >
          <img
            src={picture}
            alt=""
            onError={onError}
            className="absolute inset-0 h-full w-full object-cover"
          />
          {/* On wider screens the photo melts into the text side. */}
          <div
            aria-hidden="true"
            className="absolute inset-0 hidden sm:block"
            style={{
              background: `linear-gradient(90deg, ${tone.right} 0%, ${tone.right}00 45%)`,
            }}
          />
        </div>
      ) : null}

      <div
        className={cn(
          'relative flex flex-col items-start justify-center gap-3 p-6 sm:p-9',
          wide && 'sm:min-h-72 sm:p-12',
          picture ? (wide ? 'sm:w-1/2' : 'sm:min-h-60 sm:w-3/5') : 'w-full'
        )}
      >
        <p
          className={cn(
            'font-display text-2xl leading-tight font-extrabold tracking-tight',
            wide && 'sm:text-4xl'
          )}
          style={{ color: tone.title }}
        >
          {banner.title}
          {banner.accent ? (
            <span style={{ color: tone.accent }}> {banner.accent}</span>
          ) : null}
        </p>
        {banner.subtitle ? (
          <p
            className={cn('text-[0.9375rem] leading-relaxed', wide && 'sm:text-lg')}
            style={{ color: tone.text }}
          >
            {banner.subtitle}
          </p>
        ) : null}
        {hasLink && banner.ctaLabel ? (
          <span
            className={cn(
              'mt-2 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[0.9375rem] font-semibold',
              tone.dark ? 'bg-white text-ink-900' : 'bg-brand-600 text-white'
            )}
          >
            {banner.ctaLabel}
            <Icon name="arrowRight" size={16} />
          </span>
        ) : null}
      </div>
    </div>
  )
}
