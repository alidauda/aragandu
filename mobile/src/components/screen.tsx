import { useHeaderHeight } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, View } from "react-native";

import { sync, useFarm } from "@/farm/store";
import { color, space } from "@/theme";

/**
 * A page that scrolls, keeps its fields above the keyboard, and reloads when
 * pulled down. `hero` runs edge to edge above the page's padded content;
 * `narrow` is for forms; `bare` is a page with no bar above it (a tab), which
 * keeps clear of the phone's clock itself.
 */
export function Screen({ children, hero, narrow, bare }: { children: ReactNode; hero?: ReactNode; narrow?: boolean; bare?: boolean }) {
  const { syncing } = useFarm();
  // The page sits under the header, so the keyboard's push is measured from below it.
  const headerHeight = useHeaderHeight();
  const top = useSafeAreaInsets().top;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        contentInsetAdjustmentBehavior={hero || bare ? "never" : "automatic"}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void sync()} tintColor={color.brand} colors={[color.brand]} />}>
        {hero}
        {/* On a tablet the page keeps to a readable width: forms narrower than dashboards. */}
        <View style={{ padding: space.lg, paddingTop: bare ? top + space.md : space.lg, paddingBottom: 48, gap: 14, width: "100%", maxWidth: narrow ? 720 : 1180, alignSelf: "center" }}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
