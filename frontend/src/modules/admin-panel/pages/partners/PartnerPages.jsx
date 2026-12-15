import { useCallback, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { kycDocTypesApi, partnersApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { useEditor } from '../../hooks/useEditor'
import { DataTable, SearchBox } from '../../components/common/DataTable'
import { Alert, Badge, Btn, Field, Modal, PageHeader, Switch, Tabs, formatDateTime } from '../../components/common/ui'
import PartnerDetail, { ROLE_LABELS, STATUS, StatusBadge } from '../../components/partners/PartnerDetail'
import AyushmanCards from '../../components/partners/AyushmanCards'

const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))
/** Document types are also set up for customers — that is where the Ayushman card is defined. */
const DOC_TYPE_OPTIONS = [...ROLE_OPTIONS, { value: 'customer', label: 'Customer (Ayushman card)' }]

/** Extra column per role: what identifies them at a glance. */
const roleSummary = (p) => {
  const d = p.details || {}
  if (p.role === 'driver') return d.vehicle?.plate ? `${d.vehicle.type?.toUpperCase()} · ${d.vehicle.plate}` : '—'
  if (p.role === 'medicine_delivery') return d.vehicle?.plate ? `${(d.vehicle.kind || 'bike').toUpperCase()} · ${d.vehicle.plate}` : '—'
  if (p.role === 'vendor') return d.ownerName ? `Owner: ${d.ownerName}` : '—'
  if (p.role === 'blood_bank') return d.licenceNo ? `Licence ${d.licenceNo}` : '—'
  if (p.role === 'hospital') return d.registrationNo ? `Reg. ${d.registrationNo}${d.ayushman?.hospitalCode ? ` · PM-JAY ${d.ayushman.hospitalCode}` : ''}` : '—'
  if (p.role === 'lab') return d.registrationNo ? `Reg. ${d.registrationNo}${d.accreditation ? ` · NABL ${d.accreditation}` : ''}` : '—'
  return d.title || '—'
}

function PartnerTable({ params, empty, showRole }) {
  const fetcher = useCallback((q) => partnersApi.list({ ...q, ...params }), [params])
  const list = useList(fetcher)
  const [openId, setOpenId] = useState(null)
  const columns = [
    {
      key: 'name',
      header: 'Partner',
      render: (r) => (
        <div>
          <p className="font-medium text-ink-900">{r.displayName || 'Not filled in yet'}</p>
          <p className="text-xs text-ink-500 tabular-nums">Login: {r.user?.phone}</p>
        </div>
      ),
    },
    ...(showRole ? [{ key: 'role', header: 'Type', render: (r) => ROLE_LABELS[r.role] }] : []),
    { key: 'summary', header: 'Details', render: roleSummary },
    { key: 'place', header: 'City', render: (r) => [r.area, r.city].filter(Boolean).join(', ') || '—' },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div>
          <StatusBadge status={r.status} />
          {r.progress ? <p className="mt-1 text-xs text-ink-500">Stopped at: {r.progress.label}</p> : null}
        </div>
      ),
    },
    {
      key: 'when',
      header: params.status === 'pending' ? 'Waiting since' : params.status === 'draft' ? 'Last activity' : 'Joined',
      className: 'whitespace-nowrap',
      render: (r) => formatDateTime(params.status === 'pending' ? r.submittedAt : params.status === 'draft' ? r.updatedAt : r.createdAt),
    },
    { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (r) => <Btn variant="secondary" onClick={() => setOpenId(r.id)}>{r.status === 'pending' ? 'Review' : 'Open'}</Btn> },
  ]
  return (
    <>
      <div className="mb-4">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search name, phone, city, vehicle no." />
      </div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty={empty} />
      {openId ? <PartnerDetail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} /> : null}
    </>
  )
}

const STATUS_TABS = ['approved', 'pending', 'rejected', 'draft', 'suspended']
// Medicine vendors have no "Needs changes" tab; sent-back pharmacies still show under All
// and in KYC queue → Sent back.
const HIDDEN_STATUS_TABS = { vendor: ['rejected'] }

/** Drivers & fleet / Medicine vendors / Nurses & caretakers. */
export function PartnersPage({ role, title, description }) {
  const [status, setStatus] = useState('')
  const params = { role, ...(status ? { status } : {}) }
  const statusTabs = STATUS_TABS.filter((s) => !HIDDEN_STATUS_TABS[role]?.includes(s))
  return (
    <>
      <PageHeader title={title} description={description} />
      <Tabs value={status} onChange={setStatus} tabs={[{ key: '', label: 'All' }, ...statusTabs.map((s) => ({ key: s, label: STATUS[s][0] }))]} />
      <PartnerTable key={`${role}-${status}`} params={params} empty="Nobody here yet." />
    </>
  )
}

const EMPTY_TYPE = { role: 'driver', code: '', title: '', description: '', numberLabel: '', needsExpiry: false, photoOptional: false, required: true, active: true, sortOrder: 0 }

