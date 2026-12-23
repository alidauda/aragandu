"use client";

import Link from "next/link";
import { AlertTriangle, ChevronRight, Download } from "lucide-react";

import { useErp } from "@/lib/erp/store";
import {
  blockingDebt,
  eggStock,
  feedByType,
  finishedPositions,
  latestProduction,
  fmtBags,
  fmtD,
  fmtEggs,
  fmtK,
  fmtN,
  ingredientPositions,
  inventoryPositions,
  layersFeedPosition,
  millFeed,
  receivablesOf,
  runPositions,
} from "@/lib/erp/derive";
import { broilerFeedPosition, broilerStats, fmtKg } from "@/lib/erp/broilers";
import { divisionSummary, monthlySummary } from "@/lib/erp/finance";
import { fishFeedPosition, fishStats, latestWater, waterIssues } from "@/lib/erp/fish";
import type { BirdUnit } from "@/lib/erp/types";
import { Badge, Card, CardTitle, ForestTile, Kpi, Note } from "@/components/erp/ui";
import { Sticker, type StickerName } from "@/components/erp/Stickers";

/** "Good morning, Ada" — by the farm's clock. */
function greeting(name: string) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "numeric", hour12: false }).format(new Date())
  );
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = name.trim().split(/\s+/)[0] ?? "";
  // "A. Folawiyo" reads better whole than as "A.".
  return `${part}, ${first.replace(".", "").length > 2 ? first : name.trim()}`;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Wednesday, 23 December" */
const longDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

/**
 * The whole farm at a glance — for the owner and farm-wide members: every
 * division, the month's money, and what needs attention.
 * Each part shows only to those who may see it.
 */
