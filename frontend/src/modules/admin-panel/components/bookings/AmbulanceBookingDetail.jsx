import { useEffect, useState } from 'react'
import { useAdminAuth } from '../../context/AuthContext'
import { operationsApi } from '../../services/adminApi'
import { Alert, Badge, Btn, Field, Modal, Spinner, formatDateTime } from '../common/ui'
import CallHistory from './CallHistory'

export const AMB_STATUS = {
  searching: ['Finding driver', 'amber'],
  accepted: ['Driver on the way', 'blue'],
  arrived: ['At pickup', 'blue'],
  on_board: ['To hospital', 'blue'],
  reached: ['At hospital', 'blue'],
  completed: ['Completed', 'green'],
  cancelled: ['Cancelled', 'gray'],
  no_driver: ['No driver found', 'red'],
}
export const AmbStatus = ({ status }) => <Badge tone={AMB_STATUS[status]?.[1]}>{AMB_STATUS[status]?.[0] ?? status}</Badge>
export const rupees = (n) => (n == null ? '—' : `₹${Number(n).toLocaleString('en-IN')}`)
const OFFER_RESPONSE = { accepted: 'Accepted', declined: 'Declined', timeout: 'Didn’t answer', withdrawn: 'Withdrawn' }

/** One ambulance booking: people, places, fare, every offer and the timeline. Assign / cancel when allowed. */
export default function AmbulanceBookingDetail({ id, drivers = [], onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [b, setB] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [driverId, setDriverId] = useState('')
  const [reason, setReason] = useState('')
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    operationsApi.get(id).then((r) => setB(r.data)).catch((e) => setError(e.message))
  }, [id])

  const run = async (fn) => {
    setBusy(true)
    setError('')
    try {
      const r = await fn()
      setB((prev) => ({ ...prev, ...r.data }))
      setCancelling(false)
      onChanged?.()
    } catch (e) {
      setError(e.fieldErrors?.reason || e.message)
    } finally {
      setBusy(false)
    }
  }

  const active = b && ['searching', 'accepted', 'arrived', 'on_board', 'reached', 'no_driver'].includes(b.status)
  const assignable = b && ['searching', 'no_driver'].includes(b.status)
  const free = drivers.filter((d) => !d.busyWith)

  return (
    <Modal open onClose={onClose} size="lg" title={b ? `${b.code} · ${b.ambulanceTypeName}` : 'Booking'}>
      {!b ? (
        error ? <Alert>{error}</Alert> : <Spinner />
      ) : (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <AmbStatus status={b.status} />
            <span className="text-ink-500">Booked {formatDateTime(b.createdAt)}{b.source === 'admin' ? ' by admin' : ''}</span>
          </div>
          <Alert>{error}</Alert>
          {b.cancelReason ? <Alert>{`Cancelled by ${b.cancelledBy}: ${b.cancelReason}`}</Alert> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Customer & patient</h3>
              <p className="font-medium text-ink-900">{b.customer?.name || 'Customer'} · <a className="text-brand-600" href={`tel:${b.customer?.phone}`}>{b.customer?.phone}</a></p>
              <p className="text-ink-700">{[b.patient?.name, b.patient?.age && `${b.patient.age} yrs`, b.patient?.gender].filter(Boolean).join(', ') || '—'}</p>
              {b.patient?.condition ? <p className="text-ink-700">Condition: {b.patient.condition}</p> : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Driver</h3>
              {b.driverSnapshot?.name ? (
                <p className="text-ink-900">{b.driverSnapshot.name} · {b.driverSnapshot.plate} · <a className="text-brand-600" href={`tel:${b.driverSnapshot.phone}`}>{b.driverSnapshot.phone}</a></p>
              ) : (
                <p className="text-ink-500">Not assigned</p>
              )}
              {b.driverLocation?.lat != null ? <p className="text-ink-500">Last seen {formatDateTime(b.driverLocation.at)}</p> : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Pickup</h3>
              <p className="text-ink-900">{b.pickup?.address}</p>
              {b.pickup?.landmark ? <p className="text-ink-500">Near {b.pickup.landmark}</p> : null}
              {b.pickup?.location?.lat == null ? <p className="text-warning">No GPS position — nearest-driver matching not possible.</p> : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Hospital · fare</h3>
              <p className="text-ink-900">{b.hospital?.name || '—'}</p>
              <p className="text-ink-700">{b.distanceKm != null ? `${b.distanceKm} km · ` : ''}Estimate {rupees(b.fare?.estimate)} ({rupees(b.fare?.min)}–{rupees(b.fare?.max)}){b.fare?.final != null ? ` · Final ${rupees(b.fare.final)}` : ''}</p>
            </section>
          </div>

          {can('operations.dispatch') && assignable ? (
            <div className="flex flex-wrap items-end gap-2 rounded-lg bg-brand-50 p-3">
              <Field className="min-w-64 flex-1" label="Assign an online driver" as="select" value={driverId} onChange={(e) => setDriverId(e.target.value)} hint={free.length ? `${free.length} free driver(s) online` : 'No free drivers online right now'}>
                <option value="">Choose…</option>
                {free.map((d) => (
                  <option key={d.user} value={d.user}>
                    {d.name} · {d.plate} · {String(d.ambulanceType || '').toUpperCase()}{d.ambulanceType !== b.ambulanceType ? ' (different type)' : ''}
                  </option>
                ))}
              </Field>
              <Btn loading={busy} disabled={!driverId} onClick={() => run(() => operationsApi.assign(b.id, driverId))}>Assign</Btn>
            </div>
          ) : null}

          {can('operations.dispatch') && active ? (
            cancelling ? (
              <div className="flex items-end gap-2 rounded-lg bg-danger-soft p-3">
                <Field className="flex-1" label="Why cancel? (shown to the customer and driver)" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                <Btn variant="ghost" className="h-10" onClick={() => setCancelling(false)}>Keep</Btn>
                <Btn variant="danger" className="h-10" loading={busy} disabled={reason.trim().length < 3} onClick={() => run(() => operationsApi.cancel(b.id, reason.trim()))}>Cancel booking</Btn>
              </div>
            ) : (
              <Btn variant="secondary" onClick={() => setCancelling(true)}>Cancel booking</Btn>
            )
          ) : null}

          <section>
            <h3 className="mb-2 font-semibold text-ink-900">Drivers asked ({b.offers?.length || 0})</h3>
            {b.offers?.length ? (
              <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
                {b.offers.map((o, i) => (
                  <li key={i} className="flex justify-between gap-3 px-3 py-2">
                    <span>{o.driver?.name || 'Driver'}{o.distanceKm != null ? ` · ${o.distanceKm} km away` : ''}</span>
                    <span className="text-ink-500">{OFFER_RESPONSE[o.response] || 'Waiting…'}{o.reason ? ` — ${o.reason}` : ''} · {formatDateTime(o.offeredAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-500">Nobody yet.</p>
            )}
          </section>

          <CallHistory bookingIds={[id]} />

          <section>
            <h3 className="mb-2 font-semibold text-ink-900">Timeline</h3>
            <ol className="space-y-1">
              {b.timeline?.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-40 shrink-0 text-ink-500">{formatDateTime(t.at)}</span>
                  <span className="text-ink-900">{AMB_STATUS[t.status]?.[0] ?? t.status}{t.by ? ` · by ${t.by}` : ''}{t.note ? ` — ${t.note}` : ''}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Modal>
  )
}
