import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import Icon from '@/components/ui/Icon'
import { pictureUrl } from '@/lib/pictures'
import { mediaApi } from '../../services/adminApi'
import ImageInput from '../common/ImageInput'
import { Btn, Field, Modal, Switch } from '../common/ui'

/** Form controls for the content field types listed in backend/src/config/content/fields.js. */

const INPUT_TYPES = { email: 'email', phone: 'tel', url: 'url', number: 'number' }
const EMPTY = { lines: [], list: [], boolean: false }
const blank = (type) => EMPTY[type] ?? ''
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const newId = () => crypto.randomUUID().slice(0, 8)

/** True when this field, or anything inside it, has an error. */
export const hasError = (errors, path) => Object.keys(errors).some((k) => k === path || k.startsWith(`${path}.`))

const isPicture = (value) => /^(builtin:|\/api\/|https:)/.test(value || '')

/** An icon name from the site's set, or an uploaded picture. */
export function IconPreview({ value, size = 22 }) {
  return isPicture(value) ? <img src={pictureUrl(value)} alt="" style={{ width: size, height: size }} className="object-contain" /> : <Icon name={value} size={size} />
}

function IconField({ label, value, onChange, error, names }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const pick = (v) => {
    onChange(v)
    setOpen(false)
  }
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-ink-700">{label}</p>
      <div className="flex items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ink-200 bg-ink-50 text-brand-700"><IconPreview value={value} /></span>
        <Btn variant="secondary" onClick={() => setOpen(true)}>Change</Btn>
      </div>
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
      <Modal open={open} onClose={() => setOpen(false)} title="Choose an icon" size="lg">
        <Field label="Find an icon" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="heart, phone, map…" />
        <ul className="my-4 grid grid-cols-4 gap-2 sm:grid-cols-8">
          {names.filter((n) => n.toLowerCase().includes(search.trim().toLowerCase())).map((name) => (
            <li key={name}>
              <button type="button" title={name} aria-label={name} aria-pressed={name === value} onClick={() => pick(name)} className={cn('flex h-14 w-full items-center justify-center rounded-lg border text-ink-700 hover:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-600', name === value ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-ink-200')}>
                <Icon name={name} size={22} />
              </button>
            </li>
          ))}
        </ul>
        <ImageInput label="Or use your own icon" value={isPicture(value) ? value : ''} onChange={(v) => v && pick(v)} upload={mediaApi.upload} library contain hint="A square PNG with a clear background looks best." />
      </Modal>
    </div>
  )
}

function ColorField({ label, value, onChange, error, help }) {
  return (
    <div className="flex items-end gap-2">
      <Field label={label} type="color" className="w-20 [&_input]:p-1" value={value || '#ffffff'} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      <Field label={<span className="sr-only">{label}: code</span>} className="flex-1" value={value ?? ''} placeholder="Not set" onChange={(e) => onChange(e.target.value.trim())} error={error} hint={help} />
    </div>
  )
}

const itemTitle = (field, item, i) => field.labels?.[item.id] || item.title || item.name || item.label || item.value || item.text || `${field.itemName ?? 'item'} ${i + 1}`

function ListField({ field, value, onChange, errors, path, icons, app }) {
  const items = value || []
  const set = (i, patch) => onChange(items.map((item, k) => (k === i ? { ...item, ...patch } : item)))
  const move = (i, d) => {
    const next = [...items]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onChange(next)
  }
  const add = () => onChange([...items, { id: newId(), ...Object.fromEntries(field.item.map((s) => [s.key, s.type === 'icon' ? 'sparkles' : blank(s.type)])) }])
  const name = field.itemName ?? 'item'
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-ink-700">{field.label}</p>
      {field.help ? <p className="mb-2 text-xs text-ink-500">{field.help}</p> : null}
      <ul className="space-y-2">
        {items.map((item, i) => {
          const title = itemTitle(field, item, i)
          const thumb = pictureUrl(item.image) || pictureUrl(item.photo)
          const original = field.default?.find((d) => d.id === item.id)
          const row = (
            <>
              {item.icon ? <span className="text-brand-700"><IconPreview value={item.icon} size={18} /></span> : thumb ? <img src={thumb} alt="" className="h-8 w-12 rounded object-cover" /> : null}
              <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', item.on === false ? 'text-ink-400 line-through' : 'text-ink-900')}>{title}</span>
            </>
          )
          return (
            <li key={item.id} className="rounded-lg border border-ink-200 bg-white">
              <div className="flex items-center gap-1 pr-2">
                {field.item.length ? null : <div className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2">{row}</div>}
                {field.item.length ? (
                  <ItemToggle id={`${path}.${i}`} forced={hasError(errors, `${path}.${i}`)} row={row}>
                    <div className="grid gap-4 md:grid-cols-2">
                      {field.item.filter((sub) => !sub.notFor?.includes(item.id)).map((sub) => (
                        <ContentField key={sub.key} field={{ ...sub, default: original?.[sub.key] ?? blank(sub.type), original: Boolean(original) }} value={item[sub.key]} onChange={(v) => set(i, { [sub.key]: v })} errors={errors} path={`${path}.${i}.${sub.key}`} icons={icons} app={app} />
                      ))}
                    </div>
                  </ItemToggle>
                ) : null}
                <div className="flex shrink-0 items-center self-start py-1">
                  {field.hideable ? <span className="px-2"><Switch label={<span className="sr-only">Show {title}</span>} checked={item.on !== false} onChange={(on) => set(i, { on })} /></span> : null}
                  {field.ordered === false ? null : (
                    <>
                      <Btn variant="ghost" className="px-2" icon={ArrowUp} aria-label={`Move ${title} up`} disabled={i === 0} onClick={() => move(i, -1)} />
                      <Btn variant="ghost" className="px-2" icon={ArrowDown} aria-label={`Move ${title} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)} />
                    </>
                  )}
                  {field.fixed ? null : <Btn variant="ghost" className="px-2" icon={Trash2} aria-label={`Remove ${title}`} disabled={items.length <= (field.min ?? 0)} onClick={() => onChange(items.filter((_, k) => k !== i))} />}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {errors[path] ? <p className="mt-1 text-xs text-danger">{errors[path]}</p> : null}
      <div className="mt-2 flex gap-2">
        {field.fixed ? null : <Btn variant="secondary" icon={Plus} disabled={items.length >= (field.max ?? 30)} onClick={add}>Add {name}</Btn>}
      </div>
    </div>
  )
}

/** One list row that opens to its fields. */
function ItemToggle({ id, forced, row, children }) {
  const [open, setOpen] = useState(false)
  const shown = open || forced
  return (
    <div className="min-w-0 flex-1">
      {/* A plain role=button: it must stay usable when the form around it is read-only. */}
      <div role="button" tabIndex={0} aria-expanded={shown} aria-controls={id} onClick={() => setOpen(!shown)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(!shown))} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-brand-600">
        <ChevronDown size={16} className={cn('shrink-0 text-ink-400 transition-transform', !shown && '-rotate-90')} />
        {row}
      </div>
      {shown ? <div id={id} className="border-t border-ink-100 px-3 py-4">{children}</div> : null}
    </div>
  )
}

/** Wide controls take the whole row of the two-column form. */
const WIDE = ['textarea', 'lines', 'list', 'boolean', 'image']

/** One field of a group, or of a list item. */
export default function ContentField({ field, value, onChange, errors, path, icons, app }) {
  const error = errors[path]
  const changed = !same(value, field.default)
  // A new list item has no original to go back to.
  const canReset = changed && field.original !== false && field.type !== 'image'

  const control = () => {
    switch (field.type) {
      case 'boolean':
        return <Switch label={field.label} description={field.help} checked={Boolean(value)} onChange={onChange} />
      case 'select':
        return (
          <Field label={field.label} as="select" value={value} onChange={(e) => onChange(e.target.value)} error={error} hint={field.help}>
            {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Field>
        )
      case 'image':
        return <ImageInput label={field.label} value={value} onChange={onChange} error={error} upload={mediaApi.upload} library app={app} original={field.default} contain={field.contain} hint={field.help || 'JPG, PNG, WebP or GIF (moving pictures play). Large photos are made smaller for you.'} />
      case 'icon':
        return <IconField label={field.label} value={value} onChange={onChange} error={error} names={icons[field.set] || []} />
      case 'color':
        return <ColorField label={field.label} value={value} onChange={onChange} error={error} help={field.help} />
      case 'lines':
        return <Field label={field.label} as="textarea" rows={Math.max(3, (value || []).length + 1)} value={(value || []).join('\n')} onChange={(e) => onChange(e.target.value ? e.target.value.split('\n') : [])} error={error} hint={field.help || 'One per line.'} />
      case 'list':
        return <ListField field={field} value={value} onChange={onChange} errors={errors} path={path} icons={icons} app={app} />
      case 'link':
        return <Field label={field.label} list="site-pages" value={value ?? ''} onChange={(e) => onChange(e.target.value)} error={error} hint={field.help || 'A page like /services, or a link starting with https://'} />
      default:
        return <Field label={field.label} as={field.type === 'textarea' ? 'textarea' : 'input'} type={INPUT_TYPES[field.format || field.type] || 'text'} maxLength={field.maxLength} value={value ?? ''} onChange={(e) => onChange(e.target.value)} error={error} hint={field.help} />
    }
  }
  return (
    <div data-field={path} className={cn('relative', WIDE.includes(field.type) && 'md:col-span-2')}>
      {control()}
      {canReset ? (
        <button type="button" onClick={() => onChange(field.default)} className="absolute top-0 right-0 inline-flex items-center gap-1 rounded text-xs font-semibold text-brand-700 hover:underline disabled:hidden" aria-label={`Use the original: ${field.label}`}>
          <RotateCcw size={12} /> Use original
        </button>
      ) : null}
    </div>
  )
}
