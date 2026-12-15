import Device from '../../models/auth/Device.js'
import { Partner } from '../../models/partners/index.js'
import {
  APP_ACCOUNT_ROLES,
  accountModel,
  personIdForPhone,
} from '../../models/auth/accounts.js'
import { ApiError } from '../../utils/ApiError.js'
import { loadAccountForToken } from '../../middleware/authMiddleware.js'
import { consumeOtp, sendOtp, verifyOtp } from '../../services/otp.service.js'
import {
  issueTokens,
  revokeAllFor,
  revokeRefreshToken,
  rotateRefreshToken,
} from '../../services/token.service.js'

const blocked = () =>
  new ApiError(403, 'Your account has been blocked. Contact support.', {
    code: 'ACCOUNT_BLOCKED',
  })

/** This app's existing login accounts for a phone (Partner app: vendor and/or caretaker). */
const accountsFor = (app, phone) =>
  Promise.all(APP_ACCOUNT_ROLES[app].map((role) => accountModel(role).findOne({ phone })))

/**
 * Apps with two login roles ask which one a brand-new phone number is signing
 * up as. Each app says it in its own words; the app shows the choice.
 */
const ROLE_REQUIRED_MESSAGE = {
  driver: 'Choose whether you drive an ambulance or deliver medicines.',
  partner: 'Choose whether you are a medicine vendor or a caretaker.',
}

/** Panels whose profile has a public contact phone that people may mistake for the login number. */
const CONTACT_PHONE_ROLES = ['lab', 'blood_bank', 'hospital']

/**
 * Signing in with a lab's / blood bank's / hospital's *contact* number (the
 * one patients see) instead of its login number would silently start a second, empty
 * registration. When the number is another partner's contact phone and this
 * login has nothing of its own yet, say which login to use instead. Runs after
 * the OTP check, so only the holder of that phone learns the hint.
 */
async function contactNumberClash(role, phone, user) {
  if (!CONTACT_PHONE_ROLES.includes(role)) return null
  const last10 = phone.slice(-10)
  const other = await Partner.findOne({
    role,
    'details.phone': { $regex: `${last10}$` },
    ...(user ? { user: { $ne: user._id } } : {}),
  })
    .select('user displayName')
    .lean()
  if (!other) return null
  if (user) {
    const own = await Partner.findOne({ user: user._id, role })
      .select('status profileCompleted details')
      .lean()
    const started =
      own &&
      (own.status !== 'draft' ||
        own.profileCompleted ||
        Object.values(own.details || {}).some((v) => v !== '' && v != null))
    if (started) return null
  }
  const login = await accountModel(role).findById(other.user).select('phone').lean()
  if (!login) return null
  return new ApiError(
    409,
    `This is the contact number of ${other.displayName || 'a registered partner'}, not its login. Sign in with the registered login number ending in ${login.phone.slice(-4)}.`,
    { code: 'CONTACT_NUMBER_NOT_LOGIN' }
  )
}

/** POST /api/v1/auth/otp/send  { phone, app } */
export async function sendLoginOtp(req, res) {
  const { phone, app } = req.body
  const existing = (await accountsFor(app, phone)).filter(Boolean)
  if (existing.length && existing.every((a) => a.status === 'blocked')) throw blocked()
  const result = await sendOtp(phone)
  res.json({ success: true, message: 'Code sent', data: result })
}

/**
 * POST /api/v1/auth/otp/verify  { phone, app, code, role? }
 * Signs in to this app's own login collection, creating the account on first
 * sign-in. Apps with two login roles (Driver: driver / medicine_delivery,
 * Partner: vendor / caretaker) take `role`; without it the person's existing
 * login for that app is used, or ROLE_REQUIRED is returned.
 */
