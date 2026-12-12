import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import LandingRoutes from '@/modules/landing-page'
import PageLoader from '@/components/ui/PageLoader'
import ScrollToTop from './ScrollToTop'

// Lazy so website visitors never download the admin panel or the web apps.
const AdminRoutes = lazy(() => import('@/modules/admin-panel'))
const UserApp = lazy(() => import('@/modules/user-app'))
const DriverApp = lazy(() => import('@/modules/driver-app'))
const PartnerApp = lazy(() => import('@/modules/partner-app'))
const BloodBankPanel = lazy(() => import('@/modules/bloodbank-panel'))
const LabPanel = lazy(() => import('@/modules/lab-panel'))
const HospitalPanel = lazy(() => import('@/modules/hospital-panel'))

/** /user/… opens the User app at /app/…, keeping the rest of the link. */
function UserAlias() {
  const { pathname, search, hash } = useLocation()
  return (
    <Navigate to={`/app${pathname.replace(/^\/user/, '')}${search}${hash}`} replace />
  )
}

/**
 * Top-level routing. Each product area is a module under src/modules that owns
 * its own routes; the public website (landing-page) is mounted at the root.
 * The Master Admin panel (admin-panel) is mounted at /admin, and the web
 * versions of the three mobile apps at /app (User, also reachable as /user),
 * /driver and /partner.
 */
export default function AppRoutes() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route
          path="/admin/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <AdminRoutes />
            </Suspense>
          }
        />
        <Route
          path="/app/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <UserApp />
            </Suspense>
          }
        />
        <Route path="/user/*" element={<UserAlias />} />
        <Route
          path="/driver/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <DriverApp />
            </Suspense>
          }
        />
        <Route
          path="/partner/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <PartnerApp />
            </Suspense>
          }
        />
        <Route
          path="/blood-bank/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <BloodBankPanel />
            </Suspense>
          }
        />
        <Route
          path="/hospital/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <HospitalPanel />
            </Suspense>
          }
        />
        <Route
          path="/lab/*"
          element={
            <Suspense fallback={<PageLoader />}>
              <LabPanel />
            </Suspense>
          }
        />
        <Route path="/*" element={<LandingRoutes />} />
      </Routes>
    </>
  )
}
