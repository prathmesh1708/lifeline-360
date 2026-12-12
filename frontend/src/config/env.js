// Centralised access to Vite env vars.
// Add new VITE_* variables here so the rest of the app never touches
// import.meta.env directly.
export const env = {
  appName: import.meta.env.VITE_APP_NAME || 'Lifeline 360',
  siteUrl: import.meta.env.VITE_SITE_URL || 'http://localhost:5173',
  mode: import.meta.env.MODE,

  /**
   * Base URL for website enquiries (contact form and partner registration).
   * Empty until the backend exposes those endpoints: the forms then run in
   * preview mode and say so on screen, rather than pretending to send.
   */
  enquiryApiUrl: import.meta.env.VITE_ENQUIRY_API_URL || '',

  /** Backend API base used by the admin panel (and later the Lab / Blood Bank panels). */
  apiUrl: import.meta.env.VITE_API_URL || '/api/v1',

  /**
   * Google Maps JavaScript API key (browser key — restrict it to your site's
   * domains in Google Cloud Console). Empty = maps show a "not configured" note.
   */
  googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',

  /**
   * Firebase web app config (project lifeline360-ea91d). Every value here is
   * public by design — it ships in the browser bundle — so the protection is
   * referrer restrictions on the key plus Firebase security rules, not secrecy.
   * `vapidKey` is the Web Push certificate, needed to ask for a web FCM token.
   */
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
  },
  firebaseVapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY || '',
}

/** True once an enquiry endpoint has been configured. */
export const isEnquiryApiEnabled = Boolean(env.enquiryApiUrl)

/** True once the Firebase web app is configured (project id + app id + key). */
export const isFirebaseConfigured = Boolean(
  env.firebase.apiKey && env.firebase.projectId && env.firebase.appId
)

/** True once web push can be requested as well (Firebase + a Web Push certificate). */
export const isWebPushConfigured = isFirebaseConfigured && Boolean(env.firebaseVapidKey)
