import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, RotateCcw, Save } from 'lucide-react'
import { cn } from '@/lib/cn'
import { hospitalApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { Alert, Badge, BED_FIELDS, Button, Card, CardHeader, PageTitle, Spinner, Toggle, timeAgo } from '../components/ui'

const level = (n) => (n === 0 ? { label: 'Full', tone: 'red' } : n <= 3 ? { label: 'Almost full', tone: 'amber' } : { label: 'Beds free', tone: 'green' })

/**
 * Beds: how many are free right now, plus the "taking admission requests"
 * switch. Self-declared, like a blood bank's stock — nobody reconciles it, so
 * the page nudges the hospital to keep it current.
 */
export default function BedsPage() {
  const { tick, toast, bump } = usePanel()
  const [hospital, setHospital] = useState(null)
  // Only the fields being edited; everything else follows the live counts.
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [switching, setSwitching] = useState(false)

  useEffect(() => {
    hospitalApi
      .beds()
      .then(setHospital)
      .catch((e) => setError(e.message))
  }, [tick])

  const beds = useMemo(() => hospital?.beds || {}, [hospital])
  const draft = useMemo(() => ({ ...beds, ...edits }), [beds, edits])
  const changed = useMemo(() => (hospital ? BED_FIELDS.filter((f) => Number(draft[f.key]) !== (beds[f.key] || 0)) : []), [hospital, draft, beds])

  const setCount = (key, v) => setEdits((d) => ({ ...d, [key]: Math.max(0, Math.min(10000, Number.isFinite(v) ? Math.round(v) : 0)) }))
  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const next = await hospitalApi.saveBeds(Object.fromEntries(BED_FIELDS.map((f) => [f.key, Number(draft[f.key]) || 0])))
      setHospital(next)
      setEdits({})
      toast({ tone: 'success', title: 'Beds updated', text: 'Patients now see your new availability.' })
      bump()
    } catch (e) {
      // The counts have to add up (free ≤ total, free ICU ≤ free): say which one doesn't.
      setError(Object.values(e.fieldErrors || {})[0] || e.message)
    } finally {
      setSaving(false)
    }
  }
  const setAccepting = async (v) => {
    setSwitching(true)
    try {
      setHospital(await hospitalApi.setAccepting(v))
      bump()
    } catch (e) {
      setError(e.message)
    } finally {
      setSwitching(false)
    }
  }

  if (!hospital) return error ? <Alert>{error}</Alert> : <Spinner />
  const free = Number(draft.available) || 0
  return (
    <div className={cn(changed.length ? 'pb-24' : '')}>
      <PageTitle
        title="Beds"
        description={beds.updatedAt ? `What patients see when they choose a hospital · last updated ${timeAgo(beds.updatedAt)}` : 'What patients see when they choose a hospital. You haven’t declared your free beds yet.'}
      />

      <Card className={cn('mb-5 flex flex-wrap items-center gap-4 p-4 sm:p-5', hospital.accepting ? 'border-success/30' : 'border-ink-200')}>
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold text-ink-900">Admission requests</p>
          <p className="text-sm text-ink-500">{hospital.accepting ? 'Open — patients can ask you for admission.' : 'Paused — you’re listed, but new requests are blocked.'}</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone={hospital.accepting ? 'green' : 'gray'}>{hospital.accepting ? 'Taking requests' : 'Paused'}</Badge>
          <Toggle size="lg" checked={hospital.accepting} onChange={setAccepting} disabled={switching} label="Taking new admission requests" />
        </div>
      </Card>

      {error ? <Alert className="mb-4">{error}</Alert> : null}

      <Card>
        <CardHeader title="Bed count" description={`${free} bed${free === 1 ? '' : 's'} free right now · patients see this before they send a request`} />
        <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-3 sm:gap-3 sm:p-5">
          {BED_FIELDS.map((f) => {
            const n = Number(draft[f.key]) || 0
            const dirty = n !== (beds[f.key] || 0)
            return (
              <div key={f.key} className={cn('rounded-2xl border p-3 transition sm:p-4', dirty ? 'border-brand-300 bg-brand-50/40 ring-2 ring-brand-100' : 'border-ink-100')}>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-display text-sm font-extrabold text-brand-700 sm:text-base">{f.label}</span>
                  {f.key === 'available' ? <Badge tone={level(n).tone}>{level(n).label}</Badge> : null}
                </div>
                <div className="mt-3 flex items-center gap-1.5 sm:mt-4 sm:gap-2">
                  <button type="button" aria-label={`One fewer — ${f.label}`} onClick={() => setCount(f.key, n - 1)} disabled={n === 0} className="grid size-9 shrink-0 place-items-center rounded-xl border border-ink-200 text-ink-700 hover:bg-ink-50 disabled:opacity-40 sm:size-11">
                    <Minus className="size-4" />
                  </button>
                  <input
                    aria-label={f.label}
                    inputMode="numeric"
                    value={draft[f.key] ?? 0}
                    onChange={(e) => setCount(f.key, Number(e.target.value.replace(/\D/g, '')))}
                    onFocus={(e) => e.target.select()}
                    className="h-9 w-full min-w-0 rounded-xl border border-ink-200 text-center font-display text-lg font-extrabold tabular-nums focus:border-brand-500 focus:ring-3 focus:ring-brand-100 focus:outline-none sm:h-11 sm:text-xl"
                  />
                  <button type="button" aria-label={`One more — ${f.label}`} onClick={() => setCount(f.key, n + 1)} className="grid size-9 shrink-0 place-items-center rounded-xl border border-ink-200 text-ink-700 hover:bg-ink-50 sm:size-11">
                    <Plus className="size-4" />
                  </button>
                </div>
                <p className="mt-2 h-4 text-xs text-ink-500">{dirty ? `was ${beds[f.key] || 0}` : f.hint}</p>
              </div>
            )
          })}
        </div>
      </Card>

      <p className="mt-4 text-sm text-ink-500">
        These counts are yours to keep up to date — nobody checks them for you. Patients choosing a hospital see them, so a stale number sends people to your door for a bed you don’t have.
      </p>

      {changed.length ? (
        <div className="fixed inset-x-0 bottom-16 z-20 border-t border-ink-100 bg-white/95 px-4 py-3 backdrop-blur lg:bottom-0 lg:left-64">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <p className="flex-1 text-sm font-medium text-ink-700">
              {changed.length} change{changed.length > 1 ? 's' : ''}: {changed.map((f) => f.label.toLowerCase()).join(', ')}
            </p>
            <Button variant="ghost" icon={RotateCcw} onClick={() => setEdits({})}>
              <span className="hidden sm:inline">Discard</span>
            </Button>
            <Button icon={Save} loading={saving} onClick={save}>
              Save beds
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
