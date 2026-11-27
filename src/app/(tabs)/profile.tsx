import * as Clipboard from 'expo-clipboard';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { displayName } from '@/lib/api';
import { session, useSession } from '@/lib/store';
import { errorText, Header, useOpenWebPage } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { Icon, type IconName, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

export default function ProfileScreen() {
  const { profile } = useSession();
  const t = useTheme();
  const { prompt, toast } = useOverlay();
  const openWebPage = useOpenWebPage();
  if (!profile) return null;

  const run = (action: () => Promise<void>) => action().catch((e) => toast(errorText(e)));

  const editName = async () => {
    const name = await prompt({ title: 'Your name', label: 'Name', initial: profile.name ?? '' });
    if (name) run(() => session.updateName(name));
  };

  const copyId = async () => {
    await Clipboard.setStringAsync(profile.id);
    toast('User ID copied');
  };

  const deleteAccount = async () => {
    const password = await prompt({
      title: 'Delete account?',
      message: 'This permanently deletes your account, workspaces, folders and notes. It cannot be undone. Enter your password to confirm.',
      label: 'Password',
      secure: true,
      maxLength: 128,
      action: 'Delete account',
      destructive: true,
    });
    if (password) run(() => session.deleteAccount(password));
  };

  const name = displayName(profile);
  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title="Profile" />
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.who}>
          <SoftSurface radius={30} style={styles.avatar}>
            <T variant="titleLarge">{[...name][0]?.toUpperCase()}</T>
          </SoftSurface>
          <View style={styles.fill}>
            <T variant="titleLarge" numberOfLines={1}>{name}</T>
            <T numberOfLines={1}>{profile.email}</T>
          </View>
        </View>

        <Section label="Account">
          <Row icon="badge" title="Name" subtitle={profile.name?.trim() || 'Not set'} trailing="edit" onPress={editName} />
          <Divider />
          <Row
            icon="fingerprint"
            title="User ID"
            subtitle={
              <>
                {/* One line, shrunk to fit: a UUID broken across lines is hard to read out or compare. */}
                <T muted selectable numberOfLines={1} adjustsFontSizeToFit>{profile.id}</T>
                <T muted>Give this to someone so they can share notes with you.</T>
              </>
            }
            trailing={<SoftIconButton flat icon="content-copy" label="Copy user ID" onPress={copyId} />}
          />
        </Section>

        <Section label="Legal">
          <Row icon="gavel" title="Terms of Service" trailing="open-in-new" onPress={() => openWebPage('/terms')} />
          <Divider />
          <Row icon="privacy-tip" title="Privacy Policy" trailing="open-in-new" onPress={() => openWebPage('/privacy')} />
        </Section>

        <Section label="Session">
          <Row icon="logout" title="Sign out" onPress={() => run(() => session.signOut())} />
          <Divider />
          <Row icon="delete-forever" title="Delete account" color={t.error} onPress={deleteAccount} />
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <T variant="label" muted accessibilityRole="header" style={styles.sectionLabel}>{label}</T>
      <SoftSurface radius={20}>{children}</SoftSurface>
    </View>
  );
}

function Divider() {
  const t = useTheme();
  return <View style={[styles.divider, { backgroundColor: t.divider }]} />;
}

/** A list row: icon, title, optional subtitle, and a trailing icon name or node. Tappable when `onPress` is set. */
function Row(p: { icon: IconName; title: string; subtitle?: ReactNode; trailing?: IconName | ReactNode; color?: string; onPress?: () => void }) {
  const t = useTheme();
  const content = (
    <>
      <Icon name={p.icon} color={p.color ?? t.muted} />
      <View style={styles.fill}>
        <T variant="bodyLarge" style={p.color ? { color: p.color } : undefined}>{p.title}</T>
        {typeof p.subtitle === 'string' ? <T muted>{p.subtitle}</T> : p.subtitle}
      </View>
      {typeof p.trailing === 'string' ? <Icon name={p.trailing as IconName} color={t.muted} /> : p.trailing}
    </>
  );
  return p.onPress ? (
    <SoftSurface flat radius={20} style={styles.row} onPress={p.onPress} label={p.title}>
      {content}
    </SoftSurface>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { padding: 16, paddingTop: 4, gap: 16 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 8 },
  avatar: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { marginHorizontal: 4, marginBottom: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8 },
});
