import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { DayStats } from '@/lib/api';

import { T } from './soft';
import { useTheme } from './theme';

const height = 88;

const total = (d: DayStats) => d.notesCreated + d.notesUpdated + d.notesDeleted + d.notesShared + d.foldersCreated;
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
const actions = (n: number) => (n === 1 ? '1 action' : `${n} actions`);

/**
 * Actions per day as one series of thin bars on a baseline. Tap a bar to read its day; the readout above
 * shows the period total otherwise. Screen readers get the same as one summary.
 */
export function ActivityChart({ daily }: { daily: DayStats[] }) {
  const t = useTheme();
  const [picked, setPicked] = useState<number | null>(null);
  const values = daily.map(total);
  const max = Math.max(1, ...values);
  const sum = values.reduce((a, b) => a + b, 0);
  const busiest = values.indexOf(Math.max(...values));
  const summary =
    sum === 0
      ? `No activity in the last ${daily.length} days.`
      : `${actions(sum)} in the last ${daily.length} days. Busiest day ${dayLabel(daily[busiest].date)} with ${values[busiest]}.`;

  return (
    <View>
      <T variant="small" muted style={styles.readout} accessibilityLiveRegion="polite">
        {picked == null ? summary : `${dayLabel(daily[picked].date)} · ${actions(values[picked])}`}
      </T>
      <View accessible accessibilityRole="image" accessibilityLabel={summary} style={styles.plot}>
        {values.map((v, i) => {
          const selected = picked === i;
          return (
            // The whole column is the hit target, not just the bar.
            <Pressable
              key={daily[i].date}
              style={styles.column}
              onPress={() => {
                Haptics.selectionAsync();
                setPicked(selected ? null : i);
              }}
            >
              <View
                style={[
                  styles.bar,
                  v === 0
                    ? { height: 2, backgroundColor: t.divider }
                    : { height: Math.max(4, (v / max) * height), backgroundColor: t.primary, opacity: picked == null || selected ? 1 : 0.35 },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.axis, { borderTopColor: t.divider }]}>
        <T variant="small" muted>{daily.length ? dayLabel(daily[0].date) : ''}</T>
        <T variant="small" muted>Today</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { marginBottom: 10, fontVariant: ['tabular-nums'] },
  plot: { height, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  column: { flex: 1, height, justifyContent: 'flex-end' },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
});
