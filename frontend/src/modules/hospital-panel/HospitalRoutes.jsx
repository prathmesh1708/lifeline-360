import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { PanelProvider, usePanel } from './context/PanelContext'
import PanelLayout from './layout/PanelLayout'
import { Button, Spinner } from './components/ui'
import Toasts from './components/Toasts'
import LoginPage from './pages/LoginPage'
import OnboardingPage from './pages/OnboardingPage'
import DashboardPage from './pages/DashboardPage'
import RequestsPage from './pages/RequestsPage'
import RequestDetailPage from './pages/RequestDetailPage'
import BedsPage from './pages/BedsPage'
import NotificationsPage from './pages/NotificationsPage'
import ProfilePage from './pages/ProfilePage'
import SupportPage from './pages/SupportPage'

/**
 * Who sees what:
 *   signed out            → sign in / register (phone + OTP)
 *   signed in, not approved → registration, KYC upload and review status
 *   approved              → the panel
 */
function Gate() {
  const { status, approved, retry } = usePanel()
  const location = useLocation()
  if (status === 'loading') return <Spinner className="min-h-dvh" />
  if (status === 'error') {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="font-display text-lg font-bold">Can’t reach Lifeline 360</p>
          <p className="mt-1 text-sm text-ink-500">Check your connection and try again.</p>
          <Button className="mt-4" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    )
  }
  if (status === 'out') {
    return location.pathname.endsWith('/login') ? <LoginPage /> : <Navigate to="/hospital/login" replace />
  }
  if (location.pathname.endsWith('/login')) return <Navigate to="/hospital" replace />
  if (!approved) {
    return (
      <>
        <OnboardingPage />
        <Toasts />
      </>
    )
  }
  return (
    <Routes>
      <Route element={<PanelLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="requests" element={<RequestsPage key="active" mode="active" />} />
        <Route path="requests/:id" element={<RequestDetailPage />} />
        <Route path="history" element={<RequestsPage key="history" mode="history" />} />
        <Route path="beds" element={<BedsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="support" element={<SupportPage />} />
        <Route path="*" element={<Navigate to="/hospital" replace />} />
      </Route>
    </Routes>
  )
}

/** Hospital panel, mounted at /hospital/* by src/routes/AppRoutes.jsx. */
export default function HospitalRoutes() {
  return (
    <PanelProvider>
      <Gate />
    </PanelProvider>
  )
}
