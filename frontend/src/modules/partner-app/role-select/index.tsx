/**
 * The screen at bare /partner: choose the medicine vendor or the nurse/caretaker
 * login. Presentation only. LoginChooser (app-kit) decides whether to show it,
 * which logins are already signed in, and where each choice goes.
 *
 * The words and pictures come from Admin → App settings → Partner app → Login & role choice.
 *
 * Web only. Sibling of driver-app/role-select.
 */
import { useEffect, type ReactNode } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import AppFrame from '@/modules/app-kit/AppFrame'
import type { PartnerLoginRole } from '@/modules/app-kit/login-scope'
import { pictureSrc } from '@/modules/app-kit/pictureSrc'
import { refreshConfig, useAppConfig } from '../api/appConfig'
import { content } from '../api/content'
import { pictureSource } from '../api/pictures'
import {
  HeaderDecoration,
  HospitalIllustration,
  MedicineIllustration,
  NurseIllustration,
} from './illustrations'
import builtInLogo from './lifeline-logo.png'
import './role-select.css'

/** Drawn pictures, used until the admin uploads one. */
const ILLUSTRATIONS: Record<PartnerLoginRole, ReactNode> = {
  vendor: <MedicineIllustration />,
  caretaker: <NurseIllustration />,
}

type Props = {
  signedInRoles: string[]
  onSelect: (role: PartnerLoginRole) => void
}

export default function PartnerRoleSelectScreen({ signedInRoles, onSelect }: Props) {
  useAppConfig()
  useEffect(() => {
    refreshConfig()
  }, [])
  const words = content('partner.brand.name').split(' ')
  const last = words.length > 1 ? words.pop() : ''
  const cards = content('partner.choice.cards').map((c) => ({
    role: c.id as PartnerLoginRole,
    title: c.title,
    text: c.webText,
    picture: pictureSrc(pictureSource(c.image)),
  }))
  return (
    <AppFrame title="Lifeline 360 Partner" themeColor="#E8FBF7">
      <main className="prs-screen">
        <header className="prs-brand">
          <HeaderDecoration />
          <img
            className="prs-logo"
            src={pictureSrc(pictureSource(content('partner.choice.logo'))) || builtInLogo}
            alt=""
            width={384}
            height={378}
          />
          <div>
            <p className="prs-name">
              {words.join(' ')} <span>{last}</span>
            </p>
            <p className="prs-tagline">{content('partner.choice.tagline')}</p>
          </div>
        </header>

        <section className="prs-welcome">
          <h1>{content('partner.choice.webTitle')}</h1>
          <p>{content('partner.choice.webText')}</p>
        </section>

        <div className="prs-cards">
          {cards.map(({ role, title, text, picture }) => (
            <button
              key={role}
              type="button"
              className="prs-card"
              onClick={() => onSelect(role)}
            >
              <span className="prs-card-art">
                {picture ? <img className="prs-art" src={picture} alt="" /> : ILLUSTRATIONS[role]}
              </span>
              <span className="prs-card-text">
                <span className="prs-card-title">{title}</span>
                <span className="prs-card-desc">{text}</span>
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
            {content('partner.choice.trust')}
          </p>
          <HospitalIllustration />
        </footer>
      </main>
    </AppFrame>
  )
}
