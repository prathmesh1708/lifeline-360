import { useState } from 'react'
import { ArrowLeft, ArrowRight, Building2, Check, CloudCheck, FileCheck2, Hourglass, LogOut, MapPin, Phone, Send, ShieldAlert } from 'lucide-react'
import useDraftAutosave from '@/hooks/useDraftAutosave'
import { cn } from '@/lib/cn'
import { partnerApi } from '../api'
import { usePanel } from '../context/PanelContext'
import HospitalProfileForm, { DETAIL_KEYS, bodyFromForm, flattenErrors, formFromPartner } from '../components/HospitalProfileForm'
import Documents from '../components/Documents'
import { Alert, Button, Card } from '../components/ui'
import { Logo } from '../layout/PanelLayout'

const STEPS = [
  { key: 'details', title: 'Hospital details', text: 'Name, registration, PM-JAY code', icon: Building2 },
  { key: 'location', title: 'Location & specialities', text: 'Address, map, what you treat', icon: MapPin },
  { key: 'documents', title: 'KYC documents', text: 'Registration and empanelment proofs', icon: FileCheck2 },
  { key: 'review', title: 'Review & submit', text: 'Send for verification', icon: Send },
]

/** Checks the "who you are" step before moving on (the server checks everything again). */
function checkDetails(form) {
  const missing = {}
  if (!form.displayName.trim()) missing.displayName = 'Enter the hospital’s name'
  if (!form.category) missing.category = 'Choose the type of hospital'
  if (!form.registrationNo.trim()) missing.registrationNo = 'Enter the clinical establishment registration number'
  if (!form.inCharge.trim()) missing.inCharge = 'Enter the medical superintendent or director'
  if (!/^(\+91)?\d{10,11}$/.test(form.phone)) missing.phone = 'Enter a 10–11 digit phone or landline number'
  if (form.ayushmanEmpanelled && !form.ayushmanCode.trim()) missing.ayushmanCode = 'Enter your PM-JAY hospital code'
  return missing
}

/** Anything saved yet beyond the bare account? (decides "welcome back" vs "account created") */
const hasProgress = (p) => p.profileCompleted || Object.values(p.details || {}).some((v) => v !== '' && v != null && !(Array.isArray(v) && !v.length))

/** The first step still to do, so a returning hospital picks up where it stopped. */
function resumeStep(reg) {
  const p = reg.partner
  if (!p.profileCompleted) return Object.keys(checkDetails(formFromPartner(p))).length ? 0 : 1
  if (!p.details?.location?.lat) return 1
  const docsReady = reg.documents.filter((d) => d.required).every((d) => ['pending', 'approved'].includes(d.state))
  return docsReady ? 3 : 2
}

/** "Saving… / Saved" next to the step title while the profile is still a draft. */
function SaveState({ state }) {
  if (state === 'idle') return null
  const text = { saving: 'Saving…', saved: 'Progress saved', error: 'Couldn’t save, will retry' }[state]
  return (
    <span className={cn('ml-auto inline-flex items-center gap-1.5 text-xs font-medium', state === 'error' ? 'text-emergency-600' : 'text-ink-500')}>
      {state === 'saved' ? <CloudCheck className="size-3.5" aria-hidden /> : null}
      {text}
    </span>
  )
}

function Shell({ children }) {
  const { signOut, user } = usePanel()
  return (
    <div className="min-h-dvh bg-ink-50/70 font-sans text-ink-900">
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-ink-500 sm:inline">{user?.phone}</span>
            <Button variant="ghost" size="sm" icon={LogOut} onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </div>
  )
}

