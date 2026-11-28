import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Activity } from '@/lib/api';
import { session } from '@/lib/store';
import { ActivityRow } from '@/ui/activity-row';
import { errorText, Header, MessageBody } from '@/ui/common';
import { SoftButton, SoftIconButton } from '@/ui/soft';
import { useTheme } from '@/ui/theme';

export default function ActivityScreen() {
  const t = useTheme();
  const [items, setItems] = useState<Activity[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    session.api.getActivity(100).then(
      (data) => live && (setItems(data), setError(null)),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [version]);

  let empty;
  if (items == null && error == null) empty = <ActivityIndicator style={styles.fill} color={t.primary} accessibilityLabel="Loading activity" />;
  else if (error != null)
    empty = <MessageBody icon="error-outline" title="Couldn't load activity" body={errorText(error)} action={<SoftButton label="Try again" compact onPress={() => setVersion((v) => v + 1)} />} />;
  else empty = <MessageBody icon="history" title="No activity yet" body="Create, edit and share notes, and they'll show up here." />;

  return (
    <SafeAreaView style={styles.fill}>
      <Header left={<SoftIconButton flat icon="arrow-back" label="Back" onPress={() => router.back()} />} title="Activity" />
      <FlatList
        showsVerticalScrollIndicator={false}
        data={items ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={empty}
        renderItem={({ item }) => <ActivityRow item={item} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 24 },
});
