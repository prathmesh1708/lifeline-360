import { useState } from 'react'
import '@/modules/app-kit/app-kit.css'
import { cn } from '@/lib/cn'
import { pictureUrl } from '@/lib/pictures'
import WebBannerCard from '@/modules/landing-page/components/common/WebBannerCard'
import BannerCard from '@/modules/user-app/components/BannerCard'

const WIDTHS = [
  { value: 320, label: 'Small phone' },
  { value: 375, label: 'Usual phone' },
  { value: 430, label: 'Large phone' },
]

const ButtonHint = ({ form, opens }) =>
  form.ctaLabel && !opens && form.style !== 'poster' ? <p className="mt-1 text-xs text-ink-500">The button appears once you choose what it opens.</p> : null

/** The banner exactly as the website or app draws it (same component); apps at three phone sizes. */
export default function BannerPreview({ form }) {
  const [screen, setScreen] = useState(375)
  const url = pictureUrl(form.imageUrl)
  const opens = Boolean(form.linkType !== 'none' && form.linkValue)
  if (form.apps.every((a) => a === 'web'))
    return (
      <div>
        <p className="mb-2 text-sm font-medium text-ink-700">Preview</p>
        <div className="rounded-xl bg-ink-100 p-4" data-testid="banner-preview">
          <WebBannerCard key={form.imageUrl} banner={{ ...form, title: form.title || 'Your title' }} hasLink={opens} />
        </div>
        <ButtonHint form={form} opens={opens} />
      </div>
    )
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink-700">Preview</p>
        <div className="flex gap-1" role="group" aria-label="Phone size">
          {WIDTHS.map((w) => (
            <button key={w.value} type="button" aria-pressed={screen === w.value} onClick={() => setScreen(w.value)} className={cn('rounded-md px-2 py-1 text-xs font-medium', screen === w.value ? 'bg-brand-50 text-brand-700' : 'text-ink-500 hover:bg-ink-100')}>
              {w.label}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl bg-ink-100 p-4">
        {/* app-kit's styles apply inside .ll-shell, which normally fills the page */}
        <div className="ll-shell" style={{ position: 'static', display: 'block', background: 'none', width: screen - 36, margin: '0 auto' }} data-testid="banner-preview">
          <BannerCard key={form.imageUrl} banner={{ ...form, title: form.title || 'Your title' }} source={url ? { uri: url } : undefined} width={screen - 36} onPress={opens ? () => {} : undefined} />
        </div>
      </div>
      <ButtonHint form={form} opens={opens} />
    </div>
  )
}
