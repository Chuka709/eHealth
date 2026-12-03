import { fontSize, space } from "@labtrack/shared";
import { Tabs } from "expo-router";
import { type ColorValue, StyleSheet, View } from "react-native";
import { useTranslations } from "use-intl";

import { Text } from "@/components/app-text";
import { Icon, type IconName } from "@/components/icon";
import { EmergencyButton } from "@/features/emergency/emergency-button";
import { NotificationsButton } from "@/features/notices/notifications-button";
import { usePalette } from "@/theme/use-palette";

/**
 * The main tabs: Нүүр · Хандлага · Эм · Профайл · Тохиргоо. Each tab names itself in its header; the tab bar
 * reads its labels (the glyphs are decoration, hidden from screen readers).
 */
function HeaderTitle({ children, color }: { children: string; color: string }) {
  return (
    <Text
      accessibilityRole="header"
      numberOfLines={1}
      maxFontSizeMultiplier={1.3}
      style={{ color, fontSize: fontSize.bodyLarge, fontWeight: "600" }}
    >
      {children}
    </Text>
  );
}

const TAB_COUNT = 5;

/**
 * A tab's label, scaled to at most 1.3x like the header title: at 200% text the labels were cut
 * («Хандл…», «Профа…» - UX audit). Screen readers hear what the navigator would say for a plain
 * label ("<label>, tab, n of 5").
 */
function tabLabel(label: string, index: number) {
  return {
    tabBarLabel: ({ color }: { color: ColorValue }) => (
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        // a long label («Хандлага», «Тохиргоо») was still cut at 1.3x on a narrow phone (real
        // phone 2026.12.02): it shrinks to fit rather than end in "…"
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={[styles.tabLabel, { color }]}
      >
        {label}
      </Text>
    ),
    tabBarAccessibilityLabel: `${label}, tab, ${index} of ${TAB_COUNT}`,
  };
}

function TabIcon({ name, color }: { name: IconName; color: ColorValue }) {
  const p = usePalette();
  // the navigator passes the tint as a string; anything else falls back to the muted tint
  return <Icon name={name} color={typeof color === "string" ? color : p.textMuted} size={26} />;
}

export default function TabsLayout() {
  const t = useTranslations("app");
  const p = usePalette();
  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        // the app's palette (AA contrast), not the navigator's default blue/grey
        tabBarActiveTintColor: p.primary,
        tabBarInactiveTintColor: p.textMuted,
        tabBarStyle: { backgroundColor: p.surface, borderTopColor: p.border },
        sceneStyle: { backgroundColor: p.background },
        headerStyle: { backgroundColor: p.surface },
        headerTintColor: p.text,
        // one line, scaled to at most 1.3x: at 200% text the title crowded the header buttons
        headerTitle: ({ children }) => <HeaderTitle color={p.text}>{children}</HeaderTitle>,
        // the emergency card one tap away from every tab, not only Home (UX audit #1, H17)
        headerRight: () => <EmergencyButton />,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t("name"),
          ...tabLabel(t("tabs.home"), 1),
          // one tap from the app's first screen (docs/08, H17)
          headerRight: () => (
            <View style={styles.headerButtons}>
              <NotificationsButton />
              <EmergencyButton />
            </View>
          ),
          tabBarIcon: ({ color }) => <TabIcon name="home-variant-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="trends"
        options={{
          title: t("trends.title"),
          ...tabLabel(t("tabs.trends"), 2),
          tabBarIcon: ({ color }) => <TabIcon name="chart-line" color={color} />,
        }}
      />
      <Tabs.Screen
        name="meds"
        options={{
          title: t("meds.title"),
          ...tabLabel(t("tabs.meds"), 3),
          tabBarIcon: ({ color }) => <TabIcon name="pill" color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("health.title"),
          ...tabLabel(t("tabs.profile"), 4),
          tabBarIcon: ({ color }) => <TabIcon name="heart-pulse" color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("settings.title"),
          ...tabLabel(t("tabs.settings"), 5),
          tabBarIcon: ({ color }) => <TabIcon name="cog-outline" color={color} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  headerButtons: { flexDirection: "row", alignItems: "center", gap: space.md },
  // the navigator's own label size (10-12 pt), so a label never crowds its icon
  tabLabel: { fontSize: fontSize.caption, fontWeight: "500" },
});
