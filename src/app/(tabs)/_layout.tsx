import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName, SoftSurface, T } from '@/ui/soft';
import { fonts, useTheme } from '@/ui/theme';

const tabs: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Notes', icon: 'description' },
  folders: { label: 'Folders', icon: 'folder' },
  shared: { label: 'Shared', icon: 'group' },
  profile: { label: 'Profile', icon: 'person' },
};

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      tabBar={(props) => <SoftNavBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.background } }}
    >
      {Object.keys(tabs).map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}

/** Bottom navigation docked to the screen edge: a flat bar with a hairline and a soft top shadow. The current tab is pressed in. */
function SoftNavBar({ state, navigation }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { backgroundColor: t.surface, borderTopColor: t.border, boxShadow: t.navShadow, paddingBottom: insets.bottom + 6 }]}
    >
      {state.routes.map((route, i) => {
        const tab = tabs[route.name];
        const focused = state.index === i;
        const color = focused ? t.text : t.muted;
        return (
          <View key={route.key} style={styles.item}>
            <SoftSurface
              flat
              inset={focused}
              selected={focused}
              role="tab"
              label={tab.label}
              radius={16}
              style={styles.tab}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (focused || event.defaultPrevented) return;
                Haptics.selectionAsync();
                navigation.navigate(route.name);
              }}
            >
              <Icon name={tab.icon} color={color} />
              {/* Four labels do not fit side by side at the 2x system font size, so cap the scaling. */}
              <T variant="small" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color, fontFamily: focused ? fonts.semibold : fonts.regular }}>
                {tab.label}
              </T>
            </SoftSurface>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, paddingHorizontal: 6 },
  item: { flex: 1 },
  tab: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
});
