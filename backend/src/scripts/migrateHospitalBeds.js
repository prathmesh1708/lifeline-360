/**
 * Moves hospital beds into one typed place.
 *
 * Before: the listing held `beds` as a bare number plus flat `bedsAvailable`,
 * `bedsIcu` and `bedsUpdatedAt`, while a registered hospital's panel wrote its
 * own copy to `Partner.beds` / `Partner.acceptingAdmissions`. Two sources, one
 * number shown to patients.
 *
 * After: `Hospital.beds` is `{ total, available, icu, updatedAt }` and the
 * availability switch is `Hospital.accepting` — the copy customers read is the
 * copy the panel writes. The Partner keeps only registration and KYC.
 *
 *   node src/scripts/migrateHospitalBeds.js          # dry run: report only
 *   node src/scripts/migrateHospitalBeds.js --apply  # write the changes
 */
import mongoose from 'mongoose'
import { connectDB } from '../config/db.js'
import { Hospital } from '../models/catalog/index.js'
import { Partner } from '../models/partners/index.js'

const apply = process.argv.includes('--apply')

async function main() {
  await connectDB()
  // Read through the driver, not the model: the old fields are no longer in the schema.
  const hospitals = Hospital.collection
  const partners = Partner.collection

  let listings = 0
  let fromPanel = 0
  let alreadyDone = 0

  for await (const h of hospitals.find({})) {
    if (h.beds && typeof h.beds === 'object' && !Array.isArray(h.beds)) {
      alreadyDone++
      continue
    }
    // A registered hospital's panel copy is the live one; the listing's is a mirror.
    const partner = h.partner ? await partners.findOne({ _id: h.partner }) : null
    const panelBeds = partner?.beds
    const beds = panelBeds
      ? { total: Number(panelBeds.total) || 0, available: Number(panelBeds.available) || 0, icu: Number(panelBeds.icu) || 0, updatedAt: panelBeds.updatedAt || null }
      : { total: Number(h.beds) || 0, available: Number(h.bedsAvailable) || 0, icu: Number(h.bedsIcu) || 0, updatedAt: h.bedsUpdatedAt || null }
    if (panelBeds) fromPanel++

    // Free beds can never exceed the total, and free ICU beds are among the free ones.
    beds.available = Math.min(beds.available, beds.total)
    beds.icu = Math.min(beds.icu, beds.available)

    const set = { beds }
    // The panel's switch moves onto the listing; an unapproved partner means "not taking requests".
    if (partner && typeof partner.acceptingAdmissions === 'boolean') set.accepting = partner.acceptingAdmissions

    console.log(`${apply ? 'migrating' : 'would migrate'} ${h.code} (${h.name}): beds ${JSON.stringify(beds)}${set.accepting === undefined ? '' : `, accepting ${set.accepting}`}`)
    if (apply) await hospitals.updateOne({ _id: h._id }, { $set: set, $unset: { bedsAvailable: '', bedsIcu: '', bedsUpdatedAt: '' } })
    listings++
  }

  const stale = await partners.countDocuments({ role: 'hospital', $or: [{ beds: { $exists: true } }, { acceptingAdmissions: { $exists: true } }] })
  if (apply && stale) {
    await partners.updateMany({ role: 'hospital' }, { $unset: { beds: '', acceptingAdmissions: '' } })
  }

  console.log(
    `\n${apply ? 'Migrated' : 'Would migrate'} ${listings} hospital listing(s)` +
      `${fromPanel ? ` (${fromPanel} took the panel's live counts)` : ''}` +
      `${alreadyDone ? `, ${alreadyDone} already stored the new way` : ''}` +
      `${stale ? `; ${apply ? 'cleared' : 'would clear'} the old copy on ${stale} hospital partner(s)` : ''}.`
  )
  if (!apply) console.log('Dry run — nothing was written. Re-run with --apply.')
  await mongoose.disconnect()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
