import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { builtInPictures } from '@/lib/pictures'
import { useAdminAuth } from '../../context/AuthContext'
import { mediaApi } from '../../services/adminApi'
import { CLIENT_APPS } from '../../constants'
import { Alert, Btn, Modal, Spinner, Tabs } from './ui'

const PAGE = 24

/** Pick a picture uploaded earlier, or one that ships with the website or an app. */
export default function MediaLibrary({ open, onClose, onPick, app }) {
  const { can } = useAdminAuth()
  const [tab, setTab] = useState('uploads')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ rows: [], pages: 1, loading: true })
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!open) return undefined
    let live = true
    mediaApi
      .list({ page, limit: PAGE })
      .then((res) => live && setData({ rows: res.data, pages: res.meta.pages, loading: false }))
      .catch((err) => live && (setError(err.message), setData((d) => ({ ...d, loading: false }))))
    return () => {
      live = false
    }
  }, [open, page, version])

  const remove = async (m) => {
    if (!window.confirm(`Delete “${m.filename}” for good?`)) return
    setError('')
    try {
      await mediaApi.remove(m.id)
      setVersion((v) => v + 1)
    } catch (err) {
      setError(err.message)
    }
  }
  const pick = (value) => {
    onPick(value)
    onClose()
  }

  const shipped = tab === 'uploads' ? [] : builtInPictures(tab)
  return (
    <Modal open={open} onClose={onClose} title="Choose a picture" size="lg">
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[{ key: 'uploads', label: 'Uploads' }, ...CLIENT_APPS.filter((a) => !app || a.value === app).map((a) => ({ key: a.value, label: `${a.label} originals` }))]}
      />
      <Alert>{error}</Alert>
      {tab === 'uploads' ? (
        data.loading ? (
          <Spinner />
        ) : data.rows.length ? (
          <>
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {data.rows.map((m) => (
                <li key={m.id} className="group relative">
                  <button type="button" onClick={() => pick(m.url)} aria-label={`Use ${m.filename}`} className="block w-full overflow-hidden rounded-lg border border-ink-200 bg-ink-50 text-left hover:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-600">
                    <img src={m.url} alt="" loading="lazy" className="h-24 w-full object-cover" />
                    <span className="block truncate px-2 py-1 text-xs text-ink-600">{m.filename}</span>
                  </button>
                  {can('content.write') ? (
                    <button type="button" onClick={() => remove(m)} aria-label={`Delete ${m.filename}`} className="absolute top-1 right-1 rounded-md bg-white/90 p-1 text-ink-600 shadow hover:text-danger">
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {data.pages > 1 ? (
              <div className="mt-4 flex items-center justify-center gap-3 text-sm text-ink-600">
                <Btn variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Btn>
                {page} of {data.pages}
                <Btn variant="secondary" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Older</Btn>
              </div>
            ) : null}
          </>
        ) : (
          <p className="py-10 text-center text-sm text-ink-500">Nothing uploaded yet.</p>
        )
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {shipped.map((p) => (
            <li key={p.value}>
              <button type="button" onClick={() => pick(p.value)} aria-label={`Use ${p.name}`} className="block w-full overflow-hidden rounded-lg border border-ink-200 bg-ink-50 text-left hover:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-600">
                <img src={p.url} alt="" loading="lazy" className="h-24 w-full object-cover" />
                <span className="block truncate px-2 py-1 text-xs text-ink-600">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
