import rateLimit from 'express-rate-limit'
import { env } from '../config/env.js'

/** The automated API tests (NODE_ENV=test, tests/run-api-tests.mjs) run hundreds of requests from one machine. */
const testRun = process.env.NODE_ENV === 'test'

/**
 * Per-IP submission limit for the form endpoints.
 *
 * The legacy PHP enforced one submission per 300 seconds per PHP session, which
 * a bot defeats by not sending the session cookie. This is keyed on IP instead.
 */
export const formLimiter = rateLimit({
  skip: () => testRun,
  windowMs: env.rateLimit.windowMs,
  limit: env.rateLimit.max,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message:
      'Too many submissions from this network. Please wait a few minutes and try again.',
  },
})

/**
 * Looser ceiling on the API as a whole, to blunt scripted abuse. Admin-panel
 * routes are skipped: they need a signed-in admin, staff in one office share an
 * IP, and the panel's lists make many small requests. Admin sign-in has its own
 * stricter limit (adminAuthLimiter).
 */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  // Per IP per minute. Raise with API_RATE_LIMIT_PER_MINUTE (the automated test run does).
  limit: Number(process.env.API_RATE_LIMIT_PER_MINUTE) || 120,
  // Pictures are skipped too: one screen loads many, and a mobile network shares one address between customers.
  skip: (req) => testRun || (req.method === 'GET' && req.path.startsWith('/v1/public/media/')) || (req.path.startsWith('/v1/admin/') && !req.path.startsWith('/v1/admin/auth/')),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.' },
})

/**
 * OTP sends: per IP, on top of the per-phone cooldown in otp.service. Kept
 * moderate because mobile carriers put many users behind one IP (CGNAT).
 */
export const otpLimiter = rateLimit({
  skip: () => testRun,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many code requests. Please try again later.', code: 'RATE_LIMITED' },
})

/** Admin sign-in, 2FA and password reset: per IP, on top of per-account lockout. */
export const adminAuthLimiter = rateLimit({
  skip: () => testRun,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again later.', code: 'RATE_LIMITED' },
})

/** OTP checks: per IP. Brute force is stopped per code by OTP_MAX_ATTEMPTS. */
export const otpVerifyLimiter = rateLimit({
  skip: () => testRun,
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again later.', code: 'RATE_LIMITED' },
})
