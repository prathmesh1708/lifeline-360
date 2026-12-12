import { env, isProduction } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'

/**
 * SMS with a pluggable provider, chosen by SMS_PROVIDER (same pattern as mail):
 *   console     — prints the message to the server log (default, development)
 *   smsindiahub — SMSIndiaHub cloud API (India, DLT-approved template required)
 *   msg91       — MSG91 OTP API (India, DLT-approved template required)
 *   twilio      — Twilio Messages API
 * Uses global fetch; no SDKs.
 */
export async function sendOtpSms(phone, code) {
  switch (env.sms.provider) {
    case 'smsindiahub':
      return sendViaSmsIndiaHub(phone, code)
    case 'msg91':
      return sendViaMsg91(phone, code)
    case 'twilio':
      return sendViaTwilio(phone, `${code} is your Lifeline 360 verification code. It expires in ${Math.round(env.otp.ttlSeconds / 60)} minutes. Do not share it.`)
    default:
      if (isProduction) console.warn('[sms] SMS_PROVIDER=console in production — OTP not delivered')
      console.log(`[sms:console] OTP for ${phone}: ${code}`)
      return { provider: 'console', delivered: false }
  }
}

/** Digits with the country code and no "+", e.g. +919812345678 -> 919812345678. */
const msisdn = (phone) => {
  const digits = String(phone).replace(/\D/g, '')
  return digits.length === 10 ? `91${digits}` : digits
}

/**
 * Fills the DLT-approved template. The result must stay character-for-character
 * identical to the approved text or the operator drops it (ErrorCode 024).
 *
 * Two placeholder styles work, so the template can be pasted straight off the
 * SMSIndiaHub "Manage Template" page:
 *   ##var##  the DLT variable fields, filled in order: brand, company, then the code
 *   {brand} {company} {otp} {sender}  named, in any order
 *
 * In .env the value MUST be wrapped in double quotes. Unquoted, dotenv reads the
 * " #" of the first ##var## as the start of a comment and keeps only "Welcome to".
 */
export function otpMessageFor(code) {
  const { otpTemplate, brand, company, senderId } = env.sms.smsindiahub
  const fields = [brand, company, code]
  let next = 0
  return otpTemplate
    .replaceAll('##var##', (token) => (next < fields.length ? fields[next++] : token))
    .replaceAll('{brand}', brand)
    .replaceAll('{company}', company)
    .replaceAll('{otp}', code)
    .replaceAll('{sender}', senderId)
}

/**
 * SMSIndiaHub: GET https://cloud.smsindiahub.in/api/mt/SendSMS
 * Answers 200 with JSON { ErrorCode, ErrorMessage, JobId, MessageData }; only
 * ErrorCode "000" means accepted, so the HTTP status alone is not enough.
 */
async function sendViaSmsIndiaHub(phone, code) {
  const { apiKey, senderId, channel, dcs, route, peId, dltTemplateId } = env.sms.smsindiahub
  if (!apiKey || !senderId) throw new ApiError(500, 'SMS is not configured', { code: 'SMS_NOT_CONFIGURED' })

  const url = new URL('https://cloud.smsindiahub.in/api/mt/SendSMS')
  url.searchParams.set('APIKey', apiKey)
  url.searchParams.set('senderid', senderId)
  url.searchParams.set('channel', channel)
  url.searchParams.set('DCS', dcs)
  url.searchParams.set('flashsms', '0')
  url.searchParams.set('number', msisdn(phone))
  url.searchParams.set('text', otpMessageFor(code))
  if (route) url.searchParams.set('route', route)
  if (peId) url.searchParams.set('PEId', peId)
  if (dltTemplateId) url.searchParams.set('DLTTemplateId', dltTemplateId)

  let response
  try {
    response = await fetch(url, { method: 'GET' })
  } catch (error) {
    console.error('[sms:smsindiahub] network error', error.message)
    throw new ApiError(502, 'We could not send the code. Please try again.', { code: 'SMS_FAILED' })
  }

  const body = await response.text()
  let data = {}
  try {
    data = JSON.parse(body)
  } catch {
    /* non-JSON answer: keep the raw body for the log below */
  }
  const errorCode = String(data.ErrorCode ?? '')
  const accepted = response.ok && /^0+$/.test(errorCode)
  if (!accepted) {
    // 024 = the text does not match the DLT template; 021 = out of credits; 015 = sender id not approved.
    console.error('[sms:smsindiahub] send failed', response.status, errorCode, data.ErrorMessage || body.slice(0, 200))
    throw new ApiError(502, 'We could not send the code. Please try again.', { code: 'SMS_FAILED' })
  }
  return { provider: 'smsindiahub', delivered: true, jobId: data.JobId }
}

async function sendViaMsg91(phone, code) {
  const { authKey, otpTemplateId } = env.sms.msg91
  if (!authKey || !otpTemplateId) throw new ApiError(500, 'SMS is not configured', { code: 'SMS_NOT_CONFIGURED' })

  const url = new URL('https://control.msg91.com/api/v5/otp')
  url.searchParams.set('template_id', otpTemplateId)
  url.searchParams.set('mobile', phone.replace(/^\+/, ''))
  url.searchParams.set('otp', code)

  const response = await fetch(url, { method: 'POST', headers: { authkey: authKey, 'Content-Type': 'application/json' } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || data.type === 'error') {
    console.error('[sms:msg91] send failed', response.status, data.message)
    throw new ApiError(502, 'We could not send the code. Please try again.', { code: 'SMS_FAILED' })
  }
  return { provider: 'msg91', delivered: true }
}

async function sendViaTwilio(phone, body) {
  const { accountSid, authToken, from } = env.sms.twilio
  if (!accountSid || !authToken || !from) throw new ApiError(500, 'SMS is not configured', { code: 'SMS_NOT_CONFIGURED' })

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: phone, From: from, Body: body }),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    console.error('[sms:twilio] send failed', response.status, data.message)
    throw new ApiError(502, 'We could not send the code. Please try again.', { code: 'SMS_FAILED' })
  }
  return { provider: 'twilio', delivered: true }
}
