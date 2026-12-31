/**
 * Pure derivations — the "nothing is stored" figures, computed from the
 * ledgers the layout loads from Postgres. Every function takes its ledgers
 * explicitly, so any one of them can later move into a SQL view unchanged.
 */

import type {
  Batch,
  BirdOut,
  Customer,
  Delivery,
  EggMove,
  EggOrder,
  FeedSale,
  FeedUse,
  House,
  Ingredient,
  InvItem,
  InvMove,
  Invoice,
  LayersFeedDelivery,
  ProdEntry,
  Product,
  Run,
  WaterLog,
} from "./types";
import { isDivisionBuyer } from "./divisions";

const DAY_MS = 24 * 60 * 60 * 1000;
/** YYYY-MM-DD shifted by whole days. */
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Newest first: by day, then the latest entered within a day. Tables list records this way. */
export const newestFirst = <T extends { date: string; id: number }>(rows: T[]) =>
  [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

/** What's still owed on an invoice. */
export const balance = (v: Pick<Invoice, "qty" | "price" | "paid">) => lineTotal(v) - v.paid;

/** Receivables: the outstanding balance across unpaid invoices. */
export const receivablesOf = (invoices: Invoice[]) =>
  invoices.filter((v) => v.status === "pending").reduce((a, v) => a + balance(v), 0);

export const fmtN = (n: number) => "₦" + Math.round(n).toLocaleString("en-US");
export const fmtK = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 0 });
/** An invoice quantity: crates and birds are whole, kilograms keep their decimals (1.6). */
export const fmtQty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** An invoice line's money, quantity × price to the whole naira (a kg quantity can have decimals). */
export const lineTotal = (v: { qty: number; price: number }) => Math.round(v.qty * v.price);
/** Eggs as crates and pieces: 2,088 → "69 crates 18 pcs" (eggs per crate from Settings). */
export const fmtEggs = (eggs: number, perCrate: number) => {
  const per = perCrate > 0 ? perCrate : 30;
  const n = Math.round(eggs);
  const sign = n < 0 ? "−" : "";
  const a = Math.abs(n);
  const crates = Math.floor(a / per);
  const pcs = a % per;
  if (!crates) return `${sign}${pcs} pcs`;
  return `${sign}${crates.toLocaleString("en-US")} crate${crates === 1 ? "" : "s"}${pcs ? ` ${pcs} pcs` : ""}`;
};

/** Kg as bags of feed: "12.5 bags" (to the half bag below 100). */
export const fmtBags = (kg: number, bagKg: number) => {
  const bags = bagKg > 0 ? kg / bagKg : 0;
  const shown = Math.abs(bags) >= 100 ? Math.round(bags) : Math.round(bags * 2) / 2;
  return `${shown.toLocaleString("en-US", { maximumFractionDigits: 1 })} bag${shown === 1 ? "" : "s"}`;
};

export const fmtD = (d: string) =>
  d.slice(8, 10) +
  " " +
  ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
    +d.slice(5, 7)
  ];

export type BadgeTone = { bg: string; fg: string };
export function stBadge(s: string): BadgeTone {
  if (s === "paid" || s === "fulfilled" || s === "in-stock" || s === "active")
    return { bg: "#e2f0ed", fg: "#016559" };
  if (s === "pending" || s === "low") return { bg: "#fcf2de", fg: "#9a6a12" };
  return { bg: "#fbeae7", fg: "#c7402f" };
}

/** v_feed_ingredient_stock — deliveries add, run lines consume. */
export function ingredientPositions(
  ingredients: Ingredient[],
  deliveries: Delivery[],
  runs: Run[]
) {
  return ingredients.map((ing) => {
    const del = deliveries.filter((d) => d.ing === ing.id);
    const recv = del.reduce((a, d) => a + d.kg, 0);
    const spend = del.reduce((a, d) => a + d.kg * d.price, 0);
    let used = 0;
    runs.forEach((r) =>
      r.lines.forEach((l) => {
        if (l[0] === ing.id) used += l[1];
      })
    );
    const onHand = recv - used;
    const st = onHand <= 0 ? "out" : onHand < ing.reorder ? "low" : "in-stock";
    return { ...ing, recv, used, onHand, avg: recv ? spend / recv : 0, st };
  });
}

