import Constants from "expo-constants";
import { Link } from "expo-router";
import { Pressable, View } from "react-native";

import { canSee, roleLabels } from "@farm/access";
import type { ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Icon } from "@/components/icon";
import { Chevron, Label, List, PageTitle, Pill, Tick } from "@/components/kit";
import { Text } from "@/components/text";
import { confirm } from "@/farm/confirm";
import { ago } from "@/farm/day";
import { mine, signOut, useFarm } from "@/farm/store";
import { color, font, space } from "@/theme";

const PARTS = [
  ["layers", "Layers"],
  ["broilers", "Broilers"],
  ["brooding", "Brooding"],
  ["fish", "Fish"],
  ["ruminants", "Ruminants"],
  ["feed", "Feed mill"],
  ["money", "Money"],
] as const;

function Line({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14 }}>
      <Text style={{ fontSize: font.label }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {tone ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone === "good" ? color.good : color.warn }} /> : null}
        <Text style={{ fontSize: font.label, color: color.body }}>{value}</Text>
      </View>
    </View>
  );
}

/** Who's signed in, what they can see, and how the phone stands with the website. */
export function Me({ S }: { S: ErpData }) {
  const farm = useFarm();
  const entries = mine(farm);
  const g = S.viewer.grants;
  const initials = S.viewer.name
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const roles = roleLabels(g);
  const viewOnly = g.farm === "view";

  const leave = () =>
    entries.length
      ? confirm("Sign out?", `${entries.length} ${entries.length === 1 ? "entry hasn't" : "entries haven't"} been sent yet. They stay on this phone and are sent when you sign in again.`, "Sign out", () => void signOut())
      : void signOut();

  return (
    <>
      <PageTitle title="Me" sub="Your account on this phone" />
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: viewOnly ? color.brand : color.brandSoft, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: viewOnly ? color.sun : color.brand, fontSize: 19, fontWeight: "600" }}>{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 17, fontWeight: "600" }}>{S.viewer.name}</Text>
          <Text selectable style={{ fontSize: font.small, color: color.muted }} numberOfLines={1}>
            {S.viewer.email}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>
            {(roles.length ? roles : ["No role yet"]).map((r) => (
              <Pill key={r} tone="brand">
                {r}
              </Pill>
            ))}
            {viewOnly ? <Pill>View only</Pill> : null}
          </View>
        </View>
      </Card>

      {entries.length ? (
        <Link href="/outbox" asChild>
          <Pressable accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: space.lg, borderRadius: 16, backgroundColor: color.warnSoft }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: color.card, alignItems: "center", justifyContent: "center" }}>
              <Icon name="waiting" size={20} color={color.warn} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: font.body, fontWeight: "600" }}>{`${entries.length} ${entries.length === 1 ? "entry" : "entries"} waiting to send`}</Text>
              <Text style={{ fontSize: font.small, color: color.warn }}>They go as soon as there's signal</Text>
            </View>
            <Chevron tint={color.warn} />
          </Pressable>
        </Link>
      ) : null}

      {viewOnly ? (
        <>
          <Label>What you can see</Label>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {PARTS.filter(([a]) => canSee(g, a)).map(([a, label]) => (
                <View key={a} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: color.sunken }}>
                  <Tick size={12} tint={color.good} />
                  <Text style={{ fontSize: font.small }}>{label}</Text>
                </View>
              ))}
            </View>
            <Text style={{ fontSize: 12, color: color.muted }}>Set by the farm's admins on the website, under Team.</Text>
          </Card>
        </>
      ) : null}

      <Label>This phone</Label>
      <List>
        <Line label="Connection" value={farm.online ? "Online" : "No signal"} tone={farm.online ? "good" : "warn"} />
        <Line label="Figures updated" value={farm.loadedAt ? ago(farm.loadedAt) : "—"} />
        <Line label="App version" value={Constants.expoConfig?.version ?? "1.0.0"} />
      </List>

      <Button kind="danger" label="Sign out" onPress={leave} />
    </>
  );
}
