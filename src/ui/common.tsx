import type { ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ApiException, canEdit, isShared, type Note } from '@/lib/api';
import { previewText, progress } from '@/lib/checklist';
import { useSession, webUrl } from '@/lib/store';

import { useOverlay } from './overlay';
import { Icon, type IconName, Meter, SoftCheck, SoftIconButton, SoftSurface, T } from './soft';
import { useTheme } from './theme';

export const errorText = (error: unknown) => (error instanceof ApiException ? error.message : 'Something went wrong. Try again.');

export function validateEmail(value: string) {
  const email = value.trim();
  if (!email) return 'Enter your email';
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return 'Enter a valid email';
  return null;
}

export function validatePassword(value: string) {
  if (value.length < 12) return 'At least 12 characters';
  if (value.length > 128) return 'At most 128 characters';
  return null;
}

/** Time for today, day and month for this year, full date otherwise. Device locale. */
export function formatDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Opens a page of the web app (Terms, Privacy) in the browser. */
export function useOpenWebPage() {
  const { toast } = useOverlay();
  return (path: string) => Linking.openURL(`${webUrl}${path}`).catch(() => toast(`Could not open ${webUrl}${path}`));
}

/** Screen title bar: an optional left slot, a title (text or node) and right-side actions. */
export function Header({ left, title, right }: { left?: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      {left}
      <View style={styles.headerTitle}>
        {typeof title === 'string' ? <T variant="titleLarge" accessibilityRole="header" numberOfLines={1}>{title}</T> : title}
      </View>
      {right}
    </View>
  );
}

/** Empty and error state: a pressed-in plate, a title, a line of text and an optional action. */
export function MessageBody({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.message}>
      <SoftSurface inset radius={44} style={styles.plate}>
        <Icon name={icon} size={40} color={t.muted} />
      </SoftSurface>
      <T variant="title" style={styles.center}>{title}</T>
      <T style={styles.center}>{body}</T>
      {action ? <View style={styles.messageAction}>{action}</View> : null}
    </View>
  );
}

export function Banner({ icon, text }: { icon: IconName; text: string }) {
  return (
    <SoftSurface inset radius={18} style={styles.banner}>
      <Icon name={icon} size={20} />
      <T style={styles.flex}>{text}</T>
    </SoftSurface>
  );
}

/** Terms and privacy checkboxes, each with a link to the page on the web app. */
export function LegalChecks(p: { terms: boolean; privacy: boolean; onTerms: (v: boolean) => void; onPrivacy: (v: boolean) => void }) {
  const openWebPage = useOpenWebPage();
  const row = (label: string, path: string, name: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={styles.legalRow}>
      <View style={styles.flex}>
        <SoftCheck value={value} onChange={onChange} label={label} />
      </View>
      <SoftIconButton icon="open-in-new" label={`Open ${name}`} onPress={() => openWebPage(path)} />
    </View>
  );
  return (
    <View style={styles.legal}>
      {row('I accept the Terms of Service', '/terms', 'Terms of Service', p.terms, p.onTerms)}
      {row('I have read the Privacy Policy', '/privacy', 'Privacy Policy', p.privacy, p.onPrivacy)}
    </View>
  );
}

