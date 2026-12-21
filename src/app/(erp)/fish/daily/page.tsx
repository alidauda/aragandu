"use client";

import Link from "next/link";
import { useState } from "react";

import { fmtKg } from "@/lib/erp/broilers";
import { feedByType, fmtD, fmtK, millFeed } from "@/lib/erp/derive";
import { fishAlive, fishFeedPosition, fishSpeciesOf } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { Card, DeleteButton, Entry, Note, PageHeader, Recorded, Table, Td, Th, THead, TRow, usePaged, useStackLabels } from "@/components/erp/ui";
import { DayInput } from "@/components/erp/Drawer";
import { feedTypeName } from "@/components/erp/FeedTypes";
import { EditFishDaily } from "@/components/erp/EditEntry";

const fieldInput =
  "w-full min-w-[72px] rounded-[10px] border border-[#d6dfde] bg-white px-2.5 py-2 text-[14px] outline-none focus:border-[#055a5b] focus:ring-2 focus:ring-[#055a5b]/15 disabled:bg-[#f4f6f5]";
const head = "px-2 pb-1.5 text-left text-[12.5px] font-semibold text-[#738080]";
const typeSelect = "w-full min-w-[120px] rounded-[10px] border border-[#d6dfde] bg-white px-2 py-2 text-[14px] outline-none focus:border-[#055a5b] disabled:bg-[#f4f6f5]";
const num = (v: string | undefined) => (v && v.trim() ? Number(v) : 0);

type Line = { feedType: string; feedKg: string; died: string };
const blank: Line = { feedType: "", feedKg: "", died: "" };

