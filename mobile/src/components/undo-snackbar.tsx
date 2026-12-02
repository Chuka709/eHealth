import { fontSize, minTouchTarget, radius, space } from "@labtrack/shared";
import { useSegments } from "expo-router";
import { useEffect } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";

import { Text } from "@/components/app-text";
import { dismissUndo, undo, useUndoState } from "@/lib/undo";
import { usePalette } from "@/theme/use-palette";

const TOUCH = Platform.OS === "ios" ? minTouchTarget.ios : minTouchTarget.android;

/** Clears the tab bar on a tab, so the snackbar never covers one (UX audit #13). */
const TAB_BAR = 64;

/**
 * «Устгагдлаа · Буцаах» over every screen (UX audit #13): shown while a delete waits, and
 * «Устгаж чадсангүй» when the server refused it and the row came back. Spoken when it appears.
 */
export function UndoSnackbar() {
  const t = useTranslations("app.undo");
  const p = usePalette();
  const { bottom } = useSafeAreaInsets();
  const state = useUndoState();
  // stack screens have no tab bar: the snackbar sits just above the bottom edge (ui review M3)
  const onTab = (useSegments() as string[]).includes("(tabs)");
  const message =
    state.kind === "pending"
      ? t("deleted")
      : state.kind === "failed"
        ? t(state.offline ? "failedOffline" : "failed")
        : null;

  // spoken once (an announcement, not also a live region: Android read it twice - ui review M4)
  useEffect(() => {
    if (message)
      AccessibilityInfo.announceForAccessibility(
        state.kind === "pending" ? `${message} ${t("undoHint")}` : message,
      );
  }, [message, state.kind, t]);

  if (!message) return null;
  const action = state.kind === "pending" ? t("undo") : t("dismiss");
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: bottom + (onTab ? TAB_BAR : 0) + space.sm }]}
    >
      <View style={[styles.bar, { backgroundColor: p.text }]} testID="undo-snackbar">
        <Text style={[styles.message, { color: p.background }]}>{message}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={state.kind === "pending" ? t("undoHint") : undefined}
          onPress={state.kind === "pending" ? undo : dismissUndo}
          hitSlop={space.sm}
          style={styles.action}
        >
          <Text style={[styles.actionText, { color: p.background }]}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: space.lg, right: space.lg },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderRadius: radius.md,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    paddingVertical: space.xs,
  },
  // no fixed height: wraps at 200% text
  message: { flex: 1, fontSize: fontSize.body },
  action: {
    minHeight: TOUCH,
    minWidth: TOUCH,
    justifyContent: "center",
    paddingHorizontal: space.md,
  },
  actionText: { fontSize: fontSize.body, fontWeight: "700", textDecorationLine: "underline" },
});
