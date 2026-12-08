/**
 * Fills in the per-service `details` snapshot (AmbulancePayment, LabPayment, …)
 * on payments made before those schemas existed, from the booking they paid for.
 * Also sets `collectedBy` on cash payments where the booking names the partner.
 *
 *   node src/scripts/backfillPaymentDetails.js          # dry run: report only
 *   node src/scripts/backfillPaymentDetails.js --apply  # write the changes
 */
import mongoose from 'mongoose'
import { connectDB } from '../config/db.js'
import { Payment } from '../models/finance/index.js'
import AmbulanceBooking from '../models/bookings/AmbulanceBooking.js'
import MedicineOrder from '../models/bookings/MedicineOrder.js'
import NursingBooking from '../models/bookings/NursingBooking.js'
import LabBooking from '../models/bookings/LabBooking.js'
import DoctorAppointment from '../models/bookings/DoctorAppointment.js'
import Membership from '../models/finance/Membership.js'
import { snapshot } from '../services/payments.service.js'

const apply = process.argv.includes('--apply')

const SOURCES = {
  ambulance: { model: AmbulanceBooking, partner: (b) => b.driver && { collectedBy: b.driver, collectedByRole: 'driver' } },
  medicine: { model: MedicineOrder, partner: (b) => b.vendor && { collectedBy: b.vendor, collectedByRole: 'vendor' } },
  nursing: { model: NursingBooking, partner: (b) => b.caretaker && { collectedBy: b.caretaker, collectedByRole: 'caretaker' } },
  lab: { model: LabBooking, partner: (b) => b.labUser && { collectedBy: b.labUser, collectedByRole: 'lab' } },
  doctor: { model: DoctorAppointment, partner: () => null },
  membership: { model: Membership, partner: () => null },
}

async function main() {
  await connectDB()
  const counts = {}
  let missing = 0
  const cursor = Payment.collection.find({ details: { $exists: false } })
  for await (const p of cursor) {
    const src = SOURCES[p.service]
    if (!src) continue
    const b = await src.model.findById(p.bookingId).lean()
    if (!b) {
      missing++
      continue
    }
    const set = { details: snapshot[p.service](b) }
    if (p.method === 'cash' && !p.collectedBy) Object.assign(set, src.partner(b) || {})
    counts[p.service] = (counts[p.service] || 0) + 1
    if (apply) await Payment.collection.updateOne({ _id: p._id }, { $set: set })
  }
  console.log(apply ? 'Updated:' : 'Would update (dry run — pass --apply):', counts)
  if (missing) console.log(`${missing} payment(s) point at a booking that no longer exists — left as they are.`)
}

main()
  .catch((err) => {
    console.error('❌ Backfill failed:', err)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
