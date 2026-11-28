import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs';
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

/** Bottom navigation: a raised soft bar floating above the screen edge, like the cards. The current tab is a pressed-in pill. */
function SoftNavBar({ state, navigation }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[styles.dock, { backgroundColor: t.background, paddingBottom: insets.bottom + 10 }]}>
      <SoftSurface radius={37} style={styles.bar}>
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
                radius={26}
                style={styles.tab}
                onPress={() => {
                  const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (focused || event.defaultPrevented) return;
                  navigation.navigate(route.name);
                }}
              >
                <Icon name={tab.icon} size={20} color={color} />
                {/* Four labels do not fit side by side at the 2x system font size, so cap the scaling. */}
                <T variant="small" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color, fontFamily: focused ? fonts.semibold : fonts.medium }}>
                  {tab.label}
                </T>
              </SoftSurface>
            </View>
          );
        })}
      </SoftSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { paddingHorizontal: 16, paddingTop: 8 },
  // Tabs keep a fixed width, so the pressed-in pill hugs its label. Edge tabs sit 11 (padding + border) from the bar on every side,
  // which keeps the end pills concentric with the bar: tab radius 26 = bar radius 37 - 11.
  bar: { flexDirection: 'row', justifyContent: 'space-between', padding: 10 },
  item: { width: 76 },
  tab: { minHeight: 52, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
});
