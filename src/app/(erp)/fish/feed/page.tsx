"use client";

import { useState } from "react";

import { fmtKg } from "@/lib/erp/broilers";
import { isDivisionBuyer } from "@/lib/erp/divisions";
import { feedByType, fmtD, fmtN, millFeed, newestFirst } from "@/lib/erp/derive";
import { fishFeedPosition } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { feedTypeName } from "@/components/erp/FeedTypes";
import { Card, CardTitle, DeleteButton, Kpi, Note, PageHeader, Recorded, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { DayField, Drawer, FieldRow, FormError, NewButton, SelectField, TextField } from "@/components/erp/Drawer";

const blank = { supplier: "", product: "", bags: "", bagKg: "15", price: "", date: "" };

/** Fish feed: bought in and from the mill, less what was fed, by type. */
export default function FishFeed() {
  const S = useErp();
  const feed = fishFeedPosition(S, S.today);
  const deliveries = newestFirst(S.broilerFeedDeliveries.filter((d) => d.unit === "fish"));
  const mill = newestFirst(S.feedSales.filter((s) => s.channel === "internal" && isDivisionBuyer(s.buyer, "fish")));
  const byType = feedByType(S.products, [...deliveries, ...millFeed(S.feedSales, S.products, "fish")], S.fishDaily.map((r) => ({ product: r.product, kg: r.feedKg })));
  const typePage = usePaged(byType);
  const delivPage = usePaged(deliveries);
  const millPage = usePaged(mill);
  const firstType = String(S.products[0]?.id ?? "");
  const typeOptions = S.products.map((p) => ({ label: p.name, value: String(p.id) }));

  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const save = async () => {
    if (!form) return;
    const bags = Number(form.bags);
    const bagKg = Number(form.bagKg);
    const price = Number(form.price);
    if (!form.supplier.trim()) return setError("Enter the supplier.");
    if (!(bags > 0)) return setError("Enter the bags delivered.");
    if (!(bagKg > 0)) return setError("Enter the kg in a bag.");
    if (!(price > 0)) return setError("Enter the price per bag.");
    const r = await S.addBroilerFeedDelivery({
      supplier: form.supplier.trim(),
      kg: bags * bagKg,
      pricePerKg: price / bagKg,
      product: Number(form.product || firstType),
      unit: "fish",
      date: form.date || undefined,
    });
    if (!r.ok) return setError(r.error);
    setForm(null);
  };

  return (
    <>
      <PageHeader
        eyebrow="Fish"
        title="Feed"
        sub="Fish feed bought in and from the mill, less what was fed"
        action={
          <NewButton
            onClick={() => {
              setForm(blank);
              setError("");
            }}
          >
            Record delivery
          </NewButton>
        }
      />

      <Drawer open={form !== null} onClose={() => setForm(null)} title="Record delivery" sub="Fish feed bought outside — the mill's transfers arrive on their own" onSubmit={() => void save()} submitLabel="Record delivery">
        {form ? (
          <>
            <TextField label="Supplier" value={form.supplier} onChange={(v) => setForm({ ...form, supplier: v })} placeholder="Coppens, Aller Aqua, Blue Crown…" />
            <SelectField label="Feed type" value={form.product || firstType} onChange={(v) => setForm({ ...form, product: v })} options={typeOptions} />
            <FieldRow>
              <TextField label="Bags" type="number" value={form.bags} onChange={(v) => setForm({ ...form, bags: v })} placeholder="10" />
              <TextField label="Kg in a bag" type="number" value={form.bagKg} onChange={(v) => setForm({ ...form, bagKg: v })} />
            </FieldRow>
            <TextField label="Price per bag ₦" type="number" value={form.price} onChange={(v) => setForm({ ...form, price: v })} placeholder="28000" />
            {Number(form.bags) > 0 && Number(form.bagKg) > 0 ? (
              <div className="-mt-1 text-[13px] text-[#465657]">
                <span className="font-semibold">{fmtKg(Number(form.bags) * Number(form.bagKg), 1)}</span>
                {Number(form.price) > 0 ? ` · ${fmtN(Number(form.price) / Number(form.bagKg))} a kg · ${fmtN(Number(form.bags) * Number(form.price))} in all` : ""}
              </div>
            ) : null}
            <DayField label="Delivered on" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
          </>
        ) : null}
        <FormError message={error} />
      </Drawer>

      <div className="stagger mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Kpi label="Feed on hand" value={fmtKg(feed.stockKg, 1)} sub={feed.daysCover ? `about ${feed.daysCover} days` : "no recent feeding"} color={feed.stockKg < 0 ? "#c7402f" : "#055a5b"} />
        <Kpi label="Fed today" value={fmtKg(feed.usedToday, 1)} color="#9a6a12" />
        <Kpi label="Bought in" value={fmtKg(feed.external, 0)} sub="all time" />
        <Kpi label="From the mill" value={fmtKg(feed.fromMill, 0)} sub="all time" color="#3a8bd6" />
      </div>

      <div className="flex flex-col gap-3.5">
        <Card className="overflow-hidden">
          <div className="px-4 pt-3.5">
            <CardTitle>Stock by feed type</CardTitle>
          </div>
          <div className="mt-2">
            <Table pager={typePage.pager}>
              <THead>
                <Th>Feed type</Th>
                <Th right>Came in</Th>
                <Th right>Fed</Th>
                <Th right>On hand</Th>
              </THead>
              <tbody>
                {byType.length === 0 ? (
                  <TRow>
                    <Td colSpan={4} className="text-[#84908f]">
                      No fish feed yet — record a delivery, or ask the mill on Feed requests.
                    </Td>
                  </TRow>
                ) : null}
                {typePage.rows.map((t) => (
                  <TRow key={t.id ?? "none"}>
                    <Td className="font-semibold">{t.name}</Td>
                    <Td right>{fmtKg(t.in, 1)}</Td>
                    <Td right>{fmtKg(t.used, 1)}</Td>
                    <Td right className="font-semibold">
                      <span style={{ color: t.stock < 0 ? "#c7402f" : undefined }}>{fmtKg(t.stock, 1)}</span>
                    </Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="px-4 pt-3.5">
            <CardTitle>Deliveries</CardTitle>
          </div>
          <div className="mt-2">
            <Table pager={delivPage.pager}>
              <THead>
                <Th>Date</Th>
                <Th>Supplier</Th>
                <Th>Feed type</Th>
                <Th right>Weight</Th>
                <Th right>₦/kg</Th>
                <Th right />
              </THead>
              <tbody>
                {deliveries.length === 0 ? (
                  <TRow>
                    <Td colSpan={6} className="text-[#84908f]">
                      No deliveries yet.
                    </Td>
                  </TRow>
                ) : null}
                {delivPage.rows.map((d) => (
                  <TRow key={d.id}>
                    <Td>
                      {fmtD(d.date)}
                      <Recorded at={d.createdAt} date={d.date} />
                    </Td>
                    <Td>{d.supplier}</Td>
                    <Td>{feedTypeName(S.products, d.product)}</Td>
                    <Td right>{fmtKg(d.kg, 1)}</Td>
                    <Td right>{d.pricePerKg ? fmtN(d.pricePerKg) : "—"}</Td>
                    <Td right>
                      <DeleteButton kind="broilerFeedDelivery" id={d.id} what={`the ${fmtD(d.date)} delivery from ${d.supplier}`} />
                    </Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="px-4 pt-3.5">
            <CardTitle>From the mill</CardTitle>
          </div>
          <div className="mt-2">
            <Table pager={millPage.pager}>
              <THead>
                <Th>Date</Th>
                <Th>Feed type</Th>
                <Th right>Bags</Th>
              </THead>
              <tbody>
                {mill.length === 0 ? (
                  <TRow>
                    <Td colSpan={3} className="text-[#84908f]">
                      Nothing from the mill yet.
                    </Td>
                  </TRow>
                ) : null}
                {millPage.rows.map((s) => (
                  <TRow key={s.id}>
                    <Td>
                      {fmtD(s.date)}
                      <Recorded at={s.createdAt} date={s.date} />
                    </Td>
                    <Td>{feedTypeName(S.products, s.product)}</Td>
                    <Td right>{s.bags}</Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
      </div>
      <Note>
        Fish feed is counted in kg. Feed of a type can&apos;t be given beyond what&apos;s on hand of it. Ask the mill on
        Feed requests; what it sends shows here on its own.
      </Note>
    </>
  );
}
