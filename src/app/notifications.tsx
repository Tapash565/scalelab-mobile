import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type AppNotification, displayName } from '@/lib/api';
import { openNote, session } from '@/lib/store';
import { errorText, formatDate, Header, MessageBody } from '@/ui/common';
import { useOverlay } from '@/ui/overlay';
import { Icon, LinkButton, SoftButton, SoftIconButton, SoftSurface, T } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

/** Shares and revoked shares, newest first. Tapping one marks it read and opens the note when it is still shared. */
export default function NotificationsScreen() {
  const t = useTheme();
  const { toast } = useOverlay();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let live = true;
    session.api.getNotifications().then(
      ({ data, unreadCount }) => {
        if (!live) return;
        setItems(data);
        setError(null);
        session.setUnread(unreadCount);
      },
      (e) => live && setError(e),
    ).finally(() => live && setRefreshing(false));
    return () => {
      live = false;
    };
  }, [version]);

  const markLocally = (ids: string[] | 'all') => {
    const now = new Date().toISOString();
    setItems((list) => list?.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)) ?? null);
  };

  const open = (n: AppNotification) => {
    if (!n.readAt) {
      markLocally([n.id]);
      session.setUnread(Math.max(0, session.unread - 1));
      session.api.markRead(n.id).catch(() => {});
    }
    if (n.type !== 'NOTE_SHARED') return toast('You no longer have access to that note');
    // The editor reads who owns the note and what this user may do from the copy it is opened with.
    openNote({
      id: n.note.id,
      title: n.note.title,
      content: '',
      folderId: null,
      createdAt: n.createdAt,
      updatedAt: n.createdAt,
      ownerName: displayName(n.actor),
      permission: n.permission ?? 'VIEW',
      pinned: false,
      deletedAt: null,
    });
  };

  const readAll = async () => {
    markLocally('all');
    session.setUnread(0);
    await session.api.markAllRead().catch((e) => toast(errorText(e)));
  };

  const unread = items?.some((n) => !n.readAt) ?? false;
  let empty;
  if (items == null && error == null) empty = <ActivityIndicator style={styles.fill} color={t.primary} accessibilityLabel="Loading notifications" />;
  else if (error != null)
    empty = <MessageBody icon="error-outline" title="Couldn't load notifications" body={errorText(error)} action={<SoftButton label="Try again" compact onPress={reload} />} />;
  else empty = <MessageBody icon="notifications-none" title="You're all caught up" body="When someone shares a note with you, you'll see it here." />;

  return (
    <SafeAreaView style={styles.fill}>
      <Header
        left={<SoftIconButton flat icon="arrow-back" label="Back" onPress={() => router.back()} />}
        title="Notifications"
        right={unread ? <LinkButton label="Mark all read" onPress={readAll} /> : null}
      />
      <FlatList
        showsVerticalScrollIndicator={false}
        data={items ?? []}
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
        ListEmptyComponent={empty}
        renderItem={({ item }) => {
          const who = displayName(item.actor);
          const shared = item.type === 'NOTE_SHARED';
          const text = shared
            ? `${who} shared "${item.note.title || 'Untitled'}" with you`
            : `${who} stopped sharing "${item.note.title || 'Untitled'}"`;
          return (
            <SoftSurface
              flat={!!item.readAt}
              onPress={() => open(item)}
              label={`${item.readAt ? '' : 'Unread. '}${text}`}
              style={styles.row}
            >
              <SoftSurface inset radius={18} style={styles.icon}>
                <Icon name={shared ? 'person-add-alt' : 'person-remove'} size={20} color={shared ? t.success : t.muted} />
              </SoftSurface>
              <View style={styles.fill}>
                <T variant={item.readAt ? 'body' : 'title'}>{text}</T>
                <T variant="small" muted>
                  {formatDate(item.createdAt)}
                  {shared && item.permission ? `  ·  ${item.permission === 'EDIT' ? 'Can edit' : 'Can view'}` : ''}
                </T>
              </View>
              {item.readAt ? null : <View style={[styles.dot, { backgroundColor: t.error }]} />}
            </SoftSurface>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
  gap: { height: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
