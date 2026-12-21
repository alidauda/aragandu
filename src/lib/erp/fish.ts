/**
 * Fish: fingerlings stocked in a pond and grown out to harvest. What matters
 * is weight — the average from sampling, the biomass (all the fish in a pond
 * together), feed per kg gained (FCR) and how many survive — and the water,
 * which decides all of it.
 */
import { addDays } from "./derive";
import { isDivisionBuyer } from "./divisions";
import type { ErpData, FishBatch, FishWater } from "./types";

/** What the farm raises, and how each is named on invoices. */
export const FISH_SPECIES = [
  { key: "catfish", label: "Catfish", one: "Catfish" },
  { key: "tilapia", label: "Tilapia", one: "Tilapia" },
  { key: "heterotis", label: "Heterotis", one: "Heterotis" },
  { key: "other", label: "Other", one: "Fish" },
] as const;
export const fishSpeciesOf = (key: string) => FISH_SPECIES.find((s) => s.key === key) ?? FISH_SPECIES[3];
/** Every invoice product that's Fish's business. */
export const FISH_PRODUCTS: string[] = FISH_SPECIES.map((s) => s.one);

export const POND_KINDS = [
  { key: "earthen", label: "Earthen pond" },
  { key: "concrete", label: "Concrete pond" },
  { key: "tank", label: "Tank (plastic or tarpaulin)" },
] as const;
export const pondKindLabel = (k: string) => POND_KINDS.find((p) => p.key === k)?.label ?? k;

export const FISH_TREATMENTS = [
  { key: "treatment", label: "Medication" },
  { key: "salt", label: "Salt or lime" },
  { key: "probiotic", label: "Probiotic or vitamins" },
] as const;

/** A weight in grams: "350 g", or kg from a kilo up: "1.2 kg". */
export const fmtG = (g: number | null | undefined) =>
  g === null || g === undefined ? "—" : g >= 1000 ? `${(g / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} kg` : `${Math.round(g).toLocaleString("en-US")} g`;

const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);

type Records = Pick<ErpData, "fishDaily" | "fishSales">;

/** Fish in a batch now: stocked, less deaths and fish sold. */
export function fishAlive(b: Pick<FishBatch, "batch" | "fish">, d: Records) {
  const mine = <T extends { batch: string }>(rows: T[]) => rows.filter((r) => r.batch === b.batch);
  return b.fish - sum(mine(d.fishDaily), (r) => r.died) - sum(mine(d.fishSales), (s) => s.fish);
}

/** Days since stocking, to `day`. */
export const daysIn = (b: Pick<FishBatch, "stocked">, day: string) =>
  Math.max(0, Math.round((Date.parse(day) - Date.parse(b.stocked)) / 86_400_000));

/** Each batch from stocking to now: survival, average weight, biomass, growth and feed conversion. */
export function fishStats(d: Pick<ErpData, "fishBatches" | "fishDaily" | "fishSales" | "fishSamplings">, today: string) {
  return d.fishBatches.map((b) => {
    const mine = <T extends { batch: string }>(rows: T[]) => rows.filter((r) => r.batch === b.batch);
    const daily = mine(d.fishDaily);
    const sales = mine(d.fishSales);
    const samples = mine(d.fishSamplings)
      .filter((s) => s.fish > 0)
      .sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id);
    const died = sum(daily, (r) => r.died);
    const soldFish = sum(sales, (s) => s.fish);
    const soldKg = sum(sales, (s) => s.kg);
    const alive = b.fish - died - soldFish;
    const last = samples.at(-1);
    // Grams per fish: the last sample, or the stocking weight before any.
    const weightG = last ? (1000 * last.kg) / last.fish : b.startWeightG;
    const biomassKg = (alive * weightG) / 1000;
    const feedKg = sum(daily, (r) => r.feedKg);
    const gainedKg = biomassKg + soldKg - (b.fish * b.startWeightG) / 1000;
    const end = b.st === "closed" && b.closedAt ? b.closedAt : today;
    const days = daysIn(b, last && b.st === "active" ? last.date : end);
    return {
      batch: b.batch,
      species: b.species,
      pond: b.pond,
      status: b.st,
      stocked: b.stocked,
      placed: b.fish,
      ageDays: daysIn(b, end),
      alive,
      died,
      soldFish,
      soldKg,
      /** Null until a sample is weighed. */
      sampledG: last ? weightG : null,
      sampledOn: last?.date,
      weightG,
      biomassKg,
      feedKg,
      /** Feed per kg of fish gained; null before there's a gain to divide by. */
      fcr: feedKg > 0 && gainedKg > 0 && last ? feedKg / gainedKg : null,
      survival: b.fish ? (100 * (b.fish - died)) / b.fish : 0,
      /** Grams a fish has put on per day since stocking. */
      growthGPerDay: last && days > 0 ? (weightG - b.startWeightG) / days : null,
      samples: samples.map((s) => ({ date: s.date, g: (1000 * s.kg) / s.fish })),
    };
  });
}

