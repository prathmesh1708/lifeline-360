/**
 * Lifeline 360 Partner app for the web, mounted at /partner/pharmacy and
 * /partner/nursing by src/routes/AppRoutes.jsx. Same screens, flows and look as
 * the Android/iOS Partner app.
 *
 * The app serves two separate logins — medicine vendors and nurses/caretakers —
 * and the URL says which one this visit is for. That role is sent with the
 * sign-in call and scopes everything this login stores, so one browser can hold
 * both logins and a pasted link opens the one it names.
 */
import { useEffect } from 'react';
import AppFrame from '@/modules/app-kit/AppFrame';
import { SafeAreaProvider } from '@/modules/app-kit/safe-area';
import { applyLoginScope, loginForRole, type PartnerLoginRole } from '@/modules/app-kit/login-scope';
import { PartnerStoreProvider } from './store/PartnerStore';
import { setLoginRole } from './api/client';
import { authApi } from './api/auth';
import AppGate from './components/AppGate';
import RootNavigator from './navigation/RootNavigator';

/**
 * Last line of defence: the slot for this login holds a session for the *other*
 * one. That should be impossible now that the URL picks the slot, but rendering
 * the wrong panel is exactly the bug this change fixes, so when the server
 * disagrees with the URL the session is dropped and sign-in starts again rather
 * than the other login's console being shown.
 */
function RoleGuard({ role }: { role: PartnerLoginRole }) {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!(await authApi.hasSession())) return;
      try {
        const user = await authApi.me();
        const serverRole = (user as { role?: string }).role;
        if (cancelled || !serverRole || serverRole === role) return;
        await authApi.logout().catch(() => {});
        window.location.reload();
      } catch {
        /* offline or an expired session: the api client already handles those */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [role]);
  return null;
}

export default function PartnerApp({ role = 'vendor' }: { role?: PartnerLoginRole }) {
  // Before the store provider renders: it reads storage while it first renders.
  applyLoginScope('partner', role);
  setLoginRole(role);
  const basePath = `/partner/${loginForRole('partner', role).slug}`;

  return (
    <AppFrame title="Lifeline 360 Partner" themeColor="#128078">
      <SafeAreaProvider>
        <PartnerStoreProvider>
          <RoleGuard role={role} />
          <AppGate>
            <RootNavigator basePath={basePath} />
          </AppGate>
        </PartnerStoreProvider>
      </SafeAreaProvider>
    </AppFrame>
  );
}
