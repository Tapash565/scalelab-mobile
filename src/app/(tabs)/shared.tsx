import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isShared, type Note } from '@/lib/api';
import { openNote, session } from '@/lib/store';
import { errorText, Header, MessageBody, NoteCard } from '@/ui/common';
import { SoftButton } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

// ponytail: GET /notes has no "shared only" filter, so this pages through up to 1000 notes and filters
// on the phone (the web does one page of 100). Add a `shared=true` query to the API if lists grow past that.
const maxPages = 10;

/** Notes other people shared with the current user. Reloads each time the tab gains focus. */
export default function SharedScreen() {
  const t = useTheme();
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const shared: Note[] = [];
      for (let page = 1; page <= maxPages; page++) {
        const result = await session.api.getNotes({ page, limit: 100 });
        shared.push(...result.notes.filter(isShared));
        if (!result.hasNextPage) break;
      }
      setNotes(shared);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  let empty;
  if (loading) empty = <ActivityIndicator style={styles.fill} color={t.primary} accessibilityLabel="Loading shared notes" />;
  else if (error != null)
    empty = <MessageBody icon="error-outline" title="Couldn't load shared notes" body={errorText(error)} action={<SoftButton label="Try again" compact onPress={load} />} />;
  else
    empty = (
      <MessageBody
        icon="group"
        title="Nothing shared with you yet"
        body="When someone shares a note with you, it shows up here. All they need is your email."
      />
    );

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title="Shared with me" />
      <FlatList
        showsVerticalScrollIndicator={false}
        data={notes}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[t.primary]} tintColor={t.primary} />}
        ListEmptyComponent={empty}
        renderItem={({ item }) => <NoteCard note={item} onPress={() => openNote(item)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  gap: { height: 14 },
});
