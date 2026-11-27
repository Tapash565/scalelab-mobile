import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Note } from '@/lib/api';
import { session, useSession } from '@/lib/store';
import { errorText, Header, MessageBody, NoteCard } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { LinkButton, SoftButton, SoftIconButton, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

// ponytail: one page of 100. Add paging like the Notes tab if trash ever holds more.
const limit = 100;

/** Trashed notes of the active workspace. Restore or delete one, or empty the lot. */
export default function TrashScreen() {
  const s = useSession();
  const t = useTheme();
  const { toast, pick, confirm } = useOverlay();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let live = true;
    session.api.getNotes({ trashed: true, limit, sortBy: 'updatedAt', sortOrder: 'desc' }).then(
      (r) => {
        if (!live) return;
        setNotes(r.notes);
        setError(null);
      },
      (e) => live && setError(e),
    ).finally(() => live && setRefreshing(false));
    return () => {
      live = false;
    };
  }, [version, s.activeWorkspace?.id]);

  const drop = (id: string) => setNotes((list) => list?.filter((n) => n.id !== id) ?? null);

  const act = async (note: Note) => {
    const choice = await pick({
      title: note.title || 'Untitled',
      options: [
        { key: 'restore', label: 'Restore', icon: 'restore-from-trash' },
        { key: 'delete', label: 'Delete forever', icon: 'delete-forever' },
      ],
    });
    try {
      if (choice === 'restore') {
        await session.api.restoreNote(note.id);
        drop(note.id);
        session.noteChanged();
        toast('Note restored');
      } else if (choice === 'delete') {
        const ok = await confirm({
          title: 'Delete forever?',
          message: `"${note.title || 'Untitled'}" will be gone for good, for you and everyone it was shared with.`,
          action: 'Delete forever',
          destructive: true,
        });
        if (!ok) return;
        await session.api.deleteForever(note.id);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        drop(note.id);
      }
    } catch (e) {
      toast(errorText(e));
    }
  };

  const emptyTrash = async () => {
    const ok = await confirm({
      title: 'Empty trash?',
      message: 'Every note in the trash will be deleted forever. This cannot be undone.',
      action: 'Empty trash',
      destructive: true,
    });
    if (!ok) return;
    try {
      const count = await session.api.emptyTrash();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNotes([]);
      toast(count === 1 ? '1 note deleted' : `${count} notes deleted`);
    } catch (e) {
      toast(errorText(e));
    }
  };

  let empty;
  if (notes == null && error == null) empty = <ActivityIndicator style={styles.fill} color={t.primary} accessibilityLabel="Loading trash" />;
  else if (error != null)
    empty = <MessageBody icon="error-outline" title="Couldn't load the trash" body={errorText(error)} action={<SoftButton label="Try again" compact onPress={reload} />} />;
  else empty = <MessageBody icon="delete-outline" title="Trash is empty" body="Notes you delete stay here for 30 days, then they're gone for good." />;

  return (
    <SafeAreaView style={styles.fill}>
      <Header
        left={<SoftIconButton flat icon="arrow-back" label="Back" onPress={() => router.back()} />}
        title="Trash"
        right={notes?.length ? <LinkButton label="Empty" color={t.error} onPress={emptyTrash} /> : null}
      />
      <FlatList
        data={notes ?? []}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              reload();
            }}
            colors={[t.primary]}
            tintColor={t.primary}
          />
        }
        ListHeaderComponent={notes?.length ? <T muted style={styles.hint}>Tap a note to restore it. Notes are deleted for good after 30 days.</T> : null}
        ListEmptyComponent={empty}
        renderItem={({ item }) => <NoteCard note={item} onPress={() => act(item)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
  gap: { height: 14 },
  hint: { marginBottom: 12, marginHorizontal: 4 },
});
