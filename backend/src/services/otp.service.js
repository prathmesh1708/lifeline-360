import { env, isProduction } from '../config/env.js'
import Otp from '../models/auth/Otp.js'
import { ApiError } from '../utils/ApiError.js'
import { randomDigits, safeEqual, sha256 } from '../utils/crypto.js'
import { sendOtpSms } from './sms.service.js'

const hashCode = (phone, code) => sha256(`${phone}:${code}`)

/** Dev code works everywhere outside production; in production only for listed test phones (store reviewers). */
function fixedCodeFor(phone) {
  if (!env.otp.devCode) return null
  if (!isProduction || env.otp.fixedForAll) return env.otp.devCode
  return env.otp.testPhones.includes(phone) ? env.otp.devCode : null
}

export async function sendOtp(phone, purpose = 'login') {
  const existing = await Otp.findOne({ phone, purpose })
  const now = Date.now()

  if (existing && now - existing.lastSentAt.getTime() < env.otp.resendAfterSeconds * 1000) {
    const wait = Math.ceil((env.otp.resendAfterSeconds * 1000 - (now - existing.lastSentAt.getTime())) / 1000)
    throw new ApiError(429, `Please wait ${wait} seconds before requesting a new code.`, { code: 'OTP_COOLDOWN' })
  }
  const stillValid = existing && existing.expiresAt.getTime() > now
  if (stillValid && existing.sendCount >= 5) {
    throw new ApiError(429, 'Too many codes requested. Try again in a few minutes.', { code: 'OTP_TOO_MANY' })
  }

  const fixed = fixedCodeFor(phone)
  const code = fixed || randomDigits(env.otp.length)

  await Otp.findOneAndUpdate(
    { phone, purpose },
    {
      codeHash: hashCode(phone, code),
      attempts: 0,
      expiresAt: new Date(now + env.otp.ttlSeconds * 1000),
      lastSentAt: new Date(now),
      sendCount: stillValid ? existing.sendCount + 1 : 1,
    },
    { upsert: true }
  )

  if (fixed) {
    console.log(`[otp] fixed test code in use for ${phone}`)
  } else {
    try {
      await sendOtpSms(phone, code)
    } catch (error) {
      // Nothing was delivered, so don't make them sit out the resend cooldown
      // for a code they never got: clear the record and let them try again now.
      await Otp.deleteOne({ phone, purpose })
      throw error
    }
  }

  return { expiresIn: env.otp.ttlSeconds, resendAfter: env.otp.resendAfterSeconds }
}

/**
 * Checks a code. With `consume: false` a correct code stays valid (used when the
 * caller may still reject for another reason, e.g. a partner who must pick a role);
 * call consumeOtp() once sign-in really succeeds.
 */
export async function verifyOtp(phone, code, purpose = 'login', { consume = true } = {}) {
  const otp = await Otp.findOne({ phone, purpose })
  if (!otp || otp.expiresAt.getTime() < Date.now()) {
    throw new ApiError(400, 'This code has expired. Request a new one.', { code: 'OTP_EXPIRED', fieldErrors: { code: 'Code expired' } })
  }
  if (otp.attempts >= env.otp.maxAttempts) {
    await otp.deleteOne()
    throw new ApiError(429, 'Too many wrong attempts. Request a new code.', { code: 'OTP_LOCKED' })
  }
  if (!safeEqual(otp.codeHash, hashCode(phone, code))) {
    otp.attempts += 1
    await otp.save()
    throw new ApiError(400, 'That code is not correct.', { code: 'OTP_INVALID', fieldErrors: { code: 'Incorrect code' } })
  }
  if (consume) await otp.deleteOne()
}

export async function consumeOtp(phone, purpose = 'login') {
  await Otp.deleteOne({ phone, purpose })
}
