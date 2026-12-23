import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";

import { fmtKg } from "@farm/erp/broilers";
import { addDays, feedByType, fmtK, millFeed } from "@farm/erp/derive";
import { fishFeedPosition, fishSpeciesOf, fishStats, fmtG, latestWater, waterIssues } from "@farm/erp/fish";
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
import { color, family, font, radius, space } from "@/theme";

type Line = { feedType: number; feedKg: string; died: string };
const blank: Line = { feedType: 0, feedKg: "", died: "" };
type Water = { tempC: string; ph: string; oxygen: string; ammonia: string; changedPct: string };
const noWater: Water = { tempC: "", ph: "", oxygen: "", ammonia: "", changedPct: "" };
/** 2.5 → "2.5", 3 → "3": what goes back in a box. */
const show = (n: number) => String(Math.round(n * 10) / 10);

/** A fish in a pond. */
function PondIcon() {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 11, borderCurve: "continuous", borderWidth: 1, borderColor: color.line, backgroundColor: color.card, alignItems: "center", justifyContent: "center" }}>
      <Svg width={26} height={26} viewBox="0 0 32 32" fill="none">
        <Ellipse cx={16} cy={19} rx={13} ry={8} fill="#DCEFEC" stroke={color.brand} strokeWidth={1.6} />
        <Path d="M10.5 18.5c2-2.6 5.2-3 8-1.2l2.6-1.6-.6 3 .6 3-2.6-1.6c-2.8 1.8-6 1.4-8-1.6z" fill={color.brand} />
        <Circle cx={12.4} cy={18.3} r={0.8} fill="#fff" />
        <Path d="M22 9.5c1.6 0 1.6 2 3.2 2M6.5 12c1.4 0 1.4 1.8 2.8 1.8" stroke={color.brand} strokeWidth={1.4} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

/** Where a pond's line stands: filled in, needing care, or still to do. */
function Status({ state }: { state: "done" | "danger" | "todo" }) {
  if (state === "todo") return <View accessibilityLabel="Not filled in" style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: "#c4cdcc" }} />;
  const done = state === "done";
  return (
    <View accessibilityLabel={done ? "Filled in" : "Water needs attention"} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: done ? color.good : color.bad, alignItems: "center", justifyContent: "center" }}>
      {done ? (
        <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
          <Path d="M3 7.3l2.6 2.6L11 4.5" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : (
        <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700", lineHeight: 18 }}>!</Text>
      )}
    </View>
  );
}

