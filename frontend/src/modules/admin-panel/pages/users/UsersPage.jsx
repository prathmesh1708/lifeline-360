import { useState } from 'react'
import { useAdminAuth } from '../../context/AuthContext'
import { usersApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { DataTable, SearchBox } from '../../components/common/DataTable'
import { Alert, Badge, Btn, Field, Modal, PageHeader, formatDateTime } from '../../components/common/ui'

const ROLE_LABELS = { customer: 'Customer', driver: 'Driver', medicine_delivery: 'Delivery rider', vendor: 'Vendor', caretaker: 'Caretaker', lab: 'Lab', blood_bank: 'Blood bank' }

const formatPhone = (phone) => phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2')

export default function UsersPage() {
  const { can } = useAdminAuth()
  const list = useList(usersApi.list)
  const [blocking, setBlocking] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })

  const setStatus = async (user, status, why = '') => {
    setBusy(true)
    try {
      await usersApi.setStatus(user.id, { status, reason: why })
      setNotice({ tone: 'success', text: `${user.name || formatPhone(user.phone)} is now ${status}.` })
      setBlocking(null)
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const columns = [
    { key: 'name', header: 'User', render: (r) => (<div><p className="font-medium text-ink-900">{r.name || 'No name yet'}</p><p className="text-xs text-ink-500 tabular-nums">{formatPhone(r.phone)}</p></div>) },
    { key: 'roles', header: 'Apps', render: (r) => <div className="flex flex-wrap gap-1">{r.roles.map((role) => <Badge key={role} tone="blue">{ROLE_LABELS[role] ?? role}</Badge>)}</div> },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'active' ? 'green' : 'red'}>{r.status}</Badge> },
    { key: 'createdAt', header: 'Joined', render: (r) => formatDateTime(r.createdAt) },
    { key: 'lastLoginAt', header: 'Last sign-in', render: (r) => formatDateTime(r.lastLoginAt) },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        can('users.block') ? (
          r.status === 'blocked' ? (
            <Btn variant="secondary" onClick={() => setStatus(r, 'active')}>Unblock</Btn>
          ) : (
            <Btn variant="secondary" onClick={() => { setReason(''); setBlocking(r) }}>Block</Btn>
          )
        ) : null,
    },
  ]

  return (
    <>
      <PageHeader title="App users" description="Everyone who has signed in to the User, Driver or Partner app." />
      <div className="mb-4 space-y-3">
        <Alert tone={notice.tone}>{notice.text}</Alert>
        <div className="flex flex-wrap gap-2">
          <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search name, phone, email" />
          <select aria-label="Filter by app" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={list.filters.role || ''} onChange={(e) => list.setFilter('role', e.target.value)}>
            <option value="">All apps</option>
            {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Filter by status" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={list.filters.status || ''} onChange={(e) => list.setFilter('status', e.target.value)}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>
      </div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty="No users match." />

      <Modal
        open={Boolean(blocking)}
        onClose={() => setBlocking(null)}
        title="Block this user?"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setBlocking(null)}>Cancel</Btn>
            <Btn variant="danger" loading={busy} onClick={() => setStatus(blocking, 'blocked', reason)}>Block user</Btn>
          </>
        }
      >
        <p className="mb-4 text-sm text-ink-600">
          {blocking?.name || blocking?.phone} will be signed out of every app and cannot sign in again until unblocked.
        </p>
        <Field label="Reason (kept in the audit log)" as="textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </>
  )
}