export async function verifyLoginOtp(req, res) {
  const { phone, code, app, role } = req.body
  await verifyOtp(phone, code, 'login', { consume: false })

  const allowed = APP_ACCOUNT_ROLES[app]
  let accountRole
  if (allowed.length === 1) accountRole = allowed[0]
  else if (role) accountRole = role
  else {
    const existing = (await accountsFor(app, phone)).find(
      (a) => a && a.status !== 'deleted'
    )
    if (!existing) {
      throw new ApiError(
        422,
        ROLE_REQUIRED_MESSAGE[app] ?? 'Choose which kind of account this is.',
        {
          code: 'ROLE_REQUIRED',
          fieldErrors: { role: 'Choose a role' },
        }
      )
    }
    accountRole = existing.role
  }

  const Account = accountModel(accountRole)
  let user = await Account.findOne({ phone })
  const clash = await contactNumberClash(accountRole, phone, user)
  if (clash) throw clash
  const isNewUser = !user
  if (!user) user = new Account({ _id: await personIdForPhone(phone), phone })
  if (user.status === 'blocked') throw blocked()
  if (user.status === 'deleted') user.status = 'active'

  user.lastLoginAt = new Date()
  user.loginCount = (user.loginCount || 0) + 1
  await user.save()
  await consumeOtp(phone)

  const tokens = await issueTokens({
    subjectType: 'user',
    subject: user._id,
    app,
    account: accountRole,
    req,
  })
  res.json({
    success: true,
    data: { ...tokens, isNewUser, user: user.toPublic() },
  })
}

/** POST /api/v1/auth/refresh  { refreshToken } */
export async function refresh(req, res) {
  const result = await rotateRefreshToken(req.body.refreshToken, 'user', req)
  const user = await loadAccountForToken({
    sub: result.subject,
    app: result.app,
    acct: result.account,
  })
  if (!user || user.status !== 'active')
    throw new ApiError(401, 'Session expired', { code: 'USER_INACTIVE' })
  res.json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      refreshExpiresAt: result.refreshExpiresAt,
    },
  })
}

/** POST /api/v1/auth/logout  { refreshToken, fcmToken? } */
export async function logout(req, res) {
  await revokeRefreshToken(req.body?.refreshToken)
  if (req.body?.fcmToken)
    await Device.deleteOne({
      fcmToken: req.body.fcmToken,
      user: req.user._id,
      app: req.clientApp,
    })
  res.json({ success: true, message: 'Signed out' })
}

/** POST /api/v1/auth/logout-all */
export async function logoutAll(req, res) {
  // Only this login: the same person's other logins (e.g. their Driver app) stay signed in.
  await revokeAllFor('user', req.user._id, req.user.role)
  await Device.deleteMany({ user: req.user._id, app: req.clientApp })
  res.json({ success: true, message: 'Signed out on all devices' })
}

/** GET /api/v1/auth/me */
export async function getMe(req, res) {
  res.json({ success: true, data: { user: req.user.toPublic() } })
}

/** PATCH /api/v1/auth/me */
export async function updateMe(req, res) {
  const user = req.user
  Object.assign(user, req.body)
  if (user.name) user.profileCompleted = true
  await user.save()
  res.json({ success: true, data: { user: user.toPublic() } })
}

/**
 * DELETE /api/v1/auth/me — store-required account deletion of this login only.
 * Keeps the record for bookings/ledger, strips personal data.
 */
export async function deleteMe(req, res) {
  const user = req.user
  user.status = 'deleted'
  user.name = ''
  user.email = ''
  user.dob = ''
  user.avatarUrl = ''
  user.phone = `deleted:${user._id}`
  await user.save()
  await revokeAllFor('user', user._id, user.role)
  await Device.deleteMany({ user: user._id, app: req.clientApp })
  res.json({ success: true, message: 'Your account has been deleted' })
}

/** POST /api/v1/auth/devices — register / refresh the FCM token for push. */
export async function registerDevice(req, res) {
  const { fcmToken, platform, appVersion = '', deviceModel = '' } = req.body
  await Device.findOneAndUpdate(
    { fcmToken },
    {
      user: req.user._id,
      app: req.clientApp,
      platform,
      appVersion,
      deviceModel,
      lastSeenAt: new Date(),
    },
    { upsert: true }
  )
  res.json({ success: true, message: 'Device registered' })
}
