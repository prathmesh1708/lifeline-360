import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BadgeCheck, BedDouble, Bell, BellRing, CheckCheck, Megaphone } from 'lucide-react'
import { cn } from '@/lib/cn'
import { inboxApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { BASE } from '../layout/PanelLayout'
import { Alert, Button, Card, EmptyState, PageTitle, Spinner, timeAgo } from '../components/ui'

const ICON = { hospital: BedDouble, account: BadgeCheck, broadcast: Megaphone }

export default function NotificationsPage() {
  const { tick, setUnread, toast } = usePanel()
  const navigate = useNavigate()
  const [items, setItems] = useState(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

  const load = useCallback(() => {
    inboxApi
      .list()
      .then((r) => {
        setItems(r.data)
        setMore(r.data.length === 30)
        setUnread(r.meta?.unread || 0)
      })
      .catch((e) => setError(e.message))
  }, [setUnread])
  useEffect(load, [load, tick])

  const loadMore = async () => {
    const r = await inboxApi.list(items[items.length - 1]?.createdAt)
    setItems((list) => [...list, ...r.data])
    setMore(r.data.length === 30)
  }
  const readAll = async () => {
    await inboxApi.markRead()
    setItems((list) => list.map((n) => ({ ...n, read: true })))
    setUnread(0)
  }
  const open = async (n) => {
    if (!n.read) {
      inboxApi.markRead([n.id]).catch(() => {})
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)))
      setUnread((u) => Math.max(0, u - 1))
    }
    if (n.ref?.type === 'hospital' && n.ref.id) navigate(`${BASE}/requests/${n.ref.id}`)
  }
  const askPermission = async () => {
    const p = await Notification.requestPermission()
    setPerm(p)
    if (p === 'granted') toast({ tone: 'success', title: 'Desktop alerts on', text: 'You’ll get an alert for new requests even when this tab is in the background.' })
  }

  return (
    <>
      <PageTitle
        title="Notifications"
        description="New requests, cancellations and account updates."
        actions={
          items?.some((n) => !n.read) ? (
            <Button variant="outline" icon={CheckCheck} onClick={readAll}>
              Mark all read
            </Button>
          ) : null
        }
      />
      {perm === 'default' ? (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-brand-100 bg-brand-50/50 p-4">
          <BellRing className="size-5 text-brand-600" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-ink-700">Turn on desktop alerts so a critical request never waits while this tab is in the background.</p>
          <Button size="sm" variant="dark" onClick={askPermission}>
            Turn on alerts
          </Button>
        </Card>
      ) : null}
      {error ? <Alert className="mb-4">{error}</Alert> : null}
      <Card>
        {!items ? (
          <Spinner />
        ) : items.length ? (
          <ul className="divide-y divide-ink-100">
            {items.map((n) => {
              const Icon = ICON[n.service] || Bell
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n)} className={cn('flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-ink-50 sm:px-5', !n.read && 'bg-emergency-50/40')}>
                    <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', n.service === 'hospital' ? 'bg-brand-50 text-brand-600' : 'bg-ink-100 text-ink-600')}>
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={cn('text-sm', n.read ? 'font-semibold text-ink-800' : 'font-bold text-ink-900')}>{n.title}</span>
                        <span className="shrink-0 text-xs text-ink-400">{timeAgo(n.createdAt)}</span>
                      </span>
                      <span className="mt-0.5 block text-sm text-ink-600">{n.body}</span>
                    </span>
                    {!n.read ? <span className="mt-2 size-2 shrink-0 rounded-full bg-emergency-600" aria-label="Unread" /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState icon={Bell} title="No notifications yet" text="When a patient asks your hospital for admission, it shows up here and in the top bar." />
        )}
        {more ? (
          <div className="border-t border-ink-100 p-3 text-center">
            <Button variant="ghost" onClick={loadMore}>
              Load older
            </Button>
          </div>
        ) : null}
      </Card>
    </>
  )
}
