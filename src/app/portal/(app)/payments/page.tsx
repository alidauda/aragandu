import { Kpi, PageHeader } from "@/components/erp/ui";
import {
  CreditTable,
  HowToPay,
  InvoicesTable,
  PaymentNotice,
  PaymentsTable,
  Section,
} from "@/components/portal/parts";
import { blockingDebt, debtAmount, naira } from "@/lib/orders";
import { getBuyer } from "@/lib/portal-data";

/** Invoices, what's been paid, and the buyer's credit account. */
export default async function PortalPayments(props: PageProps<"/portal/payments">) {
  const buyer = await getBuyer();
  if (buyer.state !== "buyer") return null;
  const d = buyer.data;
  const { payment } = await props.searchParams;

  const unpaid = d.invoices.filter((v) => v.status === "pending");
  const owed = debtAmount(unpaid);
  const overdue = debtAmount(blockingDebt(d.invoices, d.weekStart));
  const month = d.today.slice(0, 7);
  const paidThisMonth = d.payments
    .filter((p) => p.date.startsWith(month) && p.method !== "credit")
    .reduce((a, p) => a + p.amount, 0);

  return (
    <>
      <PageHeader
        title="Payments"
        help="Anything you pay over an invoice is kept as credit for your next order."
      />
      <PaymentNotice result={typeof payment === "string" ? payment : undefined} />
      {!d.payOnline ? <HowToPay payTo={d.payTo} /> : null}

      <div className="stagger grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Kpi
          label="You owe"
          value={naira.format(owed)}
          color={owed > 0 ? "#9a6a12" : "#016559"}
        />
        <Kpi
          label="Overdue"
          value={naira.format(overdue)}
          help="Unpaid from previous weeks. You can't order until it's paid."
          color={overdue > 0 ? "#c7264b" : "#111814"}
        />
        <Kpi label="Paid this month" value={naira.format(paidThisMonth)} color="#016559" />
        <Kpi
          label="Credit"
          value={naira.format(Math.max(0, d.credit))}
          help="Used first on your next order."
          color={d.credit > 0 ? "#016559" : "#111814"}
        />
      </div>

      <div className="mt-4">
        <Section title="Invoices">
          <InvoicesTable invoices={d.invoices} payOnline={d.payOnline} weekStart={d.weekStart} proofs={d.proofs} />
        </Section>
      </div>

      <div className="mt-4">
        <Section title="Payment history">
          <PaymentsTable payments={d.payments} />
        </Section>
      </div>

      {d.credits.length ? (
        <div className="mt-4">
          <Section title="Credit history">
            <CreditTable credits={d.credits} />
          </Section>
        </div>
      ) : null}

    </>
  );
}
