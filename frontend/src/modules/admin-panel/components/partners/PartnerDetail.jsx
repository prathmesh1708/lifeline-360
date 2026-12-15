import { useCallback, useEffect, useState } from 'react'
import { Check, ExternalLink, FileText, X } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { partnersApi } from '../../services/adminApi'
import { Alert, Badge, Btn, Field, Modal, Spinner, formatDateTime } from '../common/ui'

export const ROLE_LABELS = { driver: 'Driver', medicine_delivery: 'Delivery rider', vendor: 'Medicine vendor', caretaker: 'Nurse / caretaker', blood_bank: 'Blood bank', lab: 'Laboratory', hospital: 'Hospital' }
export const STATUS = {
  draft: ['Signing up', 'gray'],
  pending: ['Waiting for review', 'amber'],
  approved: ['Approved', 'green'],
  rejected: ['Needs changes', 'red'],
  suspended: ['Suspended', 'red'],
}
const DOC_STATE = {
  missing: ['Not uploaded', 'gray'],
  pending: ['To review', 'amber'],
  approved: ['Approved', 'green'],
  rejected: ['Rejected', 'red'],
  expired: ['Expired', 'red'],
}
const WRITE = { driver: 'drivers.write', vendor: 'vendors.write', caretaker: 'caretakers.write', blood_bank: 'bloodBanks.write', lab: 'labs.write', hospital: 'hospitals.write' }

export const StatusBadge = ({ status }) => <Badge tone={STATUS[status]?.[1]}>{STATUS[status]?.[0] ?? status}</Badge>

const formatDate = (iso) => (iso ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(iso)) : '—')
const join = (list) => (list?.length ? list.join(', ') : '—')

