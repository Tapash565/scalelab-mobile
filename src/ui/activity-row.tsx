import { StyleSheet, View } from 'react-native';

import type { Activity } from '@/lib/api';

import { formatDate } from './common';
import { Icon, type IconName, SoftSurface, T } from './soft';
import { useTheme } from './theme';

const activityLabel: Record<Activity['action'], { icon: IconName; verb: string }> = {
  NOTE_CREATED: { icon: 'note-add', verb: 'Created' },
  NOTE_UPDATED: { icon: 'edit-note', verb: 'Edited' },
  NOTE_DELETED: { icon: 'delete-outline', verb: 'Moved to trash' },
  NOTE_RESTORED: { icon: 'restore-from-trash', verb: 'Restored' },
  NOTE_SHARED: { icon: 'person-add-alt', verb: 'Shared' },
  NOTE_SHARE_REVOKED: { icon: 'person-remove', verb: 'Stopped sharing' },
};

/** One line of the activity log: what happened to which note, and when. */
export function ActivityRow({ item }: { item: Activity }) {
  const t = useTheme();
  const { icon, verb } = activityLabel[item.action];
  return (
    <View style={styles.row} accessible accessibilityLabel={`${verb} ${item.noteTitle ?? 'a deleted note'}, ${formatDate(item.createdAt)}`}>
      <SoftSurface inset radius={16} style={styles.icon}>
        <Icon name={icon} size={18} color={t.muted} />
      </SoftSurface>
      <View style={styles.fill}>
        <T numberOfLines={1}>
          {verb} <T variant="title">{item.noteTitle ?? 'a deleted note'}</T>
        </T>
      </View>
      <T variant="small" muted>{formatDate(item.createdAt)}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
