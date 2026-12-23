import { Link, type Href } from "expo-router";
import { Pressable, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { canSee, isFarmWide } from "@farm/access";
import { broilerFeedPosition, broilerStats, UNIT } from "@farm/erp/broilers";
import { fmtD, fmtEggs, fmtK, latestProduction, layersFeedPosition, ungradedEggs } from "@farm/erp/derive";
import { fishFeedPosition, fishStats, latestWater, waterIssues } from "@farm/erp/fish";
import type { ErpData } from "@farm/erp/types";

import { Grid, WIDE } from "@/components/grid";
import { Icon } from "@/components/icon";
import { Badge, Bar, Heading, Hero, List, Row, Status } from "@/components/kit";
import { Sticker, type StickerName } from "@/components/sticker";
import { SyncPill } from "@/components/sync-pill";
import { Text } from "@/components/text";
import { ago } from "@/farm/day";
import { DIVISIONS, farmMonth, fmtMoney, monthName, owedList, profitByMonth, type DivisionKey } from "@/farm/money";
import { lastDays, layersSeries } from "@/farm/series";
import { mine, useFarm } from "@/farm/store";
import { enteredToday, tasksFor, type Task } from "@/farm/tasks";
import { unitView } from "@/farm/unit";
import { FishCard, MillCard, RuminantsCard } from "@/screens/overview";
import { color, font, panel, space } from "@/theme";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

/** Morning, afternoon or evening on the farm (Lagos is an hour ahead of UTC). */
function greeting() {
  const hour = (new Date().getUTCHours() + 1) % 24;
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z]/g, "")[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Who's signed in, the day, and whether the phone is up to date. */
function Header({ S, viewOnly }: { S: ErpData; viewOnly: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xs }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: color.brand, fontSize: 13, fontWeight: "600" }}>{initials(S.viewer.name)}</Text>
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontSize: font.small, color: color.muted }}>{longDay(S.today)}</Text>
        <Text style={{ fontSize: font.body, fontWeight: "600" }} numberOfLines={1}>{`${greeting()}, ${S.viewer.name.split(/\s+/).find((w) => w.replace(/\W/g, "").length > 1) ?? S.viewer.name}`}</Text>
      </View>
      <SyncPill viewOnly={viewOnly} />
    </View>
  );
}

