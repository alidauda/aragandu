"use client";

import { useState } from "react";

import { useErp } from "@/lib/erp/store";
import { fmtK, ingredientPositions, stBadge } from "@/lib/erp/derive";
import {
  Drawer,
  FieldRow,
  FormError,
  NewButton,
  SelectField,
  TextField,
} from "@/components/erp/Drawer";
import {
  Badge,
  Card,
  DeleteButton,
  EditButton,
  PageHeader,
  Recorded,
  Table,
  Td,
  Th,
  THead,
  TRow,
  usePaged,
} from "@/components/erp/ui";

export default function FeedIngredients() {
  const S = useErp();
  const rows = ingredientPositions(S.ingredients, S.deliveries, S.runs);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    cat: "energy",
    reorder: "",
  });

  const [error, setError] = useState("");

  const save = async () => {
    const reorder = form.reorder.trim() === "" ? 0 : Number(form.reorder);
    if (!form.code.trim()) return setError("Enter a code, e.g. ING-MAIZE.");
    if (!form.name.trim()) return setError("Enter the ingredient name.");
    if (!Number.isFinite(reorder) || reorder < 0) return setError("Reorder level must be 0 or more.");
    setError("");
    if (!(await S.addIngredient({
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      cat: form.cat as "energy",
      reorder,
    })).ok) return;
    setForm({ code: "", name: "", cat: "energy", reorder: "" });
    setOpen(false);
  };


  // Admin: name, category and reorder level (the code stays fixed).
  const [edit, setEdit] = useState<{ id: number; name: string; cat: string; reorder: string } | null>(null);
  const [editError, setEditError] = useState("");
  const saveEdit = async () => {
    if (!edit) return;
    const reorder = Number(edit.reorder || 0);
    if (!edit.name.trim()) return setEditError("Enter the ingredient name.");
    if (!Number.isFinite(reorder) || reorder < 0) return setEditError("Reorder level must be 0 or more.");
    setEditError("");
    const r = await S.updateIngredient({
      id: edit.id,
      name: edit.name.trim(),
      cat: edit.cat as "energy",
      reorder,
    });
    if (!r.ok) return setEditError(r.error);
    setEdit(null);
  };

  const paged = usePaged(rows);
  return (
    <>
      <PageHeader
        title="Ingredients"
        action={
          <NewButton
            onClick={() => {
              setError("");
              setOpen(true);
            }}
          >
            Add ingredient
          </NewButton>
        }
      />

      <Drawer
        open={edit !== null}
        onClose={() => setEdit(null)}
        title="Edit ingredient"
        onSubmit={() => void saveEdit()}
        submitLabel="Save ingredient"
      >
        {edit ? (
          <>
            <TextField label="Name" value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} />
            <FieldRow>
              <SelectField
                label="Category"
                value={edit.cat}
                onChange={(v) => setEdit({ ...edit, cat: v })}
                options={["energy", "protein", "fibre", "mineral", "additive"].map((c) => ({ label: c[0].toUpperCase() + c.slice(1), value: c }))}
              />
              <TextField
                label="Reorder level (kg)"
                type="number"
                value={edit.reorder}
                onChange={(v) => setEdit({ ...edit, reorder: v })}
              />
            </FieldRow>
            <FormError message={editError} />
          </>
        ) : null}
      </Drawer>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Add ingredient"
        onSubmit={save}
        submitLabel="Add ingredient"
      >
        <FieldRow>
          <TextField
            label="Code"
            value={form.code}
            onChange={(v) => setForm({ ...form, code: v })}
            placeholder="ING-GNC"
          />
          <SelectField
            label="Category"
            value={form.cat}
            onChange={(v) => setForm({ ...form, cat: v })}
            options={["energy", "protein", "fibre", "mineral", "additive"].map(
              (c) => ({ label: c[0].toUpperCase() + c.slice(1), value: c })
            )}
          />
        </FieldRow>
        <TextField
          label="Name"
          value={form.name}
          onChange={(v) => setForm({ ...form, name: v })}
          placeholder="Groundnut Cake"
        />
        <TextField
          label="Reorder level (kg)"
          type="number"
          value={form.reorder}
          onChange={(v) => setForm({ ...form, reorder: v })}
          placeholder="500"
        />
        <FormError message={error} />
      </Drawer>
      <Card className="overflow-hidden">
        <Table pager={paged.pager}>
          <THead>
            <Th>Ingredient</Th>
            <Th>Category</Th>
            <Th right>Received kg</Th>
            <Th right>Used kg</Th>
            <Th right>On hand kg</Th>
            <Th right>Reorder level kg</Th>
            <Th right>Avg ₦/kg</Th>
            <Th>Status</Th>
          </THead>
          <tbody>
            {paged.rows.map((r) => {
              const b = stBadge(r.st);
              return (
                <TRow key={r.id}>
                  <Td>
                    <span className="font-semibold">{r.name}</span>{" "}
                    <span className="text-xs text-[#8d9893]">{r.code}</span>
                    <EditButton
                      onClick={() => {
                        setEdit({ id: r.id, name: r.name, cat: r.cat, reorder: String(r.reorder) });
                        setEditError("");
                      }}
                    />
                    <DeleteButton kind="ingredient" id={r.id} what={r.name} />
                    <Recorded at={r.createdAt} />
                  </Td>
                  <Td className="capitalize text-[#5e6b66]">{r.cat}</Td>
                  <Td right>{fmtK(r.recv)}</Td>
                  <Td right>{fmtK(r.used)}</Td>
                  <Td right className="font-bold">
                    {fmtK(r.onHand)}
                  </Td>
                  <Td right className={r.st === "low" ? "font-semibold text-[#9a6a12]" : "text-[#5e6b66]"}>
                    {r.reorder ? fmtK(r.reorder) : "—"}
                  </Td>
                  <Td right>{fmtK(Math.round(r.avg))}</Td>
                  <Td>
                    {r.st !== "in-stock" ? <Badge label={r.st} bg={b.bg} fg={b.fg} /> : null}
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
