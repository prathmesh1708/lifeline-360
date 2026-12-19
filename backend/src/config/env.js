import dotenv from 'dotenv'

dotenv.config()

/**
 * Business time zone (Phase 11 recheck). Doctor slots, lab collection days and
 * caretaker schedules are wall-clock times in India; most cloud servers run in
 * UTC, which would shift every slot by 5½ hours. Node follows process.env.TZ,
 * so set it before anything uses dates. Override with APP_TIMEZONE.
 */
process.env.TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata'

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

const toBool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase())
}

const toList = (value, fallback = []) =>
  value
    ? String(value)
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : fallback

/**
 * Centralised, validated access to process.env. Add new variables here (with a
 * sane default where it makes sense) instead of reading process.env directly
 * elsewhere in the app.
 */
export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toInt(process.env.PORT, 5000),

  /** Allowed browser origins. Comma-separate for multiple deployments. */
  clientUrls: toList(process.env.CLIENT_URL, ['http://localhost:5173']),

  /** The only database. No fallback: the server and seed refuse to start without it. */
  mongodbUri: process.env.MONGODB_URI || '',
  auth: {
    /** Signs short-lived access tokens (apps + admin). */
    accessSecret:
      process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || 'dev_access_secret_change_me',
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    /** Refresh tokens are random strings stored hashed; this is their lifetime in days. */
    refreshTtlDays: toInt(process.env.REFRESH_TOKEN_TTL_DAYS, 30),
    adminRefreshTtlDays: toInt(process.env.ADMIN_REFRESH_TOKEN_TTL_DAYS, 7),
    /** Encrypts admin TOTP secrets at rest (any long random string). */
    encryptionKey: process.env.ENCRYPTION_KEY || 'dev_encryption_key_change_me',
    cookieDomain: process.env.COOKIE_DOMAIN || undefined,
    /** Admin panel URL, used in password-reset emails. */
    adminUrl: process.env.ADMIN_URL || 'http://localhost:5173/admin',
  },

  otp: {
    length: toInt(process.env.OTP_LENGTH, 6),
    ttlSeconds: toInt(process.env.OTP_TTL_SECONDS, 300),
    maxAttempts: toInt(process.env.OTP_MAX_ATTEMPTS, 5),
    resendAfterSeconds: toInt(process.env.OTP_RESEND_AFTER_SECONDS, 30),
    /** Fixed OTP for development / store review numbers. Never active in production. */
    devCode: process.env.OTP_DEV_CODE || '',
    /** DEMO ONLY: accept devCode for EVERY number, even in production. Anyone can then log in as anyone. */
    fixedForAll: process.env.OTP_FIXED_FOR_ALL === 'true',
    /** Comma-separated phones that always accept the devCode (e.g. app-store reviewers). */
    testPhones: toList(process.env.OTP_TEST_PHONES),
  },

  sms: {
    /** 'console' | 'smsindiahub' | 'msg91' | 'twilio' */
    provider: (process.env.SMS_PROVIDER || 'console').toLowerCase(),
    /**
     * SMSIndiaHub (cloud.smsindiahub.in) — the live provider for this project.
     * The message body must match the DLT-approved template character for
     * character, or the operator drops it with ErrorCode 024 (template
     * mismatch). Placeholders {brand}, {company}, {otp} and {sender} fill the
     * three ##var## fields and the sender-id suffix of the approved template.
     */
    smsindiahub: {
      apiKey: process.env.SMSINDIAHUB_API_KEY || '',
      senderId: process.env.SMSINDIAHUB_SENDER_ID || '',
      /** 'Trans' for OTP / transactional, 'Promo' for marketing. */
      channel: process.env.SMSINDIAHUB_CHANNEL || 'Trans',
      /** 0 = plain GSM text, 8 = Unicode. */
      dcs: process.env.SMSINDIAHUB_DCS || '0',
      route: process.env.SMSINDIAHUB_ROUTE || '',
      /** DLT principal-entity id (the DLT-EntityId on the Manage SenderId page). */
      peId: process.env.SMSINDIAHUB_PE_ID || '',
      /** DLT template id of the approved OTP template. */
      dltTemplateId: process.env.SMSINDIAHUB_DLT_TEMPLATE_ID || '',
      brand: process.env.SMSINDIAHUB_BRAND || 'Lifeline 360',
      company: process.env.SMSINDIAHUB_COMPANY || 'Lifeline 360',
      otpTemplate:
        process.env.SMSINDIAHUB_OTP_TEMPLATE ||
        'Welcome to {brand}, powered by {company}. Your OTP for registration {otp}. This OTP is valid for 10 minutes. Please do not share it with anyone.{sender}',
    },
    msg91: {
      authKey: process.env.MSG91_AUTH_KEY || '',
      otpTemplateId: process.env.MSG91_OTP_TEMPLATE_ID || '',
    },
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID || '',
      authToken: process.env.TWILIO_AUTH_TOKEN || '',
      from: process.env.TWILIO_FROM || '',
    },
  },

  /**
   * Where the internet reaches this API, e.g. https://api.lifeline360.in (no
   * trailing slash). Twilio reports call progress here and signs this address.
   */
  publicApiUrl: (process.env.PUBLIC_API_URL || '').replace(/\/+$/, ''),

  /** In-app calling. Twilio uses the same TWILIO_ACCOUNT_SID / AUTH_TOKEN as SMS. */
  calls: {
    /** 'console' (places no call) | 'twilio' */
    provider: (process.env.CALL_PROVIDER || 'console').toLowerCase(),
    /** The voice-capable Lifeline number both people see, in +E.164. */
    twilioVoiceFrom: process.env.TWILIO_VOICE_FROM || '',
  },

  payments: {
    /** 'mock' (development: payments succeed after a test confirmation) | 'razorpay'. */
    provider: (process.env.PAYMENT_PROVIDER || 'mock').toLowerCase(),
    razorpay: {
      keyId: process.env.RAZORPAY_KEY_ID || '',
      keySecret: process.env.RAZORPAY_KEY_SECRET || '',
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    },
  },

  seedAdmin: {
    name: process.env.SEED_ADMIN_NAME || 'Super Admin',
    email: process.env.SEED_ADMIN_EMAIL || 'admin@lifeline360.in',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin@123456',
  },

  /**
   * Number of proxy hops in front of this server (0 when running directly).
   * express-rate-limit needs an accurate value to identify client IPs, and
   * rejects the blanket `true` because it lets anyone spoof X-Forwarded-For.
   */
  trustProxy: toInt(process.env.TRUST_PROXY, 0),

  mail: {
    /** 'smtp' | 'resend' | 'console'. Defaults to console so forms work unconfigured. */
    provider: (process.env.MAIL_PROVIDER || 'console').toLowerCase(),

    /** Envelope sender. */
    from: process.env.MAIL_FROM || 'App Support <no-reply@example.com>',

    to: toList(process.env.MAIL_TO, ['admin@example.com']),

    smtp: {
      host: process.env.SMTP_HOST || '',
      port: toInt(process.env.SMTP_PORT, 587),
      secure: toBool(process.env.SMTP_SECURE, false),
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
    },

    resendApiKey: process.env.RESEND_API_KEY || '',
  },

  captcha: {
    /**
     * Cloudflare Turnstile secret. Empty by default: the forms ship protected by
     * honeypot + timing + rate limiting, and Turnstile verification activates
     * automatically once this and the frontend's VITE_TURNSTILE_SITE_KEY are set.
     */
    turnstileSecret: process.env.TURNSTILE_SECRET_KEY || '',
    verifyUrl: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  },

  upload: {
    maxFileSizeBytes: toInt(process.env.MAX_UPLOAD_BYTES, 5 * 1024 * 1024),
    allowedExtensions: ['.pdf', '.doc', '.docx'],
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
  },

  spam: {
    /** A human cannot complete these forms faster than this. */
    minFormFillMs: toInt(process.env.MIN_FORM_FILL_MS, 3000),
    /** Reject stale tabs — the token is too old to be a real session. */
    maxFormAgeMs: toInt(process.env.MAX_FORM_AGE_MS, 6 * 60 * 60 * 1000),
  },

  /** Push notifications (Phase 10). */
  push: {
    provider: (process.env.PUSH_PROVIDER || 'none').toLowerCase(),
    projectId: process.env.FCM_PROJECT_ID || '',
    clientEmail: process.env.FCM_CLIENT_EMAIL || '',
    privateKey: process.env.FCM_PRIVATE_KEY || '',
  },

  /** Google Maps Platform server key: geocoding, places, directions, ETAs. Empty = straight-line fallback. */
  maps: {
    googleApiKey: process.env.GOOGLE_MAPS_API_KEY || '',
  },

  /** Reading prescription photos with Claude (vision). Empty key = pharmacists read them by hand. */
  rx: {
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.RX_READ_MODEL || 'claude-opus-5-5',
  },

  rateLimit: {
    windowMs: toInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    /** Submissions per IP per window. The legacy PHP allowed 1 per 300s. */
    max: toInt(process.env.RATE_LIMIT_MAX, 5),
  },
}

