import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BedDouble, BellRing, ShieldCheck } from 'lucide-react'
import { authApi } from '../api'
import { usePanel } from '../context/PanelContext'
import { Alert, Button, Field } from '../components/ui'
import { Logo } from '../layout/PanelLayout'

const POINTS = [
  { icon: BedDouble, title: 'Free beds, live', text: 'Update your bed count once — patients nearby see it instantly.' },
  { icon: BellRing, title: 'Requests the moment they’re raised', text: 'Critical requests are flagged and sorted to the top.' },
  { icon: ShieldCheck, title: 'Verified partners only', text: 'Registration and empanelment checks before you go live.' },
]

/** Phone + OTP. A first sign-in creates the account and starts registration. */
export default function LoginPage() {
  const { signIn } = usePanel()
  const [step, setStep] = useState('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const codeRef = useRef(null)

  useEffect(() => {
    if (resendIn <= 0) return undefined
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  const send = async (e) => {
    e?.preventDefault()
    setError('')
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter the 10-digit mobile number registered with your hospital')
    setBusy(true)
    try {
      const r = await authApi.sendOtp(phone)
      setStep('code')
      setResendIn(r?.resendAfter ?? 30)
      setTimeout(() => codeRef.current?.focus(), 50)
    } catch (err) {
      setError(err.fieldErrors?.phone || err.message)
    } finally {
      setBusy(false)
    }
  }

  const verify = async (e) => {
    e.preventDefault()
    setError('')
    if (!/^\d{4,8}$/.test(code)) return setError('Enter the code we sent by SMS')
    setBusy(true)
    try {
      await signIn(await authApi.verifyOtp(phone, code))
    } catch (err) {
      setError(err.fieldErrors?.code || err.message)
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] bg-white font-sans lg:grid-cols-[1.05fr_1fr] lg:grid-rows-1">
      {/* Brand side (desktop) / header band (mobile) */}
      <div className="relative overflow-hidden bg-ink-950 px-6 pt-8 pb-10 text-white sm:px-10 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-emergency-600/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 size-96 rounded-full bg-brand-600/20 blur-3xl" />
        <div className="relative">
          <Logo light />
        </div>
        <div className="relative mt-8 lg:mt-0">
          <h1 className="max-w-md font-display text-3xl text-white leading-tight font-extrabold tracking-tight sm:text-4xl lg:text-[44px]">Every unit, to the right patient — fast.</h1>
          <p className="mt-3 max-w-md text-sm text-ink-300 sm:text-base">Answer Ayushman admission requests, confirm a date and keep your free beds live for patients near you.</p>
          <ul className="mt-8 hidden max-w-md space-y-5 lg:block">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-emergency-300">
                  <p.icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-semibold">{p.title}</span>
                  <span className="block text-sm text-ink-400">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-10 hidden text-xs text-ink-500 lg:block">© Lifeline 360 Healthcare · For PM-JAY empanelled hospitals</p>
      </div>

      {/* Form */}
      <div className="flex items-start justify-center px-6 py-10 sm:px-10 lg:items-center">
        <div className="w-full max-w-sm">
          {step === 'phone' ? (
            <form onSubmit={send} noValidate>
              <h2 className="font-display text-2xl font-extrabold text-ink-900">Sign in or register</h2>
              <p className="mt-1.5 text-sm text-ink-500">Already registered? Sign in with your mobile number. New here? Signing up creates your login. You then complete a short registration, and your panel opens once we verify it.</p>
              <div className="mt-7">
                <span className="mb-1.5 block text-sm font-semibold text-ink-800">Mobile number</span>
                <div className="flex h-12 items-center rounded-xl border border-ink-200 focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100">
                  <span className="border-r border-ink-200 px-3.5 text-sm font-semibold text-ink-600">+91</span>
                  <input
                    aria-label="Mobile number"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    autoFocus
                    className="h-full flex-1 rounded-r-xl bg-transparent px-3 text-base tracking-wide outline-none"
                    placeholder="98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  />
                </div>
              </div>
              {error ? <Alert className="mt-4">{error}</Alert> : null}
              <Button type="submit" size="lg" className="mt-5 w-full" loading={busy}>
                Get OTP
              </Button>
              <p className="mt-6 text-xs leading-relaxed text-ink-500">By continuing you agree to Lifeline 360’s partner terms. Only PM-JAY empanelled hospitals are approved.</p>
            </form>
          ) : (
            <form onSubmit={verify} noValidate>
              <button type="button" onClick={() => { setStep('phone'); setCode(''); setError('') }} className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-900">
                <ArrowLeft className="size-4" /> Change number
              </button>
              <h2 className="font-display text-2xl font-extrabold text-ink-900">Enter the code</h2>
              <p className="mt-1.5 text-sm text-ink-500">Sent by SMS to +91 {phone.slice(0, 5)} {phone.slice(5)}</p>
              <Field
                ref={codeRef}
                className="mt-7"
                label="One-time code"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="••••••"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
              {error ? <Alert className="mt-4">{error}</Alert> : null}
              <Button type="submit" size="lg" className="mt-5 w-full" loading={busy}>
                Verify & continue
              </Button>
              <button type="button" disabled={resendIn > 0 || busy} onClick={send} className="mt-4 w-full text-center text-sm font-semibold text-brand-700 disabled:text-ink-400">
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
