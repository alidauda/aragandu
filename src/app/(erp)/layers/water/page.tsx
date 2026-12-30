"use client";

import { useState } from "react";

import { useErp } from "@/lib/erp/store";
import { fmtD, fmtK } from "@/lib/erp/derive";
import {
  Card,
  DeleteButton,
  FlockSelect,
  flocksIn,
  HouseSelect,
  Kpi,
  Note,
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
import { EditWater } from "@/components/erp/EditEntry";

const fieldLabel =
  "mb-1.5 text-[13px] font-semibold text-[#465657]";
const fieldInput =
  "rounded-[10px] border border-[#d6dfde] bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#055a5b] focus:ring-2 focus:ring-[#055a5b]/15";

export default function LayersWater() {
  const S = useErp();
  const [picked, setHouse] = useState("");
  const house = useHouse(picked);
  const [flock, setFlock] = useState("");
  const [litres, setLitres] = useState("");
  const [msg, setMsg] = useState("");
  const [day, setDay] = useState("");

  const today = S.waterLogs
    .filter((w) => w.date === S.today)
    .reduce((a, w) => a + w.litres, 0);
  const days = new Set(S.waterLogs.map((w) => w.date)).size || 1;
  const avg = S.waterLogs.reduce((a, w) => a + w.litres, 0) / days;

  const record = async () => {
    const n = parseFloat(litres);
    if (!house) {
      setMsg("Add a house first.");
      return;
    }
    if (!n || n <= 0) {
      setMsg("Enter litres first.");
      return;
    }
    if (flocksIn(S.batches, house).length > 1 && !flock) {
      setMsg("Choose the flock.");
      return;
    }
    if (!(await S.addWaterLog({ house, batch: flock || undefined, litres: n, date: day || undefined })).ok) return setMsg("");
    setLitres("");
    setMsg("Logged ✓");
  };

  const paged = usePaged(S.waterLogs);
  return (
    <>
      <PageHeader
        eyebrow="Layers"
        title="Water"
        sub="Metering, not stock — litres per house"
      />

      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Kpi label="Used today" value={`${fmtK(today)} L`} sub="across all houses" />
        <Kpi
          label="Daily average"
          value={`${fmtK(avg)} L`}
          sub="recent logged days"
          color="#3a8bd6"
        />
      </div>

      <Entry>
        <Card className="mb-4 mt-4 flex flex-wrap items-end gap-3 px-4 py-3.5">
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
            <div className={fieldLabel}>Litres</div>
            <input
              type="number" step="any"
              value={litres}
              onChange={(e) => setLitres(e.target.value)}
              placeholder="e.g. 1200"
              className={`${fieldInput} font-data w-[110px]`}
            />
          </div>
          <button
            onClick={record}
            disabled={S.saving}
            className="rounded-[10px] bg-[#055a5b] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#044647] disabled:opacity-50"
          >
            Log water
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
            <Th right>Litres</Th>
            <Th right />
          </THead>
          <tbody>
            {paged.rows.map((w, i) => (
              <TRow key={w.id}>
                <Td>
                  {fmtD(w.date)}
                  <Recorded at={w.createdAt} date={w.date} />
                </Td>
                <Td className="font-semibold">{w.house}</Td>
                <Td className="text-[#465657]">{w.batch ?? "—"}</Td>
                <Td right>{fmtK(w.litres)}</Td>
                <Td right className="whitespace-nowrap">
                  <EditWater w={w} />
                  <DeleteButton kind="water" id={w.id} what={`the ${fmtD(w.date)} ${w.house} water log`} />
                </Td>
              </TRow>
            ))}
          </tbody>
        </Table>
      </Card>
      <Note>Water is metering, not stock — a plain log, no ledger.</Note>
    </>
  );
}
