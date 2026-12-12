import { useEffect, useState } from 'react'
import { Mail, MessageCircle, Phone, Send } from 'lucide-react'
import { supportApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, PageTitle, Spinner, timeAgo } from '../components/ui'

const STATUS = { open: ['Open', 'amber'], waiting_customer: ['Reply needed', 'red'], resolved: ['Resolved', 'green'], closed: ['Closed', 'gray'] }

/** Contact / calling support: call or write to Lifeline 360, and raise a ticket. */
export default function SupportPage() {
  const { contact, toast } = usePanel()
  const [tickets, setTickets] = useState(null)
  const [form, setForm] = useState({ category: 'partner', subject: '', message: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  const load = () => supportApi.tickets().then(setTickets).catch(() => setTickets([]))
  useEffect(() => {
    load()
  }, [])

  const send = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const t = await supportApi.create(form)
      toast({ tone: 'success', title: `Ticket ${t.code} raised`, text: 'Our partner team will reply here and by notification.' })
      setForm({ category: 'partner', subject: '', message: '' })
      load()
    } catch (err) {
      setErrors({ ...err.fieldErrors, _form: Object.keys(err.fieldErrors || {}).length ? '' : err.message })
    } finally {
      setBusy(false)
    }
  }

  const tel = (contact.phone || '').replace(/\s/g, '')
  return (
    <>
      <PageTitle title="Help & support" description="Our partner team is available round the clock for empanelled hospitals." />
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          contact.phone && { href: `tel:${tel}`, icon: Phone, title: 'Call support', text: contact.phone },
          contact.whatsapp && { href: `https://wa.me/${contact.whatsapp.replace(/\D/g, '')}`, icon: MessageCircle, title: 'WhatsApp', text: contact.whatsapp },
          contact.email && { href: `mailto:${contact.email}`, icon: Mail, title: 'Email', text: contact.email },
        ]
          .filter(Boolean)
          .map((c) => (
            <a key={c.title} href={c.href} target={c.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 transition hover:shadow-md">
              <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <c.icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-ink-900">{c.title}</span>
                <span className="block truncate text-sm text-ink-500">{c.text}</span>
              </span>
            </a>
          ))}
      </div>

      <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Raise a ticket" description="For empanelment questions, admission disputes, or app issues." />
          <form onSubmit={send} className="space-y-4 p-5">
            <Field as="select" label="Topic" name="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="partner">Partnership & listing</option>
              <option value="booking">An admission request</option>
              <option value="account">Account & documents</option>
              <option value="payment">Payments</option>
              <option value="other">Something else</option>
            </Field>
            <Field label="Subject" name="subject" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} error={errors.subject} />
            <Field as="textarea" rows={4} label="Message" name="message" required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} error={errors.message} />
            {errors._form ? <Alert>{errors._form}</Alert> : null}
            <Button type="submit" icon={Send} loading={busy}>
              Send to support
            </Button>
          </form>
        </Card>
        <Card>
          <CardHeader title="Your tickets" />
          {!tickets ? (
            <Spinner />
          ) : tickets.length ? (
            <ul className="divide-y divide-ink-100">
              {tickets.map((t) => (
                <li key={t.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-ink-900">{t.subject}</p>
                    <Badge tone={STATUS[t.status]?.[1]}>{STATUS[t.status]?.[0] || t.status}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {t.code} · {timeAgo(t.lastMessageAt || t.createdAt)}
                  </p>
                  {t.messages?.length ? <p className="mt-1 line-clamp-2 text-sm text-ink-600">{t.messages[t.messages.length - 1].text}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No tickets yet" text="Anything you raise shows up here with our replies." />
          )}
        </Card>
      </div>
    </>
  )
}
