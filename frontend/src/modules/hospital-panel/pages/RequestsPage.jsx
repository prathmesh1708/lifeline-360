import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Inbox, Phone, Search, Stethoscope, X } from 'lucide-react'
import { hospitalApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { BASE } from '../layout/PanelLayout'
import { AdvanceSheet, RespondSheet } from '../components/RequestActions'
import { Alert, Button, Card, EmptyState, PageTitle, PatientChip, Segmented, Spinner, StatusBadge, UrgencyBadge, formatDateTime, phoneLink, timeAgo } from '../components/ui'

const ACTIVE_TABS = [
  { key: 'pending', label: 'New' },
  { key: 'accepted', label: 'Confirmed' },
  { key: 'admitted', label: 'Admitted' },
  { key: 'active', label: 'All open' },
]
const HISTORY_TABS = [
  { key: 'history', label: 'All' },
  { key: 'completed', label: 'Discharged' },
  { key: 'declined', label: 'Declined' },
  { key: 'cancelled', label: 'Cancelled' },
]

function RequestRow({ r, beds, onAct }) {
  // A confirmed admission with no bed free is worth flagging before the patient arrives.
  const tight = r.status === 'pending' && beds && (beds.available ?? 0) === 0
  const open = ['pending', 'accepted', 'admitted'].includes(r.status)
  return (
    <li className="relative">
      <div className="flex gap-3 px-4 pt-4 pb-3 sm:px-5">
        <PatientChip name={r.patient?.name} className="sm:size-14 sm:text-lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link to={`${BASE}/requests/${r.id}`} className="font-display font-bold text-ink-900 after:absolute after:inset-0 hover:underline">
              {r.patient?.name}
            </Link>
            {r.status === 'pending' ? <UrgencyBadge urgency={r.urgency} /> : <StatusBadge status={r.status} />}
          </div>
          <p className="mt-1 flex items-center gap-1 truncate text-sm text-ink-700">
            <Stethoscope className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{r.speciality || 'General'}</span>
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-500">
            <CalendarDays className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{r.status === 'pending' ? (r.preferredDate ? `Would like ${r.preferredDate}` : 'No date given') : r.response?.admitDate ? `Coming ${r.response.admitDate}` : '—'}</span>
          </p>
          {r.requester?.name && r.requester.name !== r.patient?.name ? <p className="mt-0.5 truncate text-xs text-ink-500">Sent by {r.requester.name}</p> : null}
          <p className="mt-1 text-xs text-ink-400">
            {r.code} · {r.status === 'pending' ? `raised ${timeAgo(r.createdAt)}` : `updated ${formatDateTime(r.updatedAt)}`}
          </p>
          {tight ? <p className="mt-1 text-xs font-semibold text-warning">No free beds on your list right now</p> : null}
        </div>
        <ChevronRight className="mt-1 hidden size-4 shrink-0 text-ink-300 sm:block" aria-hidden />
      </div>
      {open ? (
        <div className="relative z-10 flex gap-2 px-4 pb-4 sm:pl-[92px]">
          {r.contactPhone || r.requester?.phone ? (
            <a href={phoneLink(r.contactPhone || r.requester?.phone)} className="grid size-8 shrink-0 place-items-center rounded-xl border border-ink-200 text-ink-700 hover:bg-ink-50" aria-label={`Call ${r.patient?.name}`}>
              <Phone className="size-4" />
            </a>
          ) : null}
          {r.status === 'pending' ? (
            <>
              <Button size="sm" variant="success" icon={Check} onClick={() => onAct(r, 'accept')} className="flex-1 sm:flex-none">
                Confirm
              </Button>
              <Button size="sm" variant="danger" icon={X} onClick={() => onAct(r, 'decline')} className="flex-1 sm:flex-none">
                Decline
              </Button>
            </>
          ) : (
            <Button size="sm" variant="dark" onClick={() => onAct(r, r.status === 'accepted' ? 'admitted' : 'completed')} className="flex-1 sm:flex-none">
              {r.status === 'accepted' ? 'Mark admitted' : 'Mark discharged'}
            </Button>
          )}
        </div>
      ) : null}
    </li>
  )
}

/** Requests (open work) and History (closed), same list with different tabs. */
export default function RequestsPage({ mode = 'active' }) {
  const history = mode === 'history'
  const tabs = history ? HISTORY_TABS : ACTIVE_TABS
  const [params, setParams] = useSearchParams()
  const tab = tabs.some((t) => t.key === params.get('tab')) ? params.get('tab') : tabs[0].key
  const [urgency, setUrgency] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [res, setRes] = useState(null)
  const [error, setError] = useState('')
  const [beds, setBeds] = useState(null)
  const [action, setAction] = useState(null)
  const { tick } = usePanel()

  useEffect(() => {
    const t = setTimeout(() => setQ(search), 300)
    return () => clearTimeout(t)
  }, [search])
  useEffect(() => setPage(1), [tab, urgency, q])

  const load = useCallback(() => {
    hospitalApi
      .requests({ status: tab, urgency, search: q, page, limit: 15 })
      .then((r) => {
        setRes(r)
        setError('')
      })
      .catch((e) => setError(e.message))
  }, [tab, urgency, q, page])
  useEffect(load, [load, tick])
  useEffect(() => {
    if (!history) hospitalApi.beds().then((h) => setBeds(h.beds)).catch(() => {})
  }, [history, tick])

  const items = res?.data || []
  const meta = res?.meta
  return (
    <>
      <PageTitle
        title={history ? 'Request history' : 'Admission requests'}
        description={history ? 'Every request you’ve closed — discharged, declined or cancelled.' : 'Confirm a date so the patient knows when to come, or decline so they can try another hospital.'}
      />
      <div className="mb-4 space-y-3">
        <Segmented value={tab} onChange={(k) => setParams(k === tabs[0].key ? {} : { tab: k })} options={tabs.map((t) => ({ ...t, count: t.key === 'pending' ? meta?.pending : undefined }))} />
        <div className="grid grid-cols-1 gap-2 sm:flex">
          <label className="relative min-w-0 sm:flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, patient, speciality, card number"
              aria-label="Search requests"
              className="h-10 w-full rounded-xl border border-ink-200 bg-white pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-3 focus:ring-brand-100 focus:outline-none"
            />
          </label>
          <select aria-label="Urgency" value={urgency} onChange={(e) => setUrgency(e.target.value)} className="h-10 min-w-0 rounded-xl border border-ink-200 bg-white px-3 text-sm">
            <option value="">Any urgency</option>
            <option>Emergency</option>
            <option>Urgent</option>
            <option>Planned</option>
          </select>
        </div>
      </div>
      {error ? <Alert className="mb-4">{error}</Alert> : null}
      <Card>
        {!res ? (
          <Spinner />
        ) : items.length ? (
          <ul className="divide-y divide-ink-100">
            {items.map((r) => (
              <RequestRow key={r.id} r={r} beds={beds} onAct={(req, kind) => setAction({ req, kind })} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Inbox}
            title={tab === 'pending' ? 'No new requests' : 'Nothing here'}
            text={tab === 'pending' ? 'You’ll get a notification the moment a patient asks your hospital for admission.' : 'Try a different filter.'}
          />
        )}
        {meta && meta.pages > 1 ? (
          <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3 text-sm sm:px-5">
            <span className="text-ink-500">
              Page {meta.page} of {meta.pages} · {meta.total} requests
            </span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" icon={ChevronLeft} disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page" />
              <Button size="sm" variant="outline" icon={ChevronRight} disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page" />
            </div>
          </div>
        ) : null}
      </Card>
      {action && ['admitted', 'completed'].includes(action.kind) ? <AdvanceSheet request={action.req} to={action.kind} onClose={() => setAction(null)} onDone={load} /> : null}
      {action && ['accept', 'decline'].includes(action.kind) ? <RespondSheet request={action.req} decision={action.kind} onClose={() => setAction(null)} onDone={load} /> : null}
    </>
  )
}