export default function CentralDashboard() {
  const S = useErp();
  const can = S.can;
  const month = S.today.slice(0, 7);
  const monthStart = `${month}-01`;
  const inMonth = (d?: string) => !!d && d.slice(0, 7) === month;
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);

  // ── Layers
  const stock = eggStock(S.eggMoves, S.invoices);
  const layersFeed = layersFeedPosition(S.layersFeedDeliveries, S.feedSales, S.products, S.feedUse, S.today);
  const latest = latestProduction(S.batches, S.prodLog, S.today);
  const layerBirds = sum(S.batches.filter((b) => b.st === "active"), (b) => b.birds - b.mortality);
  const eggsToday = sum(S.prodLog.filter((p) => p.date === S.today), (p) => p.eggs);

  // ── Broilers and Brooding share records: each unit's own view.
  const unitView = (unit: BirdUnit) => {
    const batches = S.broilerBatches.filter((b) => b.unit === unit);
    const codes = new Set(batches.map((b) => b.batch));
    const mine = <T extends { batch: string }>(rows: T[]) => rows.filter((r) => codes.has(r.batch));
    const view = {
      ...S,
      broilerBatches: batches,
      broilerDaily: mine(S.broilerDaily),
      broilerWeighings: mine(S.broilerWeighings),
      broilerSales: mine(S.broilerSales),
      broilerProcessing: mine(S.broilerProcessing),
      broodingDispatches: mine(S.broodingDispatches),
      broilerFeedDeliveries: S.broilerFeedDeliveries.filter((d) => d.unit === unit),
      broilerExpenses: S.broilerExpenses.filter((e) => e.unit === unit),
    };
    const stats = broilerStats(view, S.today).filter((b) => b.status === "active");
    return { stats, feed: broilerFeedPosition(view, S.today, unit), view };
  };
  const broilers = unitView("broilers");
  const brooding = unitView("brooding");
  const birdsIn = (u: ReturnType<typeof unitView>) => sum(u.stats, (b) => b.alive);
  const weighted = (u: ReturnType<typeof unitView>) => {
    const w = u.stats.filter((b) => b.weightKg !== null);
    const birds = sum(w, (b) => b.alive);
    return birds ? sum(w, (b) => b.alive * (b.weightKg ?? 0)) / birds : null;
  };
  const dispatchedMonth = sum(S.broodingDispatches.filter((x) => inMonth(x.date)), (x) => x.birds);

  // ── Ruminants
  const herd = S.animals.filter((a) => a.status === "active");
  const ruminantFeed = sum(
    feedByType(
      S.products,
      [...S.broilerFeedDeliveries.filter((d) => d.unit === "ruminants"), ...millFeed(S.feedSales, S.products, "ruminants")],
      S.ruminantFeed
    ),
    (r) => r.stock
  );

  // ── Fish
  const fishNow = fishStats(S, S.today).filter((b) => b.status === "active");
  const fishFeed = fishFeedPosition(S, S.today);
  const fishSoldKg = sum(S.fishSales.filter((x) => inMonth(x.date)), (x) => x.kg);
  const badPonds = S.fishPonds.filter((p) => {
    const w = latestWater(S.fishWater, p.code);
    return w && w.date >= S.today.slice(0, 8) + "01" && waterIssues(w).some((i) => i.tone === "bad");
  });

  // ── Feed mill
  const ingPos = ingredientPositions(S.ingredients, S.deliveries, S.runs);
  const runPos = runPositions(S.runs, S.products);
  const finPos = finishedPositions(S.products, S.runs, S.feedSales);
  const finishedKg = sum(finPos, (p) => Math.max(0, p.onHandKg));
  const madeMonth = sum(runPos.filter((r) => inMonth(r.date)), (r) => r.output);
  const pendingReqs = S.reqs.filter((q) => q.status === "pending").length;

  // ── Money
  const receivables = receivablesOf(S.invoices);
  const salesMonth = sum(S.invoices.filter((v) => inMonth(v.date)), (v) => v.qty * v.price);
  const collectedMonth = sum(S.payments.filter((p) => p.date >= monthStart && p.method !== "credit"), (p) => p.amount);
  const debt = blockingDebt(S.invoices, S.weekStart);
  const debtRows = Object.entries(debt).map(([cid, owed]) => ({
    name: S.customers.find((c) => c.id === +cid)?.name ?? "—",
    sub: `${S.invoices.filter((v) => v.status === "pending" && v.cust === +cid && v.date < S.weekStart).length} unpaid invoices`,
    owed: fmtN(owed),
  }));

  // ── Finance: the month's net for the whole farm.
  const finance = can("finance");
  const layersMonth = finance ? monthlySummary(S, month) : null;
  const divisionsMonth = finance ? divisionSummary(S, month) : null;
  const farmNet =
    layersMonth && divisionsMonth
      ? layersMonth.totals.net + (layersMonth.growing.length ? layersMonth.growers.net : 0) + divisionsMonth.total.net
      : null;

  // ── What needs someone's attention, across the farm.
  const lowInventory = can("inventory") ? inventoryPositions(S.invItems, S.invMoves).filter((i) => i.st !== "in-stock") : [];
  const lowIngredients = can("feed") ? ingPos.filter((i) => i.st !== "in-stock") : [];
  const pendingOrders = S.orders.filter((o) => o.status === "pending" && o.paidAt).length;
  const pendingWriteOffs = S.eggMoves.filter((m) => m.status === "pending").length;
  const feedLow = (label: string, cover: number, stockKg: number, href: string) =>
    stockKg > 0 && cover > 0 && cover < 7 ? [{ text: `${label} feed lasts about ${cover} days`, href, tone: "warn" as const }] : [];
  const attention: { text: string; href: string; tone: "bad" | "warn" }[] = [
    ...(can("layers") ? feedLow("Layers", layersFeed.daysCover, layersFeed.stockKg, "/layers/feed") : []),
    ...(can("broilers") ? feedLow("Broilers", broilers.feed.daysCover, broilers.feed.stockKg, "/broilers/feed") : []),
    ...(can("brooding") ? feedLow("Brooding", brooding.feed.daysCover, brooding.feed.stockKg, "/brooding/feed") : []),
    ...(can("fish") ? feedLow("Fish", fishFeed.daysCover, fishFeed.stockKg, "/fish/feed") : []),
    ...(can("fish") && badPonds.length
      ? [{ text: `Water needs attention in ${badPonds.map((p) => p.code).join(", ")}`, href: "/fish/water", tone: "bad" as const }]
      : []),
    ...(can("layers") && layersFeed.stockKg < 0 ? [{ text: "Layers has used more feed than it received", href: "/layers/feed", tone: "bad" as const }] : []),
    ...(lowIngredients.length ? [{ text: `${lowIngredients.length} ingredients below reorder level at the mill`, href: "/feed/ingredients", tone: "warn" as const }] : []),
    ...(lowInventory.length ? [{ text: `${lowInventory.length} store items low or out`, href: "/inventory", tone: "warn" as const }] : []),
    ...(can("eggsales") && pendingOrders ? [{ text: `${pendingOrders} paid egg orders waiting`, href: "/layers/orders", tone: "warn" as const }] : []),
    ...(can("requests") && pendingReqs ? [{ text: `${pendingReqs} feed requests waiting at the mill`, href: "/feed/requests", tone: "warn" as const }] : []),
    ...(can("layers") && pendingWriteOffs ? [{ text: `${pendingWriteOffs} egg write-offs to review`, href: "/layers/egg-inventory", tone: "warn" as const }] : []),
    ...(debtRows.length && can("customers") ? [{ text: `${debtRows.length} buyers on debt hold`, href: "/customers", tone: "bad" as const }] : []),
  ];

  // Recent activity, merged across ledgers, newest first.
  const acts: { d: string; text: string; tag: string; tone: "g" | "a" | "n" }[] = [];
  S.prodLog.slice(0, 2).forEach((p) => acts.push({ d: p.date, text: `${p.house} collected ${fmtEggs(p.eggs, S.eggsPerCrate)}`, tag: "Layers", tone: "g" }));
  runPos.slice(-2).forEach((r) => acts.push({ d: r.date, text: `${r.run} produced ${fmtK(r.output)} kg ${r.pname}`, tag: "Feed", tone: "g" }));
  S.broilerWeighings.slice(0, 2).forEach((w) =>
    acts.push({ d: w.date, text: `${w.batch} weighed at ${fmtKg(w.kg / w.birds, 2)} a bird`, tag: S.broilerBatches.find((b) => b.batch === w.batch)?.unit === "brooding" ? "Brooding" : "Broilers", tone: "n" })
  );
  S.broodingDispatches.slice(0, 1).forEach((x) =>
    acts.push({ d: x.date, text: `${fmtK(x.birds)} birds from ${x.batch} to ${x.layersBatch ? `Layers ${x.layersBatch}` : `Broilers ${x.broilerBatch}`}`, tag: "Brooding", tone: "g" })
  );
  S.animals
    .filter((a) => a.source === "born")
    .slice(-1)
    .forEach((a) => acts.push({ d: a.joined, text: `${a.tag} born to ${a.dam}`, tag: "Ruminants", tone: "g" }));
  S.invoices.slice(0, 4).forEach((v) =>
    acts.push({
      d: v.date,
      text: `${v.name} — ${v.product} × ${v.qty} (${fmtN(v.qty * v.price)})`,
      tag: v.status === "paid" ? "Paid" : "Invoice",
      tone: v.status === "paid" ? "g" : "a",
    })
  );
  acts.sort((a, b) => b.d.localeCompare(a.d));
  const toneBg = { g: "#e2f0ed", a: "#fcf2de", n: "#e8ecea" } as const;
  const toneFg = { g: "#016559", a: "#9a6a12", n: "#5e6b66" } as const;

  // Feed on hand everywhere: finished at the mill, and in each division's store.
  const feedStores = [
    ...(can("layers") ? [{ name: "Layers", kg: Math.max(0, layersFeed.stockKg), cover: layersFeed.daysCover }] : []),
    ...(can("broilers") ? [{ name: "Broilers", kg: Math.max(0, broilers.feed.stockKg), cover: broilers.feed.daysCover }] : []),
    ...(can("brooding") ? [{ name: "Brooding", kg: Math.max(0, brooding.feed.stockKg), cover: brooding.feed.daysCover }] : []),
    ...(can("ruminants") ? [{ name: "Ruminants", kg: Math.max(0, ruminantFeed), cover: 0 }] : []),
  ];
  const allFeedKg = (can("feed") ? finishedKg : 0) + sum(feedStores, (f) => f.kg);
  const birdsOnFarm = (can("layers") ? layerBirds : 0) + (can("broilers") ? birdsIn(broilers) : 0) + (can("brooding") ? birdsIn(brooding) : 0);

  // ── Today's daily records, per division that has stock.
  const records = [
    can("layers") && S.batches.some((b) => b.st === "active") ? { key: "layers", done: S.prodLog.some((p) => p.date === S.today) } : null,
    can("broilers") && broilers.stats.length ? { key: "broilers", done: S.broilerDaily.some((r) => r.date === S.today && broilers.view.broilerBatches.some((b) => b.batch === r.batch)) } : null,
    can("brooding") && brooding.stats.length ? { key: "brooding", done: S.broilerDaily.some((r) => r.date === S.today && brooding.view.broilerBatches.some((b) => b.batch === r.batch)) } : null,
    can("fish") && fishNow.length ? { key: "fish", done: S.fishDaily.some((r) => r.date === S.today) } : null,
  ].filter((r): r is { key: string; done: boolean } => !!r);
  const doneToday = (key: string) => records.find((r) => r.key === key)?.done;

  // ── Each division's profit this month, for those who see the books.
  const growers = layersMonth?.growing.length ? layersMonth.growers : null;
  const profitOf = (key: string) =>
    !finance
      ? null
      : key === "layers"
        ? (layersMonth?.totals.net ?? 0) + (growers?.net ?? 0)
        : (divisionsMonth?.rows.find((r) => r.unit === key)?.net ?? null);
  const costsMonth =
    layersMonth && divisionsMonth ? layersMonth.totals.costs + (growers?.costs ?? 0) + divisionsMonth.total.feedCost + divisionsMonth.total.expenses : null;
  const money = (n: number) => (n < 0 ? `−${fmtN(-n)}` : fmtN(n));

  // ── Sales and money in, day by day this month.
  const days = Array.from({ length: Number(S.today.slice(8, 10)) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const daySales = days.map((d) => sum(S.invoices.filter((v) => v.date === d), (v) => v.qty * v.price));
  const dayIn = days.map((d) => sum(S.payments.filter((p) => p.date === d && p.method !== "credit"), (p) => p.amount));
  const top = Math.max(1, ...daySales, ...dayIn);

  const divisions: {
    key: string;
    href: string;
    sticker: StickerName;
    label: string;
    figure: string;
    unit: string;
    line: string;
    bad?: boolean;
  }[] = [
    ...(can("layers")
      ? [{ key: "layers", href: "/layers", sticker: "egg" as const, label: "Layers", figure: fmtK(Math.floor(eggsToday / S.eggsPerCrate)), unit: "crates today", line: `${latest?.pct != null ? `${latest.pct.toFixed(0)}% laying · ` : ""}feed ${layersFeed.daysCover ? `${layersFeed.daysCover} days` : fmtBags(Math.max(0, layersFeed.stockKg), S.feedBagKg)}`, bad: !!layersFeed.daysCover && layersFeed.daysCover < 7 }]
      : []),
    ...(can("broilers")
      ? [{ key: "broilers", href: "/broilers", sticker: "chick" as const, label: "Broilers", figure: fmtK(birdsIn(broilers)), unit: "birds", line: `${broilers.stats[0]?.ageDays != null ? `Day ${broilers.stats[0].ageDays} · ` : ""}${weighted(broilers) ? `${fmtKg(weighted(broilers), 2)} · ` : ""}feed ${broilers.feed.daysCover ? `${broilers.feed.daysCover} days` : fmtBags(Math.max(0, broilers.feed.stockKg), S.feedBagKg)}`, bad: !!broilers.feed.daysCover && broilers.feed.daysCover < 7 }]
      : []),
    ...(can("brooding")
      ? [{ key: "brooding", href: "/brooding", sticker: "brooding" as const, label: "Brooding", figure: fmtK(birdsIn(brooding)), unit: "chicks", line: `${fmtK(dispatchedMonth)} sent on this month`, bad: !!brooding.feed.daysCover && brooding.feed.daysCover < 7 }]
      : []),
    ...(can("fish")
      ? [{ key: "fish", href: "/fish", sticker: "fish" as const, label: "Fish", figure: fmtK(sum(fishNow, (b) => b.alive)), unit: "fish", line: badPonds.length ? `Water needs attention in ${badPonds.map((p) => p.code).join(", ")}` : `${fmtKg(sum(fishNow, (b) => b.biomassKg), 0)} in the ponds`, bad: badPonds.length > 0 }]
      : []),
    ...(can("ruminants")
      ? [{ key: "ruminants", href: "/ruminants", sticker: "cow" as const, label: "Ruminants", figure: fmtK(herd.length), unit: "animals", line: `${fmtK(S.animals.filter((a) => a.source === "born" && inMonth(a.joined)).length)} born · ${fmtK(S.animals.filter((a) => a.status === "sold" && inMonth(a.leftOn)).length)} sold this month` }]
      : []),
    ...(can("feed")
      ? [{ key: "feed", href: "/feed", sticker: "feed" as const, label: "Feed mill", figure: fmtK(Math.round(finishedKg / S.feedBagKg)), unit: "bags ready", line: lowIngredients.length ? `${lowIngredients.length} ${lowIngredients.length === 1 ? "ingredient" : "ingredients"} low${pendingReqs ? ` · ${pendingReqs} requests waiting` : ""}` : `${fmtK(madeMonth)} kg made this month${pendingReqs ? ` · ${pendingReqs} requests waiting` : ""}`, bad: lowIngredients.length > 0 }]
      : []),
  ];
  const ATT_ICON = { bad: "#c7264b", warn: "#b8610f" } as const;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13px] text-[#8d9893]">{longDate(S.today)}</div>
          <h1 className="font-display mt-1 text-[26px] leading-[1.2] text-[#111814] md:text-[28px]">{greeting(S.viewer.name)}</h1>
          <p className="mt-1.5 text-[14px] text-[#5e6b66]">
            {divisions.length} {divisions.length === 1 ? "division" : "divisions"}
            {records.length ? ` · ${records.filter((r) => r.done).length} of ${records.length} daily records in` : ""} ·{" "}
            {attention.length ? `${attention.length} ${attention.length === 1 ? "thing needs" : "things need"} you` : "nothing waiting"}
          </p>
        </div>
        {finance ? (
          <Link href="/report?period=month" className="inline-flex items-center gap-2 rounded-[10px] border border-[#d7ddda] bg-white px-3.5 py-2 text-[13px] font-medium text-[#111814] hover:bg-[#f7f8f7]">
            <Download size={14} /> Monthly report
          </Link>
        ) : null}
      </div>

      <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-[1.3fr_1fr_1fr_1fr] [&>*:first-child]:col-span-2 xl:[&>*:first-child]:col-span-1">
        {farmNet !== null ? (
          <ForestTile label={`${farmNet < 0 ? "Loss" : "Profit"} this month so far`} value={money(farmNet)} sub="every division, after every cost" />
        ) : can("money") || can("eggsales") ? (
          <ForestTile label="Sales this month" value={fmtN(salesMonth)} sub={`${fmtN(collectedMonth)} collected`} />
        ) : null}
        {can("money") || can("eggsales") ? <Kpi label="Sales" value={fmtN(salesMonth)} sub={`${fmtN(collectedMonth)} collected`} /> : null}
        {costsMonth !== null ? (
          <Kpi label="Costs" value={fmtN(costsMonth)} sub={layersMonth && costsMonth ? `Feed is ${Math.round((100 * (layersMonth.totals.feedCost + (growers?.feedCost ?? 0) + (divisionsMonth?.total.feedCost ?? 0))) / costsMonth)}% of it` : undefined} />
        ) : (
          <Kpi label="Birds on the farm" value={fmtK(birdsOnFarm)} sub={can("ruminants") ? `and ${fmtK(herd.length)} ruminants` : "layers, broilers and brooding"} />
        )}
        {can("money") || can("customers") ? (
          <Kpi label="Owed to the farm" value={fmtN(receivables)} sub={debtRows.length ? `${debtRows.length} ${debtRows.length === 1 ? "buyer" : "buyers"} on debt hold` : `${S.invoices.filter((v) => v.status === "pending").length} unpaid invoices`} color={debtRows.length ? "#b8610f" : "#111814"} />
        ) : null}
      </div>

      {divisions.length ? (
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {divisions.map((d) => {
            const done = doneToday(d.key);
            const profit = profitOf(d.key);
            return (
              <Link
                key={d.key}
                href={d.href}
                className={`flex flex-col gap-3.5 rounded-[14px] border bg-white p-4 transition-colors hover:bg-[#fbfcfb] ${d.bad ? "border-[1.5px] border-[#f3b9c4]" : "border-[#e8ecea]"}`}
              >
                <div className="flex items-center gap-2.5">
                  <Sticker name={d.sticker} size={34} />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#111814]">{d.label}</span>
                  {done !== undefined ? (
                    <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-medium ${done ? "bg-[#e2f5ec] text-[#0e8a5f]" : "bg-[#fdf0e3] text-[#b8610f]"}`}>{done ? "In" : "Due"}</span>
                  ) : null}
                </div>
                <div>
                  <div className="font-figure text-[22px] leading-[26px] text-[#111814]">
                    {d.figure} <span className="text-[13px] font-normal tracking-normal text-[#8d9893]">{d.unit}</span>
                  </div>
                  <div className={`mt-1 line-clamp-2 text-[12px] leading-4 ${d.bad ? "text-[#c7264b]" : "text-[#8d9893]"}`}>{d.line}</div>
                </div>
                {profit !== null ? (
                  <div className="mt-auto flex items-baseline justify-between border-t border-[#e8ecea] pt-2.5 text-[12px]">
                    <span className="text-[#8d9893]">Profit</span>
                    <span className={`font-data font-semibold ${profit < 0 ? "text-[#c7264b]" : "text-[#111814]"}`}>{money(profit)}</span>
                  </div>
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[1.6fr_1fr]">
        {can("money") || can("eggsales") ? (
          <Card className="px-5 py-[18px]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Money in, day by day</CardTitle>
                <div className="mt-0.5 text-[13px] text-[#8d9893]">Sales each day this month, and what was paid in</div>
              </div>
              <div className="flex items-center gap-4 text-[12px] text-[#5e6b66]">
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-[#9cc9c6]" /> Sales</span>
                <span className="flex items-center gap-1.5"><span className="h-0.5 w-3.5 bg-[#b8610f]" /> Paid in</span>
              </div>
            </div>
            <svg viewBox={`0 0 ${days.length * 24} 170`} preserveAspectRatio="none" className="mt-4 h-[170px] w-full" aria-label="Sales and money paid in each day this month">
              <path d={`M0 0.5H${days.length * 24}M0 85H${days.length * 24}M0 169.5H${days.length * 24}`} stroke="#eef1ef" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              {daySales.map((v, i) => (
                <rect key={i} x={i * 24 + 4} y={170 - (v / top) * 160} width={16} height={(v / top) * 160} rx={3} fill={i === days.length - 1 ? "#055a5b" : "#9cc9c6"}>
                  <title>{`${fmtD(days[i])}: ${fmtN(v)} sold, ${fmtN(dayIn[i])} paid in`}</title>
                </rect>
              ))}
              <polyline points={dayIn.map((v, i) => `${i * 24 + 12},${170 - (v / top) * 160}`).join(" ")} fill="none" stroke="#b8610f" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
            <div className="mt-2 flex justify-between text-[11px] text-[#8d9893]">
              <span>{fmtD(days[0])}</span>
              <span>Today</span>
            </div>
          </Card>
        ) : (
          <div />
        )}

        <Card className="px-5 py-[18px]">
          <div className="flex items-baseline justify-between">
            <CardTitle>Needs you</CardTitle>
            <span className="text-[12px] text-[#8d9893]">{attention.length ? `${attention.length} ${attention.length === 1 ? "thing" : "things"}` : "all clear"}</span>
          </div>
          <div className="mt-2.5">
            {attention.length === 0 ? <div className="border-t border-[#e8ecea] py-3 text-[13px] text-[#8d9893]">Nothing waiting. All clear.</div> : null}
            {attention.map((a) => (
              <Link key={a.text} href={a.href} className="flex items-center gap-3 border-t border-[#e8ecea] py-2.5 text-[13.5px] hover:bg-[#fbfcfb]">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ background: a.tone === "bad" ? "#fde8ec" : "#fdf0e3" }}>
                  <AlertTriangle size={14} style={{ color: ATT_ICON[a.tone] }} />
                </span>
                <span className="flex-1 text-[#111814]">{a.text}</span>
                <ChevronRight size={15} className="text-[#8d9893]" />
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card className="px-5 py-[18px]">
          <CardTitle>Recent activity</CardTitle>
          <div className="mt-2.5 flex flex-col">
            {acts.slice(0, 8).map((a, i) => (
              <div key={i} className="flex items-center gap-3 border-t border-[#e8ecea] py-[9px]">
                <div className="w-[52px] flex-shrink-0 text-xs tabular-nums text-[#8d9893]">{fmtD(a.d)}</div>
                <div className="flex-1 text-[13.5px]">{a.text}</div>
                <Badge label={a.tag} bg={toneBg[a.tone]} fg={toneFg[a.tone]} />
              </div>
            ))}
          </div>
        </Card>

        <div className="flex flex-col gap-3">
          <Card className="px-5 py-[18px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <CardTitle>Feed on hand</CardTitle>
              <span className="text-[12.5px] text-[#8d9893]">{fmtBags(allFeedKg, S.feedBagKg)} in all</span>
            </div>
            <div className="mt-2">
              {can("feed")
                ? finPos.map((p) => (
                    <div key={p.id} className="flex items-baseline justify-between border-t border-[#e8ecea] py-[7px] text-[13.5px]">
                      <span>
                        {p.name} <span className="text-[12px] text-[#8d9893]">at the mill</span>
                      </span>
                      <span className="font-data font-semibold">{fmtK(Math.max(0, p.bags))} bags</span>
                    </div>
                  ))
                : null}
              {feedStores.map((f) => (
                <div key={f.name} className="flex items-baseline justify-between border-t border-[#e8ecea] py-[7px] text-[13.5px]">
                  <span>
                    {f.name} store {f.cover ? <span className="text-[12px] text-[#8d9893]">about {f.cover} days</span> : null}
                  </span>
                  <span className="font-data font-semibold">{fmtBags(f.kg, S.feedBagKg)}</span>
                </div>
              ))}
            </div>
          </Card>

          {debtRows.length ? (
            <Card className="px-5 py-[18px]">
              <CardTitle>Blocking debt</CardTitle>
              <div className="mt-2.5">
                {debtRows.map((d) => (
                  <div key={d.name} className="flex items-center justify-between border-t border-[#e8ecea] py-[8px]">
                    <div>
                      <div className="text-[13.5px] font-medium">{d.name}</div>
                      <div className="text-xs text-[#8d9893]">{d.sub}</div>
                    </div>
                    <div className="text-[13.5px] font-semibold tabular-nums text-[#c7264b]">{d.owed}</div>
                  </div>
                ))}
              </div>
              <Note>Unpaid invoices from before this week block new portal orders.</Note>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
