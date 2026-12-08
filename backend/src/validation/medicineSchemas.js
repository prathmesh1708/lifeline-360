import { z } from 'zod'

const objectId = z.string().regex(/^[a-f\d]{24}$/i)
const code = z.string().trim().min(1).max(40)
const cartItem = z.object({ medicine: code, qty: z.coerce.number().int().min(1, 'At least 1').max(20, 'At most 20 of one item') })

export const cartSchema = z.object({
  items: z.array(cartItem).min(1, 'Your cart is empty').max(50, 'Too many items in one order'),
})

/** Where the customer wants delivery (GPS and/or city + pincode), and optionally which medicines to check. */
export const availabilitySchema = z.object({
  address: z.object({
    city: z.string().trim().max(80).default(''),
    pincode: z.string().trim().max(6).default(''),
    location: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }).optional(),
  }),
  items: z.array(z.string().trim().min(1).max(60)).max(500).optional(),
})

export const createMedicineOrderSchema = z
  .object({
    items: z.array(cartItem).max(50, 'Too many items in one order').default([]),
    address: z.object({
      label: z.string().trim().max(40).default(''),
      line: z.string({ error: 'Enter the delivery address' }).trim().min(5, 'Enter the delivery address').max(300),
      area: z.string().trim().max(100).default(''),
      city: z.string({ error: 'Enter the city' }).trim().min(2, 'Enter the city').max(80),
      pincode: z.string().trim().regex(/^(\d{6})?$/, 'Pincode is 6 digits').default(''),
      location: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }).optional(),
    }),
    // 'cash' is accepted as the same thing as cash on delivery (every other service calls it cash).
    paymentMethod: z.preprocess((v) => (v === 'cash' ? 'cod' : v), z.enum(['cod', 'online'])).default('cod'),
    prescriptionFileId: objectId.optional(),
    prescriptionNote: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.items.length >= 1 || Boolean(v.prescriptionFileId), {
    path: ['items'],
    message: 'Add medicines or upload a prescription',
  })

export const quoteResponseSchema = z.object({ accept: z.boolean() })

export const storeStatusSchema = z.object({ open: z.boolean() })

const medName = z.string({ error: 'Enter the medicine name' }).trim().min(2, 'Enter the medicine name').max(160)
const medText = z.string().trim().max(100)
const medMrp = z.coerce.number({ error: 'Enter the MRP' }).int('Whole rupees').min(1, 'Enter the MRP').max(1_000_000)

export const vendorItemSchema = z.object({
  price: z.coerce.number({ error: 'Enter a price' }).int('Whole rupees').min(0),
  stock: z.coerce.number().int().min(0).max(100000).default(0),
  lowStockAt: z.coerce.number().int().min(0).max(10000).default(5),
  inStock: z.boolean().default(true),
  // Details are only applied to the pharmacy's own medicine while it waits for approval.
  name: medName.optional(),
  maker: medText.optional(),
  pack: medText.optional(),
  category: code.optional(),
  mrp: medMrp.optional(),
  rx: z.boolean().optional(),
})

/** A pharmacy adding a medicine that isn't in the catalogue yet. */
export const vendorMedicineSchema = vendorItemSchema.extend({
  name: medName,
  maker: medText.default(''),
  pack: medText.default(''),
  category: z.string({ error: 'Pick a category' }).trim().min(1, 'Pick a category').max(40),
  mrp: medMrp,
  rx: z.boolean().default(false),
})

export const vendorAcceptSchema = z.object({
  items: z
    .array(
      z.object({
        medicine: code,
        unavailable: z.boolean().optional(),
        price: z.coerce.number().int().min(0).optional(),
        qty: z.coerce.number().int().min(1).max(20).optional(),
        substitute: z.string().trim().max(120).optional(),
      })
    )
    .max(50)
    .optional(),
})

export const vendorRejectSchema = z.object({ reason: z.string().trim().max(200).default('') })
export const deliveredSchema = z.object({ cashCollected: z.boolean().optional(), otp: z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code') })
