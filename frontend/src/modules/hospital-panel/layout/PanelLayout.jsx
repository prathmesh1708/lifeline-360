import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { BedDouble, Bell, Building2, History, LayoutDashboard, LifeBuoy, LogOut, Menu, Inbox, UserRound, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { usePanel } from '../context/PanelContext'
import { hospitalApi } from '../api'
import { Toggle } from '../components/ui'
import Toasts from '../components/Toasts'

export const BASE = '/hospital'

const NAV = [
  { to: '', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: 'requests', label: 'Requests', icon: Inbox, badge: 'pending' },
  { to: 'beds', label: 'Beds', icon: BedDouble },
  { to: 'history', label: 'History', icon: History },
  { to: 'notifications', label: 'Notifications', icon: Bell, badge: 'unread' },
  { to: 'profile', label: 'Hospital profile', icon: UserRound },
  { to: 'support', label: 'Help & support', icon: LifeBuoy },
]
const MOBILE_NAV = [
  { to: '', label: 'Home', icon: LayoutDashboard, end: true },
  { to: 'requests', label: 'Requests', icon: Inbox, badge: 'pending' },
  { to: 'beds', label: 'Beds', icon: BedDouble },
  { to: 'notifications', label: 'Alerts', icon: Bell, badge: 'unread' },
  { to: 'profile', label: 'Profile', icon: UserRound },
]

export function Logo({ light = false }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-brand-600 text-white shadow-sm shadow-brand-600/30">
        <Building2 className="size-5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className={cn('block font-display text-[15px] font-extrabold', light ? 'text-white' : 'text-ink-900')}>Lifeline 360</span>
        <span className={cn('block text-[11px] font-semibold tracking-wide uppercase', light ? 'text-brand-200' : 'text-brand-600')}>Hospital panel</span>
      </span>
    </span>
  )
}

/** Pending count for the nav badge, kept fresh by the live tick. */
function usePendingCount() {
  const { tick } = usePanel()
  const [pending, setPending] = useState(0)
  useEffect(() => {
    hospitalApi
      .requests({ status: 'pending', limit: 1 })
      .then((r) => setPending(r.meta?.pending || 0))
      .catch(() => {})
  }, [tick])
  return pending
}

