import { AlertTriangle, BellRing, CheckCircle2, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { usePanel } from '../context/PanelContext'

const ICON = { danger: AlertTriangle, warning: AlertTriangle, success: CheckCircle2, info: BellRing }
const TONE = { danger: 'text-emergency-600', warning: 'text-warning', success: 'text-success', info: 'text-brand-600' }

/** Live notices: top-right on desktop, above the tab bar on phones. */
export default function Toasts() {
  const { toasts, dismissToast } = usePanel()
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-20 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:top-20 sm:right-5 sm:bottom-auto sm:items-end lg:bottom-auto" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICON[t.tone] || BellRing
        return (
          <div key={t.id} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-ink-100 bg-white p-3.5 shadow-xl shadow-ink-900/10">
            <Icon className={cn('mt-0.5 size-5 shrink-0', TONE[t.tone])} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink-900">{t.title}</p>
              {t.text ? <p className="mt-0.5 text-[13px] text-ink-600">{t.text}</p> : null}
            </div>
            <button type="button" onClick={() => dismissToast(t.id)} className="grid size-7 place-items-center rounded-full text-ink-400 hover:bg-ink-100" aria-label="Dismiss">
              <X className="size-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
