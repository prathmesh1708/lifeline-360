import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, BedDouble, CalendarDays, Check, FileText, MessageSquare, Paperclip, Phone, Stethoscope, UserRound, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { hospitalApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { BASE } from '../layout/PanelLayout'
import { AdvanceSheet, RespondSheet } from '../components/RequestActions'
import { Alert, Button, Card, CardBadge, CardHeader, PatientChip, Spinner, StatusBadge, URGENCY, UrgencyBadge, formatDateTime, phoneLink, prettyPhone, timeAgo } from '../components/ui'

const STEP_LABEL = {
  pending: 'Request raised',
  accepted: 'Admission confirmed',
  declined: 'Declined',
  admitted: 'Patient admitted',
  completed: 'Discharged',
  cancelled: 'Cancelled',
}
const BY = { customer: 'by the patient', hospital: 'by your hospital', admin: 'by Lifeline 360 support' }

function Row({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="w-40 shrink-0 text-xs font-semibold tracking-wide text-ink-500 uppercase sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 text-sm text-ink-900">{children}</dd>
    </div>
  )
}

function CallButton({ phone, label }) {
  return (
    <a href={phoneLink(phone)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white hover:bg-ink-800">
      <Phone className="size-4" aria-hidden /> {label}
    </a>
  )
}

/** A report or referral letter the patient attached; opened as a blob (the endpoint needs the token). */
function Attachment({ requestId, fileId, index }) {
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    try {
      window.open(await hospitalApi.attachmentUrl(requestId, fileId), '_blank', 'noopener')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size="sm" variant="outline" icon={busy ? undefined : Paperclip} loading={busy} onClick={open}>
      Attachment {index + 1}
    </Button>
  )
}

export default function RequestDetailPage() {
  const { id } = useParams()
  const { tick } = usePanel()
  const [r, setR] = useState(null)
  const [beds, setBeds] = useState(null)
  const [error, setError] = useState('')
  const [action, setAction] = useState(null)

  useEffect(() => {
    hospitalApi.request(id).then(setR).catch((e) => setError(e.message))
    hospitalApi.beds().then((h) => setBeds(h.beds)).catch(() => {})
  }, [id, tick])

  if (!r) return error ? <Alert>{error}</Alert> : <Spinner />
  const open = ['pending', 'accepted', 'admitted'].includes(r.status)
  const free = beds?.available
  const nextStep = r.status === 'accepted' ? 'admitted' : r.status === 'admitted' ? 'completed' : null

  return (
    <div className="pb-20 lg:pb-0">
      <Link to={`${BASE}/requests`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-900">
        <ArrowLeft className="size-4" /> All requests
      </Link>

      <Card className="overflow-hidden">
        <div className={cn('flex flex-wrap items-center gap-4 px-5 py-5', r.urgency === 'Emergency' && r.status === 'pending' ? 'bg-gradient-to-r from-emergency-50 to-white' : '')}>
          <PatientChip name={r.patient?.name} size="lg" className="size-16 text-xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-extrabold sm:text-2xl">{r.patient?.name}</h1>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-500">
              <StatusBadge status={r.status} />
              <UrgencyBadge urgency={r.urgency} />
              <CardBadge verified={r.ayushman?.verified} />
              <span>
                {r.code} · raised {timeAgo(r.createdAt)}
              </span>
            </div>
          </div>
          {open ? (
            <div className="hidden gap-2 lg:flex">
              {r.status === 'pending' ? (
                <>
                  <Button variant="danger" icon={X} onClick={() => setAction('decline')}>
                    Decline
                  </Button>
                  <Button variant="success" icon={Check} onClick={() => setAction('accept')}>
                    Confirm admission
                  </Button>
                </>
              ) : (
                <Button variant="dark" onClick={() => setAction(nextStep)}>
                  {nextStep === 'admitted' ? 'Mark admitted' : 'Mark discharged'}
                </Button>
              )}
            </div>
          ) : null}
        </div>
        {r.status === 'pending' && free != null ? (
          <div className={cn('border-t px-5 py-3 text-sm font-medium', free > 0 ? 'border-success/20 bg-success-soft text-success' : 'border-warning/20 bg-warning-soft text-warning')}>
            {free > 0 ? `You have ${free} free bed${free === 1 ? '' : 's'} on your list.` : 'Your list shows no free beds — update it from Beds, or decline.'} {URGENCY[r.urgency]?.note}.
          </div>
        ) : null}
        {r.status === 'accepted' ? (
          <div className="border-t border-brand-100 bg-brand-50 px-5 py-3 text-sm font-medium text-brand-800">
            Confirmed for {r.response?.admitDate}
            {r.response?.department ? ` · ${r.response.department}` : ''}
            {r.response?.contactPerson ? ` · ask for ${r.response.contactPerson}` : ''}. The patient has these details in their app.
          </div>
        ) : null}
      </Card>

      <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Patient & Ayushman card" description="Call to confirm the details before they travel." />
          <dl className="divide-y divide-ink-100 px-5">
            <Row label="Patient">
              <span className="font-semibold">{[r.patient?.name, r.patient?.age ? `${r.patient.age} yrs` : null, r.patient?.gender].filter(Boolean).join(' · ')}</span>
              {r.patient?.relation ? <span className="block text-xs text-ink-500">{r.patient.relation}</span> : null}
            </Row>
            <Row label="PM-JAY number">
              <span className="tabular-nums">{r.ayushman?.number || '—'}</span>
              {r.ayushman?.holderName ? <span className="block text-xs text-ink-500">Card in the name of {r.ayushman.holderName}</span> : null}
              <span className="mt-1 block text-xs text-ink-500">{r.ayushman?.verified ? 'Lifeline 360 has checked this card against the photo the patient sent.' : 'Not verified by Lifeline 360 — check the card yourself at the desk.'}</span>
            </Row>
            <Row label="Needs">
              <span className="inline-flex items-center gap-1.5">
                <Stethoscope className="size-4 text-ink-400" aria-hidden /> {r.speciality || 'General'}
              </span>
              <span className="mt-1 block text-ink-700">{r.reason}</span>
            </Row>
            <Row label="Preferred date">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 text-ink-400" aria-hidden /> {r.preferredDate || 'As soon as possible'}
              </span>
            </Row>
            <Row label="Sent by">
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-4 text-ink-400" aria-hidden /> {r.requester?.name || 'Lifeline 360 user'}
                {r.requester?.phone ? <span className="text-ink-500">· {prettyPhone(r.requester.phone)}</span> : null}
              </span>
            </Row>
            <Row label="Contact number">{prettyPhone(r.contactPhone) || '—'}</Row>
            <Row label="Reports attached">
              {r.attachments?.length ? (
                <span className="flex flex-wrap gap-2">
                  {r.attachments.map((fileId, i) => (
                    <Attachment key={fileId} requestId={r.id} fileId={fileId} index={i} />
                  ))}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-ink-500">
                  <FileText className="size-4" aria-hidden /> None — ask them to bring any earlier reports
                </span>
              )}
            </Row>
            {r.response?.message ? (
              <Row label="Your note">
                <span className="inline-flex items-start gap-1.5">
                  <MessageSquare className="mt-0.5 size-4 text-ink-400" aria-hidden /> {r.response.message}
                </span>
              </Row>
            ) : null}
            {r.declineReason ? <Row label="Decline reason">{r.declineReason}</Row> : null}
            {r.cancelReason ? <Row label="Cancel reason">{r.cancelReason}</Row> : null}
            {r.admittedAt ? (
              <Row label="Admitted">
                <span className="inline-flex items-center gap-1.5">
                  <BedDouble className="size-4 text-ink-400" aria-hidden /> {formatDateTime(r.admittedAt)}
                </span>
              </Row>
            ) : null}
          </dl>
          <div className="flex flex-wrap gap-2 border-t border-ink-100 px-5 py-4">
            {r.contactPhone ? <CallButton phone={r.contactPhone} label="Call contact" /> : null}
            {r.requester?.phone && r.requester.phone.slice(-10) !== (r.contactPhone || '').slice(-10) ? (
              <a href={phoneLink(r.requester.phone)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink-200 px-4 text-sm font-semibold hover:bg-ink-50">
                <Phone className="size-4" aria-hidden /> Call the sender
              </a>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Timeline" />
          <ol className="px-5 py-4">
            {r.timeline.map((t, i) => (
              <li key={`${t.status}-${i}`} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      'mt-1 size-3 rounded-full ring-4',
                      t.status === 'declined' || t.status === 'cancelled'
                        ? 'bg-ink-400 ring-ink-100'
                        : t.status === 'completed'
                          ? 'bg-success ring-success-soft'
                          : t.status === 'pending'
                            ? 'bg-warning ring-warning-soft'
                            : 'bg-brand-600 ring-brand-50'
                    )}
                  />
                  {i < r.timeline.length - 1 ? <span className="w-0.5 flex-1 bg-ink-200" /> : null}
                </div>
                <div className="pb-5">
                  <p className="text-sm font-semibold text-ink-900">{STEP_LABEL[t.status] || t.status}</p>
                  <p className="text-xs text-ink-500">
                    {formatDateTime(t.at)} {BY[t.by] ? `· ${BY[t.by]}` : ''}
                  </p>
                  {t.note ? <p className="mt-1 text-xs text-ink-600">“{t.note}”</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {/* Phone: actions stay at the thumb */}
      {open ? (
        <div className="fixed inset-x-0 bottom-16 z-10 flex gap-2 border-t border-ink-100 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          {r.status === 'pending' ? (
            <>
              <Button variant="danger" icon={X} className="flex-1" onClick={() => setAction('decline')}>
                Decline
              </Button>
              <Button variant="success" icon={Check} className="flex-[1.4]" onClick={() => setAction('accept')}>
                Confirm admission
              </Button>
            </>
          ) : (
            <Button variant="dark" className="flex-1" onClick={() => setAction(nextStep)}>
              {nextStep === 'admitted' ? 'Mark admitted' : 'Mark discharged'}
            </Button>
          )}
        </div>
      ) : null}

      {action === 'admitted' || action === 'completed' ? <AdvanceSheet request={r} to={action} onClose={() => setAction(null)} onDone={setR} /> : null}
      {action === 'accept' || action === 'decline' ? <RespondSheet request={r} decision={action} onClose={() => setAction(null)} onDone={setR} /> : null}
    </div>
  )
}
