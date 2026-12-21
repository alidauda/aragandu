import { useState } from "react";
import { View } from "react-native";

import { fmtKg } from "@farm/erp/broilers";
import { feedByType, fmtK, millFeed } from "@farm/erp/derive";
import { fishAlive, fishFeedPosition, fishSpeciesOf, latestWater, waterIssues } from "@farm/erp/fish";
import type { ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card, CardTitle, Figure } from "@/components/card";
import { Chips } from "@/components/chips";
import { DayChips } from "@/components/day-chips";
import { Field, FieldRow } from "@/components/field";
import { Grid } from "@/components/grid";
import { Notice } from "@/components/notice";
import { Text } from "@/components/text";
import { dayName, farmDay, num } from "@/farm/day";
import { useFarm } from "@/farm/store";
import { useSend } from "@/hooks/use-send";
import { color, font, radius, space } from "@/theme";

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

  const rows = S.fishBatches.filter((b) => b.st === "active").map((b) => ({ batch: b.batch, pond: b.pond, species: b.species, alive: fishAlive(b, S) }));
  const set = <F extends keyof Line>(batch: string, field: F, v: Line[F]) => setLines({ ...lines, [batch]: { ...blank, ...lines[batch], [field]: v } });
  // The feed types Fish has on hand, fullest first; every type when none is.
  const byType = feedByType(S.products, [...S.broilerFeedDeliveries.filter((d) => d.unit === "fish"), ...millFeed(S.feedSales, S.products, "fish")], S.fishDaily.map((r) => ({ product: r.product, kg: r.feedKg })));
  const inStock = byType.filter((t) => t.id !== null && t.stock > 1e-9).sort((a, b) => b.stock - a.stock);
  const types = inStock.length ? inStock.map((t) => ({ value: t.id as number, label: `${t.name} · ${fmtKg(t.stock, 0)}` })) : S.products.map((p) => ({ value: p.id, label: p.name }));
  const typeOf = (batch: string) => {
    const last = S.fishDaily.find((x) => x.batch === batch && x.product)?.product;
    return lines[batch]?.feedType || (types.some((t) => t.value === last) ? last : types[0]?.value) || 0;
  };
  const totalKg = rows.reduce((a, r) => a + num(lines[r.batch]?.feedKg), 0);
  const totalDied = rows.reduce((a, r) => a + num(lines[r.batch]?.died), 0);

  const save = () => {
    for (const r of rows) {
      const l = lines[r.batch];
      const [kg, died] = [num(l?.feedKg), num(l?.died)];
      if (!Number.isFinite(kg) || kg < 0 || !Number.isFinite(died) || died < 0) return daily.problem(`${r.batch}: enter numbers only.`);
      if (!Number.isInteger(died)) return daily.problem(`${r.batch}: deaths are a whole number.`);
      if (died > r.alive) return daily.problem(`${r.batch} only has ${fmtK(r.alive)} fish.`);
    }
    // With no signal the feed figure may be old, so the website decides when the entry arrives.
    if (online && totalKg > Math.max(0, feed.stockKg) + 1e-9) return daily.problem(`Only ${fmtKg(Math.max(0, feed.stockKg), 1)} of fish feed on hand.`);
    const filled = rows
      .map((r) => ({ batch: r.batch, feedKg: num(lines[r.batch]?.feedKg), feedProduct: num(lines[r.batch]?.feedKg) ? typeOf(r.batch) || undefined : undefined, died: num(lines[r.batch]?.died) }))
      .filter((l) => l.feedKg || l.died);
    if (filled.length === 0) return daily.problem("Fill in at least one figure.");
    const detail = [dayName(day, today), `${filled.length} ${filled.length === 1 ? "stocking" : "stockings"}`, totalKg ? `${fmtKg(totalKg, 1)} feed` : null, totalDied ? `${totalDied} dead` : null]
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
    return (
      <Card>
        <CardTitle>No ponds yet</CardTitle>
        <Text style={{ fontSize: font.body, color: color.body, lineHeight: 22 }}>Add a pond and stock it on the website (Fish → Ponds &amp; stockings), then pull down to reload.</Text>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <DayChips today={today} value={day} onChange={setDay} />
        {day !== today ? <Notice tone="warn">{`Recording for ${dayName(day, today)}, not today.`}</Notice> : null}
        <Figure label="Fish feed on hand" value={`${fmtKg(Math.max(0, feed.stockKg), 1)}${feed.daysCover ? ` · about ${feed.daysCover} days` : ""}`} tone={feed.daysCover && feed.daysCover < 7 ? "warn" : undefined} />
      </Card>

      <Grid>
        {rows.map((r) => {
          const l = lines[r.batch] ?? blank;
          return (
            <Card key={r.batch}>
              <CardTitle sub={`${fishSpeciesOf(r.species).label} · ${fmtK(r.alive)} fish`}>{r.pond ? `${r.batch} · ${r.pond}` : r.batch}</CardTitle>
              <FieldRow>
                <Field label="Feed (kg)" kind="decimal" value={l.feedKg} onChange={(v) => set(r.batch, "feedKg", v)} />
                <Field label="Deaths" value={l.died} onChange={(v) => set(r.batch, "died", v)} />
              </FieldRow>
              {num(l.feedKg) > 0 && types.length > 1 ? <Chips label="Feed type" value={typeOf(r.batch)} onChange={(v) => set(r.batch, "feedType", v)} options={types} /> : null}
            </Card>
          );
        })}
      </Grid>
      {rows.length ? (
        <>
          {daily.message ? <Notice tone={daily.message.tone}>{daily.message.text}</Notice> : null}
          <Button label={`Save ${day === today ? "today's" : `${dayName(day, today)}'s`} feed and deaths`} onPress={save} busy={daily.busy} />
        </>
      ) : null}

      <Text style={{ marginTop: space.lg, fontSize: font.title, fontWeight: "700" }}>Water check</Text>
      <Text style={{ fontSize: font.small, color: color.muted, marginTop: -space.sm }}>Fill in what you measured; leave the rest empty.</Text>
      {check.message ? <Notice tone={check.message.tone}>{check.message.text}</Notice> : null}
      <Grid>
        {S.fishPonds.map((p) => {
          const w = water[p.code] ?? noWater;
          const setW = (k: keyof Water, v: string) => setWater({ ...water, [p.code]: { ...w, [k]: v } });
          const last = latestWater(S.fishWater, p.code);
          const issues = waterIssues({ tempC: w.tempC ? num(w.tempC) : undefined, ph: w.ph ? num(w.ph) : undefined, oxygen: w.oxygen ? num(w.oxygen) : undefined, ammonia: w.ammonia ? num(w.ammonia) : undefined });
          return (
            <Card key={p.code}>
              <CardTitle sub={last ? `Last checked ${dayName(last.date, today)}` : "Not checked yet"}>{p.code}</CardTitle>
              <FieldRow>
                <Field label="Temp (°C)" kind="decimal" value={w.tempC} onChange={(v) => setW("tempC", v)} />
                <Field label="pH" kind="decimal" value={w.ph} onChange={(v) => setW("ph", v)} />
              </FieldRow>
              <FieldRow>
                <Field label="Oxygen (mg/L)" kind="decimal" value={w.oxygen} onChange={(v) => setW("oxygen", v)} />
                <Field label="Ammonia (mg/L)" kind="decimal" value={w.ammonia} onChange={(v) => setW("ammonia", v)} />
              </FieldRow>
              <Field label="Water changed (%)" value={w.changedPct} onChange={(v) => setW("changedPct", v)} />
              {issues.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
                  {issues.map((i) => (
                    <View key={i.text} style={{ backgroundColor: i.tone === "bad" ? color.badSoft : color.warnSoft, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 4 }}>
                      <Text style={{ fontSize: font.small, fontWeight: "600", color: i.tone === "bad" ? color.bad : color.warn }}>{i.text}</Text>
                    </View>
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
