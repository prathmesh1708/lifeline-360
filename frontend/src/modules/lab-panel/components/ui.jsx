import { useEffect } from 'react'
import { Loader2, X } from 'lucide-react'
import { cn } from '@/lib/cn'

/** Laboratory panel building blocks. Colour roles come from src/index.css (aqua = the lab's accent). */

/** Booking status as the lab sees it (LabBooking.status). */
export const BOOKING_STATUS = {
  booked: { label: 'New · assign collector', short: 'New', tone: 'amber', step: 0 },
  agent_assigned: { label: 'Collector assigned', short: 'To collect', tone: 'blue', step: 1 },
  sample_collected: { label: 'Sample collected', short: 'Collected', tone: 'aqua', step: 2 },
  processing: { label: 'Processing in lab', short: 'Processing', tone: 'aqua', step: 3 },
  report_ready: { label: 'Report delivered', short: 'Completed', tone: 'green', step: 4 },
  cancelled: { label: 'Cancelled', short: 'Cancelled', tone: 'gray', step: -1 },
}
export const STEPS = ['Booked', 'Collector', 'Collected', 'Processing', 'Report']

export const rupees = (n) => `${Number(n) < 0 ? '−' : ''}₹${Math.abs(Number(n || 0)).toLocaleString('en-IN')}`
export const formatDay = (iso) => (iso ? new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00`)) : '—')
export const todayIso = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const TONES = {
  gray: 'bg-ink-100 text-ink-700',
  red: 'bg-emergency-50 text-emergency-700 ring-1 ring-emergency-200',
  amber: 'bg-warning-soft text-warning',
  green: 'bg-success-soft text-success',
  blue: 'bg-brand-50 text-brand-700',
  aqua: 'bg-aqua-50 text-aqua-700 ring-1 ring-aqua-100',
}

export function Badge({ tone = 'gray', className, children }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', TONES[tone], className)}>{children}</span>
}

export const StatusBadge = ({ status, short = false }) => <Badge tone={BOOKING_STATUS[status]?.tone}>{(short ? BOOKING_STATUS[status]?.short : BOOKING_STATUS[status]?.label) ?? status}</Badge>

export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, className, children, disabled, ...rest }) {
  const v = {
    primary: 'bg-aqua-600 text-white hover:bg-aqua-700 shadow-sm shadow-aqua-600/20',
    dark: 'bg-ink-900 text-white hover:bg-ink-800',
    outline: 'border border-ink-200 bg-white text-ink-800 hover:bg-ink-50',
    ghost: 'text-ink-700 hover:bg-ink-100',
    success: 'bg-success text-white hover:brightness-95',
    danger: 'border border-emergency-200 bg-white text-emergency-700 hover:bg-emergency-50',
  }[variant]
  const s = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-5 text-base gap-2' }[size]
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn('inline-flex items-center justify-center rounded-xl font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50', v, s, className)}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon ? <Icon className="size-4" aria-hidden /> : null}
      {children}
    </button>
  )
}

export function Card({ className, children, ...rest }) {
  return (
    <section className={cn('rounded-2xl border border-ink-100 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]', className)} {...rest}>
      {children}
    </section>
  )
}

export function CardHeader({ title, description, action, className }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 border-b border-ink-100 px-4 py-3.5 sm:px-5', className)}>
      <div className="min-w-0">
        <h2 className="font-display text-[15px] font-bold text-ink-900">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-ink-500">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function Field({ label, error, hint, as = 'input', className, children, required, ...rest }) {
  const Tag = as
  const id = rest.id || rest.name
  return (
    <label className={cn('block', className)} htmlFor={id}>
      {label ? (
        <span className="mb-1.5 block text-sm font-semibold text-ink-800">
          {label}
          {required ? <span className="text-emergency-600"> *</span> : null}
        </span>
      ) : null}
      <Tag
        id={id}
        aria-invalid={Boolean(error) || undefined}
        className={cn(
          'block w-full rounded-xl border bg-white px-3.5 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:ring-3 focus:ring-brand-100 focus:outline-none disabled:bg-ink-50',
          as === 'textarea' ? 'py-2.5' : 'h-11',
          error ? 'border-emergency-400' : 'border-ink-200'
        )}
        {...rest}
      >
        {children}
      </Tag>
      {error ? <span className="mt-1 block text-xs font-medium text-emergency-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-500">{hint}</span> : null}
    </label>
  )
}

export function Toggle({ checked, onChange, disabled, label, size = 'md' }) {
  const track = size === 'lg' ? 'h-7 w-12' : 'h-6 w-11'
  const knob = size === 'lg' ? 'size-6 data-[on=true]:translate-x-5' : 'size-5 data-[on=true]:translate-x-5'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative inline-flex shrink-0 items-center rounded-full p-0.5 transition disabled:opacity-50', track, checked ? 'bg-success' : 'bg-ink-300')}
    >
      <span data-on={checked} className={cn('rounded-full bg-white shadow transition', knob)} />
    </button>
  )
}

export function Spinner({ className }) {
  return (
    <div className={cn('grid place-items-center py-16', className)} role="status">
      <Loader2 className="size-6 animate-spin text-aqua-600" aria-hidden />
      <span className="sr-only">Loading</span>
    </div>
  )
}

export function Alert({ tone = 'danger', children, className }) {
  const t = { danger: 'bg-emergency-50 text-emergency-800 border-emergency-200', success: 'bg-success-soft text-success border-success/20', info: 'bg-brand-50 text-brand-800 border-brand-100', warning: 'bg-warning-soft text-warning border-warning/20' }[tone]
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-xl border px-3.5 py-2.5 text-sm font-medium', t, className)}>
      {children}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {Icon ? (
        <span className="grid size-12 place-items-center rounded-2xl bg-ink-50 text-ink-400">
          <Icon className="size-6" aria-hidden />
        </span>
      ) : null}
      <p className="mt-3 font-display font-bold text-ink-900">{title}</p>
      {text ? <p className="mt-1 max-w-sm text-sm text-ink-500">{text}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

/** Centered dialog on desktop, bottom sheet on phones. */
export function Sheet({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
          <h2 className="font-display text-lg font-bold text-ink-900">{title}</h2>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-ink-500 hover:bg-ink-100" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex gap-2 border-t border-ink-100 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
      </div>
    </div>
  )
}

export function PageTitle({ title, description, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900 sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}

export function Segmented({ value, onChange, options, className }) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto rounded-xl bg-ink-100/70 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap transition', value === o.key ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800')}
        >
          {o.label}
          {o.count ? <span className={cn('rounded-full px-1.5 text-[11px] tabular-nums', value === o.key ? 'bg-aqua-600 text-white' : 'bg-ink-200 text-ink-700')}>{o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export function timeAgo(iso) {
  if (!iso) return ''
  const s = (new Date(iso).getTime() - Date.now()) / 1000
  const a = Math.abs(s)
  if (a < 60) return 'just now'
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  return rtf.format(Math.round(s / 86400), 'day')
}
export const formatDateTime = (iso) => (iso ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—')
export const phoneLink = (p = '') => `tel:${p.startsWith('+') ? p : `+91${p.replace(/\D/g, '').slice(-10)}`}`
export const prettyPhone = (p = '') => {
  const d = p.replace(/\D/g, '').slice(-10)
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : p
}
