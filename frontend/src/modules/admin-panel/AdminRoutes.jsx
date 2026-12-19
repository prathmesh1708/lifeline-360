import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AdminAuthProvider, useAdminAuth } from './context/AuthContext'
import AdminLayout from './layout/AdminLayout'
import { Spinner } from './components/common/ui'
import { PLACEHOLDER_SECTIONS, homePath } from './navigation'
import LoginPage from './pages/auth/LoginPage'
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage'
import ResetPasswordPage from './pages/auth/ResetPasswordPage'
import DashboardPage from './pages/dashboard/DashboardPage'
import StaffPage from './pages/staff/StaffPage'
import RolesPage from './pages/roles/RolesPage'
import UsersPage from './pages/users/UsersPage'
import AuditLogPage from './pages/audit/AuditLogPage'
import ProfilePage from './pages/profile/ProfilePage'
import SettingsPage from './pages/settings/SettingsPage'
import ZonesPage from './pages/zones/ZonesPage'
import WebSettingsPage from './pages/content/WebSettingsPage'
import AppSettingsPage from './pages/content/AppSettingsPage'
import EnquiriesPage from './pages/enquiries/EnquiriesPage'
import { CatalogPage, HospitalsPage, MembershipPage } from './pages/catalog/CatalogTabsPage'
import { KycQueuePage, PartnersPage } from './pages/partners/PartnerPages'
import { BookingsPage, LiveOperationsPage } from './pages/operations/OperationsPages'
import { EmergencyPage } from './pages/operations/EmergencyPage'
import { OffersPage, PaymentsPage, PricingPage } from './pages/finance/FinancePages'
import ComingSoonPage from './pages/placeholder/ComingSoonPage'
import NotificationsPage from './pages/engagement/NotificationsPage'
import SupportPage from './pages/engagement/SupportPage'
import ReportsPage from './pages/reports/ReportsPage'
import { BloodBanksPage, HospitalPartnersPage, LabsPage } from './pages/panels/PartnerPanels'
import ForbiddenPage from './pages/placeholder/ForbiddenPage'

function RequireAuth({ children }) {
  const { status } = useAdminAuth()
  const location = useLocation()
  if (status === 'loading') return <Spinner className="min-h-dvh" />
  if (status === 'out') return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  return children
}

function GuestOnly({ children }) {
  const { status, admin } = useAdminAuth()
  const location = useLocation()
  if (status === 'loading') return <Spinner className="min-h-dvh" />
  // After sign-in, return to the page that sent the admin here.
  if (status === 'in') return <Navigate to={location.state?.from || homePath(admin)} replace />
  return children
}

function HomeRedirect() {
  const { admin } = useAdminAuth()
  return <Navigate to={homePath(admin)} replace />
}

function Can({ permission, children }) {
  const { can } = useAdminAuth()
  return can(permission) ? children : <ForbiddenPage />
}

/** Master Admin panel, mounted at /admin/* by src/routes/AppRoutes.jsx. */
export default function AdminRoutes() {
  return (
    <AdminAuthProvider>
      <Routes>
        <Route path="login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
        <Route path="reset-password" element={<ResetPasswordPage />} />

        <Route element={<RequireAuth><AdminLayout /></RequireAuth>}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Can permission="dashboard.view"><DashboardPage /></Can>} />
          <Route path="users" element={<Can permission="users.view"><UsersPage /></Can>} />
          <Route path="staff" element={<Can permission="staff.view"><StaffPage /></Can>} />
          <Route path="roles" element={<Can permission={['staff.view', 'roles.write']}><RolesPage /></Can>} />
          <Route path="audit-log" element={<Can permission="audit.view"><AuditLogPage /></Can>} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings" element={<Can permission="settings.view"><SettingsPage /></Can>} />
          <Route path="zones" element={<Can permission="settings.view"><ZonesPage /></Can>} />
          <Route path="web-settings" element={<Can permission="content.view"><WebSettingsPage /></Can>} />
          <Route path="app-settings" element={<Can permission="content.view"><AppSettingsPage /></Can>} />
          {/* Their addresses before 2026-12. */}
          <Route path="website" element={<Navigate to="../web-settings" replace />} />
          <Route path="app-content" element={<Navigate to="../app-settings" replace />} />
          <Route path="enquiries" element={<Can permission="enquiries.view"><EnquiriesPage /></Can>} />
          <Route path="catalog" element={<Can permission="catalog.view"><CatalogPage /></Can>} />
          <Route path="hospitals" element={<Can permission="catalog.view"><HospitalsPage /></Can>} />
          <Route path="membership" element={<Can permission="membership.view"><MembershipPage /></Can>} />
          <Route path="kyc" element={<Can permission="kyc.view"><KycQueuePage /></Can>} />
          <Route path="operations" element={<Can permission="operations.view"><LiveOperationsPage /></Can>} />
          <Route path="emergency" element={<Can permission="operations.view"><EmergencyPage /></Can>} />
          <Route path="bookings" element={<Can permission="bookings.view"><BookingsPage /></Can>} />
          <Route path="pricing" element={<Can permission="pricing.view"><PricingPage /></Can>} />
          <Route path="payments" element={<Can permission="payments.view"><PaymentsPage /></Can>} />
          <Route path="offers" element={<Can permission="offers.view"><OffersPage /></Can>} />
          <Route path="notifications" element={<Can permission="notifications.view"><NotificationsPage /></Can>} />
          <Route path="support" element={<Can permission="support.view"><SupportPage /></Can>} />
          <Route path="reports" element={<Can permission="reports.view"><ReportsPage /></Can>} />
          <Route path="labs" element={<Can permission="labs.view"><LabsPage /></Can>} />
          <Route path="blood-banks" element={<Can permission="bloodBanks.view"><BloodBanksPage /></Can>} />
          <Route path="hospitals-partners" element={<Can permission="hospitals.view"><HospitalPartnersPage /></Can>} />
          <Route path="drivers" element={<Can permission="drivers.view"><PartnersPage key="driver" role="driver" title="Drivers & fleet" description="Ambulance drivers and their vehicles. Open one to see documents, or to suspend or reinstate." /></Can>} />
          <Route path="delivery-riders" element={<Can permission="drivers.view"><PartnersPage key="medicine_delivery" role="medicine_delivery" title="Delivery riders" description="Riders who deliver medicines from partner pharmacies. Open one to review documents, or to suspend or reinstate." /></Can>} />
          <Route path="vendors" element={<Can permission="vendors.view"><PartnersPage key="vendor" role="vendor" title="Medicine vendors" description="Pharmacies selling through Lifeline 360." /></Can>} />
          <Route path="caretakers" element={<Can permission="caretakers.view"><PartnersPage key="caretaker" role="caretaker" title="Nurses & caretakers" description="Home nursing and caretaker partners." /></Can>} />
          {PLACEHOLDER_SECTIONS.map((section) => (
            <Route
              key={section.to}
              path={`${section.to}/*`}
              element={<Can permission={section.permission}><ComingSoonPage section={section} /></Can>}
            />
          ))}
          <Route path="*" element={<HomeRedirect />} />
        </Route>
      </Routes>
    </AdminAuthProvider>
  )
}
