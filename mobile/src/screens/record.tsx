import type { ErpData } from "@farm/erp/types";

import { Card } from "@/components/card";
import { Label, List, PageTitle, Pill, Row } from "@/components/kit";
import { Sticker, type StickerName } from "@/components/sticker";
import { Text } from "@/components/text";
import { tasksFor } from "@/farm/tasks";
import { color } from "@/theme";

const STICKER: Record<string, StickerName> = { layers: "egg", sort: "crate", sale: "tag", receipt: "receipt", broilers: "chick", brooding: "brooding", fish: "fish" };

/** Everything this person can record: the daily records first, marked done or still to do, then eggs and money. */
export function Record({ S }: { S: ErpData }) {
  const tasks = tasksFor(S);
  if (tasks.length === 0) {
    return (
      <>
        <PageTitle title="Record" />
        <Card>
          <Text style={{ color: color.body, lineHeight: 22 }}>Nothing to record in the app with your access. An admin can change what you do on the website (Team).</Text>
        </Card>
      </>
    );
  }
  const daily = tasks.filter((t) => t.doneToday !== undefined);
  const other = tasks.filter((t) => t.doneToday === undefined);
  const done = daily.filter((t) => t.doneToday).length;
  return (
    <>
      <PageTitle
        title="Record"
        sub={
          daily.length ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: color.body }}>
              <Text style={{ fontSize: 14, fontWeight: "600" }}>{`${done} of ${daily.length}`}</Text>
              {" daily records in for today"}
            </Text>
          ) : undefined
        }
      />
      {daily.length ? (
        <>
          <Label>Every day</Label>
          <List>
            {daily.map((t) => (
              <Row key={t.key} title={t.short} sub={t.sub} href={t.href} lead={<Sticker name={STICKER[t.key] ?? "egg"} size={44} />} trail={t.doneToday ? <Pill tone="good" tick>Done</Pill> : <Pill tone="warn">Not yet</Pill>} />
            ))}
          </List>
        </>
      ) : null}
      {other.length ? (
        <>
          <Label>Eggs and money</Label>
          <List>
            {other.map((t) => (
              <Row key={t.key} title={t.title} sub={t.sub} href={t.href} lead={<Sticker name={STICKER[t.key] ?? "egg"} size={40} />} />
            ))}
          </List>
        </>
      ) : null}
    </>
  );
}
