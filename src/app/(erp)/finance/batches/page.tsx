"use client";

import { useState } from "react";

import { fmtK, fmtN } from "@/lib/erp/derive";
import { batchEstimates, broilerBatchEstimates, fishBatchEstimates } from "@/lib/erp/finance";
import { fishSpeciesOf } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { FinanceTabs } from "@/components/erp/FinanceTabs";
import { Badge, Card, CardTitle, Help, PageHeader, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { Drawer, FieldRow, FormError, TextField } from "@/components/erp/Drawer";

/** Each batch from purchase to selling its birds. */
export default function FinanceBatches() {
  const S = useErp();
  const rows = batchEstimates(S, S.today);
  const paged = usePaged(rows);
  const birdRows = broilerBatchEstimates(S);
  const birdPage = usePaged(birdRows);
  const canEdit = S.canDo("finance", "admin");
  const fishRows = fishBatchEstimates(S);
  const fishPage = usePaged(fishRows);
  const [fishEdit, setFishEdit] = useState<{ batch: string; purchaseCost: string } | null>(null);
  const saveFish = async () => {
    const purchaseCost = Number(fishEdit!.purchaseCost);
    if (!Number.isInteger(purchaseCost) || purchaseCost < 0) return setError("Enter the cost in whole naira.");
    const r = await S.setFishBatchCost({ batch: fishEdit!.batch, purchaseCost });
    if (!r.ok) return setError(r.error);
    setFishEdit(null);
  };

  const [edit, setEdit] = useState<{ batch: string; purchaseCost: string; birdPrice: string; birds?: boolean } | null>(null);
  const [error, setError] = useState("");
  const save = async () => {
    const purchaseCost = Number(edit!.purchaseCost);
    const birdPrice = Number(edit!.birdPrice);
    if (!Number.isInteger(purchaseCost) || purchaseCost < 0) return setError("Enter the cost in whole naira.");
    if (!Number.isInteger(birdPrice) || birdPrice < 0) return setError("Enter the price in whole naira.");
    const costs = { batch: edit!.batch, purchaseCost, birdPrice };
    const r = edit!.birds ? await S.setBroilerBatchCosts(costs) : await S.setBatchCosts(costs);
    if (!r.ok) return setError(r.error);
    setEdit(null);
  };

  return (
    <>
      <PageHeader
        title="Batch estimate"
        help="Each batch's figures since it arrived. Salaries and other shared costs aren't split between batches, so they're not included."
      />
      <FinanceTabs />

      <Drawer
        open={edit !== null}
        onClose={() => setEdit(null)}
        title={`Costs of ${edit?.batch ?? "batch"}`}
        onSubmit={() => void save()}
        submitLabel="Save costs"
      >
        {edit ? (
          <FieldRow>
            <TextField
              label="Purchase cost (₦)"
              type="number"
              value={edit.purchaseCost}
              onChange={(v) => setEdit({ ...edit, purchaseCost: v })}
              placeholder="The whole batch"
            />
            <TextField
              label="Expected price per bird (₦)"
              type="number"
              value={edit.birdPrice}
              onChange={(v) => setEdit({ ...edit, birdPrice: v })}
              placeholder="4200"
            />
          </FieldRow>
        ) : null}
        <FormError message={error} />
      </Drawer>

      <Card className="overflow-hidden [&_td]:px-2.5 [&_th]:px-2.5">
        <Table pager={paged.pager}>
          <THead>
            <Th>Batch</Th>
            <Th right>Purchase</Th>
            <Th right>Feed</Th>
            <Th right>Expenses</Th>
            <Th right>Eggs</Th>
            <Th right>Manure</Th>
            <Th right>Birds sold</Th>
            <Th right>Birds left</Th>
            <Th right>
              <span className="inline-flex items-center gap-1">
                Net
                <Help>Eggs, manure, birds sold and birds left at the expected price, minus purchase, feed and expenses.</Help>
              </span>
            </Th>
            <Th right />
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <Td colSpan={10} className="text-[#8d9893]">
                  No batches yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((b) => (
              <TRow key={b.batch}>
                <Td>
                  <span className="font-semibold">{b.batch}</span>
                  {b.status === "closed" ? (
                    <span className="ml-2">
                      <Badge label="Closed" bg="#e8ecea" fg="#5e6b66" />
                    </span>
                  ) : null}
                  <div className="text-[12px] text-[#8d9893]">{b.breed}</div>
                </Td>
                <Td right>{b.purchaseCost ? fmtN(b.purchaseCost) : "—"}</Td>
                <Td right>{fmtN(b.feedCost)}</Td>
                <Td right>{fmtN(b.expenses)}</Td>
                <Td right>{fmtN(b.eggSales)}</Td>
                <Td right>{fmtN(b.manureSales)}</Td>
                <Td right>{fmtN(b.birdSales)}</Td>
                <Td right>
                  {fmtN(b.expectedSale)}
                  <div className="text-[11.5px] text-[#8d9893]">
                    {fmtK(b.birdsLeft)} × {fmtN(b.birdPrice)}
                  </div>
                </Td>
                <Td right className="font-semibold">
                  <span style={{ color: b.net < 0 ? "#c7264b" : "#016559" }}>
                    {b.net < 0 ? `(${fmtN(-b.net)})` : fmtN(b.net)}
                  </span>
                  {b.complete ? null : <div className="text-[11.5px] font-normal text-[#9a6a12]">Costs missing</div>}
                </Td>
                <Td right>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setEdit({
                          batch: b.batch,
                          purchaseCost: b.purchaseCost ? String(b.purchaseCost) : "",
                          birdPrice: b.birdPrice ? String(b.birdPrice) : "",
                        });
                      }}
                      className="text-[13px] font-semibold text-[#055a5b]"
                    >
                      Edit
                    </button>
                  ) : null}
                </Td>
              </TRow>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card className="mt-4 overflow-hidden [&_td]:px-2.5 [&_th]:px-2.5">
        <div className="flex items-center gap-1 px-4 pt-3.5">
          <CardTitle>Broilers and Brooding batches</CardTitle>
          <Help>
            Feed is costed at the average price of each unit&apos;s feed. Processed chicken sales are shared out by
            each batch&apos;s carcass weight. Birds Brooding sends on aren&apos;t counted as sales.
          </Help>
        </div>
        <div className="mt-2">
          <Table pager={birdPage.pager}>
            <THead>
              <Th>Batch</Th>
              <Th right>Purchase</Th>
              <Th right>Feed</Th>
              <Th right>Expenses</Th>
              <Th right>Sold live</Th>
              <Th right>Processed</Th>
              <Th right>Birds left</Th>
              <Th right>Net</Th>
              <Th right />
            </THead>
            <tbody>
              {birdRows.length === 0 ? (
                <TRow>
                  <Td colSpan={9} className="text-[#8d9893]">
                    No broiler or brooding batches yet.
                  </Td>
                </TRow>
              ) : null}
              {birdPage.rows.map((b) => (
                <TRow key={b.batch}>
                  <Td>
                    <span className="font-semibold">{b.batch}</span>
                    {b.status === "closed" ? (
                      <span className="ml-2">
                        <Badge label="Closed" bg="#e8ecea" fg="#5e6b66" />
                      </span>
                    ) : null}
                    <div className="flex flex-wrap gap-x-2 text-[12px] text-[#8d9893]">
                      <span>{b.unit === "brooding" ? "Brooding" : "Broilers"}</span>
                      <span>{b.breed}</span>
                      {b.sentOn ? <span>{fmtK(b.sentOn)} sent on</span> : null}
                    </div>
                  </Td>
                  <Td right>{b.purchaseCost ? fmtN(b.purchaseCost) : "—"}</Td>
                  <Td right>{fmtN(b.feedCost)}</Td>
                  <Td right>{fmtN(b.expenses)}</Td>
                  <Td right>{fmtN(b.liveSales)}</Td>
                  <Td right>{b.processedShare ? fmtN(b.processedShare) : "—"}</Td>
                  <Td right>
                    {fmtN(b.expectedSale)}
                    <div className="text-[11.5px] text-[#8d9893]">
                      {fmtK(b.birdsLeft)} × {fmtN(b.birdPrice)}
                    </div>
                  </Td>
                  <Td right className="font-semibold">
                    <span style={{ color: b.net < 0 ? "#c7264b" : "#016559" }}>{b.net < 0 ? `(${fmtN(-b.net)})` : fmtN(b.net)}</span>
                    {b.complete ? null : <div className="text-[11.5px] font-normal text-[#9a6a12]">Costs missing</div>}
                  </Td>
                  <Td right>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          setEdit({
                            batch: b.batch,
                            purchaseCost: b.purchaseCost ? String(b.purchaseCost) : "",
                            birdPrice: b.birdPrice ? String(b.birdPrice) : "",
                            birds: true,
                          });
                        }}
                        className="text-[13px] font-semibold text-[#055a5b]"
                      >
                        Edit
                      </button>
                    ) : null}
                  </Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
      <Drawer
        open={fishEdit !== null}
        onClose={() => setFishEdit(null)}
        title={`Cost of ${fishEdit?.batch ?? "stocking"}`}
        onSubmit={() => void saveFish()}
        submitLabel="Save cost"
      >
        {fishEdit ? (
          <TextField label="Fingerlings cost (₦)" type="number" value={fishEdit.purchaseCost} onChange={(v) => setFishEdit({ ...fishEdit, purchaseCost: v })} placeholder="The whole stocking" />
        ) : null}
        <FormError message={error} />
      </Drawer>
      <Card className="mt-4 overflow-hidden [&_td]:px-2.5 [&_th]:px-2.5">
        <div className="px-4 pt-3.5">
          <CardTitle>Fish stockings</CardTitle>
        </div>
        <div className="mt-2">
          <Table pager={fishPage.pager}>
            <THead>
              <Th>Stocking</Th>
              <Th right>Fingerlings</Th>
              <Th right>Feed</Th>
              <Th right>Sold</Th>
              <Th right>
                <span className="inline-flex items-center gap-1">
                  Net so far
                  <Help>Fish sold minus fingerlings and feed. Fish still in the pond count once they&apos;re sold.</Help>
                </span>
              </Th>
              <Th right />
            </THead>
            <tbody>
              {fishRows.length === 0 ? (
                <TRow>
                  <Td colSpan={6} className="text-[#8d9893]">
                    No fish stocked yet.
                  </Td>
                </TRow>
              ) : null}
              {fishPage.rows.map((b) => (
                <TRow key={b.batch}>
                  <Td>
                    <span className="font-semibold">{b.batch}</span>
                    {b.status === "closed" ? (
                      <span className="ml-2">
                        <Badge label="Closed" bg="#e8ecea" fg="#5e6b66" />
                      </span>
                    ) : null}
                    <div className="text-[12px] text-[#8d9893]">{fishSpeciesOf(b.species).label}</div>
                  </Td>
                  <Td right>{b.purchaseCost ? fmtN(b.purchaseCost) : "—"}</Td>
                  <Td right>{fmtN(b.feedCost)}</Td>
                  <Td right>{fmtN(b.sales)}</Td>
                  <Td right className="font-semibold">
                    <span style={{ color: b.net < 0 ? "#c7264b" : "#016559" }}>{b.net < 0 ? `(${fmtN(-b.net)})` : fmtN(b.net)}</span>
                    {b.complete ? null : <div className="text-[11.5px] font-normal text-[#9a6a12]">Cost missing</div>}
                  </Td>
                  <Td right>
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          setFishEdit({ batch: b.batch, purchaseCost: b.purchaseCost ? String(b.purchaseCost) : "" });
                        }}
                        className="text-[13px] font-semibold text-[#055a5b]"
                      >
                        Edit
                      </button>
                    ) : null}
                  </Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
    </>
  );
}
