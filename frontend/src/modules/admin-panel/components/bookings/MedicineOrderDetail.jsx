import { useEffect, useState } from 'react'
import { useAdminAuth } from '../../context/AuthContext'
import { medicineOrdersApi, partnersApi } from '../../services/adminApi'
import { Alert, Badge, Btn, Field, Modal, Spinner, formatDateTime } from '../common/ui'
import CallHistory from './CallHistory'
import { rupees } from './AmbulanceBookingDetail'

export const MED_STATUS = {
  searching: ['Finding pharmacy', 'amber'],
  new: ['Waiting for pharmacy', 'amber'],
  quote_sent: ['Waiting for customer', 'amber'],
  packing: ['Packing', 'blue'],
  ready: ['Packed · going out', 'blue'],
  picked_up: ['With the rider', 'blue'],
  delivered: ['Delivered', 'green'],
  cancelled: ['Cancelled', 'gray'],
  no_vendor: ['No pharmacy found', 'red'],
}
export const MedStatus = ({ status }) => <Badge tone={MED_STATUS[status]?.[1]}>{MED_STATUS[status]?.[0] ?? status}</Badge>
const ACTIVE = ['searching', 'new', 'quote_sent', 'packing', 'ready', 'picked_up', 'no_vendor']
/** The Lifeline rider's delivery (models/bookings/MedicineDelivery.js). */
const DELIVERY_STATUS = {
  searching: ['Looking for a rider', 'amber'],
  offered: ['Offered to a rider', 'amber'],
  assigned: ['Rider going to the pharmacy', 'blue'],
  picked_up: ['Rider has the order', 'blue'],
  delivered: ['Delivered by the rider', 'green'],
  no_rider: ['No rider available', 'red'],
  cancelled: ['Called off', 'gray'],
}
const RIDER_RESPONSE = { accepted: 'Accepted', declined: 'Declined', timeout: 'Didn’t answer', withdrawn: 'Went offline' }

