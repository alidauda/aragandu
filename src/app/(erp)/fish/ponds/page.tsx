"use client";

import { useState } from "react";

import { fmtD, fmtK } from "@/lib/erp/derive";
import { daysIn, FISH_SPECIES, fishAlive, fishSpeciesOf, fmtG, POND_KINDS, pondKindLabel } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import type { FishBatch } from "@/lib/erp/types";
import { confirmDialog } from "@/components/Dialogs";
import { Badge, Card, CardTitle, Note, PageHeader, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { Drawer, FieldRow, FormError, NewButton, SecondButton, SelectField, TextField } from "@/components/erp/Drawer";

const blank = { batch: "", code: "", species: "catfish", supplier: "", fish: "", pond: "", stocked: "", startWeightG: "5" };
const small = "rounded-md px-1.5 text-[12.5px] font-semibold";

/** The ponds, and each stocking of fingerlings from the day it went in until the last fish is sold. */
export default function FishPonds() {
  const S = useErp();
  const admin = S.canDo("fish", "admin");
  const alive = (b: FishBatch) => fishAlive(b, S);
  const batches = [...S.fishBatches].sort((a, b) => (a.st === b.st ? b.stocked.localeCompare(a.stocked) : a.st === "active" ? -1 : 1));
  const paged = usePaged(batches);
  const pondPage = usePaged(S.fishPonds);
  const inPond = (p: string) => S.fishBatches.filter((b) => b.st === "active" && b.pond === p).reduce((a, b) => a + alive(b), 0);

  // Add or edit a stocking.
  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const editing = form?.batch ? S.fishBatches.find((b) => b.batch === form.batch) : undefined;
  const openAdd = () => {
    setForm({ ...blank, pond: S.fishPonds[0]?.code ?? "" });
    setError("");
  };
  const openEdit = (b: FishBatch) => {
    setForm({
      batch: b.batch,
      code: b.batch,
      species: b.species,
      supplier: b.supplier,
      fish: String(b.fish),
      pond: b.pond ?? "",
      stocked: b.stocked,
      startWeightG: String(b.startWeightG),
    });
    setError("");
  };
  const save = async () => {
    if (!form) return;
    const fish = Number(form.fish);
    const startWeightG = Number(form.startWeightG);
    if (!form.code.trim()) return setError("Enter the stocking's code.");
    if (!Number.isInteger(fish) || fish <= 0) return setError("Enter how many fish were stocked.");
    if (!(startWeightG > 0)) return setError("Enter a fingerling's weight in grams.");
    const stocked = form.stocked || S.today;
    if (stocked > S.today) return setError("The stocking date can't be in the future.");
    const fields = {
      species: form.species as "catfish",
      supplier: form.supplier.trim() || "—",
      stocked,
      fish,
      startWeightG,
      pond: form.pond || undefined,
    };
    const code = form.code.trim().toUpperCase();
    const r = editing ? await S.updateFishBatch({ batch: editing.batch, code, ...fields }) : await S.addFishBatch({ batch: code, ...fields });
    if (!r.ok) return setError(r.error);
    setForm(null);
  };

  // Ponds.
  const [pond, setPond] = useState<{ was: string; code: string; kind: string; areaM2: string; capacity: string } | null>(null);
  const [pondError, setPondError] = useState("");
  const savePond = async () => {
    if (!pond) return;
    const capacity = Number(pond.capacity);
    const areaM2 = Number(pond.areaM2 || 0);
    if (!pond.code.trim()) return setPondError("Enter the pond's name.");
    if (!Number.isInteger(capacity) || capacity <= 0) return setPondError("Enter how many fish it's stocked for.");
    if (!(areaM2 >= 0)) return setPondError("Enter the area in square metres, or leave it empty.");
    const code = pond.code.trim().toUpperCase();
    const fields = { code, kind: pond.kind as "earthen", areaM2, capacity };
    const r = pond.was ? await S.updateFishPond({ pond: pond.was, ...fields }) : await S.addFishPond(fields);
    if (!r.ok) return setPondError(r.error);
    setPond(null);
  };

  return (
    <>
      <PageHeader eyebrow="Fish" title="Ponds & stockings" sub="Each stocking from the day it went in until its last fish is sold" action={<NewButton onClick={openAdd}>Stock a pond</NewButton>} />

      <Drawer
        open={form !== null}
        onClose={() => setForm(null)}
        title={editing ? `Edit ${editing.batch}` : "Stock a pond"}
        sub={editing ? "Corrections — its records follow a new code" : "Fingerlings or juveniles put into a pond"}
        onSubmit={() => void save()}
        submitLabel="Save"
      >
        {form ? (
          <>
            <FieldRow>
              <TextField label="Stocking code" value={form.code} onChange={(v) => setForm({ ...form, code: v })} placeholder="CF-2612" />
              <SelectField label="Fish" value={form.species} onChange={(v) => setForm({ ...form, species: v })} options={FISH_SPECIES.map((x) => ({ label: x.label, value: x.key }))} />
            </FieldRow>
            <FieldRow>
              <TextField label="How many" type="number" value={form.fish} onChange={(v) => setForm({ ...form, fish: v })} placeholder="2000" />
              <SelectField
                label="Pond"
                value={form.pond}
                onChange={(v) => setForm({ ...form, pond: v })}
                options={[
                  ...S.fishPonds.map((p) => ({ label: `${p.code} (${fmtK(p.capacity - inPond(p.code))} free)`, value: p.code })),
                  { label: "Not in a pond yet", value: "" },
                ]}
              />
            </FieldRow>
            <TextField label="Supplier" value={form.supplier} onChange={(v) => setForm({ ...form, supplier: v })} placeholder="Hatchery name" />
            <FieldRow>
              <TextField label="Stocked on" type="date" value={form.stocked || S.today} onChange={(v) => setForm({ ...form, stocked: v })} />
              <TextField label="Weight of one (grams)" type="number" value={form.startWeightG} onChange={(v) => setForm({ ...form, startWeightG: v })} />
            </FieldRow>
            <div className="-mt-2 text-[12px] text-[#84908f]">
              Used to work out how much the fish have gained, for FCR. Fingerlings are usually 3–10 g; juveniles 20–50 g.
            </div>
          </>
        ) : null}
        <FormError message={error} />
      </Drawer>

      <Drawer
        open={pond !== null}
        onClose={() => setPond(null)}
        title={pond?.was ? `Edit ${pond.was}` : "Add pond"}
        sub="A pond or tank the farm keeps fish in"
        onSubmit={() => void savePond()}
        submitLabel="Save"
      >
        {pond ? (
          <>
            <FieldRow>
              <TextField label="Name" value={pond.code} onChange={(v) => setPond({ ...pond, code: v })} placeholder="P-01" />
              <SelectField label="Kind" value={pond.kind} onChange={(v) => setPond({ ...pond, kind: v })} options={POND_KINDS.map((k) => ({ label: k.label, value: k.key }))} />
            </FieldRow>
            <FieldRow>
              <TextField label="Stocked for (fish)" type="number" value={pond.capacity} onChange={(v) => setPond({ ...pond, capacity: v })} placeholder="3000" />
              <TextField label="Area (m², optional)" type="number" value={pond.areaM2} onChange={(v) => setPond({ ...pond, areaM2: v })} placeholder="200" />
            </FieldRow>
          </>
        ) : null}
        <FormError message={pondError} />
      </Drawer>

      <Card className="overflow-hidden">
        <Table pager={paged.pager}>
          <THead>
            <Th>Stocking</Th>
            <Th>Pond</Th>
            <Th>Stocked</Th>
            <Th right>Days in</Th>
            <Th right>Stocked at</Th>
            <Th right>Fish</Th>
            <Th right>Left now</Th>
            <Th>Status</Th>
            <Th right />
          </THead>
          <tbody>
            {batches.length === 0 ? (
              <TRow>
                <Td colSpan={9} className="text-[#84908f]">
                  No stockings yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((b) => {
              const n = alive(b);
              return (
                <TRow key={b.batch}>
                  <Td>
                    <span className="font-semibold">{b.batch}</span>
                    <div className="text-[12px] text-[#84908f]">
                      {fishSpeciesOf(b.species).label}
                      {b.supplier && b.supplier !== "—" ? ` · ${b.supplier}` : ""}
                    </div>
                  </Td>
                  <Td>{b.pond ?? "—"}</Td>
                  <Td>{fmtD(b.stocked)}</Td>
                  <Td right>{daysIn(b, b.st === "closed" && b.closedAt ? b.closedAt : S.today)}</Td>
                  <Td right>{fmtG(b.startWeightG)}</Td>
                  <Td right>{fmtK(b.fish)}</Td>
                  <Td right>{fmtK(n)}</Td>
                  <Td>{b.st === "active" ? <Badge label="growing" bg="#e3efee" fg="#044647" /> : <Badge label={`closed ${b.closedAt ? fmtD(b.closedAt) : ""}`} bg="#ebf0ef" fg="#5d6b6b" />}</Td>
                  <Td right className="whitespace-nowrap">
                    {b.st === "active" && n === 0 ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmDialog({ title: `Close ${b.batch}?`, body: "Every fish has left. It stops showing as growing.", confirmLabel: "Close stocking" }))
                            void S.closeFishBatch({ batch: b.batch });
                        }}
                        className={`${small} text-[#055a5b]`}
                      >
                        Close
                      </button>
                    ) : null}
                    {admin ? (
                      <button type="button" onClick={() => openEdit(b)} className={`${small} text-[#055a5b]`}>
                        Edit
                      </button>
                    ) : null}
                    {admin ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmDialog({ title: `Delete ${b.batch}?`, body: "Its daily records, samples and treatments go with it.", confirmLabel: "Delete", danger: true }))
                            void S.deleteFishBatch({ batch: b.batch });
                        }}
                        className={`${small} text-[#c7402f] opacity-70 hover:opacity-100`}
                      >
                        Delete
                      </button>
                    ) : null}
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="flex items-center justify-between px-4 pt-3.5">
          <CardTitle>Ponds</CardTitle>
          <SecondButton
            small
            onClick={() => {
              setPond({ was: "", code: "", kind: "earthen", areaM2: "", capacity: "" });
              setPondError("");
            }}
          >
            Add pond
          </SecondButton>
        </div>
        <div className="mt-2">
          <Table pager={pondPage.pager}>
            <THead>
              <Th>Pond</Th>
              <Th>Kind</Th>
              <Th right>Area</Th>
              <Th right>Stocked for</Th>
              <Th right>Fish now</Th>
              <Th right />
            </THead>
            <tbody>
              {S.fishPonds.length === 0 ? (
                <TRow>
                  <Td colSpan={6} className="text-[#84908f]">
                    No ponds yet — add one before stocking.
                  </Td>
                </TRow>
              ) : null}
              {pondPage.rows.map((p) => (
                <TRow key={p.code}>
                  <Td className="font-semibold">{p.code}</Td>
                  <Td>{pondKindLabel(p.kind)}</Td>
                  <Td right>{p.areaM2 ? `${fmtK(p.areaM2)} m²` : "—"}</Td>
                  <Td right>{fmtK(p.capacity)}</Td>
                  <Td right>{fmtK(inPond(p.code))}</Td>
                  <Td right className="whitespace-nowrap">
                    {admin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setPond({ was: p.code, code: p.code, kind: p.kind, areaM2: p.areaM2 ? String(p.areaM2) : "", capacity: String(p.capacity) });
                            setPondError("");
                          }}
                          className={`${small} text-[#055a5b]`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (await confirmDialog({ title: `Delete ${p.code}?`, body: "Its water readings go with it.", confirmLabel: "Delete", danger: true }))
                              void S.deleteFishPond({ code: p.code });
                          }}
                          className={`${small} text-[#c7402f] opacity-70 hover:opacity-100`}
                        >
                          Delete
                        </button>
                      </>
                    ) : null}
                  </Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
      <Note>
        A stocking closes once every fish has been sold or died. Admins can correct a stocking or a pond; deleting a
        stocking is refused once fish were sold from it.
      </Note>
    </>
  );
}
