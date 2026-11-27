import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { session, useSession } from '@/lib/store';
import { errorText, Header, MessageBody, WorkspaceTitle } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { Icon, SoftFab, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

export default function FoldersScreen() {
  const s = useSession();
  const t = useTheme();
  const { prompt, toast } = useOverlay();
  const [refreshing, setRefreshing] = useState(false);

  const create = async () => {
    const name = await prompt({ title: 'New folder', label: 'Name', action: 'Create' });
    if (name) await session.createFolder(name).catch((e) => toast(errorText(e)));
  };

  const refresh = async () => {
    setRefreshing(true);
    await session.refreshFolders().catch((e) => toast(errorText(e)));
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title={<WorkspaceTitle />} />
      <FlatList
        data={s.folders}
        keyExtractor={(f) => f.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[t.primary]} tintColor={t.primary} />}
        ListEmptyComponent={<MessageBody icon="folder-open" title="No folders yet" body="Create a folder to group related notes." />}
        renderItem={({ item }) => (
          <SoftSurface
            style={styles.row}
            onPress={() => {
              session.setFolderFilter(item.id);
              router.navigate('/');
            }}
          >
            <Icon name="folder-open" />
            <T variant="title" style={styles.fill}>{item.name}</T>
            <T variant="small" muted>{item.noteCount === 1 ? '1 note' : `${item.noteCount} notes`}</T>
            <Icon name="chevron-right" color={t.muted} />
          </SoftSurface>
        )}
      />
      <SoftFab icon="create-new-folder" label="New folder" onPress={create} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
  gap: { height: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
});
