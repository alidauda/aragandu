"use client";

import { useState } from "react";

import { useErp } from "@/lib/erp/store";
import { fmtD, fmtEggs, fmtK, ungradedEggs, withdrawals } from "@/lib/erp/derive";
import {
  Card,
  DeleteButton,
  FlockSelect,
  flocksIn,
  HouseSelect,
  PageHeader,
  Recorded,
  Table,
  Td,
  Th,
  THead,
  TRow,
  useHouse,
  usePaged,
  Entry,
} from "@/components/erp/ui";
import { DayInput } from "@/components/erp/Drawer";
import { EditProduction } from "@/components/erp/EditEntry";

const fieldLabel =
  "mb-1.5 text-[13px] font-semibold text-[#465657]";
const fieldInput =
  "rounded-[10px] border border-[#d6dfde] bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#055a5b] focus:ring-2 focus:ring-[#055a5b]/15";

export default function LayersProduction() {
  const S = useErp();
  const [day, setDay] = useState("");
  const held = withdrawals(S.vaccinations, S.medications, day || S.today);
  const ungraded = ungradedEggs(S.prodLog, S.eggMoves, S.eggsPerCrate);
  const [picked, setHouse] = useState("");
  const house = useHouse(picked);
  // Collections are counted in crates and loose pieces.
  const per = S.eggsPerCrate;
  const [flock, setFlock] = useState("");
  const [crates, setCrates] = useState("");
  const [pieces, setPieces] = useState("");
  const [cracked, setCracked] = useState("");
  const [rejects, setRejects] = useState("");
  const [msg, setMsg] = useState("");

  const record = async () => {
    const cr = crates.trim() ? Number(crates) : 0;
    const pc = pieces.trim() ? Number(pieces) : 0;
    const n = cr * per + pc;
    const c = cracked.trim() ? Number(cracked) : 0;
    const r = rejects.trim() ? Number(rejects) : 0;
    if (!house) {
      setMsg("Add a house first.");
      return;
    }
    if (!Number.isInteger(cr) || cr < 0 || !Number.isInteger(pc) || pc < 0) {
      setMsg("Crates and pieces are whole numbers.");
      return;
    }
    if (n <= 0) {
      setMsg("Enter the crates and pieces collected first.");
      return;
    }
    if (flocksIn(S.batches, house).length > 1 && !flock) {
      setMsg("Choose the flock.");
      return;
    }
    if (!Number.isInteger(c) || c < 0 || !Number.isInteger(r) || r < 0) {
      setMsg("Cracked and rejects are whole numbers.");
      return;
    }
    if (c + r > n) {
      setMsg("Cracked + rejects can't exceed total eggs.");
      return;
    }
    if (!(await S.addProduction(house, n, c, r, day || undefined, flock || undefined)).ok) return setMsg("");
    setCrates("");
    setPieces("");
    setCracked("");
    setRejects("");
    setMsg("Recorded ✓");
  };

  const paged = usePaged(S.prodLog);
  return (
    <>
      <PageHeader
        eyebrow="Layers"
        title="Egg production"
        sub="Daily collections, house by house"
      />

      {held.size ? (
        <div className="mb-4 rounded-2xl border border-[#f0cfc9] bg-[#fbeae7] px-4 py-3 text-[14px] text-[#8a2f22]">
          Drug withdrawal{day && day !== S.today ? ` on ${fmtD(day)}` : ""}:{" "}
          {[...held].map(([h, until], i) => (
            <span key={h}>
              {i ? "; " : ""}
              <span className="font-semibold">{h}</span> until {fmtD(until)}
            </span>
          ))}
          . Good eggs from {held.size > 1 ? "these houses" : "this house"} are recorded as withheld and
          can&apos;t be graded or sold.
        </div>
      ) : null}

      <Entry>
        <Card className="mb-4 flex flex-wrap items-end gap-3 px-4 py-3.5">
          <div>
            <div className={fieldLabel}>Date</div>
            <DayInput value={day} onChange={setDay} className={fieldInput} />
          </div>
          <div>
            <div className={fieldLabel}>House</div>
            <HouseSelect
              value={house}
              onChange={(h) => {
                setHouse(h);
                setFlock("");
              }}
              className={fieldInput}
            />
          </div>
          <FlockSelect house={house} value={flock} onChange={setFlock} className={fieldInput} labelClass={fieldLabel} />
          <div>
            <div className={fieldLabel}>Crates</div>
            <input
              type="number" step="any"
              value={crates}
              onChange={(e) => setCrates(e.target.value)}
              placeholder="e.g. 70"
              className={`${fieldInput} w-[100px]`}
            />
          </div>
          <div>
            <div className={fieldLabel}>Pieces</div>
            <input
              type="number" step="any"
              value={pieces}
              onChange={(e) => setPieces(e.target.value)}
              placeholder="0"
              className={`${fieldInput} w-[80px]`}
            />
          </div>
          <div>
            <div className={fieldLabel}>Cracked (pcs)</div>
            <input
              type="number" step="any"
              value={cracked}
              onChange={(e) => setCracked(e.target.value)}
              placeholder="0"
              className={`${fieldInput} w-[80px]`}
            />
          </div>
          <div>
            <div className={fieldLabel}>Rejects (pcs)</div>
            <input
              type="number" step="any"
              value={rejects}
              onChange={(e) => setRejects(e.target.value)}
              placeholder="0"
              className={`${fieldInput} w-[80px]`}
            />
          </div>
          <button
            onClick={record}
            disabled={S.saving}
            className="rounded-[10px] bg-[#055a5b] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#044647] disabled:opacity-50"
          >
            {day && day !== S.today ? `Record collection for ${fmtD(day)}` : "Record today’s collection"}
          </button>
          <div className="ml-auto text-[12.5px] text-[#84908f]">{msg}</div>
        </Card>
      </Entry>

      <Card className="overflow-hidden">
        <Table pager={paged.pager}>
          <THead>
            <Th>Date</Th>
            <Th>House</Th>
            <Th>Flock</Th>
            <Th right>Collected</Th>
            <Th right>Cracked</Th>
            <Th right>Rejects</Th>
            <Th right>Withheld</Th>
            <Th right>Sellable</Th>
            <Th right />
          </THead>
          <tbody>
            {paged.rows.map((p, i) => (
              <TRow key={p.id}>
                <Td>
                  {fmtD(p.date)}
                  <Recorded at={p.createdAt} date={p.date} />
                </Td>
                <Td className="font-semibold">{p.house}</Td>
                <Td className="text-[#465657]">{p.batch ?? "—"}</Td>
                <Td right>
                  {fmtEggs(p.eggs, per)}
                  <div className="text-[11.5px] text-[#84908f]">{fmtK(p.eggs)} eggs</div>
                </Td>
                <Td right className="text-[#b57a12]">
                  {p.cracked}
                </Td>
                <Td right className="text-[#c7402f]">
                  {p.rejects}
                </Td>
                <Td right className="text-[#8a2f22]">{p.withheld || "—"}</Td>
                <Td right className="font-semibold">
                  {fmtEggs(p.eggs - p.cracked - p.rejects - p.withheld, per)}
                </Td>
                <Td right className="whitespace-nowrap">
                  <EditProduction p={p} />
                  <DeleteButton
                    kind="production"
                    id={p.id}
                    what={`the ${fmtD(p.date)} ${p.house} collection${
                      p.eggs - p.cracked - p.rejects - p.withheld > ungraded
                        ? " (crates were graded from these eggs — delete those crates on Egg inventory too)"
                        : ""
                    }`}
                  />
                </Td>
              </TRow>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
