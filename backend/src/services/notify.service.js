import { NOTIFICATION_TEMPLATES } from '../config/notificationTemplates.js'
import {
  Campaign,
  Notification,
  NotificationTemplate,
} from '../models/notifications/index.js'
import Device from '../models/auth/Device.js'
import { APP_ROLES, CustomerAccount, findAccounts } from '../models/auth/accounts.js'
import { Partner } from '../models/partners/index.js'
import { sendPush } from './pushProvider.js'
import { emitToUser } from '../sockets/index.js'

/**
 * Notifications (Phase 10): every event goes to the person's in-app inbox,
 * live over the socket, and as a push to their phones when push is set up.
 * Text comes from the built-in templates, with the admin's edits on top.
 */

const BUILT_IN = new Map(NOTIFICATION_TEMPLATES.map((t) => [t.key, t]))
const APP_FOR = {
  customer: 'user',
  driver: 'driver',
  medicine_delivery: 'driver',
  vendor: 'partner',
  caretaker: 'partner',
  partner: 'partner',
  blood_bank: 'bloodbank',
  lab: 'lab',
  hospital: 'hospital',
}

let overrides = null
let overridesAt = 0
async function templateFor(key) {
  if (!overrides || Date.now() - overridesAt > 30000) {
    overrides = new Map((await NotificationTemplate.find().lean()).map((t) => [t.key, t]))
    overridesAt = Date.now()
  }
  const base = BUILT_IN.get(key)
  if (!base) return null
  const o = overrides.get(key) || {}
  return {
    ...base,
    title: o.title || base.title,
    body: o.body || base.body,
    active: o.active ?? true,
    push: o.push ?? true,
  }
}
export const invalidateTemplates = () => {
  overrides = null
}

/** Fills {{placeholders}}; unknown ones become empty and spacing is tidied. */
export const render = (text, vars = {}) =>
  String(text || '')
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? '') + '')
    .replace(/\s{2,}/g, ' ')
    .trim()

async function deliver(
  userId,
  { app, key, service, title, body, ref, dedupeKey, campaign, push = true }
) {
  let n
  try {
    n = await Notification.create({
      user: userId,
      app: app || '',
      key,
      service,
      title,
      body,
      ref,
      dedupeKey,
      campaign,
    })
  } catch (err) {
    if (err.code === 11000) return null // already sent for this event
    throw err
  }
  emitToUser(String(userId), 'notification', {
    id: String(n._id),
    title,
    body,
    service,
    ref,
    createdAt: n.createdAt,
  })
  if (push) {
    const devices = await Device.find({ user: userId, ...(app ? { app } : {}) })
      .select('fcmToken')
      .lean()
    const { dead, sent } = await sendPush(
      devices.map((d) => d.fcmToken),
      {
        title,
        body,
        data: { key, service, refType: ref?.type || '', refId: ref?.id || '' },
      }
    ).catch((e) => {
      console.error('[push]', e.message)
      return { dead: [], sent: 0 }
    })
    if (dead.length) await Device.deleteMany({ fcmToken: { $in: dead } })
    return { n, sent }
  }
  return { n, sent: 0 }
}

/** Sends one template to one person. Never throws (a failed notice must not break the booking). */
export async function notify(key, userId, vars = {}, { ref, dedupeKey, app } = {}) {
  try {
    if (!userId) return null
    const t = await templateFor(key)
    if (!t || !t.active) return null
    return await deliver(userId, {
      app: app || APP_FOR[t.to],
      key,
      service: t.service,
      title: render(t.title, vars),
      body: render(t.body, vars),
      ref,
      dedupeKey,
      push: t.push,
    })
  } catch (err) {
    console.error('[notify]', key, err.message)
    return null
  }
}

/* -------------------------------------------------------------- booking events */

const rupees = (n) => (n == null ? '' : `₹${Number(n).toLocaleString('en-IN')}`)
const when = (d) =>
  d
    ? new Date(d).toLocaleString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : ''

/** For each service: which statuses notify the customer, and the placeholder values. */
const EVENTS = {
  ambulance: {
    statuses: ['accepted', 'arrived', 'completed', 'no_driver', 'cancelled'],
    vars: (b) => ({
      code: b.code,
      driver: b.driverSnapshot?.name || 'Your driver',
      vehicle: b.driverSnapshot?.plate || 'the ambulance',
      amount: rupees(b.fare?.final ?? b.fare?.estimate),
      reason: b.cancelReason || '',
    }),
  },
  medicine: {
    statuses: [
      'quote_sent',
      'packing',
      'ready',
      'picked_up',
      'delivered',
      'no_vendor',
      'cancelled',
    ],
    vars: (o) => ({
      code: o.code,
      vendor: o.vendorSnapshot?.name || 'The pharmacy',
      rider: 'Your rider',
      amount: rupees(o.totals?.total),
      reason: o.cancelReason || '',
    }),
  },
  nursing: {
    statuses: [
      'accepted',
      'on_the_way',
      'in_progress',
      'completed',
      'no_caretaker',
      'cancelled',
    ],
    vars: (b) => ({
      code: b.code,
      caretaker: b.caretakerSnapshot?.name || 'Your caretaker',
      patient: b.patient?.name || 'the patient',
      start: when(b.startAt),
      reason: b.cancelReason || '',
    }),
  },
  lab: {
    statuses: ['agent_assigned', 'sample_collected', 'report_ready', 'cancelled'],
    vars: (b) => ({
      code: b.code,
      agent: b.agent?.name || 'An agent',
      slot: `${b.slotDate}, ${b.slotLabel}`,
      reason: b.cancelReason || '',
    }),
  },
  doctor: {
    statuses: ['booked', 'completed', 'cancelled'],
    vars: (a) => ({
      code: a.code,
      doctor: a.doctor?.name || 'Your doctor',
      start: when(a.startAt),
      reason: a.cancelReason || '',
    }),
  },
  blood: {
    statuses: ['accepted', 'declined'],
    vars: (r) => ({
      code: r.code,
      bank: r.bank?.name || 'The blood bank',
      units: r.units,
      group: r.group,
      until: when(r.reservedUntil),
    }),
  },
}