/** v_run_costing — charged, material cost, yield, from each run's own lines. */
export function runPositions(runs: Run[], products: Product[]) {
  return runs.map((r) => {
    const charged = r.lines.reduce((a, l) => a + l[1], 0);
    const cost = r.lines.reduce((a, l) => a + l[1] * l[2], 0);
    return {
      ...r,
      charged,
      cost,
      yieldPct: charged ? (100 * r.output) / charged : 0,
      pname: products.find((p) => p.id === r.product)?.name ?? "—",
    };
  });
}

/** v_feed_finished_stock — runs add, sales subtract in the product's bag size. */
export function finishedPositions(
  products: Product[],
  runs: Run[],
  feedSales: FeedSale[]
) {
  return products.map((p) => {
    const produced = runs
      .filter((r) => r.product === p.id)
      .reduce((a, r) => a + r.output, 0);
    const soldBags = feedSales
      .filter((s) => s.product === p.id)
      .reduce((a, s) => a + s.bags, 0);
    const onHandKg = produced - soldBags * p.bag;
    return { ...p, produced, soldBags, onHandKg, bags: Math.floor(onHandKg / p.bag) };
  });
}

/** v_egg_stock — graded in − non-sale outs − crates sold. */
export function eggStock(movements: EggMove[], invoices: Invoice[]) {
  // Pending and rejected write-offs don't touch stock.
  const moved = movements
    .filter((m) => m.status === "approved")
    .reduce((a, m) => a + (m.type === "in" ? m.crates : -m.crates), 0);
  const sold = invoices
    .filter((v) => v.product === "Eggs (crates)")
    .reduce((a, v) => a + v.qty, 0);
  return moved - sold;
}

/** v_customer_blocking_debt — pending invoices from before the current week. */
export function blockingDebt(
  invoices: Invoice[],
  weekStart: string
): Record<number, number> {
  const debt: Record<number, number> = {};
  invoices.forEach((v) => {
    if (v.status === "pending" && v.cust && v.date < weekStart)
      debt[v.cust] = (debt[v.cust] || 0) + balance(v);
  });
  return debt;
}

/** v_customer_week_usage — crates claimed this week (declined don't count). */
export function weekUsage(
  orders: EggOrder[],
  weekStart: string
): Record<number, number> {
  const usage: Record<number, number> = {};
  orders.forEach((o) => {
    if (o.status !== "declined" && o.date >= weekStart)
      usage[o.cust] = (usage[o.cust] || 0) + o.crates;
  });
  return usage;
}

/** v_inventory_position — receipts − consumption per item. */
export function inventoryPositions(invItems: InvItem[], invMoves: InvMove[]) {
  return invItems.map((it) => {
    const mv = invMoves.filter((m) => m.item === it.id);
    const recv = mv.filter((m) => m.from === null).reduce((a, m) => a + m.qty, 0);
    const used = mv.filter((m) => m.to === null).reduce((a, m) => a + m.qty, 0);
    const onHand = recv - used;
    const st = onHand <= 0 ? "out" : onHand < it.reorder ? "low" : "in-stock";
    return { ...it, onHand, st, value: onHand * it.cost };
  });
}

/** Stock at one location: what moved in, less what moved out (or was used). */
export function locationPositions(invItems: InvItem[], invMoves: InvMove[], loc: string) {
  return invItems.map((it) => {
    const mv = invMoves.filter((m) => m.item === it.id);
    const inn = mv.filter((m) => m.to === loc).reduce((a, m) => a + m.qty, 0);
    const out = mv.filter((m) => m.from === loc).reduce((a, m) => a + m.qty, 0);
    const onHand = inn - out;
    const st = onHand <= 0 ? "out" : onHand < it.reorder ? "low" : "in-stock";
    return { ...it, onHand, st, value: onHand * it.cost };
  });
}

/** Customer aggregates: owed, lifetime, weekly usage, debt hold. */
export function customerAggregates(
  customers: Customer[],
  invoices: Invoice[],
  orders: EggOrder[],
  weekStart: string
) {
  const debt = blockingDebt(invoices, weekStart);
  const usage = weekUsage(orders, weekStart);
  return customers.map((c) => {
    const inv = invoices.filter((v) => v.cust === c.id);
    const owed = inv
      .filter((v) => v.status === "pending")
      .reduce((a, v) => a + balance(v), 0);
    const lifetime = inv.reduce((a, v) => a + lineTotal(v), 0);
    return { ...c, owed, lifetime, used: usage[c.id] || 0, hold: !!debt[c.id] };
  });
}

