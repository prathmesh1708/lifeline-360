import mongoose from 'mongoose'
import { env, isProduction } from '../config/env.js'
import { DEFAULT_ROLES } from '../config/permissions.js'
import AdminRole from '../models/auth/AdminRole.js'
import AdminUser from '../models/auth/AdminUser.js'
import { upsertAccount } from '../models/auth/accounts.js'
import Banner from '../models/content/Banner.js'
import Faq from '../models/content/Faq.js'
import Setting from '../models/content/Setting.js'
import LegalPage from '../models/content/LegalPage.js'
import Zone from '../models/content/Zone.js'
import { SERVICE_KEYS } from '../config/settingsRegistry.js'
import { readFileSync } from 'node:fs'
import { CATALOG } from '../config/catalogRegistry.js'
import { KycDocType } from '../models/partners/index.js'
import { CommissionRule } from '../models/finance/index.js'

/** The website's original FAQs and legal pages (exported by frontend/scripts/exportContent.js). */
const websiteContent = JSON.parse(
  readFileSync(new URL('./seed-data/website-content.json', import.meta.url), 'utf8')
)
/** Starter catalogue: the User app's demo data + the website's hospital directory and membership plans. */
const catalogSeed = JSON.parse(
  readFileSync(new URL('./seed-data/catalog.json', import.meta.url), 'utf8')
)

/**
 * Idempotent: safe to run on every deploy.
 *  - Creates missing default admin roles (never overwrites ones edited in the panel).
 *  - Creates the first Super Admin from SEED_ADMIN_* if none exists.
 *  - Loads the website's FAQs and legal pages, a starter zone and the starter
 *    catalogue, only when those collections are empty (so edits made in the admin panel are never overwritten).
 *  - Development only: demo app accounts for each app.
 */
