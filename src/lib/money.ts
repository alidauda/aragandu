import "server-only";

import { toDbDate } from "@/lib/dates";
import { lineTotal } from "@/lib/erp/derive";
import { RuleError, type Tx } from "@/lib/rules";

/**
 * Money in. Payments land on invoices; anything more than an invoice's
 * balance — or paid with no invoice at all — becomes the buyer's credit,
 * which is drawn automatically against their next invoices.
 */

type Method = "transfer" | "cash" | "pos" | "paystack";

/** A buyer's credit balance: advances and overpayments, less what's been used. */
export async function creditBalance(tx: Tx, customerId: number) {
  const r = await tx.customerCredit.aggregate({ where: { customerId }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}

/**
 * Credit already paying for orders the farm hasn't fulfilled yet. It's
 * spoken for: it can't be spent on anything else.
 */
export async function reservedCredit(tx: Tx, customerId: number) {
  const orders = await tx.eggOrder.findMany({
    where: { customerId, status: "pending" },
    select: { id: true, crates: true, price: true, paidAt: true },
  });
  // Unpaid orders hold only what's been paid towards them so far.
  const part = await tx.customerCredit.groupBy({
    by: ["orderId"],
    where: { customerId, kind: "order", orderId: { in: orders.filter((o) => !o.paidAt).map((o) => o.id) } },
    _sum: { amount: true },
  });
  const paidTowards = new Map(part.map((p) => [p.orderId, p._sum.amount ?? 0]));
  return orders.reduce((a, o) => {
    const total = o.crates * (o.price ?? 0);
    return a + (o.paidAt ? total : Math.min(total, paidTowards.get(o.id) ?? 0));
  }, 0);
}

/** What's been paid towards one order so far (part-payments included). */
export async function paidTowardsOrder(tx: Tx, orderId: number) {
  const r = await tx.customerCredit.aggregate({ where: { orderId, kind: "order" }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}

/** Credit free to spend: the balance less what paid orders are holding. */
export async function availableCredit(tx: Tx, customerId: number) {
  const [balance, reserved] = await Promise.all([creditBalance(tx, customerId), reservedCredit(tx, customerId)]);
  return balance - reserved;
}

/**
 * A line on the buyer's credit account that isn't tied to an invoice:
 * paying for an order up front (+), or a refund (−).
 */
export async function addCredit(
  tx: Tx,
  customerId: number,
  amount: number,
  p: { today: string; by: string; note: string; kind: "order" | "refund" | "advance"; method: Method; orderId?: number }
) {
  await tx.customerCredit.create({
    data: {
      customerId,
      date: toDbDate(p.today),
      amount,
      note: p.note,
      by: p.by,
      kind: p.kind,
      method: p.method,
      orderId: p.orderId ?? null,
    },
  });
}

/** Locks an invoice and returns its total and what's been paid so far. */
async function lockInvoice(tx: Tx, invoiceId: number) {
  const rows = await tx.$queryRaw<{ qty: number; price: number; customerId: number | null; date: Date }[]>`
    SELECT qty, price, "customerId", date FROM invoices WHERE id = ${invoiceId} FOR UPDATE`;
  if (!rows[0]) throw new RuleError("That invoice no longer exists.");
  const paid =
    (await tx.payment.aggregate({ where: { invoiceId }, _sum: { amount: true } }))._sum.amount ?? 0;
  const total = lineTotal(rows[0]);
  const date = rows[0].date.toISOString().slice(0, 10);
  return { total, paid, balance: total - paid, customerId: rows[0].customerId, date };
}

async function markPaidIfCovered(tx: Tx, invoiceId: number, today: string) {
  const { balance } = await lockInvoice(tx, invoiceId);
  if (balance <= 0) {
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: "paid", paidAt: toDbDate(today) } });
  }
}

/**
 * Records money received against an invoice. "balance" pays exactly what's
 * owed. More than the balance is kept as the buyer's credit (walk-ins
 * can't hold credit, so that's refused for them).
 */
export async function receivePayment(
  tx: Tx,
  invoiceId: number,
  amount: number | "balance",
  p: { method: Method; reference: string; today: string; by: string }
) {
  const inv = await lockInvoice(tx, invoiceId);
  if (inv.balance <= 0) throw new RuleError("This invoice is already paid.");
  if (p.today < inv.date) throw new RuleError(`The invoice is dated ${inv.date} — a payment can't be earlier.`);
  const value = amount === "balance" ? inv.balance : amount;
  const applied = Math.min(value, inv.balance);
  const extra = value - applied;
  if (extra > 0 && !inv.customerId) {
    throw new RuleError(
      `Only ${inv.balance.toLocaleString("en-US")} naira is outstanding, and walk-ins can't hold credit.`
    );
  }
  await tx.payment.create({
    data: {
      invoiceId,
      date: toDbDate(p.today),
      amount: applied,
      method: p.method,
      reference: p.reference,
      by: p.by,
    },
  });
  if (extra > 0 && inv.customerId) {
    await tx.customerCredit.create({
      data: {
        customerId: inv.customerId,
        date: toDbDate(p.today),
        amount: extra,
        note: `Overpaid on INV-${String(invoiceId).padStart(5, "0")}${p.reference ? ` (${p.reference})` : ""}`,
        by: p.by,
        kind: "overpayment",
        method: p.method,
      },
    });
  }
  await markPaidIfCovered(tx, invoiceId, p.today);
  return { applied, credit: extra };
}

/** Money paid in advance, with no invoice yet: all of it is credit. */
export async function receiveAdvance(
  tx: Tx,
  customerId: number,
  amount: number,
  p: { method: Method; reference: string; today: string; by: string; note?: string }
) {
  await tx.customerCredit.create({
    data: {
      customerId,
      date: toDbDate(p.today),
      amount,
      note: p.note ?? `Paid in advance by ${p.method}${p.reference ? ` (${p.reference})` : ""}`,
      by: p.by,
      kind: "advance",
      method: p.method,
    },
  });
  // Anything they already owe is settled from it straight away, oldest first.
  const open = await tx.invoice.findMany({
    where: { customerId, status: "pending" },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  for (const v of open) {
    if ((await availableCredit(tx, customerId)) <= 0) break;
    await applyCredit(tx, v.id, p.today, p.by);
  }
}

/**
 * Draws the buyer's free credit against an invoice, as far as it goes.
 * Credit holding a paid order is left alone (see reservedCredit).
 */
export async function applyCredit(tx: Tx, invoiceId: number, day: string, by: string) {
  const inv = await lockInvoice(tx, invoiceId);
  if (!inv.customerId || inv.balance <= 0) return 0;
  // Credit paid in earlier is used on the invoice's own date.
  const today = day < inv.date ? inv.date : day;
  const available = await availableCredit(tx, inv.customerId);
  const use = Math.min(available, inv.balance);
  if (use <= 0) return 0;
  const payment = await tx.payment.create({
    data: {
      invoiceId,
      date: toDbDate(today),
      amount: use,
      method: "credit",
      reference: "From credit",
      by,
    },
  });
  await tx.customerCredit.create({
    data: {
      customerId: inv.customerId,
      date: toDbDate(today),
      amount: -use,
      note: `Used on INV-${String(invoiceId).padStart(5, "0")}`,
      by,
      kind: "draw",
      paymentId: payment.id,
    },
  });
  await markPaidIfCovered(tx, invoiceId, today);
  return use;
}