/** Who carried the order: the rider, the times, and every rider asked. */
function DeliverySection({ order: o }) {
  const d = o.delivery
  if (!d || typeof d !== 'object') {
    return (
      <section>
        <h3 className="mb-2 font-semibold text-ink-900">Delivery</h3>
        <p className="text-ink-500">{o.status === 'delivered' ? 'Delivered by the pharmacy’s own staff.' : 'A rider is looked for once the pharmacy marks the order packed.'}</p>
      </section>
    )
  }
  const [label, tone] = DELIVERY_STATUS[d.status] || [d.status, 'gray']
  const pharmacyDelivered = o.status === 'delivered' && d.status !== 'delivered'
  const times = [
    ['Riders asked from', d.times?.offeredAt],
    ['Rider accepted', d.times?.assignedAt],
    ['Picked up', d.times?.pickedUpAt],
    ['Delivered', d.times?.deliveredAt],
    ['No rider found', d.times?.noRiderAt],
  ].filter(([, at]) => at)
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 font-semibold text-ink-900">
        Delivery <span className="font-normal text-ink-500">{d.code}</span> <Badge tone={tone}>{label}</Badge>
      </h3>
      {d.riderSnapshot?.name ? (
        <p className="mb-2 text-ink-900">
          {d.riderSnapshot.name}
          {d.riderSnapshot.vehicle || d.riderSnapshot.plate ? <span className="text-ink-500"> · {[d.riderSnapshot.vehicle, d.riderSnapshot.plate].filter(Boolean).join(' · ')}</span> : null}
        </p>
      ) : null}
      {pharmacyDelivered && d.times?.noRiderAt ? <p className="mb-2 text-ink-700">No rider was available — the pharmacy delivered it.</p> : null}
      {times.length ? (
        <ul className="mb-3 space-y-1">
          {times.map(([what, at]) => (
            <li key={what} className="flex gap-3">
              <span className="w-40 shrink-0 text-ink-500">{what}</span>
              <span className="text-ink-900">{formatDateTime(at)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Riders asked ({d.offers?.length || 0})</p>
      {d.offers?.length ? (
        <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
          {d.offers.map((x, i) => (
            <li key={i} className="flex justify-between gap-3 px-3 py-2">
              <span>{x.rider?.name || 'Rider'}{x.distanceKm != null ? ` · ${x.distanceKm} km` : ''}</span>
              <span className="text-ink-500">{RIDER_RESPONSE[x.response] || 'Waiting…'}{x.reason ? ` — ${x.reason}` : ''} · {formatDateTime(x.offeredAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-500">Nobody was free nearby.</p>
      )}
    </section>
  )
}
const OFFER_RESPONSE = { accepted: 'Accepted', rejected: 'Turned down', timeout: 'Didn’t answer', withdrawn: 'Withdrawn' }

/** One medicine order: items (with the pharmacy's changes), money split, prescription, pharmacies asked and timeline. */
export default function MedicineOrderDetail({ id, onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [o, setO] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [cancelling, setCancelling] = useState(false)

  const load = () => medicineOrdersApi.get(id).then((r) => setO(r.data)).catch((e) => setError(e.message))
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

  const t = o?.totals || {}
  return (
    <Modal open onClose={onClose} size="lg" title={o ? `${o.code} · Medicines` : 'Order'}>
      {!o ? (
        error ? <Alert>{error}</Alert> : <Spinner />
      ) : (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <MedStatus status={o.status} />
            <span className="text-ink-500">Ordered {formatDateTime(o.createdAt)} · {o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Pay online'}</span>
            {o.payment?.status ? <Badge tone={o.payment.status === 'paid' ? 'green' : 'amber'}>{o.payment.status === 'paid' ? `Paid (${o.payment.method})` : 'Payment due'}</Badge> : null}
          </div>
          <Alert>{error}</Alert>
          {o.status === 'no_vendor' && o.noVendorReason ? (
            <Alert>
              {{
                no_open_store: 'No pharmacy was open when this order came in.',
                out_of_range: 'No open pharmacy delivers to this address (outside every store’s delivery radius).',
                not_stocked: 'Pharmacies reach this address, but none has these medicines in stock.',
                all_declined: 'Every nearby pharmacy that has these medicines declined or didn’t answer in time.',
              }[o.noVendorReason] || 'No pharmacy could take this order.'}
            </Alert>
          ) : null}
          {o.cancelReason ? <Alert>{`Cancelled by ${o.cancelledBy || 'someone'}: ${o.cancelReason}`}</Alert> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Customer · deliver to</h3>
              <p className="font-medium text-ink-900">{o.customer?.name || 'Customer'} · <a className="text-brand-600" href={`tel:${o.customer?.phone}`}>{o.customer?.phone}</a></p>
              <p className="text-ink-700">{[o.address?.line, o.address?.area, o.address?.city, o.address?.pincode].filter(Boolean).join(', ')}</p>
              {o.address?.location?.lat == null ? <p className="text-warning">No GPS — matched by pincode / city.</p> : null}
            </section>
            <section>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-500 uppercase">Pharmacy</h3>
              {o.vendorSnapshot?.name ? <p className="text-ink-900">{o.vendorSnapshot.name}{o.vendorSnapshot.phone ? <> · <a className="text-brand-600" href={`tel:${o.vendorSnapshot.phone}`}>{o.vendorSnapshot.phone}</a></> : null}</p> : <p className="text-ink-500">Not assigned</p>}
              {o.prescription?.file ? (
                <p className="mt-1">
                  <a className="text-brand-600" target="_blank" rel="noopener noreferrer" href={partnersApi.fileUrl(o.prescription.file)}>Open prescription</a>
                  {o.prescription.note ? <span className="text-ink-500"> — {o.prescription.note}</span> : null}
                </p>
              ) : o.needsPrescription ? <p className="text-danger">Prescription missing</p> : null}
            </section>
          </div>

          <section>
            <h3 className="mb-2 font-semibold text-ink-900">Items</h3>
            <table className="w-full">
              <tbody className="divide-y divide-ink-100">
                {o.items.map((it) => (
                  <tr key={it.medicine} className={it.unavailable ? 'text-ink-400 line-through' : ''}>
                    <td className="py-1.5">{it.name}{it.rx ? <Badge tone="red" className="ml-2">Rx</Badge> : null}<span className="block text-xs text-ink-500">{it.pack}{it.substitute ? ` · substitute: ${it.substitute}` : ''}</span></td>
                    <td className="py-1.5 text-right tabular-nums">{it.qty} × {rupees(it.price)}</td>
                    <td className="py-1.5 text-right tabular-nums">{rupees(it.unavailable ? 0 : it.qty * it.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-ink-50 p-3 tabular-nums sm:grid-cols-4">
              <div><dt className="text-ink-500">Medicines</dt><dd className="text-ink-900">{rupees(t.items)}</dd></div>
              <div><dt className="text-ink-500">Delivery</dt><dd className="text-ink-900">{rupees(t.deliveryFee)}</dd></div>
              <div><dt className="text-ink-500">Customer pays</dt><dd className="font-semibold text-ink-900">{rupees(t.total)}</dd></div>
              <div><dt className="text-ink-500">Commission</dt><dd className="text-ink-900">{t.commission != null ? `${rupees(t.commission)} (${t.commissionPercent}%)` : 'On delivery'}</dd></div>
            </dl>
          </section>

          {can('bookings.write') && ACTIVE.includes(o.status) ? (
            <div className="flex flex-wrap gap-2">
              {o.status === 'no_vendor' ? <Btn loading={busy} onClick={() => run(() => medicineOrdersApi.retry(o._id || o.id))}>Try pharmacies again</Btn> : null}
              {cancelling ? (
                <div className="flex w-full items-end gap-2 rounded-lg bg-danger-soft p-3">
                  <Field className="flex-1" label="Why cancel? (shown to the customer and pharmacy)" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                  <Btn variant="ghost" className="h-10" onClick={() => setCancelling(false)}>Keep</Btn>
                  <Btn variant="danger" className="h-10" loading={busy} disabled={reason.trim().length < 3} onClick={() => run(() => medicineOrdersApi.cancel(o._id || o.id, reason.trim()))}>Cancel order</Btn>
                </div>
              ) : (
                <Btn variant="secondary" onClick={() => setCancelling(true)}>Cancel order</Btn>
              )}
            </div>
          ) : null}

          <section>
            <h3 className="mb-2 font-semibold text-ink-900">Pharmacies asked ({o.offers?.length || 0})</h3>
            {o.offers?.length ? (
              <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
                {o.offers.map((x, i) => (
                  <li key={i} className="flex justify-between gap-3 px-3 py-2">
                    <span>{x.vendor?.name || 'Pharmacy'}{x.distanceKm != null ? ` · ${x.distanceKm} km` : ''} · {x.itemsInStock} of {o.items.length} in stock</span>
                    <span className="text-ink-500">{OFFER_RESPONSE[x.response] || 'Waiting…'}{x.reason ? ` — ${x.reason}` : ''} · {formatDateTime(x.offeredAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-500">Nobody yet.</p>
            )}
          </section>

          <DeliverySection order={o} />

          <CallHistory bookingIds={[id, o.delivery?._id || o.delivery?.id]} />

          <section>
            <h3 className="mb-2 font-semibold text-ink-900">Timeline</h3>
            <ol className="space-y-1">
              {o.timeline?.map((x, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-40 shrink-0 text-ink-500">{formatDateTime(x.at)}</span>
                  <span className="text-ink-900">{MED_STATUS[x.status]?.[0] ?? x.status}{x.by ? ` · by ${x.by}` : ''}{x.note ? ` — ${x.note}` : ''}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Modal>
  )
}
