import { useState } from "react";
import { View } from "react-native";

import { avgKg, broilerFeedPosition, broilersAlive, fmtKg, UNIT } from "@farm/erp/broilers";
import { ageOn, feedByType, fmtBags, fmtK, millFeed } from "@farm/erp/derive";
import type { BirdUnit, ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chips } from "@/components/chips";
import { Grid } from "@/components/grid";
import { Across, Group, NumberBox, PageTitle, Stepper, Totals } from "@/components/kit";
import { Notice } from "@/components/notice";
import { Text } from "@/components/text";
import { dayName, farmDay, num } from "@/farm/day";
import { feedChoices } from "@/farm/feed";
import { useFarm } from "@/farm/store";
import { unitView } from "@/farm/unit";
import { useSend } from "@/hooks/use-send";
import { B, DayHead, LineHead, Quiet } from "@/screens/layers-daily";
import { color, font, space } from "@/theme";

type Line = { feedType: number; feedBags: string; litres: string; died: string; culled: string; weighBirds: string; weighKg: string };
const blank: Line = { feedType: 0, feedBags: "", litres: "", died: "", culled: "", weighBirds: "", weighKg: "" };

/** Broilers' or Brooding's whole day: one card per batch, saved together. */
export function BirdsDaily({ S: all, unit }: { S: ErpData; unit: BirdUnit }) {
  const { online } = useFarm();
  const S = unitView(all, unit);
  const today = farmDay();
  const [day, setDay] = useState(today);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const { busy, message, send, problem } = useSend();
  const bagKg = S.feedBagKg;
  const feed = broilerFeedPosition(S, S.today, unit);
  const name = UNIT[unit].label;

  const rows = S.broilerBatches.filter((b) => b.st === "active").map((b) => ({ b, batch: b.batch, house: b.house, alive: broilersAlive(b, S) }));
  const set = <F extends keyof Line>(batch: string, field: F, v: Line[F]) => setLines({ ...lines, [batch]: { ...blank, ...lines[batch], [field]: v } });
  const types = feedChoices(
    S.products,
    feedByType(S.products, [...S.broilerFeedDeliveries, ...millFeed(S.feedSales, S.products, unit)], S.broilerDaily.map((r) => ({ product: r.product, kg: r.feedKg }))),
    bagKg
  );
  // Each line's feed type: what the batch last ate if there's still some, else the type there's most of — until changed.
  const typeOf = (batch: string) => {
    const last = S.broilerDaily.find((x) => x.batch === batch && x.product)?.product;
    return lines[batch]?.feedType || (types.some((t) => t.value === last) ? last : types[0]?.value) || 0;
  };
  // The batch's last weighing before the day being entered.
  const lastWeighed = (batch: string, before?: boolean) => S.broilerWeighings.filter((w) => w.batch === batch && (before ? w.date < day : w.date <= day)).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
  const savedOn = (batch: string) => S.broilerDaily.some((r) => r.batch === batch && r.date === day);
  const filledIn = (l?: Line) => !!l && [l.feedBags, l.litres, l.died, l.culled, l.weighBirds, l.weighKg].some((v) => num(v) > 0);
  const totalKg = rows.reduce((a, r) => a + num(lines[r.batch]?.feedBags) * bagKg, 0);
  const totalLost = rows.reduce((a, r) => a + num(lines[r.batch]?.died) + num(lines[r.batch]?.culled), 0);
  const ready = rows.filter((r) => filledIn(lines[r.batch]) || savedOn(r.batch)).length;

  const save = () => {
    for (const r of rows) {
      const l = lines[r.batch];
      const all = [l?.died, l?.culled, l?.weighBirds, l?.feedBags, l?.litres, l?.weighKg].map(num);
      if (all.some((n) => !Number.isFinite(n) || n < 0)) return problem(`${r.batch}: enter numbers only.`);
      if (all.slice(0, 3).some((n) => !Number.isInteger(n))) return problem(`${r.batch}: mortality, culls and birds weighed are whole numbers.`);
      if (num(l?.died) + num(l?.culled) > r.alive) return problem(`${r.batch} only has ${fmtK(r.alive)} birds.`);
      if (!num(l?.weighBirds) !== !num(l?.weighKg)) return problem(`${r.batch}: enter both the birds weighed and their weight.`);
    }
    // With no signal the feed figure may be old, so the website decides when the entry arrives.
    if (online && totalKg > Math.max(0, feed.stockKg) + 1e-9) return problem(`Only ${fmtBags(Math.max(0, feed.stockKg), bagKg)} of feed on hand.`);
    const filled = rows
      .map((r) => {
        const l = lines[r.batch];
        return {
          batch: r.batch,
          feedKg: num(l?.feedBags) * bagKg,
          feedProduct: num(l?.feedBags) ? typeOf(r.batch) || undefined : undefined,
          litres: num(l?.litres),
          died: num(l?.died),
          culled: num(l?.culled),
          weighBirds: num(l?.weighBirds),
          weighKg: num(l?.weighKg),
        };
      })
      .filter((l) => l.feedKg || l.litres || l.died || l.culled || l.weighBirds);
    if (filled.length === 0) return problem("Fill in at least one figure.");
    const detail = [
      dayName(day, today),
      `${filled.length} ${filled.length === 1 ? "batch" : "batches"}`,
      totalKg ? `${fmtBags(totalKg, bagKg)} feed` : null,
      totalLost ? `${totalLost} ${totalLost === 1 ? "bird" : "birds"} lost` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    void send("addBroilerDaily", { rows: filled, date: day }, { title: `${name} daily records`, detail }, () => setLines({}));
  };

  const eyebrow = `${name} · daily entry`;
  if (rows.length === 0) return <PageTitle eyebrow={eyebrow} title="No batches growing" sub={`Add a batch on the website (${name} → Batches), then pull down to reload.`} />;

  return (
    <>
      <DayHead
        eyebrow={eyebrow}
        today={today}
        day={day}
        onChange={setDay}
        sub={<Quiet tone={feed.daysCover && feed.daysCover < 7 ? "warn" : undefined}>{`${fmtBags(Math.max(0, feed.stockKg), bagKg)} of feed on hand${feed.daysCover ? ` · about ${feed.daysCover} days` : ""}`}</Quiet>}
      />

      <Grid>
        {rows.flatMap((r) => {
          const l = lines[r.batch] ?? blank;
          const age = ageOn(r.b, day);
          const last = lastWeighed(r.batch);
          const lastAge = last ? ageOn(r.b, last.date) : null;
          const sub = [`${fmtK(r.alive)} birds`, age !== null ? `day ${age}` : null, last ? fmtKg(avgKg(last)) : null].filter(Boolean).join(" · ");
          // What the birds weighed now come to, against the last weighing.
          const each = num(l.weighBirds) > 0 && num(l.weighKg) > 0 ? num(l.weighKg) / num(l.weighBirds) : null;
          const prior = lastWeighed(r.batch, true);
          const priorAge = prior ? ageOn(r.b, prior.date) : null;
          const change = each !== null && prior ? each - avgKg(prior) : null;
          return [
            <Card key={r.batch} style={{ gap: space.lg }}>
              <LineHead sticker={unit === "brooding" ? "brooding" : "chick"} title={r.batch} aside={r.house ? `House ${r.house}` : undefined} sub={sub} state={filledIn(l) || savedOn(r.batch) ? "done" : "todo"} />
              <Group title="Feed and water">
                <Across>
                  <Stepper label="Feed (bags)" decimal step={0.5} value={l.feedBags} onChange={(v) => set(r.batch, "feedBags", v)} />
                  <NumberBox label="Water (litres)" decimal value={l.litres} onChange={(v) => set(r.batch, "litres", v)} />
                </Across>
                {num(l.feedBags) > 0 && types.length > 1 ? <Chips label="Feed type" value={typeOf(r.batch)} onChange={(v) => set(r.batch, "feedType", v)} options={types} /> : null}
              </Group>
              <Group title="Birds lost">
                <Across>
                  <Stepper label="Found dead" value={l.died} onChange={(v) => set(r.batch, "died", v)} minWidth={120} />
                  <Stepper label="Culled" value={l.culled} onChange={(v) => set(r.batch, "culled", v)} minWidth={120} />
                </Across>
              </Group>
              {savedOn(r.batch) ? <Text style={{ fontSize: font.small, lineHeight: 18, color: color.good }}>Already saved for this day. Anything entered now is added.</Text> : null}
            </Card>,
            <Card key={`${r.batch}-weigh`}>
              <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" }}>
                <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink }}>{rows.length > 1 ? `Weighed some of ${r.batch}?` : "Weighed some birds?"}</Text>
                <Text style={{ fontSize: 12, color: color.muted }}>{`Optional${lastAge !== null ? ` · last on day ${lastAge}` : ""}`}</Text>
              </View>
              <Across>
                <NumberBox label="Birds weighed" value={l.weighBirds} onChange={(v) => set(r.batch, "weighBirds", v)} />
                <NumberBox label="Their weight (kg)" decimal value={l.weighKg} onChange={(v) => set(r.batch, "weighKg", v)} />
              </Across>
              {each !== null ? (
                <Text style={{ fontSize: font.small, lineHeight: 18, color: change !== null && change < 0 ? color.warn : color.good }}>
                  {`That's ${fmtKg(each)} a bird${change !== null && priorAge !== null ? `, ${change < 0 ? "down" : "up"} ${fmtKg(Math.abs(change))} since day ${priorAge}` : ""}.`}
                </Text>
              ) : null}
            </Card>,
          ];
        })}
      </Grid>

      <Totals
        left={
          <Text style={{ fontSize: font.small, lineHeight: 18, color: color.body }}>
            <B>{fmtBags(totalKg, bagKg)}</B>
            {" feed · "}
            <B>{fmtK(totalLost)}</B>
            {" dead"}
          </Text>
        }
        right={`${ready} of ${rows.length} ${rows.length === 1 ? "batch" : "batches"}`}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button label={`Save ${day === today ? "today's" : `${dayName(day, today)}'s`} records`} onPress={save} busy={busy} />
    </>
  );
}
