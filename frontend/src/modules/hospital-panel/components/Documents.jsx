import { useState } from 'react'
import { CheckCircle2, Clock, FileUp, FileWarning, Paperclip, Upload } from 'lucide-react'
import { cn } from '@/lib/cn'
import { partnerApi } from '../api'
import { Alert, Badge, Button, Field, Sheet } from './ui'

const STATE = {
  missing: { label: 'Not uploaded', tone: 'gray', icon: FileUp },
  pending: { label: 'Under review', tone: 'amber', icon: Clock },
  approved: { label: 'Verified', tone: 'green', icon: CheckCircle2 },
  rejected: { label: 'Re-upload needed', tone: 'red', icon: FileWarning },
  expired: { label: 'Expired', tone: 'red', icon: FileWarning },
}

function UploadSheet({ doc, onClose, onSaved }) {
  const [file, setFile] = useState(null)
  const [number, setNumber] = useState(doc.document?.number || '')
  const [expiryDate, setExpiryDate] = useState(doc.document?.expiryDate || '')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    setErrors({})
    try {
      onSaved(await partnerApi.uploadDocument(doc.type, { file, number, expiryDate }))
      onClose()
    } catch (e) {
      setErrors({ ...e.fieldErrors, _form: Object.keys(e.fieldErrors || {}).length ? '' : e.message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title={doc.title}
      footer={
        <>
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" loading={busy} onClick={save} icon={Upload}>
            Upload
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {doc.description ? <p className="text-sm text-ink-600">{doc.description}</p> : null}
        {doc.numberLabel ? <Field label={doc.numberLabel} required name="docNumber" value={number} onChange={(e) => setNumber(e.target.value)} error={errors.number} /> : null}
        {doc.needsExpiry ? <Field label="Valid until" required type="date" name="docExpiry" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} error={errors.expiryDate} /> : null}
        <label className={cn('flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition', file ? 'border-success/50 bg-success-soft' : errors.file ? 'border-emergency-300 bg-emergency-50' : 'border-ink-200 hover:border-ink-300 hover:bg-ink-50')}>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          {file ? <Paperclip className="size-6 text-success" /> : <FileUp className="size-6 text-ink-400" />}
          <span className="mt-2 text-sm font-semibold text-ink-800">{file ? file.name : 'Choose a photo or PDF'}</span>
          <span className="mt-0.5 text-xs text-ink-500">{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : `JPG, PNG, WebP or PDF · up to 5 MB${doc.photoOptional ? ' · optional for this document' : ''}`}</span>
        </label>
        {errors.file ? <p className="text-xs font-medium text-emergency-700">{errors.file}</p> : null}
        {errors._form ? <Alert>{errors._form}</Alert> : null}
      </div>
    </Sheet>
  )
}

/** The KYC checklist: every document type an admin set for hospitals, with its review state. */
export default function Documents({ documents = [], onChange, readOnly = false }) {
  const [open, setOpen] = useState(null)
  const [viewing, setViewing] = useState('')
  const view = async (id) => {
    setViewing(id)
    try {
      window.open(await partnerApi.fileUrl(id), '_blank', 'noopener')
    } finally {
      setViewing('')
    }
  }
  if (!documents.length) return <p className="py-6 text-center text-sm text-ink-500">No documents are needed right now.</p>
  return (
    <>
      <ul className="divide-y divide-ink-100">
        {documents.map((d) => {
          const s = STATE[d.state] || STATE.missing
          return (
            <li key={d.type} className="flex flex-wrap items-center gap-3 py-3.5">
              <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', d.state === 'approved' ? 'bg-success-soft text-success' : d.state === 'pending' ? 'bg-warning-soft text-warning' : ['rejected', 'expired'].includes(d.state) ? 'bg-emergency-50 text-emergency-600' : 'bg-ink-100 text-ink-500')}>
                <s.icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-900">
                  {d.title} {!d.required ? <span className="font-normal text-ink-400">(optional)</span> : null}
                </p>
                <p className="truncate text-xs text-ink-500">
                  {d.document?.number ? `${d.numberLabel}: ${d.document.number}` : d.description}
                  {d.document?.expiryDate ? ` · valid until ${d.document.expiryDate}` : ''}
                </p>
                {d.state === 'rejected' && d.document?.rejectionReason ? <p className="mt-1 text-xs font-medium text-emergency-700">Reviewer: {d.document.rejectionReason}</p> : null}
              </div>
              <div className="flex w-full items-center justify-between gap-2 pl-[52px] sm:w-auto sm:pl-0">
                <Badge tone={s.tone}>{s.label}</Badge>
                <div className="flex gap-1.5">
                  {d.document?.fileId ? (
                    <Button size="sm" variant="ghost" loading={viewing === d.document.fileId} onClick={() => view(d.document.fileId)}>
                      View
                    </Button>
                  ) : null}
                  {!readOnly ? (
                    <Button size="sm" variant={d.state === 'missing' || d.state === 'rejected' || d.state === 'expired' ? 'dark' : 'outline'} onClick={() => setOpen(d)}>
                      {d.state === 'missing' ? 'Upload' : 'Replace'}
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {open ? <UploadSheet doc={open} onClose={() => setOpen(null)} onSaved={onChange} /> : null}
    </>
  )
}
