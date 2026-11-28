import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, RefreshControl, ScrollView, StyleSheet, type TextInput, View } from 'react-native';
import { Pressable as GesturePressable } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isShared, type Note } from '@/lib/api';
import { openNote, session, useSession } from '@/lib/store';
import { errorText, Header, MessageBody, NoteCard, WorkspaceTitle } from '@/ui/common';
import { useNoteActions } from '@/ui/note-actions';
import { useOverlay } from '@/ui/overlay';
import { Icon, type IconName, Skeleton, SoftButton, SoftChip, SoftFab, SoftField, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

const pageSize = 20;
const sorts = [
  { key: 'updated', label: 'Recently updated', field: 'updatedAt', order: 'desc' },
  { key: 'created', label: 'Recently created', field: 'createdAt', order: 'desc' },
  { key: 'title', label: 'Title A to Z', field: 'title', order: 'asc' },
] as const;

// Cards slide into place when one is pinned, trashed or added. Reanimated skips it under Reduce motion.
const reflow = LinearTransition.duration(220);

/** Pinned notes first, keeping the server's order within each group (the API sorts the same way). */
const pinnedFirst = (notes: Note[]) => [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned));

export default function NotesScreen() {
  const s = useSession();
  const t = useTheme();
  const { toast, pick } = useOverlay();
  const actions = useNoteActions();
  const params = useLocalSearchParams<{ focus?: string }>();
  const searchField = useRef<TextInput>(null);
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
  /** Ids picked by long-press. Ids that leave the list (a reload, a filter) drop out of `picked` by themselves. */
  const [selected, setSelected] = useState<string[]>([]);

  const folderId = s.folderFilter;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  // The "Search notes" home-screen shortcut lands here with ?focus=search.
  useEffect(() => {
    if (params.focus !== 'search') return;
    const timer = setTimeout(() => searchField.current?.focus(), 300);
    router.setParams({ focus: undefined });
    return () => clearTimeout(timer);
  }, [params.focus]);

  // The bell's count: on focus and whenever the app comes back to the foreground.
  useFocusEffect(
    useCallback(() => {
      session.refreshUnread();
      const sub = AppState.addEventListener('change', (state) => state === 'active' && session.refreshUnread());
      return () => sub.remove();
    }, []),
  );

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

  const togglePin = async (note: Note) => {
    const updated = await actions.togglePin(note);
    if (updated) setList((l) => ({ ...l, notes: pinnedFirst(l.notes.map((n) => (n.id === updated.id ? { ...n, pinned: updated.pinned } : n))) }));
  };

  const drop = (ids: string[]) => setList((l) => ({ ...l, notes: l.notes.filter((n) => !ids.includes(n.id)) }));

  const trash = async (note: Note) => {
    if (await actions.trash(note)) drop([note.id]);
  };

  const picked = notes.filter((n) => selected.includes(n.id));
  const selecting = picked.length > 0;
  const toggleSelected = (id: string) => setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const endSelection = () => setSelected([]);

  // Back leaves selection before it leaves the screen.
  useFocusEffect(
    useCallback(() => {
      if (!selecting) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setSelected([]);
        return true;
      });
      return () => sub.remove();
    }, [selecting]),
  );

  const moveSelected = async () => {
    if (await actions.move(picked)) endSelection();
  };

  const removeSelectedFromFolder = async () => {
    const trashed = await actions.removeFromFolder(picked);
    if (!trashed) return;
    drop(trashed);
    endSelection();
  };

  const trashSelected = async () => {
    drop(await actions.trashMany(picked));
    endSelection();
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
        body={filtered ? 'Try another search or folder.' : 'Tap + to write your first one. Swipe a note to pin it or trash it, or long-press to select several.'}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      {selecting ? (
        <Header
          left={<SoftIconButton flat icon="close" label="Cancel selection" onPress={endSelection} />}
          title={<T variant="titleLarge" accessibilityLiveRegion="polite">{picked.length} selected</T>}
          right={
            <View style={styles.headerActions}>
              {s.folders.length ? <SoftIconButton flat icon="drive-file-move" label="Move to folder" onPress={moveSelected} /> : null}
              {picked.some((n) => n.folderId) ? <SoftIconButton flat icon="folder-off" label="Remove from folder" onPress={removeSelectedFromFolder} /> : null}
              <SoftIconButton flat icon="delete-outline" label="Move to trash" onPress={trashSelected} />
            </View>
          }
        />
      ) : (
        <Header
          title={<WorkspaceTitle />}
          right={
            <View style={styles.headerActions}>
              <SoftIconButton flat icon="notifications-none" label="Notifications" badge={s.unread} onPress={() => router.push('/notifications')} />
              <SoftIconButton flat icon="sort" label="Sort notes" onPress={pickSort} />
            </View>
          }
        />
      )}
      <Animated.FlatList
        showsVerticalScrollIndicator={false}
        data={loading && notes.length === 0 ? [] : notes}
        keyExtractor={(n) => n.id}
        // Cards redraw when the selection changes, not only when the notes do.
        extraData={selected}
        itemLayoutAnimation={reflow}
        renderItem={({ item }) =>
          // Notes shared with you can't be filed or trashed by you, so they can't be selected.
          isShared(item) ? (
            <NoteCard note={item} onPress={() => !selecting && openNote(item)} />
          ) : (
            <SwipeRow note={item} enabled={!selecting} onPin={() => togglePin(item)} onTrash={() => trash(item)}>
              <NoteCard
                note={item}
                selected={selected.includes(item.id)}
                onPress={() => (selecting ? toggleSelected(item.id) : openNote(item))}
                onLongPress={() => toggleSelected(item.id)}
                actions={[
                  { name: 'select', label: selected.includes(item.id) ? 'Deselect' : 'Select', run: () => toggleSelected(item.id) },
                  { name: 'pin', label: item.pinned ? 'Unpin' : 'Pin to top', run: () => togglePin(item) },
                  { name: 'trash', label: 'Move to trash', run: () => trash(item) },
                ]}
              />
            </SwipeRow>
          )
        }
        ItemSeparatorComponent={Gap}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={pulled && loading} onRefresh={() => { setPulled(true); reload(); }} colors={[t.primary]} tintColor={t.primary} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.top}>
            <SoftField
              ref={searchField}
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
      {selecting ? null : <SoftFab icon="add" label="New note" onPress={() => openNote(undefined, folderId)} />}
    </SafeAreaView>
  );
}

