import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Note } from '@/lib/api';
import { openNote, session, useSession } from '@/lib/store';
import { errorText, Header, MessageBody, NoteCard, WorkspaceTitle } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { Icon, Skeleton, SoftButton, SoftChip, SoftFab, SoftField, SoftIconButton } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

const pageSize = 20;
const sorts = [
  { key: 'updated', label: 'Recently updated', field: 'updatedAt', order: 'desc' },
  { key: 'created', label: 'Recently created', field: 'createdAt', order: 'desc' },
  { key: 'title', label: 'Title A to Z', field: 'title', order: 'asc' },
] as const;

export default function NotesScreen() {
  const s = useSession();
  const t = useTheme();
  const { toast, pick } = useOverlay();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<(typeof sorts)[number]>(sorts[0]);
  const [list, setList] = useState<{ key: string | null; notes: Note[]; page: number; hasNext: boolean; error: unknown }>({
    key: null,
    notes: [],
    page: 1,
    hasNext: false,
    error: null,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pulled, setPulled] = useState(false);

  const folderId = s.folderFilter;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchPage = useCallback(
    (n: number) => session.api.getNotes({ page: n, limit: pageSize, search: query, folderId, sortBy: sort.field, sortOrder: sort.order }),
    [query, folderId, sort],
  );

  // Page 1 reloads on a new query, a workspace switch, a note saved anywhere, or a retry.
  const key = [query, folderId, sort.key, s.activeWorkspace?.id, s.notesVersion, retry].join('|');
  const loading = list.key !== key;
  const { notes, hasNext, error } = list;

  useEffect(() => {
    let live = true; // Drops responses that arrive after a newer search, filter or workspace switch.
    fetchPage(1)
      .then(
        (r) => live && setList({ key, notes: r.notes, page: 1, hasNext: r.hasNextPage, error: null }),
        (e) => live && setList((l) => ({ ...l, key, error: e })),
      )
      .finally(() => live && setPulled(false));
    return () => {
      live = false;
    };
  }, [key, fetchPage]);

  // After a forced sign-out and a fresh sign-in, offer back what the editor was holding.
  useEffect(() => {
    if (session.draft()) router.push({ pathname: '/note', params: { draft: '1' } });
  }, []);

  const reload = () => setRetry((n) => n + 1);

  const loadMore = async () => {
    if (!hasNext || loading || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await fetchPage(list.page + 1);
      setList((l) => (l.key === key ? { ...l, notes: [...l.notes, ...r.notes], page: l.page + 1, hasNext: r.hasNextPage } : l));
    } catch (e) {
      setList((l) => ({ ...l, hasNext: false })); // Stop retrying on every scroll; pull to refresh starts over.
      toast(`${errorText(e)} Pull down to refresh.`);
    } finally {
      setLoadingMore(false);
    }
  };

  const pickSort = async () => {
    const key = await pick({
      title: 'Sort notes',
      options: sorts.map((o) => ({ key: o.key, label: o.label, icon: o.key === sort.key ? 'check-circle' : 'radio-button-unchecked', active: o.key === sort.key })),
    });
    const next = sorts.find((o) => o.key === key);
    if (next) setSort(next);
  };

  const filtered = query !== '' || folderId != null;
  let empty;
  if (loading && notes.length === 0) {
    empty = (
      <View accessibilityLabel="Loading notes" style={styles.skeletons}>
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} />)}
      </View>
    );
  } else if (error != null && notes.length === 0) {
    empty = <MessageBody icon="error-outline" title="Couldn't load notes" body={errorText(error)} action={<SoftButton label="Try again" compact onPress={reload} />} />;
  } else {
    empty = (
      <MessageBody
        icon={filtered ? 'search-off' : 'note-add'}
        title={filtered ? 'No matching notes' : 'No notes yet'}
        body={filtered ? 'Try another search or folder.' : 'Tap + to write your first one.'}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title={<WorkspaceTitle />} right={<SoftIconButton flat icon="sort" label="Sort notes" onPress={pickSort} />} />
      <FlatList
        data={loading && notes.length === 0 ? [] : notes}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NoteCard note={item} onPress={() => openNote(item)} />}
        ItemSeparatorComponent={Gap}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={pulled && loading} onRefresh={() => { setPulled(true); reload(); }} colors={[t.primary]} tintColor={t.primary} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.top}>
            <SoftField
              value={search}
              onChangeText={setSearch}
              placeholder="Search notes"
              accessibilityLabel="Search notes"
              maxLength={200}
              returnKeyType="search"
              left={<View style={styles.searchIcon}><Icon name="search" color={t.muted} /></View>}
              right={search ? <SoftIconButton flat icon="close" label="Clear search" onPress={() => setSearch('')} /> : null}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <SoftChip label="All notes" selected={folderId == null} onPress={() => session.setFolderFilter(null)} />
              {s.folders.map((f) => (
                <SoftChip key={f.id} label={f.name} selected={folderId === f.id} onPress={() => session.setFolderFilter(f.id)} />
              ))}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={hasNext ? <ActivityIndicator style={styles.more} color={t.primary} /> : null}
      />
      <SoftFab icon="add" label="New note" onPress={() => openNote(undefined, folderId)} />
    </SafeAreaView>
  );
}

const Gap = () => <View style={styles.gap} />;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The bottom inset keeps the last card clear of the floating button.
  list: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 96 },
  top: { paddingTop: 4, paddingBottom: 12 },
  searchIcon: { paddingLeft: 14 },
  chips: { gap: 8, paddingTop: 8, paddingVertical: 4, paddingHorizontal: 2 },
  skeletons: { gap: 14 },
  gap: { height: 14 },
  more: { padding: 16 },
});