/**
 * Called whenever a booking changes. Notifies the customer once per status
 * (the dedupe key makes repeat calls harmless). Customer cancellations aren't
 * echoed back to them.
 */
export function bookingEvent(service, doc, extraVars = {}) {
  const e = EVENTS[service]
  if (!e || !doc || !e.statuses.includes(doc.status)) return
  if (doc.status === 'cancelled' && doc.cancelledBy === 'customer') return
  const customer = doc.customer?._id ?? doc.customer
  notify(
    `${service}.${doc.status}`,
    customer,
    { ...e.vars(doc), ...extraVars },
    {
      ref: { type: service, id: String(doc._id) },
      dedupeKey: `${service}:${doc._id}:${doc.status}`,
    }
  ).catch(() => {})
}

/* -------------------------------------------------------------- broadcasts */

const AUDIENCE_ROLES = {
  drivers: ['driver'],
  vendors: ['vendor'],
  caretakers: ['caretaker'],
  partners: ['driver', 'vendor', 'caretaker'],
}

/** Who a broadcast reaches (count only, for the preview). */
async function audienceUsers(audience, city) {
  if (audience === 'customers' || audience === 'everyone') {
    // Customers have no city on the server (addresses live on the phone), so the city filter applies to partners only.
    if (audience === 'customers') {
      const users = await CustomerAccount.find({ status: 'active' }).select('_id').lean()
      return users.map((u) => ({ id: u._id, app: 'user' }))
    }
    // Everyone: each person once (their logins share one id); app '' shows it in every app they use.
    const accounts = await findAccounts(APP_ROLES, { status: 'active' }, '_id')
    return [...new Set(accounts.map((a) => String(a._id)))].map((id) => ({ id, app: '' }))
  }
  const partners = await Partner.find({
    role: { $in: AUDIENCE_ROLES[audience] },
    status: 'approved',
    ...(city ? { city: new RegExp(`^${city}$`, 'i') } : {}),
  })
    .select('user role')
    .lean()
  return partners.map((p) => ({
    id: p.user,
    app: p.role === 'driver' ? 'driver' : 'partner',
  }))
}

export async function previewAudience(audience, city) {
  return (await audienceUsers(audience, city)).length
}

export async function sendCampaign(
  { title, body, audience, city = '', push = true },
  adminId
) {
  const people = await audienceUsers(audience, city)
  const campaign = await Campaign.create({
    title,
    body,
    audience,
    city,
    push,
    recipients: people.length,
    sentBy: adminId,
  })
  let pushed = 0
  // In small batches so a big audience doesn't flood the database or FCM.
  for (let i = 0; i < people.length; i += 200) {
    const batch = people.slice(i, i + 200)
    const results = await Promise.all(
      batch.map((p) =>
        deliver(p.id, {
          app: p.app,
          key: 'broadcast',
          service: 'broadcast',
          title,
          body,
          campaign: campaign._id,
          push,
        }).catch(() => null)
      )
    )
    pushed += results.reduce((s, r) => s + (r?.sent || 0), 0)
  }
  campaign.pushed = pushed
  await campaign.save()
  return campaign
}

/* -------------------------------------------------------------- scheduled reminders */

/** Daily: memberships ending within 7 days get one reminder. */
export async function membershipReminders() {
  const { default: Membership } = await import('../models/finance/Membership.js')
  const soon = await Membership.find({
    status: 'active',
    validTill: { $gte: new Date(), $lte: new Date(Date.now() + 7 * 86400000) },
  }).lean()
  for (const m of soon) {
    await notify(
      'membership.expiring',
      m.customer,
      { until: when(m.validTill), plan: m.plan?.name },
      {
        ref: { type: 'membership', id: String(m._id) },
        dedupeKey: `membership.expiring:${m._id}:${new Date(m.validTill).toISOString().slice(0, 10)}`,
      }
    )
  }
  return soon.length
}

export function startReminderJobs() {
  const run = () =>
    membershipReminders().catch((e) => console.error('[reminders]', e.message))
  setTimeout(run, 30000)
  return setInterval(run, 6 * 3600000) // four times a day; dedupe keeps it to one notice
}
