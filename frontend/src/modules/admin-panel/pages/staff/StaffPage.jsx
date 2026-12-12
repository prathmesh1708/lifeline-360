import { useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { catalogApi, rolesApi, staffApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { DataTable, SearchBox } from '../../components/common/DataTable'
import { Alert, Badge, Btn, Field, Modal, PageHeader, formatDateTime } from '../../components/common/ui'
import { PASSWORD_HINT } from '../../constants'

const EMPTY = { name: '', email: '', phone: '', role: '', password: '', status: 'active', place: '' }
/** Partner roles need a lab / blood bank / hospital to work for. */
const SCOPED = {
  lab_staff: { kind: 'lab', list: 'labs', label: 'Laboratory' },
  blood_bank_staff: { kind: 'blood_bank', list: 'blood-banks', label: 'Blood bank' },
  hospital_staff: { kind: 'hospital', list: 'hospitals', label: 'Hospital' },
}

function StaffForm({ open, editing, roles, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setMessage('')
    setForm(editing ? { ...EMPTY, ...editing, role: editing.role?.id ?? '', password: '', place: editing.scope?.code ?? '' } : EMPTY)
  }, [open, editing])
  const scoped = SCOPED[roles.find((r) => (r.id ?? r._id) === form.role)?.key]
  const [places, setPlaces] = useState([])
  useEffect(() => {
    if (!scoped) return setPlaces([])
    catalogApi(scoped.list).list({ limit: 200 }).then((r) => setPlaces(r.data)).catch(() => setPlaces([]))
  }, [scoped?.list]) // eslint-disable-line react-hooks/exhaustive-deps
  const scope = scoped ? (form.place ? { kind: scoped.kind, code: form.place } : undefined) : null

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setMessage('')
    try {
      if (editing) {
        const body = { name: form.name, phone: form.phone, role: form.role, status: form.status, scope }
        if (form.password) body.password = form.password
        await staffApi.update(editing.id, body)
      } else {
        await staffApi.create({ name: form.name, email: form.email, phone: form.phone, role: form.role, password: form.password, scope })
      }
      onSaved()
    } catch (err) {
      setErrors(err.fieldErrors || {})
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit staff member' : 'Add staff member'}
      footer={
        <>
          <Btn variant="secondary" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" form="staff-form" loading={busy}>{editing ? 'Save' : 'Add'}</Btn>
        </>
      }
    >
      <form id="staff-form" onSubmit={save} className="space-y-4" noValidate>
        <Alert>{message}</Alert>
        <Field label="Full name" value={form.name} onChange={set('name')} error={errors.name} />
        <Field label="Email" type="email" value={form.email} onChange={set('email')} error={errors.email} disabled={Boolean(editing)} hint={editing ? 'Email cannot be changed.' : undefined} />
        <Field label="Phone (optional)" value={form.phone} onChange={set('phone')} error={errors.phone} />
        <Field label="Role" as="select" value={form.role} onChange={set('role')} error={errors.role}>
          <option value="">Choose a role</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </Field>
        {scoped ? (
          <Field label={scoped.label} as="select" value={form.place} onChange={set('place')} error={errors.scope} hint="They’ll only see this place’s work.">
            <option value="">Choose…</option>
            {places.map((p) => <option key={p.code} value={p.code}>{p.name}{p.city ? ` · ${p.city}` : ''}</option>)}
          </Field>
        ) : null}
        {editing ? (
          <Field label="Status" as="select" value={form.status} onChange={set('status')} error={errors.status}>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </Field>
        ) : null}
        <Field
          label={editing ? 'New password (leave empty to keep)' : 'Temporary password'}
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={errors.password}
          hint={PASSWORD_HINT}
        />
      </form>
    </Modal>
  )
}

export default function StaffPage() {
  const { can, admin } = useAdminAuth()
  const list = useList(staffApi.list)
  const [roles, setRoles] = useState([])
  const [modal, setModal] = useState({ open: false, editing: null })
  const [notice, setNotice] = useState({ tone: 'success', text: '' })

  useEffect(() => {
    rolesApi.list().then((res) => setRoles(res.data)).catch(() => {})
  }, [])

  const remove = async (row) => {
    if (!window.confirm(`Remove ${row.name}? They will be signed out immediately.`)) return
    try {
      await staffApi.remove(row.id)
      setNotice({ tone: 'success', text: `${row.name} was removed.` })
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }

  const columns = [
    { key: 'name', header: 'Name', render: (r) => (<div><p className="font-medium text-ink-900">{r.name}</p><p className="text-xs text-ink-500">{r.email}</p></div>) },
    { key: 'role', header: 'Role', render: (r) => (r.scope ? `${r.role?.name} · ${r.scope.name}` : r.role?.name) },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'active' ? 'green' : 'gray'}>{r.status}</Badge> },
    { key: '2fa', header: '2-step', render: (r) => (r.twoFactorEnabled ? <Badge tone="blue">On</Badge> : <span className="text-ink-400">Off</span>) },
    { key: 'lastLoginAt', header: 'Last sign-in', render: (r) => formatDateTime(r.lastLoginAt) },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        can('staff.write') ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} onClick={() => setModal({ open: true, editing: r })} aria-label={`Edit ${r.name}`} />
            {r.id !== admin.id ? <Btn variant="ghost" icon={Trash2} onClick={() => remove(r)} aria-label={`Remove ${r.name}`} /> : null}
          </div>
        ) : null,
    },
  ]

  return (
    <>
      <PageHeader
        title="Admin staff"
        description="People who can sign in to this panel. What they see depends on their role."
        actions={can('staff.write') ? <Btn icon={Plus} onClick={() => setModal({ open: true, editing: null })}>Add staff</Btn> : null}
      />
      <div className="mb-4 space-y-3">
        <Alert tone={notice.tone}>{notice.text}</Alert>
        <div className="flex flex-wrap gap-2">
          <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search name, email, phone" />
          <select aria-label="Filter by role" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={list.filters.role || ''} onChange={(e) => list.setFilter('role', e.target.value)}>
            <option value="">All roles</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      </div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} />
      <StaffForm
        open={modal.open}
        editing={modal.editing}
        roles={roles}
        onClose={() => setModal({ open: false, editing: null })}
        onSaved={() => {
          setNotice({ tone: 'success', text: modal.editing ? 'Changes saved.' : 'Staff member added.' })
          setModal({ open: false, editing: null })
          list.reload()
        }}
      />
    </>
  )
}
