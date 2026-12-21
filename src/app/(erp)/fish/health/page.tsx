"use client";

import { useState } from "react";

import { fmtD } from "@/lib/erp/derive";
import { daysIn, FISH_TREATMENTS } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { Badge, Card, DeleteButton, Note, PageHeader, Recorded, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { DayField, Drawer, FieldRow, FormError, NewButton, SelectField, TextField } from "@/components/erp/Drawer";
import { drawFrom, StoreDraw, useStoreItems } from "@/components/erp/StoreDraw";

const blank = { batch: "", kind: "treatment", product: "", dosage: "", notes: "", date: "", item: "", qty: "" };
const KIND_LABEL: Record<string, string> = Object.fromEntries(FISH_TREATMENTS.map((t) => [t.key, t.label]));

/** Treatments given to each stocking: medication, salt or lime, probiotics. */
export default function FishHealthPage() {
  const S = useErp();
  const items = useStoreItems("fish");
  const rows = S.fishHealth;
  const paged = usePaged(rows);
  const active = S.fishBatches.filter((b) => b.st === "active");

  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const batch = form?.batch || active[0]?.batch || "";
  const save = async () => {
    if (!form) return;
    if (!batch) return setError("Stock a pond first.");
    const drawn = drawFrom(items, form.item);
    const item = drawn?.item;
    if (!form.product.trim() && !item) return setError("Enter what was given.");
    if (item && !(Number(form.qty) > 0)) return setError("Enter how much was used from the store.");
    if (item && Number(form.qty) > item.onHand) return setError(`Only ${item.onHand} ${item.unit} of ${item.name} at ${item.where}.`);
    const r = await S.addFishHealth({
      batch,
      kind: form.kind as "treatment",
      product: form.product.trim() || item!.name,
      item: item?.id,
      from: drawn?.from,
      qty: item ? Number(form.qty) : 0,
      dosage: form.dosage.trim(),
      notes: form.notes.trim(),
      date: form.date || undefined,
    });
    if (!r.ok) return setError(r.error);
    setForm(null);
  };

  return (
    <>
      <PageHeader
        eyebrow="Fish"
        title="Health"
        sub="Medication, salt or lime, and probiotics given to each stocking"
        action={
          <NewButton
            onClick={() => {
              setForm(blank);
              setError("");
            }}
          >
            Record treatment
          </NewButton>
        }
      />

      <Drawer open={form !== null} onClose={() => setForm(null)} title="Record treatment" sub="What was given to a stocking" onSubmit={() => void save()} submitLabel="Record">
        {form ? (
          <>
            <FieldRow>
              <SelectField label="Stocking" value={batch} onChange={(v) => setForm({ ...form, batch: v })} options={active.map((b) => ({ label: `${b.batch}${b.pond ? ` · ${b.pond}` : ""}`, value: b.batch }))} />
              <SelectField label="Type" value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={FISH_TREATMENTS.map((t) => ({ label: t.label, value: t.key }))} />
            </FieldRow>
            <TextField label="What was given" value={form.product} onChange={(v) => setForm({ ...form, product: v })} placeholder="Oxytetracycline — or choose from the store" />
            <StoreDraw location="fish" item={form.item} qty={form.qty} onChange={(item, qty) => setForm({ ...form, item, qty })} />
            <TextField label="Dose and how (optional)" value={form.dosage} onChange={(v) => setForm({ ...form, dosage: v })} placeholder="In the feed, 5 days" />
            <TextField label="Notes (optional)" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} placeholder="Why — what was seen" />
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
            <Th>Type</Th>
            <Th>Given</Th>
            <Th>Dose</Th>
            <Th right />
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <Td colSpan={7} className="text-[#84908f]">
                  Nothing recorded yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((h) => {
              const b = S.fishBatches.find((x) => x.batch === h.batch);
              return (
                <TRow key={h.id}>
                  <Td>
                    {fmtD(h.date)}
                    <Recorded at={h.createdAt} date={h.date} />
                  </Td>
                  <Td className="font-semibold">{h.batch}</Td>
                  <Td right>{b ? daysIn(b, h.date) : "—"}</Td>
                  <Td>
                    <Badge label={KIND_LABEL[h.kind] ?? h.kind} bg={h.kind === "treatment" ? "#fcf2de" : "#e3efee"} fg={h.kind === "treatment" ? "#7a5410" : "#044647"} />
                  </Td>
                  <Td>
                    {h.product}
                    {h.notes ? <div className="text-[12px] text-[#84908f]">{h.notes}</div> : null}
                    {h.item ? (
                      <div className="text-[12px] text-[#84908f]">
                        {h.qty} {S.invItems.find((i) => i.id === h.item)?.unit ?? ""} from the store
                      </div>
                    ) : null}
                  </Td>
                  <Td className="text-[#465657]">{h.dosage || "—"}</Td>
                  <Td right>
                    <DeleteButton kind="fishHealth" id={h.id} what={`the ${fmtD(h.date)} ${h.product} record`} />
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Note>
        Choose what was drawn — from the Fish store or the main store — and it comes off Inventory; deleting the record
        puts it back.
      </Note>
    </>
  );
}