function DocTypesManager() {
  const { can } = useAdminAuth()
  const canWrite = can('kyc.approve')
  const [role, setRole] = useState('driver')
  const fetcher = useCallback((q) => kycDocTypesApi.list({ ...q, role, sort: 'sortOrder', limit: 100 }), [role])
  const list = useList(fetcher)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const ed = useEditor({ api: kycDocTypesApi, empty: { ...EMPTY_TYPE, role }, onSaved: (text) => { setNotice({ tone: 'success', text }); list.reload() } })
  const remove = async (row) => {
    if (!window.confirm(`Delete “${row.title}”? Partners stop seeing it; to pause it, switch it off instead.`)) return
    try {
      await kycDocTypesApi.remove(row.id)
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }
  const columns = [
    { key: 'title', header: 'Document', render: (r) => (<div><p className="font-medium text-ink-900">{r.title}</p><p className="text-xs text-ink-500">{r.description}</p></div>) },
    {
      key: 'asks',
      header: 'Asks for',
      render: (r) => {
        const asks = [r.numberLabel || null, r.needsExpiry ? 'Expiry date' : null].filter(Boolean)
        return asks.length ? [...asks, r.photoOptional ? 'Photo optional' : null].filter(Boolean).join(' · ') : 'File only'
      },
    },
    { key: 'req', header: '', render: (r) => <div className="flex gap-1">{r.required ? <Badge tone="blue">Required</Badge> : <Badge>Optional</Badge>}{!r.active ? <Badge>Off</Badge> : null}</div> },
    { key: 'code', header: 'Code', render: (r) => <code className="text-xs text-ink-600">{r.code}</code> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label={`Edit ${r.title}`} onClick={() => ed.openEdit(r)} />
            <Btn variant="ghost" icon={Trash2} aria-label={`Delete ${r.title}`} onClick={() => remove(r)} />
          </div>
        ) : null,
    },
  ]
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <select aria-label="Partner type" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
          {DOC_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.value === 'customer' ? o.label : `${o.label}s`}</option>)}
        </select>
        {canWrite ? <Btn icon={Plus} onClick={() => ed.openNew()}>Add document</Btn> : null}
      </div>
      <div className="mb-3"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={null} empty="No documents asked for." />
      <Modal
        open={ed.open}
        onClose={ed.close}
        title={ed.editing ? `Edit ${ed.editing.title}` : 'Add document'}
        footer={<><Btn variant="secondary" onClick={ed.close}>Cancel</Btn><Btn loading={ed.busy} onClick={() => ed.save()}>Save</Btn></>}
      >
        <div className="space-y-4">
          <Alert>{Object.keys(ed.errors).length ? '' : ed.message}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="For" as="select" value={ed.form.role} onChange={ed.set('role')} disabled={Boolean(ed.editing)}>
              {DOC_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.value === 'customer' ? o.label : `${o.label}s`}</option>)}
            </Field>
            <Field label="Code" value={ed.form.code} onChange={ed.set('code')} error={ed.errors.code} hint="Short permanent id, e.g. fitness" disabled={Boolean(ed.editing)} />
          </div>
          <Field label="Title" value={ed.form.title} onChange={ed.set('title')} error={ed.errors.title} />
          <Field label="Help text shown to the partner" as="textarea" rows={2} value={ed.form.description} onChange={ed.set('description')} error={ed.errors.description} />
          <Field label="Number to ask for (optional)" value={ed.form.numberLabel} onChange={ed.set('numberLabel')} error={ed.errors.numberLabel} hint="e.g. Licence number. Leave empty to ask for the file only." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display order" type="number" value={ed.form.sortOrder} onChange={ed.set('sortOrder')} />
          </div>
          <Switch label="Ask for an expiry date" checked={ed.form.needsExpiry} onChange={ed.set('needsExpiry')} />
          <Switch
            label="Photo optional"
            description="Partners can send just the number or expiry date. Has no effect when neither is asked for."
            checked={ed.form.photoOptional}
            onChange={ed.set('photoOptional')}
          />
          <Switch label="Required before approval" checked={ed.form.required} onChange={ed.set('required')} />
          <Switch label="Active" description="Switched-off documents are no longer asked for." checked={ed.form.active} onChange={ed.set('active')} />
        </div>
      </Modal>
    </>
  )
}

/** KYC queue: partners waiting for review, plus customers' Ayushman cards. */
export function KycQueuePage() {
  const [tab, setTab] = useState('pending')
  return (
    <>
      <PageHeader
        title="KYC queue"
        description="Check partners’ documents, then approve the partner — they can start work straight away. Customers’ Ayushman cards are verified here too; what is asked for is set in Document types."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'pending', label: 'Waiting for review' },
          { key: 'rejected', label: 'Sent back' },
          { key: 'ayushman', label: 'Ayushman cards' },
          { key: 'types', label: 'Document types' },
        ]}
      />
      {tab === 'types' ? (
        <DocTypesManager />
      ) : tab === 'ayushman' ? (
        <AyushmanCards />
      ) : (
        <PartnerTable key={tab} params={{ status: tab }} showRole empty={tab === 'pending' ? 'Nothing to review. 🎉' : 'Nobody is fixing documents right now.'} />
      )}
    </>
  )
}