/** The fish's whole day: feed and deaths for each stocking, saved together. */
export default function FishDailyEntry() {
  const S = useErp();
  const [day, setDay] = useState("");
  const date = day || S.today;
  const feed = fishFeedPosition(S, S.today);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const table = useStackLabels();

  const rows = S.fishBatches.filter((b) => b.st === "active").map((b) => ({ batch: b.batch, pond: b.pond, species: b.species, alive: fishAlive(b, S) }));
  const paged = usePaged(rows);
  const log = usePaged(S.fishDaily);
  const set = (batch: string, k: keyof Line, v: string) => setLines({ ...lines, [batch]: { ...blank, ...lines[batch], [k]: v } });
  // The feed types Fish has on hand, fullest first; every type when none is.
  const byType = feedByType(S.products, [...S.broilerFeedDeliveries.filter((d) => d.unit === "fish"), ...millFeed(S.feedSales, S.products, "fish")], S.fishDaily.map((r) => ({ product: r.product, kg: r.feedKg })));
  const inStock = byType.filter((t) => t.id !== null && t.stock > 1e-9).sort((a, b) => b.stock - a.stock);
  const types = inStock.length ? inStock.map((t) => ({ id: t.id as number, label: `${t.name} · ${fmtKg(t.stock, 0)}` })) : S.products.map((p) => ({ id: p.id, label: p.name }));
  // Each line's feed type: what the stocking last ate, until changed.
  const typeOf = (batch: string) => {
    const last = S.fishDaily.find((x) => x.batch === batch && x.product)?.product;
    return Number(lines[batch]?.feedType || (types.some((t) => t.id === last) ? last : types[0]?.id) || 0);
  };
  const totalKg = rows.reduce((a, r) => a + num(lines[r.batch]?.feedKg), 0);

  const save = async () => {
    for (const r of rows) {
      const l = lines[r.batch];
      const died = num(l?.died);
      if (!Number.isInteger(died) || died < 0) return setMsg({ ok: false, text: `${r.batch}: deaths are a whole number.` });
      if (num(l?.feedKg) < 0) return setMsg({ ok: false, text: `${r.batch}: feed can't be negative.` });
      if (died > r.alive) return setMsg({ ok: false, text: `${r.batch} only has ${fmtK(r.alive)} fish.` });
    }
    if (totalKg > Math.max(0, feed.stockKg) + 1e-9) return setMsg({ ok: false, text: `Only ${fmtKg(Math.max(0, feed.stockKg), 1)} of fish feed on hand.` });
    const filled = rows
      .map((r) => {
        const l = lines[r.batch];
        return { batch: r.batch, feedKg: num(l?.feedKg), feedProduct: num(l?.feedKg) ? typeOf(r.batch) || undefined : undefined, died: num(l?.died) };
      })
      .filter((l) => l.feedKg || l.died);
    if (filled.length === 0) return setMsg({ ok: false, text: "Fill in at least one figure." });
    setMsg(null);
    const r = await S.addFishDaily({ rows: filled, date: day || undefined });
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setLines({});
    setMsg({ ok: true, text: `Saved ${date === S.today ? "today's" : `${fmtD(date)}'s`} records ✓` });
  };

  return (
    <>
      <PageHeader eyebrow="Fish" title="Daily entry" sub="Feed given and fish found dead — one line for each stocking" />

      <Card className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3.5">
        <label className="flex items-center gap-2.5">
          <span className="text-[13px] font-semibold text-[#465657]">Day</span>
          <DayInput value={day} onChange={setDay} className={`${fieldInput} w-auto`} />
        </label>
        {date !== S.today ? <span className="text-[13px] font-semibold text-[#9a6a12]">Recording for {fmtD(date)}, not today</span> : null}
        <span className="ml-auto text-[13px] text-[#465657]">
          Feed on hand: <span className="font-semibold">{fmtKg(Math.max(0, feed.stockKg), 1)}</span>
          {feed.daysCover ? <span className="text-[#84908f]"> · about {feed.daysCover} days</span> : null}
        </span>
      </Card>

      <Entry>
        <Card className="mb-4 overflow-x-auto py-4">
          {rows.length === 0 ? (
            <p className="px-4 text-[13.5px] text-[#84908f]">
              No fish stocked. Stock a pond on{" "}
              <Link href="/fish/ponds" className="font-semibold text-[#055a5b]">
                Ponds &amp; stockings
              </Link>
              .
            </p>
          ) : (
            <div className="px-4">
              <table ref={table} className="stack-table w-full border-collapse">
                <thead>
                  <tr>
                    <th className={head}>Stocking</th>
                    <th className={head}>Feed type</th>
                    <th className={head}>Feed (kg)</th>
                    <th className={head}>Deaths</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.rows.map((r) => (
                    <tr key={r.batch} className="border-t border-[#ebf0ef]">
                      <td className="px-2 py-2 whitespace-nowrap">
                        <div className="font-semibold">{r.batch}</div>
                        <div className="text-[12px] text-[#84908f]">
                          {r.pond ?? "no pond"} · {fishSpeciesOf(r.species).label} · {fmtK(r.alive)} fish
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <select aria-label={`${r.batch} Feed type`} value={String(typeOf(r.batch))} onChange={(e) => set(r.batch, "feedType", e.target.value)} className={typeSelect}>
                          {types.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" min={0} step="0.1" aria-label={`${r.batch} Feed (kg)`} value={lines[r.batch]?.feedKg ?? ""} onChange={(e) => set(r.batch, "feedKg", e.target.value)} placeholder="0" className={fieldInput} />
                      </td>
                      <td className="px-2 py-2">
                        <input type="number" min={0} aria-label={`${r.batch} Deaths`} value={lines[r.batch]?.died ?? ""} onChange={(e) => set(r.batch, "died", e.target.value)} placeholder="0" className={fieldInput} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {paged.pager}
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => void save()}
            disabled={S.saving}
            className="font-sub rounded-[10px] bg-[#055a5b] px-6 py-3 text-[15px] text-white transition-colors hover:bg-[#044647] disabled:opacity-50"
          >
            {S.saving ? "Saving…" : date === S.today ? "Save today's records" : `Save records for ${fmtD(date)}`}
          </button>
          {msg ? <span className={`text-[13.5px] font-semibold ${msg.ok ? "text-[#016559]" : "text-[#c7402f]"}`}>{msg.text}</span> : null}
          <Link href="/fish/water" className="ml-auto text-[13.5px] font-semibold text-[#055a5b]">
            Check the water →
          </Link>
        </div>
      </Entry>

      <Card className="mt-5 overflow-hidden">
        <Table pager={log.pager}>
          <THead>
            <Th>Date</Th>
            <Th>Stocking</Th>
            <Th right>Feed</Th>
            <Th>Feed type</Th>
            <Th right>Deaths</Th>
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
      </Card>
      <Note>
        Feed is entered in kg, as fish are fed by the scoop. Everything saves together — if one figure is refused,
        nothing is saved and the message says why. Water checks are on Water quality.
      </Note>
    </>
  );
}
