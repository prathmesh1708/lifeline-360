import { ShieldCheck } from 'lucide-react'
import { CityscapeIllustration } from './illustrations'

export default function TrustedHealthcareFooter() {
  return (
    <footer className="rs-footer">
      <p className="rs-trust">
        <ShieldCheck size={20} strokeWidth={2.2} aria-hidden="true" />
        Trusted Healthcare Partner
      </p>
      <CityscapeIllustration />
    </footer>
  )
}
