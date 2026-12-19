import { ShieldCheck } from 'lucide-react'
import { content } from '../api/content'
import { CityscapeIllustration } from './illustrations'

export default function TrustedHealthcareFooter() {
  return (
    <footer className="rs-footer">
      <p className="rs-trust">
        <ShieldCheck size={20} strokeWidth={2.2} aria-hidden="true" />
        {content('driver.choice.trust')}
      </p>
      <CityscapeIllustration />
    </footer>
  )
}
