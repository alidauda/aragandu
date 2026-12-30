"use client";

import Link from "next/link";
import { useState } from "react";

import { fmtKg } from "@/lib/erp/broilers";
import { addDays, feedByType, fmtD, fmtK, millFeed } from "@/lib/erp/derive";
import { fishFeedPosition, fishSpeciesOf, fishStats, fmtG, waterIssues } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import type { FishWater } from "@/lib/erp/types";
import { Card, DeleteButton, Entry, Note, Recorded, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { DayField, DayInput, Drawer, FieldRow, FormError, SelectField, TextField } from "@/components/erp/Drawer";
import { feedTypeName } from "@/components/erp/FeedTypes";
import { EditFishDaily } from "@/components/erp/EditEntry";

const num = (v: string | undefined) => (v && v.trim() ? Number(v) : 0);
const box = "h-[46px] w-full rounded-[10px] border border-[#d7dddb] bg-white px-3.5 text-[20px] font-semibold tabular-nums text-[#111814] outline-none placeholder:font-normal placeholder:text-[#b3bcb8] focus:border-[#055a5b] focus:ring-[3px] focus:ring-[#e4f0ef] disabled:bg-[#f4f6f5]";
const select = "h-[46px] w-full rounded-[10px] border border-[#d7dddb] bg-white px-3 text-[14px] text-[#111814] outline-none focus:border-[#055a5b] disabled:bg-[#f4f6f5]";
const label = "text-[12.5px] text-[#8d9893]";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Monday, 21 December" */
const longDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
/** The time a reading was entered, on the farm's clock. */
const timeOf = (at?: string) => (at ? new Date(at).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" }) : "");

/** The pond icon: a fish in a pond. */
function PondIcon() {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-[11px] border border-[#e8ecea] bg-white shadow-[0_1px_2px_rgba(17,24,20,0.06)]">
      <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden>
        <ellipse cx="16" cy="19" rx="13" ry="8" fill="#DCEFEC" stroke="#055A5B" strokeWidth="1.6" />
        <path d="M10.5 18.5c2-2.6 5.2-3 8-1.2l2.6-1.6-.6 3 .6 3-2.6-1.6c-2.8 1.8-6 1.4-8-1.6z" fill="#055A5B" />
        <circle cx="12.4" cy="18.3" r=".8" fill="#fff" />
        <path d="M22 9.5c1.6 0 1.6 2 3.2 2M6.5 12c1.4 0 1.4 1.8 2.8 1.8" stroke="#055A5B" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}

type Line = { feedType: string; feedKg: string; died: string };
const blank: Line = { feedType: "", feedKg: "", died: "" };
const noCheck = { pond: "", tempC: "", ph: "", oxygen: "", ammonia: "", changedPct: "", notes: "", date: "" };

/**
 * The fish's day on one page: feed and deaths for each stocking, saved
 * together, with yesterday's figures to go by and each pond's water this
 * morning beside them.
 */
export default function FishDailyEntry() {
  const S = useErp();
  const [day, setDay] = useState("");
  const [picking, setPicking] = useState(false);
  const date = day || S.today;
  const yesterday = addDays(S.today, -1);
  const feed = fishFeedPosition(S, S.today);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const stats = fishStats(S, date);
  const rows = S.fishBatches
    .filter((b) => b.st === "active")
    .map((b) => {
      const s = stats.find((x) => x.batch === b.batch);
      return { batch: b.batch, pond: b.pond, species: b.species, alive: s?.alive ?? b.fish, weightG: s?.weightG ?? b.startWeightG, days: s?.ageDays ?? 0 };
    })
    .sort((a, b) => (a.pond ?? "~").localeCompare(b.pond ?? "~") || a.batch.localeCompare(b.batch));
  const log = usePaged(S.fishDaily);

  // The feed types Fish has on hand, fullest first; every type when none is.
  const byType = feedByType(S.products, [...S.broilerFeedDeliveries.filter((d) => d.unit === "fish"), ...millFeed(S.feedSales, S.products, "fish")], S.fishDaily.map((r) => ({ product: r.product, kg: r.feedKg })));
  const inStock = byType.filter((t) => t.id !== null && t.stock > 1e-9).sort((a, b) => b.stock - a.stock);
  const types = inStock.length ? inStock.map((t) => ({ id: t.id as number, name: t.name })) : S.products.map((p) => ({ id: p.id, name: p.name }));
  const stockTotal = inStock.reduce((a, t) => a + t.stock, 0);
  const TYPE_COLORS = ["#055A5B", "#7FB6B3", "#B9D7D5", "#D8E7E6"];

  // What each stocking had the day before the one being entered.
  const before = (batch: string) => {
    const prev = S.fishDaily.filter((r) => r.batch === batch && r.date === addDays(date, -1));
    if (!prev.length) return null;
    return { kg: prev.reduce((a, r) => a + r.feedKg, 0), died: prev.reduce((a, r) => a + r.died, 0), product: prev.find((r) => r.product)?.product };
  };
  const set = (batch: string, k: keyof Line, v: string) => setLines((all) => ({ ...all, [batch]: { ...blank, ...all[batch], [k]: v } }));
  const typeOf = (batch: string) => {
    const last = S.fishDaily.find((x) => x.batch === batch && x.product)?.product;
    return Number(lines[batch]?.feedType || (types.some((t) => t.id === last) ? last : types[0]?.id) || 0);
  };
  const copyYesterday = (batch: string) => {
    const b = before(batch);
    if (b) setLines((all) => ({ ...all, [batch]: { ...blank, ...all[batch], feedKg: String(Math.round(b.kg * 10) / 10), feedType: b.product ? String(b.product) : (all[batch]?.feedType ?? "") } }));
  };
  const filledIn = (batch: string) => num(lines[batch]?.feedKg) > 0 || lines[batch]?.died?.trim();
  // What's already saved for each stocking on the day being entered.
  const saved = (batch: string) => {
    const on = S.fishDaily.filter((r) => r.batch === batch && r.date === date);
    return on.length ? { kg: on.reduce((a, r) => a + r.feedKg, 0), died: on.reduce((a, r) => a + r.died, 0) } : null;
  };
  const totalKg = rows.reduce((a, r) => a + num(lines[r.batch]?.feedKg), 0);
  const totalDied = rows.reduce((a, r) => a + num(lines[r.batch]?.died), 0);
  const missing = rows.filter((r) => !filledIn(r.batch) && !saved(r.batch));

  // Each pond's water on the day being entered.
  const waterOn = (pond: string): FishWater | undefined =>
    S.fishWater.filter((w) => w.pond === pond && w.date === date).sort((a, b) => b.id - a.id)[0];

  const save = async () => {
    for (const r of rows) {
      const l = lines[r.batch];
      const died = num(l?.died);
      if (!Number.isInteger(died) || died < 0) return setMsg({ ok: false, text: `${r.pond ?? r.batch}: found dead is a whole number.` });
      if (num(l?.feedKg) < 0) return setMsg({ ok: false, text: `${r.pond ?? r.batch}: feed can't be negative.` });
      if (died > r.alive) return setMsg({ ok: false, text: `${r.batch} only has ${fmtK(r.alive)} fish.` });
    }
    if (totalKg > Math.max(0, feed.stockKg) + 1e-9) return setMsg({ ok: false, text: `Only ${fmtKg(Math.max(0, feed.stockKg), 1)} of fish feed on hand.` });
    const filled = rows
      .map((r) => ({ batch: r.batch, feedKg: num(lines[r.batch]?.feedKg), feedProduct: num(lines[r.batch]?.feedKg) ? typeOf(r.batch) || undefined : undefined, died: num(lines[r.batch]?.died) }))
      .filter((l) => l.feedKg || l.died);
    if (filled.length === 0) return setMsg({ ok: false, text: "Fill in at least one pond." });
    setMsg(null);
    const r = await S.addFishDaily({ rows: filled, date: day || undefined });
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setLines({});
    setMsg({ ok: true, text: `Saved ${date === S.today ? "today's" : `${fmtD(date)}'s`} records ✓` });
  };

  // A water check, without leaving the page.
  const [check, setCheck] = useState<typeof noCheck | null>(null);
  const [checkError, setCheckError] = useState("");
  const read = (v: string) => (v.trim() === "" ? undefined : Number(v));
  const saveCheck = async () => {
    if (!check) return;
    const pond = check.pond || S.fishPonds[0]?.code;
    if (!pond) return setCheckError("Add a pond first.");
    const values = { tempC: read(check.tempC), ph: read(check.ph), oxygen: read(check.oxygen), ammonia: read(check.ammonia) };
    if (Object.values(values).some((x) => x !== undefined && !(x >= 0))) return setCheckError("Readings are numbers, 0 or more.");
    if (values.ph !== undefined && values.ph > 14) return setCheckError("pH runs from 0 to 14.");
    const changedPct = Number(check.changedPct || 0);
    if (!Number.isInteger(changedPct) || changedPct < 0 || changedPct > 100) return setCheckError("Water changed is a whole per cent, 0 to 100.");
    if (Object.values(values).every((x) => x === undefined) && !changedPct && !check.notes.trim()) return setCheckError("Enter at least one reading.");
    const r = await S.addFishWater({ pond, ...values, changedPct, notes: check.notes.trim(), date: check.date || day || undefined });
    if (!r.ok) return setCheckError(r.error);
    setCheck(null);
  };
  const preview = check ? waterIssues({ tempC: read(check.tempC), ph: read(check.ph), oxygen: read(check.oxygen), ammonia: read(check.ammonia) }) : [];
  const fishNow = rows.reduce((a, r) => a + r.alive, 0);

  return (
    <>
      <Drawer open={check !== null} onClose={() => setCheck(null)} title="Record water check" sub="Fill in what you measured; leave the rest empty" onSubmit={() => void saveCheck()} submitLabel="Record">
        {check ? (
          <>
            <SelectField label="Pond" value={check.pond || S.fishPonds[0]?.code || ""} onChange={(v) => setCheck({ ...check, pond: v })} options={S.fishPonds.map((p) => ({ label: p.code, value: p.code }))} />
            <FieldRow>
              <TextField label="Temperature (°C)" type="number" value={check.tempC} onChange={(v) => setCheck({ ...check, tempC: v })} placeholder="28" />
              <TextField label="pH" type="number" value={check.ph} onChange={(v) => setCheck({ ...check, ph: v })} placeholder="7.2" />
            </FieldRow>
            <FieldRow>
              <TextField label="Oxygen (mg/L)" type="number" value={check.oxygen} onChange={(v) => setCheck({ ...check, oxygen: v })} placeholder="6" />
              <TextField label="Ammonia (mg/L)" type="number" value={check.ammonia} onChange={(v) => setCheck({ ...check, ammonia: v })} placeholder="0.2" />
            </FieldRow>
            <TextField label="Water changed (%)" type="number" value={check.changedPct} onChange={(v) => setCheck({ ...check, changedPct: v })} placeholder="0" />
            <TextField label="Notes (optional)" value={check.notes} onChange={(v) => setCheck({ ...check, notes: v })} placeholder="Water greenish, fish gasping at the top…" />
            {preview.length ? (
              <div className="flex flex-wrap gap-1">
                {preview.map((i) => (
                  <span key={i.text} className="rounded-[10px] px-2.5 py-1 text-[12px] font-semibold" style={{ background: i.tone === "bad" ? "#fde8ec" : "#fdf0e3", color: i.tone === "bad" ? "#c7264b" : "#b8610f" }}>
                    {i.text}
                  </span>
                ))}
              </div>
            ) : null}
            <DayField value={check.date} onChange={(v) => setCheck({ ...check, date: v })} />
          </>
        ) : null}
        <FormError message={checkError} />
      </Drawer>

      <section className="overflow-hidden rounded-2xl border border-[#e8ecea] bg-white">
        {/* The day, and which day */}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-5 pt-6 pb-5 sm:px-8">
          <div className="flex flex-col gap-1.5">
            <p className="text-[13px] text-[#8d9893]">
              Fish <span className="px-1">/</span> <span className="text-[#5e6b66]">Daily entry</span>
            </p>
            <h1 className="text-[26px] font-semibold leading-[32px] tracking-[-0.02em] text-[#111814] sm:text-[28px] sm:leading-[34px]">{longDay(date)}</h1>
            <p className="text-[14px] text-[#5e6b66]">
              {S.fishPonds.length} {S.fishPonds.length === 1 ? "pond" : "ponds"} · {fmtK(fishNow)} fish · feed and checks
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-[10px] bg-[#f3f5f4] p-1" role="radiogroup" aria-label="Day">
            {[
              { label: "Today", value: "" },
              { label: "Yesterday", value: yesterday },
            ].map((d) => {
              const on = !picking && day === d.value;
              return (
                <button
                  key={d.label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setPicking(false);
                    setDay(d.value);
                  }}
                  className={`rounded-[7px] px-3.5 py-[7px] text-[13px] ${on ? "bg-white font-semibold text-[#111814] shadow-[0_1px_2px_rgba(17,24,20,0.08)]" : "text-[#5e6b66] hover:text-[#111814]"}`}
                >
                  {d.label}
                </button>
              );
            })}
            {picking || (day && day !== yesterday) ? (
              <DayInput value={day} onChange={setDay} className="rounded-[7px] border-0 bg-white px-2.5 py-[6px] text-[13px] shadow-[0_1px_2px_rgba(17,24,20,0.08)] outline-none" />
            ) : (
              <button type="button" onClick={() => setPicking(true)} className="flex items-center gap-1.5 rounded-[7px] px-3.5 py-[7px] text-[13px] text-[#5e6b66] hover:text-[#111814]">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M2 6.5H14M5.5 1.5V4M10.5 1.5V4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
                Earlier day
              </button>
            )}
          </div>
        </div>

        <Entry>
          <div className="flex flex-col gap-7 px-5 pb-6 sm:px-8 xl:flex-row">
            {/* One line per stocking */}
            <div className="min-w-0 flex-1">
              {rows.length === 0 ? (
                <p className="border-t border-[#e8ecea] py-6 text-[14px] text-[#5e6b66]">
                  No fish stocked. Stock a pond on{" "}
                  <Link href="/fish/ponds" className="font-semibold text-[#055a5b]">
                    Ponds &amp; stockings
                  </Link>
                  .
                </p>
              ) : (
                <>
                  <div className="hidden items-center gap-4 border-b border-[#e8ecea] pb-2.5 md:flex">
                    <p className={`flex-1 ${label}`}>Pond</p>
                    <p className={`w-[168px] shrink-0 ${label}`}>Feed type</p>
                    <p className={`w-[132px] shrink-0 ${label}`}>Feed (kg)</p>
                    <p className={`w-[96px] shrink-0 ${label}`}>Found dead</p>
                  </div>
                  {rows.map((r) => {
                    const prev = before(r.batch);
                    const w = r.pond ? waterOn(r.pond) : undefined;
                    const bad = w ? waterIssues(w).find((i) => i.tone === "bad") : undefined;
                    const l = lines[r.batch] ?? blank;
                    const done = saved(r.batch);
                    return (
                      <div key={r.batch} className="flex flex-col gap-3 border-b border-[#e8ecea] py-[18px] md:flex-row md:items-start md:gap-4">
                        <div className="flex min-h-[46px] min-w-0 flex-1 items-start gap-3.5 pt-[3px]">
                          <PondIcon />
                          <div className="flex min-w-0 flex-col gap-[3px]">
                            <p className="text-[15px] font-semibold text-[#111814]">
                              {r.pond ?? r.batch} {r.pond ? <span className="font-normal text-[#8d9893]">· {r.batch}</span> : null}
                            </p>
                            <p className="text-[13px] text-[#5e6b66]">
                              {fishSpeciesOf(r.species).label} · {fmtK(r.alive)} fish · {fmtG(r.weightG)} · day {r.days}
                            </p>
                            {done ? (
                              <p className="text-[12.5px] font-medium text-[#0e8a5f]">
                                ✓ Saved {fmtKg(done.kg, 1)} feed{done.died ? ` · ${fmtK(done.died)} dead` : ""} — anything entered now is added
                              </p>
                            ) : null}
                            {bad ? (
                              <span className="mt-1.5 flex w-fit items-center gap-1.5 rounded-full bg-[#fde8ec] px-2.5 py-1 text-[12px] font-medium text-[#c7264b]">
                                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                                  <path d="M6 1.5C6 1.5 2.5 5.4 2.5 7.6A3.5 3.5 0 0 0 9.5 7.6C9.5 5.4 6 1.5 6 1.5Z" fill="#c7264b" />
                                </svg>
                                {bad.text.startsWith("Oxygen") ? "Low oxygen — feed lightly" : bad.text}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="grid grid-cols-[1fr_1fr] gap-3 md:flex md:gap-4">
                          <label className="col-span-2 flex flex-col gap-1 md:col-span-1 md:w-[168px] md:shrink-0">
                            <span className={`md:hidden ${label}`}>Feed type</span>
                            <select aria-label={`${r.batch} Feed type`} value={String(typeOf(r.batch))} onChange={(e) => set(r.batch, "feedType", e.target.value)} className={select}>
                              {types.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="flex flex-col gap-1 md:w-[132px] md:shrink-0">
                            <span className={`md:hidden ${label}`}>Feed (kg)</span>
                            <input type="number" min={0} step="any" inputMode="decimal" aria-label={`${r.batch} Feed (kg)`} value={l.feedKg} onChange={(e) => set(r.batch, "feedKg", e.target.value)} placeholder="0" className={box} />
                            {prev ? (
                              <span className="text-[12px] text-[#8d9893]">
                                Yesterday {Math.round(prev.kg * 10) / 10}
                                {num(l.feedKg) !== Math.round(prev.kg * 10) / 10 ? (
                                  <>
                                    {" · "}
                                    <button type="button" onClick={() => copyYesterday(r.batch)} className="font-medium text-[#055a5b] hover:underline">
                                      use it
                                    </button>
                                  </>
                                ) : null}
                              </span>
                            ) : null}
                          </label>
                          <label className="flex flex-col gap-1 md:w-[96px] md:shrink-0">
                            <span className={`md:hidden ${label}`}>Found dead</span>
                            <input type="number" step="any" min={0} inputMode="numeric" aria-label={`${r.batch} Found dead`} value={l.died} onChange={(e) => set(r.batch, "died", e.target.value)} placeholder="0" className={box} />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                  <p className="pt-4 text-[13px] text-[#8d9893]">
                    Saves every pond together — if one figure is refused, nothing is saved and the message says why.
                  </p>
                </>
              )}
            </div>

            {/* Feed on hand and this morning's water */}
            <aside className="flex w-full shrink-0 flex-col gap-4 xl:w-[300px]">
              <div className="flex flex-col gap-3 rounded-[14px] bg-[#f3f5f4] p-[18px]">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] text-[#5e6b66]">Feed on hand</p>
                  <p className="text-[13px] text-[#8d9893]">{feed.daysCover ? `about ${feed.daysCover} days` : "no recent feeding"}</p>
                </div>
                <p className="text-[28px] font-semibold tracking-[-0.02em] tabular-nums" style={{ color: feed.stockKg < 0 ? "#c7264b" : "#111814" }}>
                  {fmtK(Math.round(Math.max(0, feed.stockKg)))} <span className="text-[15px] font-normal text-[#5e6b66]">kg</span>
                </p>
                {inStock.length ? (
                  <>
                    <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-[#e8ecea]">
                      {inStock.slice(0, 4).map((t, i) => (
                        <span key={t.id} style={{ width: `${(100 * t.stock) / stockTotal}%`, background: TYPE_COLORS[i] }} />
                      ))}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {inStock.slice(0, 4).map((t, i) => (
                        <div key={t.id} className="flex justify-between text-[13px]">
                          <span className="flex items-center gap-2 text-[#5e6b66]">
                            <span className="size-2 rounded-full" style={{ background: TYPE_COLORS[i] }} />
                            {t.name}
                          </span>
                          <span className="font-medium tabular-nums text-[#111814]">{fmtKg(t.stock, 0)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <Link href="/fish/feed" className="text-[13px] font-medium text-[#055a5b]">
                    Record a delivery →
                  </Link>
                )}
              </div>

              <div className="flex flex-col px-0.5">
                <div className="flex items-center justify-between pb-2">
                  <p className="text-[15px] font-semibold text-[#111814]">{date === S.today ? "Water this morning" : `Water on ${fmtD(date)}`}</p>
                  {S.isAdmin || S.canDo("fish") ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCheck({ ...noCheck, date: day });
                        setCheckError("");
                      }}
                      className="text-[13px] font-medium text-[#055a5b] hover:underline"
                    >
                      Record check
                    </button>
                  ) : null}
                </div>
                {S.fishPonds.map((p) => {
                  const w = waterOn(p.code);
                  const issues = w ? waterIssues(w) : [];
                  const bad = issues.some((i) => i.tone === "bad");
                  const tone = !w ? "none" : bad ? "bad" : issues.length ? "warn" : "fine";
                  const parts = w
                    ? [w.tempC !== undefined ? `${w.tempC} °C` : null, w.ph !== undefined ? `pH ${w.ph}` : null, w.oxygen !== undefined ? `O₂ ${w.oxygen}` : null, w.ammonia !== undefined ? `ammonia ${w.ammonia}` : null].filter(Boolean)
                    : [];
                  return (
                    <div key={p.code} className="flex items-center gap-2.5 border-t border-[#e8ecea] py-2.5 last:border-b">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={tone === "none" ? { border: "1.5px solid #8d9893" } : { background: tone === "bad" ? "#c7264b" : tone === "warn" ? "#b8610f" : "#0e8a5f" }}
                      />
                      <span className="w-11 shrink-0 text-[14px] font-semibold text-[#111814]">{p.code}</span>
                      <span title={parts.join(" · ")} className={`min-w-0 flex-1 truncate text-[13px] ${tone === "bad" ? "font-medium text-[#c7264b]" : tone === "warn" ? "text-[#b8610f]" : tone === "none" ? "text-[#8d9893]" : "text-[#5e6b66]"}`}>
                        {w ? parts.join(" · ") || (w.changedPct ? `${w.changedPct}% water changed` : w.notes) : "Not checked"}
                      </span>
                      <span className="text-[12px] text-[#8d9893]">{w ? timeOf(w.createdAt) : "—"}</span>
                    </div>
                  );
                })}
                <p className="pt-2 text-[12px] leading-[18px] text-[#8d9893]">Oxygen under 3 mg/L: change water or aerate, and feed lightly until it recovers.</p>
              </div>
            </aside>
          </div>

          {/* Totals and save */}
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-t border-[#e8ecea] px-5 py-4 sm:px-8">
            <p className="text-[13px] text-[#5e6b66]">
              <span className="text-[18px] font-semibold tabular-nums text-[#111814]">{fmtKg(totalKg, 1)}</span> feed {date === S.today ? "today" : ""}
            </p>
            <p className="text-[13px] text-[#5e6b66]">
              <span className="text-[18px] font-semibold tabular-nums text-[#111814]">{fmtK(totalDied)}</span> found dead
            </p>
            {msg ? (
              <p className={`text-[13.5px] font-semibold ${msg.ok ? "text-[#0e8a5f]" : "text-[#c7264b]"}`}>{msg.text}</p>
            ) : missing.length && missing.length < rows.length ? (
              <p className="text-[13px] text-[#8d9893]">
                {missing.map((r) => r.pond ?? r.batch).join(", ")} not filled in yet
              </p>
            ) : null}
            <div className="ml-auto flex flex-wrap gap-2.5">
              {rows.some((r) => before(r.batch) && !filledIn(r.batch) && !saved(r.batch)) ? (
                <button
                  type="button"
                  onClick={() => rows.filter((r) => !filledIn(r.batch) && !saved(r.batch)).forEach((r) => copyYesterday(r.batch))}
                  className="rounded-[10px] border border-[#d7dddb] bg-white px-4 py-[11px] text-[14px] font-medium text-[#111814] hover:bg-[#f7f8f7]"
                >
                  Same as yesterday
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void save()}
                disabled={S.saving || rows.length === 0}
                className="rounded-[10px] bg-[#055a5b] px-[22px] py-[11px] text-[14px] font-semibold text-white transition-colors hover:bg-[#044647] disabled:opacity-50"
              >
                {S.saving ? "Saving…" : date === S.today ? "Save today's records" : `Save records for ${fmtD(date)}`}
              </button>
            </div>
          </div>
        </Entry>
      </section>

      <Card className="mt-5 overflow-hidden">
        <div className="px-4 pt-3.5 text-[14px] font-semibold text-[#111814]">Recorded</div>
        <div className="mt-2">
          <Table pager={log.pager}>
            <THead>
              <Th>Date</Th>
              <Th>Stocking</Th>
              <Th right>Feed</Th>
              <Th>Feed type</Th>
              <Th right>Found dead</Th>
              <Th right />
            </THead>
            <tbody>
              {S.fishDaily.length === 0 ? (
                <TRow>
                  <Td colSpan={6} className="text-[#84908f]">
                    No daily records yet.
                  </Td>
                </TRow>
              ) : null}
              {log.rows.map((r) => (
                <TRow key={r.id}>
                  <Td>
                    {fmtD(r.date)}
                    <Recorded at={r.createdAt} date={r.date} />
                  </Td>
                  <Td className="font-semibold">{r.batch}</Td>
                  <Td right>{r.feedKg ? fmtKg(r.feedKg, 1) : "—"}</Td>
                  <Td>{r.feedKg ? feedTypeName(S.products, r.product) : "—"}</Td>
                  <Td right>{r.died || "—"}</Td>
                  <Td right className="whitespace-nowrap">
                    <EditFishDaily r={r} />
                    <DeleteButton kind="fishDaily" id={r.id} what={`the ${fmtD(r.date)} ${r.batch} record`} />
                  </Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
      <Note>Feed is entered in kg, as fish are fed by the scoop. Staff can enter up to a week back; admins correct a record with Edit.</Note>
    </>
  );
}