/** The "taking requests" switch, in the header so it's always one tap away. */
function AcceptingSwitch({ compact = false }) {
  const { tick, toast } = usePanel()
  const [accepting, setAccepting] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    hospitalApi
      .beds()
      .then((b) => setAccepting(b.accepting))
      .catch(() => {})
  }, [tick])
  if (accepting === null) return null
  const change = async (next) => {
    setBusy(true)
    try {
      const b = await hospitalApi.setAccepting(next)
      setAccepting(b.accepting)
      toast({ title: b.accepting ? 'You’re taking requests' : 'Requests paused', text: b.accepting ? 'Patients can send you new admission requests.' : 'Patients still see you, but can’t send new requests.', tone: b.accepting ? 'success' : 'warning' })
    } catch (e) {
      toast({ title: 'Couldn’t change availability', text: e.message, tone: 'danger' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={cn('flex items-center gap-2.5 rounded-full border px-3 py-1.5', accepting ? 'border-success/30 bg-success-soft' : 'border-ink-200 bg-ink-50')}>
      <span className={cn('size-2 rounded-full', accepting ? 'animate-pulse bg-success' : 'bg-ink-400')} aria-hidden />
      <span className={cn('text-xs font-bold whitespace-nowrap', accepting ? 'text-success' : 'text-ink-600')}>{accepting ? (compact ? 'Open' : 'Taking requests') : compact ? 'Paused' : 'Requests paused'}</span>
      <Toggle checked={accepting} onChange={change} disabled={busy} label="Taking new admission requests" />
    </div>
  )
}

export default function PanelLayout() {
  const { reg, unread, signOut } = usePanel()
  const pending = usePendingCount()
  const counts = { pending, unread }
  const [drawer, setDrawer] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setDrawer(false), [pathname])
  const name = reg?.partner?.displayName || 'Your hospital'
  const place = [reg?.partner?.area, reg?.partner?.city].filter(Boolean).join(', ')

  const navList = (
    <nav className="flex flex-col gap-0.5" aria-label="Hospital panel">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to ? `${BASE}/${item.to}` : BASE}
          end={item.end}
          className={({ isActive }) => cn('group flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition', isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900')}
        >
          <item.icon className="size-[18px]" aria-hidden />
          <span className="flex-1">{item.label}</span>
          {item.badge && counts[item.badge] ? <span className="rounded-full bg-brand-600 px-1.5 text-[11px] leading-5 font-bold text-white tabular-nums">{counts[item.badge]}</span> : null}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="min-h-dvh bg-ink-50/70 font-sans text-ink-900">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-ink-100 bg-white lg:flex">
        <div className="px-5 pt-5 pb-4">
          <Link to={BASE}>
            <Logo />
          </Link>
        </div>
        <div className="mx-3 mb-4 rounded-2xl bg-gradient-to-br from-ink-900 to-ink-800 p-4 text-white">
          <p className="text-[11px] font-semibold tracking-wide text-brand-200 uppercase">Signed in as</p>
          <p className="mt-1 truncate font-display font-bold">{name}</p>
          {place ? <p className="truncate text-xs text-ink-300">{place}</p> : null}
        </div>
        <div className="flex-1 overflow-y-auto px-3">{navList}</div>
        <div className="border-t border-ink-100 p-3">
          <button type="button" onClick={signOut} className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink-600 hover:bg-ink-50">
            <LogOut className="size-[18px]" aria-hidden /> Sign out
          </button>
        </div>
      </aside>

      {/* Top bar (all sizes; holds the availability switch) */}
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-white/90 backdrop-blur lg:ml-64">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <button type="button" onClick={() => setDrawer(true)} className="grid size-10 place-items-center rounded-xl text-ink-700 hover:bg-ink-100 lg:hidden" aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1 lg:hidden">
            <p className="truncate font-display text-[15px] font-extrabold">{name}</p>
            {place ? <p className="truncate text-xs text-ink-500">{place}</p> : null}
          </div>
          <div className="hidden flex-1 lg:block" />
          <div className="hidden sm:block">
            <AcceptingSwitch />
          </div>
          <div className="sm:hidden">
            <AcceptingSwitch compact />
          </div>
          <Link to={`${BASE}/notifications`} className="relative hidden size-10 place-items-center rounded-xl text-ink-700 hover:bg-ink-100 sm:grid" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Bell className="size-5" />
            {unread ? <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-brand-600 ring-2 ring-white" /> : null}
          </Link>
        </div>
      </header>

      {/* Mobile drawer */}
      {drawer ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-ink-950/50" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4">
              <Logo />
              <button type="button" onClick={() => setDrawer(false)} className="grid size-9 place-items-center rounded-full hover:bg-ink-100" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3">{navList}</div>
            <div className="border-t border-ink-100 p-3">
              <button type="button" onClick={signOut} className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink-600 hover:bg-ink-50">
                <LogOut className="size-[18px]" aria-hidden /> Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <main className="px-4 pt-5 pb-28 sm:px-6 lg:ml-64 lg:px-8 lg:pt-7 lg:pb-12">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Quick navigation">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_NAV.map((item) => (
            <NavLink key={item.to} to={item.to ? `${BASE}/${item.to}` : BASE} end={item.end} className={({ isActive }) => cn('relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold', isActive ? 'text-brand-700' : 'text-ink-500')}>
              {({ isActive }) => (
                <>
                  {isActive ? <span className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-600" aria-hidden /> : null}
                  <span className="relative">
                    <item.icon className="size-[22px]" aria-hidden />
                    {item.badge && counts[item.badge] ? <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-brand-600 px-1 text-center text-[10px] leading-4 font-bold text-white tabular-nums">{counts[item.badge]}</span> : null}
                  </span>
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <Toasts />
    </div>
  )
}