/** A ring for the laying rate, yellow on the teal. */
function Ring({ pct, children }: { pct: number | null; children: React.ReactNode }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: 76, height: 76, alignItems: "center", justifyContent: "center" }}>
      <Svg width={76} height={76} viewBox="0 0 76 76" style={{ position: "absolute" }}>
        <Circle cx={38} cy={38} r={r} fill="none" stroke="#0f6c6d" strokeWidth={7} />
        {pct !== null ? <Circle cx={38} cy={38} r={r} fill="none" stroke={color.sun} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${(c * Math.min(100, pct)) / 100} ${c}`} transform="rotate(-90 38 38)" /> : null}
      </Svg>
      {children}
    </View>
  );
}

/** Eggs today, against yesterday, with the laying rate. */
function EggsHero({ S }: { S: ErpData }) {
  const latest = latestProduction(S.batches, S.prodLog, S.today);
  const [before, today] = layersSeries(S, lastDays(S.today, 2)).map((d) => d.eggs);
  const houses = S.batches.filter((b) => b.st === "active");
  const inToday = new Set(S.prodLog.filter((p) => p.date === S.today).map((p) => p.batch)).size;
  const per = S.eggsPerCrate;
  const diff = Math.round((today - before) / per);
  return (
    <Hero>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontSize: font.small, fontWeight: "500", color: color.onBrand }}>Eggs today</Text>
        <Text style={{ fontSize: 12, color: color.onBrand }}>{`${inToday} of ${houses.length} ${houses.length === 1 ? "flock" : "flocks"} in`}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: space.md }}>
        <View style={{ flex: 1, gap: 4 }}>
          {today ? (
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
              <Text style={{ fontSize: 44, lineHeight: 48, fontWeight: "600", letterSpacing: -1.3, color: "#ffffff" }}>{fmtK(Math.floor(today / per))}</Text>
              <Text style={{ fontSize: font.body, color: "#dcefec" }}>{`crates${today % per ? ` · ${today % per} pcs` : ""}`}</Text>
            </View>
          ) : (
            <Text style={{ fontSize: 30, lineHeight: 40, fontWeight: "600", color: "#ffffff" }}>None yet</Text>
          )}
          {today && before ? (
            <Text style={{ fontSize: font.small, color: color.onBrand }}>
              <Text style={{ fontSize: font.small, fontWeight: "600", color: color.sun }}>{`${diff >= 0 ? "▲" : "▼"} ${fmtK(Math.abs(diff))} ${Math.abs(diff) === 1 ? "crate" : "crates"}`}</Text> on yesterday
            </Text>
          ) : (
            <Text style={{ fontSize: font.small, color: color.onBrand }}>{before ? `Yesterday ${fmtEggs(before, per)}` : "Nothing entered yesterday"}</Text>
          )}
        </View>
        <Ring pct={latest?.pct ?? null}>
          <Text style={{ fontSize: 17, fontWeight: "600", color: "#ffffff" }}>{latest?.pct != null ? `${latest.pct.toFixed(0)}%` : "—"}</Text>
          <Text style={{ fontSize: 10, color: color.onBrand }}>{latest && latest.day !== S.today ? fmtD(latest.day) : "laying"}</Text>
        </Ring>
      </View>
    </Hero>
  );
}

/** Birds growing, for someone who works Broilers or Brooding but not Layers. */
function BirdsHero({ S, unit }: { S: ErpData; unit: "broilers" | "brooding" }) {
  const stats = broilerStats(unitView(S, unit), S.today).filter((b) => b.status === "active");
  return (
    <Hero>
      <Text style={{ fontSize: font.small, fontWeight: "500", color: color.onBrand }}>{`${UNIT[unit].label} on the farm`}</Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
        <Text style={{ fontSize: 44, lineHeight: 48, fontWeight: "600", letterSpacing: -1.3, color: "#ffffff" }}>{fmtK(stats.reduce((a, b) => a + b.alive, 0))}</Text>
        <Text style={{ fontSize: font.body, color: "#dcefec" }}>{`birds in ${stats.length} ${stats.length === 1 ? "batch" : "batches"}`}</Text>
      </View>
    </Hero>
  );
}

/** Fish in the ponds, for someone who works Fish and none of the birds. */
function FishHero({ S }: { S: ErpData }) {
  const stats = fishStats(S, S.today).filter((b) => b.status === "active");
  const feed = fishFeedPosition(S, S.today);
  const kg = stats.reduce((a, b) => a + b.biomassKg, 0);
  return (
    <Hero>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontSize: font.small, fontWeight: "500", color: color.onBrand }}>Fish in the ponds</Text>
        <Text style={{ fontSize: 12, color: color.onBrand }}>{`${S.fishPonds.length} ${S.fishPonds.length === 1 ? "pond" : "ponds"}`}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
        <Text style={{ fontSize: 44, lineHeight: 48, fontWeight: "600", letterSpacing: -1.3, color: "#ffffff" }}>{fmtK(stats.reduce((a, b) => a + b.alive, 0))}</Text>
        <Text style={{ fontSize: font.body, color: "#dcefec" }}>{`fish · ${fmtK(Math.round(kg))} kg`}</Text>
      </View>
      <Text style={{ fontSize: font.small, color: color.onBrand }}>{feed.daysCover ? `Feed for about ${feed.daysCover} days` : `${fmtK(Math.round(Math.max(0, feed.stockKg)))} kg of feed on hand`}</Text>
    </Hero>
  );
}

/** The month's profit for those who see the books, with six months of it as a line. */
function ProfitHero({ S, month }: { S: ErpData; month: NonNullable<ReturnType<typeof farmMonth>> }) {
  const trend = profitByMonth(S, 6).map((m) => m.net);
  const lo = Math.min(0, ...trend);
  const hi = Math.max(1, ...trend);
  const W = 300;
  const H = 44;
  const pts = trend.map((v, i) => [(i * W) / Math.max(1, trend.length - 1), H - 4 - ((v - lo) / (hi - lo || 1)) * (H - 8)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <Link href="/money" asChild>
      <Pressable accessibilityRole="link" accessibilityLabel="Money this month">
        <Hero>
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: font.small, fontWeight: "500", color: color.onBrand }}>{`${month.net < 0 ? "Loss" : "Profit"} in ${monthName(month.month)} so far`}</Text>
            <Text style={{ fontSize: 38, lineHeight: 44, fontWeight: "600", letterSpacing: -1.1, color: "#ffffff" }}>{fmtMoney(month.net)}</Text>
          </View>
          <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <Path d={`${line} V${H} H0Z`} fill={color.sun} opacity={0.12} />
            <Path d={line} fill="none" stroke={color.sun} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: "#1e7273", paddingTop: 14 }}>
            {[
              ["Sales", month.sales],
              ["Costs", month.costs],
            ].map(([label, v]) => (
              <View key={label} style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 12, color: color.onBrand }}>{label as string}</Text>
                <Text style={{ fontSize: 17, fontWeight: "600", color: "#ffffff" }}>{fmtMoney(v as number)}</Text>
              </View>
            ))}
          </View>
        </Hero>
      </Pressable>
    </Link>
  );
}

const STICKER_FOR: Record<string, StickerName> = { layers: "egg", sort: "crate", sale: "tag", receipt: "receipt", broilers: "chick", brooding: "brooding", fish: "fish" };

/** A shortcut with its sticker; a green tick once today's record is in. */
function QuickAction({ task }: { task: Task }) {
  return (
    <Link href={task.href} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={task.short} style={{ ...panel, flex: 1, minWidth: 76, alignItems: "center", gap: 8, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 4 }}>
        <View>
          <Sticker name={STICKER_FOR[task.key] ?? "egg"} size={44} />
          {task.doneToday ? (
            <View style={{ position: "absolute", right: -6, top: -4 }}>
              <Status state="done" size={18} />
            </View>
          ) : null}
        </View>
        <Text style={{ fontSize: font.small, fontWeight: "500" }} numberOfLines={1}>
          {task.short}
        </Text>
      </Pressable>
    </Link>
  );
}

type Alert = { key: string; tone: "bad" | "warn"; text: string; sub?: string; href: Href; icon: "water" | "clock" | "alert" | "feed" | "me" | "sort" };

/** What wants doing or watching today, most pressing first. */
function alertsFor(S: ErpData, stuck: number): Alert[] {
  const g = S.viewer.grants;
  const out: Alert[] = [];
  if (stuck) out.push({ key: "stuck", tone: "bad", icon: "alert", text: `${stuck} ${stuck === 1 ? "entry needs" : "entries need"} a look`, sub: "The website refused it", href: "/outbox" });
  if (canSee(g, "fish")) {
    for (const p of S.fishPonds) {
      const w = latestWater(S.fishWater, p.code);
      const bad = w ? waterIssues(w).find((i) => i.tone === "bad") : undefined;
      if (w && bad) out.push({ key: `water-${p.code}`, tone: "bad", icon: "water", text: `Water needs attention in ${p.code}`, sub: `${bad.text}${w.date === S.today ? " this morning" : ` · ${fmtD(w.date)}`}`, href: "/fish-daily" });
    }
  }
  // Today's daily records: whoever enters them is sent to the form; whoever only watches, to the trends.
  const tasks = tasksFor(S);
  const entered = enteredToday(S);
  for (const part of ["layers", "broilers", "brooding", "fish"] as const) {
    if (canSee(g, part) && entered[part] === false) {
      const name = part === "layers" ? "Layers" : part === "fish" ? "Fish" : UNIT[part].label;
      out.push({ key: part, tone: "warn", icon: "clock", text: `${name} records aren't in yet`, sub: "Today's daily entry", href: tasks.find((t) => t.key === part)?.href ?? "/trends" });
    }
  }
  if (isFarmWide(g) && canSee(g, "money")) {
    const { onHold, total } = owedList(S);
    if (onHold) out.push({ key: "hold", tone: "bad", icon: "me", text: `${onHold} ${onHold === 1 ? "buyer" : "buyers"} on debt hold`, sub: `${fmtMoney(total)} owed to the farm`, href: "/owed" });
  }
  if (isFarmWide(g) && canSee(g, "requests")) {
    const waiting = S.reqs.filter((q) => q.status === "pending").length;
    if (waiting) out.push({ key: "reqs", tone: "warn", icon: "feed", text: `${waiting} feed ${waiting === 1 ? "request" : "requests"} at the mill`, sub: "Waiting to be made or sent", href: "/trends" });
  }
  if (canSee(g, "layers")) {
    const week = layersSeries(S, lastDays(S.today, 8));
    const today = week[7].lost;
    const usual = week.slice(0, 7).reduce((a, d) => a + d.lost, 0) / 7;
    if (today >= 5 && today > 2 * usual) out.push({ key: "lost", tone: "bad", icon: "alert", text: `Layers lost ${fmtK(today)} birds today`, sub: "More than usual", href: "/trends" });
    const feed = layersFeedPosition(S.layersFeedDeliveries, S.feedSales, S.products, S.feedUse, S.today);
    if (feed.daysCover && feed.daysCover < 7) out.push({ key: "feed", tone: "warn", icon: "feed", text: `Layers feed for about ${feed.daysCover} ${feed.daysCover === 1 ? "day" : "days"}`, sub: "Ask the mill for more", href: "/trends" });
    const waiting = ungradedEggs(S.prodLog, S.eggMoves, S.eggsPerCrate);
    const perDay = week.slice(1).reduce((a, d) => a + d.eggs, 0) / 7;
    if (perDay > 0 && waiting > 2 * perDay) out.push({ key: "sort", tone: "warn", icon: "sort", text: `${fmtEggs(waiting, S.eggsPerCrate)} to sort`, sub: "Collected but not yet sorted", href: "/sort-eggs" });
  }
  for (const unit of ["broilers", "brooding"] as const) {
    if (!canSee(g, unit)) continue;
    const feed = broilerFeedPosition(unitView(S, unit), S.today, unit);
    if (feed.daysCover && feed.daysCover < 7) out.push({ key: `${unit}-feed`, tone: "warn", icon: "feed", text: `${UNIT[unit].label} feed for about ${feed.daysCover} ${feed.daysCover === 1 ? "day" : "days"}`, sub: "Ask the mill for more", href: "/trends" });
  }
  return out;
}

