import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/db";
import { releaseUnpaid } from "@/lib/egg-orders";
import { farmToday, fromDbDate, weekStartOf } from "@/lib/dates";
import { getSettings } from "@/lib/erp/queries";
import type { PortalCredit, PortalInvoice, PortalOrder, PortalPayment, PortalProof } from "@/lib/orders";
import { onlinePayments, paymentSettings, type PayTo } from "@/lib/payment-mode";
import { getSession } from "@/lib/session";
import { lineTotal } from "@/lib/erp/derive";

export type BuyerData = {
  name: string;
  email: string;
  weeklyCrates: number;
  cratePrice: number;
  eggsPerCrate: number;
  credit: number;
  /** Credit holding paid orders the farm hasn't fulfilled yet. */
  heldCredit: number;
  today: string;
  weekStart: string;
  payOnline: boolean;
  /** The farm's account, when buyers pay outside the app. */
  payTo: PayTo;
  orders: PortalOrder[];
  invoices: PortalInvoice[];
  payments: PortalPayment[];
  credits: PortalCredit[];
  /** Receipts they've uploaded, newest first. */
  proofs: PortalProof[];
};

export type Buyer =
  | { state: "signed-out" }
  | { state: "not-buyer" }
  | { state: "buyer"; data: BuyerData };

/**
 * The signed-in buyer and everything of theirs the portal shows, scoped to
 * their own customer record — the server is the gate. Cached per request, so
 * the layout and the page share one load.
 */
export const getBuyer = cache(async (): Promise<Buyer> => {
  const session = await getSession();
  if (!session) return { state: "signed-out" };
  const customerId = session.user.customerId;
  if (session.user.role !== "customer" || !customerId || session.user.disabled) {
    return { state: "not-buyer" };
  }

  await releaseUnpaid(prisma, customerId);
  const [customer, settings, orders, invoices, credits, proofs] = await Promise.all([
    prisma.customer.findUnique({ where: { id: customerId } }),
    getSettings(),
    prisma.eggOrder.findMany({
      where: { customerId },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      include: { invoice: { select: { id: true } } },
    }),
    prisma.invoice.findMany({
      where: { customerId },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      include: { payments: { orderBy: [{ date: "desc" }, { id: "desc" }] } },
    }),
    prisma.customerCredit.findMany({
      where: { customerId },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
    prisma.paymentProof.findMany({
      where: { customerId },
      orderBy: { id: "desc" },
      take: 100,
      select: {
        id: true,
        orderId: true,
        invoiceId: true,
        amount: true,
        reference: true,
        status: true,
        rejectReason: true,
        createdAt: true,
      },
    }),
  ]);
  // A removed (archived) buyer's logins are off; treat any stray session the same.
  if (!customer || customer.archivedAt) return { state: "not-buyer" };

  const today = farmToday();
  const [payOnline, payment] = await Promise.all([onlinePayments(), paymentSettings()]);
  return {
    state: "buyer",
    data: {
      name: customer.name,
      email: session.user.email,
      weeklyCrates: customer.weeklyCrates,
      // Their own price when the farm set one.
      cratePrice: customer.cratePrice ?? settings.cratePrice,
      eggsPerCrate: settings.eggsPerCrate,
      credit: credits.reduce((a, c) => a + c.amount, 0),
      // Spoken for: paid orders in full, and what's been paid towards unpaid ones.
      heldCredit: orders
        .filter((o) => o.status === "pending")
        .reduce((a, o) => {
          const total = o.crates * (o.price ?? 0);
          const paid = credits.filter((c) => c.orderId === o.id && c.kind === "order").reduce((x, c) => x + c.amount, 0);
          return a + (o.paidAt ? total : Math.min(total, paid));
        }, 0),
      today,
      weekStart: weekStartOf(today),
      payOnline: payOnline,
      payTo: {
        bankName: payment.bankName,
        accountName: payment.accountName,
        accountNumber: payment.accountNumber,
        note: payment.note,
      },
      orders: orders.map((o) => ({
        id: o.id,
        createdAt: o.createdAt.toISOString(),
        date: fromDbDate(o.date),
        crates: o.crates,
        status: o.status,
        notes: o.notes,
        price: o.price,
        deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
        invoiceId: o.invoice?.id ?? null,
        paidAt: o.paidAt ? o.paidAt.toISOString() : null,
        paidSoFar: credits.filter((c) => c.orderId === o.id && c.kind === "order").reduce((a, c) => a + c.amount, 0),
        payBy: o.payBy ? o.payBy.toISOString() : null,
        declineReason: o.declineReason,
      })),
      invoices: invoices.map((v) => ({
        id: v.id,
        createdAt: v.createdAt.toISOString(),
        date: fromDbDate(v.date),
        product: v.product,
        qty: v.qty,
        unit: v.unit ?? "crates",
        amount: lineTotal(v),
        paid: v.payments.reduce((a, p) => a + p.amount, 0),
        status: v.status,
      })),
      payments: invoices
        .flatMap((v) =>
          v.payments.map((p) => ({
            id: p.id,
            createdAt: p.createdAt.toISOString(),
            date: fromDbDate(p.date),
            invoiceId: v.id,
            amount: p.amount,
            method: p.method,
            reference: p.reference,
          }))
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id),
      credits: credits.map((c) => ({
        id: c.id,
        createdAt: c.createdAt.toISOString(),
        date: fromDbDate(c.date),
        amount: c.amount,
        note: c.note,
      })),
      proofs: proofs.map((p) => ({
        ...p,
        status: p.status === "accepted" || p.status === "rejected" ? p.status : "submitted",
        createdAt: p.createdAt.toISOString(),
      })),
    },
  };
});
