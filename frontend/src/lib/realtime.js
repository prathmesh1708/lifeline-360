/**
 * Whether live updates over Socket.IO are available.
 *
 * Vercel runs the backend as serverless functions, which cannot hold WebSocket
 * connections, so every connect attempt fails and retries forever. There the
 * sockets are created but never connected, and each screen's REST polling
 * keeps data fresh instead.
 *
 * Override with VITE_REALTIME=on|off (e.g. "on" once the API runs on a
 * long-lived server behind the same domain).
 */
const flag = String(import.meta.env.VITE_REALTIME || '').toLowerCase()
const onVercel = typeof window !== 'undefined' && /\.vercel\.app$/i.test(window.location.hostname)

export const REALTIME = flag === 'on' ? true : flag === 'off' ? false : !onVercel
