import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useAdminAuth } from '../../context/AuthContext'
import { catalogApi, catalogMediaApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { useEditor } from '../../hooks/useEditor'
import { DataTable, SearchBox } from '../common/DataTable'
import { Alert, Badge, Btn, Field, Modal, Switch } from '../common/ui'
import ImageInput from '../common/ImageInput'

/**
 * Table + add/edit dialog for one catalogue list, driven by a field config
 * (see catalogConfig.js). Field types:
 *   text, textarea, number, money, boolean, select (options or ref), tags (comma list),
 *   lines (one per line), image, color, location (lat/lng), stock (blood groups),
 *   beds (hospital bed counts), packages (rows)
 */

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']
/** A hospital's bed counts, in the order they read (models/catalog Hospital.beds). */
export const BED_FIELDS = [
  { key: 'total', label: 'Beds in total', hint: 'Sanctioned' },
  { key: 'available', label: 'Free now', hint: 'Patients see this' },
  { key: 'icu', label: 'Free ICU', hint: 'Of the free beds' },
]
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

const blankFor = (f) => {
  if (f.default !== undefined) return f.default
  switch (f.type) {
    case 'boolean': return false
    case 'number': case 'money': return ''
    case 'location': return { lat: '', lng: '' }
    case 'stock': return Object.fromEntries(BLOOD_GROUPS.map((g) => [g, 0]))
    case 'beds': return Object.fromEntries(BED_FIELDS.map((b) => [b.key, 0]))
    case 'packages': return [{ code: 'p1', label: '', price: '', note: '' }]
    default: return ''
  }
}

/** Server value → form value. */
const toFormValue = (f, v) => {
  if (v === undefined || v === null) return blankFor(f)
  if (f.type === 'tags') return v.join(', ')
  if (f.type === 'lines') return v.join('\n')
  if (f.type === 'location') return { lat: v.lat ?? '', lng: v.lng ?? '' }
  if (f.type === 'stock' || f.type === 'beds') return { ...blankFor(f), ...v }
  return v
}

/** Form value → request body value. */
const toBodyValue = (f, v) => {
  if (f.type === 'tags') return v.split(',').map((x) => x.trim()).filter(Boolean)
  if (f.type === 'lines') return v.split('\n').map((x) => x.trim()).filter(Boolean)
  if (f.type === 'location') return v.lat === '' && v.lng === '' ? undefined : { lat: v.lat, lng: v.lng }
  return v
}

function useRefOptions(fields) {
  // A string key, so a new `fields` array with the same refs doesn't refetch (and re-render forever).
  const refKey = [...new Set(fields.filter((f) => f.ref).map((f) => f.ref))].sort().join(',')
  const [options, setOptions] = useState({})
  useEffect(() => {
    if (!refKey) return
    refKey.split(',').forEach((ref) =>
      catalogApi(ref)
        .list({ limit: 200, sort: 'sortOrder' })
        .then((res) => setOptions((o) => ({ ...o, [ref]: res.data })))
        .catch(() => {})
    )
  }, [refKey])
  return options
}

function Input({ f, value, onChange, errors, refOptions }) {
  const err = errors[f.key]
  const common = { label: f.label, error: err, hint: f.hint }
  switch (f.type) {
    case 'boolean':
      return <Switch label={f.label} description={f.hint} checked={Boolean(value)} onChange={onChange} />
    case 'textarea':
    case 'lines':
      return <Field {...common} as="textarea" rows={f.rows || (f.type === 'lines' ? 5 : 3)} value={value} onChange={(e) => onChange(e.target.value)} hint={f.hint || (f.type === 'lines' ? 'One per line.' : undefined)} />
    case 'tags':
      return <Field {...common} value={value} onChange={(e) => onChange(e.target.value)} hint={f.hint || 'Separate with commas.'} />
    case 'number':
    case 'money':
      return <Field {...common} type="number" inputMode="decimal" min={0} step={f.step || (f.type === 'money' ? 1 : 'any')} value={value} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />
    case 'select': {
      const opts = f.ref ? (refOptions[f.ref] || []).map((o) => ({ value: o.code, label: o[f.refLabel || 'label'] || o.name })) : f.options
      return (
        <Field {...common} as="select" value={value} onChange={(e) => onChange(e.target.value)}>
          {f.ref || f.allowEmpty ? <option value="">Choose…</option> : null}
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Field>
      )
    }
    case 'color':
      return (
        <div className="flex items-end gap-2">
          <Field {...common} className="flex-1" value={value} onChange={(e) => onChange(e.target.value)} />
          <input type="color" aria-label={`${f.label} picker`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded-lg border border-ink-200" />
        </div>
      )
    case 'image':
      return <ImageInput label={f.label} value={value} onChange={onChange} error={err} upload={catalogMediaApi.upload} hint={f.hint} />
    case 'location':
      return (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink-700">{f.label}</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude" type="number" step="any" value={value.lat} onChange={(e) => onChange({ ...value, lat: e.target.value })} error={errors[`${f.key}.lat`]} />
            <Field label="Longitude" type="number" step="any" value={value.lng} onChange={(e) => onChange({ ...value, lng: e.target.value })} error={errors[`${f.key}.lng`]} />
          </div>
          <p className="mt-1 text-xs text-ink-500">From Google Maps: right-click the place and copy the numbers. Used for distances and the map.</p>
        </fieldset>
      )
    case 'beds':
      return (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink-700">{f.label}</legend>
          <div className="grid grid-cols-3 gap-3">
            {BED_FIELDS.map((b) => (
              <Field key={b.key} label={b.label} type="number" min={0} value={value[b.key]} onChange={(e) => onChange({ ...value, [b.key]: e.target.value })} error={errors[`${f.key}.${b.key}`]} hint={b.hint} />
            ))}
          </div>
          <p className="mt-1 text-xs text-ink-500">Hospitals with their own panel keep the free counts up to date themselves — edit these only to correct them.</p>
        </fieldset>
      )
    case 'stock':
      return (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink-700">{f.label}</legend>
          <div className="grid grid-cols-4 gap-3">
            {BLOOD_GROUPS.map((g) => (
              <Field key={g} label={g} type="number" min={0} value={value[g]} onChange={(e) => onChange({ ...value, [g]: e.target.value })} error={errors[`${f.key}.${g}`]} />
            ))}
          </div>
        </fieldset>
      )
    case 'packages':
      return (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink-700">{f.label}</legend>
          {err ? <p className="mb-2 text-xs text-danger">{err}</p> : null}
          <div className="space-y-2">
            {value.map((p, i) => {
              const set = (k, v) => onChange(value.map((x, n) => (n === i ? { ...x, [k]: v } : x)))
              return (
                <div key={i} className="grid grid-cols-[5rem_1fr_7rem_1fr_auto] items-end gap-2">
                  <Field label="Code" value={p.code} onChange={(e) => set('code', e.target.value)} error={errors[`${f.key}.${i}.code`]} />
                  <Field label="Package" value={p.label} onChange={(e) => set('label', e.target.value)} error={errors[`${f.key}.${i}.label`]} />
                  <Field label="Price ₹" type="number" min={0} value={p.price} onChange={(e) => set('price', e.target.value)} error={errors[`${f.key}.${i}.price`]} />
                  <Field label="Note" value={p.note} onChange={(e) => set('note', e.target.value)} />
                  <Btn variant="ghost" icon={Trash2} aria-label="Remove package" disabled={value.length === 1} onClick={() => onChange(value.filter((_, n) => n !== i))} />
                </div>
              )
            })}
          </div>
          <Btn variant="secondary" icon={Plus} className="mt-2" onClick={() => onChange([...value, { code: `p${value.length + 1}`, label: '', price: '', note: '' }])}>
            Add package
          </Btn>
        </fieldset>
      )
    default:
      return <Field {...common} value={value} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />
  }
}

const WIDE = new Set(['textarea', 'lines', 'image', 'location', 'stock', 'packages', 'boolean'])

/** `preview(form)` draws something under the form as it is being filled in, e.g. sample fares. */
export default function ResourceManager({ resource, noun, fields, columns, filters = [], nameField = 'name', preview }) {
  const { can } = useAdminAuth()
  const canWrite = can(`${resource.startsWith('membership-') ? 'membership' : 'catalog'}.write`)
  const api = useMemo(() => catalogApi(resource), [resource])
  const fetcher = useCallback((params) => api.list({ sort: 'sortOrder', limit: 50, ...params }), [api])
  const list = useList(fetcher)
  const refOptions = useRefOptions([...fields, ...filters])
  const [notice, setNotice] = useState({ tone: 'success', text: '' })

  const allFields = useMemo(
    () => [
      { key: 'code', label: 'Code', hint: 'Short permanent id the apps use, e.g. d12. Letters, numbers, - and _.' },
      ...fields,
      { key: 'sortOrder', label: 'Display order', type: 'number', default: 0, hint: 'Lower shows first.' },
      { key: 'active', label: 'Show in apps and website', type: 'boolean', default: true },
    ],
    [fields]
  )
  const empty = useMemo(() => Object.fromEntries(allFields.map((f) => [f.key, blankFor(f)])), [allFields])
  const ed = useEditor({
    api,
    empty,
    onSaved: (text) => {
      setNotice({ tone: 'success', text: `${text} The apps get it within a minute.` })
      list.reload()
    },
  })
  const toForm = (row) => Object.fromEntries(allFields.map((f) => [f.key, toFormValue(f, row[f.key])]))
  const toBody = (form) => Object.fromEntries(allFields.map((f) => [f.key, toBodyValue(f, form[f.key])]))

  const act = async (fn, ok) => {
    try {
      await fn()
      setNotice({ tone: 'success', text: ok })
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }
  const toggle = (row) => act(() => api.update(row.id, toBody({ ...toForm(row), active: !row.active })), row.active ? 'Hidden.' : 'Shown.')
  const remove = (row) => window.confirm(`Delete “${row[nameField]}”? To keep it but hide it, switch it off instead.`) && act(() => api.remove(row.id), 'Deleted.')

  const tableColumns = [
    ...columns,
    {
      key: 'active',
      header: 'Status',
      render: (r) => {
        const badge = <Badge tone={r.active ? 'green' : 'gray'}>{r.active ? 'Live' : 'Hidden'}</Badge>
        return canWrite ? <button type="button" onClick={() => toggle(r)} aria-label={r.active ? 'Hide' : 'Show'}>{badge}</button> : badge
      },
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label={`Edit ${r[nameField]}`} onClick={() => ed.openEdit(r, toForm)} />
            <Btn variant="ghost" icon={Trash2} aria-label={`Delete ${r[nameField]}`} onClick={() => remove(r)} />
          </div>
        ) : null,
    },
  ]

  // Suggest a code from the name when adding.
  const setField = (key) => (value) =>
    ed.setForm((form) => {
      const next = { ...form, [key]: value }
      if (!ed.editing && key === nameField && (!form.code || form.code === slugify(form[nameField] || ''))) next.code = slugify(value)
      return next
    })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <SearchBox value={list.search} onChange={list.setSearch} placeholder={`Search ${noun.toLowerCase()}s`} />
          {filters.map((f) => {
            const opts = f.ref ? (refOptions[f.ref] || []).map((o) => ({ value: o.code, label: o[f.refLabel || 'label'] || o.name })) : f.options
            return (
              <select key={f.key} aria-label={f.label} className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={list.filters[f.key] || ''} onChange={(e) => list.setFilter(f.key, e.target.value)}>
                <option value="">{f.label}: all</option>
                {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )
          })}
        </div>
        {canWrite ? <Btn icon={Plus} onClick={() => ed.openNew()}>Add {noun.toLowerCase()}</Btn> : null}
      </div>
      <div className="mb-3"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      <DataTable columns={tableColumns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty={`No ${noun.toLowerCase()}s yet.`} />

      <Modal
        open={ed.open}
        onClose={ed.close}
        size="lg"
        title={ed.editing ? `Edit ${ed.editing[nameField]}` : `Add ${noun.toLowerCase()}`}
        footer={
          <>
            <Btn variant="secondary" onClick={ed.close}>Cancel</Btn>
            <Btn loading={ed.busy} onClick={() => ed.save(toBody)}>Save</Btn>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Alert>{Object.keys(ed.errors).length ? 'Please correct the highlighted fields.' : ed.message}</Alert>
          </div>
          {allFields.map((f) => (
            <div key={f.key} className={cn((WIDE.has(f.type) || f.wide) && 'sm:col-span-2')}>
              <Input f={f} value={ed.form[f.key]} onChange={setField(f.key)} errors={ed.errors} refOptions={refOptions} />
            </div>
          ))}
          {preview ? <div className="sm:col-span-2">{preview(ed.form)}</div> : null}
        </div>
      </Modal>
    </>
  )
}
