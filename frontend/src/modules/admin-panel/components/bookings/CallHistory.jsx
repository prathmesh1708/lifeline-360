import { useEffect, useState } from 'react'
import { callsApi } from '../../services/adminApi'
import { Badge, formatDateTime } from '../common/ui'

const STATUS = {
  queued: ['Placing', 'amber'],
  ringing: ['Ringing caller', 'amber'],
  connecting: ['Ringing the other side', 'amber'],
  in_progress: ['On the line', 'blue'],
  completed: ['Spoke', 'green'],
  no_answer: ['No answer', 'gray'],
  busy: ['Busy', 'gray'],
  cancelled: ['Cancelled', 'gray'],
  failed: ['Failed', 'red'],
}
const ROLE = { customer: 'Customer', driver: 'Driver', medicine_delivery: 'Rider', caretaker: 'Caretaker', vendor: 'Pharmacy' }
const person = (name, role) => `${name || ROLE[role]}${name ? ` (${ROLE[role]})` : ''}`

/** In-app calls placed about a booking. A medicine order passes its own id and its delivery's. */
export default function CallHistory({ bookingIds }) {
  const key = bookingIds.filter(Boolean).join(',')
  const [calls, setCalls] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    callsApi.forBooking(key).then((r) => setCalls(r.data)).catch((e) => setError(e.message))
  }, [key])

  return (
    <section>
      <h3 className="mb-2 font-semibold text-ink-900">In-app calls{calls ? ` (${calls.length})` : ''}</h3>
      {error ? <p className="text-danger">{error}</p> : null}
      {calls && !calls.length ? <p className="text-ink-500">Nobody has called about this booking.</p> : null}
      {calls?.length ? (
        <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
          {calls.map((c) => (
            <li key={c.id} className="flex flex-wrap justify-between gap-3 px-3 py-2">
              <span>
                {person(c.callerName, c.callerRole)} → {person(c.calleeName, c.calleeRole)}
                {c.failureReason ? <span className="block text-xs text-danger">{c.failureReason}</span> : null}
              </span>
              <span className="text-ink-500">
                {c.simulated ? <Badge tone="gray">Test, no real call</Badge> : <Badge tone={STATUS[c.status]?.[1]}>{STATUS[c.status]?.[0] ?? c.status}</Badge>}
                {c.durationSec ? ` ${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s` : ''} · {formatDateTime(c.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
