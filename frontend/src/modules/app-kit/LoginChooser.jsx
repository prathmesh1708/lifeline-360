import { Navigate, useNavigate } from 'react-router-dom'
import { Ambulance, Bike, Store, HeartPulse } from 'lucide-react'
import { APP_LOGINS, loginForRole, migrateUnscopedSlot, scopeFor } from './login-scope'

/**
 * The card shown at bare /driver and /partner, where the URL has not said which
 * of the app's two logins the visit is for. Picking one goes to its own path,
 * which is what every later link and reload uses.
 *
 * When exactly one of the two logins is signed in on this browser, it goes
 * straight there: a returning driver or pharmacy keeps a one-tap /driver
 * bookmark. With both signed in, or neither, the choice is shown.
 */

const ICONS = {
  driver: Ambulance,
  medicine_delivery: Bike,
  vendor: Store,
  caretaker: HeartPulse,
}

/** Session keys are per app; the scope prefix says which login they belong to. */
const SESSION_KEY = { driver: 'll.driver.session.v1', partner: 'll.partner.session.v1' }

function signedInRoles(app) {
  if (typeof window === 'undefined') return []
  return APP_LOGINS[app]
    .filter((l) => {
      try {
        return Boolean(
          window.localStorage.getItem(`${scopeFor(app, l.role)}/${SESSION_KEY[app]}`)
        )
      } catch {
        return false
      }
    })
    .map((l) => l.role)
}

/**
 * `Screen` (optional) replaces the plain card below with an app's own design. It
 * gets the signed-in roles and an `onSelect(role)`; everything else stays here.
 */
export default function LoginChooser({ app, title, subtitle, Screen }) {
  const navigate = useNavigate()
  // A session saved before logins had their own slot still counts as signed in.
  migrateUnscopedSlot(app)
  const open = signedInRoles(app)

  if (open.length === 1) {
    return <Navigate to={`/${app}/${loginForRole(app, open[0]).slug}`} replace />
  }

  if (Screen) {
    return (
      <Screen
        signedInRoles={open}
        onSelect={(role) => navigate(`/${app}/${loginForRole(app, role).slug}`)}
      />
    )
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        <div className="mt-6 grid gap-3">
          {APP_LOGINS[app].map(({ slug, role, title: name, desc }) => {
            const Icon = ICONS[role]
            return (
              <button
                key={slug}
                type="button"
                onClick={() => navigate(`/${app}/${slug}`)}
                className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-500 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <span className="mt-0.5 rounded-xl bg-teal-50 p-2 text-teal-700">
                  <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-medium text-slate-900">{name}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{desc}</span>
                  {open.includes(role) ? (
                    <span className="mt-1 block text-xs font-medium text-teal-700">
                      Signed in
                    </span>
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </main>
  )
}
