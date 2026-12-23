import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { canSee } from "@farm/access";
import { broilerFeedPosition, broilerStats, fmtKg } from "@farm/erp/broilers";
import { eggStock, fmtBags, fmtK, latestProduction, layersFeedPosition } from "@farm/erp/derive";
import { fishFeedPosition, fishSpeciesOf, fishStats, fmtG, latestWater, waterIssues } from "@farm/erp/fish";
import type { ErpData } from "@farm/erp/types";

import { Card } from "@/components/card";
import { Bar, Label, List, PageTitle, Pill, Row } from "@/components/kit";
import { Sticker } from "@/components/sticker";
import { Text } from "@/components/text";
import { DIVISIONS, farmMonth, fmtMoney, monthName, type DivisionKey } from "@/farm/money";
import { lastDays, layersSeries } from "@/farm/series";
import { unitView } from "@/farm/unit";
import { color, font, panel, space } from "@/theme";

/** A line of the last fortnight, filled underneath, with a dot on today. */
function Fortnight({ values }: { values: number[] }) {
  const W = 320;
  const H = 90;
  const hi = Math.max(1, ...values);
  const lo = 0;
  const span = hi - lo || 1;
  const pts = values.map((v, i) => [4 + (i * (W - 8)) / Math.max(1, values.length - 1), H - 10 - ((Math.max(v, lo) - lo) / span) * (H - 30)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [lx, ly] = pts[pts.length - 1] ?? [0, 0];
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Path d={`M0 0.5H${W}M0 ${H / 2}H${W}M0 ${H - 0.5}H${W}`} stroke={color.grid} strokeWidth={1} />
      <Path d={`${line} V${H} H4Z`} fill={color.brand} opacity={0.08} />
      <Path d={line} fill="none" stroke={color.brand} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={lx} cy={ly} r={4} fill={color.brand} stroke="#ffffff" strokeWidth={2} />
    </Svg>
  );
}

function Pair({ items }: { items: { label: string; value: string; sub?: string; tone?: "accent" | "bad" | "warn" }[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {items.map((t) => (
        <View key={t.label} style={{ ...panel, flex: 1, minWidth: 150, padding: 14, gap: 8 }}>
          <Text style={{ fontSize: font.small, color: color.body }}>{t.label}</Text>
          <Text style={{ fontSize: 20, lineHeight: 24, fontWeight: "600", letterSpacing: -0.3, color: t.tone === "accent" ? color.brand : t.tone === "bad" ? color.bad : color.ink }}>{t.value}</Text>
          {t.sub ? <Text style={{ fontSize: 12, color: t.tone === "warn" ? color.warn : color.muted }}>{t.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** The division's money this month, when the viewer sees the books. */
function profitTile(S: ErpData, key: DivisionKey) {
  const m = farmMonth(S, S.today.slice(0, 7));
  const d = m?.divisions.find((x) => x.key === key);
  if (!m || !d) return null;
  return { label: `${d.net < 0 ? "Loss" : "Profit"} in ${monthName(m.month)}`, value: fmtMoney(d.net), sub: `${fmtMoney(d.sales)} in · ${fmtMoney(d.costs)} out`, tone: d.net < 0 ? ("bad" as const) : ("accent" as const) };
}

function Layers({ S }: { S: ErpData }) {
  const days = layersSeries(S, lastDays(S.today, 14));
  const per = S.eggsPerCrate;
  const today = days[days.length - 1];
  const latest = latestProduction(S.batches, S.prodLog, S.today);
  const flocks = S.batches.filter((b) => b.st === "active");
  const feed = layersFeedPosition(S.layersFeedDeliveries, S.feedSales, S.products, S.feedUse, S.today);
  const money = profitTile(S, "layers");
  return (
    <>
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: font.small, color: color.body }}>Eggs today</Text>
            <Text style={{ fontSize: 26, lineHeight: 30, fontWeight: "600", letterSpacing: -0.5 }}>
              {fmtK(Math.floor(today.eggs / per))}
              <Text style={{ fontSize: font.label, color: color.muted }}> crates</Text>
            </Text>
          </View>
          <View style={{ gap: 4, alignItems: "flex-end" }}>
            <Text style={{ fontSize: font.small, color: color.body }}>Laying</Text>
            <Text style={{ fontSize: 26, lineHeight: 30, fontWeight: "600", letterSpacing: -0.5 }}>{latest?.pct != null ? `${latest.pct.toFixed(0)}%` : "—"}</Text>
          </View>
        </View>
        <Fortnight values={days.map((d) => d.eggs / per)} />
        <Text style={{ fontSize: 11, color: color.muted, textAlign: "center" }}>Crates a day, the last 14 days</Text>
      </Card>
      <Label>Flocks today</Label>
      <List>
        {flocks.map((b) => {
          const alive = b.birds - b.mortality;
          const eggs = S.prodLog.filter((p) => p.batch === b.batch && p.date === S.today).reduce((a, p) => a + p.eggs, 0);
          const pct = alive > 0 && eggs > 0 ? (100 * eggs) / alive : null;
          const weak = pct !== null && pct < 75;
          return (
            <View key={b.batch} style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13 }}>
              <View style={{ width: 70 }}>
                <Text style={{ fontSize: font.label, fontWeight: "600" }} numberOfLines={1}>{b.batch}</Text>
                <Text style={{ fontSize: 11, color: color.muted }} numberOfLines={1}>{b.house}</Text>
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={{ fontSize: 12, color: weak ? color.warn : color.muted }}>{`${fmtK(alive)} hens · ${eggs ? `${fmtK(Math.floor(eggs / per))} crates` : "not in yet"}`}</Text>
                <Bar pct={pct ?? 0} tint={weak ? color.warn : color.brand} height={5} />
              </View>
              <Text style={{ width: 44, textAlign: "right", fontSize: font.label, fontWeight: "600", color: weak ? color.warn : color.ink }}>{pct !== null ? `${pct.toFixed(0)}%` : "—"}</Text>
            </View>
          );
        })}
      </List>
      <Pair
        items={[
          ...(money ? [money] : []),
          { label: "Eggs in store", value: `${fmtK(eggStock(S.eggMoves, S.invoices))} crates`, sub: feed.daysCover ? `Feed lasts ${feed.daysCover} days · ${fmtBags(Math.max(0, feed.stockKg), S.feedBagKg)}` : undefined, tone: feed.daysCover && feed.daysCover < 7 ? ("warn" as const) : undefined },
        ]}
      />
    </>
  );
}

function Birds({ S, unit }: { S: ErpData; unit: "broilers" | "brooding" }) {
  const view = unitView(S, unit);
  const stats = broilerStats(view, S.today).filter((b) => b.status === "active");
  const feed = broilerFeedPosition(view, S.today, unit);
  const money = profitTile(S, unit);
  return (
    <>
      <Label>Batches growing</Label>
      {stats.length === 0 ? (
        <Card>
          <Text style={{ color: color.body }}>No batches growing.</Text>
        </Card>
      ) : (
        <List>
          {stats.map((b) => (
            <View key={b.batch} style={{ gap: 6, paddingHorizontal: space.lg, paddingVertical: 13 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md }}>
                <Text style={{ fontSize: font.label + 1, fontWeight: "600" }}>{b.batch}</Text>
                <Text style={{ fontSize: font.small, color: color.muted }}>{`Day ${b.ageDays ?? "—"} · ${fmtK(b.alive)} birds${b.weightKg ? ` · ${fmtKg(b.weightKg, 2)}` : ""}`}</Text>
              </View>
              <Bar pct={b.liveability} tint={b.liveability < 95 ? color.warn : color.brand} height={5} />
              <Text style={{ fontSize: 12, color: b.liveability < 95 ? color.warn : color.muted }}>{`${b.liveability.toFixed(1)}% alive of ${fmtK(b.placed)} placed`}</Text>
            </View>
          ))}
        </List>
      )}
      <Pair
        items={[
          ...(money ? [money] : []),
          { label: "Feed on hand", value: fmtBags(Math.max(0, feed.stockKg), S.feedBagKg), sub: feed.daysCover ? `About ${feed.daysCover} days` : undefined, tone: feed.daysCover && feed.daysCover < 7 ? ("warn" as const) : undefined },
        ]}
      />
    </>
  );
}

function Fish({ S }: { S: ErpData }) {
  const stats = fishStats(S, S.today).filter((b) => b.status === "active");
  const batches = new Map(S.fishBatches.map((b) => [b.batch, b]));
  const feed = fishFeedPosition(S, S.today);
  const money = profitTile(S, "fish");
  return (
    <>
      <Label>Ponds</Label>
      <List>
        {stats.map((s) => {
          const b = batches.get(s.batch);
          const w = b?.pond ? latestWater(S.fishWater, b.pond) : undefined;
          const bad = w ? waterIssues(w).find((i) => i.tone === "bad") : undefined;
          return (
            <Row
              key={s.batch}
              title={`${b?.pond ?? s.batch} · ${fishSpeciesOf(b?.species ?? "").label}`}
              sub={bad ? bad.text : `${fmtK(s.alive)} fish · ${fmtG(s.weightG)} · day ${s.ageDays}`}
              subTone={bad ? "bad" : undefined}
              lead={<Sticker name="pond" size={36} />}
              trail={<Text style={{ fontSize: font.label, fontWeight: "600" }}>{`${fmtK(Math.round(s.biomassKg))} kg`}</Text>}
            />
          );
        })}
      </List>
      <Pair
        items={[
          ...(money ? [money] : []),
          { label: "Feed on hand", value: `${fmtK(Math.round(Math.max(0, feed.stockKg)))} kg`, sub: feed.daysCover ? `About ${feed.daysCover} days` : undefined, tone: feed.daysCover && feed.daysCover < 7 ? ("warn" as const) : undefined },
        ]}
      />
    </>
  );
}

function Ruminants({ S }: { S: ErpData }) {
  const month = S.today.slice(0, 7);
  const inMonth = (d?: string) => !!d && d.slice(0, 7) === month;
  const herd = S.animals.filter((a) => a.status === "active");
  const species = [...new Set(herd.map((a) => a.species))];
  const money = profitTile(S, "ruminants");
  return (
    <>
      <Label>The herd</Label>
      <List>
        {species.map((sp) => (
          <Row key={sp} title={sp[0].toUpperCase() + sp.slice(1)} trail={<Text style={{ fontSize: font.label, fontWeight: "600" }}>{fmtK(herd.filter((a) => a.species === sp).length)}</Text>} lead={<Sticker name="cow" size={36} />} />
        ))}
      </List>
      <Pair
        items={[
          ...(money ? [money] : []),
          { label: "This month", value: `${fmtK(S.animals.filter((a) => a.status === "sold" && inMonth(a.leftOn)).length)} sold`, sub: `${fmtK(S.animals.filter((a) => a.source === "born" && inMonth(a.joined)).length)} born · ${fmtK(S.animals.filter((a) => (a.status === "died" || a.status === "culled") && inMonth(a.leftOn)).length)} lost` },
        ]}
      />
    </>
  );
}

/** One part of the farm, for someone who watches the whole farm. */
export function Division({ S, part }: { S: ErpData; part: DivisionKey }) {
  const d = DIVISIONS[part];
  if (!canSee(S.viewer.grants, part)) {
    return (
      <>
        <PageTitle title={d.label} />
        <Card>
          <Text style={{ color: color.body }}>{`${d.label} isn't part of your access.`}</Text>
        </Card>
      </>
    );
  }
  const sub =
    part === "layers"
      ? `${S.batches.filter((b) => b.st === "active").length} flocks · ${fmtK(S.batches.filter((b) => b.st === "active").reduce((a, b) => a + b.birds - b.mortality, 0))} hens`
      : part === "fish"
        ? `${S.fishPonds.length} ponds · ${fmtK(fishStats(S, S.today).filter((b) => b.status === "active").reduce((a, b) => a + b.alive, 0))} fish`
        : part === "ruminants"
          ? `${fmtK(S.animals.filter((a) => a.status === "active").length)} animals`
          : `${fmtK(broilerStats(unitView(S, part), S.today).filter((b) => b.status === "active").reduce((a, b) => a + b.alive, 0))} birds`;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 4 }}>
        <Sticker name={d.sticker} size={52} />
        <View style={{ flex: 1 }}>
          <PageTitle title={d.label} sub={sub} />
        </View>
        {S.viewer.grants.farm === "view" ? <Pill>View only</Pill> : null}
      </View>
      {part === "layers" ? <Layers S={S} /> : part === "fish" ? <Fish S={S} /> : part === "ruminants" ? <Ruminants S={S} /> : <Birds S={S} unit={part} />}
    </>
  );
}