/** Birds laying today: active batches whose "in lay" date has come. */
/**
 * Birds laying on a day: flocks marked in lay, and flocks whose halls had
 * eggs collected in the two weeks before — a laying flock counts even if
 * nobody set its laying date.
 */
export function activeBirds(batches: Batch[], today: string, prodLog: ProdEntry[] = []) {
  const since = addDays(today, -13);
  const recent = prodLog.filter((p) => p.date >= since && p.date <= today && p.eggs > 0);
  const halls = new Set(recent.map((p) => p.house));
  const flocks = new Set(recent.flatMap((p) => (p.batch ? [p.batch] : [])));
  return batches
    .filter(
      (b) =>
        b.st === "active" &&
        ((b.inLay && b.inLay <= today) || flocks.has(b.batch) || b.placements.some((pl) => halls.has(pl.house)))
    )
    .reduce((a, b) => a + b.birds - b.mortality, 0);
}

/** % production on the latest day eggs were recorded (today once anything's in). */
export function latestProduction(batches: Batch[], prodLog: ProdEntry[], today: string) {
  const day = prodLog.reduce((a, p) => (p.date <= today && p.date > a ? p.date : a), "");
  if (!day) return null;
  const eggs = prodLog.filter((p) => p.date === day).reduce((a, p) => a + p.eggs, 0);
  const birds = activeBirds(batches, day, prodLog);
  return { day, eggs, birds, pct: birds ? (100 * eggs) / birds : null };
}

/** Cracked eggs kept for sale: cracked at collection and found at sorting, less crates of them sold. */
export function crackedInStore(prodLog: ProdEntry[], invoices: Invoice[], perCrate: number, moves: EggMove[]) {
  const cracked =
    prodLog.reduce((a, p) => a + p.cracked, 0) +
    moves.filter((m) => m.status === "approved").reduce((a, m) => a + m.cracked, 0);
  const sold = invoices.filter((v) => v.product === "Cracked eggs").reduce((a, v) => a + v.qty, 0);
  return cracked - sold * perCrate;
}

/** Opening-stock crates were never collected through the app. */
const OPENING = "opening stock";

/**
 * Good eggs collected but not yet sorted: Σ(good − withheld) − crates
 * graded × eggs per crate − eggs found cracked at sorting. It should stay
 * below a day or two's laying.
 */
export function ungradedEggs(prodLog: ProdEntry[], moves: EggMove[], perCrate: number) {
  const good = prodLog.reduce((a, p) => a + p.eggs - p.cracked - p.rejects - p.withheld, 0);
  const sorted = moves.filter((m) => m.type === "in" && m.status === "approved" && m.reason !== OPENING);
  return good - sorted.reduce((a, m) => a + m.crates * perCrate + m.cracked, 0);
}

/** Average good eggs a day over the last 7 days (for "is ungraded too high?"). */
export function dailyGoodEggs(prodLog: ProdEntry[], today: string) {
  const from = addDays(today, -6);
  const recent = prodLog.filter((p) => p.date >= from && p.date <= today);
  const days = new Set(recent.map((p) => p.date)).size;
  return days ? recent.reduce((a, p) => a + p.eggs - p.cracked - p.rejects - p.withheld, 0) / days : 0;
}

/** Non-sale outs as a share of crates graded in (approved, all time). */
export function writeOffShare(moves: EggMove[]) {
  const ok = moves.filter((m) => m.status === "approved");
  const graded = ok.filter((m) => m.type === "in").reduce((a, m) => a + m.crates, 0);
  const out = ok.filter((m) => m.type === "out").reduce((a, m) => a + m.crates, 0);
  return graded ? out / graded : 0;
}