/** A figure with big − and + either side, for wet hands; the middle can still be typed in. */
function Stepper({ label, value, onChange, step, decimal }: { label: string; value: string; onChange: (v: string) => void; step: number; decimal?: boolean }) {
  const bump = (by: number) => onChange(show(Math.max(0, num(value) + by)));
  const key = (sign: "−" | "+", by: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sign === "+" ? "More" : "Less"} ${label.toLowerCase()}`}
      onPress={() => bump(by)}
      hitSlop={4}
      style={({ pressed }) => ({ width: 40, height: 44, borderRadius: 11, borderCurve: "continuous", backgroundColor: pressed ? color.brandSoft : color.bg, alignItems: "center", justifyContent: "center" })}>
      <Text style={{ fontSize: 22, fontWeight: "500", color: color.ink, lineHeight: 26 }}>{sign}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, minWidth: 136, gap: space.xs }}>
      <Text style={{ fontSize: font.small, color: color.muted }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2, borderWidth: 1, borderColor: color.line, borderRadius: 14, borderCurve: "continuous", padding: 3, backgroundColor: color.card }}>
        {key("−", -step)}
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          placeholder="0"
          placeholderTextColor="#a9b4b3"
          keyboardType={decimal ? "decimal-pad" : "number-pad"}
          inputMode={decimal ? "decimal" : "numeric"}
          selectTextOnFocus
          style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: value.length > 4 ? 16 : 20, fontFamily: family["600"], color: color.ink, fontVariant: ["tabular-nums"], paddingVertical: 6 }}
        />
        {key("+", step)}
      </View>
    </View>
  );
}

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
    return (
      <Card>
        <CardTitle>No ponds yet</CardTitle>
        <Text style={{ fontSize: font.body, color: color.body, lineHeight: 22 }}>Add a pond and stock it on the website (Fish → Ponds &amp; stockings), then pull down to reload.</Text>
      </Card>
    );
  }

  return (
    <>
      <View style={{ gap: space.sm }}>
        <DayChips today={today} value={day} onChange={setDay} />
        {day !== today ? <Notice tone="warn">{`Recording for ${dayName(day, today)}, not today.`}</Notice> : null}
        <Figure label="Fish feed on hand" value={`${fmtKg(Math.max(0, feed.stockKg), 0)}${feed.daysCover ? ` · about ${feed.daysCover} days` : ""}`} tone={feed.daysCover && feed.daysCover < 7 ? "warn" : undefined} />
      </View>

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
            <Card key={r.batch} style={bad ? { borderWidth: 1.5, borderColor: "#f3b9c4", padding: 0, gap: 0, overflow: "hidden" } : { padding: 0, gap: 0 }}>
              <View style={{ padding: space.lg, gap: space.md }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
                  <PondIcon />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontSize: font.body + 1, fontWeight: "700", color: color.ink }}>
                      {r.pond ?? r.batch} · {fishSpeciesOf(r.species).label}
                    </Text>
                    <Text style={{ fontSize: font.small, color: color.muted }}>
                      {fmtK(r.alive)} fish · {fmtG(r.weightG)} · day {r.days}
                    </Text>
                  </View>
                  <Status state={state} />
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
                  <Stepper label={`Feed (kg)${num(l.feedKg) > 0 && typeName(typeOf(r.batch)) ? ` · ${typeName(typeOf(r.batch))}` : ""}`} decimal step={0.5} value={l.feedKg} onChange={(v) => set(r.batch, "feedKg", v)} />
                  <Stepper label="Found dead" step={1} value={l.died} onChange={(v) => set(r.batch, "died", v)} />
                </View>
                {num(l.feedKg) > 0 && types.length > 1 ? <Chips label="Feed type" value={typeOf(r.batch)} onChange={(v) => set(r.batch, "feedType", v)} options={types} /> : null}
                {saved ? (
                  <Text style={{ fontSize: font.small, color: color.good, fontWeight: "600" }}>
                    {`✓ Saved ${fmtKg(saved.kg, 1)} feed${saved.died ? ` · ${saved.died} dead` : ""} — anything entered now is added`}
                  </Text>
                ) : !filled && before ? (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm }}>
                    <Text style={{ fontSize: font.small, color: color.muted, flexShrink: 1 }}>
                      {`Yesterday ${fmtKg(before.kg, 1)} · ${before.died ? `${before.died} dead` : "no deaths"}`}
                    </Text>
                    <Pressable accessibilityRole="button" onPress={() => copyYesterday(r.batch)} hitSlop={8}>
                      <Text style={{ fontSize: font.small, fontWeight: "700", color: color.brand }}>Same as yesterday</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
              {bad ? (
                <View style={{ backgroundColor: color.badSoft, paddingHorizontal: space.lg, paddingVertical: space.sm + 2 }}>
                  <Text style={{ fontSize: font.small, fontWeight: "600", color: color.bad }}>
                    {w?.oxygen !== undefined && w.oxygen < 3 ? `Oxygen ${w.oxygen} ${day === today ? "this morning" : "that day"} — feed lightly` : bad.text}
                  </Text>
                </View>
              ) : null}
            </Card>
          );
        })}
      </Grid>

      {rows.length ? (
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md }}>
            <Text style={{ fontSize: font.body, color: color.body }}>
              <Text style={{ fontSize: font.figure, fontWeight: "700", color: color.ink }}>{show(totalKg)} kg</Text> feed · {totalDied} dead
            </Text>
            <Text style={{ fontSize: font.small, color: color.muted }}>
              {ready} of {rows.length} {rows.length === 1 ? "pond" : "ponds"}
            </Text>
          </View>
          {daily.message ? <Notice tone={daily.message.tone}>{daily.message.text}</Notice> : null}
          {canCopy.length > 1 ? <Button kind="quiet" label="Same as yesterday for the rest" onPress={() => canCopy.forEach((r) => copyYesterday(r.batch))} /> : null}
          <Button label={day === today ? "Save today's records" : `Save ${dayName(day, today)}'s records`} onPress={save} busy={daily.busy} />
        </Card>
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
