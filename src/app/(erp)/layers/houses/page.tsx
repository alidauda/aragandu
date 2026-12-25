"use client";

import { useState } from "react";

import { useErp } from "@/lib/erp/store";
import { fmtK, houseOccupancy } from "@/lib/erp/derive";
import { Card, EditButton, PageHeader } from "@/components/erp/ui";
import {
  Drawer,
  FieldRow,
  FormError,
  NewButton,
  TextField,
} from "@/components/erp/Drawer";
import { confirmDialog } from "@/components/Dialogs";

export default function LayersHouses() {
  const S = useErp();
  const rows = houseOccupancy(S.houses, S.batches);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ code: "", capacity: "" });

  const [error, setError] = useState("");

  const save = async () => {
    const capacity = Number(form.capacity);
    if (!form.code.trim()) return setError("Enter the house name, e.g. H-04 or Hall A.");
    if (!Number.isInteger(capacity) || capacity <= 0) return setError("Enter the capacity in birds.");
    setError("");
    if (!(await S.addHouse({ code: form.code.trim(), capacity })).ok) return;
    setForm({ code: "", capacity: "" });
    setOpen(false);
  };


  // Admin: rename, and capacity (never below the birds already in the house).
  const [edit, setEdit] = useState<{ code: string; name: string; capacity: string } | null>(null);
  const [editError, setEditError] = useState("");
  const saveEdit = async () => {
    if (!edit) return;
    const capacity = Number(edit.capacity);
    if (!Number.isInteger(capacity) || capacity <= 0) return setEditError("Enter the capacity in birds.");
    if (!edit.name.trim()) return setEditError("Enter the house name.");
    setEditError("");
    const r = await S.updateHouse({ code: edit.code, name: edit.name.trim(), capacity });
    if (!r.ok) return setEditError(r.error);
    setEdit(null);
  };

  return (
    <>
      <PageHeader
        title="Houses"
        help="Birds in a house are counted from the active flocks in it."
        action={
          <NewButton
            onClick={() => {
              setError("");
              setOpen(true);
            }}
          >
            Add house
          </NewButton>
        }
      />

      <Drawer
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={`Edit ${edit?.code ?? "house"}`}
        onSubmit={() => void saveEdit()}
        submitLabel="Save house"
      >
        {edit ? (
          <>
            <TextField label="Name" value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} />
            <TextField
              label="Capacity (birds)"
              type="number"
              value={edit.capacity}
              onChange={(v) => setEdit({ ...edit, capacity: v })}
            />
            <button
              type="button"
              disabled={S.saving}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Delete ${edit.code}?`,
                  body: "Only a house with no birds and nothing recorded can be deleted.",
                  confirmLabel: "Delete house",
                  danger: true,
                });
                if (ok) void S.deleteHouse(edit.code).then((r) => (r.ok ? setEdit(null) : setEditError(r.error)));
              }}
              className="self-start text-[12.5px] font-semibold text-[#b3473a]"
            >
              Delete house
            </button>
            <FormError message={editError} />
          </>
        ) : null}
      </Drawer>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Add house"
        onSubmit={save}
        submitLabel="Add house"
      >
        <FieldRow>
          <TextField
            label="Name"
            value={form.code}
            onChange={(v) => setForm({ ...form, code: v })}
            placeholder="H-04"
          />
          <TextField
            label="Capacity (birds)"
            type="number"
            value={form.capacity}
            onChange={(v) => setForm({ ...form, capacity: v })}
            placeholder="3000"
          />
        </FieldRow>
        <FormError message={error} />
      </Drawer>
      <div className="stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {rows.map((h) => {
          const pct = Math.min(100, h.utilisation);
          const tone =
            h.utilisation > 100
              ? "#c7264b"
              : h.utilisation > 85
                ? "#9a6a12"
                : "#055a5b";
          return (
            <Card key={h.code} className="px-5 py-4">
              <div className="flex items-center justify-between">
                <div className="font-sub text-[16px]">
                  {h.code}
                  <EditButton
                    onClick={() => {
                      setEdit({ code: h.code, name: h.code, capacity: String(h.capacity) });
                      setEditError("");
                    }}
                  />
                </div>
                <div
                  className="text-[13px] font-bold tabular-nums"
                  style={{ color: tone }}
                >
                  {h.utilisation.toFixed(0)}%
                </div>
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#8d9893]">
                {h.batch === "—" ? "Empty" : `Batch ${h.batch}`}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#e8ecea]">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: tone }}
                />
              </div>
              <div className="mt-2 text-[12.5px] tabular-nums text-[#5e6b66]">
                {fmtK(h.birds)} of {fmtK(h.capacity)} birds
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
