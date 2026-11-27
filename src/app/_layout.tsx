import { Stack } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useSession } from '@/lib/store';
import { AuthScreen, LegalScreen, OfflineScreen, SplashScreen } from '@/ui/gates';
import { OverlayProvider } from '@/ui/overlay';
import { useTheme } from '@/ui/theme';

// The navigator only exists while signed in, so signing out (or an expired session) drops every open screen.
export default function RootLayout() {
  const { status } = useSession();
  const t = useTheme();
  return (
    <SafeAreaProvider>
      <OverlayProvider>
        <StatusBar style="auto" />
        <NavigationBar style="auto" />
        {status === 'loading' ? <SplashScreen /> : null}
        {status === 'offline' ? <OfflineScreen /> : null}
        {status === 'signedOut' ? <AuthScreen /> : null}
        {status === 'needsLegal' ? <LegalScreen /> : null}
        {status === 'ready' ? <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.background } }} /> : null}
      </OverlayProvider>
    </SafeAreaProvider>
  );
}
