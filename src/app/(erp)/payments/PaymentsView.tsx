"use client";

import Link from "next/link";
import { useState } from "react";

import { downloadCsv } from "@/lib/csv";
import { farmStamp } from "@/lib/dates";
import { fmtD, fmtN } from "@/lib/erp/derive";
import { PAYMENT_METHOD } from "@/lib/orders";
import type { Period } from "@/lib/period";
import { LEDGER_KIND, type LedgerEntry, type OnlineAttempt } from "@/lib/ledger";
import type { ledgerTotals } from "@/lib/ledger";
import { useErp } from "@/lib/erp/store";
import { PeriodPicker } from "@/components/erp/PeriodPicker";
import { Card, CardTitle, Help, Kpi, PageHeader, Recorded, Table, THead, TRow, Td, Th, usePaged } from "@/components/erp/ui";
import { confirmDialog } from "@/components/Dialogs";

export function PaymentsView({
  today,
  period,
  entries,
  online,
  totals,
}: {
  today: string;
  period: Period;
  entries: LedgerEntry[];
  online: OnlineAttempt[];
  totals: ReturnType<typeof ledgerTotals>;
}) {
  const [method, setMethod] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const shown = entries.filter(
    (e) =>
      (!method || e.method === method) &&
      (!kind || e.kind === kind) &&
      (!q.trim() || `${e.buyer} ${e.reference} ${e.for}`.toLowerCase().includes(q.trim().toLowerCase()))
  );

  const exportCsv = () =>
    downloadCsv(
      `argandu-payments-${period.from}-to-${period.to}.csv`,
      shown.map((e) => ({
        date: e.date,
        buyer: e.buyer,
        type: LEDGER_KIND[e.kind],
        amount: e.amount,
        method: e.method ? PAYMENT_METHOD[e.method] : "",
        for: e.for,
        reference: e.reference,
        recorded_by: e.by,
        recorded_at: farmStamp(e.at),
      }))
    );

  const select = "rounded-lg border border-[#d7ddda] bg-white px-2.5 py-1.5 text-[13px]";

  const paged = usePaged(shown, `${method}|${kind}|${q}`);
  const onlinePage = usePaged(online);
  return (
    <>
      <PageHeader
        title="Payments"
        action={
          <button
            onClick={exportCsv}
            disabled={shown.length === 0}
            className="rounded-[10px] border border-[#d7ddda] bg-white px-4 py-2.5 text-[14px] font-semibold text-[#055a5b] disabled:opacity-50"
          >
            Download CSV
          </button>
        }
      />
      <HowBuyersPay />
      <div className="mb-4">
        <PeriodPicker path="/payments" period={period} today={today} />
      </div>

      <div className="stagger grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Kpi
          label="Paid in"
          value={fmtN(totals.received)}
          help="Invoice payments, orders paid up front, advances and overpayments, on the day the money arrived."
          color="#016559"
        />
        <Kpi label="Refunded" value={fmtN(totals.refunded)} color={totals.refunded ? "#c7264b" : "#111814"} />
        <Kpi label="Net paid in" value={fmtN(totals.net)} help="Paid in minus refunded." />
        <Kpi
          label="Credit used on invoices"
          value={fmtN(totals.creditUsed)}
          help="Money paid earlier, now used on invoices. It isn't counted again in Paid in."
          color="#5e6b66"
        />
      </div>
      <div className="mt-3.5 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {totals.byMethod.map((m) => (
          <Card key={m.method} className="px-5 py-3.5">
            <div className="text-[13px] text-[#5e6b66]">{m.label}</div>
            <div className="font-figure mt-0.5 text-[20px] font-bold text-[#111814]">{fmtN(m.amount)}</div>
          </Card>
        ))}
      </div>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3.5">
          <CardTitle>All payments</CardTitle>
          <span className="ml-auto" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, reference or invoice" className={`${select} w-[220px]`} />
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={select}>
            <option value="">All types</option>
            {Object.entries(LEDGER_KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={select}>
            <option value="">All methods</option>
            {(["transfer", "cash", "pos", "paystack", "credit"] as const).map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD[m]}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-2">
          <Table pager={paged.pager}>
            <THead>
              <Th>Date</Th>
              <Th>Customer</Th>
              <Th>Type</Th>
              <Th>For</Th>
              <Th>Method</Th>
              <Th>Reference</Th>
              <Th>Recorded by</Th>
              <Th right>Amount</Th>
            </THead>
            <tbody>
              {shown.length === 0 ? (
                <TRow>
                  <Td colSpan={8} className="text-[#8d9893]">
                    {q || kind || method ? "No payments match the filters." : "No payments in this period."}
                  </Td>
                </TRow>
              ) : null}
              {paged.rows.map((e) => (
                <TRow key={e.key}>
                  <Td>
                    {fmtD(e.date)}
                    <Recorded at={e.at} date={e.date} />
                  </Td>
                  <Td className="font-semibold">{e.buyer}</Td>
                  <Td className="text-[#5e6b66]">{LEDGER_KIND[e.kind]}</Td>
                  <Td>
                    {e.link ? (
                      <Link href={e.link} className="font-medium text-[#055a5b] hover:underline">
                        {e.for}
                      </Link>
                    ) : (
                      <span className="text-[#5e6b66]">{e.for}</span>
                    )}
                  </Td>
                  <Td className="text-[#5e6b66]">{e.method ? PAYMENT_METHOD[e.method] : "—"}</Td>
                  <Td className="!whitespace-normal max-w-[260px] text-[12.5px] text-[#5e6b66]">{e.reference || "—"}</Td>
                  <Td className="text-[#5e6b66]">{e.by}</Td>
                  <Td right className={`font-semibold ${e.kind === "credit-used" ? "text-[#8d9893]" : e.amount < 0 ? "text-[#c7264b]" : ""}`}>
                    {e.amount < 0 ? "−" : ""}
                    {fmtN(Math.abs(e.amount))}
                    <RowDelete entry={e} />
                  </Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>

      {online.length ? (
        <Card className="mt-4 overflow-hidden">
          <div className="flex items-center gap-1 px-4 pt-3.5">
            <CardTitle>Online checkouts not completed</CardTitle>
            <Help>No money reached the farm from these.</Help>
          </div>
          <div className="mt-2">
            <Table pager={onlinePage.pager}>
              <THead>
                <Th>Started</Th>
                <Th>Customer</Th>
                <Th>For</Th>
                <Th>Status</Th>
                <Th>Paystack reference</Th>
                <Th right>Amount</Th>
              </THead>
              <tbody>
                {onlinePage.rows.map((o) => (
                  <TRow key={o.reference}>
                    <Td>{fmtD(o.at.slice(0, 10))}</Td>
                    <Td className="font-semibold">{o.buyer}</Td>
                    <Td>{o.for}</Td>
                    <Td className="capitalize text-[#5e6b66]">{o.status}</Td>
                    <Td className="font-data text-[12px] text-[#5e6b66]">{o.reference}</Td>
                    <Td right>{fmtN(o.amount)}</Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
      ) : null}
    </>
  );
}

/** How customers pay right now, changed in Settings. */
function HowBuyersPay() {
  const S = useErp();
  const canChange = S.can("settings");
  const live = S.paymentMode === "online" && S.paystackReady;
  const account = [S.bankName, S.accountName, S.accountNumber].filter(Boolean).join(", ");
  return (
    <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <p className="flex flex-wrap items-center gap-1 text-[13.5px] text-[#5e6b66]">
        {live ? (
          "Customers pay online with Paystack."
        ) : S.paymentMode === "online" ? (
          "Online payment is on, but Paystack isn't set up. Customers are shown the bank details instead."
        ) : (
          <>
            <span>
              {account ? (
                <>
                  Customers pay by transfer into <span className="font-semibold">{account}</span>.
                </>
              ) : (
                "Customers pay outside the app."
              )}
            </span>
            <Help>Mark orders paid on Egg orders. Record invoice payments on Sales and invoices.</Help>
          </>
        )}
      </p>
      {canChange ? (
        <Link href="/settings" className="text-[13px] font-semibold text-[#055a5b] underline">
          Change in Settings
        </Link>
      ) : null}
    </Card>
  );
}

/** Money admins: remove a payment or credit line entered by mistake. */
function RowDelete({ entry }: { entry: LedgerEntry }) {
  const S = useErp();
  const [error, setError] = useState("");
  if (!S.canDo("money", "admin")) return null;
  const id = Number(entry.key.slice(1));
  return (
    <>
      <button
        type="button"
        disabled={S.saving}
        onClick={async () => {
          const ok = await confirmDialog({
            title: `Delete this ${fmtN(Math.abs(entry.amount))}?`,
            body: `From ${entry.buyer}. It's removed from the books.`,
            confirmLabel: "Delete",
            danger: true,
          });
          if (!ok) return;
          setError("");
          const done = entry.key.startsWith("p") ? S.deletePayment(id) : S.deleteEntry("credit", id);
          void done.then((r) => {
            if (!r.ok) setError(r.error);
          });
        }}
        className="ml-2 text-[12px] font-semibold text-[#c7264b] opacity-60 hover:opacity-100"
      >
        Delete
      </button>
      {error ? <div className="whitespace-normal text-[12px] font-normal text-[#c7264b]">{error}</div> : null}
    </>
  );
}
