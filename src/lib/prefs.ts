import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Appearance, AppState } from 'react-native';

// Device preferences: theme and app lock. Kept per device, not per account.

export type ThemePref = 'system' | 'light' | 'dark';

const themeKey = 'scalelab.theme';
const lockKey = 'scalelab.appLock';
/** Coming back from the background after this long locks the app again. */
const relockAfterMs = 30_000;

export const prefs = {
  /** False until the stored values are read; the app shows the splash meanwhile, so it never flashes unlocked. */
  loaded: false,
  theme: 'system' as ThemePref,
  lock: false,
  locked: false,
};

let version = 0;
const listeners = new Set<() => void>();
const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

export function usePrefs() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => version,
  );
  return prefs;
}

function applyTheme(theme: ThemePref) {
  prefs.theme = theme;
  Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);
}

(async () => {
  try {
    const [theme, lock] = await Promise.all([SecureStore.getItemAsync(themeKey), SecureStore.getItemAsync(lockKey)]);
    if (theme === 'light' || theme === 'dark') applyTheme(theme);
    prefs.lock = prefs.locked = lock === '1';
  } catch {
    // Unreadable secure storage: run unlocked with the system theme rather than not at all.
  }
  prefs.loaded = true;
  notify();
})();

let hiddenAt = 0;
AppState.addEventListener('change', (state) => {
  if (state === 'background') hiddenAt = Date.now();
  else if (state === 'active' && prefs.lock && hiddenAt && Date.now() - hiddenAt > relockAfterMs) {
    prefs.locked = true;
    notify();
  }
});

export async function setTheme(theme: ThemePref) {
  applyTheme(theme);
  notify();
  await SecureStore.setItemAsync(themeKey, theme);
}

/** Asks for the fingerprint, face or device PIN. */
export async function unlock() {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock ScaleLab' });
  if (result.success) {
    prefs.locked = false;
    notify();
  }
}

/** Turning the lock on needs one successful unlock first. Returns an error to show, or null. */
export async function setLock(on: boolean): Promise<string | null> {
  if (on) {
    // A device PIN counts: the prompt falls back to it when there is no fingerprint or face.
    if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE)
      return 'Set up a fingerprint, face unlock or screen lock on this phone first.';
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on app lock' });
    if (!result.success) return null;
  }
  await SecureStore.setItemAsync(lockKey, on ? '1' : '0');
  prefs.lock = on;
  notify();
  return null;
}
