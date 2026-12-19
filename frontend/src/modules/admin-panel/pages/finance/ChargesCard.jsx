import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Save } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { settingsApi } from '../../services/adminApi'
import { Alert, Btn, Card, Field, Spinner } from '../../components/common/ui'

/** Every charge and discount kept in Settings (the same values as the Settings page, gathered in one place). */
const CHARGES = [
  'medicine.deliveryFee',
  'medicine.freeDeliveryAbove',
  'medicine.riderPayWhenFree',
  'medicine.minOrder',
  'lab.collectionFee',
  'ayushman.verificationFee',
  'membership.labDiscountPercent',
  'membership.labDiscountLabShare',
  'membership.consultDiscountPercent',
]

/** Where each service's own price is edited. */
const PRICE_LISTS = [
  { to: '/admin/catalog', permission: 'catalog.view', label: 'Catalogue', text: 'Ambulance fares, medicine, lab test, doctor and nursing prices' },
  { to: '/admin/membership', permission: 'membership.view', label: 'Membership', text: 'Plan prices and benefits' },
]

/** Delivery, collection and verification charges, and member discounts. */
export default function ChargesCard() {
  const { can } = useAdminAuth()
  const canView = can('settings.view')
  const canWrite = can('settings.write')
  const [fields, setFields] = useState(null)
  const [saved, setSaved] = useState({})
  const [draft, setDraft] = useState({})
  const [state, setState] = useState({ busy: false, ok: '', error: '', fieldErrors: {} })

  useEffect(() => {
    if (!canView) return
    settingsApi
      .get()
      .then((res) => {
        const all = res.data.groups.flatMap((g) => g.fields)
        setFields(CHARGES.map((key) => all.find((f) => f.key === key)).filter(Boolean))
        setSaved(res.data.values)
        setDraft(res.data.values)
      })
      .catch((err) => setState((s) => ({ ...s, error: err.message })))
  }, [canView])

  const changed = CHARGES.filter((k) => String(draft[k] ?? '') !== String(saved[k] ?? ''))

  const save = async () => {
    setState({ busy: true, ok: '', error: '', fieldErrors: {} })
    try {
      const res = await settingsApi.update(Object.fromEntries(changed.map((k) => [k, draft[k]])))
      setSaved(res.data.values)
      setDraft(res.data.values)
      setState({ busy: false, ok: 'Saved. New orders and bookings use it straight away; ones already placed keep their price.', error: '', fieldErrors: {} })
    } catch (err) {
      setState({ busy: false, ok: '', error: err.fieldErrors ? 'Please correct the highlighted fields.' : err.message, fieldErrors: err.fieldErrors || {} })
    }
  }

  const lists = PRICE_LISTS.filter((l) => can(l.permission))

  return (
    <>
      {lists.length ? (
        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          {lists.map((l) => (
            <Link key={l.to} to={l.to} className="rounded-xl border border-ink-200 bg-white p-4 hover:border-brand-300">
              <p className="font-semibold text-brand-700">{l.label}</p>
              <p className="mt-0.5 text-sm text-ink-600">{l.text}</p>
            </Link>
          ))}
        </div>
      ) : null}
      {canView ? (
        <Card className="mb-8 p-5">
          <h2 className="font-semibold text-ink-900">Charges &amp; discounts</h2>
          <div className="mt-3 space-y-2">
            <Alert>{state.error}</Alert>
            <Alert tone="success">{state.ok}</Alert>
          </div>
          {!fields ? (state.error ? null : <Spinner />) : (
            <div className="mt-3 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <Field
                  key={f.key}
                  label={f.label}
                  type="number"
                  min={f.min}
                  max={f.max}
                  value={draft[f.key] ?? ''}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                  error={state.fieldErrors[f.key]}
                  hint={f.help}
                  disabled={!canWrite}
                />
              ))}
            </div>
          )}
          {canWrite && fields ? (
            <div className="mt-5 flex items-center gap-3 border-t border-ink-100 pt-4">
              <Btn icon={Save} onClick={save} loading={state.busy} disabled={!changed.length}>Save charges</Btn>
              {changed.length ? <Btn variant="ghost" onClick={() => setDraft(saved)}>Discard</Btn> : null}
            </div>
          ) : null}
        </Card>
      ) : null}
    </>
  )
}
