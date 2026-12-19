/**
 * Lifeline 360 — User app for the web, mounted at /app by src/routes/AppRoutes.jsx.
 * Same screens, flows and look as the Android/iOS User app.
 */
import AppFrame from '@/modules/app-kit/AppFrame';
import { SafeAreaProvider } from '@/modules/app-kit/safe-area';
import { setStorageScope } from '@/modules/app-kit/native/async-storage';
import { AppStoreProvider } from './store/AppStore';
import AppGate from './components/AppGate';
import RootNavigator from './navigation/RootNavigator';

export default function UserApp() {
  // One login, so no scope: clears any left by the Driver or Partner app in this tab.
  setStorageScope('');

  return (
    <AppFrame title="Lifeline 360 — Healthcare at home" themeColor="#128078">
      <SafeAreaProvider>
        <AppStoreProvider>
          <AppGate>
            <RootNavigator />
          </AppGate>
        </AppStoreProvider>
      </SafeAreaProvider>
    </AppFrame>
  );
}