export async function seedDatabase() {
  if (!env.mongodbUri) throw new Error('MONGODB_URI is not set in backend/.env')
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 })
  console.log('🌱 Connected to MongoDB for seeding')

  for (const role of DEFAULT_ROLES) {
    const result = await AdminRole.updateOne(
      { key: role.key },
      { $setOnInsert: role },
      { upsert: true }
    )
    if (result.upsertedCount) console.log(`✅ Role created: ${role.name}`)
  }

  const superRole = await AdminRole.findOne({ key: 'super_admin' })
  const hasSuperAdmin = await AdminUser.exists({ role: superRole._id })
  if (!hasSuperAdmin) {
    const { name, email, password } = env.seedAdmin
    if (isProduction && password === 'Admin@123456') {
      throw new Error('Set SEED_ADMIN_PASSWORD before seeding production')
    }
    await AdminUser.create({ name, email, password, role: superRole._id })
    console.log(
      `✅ Super Admin created: ${email}  (change the password after first sign-in)`
    )
  } else {
    console.log('ℹ️  Super Admin already exists — left unchanged')
  }

  if (!(await Faq.exists({ audience: 'web' }))) {
    let order = 0
    const docs = websiteContent.faqCategories.flatMap((cat) =>
      cat.items.map((item) => ({
        audience: 'web',
        category: cat.id,
        categoryLabel: cat.label,
        question: item.q,
        answer: item.a,
        featured: Boolean(item.featured),
        services: item.services || [],
        sortOrder: (order += 10),
      }))
    )
    await Faq.insertMany(docs)
    console.log(`✅ Website FAQs loaded: ${docs.length}`)
  }

  for (const page of websiteContent.legal) {
    const result = await LegalPage.updateOne(
      { slug: page.slug },
      { $setOnInsert: page },
      { upsert: true }
    )
    if (result.upsertedCount) console.log(`✅ Legal page loaded: ${page.title}`)
  }

  // The apps' own help questions and partner terms. The marker stops deleted ones
  // from coming back on a later deploy.
  if (!(await Setting.exists({ key: 'seed.appContent' }))) {
    const { faqs, legal } = JSON.parse(
      readFileSync(new URL('./seed-data/app-content.json', import.meta.url), 'utf8')
    )
    for (const audience of ['user', 'driver', 'partner']) {
      if (await Faq.exists({ audience })) continue
      const docs = faqs.filter((f) => f.audience === audience)
      await Faq.insertMany(docs.map((f, i) => ({ ...f, sortOrder: (i + 1) * 10 })))
      console.log(`✅ App FAQs loaded (${audience}): ${docs.length}`)
    }
    for (const page of legal) {
      await LegalPage.updateOne({ slug: page.slug }, { $setOnInsert: page }, { upsert: true })
    }
    await Setting.create({ key: 'seed.appContent', value: true })
  }

  // The two banners the User app opens with. Loaded once: the marker stops them
  // coming back on a later deploy after an admin deletes them.
  if (!(await Setting.exists({ key: 'seed.banners' }))) {
    const banners = JSON.parse(
      readFileSync(new URL('./seed-data/banners.json', import.meta.url), 'utf8')
    )
    if (!(await Banner.exists({ apps: 'user' }))) {
      await Banner.insertMany(banners)
      console.log(`✅ Home banners loaded: ${banners.length}`)
    }
    await Setting.create({ key: 'seed.banners', value: true })
  }

  if (!(await Zone.exists({}))) {
    await Zone.create({
      name: 'New Delhi — Central',
      city: 'New Delhi',
      state: 'Delhi',
      pincodes: ['110001', '110002', '110003', '110005', '110055'],
      services: SERVICE_KEYS.map((s) => s.key),
      notes: 'Starter zone — edit or replace in Admin → Zones & service areas.',
    })
    console.log('✅ Starter zone created (New Delhi — Central)')
  }

  for (const [key, items] of Object.entries(catalogSeed)) {
    const { Model, schema, label } = CATALOG[key]
    if (await Model.exists({})) continue
    await Model.insertMany(items.map((item) => schema.parse(item)))
    console.log(`✅ Catalogue loaded: ${items.length} × ${label.toLowerCase()}`)
  }

  if (!(await KycDocType.exists({}))) {
    const docs = JSON.parse(
      readFileSync(new URL('./seed-data/kyc-doc-types.json', import.meta.url), 'utf8')
    )
    await KycDocType.insertMany(docs)
    console.log(`✅ KYC document types loaded: ${docs.length}`)
  }
  // Blood Bank panel: its document types, added to databases seeded before blood banks could register.
  if (!(await KycDocType.exists({ role: 'blood_bank' }))) {
    const docs = JSON.parse(
      readFileSync(
        new URL('./seed-data/kyc-doc-types-blood-bank.json', import.meta.url),
        'utf8'
      )
    )
    await KycDocType.insertMany(docs)
    console.log(`✅ Blood bank KYC document types loaded: ${docs.length}`)
  }
  // Hospital panel: the documents a hospital uploads before it can take Ayushman admission requests.
  if (!(await KycDocType.exists({ role: 'hospital' }))) {
    const docs = JSON.parse(
      readFileSync(
        new URL('./seed-data/kyc-doc-types-hospital.json', import.meta.url),
        'utf8'
      )
    )
    await KycDocType.insertMany(docs)
    console.log(`✅ Hospital KYC document types loaded: ${docs.length}`)
  }
  // Medicine delivery riders (Driver app): their own documents — a driving licence
  // and Aadhaar, no PUC or BLS certificate, which are ambulance documents.
  if (!(await KycDocType.exists({ role: 'medicine_delivery' }))) {
    const docs = JSON.parse(
      readFileSync(
        new URL('./seed-data/kyc-doc-types-medicine-delivery.json', import.meta.url),
        'utf8'
      )
    )
    await KycDocType.insertMany(docs)
    console.log(`✅ Medicine delivery rider KYC document types loaded: ${docs.length}`)
  }
  // The rider's photo came later: add it to databases that already had rider documents.
  // Switching it off in Admin → Document types sticks; this only fills it in when absent.
  const riderPhoto = JSON.parse(
    readFileSync(
      new URL('./seed-data/kyc-doc-types-medicine-delivery.json', import.meta.url),
      'utf8'
    )
  ).find((d) => d.code === 'photo')
  const photoAdded = await KycDocType.updateOne(
    { role: 'medicine_delivery', code: 'photo' },
    { $setOnInsert: riderPhoto },
    { upsert: true }
  )
  if (photoAdded.upsertedCount) console.log('✅ Rider photo added to the document types')
  // Customers: the Ayushman card they upload in the User app, verified in Admin → KYC queue.
  if (!(await KycDocType.exists({ role: 'customer' }))) {
    const docs = JSON.parse(
      readFileSync(
        new URL('./seed-data/kyc-doc-types-customer.json', import.meta.url),
        'utf8'
      )
    )
    await KycDocType.insertMany(docs)
    console.log(`✅ Ayushman card document types loaded: ${docs.length}`)
  }
  // Certificates can be sent with just their number. Only fills types never set, so a choice
  // made later in Admin → Document types is kept. Photo-only types (profile/shop photo) are left out.
  const PHOTO_OPTIONAL = {
    driver: ['dl', 'rc', 'insurance', 'puc', 'first_aid', 'police'],
    caretaker: ['cert', 'id', 'police'],
    vendor: ['dl', 'gst', 'pharmacist', 'id'],
  }
  for (const [role, codes] of Object.entries(PHOTO_OPTIONAL)) {
    const r = await KycDocType.updateMany(
      { role, code: { $in: codes }, photoOptional: { $exists: false } },
      { $set: { photoOptional: true } }
    )
    if (r.modifiedCount)
      console.log(`✅ Photo made optional on ${r.modifiedCount} ${role} document types`)
  }

  // Phase 9: doctors saved before consulting hours existed get the defaults stored,
  // so the admin form shows them (saving an empty "days" field would remove all slots).
  const DoctorModel = CATALOG.doctors.Model
  for (const [field, value] of Object.entries({
    consultDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    consultHours: '10:00-13:00, 17:00-20:00',
    slotMinutes: 15,
    offersVideo: true,
  })) {
    await DoctorModel.updateMany(
      { [field]: { $exists: false } },
      { $set: { [field]: value } }
    )
  }
  console.log('✓ Doctor consulting hours filled in where missing')

  // Laboratory panel: KYC documents a lab uploads, and the test categories labs file tests under.
  if (!(await KycDocType.exists({ role: 'lab' }))) {
    const labDocs = [
      {
        code: 'cea',
        title: 'Clinical establishment registration',
        description:
          'State Clinical Establishments Act / health department registration of the laboratory',
        numberLabel: 'Registration number',
        needsExpiry: true,
        photoOptional: false,
        required: true,
        sortOrder: 10,
      },
      {
        code: 'pathologist',
        title: 'Pathologist registration',
        description:
          'Medical council registration of the pathologist who signs reports (MD Pathology)',
        numberLabel: 'Council registration number',
        needsExpiry: false,
        photoOptional: false,
        required: true,
        sortOrder: 20,
      },
      {
        code: 'owner_id',
        title: 'Owner PAN / ID proof',
        description: 'PAN card of the owner or the company',
        numberLabel: 'PAN',
        needsExpiry: false,
        photoOptional: false,
        required: true,
        sortOrder: 30,
      },
      {
        code: 'nabl',
        title: 'NABL accreditation certificate',
        description: 'Optional — shown to customers as “NABL accredited” once verified',
        numberLabel: 'Certificate number',
        needsExpiry: true,
        photoOptional: false,
        required: false,
        sortOrder: 40,
      },
      {
        code: 'gst',
        title: 'GST certificate',
        description: 'Optional — needed for GST invoices on payouts',
        numberLabel: 'GSTIN',
        needsExpiry: false,
        photoOptional: true,
        required: false,
        sortOrder: 50,
      },
      {
        code: 'lab_photo',
        title: 'Laboratory photo',
        description: 'A clear photo of the lab front / reception with its name board',
        numberLabel: '',
        needsExpiry: false,
        photoOptional: false,
        required: true,
        sortOrder: 60,
      },
    ]
    await KycDocType.insertMany(labDocs.map((d) => ({ ...d, role: 'lab', active: true })))
    console.log(`✅ Laboratory KYC document types loaded: ${labDocs.length}`)
  }
  const LabCategory = CATALOG['lab-categories'].Model
  if (!(await LabCategory.exists({}))) {
    const cats = [
      ['full-body', 'Full body checkups'],
      ['diabetes', 'Diabetes'],
      ['thyroid', 'Thyroid'],
      ['heart', 'Heart & lipids'],
      ['liver-kidney', 'Liver & kidney'],
      ['vitamins', 'Vitamins & minerals'],
      ['blood', 'Blood tests'],
      ['infection', 'Fever & infection'],
      ['women', 'Women’s health'],
      ['hormones', 'Hormones'],
      ['allergy', 'Allergy'],
      ['urine', 'Urine & stool'],
    ]
    await LabCategory.insertMany(
      cats.map(([code, name], i) => ({ code, name, sortOrder: (i + 1) * 10 }))
    )
    console.log(`✅ Lab test categories loaded: ${cats.length}`)
  }

  // Default platform commission per service (edit in Admin → Pricing & commission).
  for (const [service, percent] of Object.entries({
    ambulance: 20,
    medicine: 15,
    nursing: 15,
    lab: 20,
    doctor: 20,
    // Riders keep the whole delivery fee until an admin changes this.
    medicine_delivery: 0,
  })) {
    const r = await CommissionRule.updateOne(
      { service, partner: null },
      { $setOnInsert: { service, partner: null, percent } },
      { upsert: true }
    )
    if (r.upsertedCount) console.log(`✅ Commission rule: ${service} ${percent}%`)
  }

  if (!isProduction) {
    const demo = [
      { phone: '+919000000001', name: 'Demo Customer', role: 'customer' },
      { phone: '+919000000002', name: 'Demo Driver', role: 'driver' },
      { phone: '+919000000003', name: 'Demo Vendor', role: 'vendor' },
      { phone: '+919000000004', name: 'Demo Caretaker', role: 'caretaker' },
      { phone: '+919000000005', name: 'Demo Laboratory', role: 'lab' },
    ]
    // Each into its own login collection (user_logins, driver_logins, …).
    for (const { role, phone, name } of demo)
      await upsertAccount(role, phone, { name, profileCompleted: true })
    console.log(
      '✅ Demo app accounts: +91 90000 0000[1-5] (customer, driver, vendor, caretaker, lab)'
    )
  }

  console.log('🎉 Seeding complete')
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seedDatabase()
    .catch((err) => {
      console.error('❌ Seeding error:', err.message)
      process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
}
