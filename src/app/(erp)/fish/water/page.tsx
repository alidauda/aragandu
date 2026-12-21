"use client";

import { useState } from "react";

import { fmtD } from "@/lib/erp/derive";
import { waterIssues } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { WaterFlags } from "@/components/erp/WaterFlags";
import { Card, DeleteButton, Note, PageHeader, Recorded, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { DayField, Drawer, FieldRow, FormError, NewButton, SelectField, TextField } from "@/components/erp/Drawer";

const blank = { pond: "", tempC: "", ph: "", oxygen: "", ammonia: "", changedPct: "", notes: "", date: "" };

/** Each pond's water checked: temperature, pH, oxygen and ammonia, and water changed. */
export default function FishWaterPage() {
  const S = useErp();
  const rows = S.fishWater;
  const paged = usePaged(rows);
  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const pond = form?.pond || S.fishPonds[0]?.code || "";
  // Empty boxes are left out; anything typed must be a number.
  const read = (v: string) => (v.trim() === "" ? undefined : Number(v));
  const preview = form ? waterIssues({ tempC: read(form.tempC), ph: read(form.ph), oxygen: read(form.oxygen), ammonia: read(form.ammonia) }) : [];

  const save = async () => {
    if (!form) return;
    if (!pond) return setError("Add a pond first.");
    const values = { tempC: read(form.tempC), ph: read(form.ph), oxygen: read(form.oxygen), ammonia: read(form.ammonia) };
    if (Object.values(values).some((x) => x !== undefined && !(x >= 0))) return setError("Readings are numbers, 0 or more.");
    if (values.ph !== undefined && values.ph > 14) return setError("pH runs from 0 to 14.");
    const changedPct = Number(form.changedPct || 0);
    if (!Number.isInteger(changedPct) || changedPct < 0 || changedPct > 100) return setError("Water changed is a whole per cent, 0 to 100.");
    if (Object.values(values).every((x) => x === undefined) && !changedPct && !form.notes.trim()) return setError("Enter at least one reading.");
    const r = await S.addFishWater({ pond, ...values, changedPct, notes: form.notes.trim(), date: form.date || undefined });
    if (!r.ok) return setError(r.error);
    setForm(null);
  };

  return (
    <>
      <PageHeader
        eyebrow="Fish"
        title="Water quality"
        sub="Most fish losses start with the water — check each pond regularly"
        action={
          <NewButton
            onClick={() => {
              setForm(blank);
              setError("");
            }}
          >
            Record check
          </NewButton>
        }
      />

      <Drawer open={form !== null} onClose={() => setForm(null)} title="Record water check" sub="Fill in what you measured; leave the rest empty" onSubmit={() => void save()} submitLabel="Record">
        {form ? (
          <>
            <SelectField label="Pond" value={pond} onChange={(v) => setForm({ ...form, pond: v })} options={S.fishPonds.map((p) => ({ label: p.code, value: p.code }))} />
            <FieldRow>
              <TextField label="Temperature (°C)" type="number" value={form.tempC} onChange={(v) => setForm({ ...form, tempC: v })} placeholder="28" />
              <TextField label="pH" type="number" value={form.ph} onChange={(v) => setForm({ ...form, ph: v })} placeholder="7.2" />
            </FieldRow>
            <FieldRow>
              <TextField label="Oxygen (mg/L)" type="number" value={form.oxygen} onChange={(v) => setForm({ ...form, oxygen: v })} placeholder="6" />
              <TextField label="Ammonia (mg/L)" type="number" value={form.ammonia} onChange={(v) => setForm({ ...form, ammonia: v })} placeholder="0.2" />
            </FieldRow>
            <TextField label="Water changed (%)" type="number" value={form.changedPct} onChange={(v) => setForm({ ...form, changedPct: v })} placeholder="0" />
            <TextField label="Notes (optional)" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} placeholder="Water greenish, fish gasping at the top…" />
            <WaterFlags issues={preview} fine={false} />
            <DayField value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
          </>
        ) : null}
        <FormError message={error} />
      </Drawer>

      <Card className="overflow-hidden">
        <Table pager={paged.pager}>
          <THead>
            <Th>Date</Th>
            <Th>Pond</Th>
            <Th right>Temp</Th>
            <Th right>pH</Th>
            <Th right>Oxygen</Th>
            <Th right>Ammonia</Th>
            <Th right>Changed</Th>
            <Th>Needs attention</Th>
            <Th right />
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <Td colSpan={9} className="text-[#84908f]">
                  No water checks yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((w) => {
              const issues = waterIssues(w);
              return (
                <TRow key={w.id}>
                  <Td>
                    {fmtD(w.date)}
                    <Recorded at={w.createdAt} date={w.date} />
                  </Td>
                  <Td className="font-semibold">
                    {w.pond}
                    {w.notes ? <div className="text-[12px] font-normal text-[#84908f]">{w.notes}</div> : null}
                  </Td>
                  <Td right>{w.tempC !== undefined ? `${w.tempC} °C` : "—"}</Td>
                  <Td right>{w.ph ?? "—"}</Td>
                  <Td right>{w.oxygen !== undefined ? `${w.oxygen} mg/L` : "—"}</Td>
                  <Td right>{w.ammonia !== undefined ? `${w.ammonia} mg/L` : "—"}</Td>
                  <Td right>{w.changedPct ? `${w.changedPct}%` : "—"}</Td>
                  <Td>
                    <WaterFlags issues={issues} />
                  </Td>
                  <Td right>
                    <DeleteButton kind="fishWater" id={w.id} what={`the ${fmtD(w.date)} ${w.pond} check`} />
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Note>
        For catfish and tilapia: oxygen 5 mg/L or more (below 3 fish die), pH 6.5–8.5, water 25–32 °C, ammonia under
        0.5 mg/L. Low oxygen is worst before dawn and in hot, still weather; change water or aerate when it&apos;s flagged.
      </Note>
    </>
  );
}
