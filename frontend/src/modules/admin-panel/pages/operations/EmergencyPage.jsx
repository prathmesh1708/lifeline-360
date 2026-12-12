import { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { REALTIME } from '@/lib/realtime'
import { BellOff, Radio, RefreshCw, Siren } from 'lucide-react'
import { operationsApi } from '../../services/adminApi'
import { DataTable } from '../../components/common/DataTable'
import { Alert, Badge, Btn, Card, PageHeader, formatDateTime } from '../../components/common/ui'
import AmbulanceBookingDetail, { AmbStatus } from '../../components/bookings/AmbulanceBookingDetail'

const WAITING = ['searching', 'no_driver']

const elapsed = (seconds) => {
  if (seconds == null) return '—'
  const m = Math.floor(seconds / 60)
  return m ? `${m}m ${seconds % 60}s` : `${seconds}s`
}

/**
 * A short, repeating chime for a new SOS, built with the Web Audio API so the
 * panel needs no asset and no autoplay-blocked <audio> element. Browsers only
 * allow it after the operator has interacted with the page, which is why the
 * banner is the primary alert and the sound is the reinforcement.
 */
function useChime(muted) {
  const ctxRef = useRef(null)
  return useCallback(() => {
    if (muted) return
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return
      const ctx = (ctxRef.current ||= new Ctx())
      if (ctx.state === 'suspended') ctx.resume()
      ;[0, 0.28, 0.56].forEach((at) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(at ? 740 : 880, ctx.currentTime + at)
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + at)
        gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.22)
        osc.connect(gain).connect(ctx.destination)
        osc.start(ctx.currentTime + at)
        osc.stop(ctx.currentTime + at + 0.24)
      })
    } catch {
      /* sound is a nicety; the banner is the alert that matters */
    }
  }, [muted])
}

/**
 * Emergency (SOS) board.
 *
 * Everything raised by the User app's emergency button: no hospital was chosen,
 * no form was filled, and every free ambulance nearby was alerted at once. The
 * banner stays until an operator dismisses it — a toast that fades is no use at
 * 3am — and the list is oldest-first, because whoever has waited longest needs
 * help first.
 */
