"use client";

import { useState } from "react";

import { fmtKg } from "@/lib/erp/broilers";
import { balance, fmtD, fmtK, fmtN, stBadge } from "@/lib/erp/derive";
import { FISH_PRODUCTS, fishAlive, fishSpeciesOf, fishStats, fmtG } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { receiptsOf, usePayments } from "@/components/erp/PaymentDrawer";
import { ReceiptChip, StaffUpload } from "@/components/erp/Receipts";
import { Badge, Card, DeleteButton, Kpi, Note, PageHeader, Recorded, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";
import { DayField, Drawer, FieldRow, FormError, NewButton, SelectField, TextField } from "@/components/erp/Drawer";

const blank = { batch: "", cust: "", walkIn: "", fish: "", kg: "", pricing: "kg", price: "", paid: "", reference: "", date: "" };

/** Fish harvested and sold — by the kg or by the fish — each on an invoice. */
export default function FishSales() {
  const S = useErp();
  // Recording money is for money admins.
  const money = S.canDo("money", "admin");
  const pay = usePayments();
  const saleOf = (invoiceId: number) => S.fishSales.find((x) => x.invoiceId === invoiceId);
  const rows = S.invoices.filter((v) => FISH_PRODUCTS.includes(v.product)).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const paged = usePaged(rows);
  const month = S.today.slice(0, 7);
  const monthSales = S.fishSales.filter((x) => x.date.slice(0, 7) === month);
  const monthInvoices = rows.filter((v) => v.date.slice(0, 7) === month);
  const owed = rows.filter((v) => v.status === "pending").reduce((a, v) => a + balance(v), 0);
  const soldKg = monthSales.reduce((a, x) => a + x.kg, 0);
  const soldFish = monthSales.reduce((a, x) => a + x.fish, 0);

  const active = S.fishBatches.filter((b) => b.st === "active");
  const stats = fishStats(S, S.today);
  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const batch = form?.batch || active[0]?.batch || "";
  const left = (code: string) => {
    const b = S.fishBatches.find((x) => x.batch === code);
    return b ? fishAlive(b, S) : 0;
  };
  const fish = Number(form?.fish);
  const kg = Number(form?.kg);
  const price = Number(form?.price);
  const total = form?.pricing === "kg" ? kg * price : fish * price;

  const save = async () => {
    if (!form) return;
    if (form.cust === "" && !S.walkIns) return setError("Choose a registered buyer: walk-in sales are switched off.");
    if (form.cust === "" && !form.walkIn.trim()) return setError("Choose the buyer, or enter the walk-in buyer's name.");
    if (!batch) return setError("Stock a pond first.");
    if (!Number.isInteger(fish) || fish <= 0) return setError("Enter how many fish were sold.");
    if (fish > left(batch)) return setError(`${batch} only has ${fmtK(left(batch))} fish.`);
    if (!(kg > 0)) return setError("Enter their weight together, in kg.");
    if (form.pricing === "kg" && !Number.isInteger(kg)) return setError("Weigh to the whole kg when selling by the kg.");
    if (!Number.isInteger(price) || price <= 0) return setError("Enter the price in whole naira.");
    const r = await S.sellFish({
      batch,
      fish,
      kg,
      pricing: form.pricing as "kg",
      price,
      cust: form.cust === "" ? null : Number(form.cust),
      walkIn: form.walkIn.trim(),
      paid: money && form.paid ? { method: form.paid as "cash", reference: form.reference.trim() } : undefined,
      date: form.date || undefined,
    });
    if (!r.ok) return setError(r.error);
    setForm(null);
  };

  return (
    <>
      <PageHeader
        eyebrow="Fish"
        title="Sales"
        sub="Fish harvested and sold, each on an invoice"
        action={
          <NewButton
            onClick={() => {
              setForm(blank);
              setError("");
            }}
          >
            Record sale
          </NewButton>
        }
      />
      {pay.drawer}

      <Drawer open={form !== null} onClose={() => setForm(null)} title="Record sale" sub="The fish come off their stocking" onSubmit={() => void save()} submitLabel="Record sale">
        {form ? (
          <>
            <SelectField
              label="Stocking"
              value={batch}
              onChange={(v) => setForm({ ...form, batch: v })}
              options={active.map((b) => {
                const s = stats.find((x) => x.batch === b.batch);
                return { label: `${b.batch}${b.pond ? ` · ${b.pond}` : ""} (${fmtK(left(b.batch))} ${fishSpeciesOf(b.species).label.toLowerCase()}, about ${fmtG(s?.weightG)})`, value: b.batch };
              })}
            />
            <SelectField
              label="Buyer"
              value={form.cust}
              onChange={(v) => setForm({ ...form, cust: v })}
              options={[{ label: S.walkIns ? "Walk-in buyer" : "Choose a buyer…", value: "" }, ...S.customers.filter((c) => !c.archived).map((c) => ({ label: c.name, value: String(c.id) }))]}
            />
            {form.cust === "" && S.walkIns ? <TextField label="Walk-in buyer's name" value={form.walkIn} onChange={(v) => setForm({ ...form, walkIn: v })} placeholder="Mama Ngozi" /> : null}
            <FieldRow>
              <TextField label="Fish" type="number" value={form.fish} onChange={(v) => setForm({ ...form, fish: v })} placeholder="300" />
              <TextField label="Their weight (kg)" type="number" value={form.kg} onChange={(v) => setForm({ ...form, kg: v })} placeholder="330" />
            </FieldRow>
            <FieldRow>
              <SelectField
                label="Priced"
                value={form.pricing}
                onChange={(v) => setForm({ ...form, pricing: v })}
                options={[
                  { label: "Per kg", value: "kg" },
                  { label: "Per fish", value: "fish" },
                ]}
              />
              <TextField label={form.pricing === "kg" ? "Price per kg ₦" : "Price per fish ₦"} type="number" value={form.price} onChange={(v) => setForm({ ...form, price: v })} placeholder={form.pricing === "kg" ? "3000" : "3500"} />
            </FieldRow>
            {kg > 0 && price > 0 ? (
              <div className="-mt-1 text-[13px] text-[#465657]">
                {fish > 0 ? `${fmtG((1000 * kg) / fish)} a fish · ` : ""}
                <span className="font-semibold">{fmtN(total)}</span> in all
              </div>
            ) : null}
            {money ? (
              <FieldRow>
                <SelectField
                  label="Paid now?"
                  value={form.paid}
                  onChange={(v) => setForm({ ...form, paid: v })}
                  options={[
                    { label: "Not yet", value: "" },
                    { label: "Cash", value: "cash" },
                    { label: "Bank transfer", value: "transfer" },
                    { label: "POS", value: "pos" },
                  ]}
                />
                {form.paid ? <TextField label="Reference (optional)" value={form.reference} onChange={(v) => setForm({ ...form, reference: v })} /> : <div />}
              </FieldRow>
            ) : null}
            <DayField value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
          </>
        ) : null}
        <FormError message={error} />
      </Drawer>

      <div className="stagger mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Kpi label="Sold this month" value={fmtN(monthInvoices.reduce((a, v) => a + v.qty * v.price, 0))} sub={`${fmtK(soldFish)} fish · ${fmtKg(soldKg, 0)}`} color="#055a5b" />
        <Kpi label="Average fish sold" value={soldFish ? fmtG((1000 * soldKg) / soldFish) : "—"} sub="this month" />
        <Kpi label="Owed" value={fmtN(owed)} sub="on these invoices" color={owed ? "#9a6a12" : undefined} />
      </div>

      <Card className="overflow-hidden [&_td]:px-2.5 [&_th]:px-2.5">
        <Table pager={paged.pager}>
          <THead>
            <Th>Date</Th>
            <Th>Buyer</Th>
            <Th>What</Th>
            <Th right>Fish</Th>
            <Th right>Weight</Th>
            <Th right>Price</Th>
            <Th right>Amount</Th>
            <Th>Status</Th>
            <Th right />
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <TRow>
                <Td colSpan={9} className="text-[#84908f]">
                  No fish sold yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((v) => {
              const sale = saleOf(v.id);
              const b = stBadge(v.status);
              return (
                <TRow key={v.id}>
                  <Td>
                    {fmtD(v.date)}
                    <Recorded at={v.createdAt} date={v.date} />
                  </Td>
                  <Td className="font-semibold">{v.name}</Td>
                  <Td>
                    {v.product}
                    {sale ? <div className="text-[12px] text-[#84908f]">{sale.batch}</div> : null}
                  </Td>
                  <Td right>{sale ? fmtK(sale.fish) : "—"}</Td>
                  <Td right>
                    {sale ? fmtKg(sale.kg, 1) : "—"}
                    {sale && sale.fish ? <div className="text-[11.5px] text-[#84908f]">{fmtG((1000 * sale.kg) / sale.fish)} a fish</div> : null}
                  </Td>
                  <Td right>
                    {fmtN(v.price)}
                    <div className="text-[11.5px] text-[#84908f]">per {v.unit === "kg" ? "kg" : "fish"}</div>
                  </Td>
                  <Td right className="font-semibold">
                    {fmtN(v.qty * v.price)}
                    {v.status === "pending" && v.paid > 0 ? <div className="text-[11.5px] font-normal text-[#9a6a12]">{fmtN(balance(v))} due</div> : null}
                  </Td>
                  <Td>
                    <Badge label={v.status === "pending" ? (v.paid > 0 ? "part-paid" : v.cust === null ? "cash due" : "pending") : "paid"} bg={b.bg} fg={b.fg} />
                    <ReceiptChip proofs={receiptsOf(S.proofs, v)} />
                    {v.status === "pending" ? (
                      <div className="mt-0.5">
                        <StaffUpload kind="invoice" id={v.id} due={balance(v)} product={v.product} />
                      </div>
                    ) : null}
                  </Td>
                  <Td right className="whitespace-nowrap">
                    <a href={`/invoices/${v.id}`} target="_blank" className="mr-1 rounded-md px-1.5 text-[12px] font-semibold text-[#055a5b] opacity-70 hover:opacity-100">
                      Invoice
                    </a>
                    {money && (v.status === "pending" || v.paid > 0) ? (
                      <button onClick={() => pay.open(v.id)} disabled={S.saving} className="rounded-[10px] border border-[#c5dcd9] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#055a5b]">
                        {v.status === "pending" ? "Record payment" : "Payments"}
                      </button>
                    ) : null}
                    <DeleteButton kind="invoice" id={v.id} what={`this invoice${v.paid > 0 ? ` and its ${fmtN(v.paid)} of payments` : ""} (the fish go back to their stocking)`} />
                  </Td>
                </TRow>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Note>
        Weigh the fish even when selling by the fish: it gives the weight sold and the FCR. A registered buyer gets the
        invoice by email and sees it in their portal. Only an admin records money received.
      </Note>
    </>
  );
}