/** Houses whose eggs are withheld on a day (a drug given by then), and until when. */
export function withdrawals(
  vaccinations: { date: string; house: string; withdrawalUntil?: string }[],
  medications: { date: string; house?: string; withdrawalUntil?: string }[],
  today: string
) {
  const until = new Map<string, string>();
  for (const r of [...vaccinations, ...medications]) {
    if (r.house && r.withdrawalUntil && r.date <= today && r.withdrawalUntil >= today) {
      if ((until.get(r.house) ?? "") < r.withdrawalUntil) until.set(r.house, r.withdrawalUntil);
    }
  }
  return until;
}

/** Outstanding balances by age of invoice: this week, 8–30, 31–60, over 60 days. */
export function receivablesAging(invoices: Invoice[], today: string) {
  const buckets = { current: 0, d30: 0, d60: 0, over60: 0 };
  const t = Date.parse(today);
  for (const v of invoices) {
    if (v.status !== "pending") continue;
    const owed = lineTotal(v) - v.paid;
    const age = (t - Date.parse(v.date)) / 86_400_000;
    if (age <= 7) buckets.current += owed;
    else if (age <= 30) buckets.d30 += owed;
    else if (age <= 60) buckets.d60 += owed;
    else buckets.over60 += owed;
  }
  return buckets;
}

/**
 * Feed cost per crate for a period: feed used × the average cost per kg of
 * all feed Layers has received (bought in, and from the mill at its price)
 * ÷ crates graded in the period.
 */
export function feedCostPerCrate(
  o: {
    external: LayersFeedDelivery[];
    feedSales: FeedSale[];
    products: Product[];
    feedUse: FeedUse[];
    moves: EggMove[];
  },
  from: string,
  to: string
) {
  let kg = 0;
  let cost = 0;
  for (const d of o.external) {
    kg += d.kg;
    cost += d.kg * d.pricePerKg;
  }
  for (const s of o.feedSales) {
    if (s.channel !== "internal" || s.buyer.trim().toLowerCase() !== "layers") continue;
    const bag = o.products.find((p) => p.id === s.product)?.bag ?? 0;
    kg += s.bags * bag;
    cost += s.bags * s.price;
  }
  const perKg = kg ? cost / kg : 0;
  const used = o.feedUse.filter((u) => u.date >= from && u.date <= to).reduce((a, u) => a + u.kg, 0);
  const crates = o.moves
    .filter((m) => m.type === "in" && m.status === "approved" && m.reason !== OPENING && m.date >= from && m.date <= to)
    .reduce((a, m) => a + m.crates, 0);
  return { perKg, used, crates, perCrate: crates ? (used * perKg) / crates : 0 };
}

export function todaysEggs(prodLog: ProdEntry[], today: string) {
  return prodLog.filter((p) => p.date === today).reduce((a, p) => a + p.eggs, 0);
}

/** House occupancy — derived from the batches assigned to each house. */
export function houseOccupancy(houses: House[], batches: Batch[]) {
  return houses.map((h) => {
    const assigned = batches.filter(
      (b) => b.st === "active" && b.placements.some((p) => p.house === h.code)
    );
    const birds = assigned.reduce((a, b) => a + (b.placements.find((p) => p.house === h.code)?.birds ?? 0), 0);
    return {
      ...h,
      birds,
      batch: assigned.map((b) => b.batch).join(", ") || "—",
      utilisation: h.capacity ? (100 * birds) / h.capacity : 0,
    };
  });
}

/** Layers feed position: external deliveries + mill internal sales − use. */
export function layersFeedPosition(
  external: LayersFeedDelivery[],
  feedSales: FeedSale[],
  products: Product[],
  feedUse: FeedUse[],
  today: string
) {
  const externalKg = external.reduce((a, d) => a + d.kg, 0);
  const fromMill = feedSales
    .filter((s) => s.channel === "internal" && isDivisionBuyer(s.buyer, "layers"))
    .reduce(
      (a, s) => a + s.bags * (products.find((p) => p.id === s.product)?.bag ?? 0),
      0
    );
  const used = feedUse.reduce((a, u) => a + u.kg, 0);
  const stockKg = externalKg + fromMill - used;
  const usedToday = feedUse
    .filter((u) => u.date === today)
    .reduce((a, u) => a + u.kg, 0);
  // Cover is judged on the last 7 days' pace, not the all-time average.
  const weekAgo = addDays(today, -6);
  const recent = feedUse.filter((u) => u.date >= weekAgo && u.date <= today);
  const recentDays = new Set(recent.map((u) => u.date)).size;
  const dailyAvg = recentDays ? recent.reduce((a, u) => a + u.kg, 0) / recentDays : 0;
  return {
    external: externalKg,
    fromMill,
    used,
    stockKg,
    usedToday,
    daysCover: dailyAvg > 0 ? Math.floor(Math.max(0, stockKg) / dailyAvg) : 0,
  };
}

