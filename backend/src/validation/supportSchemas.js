import { z } from 'zod'
import { TICKET_CATEGORIES, TICKET_STATUSES } from '../models/notifications/SupportTicket.js'

const text = z.string({ error: 'Write a message' }).trim().min(2, 'Write a message').max(2000)

export const createTicketSchema = z.object({
  category: z.enum(TICKET_CATEGORIES).default('other'),
  subject: z.string({ error: 'Add a short subject' }).trim().min(3, 'Add a short subject').max(120),
  message: text,
  booking: z.object({ service: z.string().trim().max(20), id: z.string().trim().max(40), code: z.string().trim().max(20).optional() }).optional(),
})
export const replySchema = z.object({ message: text })
export const rateTicketSchema = z.object({ rating: z.coerce.number().int().min(1).max(5) })
export const deviceSchema = z.object({ fcmToken: z.string().trim().min(20).max(4096), platform: z.enum(['android', 'ios', 'web']), appVersion: z.string().max(20).optional(), deviceModel: z.string().max(80).optional() })

export const staffReplySchema = z.object({ message: text, status: z.enum(TICKET_STATUSES).optional() })
export const ticketUpdateSchema = z.object({ status: z.enum(TICKET_STATUSES).optional(), priority: z.enum(['normal', 'high']).optional(), assignedTo: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional() })
export const templateSchema = z.object({ title: z.string().trim().min(2).max(120), body: z.string().trim().max(500), active: z.boolean(), push: z.boolean() })
export const campaignSchema = z.object({
  title: z.string({ error: 'Add a title' }).trim().min(3, 'Add a title').max(80),
  body: z.string({ error: 'Add the message' }).trim().min(3, 'Add the message').max(300),
  audience: z.enum(['customers', 'drivers', 'vendors', 'caretakers', 'partners', 'everyone']),
  city: z.string().trim().max(80).default(''),
  push: z.boolean().default(true),
})

const units = z.coerce.number().int().min(0).max(100000)
export const bloodStockSchema = z.object({ stock: z.object({ 'A+': units, 'A-': units, 'B+': units, 'B-': units, 'O+': units, 'O-': units, 'AB+': units, 'AB-': units }).partial() })
export const sendToLabSchema = z.object({ code: z.string().trim().min(1).max(40) })