export const isProduction = env.nodeEnv === 'production'

/** True once a real mail transport is configured. */
export const isMailConfigured =
  (env.mail.provider === 'smtp' && Boolean(env.mail.smtp.host)) ||
  (env.mail.provider === 'resend' && Boolean(env.mail.resendApiKey))

/** True once Turnstile is configured on this server. */
export const isCaptchaEnabled = Boolean(env.captcha.turnstileSecret)

/**
 * Warns loudly about configuration that is fine locally but wrong in
 * production. Called once at startup.
 */
/**
 * Settings that must never reach production (Phase 11). The server refuses to
 * start instead of running unsafely. Called once at startup.
 */
export function assertProductionConfig() {
  if (!isProduction) return
  const problems = []
  if (env.auth.accessSecret.startsWith('dev_') || env.auth.accessSecret.length < 32) problems.push('JWT_ACCESS_SECRET must be a long random value (32+ characters).')
  if (env.auth.encryptionKey.startsWith('dev_') || env.auth.encryptionKey.length < 32) problems.push('ENCRYPTION_KEY must be a long random value (32+ characters).')
  if (env.sms.provider === 'console') problems.push('SMS_PROVIDER is "console" — OTPs would be written to the server log. Use smsindiahub, msg91 or twilio.')
  if (env.sms.provider === 'smsindiahub' && !(env.sms.smsindiahub.apiKey && env.sms.smsindiahub.senderId))
    problems.push('SMS_PROVIDER is "smsindiahub" but SMSINDIAHUB_API_KEY / SMSINDIAHUB_SENDER_ID are missing.')
  if (env.otp.fixedForAll) problems.push('OTP_FIXED_FOR_ALL=true accepts one fixed code for every number — anyone could sign in as anyone.')
  if (env.payments.provider === 'mock') problems.push('PAYMENT_PROVIDER is "mock" — set razorpay with live keys.')
  if (env.otp.devCode && !env.otp.testPhones.length) problems.push('OTP_DEV_CODE is set without OTP_TEST_PHONES — remove it in production.')
  if (/localhost|127\.0\.0\.1/.test(env.mongodbUri)) problems.push('MONGODB_URI points at a local database.')
  if (problems.length) {
    throw new Error(`Refusing to start in production:\n  - ${problems.join('\n  - ')}`)
  }
}