function Stepper({ step, done, onJump }) {
  return (
    <ol className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1">
      {STEPS.map((s, i) => {
        const active = i === step
        const complete = done[i]
        return (
          <li key={s.key} className="shrink-0">
            <button type="button" onClick={() => onJump(i)} className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition lg:w-full', active ? 'bg-white shadow-sm ring-1 ring-ink-100' : 'hover:bg-white/60')}>
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold', complete ? 'bg-success text-white' : active ? 'bg-brand-600 text-white' : 'bg-ink-200 text-ink-600')}>{complete ? <Check className="size-4" /> : i + 1}</span>
              <span className={cn('pr-2', active ? '' : 'hidden sm:block')}>
                <span className={cn('block text-sm font-semibold', active ? 'text-ink-900' : 'text-ink-600')}>{s.title}</span>
                <span className="hidden text-xs text-ink-500 lg:block">{s.text}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

/** Registration: profile → location → documents → submit. Also shown when an application is sent back. */
function Wizard() {
  const { reg, setReg } = usePanel()
  const partner = reg.partner
  const [form, setForm] = useState(() => formFromPartner(partner))
  const [errors, setErrors] = useState({})
  const [start] = useState(() => resumeStep(reg))
  const [step, setStep] = useState(start)
  const [returning] = useState(() => hasProgress(partner))
  // Until the full profile is saved, keep what's typed on the server so nothing is lost on refresh or sign-out.
  const draft = useDraftAutosave(form, (f) => partnerApi.saveDraft(bodyFromForm(f)), { enabled: !partner.profileCompleted, onSaved: setReg })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const docsReady = reg.documents.filter((d) => d.required).every((d) => ['pending', 'approved'].includes(d.state))
  const done = [partner.profileCompleted, partner.profileCompleted && Boolean(partner.details?.location), docsReady, false]

  const go = (i) => {
    setNotice('')
    setStep(i)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Details and location are one profile on the server: save both at the end of step 2.
  const next = async () => {
    setErrors({})
    if (step === 0) {
      const missing = checkDetails(form)
      if (Object.keys(missing).length) return setErrors(missing)
      if (!partner.profileCompleted) await draft.flush()
      return go(1)
    }
    if (step === 1) {
      if (form.lat === '' || form.lng === '') return setErrors({ lat: 'Set your location — use this device’s location or enter the coordinates' })
      setBusy(true)
      try {
        setReg(await partnerApi.saveProfile(bodyFromForm(form)))
        go(2)
      } catch (e) {
        const fe = flattenErrors(e.fieldErrors)
        setErrors(fe)
        if (Object.keys(fe).some((k) => DETAIL_KEYS.includes(k))) setStep(0)
        if (!Object.keys(fe).length) setNotice(e.message)
      } finally {
        setBusy(false)
      }
      return
    }
    if (step === 2) return go(3)
  }

  const submit = async () => {
    setBusy(true)
    setNotice('')
    try {
      setReg(await partnerApi.submit())
    } catch (e) {
      setNotice(e.fieldErrors?._form || e.message)
    } finally {
      setBusy(false)
    }
  }

  const s = STEPS[step]
  return (
    <>
      <div className="mb-6">
        <p className="text-sm font-semibold text-brand-600">Hospital registration</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Get verified and start receiving Ayushman patients</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-500">Takes about 10 minutes. Keep your clinical establishment registration and PM-JAY empanelment letter handy. Our team verifies most hospitals within one working day.</p>
      </div>
      {partner.status !== 'rejected' ? (
        <Alert tone="info" className="mb-5">
          {returning ? (
            <>
              <span className="font-bold">Welcome back. Your registration is saved.</span> Pick up at step {start + 1} of {STEPS.length}: {STEPS[start].title.toLowerCase()}. Your hospital panel opens once you submit and we verify your details.
            </>
          ) : (
            <>
              <span className="font-bold">Your account is created.</span> Finish these {STEPS.length} steps and submit to open your hospital panel. Your progress saves automatically, so you can stop and come back anytime.
            </>
          )}
        </Alert>
      ) : null}
      {partner.status === 'rejected' ? (
        <Alert tone="danger" className="mb-5">
          <span className="font-bold">Changes needed before we can approve you: </span>
          {partner.rejectionReason || 'Please check your details and documents.'} Fix it below and submit again.
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Stepper step={step} done={done} onJump={(i) => (i <= 1 || partner.profileCompleted ? go(i) : null)} />
        <Card>
          <div className="flex items-center gap-3 border-b border-ink-100 px-5 py-4">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
              <s.icon className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold">{s.title}</h2>
              <p className="text-xs text-ink-500">
                Step {step + 1} of {STEPS.length} · {s.text}
              </p>
            </div>
            <SaveState state={draft.state} />
          </div>
          <div className="px-5 py-5">
            {step <= 1 ? <HospitalProfileForm part={s.key} form={form} setForm={setForm} errors={errors} /> : null}
            {step === 2 ? <Documents documents={reg.documents} onChange={setReg} /> : null}
            {step === 3 ? (
              <div className="space-y-5">
                <dl className="grid gap-x-6 gap-y-3 rounded-2xl bg-ink-50 p-4 text-sm sm:grid-cols-2">
                  {[
                    ['Hospital', partner.displayName],
                    ['Type', partner.details?.category],
                    ['PM-JAY code', partner.details?.ayushman?.empanelled === false ? 'Not empanelled' : partner.details?.ayushman?.hospitalCode],
                    ['Registration', partner.details?.registrationNo],
                    ['Superintendent', partner.details?.inCharge],
                    ['Phone', partner.details?.phone],
                    ['Address', [partner.details?.address, partner.area, partner.city, partner.details?.state, partner.details?.pincode].filter(Boolean).join(', ')],
                    ['Beds', partner.details?.bedCount ? `${partner.details.bedCount} total` : '—'],
                    ['Specialities', (partner.details?.specialities || []).join(', ')],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">{k}</dt>
                      <dd className="mt-0.5 font-medium text-ink-900">{v || '—'}</dd>
                    </div>
                  ))}
                </dl>
                {reg.blockers?.length ? (
                  <Alert tone="warning">
                    <p className="font-bold">Before you submit:</p>
                    <ul className="mt-1 list-disc pl-5">
                      {reg.blockers.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : (
                  <Alert tone="success">Everything’s in place. Submit to send your hospital for verification.</Alert>
                )}
                <p className="text-xs text-ink-500">By submitting you confirm the details are correct, that your hospital holds a valid clinical establishment registration, and that your PM-JAY empanelment is current.</p>
              </div>
            ) : null}
            {notice ? <Alert className="mt-4">{notice}</Alert> : null}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-5 py-4">
            <Button variant="ghost" icon={ArrowLeft} disabled={step === 0} onClick={() => go(step - 1)}>
              Back
            </Button>
            {step < 3 ? (
              <Button onClick={next} loading={busy}>
                {step === 1 ? 'Save & continue' : 'Continue'} <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button onClick={submit} loading={busy} disabled={Boolean(reg.blockers?.length)} icon={Send}>
                Submit for verification
              </Button>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}

function UnderReview() {
  const { reg, setReg, contact, reloadReg } = usePanel()
  const [checking, setChecking] = useState(false)
  const steps = [
    { title: 'Registered', done: true },
    { title: 'Documents submitted', done: true, when: reg.partner.submittedAt },
    { title: 'Verification by Lifeline 360', active: true },
    { title: 'Go live to patients' },
  ]
  return (
    <div className="mx-auto max-w-2xl">
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-br from-warning-soft to-white px-6 py-8 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white text-warning shadow-sm">
            <Hourglass className="size-7" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl font-extrabold">Your hospital is under review</h1>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-600">We’re checking your registration and empanelment documents. You’ll get a notification here as soon as you’re approved — usually within one working day.</p>
        </div>
        <ol className="space-y-0 px-6 py-5">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className={cn('grid size-7 place-items-center rounded-full text-xs font-bold', s.done ? 'bg-success text-white' : s.active ? 'bg-warning text-white' : 'bg-ink-200 text-ink-500')}>{s.done ? <Check className="size-4" /> : i + 1}</span>
                {i < steps.length - 1 ? <span className={cn('w-0.5 flex-1', s.done ? 'bg-success/40' : 'bg-ink-200')} /> : null}
              </div>
              <div className="pb-5">
                <p className={cn('text-sm font-semibold', s.done || s.active ? 'text-ink-900' : 'text-ink-500')}>{s.title}</p>
                {s.when ? <p className="text-xs text-ink-500">{new Date(s.when).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p> : s.active ? <p className="text-xs text-warning">In progress</p> : null}
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2 border-t border-ink-100 px-6 py-4">
          <Button
            variant="dark"
            loading={checking}
            onClick={async () => {
              setChecking(true)
              await reloadReg().catch(() => {})
              setChecking(false)
            }}
          >
            Check status
          </Button>
          {contact.phone ? (
            <a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-ink-200 px-4 text-sm font-semibold hover:bg-ink-50">
              <Phone className="size-4" /> Call partner support
            </a>
          ) : null}
        </div>
      </Card>
      <Card className="mt-5">
        <div className="border-b border-ink-100 px-5 py-3.5">
          <h2 className="font-display font-bold">Your documents</h2>
          <p className="text-xs text-ink-500">You can still replace a document while it’s under review.</p>
        </div>
        <div className="px-5">
          <Documents documents={reg.documents} onChange={setReg} />
        </div>
      </Card>
    </div>
  )
}

function Suspended() {
  const { reg, contact } = usePanel()
  return (
    <Card className="mx-auto max-w-lg px-6 py-10 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-emergency-50 text-emergency-600">
        <ShieldAlert className="size-7" />
      </span>
      <h1 className="mt-4 font-display text-2xl font-extrabold">Your hospital is suspended</h1>
      <p className="mt-2 text-sm text-ink-600">{reg.partner.rejectionReason || 'Patients can’t see your hospital or send requests right now.'}</p>
      <p className="mt-4 text-sm text-ink-500">Contact Lifeline 360 partner support to resolve this{contact.phone ? `: ${contact.phone}` : ''}{contact.email ? ` · ${contact.email}` : ''}.</p>
    </Card>
  )
}

/** Everything before approval. */
export default function OnboardingPage() {
  const { reg } = usePanel()
  const status = reg?.partner?.status
  return <Shell>{status === 'pending' ? <UnderReview /> : status === 'suspended' ? <Suspended /> : <Wizard />}</Shell>
}
