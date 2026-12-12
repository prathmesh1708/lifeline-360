import { useState } from 'react'
import { BedDouble, Check, Stethoscope, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { hospitalApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { Alert, Button, Field, PatientChip, Sheet } from './ui'

const DECLINE_REASONS = ['No bed free this week', 'Speciality not available here', 'Needs a referral first', 'Ayushman package not covered', 'Patient should go to a higher centre']
/** Quick picks for the admission date, so the common answers are one tap. */
const DAY_OFFSETS = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
]
const isoDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)

/** Confirm an admission (date, department, who to ask for) or decline with a reason the patient sees. */
export function RespondSheet({ request: r, decision, onClose, onDone }) {
  const { toast, bump } = usePanel()
  const [form, setForm] = useState({ admitDate: r.preferredDate || isoDay(1), department: r.speciality || '', contactPerson: '', contactPhone: '', message: '' })
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const accept = decision === 'accept'
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const send = async () => {
    setBusy(true)
    setError('')
    setFieldErrors({})
    try {
      const body = accept ? { decision: 'accept', ...form } : { decision: 'decline', reason: [reason, note.trim()].filter(Boolean).join(' — ') }
      const next = await hospitalApi.respond(r.id, body)
      toast({
        tone: accept ? 'success' : 'info',
        title: accept ? 'Admission confirmed' : 'Request declined',
        text: accept ? `${r.patient?.name} has been told to come on ${form.admitDate}.` : 'The patient has been told to try another hospital.',
      })
      bump()
      onDone?.(next)
      onClose()
    } catch (e) {
      setError(e.message)
      setFieldErrors(e.fieldErrors || {})
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={accept ? 'Confirm admission' : 'Decline request'}
      footer={
        <>
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Back
          </Button>
          <Button variant={accept ? 'success' : 'primary'} className="flex-1" loading={busy} icon={accept ? Check : X} onClick={send} disabled={accept ? !form.admitDate : !reason && !note.trim()}>
            {accept ? 'Confirm admission' : 'Decline'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl bg-ink-50 p-3">
          <PatientChip name={r.patient?.name} />
          <div className="min-w-0">
            <p className="font-semibold text-ink-900">{r.patient?.name}</p>
            <p className="truncate text-xs text-ink-500">
              {r.code} · {r.speciality || 'General'} · {r.urgency}
            </p>
          </div>
        </div>
        {accept ? (
          <>
            <div>
              <span className="mb-1.5 block text-sm font-semibold text-ink-800">Come in on</span>
              <div className="mb-2 flex flex-wrap gap-2">
                {DAY_OFFSETS.map((d) => {
                  const value = isoDay(d.days)
                  return (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, admitDate: value }))}
                      aria-pressed={form.admitDate === value}
                      className={cn('h-9 rounded-xl border px-3 text-sm font-semibold', form.admitDate === value ? 'border-success bg-success-soft text-success' : 'border-ink-200 text-ink-700')}
                    >
                      {d.label}
                    </button>
                  )
                })}
              </div>
              <Field type="date" name="admitDate" value={form.admitDate} onChange={set('admitDate')} error={fieldErrors.admitDate} hint={r.preferredDate ? `The patient asked for ${r.preferredDate}` : 'The patient gave no preferred date'} />
            </div>
            <Field label="Department" name="department" value={form.department} onChange={set('department')} placeholder="e.g. Cardiology" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Who to ask for" name="contactPerson" value={form.contactPerson} onChange={set('contactPerson')} placeholder="e.g. Sr. Latha, PM-JAY desk" />
              <Field label="Desk phone" name="contactPhone" value={form.contactPhone} onChange={set('contactPhone')} error={fieldErrors.contactPhone} placeholder="Leave empty to use the hospital number" />
            </div>
            <Field
              as="textarea"
              rows={2}
              label="What to bring / where to come (optional)"
              name="message"
              placeholder="e.g. Report at the PM-JAY desk at 9am with the card, referral letter and earlier reports"
              value={form.message}
              onChange={set('message')}
              maxLength={500}
            />
          </>
        ) : (
          <>
            <div>
              <span className="mb-1.5 block text-sm font-semibold text-ink-800">Reason</span>
              <div className="flex flex-wrap gap-2">
                {DECLINE_REASONS.map((x) => (
                  <button key={x} type="button" onClick={() => setReason(reason === x ? '' : x)} aria-pressed={reason === x} className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold', reason === x ? 'border-emergency-500 bg-emergency-50 text-emergency-800' : 'border-ink-200 text-ink-700')}>
                    {x}
                  </button>
                ))}
              </div>
            </div>
            <Field as="textarea" rows={2} label="Anything else? (shown to the patient)" name="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} error={fieldErrors.reason} />
          </>
        )}
        {error ? <Alert>{error}</Alert> : null}
      </div>
    </Sheet>
  )
}

/** The patient arrived (admitted), or has been discharged (completed). */
export function AdvanceSheet({ request: r, to, onClose, onDone }) {
  const { toast, bump } = usePanel()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const admit = to === 'admitted'
  const send = async () => {
    setBusy(true)
    setError('')
    try {
      const next = admit ? await hospitalApi.admitted(r.id) : await hospitalApi.complete(r.id)
      toast({ tone: 'success', title: admit ? 'Marked admitted' : 'Marked discharged', text: `${r.patient?.name} · ${r.code}` })
      bump()
      onDone?.(next)
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={admit ? 'Mark admitted' : 'Mark discharged'}
      footer={
        <>
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Back
          </Button>
          <Button variant="success" className="flex-1" icon={admit ? BedDouble : Stethoscope} loading={busy} onClick={send}>
            {admit ? 'Yes, admitted' : 'Yes, discharged'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-600">
        {admit
          ? `Confirm that ${r.patient?.name} has come in and been admitted${r.response?.department ? ` to ${r.response.department}` : ''}. They'll be told in the app.`
          : `Confirm that ${r.patient?.name}'s treatment is finished and they have been discharged. The request moves to your history.`}
      </p>
      {error ? <Alert className="mt-3">{error}</Alert> : null}
    </Sheet>
  )
}
