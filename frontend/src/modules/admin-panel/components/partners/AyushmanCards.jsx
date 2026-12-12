import { useCallback, useEffect, useState } from 'react'
import { Check, ExternalLink, FileText, X } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { ayushmanApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { DataTable, SearchBox } from '../common/DataTable'
import { Alert, Badge, Btn, Field, Modal, Spinner, Tabs, formatDateTime } from '../common/ui'

/**
 * Customers' Ayushman (PM-JAY) cards: the review queue inside Admin → KYC.
 *
 * Which documents are asked for is not fixed here — they are the document
 * types with role "Customer" in the Document types tab, so adding "Aadhaar"
 * there makes it appear in the User app and in this queue. A card is verified
 * only when every required type is approved; only then can the customer ask a
 * hospital for admission.
 */

const CARD_STATE = {
  pending: ['To review', 'amber'],
  approved: ['Approved', 'green'],
  rejected: ['Rejected', 'red'],
}
const PERSON_STATE = {
  none: ['Not sent', 'gray'],
  pending: ['Waiting for review', 'amber'],
  verified: ['Verified', 'green'],
  rejected: ['Needs a new photo', 'red'],
}

export const CardStatusBadge = ({ status }) => <Badge tone={PERSON_STATE[status]?.[1]}>{PERSON_STATE[status]?.[0] ?? status}</Badge>

/** Photo thumbnail; PDFs (which an <img> can't show) fall back to an icon. */
function Thumb({ url }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <FileText className="text-ink-400" aria-hidden="true" />
  return <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
}

/** One card, full size, with the decision buttons. */
function CardDetail({ id, onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [card, setCard] = useState(null)
  const [state, setState] = useState({ busy: false, error: '' })
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')

  const load = useCallback(() => ayushmanApi.get(id).then((r) => setCard(r.data)).catch((e) => setState({ busy: false, error: e.message })), [id])
  useEffect(() => {
    load()
  }, [load])

  const decide = async (body) => {
    setState({ busy: true, error: '' })
    try {
      const res = await ayushmanApi.review(id, body)
      setCard(res.data)
      setState({ busy: false, error: '' })
      setRejecting(false)
      setReason('')
      onChanged?.()
    } catch (err) {
      setState({ busy: false, error: err.fieldErrors?.reason || err.message })
    }
  }

  const canReview = can('kyc.approve')
  const url = card?.file ? ayushmanApi.fileUrl(card.file) : null
  const [label, tone] = CARD_STATE[card?.status] || ['', 'gray']

  return (
    <Modal
      open
      onClose={onClose}
      title="Ayushman card"
      size="lg"
      footer={
        card ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <CardStatusBadge status={card.cardStatus} />
            <div className="flex gap-2">
              <Btn variant="secondary" onClick={onClose}>Close</Btn>
              {canReview && card.status !== 'rejected' ? <Btn variant="secondary" icon={X} onClick={() => setRejecting((r) => !r)}>Reject</Btn> : null}
              {canReview && card.status !== 'approved' ? <Btn icon={Check} loading={state.busy} onClick={() => decide({ decision: 'approve' })}>Verify card</Btn> : null}
            </div>
          </div>
        ) : null
      }
    >
      {!card ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <div className="space-y-4">
          <Alert tone="danger">{state.error}</Alert>
          <div className="flex flex-wrap items-start gap-4">
            <a
              href={url || undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={url ? 'Open the card in a new tab' : undefined}
              className="flex h-40 w-56 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-100"
            >
              {url ? <Thumb key={url} url={url} /> : <FileText className="text-ink-300" />}
            </a>
            <dl className="grid min-w-0 flex-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {[
                ['Customer', card.user?.name || 'No name yet'],
                ['Phone', <span key="ph" className="tabular-nums">{card.user?.phone}</span>],
                ['Name on the card', card.holderName || '—'],
                ['PM-JAY / card number', <span key="n" className="tabular-nums">{card.number || '—'}</span>],
                ['Document', <Badge key="d" tone={tone}>{label}</Badge>],
                ['Sent', formatDateTime(card.submittedAt || card.createdAt)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">{k}</dt>
                  <dd className="mt-0.5 text-sm text-ink-900">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {card.rejectionReason ? <Alert tone="danger">Rejected: {card.rejectionReason}</Alert> : null}
          {url ? (
            <Btn variant="ghost" icon={ExternalLink} onClick={() => window.open(url, '_blank', 'noopener')}>Open the full-size card</Btn>
          ) : (
            <Alert tone="info">The customer sent this without a photo.</Alert>
          )}
          {card.documents?.length > 1 ? (
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">Everything this customer sent</p>
              <ul className="space-y-1 text-sm">
                {card.documents.map((d) => (
                  <li key={d.type} className="flex items-center justify-between gap-2 rounded-md border border-ink-200 px-3 py-2">
                    <span>{d.title}{d.required ? '' : <span className="ml-2 text-xs text-ink-400">Optional</span>}</span>
                    <Badge tone={CARD_STATE[d.state]?.[1] || 'gray'}>{CARD_STATE[d.state]?.[0] || (d.state === 'missing' ? 'Not sent' : d.state)}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {rejecting ? (
            <div className="flex items-end gap-2">
              <Field
                className="flex-1"
                label="What should the customer fix?"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. The number on the card is blurred — retake the photo in good light"
              />
              <Btn variant="danger" className="h-10" loading={state.busy} disabled={!reason.trim()} onClick={() => decide({ decision: 'reject', reason: reason.trim() })}>
                Reject card
              </Btn>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  )
}

/** The queue: cards waiting, approved and rejected. */
export default function AyushmanCards() {
  const [status, setStatus] = useState('pending')
  const fetcher = useCallback((q) => ayushmanApi.list({ ...q, ...(status ? { status } : {}) }), [status])
  const list = useList(fetcher)
  const [openId, setOpenId] = useState(null)
  const columns = [
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-ink-900">{r.user?.name || 'No name yet'}</p>
          <p className="text-xs text-ink-500 tabular-nums">{r.user?.phone}</p>
        </div>
      ),
    },
    { key: 'holder', header: 'Name on the card', render: (r) => r.holderName || '—' },
    { key: 'number', header: 'Card number', className: 'tabular-nums', render: (r) => r.number || '—' },
    { key: 'doc', header: 'Document', render: (r) => <Badge tone={CARD_STATE[r.status]?.[1]}>{CARD_STATE[r.status]?.[0] ?? r.status}</Badge> },
    { key: 'card', header: 'Card', render: (r) => <CardStatusBadge status={r.user?.ayushman?.status || 'none'} /> },
    { key: 'when', header: 'Sent', className: 'whitespace-nowrap', render: (r) => formatDateTime(r.submittedAt || r.createdAt) },
    {
      key: 'open',
      header: <span className="sr-only">Open</span>,
      className: 'text-right',
      render: (r) => <Btn variant="secondary" onClick={() => setOpenId(r.id)}>{r.status === 'pending' ? 'Review' : 'Open'}</Btn>,
    },
  ]
  return (
    <>
      <Tabs
        value={status}
        onChange={setStatus}
        tabs={[
          { key: 'pending', label: 'Waiting for review' },
          { key: 'approved', label: 'Verified' },
          { key: 'rejected', label: 'Sent back' },
          { key: '', label: 'All' },
        ]}
      />
      <div className="mb-4">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search name, phone or card number" />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        loading={list.loading}
        error={list.error}
        meta={list.meta}
        page={list.page}
        onPage={list.setPage}
        empty={status === 'pending' ? 'No cards to check. 🎉' : 'Nothing here.'}
      />
      {openId ? <CardDetail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} /> : null}
    </>
  )
}
