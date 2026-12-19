import { useState } from 'react'
import { ChevronDown, Save } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Alert, Btn, Card } from '../common/ui'
import ContentField, { hasError } from './ContentField'

/** Fields in the order they were written, gathered under their sub-headings. */
function blocksOf(fields) {
  const blocks = []
  for (const field of fields) {
    const last = blocks.at(-1)
    if (last && last.label === (field.block ?? '')) last.fields.push(field)
    else blocks.push({ label: field.block ?? '', fields: [field] })
  }
  return blocks
}

/** The form of one section of Web settings or App settings. */
export default function ContentGroup({ group, content }) {
  const { icons, valueOf, set, changedKeys, save, discard, busy, notice, errors } = content
  const blocks = blocksOf(group.fields)
  const [open, setOpen] = useState(() => new Set([blocks.find((b) => b.label)?.label]))
  const changed = changedKeys(group)

  const form = (fields) => (
    <div className="grid gap-5 md:grid-cols-2">
      {fields.map((field) => (
        <ContentField key={field.key} field={field} value={valueOf(field.key)} onChange={(v) => set(field.key, v)} errors={errors} path={field.key} icons={icons} app={group.app ?? 'web'} />
      ))}
    </div>
  )

  return (
    <Card className="p-5">
      <h2 className="font-display text-lg font-bold text-ink-900">{group.label}</h2>
      {group.description ? <p className="mt-1 text-sm text-ink-500">{group.description}</p> : null}
      {group.readOnly ? <div className="mt-3"><Alert tone="info">You can see this section but not change it.</Alert></div> : null}
      <fieldset disabled={group.readOnly || busy} className="mt-5 min-w-0 space-y-3">
        {blocks.map((b) => {
          if (!b.label) return <div key={b.fields[0].key}>{form(b.fields)}</div>
          const shown = open.has(b.label) || b.fields.some((f) => hasError(errors, f.key))
          const toggle = () => setOpen((s) => {
            const next = new Set(s)
            if (shown) next.delete(b.label)
            else next.add(b.label)
            return next
          })
          return (
            <section key={b.label} className="rounded-xl border border-ink-200">
              {/* role=button, so sections still open when the form is read-only. */}
              <h3>
                <span role="button" tabIndex={0} aria-expanded={shown} onClick={toggle} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle())} className="flex cursor-pointer items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold text-ink-900 hover:bg-ink-50 focus-visible:outline-2 focus-visible:outline-brand-600">
                  {b.label}
                  <ChevronDown size={18} className={cn('text-ink-400 transition-transform', shown && 'rotate-180')} />
                </span>
              </h3>
              {shown ? <div className="border-t border-ink-100 px-4 py-5">{form(b.fields)}</div> : null}
            </section>
          )
        })}
      </fieldset>
      <div className="mt-4 space-y-2">
        <Alert>{notice.error}</Alert>
        <Alert tone="success">{notice.ok}</Alert>
      </div>
      {group.readOnly ? null : (
        <div className="sticky bottom-0 -mx-5 -mb-5 mt-4 flex flex-wrap items-center gap-3 rounded-b-xl border-t border-ink-100 bg-white px-5 py-4">
          <Btn icon={Save} onClick={() => save(group)} loading={busy} disabled={!changed.length}>Save changes</Btn>
          {changed.length ? (
            <>
              <span className="text-sm text-ink-500">{changed.length} unsaved change{changed.length > 1 ? 's' : ''}</span>
              <Btn variant="ghost" onClick={() => discard(group)}>Discard</Btn>
            </>
          ) : null}
        </div>
      )}
    </Card>
  )
}
