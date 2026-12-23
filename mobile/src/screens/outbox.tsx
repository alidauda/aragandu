import { View } from "react-native";

import { Button } from "@/components/button";
import { Label, List, PageTitle, Row } from "@/components/kit";
import { Screen } from "@/components/screen";
import { Sticker, type StickerName } from "@/components/sticker";
import { Text } from "@/components/text";
import { confirm } from "@/farm/confirm";
import { ago } from "@/farm/day";
import { discard, mine, resend, sync, useFarm, type Entry } from "@/farm/store";
import { color, font, panel, space } from "@/theme";

/** Each kind of entry's sticker. */
const STICKER: Record<Entry["name"], StickerName> = {
  addDailyRecords: "egg",
  addBroilerDaily: "chick",
  addEggMove: "crate",
  addInvoice: "tag",
  addFishDaily: "fish",
  addFishWater: "pond",
};

/** "09:41": when it was entered, if today; otherwise how long ago. */
function when(at: number) {
  const d = new Date(at);
  if (d.toDateString() !== new Date().toDateString()) return ago(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The entries made on this phone that haven't reached the website. */
export function Outbox() {
  const S = useFarm();
  const entries = mine(S);
  const waiting = entries.filter((e) => e.state === "waiting");
  const refused = entries.filter((e) => e.state === "refused");
  const unsure = entries.filter((e) => e.state === "unsure");

  if (entries.length === 0) {
    return (
      <Screen narrow>
        <PageTitle title="Nothing waiting" sub="Every entry made on this phone has reached the website." />
      </Screen>
    );
  }

  const stuck = (e: Entry) => (
    <View key={e.key} style={{ ...panel, borderColor: color.badLine, padding: space.lg, gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink }}>{e.title}</Text>
        <Text style={{ fontSize: font.small, lineHeight: 18, color: color.muted }}>{`${e.detail} · entered ${ago(e.at)}`}</Text>
        {e.error ? (
          <Text selectable style={{ fontSize: font.small, lineHeight: 18, color: color.bad, marginTop: 2 }}>
            {e.error}
          </Text>
        ) : e.state === "unsure" ? (
          <Text style={{ fontSize: font.small, lineHeight: 18, color: color.bad, marginTop: 2 }}>Not confirmed. Check the website before removing it.</Text>
        ) : null}
      </View>
      {e.state === "refused" ? (
        <View style={{ flexDirection: "row", gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Button kind="quiet" label="Try again" onPress={() => resend(e.key)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button kind="danger" label="Remove" onPress={() => discard(e.key)} />
          </View>
        </View>
      ) : (
        <Button kind="danger" label="I've checked — remove" onPress={() => discard(e.key)} />
      )}
    </View>
  );

  return (
    <Screen narrow>
      <PageTitle
        title="Waiting to send"
        sub={
          waiting.length
            ? S.online
              ? "Saved on this phone. They're being sent, oldest first."
              : "Saved on this phone. They go to the website as soon as there's signal."
            : "These reached the website but weren't saved."
        }
      />
      {waiting.length ? (
        <>
          <List>
            {waiting.map((e) => (
              <Row
                key={e.key}
                lead={<Sticker name={STICKER[e.name] ?? "tag"} size={34} />}
                title={e.title}
                sub={e.detail}
                trail={<Text style={{ fontSize: 12, color: color.muted, fontVariant: ["tabular-nums"] }}>{when(e.at)}</Text>}
                onPress={() => confirm("Remove this entry?", "It hasn't been sent. Removing it means it is never saved.", "Remove", () => discard(e.key))}
              />
            ))}
          </List>
          <Text style={{ fontSize: 12, color: color.muted, paddingHorizontal: space.xs }}>Tap an entry to remove it without sending.</Text>
        </>
      ) : null}
      {refused.length ? (
        <>
          <Label>Sent, but the website said no</Label>
          {refused.map(stuck)}
        </>
      ) : null}
      {unsure.length ? (
        <>
          <Label>Sent, but no answer came</Label>
          {unsure.map(stuck)}
        </>
      ) : null}
      {waiting.length ? <Button label="Send now" onPress={() => void sync()} busy={S.syncing} /> : null}
    </Screen>
  );
}
