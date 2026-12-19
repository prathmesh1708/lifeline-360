import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'

type Props = {
  title: string
  description: string
  illustration: ReactNode
  /** This browser already holds a session for this login. */
  signedIn?: boolean
  onSelect: () => void
}

/** One login to choose. The whole card, arrow included, is a single button. */
export default function ServiceSelectionCard({
  title,
  description,
  illustration,
  signedIn,
  onSelect,
}: Props) {
  return (
    <button type="button" className="rs-card" onClick={onSelect}>
      <span className="rs-card-art">{illustration}</span>
      <span className="rs-card-text">
        <span className="rs-card-title">{title}</span>
        <span className="rs-card-desc">{description}</span>
        {signedIn ? <span className="rs-card-badge">Signed in</span> : null}
      </span>
      <span className="rs-card-arrow" aria-hidden="true">
        <ArrowRight size={20} strokeWidth={2.4} />
      </span>
    </button>
  )
}