/** Swipe right to reveal Pin, left to reveal Trash; tap the revealed button to do it. */
function SwipeRow({
  note,
  enabled,
  onPin,
  onTrash,
  children,
}: {
  note: Note;
  enabled: boolean;
  onPin: () => void;
  onTrash: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const action = (icon: IconName, label: string, color: string, run: () => void, side: 'left' | 'right') =>
    function Panel(_p: unknown, _x: unknown, methods: SwipeableMethods) {
      return (
        <View style={[styles.swipePanel, side === 'left' ? styles.swipeLeft : styles.swipeRight]}>
          {/* Gesture-handler's Pressable: React Native's own never receives taps inside a Swipeable's panel. */}
          <GesturePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            style={styles.fill}
            onPress={() => {
              methods.close();
              run();
            }}
          >
            {({ pressed }) => (
              <SoftSurface inset radius={24} style={[styles.swipeButton, { opacity: pressed ? 0.7 : 1 }]}>
                <Icon name={icon} color={color} />
                <T variant="small" style={{ color }}>{label}</T>
              </SoftSurface>
            )}
          </GesturePressable>
        </View>
      );
    };
  return (
    <ReanimatedSwipeable
      enabled={enabled}
      friction={1.6}
      leftThreshold={48}
      rightThreshold={48}
      overshootLeft={false}
      overshootRight={false}
      containerStyle={styles.swipe}
      renderLeftActions={action('push-pin', note.pinned ? 'Unpin' : 'Pin', t.pin, onPin, 'left')}
      renderRightActions={action('delete-outline', 'Trash', t.error, onTrash, 'right')}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

const Gap = () => <View style={styles.gap} />;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The bottom inset keeps the last card clear of the floating button.
  list: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 96 },
  top: { paddingTop: 4, paddingBottom: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  searchIcon: { paddingLeft: 14 },
  chips: { gap: 8, paddingTop: 8, paddingVertical: 4, paddingHorizontal: 2 },
  skeletons: { gap: 14 },
  gap: { height: 14 },
  more: { padding: 16 },
  // The swipeable clips to its box by default, which squares off the card's shadow at the rounded corners.
  swipe: { overflow: 'visible' },
  swipePanel: { width: 96, justifyContent: 'center' },
  swipeLeft: { paddingRight: 12 },
  swipeRight: { paddingLeft: 12 },
  swipeButton: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
