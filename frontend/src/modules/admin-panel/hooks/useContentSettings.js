import { useEffect, useState } from 'react'
import { contentApi } from '../services/adminApi'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const NONE = { ok: '', error: '' }

/** Groups, saved values and unsaved edits of Web settings ('web') or App settings ('apps'). */
export function useContentSettings(module) {
  const [data, setData] = useState(null)
  const [draft, setDraft] = useState({})
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(NONE)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    contentApi.get(module).then((res) => setData(res.data)).catch((err) => setNotice({ ok: '', error: err.message }))
  }, [module])

  const changedKeys = (group) => group.fields.map((f) => f.key).filter((k) => k in draft && !same(draft[k], data.values[k]))
  const unsaved = data?.groups.some((g) => changedKeys(g).length) ?? false
  useEffect(() => {
    if (!unsaved) return undefined
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const without = (map, keys) => Object.fromEntries(Object.entries(map).filter(([k]) => !keys.some((key) => k === key || k.startsWith(`${key}.`))))
  const discard = (group) => {
    const keys = group.fields.map((f) => f.key)
    setDraft((d) => without(d, keys))
    setErrors((e) => without(e, keys))
    setNotice(NONE)
  }

  const save = async (group) => {
    const keys = changedKeys(group)
    setBusy(true)
    setErrors({})
    setNotice(NONE)
    try {
      const res = await contentApi.update(Object.fromEntries(keys.map((k) => [k, draft[k]])))
      setData((d) => ({ ...d, values: { ...d.values, ...res.data.values } }))
      setDraft((d) => without(d, keys))
      setNotice({ ok: module === 'web' ? 'Saved. The website shows it within a minute.' : 'Saved. The app shows it the next time it is opened.', error: '' })
    } catch (err) {
      setErrors(err.fieldErrors || {})
      setNotice({ ok: '', error: err.fieldErrors ? 'Please correct the highlighted fields.' : err.message })
    } finally {
      setBusy(false)
    }
  }

  return {
    ready: Boolean(data),
    groups: data?.groups ?? [],
    icons: data?.icons ?? {},
    valueOf: (key) => (key in draft ? draft[key] : data.values[key]),
    set: (key, value) => {
      setDraft((d) => ({ ...d, [key]: value }))
      setNotice(NONE)
    },
    changedKeys,
    save,
    discard,
    clearNotice: () => setNotice(NONE),
    busy,
    notice,
    errors,
  }
}
