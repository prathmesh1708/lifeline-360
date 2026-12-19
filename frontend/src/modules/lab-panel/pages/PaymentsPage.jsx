import { useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Banknote, CreditCard, Info, Wallet } from 'lucide-react'
import { cn } from '@/lib/cn'
import { labApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { Badge, Card, CardHeader, EmptyState, PageTitle, Segmented, Spinner, formatDateTime, formatDay, rupees } from '../components/ui'

const KIND = {
  earning: { label: 'Earning', tone: 'green' },
  cash_collected: { label: 'Cash you collected', tone: 'amber' },
  payout: { label: 'Payout to bank', tone: 'blue' },
  adjustment: { label: 'Adjustment', tone: 'gray' },
}

function Tile({ label, value, sub, icon: Icon, strong }) {
  return (
    <Card className={cn('p-4', strong && 'border-0 bg-gradient-to-br from-ink-900 to-aqua-900 text-white')}>
      <div className="flex items-center gap-2">
        <Icon className={cn('size-4', strong ? 'text-aqua-200' : 'text-aqua-600')} />
        <p className={cn('text-xs font-semibold uppercase', strong ? 'text-aqua-100' : 'text-ink-500')}>{label}</p>
      </div>
      <p className="mt-2 font-display text-2xl font-extrabold tabular-nums">{value}</p>
      {sub ? <p className={cn('mt-0.5 text-xs', strong ? 'text-ink-300' : 'text-ink-500')}>{sub}</p> : null}
    </Card>
  )
}

export default function PaymentsPage() {
  const { tick, toast } = usePanel()
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('payments')
  useEffect(() => {
    labApi
      .transactions()
      .then(setD)
      .catch((e) => toast({ title: 'Couldn’t load payments', text: e.message, tone: 'danger' }))
  }, [tick, toast])
  if (!d) return <Spinner />
  const s = d.summary
  return (
    <>
      <PageTitle title="Payments" description={`Patient payments and your settlement with Lifeline 360 (commission ${d.commissionPercent}%).`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile strong icon={Wallet} label="Balance" value={rupees(d.balance)} sub={d.balance < 0 ? 'You owe commission on cash collected' : d.balance > 0 ? 'Paid to your bank on the next payout' : 'All settled'} />
        <Tile icon={ArrowDownLeft} label="Your earnings" value={rupees(s.earned)} sub={`${rupees(s.gross)} billed − ${rupees(s.commission)} commission`} />
        <Tile icon={CreditCard} label="Paid online" value={rupees(s.collectedOnline)} sub={s.dueOnline ? `${rupees(s.dueOnline)} still due online` : 'Collected by Lifeline 360'} />
        <Tile icon={Banknote} label="Cash collected" value={rupees(s.collectedCash)} sub={s.dueCash ? `${rupees(s.dueCash)} to collect at visits` : 'By your collectors'} />
      </div>
      <Card className="mt-3 flex gap-2.5 p-3.5 text-sm text-ink-600">
        <Info className="mt-0.5 size-4 shrink-0 text-aqua-600" />
        <p>Each booking earns once its report is delivered. Online payments come to Lifeline 360 and your share is paid out to your bank; cash your collectors take is yours already, so its commission is deducted from your next payout. {d.discountLabShare != null ? `Member discounts are shared: your lab bears ${d.discountLabShare}% of the discount and Lifeline 360 the rest. ` : ''}Paid out so far: {rupees(s.paidOut)}.</p>
      </Card>

      <Segmented
        className="mt-5 mb-3 w-fit"
        value={tab}
        onChange={setTab}
        options={[
          { key: 'payments', label: 'Patient payments' },
          { key: 'ledger', label: 'Settlement ledger' },
        ]}
      />
      {tab === 'payments' ? (
        <Card>
          <CardHeader title="Patient payments" description="Bookings paid online or in cash" />
          {d.payments.length ? (
            <ul className="divide-y divide-ink-100">
              {d.payments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className={cn('grid size-9 place-items-center rounded-xl', p.method === 'cash' ? 'bg-warning-soft text-warning' : 'bg-brand-50 text-brand-700')}>{p.method === 'cash' ? <Banknote className="size-4" /> : <CreditCard className="size-4" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-900">
                      {p.code} · {p.patient}
                    </p>
                    <p className="text-xs text-ink-500">
                      {p.method === 'cash' ? 'Cash at collection' : 'Online'} · collection {formatDay(p.slotDate)}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums">{rupees(p.amount)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={CreditCard} title="No payments yet" text="Paid bookings appear here." />
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader title="Settlement ledger" description="How your balance with Lifeline 360 adds up" />
          {d.ledger.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b border-ink-100 bg-ink-50/70 text-xs font-semibold text-ink-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Entry</th>
                    <th className="px-4 py-2.5">Booking</th>
                    <th className="px-4 py-2.5 text-right">Billed</th>
                    <th className="px-4 py-2.5 text-right">Commission</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {d.ledger.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 text-ink-600">{formatDateTime(e.at)}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={KIND[e.kind]?.tone}>{KIND[e.kind]?.label || e.kind}</Badge>
                        {e.note ? <p className="mt-0.5 text-xs text-ink-500">{e.note}</p> : null}
                      </td>
                      <td className="px-4 py-2.5 text-ink-700">{e.bookingCode || '—'}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{e.kind === 'earning' ? rupees(e.gross) : '—'}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{e.kind === 'earning' ? rupees(e.commission) : '—'}</td>
                      <td className={cn('px-4 py-2.5 text-right font-semibold tabular-nums', e.amount < 0 ? 'text-emergency-700' : 'text-success')}>
                        <span className="inline-flex items-center gap-1">
                          {e.amount < 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownLeft className="size-3.5" />}
                          {rupees(Math.abs(e.amount))}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={Wallet} title="Nothing settled yet" text="Entries appear when a report is delivered or a payout is sent." />
          )}
        </Card>
      )}
    </>
  )
}
