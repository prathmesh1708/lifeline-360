import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { REALTIME } from '@/lib/realtime'
import { authApi, getSession, inboxApi, partnerApi, publicApi, saveSession, setExpiredHandler } from '../api'

/**
 * Who is signed in, where their registration stands, and live updates.
 *   status: loading | out | in
 *   reg:    { partner, documents, blockers } from /partner/me (null until loaded)
 *   tick:   bumps whenever a request changes, so open pages refetch
 */
const PanelContext = createContext(null)

export function PanelProvider({ children }) {
  const [status, setStatus] = useState(getSession() ? 'loading' : 'out')
  const [user, setUser] = useState(null)
  const [reg, setReg] = useState(null)
  const [unread, setUnread] = useState(0)
  const [tick, setTick] = useState(0)
  const [toasts, setToasts] = useState([])
  const [contact, setContact] = useState({})
  const socketRef = useRef(null)

  const toast = useCallback((t) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((list) => [...list.slice(-2), { id, tone: 'info', ...t }])
    setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), t.duration || 5000)
  }, [])
  const dismissToast = useCallback((id) => setToasts((list) => list.filter((x) => x.id !== id)), [])

  const signOutLocal = useCallback(() => {
    socketRef.current?.disconnect()
    socketRef.current = null
    saveSession(null)
    setUser(null)
    setReg(null)
    setUnread(0)
    setStatus('out')
  }, [])

  const reloadReg = useCallback(async () => {
    const next = await partnerApi.me()
    setReg(next)
    return next
  }, [])

  const refreshUnread = useCallback(() => {
    inboxApi
      .list()
      .then((r) => setUnread(r.meta?.unread || 0))
      .catch(() => {})
  }, [])

  const load = useCallback(async () => {
    try {
      const [me, r] = await Promise.all([authApi.me(), partnerApi.me()])
      setUser(me.user)
      setReg(r)
      setStatus('in')
      refreshUnread()
    } catch (err) {
      if (err.status === 401 || err.status === 403) signOutLocal()
      else setStatus('error')
    }
  }, [refreshUnread, signOutLocal])

  useEffect(() => {
    setExpiredHandler(signOutLocal)
    if (getSession()) load()
    publicApi
      .bootstrap()
      .then((b) => setContact({ phone: b.settings?.['contact.phone'], email: b.settings?.['contact.partnerEmail'] || b.settings?.['contact.email'], whatsapp: b.settings?.['contact.whatsapp'] }))
      .catch(() => {})
  }, [load, signOutLocal])

  const approved = reg?.partner?.status === 'approved'

  // Live: new / changed requests and inbox notices, pushed over Socket.IO.
  useEffect(() => {
    if (status !== 'in') return undefined
    const token = getSession()?.accessToken
    if (!token) return undefined
    const socket = io({ path: '/api/socket.io', auth: { token }, transports: ['websocket', 'polling'], autoConnect: REALTIME })
    socketRef.current = socket
    socket.on('hospitalpanel:update', () => setTick((t) => t + 1))
    socket.on('notification', (n) => {
      setUnread((u) => u + 1)
      if (n.service === 'account') reloadReg().catch(() => {})
      toast({ title: n.title, text: n.body, tone: n.title?.toLowerCase().includes('emergency') ? 'danger' : 'info' })
      // Desktop alert when the tab is in the background (only if the hospital allowed it).
      if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(n.title, { body: n.body, tag: n.id })
        } catch {
          /* some browsers only allow this from a service worker */
        }
      }
    })
    // Sockets can drop on flaky networks: a slow poll keeps the counts honest.
    const poll = setInterval(() => {
      refreshUnread()
      setTick((t) => t + 1)
    }, 30000)
    return () => {
      clearInterval(poll)
      socket.disconnect()
    }
  }, [status, approved, reloadReg, refreshUnread, toast])

  const signIn = useCallback(
    async (session) => {
      saveSession({ accessToken: session.accessToken, refreshToken: session.refreshToken })
      setStatus('loading')
      await load()
    },
    [load]
  )

  const signOut = useCallback(async () => {
    await authApi.logout()
    signOutLocal()
  }, [signOutLocal])

  const value = useMemo(
    () => ({ status, user, reg, setReg, reloadReg, approved, unread, setUnread, refreshUnread, tick, bump: () => setTick((t) => t + 1), toasts, toast, dismissToast, contact, signIn, signOut, retry: load }),
    [status, user, reg, reloadReg, approved, unread, refreshUnread, tick, toasts, toast, dismissToast, contact, signIn, signOut, load]
  )
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>
}

export const usePanel = () => useContext(PanelContext)
