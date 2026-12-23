import { useState } from "react";
import { Pressable, View } from "react-native";

import { fmtKg } from "@farm/erp/broilers";
import { addDays, feedByType, fmtK, millFeed } from "@farm/erp/derive";
import { fishFeedPosition, fishSpeciesOf, fishStats, fmtG, latestWater, waterIssues } from "@farm/erp/fish";
import type { ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chips } from "@/components/chips";
import { Grid } from "@/components/grid";
import { Across, Heading, Note, NumberBox, PageTitle, Pill, show, Stepper, Totals } from "@/components/kit";
import { Notice } from "@/components/notice";
import { Text } from "@/components/text";
import { dayName, farmDay, num } from "@/farm/day";
import { useFarm } from "@/farm/store";
import { useSend } from "@/hooks/use-send";
import { B, DayHead, LineHead, Quiet } from "@/screens/layers-daily";
import { color, font, space } from "@/theme";

type Line = { feedType: number; feedKg: string; died: string };
const blank: Line = { feedType: 0, feedKg: "", died: "" };
type Water = { tempC: string; ph: string; oxygen: string; ammonia: string; changedPct: string };
const noWater: Water = { tempC: "", ph: "", oxygen: "", ammonia: "", changedPct: "" };

/** Fish's day: feed and deaths for each stocking (saved together), and a water check for each pond. */
export function FishDaily({ S }: { S: ErpData }) {
  const { online } = useFarm();
  const today = farmDay();
  const [day, setDay] = useState(today);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [water, setWater] = useState<Record<string, Water>>({});
  const daily = useSend();
  const check = useSend();
  const feed = fishFeedPosition(S, S.today);

  const stats = fishStats(S, day);
  const rows = S.fishBatches
    .filter((b) => b.st === "active")
    .map((b) => {
      const s = stats.find((x) => x.batch === b.batch);
      return { batch: b.batch, pond: b.pond, species: b.species, alive: s?.alive ?? b.fish, weightG: s?.weightG ?? b.startWeightG, days: s?.ageDays ?? 0 };
    })
    .sort((a, b) => (a.pond ?? "~").localeCompare(b.pond ?? "~") || a.batch.localeCompare(b.batch));
  const set = <F extends keyof Line>(batch: string, field: F, v: Line[F]) => setLines((all) => ({ ...all, [batch]: { ...blank, ...all[batch], [field]: v } }));
  // The feed types Fish has on hand, fullest first; every type when none is.
  const byType = feedByType(S.products, [...S.broilerFeedDeliveries.filter((d) => d.unit === "fish"), ...millFeed(S.feedSales, S.products, "fish")], S.fishDaily.map((r) => ({ product: r.product, kg: r.feedKg })));
  const inStock = byType.filter((t) => t.id !== null && t.stock > 1e-9).sort((a, b) => b.stock - a.stock);
  const types = inStock.length ? inStock.map((t) => ({ value: t.id as number, label: `${t.name} · ${fmtKg(t.stock, 0)}` })) : S.products.map((p) => ({ value: p.id, label: p.name }));
  const typeOf = (batch: string) => {
    const last = S.fishDaily.find((x) => x.batch === batch && x.product)?.product;
    return lines[batch]?.feedType || (types.some((t) => t.value === last) ? last : types[0]?.value) || 0;
  };
  const typeName = (id: number) => S.products.find((p) => p.id === id)?.name.replace(/^Fish feed\s*/i, "");

  // The day before, to go by; and what's already saved for the day.
  const sumOn = (batch: string, date: string) => {
    const on = S.fishDaily.filter((r) => r.batch === batch && r.date === date);
    return on.length ? { kg: on.reduce((a, r) => a + r.feedKg, 0), died: on.reduce((a, r) => a + r.died, 0), product: on.find((r) => r.product)?.product } : null;
  };
  const filledIn = (batch: string) => num(lines[batch]?.feedKg) > 0 || !!lines[batch]?.died?.trim();
  const copyYesterday = (batch: string) => {
    const y = sumOn(batch, addDays(day, -1));
    if (y) setLines((all) => ({ ...all, [batch]: { ...blank, ...all[batch], feedKg: show(y.kg), feedType: y.product ?? all[batch]?.feedType ?? 0 } }));
  };
  // Each pond's water on the day being entered.
  const waterOn = (pond: string) => S.fishWater.filter((w) => w.pond === pond && w.date === day).sort((a, b) => b.id - a.id)[0];

  const totalKg = rows.reduce((a, r) => a + num(lines[r.batch]?.feedKg), 0);
  const totalDied = rows.reduce((a, r) => a + num(lines[r.batch]?.died), 0);
  const ready = rows.filter((r) => filledIn(r.batch) || sumOn(r.batch, day)).length;
  const canCopy = rows.filter((r) => !filledIn(r.batch) && !sumOn(r.batch, day) && sumOn(r.batch, addDays(day, -1)));

  const save = () => {
    for (const r of rows) {
      const l = lines[r.batch];
      const [kg, died] = [num(l?.feedKg), num(l?.died)];
      if (!Number.isFinite(kg) || kg < 0 || !Number.isFinite(died) || died < 0) return daily.problem(`${r.pond ?? r.batch}: enter numbers only.`);
      if (!Number.isInteger(died)) return daily.problem(`${r.pond ?? r.batch}: found dead is a whole number.`);
      if (died > r.alive) return daily.problem(`${r.batch} only has ${fmtK(r.alive)} fish.`);
    }
    // With no signal the feed figure may be old, so the website decides when the entry arrives.
    if (online && totalKg > Math.max(0, feed.stockKg) + 1e-9) return daily.problem(`Only ${fmtKg(Math.max(0, feed.stockKg), 1)} of fish feed on hand.`);
    const filled = rows
      .map((r) => ({ batch: r.batch, feedKg: num(lines[r.batch]?.feedKg), feedProduct: num(lines[r.batch]?.feedKg) ? typeOf(r.batch) || undefined : undefined, died: num(lines[r.batch]?.died) }))
      .filter((l) => l.feedKg || l.died);
    if (filled.length === 0) return daily.problem("Fill in at least one pond.");
    const detail = [dayName(day, today), `${filled.length} ${filled.length === 1 ? "pond" : "ponds"}`, totalKg ? `${fmtKg(totalKg, 1)} feed` : null, totalDied ? `${totalDied} dead` : null]
      .filter(Boolean)
      .join(" · ");
    void daily.send("addFishDaily", { rows: filled, date: day }, { title: "Fish daily records", detail }, () => setLines({}));
  };

  const saveWater = (pond: string) => {
    const w = water[pond] ?? noWater;
    const read = (v: string) => (v.trim() === "" ? undefined : num(v));
    const values = { tempC: read(w.tempC), ph: read(w.ph), oxygen: read(w.oxygen), ammonia: read(w.ammonia) };
    if (Object.values(values).some((x) => x !== undefined && !(x >= 0))) return check.problem(`${pond}: readings are numbers, 0 or more.`);
    if (values.ph !== undefined && values.ph > 14) return check.problem(`${pond}: pH runs from 0 to 14.`);
    const changedPct = num(w.changedPct);
    if (!Number.isInteger(changedPct) || changedPct < 0 || changedPct > 100) return check.problem(`${pond}: water changed is a whole per cent, 0 to 100.`);
    if (Object.values(values).every((x) => x === undefined) && !changedPct) return check.problem(`${pond}: enter at least one reading.`);
    const issues = waterIssues(values);
    const detail = [dayName(day, today), pond, ...Object.entries(values).filter(([, v]) => v !== undefined).map(([k, v]) => `${k === "tempC" ? "temp" : k} ${v}`)].join(" · ");
    void check.send("addFishWater", { pond, ...values, changedPct, notes: "", date: day }, { title: "Water check", detail: issues.length ? `${detail} · ${issues[0].text}` : detail }, () =>
      setWater({ ...water, [pond]: noWater })
    );
  };

  if (rows.length === 0 && S.fishPonds.length === 0) {
    return <PageTitle eyebrow="Fish · daily entry" title="No ponds yet" sub="Add a pond and stock it on the website (Fish → Ponds & stockings), then pull down to reload." />;
  }

  return (
    <>
      <DayHead
        eyebrow="Fish · daily entry"
        today={today}
        day={day}
        onChange={setDay}
        sub={<Quiet tone={feed.daysCover && feed.daysCover < 7 ? "warn" : undefined}>{`${fmtKg(Math.max(0, feed.stockKg), 0)} of fish feed on hand${feed.daysCover ? ` · about ${feed.daysCover} days` : ""}`}</Quiet>}
      />

      <Grid>
        {rows.map((r) => {
          const l = lines[r.batch] ?? blank;
          const w = r.pond ? waterOn(r.pond) : undefined;
          const bad = w ? waterIssues(w).find((i) => i.tone === "bad") : undefined;
          const saved = sumOn(r.batch, day);
          const before = sumOn(r.batch, addDays(day, -1));
          const filled = filledIn(r.batch);
          const state = bad && !filled ? "danger" : filled || saved ? "done" : "todo";
          return (
            <Card key={r.batch} style={bad ? { borderColor: color.badLine } : undefined}>
              <LineHead sticker="pond" title={r.pond ?? r.batch} aside={fishSpeciesOf(r.species).label} sub={`${fmtK(r.alive)} fish · ${fmtG(r.weightG)} · day ${r.days}`} state={state} />
              <Across gap={space.md}>
                <Stepper label={`Feed (kg)${num(l.feedKg) > 0 && typeName(typeOf(r.batch)) ? ` · ${typeName(typeOf(r.batch))}` : ""}`} decimal step={0.5} value={l.feedKg} onChange={(v) => set(r.batch, "feedKg", v)} />
                <Stepper label="Found dead" step={1} value={l.died} onChange={(v) => set(r.batch, "died", v)} minWidth={120} />
              </Across>
              {num(l.feedKg) > 0 && types.length > 1 ? <Chips label="Feed type" value={typeOf(r.batch)} onChange={(v) => set(r.batch, "feedType", v)} options={types} /> : null}
              {bad ? <Note tone="bad">{w?.oxygen !== undefined && w.oxygen < 3 ? `Oxygen ${w.oxygen} ${day === today ? "this morning" : "that day"} — feed lightly` : bad.text}</Note> : null}
              {saved ? (
                <Text style={{ fontSize: font.small, lineHeight: 18, color: color.good }}>{`Saved ${fmtKg(saved.kg, 1)} feed${saved.died ? ` · ${saved.died} dead` : ""}. Anything entered now is added.`}</Text>
              ) : !filled && before ? (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
                  <Text style={{ fontSize: font.small, color: color.muted, flexShrink: 1 }}>{`Yesterday ${fmtKg(before.kg, 1)} · ${before.died ? `${before.died} dead` : "no deaths"}`}</Text>
                  <Pressable accessibilityRole="button" onPress={() => copyYesterday(r.batch)} hitSlop={8}>
                    <Text style={{ fontSize: font.small, fontWeight: "600", color: color.brand }}>Same as yesterday</Text>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          );
        })}
      </Grid>

      {rows.length ? (
        <>
          <Totals
            left={
              <Text style={{ fontSize: font.small, lineHeight: 18, color: color.body }}>
                <B>{`${show(totalKg)} kg`}</B>
                {" feed · "}
                <B>{totalDied}</B>
                {" dead"}
              </Text>
            }
            right={`${ready} of ${rows.length} ${rows.length === 1 ? "pond" : "ponds"}`}
          />
          {daily.message ? <Notice tone={daily.message.tone}>{daily.message.text}</Notice> : null}
          {canCopy.length > 1 ? <Button kind="quiet" label="Same as yesterday for the rest" onPress={() => canCopy.forEach((r) => copyYesterday(r.batch))} /> : null}
          <Button label={day === today ? "Save today's records" : `Save ${dayName(day, today)}'s records`} onPress={save} busy={daily.busy} />
        </>
      ) : null}

      <View style={{ marginTop: space.lg, gap: 4 }}>
        <Heading>Water check</Heading>
        <Text style={{ fontSize: font.small, color: color.muted, paddingHorizontal: space.xs }}>Fill in what you measured; leave the rest empty.</Text>
      </View>
      {check.message ? <Notice tone={check.message.tone}>{check.message.text}</Notice> : null}
      <Grid>
        {S.fishPonds.map((p) => {
          const w = water[p.code] ?? noWater;
          const setW = (k: keyof Water, v: string) => setWater({ ...water, [p.code]: { ...w, [k]: v } });
          const last = latestWater(S.fishWater, p.code);
          const issues = waterIssues({ tempC: w.tempC ? num(w.tempC) : undefined, ph: w.ph ? num(w.ph) : undefined, oxygen: w.oxygen ? num(w.oxygen) : undefined, ammonia: w.ammonia ? num(w.ammonia) : undefined });
          return (
            <Card key={p.code}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink }}>{p.code}</Text>
                  <Text style={{ fontSize: font.small, color: color.muted }}>{last ? `Last checked ${dayName(last.date, today)}` : "Not checked yet"}</Text>
                </View>
              </View>
              <Across>
                <NumberBox label="Temp (°C)" decimal value={w.tempC} onChange={(v) => setW("tempC", v)} placeholder="—" />
                <NumberBox label="pH" decimal value={w.ph} onChange={(v) => setW("ph", v)} placeholder="—" />
              </Across>
              <Across>
                <NumberBox label="Oxygen (mg/L)" decimal value={w.oxygen} onChange={(v) => setW("oxygen", v)} placeholder="—" />
                <NumberBox label="Ammonia (mg/L)" decimal value={w.ammonia} onChange={(v) => setW("ammonia", v)} placeholder="—" />
              </Across>
              <NumberBox label="Water changed (%)" value={w.changedPct} onChange={(v) => setW("changedPct", v)} />
              {issues.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
                  {issues.map((i) => (
                    <Pill key={i.text} tone={i.tone}>
                      {i.text}
                    </Pill>
                  ))}
                </View>
              ) : null}
              <Button kind="quiet" label={`Save ${p.code} check`} onPress={() => saveWater(p.code)} busy={check.busy} />
            </Card>
          );
        })}
      </Grid>
    </>
  );
}