export function EmergencyPage() {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)
  const [drivers, setDrivers] = useState([])
  const [openId, setOpenId] = useState(null)
  const [banner, setBanner] = useState(null)
  const [muted, setMuted] = useState(false)
  const [, tick] = useState(0)
  const chime = useChime(muted)

  const load = useCallback(
    () =>
      Promise.all([operationsApi.emergency(), operationsApi.live()])
        .then(([sos, live]) => {
          setRows(sos.data)
          setDrivers(live.data.drivers)
          setError('')
        })
        .catch((e) => setError(e.message)),
    []
  )

  useEffect(() => {
    load()
    const refresh = setInterval(load, 20000)
    const clock = setInterval(() => tick((t) => t + 1), 1000) // the waiting timer has to move
    const socket = io({ path: '/api/socket.io', withCredentials: true, transports: ['websocket', 'polling'], autoConnect: REALTIME })
    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))
    socket.on('ops:sos', (b) => {
      setBanner({ kind: 'new', booking: b })
      chime()
      load()
    })
    socket.on('ops:sos-unanswered', (b) => {
      setBanner({ kind: 'unanswered', booking: b })
      chime()
      load()
    })
    socket.on('ops:booking', (b) => {
      if (b.emergency) load()
    })
    return () => {
      clearInterval(refresh)
      clearInterval(clock)
      socket.close()
    }
  }, [load, chime])

  const waiting = rows.filter((b) => WAITING.includes(b.status))
  const running = rows.filter((b) => !WAITING.includes(b.status) && !['completed', 'cancelled'].includes(b.status))
  const closed = rows.filter((b) => ['completed', 'cancelled'].includes(b.status))

  const columns = [
    {
      key: 'code',
      header: 'SOS',
      render: (b) => (
        <div>
          <p className="flex items-center gap-1.5 font-medium text-ink-900">
            <Siren size={14} className="text-danger" /> {b.code}
          </p>
          <p className="text-xs text-ink-500">{formatDateTime(b.createdAt)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Caller',
      render: (b) => (
        <div>
          <p>{b.customer?.name || b.patient?.name || '—'}</p>
          <a className="text-xs text-brand-600 tabular-nums" href={`tel:${b.customer?.phone || b.patient?.phone || ''}`}>
            {b.customer?.phone || b.patient?.phone || '—'}
          </a>
        </div>
      ),
    },
    {
      key: 'wait',
      header: 'Waiting',
      render: (b) =>
        b.waitingSeconds == null ? (
          '—'
        ) : (
          <span className={b.waitingSeconds > 120 ? 'font-semibold text-danger tabular-nums' : 'tabular-nums'}>{elapsed(b.waitingSeconds)}</span>
        ),
    },
    {
      key: 'pickup',
      header: 'Pickup',
      render: (b) => (
        <div className="max-w-xs">
          <p className="line-clamp-2">{b.pickup?.address || 'Locating…'}</p>
          {b.pickup?.location?.lat != null ? (
            <a
              className="text-xs text-brand-600"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://www.google.com/maps?q=${b.pickup.location.lat},${b.pickup.location.lng}`}
            >
              Open map
            </a>
          ) : (
            <span className="text-xs text-warning">No GPS — call the caller</span>
          )}
        </div>
      ),
    },
    {
      key: 'alerted',
      header: 'Alerted',
      render: (b) =>
        b.broadcast?.alerted ? (
          <div>
            <p className="tabular-nums">{b.broadcast.alerted} driver(s)</p>
            <p className="text-xs text-ink-500">{b.broadcast.live ? 'Alert live now' : `${b.broadcast.declined} declined`}</p>
          </div>
        ) : (
          <Badge tone="red">Nobody online</Badge>
        ),
    },
    { key: 'driver', header: 'Driver', render: (b) => (b.driverSnapshot?.name ? `${b.driverSnapshot.name} · ${b.driverSnapshot.plate || ''}` : '—') },
    { key: 'status', header: 'Status', render: (b) => <AmbStatus status={b.status} /> },
    {
      key: 'open',
      header: <span className="sr-only">Open</span>,
      className: 'text-right',
      render: (b) => (
        <Btn variant={WAITING.includes(b.status) ? 'primary' : 'secondary'} onClick={() => setOpenId(b.id)}>
          {WAITING.includes(b.status) ? 'Assign driver' : 'Open'}
        </Btn>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Emergency (SOS)"
        description="Every trip raised by the emergency button in the User app."
        actions={
          <div className="flex items-center gap-3">
            <span className={`flex items-center gap-1.5 text-sm ${connected ? 'text-success' : 'text-ink-400'}`}>
              <Radio size={15} /> {connected ? 'Live' : 'Reconnecting…'}
            </span>
            <Btn variant="secondary" icon={muted ? BellOff : Siren} onClick={() => setMuted((m) => !m)}>
              {muted ? 'Sound off' : 'Sound on'}
            </Btn>
            <Btn variant="secondary" icon={RefreshCw} onClick={load}>
              Refresh
            </Btn>
          </div>
        }
      />

      {/* Stays until dismissed: an operator who stepped away must still see it. */}
      {banner ? (
        <div className="mb-6 flex items-start gap-3 rounded-xl border-2 border-danger bg-danger/10 p-4">
          <Siren size={22} className="mt-0.5 shrink-0 animate-pulse text-danger" />
          <div className="flex-1">
            <p className="font-semibold text-danger">
              {banner.kind === 'new' ? 'New SOS — emergency button pressed' : 'SOS not answered — no driver accepted'}
            </p>
            <p className="mt-0.5 text-sm text-ink-700">
              {banner.booking?.code} · {banner.booking?.pickup?.address || 'Locating the caller…'}
            </p>
          </div>
          <div className="flex gap-2">
            {banner.booking?.id ? (
              <Btn onClick={() => { setOpenId(banner.booking.id); setBanner(null) }}>Open</Btn>
            ) : null}
            <Btn variant="secondary" onClick={() => setBanner(null)}>
              Dismiss
            </Btn>
          </div>
        </div>
      ) : null}

      <Alert>{error}</Alert>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          ['Waiting for an ambulance', waiting.length, waiting.length ? 'text-danger' : ''],
          ['On the way', running.length, ''],
          ['Free drivers', drivers.filter((d) => !d.busyWith).length, drivers.length === 0 ? 'text-danger' : ''],
        ].map(([label, value, tone]) => (
          <Card key={label} className="p-4">
            <p className="text-sm text-ink-500">{label}</p>
            <p className={`mt-1 font-display text-2xl font-bold tabular-nums ${tone || 'text-ink-900'}`}>{value}</p>
          </Card>
        ))}
      </div>

      <h2 className="mb-2 font-semibold text-ink-900">Needs an ambulance now</h2>
      <DataTable columns={columns} rows={waiting} empty="No SOS waiting. 🚑" />

      <h2 className="mt-8 mb-2 font-semibold text-ink-900">On the way</h2>
      <DataTable columns={columns} rows={running} empty="No SOS trips in progress." />

      <h2 className="mt-8 mb-2 font-semibold text-ink-900">Closed in the last 24 hours</h2>
      <DataTable columns={columns} rows={closed} empty="No SOS closed today." />

      {openId ? <AmbulanceBookingDetail id={openId} drivers={drivers} onClose={() => setOpenId(null)} onChanged={load} /> : null}
    </>
  )
}

export default EmergencyPage
