/*
 * Firebase Cloud Messaging service worker: shows push notifications for the web
 * apps (/app, /driver, /partner) while their tab is closed or in the background.
 *
 * Registered by src/modules/app-kit/native/messaging.ts, which passes the
 * (public) Firebase web config in the query string — a service worker is a
 * plain file, so it cannot read Vite's env vars.
 *
 * Keep the SDK version in step with "firebase" in package.json.
 */
importScripts('https://www.gstatic.com/firebasejs/13.5.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/13.5.0/firebase-messaging-compat.js')

const config = new URL(self.location).searchParams

firebase.initializeApp({
  apiKey: config.get('apiKey'),
  projectId: config.get('projectId'),
  messagingSenderId: config.get('messagingSenderId'),
  appId: config.get('appId'),
})

// Messages the server sends carry a notification block, which this shows by itself.
firebase.messaging()

// Tapping one brings the app back instead of opening a second tab.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windows) => {
        for (const client of windows) if ('focus' in client) return client.focus()
        return self.clients.openWindow('/')
      })
  )
})
