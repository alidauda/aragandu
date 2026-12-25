"use client";

import { useErp } from "@/lib/erp/store";
import { capacityPositions, fmtK } from "@/lib/erp/derive";
import {
  Card,
  CardTitle,
  PageHeader,
  Table,
  THead,
  TRow,
  Td,
  Th,
  usePaged,
} from "@/components/erp/ui";

function CapacityLines({ c }: { c: ReturnType<typeof capacityPositions>[number] }) {
  const paged = usePaged(c.lines);
  return (
        <div className="mt-3">
          <Table pager={paged.pager}>
            <THead>
              <Th>Ingredient</Th>
              <Th right>Share</Th>
              <Th right>On hand kg</Th>
              <Th right>Allows kg</Th>
            </THead>
            <tbody>
              {paged.rows.map((l) => (
                <TRow key={l.ing.id}>
                  <Td
                    className={
                      l.ing.name === c.bottleneck ? "font-bold text-[#c7264b]" : ""
                    }
                  >
                    {l.ing.name}
                  </Td>
                  <Td right>{l.sharePct.toFixed(1)}%</Td>
                  <Td right>{fmtK(l.onHand)}</Td>
                  <Td right>{fmtK(l.allows)}</Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
  );
}

export default function FeedCapacity() {
  const S = useErp();
  const caps = capacityPositions(S.products, S.runs, S.ingredients, S.deliveries);

  return (
    <>
      <PageHeader
        title="Capacity"
        help="How much of each product today's ingredient stock can make. The recipe comes from the product's latest production run."
      />

      <div className="stagger flex flex-col gap-3.5">
        {caps.map((c) => (
          <Card key={c.product.id} className="overflow-hidden">
            <div className="px-4 pt-3.5">
              <CardTitle>{c.product.name}</CardTitle>
              <div className="mt-2.5 font-figure text-2xl text-[#055a5b]">
                {fmtK(c.maxMixKg)} kg{" "}
                <span className="text-[13px] font-semibold text-[#8d9893]">
                  about {fmtK(c.bags)} bags
                </span>
              </div>
              <div className="mt-0.5 text-[12.5px] text-[#c7264b]">
                Runs out first: {c.bottleneck}
              </div>
            </div>
            <CapacityLines c={c} />
          </Card>
        ))}
      </div>
    </>
  );
}