/** Fish's feed: bought in and from the mill, less what was fed. */
export function fishFeedPosition(d: Pick<ErpData, "broilerFeedDeliveries" | "feedSales" | "products" | "fishDaily">, today: string) {
  const external = sum(d.broilerFeedDeliveries.filter((x) => x.unit === "fish"), (x) => x.kg);
  const fromMill = sum(
    d.feedSales.filter((s) => s.channel === "internal" && isDivisionBuyer(s.buyer, "fish")),
    (s) => s.bags * (d.products.find((p) => p.id === s.product)?.bag ?? 0)
  );
  const used = sum(d.fishDaily, (r) => r.feedKg);
  const stockKg = external + fromMill - used;
  const weekAgo = addDays(today, -6);
  const recent = d.fishDaily.filter((r) => r.date >= weekAgo && r.date <= today && r.feedKg > 0);
  const recentDays = new Set(recent.map((r) => r.date)).size;
  const dailyAvg = recentDays ? sum(recent, (r) => r.feedKg) / recentDays : 0;
  return {
    external,
    fromMill,
    used,
    stockKg,
    usedToday: sum(d.fishDaily.filter((r) => r.date === today), (r) => r.feedKg),
    daysCover: dailyAvg > 0 ? Math.floor(Math.max(0, stockKg) / dailyAvg) : 0,
  };
}

/**
 * What a water reading says, for warm-water fish like catfish and tilapia:
 * oxygen 5 mg/L or more, pH 6.5–8.5, 25–32 °C, ammonia under 0.5 mg/L.
 * Below 3 mg/L oxygen or over 1 mg/L ammonia fish die: that's "bad".
 */
export function waterIssues(w: Pick<FishWater, "tempC" | "ph" | "oxygen" | "ammonia">) {
  const out: { tone: "bad" | "warn"; text: string }[] = [];
  if (w.oxygen !== undefined) {
    if (w.oxygen < 3) out.push({ tone: "bad", text: `Oxygen ${w.oxygen} mg/L — dangerously low` });
    else if (w.oxygen < 5) out.push({ tone: "warn", text: `Oxygen ${w.oxygen} mg/L — low` });
  }
  if (w.ph !== undefined && (w.ph < 6.5 || w.ph > 8.5)) out.push({ tone: w.ph < 6 || w.ph > 9 ? "bad" : "warn", text: `pH ${w.ph} — ${w.ph < 6.5 ? "too acid" : "too alkaline"}` });
  if (w.tempC !== undefined && (w.tempC < 25 || w.tempC > 32)) out.push({ tone: w.tempC < 20 || w.tempC > 35 ? "bad" : "warn", text: `${w.tempC} °C — too ${w.tempC < 25 ? "cold" : "warm"}` });
  if (w.ammonia !== undefined) {
    if (w.ammonia > 1) out.push({ tone: "bad", text: `Ammonia ${w.ammonia} mg/L — dangerous` });
    else if (w.ammonia >= 0.5) out.push({ tone: "warn", text: `Ammonia ${w.ammonia} mg/L — high` });
  }
  return out;
}

/** Each pond's latest water reading. */
export const latestWater = (water: FishWater[], pond: string) =>
  water.filter((w) => w.pond === pond).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
