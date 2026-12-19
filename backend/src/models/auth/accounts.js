import mongoose from 'mongoose'

/**
 * App sign-in accounts — one collection per login, so each login's
 * credentials live only in its own place:
 *
 *   customer          → user_logins                 (User app)
 *   driver            → driver_logins               (Driver app, ambulance)
 *   medicine_delivery → medicine_delivery_logins    (Driver app, medicine delivery rider)
 *   vendor            → medicine_partner_logins     (Partner app, medicine vendor)
 *   caretaker         → caretaker_logins            (Partner app, caretaker)
 *   lab               → laboratory_logins           (Laboratory panel)
 *   blood_bank        → blood_bank_logins           (Blood Bank panel)
 *   hospital          → hospital_logins             (Hospital panel)
 *
 * A login never reads or writes another login's collection. When the same
 * phone number has more than one login (e.g. a customer who is also a driver),
 * each login has its own document, and they share the same `_id` — the
 * person id. Bookings, ledger entries, KYC profiles, wallets and inboxes keep
 * pointing at that one id, and each reference resolves in the collection of
 * the role it names (a booking's `driver` → driver_logins, its `customer` →
 * user_logins).
 */
export const APP_ROLES = [
  'customer',
  'driver',
  'medicine_delivery',
  'vendor',
  'caretaker',
  'lab',
  'blood_bank',
  'hospital',
]
export const USER_STATUSES = ['active', 'blocked', 'deleted']

export const ACCOUNT_COLLECTIONS = {
  customer: 'user_logins',
  driver: 'driver_logins',
  medicine_delivery: 'medicine_delivery_logins',
  vendor: 'medicine_partner_logins',
  caretaker: 'caretaker_logins',
  lab: 'laboratory_logins',
  blood_bank: 'blood_bank_logins',
  hospital: 'hospital_logins',
}

export const ACCOUNT_MODEL_NAMES = {
  customer: 'CustomerAccount',
  driver: 'DriverAccount',
  medicine_delivery: 'MedicineDeliveryAccount',
  vendor: 'VendorAccount',
  caretaker: 'CaretakerAccount',
  lab: 'LabAccount',
  blood_bank: 'BloodBankAccount',
  hospital: 'HospitalAccount',
}

/** Which login roles each client app signs in to. The Driver and Partner apps have two each. */
export const APP_ACCOUNT_ROLES = {
  user: ['customer'],
  driver: ['driver', 'medicine_delivery'],
  partner: ['vendor', 'caretaker'],
  bloodbank: ['blood_bank'],
  lab: ['lab'],
  hospital: ['hospital'],
}

/** The client app a login role uses (for inbox / push routing). */
export const ROLE_APP = {
  customer: 'user',
  driver: 'driver',
  medicine_delivery: 'driver',
  vendor: 'partner',
  caretaker: 'partner',
  lab: 'lab',
  blood_bank: 'bloodbank',
  hospital: 'hospital',
}

export const PARTNER_ACCOUNT_ROLES = [
  'driver',
  'medicine_delivery',
  'vendor',
  'caretaker',
  'lab',
  'blood_bank',
  'hospital',
]

function buildSchema(role) {
  const schema = new mongoose.Schema(
    {
      // The person id: shared by all of one phone's logins (see the note above).
      _id: {
        type: mongoose.Schema.Types.ObjectId,
        default: () => new mongoose.Types.ObjectId(),
      },
      phone: { type: String, required: true, unique: true, trim: true }, // E.164, e.g. +919876543210
      role: { type: String, enum: [role], default: role, immutable: true },
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, lowercase: true, default: '' },
      gender: { type: String, enum: ['', 'Male', 'Female', 'Other'], default: '' },
      dob: { type: String, default: '' }, // YYYY-MM-DD
      bloodGroup: { type: String, default: '' },
      avatarUrl: { type: String, default: '' },
      language: { type: String, default: 'en' },
      status: { type: String, enum: USER_STATUSES, default: 'active' },
      blockedReason: { type: String, default: '' },
      profileCompleted: { type: Boolean, default: false },
      lastLoginAt: Date,
      loginCount: { type: Number, default: 0 },
      /**
       * Customers only: the state of their Ayushman (PM-JAY) card, cached from
       * CustomerDocument so gating a hospital request is one lookup.
       * none → never uploaded; pending → waiting for an admin; verified; rejected.
       */
      ...(role === 'customer'
        ? {
            ayushman: {
              status: {
                type: String,
                enum: ['none', 'pending', 'verified', 'rejected'],
                default: 'none',
              },
              number: { type: String, default: '' },
              holderName: { type: String, default: '' },
              verifiedAt: Date,
              rejectionReason: { type: String, default: '' },
              /**
               * The verification charge. It falls due when an admin approves
               * the card, never before — nobody pays for a card that is turned
               * down. `amount` is the fee as it stood at approval, so a later
               * change in the admin panel cannot rewrite a bill already sent.
               * Status 'none' covers both "no card yet" and "the fee is set to
               * 0", which is how the charge is switched off.
               */
              fee: {
                status: { type: String, enum: ['none', 'due', 'paid'], default: 'none' },
                amount: { type: Number, default: 0 },
                dueAt: Date,
                paidAt: Date,
                paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
              },
            },
          }
        : {}),
    },
    { timestamps: true, collection: ACCOUNT_COLLECTIONS[role] }
  )
  schema.index({ status: 1, createdAt: -1 })

  /** Kept for code (and apps) that read `roles`: a login account holds exactly one. */
  schema.virtual('roles').get(function roles() {
    return [this.role]
  })

  schema.methods.toPublic = function toPublic() {
    return {
      id: this._id,
      phone: this.phone,
      name: this.name,
      email: this.email,
      gender: this.gender,
      dob: this.dob,
      bloodGroup: this.bloodGroup,
      avatarUrl: this.avatarUrl,
      language: this.language,
      role: this.role,
      roles: [this.role],
      status: this.status,
      profileCompleted: this.profileCompleted,
      ...(this.role === 'customer'
        ? {
            ayushman: {
              status: this.ayushman?.status || 'none',
              number: this.ayushman?.number || '',
              verifiedAt: this.ayushman?.verifiedAt,
              fee: {
                status: this.ayushman?.fee?.status || 'none',
                amount: this.ayushman?.fee?.amount || 0,
                paidAt: this.ayushman?.fee?.paidAt,
              },
            },
          }
        : {}),
      createdAt: this.createdAt,
    }
  }
  return schema
}

