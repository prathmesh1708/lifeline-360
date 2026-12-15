import http from 'node:http'
import { captureError } from './config/monitoring.js'
import app from './app.js'
import { initSockets } from './sockets/index.js'
import { recoverDispatch, updateLocation } from './services/dispatch.service.js'
import { recoverMedicine } from './services/medicine.service.js'
import {
  recoverDelivery,
  updateRiderLocation,
} from './services/deliveryDispatch.service.js'
import { recoverNursing } from './services/nursing.service.js'
import { startReminderJobs } from './services/notify.service.js'
import { assertProductionConfig, env, reportConfigWarnings } from './config/env.js'
import { verifyMailTransport } from './config/mailer.js'
import { connectDB } from './config/db.js'

reportConfigWarnings()
assertProductionConfig()
verifyMailTransport()
await connectDB()

// HTTP + Socket.IO on the same port (live dispatch, tracking, admin board).
const server = http.createServer(app)
initSockets(server, {
  onDriverLocation: updateLocation,
  onRiderLocation: updateRiderLocation,
})
await recoverDispatch()
await recoverMedicine()
await recoverDelivery()
await recoverNursing()
startReminderJobs()

server.listen(env.port, () => {
  console.log(`Server running in ${env.nodeEnv} mode on port ${env.port}`)
  console.log(`Accepting requests from: ${env.clientUrls.join(', ')}`)
})

/**
 * Graceful shutdown (deploys and restarts send SIGTERM): stop taking new
 * requests, let in-flight ones finish, close sockets and the database, then
 * exit. Offer timers are rebuilt from the database on the next start.
 */
let stopping = false
async function shutdown(signal) {
  if (stopping) return
  stopping = true
  app.set('shuttingDown', true)
  console.log(`${signal} received — shutting down`)
  const force = setTimeout(() => process.exit(1), 15000)
  force.unref()
  server.close(async () => {
    try {
      const { default: mongoose } = await import('mongoose')
      await mongoose.connection.close()
    } finally {
      process.exit(0)
    }
  })
  // Open sockets (apps, admin board) would keep server.close waiting.
  server.closeIdleConnections?.()
  const { closeSockets } = await import('./sockets/index.js')
  closeSockets?.()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

// Fail loudly instead of leaving the process in a broken state.
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err)
  captureError(err)
  server.close(() => process.exit(1))
})

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err)
  captureError(err)
  setTimeout(() => process.exit(1), 500) // let the report go out
})
