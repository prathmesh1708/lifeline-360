import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authApi } from '../services/adminApi'
import { setSessionExpiredHandler } from '../services/apiClient'

const AuthContext = createContext(null)

/**
 * Holds the signed-in admin. `status` is 'loading' until the first /me call
 * settles, then 'in' or 'out'.
 */
export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null)
  const [status, setStatus] = useState('loading')

  const signedOut = useCallback(() => {
    setAdmin(null)
    setStatus('out')
  }, [])

  const reload = useCallback(async () => {
    try {
      const { data } = await authApi.me()
      setAdmin(data.admin)
      setStatus('in')
    } catch {
      signedOut()
    }
  }, [signedOut])

  useEffect(() => {
    setSessionExpiredHandler(signedOut)
    reload()
  }, [reload, signedOut])

  const value = useMemo(() => {
    const permissions = new Set(admin?.role?.permissions || [])
    const isSuperAdmin = admin?.role?.key === 'super_admin'
    return {
      admin,
      status,
      isSuperAdmin,
      can: (permission) => {
        if (!admin) return false
        if (isSuperAdmin) return true
        return Array.isArray(permission)
          ? permission.some((p) => permissions.has(p))
          : permissions.has(permission)
      },
      signedIn: (next) => {
        setAdmin(next)
        setStatus('in')
      },
      setAdmin,
      reload,
      logout: async () => {
        await authApi.logout().catch(() => {})
        signedOut()
      },
    }
  }, [admin, status, reload, signedOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAdminAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAdminAuth must be used inside <AdminAuthProvider>')
  return ctx
}
