import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { router, useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { type ReactNode, useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Activity, displayName, type Stats } from '@/lib/api';
import { setLock, setTheme, type ThemePref, usePrefs } from '@/lib/prefs';
import { session, useSession } from '@/lib/store';
import { ActivityChart } from '@/ui/activity-chart';
import { ActivityRow } from '@/ui/activity-row';
import { errorText, Header, useOpenWebPage } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { Icon, type IconName, LinkButton, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

const themeNames: Record<ThemePref, string> = { system: 'Match phone', light: 'Light', dark: 'Dark' };

export default function ProfileScreen() {
  const { profile } = useSession();
  const p = usePrefs();
  const t = useTheme();
  const { prompt, toast, pick } = useOverlay();
  const openWebPage = useOpenWebPage();
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  const [recent, setRecent] = useState<Activity[] | null>(null);
  const [exporting, setExporting] = useState(false);

  // Fresh numbers each time the tab opens; a failure keeps the last ones.
  const loadStats = useCallback(() => {
    session.api.getStats(30).then(
      (s) => {
        setStats(s);
        setStatsFailed(false);
      },
      () => setStatsFailed(true),
    );
    session.api.getActivity(3).then(setRecent, () => {});
  }, []);
  useFocusEffect(loadStats);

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

  const chooseTheme = async () => {
    const choice = await pick({
      title: 'Appearance',
      options: (Object.keys(themeNames) as ThemePref[]).map((key) => ({
        key,
        label: themeNames[key],
        icon: key === p.theme ? 'check-circle' : 'radio-button-unchecked',
        active: key === p.theme,
      })),
    });
    if (choice) setTheme(choice as ThemePref);
  };

  const toggleLock = async (on: boolean) => {
    const problem = await setLock(on).catch(() => 'Could not change the app lock.');
    if (problem) toast(problem);
    else if (p.lock === on) toast(on ? 'App lock is on' : 'App lock is off');
  };

  const exportData = async () => {
    setExporting(true);
    try {
      const data = await session.api.exportData();
      const file = new File(Paths.cache, `scalelab-export-${new Date().toISOString().slice(0, 10)}.json`);
      if (file.exists) file.delete();
      file.create();
      file.write(JSON.stringify(data, null, 2));
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your ScaleLab data', UTI: 'public.json' });
    } catch (e) {
      toast(errorText(e));
    } finally {
      setExporting(false);
    }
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
  const streak = stats?.streakDays ?? 0;
  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title="Profile" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.page}>
        <View style={styles.who}>
          <SoftSurface radius={30} style={styles.avatar}>
            <T variant="titleLarge">{[...name][0]?.toUpperCase()}</T>
          </SoftSurface>
          <View style={styles.fill}>
            <T variant="titleLarge" numberOfLines={1}>{name}</T>
            <T muted numberOfLines={1}>{profile.email}</T>
          </View>
        </View>

        <Section label="Your activity">
          <View style={styles.activity}>
            {stats == null && statsFailed ? (
              <View style={styles.statsError}>
                <T muted style={styles.fill}>{"Couldn't load your activity."}</T>
                <LinkButton label="Try again" onPress={loadStats} />
              </View>
            ) : stats == null ? (
              <ActivityIndicator color={t.primary} accessibilityLabel="Loading activity" />
            ) : (
              <>
                <View style={styles.streak} accessible accessibilityLabel={streak ? `${streak} day streak` : 'No streak yet'}>
                  <SoftSurface inset radius={18} style={styles.streakIcon}>
                    <Icon name="local-fire-department" color={streak ? t.pin : t.muted} />
                  </SoftSurface>
                  <View style={styles.fill}>
                    <T variant="title">{streak ? `${streak}-day streak` : 'No streak yet'}</T>
                    <T variant="small" muted>{streak ? 'Days in a row with something written, edited or shared.' : 'Write or edit a note today to start one.'}</T>
                  </View>
                </View>
                <View style={styles.tiles}>
                  <Tile label="Notes" value={stats.totals.notes} />
                  <Tile label="Folders" value={stats.totals.folders} />
                  <Tile label="Pinned" value={stats.totals.pinned} />
                  <Tile label="Shared" value={stats.totals.sharedByMe + stats.totals.sharedWithMe} />
                </View>
                <View>
                  <T variant="label" style={styles.chartTitle}>Actions per day, last 30 days</T>
                  <ActivityChart daily={stats.daily} />
                </View>
              </>
            )}
            {recent?.length ? (
              <View>
                <T variant="label" style={styles.chartTitle}>Recent</T>
                {recent.map((a) => <ActivityRow key={a.id} item={a} />)}
                <LinkButton label="See all activity" onPress={() => router.push('/activity')} />
              </View>
            ) : null}
          </View>
        </Section>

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
                <T muted>People can share notes with your email or this ID.</T>
              </>
            }
            trailing={<SoftIconButton flat icon="content-copy" label="Copy user ID" onPress={copyId} />}
          />
        </Section>

        <Section label="This phone">
          <Row icon="contrast" title="Appearance" subtitle={themeNames[p.theme]} trailing="chevron-right" onPress={chooseTheme} />
          <Divider />
          <Row
            icon="lock-outline"
            title="App lock"
            subtitle="Ask for your fingerprint, face or screen lock when ScaleLab opens"
            onPress={() => toggleLock(!p.lock)}
            trailing={
              <Switch
                value={p.lock}
                onValueChange={toggleLock}
                accessibilityLabel="App lock"
                trackColor={{ true: t.primary, false: t.divider }}
                thumbColor={t.surface}
              />
            }
          />
        </Section>

        <Section label="Your data">
          <Row
            icon="download"
            title="Download my data"
            subtitle="Everything in your account, as a JSON file"
            trailing={exporting ? <ActivityIndicator color={t.primary} /> : 'ios-share'}
            onPress={exporting ? undefined : exportData}
          />
          <Divider />
          <Row icon="delete-outline" title="Trash" subtitle="Restore or delete notes from this workspace" trailing="chevron-right" onPress={() => router.push('/trash')} />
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

/** A hero number with its label. */
function Tile({ label, value }: { label: string; value: number }) {
  return (
    <SoftSurface inset radius={20} style={styles.tile}>
      <View accessible accessibilityLabel={`${label}: ${value}`}>
        <T variant="display">{value.toLocaleString()}</T>
        <T variant="small" muted>{label}</T>
      </View>
    </SoftSurface>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <T variant="label" muted accessibilityRole="header" style={styles.sectionLabel}>{label}</T>
      <SoftSurface radius={26}>{children}</SoftSurface>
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
    <SoftSurface flat radius={26} style={styles.row} onPress={p.onPress} label={p.title}>
      {content}
    </SoftSurface>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { padding: 16, paddingTop: 4, paddingBottom: 32, gap: 16 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 8 },
  avatar: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  activity: { padding: 16, gap: 20 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  streakIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '45%', paddingHorizontal: 16, paddingVertical: 14 },
  chartTitle: { marginBottom: 6 },
  statsError: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionLabel: { marginHorizontal: 4, marginBottom: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8 },
});
