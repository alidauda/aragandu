"use client";

import { useState } from "react";

import { useErp } from "@/lib/erp/store";
import { fmtD, stBadge } from "@/lib/erp/derive";
import {
  Badge,
  Card,
  CardTitle,
  DeleteButton,
  PageHeader,
  Recorded,
  Table,
  Td,
  Th,
  THead,
  TRow,
  usePaged,
} from "@/components/erp/ui";
import {
  DayField,
  Drawer,
  FieldRow,
  FormError,
  NewButton,
  SelectField,
  TextField,
} from "@/components/erp/Drawer";

export default function LayersHealth() {
  const S = useErp();
  const meds = S.invItems.filter((i) => i.cat === "medication");
  const itemName = (id: number) =>
    S.invItems.find((i) => i.id === id)?.name ?? "—";
  const itemUnit = (id: number) =>
    S.invItems.find((i) => i.id === id)?.unit ?? "";

  const active = S.batches.filter((b) => b.st === "active");
  const batchOptions = active.map((b) => ({ label: b.batch, value: b.batch }));
  // What each select shows is what gets sent: fall back to the first option.
  const pickItem = (id: string) => meds.find((m) => m.id === +id) ?? meds[0];
  const pickBatch = (code: string) => active.find((b) => b.batch === code) ?? active[0];

  const [openVax, setOpenVax] = useState(false);
  const [vaxError, setVaxError] = useState("");
  const [vax, setVax] = useState({
    item: "",
    batch: "",
    house: "",
    route: "Drinking water",
    qty: "",
    status: "done",
    due: "",
    date: "",
  });
  const vaxItem = pickItem(vax.item);
  const vaxBatch = pickBatch(vax.batch);
  // The houses the batch is in (any house if it isn't placed); defaults to the first.
  const vaxHouses = vaxBatch?.placements.length ? vaxBatch.placements.map((p) => p.house) : S.houses.map((h) => h.code);
  const vaxHouse = vaxHouses.includes(vax.house) ? vax.house : (vaxHouses[0] ?? "");

  const [openMed, setOpenMed] = useState(false);
  const [medError, setMedError] = useState("");
  const [med, setMed] = useState({
    item: "",
    reason: "",
    batch: "",
    house: "",
    dosage: "",
    qty: "",
    date: "",
  });
  const medItem = pickItem(med.item);
  const medBatch = pickBatch(med.batch);
  // A batch in several houses: treat one of them, or all ("").
  const medHouses = medBatch?.placements.map((p) => p.house) ?? [];
  const medHouse = medHouses.includes(med.house) ? med.house : "";

  const saveVax = async () => {
    const qty = vax.qty.trim() ? Number(vax.qty) : 0;
    const done = vax.status === "done";
    if (!vaxItem) return setVaxError("Add a medication to Inventory first.");
    if (!vaxBatch) return setVaxError("There's no active flock to vaccinate.");
    if (!vaxHouse) return setVaxError("Add a house first.");
    if (!Number.isFinite(qty) || qty < 0) return setVaxError("Quantity must be 0 or more.");
    if (done && qty <= 0) return setVaxError("Enter the quantity used.");
    if (!done && !vax.due) return setVaxError("Pick the date it's due.");
    if (!done && vax.due < S.today) return setVaxError("A due date can't be in the past.");
    setVaxError("");
    if (!(await S.addVaccination({
      item: vaxItem.id,
      batch: vaxBatch.batch,
      house: vaxHouse,
      route: vax.route,
      qtyUsed: done ? qty : 0,
      status: done ? "done" : "due",
      dueDate: done ? undefined : vax.due,
      date: done ? vax.date || undefined : undefined,
    })).ok) return;
    setVax({ ...vax, qty: "", date: "" });
    setOpenVax(false);
  };

  // A scheduled dose being given: how much, and on which day.
  const [give, setGive] = useState<{ id: number; unit: string; qty: string; date: string } | null>(null);
  const [giveError, setGiveError] = useState("");
  const saveGive = async () => {
    if (!give) return;
    const n = Number(give.qty);
    if (!(n > 0)) return setGiveError("Enter the quantity used.");
    setGiveError("");
    const r = await S.giveVaccination(give.id, n, give.date || undefined);
    if (!r.ok) return setGiveError(r.error);
    setGive(null);
  };

  const saveMed = async () => {
    const qty = med.qty.trim() ? Number(med.qty) : 0;
    if (!medItem) return setMedError("Add a medication to Inventory first.");
    if (!medBatch) return setMedError("There's no active flock to treat.");
    if (!med.reason.trim()) return setMedError("Enter the reason.");
    if (!med.dosage.trim()) return setMedError("Enter the dosage.");
    if (!Number.isFinite(qty) || qty < 0) return setMedError("Quantity must be 0 or more.");
    setMedError("");
    if (!(await S.addMedication({
      item: medItem.id,
      reason: med.reason.trim(),
      batch: medBatch.batch,
      house: medHouse || undefined,
      dosage: med.dosage.trim(),
      qtyUsed: qty,
      status: "ongoing",
      date: med.date || undefined,
    })).ok) return;
    setMed({ ...med, reason: "", dosage: "", qty: "", date: "" });
    setOpenMed(false);
  };

  const vaxPage = usePaged(S.vaccinations);
  const medPage = usePaged(S.medications);
  return (
    <>
      <PageHeader
        title="Health"
        help="Doses are taken from the Layers store. A medication with an egg withdrawal period holds back that house's eggs until it ends."
        action={
          <>
            <NewButton
              onClick={() => {
                setVaxError("");
                setOpenVax(true);
              }}
            >
              Record vaccination
            </NewButton>
            <NewButton
              onClick={() => {
                setMedError("");
                setOpenMed(true);
              }}
            >
              Record medication
            </NewButton>
          </>
        }
      />

      <Drawer
        open={openVax}
        onClose={() => setOpenVax(false)}
        title="Record vaccination"
        onSubmit={saveVax}
        submitLabel="Record vaccination"
      >
        <SelectField
          label="Vaccine"
          value={String(vaxItem?.id ?? "")}
          onChange={(v) => setVax({ ...vax, item: v })}
          options={meds.map((m) => ({
            label: m.expiresOn && m.expiresOn < S.today ? `${m.name} (expired)` : m.name,
            value: String(m.id),
          }))}
        />
        <FieldRow>
          <SelectField
            label="Flock"
            value={vaxBatch?.batch ?? ""}
            onChange={(v) => setVax({ ...vax, batch: v, house: "" })}
            options={batchOptions}
          />
          <SelectField
            label="House"
            value={vaxHouse}
            onChange={(v) => setVax({ ...vax, house: v })}
            options={vaxHouses.map((h) => ({ label: h, value: h }))}
          />
        </FieldRow>
        <FieldRow>
          <SelectField
            label="Route"
            value={vax.route}
            onChange={(v) => setVax({ ...vax, route: v })}
            options={["Drinking water", "Eye drop", "Injection"].map((r) => ({
              label: r,
              value: r,
            }))}
          />
          <SelectField
            label="Status"
            value={vax.status}
            onChange={(v) => setVax({ ...vax, status: v })}
            options={[
              { label: "Given", value: "done" },
              { label: "Scheduled", value: "due" },
            ]}
          />
        </FieldRow>
        {vax.status === "done" ? (
          <FieldRow>
            <TextField
              label={`Quantity used${vaxItem ? ` (${vaxItem.unit})` : ""}`}
              type="number"
              value={vax.qty}
              onChange={(v) => setVax({ ...vax, qty: v })}
              placeholder="18"
            />
            <DayField label="Given on" value={vax.date} onChange={(v) => setVax({ ...vax, date: v })} />
          </FieldRow>
        ) : (
          <TextField label="Due on" type="date" value={vax.due} onChange={(v) => setVax({ ...vax, due: v })} />
        )}
        {vaxItem?.withdrawalDays ? (
          <div className="text-[12.5px] text-[#a3203f]">
            Eggs from {vaxHouse} are held back for {vaxItem.withdrawalDays} days after this dose.
          </div>
        ) : null}
        <FormError message={vaxError} />
      </Drawer>

      <Drawer
        open={give !== null}
        onClose={() => setGive(null)}
        title="Give scheduled dose"
        onSubmit={() => void saveGive()}
        submitLabel="Record dose"
      >
        {give ? (
          <FieldRow>
            <TextField
              label={`Quantity used (${give.unit})`}
              type="number"
              value={give.qty}
              onChange={(v) => setGive({ ...give, qty: v })}
              placeholder="18"
            />
            <DayField label="Given on" value={give.date} onChange={(v) => setGive({ ...give, date: v })} />
          </FieldRow>
        ) : null}
        <FormError message={giveError} />
      </Drawer>

      <Drawer
        open={openMed}
        onClose={() => setOpenMed(false)}
        title="Record medication"
        onSubmit={saveMed}
        submitLabel="Record medication"
      >
        <SelectField
          label="Medication"
          value={String(medItem?.id ?? "")}
          onChange={(v) => setMed({ ...med, item: v })}
          options={meds.map((m) => ({
            label: m.expiresOn && m.expiresOn < S.today ? `${m.name} (expired)` : m.name,
            value: String(m.id),
          }))}
        />
        <TextField
          label="Reason"
          value={med.reason}
          onChange={(v) => setMed({ ...med, reason: v })}
          placeholder="Respiratory signs, cage row 4"
        />
        <FieldRow>
          <SelectField
            label="Flock"
            value={medBatch?.batch ?? ""}
            onChange={(v) => setMed({ ...med, batch: v, house: "" })}
            options={batchOptions}
          />
          <TextField
            label="Quantity used"
            type="number"
            value={med.qty}
            onChange={(v) => setMed({ ...med, qty: v })}
            placeholder="4"
          />
        </FieldRow>
        {medHouses.length > 1 ? (
          <SelectField
            label="Houses treated"
            value={medHouse}
            onChange={(v) => setMed({ ...med, house: v })}
            options={[
              { label: `All of ${medBatch!.batch} (${medHouses.join(", ")})`, value: "" },
              ...medHouses.map((h) => ({ label: `Only ${h}`, value: h })),
            ]}
          />
        ) : null}
        <TextField
          label="Dosage"
          value={med.dosage}
          onChange={(v) => setMed({ ...med, dosage: v })}
          placeholder="1 ml/L, 5 days"
        />
        <DayField label="Given on" value={med.date} onChange={(v) => setMed({ ...med, date: v })} />
        <FormError message={medError} />
      </Drawer>

      <Card className="overflow-hidden">
        <div className="px-4 pt-3.5">
          <CardTitle>Vaccination</CardTitle>
        </div>
        <div className="mt-2">
          <Table pager={vaxPage.pager}>
            <THead>
              <Th>Date</Th>
              <Th>Vaccine</Th>
              <Th>Flock</Th>
              <Th>House</Th>
              <Th>Route</Th>
              <Th right>Used</Th>
              <Th>Status</Th>
              <Th right />
            </THead>
            <tbody>
              {vaxPage.rows.map((v, i) => {
                // A scheduled dose past its date is overdue.
                const status = v.status === "done" ? "done" : v.date < S.today ? "overdue" : "due";
                const b =
                  status === "done"
                    ? { bg: "#e2f0ed", fg: "#016559" }
                    : status === "due"
                      ? { bg: "#fcf2de", fg: "#9a6a12" }
                      : { bg: "#fde8ec", fg: "#c7264b" };
                return (
                  <TRow key={v.id}>
                    <Td>
                      {fmtD(v.date)}
                      <Recorded at={v.createdAt} date={v.date} />
                    </Td>
                    <Td className="font-semibold">{itemName(v.item)}</Td>
                    <Td>{v.batch}</Td>
                    <Td>{v.house}</Td>
                    <Td className="text-[#5e6b66]">{v.route}</Td>
                    <Td right>
                      {v.qtyUsed ? `${v.qtyUsed} ${itemUnit(v.item)}` : "—"}
                    </Td>
                    <Td>
                      {status !== "done" ? <Badge label={status} bg={b.bg} fg={b.fg} /> : null}
                      {v.withdrawalUntil && v.withdrawalUntil >= S.today ? (
                        <div className="mt-1 text-[12px] text-[#a3203f]">Eggs held back until {fmtD(v.withdrawalUntil)}</div>
                      ) : null}
                    </Td>
                    <Td right className="whitespace-nowrap">
                      {status !== "done" ? (
                        <button
                          onClick={() => {
                            setGive({ id: v.id, unit: itemUnit(v.item), qty: "", date: "" });
                            setGiveError("");
                          }}
                          disabled={S.saving}
                          className="mr-1 rounded-[10px] bg-[#055a5b] px-3 py-1.5 text-[12.5px] font-semibold text-white"
                        >
                          Give
                        </button>
                      ) : null}
                      <DeleteButton kind="vaccination" id={v.id} what={`this vaccination (its doses go back to Layers)`} />
                    </Td>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        </div>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="px-4 pt-3.5">
          <CardTitle>Medication</CardTitle>
        </div>
        <div className="mt-2">
          <Table pager={medPage.pager}>
            <THead>
              <Th>Date</Th>
              <Th>Medication</Th>
              <Th>Reason</Th>
              <Th>Flock</Th>
              <Th>Dosage</Th>
              <Th right>Used</Th>
              <Th>Status</Th>
              <Th right />
            </THead>
            <tbody>
              {medPage.rows.map((m, i) => {
                const b = stBadge(m.status === "completed" ? "paid" : "pending");
                return (
                  <TRow key={m.id}>
                    <Td>
                      {fmtD(m.date)}
                      <Recorded at={m.createdAt} date={m.date} />
                    </Td>
                    <Td className="font-semibold">{itemName(m.item)}</Td>
                    <Td>{m.reason}</Td>
                    <Td>{m.batch}</Td>
                    <Td className="text-[#5e6b66]">{m.dosage}</Td>
                    <Td right>
                      {m.qtyUsed ? `${m.qtyUsed} ${itemUnit(m.item)}` : "—"}
                    </Td>
                    <Td>
                      {m.status !== "ongoing" ? <Badge label={m.status} bg={b.bg} fg={b.fg} /> : null}
                      {m.withdrawalUntil && m.withdrawalUntil >= S.today ? (
                        <div className="mt-1 text-[12px] text-[#a3203f]">
                          {m.house ? `${m.house} eggs` : "Eggs"} held back until {fmtD(m.withdrawalUntil)}
                        </div>
                      ) : null}
                    </Td>
                    <Td right>
                      <DeleteButton kind="medication" id={m.id} what={`this medication record (its doses go back to Layers)`} />
                    </Td>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        </div>
      </Card>
    </>
  );
}
