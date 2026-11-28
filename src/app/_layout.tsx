import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import * as QuickActions from 'expo-quick-actions';
import { useQuickActionCallback } from 'expo-quick-actions/hooks';
import { router, Stack } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { useShareIntent } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { usePrefs } from '@/lib/prefs';
import { openSharedText, useSession } from '@/lib/store';
import { apkUrl, findUpdate } from '@/lib/update';
import { AuthScreen, LegalScreen, LockScreen, OfflineScreen, SplashScreen } from '@/ui/gates';
import { OverlayProvider } from '@/ui/overlay';
import { useTheme } from '@/ui/theme';

// Long-press the app icon. Android draws the icons named here from app.json (expo-quick-actions plugin).
const shortcuts: QuickActions.Action[] = [
  { id: 'new', title: 'New note', icon: 'shortcut_new', params: { href: '/note' } },
  { id: 'search', title: 'Search notes', icon: 'shortcut_search', params: { href: '/?focus=search' } },
];

// The navigator only exists while signed in, so signing out (or an expired session) drops every open screen.
export default function RootLayout() {
  const { status } = useSession();
  const p = usePrefs();
  const t = useTheme();
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const ready = status === 'ready';

  // A shortcut or shared text can arrive before sign-in finishes; hold it until the navigator exists.
  const pending = useRef((QuickActions.initial?.params?.href as string | undefined) ?? null);
  const [shortcutTick, setShortcutTick] = useState(0);
  useQuickActionCallback((action) => {
    pending.current = (action.params?.href as string | undefined) ?? null;
    setShortcutTick((n) => n + 1);
  });
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();

  useEffect(() => {
    QuickActions.setItems(ready ? shortcuts : []).catch(() => {});
  }, [ready]);

  // Android release builds ask once per launch whether a newer APK is out; the system installer does the update.
  // ponytail: asks again on every launch after "Later"; remember the skipped version if that nags.
  useEffect(() => {
    const current = Constants.expoConfig?.version;
    if (__DEV__ || Platform.OS !== 'android' || !current) return;
    void findUpdate(current).then((version) => {
      if (!version) return;
      Alert.alert('Update available', `ScaleLab ${version} is ready to download. You have ${current}.`, [
        { text: 'Later', style: 'cancel' },
        { text: 'Download', onPress: () => void Linking.openURL(apkUrl).catch(() => {}) },
      ]);
    });
  }, []);

  useEffect(() => {
    const href = pending.current;
    if (!ready || !href) return;
    pending.current = null;
    router.push(href as never);
  }, [ready, shortcutTick]);

  useEffect(() => {
    if (!ready || !hasShareIntent) return;
    // Android sends a shared link as text too, so text covers both.
    const content = (shareIntent.text || shareIntent.webUrl || '').trim();
    resetShareIntent();
    if (content) openSharedText(shareIntent.meta?.title?.trim() || content.split('\n')[0].slice(0, 80), content);
  }, [ready, hasShareIntent, shareIntent, resetShareIntent]);

  const booting = status === 'loading' || !fontsLoaded || !p.loaded;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.background }}>
      <SafeAreaProvider>
        <OverlayProvider>
          <StatusBar style="auto" />
          <NavigationBar style="auto" />
          {/* Mount only once Inter is in: text measured with the fallback font clips its last letter when Inter draws. */}
          {booting && fontsLoaded ? <SplashScreen /> : null}
          {!booting && status === 'offline' ? <OfflineScreen /> : null}
          {!booting && status === 'signedOut' ? <AuthScreen /> : null}
          {!booting && status === 'needsLegal' ? <LegalScreen /> : null}
          {!booting && ready ? <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.background } }} /> : null}
          {/* Over the navigator, not instead of it, so an open editor keeps its text while locked. */}
          {!booting && p.locked && status !== 'signedOut' ? <LockScreen /> : null}
        </OverlayProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
