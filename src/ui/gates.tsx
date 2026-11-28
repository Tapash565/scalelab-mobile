import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { unlock } from '@/lib/prefs';
import { session, useSession } from '@/lib/store';

import { errorText, LegalChecks, MessageBody, validateEmail, validatePassword } from './common';
import { useOverlay } from './overlay';
import { AppMark, LinkButton, SoftButton, SoftField, SoftIconButton, T } from './soft';
import { useTheme } from './theme';

/** Shown while the session boots. Render's free plan can take most of a minute to wake up. */
export function SplashScreen() {
  const t = useTheme();
  return (
    <View style={[styles.center, { backgroundColor: t.background }]}>
      <AppMark size={88} />
      <T variant="headline" style={styles.brand}>ScaleLab</T>
      <ActivityIndicator size="large" color={t.primary} accessibilityLabel="Connecting" />
      <T muted style={styles.splashText}>Connecting. The first load after a quiet spell can take up to a minute.</T>
    </View>
  );
}

/** Covers the app while it is locked. Asks for the fingerprint as soon as it shows. */
export function LockScreen() {
  const t = useTheme();
  useEffect(() => {
    unlock().catch(() => {});
  }, []);
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: t.background }]}>
      <AppMark size={88} />
      <T variant="headline" style={styles.brand}>ScaleLab is locked</T>
      <T muted style={styles.splashText}>Unlock with your fingerprint, face or screen lock.</T>
      <SoftButton label="Unlock" onPress={() => unlock().catch(() => {})} />
    </View>
  );
}

export function OfflineScreen() {
  const s = useSession();
  const t = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: t.background }]}>
      <MessageBody
        icon="cloud-off"
        title="Can't reach ScaleLab"
        body={s.error ?? ''}
        action={
          <View>
            <SoftButton label="Try again" onPress={() => session.boot()} />
            <LinkButton label="Sign out" onPress={() => session.signOut()} />
          </View>
        }
      />
    </SafeAreaView>
  );
}

/** Centered, scrollable form column that stays clear of the keyboard. */
function FormPage({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: t.background }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <View style={styles.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Shown when the current Terms or Privacy versions were never accepted by this account. */
export function LegalScreen() {
  const { toast } = useOverlay();
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    setBusy(true);
    try {
      await session.acceptLegal();
    } catch (error) {
      toast(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage>
      <T variant="headline" accessibilityRole="header">Updated terms</T>
      <T variant="bodyLarge">Please review and accept the current Terms of Service and Privacy Policy to continue.</T>
      <LegalChecks terms={terms} privacy={privacy} onTerms={setTerms} onPrivacy={setPrivacy} />
      <SoftButton label="Continue" busy={busy} onPress={terms && privacy && !busy ? accept : undefined} />
      <LinkButton label="Sign out" onPress={() => session.signOut()} />
    </FormPage>
  );
}

export function AuthScreen() {
  const { toast } = useOverlay();
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null }>({});

  const canSubmit = !busy && (!register || (terms && privacy));

  const submit = async () => {
    const found = { email: validateEmail(email), password: validatePassword(password) };
    setErrors(found);
    if (!canSubmit || found.email || found.password) return;
    setBusy(true);
    try {
      if (register) await session.signUp(name, email.trim(), password);
      else await session.signIn(email.trim(), password);
    } catch (error) {
      toast(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage>
      <AppMark />
      <View>
        <T variant="headline">ScaleLab</T>
        <T variant="bodyLarge" muted>{register ? 'Create your account' : 'Sign in to your workspace'}</T>
      </View>
      {register ? (
        <SoftField label="Name (optional)" value={name} onChangeText={setName} maxLength={100} autoComplete="name" returnKeyType="next" />
      ) : null}
      <SoftField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
      />
      <SoftField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        helper={register ? '12 to 128 characters' : undefined}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoComplete={register ? 'new-password' : 'current-password'}
        textContentType={register ? 'newPassword' : 'password'}
        returnKeyType="done"
        onSubmitEditing={submit}
        right={
          <SoftIconButton
            flat
            icon={showPassword ? 'visibility-off' : 'visibility'}
            label={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword(!showPassword)}
          />
        }
      />
      {register ? <LegalChecks terms={terms} privacy={privacy} onTerms={setTerms} onPrivacy={setPrivacy} /> : null}
      <SoftButton label={register ? 'Create account' : 'Sign in'} busy={busy} onPress={canSubmit ? submit : undefined} />
      <LinkButton
        label={register ? 'Have an account? Sign in' : 'New here? Create an account'}
        onPress={busy ? undefined : () => setRegister(!register)}
      />
    </FormPage>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 24 },
  brand: { marginTop: -4 },
  splashText: { textAlign: 'center' },
  form: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  column: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 16 },
});
