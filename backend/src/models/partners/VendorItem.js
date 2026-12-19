import mongoose from 'mongoose'

/**
 * One pharmacy's stock of one catalogue medicine (Admin → Catalogue → Medicines
 * is the master list). No row = not stocked. Customers pay `Medicine.price`;
 * `price` here is that price when the pharmacy last saved the row.
 */
const vendorItemSchema = new mongoose.Schema(
  {
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorAccount', required: true },
    medicine: { type: String, required: true }, // Medicine.code
    price: { type: Number, required: true, min: 0 }, // never above MRP
    stock: { type: Number, default: 0, min: 0 },
    lowStockAt: { type: Number, default: 5, min: 0 },
    inStock: { type: Boolean, default: true },
  },
  { timestamps: true }
)
vendorItemSchema.index({ vendor: 1, medicine: 1 }, { unique: true })
vendorItemSchema.index({ medicine: 1, inStock: 1 })

export default mongoose.model('VendorItem', vendorItemSchema)
