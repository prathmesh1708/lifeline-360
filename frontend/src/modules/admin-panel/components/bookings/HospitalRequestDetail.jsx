import { useEffect, useState } from 'react'
import { useAdminAuth } from '../../context/AuthContext'
import { hospitalRequestsApi } from '../../services/adminApi'
import { Badge, Modal, Spinner, formatDateTime } from '../common/ui'
import { CancelBox, Section, Timeline, useAction } from './BookingParts'

export const HOSPITAL_STATUS = {
  pending: ['Waiting for hospital', 'amber'],
  accepted: ['Admission confirmed', 'blue'],
  declined: ['Declined by hospital', 'red'],
  admitted: ['Admitted', 'blue'],
  completed: ['Completed', 'green'],
  cancelled: ['Cancelled', 'gray'],
}
export const HospitalStatus = ({ status }) => <Badge tone={HOSPITAL_STATUS[status]?.[1]}>{HOSPITAL_STATUS[status]?.[0] ?? status}</Badge>
const URGENCY_TONE = { Emergency: 'red', Urgent: 'amber', Planned: 'gray' }

/**
 * One Ayushman admission request, for Lifeline staff. The hospital answers in
 * its own panel (/hospital), so there is nothing to answer here — staff watch
 * it and can cancel on the patient's behalf.
 */
export default function HospitalRequestDetail({ id, onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [r, setR] = useState(null)
  const load = () => hospitalRequestsApi.get(id).then((x) => setR(x.data))
  const { busy, run, ErrorBox } = useAction(load, onChanged)
  useEffect(() => {
    load()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const rid = r?._id
  const write = can('bookings.write')
  return (
    <Modal open onClose={onClose} size="lg" title={r ? `${r.code} · ${r.patient?.name}` : 'Admission request'}>
      {!r ? (
        <Spinner />
      ) : (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <HospitalStatus status={r.status} />
            <Badge tone={URGENCY_TONE[r.urgency]}>{r.urgency}</Badge>
            {r.ayushman?.verified ? <Badge tone="green">Card verified</Badge> : <Badge tone="red">Card not verified</Badge>}
            <span className="text-ink-500">Raised {formatDateTime(r.createdAt)}</span>
          </div>
          <ErrorBox />
          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Patient">
              <p className="font-medium text-ink-900">
                {r.customer?.name || 'Customer'} · <a className="text-brand-600" href={`tel:${r.contactPhone || r.customer?.phone}`}>{r.contactPhone || r.customer?.phone}</a>
              </p>
              <p className="text-ink-700">{[r.patient?.name, r.patient?.age ? `${r.patient.age} yrs` : null, r.patient?.gender, r.patient?.relation].filter(Boolean).join(' · ')}</p>
              <p className="text-ink-500">PM-JAY {r.ayushman?.number || 'not given'}</p>
            </Section>
            <Section title="Hospital">
              <p className="text-ink-900">{r.hospitalSnapshot?.name}</p>
              <p className="text-ink-700">{[r.hospitalSnapshot?.area, r.hospitalSnapshot?.city].filter(Boolean).join(', ')}</p>
              {r.hospitalSnapshot?.phone ? <a className="text-brand-600" href={`tel:${r.hospitalSnapshot.phone}`}>{r.hospitalSnapshot.phone}</a> : <p className="text-warning">No phone saved for this hospital</p>}
            </Section>
          </div>
          <Section title="What the patient needs">
            <p className="text-ink-900">{r.speciality || 'Not said'}{r.preferredDate ? ` · prefers ${r.preferredDate}` : ''}</p>
            <p className="text-ink-700">{r.reason}</p>
            {r.attachments?.length ? <p className="text-ink-500">{r.attachments.length} report(s) attached — the hospital can open them in its panel.</p> : null}
          </Section>
          {r.response?.respondedAt ? (
            <Section title="The hospital’s answer">
              {r.status === 'declined' ? (
                <p className="text-ink-900">Declined: {r.declineReason}</p>
              ) : (
                <>
                  <p className="text-ink-900">Come on {r.response.admitDate}{r.response.department ? `, ${r.response.department}` : ''}</p>
                  {r.response.contactPerson || r.response.contactPhone ? <p className="text-ink-700">Ask for {r.response.contactPerson || 'the PM-JAY desk'}{r.response.contactPhone ? ` · ${r.response.contactPhone}` : ''}</p> : null}
                  {r.response.message ? <p className="text-ink-700">{r.response.message}</p> : null}
                </>
              )}
            </Section>
          ) : null}
          {r.admittedAt ? <p>Admitted {formatDateTime(r.admittedAt)}</p> : null}
          {write && ['pending', 'accepted'].includes(r.status) ? (
            <CancelBox busy={busy} label="Cancel request" who="the patient" onCancel={(x) => run(() => hospitalRequestsApi.cancel(rid, x))} />
          ) : null}
          <Timeline items={r.timeline} labels={HOSPITAL_STATUS} />
        </div>
      )}
    </Modal>
  )
}
