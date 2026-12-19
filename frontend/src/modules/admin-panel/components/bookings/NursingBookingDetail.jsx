import { useEffect, useState } from 'react'
import { useAdminAuth } from '../../context/AuthContext'
import { nursingBookingsApi } from '../../services/adminApi'
import { Alert, Badge, Btn, Field, Modal, Spinner, formatDateTime } from '../common/ui'
import CallHistory from './CallHistory'
import { rupees } from './AmbulanceBookingDetail'

export const NUR_STATUS = {
  searching: ['Finding caretaker', 'amber'],
  requested: ['Waiting for caretaker', 'amber'],
  accepted: ['Confirmed', 'blue'],
  on_the_way: ['On the way', 'blue'],
  in_progress: ['Shift in progress', 'blue'],
  completed: ['Completed', 'green'],
  cancelled: ['Cancelled', 'gray'],
  no_caretaker: ['No caretaker found', 'red'],
}
export const NurStatus = ({ status }) => <Badge tone={NUR_STATUS[status]?.[1]}>{NUR_STATUS[status]?.[0] ?? status}</Badge>
const ACTIVE = ['searching', 'requested', 'accepted', 'on_the_way', 'in_progress', 'no_caretaker']
const OFFER_RESPONSE = { accepted: 'Accepted', declined: 'Declined', timeout: 'Didn’t answer', withdrawn: 'Withdrawn' }
const Stars = ({ n }) => <span className="text-amber-500" aria-label={`${n} of 5 stars`}>{'★'.repeat(n)}<span className="text-ink-200">{'★'.repeat(5 - n)}</span></span>