/**
 * "What can I make?" — the recipe derives from each product's LATEST run;
 * current ingredient stock caps the batch; the tightest ingredient is the
 * bottleneck.
 */
export function capacityPositions(
  products: Product[],
  runs: Run[],
  ingredients: Ingredient[],
  deliveries: Delivery[]
) {
  const ingPos = ingredientPositions(ingredients, deliveries, runs);
  return products
    .map((p) => {
      const latest = [...runs]
        .filter((r) => r.product === p.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
      if (!latest) return null;
      const charged = latest.lines.reduce((a, l) => a + l[1], 0);
      const lines = latest.lines.map(([ingId, kg]) => {
        const share = kg / charged;
        const onHand = ingPos.find((i) => i.id === ingId)?.onHand ?? 0;
        return {
          ing: ingredients.find((i) => i.id === ingId)!,
          sharePct: 100 * share,
          onHand,
          allows: share > 0 ? Math.max(0, onHand) / share : Infinity,
        };
      });
      const maxMixKg = Math.min(...lines.map((l) => l.allows));
      const bottleneck = lines.find((l) => l.allows === maxMixKg)?.ing.name ?? "—";
      return {
        product: p,
        sourceRun: latest.run,
        lines,
        maxMixKg,
        bags: Math.floor(maxMixKg / p.bag),
        bottleneck,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);
}

/**
 * Each flock's figures for a period — eggs, feed, water and birds out —
 * overall and house by house, so flocks can be compared, not just pens.
 * `henDays` adds up the birds alive on each day eggs were recorded (birds
 * now, plus those that left on or after that day), so `pct` — % production,
 * eggs ÷ hen-days — isn't thrown off by birds lost since. `unlinked` is what
 * was recorded without a flock.
 */
/** Days old on a day; null before it arrived. */
export const ageOn = (b: Pick<Batch, "received" | "ageOnArrival">, day: string) =>
  day >= b.received ? b.ageOnArrival + Math.round((Date.parse(day) - Date.parse(b.received)) / 86_400_000) : null;

/** A flock's age the way the farm reports it: "134 wks 5 dys". */
export function fmtAge(days: number) {
  const weeks = Math.floor(days / 7);
  const rest = days % 7;
  const parts = [
    weeks ? `${weeks} ${weeks === 1 ? "wk" : "wks"}` : "",
    rest || !weeks ? `${rest} ${rest === 1 ? "dy" : "dys"}` : "",
  ];
  return parts.filter(Boolean).join(" ");
}

export function flockStats(
  d: {
    batches: Batch[];
    prodLog: ProdEntry[];
    feedUse: FeedUse[];
    waterLogs: WaterLog[];
    birdOuts: BirdOut[];
  },
  from: string,
  to: string
) {
  const inP = (x: { date: string }) => x.date >= from && x.date <= to;
  const prod = d.prodLog.filter(inP);
  const feed = d.feedUse.filter(inP);
  const water = d.waterLogs.filter(inP);
  const outs = d.birdOuts.filter(inP);
  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);
  const figures = (p: ProdEntry[], f: FeedUse[], w: WaterLog[], o: BirdOut[]) => ({
    eggs: sum(p, (x) => x.eggs),
    rejects: sum(p, (x) => x.cracked + x.rejects),
    good: sum(p, (x) => x.eggs - x.cracked - x.rejects - x.withheld),
    eggDays: new Set(p.map((x) => x.date)).size,
    feedKg: sum(f, (x) => x.kg),
    feedDays: new Set(f.map((x) => x.date)).size,
    litres: sum(w, (x) => x.litres),
    died: sum(o.filter((x) => x.reason === "died"), (x) => x.birds),
    culled: sum(o.filter((x) => x.reason === "culled"), (x) => x.birds),
    sold: sum(o.filter((x) => x.reason === "sold"), (x) => x.birds),
  });
  // Birds alive at the start of each day eggs were recorded, added up.
  const henDays = (p: ProdEntry[], birdsNow: number, out: BirdOut[]) =>
    [...new Set(p.map((x) => x.date))].reduce(
      (a, day) => a + birdsNow + sum(out.filter((o) => o.date >= day), (o) => o.birds),
      0
    );
  const pctOf = (eggs: number, hens: number) => (hens > 0 ? (100 * eggs) / hens : null);
  const flocks = d.batches
    .map((b) => {
      const p = prod.filter((x) => x.batch === b.batch);
      const f = feed.filter((x) => x.batch === b.batch);
      const w = water.filter((x) => x.batch === b.batch);
      const o = outs.filter((x) => x.batch === b.batch);
      const houses = [...new Set([...p, ...f, ...w, ...o].flatMap((x) => (x.house ? [x.house] : [])))].sort();
      const allOut = d.birdOuts.filter((x) => x.batch === b.batch);
      const hens = henDays(p, b.birds - b.mortality, allOut);
      return {
        batch: b.batch,
        breed: b.breed,
        status: b.st,
        placed: b.birds,
        birdsNow: b.st === "active" ? b.birds - b.mortality : 0,
        /** Days old on the period's last day; unknown once closed or before it arrived. */
        ageDays: b.st === "active" ? ageOn(b, to) : null,
        ...figures(p, f, w, o),
        henDays: hens,
        pct: pctOf(sum(p, (x) => x.eggs), hens),
        byHouse: houses.map((h) => {
          const here = <T extends { house?: string }>(rows: T[]) => rows.filter((x) => x.house === h);
          const birds = b.placements.find((x) => x.house === h)?.birds ?? 0;
          const houseHens = birds ? henDays(here(p), birds, here(allOut)) : 0;
          return {
            house: h,
            birds,
            ...figures(here(p), here(f), here(w), here(o)),
            henDays: houseHens,
            pct: pctOf(sum(here(p), (x) => x.eggs), houseHens),
          };
        }),
      };
    })
    .filter((f) => f.status === "active" || f.eggs || f.feedKg || f.litres || f.died || f.culled || f.sold);
  const eggs = sum(prod, (x) => x.eggs);
  const linkedEggs = sum(flocks, (f) => f.eggs);
  const hens = sum(flocks, (f) => f.henDays);
  return {
    flocks,
    /** All eggs in the period, linked or not — what each flock's share is of. */
    totalEggs: eggs,
    /** % production across the flocks, weighted by birds. */
    overallPct: pctOf(linkedEggs, hens),
    unlinked: {
      eggs: sum(prod.filter((x) => !x.batch), (x) => x.eggs),
      feedKg: sum(feed.filter((x) => !x.batch), (x) => x.kg),
      litres: sum(water.filter((x) => !x.batch), (x) => x.litres),
    },
  };
}

/**
 * Feed on hand by type (a mill product), from what came in and what was
 * used; entries from before types were kept show as "Not specified".
 */
export function feedByType(
  products: Product[],
  came: { product?: number; kg: number }[],
  used: { product?: number; kg: number }[]
) {
  const keys = [...new Set([...came, ...used].map((x) => x.product ?? null))];
  const of = (rows: { product?: number; kg: number }[], k: number | null) =>
    rows.filter((x) => (x.product ?? null) === k).reduce((a, x) => a + x.kg, 0);
  return keys
    .map((k) => ({
      id: k,
      name: k === null ? "Not specified" : (products.find((p) => p.id === k)?.name ?? "—"),
      in: of(came, k),
      used: of(used, k),
      stock: of(came, k) - of(used, k),
    }))
    .sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : a.name.localeCompare(b.name)));
}

/** What a division received from the mill, as kg of each product. */
export const millFeed = (feedSales: FeedSale[], products: Product[], division: "layers" | "broilers" | "brooding" | "ruminants" | "fish") =>
  feedSales
    .filter((s) => s.channel === "internal" && isDivisionBuyer(s.buyer, division))
    .map((s) => ({ product: s.product, kg: s.bags * (products.find((p) => p.id === s.product)?.bag ?? 0) }));