function Alerts({ alerts, title }: { alerts: Alert[]; title: string }) {
  return (
    <>
      <Heading right={alerts.length ? <Text style={{ fontSize: font.small, color: color.muted }}>{`${alerts.length} ${alerts.length === 1 ? "thing" : "things"}`}</Text> : undefined}>{title}</Heading>
      {alerts.length === 0 ? (
        <List>
          <Row
            title="All caught up"
            sub="Nothing needs attention"
            lead={
              <Badge tone="good">
                <Icon name="check" size={17} color={color.good} />
              </Badge>
            }
          />
        </List>
      ) : (
        <List>
          {alerts.map((a) => (
            <Row
              key={a.key}
              title={a.text}
              sub={a.sub}
              subTone={a.icon === "water" ? "bad" : undefined}
              href={a.href}
              lead={
                <Badge tone={a.tone}>
                  <Icon name={a.icon} size={17} color={a.tone === "bad" ? color.bad : color.warn} />
                </Badge>
              }
            />
          ))}
        </List>
      )}
    </>
  );
}

/** A white tile with a label, a figure and a line under it. */
function Tile({ label, value, sub, subTone, href, children }: { label: string; value: string; sub?: string; subTone?: "warn" | "good"; href?: Href; children?: React.ReactNode }) {
  const body = (
    <View style={{ ...panel, flex: 1, minWidth: 150, padding: 14, gap: 8 }}>
      <Text style={{ fontSize: font.small, color: color.body }}>{label}</Text>
      <Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "600", letterSpacing: -0.4 }}>{value}</Text>
      {children}
      {sub ? <Text style={{ fontSize: 12, color: subTone ? color[subTone] : color.muted }}>{sub}</Text> : null}
    </View>
  );
  if (!href) return body;
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={{ flex: 1, minWidth: 150 }}>
        {body}
      </Pressable>
    </Link>
  );
}