export function reportConfigWarnings() {
  const warnings = []

  if (!isMailConfigured) {
    warnings.push(
      `MAIL_PROVIDER is "${env.mail.provider}" — submissions will be logged to the console, not emailed. Set MAIL_PROVIDER=smtp (with SMTP_*) or resend (with RESEND_API_KEY) to deliver mail.`
    )
  }

  if (!process.env.MAIL_TO) {
    warnings.push(
      `MAIL_TO is not set — falling back to ${env.mail.to.join(', ')}. Confirm the real recipient before launch (PRD B11.5).`
    )
  }

  if (env.sms.provider === 'console') {
    warnings.push('SMS_PROVIDER is "console" — OTPs are printed to this log, not texted.')
  }

  if (env.sms.provider === 'smsindiahub') {
    const { apiKey, senderId, dltTemplateId, peId } = env.sms.smsindiahub
    if (!apiKey) warnings.push('SMSINDIAHUB_API_KEY is empty — OTP texts will fail.')
    if (!senderId) warnings.push('SMSINDIAHUB_SENDER_ID is empty — OTP texts will fail.')
    if (!dltTemplateId || !peId) {
      warnings.push('SMSINDIAHUB_DLT_TEMPLATE_ID / SMSINDIAHUB_PE_ID are not both set — operators may reject the text (DLT scrubbing).')
    }
    if (env.otp.ttlSeconds !== 600) {
      warnings.push(`OTP_TTL_SECONDS is ${env.otp.ttlSeconds} but the approved DLT template says the code is valid for 10 minutes — set 600 so the text matches.`)
    }
  }

  if (env.otp.fixedForAll) {
    warnings.push('OTP_FIXED_FOR_ALL=true — every number accepts OTP_DEV_CODE and no text is sent. Turn it off to text real codes.')
  }

  if (env.calls.provider === 'console') {
    warnings.push('CALL_PROVIDER is "console" — in-app calls are only logged, and refused in production. Set twilio with TWILIO_VOICE_FROM and PUBLIC_API_URL.')
  } else if (env.calls.provider === 'twilio') {
    const missing = Object.entries({
      TWILIO_ACCOUNT_SID: env.sms.twilio.accountSid,
      TWILIO_AUTH_TOKEN: env.sms.twilio.authToken,
      TWILIO_VOICE_FROM: env.calls.twilioVoiceFrom,
      PUBLIC_API_URL: env.publicApiUrl,
    }).filter(([, v]) => !v)
    if (missing.length) warnings.push(`CALL_PROVIDER is "twilio" but ${missing.map(([k]) => k).join(', ')} missing — in-app calls will be refused.`)
  }

  if (env.payments.provider === 'mock') {
    warnings.push('PAYMENT_PROVIDER is "mock" — payments are simulated. Set PAYMENT_PROVIDER=razorpay with RAZORPAY_* keys for real payments.')
  }

  if (isProduction && env.auth.accessSecret.startsWith('dev_')) {
    warnings.push('JWT_ACCESS_SECRET is the development default — set a long random value.')
  }

  if (isProduction && env.auth.encryptionKey.startsWith('dev_')) {
    warnings.push('ENCRYPTION_KEY is the development default — set a long random value.')
  }

  if (!isCaptchaEnabled) {
    warnings.push(
      'TURNSTILE_SECRET_KEY is not set — running with honeypot, timing and rate-limit protection only.'
    )
  }

  if (isProduction && warnings.length) {
    warnings.forEach((warning) => console.warn(`[config] WARNING: ${warning}`))
  } else if (warnings.length) {
    warnings.forEach((warning) => console.warn(`[config] ${warning}`))
  }
}
