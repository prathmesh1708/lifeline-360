import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { pictureUrl } from '@/lib/pictures'
import { useAdminAuth } from '../../context/AuthContext'
import { bannersApi, mediaApi } from '../../services/adminApi'
import ImageInput from '../common/ImageInput'
import BannerPreview from './BannerPreview'
import { useList } from '../../hooks/useList'
import { useEditor } from '../../hooks/useEditor'
import { DataTable } from '../common/DataTable'
import { Alert, Badge, Btn, CheckboxGroup, Field, Modal, Switch, formatDateTime } from '../common/ui'
import { CLIENT_APPS, SERVICES, labelOf } from '../../constants'

const toLocalInput = (d) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')

function liveState(b) {
  const now = Date.now()
  if (!b.active) return ['Off', 'gray']
  if (b.startsAt && new Date(b.startsAt) > now) return ['Scheduled', 'amber']
  if (b.endsAt && new Date(b.endsAt) <= now) return ['Ended', 'gray']
  return ['Live', 'green']
}

const NO_OPTIONS = { logins: [], placements: [], screens: [], styles: [] }

/**
 * Banners for the given apps. `login` narrows the list to one login of the
 * Driver or Partner app and is ticked on new banners.
 */
export default function BannerManager({ apps, login }) {
  const { can } = useAdminAuth()
  const canWrite = can('content.write')
  const fetcher = useCallback(async (params) => {
    const res = await bannersApi.list({ ...params, limit: 100 })
    return { ...res, data: res.data.filter((b) => b.apps.some((a) => apps.includes(a)) && (!login || !b.logins?.length || b.logins.includes(login))) }
  }, [apps, login])
  const list = useList(fetcher)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const [options, setOptions] = useState(NO_OPTIONS)
  useEffect(() => {
    bannersApi.options().then((res) => setOptions(res.data)).catch(() => {})
  }, [])
  const empty = { title: '', accent: '', subtitle: '', imageUrl: '', style: 'photo', ctaLabel: 'Learn more', background: '#D4EFE9', logins: login ? [login] : [], apps, placement: 'home', linkType: 'none', linkValue: '', sortOrder: 0, active: true, startsAt: '', endsAt: '' }
  const ed = useEditor({
    api: bannersApi,
    empty,
    onSaved: (text) => {
      setNotice({ tone: 'success', text })
      list.reload()
    },
  })

  const remove = async (row) => {
    if (!window.confirm(`Delete the banner "${row.title}"?`)) return
    try {
      await bannersApi.remove(row.id)
      list.reload()
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message })
    }
  }

  const columns = [
    { key: 'image', header: '', render: (r) => (<div className="h-10 w-20 overflow-hidden rounded bg-ink-100">{pictureUrl(r.imageUrl) ? <img src={pictureUrl(r.imageUrl)} alt="" className="h-full w-full object-cover" /> : null}</div>) },
    { key: 'title', header: 'Banner', render: (r) => (<div><p className="font-medium text-ink-900">{[r.title, r.accent].filter(Boolean).join(' ')}</p><p className="text-xs text-ink-500">{r.subtitle}</p></div>) },
    { key: 'apps', header: 'Shown in', render: (r) => (<>{r.apps.map((a) => labelOf(CLIENT_APPS, a)).join(', ')}{r.logins?.length ? <span className="block text-xs text-ink-500">{r.logins.map((l) => labelOf(options.logins, l)).join(', ')} only</span> : null}</>) },
    { key: 'when', header: 'Schedule', render: (r) => (r.startsAt || r.endsAt ? <span className="text-xs">{formatDateTime(r.startsAt)} → {formatDateTime(r.endsAt)}</span> : <span className="text-ink-400">Always</span>) },
    { key: 'state', header: 'Status', render: (r) => { const [label, tone] = liveState(r); return <Badge tone={tone}>{label}</Badge> } },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label={`Edit ${r.title}`} onClick={() => ed.openEdit(r, (b) => ({ ...empty, logins: [], ...b, style: b.style || (b.imageUrl ? 'poster' : 'photo'), startsAt: toLocalInput(b.startsAt), endsAt: toLocalInput(b.endsAt) }))} />
            <Btn variant="ghost" icon={Trash2} aria-label={`Delete ${r.title}`} onClick={() => remove(r)} />
          </div>
        ) : null,
    },
  ]

  const loginsHere = options.logins.filter((l) => ed.form.apps.includes(l.app))
  const placesHere = options.placements.filter((p) => p.apps.some((a) => ed.form.apps.includes(a)))
  const screensHere = options.screens.filter((s) => ed.form.apps.includes(s.app))
  const servicesHere = ed.form.apps.some((a) => a === 'user' || a === 'web')
  const poster = ed.form.style === 'poster'
  const webOnly = ed.form.apps.every((a) => a === 'web')

  const toBody = (f) => ({
    ...f,
    logins: f.logins.filter((l) => loginsHere.some((x) => x.value === l)),
    startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : '',
    endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : '',
    linkValue: f.linkType === 'none' ? '' : f.linkValue,
  })

  return (
    <>
      <div className="mb-4 flex justify-end">{canWrite ? <Btn icon={Plus} onClick={ed.openNew}>Add banner</Btn> : null}</div>
      <div className="mb-3"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={null} empty="No banners yet." />

      <Modal
        open={ed.open}
        onClose={ed.close}
        size="lg"
        title={ed.editing ? 'Edit banner' : 'Add banner'}
        footer={
          <>
            <Btn variant="secondary" onClick={ed.close}>Cancel</Btn>
            <Btn loading={ed.busy} onClick={() => ed.save(toBody)}>Save banner</Btn>
          </>
        }
      >
        <div className="space-y-4">
          <Alert>{Object.keys(ed.errors).length ? '' : ed.message}</Alert>
          <BannerPreview form={ed.form} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Style" as="select" value={ed.form.style} onChange={ed.set('style')} error={ed.errors.style}>
              {options.styles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Field>
            {poster ? null : (
              <Field label="Background colour" type="color" className="[&_input]:p-1" value={ed.form.background || '#D4EFE9'} onChange={ed.set('background')} error={ed.errors.background} />
            )}
          </div>
          <ImageInput value={ed.form.imageUrl} onChange={ed.set('imageUrl')} error={ed.errors.imageUrl} upload={mediaApi.upload} library label="Picture" hint={poster ? (webOnly ? 'About 1600 × 500 px. Very tall pictures are trimmed at the top and bottom.' : 'About 1290 × 600 px. Keep words away from the edges.') : 'Shown on the right. The left side fades into the background colour.'} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" value={ed.form.title} onChange={ed.set('title')} error={ed.errors.title} hint={poster ? 'Read aloud to blind customers; not shown on a poster.' : undefined} />
            {poster ? null : <Field label="Coloured words after the title" value={ed.form.accent} onChange={ed.set('accent')} error={ed.errors.accent} />}
            {poster ? null : <Field label="Text" value={ed.form.subtitle} onChange={ed.set('subtitle')} error={ed.errors.subtitle} />}
            {poster ? null : <Field label="Button text" value={ed.form.ctaLabel} onChange={ed.set('ctaLabel')} error={ed.errors.ctaLabel} hint="Leave empty for no button." />}
          </div>
          {apps.length > 1 ? <CheckboxGroup label="Show in" options={CLIENT_APPS.filter((a) => apps.includes(a.value))} value={ed.form.apps} onChange={ed.set('apps')} error={ed.errors.apps} /> : null}
          {loginsHere.length ? <CheckboxGroup label="Who sees it (none ticked = everyone)" options={loginsHere} value={ed.form.logins} onChange={ed.set('logins')} error={ed.errors.logins} /> : null}
          {placesHere.length > 1 ? (
            <Field label="Where" as="select" value={ed.form.placement} onChange={ed.set('placement')} error={ed.errors.placement}>
              {placesHere.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="When tapped" as="select" value={ed.form.linkType} onChange={(e) => ed.setForm((f) => ({ ...f, linkType: e.target.value, linkValue: '' }))} error={ed.errors.linkType}>
              <option value="none">Do nothing</option>
              {servicesHere ? <option value="service">Open a service</option> : null}
              {screensHere.length ? <option value="screen">Open a screen</option> : null}
              <option value="url">Open a link</option>
            </Field>
            {ed.form.linkType === 'service' ? (
              <Field label="Service" as="select" value={ed.form.linkValue} onChange={ed.set('linkValue')} error={ed.errors.linkValue}>
                <option value="">Choose…</option>
                {SERVICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Field>
            ) : ed.form.linkType === 'screen' ? (
              <Field label="Screen" as="select" value={ed.form.linkValue} onChange={ed.set('linkValue')} error={ed.errors.linkValue}>
                <option value="">Choose…</option>
                {screensHere.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Field>
            ) : ed.form.linkType === 'url' ? (
              <Field label="Link" placeholder={webOnly ? 'https:// or /partners' : 'https://'} value={ed.form.linkValue} onChange={ed.set('linkValue')} error={ed.errors.linkValue} />
            ) : <div />}
            <Field label="Display order" type="number" value={ed.form.sortOrder} onChange={ed.set('sortOrder')} error={ed.errors.sortOrder} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Show from (optional)" type="datetime-local" value={ed.form.startsAt} onChange={ed.set('startsAt')} error={ed.errors.startsAt} />
            <Field label="Show until (optional)" type="datetime-local" value={ed.form.endsAt} onChange={ed.set('endsAt')} error={ed.errors.endsAt} />
          </div>
          <Switch label="Banner on" checked={ed.form.active} onChange={ed.set('active')} />
        </div>
      </Modal>
    </>
  )
}
