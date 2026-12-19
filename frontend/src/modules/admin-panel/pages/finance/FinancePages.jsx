import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { commissionApi, couponsApi, paymentsApi, usersApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { useEditor } from '../../hooks/useEditor'
import { DataTable, SearchBox } from '../../components/common/DataTable'
import { Alert, Badge, Btn, Card, CheckboxGroup, Field, Modal, PageHeader, Spinner, Switch, Tabs, formatDateTime } from '../../components/common/ui'
import ChargesCard from './ChargesCard'

const rupees = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`)
const SERVICES = [
  { value: 'ambulance', label: 'Ambulance' },
  { value: 'medicine', label: 'Medicine (pharmacy’s cut)' },
  { value: 'medicine_delivery', label: 'Medicine delivery (rider’s cut)' },
  { value: 'nursing', label: 'Nursing' },
  { value: 'lab', label: 'Lab tests' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'membership', label: 'Membership' },
]
const serviceLabel = (v) => SERVICES.find((s) => s.value === v)?.label ?? v
const ROLE = { driver: 'Driver', medicine_delivery: 'Delivery rider', vendor: 'Vendor', caretaker: 'Caretaker', lab: 'Lab', blood_bank: 'Blood bank' }

/* ================================================================ Pricing & commission */

export function PricingPage() {
  const { can } = useAdminAuth()
  const canWrite = can('pricing.write')
  const [rules, setRules] = useState(null)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const [partnerSearch, setPartnerSearch] = useState('')
  const [partners, setPartners] = useState([])
  const load = useCallback(() => commissionApi.list().then((r) => setRules(r.data)).catch((e) => setNotice({ tone: 'danger', text: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  const ed = useEditor({ api: commissionApi, empty: { service: 'ambulance', partner: '', percent: '', note: '', active: true }, onSaved: (t) => { setNotice({ tone: 'success', text: `${t} New jobs use it straight away.` }); load() } })

  useEffect(() => {
    if (!ed.open || partnerSearch.trim().length < 2) {
      setPartners([])
      return
    }
    const t = setTimeout(() => usersApi.list({ search: partnerSearch, limit: 10 }).then((r) => setPartners(r.data.filter((u) => u.roles.some((x) => x !== 'customer')))).catch(() => {}), 300)
    return () => clearTimeout(t)
  }, [partnerSearch, ed.open])

  const remove = async (r) => {
    if (!window.confirm(r.partner ? 'Remove this override? The partner goes back to the service default.' : 'Remove the default rule? Jobs will fall back to 20%.')) return
    try {
      await commissionApi.remove(r.id)
      load()
    } catch (e) {
      setNotice({ tone: 'danger', text: e.message })
    }
  }

  const defaults = (rules || []).filter((r) => !r.partner)
  const overrides = (rules || []).filter((r) => r.partner)
  const ruleColumns = (withPartner) => [
    { key: 'service', header: 'Service', render: (r) => serviceLabel(r.service) },
    ...(withPartner ? [{ key: 'partner', header: 'Partner', render: (r) => (<div><p className="font-medium text-ink-900">{r.partner?.name || 'Partner'}</p><p className="text-xs text-ink-500">{r.partner?.phone}</p></div>) }] : []),
    { key: 'percent', header: 'Platform commission', render: (r) => <span className="font-semibold tabular-nums">{r.percent}%</span> },
    { key: 'share', header: 'Partner keeps', render: (r) => `${100 - r.percent}%` },
    { key: 'note', header: 'Note', render: (r) => r.note || '—' },
    { key: 'active', header: '', render: (r) => (r.active ? null : <Badge>Off</Badge>) },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (r) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label="Edit rule" onClick={() => ed.openEdit(r, (x) => ({ service: x.service, partner: x.partner?._id ?? '', partnerName: x.partner?.name, percent: x.percent, note: x.note, active: x.active }))} />
            <Btn variant="ghost" icon={Trash2} aria-label="Remove rule" onClick={() => remove(r)} />
          </div>
        ) : null,
    },
  ]

  return (
    <>
      <PageHeader
        title="Pricing & commission"
        description="What customers are charged, and what Lifeline 360 keeps from each completed job."
        actions={canWrite ? <Btn icon={Plus} onClick={() => { setPartnerSearch(''); ed.openNew() }}>Add rule</Btn> : null}
      />
      <ChargesCard />
      <div className="mb-4"><Alert tone={notice.tone}>{notice.text}</Alert></div>
      {!rules ? <Spinner /> : (
        <>
          <h2 className="mb-2 font-semibold text-ink-900">Commission: default per service</h2>
          <DataTable columns={ruleColumns(false)} rows={defaults} empty="No defaults — every job uses 20%." />
          <h2 className="mt-8 mb-2 font-semibold text-ink-900">Partner overrides</h2>
          <DataTable columns={ruleColumns(true)} rows={overrides} empty="No overrides. Add one to give a partner a different rate." />
        </>
      )}
      <Modal open={ed.open} onClose={ed.close} title={ed.editing ? 'Edit commission rule' : 'Add commission rule'} footer={<><Btn variant="secondary" onClick={ed.close}>Cancel</Btn><Btn loading={ed.busy} onClick={() => ed.save(({ partnerName: _omit, ...f }) => f)}>Save</Btn></>}>
        <div className="space-y-4">
          <Alert>{Object.keys(ed.errors).length ? '' : ed.message}</Alert>
          <Field label="Service" as="select" value={ed.form.service} onChange={ed.set('service')} disabled={Boolean(ed.editing)}>
            {SERVICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Field>
          {ed.editing ? (
            ed.form.partner ? <p className="text-sm text-ink-700">Override for <strong>{ed.form.partnerName}</strong></p> : <p className="text-sm text-ink-700">Default for every partner of this service</p>
          ) : (
            <div>
              <Field label="Only for one partner (optional)" value={partnerSearch} onChange={(e) => { setPartnerSearch(e.target.value); ed.set('partner')('') }} placeholder="Search name or phone — leave empty for the service default" error={ed.errors.partner} />
              {partners.length && !ed.form.partner ? (
                <ul className="mt-1 max-h-40 overflow-auto rounded-lg border border-ink-200">
                  {partners.map((u) => (
                    <li key={u.id}>
                      <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-ink-50" onClick={() => { ed.set('partner')(u.id); setPartnerSearch(`${u.name} · ${u.phone}`) }}>
                        {u.name || 'No name'} · {u.phone} · {u.roles.join(', ')}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
          <Field label="Platform commission (%)" type="number" min={0} max={100} step="0.5" value={ed.form.percent} onChange={ed.set('percent')} error={ed.errors.percent} hint={ed.form.percent !== '' ? `Partner keeps ${100 - Number(ed.form.percent)}% of each job.` : undefined} />
          <Field label="Note (internal)" value={ed.form.note} onChange={ed.set('note')} error={ed.errors.note} />
          <Switch label="Rule active" checked={ed.form.active} onChange={ed.set('active')} />
        </div>
      </Modal>
    </>
  )
}

/* ================================================================ Payments & payouts */

const PAY_STATUS = { paid: ['Paid', 'green'], refunded: ['Refunded', 'gray'], partially_refunded: ['Part refunded', 'amber'], failed: ['Failed', 'red'] }

/** One-line summary of a payment's service-specific details (AmbulancePayment, LabPayment, …). */
function paymentDetails(p) {
  const d = p.details
  if (!d) return ''
  switch (p.service) {
    case 'ambulance':
      return [d.vehicleTypeName, d.distanceKm != null ? `${d.distanceKm} km` : '', d.hospital?.name ? `→ ${d.hospital.name}` : '', d.driver?.name ? `Driver ${d.driver.name}` : ''].filter(Boolean).join(' · ')
    case 'medicine':
      return [`${d.items?.length ?? 0} item(s)`, d.deliveryFee ? `delivery ${rupees(d.deliveryFee)}` : '', d.vendor?.name].filter(Boolean).join(' · ')
    case 'nursing':
      return [d.serviceName, d.days ? `${d.days} day(s) × ${d.shiftHours} h` : '', d.caretaker?.name].filter(Boolean).join(' · ')
    case 'lab':
      return [d.tests?.map((t) => t.name).join(', '), d.lab?.name, d.slotDate].filter(Boolean).join(' · ')
    case 'doctor':
      return [d.doctor?.name, d.specialty, d.mode, d.date && `${d.date} ${d.time ?? ''}`].filter(Boolean).join(' · ')
    case 'membership':
      return d.planName || d.plan || ''
    default:
      return ''
  }
}

function PaymentsTab() {
  const [method, setMethod] = useState('')
  const fetcher = useCallback((q) => paymentsApi.list({ ...q, ...(method ? { method } : {}) }), [method])
  const list = useList(fetcher)
  const totals = list.meta?.totals || {}
  const columns = [
    { key: 'when', header: 'Paid', className: 'whitespace-nowrap', render: (p) => formatDateTime(p.paidAt || p.createdAt) },
    { key: 'booking', header: 'Booking', render: (p) => (<div><p className="font-medium text-ink-900">{p.bookingCode}</p><p className="text-xs text-ink-500">{serviceLabel(p.service)}</p></div>) },
    { key: 'details', header: 'Details', render: (p) => <span className="text-xs text-ink-600">{paymentDetails(p) || '—'}</span> },
    { key: 'customer', header: 'Customer', render: (p) => (<div><p>{p.customer?.name || '—'}</p><p className="text-xs text-ink-500 tabular-nums">{p.customer?.phone}</p></div>) },
    { key: 'method', header: 'Method', render: (p) => (p.method === 'cash' ? (p.collectedByRole === 'admin' ? 'Cash (recorded by staff)' : 'Cash to partner') : p.provider === 'mock' ? 'Online (test)' : 'Online') },
    { key: 'amount', header: 'Amount', render: (p) => (<div className="tabular-nums"><p className="font-semibold">{rupees(p.amount)}</p>{p.discount ? <p className="text-xs text-ink-500">{p.couponCode} −{rupees(p.discount)}</p> : null}{p.refundedAmount ? <p className="text-xs text-danger">refunded {rupees(p.refundedAmount)}</p> : null}</div>) },
    { key: 'status', header: 'Status', render: (p) => <Badge tone={PAY_STATUS[p.status]?.[1]}>{PAY_STATUS[p.status]?.[0] ?? p.status}</Badge> },
  ]
  return (
    <>
      {list.meta?.provider === 'mock' ? <div className="mb-4"><Alert tone="info">Test mode: online payments are simulated until Razorpay keys are added to backend/.env.</Alert></div> : null}
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {[['Online', totals.online], ['Cash to partners', totals.cash]].map(([label, t]) => (
          <Card key={label} className="p-4">
            <p className="text-sm text-ink-500">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">{rupees(t?.amount ?? 0)}</p>
            <p className="text-xs text-ink-500">{t?.count ?? 0} payments{t?.refunded ? ` · ${rupees(t.refunded)} refunded` : ''}</p>
          </Card>
        ))}
        <Card className="p-4">
          <p className="text-sm text-ink-500">Coupon discounts</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{rupees((totals.online?.discount ?? 0) + (totals.cash?.discount ?? 0))}</p>
        </Card>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search booking, phone, coupon" />
        <select aria-label="Method" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">All methods</option>
          <option value="online">Online</option>
          <option value="cash">Cash</option>
        </select>
      </div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty="No payments yet." />
    </>
  )
}

function PartnerLedger({ userId, onClose, onChanged }) {
  const { can } = useAdminAuth()
  const [data, setData] = useState(null)
  const [mode, setMode] = useState(null) // 'payout' | 'adjust'
  const [form, setForm] = useState({ amount: '', note: '' })
  const [state, setState] = useState({ busy: false, error: '', fieldErrors: {} })
  const load = useCallback(() => paymentsApi.ledger(userId).then((r) => setData(r.data)).catch((e) => setState((s) => ({ ...s, error: e.message }))), [userId])
  useEffect(() => {
    load()
  }, [load])
  const submit = async () => {
    setState({ busy: true, error: '', fieldErrors: {} })
    try {
      if (mode === 'payout') await paymentsApi.createPayout({ user: userId, amount: Number(form.amount), note: form.note })
      else await paymentsApi.adjust(userId, { amount: Number(form.amount), note: form.note })
      setMode(null)
      setForm({ amount: '', note: '' })
      await load()
      onChanged?.()
      setState({ busy: false, error: '', fieldErrors: {} })
    } catch (e) {
      setState({ busy: false, error: e.fieldErrors ? '' : e.message, fieldErrors: e.fieldErrors || {} })
    }
  }
  const KIND = { earning: 'Job earning', cash_collected: 'Cash collected', payout: 'Payout', adjustment: 'Adjustment' }
  return (
    <Modal open onClose={onClose} size="lg" title={data ? `${data.name || 'Partner'} · ${rupees(data.balance)} ${data.balance >= 0 ? 'owed to them' : 'owed to Lifeline 360'}` : 'Partner ledger'}>
      {!data ? <Spinner /> : (
        <div className="space-y-5 text-sm">
          <Alert>{state.error}</Alert>
          <p className="text-ink-600">{data.phone} · Bank: {data.bank?.last4 ? `${data.bank.bankName} •••• ${data.bank.last4} (${data.bank.ifsc})` : 'not added yet'}</p>
          {can('payments.payout') ? (
            mode ? (
              <div className="grid gap-3 rounded-lg bg-ink-50 p-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
                <Field label={mode === 'payout' ? 'Payout (₹)' : 'Adjustment (₹, minus to deduct)'} type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={state.fieldErrors.amount || state.fieldErrors.user} />
                <Field label={mode === 'payout' ? 'Note (optional)' : 'Reason (required)'} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} error={state.fieldErrors.note} />
                <div className="flex gap-2"><Btn variant="ghost" className="h-10" onClick={() => setMode(null)}>Cancel</Btn><Btn className="h-10" loading={state.busy} onClick={submit}>{mode === 'payout' ? 'Create payout' : 'Add'}</Btn></div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Btn disabled={data.balance <= 0} onClick={() => { setForm({ amount: String(Math.max(0, data.balance)), note: '' }); setMode('payout') }}>Pay out</Btn>
                <Btn variant="secondary" onClick={() => { setForm({ amount: '', note: '' }); setMode('adjust') }}>Adjust balance</Btn>
              </div>
            )
          ) : null}
          <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
            {data.entries.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 px-3 py-2">
                <span>
                  <span className="font-medium text-ink-900">{KIND[e.kind]}</span>
                  {e.bookingCode ? ` · ${e.bookingCode}` : ''}
                  {e.kind === 'earning' ? <span className="text-ink-500"> · job {rupees(e.gross)} − {e.commissionPercent}% commission</span> : null}
                  {e.note ? <span className="text-ink-500"> · {e.note}</span> : null}
                  <span className="block text-xs text-ink-400">{formatDateTime(e.createdAt)}</span>
                </span>
                <span className={`font-semibold tabular-nums ${e.amount < 0 ? 'text-danger' : 'text-success'}`}>{rupees(e.amount)}</span>
              </li>
            ))}
            {!data.entries.length ? <li className="px-3 py-6 text-center text-ink-500">No entries yet.</li> : null}
          </ul>
        </div>
      )}
    </Modal>
  )
}

function BalancesTab() {
  const [role, setRole] = useState('')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)
  const load = useCallback(() => paymentsApi.balances(role ? { role } : {}).then((r) => setRows(r.data)).catch((e) => setError(e.message)), [role])
  useEffect(() => {
    load()
  }, [load])
  const columns = [
    { key: 'name', header: 'Partner', render: (r) => (<div><p className="font-medium text-ink-900">{r.name || '—'}</p><p className="text-xs text-ink-500">{ROLE[r.role]} · {r.phone}</p></div>) },
    { key: 'earned', header: 'Earned', className: 'tabular-nums', render: (r) => rupees(r.earned) },
    { key: 'cash', header: 'Cash they collected', className: 'tabular-nums', render: (r) => rupees(r.cash) },
    { key: 'paid', header: 'Paid out', className: 'tabular-nums', render: (r) => rupees(r.paidOut) },
    { key: 'pending', header: 'Payout pending', className: 'tabular-nums', render: (r) => (r.pendingPayout ? rupees(r.pendingPayout) : '—') },
    { key: 'balance', header: 'Balance', render: (r) => <span className={`font-semibold tabular-nums ${r.balance < 0 ? 'text-danger' : ''}`}>{rupees(r.balance)}</span> },
    { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (r) => <Btn variant="secondary" onClick={() => setOpen(r.user)}>Open</Btn> },
  ]
  return (
    <>
      <p className="mb-3 text-sm text-ink-500">Positive balance = owed to the partner. Negative = they collected more cash than they earned and owe the difference.</p>
      <div className="mb-4">
        <select aria-label="Partner type" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All partners</option>
          {Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}s</option>)}
        </select>
      </div>
      <DataTable rowKey="user" columns={columns} rows={rows || []} loading={!rows && !error} error={error} empty="No partner earnings yet." />
      {open ? <PartnerLedger userId={open} onClose={() => setOpen(null)} onChanged={load} /> : null}
    </>
  )
}

function PayoutsTab() {
  const { can } = useAdminAuth()
  const [status, setStatus] = useState('pending')
  const fetcher = useCallback((q) => paymentsApi.payouts({ ...q, ...(status ? { status } : {}) }), [status])
  const list = useList(fetcher)
  const [paying, setPaying] = useState(null)
  const [utr, setUtr] = useState('')
  const [state, setState] = useState({ busy: false, error: '' })
  const act = async (fn) => {
    setState({ busy: true, error: '' })
    try {
      await fn()
      setPaying(null)
      list.reload()
      setState({ busy: false, error: '' })
    } catch (e) {
      setState({ busy: false, error: e.fieldErrors?.reference || e.message })
    }
  }
  const columns = [
    { key: 'when', header: 'Created', render: (p) => formatDateTime(p.createdAt) },
    { key: 'who', header: 'Partner', render: (p) => (<div><p className="font-medium text-ink-900">{p.name}</p><p className="text-xs text-ink-500">{ROLE[p.role]} · {p.phone}</p></div>) },
    { key: 'bank', header: 'Bank', render: (p) => `${p.bank?.bankName ?? ''} •••• ${p.bank?.last4 ?? ''} · ${p.bank?.ifsc ?? ''}` },
    { key: 'amount', header: 'Amount', render: (p) => <span className="font-semibold tabular-nums">{rupees(p.amount)}</span> },
    { key: 'status', header: 'Status', render: (p) => <Badge tone={p.status === 'paid' ? 'green' : p.status === 'pending' ? 'amber' : 'gray'}>{p.status}</Badge> },
    { key: 'ref', header: 'Reference', render: (p) => p.reference || '—' },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (p) =>
        can('payments.payout') && p.status === 'pending' ? (
          <div className="flex justify-end gap-1">
            <Btn variant="secondary" onClick={() => { setUtr(''); setState({ busy: false, error: '' }); setPaying(p) }}>Mark paid</Btn>
            <Btn variant="ghost" onClick={() => window.confirm('Cancel this payout?') && act(() => paymentsApi.cancelPayout(p.id))}>Cancel</Btn>
          </div>
        ) : null,
    },
  ]
  return (
    <>
      <p className="mb-3 text-sm text-ink-500">Create payouts from a partner’s balance (Balances tab). Send the money from your bank, then mark it paid with the bank reference.</p>
      <Tabs value={status} onChange={setStatus} tabs={[{ key: 'pending', label: 'Pending' }, { key: 'paid', label: 'Paid' }, { key: 'cancelled', label: 'Cancelled' }, { key: '', label: 'All' }]} />
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty="Nothing here." />
      <Modal open={Boolean(paying)} onClose={() => setPaying(null)} title={`Mark ${rupees(paying?.amount)} paid to ${paying?.name ?? ''}`} footer={<><Btn variant="secondary" onClick={() => setPaying(null)}>Cancel</Btn><Btn loading={state.busy} onClick={() => act(() => paymentsApi.markPaid(paying.id, utr.trim()))}>Mark paid</Btn></>}>
        <div className="space-y-3">
          <Alert>{state.error}</Alert>
          <p className="text-sm text-ink-600">Only after the money has left your bank account. The partner sees it in their app.</p>
          <Field label="Bank reference (UTR)" value={utr} onChange={(e) => setUtr(e.target.value)} autoFocus />
        </div>
      </Modal>
    </>
  )
}

export function PaymentsPage() {
  const [tab, setTab] = useState('payments')
  return (
    <>
      <PageHeader title="Payments & payouts" description="Money in from customers, and money out to partners." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'payments', label: 'Customer payments' }, { key: 'balances', label: 'Partner balances' }, { key: 'payouts', label: 'Payouts' }]} />
      {tab === 'payments' ? <PaymentsTab /> : tab === 'balances' ? <BalancesTab /> : <PayoutsTab />}
    </>
  )
}

/* ================================================================ Offers & coupons */

const toLocal = (d) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
const EMPTY_COUPON = { code: '', description: '', type: 'percent', value: '', maxDiscount: 0, minAmount: 0, services: [], validFrom: '', validTo: '', usageLimit: 0, perUserLimit: 1, active: true }

export function OffersPage() {
  const { can } = useAdminAuth()
  const canWrite = can('offers.write')
  const list = useList(couponsApi.list)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const ed = useEditor({ api: couponsApi, empty: EMPTY_COUPON, onSaved: (t) => { setNotice({ tone: 'success', text: t }); list.reload() } })
  const toBody = (f) => ({ ...f, validFrom: f.validFrom ? new Date(f.validFrom).toISOString() : '', validTo: f.validTo ? new Date(f.validTo).toISOString() : '' })
  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.code}? To stop it but keep its history, switch it off instead.`)) return
    try {
      await couponsApi.remove(c.id)
      list.reload()
    } catch (e) {
      setNotice({ tone: 'danger', text: e.message })
    }
  }
  const state = (c) => {
    const now = Date.now()
    if (!c.active) return ['Off', 'gray']
    if (c.validFrom && new Date(c.validFrom) > now) return ['Scheduled', 'amber']
    if (c.validTo && new Date(c.validTo) <= now) return ['Expired', 'gray']
    if (c.usageLimit && c.usedCount >= c.usageLimit) return ['Used up', 'gray']
    return ['Live', 'green']
  }
  const columns = [
    { key: 'code', header: 'Code', render: (c) => (<div><code className="font-semibold text-ink-900">{c.code}</code><p className="text-xs text-ink-500">{c.description}</p></div>) },
    { key: 'offer', header: 'Offer', render: (c) => (c.type === 'percent' ? `${c.value}% off${c.maxDiscount ? ` (max ${rupees(c.maxDiscount)})` : ''}` : `${rupees(c.value)} off`) + (c.minAmount ? ` · min ${rupees(c.minAmount)}` : '') },
    { key: 'services', header: 'On', render: (c) => (c.services.length ? c.services.map(serviceLabel).join(', ') : 'All services') },
    { key: 'used', header: 'Used', className: 'tabular-nums', render: (c) => `${c.usedCount}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
    { key: 'valid', header: 'Valid', render: (c) => (c.validFrom || c.validTo ? <span className="text-xs">{formatDateTime(c.validFrom)} → {formatDateTime(c.validTo)}</span> : 'Always') },
    { key: 'state', header: 'Status', render: (c) => { const [l, t] = state(c); return <Badge tone={t}>{l}</Badge> } },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      render: (c) =>
        canWrite ? (
          <div className="flex justify-end gap-1">
            <Btn variant="ghost" icon={Pencil} aria-label={`Edit ${c.code}`} onClick={() => ed.openEdit(c, (x) => ({ ...EMPTY_COUPON, ...x, validFrom: toLocal(x.validFrom), validTo: toLocal(x.validTo) }))} />
            <Btn variant="ghost" icon={Trash2} aria-label={`Delete ${c.code}`} onClick={() => remove(c)} />
          </div>
        ) : null,
    },
  ]
  return (
    <>
      <PageHeader title="Offers & coupons" description="Discount codes customers enter when paying. Banners for offers are in App content." actions={canWrite ? <Btn icon={Plus} onClick={() => ed.openNew()}>Add coupon</Btn> : null} />
      <div className="mb-4 space-y-3">
        <Alert tone={notice.tone}>{notice.text}</Alert>
        <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search codes" />
      </div>
      <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty="No coupons yet." />
      <Modal open={ed.open} onClose={ed.close} size="lg" title={ed.editing ? `Edit ${ed.editing.code}` : 'Add coupon'} footer={<><Btn variant="secondary" onClick={ed.close}>Cancel</Btn><Btn loading={ed.busy} onClick={() => ed.save(toBody)}>Save</Btn></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Alert>{Object.keys(ed.errors).length ? '' : ed.message}</Alert></div>
          <Field label="Code" value={ed.form.code} onChange={(e) => ed.set('code')(e.target.value.toUpperCase())} error={ed.errors.code} hint="What customers type, e.g. MONSOON10" />
          <Field label="Description (internal)" value={ed.form.description} onChange={ed.set('description')} />
          <Field label="Discount type" as="select" value={ed.form.type} onChange={ed.set('type')}>
            <option value="percent">Percentage off</option>
            <option value="flat">Fixed amount off</option>
          </Field>
          <Field label={ed.form.type === 'percent' ? 'Percent off' : 'Amount off (₹)'} type="number" min={1} value={ed.form.value} onChange={ed.set('value')} error={ed.errors.value} />
          {ed.form.type === 'percent' ? <Field label="Maximum discount (₹, 0 = no cap)" type="number" min={0} value={ed.form.maxDiscount} onChange={ed.set('maxDiscount')} error={ed.errors.maxDiscount} /> : <div />}
          <Field label="Minimum bill (₹)" type="number" min={0} value={ed.form.minAmount} onChange={ed.set('minAmount')} error={ed.errors.minAmount} />
          <div className="sm:col-span-2"><CheckboxGroup label="Valid on (none ticked = all services)" options={SERVICES} value={ed.form.services} onChange={ed.set('services')} /></div>
          <Field label="Starts (optional)" type="datetime-local" value={ed.form.validFrom} onChange={ed.set('validFrom')} error={ed.errors.validFrom} />
          <Field label="Ends (optional)" type="datetime-local" value={ed.form.validTo} onChange={ed.set('validTo')} error={ed.errors.validTo} />
          <Field label="Total uses (0 = unlimited)" type="number" min={0} value={ed.form.usageLimit} onChange={ed.set('usageLimit')} />
          <Field label="Uses per customer (0 = unlimited)" type="number" min={0} value={ed.form.perUserLimit} onChange={ed.set('perUserLimit')} />
          <div className="sm:col-span-2"><Switch label="Coupon on" checked={ed.form.active} onChange={ed.set('active')} /></div>
        </div>
      </Modal>
    </>
  )
}
