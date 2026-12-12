import { useCallback, useEffect, useMemo, useState } from 'react'
import { Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { rolesApi } from '../../services/adminApi'
import { Alert, Badge, Btn, Card, Field, Modal, PageHeader, Spinner } from '../../components/common/ui'

const PERMISSION_LABELS = {
  'staff.write': 'Edit staff',
  'roles.write': 'Manage roles',
}

const actionLabel = (permission) => {
  if (PERMISSION_LABELS[permission]) return PERMISSION_LABELS[permission]
  const action = permission.split('.').slice(1).join(' ')
  return action.charAt(0).toUpperCase() + action.slice(1)
}

function RoleForm({ open, editing, groups, canGrant, onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', description: '', permissions: [] })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const knownPermissions = useMemo(() => new Set(groups.flatMap((g) => g.permissions)), [groups])

  useEffect(() => {
    if (!open) return
    setErrors({})
    setMessage('')
    if (editing) {
      const cleaned = [...new Set((editing.permissions || []).filter((p) => !knownPermissions.size || knownPermissions.has(p)))]
      setForm({ name: editing.name || '', description: editing.description ?? '', permissions: cleaned })
    } else {
      setForm({ name: '', description: '', permissions: [] })
    }
  }, [open, editing, knownPermissions])

  const toggle = (permission) => {
    if (!canGrant(permission)) return
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(permission)
        ? f.permissions.filter((p) => p !== permission)
        : [...f.permissions, permission],
    }))
  }

  const toggleGroup = (group) => {
    const grantable = group.permissions.filter((p) => canGrant(p))
    if (!grantable.length) return
    const all = grantable.every((p) => form.permissions.includes(p))
    setForm((f) => ({
      ...f,
      permissions: all
        ? f.permissions.filter((p) => !grantable.includes(p))
        : [...new Set([...f.permissions, ...grantable])],
    }))
  }

  const save = async (e) => {
    e.preventDefault()
    const trimmedName = form.name.trim()
    if (trimmedName.length < 2) {
      setErrors({ name: 'Enter a role name' })
      return
    }
    if (!/[a-z0-9]/i.test(trimmedName)) {
      setErrors({ name: 'Use letters or numbers' })
      return
    }

    setBusy(true)
    setErrors({})
    setMessage('')
    const payload = {
      name: trimmedName,
      description: form.description.trim(),
      permissions: [...new Set(form.permissions.filter((p) => !knownPermissions.size || knownPermissions.has(p)))],
    }
    try {
      if (editing) await rolesApi.update(editing.id, payload)
      else await rolesApi.create(payload)
      onSaved()
    } catch (err) {
      setErrors(err.fieldErrors || {})
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const permissionError =
    errors.permissions || Object.entries(errors).find(([key]) => key.startsWith('permissions.'))?.[1]

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? `Edit role: ${editing.name}` : 'New role'}
      footer={
        <>
          <Btn variant="secondary" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" form="role-form" loading={busy}>Save role</Btn>
        </>
      }
    >
      <form id="role-form" onSubmit={save} className="space-y-4" noValidate>
        <Alert>{message}</Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} />
          <Field label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} error={errors.description} />
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink-700">Permissions ({form.permissions.length})</legend>
          {permissionError ? <p className="mb-2 text-xs text-danger">{permissionError}</p> : null}
          <div className="divide-y divide-ink-100 rounded-lg border border-ink-200">
            {groups.map((group) => {
              const grantable = group.permissions.filter((p) => canGrant(p))
              const all = grantable.length > 0 && grantable.every((p) => form.permissions.includes(p))
              return (
                <div key={group.key} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2.5">
                  <label className="flex w-48 items-center gap-2 text-sm font-semibold text-ink-900">
                    <input
                      type="checkbox"
                      checked={all}
                      disabled={!grantable.length}
                      onChange={() => toggleGroup(group)}
                      className="h-4 w-4 accent-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    {group.label}
                  </label>
                  {group.permissions.map((p) => {
                    const allowed = canGrant(p)
                    return (
                      <label
                        key={p}
                        title={allowed ? undefined : 'Your role does not include this permission'}
                        className={`flex items-center gap-1.5 text-sm ${allowed ? 'text-ink-600' : 'cursor-not-allowed text-ink-400'}`}
                      >
                        <input
                          type="checkbox"
                          checked={form.permissions.includes(p)}
                          disabled={!allowed}
                          onChange={() => toggle(p)}
                          className="h-4 w-4 accent-brand-600 disabled:cursor-not-allowed"
                        />
                        {actionLabel(p)}
                      </label>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}

export default function RolesPage() {
  const { can, admin, isSuperAdmin, reload } = useAdminAuth()
  const [roles, setRoles] = useState([])
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [deletingId, setDeletingId] = useState(null)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const [modal, setModal] = useState({ open: false, editing: null })

  const load = useCallback(() => {
    setLoading(true)
    setLoadError('')
    Promise.all([rolesApi.list(), rolesApi.permissions()])
      .then(([r, p]) => {
        setRoles(r.data || [])
        setGroups(p.data || [])
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(load, [load])

  const remove = async (role) => {
    if (deletingId || role.staffCount > 0) return
    if (!window.confirm(`Delete the role "${role.name}"?`)) return
    setDeletingId(role.id)
    setNotice({ tone: 'success', text: '' })
    try {
      await rolesApi.remove(role.id)
      setNotice({ tone: 'success', text: 'Role deleted.' })
      load()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="A role is a set of permissions. Give each staff member one role."
        actions={
          can('roles.write') ? (
            <Btn
              icon={Plus}
              onClick={() => {
                setNotice({ tone: 'success', text: '' })
                setModal({ open: true, editing: null })
              }}
            >
              New role
            </Btn>
          ) : null
        }
      />
      <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      {loading ? (
        <Spinner />
      ) : loadError ? (
        <div className="space-y-3">
          <Alert>{loadError}</Alert>
          <Btn variant="secondary" onClick={load}>Retry</Btn>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => {
            const locked = Boolean(role.isSystem || role.locked)
            const isOwnRole = Boolean(admin?.role?.id) && !isSuperAdmin && String(admin.role.id) === String(role.id)
            const canDelete = role.staffCount === 0
            return (
              <Card key={role.id} className="flex flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-1.5 font-semibold text-ink-900">
                      {locked ? <Lock size={14} className="text-ink-400" aria-label="Protected role" /> : null}
                      {role.name}
                    </h2>
                    <p className="mt-0.5 text-sm text-ink-500">{role.description || '—'}</p>
                  </div>
                  <Badge tone="gray">{role.staffCount} staff</Badge>
                </div>
                <p className="mt-3 flex-1 text-sm text-ink-600">
                  {role.isSystem
                    ? 'Every permission, always.'
                    : `${role.permissions.length} permission${role.permissions.length === 1 ? '' : 's'}${locked ? ' · Partner role (locked)' : ''}`}
                </p>
                {can('roles.write') && !locked ? (
                  <div className="mt-3 flex gap-1 border-t border-ink-100 pt-3">
                    <Btn
                      variant="ghost"
                      icon={Pencil}
                      disabled={isOwnRole}
                      title={isOwnRole ? 'You cannot edit your own role' : undefined}
                      onClick={() => {
                        setNotice({ tone: 'success', text: '' })
                        setModal({ open: true, editing: role })
                      }}
                    >
                      Edit
                    </Btn>
                    <Btn
                      variant="ghost"
                      icon={Trash2}
                      loading={deletingId === role.id}
                      disabled={!canDelete || Boolean(deletingId)}
                      title={!canDelete ? `Move the ${role.staffCount} staff member(s) to another role before deleting` : undefined}
                      onClick={() => remove(role)}
                    >
                      Delete
                    </Btn>
                  </div>
                ) : null}
              </Card>
            )
          })}
        </div>
      )}
      <RoleForm
        open={modal.open}
        editing={modal.editing}
        groups={groups}
        canGrant={can}
        onClose={() => setModal({ open: false, editing: null })}
        onSaved={() => {
          setNotice({ tone: 'success', text: 'Role saved. Staff with this role get the change on their next request.' })
          setModal({ open: false, editing: null })
          reload()
          load()
        }}
      />
    </>
  )
}
