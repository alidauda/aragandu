import { Link } from "expo-router";
import { Pressable, View } from "react-native";

import { Text } from "@/components/text";
import { mine, useFarm } from "@/farm/store";
import { color } from "@/theme";

/** A small pill saying whether the phone is up to date; it opens the list of entries waiting to send. */
export function SyncPill({ viewOnly }: { viewOnly?: boolean }) {
  const farm = useFarm();
  const waiting = mine(farm).length;
  const watching = viewOnly ?? farm.data?.viewer.grants.farm === "view";
  const [bg, ink, text] = !farm.online
    ? [color.warnSoft, color.warn, "No signal"]
    : waiting
      ? [color.warnSoft, color.warn, `${waiting} waiting`]
      : watching
        ? [color.sunken, color.body, "View only"]
        : [color.goodSoft, color.good, "Online"];
  return (
    <Link href="/outbox" asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={text} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink }} />
        <Text style={{ fontSize: 12, fontWeight: "500", color: ink }}>{text}</Text>
      </Pressable>
    </Link>
  );
}
