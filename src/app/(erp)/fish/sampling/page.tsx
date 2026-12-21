"use client";

import { useState } from "react";

import { fmtKg } from "@/lib/erp/broilers";
import { fmtD, fmtK } from "@/lib/erp/derive";
import { daysIn, fishAlive, fmtG } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import type { FishSampling } from "@/lib/erp/types";
import { Card, DeleteButton, Note, PageHeader, Recorded, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { DayField, Drawer, FieldRow, FormError, NewButton, SelectField, TextField } from "@/components/erp/Drawer";
import { EditFishSampling } from "@/components/erp/EditEntry";

const blank = { batch: "", fish: "", kg: "", date: "" };
const avgG = (w: FishSampling) => (1000 * w.kg) / w.fish;

/** Samples netted and weighed: how heavy each stocking is getting, and how fast. */
export default function FishSamplingPage() {
  const S = useErp();
  const rows = S.fishSamplings;
  const paged = usePaged(rows);
  const active = S.fishBatches.filter((b) => b.st === "active");
  const batchOf = (code: string) => S.fishBatches.find((b) => b.batch === code);
  // Growth since the stocking's sample before this one (or since stocking), in grams a fish a day.
  const gainSince = (w: FishSampling) => {
    const b = batchOf(w.batch);
    const prev = rows
      .filter((x) => x.batch === w.batch && (x.date < w.date || (x.date === w.date && x.id < w.id)))
      .sort((a, c) => c.date.localeCompare(a.date) || c.id - a.id)[0];
    const fromG = prev ? avgG(prev) : (b?.startWeightG ?? 0);
    const from = prev ? prev.date : b?.stocked;
    const days = from ? Math.round((Date.parse(w.date) - Date.parse(from)) / 86_400_000) : 0;
    return days > 0 ? (avgG(w) - fromG) / days : null;
  };

  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const batch = form?.batch || active[0]?.batch || "";
  const save = async () => {
    if (!form) return;
    const fish = Number(form.fish);
    const kg = Number(form.kg);
    if (!batch) return setError("Stock a pond first.");
    if (!Number.isInteger(fish) || fish <= 0) return setError("Enter the fish weighed.");
    if (!(kg > 0)) return setError("Enter their weight together, in kg.");
    const b = batchOf(batch);
    if (b && fish > fishAlive(b, S)) return setError(`${batch} doesn't have that many fish.`);
    const r = await S.addFishSampling({ batch, fish, kg, date: form.date || undefined });
    if (!r.ok) return setError(r.error);
    setForm(null);
  };

  return (
    <>
      <PageHeader
        eyebrow="Fish"
        title="Sampling"
        sub="Net a few fish, weigh them together; the average is worked out for you"
        action={
          <NewButton
            onClick={() => {
              setForm(blank);
              setError("");
            }}
          >
            Record sample
          </NewButton>
        }
      />

      <Drawer open={form !== null} onClose={() => setForm(null)} title="Record sample" sub="Fish netted from around the pond and weighed together" onSubmit={() => void save()} submitLabel="Record">
        {form ? (
          <>
            <SelectField label="Stocking" value={batch} onChange={(v) => setForm({ ...form, batch: v })} options={active.map((b) => ({ label: `${b.batch}${b.pond ? ` · ${b.pond}` : ""}`, value: b.batch }))} />
            <FieldRow>
              <TextField label="Fish weighed" type="number" value={form.fish} onChange={(v) => setForm({ ...form, fish: v })} placeholder="30" />
              <TextField label="Their weight (kg)" type="number" value={form.kg} onChange={(v) => setForm({ ...form, kg: v })} placeholder="7.5" />
            </FieldRow>
            {Number(form.fish) > 0 && Number(form.kg) > 0 ? (
              <div className="-mt-1 text-[13px] text-[#465657]">
                Average <span className="font-semibold">{fmtG((1000 * Number(form.kg)) / Number(form.fish))}</span> a fish
              </div>
            ) : null}
            <DayField value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
          </>
        ) : null}
        <FormError message={error} />
      </Drawer>

      <Card className="overflow-hidden">
        <Table pager={paged.pager}>
          <THead>
            <Th>Date</Th>
            <Th>Stocking</Th>
            <Th right>Days in</Th>
            <Th right>Fish weighed</Th>
            <Th right>Weight</Th>
            <Th right>Average</Th>
            <Th right>Growth a day</Th>
            <Th right />
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <Td colSpan={8} className="text-[#84908f]">
                  Nothing sampled yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((w) => {
              const b = batchOf(w.batch);
              const gain = gainSince(w);
              return (
                <TRow key={w.id}>
                  <Td>
                    {fmtD(w.date)}
                    <Recorded at={w.createdAt} date={w.date} />
                  </Td>
                  <Td className="font-semibold">{w.batch}</Td>
                  <Td right>{b ? daysIn(b, w.date) : "—"}</Td>
                  <Td right>{fmtK(w.fish)}</Td>
                  <Td right>{fmtKg(w.kg, 2)}</Td>
                  <Td right className="font-semibold">
                    {fmtG(avgG(w))}
                  </Td>
                  <Td right>{gain === null ? "—" : `${gain.toFixed(1)} g`}</Td>
                  <Td right className="whitespace-nowrap">
                    <EditFishSampling w={w} />
                    <DeleteButton kind="fishSampling" id={w.id} what={`the ${fmtD(w.date)} ${w.batch} sample`} />
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Note>
        Sample every two weeks or so, netting fish from different parts of the pond so the average is fair. The latest
        sample sets each stocking&apos;s weight in the pond and its FCR on the Overview, and how much to feed.
      </Note>
    </>
  );
}
