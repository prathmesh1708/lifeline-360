/**
 * The screen at bare /driver: choose the ambulance or the medicine delivery
 * login. Presentation only. LoginChooser (app-kit) decides whether to show it,
 * which logins are already signed in, and where each choice goes.
 *
 * The words and pictures come from Admin → App settings → Driver app → Login & role choice.
 *
 * Web only: the mobile app asks the same question after the OTP, in
 * screens/auth/DriverKindScreen.
 */
import { useEffect, type ReactNode } from 'react'
import AppFrame from '@/modules/app-kit/AppFrame'
import type { DriverLoginRole } from '@/modules/app-kit/login-scope'
import { pictureSrc } from '@/modules/app-kit/pictureSrc'
import { refreshConfig, useAppConfig } from '../api/appConfig'
import { content } from '../api/content'
import { pictureSource } from '../api/pictures'
import LifelineBrandHeader from './LifelineBrandHeader'
import WelcomeDriverSection from './WelcomeDriverSection'
import ServiceSelectionCard from './ServiceSelectionCard'
import TrustedHealthcareFooter from './TrustedHealthcareFooter'
import { AmbulanceIllustration, MedicineDeliveryIllustration } from './illustrations'
import './role-select.css'

/** Drawn pictures, used until the admin uploads one. */
const ILLUSTRATIONS: Record<DriverLoginRole, ReactNode> = {
  driver: <AmbulanceIllustration />,
  medicine_delivery: <MedicineDeliveryIllustration />,
}

type Props = {
  signedInRoles: string[]
  onSelect: (role: DriverLoginRole) => void
}

export default function DriverRoleSelectScreen({ signedInRoles, onSelect }: Props) {
  useAppConfig()
  useEffect(() => {
    refreshConfig()
  }, [])
  return (
    <AppFrame title="Lifeline 360 Driver" themeColor="#E8FBF7">
      <main className="rs-screen">
        <LifelineBrandHeader />
        <WelcomeDriverSection />
        <div className="rs-cards">
          {content('driver.choice.cards').map(({ id, title, text, image }) => {
            const role = id as DriverLoginRole
            const picture = pictureSrc(pictureSource(image))
            return (
              <ServiceSelectionCard
                key={role}
                title={title}
                description={text}
                illustration={
                  picture ? (
                    <img className="rs-art" src={picture} alt="" />
                  ) : (
                    ILLUSTRATIONS[role]
                  )
                }
                signedIn={signedInRoles.includes(role)}
                onSelect={() => onSelect(role)}
              />
            )
          })}
        </div>
        <TrustedHealthcareFooter />
      </main>
    </AppFrame>
  )
}
