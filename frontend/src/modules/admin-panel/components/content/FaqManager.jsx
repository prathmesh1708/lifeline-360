import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { bannersApi, faqsApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { useEditor } from '../../hooks/useEditor'
import { DataTable, SearchBox } from '../common/DataTable'
import { Alert, Badge, Btn, CheckboxGroup, Field, Modal, Switch } from '../common/ui'
import { SERVICES, labelOf } from '../../constants'

const EMPTY = { category: '', categoryLabel: '', question: '', answer: '', featured: false, services: [], logins: [], sortOrder: 0, active: true }

/** FAQs for one audience: 'web', or one app ('user' | 'driver' | 'partner'). */
export default function FaqManager({ audience }) {
  const { can } = useAdminAuth()
  const canWrite = can('content.write')
  const fetcher = useCallback((params) => faqsApi.list({ ...params, audience, limit: 100 }), [audience])
  const list = useList(fetcher)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const ed = useEditor({
    api: faqsApi,
    empty: { ...EMPTY, audience },
    onSaved: (text) => {
      setNotice({ tone: 'success', text })
      list.reload()
    },
  })

  const [logins, setLogins] = useState([])
  useEffect(() => {
    if (audience === 'web' || audience === 'user') return
    bannersApi.options().then((res) => setLogins(res.data.logins.filter((l) => l.app === audience))).catch(() => {})
  }, [audience])

  // Categories already in use, so editors can reuse them instead of retyping.
  const categories = [...new Map(list.rows.map((r) => [r.category, r.categoryLabel])).entries()]

  const remove = async (row) => {
    if (!window.confirm('Delete this question?')) return
    try {
      await faqsApi.remove(row.id)
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }

  const toggleActive = async (row) => {
    try {
      await faqsApi.update(row.id, { ...row, active: !row.active })
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }

  const columns = [
    { key: 'question', header: 'Question', render: (r) => (<div className="max-w-xl"><p className="font-medium text-ink-900">{r.question}</p><p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{r.answer}</p></div>) },
    { key: 'category', header: 'Category', render: (r) => r.categoryLabel },
    { key: 'flags', header: 'Shown', render: (r) => (<div className="flex flex-wrap gap-1">{r.featured ? <Badge tone="blue">Featured</Badge> : null}{r.logins?.length ? <Badge tone="gray">{r.logins.map((l) => labelOf(logins, l)).join(', ')} only</Badge> : null}{r.services.length ? <Badge tone="gray">{r.services.length} service page{r.services.length > 1 ? 's' : ''}</Badge> : null}</div>) },
    { key: 'sortOrder', header: 'Order', className: 'tabular-nums', render: (r) => r.sortOrder },
    {
      key: 'active',
      header: 'Visible',
      render: (r) =>
        canWrite ? (
          <button type="button" onClick={() => toggleActive(r)} aria-label={r.active ? 'Hide question' : 'Show question'}>
            <Badge tone={r.active ? 'green' : 'gray'}>{r.active ? 'Live' : 'Hidden'}</Badge>
          </button>
        ) : (
          <Badge tone={r.active ? 'green' : 'gray'}>{r.active ? 'Live' : 'Hidden'}</Badge>
        ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label="Edit question" onClick={() => ed.openEdit(r)} />
            <Btn variant="ghost" icon={Trash2} aria-label="Delete question" onClick={() => remove(r)} />
          </div>
        ) : null,
    },
  ]

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search questions" />
        {canWrite ? <Btn icon={Plus} onClick={ed.openNew}>Add question</Btn> : null}
      </div>
      <div className="mb-3"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty="No questions yet." />

      <Modal
        open={ed.open}
        onClose={ed.close}
        size="lg"
        title={ed.editing ? 'Edit question' : 'Add question'}
        footer={
          <>
            <Btn variant="secondary" onClick={ed.close}>Cancel</Btn>
            <Btn loading={ed.busy} onClick={() => ed.save()}>Save</Btn>
          </>
        }
      >
        <div className="space-y-4">
          <Alert>{Object.keys(ed.errors).length ? '' : ed.message}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Category name"
              list="faq-categories"
              value={ed.form.categoryLabel}
              onChange={(e) => {
                const label = e.target.value
                const known = categories.find(([, l]) => l === label)
                ed.setForm((f) => ({
                  ...f,
                  categoryLabel: label,
                  category: known ? known[0] : label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                }))
              }}
              error={ed.errors.categoryLabel || ed.errors.category}
              hint={ed.form.category ? `Key: ${ed.form.category}` : 'Pick an existing one or type a new one.'}
            />
            <datalist id="faq-categories">
              {categories.map(([key, label]) => <option key={key} value={label} />)}
            </datalist>
            <Field label="Display order" type="number" value={ed.form.sortOrder} onChange={ed.set('sortOrder')} error={ed.errors.sortOrder} hint="Lower numbers show first." />
          </div>
          <Field label="Question" value={ed.form.question} onChange={ed.set('question')} error={ed.errors.question} />
          <Field label="Answer" as="textarea" rows={5} value={ed.form.answer} onChange={ed.set('answer')} error={ed.errors.answer} />
          {audience === 'web' ? (
            <>
              <Switch label="Featured" description="Also shown in the FAQ section of the home page." checked={ed.form.featured} onChange={ed.set('featured')} />
              <CheckboxGroup label="Also show on these service pages" options={SERVICES} value={ed.form.services} onChange={ed.set('services')} />
            </>
          ) : null}
          {logins.length ? <CheckboxGroup label="Who sees it (none ticked = everyone)" options={logins} value={ed.form.logins || []} onChange={ed.set('logins')} error={ed.errors.logins} /> : null}
          <Switch label="Visible" checked={ed.form.active} onChange={ed.set('active')} />
        </div>
      </Modal>
    </>
  )
}
