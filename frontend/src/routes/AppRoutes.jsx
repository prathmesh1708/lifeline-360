import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import LandingRoutes from '@/modules/landing-page'
import PageLoader from '@/components/ui/PageLoader'
import LoginChooser from '@/modules/app-kit/LoginChooser'
import ScrollToTop from './ScrollToTop'

// Lazy so website visitors never download the admin panel or the web apps.
const AdminRoutes = lazy(() => import('@/modules/admin-panel'))
const UserApp = lazy(() => import('@/modules/user-app'))
const DriverApp = lazy(() => import('@/modules/driver-app'))
const DriverRoleSelect = lazy(() => import('@/modules/driver-app/role-select'))
const PartnerApp = lazy(() => import('@/modules/partner-app'))
const PartnerRoleSelect = lazy(() => import('@/modules/partner-app/role-select'))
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

/** Mounts one of a two-login app's logins; `key` so switching login remounts its store. */
function Login({ Component, role }) {
  return (
    <Suspense fallback={<PageLoader />}>
      <Component key={role} role={role} />
    </Suspense>
  )
}

/**
 * Top-level routing. Each product area is a module under src/modules that owns
 * its own routes; the public website (landing-page) is mounted at the root.
 * The Master Admin panel (admin-panel) is mounted at /admin, and the web
 * versions of the three mobile apps at /app (User, also reachable as /user),
 * /driver/{ambulance,rider} and /partner/{pharmacy,nursing}.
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
        {/*
          The Driver and Partner apps each serve two separate logins, so each has
          its own path: the URL alone decides which panel opens and which login's
          stored session it uses. Bare /driver and /partner ask (or go straight
          through when only one of the two is signed in here).
        */}
        <Route
          path="/driver"
          element={
            <Suspense fallback={<PageLoader />}>
              <LoginChooser app="driver" Screen={DriverRoleSelect} />
            </Suspense>
          }
        />
        <Route path="/driver/ambulance/*" element={<Login Component={DriverApp} role="driver" />} />
        <Route path="/driver/rider/*" element={<Login Component={DriverApp} role="medicine_delivery" />} />
        <Route path="/driver/*" element={<Navigate to="/driver" replace />} />
        <Route
          path="/partner"
          element={
            <Suspense fallback={<PageLoader />}>
              <LoginChooser app="partner" Screen={PartnerRoleSelect} />
            </Suspense>
          }
        />
        <Route path="/partner/pharmacy/*" element={<Login Component={PartnerApp} role="vendor" />} />
        <Route path="/partner/nursing/*" element={<Login Component={PartnerApp} role="caretaker" />} />
        <Route path="/partner/*" element={<Navigate to="/partner" replace />} />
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
