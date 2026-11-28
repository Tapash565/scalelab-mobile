import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { session, useSession } from '@/lib/store';
import { errorText, Header, MessageBody, WorkspaceTitle } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { Icon, SoftFab, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

export default function FoldersScreen() {
  const s = useSession();
  const t = useTheme();
  const { prompt, toast, pick, confirm } = useOverlay();
  const [refreshing, setRefreshing] = useState(false);

  const create = async () => {
    const name = await prompt({ title: 'New folder', label: 'Name', action: 'Create' });
    if (name) await session.createFolder(name).catch((e) => toast(errorText(e)));
  };

  const manage = async (folder: (typeof s.folders)[number]) => {
    const choice = await pick({
      title: folder.name,
      options: [
        { key: 'rename', label: 'Rename', icon: 'drive-file-rename-outline' },
        { key: 'delete', label: 'Delete folder', icon: 'folder-delete' },
      ],
    });
    try {
      if (choice === 'rename') {
        const name = await prompt({ title: 'Rename folder', label: 'Name', initial: folder.name, action: 'Rename' });
        if (name && name !== folder.name) await session.renameFolder(folder.id, name);
      } else if (choice === 'delete') {
        const count = folder.noteCount === 1 ? '1 note' : `${folder.noteCount} notes`;
        const ok = await confirm({
          title: 'Delete folder?',
          message: folder.noteCount ? `"${folder.name}" goes away. Its ${count} stay, without a folder.` : `"${folder.name}" goes away.`,
          action: 'Delete',
          destructive: true,
        });
        if (ok) await session.deleteFolder(folder.id);
      }
    } catch (e) {
      toast(errorText(e));
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await session.refreshFolders().catch((e) => toast(errorText(e)));
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title={<WorkspaceTitle />} right={<SoftIconButton flat icon="delete-outline" label="Trash" onPress={() => router.push('/trash')} />} />
      <FlatList
        showsVerticalScrollIndicator={false}
        data={s.folders}
        keyExtractor={(f) => f.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[t.primary]} tintColor={t.primary} />}
        ListEmptyComponent={<MessageBody icon="folder-open" title="No folders yet" body="Create a folder to group related notes." />}
        renderItem={({ item }) => (
          <SoftSurface
            style={styles.row}
            label={`${item.name}, ${item.noteCount === 1 ? '1 note' : `${item.noteCount} notes`}`}
            onPress={() => {
              session.setFolderFilter(item.id);
              router.navigate('/');
            }}
            onLongPress={() => manage(item)}
            actions={[{ name: 'manage', label: 'Rename or delete', run: () => manage(item) }]}
          >
            <SoftSurface inset radius={16} style={styles.folderIcon}>
              <Icon name="folder-open" size={20} color={t.muted} />
            </SoftSurface>
            <View style={styles.fill}>
              <T variant="title" numberOfLines={1}>{item.name}</T>
              <T variant="small" muted>{item.noteCount === 1 ? '1 note' : `${item.noteCount} notes`}</T>
            </View>
            <SoftIconButton flat icon="more-vert" label={`Rename or delete ${item.name}`} onPress={() => manage(item)} />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 14, paddingRight: 4, paddingVertical: 10 },
  folderIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