/** One nursing booking: patient, schedule, caretaker, check-in, tasks, money, review (hide/show) and timeline. */
export default function NursingBookingDetail({ id, onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [b, setB] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [hideReason, setHideReason] = useState('')

  const load = () => nursingBookingsApi.get(id).then((r) => setB(r.data)).catch((e) => setError(e.message))
  useEffect(() => {
    load()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      setCancelling(false)
      await load()
      onChanged?.()
    } catch (e) {
      setError(e.fieldErrors?.reason || e.message)
    } finally {
      setBusy(false)
    }
  }

  const bid = b?._id || b?.id
  return (
    <Modal open onClose={onClose} size="lg" title={b ? `${b.code} · ${b.service?.name}` : 'Booking'}>
      {!b ? (
        error ? <Alert>{error}</Alert> : <Spinner />
      ) : (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <NurStatus status={b.status} />
            <span className="text-ink-500">Booked {formatDateTime(b.createdAt)} · {b.paymentMethod === 'cash' ? 'Cash to caretaker' : 'Pay online after the shift'}</span>
            {b.payment?.status ? <Badge tone={b.payment.status === 'paid' ? 'green' : 'amber'}>{b.payment.status === 'paid' ? `Paid (${b.payment.method})` : 'Payment due'}</Badge> : null}
          </div>
          <Alert>{error}</Alert>
          {b.cancelReason ? <Alert>{`Cancelled by ${b.cancelledBy || 'someone'}: ${b.cancelReason}`}</Alert> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Customer & patient</h3>
              <p className="font-medium text-ink-900">{b.customer?.name || 'Customer'} · <a className="text-brand-600" href={`tel:${b.customer?.phone}`}>{b.customer?.phone}</a></p>
              <p className="text-ink-700">{[b.patient?.name, b.patient?.age != null && `${b.patient.age} yrs`, b.patient?.gender, b.patient?.relation].filter(Boolean).join(', ')}</p>
              {b.patient?.condition ? <p className="text-ink-700">Condition: {b.patient.condition}</p> : null}
              {b.careNotes?.length ? <p className="text-ink-500">Notes: {b.careNotes.join(' · ')}</p> : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Caretaker</h3>
              {b.caretakerSnapshot?.name ? (
                <p className="text-ink-900">{b.caretakerSnapshot.name}{b.caretakerSnapshot.title ? ` · ${b.caretakerSnapshot.title}` : ''} · <a className="text-brand-600" href={`tel:${b.caretakerSnapshot.phone}`}>{b.caretakerSnapshot.phone}</a></p>
              ) : (
                <p className="text-ink-500">Not assigned</p>
              )}
              {b.checkIn?.at ? (
                <p className={b.checkIn.distanceM == null ? 'text-warning' : 'text-ink-500'}>
                  Checked in {formatDateTime(b.checkIn.at)} · {b.checkIn.distanceM == null ? 'location not verified' : `${b.checkIn.distanceM} m from the address`}
                </p>
              ) : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">When · where</h3>
              <p className="text-ink-900">{b.package?.label} · {formatDateTime(b.startAt)} → {formatDateTime(b.endAt)}</p>
              <p className="text-ink-700">{[b.address?.line, b.address?.area, b.address?.city, b.address?.pincode].filter(Boolean).join(', ')}</p>
              {b.address?.location?.lat == null ? <p className="text-warning">No GPS — matched by city; check-in can’t be verified.</p> : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Money</h3>
              <p className="text-ink-900">Customer pays {rupees(b.amount)}</p>
              <p className="text-ink-700">{b.commission != null ? `Commission ${rupees(b.commission)} (${b.commissionPercent}%) · caretaker ${rupees(b.caretakerShare)}` : 'Split set when a caretaker accepts'}</p>
            </section>
          </div>

          {b.tasks?.length && ['in_progress', 'completed'].includes(b.status) ? (
            <section>
              <h3 className="mb-2 font-semibold text-ink-900">Care tasks ({b.tasks.filter((t) => t.done).length}/{b.tasks.length})</h3>
              <ul className="grid gap-1 sm:grid-cols-2">
                {b.tasks.map((t) => (
                  <li key={t.id} className={t.done ? 'text-ink-900' : 'text-ink-400'}>{t.done ? '✓' : '○'} {t.label}{t.doneAt ? ` · ${formatDateTime(t.doneAt)}` : ''}</li>
                ))}
              </ul>
              {b.shiftNotes ? <p className="mt-2 rounded-lg bg-ink-50 p-2 text-ink-700">Caretaker’s notes: {b.shiftNotes}</p> : null}
            </section>
          ) : null}

          {b.rating?.stars ? (
            <section className="rounded-lg border border-ink-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-ink-900">Review <Stars n={b.rating.stars} /></h3>
                {b.rating.hidden ? <Badge tone="gray">Hidden{b.rating.hiddenReason ? ` — ${b.rating.hiddenReason}` : ''}</Badge> : <Badge tone="green">Visible</Badge>}
              </div>
              <p className="mt-1 text-ink-700">{b.rating.text || 'No comment.'}</p>
              {can('bookings.write') ? (
                b.rating.hidden ? (
                  <Btn className="mt-2" variant="secondary" loading={busy} onClick={() => run(() => nursingBookingsApi.moderate(bid, { hidden: false }))}>Show review again</Btn>
                ) : (
                  <div className="mt-2 flex items-end gap-2">
                    <Field className="flex-1" label="Reason for hiding (staff only)" value={hideReason} onChange={(e) => setHideReason(e.target.value)} />
                    <Btn variant="secondary" className="h-10" loading={busy} onClick={() => run(() => nursingBookingsApi.moderate(bid, { hidden: true, reason: hideReason.trim() }))}>Hide review</Btn>
                  </div>
                )
              ) : null}
            </section>
          ) : null}

          {can('bookings.write') && ACTIVE.includes(b.status) ? (
            <div className="flex flex-wrap gap-2">
              {b.status === 'no_caretaker' ? <Btn loading={busy} onClick={() => run(() => nursingBookingsApi.retry(bid))}>Try caretakers again</Btn> : null}
              {cancelling ? (
                <div className="flex w-full items-end gap-2 rounded-lg bg-danger-soft p-3">
                  <Field className="flex-1" label="Why cancel? (shown to the customer and caretaker)" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                  <Btn variant="ghost" className="h-10" onClick={() => setCancelling(false)}>Keep</Btn>
                  <Btn variant="danger" className="h-10" loading={busy} disabled={reason.trim().length < 3} onClick={() => run(() => nursingBookingsApi.cancel(bid, reason.trim()))}>Cancel booking</Btn>
                </div>
              ) : (
                <Btn variant="secondary" onClick={() => setCancelling(true)}>Cancel booking</Btn>
              )}
            </div>
          ) : null}

          <section>
            <h3 className="mb-2 font-semibold text-ink-900">Caretakers asked ({b.offers?.length || 0})</h3>
            {b.offers?.length ? (
              <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
                {b.offers.map((x, i) => (
                  <li key={i} className="flex justify-between gap-3 px-3 py-2">
                    <span>{x.caretaker?.name || 'Caretaker'}{x.distanceKm != null ? ` · ${x.distanceKm} km` : ''}{String(x.caretaker?._id) === String(b.preferredCaretaker) ? ' · customer’s choice' : ''}</span>
                    <span className="text-ink-500">{OFFER_RESPONSE[x.response] || 'Waiting…'}{x.reason ? ` — ${x.reason}` : ''} · {formatDateTime(x.offeredAt)}</span>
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
              {b.timeline?.map((x, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-40 shrink-0 text-ink-500">{formatDateTime(x.at)}</span>
                  <span className="text-ink-900">{NUR_STATUS[x.status]?.[0] ?? x.status}{x.by ? ` · by ${x.by}` : ''}{x.note ? ` — ${x.note}` : ''}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Modal>
  )
}
