import { useEffect, useMemo, useState } from 'react'
import { Save } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useAdminAuth } from '../../context/AuthContext'
import { settingsApi } from '../../services/adminApi'
import { Alert, Btn, Card, CheckboxGroup, Field, PageHeader, Spinner, Switch } from '../../components/common/ui'

const INPUT_TYPES = { email: 'email', phone: 'tel', url: 'url', number: 'number' }

/** One input, chosen by the field's type from the backend registry. */
function SettingField({ field, value, onChange, error, disabled }) {
  if (field.type === 'boolean') {
    return <Switch label={field.label} description={field.help} checked={Boolean(value)} onChange={onChange} disabled={disabled} />
  }
  if (field.type === 'multiselect') {
    return <CheckboxGroup label={field.label} options={field.options} value={value || []} onChange={onChange} error={error} />
  }
  if (field.type === 'select') {
    return (
      <Field label={field.label} as="select" value={value} onChange={(e) => onChange(e.target.value)} error={error} hint={field.help} disabled={disabled}>
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Field>
    )
  }
  return (
    <Field
      label={field.label}
      as={field.type === 'textarea' ? 'textarea' : 'input'}
      type={INPUT_TYPES[field.type] || 'text'}
      min={field.min}
      max={field.max}
      value={value ?? ''}
      onChange={(e) => onChange(field.type === 'number' ? e.target.value : e.target.value)}
      error={error}
      hint={field.help}
      disabled={disabled}
    />
  )
}

/**
 * Every platform setting, grouped. The groups and fields come from the
 * backend registry, so new settings appear here without frontend changes.
 */
export default function SettingsPage() {
  const { can } = useAdminAuth()
  const canWrite = can('settings.write')
  const [data, setData] = useState(null)
  const [draft, setDraft] = useState({})
  const [active, setActive] = useState('')
  const [state, setState] = useState({ busy: false, ok: '', error: '', fieldErrors: {} })

  useEffect(() => {
    settingsApi
      .get()
      .then((res) => {
        setData(res.data)
        setDraft(res.data.values)
      })
      .catch((err) => setState((s) => ({ ...s, error: err.message })))
  }, [])

  const group = data?.groups.find((g) => g.key === active) ?? data?.groups[0]
  const changedKeys = useMemo(
    () => (group && data ? group.fields.map((f) => f.key).filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(data.values[k])) : []),
    [group, draft, data]
  )

  const save = async () => {
    const values = Object.fromEntries(changedKeys.map((k) => [k, draft[k]]))
    setState({ busy: true, ok: '', error: '', fieldErrors: {} })
    try {
      const res = await settingsApi.update(values)
      setData((d) => ({ ...d, values: res.data.values }))
      setDraft(res.data.values)
      setState({ busy: false, ok: 'Saved. The website and apps pick this up within a minute.', error: '', fieldErrors: {} })
    } catch (err) {
      setState({ busy: false, ok: '', error: err.fieldErrors ? 'Please correct the highlighted fields.' : err.message, fieldErrors: err.fieldErrors || {} })
    }
  }

  const pick = (key) => {
    setActive(key)
    setState({ busy: false, ok: '', error: '', fieldErrors: {} })
  }

  if (!data) return <>{state.error ? <Alert>{state.error}</Alert> : <Spinner />}</>

  return (
    <>
      <PageHeader title="Settings" description="How the platform works: services on or off, timers and languages. Pictures, texts and contact details are in Web settings and App settings." />
      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Setting groups" className="flex gap-1 overflow-x-auto lg:flex-col">
          {data.groups.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => pick(g.key)}
              aria-current={group.key === g.key ? 'page' : undefined}
              className={cn(
                'rounded-lg px-3 py-2 text-left text-sm font-medium whitespace-nowrap',
                group.key === g.key ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-100'
              )}
            >
              {g.label}
            </button>
          ))}
        </nav>

        <Card className="p-5">
          <h2 className="font-display text-lg font-bold text-ink-900">{group.label}</h2>
          {group.description ? <p className="mt-1 text-sm text-ink-500">{group.description}</p> : null}
          <div className="mt-4 space-y-2">
            <Alert>{state.error}</Alert>
            <Alert tone="success">{state.ok}</Alert>
          </div>
          <div className="mt-4 grid gap-5 md:grid-cols-2">
            {group.fields.map((field) => (
              <div key={field.key} className={cn(['textarea', 'multiselect', 'boolean'].includes(field.type) && 'md:col-span-2')}>
                <SettingField
                  field={field}
                  value={draft[field.key]}
                  onChange={(v) => setDraft((d) => ({ ...d, [field.key]: v }))}
                  error={state.fieldErrors[field.key]}
                  disabled={!canWrite}
                />
              </div>
            ))}
          </div>
          {canWrite ? (
            <div className="mt-6 flex items-center gap-3 border-t border-ink-100 pt-4">
              <Btn icon={Save} onClick={save} loading={state.busy} disabled={!changedKeys.length}>
                Save {group.label.toLowerCase()}
              </Btn>
              {changedKeys.length ? (
                <>
                  <span className="text-sm text-ink-500">{changedKeys.length} unsaved change{changedKeys.length > 1 ? 's' : ''}</span>
                  <Btn variant="ghost" onClick={() => setDraft(data.values)}>Discard</Btn>
                </>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>
    </>
  )
}