export const CustomerAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.customer,
  buildSchema('customer')
)
export const DriverAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.driver,
  buildSchema('driver')
)
export const MedicineDeliveryAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.medicine_delivery,
  buildSchema('medicine_delivery')
)
export const VendorAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.vendor,
  buildSchema('vendor')
)
export const CaretakerAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.caretaker,
  buildSchema('caretaker')
)
export const LabAccount = mongoose.model(ACCOUNT_MODEL_NAMES.lab, buildSchema('lab'))
export const BloodBankAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.blood_bank,
  buildSchema('blood_bank')
)
export const HospitalAccount = mongoose.model(
  ACCOUNT_MODEL_NAMES.hospital,
  buildSchema('hospital')
)

const MODELS = {
  customer: CustomerAccount,
  driver: DriverAccount,
  medicine_delivery: MedicineDeliveryAccount,
  vendor: VendorAccount,
  caretaker: CaretakerAccount,
  lab: LabAccount,
  blood_bank: BloodBankAccount,
  hospital: HospitalAccount,
}

/** The account model for a login role. Throws on an unknown role so a typo can never fall back to another login's data. */
export function accountModel(role) {
  const model = MODELS[role]
  if (!model) throw new Error(`Unknown account role "${role}"`)
  return model
}

/** Refs that depend on a role stored on the same document (Partner.user, LedgerEntry.user, Payout.user). */
export const refByRoleField = (field = 'role') =>
  function accountRef(doc) {
    return ACCOUNT_MODEL_NAMES[(doc ?? this)?.[field]] || ACCOUNT_MODEL_NAMES.customer
  }

/**
 * The person id for a phone: an existing login's `_id` if the phone already has
 * one in any collection, otherwise a new id. Lets a second login of the same
 * person keep the same id as their first.
 */
export async function personIdForPhone(phone) {
  for (const role of APP_ROLES) {
    const found = await MODELS[role].findOne({ phone }).select('_id').lean()
    if (found) return found._id
  }
  return new mongoose.Types.ObjectId()
}

/**
 * Looks up accounts in several login collections at once (e.g. a search over
 * every partner login). Results carry their `role`. Lean.
 */
export async function findAccounts(roles, filter, select = '') {
  const lists = await Promise.all(
    roles.map((role) =>
      MODELS[role]
        .find(filter)
        .select(select ? `${select} role` : '')
        .lean()
    )
  )
  return lists.flat()
}

/** Distinct person ids matching a filter in the given login collections (for search boxes). */
export async function findAccountIds(roles, filter, limit = 50) {
  const lists = await Promise.all(
    roles.map((role) => MODELS[role].find(filter).select('_id').limit(limit).lean())
  )
  return [...new Map(lists.flat().map((a) => [String(a._id), a._id])).values()]
}

/** name + phone for person ids, from the given login collections (first match wins, in role order). */
export async function accountsById(ids, roles = APP_ROLES, select = 'name phone') {
  const list = await findAccounts(roles, { _id: { $in: ids } }, select)
  const byId = new Map()
  for (const a of list) if (!byId.has(String(a._id))) byId.set(String(a._id), a)
  return byId
}

/** Finds or creates the `role` login for a phone (seeds, tests, scripts). New logins reuse the person's id. */
export async function upsertAccount(role, phone, fields = {}) {
  const Model = accountModel(role)
  const existing = await Model.findOne({ phone })
  if (existing) return existing
  return Model.create({ _id: await personIdForPhone(phone), phone, ...fields })
}
