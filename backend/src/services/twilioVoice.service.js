import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'

/**
 * Twilio Voice, for in-app calling (call.service.js decides who may call whom).
 *
 * One call has two legs. Twilio rings the person who pressed call (the caller
 * leg); when they answer, the TwiML below dials the other person in (the callee
 * leg). Both see TWILIO_VOICE_FROM, never each other's number. Each leg reports
 * its own progress to the webhook, told apart by `leg` in the callback URL.
 */

const API = 'https://api.twilio.com/2010-04-01'

export const twilioVoiceMissing = () =>
  [
    ['TWILIO_ACCOUNT_SID', env.sms.twilio.accountSid],
    ['TWILIO_AUTH_TOKEN', env.sms.twilio.authToken],
    ['TWILIO_VOICE_FROM', env.calls.twilioVoiceFrom],
    ['PUBLIC_API_URL', env.publicApiUrl],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name)

const xml = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c])

export const callbackUrl = (sessionId, leg) =>
  `${env.publicApiUrl}/api/v1/public/webhooks/twilio-voice?session=${sessionId}&leg=${leg}`

async function post(path, body) {
  const { accountSid, authToken } = env.sms.twilio
  const res = await fetch(`${API}/Accounts/${accountSid}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(10000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.message || `Twilio refused the request (${res.status})`)
  return json
}

/** Rings `from`, then dials `to` into the same call. Returns Twilio's call id. */
export async function placeTwilioCall({ from, to, sessionId }) {
  const missing = twilioVoiceMissing()
  if (missing.length) throw new Error(`Twilio voice is not configured: ${missing.join(', ')}`)
  const lifeline = env.calls.twilioVoiceFrom
  const twiml =
    `<Response><Say>Connecting your Lifeline 360 call. Please hold.</Say>` +
    `<Dial callerId="${xml(lifeline)}" timeout="30">` +
    `<Number statusCallbackEvent="ringing answered completed" statusCallbackMethod="POST" statusCallback="${xml(callbackUrl(sessionId, 'callee'))}">${xml(to)}</Number>` +
    `</Dial></Response>`
  const body = new URLSearchParams({
    From: lifeline,
    To: from,
    Twiml: twiml,
    Timeout: '30',
    StatusCallback: callbackUrl(sessionId, 'caller'),
    StatusCallbackMethod: 'POST',
  })
  for (const event of ['ringing', 'answered', 'completed']) body.append('StatusCallbackEvent', event)
  return (await post('/Calls.json', body)).sid
}

/** Hangs up the caller leg, which takes the other person's leg with it. */
export const endTwilioCall = (callId) =>
  post(`/Calls/${encodeURIComponent(callId)}.json`, new URLSearchParams({ Status: 'completed' }))

/**
 * Twilio signs the full callback URL followed by every POST field (sorted by
 * name) with the auth token. Built from PUBLIC_API_URL rather than the Host
 * header, which a caller controls and a proxy rewrites.
 */
export function verifyTwilioSignature(originalUrl, params, signature) {
  const { authToken } = env.sms.twilio
  if (!authToken || !signature || !env.publicApiUrl) return false
  const data = Object.keys(params || {})
    .sort()
    .reduce((s, k) => s + k + params[k], env.publicApiUrl + originalUrl)
  const want = Buffer.from(createHmac('sha1', authToken).update(Buffer.from(data, 'utf8')).digest('base64'))
  const got = Buffer.from(String(signature))
  return want.length === got.length && timingSafeEqual(want, got)
}
