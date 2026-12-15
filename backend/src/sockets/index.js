import { Server } from 'socket.io'
import { env } from '../config/env.js'
import AdminUser from '../models/auth/AdminUser.js'
import AmbulanceBooking from '../models/bookings/AmbulanceBooking.js'
import MedicineDelivery from '../models/bookings/MedicineDelivery.js'
import { ADMIN_ACCESS_COOKIE, verifyAccessToken } from '../services/token.service.js'
import { hasPermission, loadAccountForToken } from '../middleware/authMiddleware.js'

/**
 * Socket.IO for live updates (Phase 5). Rooms:
 *   user:<id>     everything for one signed-in app user (customer or driver)
 *   booking:<id>  one trip's status and the driver's position (customer + admins)
 *   delivery:<id> one medicine delivery's status and the rider's position (customer + rider + admins)
 *   ops           the admin Live operations board
 * Clients only listen; all changes go through the REST API, which then emits here.
 * Drivers may also send `driver:location` for frequent GPS updates.
 */
let io = null

const cookieValue = (header = '', name) =>
  header
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === name)?.[1]

export function initSockets(httpServer, { onDriverLocation, onRiderLocation } = {}) {
  io = new Server(httpServer, {
    path: '/api/socket.io',
    cors: { origin: env.clientUrls, credentials: true },
    pingInterval: 20000,
    pingTimeout: 20000,
  })

  // Who is connecting? App users send their access token; the admin panel sends its cookie.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token
      if (token) {
        const payload = verifyAccessToken(token, 'user')
        const user = await loadAccountForToken(payload, 'status role name')
        if (!user || user.status !== 'active') return next(new Error('UNAUTHORIZED'))
        socket.data = { kind: 'user', userId: String(user._id), roles: [user.role] }
        return next()
      }
      const adminToken = cookieValue(socket.handshake.headers.cookie, ADMIN_ACCESS_COOKIE)
      if (adminToken) {
        const payload = verifyAccessToken(adminToken, 'admin')
        const admin = await AdminUser.findById(payload.sub).populate('role')
        if (!admin || admin.status !== 'active') return next(new Error('UNAUTHORIZED'))
        socket.data = {
          kind: 'admin',
          adminId: String(admin._id),
          canOps: hasPermission(admin, 'operations.view'),
        }
        return next()
      }
      next(new Error('UNAUTHORIZED'))
    } catch {
      next(new Error('UNAUTHORIZED'))
    }
  })

  io.on('connection', (socket) => {
    const d = socket.data
    if (d.kind === 'user') {
      socket.join(`user:${d.userId}`)
      if (d.roles.includes('driver') && onDriverLocation) {
        socket.on('driver:location', (loc, ack) => {
          onDriverLocation(d.userId, loc)
            .then(() => ack?.({ ok: true }))
            .catch((err) => ack?.({ ok: false, error: err.message }))
        })
      }
      // Medicine delivery riders use the same Driver app and the same event name;
      // their position goes to their own presence and the delivery they carry.
      if (d.roles.includes('medicine_delivery') && onRiderLocation) {
        socket.on('driver:location', (loc, ack) => {
          onRiderLocation(d.userId, loc)
            .then(() => ack?.({ ok: true }))
            .catch((err) => ack?.({ ok: false, error: err.message }))
        })
      }
    } else if (d.kind === 'admin' && d.canOps) {
      socket.join('ops')
    }
    // Follow one trip's live updates — only its customer, its driver, or ops admins.
    socket.on('booking:watch', async (bookingId, ack) => {
      if (typeof bookingId !== 'string' || !/^[a-f\d]{24}$/i.test(bookingId))
        return ack?.({ ok: false })
      let allowed = d.kind === 'admin' && d.canOps
      if (!allowed && d.kind === 'user') {
        allowed = Boolean(
          await AmbulanceBooking.exists({
            _id: bookingId,
            $or: [{ customer: d.userId }, { driver: d.userId }],
          })
        )
      }
      if (allowed) socket.join(`booking:${bookingId}`)
      ack?.({ ok: allowed })
    })
    socket.on('booking:unwatch', (bookingId) => socket.leave(`booking:${bookingId}`))
    // Follow one medicine delivery — only its customer, its rider, or ops admins.
    socket.on('delivery:watch', async (deliveryId, ack) => {
      if (typeof deliveryId !== 'string' || !/^[a-f\d]{24}$/i.test(deliveryId))
        return ack?.({ ok: false })
      let allowed = d.kind === 'admin' && d.canOps
      if (!allowed && d.kind === 'user') {
        allowed = Boolean(
          await MedicineDelivery.exists({
            _id: deliveryId,
            $or: [{ customer: d.userId }, { rider: d.userId }],
          })
        )
      }
      if (allowed) socket.join(`delivery:${deliveryId}`)
      ack?.({ ok: allowed })
    })
    socket.on('delivery:unwatch', (deliveryId) => socket.leave(`delivery:${deliveryId}`))
  })

  return io
}

/** Emit helpers — safe no-ops before sockets start (scripts, tests). */
export const emitToUser = (userId, event, data) =>
  io?.to(`user:${userId}`).emit(event, data)
export const emitToBooking = (bookingId, event, data) =>
  io?.to(`booking:${bookingId}`).emit(event, data)
export const emitToDelivery = (deliveryId, event, data) =>
  io?.to(`delivery:${deliveryId}`).emit(event, data)
export const emitToOps = (event, data) => io?.to('ops').emit(event, data)

/** Graceful shutdown: tell connected apps to reconnect elsewhere and close. */
export function closeSockets() {
  io?.close()
}