/** How many of today's daily records are in. */
function RecordsTile({ S }: { S: ErpData }) {
  const parts = Object.values(enteredToday(S)).filter((v) => v !== undefined);
  const done = parts.filter(Boolean).length;
  return (
    <Tile label="Records today" value={`${done} of ${parts.length}`}>
      <View style={{ flexDirection: "row", gap: 3, height: 5, marginTop: 4 }}>
        {parts.map((p, i) => (
          <View key={i} style={{ flex: 1, borderRadius: 3, backgroundColor: p ? color.good : color.line }} />
        ))}
      </View>
    </Tile>
  );
}

/** Each division's profit this month, adding up to the whole farm. */
function Divisions({ month }: { month: NonNullable<ReturnType<typeof farmMonth>> }) {
  return (
    <>
      <Heading right={<Text style={{ fontSize: font.small, color: color.muted }}>Profit this month</Text>}>Divisions</Heading>
      <List>
        {month.divisions.map((d) => (
          <Row
            key={d.key}
            title={DIVISIONS[d.key].label}
            sub={`${fmtMoney(d.sales)} sold · ${fmtMoney(d.costs)} spent`}
            href={`/division/${d.key}` as Href}
            lead={<Sticker name={DIVISIONS[d.key].sticker} size={36} />}
            trail={<Text style={{ fontSize: font.label, fontWeight: "600", color: d.net < 0 ? color.bad : color.ink }}>{fmtMoney(d.net)}</Text>}
          />
        ))}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.lg, paddingVertical: 14, backgroundColor: color.sunken }}>
          <Text style={{ fontSize: font.label, fontWeight: "500" }}>Whole farm</Text>
          <Text style={{ fontSize: font.body, fontWeight: "600", color: month.net < 0 ? color.bad : color.brand }}>{fmtMoney(month.net)}</Text>
        </View>
      </List>
    </>
  );
}

