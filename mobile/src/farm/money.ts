import { canSee } from "@farm/access";
import { balance, blockingDebt, fmtN, receivablesOf } from "@farm/erp/derive";
import { divisionSummary, monthlySummary } from "@farm/erp/finance";
import type { ErpData } from "@farm/erp/types";

import type { StickerName } from "@/components/sticker";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = MONTHS.map((m) => m.slice(0, 3));

/** Naira, with a proper minus for a loss. */
export const fmtMoney = (n: number) => (n < 0 ? `−${fmtN(-n)}` : fmtN(n));
/** ₦1.15m, ₦581k: for chart labels and small figures. */
export const fmtShort = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `₦${+(a / 1e6).toFixed(2)}m` : a >= 1e3 ? `₦${Math.round(a / 1e3)}k` : `₦${Math.round(a)}`;
  return n < 0 ? `−${s}` : s;
};

export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1];
export const monthShort = (month: string) => SHORT[Number(month.slice(5, 7)) - 1];
/** The month `n` months before `month` ("2026-12", 1 → "2026-11"). */
export const monthBefore = (month: string, n = 1) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

export type DivisionKey = "layers" | "broilers" | "brooding" | "fish" | "ruminants";
export const DIVISIONS: Record<DivisionKey, { label: string; sticker: StickerName }> = {
  layers: { label: "Layers", sticker: "egg" },
  broilers: { label: "Broilers", sticker: "chick" },
  brooding: { label: "Brooding", sticker: "brooding" },
  fish: { label: "Fish", sticker: "fish" },
  ruminants: { label: "Ruminants", sticker: "cow" },
};

/**
 * A month's books across the farm, worked out as the website's Finance does:
 * Layers from the monthly summary (laying flocks and growers), the other
 * divisions from their own summary. Null for those who don't see Finance.
 */
export function farmMonth(S: ErpData, month: string) {
  if (!canSee(S.viewer.grants, "finance")) return null;
  const layers = monthlySummary(S, month);
  const others = divisionSummary(S, month);
  const growers = layers.growing.length ? layers.growers : { sales: 0, feedCost: 0, costs: 0, net: 0 };
  const divisions = [
    { key: "layers" as DivisionKey, sales: layers.totals.sales + growers.sales, costs: layers.totals.costs + growers.costs, net: layers.totals.net + growers.net },
    ...others.rows.map((r) => ({ key: r.unit as DivisionKey, sales: r.sales, costs: r.feedCost + r.expenses, net: r.net })),
  ].filter((d) => canSee(S.viewer.grants, d.key) && (d.key === "layers" || d.sales || d.costs || hasStock(S, d.key)));

  const sales = divisions.reduce((a, d) => a + d.sales, 0);
  const costs = divisions.reduce((a, d) => a + d.costs, 0);
  const feed = layers.totals.feedCost + growers.feedCost + others.rows.reduce((a, r) => a + r.feedCost, 0);
  // Layers' other costs by category, then each division's own expenses.
  const costLines = [
    { label: "Feed", amount: feed },
    ...[...layers.farmCosts, ...(layers.growing.length ? layers.growerCosts : [])],
    ...others.rows.filter((r) => r.expenses).map((r) => ({ label: `${r.label} expenses`, amount: r.expenses })),
  ];
  const merged = new Map<string, number>();
  for (const l of costLines) if (l.amount) merged.set(l.label, (merged.get(l.label) ?? 0) + l.amount);
  return {
    month,
    sales,
    costs,
    net: sales - costs,
    divisions,
    salesBy: divisions.filter((d) => d.sales > 0).map((d) => ({ label: DIVISIONS[d.key].label, amount: d.sales })).sort((a, b) => b.amount - a.amount),
    costsBy: [...merged].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount),
  };
}

/** Whether a division has anything on the farm (so it shows even in a quiet month). */
function hasStock(S: ErpData, key: DivisionKey) {
  if (key === "fish") return S.fishBatches.some((b) => b.st === "active");
  if (key === "ruminants") return S.animals.some((a) => a.status === "active");
  return S.broilerBatches.some((b) => b.st === "active" && (b.unit ?? "broilers") === key);
}

/** Profit for each of the last `n` months, oldest first. */
export function profitByMonth(S: ErpData, n: number) {
  const now = S.today.slice(0, 7);
  return Array.from({ length: n }, (_, i) => monthBefore(now, n - 1 - i)).map((month) => {
    const m = farmMonth(S, month);
    return { month, sales: m?.sales ?? 0, costs: m?.costs ?? 0, net: m?.net ?? 0 };
  });
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Everyone who owes the farm: how much, since when, and whether they're on debt hold. */
export function owedList(S: ErpData) {
  const hold = blockingDebt(S.invoices, S.weekStart);
  const by = new Map<string, { cust: number | null; name: string; owed: number; oldest: string; invoices: number }>();
  for (const v of S.invoices) {
    const left = balance(v);
    if (v.status !== "pending" || left <= 0) continue;
    const key = v.cust !== null ? `c${v.cust}` : `w${v.name}`;
    const was = by.get(key);
    by.set(key, {
      cust: v.cust,
      name: v.cust !== null ? (S.customers.find((c) => c.id === v.cust)?.name ?? v.name) : v.name,
      owed: (was?.owed ?? 0) + left,
      oldest: was && was.oldest < v.date ? was.oldest : v.date,
      invoices: (was?.invoices ?? 0) + 1,
    });
  }
  const rows = [...by.values()]
    .map((r) => ({ ...r, days: daysBetween(r.oldest, S.today), onHold: r.cust !== null && !!hold[r.cust] }))
    .sort((a, b) => b.owed - a.owed);
  const band = (lo: number, hi: number) => rows.filter((r) => r.days >= lo && r.days < hi).reduce((a, r) => a + r.owed, 0);
  return {
    total: receivablesOf(S.invoices),
    rows,
    onHold: rows.filter((r) => r.onHold).length,
    bands: [
      { label: "Under 30 days", amount: band(0, 30) },
      { label: "30–60 days", amount: band(30, 60) },
      { label: "Over 60 days", amount: band(60, Infinity) },
    ],
  };
}
