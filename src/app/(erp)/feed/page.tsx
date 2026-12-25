"use client";

import { monthName } from "@/lib/dates";
import { Banknote, TriangleAlert, Wheat } from "lucide-react";

import { useErp } from "@/lib/erp/store";
import {
  finishedPositions,
  fmtD,
  fmtK,
  fmtN,
  ingredientPositions,
  runPositions,
} from "@/lib/erp/derive";
import { Card, CardTitle, ForestTile, Kpi, PageHeader } from "@/components/erp/ui";

export default function FeedDashboard() {
  const S = useErp();
  const ingPos = ingredientPositions(S.ingredients, S.deliveries, S.runs);
  const runPos = runPositions(S.runs, S.products);
  const finPos = finishedPositions(S.products, S.runs, S.feedSales);
  const lowCount = ingPos.filter((i) => i.st !== "in-stock").length;
  const salesMonth = S.feedSales
    .filter((s) => s.date >= S.today.slice(0, 8) + "01")
    .reduce((a, s) => a + s.bags * s.price, 0);

  const recent = [...runPos]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  return (
    <>
      <PageHeader title="Feed mill" />

      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[finPos[0], finPos[1]].map((p, i) =>
          p && i === 0 ? (
            <ForestTile
              key={p.id}
              label={p.name}
              value={`${fmtK(Math.max(0, p.bags))} bags`}
              icon={Wheat}
            />
          ) : p ? (
            <Kpi
              key={p.id}
              label={p.name}
              value={`${fmtK(Math.max(0, p.bags))} bags`}
              icon={Wheat}
            />
          ) : (
            <Kpi key={`none-${i}`} label="Finished feed" value="—" />
          )
        )}
        <Kpi
          label="Low ingredients"
          value={String(lowCount)}
          help="Below their reorder level"
          color="#c7264b"
          icon={TriangleAlert}
        />
        <Kpi
          label={`Feed sales in ${monthName(S.today)}`}
          value={fmtN(salesMonth)}
          help="Includes feed issued to the farm's own divisions"
          color="#3a8bd6"
          icon={Banknote}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3.5">
        <Card className="px-5 py-4">
          <CardTitle>Latest production runs</CardTitle>
          <div className="mt-2.5">
            {recent.length === 0 ? (
              <div className="py-2 text-[13px] text-[#8d9893]">No production runs yet.</div>
            ) : null}
            {recent.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-3 border-b border-[#e8ecea] py-[9px]"
              >
                <div className="w-[100px] text-[13.5px] font-bold">{r.run}</div>
                <div className="w-[52px] text-[12.5px] tabular-nums text-[#8d9893]">
                  {fmtD(r.date)}
                </div>
                <div className="flex-1 text-[13.5px]">{r.pname}</div>
                <div className="text-[13px] tabular-nums">{fmtK(r.output)} kg</div>
                <div
                  className={`text-[13px] tabular-nums ${r.yieldPct >= 97 ? "text-[#5e6b66]" : "font-semibold text-[#9a6a12]"}`}
                >
                  {r.yieldPct.toFixed(1)}% yield
                </div>
              </div>
            ))}
          </div>
        </Card>

        {lowCount ? (
          <Card className="px-5 py-4">
            <CardTitle>Low ingredient stock</CardTitle>
            <div className="mt-2.5">
              {ingPos
                .filter((i) => i.st !== "in-stock")
                .map((i) => (
                  <div
                    key={i.id}
                    className="flex items-center justify-between border-b border-[#e8ecea] py-[7px]"
                  >
                    <div className="text-[13.5px]">{i.name}</div>
                    <div className="text-[12.5px] font-bold tabular-nums text-[#c7264b]">
                      {fmtK(i.onHand)} kg left
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        ) : null}
      </div>
    </>
  );
}
