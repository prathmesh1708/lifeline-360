import { useCallback, useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { legalApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { useEditor } from '../../hooks/useEditor'
import { DataTable } from '../common/DataTable'
import { Alert, Badge, Btn, Field, Modal, Switch, formatDateTime } from '../common/ui'

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

/** Paragraphs are edited as blank-line-separated text, list items one per line. */
const toForm = (p) => ({
  ...p,
  sections: p.sections.map((s) => ({ ...s, paragraphsText: s.paragraphs.join('\n\n'), listText: s.list.join('\n') })),
})
const toBody = (f) => ({
  slug: f.slug,
  title: f.title,
  intro: f.intro,
  lastUpdated: f.lastUpdated,
  active: f.active,
  sections: f.sections.map((s) => ({
    id: s.id || slugify(s.title) || 'section',
    title: s.title,
    paragraphs: s.paragraphsText.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean),
    list: s.listText.split('\n').map((t) => t.trim()).filter(Boolean),
  })),
})

const EMPTY = { slug: '', title: '', intro: '', lastUpdated: '', active: true, sections: [] }
const today = () => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())

/**
 * Policies and terms. `slugs` are the pages the website or one app really shows:
 * only those are listed, and a missing one can be put back.
 */
export default function LegalManager({ slugs, note }) {
  const { can } = useAdminAuth()
  const canWrite = can('content.write')
  const fetcher = useCallback(async (params) => {
    const res = await legalApi.list({ ...params, limit: 100 })
    return { ...res, data: res.data.filter((p) => slugs.includes(p.slug)) }
  }, [slugs])
  const list = useList(fetcher)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const ed = useEditor({
    api: legalApi,
    empty: EMPTY,
    onSaved: (text) => {
      setNotice({ tone: 'success', text: `${text} It shows within a minute.` })
      list.reload()
    },
  })

  const sections = ed.form.sections
  const setSections = (next) => ed.setForm((f) => ({ ...f, sections: next }))
  const editSection = (i, key, value) => setSections(sections.map((s, k) => (k === i ? { ...s, [key]: value } : s)))
  const move = (i, d) => {
    const next = [...sections]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    setSections(next)
  }

  const remove = async (row) => {
    if (!window.confirm(`Delete "${row.title}"? People will see the version built into the website or app instead.`)) return
    try {
      await legalApi.remove(row.id)
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }

  const columns = [
    { key: 'title', header: 'Page', render: (r) => (<div><p className="font-medium text-ink-900">{r.title}</p><p className="text-xs text-ink-500">/{r.slug}</p></div>) },
    { key: 'sections', header: 'Sections', className: 'tabular-nums', render: (r) => r.sections.length },
    { key: 'lastUpdated', header: '“Last updated” shown', render: (r) => r.lastUpdated || '—' },
    { key: 'updatedAt', header: 'Edited', render: (r) => formatDateTime(r.updatedAt) },
    { key: 'active', header: 'Status', render: (r) => <Badge tone={r.active ? 'green' : 'gray'}>{r.active ? 'Live' : 'Hidden'}</Badge> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label={`Edit ${r.title}`} onClick={() => ed.openEdit(r, toForm)} />
            <Btn variant="ghost" icon={Trash2} aria-label={`Delete ${r.title}`} onClick={() => remove(r)} />
          </div>
        ) : null,
    },
  ]

  const errorFor = (i, key) => ed.errors[`sections.${i}.${key}`]

  return (
    <>
      {note ? <p className="mb-4 text-sm text-ink-500">{note}</p> : null}
      {canWrite && !list.loading && !list.error ? (
        <div className="mb-4 flex flex-wrap justify-end gap-2">
          {slugs.filter((s) => !list.rows.some((r) => r.slug === s)).map((slug) => {
            const title = slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
            return <Btn key={slug} icon={Plus} onClick={() => { ed.openNew(); ed.setForm((f) => ({ ...f, slug, title })) }}>Add {title}</Btn>
          })}
        </div>
      ) : null}
      <div className="mb-3"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={null} />

      <Modal
        open={ed.open}
        onClose={ed.close}
        size="lg"
        title={ed.editing ? `Edit ${ed.editing.title}` : 'Add page'}
        footer={
          <>
            <Btn variant="secondary" onClick={ed.close}>Cancel</Btn>
            <Btn loading={ed.busy} onClick={() => ed.save(toBody)}>Save page</Btn>
          </>
        }
      >
        <div className="space-y-4">
          <Alert>{ed.message}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Title"
              value={ed.form.title}
              onChange={ed.set('title')}
              error={ed.errors.title}
            />
            <Field label="Page" value={ed.form.slug} error={ed.errors.slug} disabled />
          </div>
          <Field label="Introduction" as="textarea" value={ed.form.intro} onChange={ed.set('intro')} error={ed.errors.intro} />
          <div className="flex items-end gap-2">
            <Field className="flex-1" label="“Last updated” date shown on the page" value={ed.form.lastUpdated} onChange={ed.set('lastUpdated')} error={ed.errors.lastUpdated} />
            <Btn variant="secondary" className="h-10" onClick={() => ed.set('lastUpdated')(today())}>Today</Btn>
          </div>
          <Switch label="Page live" checked={ed.form.active} onChange={ed.set('active')} />

          <div className="space-y-3">
            <p className="text-sm font-semibold text-ink-900">Sections ({sections.length})</p>
            {sections.map((s, i) => (
              <div key={i} className="space-y-3 rounded-lg border border-ink-200 p-3">
                <div className="flex items-end gap-2">
                  <Field className="flex-1" label={`Section ${i + 1} title`} value={s.title} onChange={(e) => editSection(i, 'title', e.target.value)} error={errorFor(i, 'title')} />
                  <Btn variant="ghost" icon={ArrowUp} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} />
                  <Btn variant="ghost" icon={ArrowDown} aria-label="Move down" disabled={i === sections.length - 1} onClick={() => move(i, 1)} />
                  <Btn variant="ghost" icon={Trash2} aria-label="Remove section" onClick={() => setSections(sections.filter((_, k) => k !== i))} />
                </div>
                <Field label="Paragraphs" as="textarea" rows={4} value={s.paragraphsText} onChange={(e) => editSection(i, 'paragraphsText', e.target.value)} hint="Leave a blank line between paragraphs." />
                <Field label="Bullet points (optional)" as="textarea" rows={3} value={s.listText} onChange={(e) => editSection(i, 'listText', e.target.value)} hint="One point per line." />
              </div>
            ))}
            <Btn variant="secondary" icon={Plus} onClick={() => setSections([...sections, { id: '', title: '', paragraphsText: '', listText: '' }])}>
              Add section
            </Btn>
          </div>
        </div>
      </Modal>
    </>
  )
}