/** The day at a glance: the headline, quick ways in, what needs doing, and the farm. */
export function Home({ S }: { S: ErpData }) {
  const farm = useFarm();
  const g = S.viewer.grants;
  const tasks = tasksFor(S);
  const alerts = alertsFor(S, mine(farm).filter((e) => e.state !== "waiting").length);
  const viewOnly = g.farm === "view";
  const money = isFarmWide(g) ? farmMonth(S, S.today.slice(0, 7)) : null;
  const owed = isFarmWide(g) && canSee(g, "money") ? owedList(S) : null;
  const birdUnit = (["broilers", "brooding"] as const).find((u) => canSee(g, u));
  const wide = useWindowDimensions().width >= WIDE;

  const moneyTiles = owed ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      <Tile label="Owed to the farm" value={fmtMoney(owed.total)} sub={owed.onHold ? `${owed.onHold} ${owed.onHold === 1 ? "buyer" : "buyers"} on debt hold` : `${owed.rows.length} ${owed.rows.length === 1 ? "buyer" : "buyers"}`} subTone={owed.onHold ? "warn" : undefined} href="/owed" />
      <RecordsTile S={S} />
    </View>
  ) : null;

  // Executives (and anyone who sees the books but enters nothing) get the farm's money first.
  if (money && (viewOnly || tasks.length === 0)) {
    return (
      <>
        <Header S={S} viewOnly={viewOnly} />
        <ProfitHero S={S} month={money} />
        {moneyTiles}
        {wide ? (
          <View style={{ flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
            <View style={{ flex: 1, gap: 14 }}>
              <Alerts alerts={alerts} title="Worth knowing" />
            </View>
            <View style={{ flex: 1, gap: 14 }}>
              <Divisions month={money} />
            </View>
          </View>
        ) : (
          <>
            <Alerts alerts={alerts} title="Worth knowing" />
            <Divisions month={money} />
          </>
        )}
        <Footnote at={farm.loadedAt} />
      </>
    );
  }

  return (
    <>
      <Header S={S} viewOnly={viewOnly} />
      {canSee(g, "layers") ? <EggsHero S={S} /> : birdUnit ? <BirdsHero S={S} unit={birdUnit} /> : canSee(g, "fish") ? <FishHero S={S} /> : money ? <ProfitHero S={S} month={money} /> : null}
      {tasks.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {tasks.slice(0, 8).map((t) => (
            <QuickAction key={t.key} task={t} />
          ))}
        </View>
      ) : null}
      <Alerts alerts={alerts} title="Needs you today" />
      {money ? (
        <>
          <Heading right={<Link href="/money"><Text style={{ fontSize: font.small, fontWeight: "500", color: color.brand }}>Money</Text></Link>}>Across the farm</Heading>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Tile label={`${money.net < 0 ? "Loss" : "Profit"} in ${monthName(money.month)}`} value={fmtMoney(money.net)} sub={`${fmtMoney(money.sales)} sold`} href="/money" />
            {owed ? <Tile label="Owed to the farm" value={fmtMoney(owed.total)} sub={owed.onHold ? `${owed.onHold} on debt hold` : `${owed.rows.length} buyers`} subTone={owed.onHold ? "warn" : undefined} href="/owed" /> : <RecordsTile S={S} />}
          </View>
          <Divisions month={money} />
        </>
      ) : (
        <Grid>
          {canSee(g, "fish") ? <FishCard S={S} /> : null}
          {canSee(g, "ruminants") ? <RuminantsCard S={S} /> : null}
          {isFarmWide(g) && canSee(g, "feed") ? <MillCard S={S} /> : null}
        </Grid>
      )}
      <Footnote at={farm.loadedAt} />
    </>
  );
}

function Footnote({ at }: { at?: number | null }) {
  return <Text style={{ fontSize: font.small, color: color.muted, textAlign: "center", marginTop: space.sm }}>{at ? `Figures loaded ${ago(at)}. Pull down to reload.` : ""}</Text>;
}

/** A thin bar of a share, re-exported for screens that list houses or ponds. */
export { Bar };
