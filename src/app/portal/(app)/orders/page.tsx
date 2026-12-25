import { Kpi, PageHeader } from "@/components/erp/ui";
import { DebtBanner, HowToPay, NewOrderButton, OrdersTable, PaymentNotice, Section } from "@/components/portal/parts";
import { allocationLeft, blockingDebt, cratesOrderedInWeek, debtAmount } from "@/lib/orders";
import { getBuyer } from "@/lib/portal-data";

/** Every order the buyer has placed, and the button to place (and pay for) another. */
export default async function PortalOrders(props: PageProps<"/portal/orders">) {
  const buyer = await getBuyer();
  if (buyer.state !== "buyer") return null;
  const d = buyer.data;
  const { payment } = await props.searchParams;

  const ordered = cratesOrderedInWeek(d.orders, d.weekStart);
  const left = allocationLeft(d.weeklyCrates, ordered);
  const blocking = blockingDebt(d.invoices, d.weekStart);
  const unpaid = d.orders.filter((o) => o.status === "pending" && !o.paidAt);
  const withFarm = d.orders.filter((o) => o.status === "pending" && o.paidAt);
  const toConfirm = d.orders.filter((o) => o.status === "fulfilled" && !o.deliveredAt);

  return (
    <>
      <PageHeader
        title="Orders"
        help="You pay when you order. If the farm can't supply all of a paid order, the rest is kept as your credit."
        action={
          <NewOrderButton
            left={left}
            used={ordered}
            weeklyCrates={d.weeklyCrates}
            cratePrice={d.cratePrice}
            eggsPerCrate={d.eggsPerCrate}
            blocked={blocking.length > 0}
            weekStart={d.weekStart}
            freeCredit={d.credit - d.heldCredit}
            payOnline={d.payOnline}
            payTo={d.payTo}
          />
        }
      />
      <PaymentNotice result={typeof payment === "string" ? payment : undefined} />
      <DebtBanner owed={debtAmount(blocking)} count={blocking.length} payOnline={d.payOnline} />
      {!d.payOnline && unpaid.length ? <HowToPay payTo={d.payTo} /> : null}

      <div className="stagger grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Kpi
          label="Crates left this week"
          value={`${left} of ${d.weeklyCrates}`}
          help="Your weekly allowance resets every Monday."
        />
        <Kpi
          label="Unpaid orders"
          value={String(unpaid.length)}
          help="Unpaid orders are released after 24 hours."
          color={unpaid.length ? "#9a6a12" : "#111814"}
        />
        <Kpi label="Being prepared" value={String(withFarm.length)} color="#3a8bd6" />
        <Kpi label="On its way" value={String(toConfirm.length)} color="#3a8bd6" />

      </div>

      <div className="mt-4">
        <Section title="All orders">
          <OrdersTable orders={d.orders} payOnline={d.payOnline} proofs={d.proofs} />
        </Section>
      </div>
    </>
  );
}
