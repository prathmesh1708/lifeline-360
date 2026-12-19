/**
 * The screen at bare /partner: choose the medicine vendor or the nurse/caretaker
 * login. Presentation only. LoginChooser (app-kit) decides whether to show it,
 * which logins are already signed in, and where each choice goes.
 *
 * Web only. Sibling of driver-app/role-select.
 */
import type { ReactNode } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import AppFrame from '@/modules/app-kit/AppFrame'
import type { PartnerLoginRole } from '@/modules/app-kit/login-scope'
import {
  HeaderDecoration,
  HospitalIllustration,
  MedicineIllustration,
  NurseIllustration,
} from './illustrations'
import logo from './lifeline-logo.png'
import './role-select.css'

const LOGINS: {
  role: PartnerLoginRole
  title: string
  description: string
  illustration: ReactNode
}[] = [
  {
    role: 'vendor',
    title: 'Medicine Vendor',
    description: 'Run your pharmacy: orders, catalogue and payouts.',
    illustration: <MedicineIllustration />,
  },
  {
    role: 'caretaker',
    title: 'Nurse / Caretaker',
    description: 'Take home-care bookings for patients near you.',
    illustration: <NurseIllustration />,
  },
]

type Props = {
  signedInRoles: string[]
  onSelect: (role: PartnerLoginRole) => void
}

export default function PartnerRoleSelectScreen({ signedInRoles, onSelect }: Props) {
  return (
    <AppFrame title="Lifeline 360 Partner" themeColor="#E8FBF7">
      <main className="prs-screen">
        <header className="prs-brand">
          <HeaderDecoration />
          <img className="prs-logo" src={logo} alt="" width={384} height={378} />
          <div>
            <p className="prs-name">
              Lifeline <span>360</span>
            </p>
            <p className="prs-tagline">Care. Deliver. Save Lives.</p>
          </div>
        </header>

        <section className="prs-welcome">
          <h1>Welcome Partner!</h1>
          <p>Which login are you signing in with?</p>
        </section>

        <div className="prs-cards">
          {LOGINS.map(({ role, title, description, illustration }) => (
            <button
              key={role}
              type="button"
              className="prs-card"
              onClick={() => onSelect(role)}
            >
              <span className="prs-card-art">{illustration}</span>
              <span className="prs-card-text">
                <span className="prs-card-title">{title}</span>
                <span className="prs-card-desc">{description}</span>
                {signedInRoles.includes(role) ? (
                  <span className="prs-card-badge">Signed in</span>
                ) : null}
              </span>
              <span className="prs-card-arrow" aria-hidden="true">
                <ArrowRight size={20} strokeWidth={2.4} />
              </span>
            </button>
          ))}
        </div>

        <footer className="prs-footer">
          <p className="prs-trust">
            <ShieldCheck size={22} strokeWidth={2.2} aria-hidden="true" />
            Trusted Healthcare Partner
          </p>
          <HospitalIllustration />
        </footer>
      </main>
    </AppFrame>
  )
}