/** Role-specific profile rows. */
function profileRows(p) {
  const d = p.details || {}
  if (p.role === 'driver') {
    const v = d.vehicle || {}
    return [
      ['Experience', `${d.experienceYears ?? 0} years`],
      ['Languages', join(d.languages)],
      ['Email', d.email || '—'],
      ['Ambulance type', v.type ? v.type.toUpperCase() : '—'],
      ['Vehicle number', v.plate || '—'],
      ['Model / year', [v.model, v.year].filter(Boolean).join(' · ') || '—'],
      ['Equipment', join(v.equipment)],
    ]
  }
  if (p.role === 'medicine_delivery') {
    const v = d.vehicle || {}
    return [
      ['Date of birth', d.dob || '—'],
      ['Email', d.email || '—'],
      ['Languages', join(d.languages)],
      ['Vehicle', v.kind ? v.kind.charAt(0).toUpperCase() + v.kind.slice(1) : '—'],
      ['Vehicle number', v.plate || '—'],
      ['Model / year', [v.model, v.year].filter(Boolean).join(' · ') || '—'],
    ]
  }
  if (p.role === 'vendor') {
    return [
      ['Owner', d.ownerName || '—'],
      ['Pharmacist', [d.pharmacistName, d.pharmacistReg].filter(Boolean).join(' · ') || '—'],
      ['Drug licence', d.drugLicence || '—'],
      ['GSTIN', d.gstin || '—'],
      ['Address', [d.address, d.pincode].filter(Boolean).join(' – ') || '—'],
      ['Hours', d.opensAt ? `${d.opensAt} – ${d.closesAt}` : '—'],
      ['Delivery radius', d.deliveryRadiusKm ? `${d.deliveryRadiusKm} km` : '—'],
      ['Map position', d.location?.lat != null ? `${d.location.lat}, ${d.location.lng}` : <span key="noloc" className="font-semibold text-danger">Not set: orders match by city name only. Ask the store to tap “Use my current location” in the partner app.</span>],
    ]
  }
  if (p.role === 'lab') {
    const loc = d.location?.lat != null ? `${d.location.lat}, ${d.location.lng}` : ''
    return [
      ['Registration no.', d.registrationNo || '—'],
      ['NABL accreditation', d.accreditation || '—'],
      ['Owner / director', d.ownerName || '—'],
      ['Pathologist in charge', d.pathologist || '—'],
      ['Contact phone / email (public)', [d.phone, d.email].filter(Boolean).join(' · ') || '—'],
      ['GSTIN', d.gstin || '—'],
      ['Address', [d.address, p.area, p.city, d.pincode].filter(Boolean).join(', ') || '—'],
      ['Map position', loc ? <a key="map" className="text-brand-700 underline" href={`https://www.google.com/maps?q=${loc}`} target="_blank" rel="noreferrer">{loc}</a> : '—'],
      ['Hours', d.opensAt ? `${d.opensAt} – ${d.closesAt}` : '—'],
      ['Home collection', d.homeCollection === false ? 'Paused' : `Within ${d.collectionRadiusKm ?? 10} km · ${d.slotCapacity ?? 10} bookings per slot`],
      ['Collection team', `${(d.collectors || []).length} collector(s)`],
    ]
  }
  if (p.role === 'hospital') {
    const loc = d.location?.lat != null ? `${d.location.lat}, ${d.location.lng}` : ''
    const a = d.ayushman || {}
    return [
      ['Type', d.category || '—'],
      ['Clinical establishment reg.', d.registrationNo || '—'],
      ['PM-JAY empanelment', a.empanelled === false ? 'Not empanelled' : a.hospitalCode ? `Code ${a.hospitalCode}` : <span key="noayush" className="font-semibold text-danger">Code missing — ask the hospital to add it before approving.</span>],
      ['Medical superintendent', d.inCharge || '—'],
      ['Accreditation', d.accreditation || '—'],
      ['Contact phone / email (public)', [d.phone, d.email].filter(Boolean).join(' · ') || '—'],
      ['Emergency number', d.emergencyPhone || '—'],
      ['Address', [d.address, p.area, p.city, d.state, d.pincode].filter(Boolean).join(', ') || '—'],
      ['Map position', loc ? <a key="map" className="text-brand-700 underline" href={`https://www.google.com/maps?q=${loc}`} target="_blank" rel="noreferrer">{loc}</a> : '—'],
      ['Specialities', join(d.specialities)],
      ['Beds', d.bedCount ? `${d.bedCount} total` : '—'],
      ['Emergency / blood bank', [d.emergency24x7 === false ? null : '24×7 emergency', d.bloodBank ? 'Has a blood bank' : null].filter(Boolean).join(' · ') || '—'],
      ['Catalogue listing', d.hospitalCode ? `Live as ${d.hospitalCode}` : 'Created when approved'],
    ]
  }
  if (p.role === 'blood_bank') {
    const loc = d.location?.lat != null ? `${d.location.lat}, ${d.location.lng}` : ''
    return [
      ['Type', [d.category, d.parentHospital].filter(Boolean).join(' · ') || '—'],
      ['Licence (Form 28C)', d.licenceNo || '—'],
      ['Medical officer in charge', d.inCharge || '—'],
      ['Contact phone / email (public)', [d.phone, d.email].filter(Boolean).join(' · ') || '—'],
      ['Address', [d.address, p.area, p.city, d.pincode].filter(Boolean).join(', ') || '—'],
      ['Map position', loc ? <a key="map" className="text-brand-700 underline" href={`https://www.google.com/maps?q=${loc}`} target="_blank" rel="noreferrer">{loc}</a> : '—'],
      ['Hours', d.open24x7 === false ? `${d.opensAt} – ${d.closesAt}` : 'Open 24 hours'],
      ['Service area', [d.serviceRadiusKm ? `${d.serviceRadiusKm} km` : '', join(d.serviceAreas) === '—' ? '' : join(d.serviceAreas)].filter(Boolean).join(' · ') || '—'],
      ['Components', join(d.components)],
      ['Catalogue listing', d.bankCode ? `Live as ${d.bankCode}` : 'Created when approved'],
    ]
  }
  return [
    ['Qualification', d.title || '—'],
    ['Council registration', d.councilReg || '—'],
    ['Experience', `${d.experienceYears ?? 0} years`],
    ['Languages', join(d.languages)],
    ['Skills', join(d.skills)],
    ['About', d.bio || '—'],
  ]
}