/** Header title that shows the active workspace and opens the switcher. */
export function WorkspaceTitle() {
  const session = useSession();
  const { pick, prompt, toast, confirm } = useOverlay();
  const name = session.activeWorkspace?.name ?? 'Workspace';

  const showSwitcher = async () => {
    const active = session.activeWorkspace?.id;
    const choice = await pick({
      title: 'Workspaces',
      options: [
        ...session.workspaces.map((w) => ({
          key: w.id,
          label: w.name,
          icon: (w.id === active ? 'check-circle' : 'radio-button-unchecked') as IconName,
          active: w.id === active,
        })),
        { key: ':new', label: 'New workspace', icon: 'add' },
        { key: ':rename', label: `Rename "${name}"`, icon: 'drive-file-rename-outline' },
        ...(session.workspaces.length > 1 ? [{ key: ':delete', label: `Delete "${name}"`, icon: 'delete-outline' as IconName }] : []),
      ],
    });
    try {
      if (choice === ':new') {
        const newName = await prompt({ title: 'New workspace', label: 'Name', maxLength: 60, action: 'Create' });
        if (newName) await session.createWorkspace(newName);
      } else if (choice === ':rename') {
        const newName = await prompt({ title: 'Rename workspace', label: 'Name', initial: name, maxLength: 60, action: 'Rename' });
        if (newName && newName !== name) await session.renameWorkspace(newName);
      } else if (choice === ':delete') {
        const ok = await confirm({
          title: 'Delete workspace?',
          message: `"${name}" and every note and folder in it will be deleted. This cannot be undone.`,
          action: 'Delete workspace',
          destructive: true,
        });
        if (ok) await session.deleteWorkspace();
      } else if (choice && choice !== active) {
        await session.selectWorkspace(session.workspaces.find((w) => w.id === choice)!);
      }
    } catch (error) {
      toast(errorText(error));
    }
  };

  return (
    <SoftSurface flat radius={16} onPress={showSwitcher} label={`Workspace ${name}. Switch workspace`} style={styles.workspace}>
      <T variant="title" numberOfLines={1} style={styles.shrink}>{name}</T>
      <Icon name="expand-more" />
    </SoftSurface>
  );
}

export type CardAction = { name: string; label: string; run: () => void };

/** A note in a list: pin mark, title, date, two lines of text, checklist progress, and where it lives. `selected` rings it and shows a check. */
export function NoteCard({
  note,
  onPress,
  onLongPress,
  actions,
  selected,
}: {
  note: Note;
  onPress: () => void;
  onLongPress?: () => void;
  actions?: CardAction[];
  selected?: boolean;
}) {
  const session = useSession();
  const t = useTheme();
  const folder = session.folders.find((f) => f.id === note.folderId);
  const shared = isShared(note);
  const where = [folder?.name, shared ? `Shared by ${note.ownerName} · ${canEdit(note) ? 'Can edit' : 'Can view'}` : null]
    .filter(Boolean)
    .join('  ·  ');
  const preview = previewText(note.content);
  const { done, total } = progress(note.content);
  return (
    <SoftSurface onPress={onPress} onLongPress={onLongPress} actions={actions} ring={selected} selected={selected} style={styles.card}>
      <View style={styles.cardTop}>
        {selected ? <Icon name="check-circle" size={20} color={t.primary} /> : null}
        {note.pinned ? (
          <View accessibilityLabel="Pinned" accessible>
            <Icon name="push-pin" size={16} color={t.pin} />
          </View>
        ) : null}
        <T variant="title" numberOfLines={1} style={styles.flex}>{note.title || 'Untitled'}</T>
        <T variant="small" muted>{formatDate(note.deletedAt ?? note.updatedAt)}</T>
      </View>
      {preview ? <T numberOfLines={2} style={styles.cardBody}>{preview}</T> : null}
      {total > 0 ? (
        <View style={styles.cardProgress} accessible accessibilityLabel={`Checklist, ${done} of ${total} done`}>
          <T variant="small" muted style={styles.tabular}>{done}/{total}</T>
          <Meter value={done / total} />
        </View>
      ) : null}
      {where ? (
        <View style={styles.cardWhere}>
          <Icon name={shared ? 'group' : 'folder-open'} size={16} color={t.muted} />
          <T variant="small" muted numberOfLines={1} style={styles.flex}>{where}</T>
        </View>
      ) : null}
    </SoftSurface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center', marginTop: 8 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 8, gap: 4 },
  headerTitle: { flex: 1, alignItems: 'flex-start', paddingHorizontal: 8 },
  message: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  plate: { width: 88, height: 88, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  messageAction: { marginTop: 24 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, marginHorizontal: 20, marginTop: 8 },
  legal: { gap: 12 },
  legalRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  workspace: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48, paddingHorizontal: 8, maxWidth: '100%' },
  card: { padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardProgress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: 10 },
  tabular: { fontVariant: ['tabular-nums'] },
  cardBody: { marginTop: 4 },
  cardWhere: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
});
