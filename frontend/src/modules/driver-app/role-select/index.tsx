/**
 * The screen at bare /driver: choose the ambulance or the medicine delivery
 * login. Presentation only. LoginChooser (app-kit) decides whether to show it,
 * which logins are already signed in, and where each choice goes.
 *
 * Web only: the mobile app asks the same question after the OTP, in
 * screens/auth/DriverKindScreen.
 */
import type { ReactNode } from 'react'
import AppFrame from '@/modules/app-kit/AppFrame'
import type { DriverLoginRole } from '@/modules/app-kit/login-scope'
import LifelineBrandHeader from './LifelineBrandHeader'
import WelcomeDriverSection from './WelcomeDriverSection'
import ServiceSelectionCard from './ServiceSelectionCard'
import TrustedHealthcareFooter from './TrustedHealthcareFooter'
import { AmbulanceIllustration, MedicineDeliveryIllustration } from './illustrations'
import './role-select.css'

const SERVICES: {
  role: DriverLoginRole
  title: string
  description: string
  illustration: ReactNode
}[] = [
  {
    role: 'driver',
    title: 'Ambulance Driver',
    description: 'Emergency trips and patient transport',
    illustration: <AmbulanceIllustration />,
  },
  {
    role: 'medicine_delivery',
    title: 'Medicine Delivery',
    description: 'Pick up medicines from partner pharmacies',
    illustration: <MedicineDeliveryIllustration />,
  },
]

type Props = {
  signedInRoles: string[]
  onSelect: (role: DriverLoginRole) => void
}

export default function DriverRoleSelectScreen({ signedInRoles, onSelect }: Props) {
  return (
    <AppFrame title="Lifeline 360 Driver" themeColor="#E8FBF7">
      <main className="rs-screen">
        <LifelineBrandHeader />
        <WelcomeDriverSection />
        <div className="rs-cards">
          {SERVICES.map(({ role, ...card }) => (
            <ServiceSelectionCard
              key={role}
              {...card}
              signedIn={signedInRoles.includes(role)}
              onSelect={() => onSelect(role)}
            />
          ))}
        </div>
        <TrustedHealthcareFooter />
      </main>
    </AppFrame>
  )
}