function Rows({ rows }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">{k}</dt>
          <dd className="mt-0.5 text-sm text-ink-900">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Photo thumbnail; PDFs (which an <img> can't show) fall back to an icon.
 * Deliberately not <object>/<iframe>: an embedded PDF viewer is heavy and can
 * steal keyboard focus from the reason box while it loads.
 */
function Thumb({ url }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <FileText className="text-ink-400" aria-hidden="true" />
  return <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
}

function DocumentRow({ item, canReview, onReview, busy }) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const doc = item.document
  const url = doc?.fileId ? partnersApi.fileUrl(doc.fileId) : null // no fileId = sent without a photo
  const [label, tone] = DOC_STATE[item.state]
  return (
    <li className="rounded-lg border border-ink-200 p-3">
      <div className="flex flex-wrap items-start gap-3">
        <a
          href={url || undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={url ? `Open ${item.title}` : undefined}
          className="flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-100"
        >
          {url ? <Thumb key={url} url={url} /> : <FileText className="text-ink-300" />}
        </a>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-ink-900">{item.title}</p>
            <Badge tone={tone}>{label}</Badge>
            {!item.required ? <span className="text-xs text-ink-400">Optional</span> : null}
          </div>
          {doc ? (
            <p className="mt-0.5 text-xs text-ink-500">
              {[item.numberLabel && doc.number && `${item.numberLabel}: ${doc.number}`, doc.expiryDate && `Expires ${formatDate(doc.expiryDate)}`, !url && 'No photo', `Uploaded ${formatDateTime(doc.uploadedAt)}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-ink-500">{item.description}</p>
          )}
          {doc?.rejectionReason ? <p className="mt-1 text-xs text-danger">Rejected: {doc.rejectionReason}</p> : null}
        </div>
        {doc ? (
          <div className="flex gap-1">
            {url ? <Btn variant="ghost" icon={ExternalLink} onClick={() => window.open(url, '_blank', 'noopener')} aria-label={`Open ${item.title} in a new tab`} /> : null}
            {canReview && doc.status !== 'approved' ? <Btn variant="secondary" icon={Check} loading={busy} onClick={() => onReview(item.type, { decision: 'approve' })}>Approve</Btn> : null}
            {canReview && doc.status !== 'rejected' ? <Btn variant="secondary" icon={X} onClick={() => setRejecting((r) => !r)}>Reject</Btn> : null}
          </div>
        ) : null}
      </div>
      {rejecting ? (
        <div className="mt-3 flex items-end gap-2">
          <Field className="flex-1" label="What should the partner fix?" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The photo is blurry — retake it in good light" />
          <Btn variant="danger" className="h-10" loading={busy} disabled={!reason.trim()} onClick={() => onReview(item.type, { decision: 'reject', reason: reason.trim() }).then(() => setRejecting(false))}>
            Reject document
          </Btn>
        </div>
      ) : null}
    </li>
  )
}

/** Full review dialog for one partner: profile, bank, documents, decisions. */
export default function PartnerDetail({ id, onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [p, setP] = useState(null)
  const [state, setState] = useState({ busy: false, error: '' })
  const [decision, setDecision] = useState(null) // 'reject' | 'suspend'
  const [reason, setReason] = useState('')

  const load = useCallback(() => partnersApi.get(id).then((r) => setP(r.data)).catch((e) => setState({ busy: false, error: e.message })), [id])
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn) => {
    setState({ busy: true, error: '' })
    try {
      const res = await fn()
      setP(res.data)
      setState({ busy: false, error: '' })
      setDecision(null)
      setReason('')
      onChanged?.()
    } catch (err) {
      setState({ busy: false, error: err.fieldErrors?._form ? `${err.message}\n${err.fieldErrors._form}` : err.message })
      throw err
    }
  }
  const reviewDoc = (type, body) => run(() => partnersApi.reviewDocument(id, type, body)).catch(() => {})
  const decide = (body) => run(() => partnersApi.review(id, body)).catch(() => {})

  const canKyc = can('kyc.approve')
  const canManage = p && can(WRITE[p.role])

  const footer = p ? (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div>
        {canManage && p.status !== 'suspended' && p.status !== 'draft' ? <Btn variant="ghost" onClick={() => setDecision('suspend')}>Suspend</Btn> : null}
        {canManage && p.status === 'suspended' ? <Btn variant="secondary" loading={state.busy} onClick={() => decide({ decision: 'reinstate' })}>Reinstate</Btn> : null}
      </div>
      <div className="flex gap-2">
        <Btn variant="secondary" onClick={onClose}>Close</Btn>
        {canKyc && p.status === 'pending' ? (
          <>
            <Btn variant="secondary" onClick={() => setDecision('reject')}>Send back</Btn>
            <Btn loading={state.busy} disabled={p.blockers.length > 0} onClick={() => decide({ decision: 'approve' })} title={p.blockers[0]}>
              Approve partner
            </Btn>
          </>
        ) : null}
      </div>
    </div>
  ) : null

  return (
    <Modal open onClose={onClose} size="lg" title={p ? `${p.displayName || 'New partner'} · ${ROLE_LABELS[p.role]}` : 'Partner'} footer={footer}>
      {!p ? (
        state.error ? <Alert>{state.error}</Alert> : <Spinner />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={p.status} />
            <span className="text-ink-500">
              Login{' '}
              <a className="font-medium text-brand-600 tabular-nums" href={`tel:${p.user?.phone}`}>{p.user?.phone}</a>
            </span>
            <span className="text-ink-500">{[p.area, p.city].filter(Boolean).join(', ')}</span>
            <span className="text-ink-500">Joined {formatDate(p.createdAt)}{p.submittedAt ? ` · Sent ${formatDateTime(p.submittedAt)}` : ''}</span>
          </div>
          <div className="whitespace-pre-line"><Alert>{state.error}</Alert></div>
          {p.rejectionReason && ['rejected', 'suspended'].includes(p.status) ? <Alert>{`${p.status === 'suspended' ? 'Suspended' : 'Sent back'}: ${p.rejectionReason}`}</Alert> : null}

          {decision ? (
            <div className="flex items-end gap-2 rounded-lg bg-danger-soft p-3">
              <Field
                className="flex-1"
                label={decision === 'reject' ? 'What needs to change? (the partner sees this)' : 'Reason for suspension (the partner sees this)'}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
              <Btn variant="ghost" className="h-10" onClick={() => setDecision(null)}>Cancel</Btn>
              <Btn variant="danger" className="h-10" loading={state.busy} disabled={!reason.trim()} onClick={() => decide({ decision, reason: reason.trim() })}>
                {decision === 'reject' ? 'Send back' : 'Suspend'}
              </Btn>
            </div>
          ) : null}

          {p.status === 'draft' && p.progress ? (
            <div className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
              <p className="font-semibold">Registration not finished: stopped at {p.progress.label.toLowerCase()}</p>
              <p className="mt-0.5 text-xs text-ink-500">
                Last activity {formatDateTime(p.updatedAt)}. They can sign in and continue where they left off; nothing reaches the review queue until they submit.
              </p>
            </div>
          ) : null}

          {p.status === 'pending' && p.blockers.length ? (
            <div className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
              <p className="font-semibold">Before approving</p>
              <ul className="mt-1 list-disc pl-5">{p.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
            </div>
          ) : null}

          <section>
            <h3 className="mb-3 font-semibold text-ink-900">Documents</h3>
            <ul className="space-y-2">
              {p.documents.map((item) => (
                <DocumentRow key={item.type} item={item} canReview={canKyc} onReview={reviewDoc} busy={state.busy} />
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-3 font-semibold text-ink-900">Profile</h3>
            {p.profileCompleted ? <Rows rows={profileRows(p)} /> : <p className="text-sm text-ink-500">Not filled in yet.</p>}
          </section>

          <section>
            <h3 className="mb-3 font-semibold text-ink-900">Payout account</h3>
            {p.bank?.last4 ? (
              <Rows rows={[['Account holder', p.bank.holder], ['Bank', p.bank.bankName], ['IFSC', p.bank.ifsc], ['Account', `•••• ${p.bank.last4}`]]} />
            ) : (
              <p className="text-sm text-ink-500">Not added yet.</p>
            )}
          </section>
        </div>
      )}
    </Modal>
  )
}
