"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { farmToday, fromDbDate, toDbDate, weekStartOf } from "@/lib/dates";
import { addDays } from "@/lib/erp/derive";
import {
  assertNoBlockingDebt,
  crackedEggs,
  crateStock,
  EGG_PRODUCT,
  fulfilEggOrder,
  gradeCrates,
  HOLD_HOURS,
  lockEggStore,
  markOrderPaidIfCovered,
  OPENING_STOCK,
  orderDue,
  placeEggOrder,
  RuleError,
  sellCratesToBuyer,
  takeCrates,
  ungradedEggs,
  type Tx,
} from "@/lib/egg-orders";
import { ASSET_CONDITIONS, CONDITION_LABEL, joinTag } from "@/lib/erp/assets";
import { INV_CATEGORIES } from "@/lib/erp/categories";
import { DIVISIONS, divisionBuyer } from "@/lib/erp/divisions";
import { takeBags, takeFinishedKg, takeIngredients } from "@/lib/feed-stock";
import { takeFromLocation } from "@/lib/inv-stock";
import {
  asGrants,
  canAct,
  canSee,
  DIVISION_SCOPES,
  FUNCTION_ROLES,
  grantsJson,
  hasAdminRole,
  roleLabels,
  locationsOf,
  mayGrant,
  noRoles,
  requestDivisionsOf,
  type Area,
  type Grants,
  type TeamLevel,
  isViewOnly,
  limitLabels,
  tidyLimit,
} from "@/lib/access";
import { grantsOf, heldGrants } from "@/lib/grants";
import { audit, brief } from "@/lib/audit";
import { addCredit, availableCredit, creditBalance, paidTowardsOrder, receiveAdvance, receivePayment } from "@/lib/money";
import { alertAdmins, notifyNewOrder } from "@/lib/notify";
import {
  later,
  mailCreditReceipt,
  mailInvite,
  mailInvoice,
  mailOrderDeclined,
  mailOrderFulfilled,
  mailOrderAwaitingPayment,
  mailOrderPaid,
  mailOrderPartPaid,
  mailPasswordChanged,
  mailPaymentReceipt,
  mailProofRejected,
} from "@/lib/mail";
import { emailEnabled } from "@/lib/email";
import { createResetLink } from "@/lib/password-reset";
import { deleteProofFiles, PROOF_FIELDS } from "@/lib/proofs";
import { setPassword } from "@/lib/users";
import { invNo, naira as money } from "@/lib/orders";
import { createInvite, findOpenInvite } from "@/lib/invites";
import { AuthError, ForbiddenError, requireStaff } from "@/lib/session";
import { fromPhone } from "@/lib/mobile";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "./finance";
import { BROILER_PRODUCT, BROILER_PRODUCTS, EXPENSES_BY_UNIT, PARTS, partOf, PULLET_PRODUCT, RUMINANT_PRODUCTS, speciesOf, type Part } from "./broilers";
import { CRACKED, HENS, MANURE } from "./products";
import { FISH_PRODUCTS, fishSpeciesOf } from "./fish";

/**
 * Every ERP write. Each one re-checks the staff session (actions are plain
 * POST endpoints), validates its input, writes, and refreshes the router so
 * the layout reloads the ledgers and every derived figure moves.
 */

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  /** `signedOut`: the session is gone — the client should go to sign-in. */
  | { ok: false; error: string; signedOut?: boolean };

const id = z.number().int().positive();
const whole = z.number().int().nonnegative();
const qty = z.number().positive().finite();
const level = z.number().nonnegative().finite();
// Money is whole naira; a stray decimal from a form is rounded, not rejected.
const naira = z.number().nonnegative().finite().transform(Math.round);
const rate = z.number().nonnegative().finite();
const text = z.string().trim().min(1).max(200);
const optText = z.string().trim().max(200);
const code = z.string().trim().toUpperCase().min(1).max(40);
/** A house's name as the farm calls it ("H-01", "Hall A"). */
const houseName = z.string().trim().min(1).max(40);

type Ctx = {
  /**
   * The farm day the write is for. For a `dated` record this is the day
   * chosen on the form (today unless backdated), so every date rule —
   * expiry, withdrawal, the allocation week, debt hold — follows it.
   */
  today: string;
  staffId: string;
  staffName: string;
  /** Admin in this action's part of the ERP. */
  isAdmin: boolean;
  /** The farm owner — the only one who can make, change or remove admins. */
  isOwner: boolean;
  /** All their roles (see src/lib/access.ts). */
  grants: Grants;
  /** Adds context to this write's audit entry (e.g. what a delete removed). */
  note: (summary: string, details?: unknown) => void;
};

/** A write whose result the client doesn't need. */
type Opts = {
  /** A day-to-day record that can be entered for an earlier day. */
  dated?: boolean;
};

/**
 * Each action's part of the ERP and the level it needs there (see
 * src/lib/access.ts). An action with no rule is refused. A null area means
 * the check depends on what's being changed and is made inside.
 */
const ACTION_RULE: Record<string, [Area | null, TeamLevel]> = {
  // Layers operations
  addProduction: ["layers", "staff"],
  addEggMove: ["layers", "staff"],
  reviewEggMove: ["layers", "admin"],
  logFeedUse: ["layers", "staff"],
  addBatch: ["layers", "staff"],
  recordMortality: ["layers", "staff"],
  addDailyRecords: ["layers", "staff"],
  setInLay: ["layers", "staff"],
  placeBatch: ["layers", "staff"],
  updateBatch: ["layers", "admin"],
  deleteBatch: ["layers", "admin"],
  deleteHouse: ["layers", "admin"],
  closeBatch: ["layers", "staff"],
  addHouse: ["layers", "staff"],
  updateHouse: ["layers", "admin"],
  addLayersFeedDelivery: ["layers", "staff"],
  addWaterLog: ["layers", "staff"],
  addVaccination: ["layers", "staff"],
  giveVaccination: ["layers", "staff"],
  addMedication: ["layers", "staff"],
  addManure: ["layers", "staff"],
  // Broilers
  addBroilerHouse: [null, "staff"],
  updateBroilerHouse: [null, "admin"],
  deleteBroilerHouse: [null, "admin"],
  addBroilerBatch: [null, "staff"],
  updateBroilerBatch: [null, "admin"],
  closeBroilerBatch: [null, "staff"],
  deleteBroilerBatch: [null, "admin"],
  addBroilerDaily: [null, "staff"],
  addBroilerWeighing: [null, "staff"],
  addBroilerFeedDelivery: [null, "staff"],
  addBroilerHealth: [null, "staff"],
  sellBroilers: [null, "staff"],
  // Fish
  addFishPond: ["fish", "staff"],
  updateFishPond: ["fish", "admin"],
  deleteFishPond: ["fish", "admin"],
  addFishBatch: ["fish", "staff"],
  updateFishBatch: ["fish", "admin"],
  closeFishBatch: ["fish", "staff"],
  deleteFishBatch: ["fish", "admin"],
  addFishDaily: ["fish", "staff"],
  addFishWater: ["fish", "staff"],
  addFishSampling: ["fish", "staff"],
  addFishHealth: ["fish", "staff"],
  sellFish: ["fishsales", "staff"],
  setFishBatchCost: ["finance", "admin"],
  // Brooding and Ruminants
  dispatchToLayers: ["brooding", "staff"],
  addAnimal: ["ruminants", "staff"],
  recordBirth: ["ruminants", "staff"],
  updateAnimal: ["ruminants", "admin"],
  animalLeft: ["ruminants", "staff"],
  addAnimalWeight: ["ruminants", "staff"],
  addAnimalHealth: ["ruminants", "staff"],
  addRuminantFeed: ["ruminants", "staff"],
  sellAnimals: ["ruminantsales", "staff"],
  sellProcessed: ["broilersales", "staff"],
  processBroilers: ["broilers", "staff"],
  addBroilerExpense: [null, "staff"],
  // Finance
  addFinanceEntry: ["finance", "staff"],
  setFinanceMonth: ["finance", "admin"],
  setBatchCosts: ["finance", "admin"],
  setBroilerBatchCosts: ["finance", "admin"],
  // Egg buyers, orders and sales
  fulfilOrder: ["eggsales", "staff"],
  declineOrder: ["eggsales", "staff"],
  addOrder: ["eggsales", "staff"],
  addInvoice: ["eggsales", "staff"],
  addCustomer: ["customers", "staff"],
  inviteBuyer: ["customers", "staff"],
  emailInvoice: ["eggsales", "staff"],
  setCratePrice: ["eggsales", "admin"],
  updateCustomer: ["customers", "admin"],
  removeCustomer: ["customers", "admin"],
  restoreCustomer: ["customers", "admin"],
  // Money
  markPaid: ["money", "admin"],
  recordPayment: ["money", "admin"],
  recordAdvance: ["money", "admin"],
  deletePayment: ["money", "admin"],
  markUnpaid: ["money", "admin"],
  markOrderPaid: ["money", "admin"],
  refundCredit: ["money", "admin"],
  // Feed mill
  addIngredient: ["feed", "staff"],
  addDelivery: ["feed", "staff"],
  addProduct: ["feed", "staff"],
  addRun: ["feed", "staff"],
  fulfilRequest: ["feed", "staff"],
  declineRequest: ["feed", "staff"],
  updateIngredient: ["feed", "admin"],
  updateProduct: ["feed", "admin"],
  addFeedSale: ["feedsales", "staff"],
  // Shared (finer checks inside)
  addFeedRequest: ["requests", "staff"],
  addInvItem: ["inventory", "staff"],
  addInvMove: ["inventory", "staff"],
  addAssets: ["inventory", "staff"],
  updateAsset: ["inventory", "staff"],
  updateAssets: ["inventory", "staff"],
  importAssets: ["inventory", "staff"],
  disposeAsset: ["inventory", "admin"],
  restoreAsset: ["inventory", "admin"],
  deleteAsset: ["inventory", "admin"],
  updateInvItem: ["inventory", "admin"],
  deleteInvItem: ["inventory", "admin"],
  inviteStaff: ["team", "admin"],
  setUserGrants: ["team", "admin"],
  revokeInvite: [null, "staff"],
  setUserDisabled: [null, "staff"],
  passwordResetLink: [null, "staff"],
  setPaymentSettings: [null, "staff"],
  rejectProof: ["money", "admin"],
  undoOrderPayment: ["money", "admin"],
  clearEggData: [null, "staff"],
  setFeedBagKg: ["layers", "admin"],
  setWalkIns: [null, "admin"],
  setUserPassword: [null, "staff"],
  emailInvite: [null, "staff"],
  deleteEntry: [null, "admin"],
  editEntry: [null, "admin"],
  deleteEntries: [null, "admin"],
};

/**
 * A division's people move stock only between the central store and their
 * own location (or use it from there) — never another division's.
 */
function assertOwnLocations(grants: Grants, from: string | null, to: string | null) {
  const mine = locationsOf(grants);
  if (mine === null) return;
  const ok = (loc: string | null) => loc === null || loc === "store" || mine.includes(loc);
  if (!ok(from) || !ok(to) || !(mine.includes(from ?? "") || mine.includes(to ?? ""))) {
    throw new ForbiddenError(`You can only move stock in and out of your own store (${mine.join(", ") || "none"}).`);
  }
}

/** The area each deletable entry belongs to. */
const ENTRY_AREA: Record<string, Area> = {
  production: "layers",
  eggMove: "layers",
  feedUse: "layers",
  water: "layers",
  layersFeedDelivery: "layers",
  vaccination: "layers",
  medication: "layers",
  delivery: "feed",
  run: "feed",
  feedSale: "feed",
  invMove: "inventory",
  invoice: "eggsales",
  birdOut: "layers",
  order: "eggsales",
  feedRequest: "requests",
  ingredient: "feed",
  product: "feed",
  credit: "money",
  manure: "layers",
  financeEntry: "finance",
  broilerDaily: "broilers",
  broilerWeighing: "broilers",
  broilerFeedDelivery: "broilers",
  broilerHealth: "broilers",
  broilerProcessing: "broilers",
  broilerExpense: "broilers",
  broodingDispatch: "brooding",
  animal: "ruminants",
  animalWeight: "ruminants",
  animalHealth: "ruminants",
  ruminantFeed: "ruminants",
  fishDaily: "fish",
  fishWater: "fish",
  fishSampling: "fish",
  fishHealth: "fish",
};

/** How far back staff can record; admins can go further. */
const BACKDATE_DAYS = 7;

/** The day a dated record is for: today unless a past date was picked. */
function recordDay(raw: unknown, today: string, isAdmin: boolean) {
  const date = (raw as { date?: unknown } | null)?.date;
  if (date === undefined || date === "" || date === today) return today;
  if (typeof date !== "string" || !z.iso.date().safeParse(date).success) {
    throw new RuleError("Pick a valid date.");
  }
  if (date > today) throw new RuleError("You can't record for a future date.");
  if (!isAdmin && date < addDays(today, -BACKDATE_DAYS)) {
    throw new RuleError(`Staff can record up to ${BACKDATE_DAYS} days back — ask an admin for anything older.`);
  }
  return date;
}

function act<S extends z.ZodType>(
  name: string,
  schema: S,
  run: (input: z.output<S>, ctx: Ctx) => Promise<unknown>,
  opts: Opts = {}
) {
  const inner = actReturning(
    name,
    schema,
    async (input, ctx) => {
      await run(input, ctx);
      return undefined;
    },
    opts
  );
  return async (raw: z.input<S>): Promise<ActionResult> => inner(raw);
}

/** A record that may be for an earlier day: `date` (optional) is that day. */
function dated<S extends z.ZodType>(
  name: string,
  schema: S,
  run: (input: z.output<S>, ctx: Ctx) => Promise<unknown>,
  opts: Omit<Opts, "dated"> = {}
) {
  const inner = act(name, schema, run, { ...opts, dated: true });
  return async (raw: z.input<S> & { date?: string }): Promise<ActionResult> => inner(raw);
}

/** A write that hands a value back to the client (e.g. an invite link). */
function actReturning<S extends z.ZodType, R>(
  name: string,
  schema: S,
  run: (input: z.output<S>, ctx: Ctx) => Promise<R>,
  opts: Opts = {}
) {
  return async (raw: z.input<S>): Promise<ActionResult<R>> => {
    let data: R;
    try {
      const session = await requireStaff();
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = issue.path.join(".");
        return { ok: false, error: field ? `${field}: ${issue.message}` : issue.message };
      }
      let noted: { summary: string; details?: unknown } | null = null;
      // Their roles decide: the action's area and the level it needs there.
      const grants = await grantsOf(session.user.id);
      const rule = ACTION_RULE[name];
      if (!rule) throw new ForbiddenError("That isn't allowed.");
      const [area, need] = rule;
      if (area && !canAct(grants, area, need)) throw new ForbiddenError(refusal(grants, area));
      const isAdmin = area ? canAct(grants, area, "admin") : hasAdminRole(grants);
      const isOwner = grants.owner;
      const today = farmToday();
      const day = opts.dated ? recordDay(raw, today, isAdmin) : today;
      data = await run(parsed.data, {
        today: day,
        staffId: session.user.id,
        staffName: session.user.name,
        isAdmin,
        isOwner,
        grants,
        note: (summary, details) => {
          noted = { summary, details };
        },
      });
      const n = noted as { summary: string; details?: unknown } | null;
      await audit({
        userId: session.user.id,
        actor: session.user.name,
        action: name,
        summary: `${n?.summary ?? brief(unsecret(parsed.data))}${day !== today ? ` · for ${day}` : ""}`,
        details: unsecret(n?.details ?? parsed.data),
      });
    } catch (e) {
      return { ok: false, error: describe(e), signedOut: e instanceof AuthError };
    }
    // The phone app calls these from an endpoint, where there's no page to reload.
    if (!fromPhone.getStore()) refresh();
    return { ok: true, data };
  };
}

/** Why someone was refused in an area: view only, not an admin, or not theirs at all. */
const refusal = (grants: Grants, area: Area) =>
  grants.farm === "view" && isViewOnly(grants, area)
    ? "As an executive you can view everything, but not make entries or changes."
    : isViewOnly(grants, area)
    ? "You can view this, but an admin has set it to view only for you — you can't make entries or changes here."
    : canSee(grants, area)
      ? "Only an admin can do that."
      : "That isn't part of your work.";

/** Never write a password to the audit log, whatever the action passed. */
function unsecret(v: unknown): unknown {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /password/i.test(k) ? "(hidden)" : x]));
}

function describe(e: unknown): string {
  if (e instanceof AuthError || e instanceof ForbiddenError || e instanceof RuleError) {
    return e.message;
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return "That code is already in use.";
    if (e.code === "P2003") return "A linked record doesn't exist.";
  }
  console.error(e);
  return "Couldn't save. Please try again.";
}

// ── Workflows ───────────────────────────────────────────────────────────────

/** Fulfil all of an order, or `crates` of it (the rest stays pending). */
export const fulfilOrder = act(
  "fulfilOrder",
  z.object({
    orderId: id,
    crates: whole.positive().optional(),
    /** A money admin's call: send a part-paid order, its invoice showing the balance due. */
    withBalance: z.boolean().default(false),
  }),
  async ({ orderId, crates, withBalance }, { staffName, note, grants }) => {
    if (withBalance && !canAct(grants, "money", "admin")) {
      throw new ForbiddenError("Only an admin can fulfil an order that isn't fully paid.");
    }
    const r = await fulfilEggOrder(orderId, crates, staffName, withBalance);
    note(
      `order #${orderId}${crates ? ` · ${crates} crates` : ""}${r.remainder ? ` · ${r.remainder} left pending` : ""}${
        withBalance ? " · with a balance owing" : ""
      }`
    );
    later(() => mailOrderFulfilled(orderId, r.remainder));
  }
);

export const declineOrder = act("declineOrder", id, async (orderId) => {
  const r = await prisma.eggOrder.updateMany({
    where: { id: orderId, status: "pending" },
    data: { status: "declined" },
  });
  if (r.count === 0) throw new RuleError("This order has already been handled.");
  later(() => mailOrderDeclined(orderId));
});

const method = z.enum(["transfer", "cash", "pos"]);

/** Receipts the buyer sent for something now paid: accepted, by whoever confirmed it. */
async function acceptProofs(tx: Tx, where: { orderId: number } | { invoiceId: number }, by: string) {
  await tx.paymentProof.updateMany({
    where: { ...where, status: "submitted" },
    data: { status: "accepted", reviewedBy: by, reviewedAt: new Date() },
  });
}

/** A receipt that doesn't check out (wrong amount, not received…): the buyer sees why and can send another. */
export const rejectProof = act(
  "rejectProof",
  z.object({ id, reason: z.string().trim().min(3, "Say why, so the buyer can fix it.").max(300) }),
  async ({ id: proofId, reason }, { staffName, note }) => {
    const p = await prisma.paymentProof.findUnique({ where: { id: proofId }, select: PROOF_FIELDS });
    if (!p || p.status !== "submitted") throw new RuleError("That receipt has already been checked.");
    await prisma.paymentProof.update({
      where: { id: proofId },
      data: { status: "rejected", rejectReason: reason, reviewedBy: staffName, reviewedAt: new Date() },
    });
    const what = p.orderId ? `order #${p.orderId}` : p.invoiceId ? invNo(p.invoiceId) : "a payment";
    note(`receipt for ${what} not accepted · ${reason}`);
    later(() => mailProofRejected(proofId));
  }
);

/** Shortcut: the whole outstanding balance, by transfer. */
export const markPaid = act(
  "markPaid",
  id,
  (invoiceId, { today, staffName }) =>
    prisma
      .$transaction(async (tx) => {
        const r = await receivePayment(tx, invoiceId, "balance", { method: "transfer", reference: "", today, by: staffName });
        await acceptProofs(tx, { invoiceId }, staffName);
        return r;
      })
      .then((r) => later(() => mailPaymentReceipt({ invoiceId, amount: r.applied, method: "transfer" }))),
);

/** Money in against an invoice. More than the balance becomes the buyer's credit. */
export const recordPayment = dated(
  "recordPayment",
  z.object({
    invoiceId: id,
    amount: z.number().positive("Enter an amount above 0.").finite().transform(Math.round),
    method,
    reference: optText,
  }),
  ({ invoiceId, amount, method, reference }, { today, staffName, note }) =>
    prisma
      .$transaction(async (tx) => {
        const r = await receivePayment(tx, invoiceId, amount, { method, reference, today, by: staffName });
        await acceptProofs(tx, { invoiceId }, staffName);
        return r;
      })
      .then((r) => {
        note(
          `INV-${String(invoiceId).padStart(5, "0")} · ${amount} by ${method}${reference ? ` (${reference})` : ""}${
            r.credit ? ` · ${r.credit} kept as credit` : ""
          }`
        );
        // Only once it's committed: never a receipt for money that wasn't saved.
        later(() => mailPaymentReceipt({ invoiceId, amount: r.applied, method, credit: r.credit }));
      }),
);

/** A buyer paying before there's an invoice: it's held as their credit. */
export const recordAdvance = dated(
  "recordAdvance",
  z.object({
    customerId: id,
    amount: z.number().positive("Enter an amount above 0.").finite().transform(Math.round),
    method,
    reference: optText,
  }),
  ({ customerId, amount, method, reference }, { today, staffName }) =>
    prisma
      .$transaction((tx) => receiveAdvance(tx, customerId, amount, { method, reference, today, by: staffName }))
      .then(() => later(() => mailCreditReceipt({ customerId, amount, method }))),
);

/** Removes one payment; the invoice is owed again if it no longer covers it. */
export const deletePayment = act(
  "deletePayment",
  id,
  (paymentId, { note }) =>
    prisma.$transaction(async (tx) => {
      const p = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!p) throw new RuleError("That payment no longer exists.");
      note(`payment #${p.id} · ${p.amount} (${p.method}) on invoice #${p.invoiceId}`, { removed: p });
      // A credit draw's ledger line goes with it (cascade), returning the credit.
      await tx.payment.delete({ where: { id: paymentId } });
      const inv = await tx.invoice.findUniqueOrThrow({
        where: { id: p.invoiceId },
        select: { qty: true, price: true, payments: { select: { amount: true } } },
      });
      const paid = inv.payments.reduce((x, y) => x + y.amount, 0);
      if (paid < inv.qty * inv.price) {
        await tx.invoice.update({ where: { id: p.invoiceId }, data: { status: "pending", paidAt: null } });
      }
    }).then(() => alertAdmins("A payment was removed", "An admin deleted a payment — see Activity.")),
);

/** Undo every payment on an invoice (credit draws go back to the buyer's credit). */
export const markUnpaid = act(
  "markUnpaid",
  id,
  (invoiceId, { note }) =>
    prisma.$transaction(async (tx) => {
      const removed = await tx.payment.findMany({ where: { invoiceId } });
      note(`INV-${String(invoiceId).padStart(5, "0")} · ${removed.length} payments removed`, { removed });
      await tx.payment.deleteMany({ where: { invoiceId } });
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: "pending", paidAt: null } });
    }).then(() => alertAdmins("Payments were undone", "An admin removed all payments on an invoice — see Activity.")),
);

export const fulfilRequest = act("fulfilRequest", id, (reqId, { today }) =>
  prisma.$transaction(async (tx) => {
    const flipped = await tx.feedRequest.updateMany({
      where: { id: reqId, status: "pending" },
      data: { status: "fulfilled" },
    });
    if (flipped.count === 0) throw new RuleError("This request has already been handled.");
    const q = await tx.feedRequest.findUniqueOrThrow({
      where: { id: reqId },
      include: { product: true },
    });
    if (!q.product.price) throw new RuleError(`Set a price for ${q.product.name} first.`);
    await takeBags(tx, q.productId, q.bags);
    await tx.feedSale.create({
      data: {
        date: toDbDate(today),
        productId: q.productId,
        channel: "internal",
        buyer: divisionBuyer(q.division),
        bags: q.bags,
        price: q.product.price,
        requestId: q.id,
      },
    });
  })
);

/**
 * How buyers pay: "online" (Paystack in the portal) or "manual" (paid
 * outside the app; staff mark orders and invoices paid), with the
 * instructions buyers see. The owner and farm-wide admins decide.
 */
export const setPaymentSettings = act(
  "setPaymentSettings",
  z
    .object({
      mode: z.enum(["online", "manual"]),
      bankName: z.string().trim().max(80).default(""),
      accountName: z.string().trim().max(120).default(""),
      /** A Nigerian (NUBAN) account number: 10 digits. */
      accountNumber: z
        .string()
        .transform((s) => s.replace(/\s+/g, ""))
        .refine((s) => s === "" || /^\d{10}$/.test(s), "The account number is 10 digits.")
        .default(""),
      note: z.string().trim().max(1000).default(""),
    })
    .refine(
      (s) => s.mode === "online" || (s.bankName && s.accountName && s.accountNumber),
      "For manual payments, give the bank, the account name and the account number buyers pay into."
    ),
  async ({ mode, bankName, accountName, accountNumber, note }, { grants, note: log }) => {
    if (!grants.owner && grants.farm !== "admin") {
      throw new ForbiddenError("Only the owner or a farm-wide admin can change how buyers pay.");
    }
    const before = await prisma.settings.findUnique({ where: { id: 1 } });
    const data = { paymentMode: mode, bankName, accountName, accountNumber, paymentNote: note };
    await prisma.settings.upsert({ where: { id: 1 }, create: { id: 1, cratePrice: 0, ...data }, update: data });
    const parts = [
      (before?.paymentMode ?? "online") !== mode
        ? `buyers now pay ${mode === "manual" ? "outside the app (manual)" : "online (Paystack)"}`
        : null,
      before && (before.bankName !== bankName || before.accountName !== accountName || before.accountNumber !== accountNumber)
        ? `account ${[bankName, accountName, accountNumber].filter(Boolean).join(" · ") || "cleared"}`
        : null,
    ].filter(Boolean);
    log(parts.join(" · ") || "payment settings updated");
  }
);

/** Whether staff may sell to walk-in buyers (people with no account), or only to registered buyers. */
export const setWalkIns = act("setWalkIns", z.object({ on: z.boolean() }), async ({ on }, { grants, note }) => {
  if (!grants.owner && grants.farm !== "admin") {
    throw new ForbiddenError("Only the owner or a farm-wide admin can switch walk-in sales on or off.");
  }
  await prisma.settings.upsert({ where: { id: 1 }, create: { id: 1, cratePrice: 0, walkIns: on }, update: { walkIns: on } });
  note(on ? "walk-in sales switched on" : "walk-in sales switched off: registered buyers only");
});

/** Kg in a bag of feed (Layers enter and see feed in bags). */
export const setFeedBagKg = act("setFeedBagKg", z.object({ kg: whole.positive().max(1000) }), async ({ kg }, { note }) => {
  const before = await prisma.settings.findUnique({ where: { id: 1 } });
  await prisma.settings.upsert({ where: { id: 1 }, create: { id: 1, cratePrice: 0, feedBagKg: kg }, update: { feedBagKg: kg } });
  note(`feed bag ${before?.feedBagKg ?? 25} kg → ${kg} kg`);
});

export const setCratePrice = act("setCratePrice", 
  z.number().positive().finite().transform(Math.round),
  async (cratePrice, { note }) => {
    const before = await prisma.settings.findUnique({ where: { id: 1 } });
    await prisma.settings.upsert({
      where: { id: 1 },
      create: { id: 1, cratePrice },
      update: { cratePrice },
    });
    note(`crate price ${before?.cratePrice ?? "unset"} → ${cratePrice}`);
  },
);

export const declineRequest = act("declineRequest", id, async (reqId) => {
  const r = await prisma.feedRequest.updateMany({
    where: { id: reqId, status: "pending" },
    data: { status: "declined" },
  });
  if (r.count === 0) throw new RuleError("This request has already been handled.");
});

// ── People & invites ────────────────────────────────────────────────────────

const email = z.email("Enter a valid email.").max(200);

/** The roles form: a farm level, a level per division, cross-division roles. */
const grantsInput = z.object({
  farm: z.enum(["admin", "view", "staff"]).nullable().default(null),
  divisions: z
    .object(Object.fromEntries(DIVISION_SCOPES.map((d) => [d, z.enum(["admin", "staff"]).optional()])))
    .default({}),
  functions: z.array(z.enum(FUNCTION_ROLES)).default([]),
  /** Parts turned down for them: view only, or hidden. */
  limit: z.record(z.string(), z.enum(["view", "none"])).default({}),
});
const toGrants = (input: z.output<typeof grantsInput>): Grants => {
  const g = asGrants(input);
  // A farm manager has everything and an executive sees everything; other jobs ticked before add nothing.
  return tidyLimit(g.farm ? { ...g, divisions: {}, functions: [] } : g);
};
/** A team member as someone else may change them: never the owner, never yourself. */
async function teamTarget(userId: string, me: Ctx) {
  if (userId === me.staffId) throw new RuleError("You can't change your own access.");
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, owner: true } });
  if (!u) throw new RuleError("That login no longer exists.");
  if (u.owner) throw new RuleError("The farm owner's account can't be changed here.");
  // The roles they hold, even if their access is off: a disabled admin is still an admin.
  return { role: u.role, grants: u.role === "customer" ? null : await heldGrants(userId) };
}

/** Invites a team member with their roles. Returns the link path. */
export const inviteStaff = actReturning("inviteStaff", 
  z.object({ name: text, email, roles: grantsInput }),
  ({ name, email, roles }, { staffId, grants }) => {
    const g = toGrants(roles);
    if (noRoles(g)) throw new RuleError("Give them at least one role.");
    if (!mayGrant(grants, g)) {
      throw new RuleError(
        hasAdminRole(g) ? "Only the owner can give admin roles." : "You can only give staff roles in the divisions you run."
      );
    }
    return createInvite({
      name,
      email,
      role: hasAdminRole(g) ? "admin" : "staff",
      access: grantsJson(g),
      createdById: staffId,
    });
  },
);

export const inviteBuyer = actReturning("inviteBuyer", 
  z.object({ customerId: id, email }),
  async ({ customerId, email }, { staffId }) => {
    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer || customer.archivedAt) throw new RuleError("That buyer no longer exists.");
    return createInvite({
      name: customer.name,
      email,
      role: "customer",
      customerId,
      createdById: staffId,
    });
  }
);

/** Who may handle an invite: buyer invites — egg sales; team invites — whoever could give those roles. */
async function assertInviteMine(invite: { role: string; access: unknown }, me: Ctx) {
  const ok =
    invite.role === "customer" ? canAct(me.grants, "eggsales") : mayGrant(me.grants, asGrants(invite.access));
  if (!ok) throw new ForbiddenError("That invite isn't yours to handle.");
}

export const revokeInvite = act("revokeInvite", 
  id,
  async (inviteId, ctx) => {
    const invite = await prisma.invite.findUnique({ where: { id: inviteId } });
    if (!invite) throw new RuleError("That invite no longer exists.");
    await assertInviteMine(invite, ctx);
    await prisma.invite.updateMany({
      where: { id: inviteId, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },
);

/**
 * Sets a team member's roles — several at once (Layers admin + Feed mill
 * staff + Sales…). You can only change someone whose current roles you
 * could give, and only to roles you could give.
 */
export const setUserGrants = act(
  "setUserGrants",
  z.object({ userId: text, roles: grantsInput }),
  async ({ userId, roles }, ctx) => {
    const target = await teamTarget(userId, ctx);
    if (!target.grants) throw new RuleError("That person isn't on the team.");
    const g = toGrants(roles);
    if (noRoles(g)) throw new RuleError("Give them at least one role — or remove their access instead.");
    if (!mayGrant(ctx.grants, target.grants) || !mayGrant(ctx.grants, g)) {
      throw new RuleError("Only the owner can give or change admin roles; division admins manage their own staff.");
    }
    await prisma.user.update({
      where: { id: userId },
      data: { access: grantsJson(g), role: hasAdminRole(g) ? "admin" : "staff", division: null },
    });
    ctx.note(`roles → ${[...roleLabels(g), ...limitLabels(g)].join(", ")}`, { before: grantsJson(target.grants), after: grantsJson(g) });
  },
);

/**
 * Remove (or restore) someone's access — staff or buyer. Disabling ends
 * their sessions at once; their records stay.
 */
export const setUserDisabled = act("setUserDisabled", 
  z.object({ userId: text, disabled: z.boolean() }),
  async ({ userId, disabled }, ctx) => {
    const target = await teamTarget(userId, ctx);
    const ok = target.grants ? mayGrant(ctx.grants, target.grants) : canAct(ctx.grants, "eggsales", "admin");
    if (!ok) {
      throw new ForbiddenError(
        target.grants ? "Only the owner can remove an admin's access." : "Only an admin can remove a buyer's access."
      );
    }
    await prisma.$transaction(async (tx) => {
      const r = await tx.user.updateMany({ where: { id: userId }, data: { disabled } });
      if (r.count === 0) throw new RuleError("That login no longer exists.");
      if (disabled) await tx.session.deleteMany({ where: { userId } });
    });
  },
);

/**
 * A one-hour link to choose a new password, for someone whose reset email
 * doesn't arrive — copy it and send it on WhatsApp. The same people who can
 * remove their access can make one.
 */
export const passwordResetLink = actReturning(
  "passwordResetLink",
  z.object({ userId: text }),
  async ({ userId }, ctx) => {
    const target = await teamTarget(userId, ctx);
    const ok = target.grants ? mayGrant(ctx.grants, target.grants) : canAct(ctx.grants, "eggsales", "admin");
    if (!ok) {
      throw new ForbiddenError(
        target.grants ? "Only the owner can do that for an admin." : "Only an admin can do that for a buyer."
      );
    }
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, role: true, disabled: true },
    });
    if (u.disabled) throw new RuleError("Their access is removed — restore it first.");
    const url = await createResetLink(u);
    ctx.note(`password reset link for ${u.email}`);
    return { url, email: u.email };
  }
);

/**
 * Sets a new password for someone (they forgot it and email isn't an
 * option). They're signed out everywhere and get a heads-up email. The
 * same people who can remove their access can do this; the password itself
 * never reaches the audit log.
 */
export const setUserPassword = act(
  "setUserPassword",
  z.object({ userId: text, password: z.string().min(8, "At least 8 characters.").max(128) }),
  async ({ userId, password }, ctx) => {
    const target = await teamTarget(userId, ctx);
    const ok = target.grants ? mayGrant(ctx.grants, target.grants) : canAct(ctx.grants, "eggsales", "admin");
    if (!ok) {
      throw new ForbiddenError(
        target.grants ? "Only the owner can do that for an admin." : "Only an admin can do that for a buyer."
      );
    }
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true, disabled: true },
    });
    if (u.disabled) throw new RuleError("Their access is removed — restore it first.");
    await prisma.$transaction((tx) => setPassword(tx, userId, password));
    ctx.note(`new password set for ${u.email}`, { userId, email: u.email });
    later(() => mailPasswordChanged(u));
  }
);

// ── Customers & sales ───────────────────────────────────────────────────────

/**
 * New buyer. With an email, their portal invite is created in the same step
 * and its link returned. Only an admin sets the weekly allocation: a buyer
 * added by staff starts at 0 crates until an admin sets it.
 */
export const addCustomer = actReturning(
  "addCustomer",
  z.object({
    name: text,
    phone: optText,
    alloc: whole,
    email: z.union([z.email("Enter a valid email, or leave it blank."), z.literal("")]),
  }),
  async ({ name, phone, alloc, email }, { staffId, isAdmin }) => {
    // Check first, so a taken email doesn't leave a buyer created half-way.
    if (email && (await prisma.user.findUnique({ where: { email: email.toLowerCase() } }))) {
      throw new RuleError(`${email.toLowerCase()} already has a login.`);
    }
    const customer = await prisma.customer.create({
      data: { name, phone, weeklyCrates: isAdmin ? alloc : 0 },
    });
    if (!email) return { path: null };
    return createInvite({
      name,
      email,
      role: "customer",
      customerId: customer.id,
      createdById: staffId,
    });
  }
);

/**
 * Removes a buyer. With no history at all (no orders, invoices, payments,
 * credit or checkouts) they're deleted outright, logins and invites too.
 * Otherwise they're archived: hidden from lists, logins off, can't order —
 * but every invoice, payment and order stays for the books. A buyer the
 * farm still owes paid orders to can't be removed until those are settled.
 */
export const removeCustomer = actReturning("removeCustomer", id, async (customerId, { note }) =>
  prisma.$transaction(async (tx) => {
    const c = await tx.customer.findUnique({
      where: { id: customerId },
      include: {
        users: { select: { id: true } },
        _count: { select: { invoices: true, orders: true, credits: true, charges: true } },
      },
    });
    if (!c || c.archivedAt) throw new RuleError("That buyer has already been removed.");
    const history = c._count.invoices + c._count.orders + c._count.credits + c._count.charges;
    if (history === 0) {
      await tx.invite.deleteMany({ where: { customerId } });
      await tx.user.deleteMany({ where: { customerId } });
      await tx.customer.delete({ where: { id: customerId } });
      note(`${c.name} deleted (no history)`);
      return { deleted: true };
    }
    const paidWaiting = await tx.eggOrder.count({ where: { customerId, status: "pending", paidAt: { not: null } } });
    if (paidWaiting) {
      throw new RuleError(
        `${c.name} has ${paidWaiting} paid order${paidWaiting > 1 ? "s" : ""} waiting — fulfil or decline ${paidWaiting > 1 ? "them" : "it"} first.`
      );
    }
    await tx.eggOrder.updateMany({
      where: { customerId, status: "pending" },
      data: { status: "declined", declineReason: "Buyer removed" },
    });
    await tx.user.updateMany({ where: { customerId }, data: { disabled: true } });
    await tx.session.deleteMany({ where: { userId: { in: c.users.map((u) => u.id) } } });
    await tx.invite.updateMany({ where: { customerId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.customer.update({ where: { id: customerId }, data: { archivedAt: new Date() } });
    const owed = await tx.invoice.findMany({
      where: { customerId, status: "pending" },
      select: { qty: true, price: true, payments: { select: { amount: true } } },
    });
    const due = owed.reduce((a, v) => a + v.qty * v.price - v.payments.reduce((x, p) => x + p.amount, 0), 0);
    note(`${c.name} archived (has history)${due > 0 ? ` · still owes ${money.format(due)}` : ""}`);
    return { deleted: false };
  })
);

/** Brings an archived buyer back. Their portal logins stay off until an admin restores access. */
export const restoreCustomer = act("restoreCustomer", id, async (customerId, { note }) => {
  const r = await prisma.customer.updateMany({
    where: { id: customerId, archivedAt: { not: null } },
    data: { archivedAt: null },
  });
  if (r.count === 0) throw new RuleError("That buyer isn't archived.");
  note(`buyer #${customerId} restored`);
});

/**
 * Staff ordering on a buyer's behalf — same rules as the portal. It's
 * unpaid until the buyer pays (they're emailed a link) or an admin
 * records their transfer with Mark paid; credit that covers it pays it.
 */
export const addOrder = act(
  "addOrder",
  z.object({ cust: id, crates: whole.positive() }),
  ({ cust, crates }, { note }) =>
    placeEggOrder(cust, crates).then(({ order, paid, due }) => {
      note(`order #${order.id} · ${crates} crates${paid ? " · paid from credit" : ` · ${due} to pay`}`);
      if (paid) {
        later(() => mailOrderPaid(order.id));
        later(() => notifyNewOrder(order.id));
      } else {
        later(() => mailOrderAwaitingPayment(order.id, due));
      }
    })
);

/**
 * Admin: the buyer paid for an order another way (transfer, cash, POS).
 * The money becomes their credit, held for the order, which can then be
 * fulfilled. It must cover what's left to pay.
 */
export const markOrderPaid = dated(
  "markOrderPaid",
  z.object({
    orderId: id,
    /** What actually came in. Less than what's due is a part-payment: the balance stays owing. */
    amount: z.number().positive("Enter the amount received.").finite().transform(Math.round),
    method,
    reference: optText,
  }),
  async ({ orderId, amount, method, reference }, { today, staffName, note }) => {
    const r = await prisma.$transaction(async (tx) => {
      const order = await tx.eggOrder.findUnique({ where: { id: orderId } });
      if (!order || order.status !== "pending") throw new RuleError("This order has already been handled.");
      if (order.paidAt) throw new RuleError("This order is already paid for.");
      await addCredit(tx, order.customerId, amount, {
        today,
        by: staffName,
        note: `Paid for order #${orderId} by ${method}${reference ? ` (${reference})` : ""}`,
        kind: "order",
        method,
        orderId,
      });
      const paid = await markOrderPaidIfCovered(tx, orderId);
      await acceptProofs(tx, { orderId }, staffName);
      // Part-paid: it waits for the balance rather than being released.
      if (!paid) await tx.eggOrder.update({ where: { id: orderId }, data: { payBy: null } });
      return { paid, balance: paid ? 0 : await orderDue(tx, order) };
    });
    note(
      `order #${orderId} · ${amount} by ${method}${reference ? ` (${reference})` : ""}${
        r.paid ? "" : ` · ${r.balance} still to pay`
      }`
    );
    later(() => (r.paid ? mailOrderPaid(orderId, amount) : mailOrderPartPaid(orderId, amount, r.balance)));
  },
);

/** Admin: take back what was recorded on an unfulfilled order (entered by mistake, wrong amount). */
export const undoOrderPayment = act(
  "undoOrderPayment",
  z.object({ orderId: id }),
  ({ orderId }, { note }) =>
    prisma.$transaction(async (tx) => {
      const order = await tx.eggOrder.findUnique({ where: { id: orderId } });
      if (!order || order.status !== "pending") throw new RuleError("Only a pending order's payment can be undone.");
      const lines = await tx.customerCredit.findMany({ where: { orderId, kind: "order" } });
      await tx.customerCredit.deleteMany({ where: { orderId, kind: "order" } });
      await tx.eggOrder.update({
        where: { id: orderId },
        data: { paidAt: null, payBy: new Date(Date.now() + HOLD_HOURS * 3600_000) },
      });
      if ((await creditBalance(tx, order.customerId)) < 0) {
        throw new RuleError("That money has already been used on an invoice — remove that payment first.");
      }
      await tx.paymentProof.updateMany({
        where: { orderId, status: "accepted" },
        data: { status: "submitted", reviewedBy: null, reviewedAt: null },
      });
      note(`order #${orderId} · ${lines.reduce((a, l) => a + l.amount, 0)} taken back`, { removed: lines });
    })
);

/**
 * Admin: money given back to a buyer from their credit (e.g. after a paid
 * order couldn't be filled). Only free credit — not what's holding a paid
 * order — can be refunded. The transfer itself is made outside the app.
 */
export const refundCredit = dated(
  "refundCredit",
  z.object({
    customerId: id,
    amount: z.number().positive("Enter an amount above 0.").finite().transform(Math.round),
    method,
    reference: optText,
  }),
  async ({ customerId, amount, method, reference }, { today, staffName, note }) => {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM customers WHERE id = ${customerId} FOR UPDATE`;
      const free = await availableCredit(tx, customerId);
      if (amount > free) {
        throw new RuleError(
          free > 0 ? `Only ${money.format(free)} of their credit is free to refund.` : "They have no free credit to refund."
        );
      }
      await addCredit(tx, customerId, -amount, {
        today,
        by: staffName,
        note: `Refunded by ${method}${reference ? ` (${reference})` : ""}`,
        kind: "refund",
        method,
      });
    });
    note(`${money.format(amount)} refunded by ${method}`);
    void alertAdmins("Credit refunded", `${staffName} refunded ${money.format(amount)} of a buyer's credit by ${method}.`);
  },
);

/** Sales to walk-in buyers, unless an admin has switched them off on Settings. */
async function assertWalkIns(tx: Prisma.TransactionClient) {
  const s = await tx.settings.findUnique({ where: { id: 1 }, select: { walkIns: true } });
  if (s && !s.walkIns) throw new RuleError("Walk-in sales are switched off. Choose a registered buyer, or ask an admin to switch walk-ins on in Settings.");
}

/**
 * A sale at the counter.
 * - Crates to a registered buyer go through the order gate (allocation,
 *   debt hold, stock) at the crate price.
 * - Spent hens come out of a named batch.
 * - Walk-ins pay cash: the invoice waits as "cash to confirm" until an
 *   admin records the money. Only an admin can record payment at the sale,
 *   or set a price other than the crate price.
 */
export const addInvoice = dated(
  "addInvoice",
  z
    .object({
      cust: id.nullable(),
      walkIn: optText,
      product: z.enum([EGG_PRODUCT, HENS, MANURE, CRACKED]),
      qty: whole.positive(),
      /** Crates: an admin override of the crate price. Hens: the price per bird. Manure: per bag. Cracks: per crate. */
      price: naira.optional(),
      batch: optText.optional(),
      /** Manure: the flock its bags came from (empty: the reserve). */
      manureFrom: optText.optional(),
      /** Hens: the house they came from, when the batch is in several. */
      house: optText.optional(),
      paid: z.object({ method, reference: optText }).optional(),
    })
    .refine((v) => v.cust !== null || v.walkIn, "Enter the walk-in buyer's name."),
  ({ cust, walkIn, product, qty, price, batch, house, manureFrom, paid }, { today, staffName, isAdmin, grants, note }) =>
    prisma.$transaction(async (tx) => {
      if (cust === null) await assertWalkIns(tx);
      if (paid && !canAct(grants, "money", "admin")) throw new RuleError("Only an admin can record a payment.");
      const eggs = product === EGG_PRODUCT;
      if (eggs && price !== undefined && !isAdmin) {
        throw new RuleError("Crates sell at the crate price; only an admin can set another price.");
      }
      let invoiceId: number;
      if (eggs && cust !== null) {
        invoiceId = (await sellCratesToBuyer(tx, { customerId: cust, crates: qty, price, today, by: staffName })).id;
      } else {
        const customer = cust !== null ? await tx.customer.findUnique({ where: { id: cust } }) : null;
        if (cust !== null && !customer) throw new RuleError("That buyer no longer exists.");
        if (customer?.archivedAt) throw new RuleError(`${customer.name} has been removed — restore them on Customers first.`);
        if (customer) await assertNoBlockingDebt(tx, customer.id, weekStartOf(today));
        let unitPrice = price;
        if (eggs) {
          await takeCrates(tx, qty);
          unitPrice = price ?? (await tx.settings.findUnique({ where: { id: 1 } }))?.cratePrice;
          if (!unitPrice) throw new RuleError("Set the crate price first.");
        } else if (!unitPrice) {
          throw new RuleError(product === MANURE ? "Enter the price per bag." : product === CRACKED ? "Enter the price per crate." : "Enter the price per bird.");
        }
        if (product === MANURE) {
          // Bags from one flock (or the reserve), no more than are in store.
          const batchCode = manureFrom || null;
          const rows = await tx.manureEntry.groupBy({ by: ["kind"], where: { batchCode }, _sum: { bags: true } });
          const bags = (kind: string) => rows.find((r) => r.kind === kind)?._sum.bags ?? 0;
          const left = bags("produced") - bags("sold");
          if (qty > left) throw new RuleError(`Only ${left} bags of manure in store ${batchCode ? `from ${batchCode}` : "in the reserve"}.`);
        }
        if (product === CRACKED) {
          // Whole crates of cracked eggs kept (at collection and at sorting), less those already sold.
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CRACKED_LOCK})::text`;
          const { cracked, perCrate } = await crackedEggs(tx);
          const crates = Math.floor(cracked / perCrate);
          if (qty > crates) throw new RuleError(`Only ${Math.max(0, crates)} crates of cracked eggs in store.`);
        }
        const inv = await tx.invoice.create({
          data: {
            date: toDbDate(today),
            customerId: customer?.id ?? null,
            name: customer?.name ?? `${walkIn} (walk-in)`,
            product,
            qty,
            unit: eggs ? null : product === MANURE ? "bags" : product === CRACKED ? "crates" : "birds",
            price: unitPrice,
          },
        });
        invoiceId = inv.id;
        if (product === MANURE) {
          await tx.manureEntry.create({
            data: {
              date: toDbDate(today),
              kind: "sold",
              batchCode: manureFrom || null,
              bags: qty,
              amount: qty * unitPrice,
              buyer: inv.name,
              invoiceId: inv.id,
              by: staffName,
            },
          });
        }
        if (product === HENS) {
          if (!batch) throw new RuleError("Choose the batch the hens came from.");
          await takeBirds(tx, { batch, house, birds: qty, reason: "sold", invoiceId, today, by: staffName });
        }
      }
      if (paid) {
        await receivePayment(tx, invoiceId, "balance", { ...paid, today, by: staffName });
      }
      note(`INV-${String(invoiceId).padStart(5, "0")} · ${qty} ${eggs ? "crates" : product === MANURE ? "bags of manure" : product === CRACKED ? "crates of cracked eggs" : "hens"}${paid ? " · paid" : ""}`);
      return invoiceId;
    }).then((invoiceId) => {
      // A registered buyer gets the invoice by email; walk-ins have none.
      if (cust !== null) later(() => mailInvoice(invoiceId));
    })
);

// ── Layers ──────────────────────────────────────────────────────────────────

/** Whether a house's eggs that day can't be sold: a drug given by then is still in withdrawal. */
async function inWithdrawal(tx: Tx, house: string, today: string) {
  const day = toDbDate(today);
  const running = { date: { lte: day }, withdrawalUntil: { gte: day } };
  const [v, m] = await Promise.all([
    tx.vaccination.findFirst({ where: { ...running, houseCode: house, status: "done" } }),
    // A whole-batch treatment covers every house the batch is in.
    tx.medication.findFirst({
      where: {
        ...running,
        OR: [{ houseCode: house }, { houseCode: null, batch: { placements: { some: { houseCode: house } } } }],
      },
    }),
  ]);
  return Boolean(v || m);
}

/**
 * A house's collection. During a withdrawal period its good eggs are
 * recorded as withheld, so they can't be graded and sold.
 */
export const addProduction = dated(
  "addProduction",
  z
    .object({
      house: text,
      /** The flock, when the house holds more than one. */
      batch: optText.optional(),
      eggs: whole.positive(),
      cracked: whole,
      rejects: whole.default(0),
    })
    .refine((p) => p.cracked + p.rejects <= p.eggs, "Cracked + rejects can't exceed eggs collected."),
  ({ house, batch, eggs, cracked, rejects }, { today, note }) =>
    prisma.$transaction(async (tx) => {
      const withheld = await writeProduction(tx, { house, batch, eggs, cracked, rejects, today });
      note(`${house} · ${eggs} eggs${withheld ? ` · ${withheld} withheld (withdrawal)` : ""}`);
    })
);

/**
 * The flock a house's record belongs to: the one named, else the house's
 * only flock. A house with several and none named stays unlinked.
 */
async function flockIn(tx: Tx, house: string, batch?: string) {
  const placed = await tx.batchPlacement.findMany({
    where: { houseCode: house, batch: { status: "active" } },
    select: { batchCode: true },
  });
  if (batch) {
    if (!placed.some((p) => p.batchCode === batch)) throw new RuleError(`${batch} isn't in ${house}.`);
    return batch;
  }
  return placed.length === 1 ? placed[0].batchCode : null;
}

/** Saves a collection; returns the eggs withheld for a withdrawal. */
async function writeProduction(
  tx: Tx,
  p: { house: string; batch?: string; eggs: number; cracked: number; rejects: number; today: string }
) {
  if (p.cracked + p.rejects > p.eggs) {
    throw new RuleError(`${p.house}: cracked + rejects can't exceed eggs collected.`);
  }
  const withheld = (await inWithdrawal(tx, p.house, p.today)) ? p.eggs - p.cracked - p.rejects : 0;
  await tx.eggProduction.create({
    data: {
      date: toDbDate(p.today),
      houseCode: p.house,
      batchCode: await flockIn(tx, p.house, p.batch),
      eggs: p.eggs,
      cracked: p.cracked,
      rejects: p.rejects,
      withheld,
    },
  });
  return withheld;
}

/** Write-offs above this share of stock (and this many crates) need an admin. */
const WRITE_OFF_SHARE = 0.05;
const WRITE_OFF_MIN = 5;

/**
 * Crates into or out of the store.
 * - In: can't pack more crates than the ungraded eggs allow. "Opening
 *   stock" (admin only) records crates already on the shelf at go-live.
 * - Out: needs a reason. A large write-off by staff waits for an admin.
 */
export const addEggMove = dated(
  "addEggMove",
  z.object({
    type: z.enum(["in", "out"]),
    crates: whole,
    /** Sorting in: eggs found cracked on the way (pieces). */
    cracked: whole.default(0),
    reason: optText.default(""),
  }),
  ({ type, crates, cracked, reason }, { today, staffName, isAdmin, note }) =>
    prisma.$transaction(async (tx) => {
      const base = { date: toDbDate(today), type, crates, requestedBy: staffName };
      if (type === "in") {
        if (reason === OPENING_STOCK) {
          if (!isAdmin) throw new RuleError("Only an admin can record opening stock.");
          if (crates <= 0) throw new RuleError("Enter the crates.");
          await tx.eggMove.create({ data: { ...base, reason } });
          return;
        }
        if (crates + cracked <= 0) throw new RuleError("Enter the good crates, the cracks, or both.");
        await gradeCrates(tx, crates, cracked);
        await tx.eggMove.create({ data: { ...base, cracked, reason } });
        if (cracked) note(`${crates} crates in · ${cracked} eggs cracked at sorting`);
        return;
      }
      if (crates <= 0) throw new RuleError("Enter the crates.");
      if (!reason) throw new RuleError("Give a reason for crates leaving without a sale.");
      const stock = await takeCrates(tx, crates);
      const large = crates > Math.max(WRITE_OFF_MIN, Math.floor(stock * WRITE_OFF_SHARE));
      const status = large && !isAdmin ? "pending" : "approved";
      await tx.eggMove.create({
        data: { ...base, reason, status, reviewedBy: status === "approved" && isAdmin ? staffName : null },
      });
      note(`${crates} crates out · ${reason}${status === "pending" ? " · awaiting admin approval" : ""}`);
      if (status === "pending") {
        void alertAdmins(
          "A write-off needs approval",
          `${staffName} recorded ${crates} crates out (${reason}). Approve or reject it on Egg inventory.`
        );
      }
    })
);

/** Admin: approve (stock goes down) or reject a pending write-off. */
export const reviewEggMove = act(
  "reviewEggMove",
  z.object({ id, approve: z.boolean() }),
  ({ id: moveId, approve }, { staffName, note }) =>
    prisma.$transaction(async (tx) => {
      const m = await tx.eggMove.findUnique({ where: { id: moveId } });
      if (!m || m.status !== "pending") throw new RuleError("That write-off has already been reviewed.");
      if (approve) await takeCrates(tx, m.crates);
      await tx.eggMove.update({
        where: { id: moveId },
        data: { status: approve ? "approved" : "rejected", reviewedBy: staffName },
      });
      note(`${approve ? "approved" : "rejected"} ${m.crates} crates out (${m.reason}) by ${m.requestedBy}`);
    }),
);

// Shared by every write that draws on Layers' feed.
const LAYERS_FEED_LOCK = 4245;

/** Layers' feed on hand: external deliveries + mill transfers − use. */
async function layersFeedStock(tx: Tx) {
  const [external, used, transfers] = await Promise.all([
    tx.layersFeedDelivery.aggregate({ _sum: { kg: true } }),
    tx.feedUse.aggregate({ _sum: { kg: true } }),
    tx.feedSale.findMany({
      where: { channel: "internal", buyer: { equals: "Layers", mode: "insensitive" } },
      select: { bags: true, product: { select: { bagKg: true } } },
    }),
  ]);
  const fromMill = transfers.reduce((a, t) => a + t.bags * t.product.bagKg, 0);
  return (external._sum.kg ?? 0) + fromMill - (used._sum.kg ?? 0);
}

/**
 * A division's feed on hand by type (a mill product): bought in + sent by
 * the mill − used. Key null holds entries from before types were kept.
 */
type FeedDivision = "Layers" | "Broilers" | "Brooding" | "Ruminants" | "Fish";
async function feedOnHand(tx: Tx, division: FeedDivision) {
  const layers = division === "Layers";
  const unit = division.toLowerCase();
  const [bought, used, transfers] = await Promise.all([
    layers
      ? tx.layersFeedDelivery.groupBy({ by: ["productId"], _sum: { kg: true } })
      : tx.broilerFeedDelivery.groupBy({ by: ["productId"], where: { unit }, _sum: { kg: true } }),
    layers
      ? tx.feedUse.groupBy({ by: ["productId"], _sum: { kg: true } }).then((r) => r.map((x) => ({ productId: x.productId, kg: x._sum.kg ?? 0 })))
      : division === "Ruminants"
        ? tx.ruminantFeed.groupBy({ by: ["productId"], _sum: { kg: true } }).then((r) => r.map((x) => ({ productId: x.productId, kg: x._sum.kg ?? 0 })))
        : division === "Fish"
          ? tx.fishDaily.groupBy({ by: ["productId"], _sum: { feedKg: true } }).then((r) => r.map((x) => ({ productId: x.productId, kg: x._sum.feedKg ?? 0 })))
          : tx.broilerDaily
            .groupBy({ by: ["productId"], where: { batch: { unit } }, _sum: { feedKg: true } })
            .then((r) => r.map((x) => ({ productId: x.productId, kg: x._sum.feedKg ?? 0 }))),
    tx.feedSale.findMany({
      where: { channel: "internal", buyer: { equals: division, mode: "insensitive" } },
      select: { bags: true, productId: true, product: { select: { bagKg: true } } },
    }),
  ]);
  const on = new Map<number | null, number>();
  const add = (k: number | null, kg: number) => on.set(k, (on.get(k) ?? 0) + kg);
  for (const b of bought) add(b.productId, b._sum.kg ?? 0);
  for (const t of transfers) add(t.productId, t.bags * t.product.bagKg);
  for (const u of used) add(u.productId, -u.kg);
  return on;
}

/** Refuses feed of a type beyond what's on hand of it (older, untyped feed can make up the rest). */
async function assertFeedType(tx: Tx, division: FeedDivision, productId: number, kg: number) {
  const on = await feedOnHand(tx, division);
  const left = (on.get(productId) ?? 0) + Math.max(0, on.get(null) ?? 0);
  if (kg > left + 1e-9) {
    const p = await tx.feedProduct.findUnique({ where: { id: productId } });
    if (!p) throw new RuleError("Choose the feed type.");
    // Fish count feed in kg; the others in bags.
    if (division === "Fish") {
      const kgs = (n: number) => `${(Math.round(Math.max(0, n) * 10) / 10).toLocaleString("en-US")} kg`;
      throw new RuleError(`Only ${kgs(left)} of ${p.name} on hand for Fish — ${kgs(kg)} needed.`);
    }
    const bagKg = (await tx.settings.findUnique({ where: { id: 1 } }))?.feedBagKg || 25;
    const bags = (n: number) => (Math.round((Math.max(0, n) / bagKg) * 10) / 10).toLocaleString("en-US");
    throw new RuleError(`Only ${bags(left)} bags of ${p.name} on hand for ${division} — ${bags(kg)} needed.`);
  }
}

/** Feed used can't exceed the feed Layers has. */
export const logFeedUse = dated(
  "logFeedUse",
  z.object({ house: text, batch: optText.optional(), kg: qty, product: id }),
  ({ house, batch, kg, product }, { today }) =>
    prisma.$transaction((tx) => writeFeedUse(tx, house, kg, today, batch, product))
);

async function writeFeedUse(tx: Tx, house: string, kg: number, today: string, batch: string | undefined, product: number) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${LAYERS_FEED_LOCK})::text`;
  const stock = await layersFeedStock(tx);
  if (kg > stock + 1e-9) {
    // Said in bags, as Layers count feed.
    const bagKg = (await tx.settings.findUnique({ where: { id: 1 } }))?.feedBagKg || 25;
    const bags = (n: number) => (Math.round((n / bagKg) * 10) / 10).toLocaleString("en-US");
    throw new RuleError(
      stock <= 0
        ? "Layers has no feed recorded. Record a delivery, or ask the mill for feed."
        : `Only ${bags(stock)} bags of feed on hand${kg ? ` — ${house} needs ${bags(kg)}` : ""}.`
    );
  }
  await assertFeedType(tx, "Layers", product, kg);
  await tx.feedUse.create({
    data: { date: toDbDate(today), houseCode: house, batchCode: await flockIn(tx, house, batch), kg, productId: product },
  });
}

/**
 * Layers' day in one form, one line per flock in each house: crates and
 * pieces, rejects, feed, deaths, culls and water, all saved against that
 * flock. All of it saves, or none of it. A flock not placed in a house has
 * only its birds out.
 */
export const addDailyRecords = dated(
  "addDailyRecords",
  z.object({
    rows: z
      .array(
        z.object({
          batch: text,
          house: optText.default(""),
          eggs: whole.default(0),
          rejects: whole.default(0),
          feedKg: level.default(0),
          /** The feed type, when there's feed. */
          feedProduct: id.optional(),
          litres: level.default(0),
          died: whole.default(0),
          culled: whole.default(0),
        })
      )
      .max(100),
  }),
  ({ rows }, { today, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      const done: string[] = [];
      for (const r of rows) {
        const at = r.house ? `${r.batch} ${r.house}` : r.batch;
        if (!r.house && (r.eggs || r.rejects || r.feedKg || r.litres)) {
          throw new RuleError(`${r.batch} isn't in a house yet — place it first to record eggs, feed or water.`);
        }
        if (r.eggs > 0 || r.rejects > 0) {
          const withheld = await writeProduction(tx, {
            house: r.house,
            batch: r.batch,
            eggs: r.eggs,
            cracked: 0,
            rejects: r.rejects,
            today,
          });
          done.push(`${at} ${r.eggs} eggs${withheld ? ` (${withheld} withheld)` : ""}`);
        }
        if (r.feedKg > 0) {
          if (!r.feedProduct) throw new RuleError(`${at}: choose the feed type.`);
          await writeFeedUse(tx, r.house, r.feedKg, today, r.batch, r.feedProduct);
          done.push(`${at} ${r.feedKg} kg feed`);
        }
        if (r.litres > 0) {
          await tx.waterLog.create({
            data: { date: toDbDate(today), houseCode: r.house, batchCode: r.batch, litres: r.litres },
          });
          done.push(`${at} ${r.litres} L water`);
        }
        for (const reason of ["died", "culled"] as const) {
          if (r[reason] > 0) {
            await takeBirds(tx, { batch: r.batch, house: r.house || undefined, birds: r[reason], reason, today, by: staffName });
            done.push(`${at} ${r[reason]} ${reason}`);
          }
        }
      }
      if (done.length === 0) throw new RuleError("Nothing to record — fill in at least one figure.");
      note(done.join(" · "));
    })
);

/**
 * Room left in a house (its row locked for the check): capacity minus the
 * birds placed there — leaving out one batch's, when that batch is moving.
 */
async function houseRoom(tx: Tx, code: string, exceptBatch?: string) {
  const rows = await tx.$queryRaw<{ capacity: number }[]>`
    SELECT capacity FROM houses WHERE code = ${code} FOR UPDATE`;
  if (!rows[0]) throw new RuleError(`House ${code} doesn't exist.`);
  const placed = await tx.batchPlacement.aggregate({
    where: {
      houseCode: code,
      batch: { status: "active" },
      ...(exceptBatch ? { batchCode: { not: exceptBatch } } : {}),
    },
    _sum: { birds: true },
  });
  return rows[0].capacity - (placed._sum.birds ?? 0);
}

async function assertRoom(tx: Tx, house: string, birds: number, exceptBatch?: string) {
  const room = await houseRoom(tx, house, exceptBatch);
  if (birds > room) {
    throw new RuleError(
      room <= 0 ? `${house} is full.` : `${house} only has room for ${room.toLocaleString("en-US")} more birds.`
    );
  }
}

/** Birds leaving a batch (died, culled or sold), never more than are left. */
async function takeBirds(
  tx: Tx,
  o: {
    batch: string;
    birds: number;
    reason: "died" | "culled" | "sold";
    /** The house they left; needed when the batch is in more than one. */
    house?: string;
    invoiceId?: number;
    today: string;
    by: string;
  }
) {
  const rows = await tx.$queryRaw<{ birds: number; mortality: number; status: string; received: Date }[]>`
    SELECT birds, mortality, status::text AS status, received FROM batches WHERE code = ${o.batch} FOR UPDATE`;
  const b = rows[0];
  if (!b) throw new RuleError("That batch no longer exists.");
  if (b.status !== "active") throw new RuleError(`${o.batch} is closed.`);
  if (toDbDate(o.today) < b.received) throw new RuleError(`${o.batch} hadn't arrived by then.`);
  const alive = b.birds - b.mortality;
  if (o.birds > alive) throw new RuleError(`Only ${alive.toLocaleString("en-US")} birds left in ${o.batch}.`);
  // They come off the house they left.
  const placements = await tx.batchPlacement.findMany({ where: { batchCode: o.batch } });
  let house: string | null = null;
  if (placements.length) {
    house = o.house || (placements.length === 1 ? placements[0].houseCode : null);
    if (!house) {
      throw new RuleError(`${o.batch} is in ${placements.map((p) => p.houseCode).join(", ")} — pick the house.`);
    }
    const p = placements.find((x) => x.houseCode === house);
    if (!p) throw new RuleError(`${o.batch} has no birds in ${house}.`);
    if (o.birds > p.birds) {
      throw new RuleError(`Only ${p.birds.toLocaleString("en-US")} birds of ${o.batch} in ${house}.`);
    }
    const key = { batchCode_houseCode: { batchCode: o.batch, houseCode: house } };
    if (p.birds === o.birds) await tx.batchPlacement.delete({ where: key });
    else await tx.batchPlacement.update({ where: key, data: { birds: { decrement: o.birds } } });
  }
  await tx.batch.update({ where: { code: o.batch }, data: { mortality: { increment: o.birds } } });
  await tx.birdOut.create({
    data: {
      date: toDbDate(o.today),
      batchCode: o.batch,
      houseCode: house,
      reason: o.reason,
      birds: o.birds,
      invoiceId: o.invoiceId ?? null,
      by: o.by,
    },
  });
}

/** Undoing birds out: back into the batch, and the house they left (if it's still active). */
async function returnBirds(tx: Tx, o: { batchCode: string; houseCode: string | null; birds: number }) {
  const b = await tx.batch.update({
    where: { code: o.batchCode },
    data: { mortality: { decrement: o.birds } },
  });
  if (o.houseCode && b.status === "active") {
    await assertRoom(tx, o.houseCode, o.birds);
    await tx.batchPlacement.upsert({
      where: { batchCode_houseCode: { batchCode: o.batchCode, houseCode: o.houseCode } },
      create: { batchCode: o.batchCode, houseCode: o.houseCode, birds: o.birds },
      update: { birds: { increment: o.birds } },
    });
  }
}

/** A batch's split over houses: each house once, whole birds. */
const placementsInput = z
  .array(z.object({ house: text, birds: whole.positive() }))
  .max(50)
  .refine((ps) => new Set(ps.map((p) => p.house)).size === ps.length, "Each house can appear once.");

/** Replaces a batch's placements, checking each house has room. */
async function placeBirds(tx: Tx, batch: string, placements: { house: string; birds: number }[]) {
  for (const p of placements) await assertRoom(tx, p.house, p.birds, batch);
  await tx.batchPlacement.deleteMany({ where: { batchCode: batch } });
  if (placements.length) {
    await tx.batchPlacement.createMany({
      data: placements.map((p) => ({ batchCode: batch, houseCode: p.house, birds: p.birds })),
    });
  }
}

const isoDate = z.iso.date();

export const addBatch = act(
  "addBatch",
  z
    .object({
      batch: code,
      breed: text,
      supplier: text,
      /** When the flock arrived — can be in the past. */
      received: isoDate,
      /** Days old when it arrived. */
      ageOnArrival: whole.default(0),
      /** When it started (or starts) laying; empty = not yet. */
      inLay: isoDate.optional(),
      birds: whole.positive(),
      mortality: whole,
      /** Where the birds go; empty = not placed yet. */
      placements: placementsInput.default([]),
      st: z.enum(["active", "closed"]),
    })
    .refine((b) => !b.inLay || b.inLay >= b.received, "Laying can't start before the flock arrived.")
    .refine((b) => b.mortality < b.birds, "Birds out can't be all of the birds.")
    .refine(
      (b) => b.placements.length === 0 || b.placements.reduce((a, p) => a + p.birds, 0) === b.birds - b.mortality,
      "Spread all the birds over the houses (or leave the houses for later)."
    ),
  (b, { today }) =>
    prisma.$transaction(async (tx) => {
      if (b.received > today) throw new RuleError("The arrival date can't be in the future.");
      await tx.batch.create({
        data: {
          code: b.batch,
          breed: b.breed,
          supplier: b.supplier,
          received: toDbDate(b.received),
          ageOnArrival: b.ageOnArrival,
          inLay: b.inLay ? toDbDate(b.inLay) : null,
          birds: b.birds,
          mortality: b.mortality,
          status: b.st,
        },
      });
      if (b.st === "active") await placeBirds(tx, b.batch, b.placements);
    })
);

/** Deaths and culls (sales go through Record sale). */
export const recordMortality = dated(
  "recordMortality",
  z.object({
    batch: text,
    house: optText.optional(),
    birds: whole.positive(),
    reason: z.enum(["died", "culled"]).default("died"),
  }),
  ({ batch, house, birds, reason }, { today, staffName }) =>
    prisma.$transaction((tx) => takeBirds(tx, { batch, house, birds, reason, today, by: staffName }))
);

/** The flock starts laying (from this date it counts toward % production). */
export const setInLay = act(
  "setInLay",
  z.object({ batch: text, date: isoDate }),
  async ({ batch, date }, { today }) => {
    if (date > today) throw new RuleError("Pick today or an earlier date.");
    const b = await prisma.batch.findUnique({ where: { code: batch } });
    if (!b) throw new RuleError("That batch no longer exists.");
    if (toDbDate(date) < b.received) throw new RuleError("Laying can't start before the flock arrived.");
    await prisma.batch.update({ where: { code: batch }, data: { inLay: toDbDate(date) } });
  }
);

/** Spreads a batch's live birds over houses (move, split or rebalance). */
export const placeBatch = act(
  "placeBatch",
  z.object({ batch: text, placements: placementsInput }),
  ({ batch, placements }, { note }) =>
    prisma.$transaction(async (tx) => {
      const b = await tx.batch.findUnique({ where: { code: batch }, include: { placements: true } });
      if (!b || b.status !== "active") throw new RuleError("Only an active batch can be placed.");
      const alive = b.birds - b.mortality;
      const total = placements.reduce((a, p) => a + p.birds, 0);
      if (total !== alive) {
        throw new RuleError(
          `${batch} has ${alive.toLocaleString("en-US")} birds — the houses add up to ${total.toLocaleString("en-US")}.`
        );
      }
      await placeBirds(tx, batch, placements);
      const show = (ps: { house: string; birds: number }[]) =>
        ps.map((p) => `${p.house} ${p.birds}`).join(", ") || "no house";
      note(
        `${batch} · ${show(b.placements.map((p) => ({ house: p.houseCode, birds: p.birds })))} → ${show(placements)}`
      );
    })
);

/**
 * Admin: correct a batch — its number, breed, supplier, arrival, laying
 * date and birds placed. Its records follow a new number. A new bird count
 * keeps the houses right: a batch in one house changes there; one spread
 * over several needs the new split.
 */
export const updateBatch = act(
  "updateBatch",
  z
    .object({
      batch: text,
      code,
      breed: text,
      supplier: text,
      received: isoDate,
      ageOnArrival: whole,
      /** Empty = not laying yet. */
      inLay: isoDate.nullable(),
      birds: whole.positive(),
      /** The new split, when the batch is in several houses and its birds changed. */
      placements: placementsInput.optional(),
    })
    .refine((b) => !b.inLay || b.inLay >= b.received, "Laying can't start before the flock arrived."),
  (b, { today, note }) =>
    prisma.$transaction(async (tx) => {
      const before = await tx.batch.findUnique({ where: { code: b.batch }, include: { placements: true } });
      if (!before) throw new RuleError("That batch no longer exists.");
      if (b.received > today) throw new RuleError("The arrival date can't be in the future.");
      if (b.inLay && b.inLay > today) throw new RuleError("Laying can't start in the future.");
      if (b.birds < before.mortality) {
        throw new RuleError(`${before.mortality.toLocaleString("en-US")} birds have already left — it can't be fewer.`);
      }
      const firstOut = await tx.birdOut.findFirst({ where: { batchCode: b.batch }, orderBy: { date: "asc" } });
      if (firstOut && toDbDate(b.received) > firstOut.date) {
        throw new RuleError(`Birds left it on ${fromDbDate(firstOut.date)} — it must have arrived by then.`);
      }
      if (b.code !== b.batch && (await tx.batch.findUnique({ where: { code: b.code } }))) {
        throw new RuleError(`There's already a batch ${b.code}.`);
      }

      // Its houses, when the number of birds changes.
      const alive = b.birds - before.mortality;
      if (b.birds !== before.birds && before.status === "active" && before.placements.length) {
        if (b.placements) {
          if (b.placements.reduce((a, p) => a + p.birds, 0) !== alive) {
            throw new RuleError(`The houses must add up to the ${alive.toLocaleString("en-US")} birds it has now.`);
          }
          await placeBirds(tx, b.batch, b.placements);
        } else if (before.placements.length === 1) {
          const house = before.placements[0].houseCode;
          await assertRoom(tx, house, alive, b.batch);
          await tx.batchPlacement.update({
            where: { batchCode_houseCode: { batchCode: b.batch, houseCode: house } },
            data: { birds: alive },
          });
        } else {
          throw new RuleError("It's spread over several houses — give the new split.");
        }
      }

      await tx.batch.update({
        where: { code: b.batch },
        data: {
          code: b.code,
          breed: b.breed,
          supplier: b.supplier,
          received: toDbDate(b.received),
          ageOnArrival: b.ageOnArrival,
          inLay: b.inLay ? toDbDate(b.inLay) : null,
          birds: b.birds,
        },
      });
      const was = {
        code: before.code,
        breed: before.breed,
        supplier: before.supplier,
        received: fromDbDate(before.received),
        ageOnArrival: before.ageOnArrival,
        inLay: before.inLay ? fromDbDate(before.inLay) : null,
        birds: before.birds,
      };
      noteChange(note, before.code, was, { code: b.code, breed: b.breed, supplier: b.supplier, received: b.received, ageOnArrival: b.ageOnArrival, inLay: b.inLay, birds: b.birds });
    })
);

/** Depopulated: the batch leaves its house and stops counting as in lay. */
export const closeBatch = act("closeBatch", text, (batch) =>
  prisma.$transaction(async (tx) => {
    const r = await tx.batch.updateMany({ where: { code: batch, status: "active" }, data: { status: "closed" } });
    if (r.count === 0) throw new RuleError("That batch is already closed.");
    await tx.batchPlacement.deleteMany({ where: { batchCode: batch } });
  })
);

export const addHouse = act("addHouse", z.object({ code: houseName, capacity: whole.positive() }), (h) =>
  prisma.house.create({ data: h })
);

export const addLayersFeedDelivery = dated(
  "addLayersFeedDelivery",
  z.object({ supplier: text, kg: qty, pricePerKg: rate, product: id }),
  ({ supplier, kg, pricePerKg, product }, { today }) =>
    prisma.layersFeedDelivery.create({ data: { date: toDbDate(today), supplier, kg, pricePerKg, productId: product } })
);

export const addWaterLog = dated(
  "addWaterLog",
  z.object({ house: text, batch: optText.optional(), litres: qty }),
  ({ house, batch, litres }, { today }) =>
    prisma.$transaction(async (tx) =>
      tx.waterLog.create({
        data: { date: toDbDate(today), houseCode: house, batchCode: await flockIn(tx, house, batch), litres },
      })
    )
);

/** The item, refusing it if its stock has expired. */
async function usableItem(tx: Tx, itemId: number, today: string) {
  const item = await tx.invItem.findUnique({ where: { id: itemId } });
  if (!item) throw new RuleError("That item no longer exists.");
  if (item.expiresOn && item.expiresOn < toDbDate(today)) {
    throw new RuleError(`${item.name} expired on ${item.expiresOn.toISOString().slice(0, 10)} — don't use it.`);
  }
  return item;
}

/** Health records draw what they used from the Layers store location. */
const drawAtLayers = (
  tx: Tx,
  itemId: number,
  qty: number,
  today: string,
  by: string,
  link: { vaccinationId: number } | { medicationId: number }
) => drawAt(tx, "layers", itemId, qty, today, by, link);

/** A health record's draw from a unit's store location; it goes with the record. */
async function drawAt(
  tx: Tx,
  location: string,
  itemId: number,
  qty: number,
  today: string,
  by: string,
  link: { vaccinationId: number } | { medicationId: number } | { broilerHealthId: number } | { animalHealthId: number } | { fishHealthId: number }
) {
  if (qty <= 0) return;
  await takeFromLocation(tx, itemId, location, qty);
  await tx.invMove.create({
    data: { date: toDbDate(today), itemId, fromLoc: location, toLoc: null, qty, by, ...link },
  });
}

/** The day after which eggs can be sold again, or null if the item has no withdrawal. */
const withdrawalEnd = (today: string, days: number) =>
  days > 0 ? toDbDate(addDays(today, days)) : null;

export const addVaccination = dated(
  "addVaccination",
  z.object({
    item: id,
    batch: text,
    house: text,
    route: text,
    qtyUsed: level,
    status: z.enum(["done", "due", "overdue"]),
    /** For a scheduled dose: when it's due. */
    dueDate: isoDate.optional(),
  }),
  (v, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const given = v.status === "done";
      const item = given ? await usableItem(tx, v.item, today) : null;
      if (!given && v.dueDate && v.dueDate < today) throw new RuleError("A due date can't be in the past.");
      const rec = await tx.vaccination.create({
        data: {
          date: toDbDate(given ? today : (v.dueDate ?? today)),
          itemId: v.item,
          batchCode: v.batch,
          houseCode: v.house,
          route: v.route,
          qtyUsed: given ? v.qtyUsed : 0,
          status: given ? "done" : "due",
          withdrawalUntil: item ? withdrawalEnd(today, item.withdrawalDays) : null,
        },
      });
      if (given) await drawAtLayers(tx, v.item, v.qtyUsed, today, staffName, { vaccinationId: rec.id });
    })
);

/** A scheduled dose is given: it's dated today and draws its stock. */
export const giveVaccination = dated(
  "giveVaccination",
  z.object({ id, qtyUsed: qty }),
  ({ id: vaxId, qtyUsed }, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const v = await tx.vaccination.findUnique({ where: { id: vaxId } });
      if (!v || v.status === "done") throw new RuleError("That dose has already been recorded.");
      const item = await usableItem(tx, v.itemId, today);
      await tx.vaccination.update({
        where: { id: vaxId },
        data: {
          status: "done",
          date: toDbDate(today),
          qtyUsed,
          withdrawalUntil: withdrawalEnd(today, item.withdrawalDays),
        },
      });
      await drawAtLayers(tx, v.itemId, qtyUsed, today, staffName, { vaccinationId: vaxId });
    })
);

export const addMedication = dated(
  "addMedication",
  z.object({
    item: id,
    reason: text,
    batch: text,
    /** One of the batch's houses; empty = all of them. */
    house: optText.optional(),
    dosage: text,
    qtyUsed: level,
    status: z.enum(["ongoing", "completed"]),
  }),
  (m, { today, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      const item = await usableItem(tx, m.item, today);
      const batch = await tx.batch.findUnique({ where: { code: m.batch }, include: { placements: true } });
      if (!batch) throw new RuleError("That batch no longer exists.");
      const houses = batch.placements.map((p) => p.houseCode);
      if (m.house && !houses.includes(m.house)) throw new RuleError(`${m.batch} has no birds in ${m.house}.`);
      // One house treated, or the batch's only house; null = the whole batch, wherever it is.
      const houseCode = m.house || (houses.length === 1 ? houses[0] : null);
      const until = withdrawalEnd(today, item.withdrawalDays);
      const rec = await tx.medication.create({
        data: {
          date: toDbDate(today),
          itemId: m.item,
          reason: m.reason,
          batchCode: m.batch,
          houseCode,
          dosage: m.dosage,
          qtyUsed: m.qtyUsed,
          status: m.status,
          withdrawalUntil: until,
        },
      });
      await drawAtLayers(tx, m.item, m.qtyUsed, today, staffName, { medicationId: rec.id });
      const from = houseCode ?? houses.join(", ");
      if (until && from) {
        note(`${item.name} · ${m.batch} · eggs from ${from} withheld until ${until.toISOString().slice(0, 10)}`);
      }
    })
);

// ── Feed mill ───────────────────────────────────────────────────────────────

export const addIngredient = act("addIngredient", 
  z.object({
    code,
    name: text,
    cat: z.enum(["energy", "protein", "fibre", "mineral", "additive"]),
    reorder: level,
  }),
  (i) =>
    prisma.ingredient.create({
      data: { code: i.code, name: i.name, category: i.cat, reorderKg: i.reorder },
    })
);

export const addDelivery = dated("addDelivery", 
  z.object({ ing: id, kg: qty, price: rate }),
  ({ ing, kg, price }, { today }) =>
    prisma.ingredientDelivery.create({
      data: { date: toDbDate(today), ingredientId: ing, kg, pricePerKg: price },
    })
);

export const addProduct = act("addProduct", 
  z.object({
    sku: code,
    name: text,
    bag: qty,
    price: z.number().positive("Enter a price above 0.").finite().transform(Math.round),
  }),
  (p) =>
    prisma.feedProduct.create({
      data: { sku: p.sku, name: p.name, bagKg: p.bag, price: p.price },
    })
);

export const addRun = dated("addRun", 
  z.object({
    run: code,
    product: id,
    operator: text,
    output: qty,
    lines: z.array(z.tuple([id, qty, rate])).min(1),
  }),
  (r, { today }) =>
    prisma.$transaction(async (tx) => {
      await takeIngredients(tx, r.lines.map(([ing, kg]) => [ing, kg]));
      await tx.productionRun.create({
        data: {
          code: r.run,
          date: toDbDate(today),
          productId: r.product,
          operator: r.operator,
          outputKg: r.output,
          lines: {
            create: r.lines.map(([ingredientId, kg, pricePerKg]) => ({
              ingredientId,
              kg,
              pricePerKg,
            })),
          },
        },
      });
    })
);

export const addFeedSale = dated("addFeedSale", 
  z.object({
    product: id,
    channel: z.enum(["internal", "external"]),
    buyer: text,
    bags: whole.positive(),
    price: naira,
  }),
  (s, { today }) =>
    prisma.$transaction(async (tx) => {
      // Internal buyers are divisions, spelled the way their stock is tracked.
      let buyer = s.buyer;
      if (s.channel === "internal") {
        const d = DIVISIONS.find((x) => x === s.buyer.trim().toLowerCase());
        if (!d) throw new RuleError("Internal sales go to a division: Layers, Broilers or Ruminants.");
        buyer = divisionBuyer(d);
      }
      await takeBags(tx, s.product, s.bags);
      await tx.feedSale.create({
        data: {
          date: toDbDate(today),
          productId: s.product,
          channel: s.channel,
          buyer,
          bags: s.bags,
          price: s.price,
        },
      });
    })
);

export const addFeedRequest = act("addFeedRequest", 
  z.object({ division: z.enum(DIVISIONS), product: id, bags: whole.positive() }),
  (q, { today, grants, staffName }) => {
    // A division asks for its own feed; the mill (and the whole farm) can log any.
    const mine = requestDivisionsOf(grants);
    if (mine !== null && !mine.includes(q.division)) {
      throw new ForbiddenError("You can only request feed for your own division.");
    }
    return prisma.feedRequest.create({
      data: {
        date: toDbDate(today),
        division: q.division,
        productId: q.product,
        bags: q.bags,
        // Whoever is signed in made the request.
        requestedBy: staffName,
      },
    });
  }
);

// ── Central inventory ───────────────────────────────────────────────────────

export const addInvItem = act(
  "addInvItem",
  z.object({
    sku: code,
    name: text,
    cat: z.enum(INV_CATEGORIES),
    unit: text,
    reorder: level,
    cost: naira,
    /** Medication: days after a dose before eggs can be sold. */
    withdrawalDays: whole.default(0),
    /** Expiry of the stock on hand (optional). */
    expiresOn: z.union([isoDate, z.literal("")]).optional(),
  }),
  (i) =>
    prisma.invItem.create({
      data: {
        sku: i.sku,
        name: i.name,
        category: i.cat,
        unit: i.unit,
        reorder: i.reorder,
        cost: i.cost,
        withdrawalDays: i.withdrawalDays,
        expiresOn: i.expiresOn ? toDbDate(i.expiresOn) : null,
      },
    })
);

export const addInvMove = dated("addInvMove", 
  z
    .object({
      item: id,
      from: text.nullable(),
      to: text.nullable(),
      qty,
    })
    .refine((m) => m.from !== m.to, "From and to must differ.")
    .refine((m) => m.from !== null || m.to !== null, "A receipt goes into a location, not straight to used."),
  (m, { today, grants, staffName }) =>
    prisma.$transaction(async (tx) => {
      assertOwnLocations(grants, m.from, m.to);
      if (m.from !== null) await takeFromLocation(tx, m.item, m.from, m.qty);
      await tx.invMove.create({
        data: {
          date: toDbDate(today),
          itemId: m.item,
          fromLoc: m.from,
          toLoc: m.to,
          qty: m.qty,
          // Whoever is signed in recorded the move.
          by: staffName,
        },
      });
    })
);

// ── Asset register ──────────────────────────────────────────────────────────
// Tagged items (furniture, computers, fans…): where each is and its
// condition. Farm-wide — the owner, the whole farm and the store keeper.

const assetCondition = z.enum(ASSET_CONDITIONS);
const assetText = z.string().trim().max(120);

function assertAssetAccess(grants: Grants) {
  if (locationsOf(grants) !== null) {
    throw new ForbiddenError("The asset register is for the store keeper and the whole farm.");
  }
}

/** Adds one asset, or a run of them (26 office chairs: AF/AD/OFE/121 to /146). */
export const addAssets = act(
  "addAssets",
  z.object({
    name: text,
    prefix: z.string().trim().min(1, "Enter the tag's prefix, e.g. AF/AD/OFE.").max(60),
    start: whole.positive(),
    quantity: whole.positive().max(500),
    location: text,
    condition: assetCondition,
    assignedTo: assetText.default(""),
    notes: z.string().trim().max(500).default(""),
  }),
  (a, { grants, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      assertAssetAccess(grants);
      const tags = Array.from({ length: a.quantity }, (_, i) => joinTag(a.prefix, a.start + i));
      const taken = await tx.asset.findMany({ where: { tag: { in: tags } }, select: { tag: true } });
      if (taken.length) {
        throw new RuleError(
          `${taken.length === 1 ? `${taken[0].tag} is` : `${taken.length} of those tags are`} already used${
            taken.length > 1 ? ` (${taken.slice(0, 3).map((t) => t.tag).join(", ")}${taken.length > 3 ? "…" : ""})` : ""
          } — start from another number.`
        );
      }
      for (const tag of tags) {
        await tx.asset.create({
          data: {
            tag,
            name: a.name,
            location: a.location,
            condition: a.condition,
            assignedTo: a.assignedTo,
            notes: a.notes,
            events: { create: { by: staffName, kind: "added", summary: `Added in ${a.location} (${CONDITION_LABEL[a.condition]})` } },
          },
        });
      }
      note(`${a.quantity} × ${a.name} · ${tags[0]}${tags.length > 1 ? ` – ${tags[tags.length - 1]}` : ""} · ${a.location}`);
    })
);

/** Corrects one asset; a new place or condition goes in its history. */
export const updateAsset = act(
  "updateAsset",
  z.object({
    id,
    tag: z.string().trim().min(1).max(80),
    name: text,
    location: text,
    condition: assetCondition,
    assignedTo: assetText.default(""),
    notes: z.string().trim().max(500).default(""),
  }),
  (a, { grants, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      assertAssetAccess(grants);
      const before = await tx.asset.findUnique({ where: { id: a.id } });
      if (!before) throw new RuleError("That asset no longer exists.");
      if (a.tag !== before.tag && (await tx.asset.findUnique({ where: { tag: a.tag } }))) {
        throw new RuleError(`${a.tag} is already on another asset.`);
      }
      const events = assetChanges(before, a);
      await tx.asset.update({
        where: { id: a.id },
        data: {
          tag: a.tag,
          name: a.name,
          location: a.location,
          condition: a.condition,
          assignedTo: a.assignedTo,
          notes: a.notes,
          events: { create: events.map((e) => ({ ...e, by: staffName })) },
        },
      });
      note(`${a.tag}: ${events.map((e) => e.summary).join(" · ") || "no change"}`);
    })
);

/** Moves several at once, or sets their condition (chairs to the staff office). */
export const updateAssets = act(
  "updateAssets",
  z
    .object({
      ids: z.array(id).min(1).max(500),
      location: assetText.optional(),
      condition: assetCondition.optional(),
    })
    .refine((a) => a.location || a.condition, "Choose where they go or their condition."),
  (a, { grants, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      assertAssetAccess(grants);
      const assets = await tx.asset.findMany({ where: { id: { in: a.ids }, disposedAt: null } });
      for (const before of assets) {
        const after = { ...before, location: a.location || before.location, condition: a.condition ?? before.condition };
        const events = assetChanges(before, after);
        if (!events.length) continue;
        await tx.asset.update({
          where: { id: before.id },
          data: {
            location: after.location,
            condition: after.condition,
            events: { create: events.map((e) => ({ ...e, by: staffName })) },
          },
        });
      }
      note(
        `${assets.length} asset${assets.length === 1 ? "" : "s"}${a.location ? ` → ${a.location}` : ""}${
          a.condition ? ` · ${CONDITION_LABEL[a.condition]}` : ""
        }`
      );
    })
);

/** History lines for what changed on an asset. */
function assetChanges(
  before: { tag: string; name: string; location: string; condition: string; assignedTo: string; notes: string },
  after: { tag: string; name: string; location: string; condition: string; assignedTo: string; notes: string }
) {
  const out: { kind: string; summary: string }[] = [];
  const label = (c: string) => CONDITION_LABEL[c as keyof typeof CONDITION_LABEL] ?? c;
  if (after.location !== before.location) out.push({ kind: "moved", summary: `Moved from ${before.location} to ${after.location}` });
  if (after.condition !== before.condition) {
    out.push({ kind: "condition", summary: `${label(before.condition)} → ${label(after.condition)}` });
  }
  const edits = [
    after.tag !== before.tag && `tag ${before.tag} → ${after.tag}`,
    after.name !== before.name && `item ${before.name} → ${after.name}`,
    after.assignedTo !== before.assignedTo && `assigned to ${after.assignedTo || "no one"}`,
    after.notes !== before.notes && "notes",
  ].filter(Boolean);
  if (edits.length) out.push({ kind: "edited", summary: `Edited: ${edits.join(", ")}` });
  return out;
}

/** Rows from a spreadsheet (or the paper register typed up). Tags already used are skipped. */
export const importAssets = actReturning(
  "importAssets",
  z.object({
    rows: z
      .array(
        z.object({
          tag: z.string().trim().min(1).max(80),
          name: text,
          location: text,
          condition: assetCondition,
          assignedTo: assetText.default(""),
          notes: z.string().trim().max(500).default(""),
        })
      )
      .min(1, "There's nothing to import.")
      .max(2000),
  }),
  ({ rows }, { grants, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      assertAssetAccess(grants);
      const seen = new Set<string>();
      const unique = rows.filter((r) => !seen.has(r.tag) && seen.add(r.tag));
      const taken = new Set(
        (await tx.asset.findMany({ where: { tag: { in: unique.map((r) => r.tag) } }, select: { tag: true } })).map((t) => t.tag)
      );
      const fresh = unique.filter((r) => !taken.has(r.tag));
      for (const r of fresh) {
        await tx.asset.create({
          data: { ...r, events: { create: { by: staffName, kind: "added", summary: `Imported in ${r.location} (${CONDITION_LABEL[r.condition]})` } } },
        });
      }
      note(`imported ${fresh.length} asset${fresh.length === 1 ? "" : "s"}${taken.size ? ` · ${taken.size} already on the register` : ""}`);
      return { added: fresh.length, skipped: [...taken], duplicates: rows.length - unique.length };
    }, { timeout: 60_000 })
);

/** Written off (sold, scrapped, gone for good): off the register, kept on record. */
export const disposeAsset = act(
  "disposeAsset",
  z.object({ id, reason: z.string().trim().min(3, "Say why it's written off.").max(300) }),
  async ({ id: assetId, reason }, { grants, staffName, note }) => {
    assertAssetAccess(grants);
    const a = await prisma.asset.findUnique({ where: { id: assetId } });
    if (!a || a.disposedAt) throw new RuleError("That asset is already written off.");
    await prisma.asset.update({
      where: { id: assetId },
      data: {
        disposedAt: new Date(),
        disposedNote: reason,
        events: { create: { by: staffName, kind: "disposed", summary: `Written off: ${reason}` } },
      },
    });
    note(`${a.tag} ${a.name} written off · ${reason}`);
  }
);

export const restoreAsset = act("restoreAsset", z.object({ id }), async ({ id: assetId }, { grants, staffName, note }) => {
  assertAssetAccess(grants);
  const a = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!a || !a.disposedAt) throw new RuleError("That asset is on the register.");
  await prisma.asset.update({
    where: { id: assetId },
    data: { disposedAt: null, disposedNote: null, events: { create: { by: staffName, kind: "restored", summary: "Back on the register" } } },
  });
  note(`${a.tag} ${a.name} back on the register`);
});

/** Removes an asset added by mistake (a written-off one stays as a record instead). */
export const deleteAsset = act("deleteAsset", z.object({ id }), async ({ id: assetId }, { grants, note }) => {
  assertAssetAccess(grants);
  const a = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!a) throw new RuleError("That asset no longer exists.");
  await prisma.asset.delete({ where: { id: assetId } });
  note(`deleted ${a.tag} ${a.name} (${a.location})`, { removed: a });
});

/** Removes an item and its stock movements. One used in a health record stays. */
export const deleteInvItem = act("deleteInvItem", z.object({ id }), ({ id: itemId }, { note }) =>
  prisma.$transaction(async (tx) => {
    const item = await tx.invItem.findUnique({ where: { id: itemId } });
    if (!item) throw new RuleError("That item no longer exists.");
    const used =
      (await tx.vaccination.count({ where: { itemId } })) + (await tx.medication.count({ where: { itemId } }));
    if (used > 0) {
      throw new RuleError(`${item.name} is in ${used} health record${used === 1 ? "" : "s"} — delete those first.`);
    }
    const moves = await tx.invMove.findMany({ where: { itemId } });
    await tx.invMove.deleteMany({ where: { itemId } });
    await tx.invItem.delete({ where: { id: itemId } });
    note(`${item.sku} ${item.name} · ${moves.length} movements`, { removed: item, moves });
  })
);

/** Removes a flock with nothing depending on it: its placements and birds out go with it. */
export const deleteBatch = act("deleteBatch", z.object({ batch: text }), ({ batch }, { note }) =>
  prisma.$transaction(async (tx) => {
    const b = await tx.batch.findUnique({ where: { code: batch } });
    if (!b) throw new RuleError("That batch no longer exists.");
    if (await tx.broodingDispatch.count({ where: { layersBatch: batch } })) {
      throw new RuleError(`${batch} came from Brooding — delete its dispatch on Brooding instead.`);
    }
    const health =
      (await tx.vaccination.count({ where: { batchCode: batch } })) + (await tx.medication.count({ where: { batchCode: batch } }));
    if (health) throw new RuleError(`${batch} has ${health} health record${health === 1 ? "" : "s"} — delete those first.`);
    const sold = await tx.birdOut.count({ where: { batchCode: batch, invoiceId: { not: null } } });
    if (sold) throw new RuleError(`Hens from ${batch} were sold — delete those invoices first.`);
    await tx.birdOut.deleteMany({ where: { batchCode: batch } });
    await tx.batch.delete({ where: { code: batch } });
    note(`${batch} · ${b.birds} birds`, { removed: b });
  })
);

/** Removes a house with nothing recorded under it. */
export const deleteHouse = act("deleteHouse", z.object({ code: text }), ({ code: house }, { note }) =>
  prisma.$transaction(async (tx) => {
    const placed = await tx.batchPlacement.count({ where: { houseCode: house } });
    if (placed) throw new RuleError(`${house} has birds in it — move them first.`);
    const on = { houseCode: house };
    const used =
      (await tx.eggProduction.count({ where: on })) +
      (await tx.feedUse.count({ where: on })) +
      (await tx.waterLog.count({ where: on })) +
      (await tx.vaccination.count({ where: on }));
    if (used) throw new RuleError(`${house} has ${used} records under it — rename it instead, or delete those first.`);
    await tx.house.delete({ where: { code: house } });
    note(house);
  })
);

// ── Clearing sample data (owner) ────────────────────────────────────────────

/**
 * Sample or test entries, all at once: every egg and sales record up to a
 * date — production, the egg store, orders, invoices, payments, buyer
 * credit and receipts. Buyers, houses, flocks and stock stay. Refused if
 * it would leave later records without their eggs or money.
 */
export const clearEggData = act(
  "clearEggData",
  z.object({ upTo: isoDate, confirm: z.literal("CLEAR", "Type CLEAR to confirm.") }),
  async ({ upTo }, { grants, note, today }) => {
    const files = await prisma.$transaction(
      async (tx) => {
        if (!grants.owner) throw new ForbiddenError("Only the farm owner can clear records.");
        if (upTo > today) throw new RuleError("Pick today or an earlier date.");
        const day = toDbDate(upTo);
        const dated = { date: { lte: day } };

        const invoices = await tx.invoice.findMany({ where: dated, select: { id: true } });
        const invoiceIds = invoices.map((v) => v.id);
        // An order whose invoice stays, stays with it.
        const orders = await tx.eggOrder.findMany({
          where: { ...dated, OR: [{ invoice: null }, { invoice: { id: { in: invoiceIds } } }] },
          select: { id: true },
        });
        const orderIds = orders.map((o) => o.id);

        for (const o of await tx.birdOut.findMany({ where: { invoiceId: { in: invoiceIds } } })) {
          await returnBirds(tx, o);
          await tx.birdOut.delete({ where: { id: o.id } });
        }
        const receiptsGone = { OR: [{ orderId: { in: orderIds } }, { invoiceId: { in: invoiceIds } }] };
        const storedFiles = await tx.paymentProof.findMany({ where: receiptsGone, select: { storageKey: true } });
        const proofs = await tx.paymentProof.deleteMany({ where: receiptsGone });
        await tx.paystackCharge.deleteMany({
          where: { OR: [{ orderId: { in: orderIds } }, { invoiceId: { in: invoiceIds } }] },
        });
        // Payments go with their invoices, and credit draws with their payments.
        const payments = await tx.payment.count({ where: { invoiceId: { in: invoiceIds } } });
        await tx.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
        const credit = await tx.customerCredit.deleteMany({ where: { ...dated, paymentId: null } });
        await tx.eggOrder.deleteMany({ where: { id: { in: orderIds } } });
        const production = await tx.eggProduction.deleteMany({ where: dated });
        const moves = await tx.eggMove.deleteMany({ where: dated });

        // What stays must still add up.
        const owing = await tx.customerCredit.groupBy({ by: ["customerId"], _sum: { amount: true } });
        if (owing.some((c) => (c._sum.amount ?? 0) < 0)) {
          throw new RuleError("Later payments used credit from before that date — pick a later date.");
        }
        const [crates, sold] = await Promise.all([
          tx.eggMove.groupBy({ by: ["type"], where: { status: "approved" }, _sum: { crates: true } }),
          tx.invoice.aggregate({ where: { product: EGG_PRODUCT }, _sum: { qty: true } }),
        ]);
        const sum = (t: string) => crates.find((c) => c.type === t)?._sum.crates ?? 0;
        if (sum("in") - sum("out") - (sold._sum.qty ?? 0) < 0) {
          throw new RuleError("Later sales used crates from before that date — pick a later date.");
        }
        const { ungraded } = await ungradedEggs(tx);
        if (ungraded < 0) throw new RuleError("Later crates were graded from eggs before that date — pick a later date.");

        const counts = {
          invoices: invoiceIds.length,
          payments,
          orders: orderIds.length,
          production: production.count,
          eggMoves: moves.count,
          creditLines: credit.count,
          receipts: proofs.count,
        };
        note(
          `cleared up to ${upTo}: ${counts.production} production, ${counts.eggMoves} egg moves, ${counts.orders} orders, ${counts.invoices} invoices, ${counts.payments} payments`,
          { upTo, ...counts }
        );
        return storedFiles.map((f) => f.storageKey);
      },
      { timeout: 60_000 }
    );
    // The receipts' files go once the records are gone for good.
    await deleteProofFiles(files);
  }
);

// ── Corrections (admin) ─────────────────────────────────────────────────────
// Catalogs are edited in place. Ledger entries are deleted and re-entered,
// and a delete is refused if it would leave any stock below zero.

/** Notes an edit's old and new values for the Activity log. */
function noteChange(note: Ctx["note"], what: string, before: object, after: object) {
  const changed = Object.keys(after).filter(
    (k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((after as Record<string, unknown>)[k])
  );
  const fmt = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v));
  note(
    `${what}: ${changed.map((k) => `${k} ${fmt((before as Record<string, unknown>)[k])} → ${fmt((after as Record<string, unknown>)[k])}`).join(", ") || "no change"}`,
    { before, after }
  );
}

export const updateCustomer = act(
  "updateCustomer",
  z.object({
    id,
    name: text,
    phone: optText,
    alloc: whole,
    /** Their own crate price; null = the farm's. Orders already placed keep theirs. */
    price: naira.refine((n) => n > 0, "Enter a price above 0.").nullable().optional(),
  }),
  async ({ id, name, phone, alloc, price }, { note }) => {
    const before = await prisma.customer.findUniqueOrThrow({ where: { id } });
    const after = {
      name,
      phone,
      weeklyCrates: alloc,
      ...(price !== undefined ? { cratePrice: price } : {}),
    };
    await prisma.customer.update({ where: { id }, data: after });
    noteChange(note, before.name, before, after);
  },
);

export const updateIngredient = act(
  "updateIngredient",
  z.object({
    id,
    name: text,
    cat: z.enum(["energy", "protein", "fibre", "mineral", "additive"]),
    reorder: level,
  }),
  async ({ id, name, cat, reorder }, { note }) => {
    const before = await prisma.ingredient.findUniqueOrThrow({ where: { id } });
    const after = { name, category: cat, reorderKg: reorder };
    await prisma.ingredient.update({ where: { id }, data: after });
    noteChange(note, before.name, before, after);
  },
);

/** Bag size and SKU stay fixed: stock is counted in them. */
export const updateProduct = act(
  "updateProduct",
  z.object({
    id,
    name: text,
    price: z.number().positive("Enter a price above 0.").finite().transform(Math.round),
  }),
  async ({ id, name, price }, { note }) => {
    const before = await prisma.feedProduct.findUniqueOrThrow({ where: { id } });
    const after = { name, price };
    await prisma.feedProduct.update({ where: { id }, data: after });
    noteChange(note, before.name, before, after);
  },
);

export const updateHouse = act(
  "updateHouse",
  z.object({ code: text, name: houseName.optional(), capacity: whole.positive() }),
  ({ code: current, name, capacity }, { note }) =>
    prisma.$transaction(async (tx) => {
      const room = await houseRoom(tx, current);
      const before = await tx.house.findUniqueOrThrow({ where: { code: current } });
      const birds = before.capacity - room;
      if (capacity < birds) {
        throw new RuleError(`${current} holds ${birds.toLocaleString("en-US")} birds now.`);
      }
      const to = name && name !== current ? name : current;
      if (to !== current && (await tx.house.findUnique({ where: { code: to } }))) {
        throw new RuleError(`There's already a house called ${to}.`);
      }
      // Renaming carries every record with it (production, feed, water,
      // health, placements); medication keeps a plain copy of the name.
      await tx.house.update({ where: { code: current }, data: { code: to, capacity } });
      if (to !== current) await tx.medication.updateMany({ where: { houseCode: current }, data: { houseCode: to } });
      noteChange(note, current, { code: before.code, capacity: before.capacity }, { code: to, capacity });
    }),
);

export const updateInvItem = act(
  "updateInvItem",
  z.object({
    id,
    sku: code.optional(),
    name: text,
    cat: z.enum(INV_CATEGORIES),
    unit: text,
    reorder: level,
    cost: naira,
    /** Medication: days after a dose before eggs can be sold. */
    withdrawalDays: whole.default(0),
    /** Expiry of the stock on hand (optional). */
    expiresOn: z.union([isoDate, z.literal("")]).optional(),
  }),
  async ({ id, sku, name, cat, unit, reorder, cost, withdrawalDays, expiresOn }, { note }) => {
    const before = await prisma.invItem.findUniqueOrThrow({ where: { id } });
    if (sku && sku !== before.sku && (await prisma.invItem.findUnique({ where: { sku } }))) {
      throw new RuleError(`${sku} is already used by another item.`);
    }
    const after = {
      sku: sku ?? before.sku,
      name,
      category: cat,
      unit,
      reorder,
      cost,
      withdrawalDays,
      expiresOn: expiresOn ? toDbDate(expiresOn) : null,
    };
    await prisma.invItem.update({ where: { id }, data: after });
    noteChange(note, before.name, before, after);
  },
);

const ENTRY_KINDS = [
  "production",
  "eggMove",
  "feedUse",
  "water",
  "layersFeedDelivery",
  "vaccination",
  "medication",
  "delivery",
  "run",
  "feedSale",
  "invMove",
  "invoice",
  "birdOut",
  "order",
  "feedRequest",
  "ingredient",
  "product",
  "credit",
  "manure",
  "financeEntry",
  "broilerDaily",
  "broilerWeighing",
  "broilerFeedDelivery",
  "broilerHealth",
  "broilerProcessing",
  "broilerExpense",
  "broodingDispatch",
  "animal",
  "animalWeight",
  "animalHealth",
  "ruminantFeed",
  "fishDaily",
  "fishWater",
  "fishSampling",
  "fishHealth",
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

/** Runs a stock check, replacing its "only N left" wording with `why`. */
async function refuseIfShort(check: Promise<unknown>, why: string) {
  try {
    await check;
  } catch (e) {
    if (e instanceof RuleError) throw new RuleError(why);
    throw e;
  }
}

/** Whose an entry is: broiler and brooding records by their unit, invoices by what they sold. */
async function entryArea(tx: Tx, kind: EntryKind, removed: object): Promise<Area> {
  const r = removed as { product?: string; unit?: string; batchCode?: string };
  if (kind === "invoice") {
    if (r.product === PULLET_PRODUCT) return "broodingsales";
    if (r.product && RUMINANT_PRODUCTS.includes(r.product)) return "ruminantsales";
    if (r.product && FISH_PRODUCTS.includes(r.product)) return "fishsales";
    if (r.product && BROILER_PRODUCTS.includes(r.product)) return "broilersales";
    return "eggsales";
  }
  if (kind === "broilerFeedDelivery" || kind === "broilerExpense") return unitArea(r.unit ?? "broilers");
  if (kind === "broilerDaily" || kind === "broilerWeighing" || kind === "broilerHealth" || kind === "broilerProcessing") {
    const b = r.batchCode ? await tx.broilerBatch.findUnique({ where: { code: r.batchCode } }) : null;
    return unitArea(b?.unit ?? "broilers");
  }
  return ENTRY_AREA[kind];
}

/** The row a delete is about to remove, for the audit log. */
async function snapshot(tx: Tx, kind: EntryKind, id: number): Promise<object | null> {
  const where = { where: { id } };
  switch (kind) {
    case "production": return tx.eggProduction.findUnique(where);
    case "eggMove": return tx.eggMove.findUnique(where);
    case "feedUse": return tx.feedUse.findUnique(where);
    case "water": return tx.waterLog.findUnique(where);
    case "layersFeedDelivery": return tx.layersFeedDelivery.findUnique(where);
    case "vaccination": return tx.vaccination.findUnique(where);
    case "medication": return tx.medication.findUnique(where);
    case "delivery": return tx.ingredientDelivery.findUnique(where);
    case "run": return tx.productionRun.findUnique({ where: { id }, include: { lines: true } });
    case "feedSale": return tx.feedSale.findUnique(where);
    case "invMove": return tx.invMove.findUnique(where);
    case "birdOut": return tx.birdOut.findUnique(where);
    case "order": return tx.eggOrder.findUnique(where);
    case "feedRequest": return tx.feedRequest.findUnique(where);
    case "ingredient": return tx.ingredient.findUnique(where);
    case "product": return tx.feedProduct.findUnique(where);
    case "credit": return tx.customerCredit.findUnique(where);
    case "manure": return tx.manureEntry.findUnique(where);
    case "financeEntry": return tx.financeEntry.findUnique(where);
    case "broilerDaily": return tx.broilerDaily.findUnique(where);
    case "broilerWeighing": return tx.broilerWeighing.findUnique(where);
    case "broilerFeedDelivery": return tx.broilerFeedDelivery.findUnique(where);
    case "broilerHealth": return tx.broilerHealth.findUnique(where);
    case "broilerProcessing": return tx.broilerProcessing.findUnique(where);
    case "broilerExpense": return tx.broilerExpense.findUnique(where);
    case "broodingDispatch": return tx.broodingDispatch.findUnique(where);
    case "animal": return tx.animal.findUnique(where);
    case "animalWeight": return tx.animalWeight.findUnique(where);
    case "animalHealth": return tx.animalHealth.findUnique(where);
    case "ruminantFeed": return tx.ruminantFeed.findUnique(where);
    case "fishDaily": return tx.fishDaily.findUnique(where);
    case "fishWater": return tx.fishWater.findUnique(where);
    case "fishSampling": return tx.fishSampling.findUnique(where);
    case "fishHealth": return tx.fishHealth.findUnique(where);
    case "invoice": return tx.invoice.findUnique({ where: { id }, include: { payments: true } });
  }
}

// ── Broilers ────────────────────────────────────────────────────────────────

// Shared by every write that draws on broiler feed.
const BROILER_FEED_LOCK = 4246;

const birdUnitIn = z.enum(["broilers", "brooding"]).default("broilers");
const feedUnitIn = z.enum(["broilers", "brooding", "ruminants", "fish"]).default("broilers");
const unitArea = (u: string): Area => (u === "brooding" ? "brooding" : u === "ruminants" ? "ruminants" : u === "fish" ? "fish" : "broilers");
const DIVISION_OF = { broilers: "Broilers", brooding: "Brooding", ruminants: "Ruminants", fish: "Fish" } as const;

/** Broilers, Brooding and Ruminants share records: each unit is its own team's. */
function needUnit(grants: Grants, unit: string, level: TeamLevel) {
  const area = unitArea(unit);
  if (!canAct(grants, area, level)) throw new ForbiddenError(refusal(grants, area));
}

/** A unit's feed on hand, all types together: deliveries + mill transfers − use. */
async function broilerFeedStock(tx: Tx, unit: "broilers" | "brooding" | "ruminants" | "fish") {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${BROILER_FEED_LOCK})::text`;
  const on = await feedOnHand(tx, DIVISION_OF[unit]);
  return [...on.values()].reduce((a, kg) => a + kg, 0);
}

/** Locks a batch and counts its birds now: placed − deaths − culls − sales. */
async function broilerBatchNow(tx: Tx, code: string) {
  const rows = await tx.$queryRaw<{ birds: number; status: string; received: Date; houseCode: string | null; unit: string }[]>`
    SELECT birds, status::text AS status, received, "houseCode", unit FROM broiler_batches WHERE code = ${code} FOR UPDATE`;
  const b = rows[0];
  if (!b) throw new RuleError(`There's no batch ${code}.`);
  const [daily, sold, processed, dispatched] = await Promise.all([
    tx.broilerDaily.aggregate({ where: { batchCode: code }, _sum: { died: true, culled: true } }),
    tx.broilerSale.aggregate({ where: { batchCode: code }, _sum: { birds: true } }),
    tx.broilerProcessing.aggregate({ where: { batchCode: code }, _sum: { birds: true } }),
    tx.broodingDispatch.aggregate({ where: { batchCode: code }, _sum: { birds: true } }),
  ]);
  const out =
    (daily._sum.died ?? 0) +
    (daily._sum.culled ?? 0) +
    (sold._sum.birds ?? 0) +
    (processed._sum.birds ?? 0) +
    (dispatched._sum.birds ?? 0);
  return { ...b, out, alive: b.birds - out };
}

/** Room in a house: capacity less the birds of other active batches in it. */
async function broilerRoom(tx: Tx, house: string, except?: string) {
  const h = await tx.broilerHouse.findUnique({ where: { code: house } });
  if (!h) throw new RuleError(`There's no house ${house}.`);
  const others = await tx.broilerBatch.findMany({
    where: { houseCode: house, status: "active", ...(except ? { code: { not: except } } : {}) },
    select: { code: true },
  });
  let birds = 0;
  for (const o of others) birds += (await broilerBatchNow(tx, o.code)).alive;
  return h.capacity - birds;
}

export const addBroilerHouse = act(
  "addBroilerHouse",
  z.object({ code, capacity: whole.positive("Enter how many birds it holds."), unit: birdUnitIn }),
  async ({ code: house, capacity, unit }, { grants }) => {
    needUnit(grants, unit, "staff");
    if (await prisma.broilerHouse.findUnique({ where: { code: house } })) throw new RuleError(`There's already a house ${house}.`);
    await prisma.broilerHouse.create({ data: { code: house, capacity, unit } });
  }
);

/** Rename a house or change what it holds; its batches follow a new name. */
export const updateBroilerHouse = act(
  "updateBroilerHouse",
  z.object({ house: text, code, capacity: whole.positive("Enter how many birds it holds.") }),
  ({ house, code: next, capacity }, { note, grants }) =>
    prisma.$transaction(async (tx) => {
      const before = await tx.broilerHouse.findUnique({ where: { code: house } });
      if (!before) throw new RuleError("That house no longer exists.");
      needUnit(grants, before.unit, "admin");
      if (next !== house && (await tx.broilerHouse.findUnique({ where: { code: next } }))) {
        throw new RuleError(`There's already a house ${next}.`);
      }
      await tx.broilerHouse.update({ where: { code: house }, data: { code: next, capacity } });
      noteChange(note, house, before, { code: next, capacity });
    })
);

export const deleteBroilerHouse = act("deleteBroilerHouse", z.object({ code: text }), ({ code: house }, { note, grants }) =>
  prisma.$transaction(async (tx) => {
    const h = await tx.broilerHouse.findUnique({ where: { code: house } });
    if (h) needUnit(grants, h.unit, "admin");
    const used = await tx.broilerBatch.count({ where: { houseCode: house } });
    if (used) throw new RuleError(`${house} has ${used} batches — rename it instead, or delete those first.`);
    if ((await tx.broilerHouse.deleteMany({ where: { code: house } })).count === 0) {
      throw new RuleError("That house no longer exists.");
    }
    note(house);
  })
);

const broilerBatchFields = {
  breed: text,
  supplier: text,
  received: isoDate,
  ageOnArrival: whole.default(0),
  /** Grams. */
  chickWeight: whole.positive().max(5000).default(40),
  birds: whole.positive(),
  house: optText.optional(),
};

export const addBroilerBatch = act(
  "addBroilerBatch",
  z.object({ batch: code, unit: birdUnitIn, ...broilerBatchFields }),
  (b, { today, grants }) =>
    prisma.$transaction(async (tx) => {
      needUnit(grants, b.unit, "staff");
      if (b.received > today) throw new RuleError("The arrival date can't be in the future.");
      if (await tx.broilerBatch.findUnique({ where: { code: b.batch } })) throw new RuleError(`There's already a batch ${b.batch}.`);
      if (b.house) {
        if ((await tx.broilerHouse.findUnique({ where: { code: b.house } }))?.unit !== b.unit) {
          throw new RuleError(`${b.house} isn't a ${b.unit} house.`);
        }
        const room = await broilerRoom(tx, b.house);
        if (b.birds > room) throw new RuleError(`${b.house} only has room for ${Math.max(0, room).toLocaleString("en-US")} more birds.`);
      }
      await tx.broilerBatch.create({
        data: {
          code: b.batch,
          unit: b.unit,
          breed: b.breed,
          supplier: b.supplier,
          received: toDbDate(b.received),
          ageOnArrival: b.ageOnArrival,
          chickWeight: b.chickWeight,
          birds: b.birds,
          houseCode: b.house || null,
        },
      });
    })
);

/** Admin corrections; its records follow a new number. */
export const updateBroilerBatch = act(
  "updateBroilerBatch",
  z.object({ batch: text, code, ...broilerBatchFields }),
  (b, { today, note, grants }) =>
    prisma.$transaction(async (tx) => {
      const before = await tx.broilerBatch.findUnique({ where: { code: b.batch } });
      if (!before) throw new RuleError("That batch no longer exists.");
      needUnit(grants, before.unit, "admin");
      if (b.received > today) throw new RuleError("The arrival date can't be in the future.");
      const now = await broilerBatchNow(tx, b.batch);
      if (b.birds < now.out) {
        throw new RuleError(`${now.out.toLocaleString("en-US")} birds have already left — it can't be fewer.`);
      }
      const first = await tx.broilerDaily.findFirst({ where: { batchCode: b.batch }, orderBy: { date: "asc" } });
      if (first && toDbDate(b.received) > first.date) {
        throw new RuleError(`It has records from ${fromDbDate(first.date)} — it must have arrived by then.`);
      }
      if (b.code !== b.batch && (await tx.broilerBatch.findUnique({ where: { code: b.code } }))) {
        throw new RuleError(`There's already a batch ${b.code}.`);
      }
      if (b.house && before.status === "active") {
        const room = await broilerRoom(tx, b.house, b.batch);
        if (b.birds - now.out > room) throw new RuleError(`${b.house} only has room for ${Math.max(0, room).toLocaleString("en-US")} birds.`);
      }
      const after = {
        code: b.code,
        breed: b.breed,
        supplier: b.supplier,
        received: toDbDate(b.received),
        ageOnArrival: b.ageOnArrival,
        chickWeight: b.chickWeight,
        birds: b.birds,
        houseCode: b.house || null,
      };
      await tx.broilerBatch.update({ where: { code: b.batch }, data: after });
      noteChange(
        note,
        b.batch,
        { ...before, received: fromDbDate(before.received) },
        { ...after, received: b.received }
      );
    })
);

/** Every bird has left: sold, dead or culled. */
export const closeBroilerBatch = dated("closeBroilerBatch", z.object({ batch: text }), ({ batch }, { today, grants }) =>
  prisma.$transaction(async (tx) => {
    const now = await broilerBatchNow(tx, batch);
    needUnit(grants, now.unit, "staff");
    if (now.status === "closed") throw new RuleError(`${batch} is already closed.`);
    if (now.alive > 0) {
      throw new RuleError(`${now.alive.toLocaleString("en-US")} birds are still in ${batch} — record their sale, deaths or culls first.`);
    }
    await tx.broilerBatch.update({ where: { code: batch }, data: { status: "closed", closedAt: toDbDate(today) } });
  })
);

/** Removes a batch and its records; refused once birds were sold from it. */
export const deleteBroilerBatch = act("deleteBroilerBatch", z.object({ batch: text }), ({ batch }, { note, grants }) =>
  prisma.$transaction(async (tx) => {
    const b = await tx.broilerBatch.findUnique({ where: { code: batch } });
    if (!b) throw new RuleError("That batch no longer exists.");
    needUnit(grants, b.unit, "admin");
    if (await tx.broodingDispatch.count({ where: { broilerBatch: batch } })) {
      throw new RuleError(`${batch} came from Brooding — delete its dispatch on Brooding instead.`);
    }
    if (await tx.broodingDispatch.count({ where: { batchCode: batch } })) {
      throw new RuleError(`Birds from ${batch} went to Layers — delete those dispatches first.`);
    }
    if (await tx.broilerSale.count({ where: { batchCode: batch } })) {
      throw new RuleError(`Birds from ${batch} were sold — delete those invoices first.`);
    }
    if (await tx.broilerProcessing.count({ where: { batchCode: batch } })) {
      throw new RuleError(`Birds from ${batch} were processed — delete that processing first.`);
    }
    await tx.broilerBatch.delete({ where: { code: batch } });
    note(`${batch} · ${b.birds} birds`, { removed: b });
  })
);

/** The day's figures for each batch, and any sample weighed — all saved, or none. */
export const addBroilerDaily = dated(
  "addBroilerDaily",
  z.object({
    rows: z
      .array(
        z.object({
          batch: text,
          feedKg: z.number().nonnegative().finite().default(0),
          /** The feed type, when there's feed. */
          feedProduct: id.optional(),
          litres: z.number().nonnegative().finite().default(0),
          died: whole.default(0),
          culled: whole.default(0),
          weighBirds: whole.default(0),
          weighKg: z.number().nonnegative().finite().default(0),
        })
      )
      .min(1)
      .max(200),
  }),
  ({ rows }, { today, staffName, note, grants }) =>
    prisma.$transaction(async (tx) => {
      const units = new Set((await tx.broilerBatch.findMany({ where: { code: { in: rows.map((r) => r.batch) } }, select: { unit: true } })).map((b) => b.unit));
      if (units.size !== 1) throw new RuleError("Record each unit's day on its own page.");
      const unit = birdUnitIn.parse([...units][0]);
      needUnit(grants, unit, "staff");
      const feed = rows.reduce((a, r) => a + r.feedKg, 0);
      if (feed > 0) {
        const stock = await broilerFeedStock(tx, unit);
        if (feed > stock + 1e-9) {
          throw new RuleError(`Only ${Math.max(0, stock).toLocaleString("en-US", { maximumFractionDigits: 1 })} kg of feed on hand.`);
        }
        // Each type on its own: what all the batches eat of it together.
        const byType = new Map<number, number>();
        for (const r of rows.filter((r) => r.feedKg > 0)) {
          if (!r.feedProduct) throw new RuleError(`${r.batch}: choose the feed type.`);
          byType.set(r.feedProduct, (byType.get(r.feedProduct) ?? 0) + r.feedKg);
        }
        for (const [product, kg] of byType) await assertFeedType(tx, DIVISION_OF[unit], product, kg);
      }
      for (const r of rows) {
        const now = await broilerBatchNow(tx, r.batch);
        if (now.status !== "active") throw new RuleError(`${r.batch} is closed.`);
        if (toDbDate(today) < now.received) throw new RuleError(`${r.batch} hadn't arrived by then.`);
        if (r.died + r.culled > now.alive) throw new RuleError(`${r.batch} only has ${now.alive.toLocaleString("en-US")} birds.`);
        if (r.weighBirds || r.weighKg) {
          if (!r.weighBirds || !r.weighKg) throw new RuleError(`${r.batch}: enter both the birds weighed and their weight.`);
          if (r.weighBirds > now.alive) throw new RuleError(`${r.batch} only has ${now.alive.toLocaleString("en-US")} birds to weigh.`);
          await tx.broilerWeighing.create({
            data: { date: toDbDate(today), batchCode: r.batch, birds: r.weighBirds, kg: r.weighKg, by: staffName },
          });
        }
        if (r.feedKg || r.litres || r.died || r.culled) {
          await tx.broilerDaily.create({
            data: {
              date: toDbDate(today),
              batchCode: r.batch,
              feedKg: r.feedKg,
              productId: r.feedKg > 0 ? r.feedProduct : null,
              litres: r.litres,
              died: r.died,
              culled: r.culled,
              by: staffName,
            },
          });
        }
      }
      note(`${rows.length} batches`, { rows });
    })
);

/** A sample weighed on its own. */
export const addBroilerWeighing = dated(
  "addBroilerWeighing",
  z.object({ batch: text, birds: whole.positive("Enter the birds weighed."), kg: qty }),
  ({ batch, birds, kg }, { today, staffName, grants }) =>
    prisma.$transaction(async (tx) => {
      const now = await broilerBatchNow(tx, batch);
      needUnit(grants, now.unit, "staff");
      if (toDbDate(today) < now.received) throw new RuleError(`${batch} hadn't arrived by then.`);
      if (birds > now.alive) throw new RuleError(`${batch} only has ${now.alive.toLocaleString("en-US")} birds.`);
      await tx.broilerWeighing.create({ data: { date: toDbDate(today), batchCode: batch, birds, kg, by: staffName } });
    })
);

export const addBroilerFeedDelivery = dated(
  "addBroilerFeedDelivery",
  z.object({ supplier: text, kg: qty, pricePerKg: z.number().nonnegative().finite(), product: id, unit: feedUnitIn }),
  ({ supplier, kg, pricePerKg, product, unit }, { today, grants }) => {
    needUnit(grants, unit, "staff");
    return prisma.broilerFeedDelivery.create({ data: { date: toDbDate(today), supplier, kg, pricePerKg, productId: product, unit } });
  }
);

export const addBroilerHealth = dated(
  "addBroilerHealth",
  z.object({
    batch: text,
    kind: z.enum(["vaccine", "medication"]),
    product: text,
    dosage: optText.default(""),
    notes: optText.default(""),
    /** Drawn from the unit's store (or the main store): the item and how much. */
    item: id.optional(),
    from: z.enum(["unit", "store"]).default("unit"),
    qty: level.default(0),
  }),
  (h, { today, staffName, grants }) =>
    prisma.$transaction(async (tx) => {
      const now = await broilerBatchNow(tx, h.batch);
      needUnit(grants, now.unit, "staff");
      if (toDbDate(today) < now.received) throw new RuleError(`${h.batch} hadn't arrived by then.`);
      if (h.item) await usableItem(tx, h.item, today);
      if (h.item && !(h.qty > 0)) throw new RuleError("Enter how much was used from the store.");
      const rec = await tx.broilerHealth.create({
        data: {
          date: toDbDate(today),
          batchCode: h.batch,
          kind: h.kind,
          product: h.product,
          dosage: h.dosage,
          notes: h.notes,
          itemId: h.item ?? null,
          qty: h.item ? h.qty : 0,
          by: staffName,
        },
      });
      if (h.item) await drawAt(tx, h.from === "store" ? "store" : now.unit, h.item, h.qty, today, staffName, { broilerHealthId: rec.id });
    })
);

/** Birds sold by the bird or by the kg, on an invoice like any other sale. */
export const sellBroilers = dated(
  "sellBroilers",
  z
    .object({
      batch: text,
      birds: whole.positive("Enter the birds sold."),
      /** Their live weight together. */
      kg: qty,
      pricing: z.enum(["bird", "kg"]),
      price: naira.refine((n) => n > 0, "Enter the price."),
      cust: id.nullable(),
      walkIn: optText,
      paid: z.object({ method, reference: optText }).optional(),
    })
    .refine((v) => v.cust !== null || v.walkIn, "Enter the walk-in buyer's name.")
    .refine((v) => v.pricing === "bird" || Number.isInteger(v.kg), "Weigh to the whole kg when selling by the kg."),
  (v, { today, staffName, grants, note }) =>
    prisma
      .$transaction(async (tx) => {
        if (v.cust === null) await assertWalkIns(tx);
        if (v.paid && !canAct(grants, "money", "admin")) throw new RuleError("Only an admin can record a payment.");
        const now = await broilerBatchNow(tx, v.batch);
        // Broilers are sold by Broilers and the sales unit; Brooding sells its own birds.
        const unit = birdUnitIn.parse(now.unit);
        const selling = unit === "brooding" ? "broodingsales" : "broilersales";
        if (!canAct(grants, selling, "staff")) throw new ForbiddenError(refusal(grants, selling));
        if (now.status !== "active") throw new RuleError(`${v.batch} is closed.`);
        if (toDbDate(today) < now.received) throw new RuleError(`${v.batch} hadn't arrived by then.`);
        if (v.birds > now.alive) throw new RuleError(`${v.batch} only has ${now.alive.toLocaleString("en-US")} birds.`);
        const customer = v.cust !== null ? await tx.customer.findUnique({ where: { id: v.cust } }) : null;
        if (v.cust !== null && !customer) throw new RuleError("That buyer no longer exists.");
        if (customer?.archivedAt) throw new RuleError(`${customer.name} has been removed — restore them on Customers first.`);
        const inv = await tx.invoice.create({
          data: {
            date: toDbDate(today),
            customerId: customer?.id ?? null,
            name: customer?.name ?? `${v.walkIn} (walk-in)`,
            product: unit === "brooding" ? PULLET_PRODUCT : BROILER_PRODUCT,
            qty: v.pricing === "kg" ? v.kg : v.birds,
            unit: v.pricing === "kg" ? "kg" : "birds",
            price: v.price,
          },
        });
        await tx.broilerSale.create({
          data: { date: toDbDate(today), batchCode: v.batch, birds: v.birds, kg: v.kg, invoiceId: inv.id, by: staffName },
        });
        if (v.paid) await receivePayment(tx, inv.id, "balance", { ...v.paid, today, by: staffName });
        note(`INV-${String(inv.id).padStart(5, "0")} · ${v.birds} broilers, ${v.kg} kg${v.paid ? " · paid" : ""}`);
        return inv.id;
      })
      .then((invoiceId) => {
        if (v.cust !== null) later(() => mailInvoice(invoiceId));
      })
);

// ── Fish ────────────────────────────────────────────────────────────────────

/** Locks a stocking and counts its fish now: stocked − deaths − sold. */
async function fishBatchNow(tx: Tx, code: string) {
  const rows = await tx.$queryRaw<{ fish: number; status: string; stocked: Date; pondCode: string | null; species: string }[]>`
    SELECT fish, status::text AS status, stocked, "pondCode", species FROM fish_batches WHERE code = ${code} FOR UPDATE`;
  const b = rows[0];
  if (!b) throw new RuleError(`There's no stocking ${code}.`);
  const [daily, sold] = await Promise.all([
    tx.fishDaily.aggregate({ where: { batchCode: code }, _sum: { died: true } }),
    tx.fishSale.aggregate({ where: { batchCode: code }, _sum: { fish: true } }),
  ]);
  const out = (daily._sum.died ?? 0) + (sold._sum.fish ?? 0);
  return { ...b, out, alive: b.fish - out };
}

/** Room in a pond: what it's stocked for, less the fish of other stockings in it. */
async function pondRoom(tx: Tx, pond: string, except?: string) {
  const p = await tx.fishPond.findUnique({ where: { code: pond } });
  if (!p) throw new RuleError(`There's no pond ${pond}.`);
  const others = await tx.fishBatch.findMany({
    where: { pondCode: pond, status: "active", ...(except ? { code: { not: except } } : {}) },
    select: { code: true },
  });
  let fish = 0;
  for (const o of others) fish += (await fishBatchNow(tx, o.code)).alive;
  return p.capacity - fish;
}

const pondFields = {
  kind: z.enum(["earthen", "concrete", "tank"]).default("earthen"),
  areaM2: level.default(0),
  capacity: whole.positive("Enter how many fish it's stocked for."),
};

export const addFishPond = act("addFishPond", z.object({ code, ...pondFields }), async (p) => {
  if (await prisma.fishPond.findUnique({ where: { code: p.code } })) throw new RuleError(`There's already a pond ${p.code}.`);
  await prisma.fishPond.create({ data: { code: p.code, kind: p.kind, areaM2: p.areaM2, capacity: p.capacity } });
});

/** Rename a pond or change its size; its stockings and water readings follow a new name. */
export const updateFishPond = act("updateFishPond", z.object({ pond: text, code, ...pondFields }), ({ pond, code: next, ...rest }, { note }) =>
  prisma.$transaction(async (tx) => {
    const before = await tx.fishPond.findUnique({ where: { code: pond } });
    if (!before) throw new RuleError("That pond no longer exists.");
    if (next !== pond && (await tx.fishPond.findUnique({ where: { code: next } }))) throw new RuleError(`There's already a pond ${next}.`);
    await tx.fishPond.update({ where: { code: pond }, data: { code: next, ...rest } });
    noteChange(note, pond, before, { code: next, ...rest });
  })
);

export const deleteFishPond = act("deleteFishPond", z.object({ code: text }), ({ code: pond }, { note }) =>
  prisma.$transaction(async (tx) => {
    const used = await tx.fishBatch.count({ where: { pondCode: pond } });
    if (used) throw new RuleError(`${pond} has ${used} stockings — rename it instead, or delete those first.`);
    if ((await tx.fishPond.deleteMany({ where: { code: pond } })).count === 0) throw new RuleError("That pond no longer exists.");
    note(pond);
  })
);

const fishBatchFields = {
  species: z.enum(["catfish", "tilapia", "heterotis", "other"]),
  supplier: text,
  stocked: isoDate,
  fish: whole.positive("Enter how many fish were stocked."),
  /** Grams. */
  startWeightG: z.number().positive("Enter a fingerling's weight in grams.").max(5000),
  pond: optText.optional(),
};

/** Fingerlings (or juveniles) put into a pond: a new stocking. */
export const addFishBatch = act("addFishBatch", z.object({ batch: code, ...fishBatchFields }), (b, { today }) =>
  prisma.$transaction(async (tx) => {
    if (b.stocked > today) throw new RuleError("The stocking date can't be in the future.");
    if (await tx.fishBatch.findUnique({ where: { code: b.batch } })) throw new RuleError(`There's already a stocking ${b.batch}.`);
    if (b.pond) {
      const room = await pondRoom(tx, b.pond);
      if (b.fish > room) throw new RuleError(`${b.pond} only has room for ${Math.max(0, room).toLocaleString("en-US")} more fish.`);
    }
    await tx.fishBatch.create({
      data: {
        code: b.batch,
        species: b.species,
        supplier: b.supplier,
        stocked: toDbDate(b.stocked),
        fish: b.fish,
        startWeightG: b.startWeightG,
        pondCode: b.pond || null,
      },
    });
  })
);

/** Admin corrections; its records follow a new code. */
export const updateFishBatch = act("updateFishBatch", z.object({ batch: text, code, ...fishBatchFields }), (b, { today, note }) =>
  prisma.$transaction(async (tx) => {
    const before = await tx.fishBatch.findUnique({ where: { code: b.batch } });
    if (!before) throw new RuleError("That stocking no longer exists.");
    if (b.stocked > today) throw new RuleError("The stocking date can't be in the future.");
    const now = await fishBatchNow(tx, b.batch);
    if (b.fish < now.out) throw new RuleError(`${now.out.toLocaleString("en-US")} fish have already died or been sold — it can't be fewer.`);
    const first = await tx.fishDaily.findFirst({ where: { batchCode: b.batch }, orderBy: { date: "asc" } });
    if (first && toDbDate(b.stocked) > first.date) throw new RuleError(`It has records from ${fromDbDate(first.date)} — it must have been stocked by then.`);
    if (b.code !== b.batch && (await tx.fishBatch.findUnique({ where: { code: b.code } }))) throw new RuleError(`There's already a stocking ${b.code}.`);
    if (b.pond && before.status === "active") {
      const room = await pondRoom(tx, b.pond, b.batch);
      if (b.fish - now.out > room) throw new RuleError(`${b.pond} only has room for ${Math.max(0, room).toLocaleString("en-US")} fish.`);
    }
    const after = {
      code: b.code,
      species: b.species,
      supplier: b.supplier,
      stocked: toDbDate(b.stocked),
      fish: b.fish,
      startWeightG: b.startWeightG,
      pondCode: b.pond || null,
    };
    await tx.fishBatch.update({ where: { code: b.batch }, data: after });
    noteChange(note, b.batch, { ...before, stocked: fromDbDate(before.stocked) }, { ...after, stocked: b.stocked });
  })
);

/** Every fish has left: harvested and sold, or died. */
export const closeFishBatch = dated("closeFishBatch", z.object({ batch: text }), ({ batch }, { today }) =>
  prisma.$transaction(async (tx) => {
    const now = await fishBatchNow(tx, batch);
    if (now.status === "closed") throw new RuleError(`${batch} is already closed.`);
    if (now.alive > 0) throw new RuleError(`${now.alive.toLocaleString("en-US")} fish are still in ${batch} — record their sale or deaths first.`);
    await tx.fishBatch.update({ where: { code: batch }, data: { status: "closed", closedAt: toDbDate(today) } });
  })
);

/** Removes a stocking and its records; refused once fish were sold from it. */
export const deleteFishBatch = act("deleteFishBatch", z.object({ batch: text }), ({ batch }, { note }) =>
  prisma.$transaction(async (tx) => {
    const b = await tx.fishBatch.findUnique({ where: { code: batch } });
    if (!b) throw new RuleError("That stocking no longer exists.");
    if (await tx.fishSale.count({ where: { batchCode: batch } })) throw new RuleError(`Fish from ${batch} were sold — delete those invoices first.`);
    await tx.fishBatch.delete({ where: { code: batch } });
    note(`${batch} · ${b.fish} fish`, { removed: b });
  })
);

/** The day's feed and deaths for each stocking — all saved, or none. */
export const addFishDaily = dated(
  "addFishDaily",
  z.object({
    rows: z
      .array(
        z.object({
          batch: text,
          feedKg: level.default(0),
          /** The feed type, when there's feed. */
          feedProduct: id.optional(),
          died: whole.default(0),
        })
      )
      .min(1)
      .max(200),
  }),
  ({ rows }, { today, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      const feed = rows.reduce((a, r) => a + r.feedKg, 0);
      if (feed > 0) {
        const stock = await broilerFeedStock(tx, "fish");
        if (feed > stock + 1e-9) throw new RuleError(`Only ${Math.max(0, stock).toLocaleString("en-US", { maximumFractionDigits: 1 })} kg of fish feed on hand.`);
        const byType = new Map<number, number>();
        for (const r of rows.filter((r) => r.feedKg > 0)) {
          if (!r.feedProduct) throw new RuleError(`${r.batch}: choose the feed type.`);
          byType.set(r.feedProduct, (byType.get(r.feedProduct) ?? 0) + r.feedKg);
        }
        for (const [product, kg] of byType) await assertFeedType(tx, "Fish", product, kg);
      }
      for (const r of rows) {
        const now = await fishBatchNow(tx, r.batch);
        if (now.status !== "active") throw new RuleError(`${r.batch} is closed.`);
        if (toDbDate(today) < now.stocked) throw new RuleError(`${r.batch} hadn't been stocked by then.`);
        if (r.died > now.alive) throw new RuleError(`${r.batch} only has ${now.alive.toLocaleString("en-US")} fish.`);
        if (r.feedKg || r.died) {
          await tx.fishDaily.create({
            data: { date: toDbDate(today), batchCode: r.batch, feedKg: r.feedKg, productId: r.feedKg > 0 ? r.feedProduct : null, died: r.died, by: staffName },
          });
        }
      }
      note(`${rows.length} stockings`, { rows });
    })
);

const reading = (max: number) => z.number().nonnegative().max(max).optional();

/** A pond's water checked. Any reading can be left out. */
export const addFishWater = dated(
  "addFishWater",
  z
    .object({
      pond: text,
      tempC: reading(50),
      ph: reading(14),
      oxygen: reading(30),
      ammonia: reading(50),
      changedPct: whole.max(100).default(0),
      notes: optText.default(""),
    })
    .refine((w) => [w.tempC, w.ph, w.oxygen, w.ammonia].some((x) => x !== undefined) || w.changedPct > 0 || w.notes, "Enter at least one reading."),
  async (w, { today, staffName }) => {
    if (!(await prisma.fishPond.findUnique({ where: { code: w.pond } }))) throw new RuleError(`There's no pond ${w.pond}.`);
    await prisma.fishWater.create({
      data: {
        date: toDbDate(today),
        pondCode: w.pond,
        tempC: w.tempC ?? null,
        ph: w.ph ?? null,
        oxygen: w.oxygen ?? null,
        ammonia: w.ammonia ?? null,
        changedPct: w.changedPct,
        notes: w.notes,
        by: staffName,
      },
    });
  }
);

/** A sample netted and weighed: `fish` fish came to `kg` together. */
export const addFishSampling = dated(
  "addFishSampling",
  z.object({ batch: text, fish: whole.positive("Enter the fish weighed."), kg: qty }),
  ({ batch, fish, kg }, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const now = await fishBatchNow(tx, batch);
      if (toDbDate(today) < now.stocked) throw new RuleError(`${batch} hadn't been stocked by then.`);
      if (fish > now.alive) throw new RuleError(`${batch} only has ${now.alive.toLocaleString("en-US")} fish.`);
      await tx.fishSampling.create({ data: { date: toDbDate(today), batchCode: batch, fish, kg, by: staffName } });
    })
);

export const addFishHealth = dated(
  "addFishHealth",
  z.object({
    batch: text,
    kind: z.enum(["treatment", "salt", "probiotic"]),
    product: text,
    dosage: optText.default(""),
    notes: optText.default(""),
    /** Drawn from the Fish store (or the main store): the item and how much. */
    item: id.optional(),
    from: z.enum(["unit", "store"]).default("unit"),
    qty: level.default(0),
  }),
  (h, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const now = await fishBatchNow(tx, h.batch);
      if (toDbDate(today) < now.stocked) throw new RuleError(`${h.batch} hadn't been stocked by then.`);
      if (h.item) await usableItem(tx, h.item, today);
      if (h.item && !(h.qty > 0)) throw new RuleError("Enter how much was used from the store.");
      const rec = await tx.fishHealth.create({
        data: {
          date: toDbDate(today),
          batchCode: h.batch,
          kind: h.kind,
          product: h.product,
          dosage: h.dosage,
          notes: h.notes,
          itemId: h.item ?? null,
          qty: h.item ? h.qty : 0,
          by: staffName,
        },
      });
      if (h.item) await drawAt(tx, h.from === "store" ? "store" : "fish", h.item, h.qty, today, staffName, { fishHealthId: rec.id });
    })
);

/** Fish harvested and sold, by the kg or by the fish, on an invoice like any other sale. */
export const sellFish = dated(
  "sellFish",
  z
    .object({
      batch: text,
      fish: whole.positive("Enter how many fish were sold."),
      /** Their weight together. */
      kg: qty,
      pricing: z.enum(["kg", "fish"]),
      price: naira.refine((n) => n > 0, "Enter the price."),
      cust: id.nullable(),
      walkIn: optText,
      paid: z.object({ method, reference: optText }).optional(),
    })
    .refine((v) => v.cust !== null || v.walkIn, "Enter the walk-in buyer's name.")
    .refine((v) => v.pricing === "fish" || Number.isInteger(v.kg), "Weigh to the whole kg when selling by the kg."),
  (v, { today, staffName, grants, note }) =>
    prisma
      .$transaction(async (tx) => {
        if (v.cust === null) await assertWalkIns(tx);
        if (v.paid && !canAct(grants, "money", "admin")) throw new RuleError("Only an admin can record a payment.");
        const now = await fishBatchNow(tx, v.batch);
        if (now.status !== "active") throw new RuleError(`${v.batch} is closed.`);
        if (toDbDate(today) < now.stocked) throw new RuleError(`${v.batch} hadn't been stocked by then.`);
        if (v.fish > now.alive) throw new RuleError(`${v.batch} only has ${now.alive.toLocaleString("en-US")} fish.`);
        const customer = v.cust !== null ? await tx.customer.findUnique({ where: { id: v.cust } }) : null;
        if (v.cust !== null && !customer) throw new RuleError("That buyer no longer exists.");
        if (customer?.archivedAt) throw new RuleError(`${customer.name} has been removed — restore them on Customers first.`);
        const product = fishSpeciesOf(now.species).one;
        const inv = await tx.invoice.create({
          data: {
            date: toDbDate(today),
            customerId: customer?.id ?? null,
            name: customer?.name ?? `${v.walkIn} (walk-in)`,
            product,
            qty: v.pricing === "kg" ? v.kg : v.fish,
            unit: v.pricing === "kg" ? "kg" : "fish",
            price: v.price,
          },
        });
        await tx.fishSale.create({ data: { date: toDbDate(today), batchCode: v.batch, fish: v.fish, kg: v.kg, invoiceId: inv.id, by: staffName } });
        if (v.paid) await receivePayment(tx, inv.id, "balance", { ...v.paid, today, by: staffName });
        note(`INV-${String(inv.id).padStart(5, "0")} · ${v.fish} ${product.toLowerCase()}, ${v.kg} kg${v.paid ? " · paid" : ""}`);
        return inv.id;
      })
      .then((invoiceId) => {
        if (v.cust !== null) later(() => mailInvoice(invoiceId));
      })
);

/** What a stocking's fingerlings cost (Finance). */
export const setFishBatchCost = act("setFishBatchCost", z.object({ batch: text, purchaseCost: whole }), async ({ batch, purchaseCost }) => {
  if ((await prisma.fishBatch.updateMany({ where: { code: batch }, data: { purchaseCost } })).count === 0) throw new RuleError("That stocking no longer exists.");
});

// ── Finance ─────────────────────────────────────────────────────────────────

/** Manure collected from a flock, or sold (no flock: the reserve). */
export const addManure = dated(
  "addManure",
  z
    .object({
      kind: z.enum(["produced", "sold"]),
      batch: text.optional(),
      bags: whole.positive("Enter the bags."),
      amount: whole.default(0),
      buyer: z.string().trim().max(120).default(""),
    })
    .refine((m) => m.kind === "produced" || m.amount > 0, "Enter what it sold for."),
  (m, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const batchCode = m.batch ?? null;
      if (m.kind === "sold") {
        const rows = await tx.manureEntry.groupBy({ by: ["kind"], where: { batchCode }, _sum: { bags: true } });
        const bags = (kind: string) => rows.find((r) => r.kind === kind)?._sum.bags ?? 0;
        const left = bags("produced") - bags("sold");
        if (m.bags > left) throw new RuleError(`Only ${left} bags of manure in store for that.`);
      }
      await tx.manureEntry.create({
        data: {
          date: toDbDate(today),
          kind: m.kind,
          batchCode,
          bags: m.bags,
          amount: m.kind === "sold" ? m.amount : 0,
          buyer: m.kind === "sold" ? m.buyer : "",
          by: staffName,
        },
      });
    })
);

/** An expense or other income for the monthly summary. */
export const addFinanceEntry = dated(
  "addFinanceEntry",
  z
    .object({
      kind: z.enum(["expense", "income"]),
      category: text,
      description: text,
      amount: qty,
      /** Set when it belongs to one flock. */
      batch: text.optional(),
    })
    .refine(
      (e) => (e.kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).some((c) => c.key === e.category),
      "Choose a category."
    ),
  (e, { today, staffName }) =>
    prisma.financeEntry.create({
      data: {
        date: toDbDate(today),
        kind: e.kind,
        category: e.category,
        description: e.description,
        amount: e.amount,
        batchCode: e.batch ?? null,
        by: staffName,
      },
    })
);

/** The month's feed price per bag, which sets the summary's feed cost. */
export const setFinanceMonth = act(
  "setFinanceMonth",
  z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    layerBag: whole.positive("Enter the layers feed price."),
    growerBag: whole.positive("Enter the growers feed price."),
  }),
  ({ month, layerBag, growerBag }) =>
    prisma.financeMonth.upsert({
      where: { month },
      update: { layerBag, growerBag },
      create: { month, layerBag, growerBag },
    })
);

/** What a batch cost to buy, and what its birds should sell for. */
export const setBatchCosts = act(
  "setBatchCosts",
  z.object({ batch: text, purchaseCost: whole, birdPrice: whole }),
  async ({ batch, purchaseCost, birdPrice }) => {
    if ((await prisma.batch.updateMany({ where: { code: batch }, data: { purchaseCost, birdPrice } })).count === 0) {
      throw new RuleError("That batch no longer exists.");
    }
  }
);

// Shared by every sale of cracked eggs.
const CRACKED_LOCK = 4248;

// Shared by every write that changes processed chicken in store.
const PARTS_LOCK = 4247;

const partKg = (p: { carcassKg: number; headFeetKg: number; gizzardKg: number }, part: Part) =>
  part === "carcass" ? p.carcassKg : part === "headfeet" ? p.headFeetKg : p.gizzardKg;

/** Processed chicken in store, in kg, by part. */
async function partsStock(tx: Tx): Promise<Record<Part, number>> {
  const [made, sold] = await Promise.all([
    tx.broilerProcessing.aggregate({ _sum: { carcassKg: true, headFeetKg: true, gizzardKg: true } }),
    tx.processedSale.groupBy({ by: ["part"], _sum: { kg: true } }),
  ]);
  const out = (part: string) => sold.find((s) => s.part === part)?._sum.kg ?? 0;
  return {
    carcass: (made._sum.carcassKg ?? 0) - out("carcass"),
    headfeet: (made._sum.headFeetKg ?? 0) - out("headfeet"),
    gizzard: (made._sum.gizzardKg ?? 0) - out("gizzard"),
  };
}

/** Birds processed: they leave the batch at their live weight; the carcass and parts go into store. */
export const processBroilers = dated(
  "processBroilers",
  z
    .object({
      batch: text,
      birds: whole.positive("Enter the birds processed."),
      liveKg: qty,
      carcassKg: qty,
      headFeetKg: level.default(0),
      gizzardKg: level.default(0),
      cost: level.default(0),
    })
    .refine((p) => p.carcassKg + p.headFeetKg + p.gizzardKg <= p.liveKg, "What came out can't weigh more than the live birds."),
  (p, { today, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(${PARTS_LOCK})::text`;
      const now = await broilerBatchNow(tx, p.batch);
      if (now.status !== "active") throw new RuleError(`${p.batch} is closed.`);
      if (toDbDate(today) < now.received) throw new RuleError(`${p.batch} hadn't arrived by then.`);
      if (p.birds > now.alive) throw new RuleError(`${p.batch} only has ${now.alive.toLocaleString("en-US")} birds.`);
      await tx.broilerProcessing.create({
        data: {
          date: toDbDate(today),
          batchCode: p.batch,
          birds: p.birds,
          liveKg: p.liveKg,
          carcassKg: p.carcassKg,
          headFeetKg: p.headFeetKg,
          gizzardKg: p.gizzardKg,
          cost: p.cost,
          by: staffName,
        },
      });
      note(`${p.batch} · ${p.birds} birds, ${p.liveKg} kg live → ${p.carcassKg} kg carcass`);
    })
);

/** Processed chicken sold from store: by the kg, or carcass by the bird. */
export const sellProcessed = dated(
  "sellProcessed",
  z
    .object({
      part: z.enum(["carcass", "headfeet", "gizzard"]),
      kg: qty,
      pieces: whole.default(0),
      pricing: z.enum(["kg", "piece"]),
      price: naira.refine((n) => n > 0, "Enter the price."),
      cust: id.nullable(),
      walkIn: optText,
      paid: z.object({ method, reference: optText }).optional(),
    })
    .refine((v) => v.cust !== null || v.walkIn, "Enter the walk-in buyer's name.")
    .refine((v) => v.pricing === "piece" || Number.isInteger(v.kg), "Weigh to the whole kg when selling by the kg.")
    .refine((v) => v.pricing === "kg" || (v.part === "carcass" && v.pieces > 0), "Enter how many birds, to sell carcass by the bird."),
  (v, { today, staffName, grants, note }) =>
    prisma
      .$transaction(async (tx) => {
        if (v.cust === null) await assertWalkIns(tx);
        if (v.paid && !canAct(grants, "money", "admin")) throw new RuleError("Only an admin can record a payment.");
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${PARTS_LOCK})::text`;
        const part = partOf(v.part);
        const left = (await partsStock(tx))[v.part];
        if (v.kg > left + 1e-9) {
          throw new RuleError(`Only ${Math.max(0, left).toLocaleString("en-US", { maximumFractionDigits: 1 })} kg of ${part.label.toLowerCase()} in store.`);
        }
        const customer = v.cust !== null ? await tx.customer.findUnique({ where: { id: v.cust } }) : null;
        if (v.cust !== null && !customer) throw new RuleError("That buyer no longer exists.");
        if (customer?.archivedAt) throw new RuleError(`${customer.name} has been removed — restore them on Customers first.`);
        const inv = await tx.invoice.create({
          data: {
            date: toDbDate(today),
            customerId: customer?.id ?? null,
            name: customer?.name ?? `${v.walkIn} (walk-in)`,
            product: part.product,
            qty: v.pricing === "kg" ? v.kg : v.pieces,
            unit: v.pricing === "kg" ? "kg" : "birds",
            price: v.price,
          },
        });
        await tx.processedSale.create({
          data: { date: toDbDate(today), part: v.part, kg: v.kg, pieces: v.pieces, invoiceId: inv.id, by: staffName },
        });
        if (v.paid) await receivePayment(tx, inv.id, "balance", { ...v.paid, today, by: staffName });
        note(`INV-${String(inv.id).padStart(5, "0")} · ${v.kg} kg ${part.label.toLowerCase()}${v.paid ? " · paid" : ""}`);
        return inv.id;
      })
      .then((invoiceId) => {
        if (v.cust !== null) later(() => mailInvoice(invoiceId));
      })
);

/** Broilers' running costs: wages, bedding, medicine, fuel, maintenance. */
export const addBroilerExpense = dated(
  "addBroilerExpense",
  z
    .object({ category: text, description: text, amount: qty, batch: text.optional(), unit: feedUnitIn })
    .refine((e) => EXPENSES_BY_UNIT[e.unit].some((c) => c.key === e.category), "Choose a category."),
  (e, { today, staffName, grants }) => {
    needUnit(grants, e.unit, "staff");
    return prisma.broilerExpense.create({
      data: {
        unit: e.unit,
        date: toDbDate(today),
        category: e.category,
        description: e.description,
        amount: e.amount,
        batchCode: e.batch ?? null,
        by: staffName,
      },
    });
  }
);

// ── Brooding → Layers ───────────────────────────────────────────────────────

/** Brooding birds sent to Layers: they become a new Layers flock, keeping their age. */
export const dispatchToLayers = dated(
  "dispatchToLayers",
  z.object({
    batch: text,
    birds: whole.positive("Enter the birds sent."),
    /** Their weight together, if weighed. */
    kg: level.default(0),
    /** Where they go: a new Layers flock or a new Broilers batch. */
    to: z.enum(["layers", "broilers"]).default("layers"),
    /** The new batch. */
    code,
    house: text,
  }),
  (v, { today, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      const now = await broilerBatchNow(tx, v.batch);
      if (now.unit !== "brooding") throw new RuleError("Only brooding batches go to Layers.");
      if (now.status !== "active") throw new RuleError(`${v.batch} is closed.`);
      if (toDbDate(today) < now.received) throw new RuleError(`${v.batch} hadn't arrived by then.`);
      if (v.birds > now.alive) throw new RuleError(`${v.batch} only has ${now.alive.toLocaleString("en-US")} birds.`);
      const b = (await tx.broilerBatch.findUnique({ where: { code: v.batch } }))!;
      const age = b.ageOnArrival + Math.round((toDbDate(today).getTime() - b.received.getTime()) / 86_400_000);
      if (v.to === "broilers") {
        if (await tx.broilerBatch.findUnique({ where: { code: v.code } })) throw new RuleError(`There's already a batch ${v.code}.`);
        if ((await tx.broilerHouse.findUnique({ where: { code: v.house } }))?.unit !== "broilers") {
          throw new RuleError(`${v.house} isn't a Broilers house.`);
        }
        const room = await broilerRoom(tx, v.house);
        if (v.birds > room) throw new RuleError(`${v.house} only has room for ${Math.max(0, room).toLocaleString("en-US")} more birds.`);
        // Their weight when they left is where Broilers' gain starts from.
        const last = await tx.broilerWeighing.findFirst({ where: { batchCode: v.batch }, orderBy: [{ date: "desc" }, { id: "desc" }] });
        const grams = v.kg ? (v.kg * 1000) / v.birds : last ? (last.kg * 1000) / last.birds : b.chickWeight;
        await tx.broilerBatch.create({
          data: {
            code: v.code,
            unit: "broilers",
            breed: b.breed,
            supplier: `Brooding ${v.batch}`,
            received: toDbDate(today),
            ageOnArrival: age,
            chickWeight: Math.max(1, Math.round(grams)),
            birds: v.birds,
            houseCode: v.house,
          },
        });
        await tx.broodingDispatch.create({
          data: { date: toDbDate(today), batchCode: v.batch, birds: v.birds, kg: v.kg, broilerBatch: v.code, by: staffName },
        });
        note(`${v.batch} → Broilers ${v.code} in ${v.house} · ${v.birds} birds, ${Math.floor(age / 7)} weeks old`);
        return;
      }
      if (await tx.batch.findUnique({ where: { code: v.code } })) throw new RuleError(`There's already a Layers batch ${v.code}.`);
      await tx.batch.create({
        data: {
          code: v.code,
          breed: b.breed,
          supplier: `Brooding ${v.batch}`,
          received: toDbDate(today),
          ageOnArrival: age,
          birds: v.birds,
          mortality: 0,
          status: "active",
        },
      });
      await placeBirds(tx, v.code, [{ house: v.house, birds: v.birds }]);
      await tx.broodingDispatch.create({
        data: { date: toDbDate(today), batchCode: v.batch, birds: v.birds, kg: v.kg, layersBatch: v.code, by: staffName },
      });
      note(`${v.batch} → Layers ${v.code} in ${v.house} · ${v.birds} birds, ${Math.floor(age / 7)} weeks old`);
    })
);

// ── Ruminants ───────────────────────────────────────────────────────────────

const speciesIn = z.enum(["goat", "sheep", "cattle", "other"]);
const sexIn = z.enum(["female", "male"]);
const tagIn = z.string().trim().toUpperCase().min(1, "Enter the tag.").max(40);

async function assertNewTag(tx: Tx, tag: string, except?: number) {
  const other = await tx.animal.findUnique({ where: { tag } });
  if (other && other.id !== except) throw new RuleError(`Tag ${tag} is already ${other.status === "active" ? "on the farm" : "used"}.`);
}

/** An animal bought in (or already on the farm). */
export const addAnimal = dated(
  "addAnimal",
  z.object({
    tag: tagIn,
    species: speciesIn,
    sex: sexIn,
    breed: optText.default(""),
    born: isoDate.optional(),
    pen: optText.default(""),
    purchaseCost: whole.default(0),
    notes: optText.default(""),
  }),
  (a, { today }) =>
    prisma.$transaction(async (tx) => {
      await assertNewTag(tx, a.tag);
      if (a.born && a.born > today) throw new RuleError("It can't be born after it joined the farm.");
      await tx.animal.create({
        data: {
          tag: a.tag,
          species: a.species,
          sex: a.sex,
          breed: a.breed,
          born: a.born ? toDbDate(a.born) : null,
          joined: toDbDate(today),
          source: "bought",
          pen: a.pen,
          purchaseCost: a.purchaseCost,
          notes: a.notes,
        },
      });
    })
);

/** Young born on the farm: each gets its own tag, its mother's species, breed and pen. */
export const recordBirth = dated(
  "recordBirth",
  z.object({
    dam: tagIn,
    young: z
      .array(z.object({ tag: tagIn, sex: sexIn }))
      .min(1, "Add each one born.")
      .max(12)
      .refine((ys) => new Set(ys.map((y) => y.tag)).size === ys.length, "Give each one its own tag."),
  }),
  ({ dam, young }, { today, note }) =>
    prisma.$transaction(async (tx) => {
      const mother = await tx.animal.findUnique({ where: { tag: dam } });
      if (!mother || mother.status !== "active") throw new RuleError(`${dam} isn't on the farm.`);
      if (mother.sex !== "female") throw new RuleError(`${dam} is male.`);
      for (const y of young) await assertNewTag(tx, y.tag);
      await tx.animal.createMany({
        data: young.map((y) => ({
          tag: y.tag,
          species: mother.species,
          sex: y.sex,
          breed: mother.breed,
          born: toDbDate(today),
          joined: toDbDate(today),
          source: "born",
          dam: mother.tag,
          pen: mother.pen,
        })),
      });
      note(`${dam} · ${young.length} born: ${young.map((y) => y.tag).join(", ")}`);
    })
);

/** Admin corrections to an animal's details. */
export const updateAnimal = act(
  "updateAnimal",
  z.object({
    id,
    tag: tagIn,
    species: speciesIn,
    sex: sexIn,
    breed: optText,
    born: isoDate.nullable(),
    pen: optText,
    purchaseCost: whole,
    notes: optText,
  }),
  (a, { note }) =>
    prisma.$transaction(async (tx) => {
      const before = await tx.animal.findUnique({ where: { id: a.id } });
      if (!before) throw new RuleError("That animal no longer exists.");
      await assertNewTag(tx, a.tag, a.id);
      if (a.born && toDbDate(a.born) > before.joined) throw new RuleError("It can't be born after it joined the farm.");
      const after = {
        tag: a.tag,
        species: a.species,
        sex: a.sex,
        breed: a.breed,
        born: a.born ? toDbDate(a.born) : null,
        pen: a.pen,
        purchaseCost: a.purchaseCost,
        notes: a.notes,
      };
      await tx.animal.update({ where: { id: a.id }, data: after });
      // Its young keep pointing at it under a new tag.
      if (a.tag !== before.tag) await tx.animal.updateMany({ where: { dam: before.tag }, data: { dam: a.tag } });
      noteChange(note, before.tag, before, after);
    })
);

/** Animals that died or were culled. */
export const animalLeft = dated(
  "animalLeft",
  z.object({ animals: z.array(id).min(1).max(500), status: z.enum(["died", "culled"]), note: optText.default("") }),
  ({ animals, status, note: why }, { today, note }) =>
    prisma.$transaction(async (tx) => {
      const rows = await tx.animal.findMany({ where: { id: { in: animals } } });
      const gone = rows.find((r) => r.status !== "active");
      if (gone) throw new RuleError(`${gone.tag} isn't on the farm any more.`);
      const early = rows.find((r) => r.joined > toDbDate(today));
      if (early) throw new RuleError(`${early.tag} hadn't joined the farm by then.`);
      await tx.animal.updateMany({ where: { id: { in: animals } }, data: { status, leftOn: toDbDate(today), leftNote: why } });
      note(`${rows.map((r) => r.tag).join(", ")} ${status}`);
    })
);

export const addAnimalWeight = dated(
  "addAnimalWeight",
  z.object({ animal: id, kg: qty }),
  ({ animal, kg }, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const a = await tx.animal.findUnique({ where: { id: animal } });
      if (!a || a.status !== "active") throw new RuleError("That animal isn't on the farm.");
      await tx.animalWeight.create({ data: { date: toDbDate(today), animalId: animal, kg, by: staffName } });
    })
);

/** A treatment given to one animal or several at once. */
export const addAnimalHealth = dated(
  "addAnimalHealth",
  z.object({
    animals: z.array(id).min(1, "Choose the animals.").max(500),
    kind: z.enum(["vaccine", "treatment", "deworming"]),
    product: text,
    dosage: optText.default(""),
    notes: optText.default(""),
    /** Drawn from the Ruminants store (or the main store): the item and how much each animal had. */
    item: id.optional(),
    from: z.enum(["unit", "store"]).default("unit"),
    qtyEach: level.default(0),
  }),
  (h, { today, staffName, note }) =>
    prisma.$transaction(async (tx) => {
      const n = await tx.animal.count({ where: { id: { in: h.animals }, status: "active" } });
      if (n !== h.animals.length) throw new RuleError("Some of those animals aren't on the farm.");
      if (h.item) await usableItem(tx, h.item, today);
      if (h.item && !(h.qtyEach > 0)) throw new RuleError("Enter how much each animal had from the store.");
      // All of it must be there before any is drawn.
      const loc = h.from === "store" ? "store" : "ruminants";
      if (h.item) await takeFromLocation(tx, h.item, loc, h.qtyEach * n);
      for (const animalId of h.animals) {
        const rec = await tx.animalHealth.create({
          data: {
            date: toDbDate(today),
            animalId,
            kind: h.kind,
            product: h.product,
            dosage: h.dosage,
            notes: h.notes,
            itemId: h.item ?? null,
            qty: h.item ? h.qtyEach : 0,
            by: staffName,
          },
        });
        if (h.item) {
          await tx.invMove.create({
            data: { date: toDbDate(today), itemId: h.item, fromLoc: loc, toLoc: null, qty: h.qtyEach, by: staffName, animalHealthId: rec.id },
          });
        }
      }
      note(`${h.product} · ${n} animals${h.item ? ` · ${h.qtyEach * n} from the store` : ""}`);
    })
);

/** Feed given to a species on a day; it can't be more than Ruminants has of that type. */
export const addRuminantFeed = dated(
  "addRuminantFeed",
  z.object({ species: speciesIn, kg: qty, product: id }),
  ({ species, kg, product }, { today, staffName }) =>
    prisma.$transaction(async (tx) => {
      const stock = await broilerFeedStock(tx, "ruminants");
      if (kg > stock + 1e-9) {
        throw new RuleError(`Only ${Math.max(0, stock).toLocaleString("en-US", { maximumFractionDigits: 1 })} kg of ruminant feed on hand.`);
      }
      await assertFeedType(tx, "Ruminants", product, kg);
      await tx.ruminantFeed.create({ data: { date: toDbDate(today), species, kg, productId: product, by: staffName } });
    })
);

/** Animals sold, all of one species, at a price a head, on one invoice. */
export const sellAnimals = dated(
  "sellAnimals",
  z
    .object({
      animals: z.array(id).min(1, "Choose the animals sold.").max(500),
      price: naira.refine((n) => n > 0, "Enter the price a head."),
      cust: id.nullable(),
      walkIn: optText,
      paid: z.object({ method, reference: optText }).optional(),
    })
    .refine((v) => v.cust !== null || v.walkIn, "Enter the walk-in buyer's name."),
  (v, { today, staffName, grants, note }) =>
    prisma
      .$transaction(async (tx) => {
        if (v.cust === null) await assertWalkIns(tx);
        if (v.paid && !canAct(grants, "money", "admin")) throw new RuleError("Only an admin can record a payment.");
        const rows = await tx.animal.findMany({ where: { id: { in: v.animals } } });
        if (rows.length !== v.animals.length) throw new RuleError("Some of those animals no longer exist.");
        const gone = rows.find((r) => r.status !== "active");
        if (gone) throw new RuleError(`${gone.tag} isn't on the farm any more.`);
        const species = [...new Set(rows.map((r) => r.species))];
        if (species.length > 1) throw new RuleError("Sell one species on each invoice.");
        const customer = v.cust !== null ? await tx.customer.findUnique({ where: { id: v.cust } }) : null;
        if (v.cust !== null && !customer) throw new RuleError("That buyer no longer exists.");
        if (customer?.archivedAt) throw new RuleError(`${customer.name} has been removed — restore them on Customers first.`);
        const inv = await tx.invoice.create({
          data: {
            date: toDbDate(today),
            customerId: customer?.id ?? null,
            name: customer?.name ?? `${v.walkIn} (walk-in)`,
            product: speciesOf(species[0]).one,
            qty: rows.length,
            unit: "head",
            price: v.price,
          },
        });
        await tx.animal.updateMany({
          where: { id: { in: v.animals } },
          data: { status: "sold", leftOn: toDbDate(today), invoiceId: inv.id },
        });
        if (v.paid) await receivePayment(tx, inv.id, "balance", { ...v.paid, today, by: staffName });
        note(`INV-${String(inv.id).padStart(5, "0")} · ${rows.map((r) => r.tag).join(", ")}${v.paid ? " · paid" : ""}`);
        return inv.id;
      })
      .then((invoiceId) => {
        if (v.cust !== null) later(() => mailInvoice(invoiceId));
      })
);

/** What a broiler or brooding batch cost to buy, and what its birds should sell for. */
export const setBroilerBatchCosts = act(
  "setBroilerBatchCosts",
  z.object({ batch: text, purchaseCost: whole, birdPrice: whole }),
  async ({ batch, purchaseCost, birdPrice }) => {
    if ((await prisma.broilerBatch.updateMany({ where: { code: batch }, data: { purchaseCost, birdPrice } })).count === 0) {
      throw new RuleError("That batch no longer exists.");
    }
  }
);

// ── Admin edits ─────────────────────────────────────────────────────────────

/** What an admin may correct on each kind of recorded entry. */
const editInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("production"), id, date: isoDate, eggs: whole, cracked: whole, rejects: whole }),
  z.object({ kind: z.literal("feedUse"), id, date: isoDate, kg: qty, product: id.optional() }),
  z.object({ kind: z.literal("water"), id, date: isoDate, litres: qty }),
  z.object({ kind: z.literal("birdOut"), id, date: isoDate, birds: whole.positive(), reason: z.enum(["died", "culled"]) }),
  z.object({ kind: z.literal("eggMove"), id, date: isoDate, crates: whole, cracked: whole.default(0), reason: optText.default("") }),
  z.object({ kind: z.literal("manure"), id, date: isoDate, bags: whole.positive() }),
  z.object({ kind: z.literal("layersFeedDelivery"), id, date: isoDate, supplier: text, kg: qty, pricePerKg: rate, product: id.optional() }),
  z.object({ kind: z.literal("broilerFeedDelivery"), id, date: isoDate, supplier: text, kg: qty, pricePerKg: rate, product: id.optional() }),
  z.object({ kind: z.literal("broilerDaily"), id, date: isoDate, feedKg: level, product: id.optional(), litres: level, died: whole, culled: whole }),
  z.object({ kind: z.literal("broilerWeighing"), id, date: isoDate, birds: whole.positive(), kg: qty }),
  z.object({ kind: z.literal("fishDaily"), id, date: isoDate, feedKg: level, product: id.optional(), died: whole }),
  z.object({ kind: z.literal("fishSampling"), id, date: isoDate, fish: whole.positive(), kg: qty }),
  z.object({ kind: z.literal("ruminantFeed"), id, date: isoDate, kg: qty, product: id.optional() }),
  z.object({ kind: z.literal("animalWeight"), id, date: isoDate, kg: qty }),
  z.object({ kind: z.literal("financeEntry"), id, date: isoDate, category: text, description: text, amount: qty }),
  z.object({ kind: z.literal("broilerExpense"), id, date: isoDate, category: text, description: text, amount: qty }),
]);

/** An edit may not make a balance that's short any shorter (books already short stay editable upward). */
const worse = (was: number, now: number) => now < -1e-6 && now < was - 1e-6;

/** The egg books: crates on the shelf, eggs waiting to be sorted, cracked eggs kept. */
async function eggBooks(tx: Tx) {
  return { crates: await crateStock(tx), ungraded: (await ungradedEggs(tx)).ungraded, cracked: (await crackedEggs(tx)).cracked };
}
function assertEggBooks(was: Awaited<ReturnType<typeof eggBooks>>, now: Awaited<ReturnType<typeof eggBooks>>) {
  if (worse(was.crates, now.crates)) throw new RuleError("That would leave fewer crates in the store than have been sold or moved out.");
  if (worse(was.ungraded, now.ungraded)) {
    throw new RuleError("More eggs than that have already been sorted into the store — correct the sorting on Egg inventory first.");
  }
  if (worse(was.cracked, now.cracked)) throw new RuleError("That would leave fewer cracked eggs than have been sold.");
}

/** A division's feed to spare: in total, and of one type (older, untyped feed can make up the rest). */
async function feedMargin(tx: Tx, division: FeedDivision, product: number | null) {
  const on = await feedOnHand(tx, division);
  const total = [...on.values()].reduce((a, kg) => a + kg, 0);
  return product === null ? total : Math.min(total, (on.get(product) ?? 0) + Math.max(0, on.get(null) ?? 0));
}

/**
 * Admin correction in place: changes a recorded entry instead of deleting
 * and re-entering it. The row is changed, then the same stock rules as a new
 * entry are checked on the result; anything short undoes the whole edit. The
 * Activity log keeps what it was and what it became.
 */
export const editEntry = act("editEntry", editInput, (e, { today, grants, note }) =>
  prisma.$transaction(async (tx) => {
    if (e.date > today) throw new RuleError("The date can't be in the future.");
    const before = await snapshot(tx, e.kind, e.id);
    if (!before) throw new RuleError("That entry no longer exists.");
    const area = await entryArea(tx, e.kind, before);
    if (!canAct(grants, area, "admin")) throw new ForbiddenError(refusal(grants, area));
    const where = { id: e.id };
    const date = toDbDate(e.date);
    const short = (division: FeedDivision) => new RuleError(`That's more feed than ${division} has on hand.`);
    let after: object;
    switch (e.kind) {
      case "production": {
        const row = before as { houseCode: string };
        if (e.cracked + e.rejects > e.eggs) throw new RuleError("Cracked + rejects can't exceed eggs collected.");
        await lockEggStore(tx);
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CRACKED_LOCK})::text`;
        const was = await eggBooks(tx);
        // Good eggs from a house under a drug withdrawal that day are withheld.
        const withheld = (await inWithdrawal(tx, row.houseCode, e.date)) ? e.eggs - e.cracked - e.rejects : 0;
        after = { date, eggs: e.eggs, cracked: e.cracked, rejects: e.rejects, withheld };
        await tx.eggProduction.update({ where, data: after });
        assertEggBooks(was, await eggBooks(tx));
        break;
      }
      case "eggMove": {
        const row = before as { type: "in" | "out"; status: string; reason: string };
        if (row.status !== "approved") throw new RuleError("That write-off hasn't been approved — review it instead.");
        const opening = row.type === "in" && row.reason === OPENING_STOCK;
        const sorting = row.type === "in" && !opening;
        if (sorting ? e.crates + e.cracked <= 0 : e.crates <= 0) throw new RuleError("Enter the crates.");
        if (row.type === "out" && !e.reason) throw new RuleError("Give a reason for crates leaving without a sale.");
        await lockEggStore(tx);
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CRACKED_LOCK})::text`;
        const was = await eggBooks(tx);
        after = { date, crates: e.crates, cracked: sorting ? e.cracked : 0, reason: row.type === "out" ? e.reason : row.reason };
        await tx.eggMove.update({ where, data: after });
        assertEggBooks(was, await eggBooks(tx));
        break;
      }
      case "feedUse": {
        const row = before as { productId: number | null };
        const product = e.product ?? row.productId;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${LAYERS_FEED_LOCK})::text`;
        const was = await feedMargin(tx, "Layers", product);
        after = { date, kg: e.kg, productId: product };
        await tx.feedUse.update({ where, data: after });
        if (worse(was, await feedMargin(tx, "Layers", product))) throw short("Layers");
        break;
      }
      case "layersFeedDelivery": {
        const row = before as { productId: number | null };
        const product = e.product ?? row.productId;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${LAYERS_FEED_LOCK})::text`;
        // Taking feed out of a delivery mustn't leave less than was used, of either type it touches.
        const was = [await feedMargin(tx, "Layers", product), await feedMargin(tx, "Layers", row.productId)];
        after = { date, supplier: e.supplier, kg: e.kg, pricePerKg: e.pricePerKg, productId: product };
        await tx.layersFeedDelivery.update({ where, data: after });
        const now = [await feedMargin(tx, "Layers", product), await feedMargin(tx, "Layers", row.productId)];
        if (worse(was[0], now[0]) || worse(was[1], now[1])) throw new RuleError("Layers has already used more feed than that leaves.");
        break;
      }
      case "broilerFeedDelivery": {
        const row = before as { productId: number | null; unit: "broilers" | "brooding" | "ruminants" | "fish" };
        const division = DIVISION_OF[row.unit];
        const product = e.product ?? row.productId;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${BROILER_FEED_LOCK})::text`;
        const was = [await feedMargin(tx, division, product), await feedMargin(tx, division, row.productId)];
        after = { date, supplier: e.supplier, kg: e.kg, pricePerKg: e.pricePerKg, productId: product };
        await tx.broilerFeedDelivery.update({ where, data: after });
        const now = [await feedMargin(tx, division, product), await feedMargin(tx, division, row.productId)];
        if (worse(was[0], now[0]) || worse(was[1], now[1])) throw new RuleError(`${division} has already used more feed than that leaves.`);
        break;
      }
      case "water":
        after = { date, litres: e.litres };
        await tx.waterLog.update({ where, data: after });
        break;
      case "birdOut": {
        const row = before as { batchCode: string; houseCode: string | null; birds: number; invoiceId: number | null };
        if (row.invoiceId) throw new RuleError("Those birds were sold on an invoice — delete the invoice instead.");
        const rows = await tx.$queryRaw<{ birds: number; mortality: number; status: string; received: Date }[]>`
          SELECT birds, mortality, status::text AS status, received FROM batches WHERE code = ${row.batchCode} FOR UPDATE`;
        const b = rows[0];
        if (!b) throw new RuleError("That batch no longer exists.");
        if (date < b.received) throw new RuleError(`${row.batchCode} hadn't arrived by then.`);
        const more = e.birds - row.birds;
        if (more > 0) {
          // The extra birds come off the batch, and the house they left.
          if (more > b.birds - b.mortality) {
            throw new RuleError(`Only ${(b.birds - b.mortality).toLocaleString("en-US")} more birds left in ${row.batchCode}.`);
          }
          if (row.houseCode && b.status === "active") {
            const key = { batchCode_houseCode: { batchCode: row.batchCode, houseCode: row.houseCode } };
            const p = await tx.batchPlacement.findUnique({ where: key });
            if (!p || more > p.birds) {
              throw new RuleError(`Only ${(p?.birds ?? 0).toLocaleString("en-US")} birds of ${row.batchCode} in ${row.houseCode}.`);
            }
            if (p.birds === more) await tx.batchPlacement.delete({ where: key });
            else await tx.batchPlacement.update({ where: key, data: { birds: { decrement: more } } });
          }
          await tx.batch.update({ where: { code: row.batchCode }, data: { mortality: { increment: more } } });
        } else if (more < 0) {
          await returnBirds(tx, { batchCode: row.batchCode, houseCode: row.houseCode, birds: -more });
        }
        after = { date, birds: e.birds, reason: e.reason };
        await tx.birdOut.update({ where, data: after });
        break;
      }
      case "manure": {
        const row = before as { kind: string; batchCode: string | null; invoiceId: number | null };
        if (row.kind !== "produced" || row.invoiceId) throw new RuleError("That's a sale — delete its invoice instead.");
        after = { date, bags: e.bags };
        await tx.manureEntry.update({ where, data: after });
        const sums = await tx.manureEntry.groupBy({ by: ["kind"], where: { batchCode: row.batchCode }, _sum: { bags: true } });
        const bags = (kind: string) => sums.find((x) => x.kind === kind)?._sum.bags ?? 0;
        if (bags("produced") < bags("sold")) throw new RuleError(`${bags("sold")} bags from there have been sold — it can't be fewer.`);
        break;
      }
      case "broilerDaily": {
        const row = before as { batchCode: string; productId: number | null };
        const batch = await broilerBatchNow(tx, row.batchCode);
        if (date < batch.received) throw new RuleError(`${row.batchCode} hadn't arrived by then.`);
        const division = DIVISION_OF[birdUnitIn.parse(batch.unit)];
        const product = e.feedKg > 0 ? (e.product ?? row.productId) : null;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${BROILER_FEED_LOCK})::text`;
        const was = await feedMargin(tx, division, product);
        after = { date, feedKg: e.feedKg, productId: product, litres: e.litres, died: e.died, culled: e.culled };
        await tx.broilerDaily.update({ where, data: after });
        if (worse(was, await feedMargin(tx, division, product))) throw short(division);
        const left = (await broilerBatchNow(tx, row.batchCode)).alive;
        if (worse(batch.alive, left)) throw new RuleError(`${row.batchCode} doesn't have that many birds.`);
        break;
      }
      case "broilerWeighing":
        after = { date, birds: e.birds, kg: e.kg };
        await tx.broilerWeighing.update({ where, data: after });
        break;
      case "fishDaily": {
        const row = before as { batchCode: string; productId: number | null };
        const batch = await fishBatchNow(tx, row.batchCode);
        if (date < batch.stocked) throw new RuleError(`${row.batchCode} hadn't been stocked by then.`);
        const product = e.feedKg > 0 ? (e.product ?? row.productId) : null;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${BROILER_FEED_LOCK})::text`;
        const was = await feedMargin(tx, "Fish", product);
        after = { date, feedKg: e.feedKg, productId: product, died: e.died };
        await tx.fishDaily.update({ where, data: after });
        if (worse(was, await feedMargin(tx, "Fish", product))) throw short("Fish");
        if (worse(batch.alive, (await fishBatchNow(tx, row.batchCode)).alive)) throw new RuleError(`${row.batchCode} doesn't have that many fish.`);
        break;
      }
      case "fishSampling":
        after = { date, fish: e.fish, kg: e.kg };
        await tx.fishSampling.update({ where, data: after });
        break;
      case "ruminantFeed": {
        const row = before as { productId: number | null };
        const product = e.product ?? row.productId;
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${BROILER_FEED_LOCK})::text`;
        const was = await feedMargin(tx, "Ruminants", product);
        after = { date, kg: e.kg, productId: product };
        await tx.ruminantFeed.update({ where, data: after });
        if (worse(was, await feedMargin(tx, "Ruminants", product))) throw short("Ruminants");
        break;
      }
      case "animalWeight":
        after = { date, kg: e.kg };
        await tx.animalWeight.update({ where, data: after });
        break;
      case "financeEntry": {
        const row = before as { kind: string };
        const allowed = row.kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
        if (!allowed.some((c) => c.key === e.category)) throw new RuleError("Choose a category.");
        after = { date, category: e.category, description: e.description, amount: e.amount };
        await tx.financeEntry.update({ where, data: after });
        break;
      }
      case "broilerExpense": {
        const row = before as { unit: "broilers" | "brooding" | "ruminants" | "fish" };
        if (!EXPENSES_BY_UNIT[row.unit].some((c) => c.key === e.category)) throw new RuleError("Choose a category.");
        after = { date, category: e.category, description: e.description, amount: e.amount };
        await tx.broilerExpense.update({ where, data: after });
        break;
      }
    }
    // Dates as days, so the log shows one only when it moved.
    noteChange(note, `${e.kind} #${e.id}`, { ...before, date: fromDbDate((before as { date: Date }).date) }, { ...after, date: e.date });
  })
);

/** Entries that can be deleted several at once. */
const BULK_KINDS = ["feedUse", "layersFeedDelivery", "feedSale"] as const;
export type BulkKind = (typeof BULK_KINDS)[number];

/** Ticked rows, all or none. Rows someone else already removed are skipped. */
export const deleteEntries = act(
  "deleteEntries",
  z.object({ kind: z.enum(BULK_KINDS), ids: z.array(id).min(1).max(5000) }),
  ({ kind, ids }, { note, grants }) =>
    prisma.$transaction(async (tx) => {
      if (!canAct(grants, ENTRY_AREA[kind], "admin")) {
        throw new ForbiddenError("Only an admin of that part of the farm can delete it.");
      }
      const where = { id: { in: ids } };
      const removed =
        kind === "feedUse"
          ? await tx.feedUse.findMany({ where })
          : kind === "layersFeedDelivery"
            ? await tx.layersFeedDelivery.findMany({ where })
            : await tx.feedSale.findMany({ where });
      if (removed.length === 0) throw new RuleError("Those entries no longer exist.");
      note(`${removed.length} ${kind} entries`, { kind, removed });
      if (kind === "feedUse") await tx.feedUse.deleteMany({ where });
      else if (kind === "layersFeedDelivery") await tx.layersFeedDelivery.deleteMany({ where });
      else {
        await tx.feedSale.deleteMany({ where });
        // Sales that fulfilled requests put those requests back in the queue.
        const requests = removed.flatMap((r) => ("requestId" in r && r.requestId ? [r.requestId] : []));
        await tx.feedRequest.updateMany({ where: { id: { in: requests } }, data: { status: "pending" } });
      }
    }),
);

export const deleteEntry = act("deleteEntry", 
  z.object({ kind: z.enum(ENTRY_KINDS), id }),
  ({ kind, id }, { note, grants }) =>
    prisma.$transaction(async (tx) => {
      const gone = () => new RuleError("That entry no longer exists.");
      const removed = await snapshot(tx, kind, id);
      if (!removed) throw gone();
      // Corrections are for admins of the entry's part of the farm; a broiler invoice is Broilers'.
      const area = await entryArea(tx, kind, removed);
      if (!canAct(grants, area, "admin")) {
        throw new ForbiddenError("Only an admin of that part of the farm can delete it.");
      }
      if (kind === "invMove") {
        const m = removed as { fromLoc: string | null; toLoc: string | null };
        assertOwnLocations(grants, m.fromLoc, m.toLoc);
      }
      note(`${kind} #${id} — ${brief(removed)}`, { kind, id, removed });
      switch (kind) {
        case "production": {
          // An admin's call, even if crates were graded from these eggs (the
          // confirm says so): the crates stay in the store until removed too.
          await tx.eggProduction.delete({ where: { id } });
          return;
        }
        case "feedUse":
          if ((await tx.feedUse.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "water":
          if ((await tx.waterLog.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "layersFeedDelivery":
          if ((await tx.layersFeedDelivery.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "manure":
          if ((removed as { invoiceId: number | null }).invoiceId) throw new RuleError("That sale is on an invoice — delete the invoice instead.");
          if ((await tx.manureEntry.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "financeEntry":
          if ((await tx.financeEntry.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "broilerDaily":
          if ((await tx.broilerDaily.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "broilerWeighing":
          if ((await tx.broilerWeighing.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "broilerFeedDelivery":
          if ((await tx.broilerFeedDelivery.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "broilerHealth":
          if ((await tx.broilerHealth.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "broilerExpense":
          if ((await tx.broilerExpense.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "animalWeight":
          if ((await tx.animalWeight.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "animalHealth":
          if ((await tx.animalHealth.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "ruminantFeed":
          if ((await tx.ruminantFeed.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "fishDaily":
          if ((await tx.fishDaily.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "fishWater":
          if ((await tx.fishWater.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "fishSampling":
          if ((await tx.fishSampling.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "fishHealth":
          // Its draw from the store goes with it, so the stock comes back.
          if ((await tx.fishHealth.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "animal": {
          const a = removed as { tag: string; status: string };
          if (a.status === "sold") throw new RuleError(`${a.tag} was sold — delete that invoice first.`);
          await tx.animal.delete({ where: { id } });
          return;
        }
        case "broodingDispatch": {
          const x = removed as { layersBatch: string | null; broilerBatch: string | null; batchCode: string };
          if (x.broilerBatch) {
            // The Broilers batch it started goes with it, if nothing's recorded against it yet.
            const at = { batchCode: x.broilerBatch };
            const used =
              (await tx.broilerDaily.count({ where: at })) +
              (await tx.broilerWeighing.count({ where: at })) +
              (await tx.broilerSale.count({ where: at })) +
              (await tx.broilerProcessing.count({ where: at })) +
              (await tx.broilerHealth.count({ where: at })) +
              (await tx.broilerExpense.count({ where: at }));
            if (used) throw new RuleError(`Broilers has ${used} records for ${x.broilerBatch} — it can't be undone now.`);
            await tx.broodingDispatch.delete({ where: { id } });
            await tx.broilerBatch.delete({ where: { code: x.broilerBatch } });
            await tx.broilerBatch.update({ where: { code: x.batchCode }, data: { status: "active", closedAt: null } });
            return;
          }
          if (!x.layersBatch) throw gone();
          // The Layers flock it started goes with it, if nothing's recorded against it yet.
          const on = { batchCode: x.layersBatch };
          const used =
            (await tx.eggProduction.count({ where: on })) +
            (await tx.feedUse.count({ where: on })) +
            (await tx.waterLog.count({ where: on })) +
            (await tx.birdOut.count({ where: on })) +
            (await tx.vaccination.count({ where: on })) +
            (await tx.medication.count({ where: on })) +
            (await tx.manureEntry.count({ where: on })) +
            (await tx.financeEntry.count({ where: on }));
          if (used) throw new RuleError(`Layers has ${used} records for ${x.layersBatch} — it can't be undone now.`);
          await tx.broodingDispatch.delete({ where: { id } });
          await tx.batch.delete({ where: { code: x.layersBatch } });
          await tx.broilerBatch.update({ where: { code: x.batchCode }, data: { status: "active", closedAt: null } });
          return;
        }
        case "broilerProcessing": {
          // Its carcass and parts leave the store; refused if they were sold already.
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(${PARTS_LOCK})::text`;
          const p = removed as { batchCode: string; carcassKg: number; headFeetKg: number; gizzardKg: number };
          const store = await partsStock(tx);
          const short = PARTS.find((x) => store[x.key] - partKg(p, x.key) < -1e-9);
          if (short) throw new RuleError(`Some of its ${short.label.toLowerCase()} has been sold — delete those sales first.`);
          await tx.broilerProcessing.delete({ where: { id } });
          await tx.broilerBatch.update({ where: { code: p.batchCode }, data: { status: "active", closedAt: null } });
          return;
        }
        case "vaccination":
          // Its stock draw goes with it (cascade), returning the doses.
          if ((await tx.vaccination.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "medication":
          if ((await tx.medication.deleteMany({ where: { id } })).count === 0) throw gone();
          return;
        case "eggMove": {
          const m = await tx.eggMove.findUnique({ where: { id } });
          if (!m) throw gone();
          // Its cracks go back to unsorted eggs, unless they've been sold since.
          if (m.cracked > 0 && m.status === "approved") {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CRACKED_LOCK})::text`;
            if ((await crackedEggs(tx)).cracked < m.cracked) {
              throw new RuleError("Some of the cracked eggs from this sorting have been sold — delete that sale first.");
            }
          }
          // Removing crates that came in can't leave the store short.
          if (m.type === "in" && m.status === "approved") {
            await refuseIfShort(
              takeCrates(tx, m.crates),
              "Those crates have already been sold or moved out — delete those first."
            );
          }
          await tx.eggMove.delete({ where: { id } });
          return;
        }
        case "delivery": {
          const d = await tx.ingredientDelivery.findUnique({ where: { id } });
          if (!d) throw gone();
          await refuseIfShort(
            takeIngredients(tx, [[d.ingredientId, d.kg]]),
            "Some of this delivery has already gone into production runs — delete those runs first."
          );
          await tx.ingredientDelivery.delete({ where: { id } });
          return;
        }
        case "run": {
          const r = await tx.productionRun.findUnique({ where: { id } });
          if (!r) throw gone();
          await takeFinishedKg(tx, r.productId, r.outputKg);
          await tx.productionRun.delete({ where: { id } }); // lines cascade
          return;
        }
        case "feedSale": {
          const sale = await tx.feedSale.findUnique({ where: { id } });
          if (!sale) throw gone();
          await tx.feedSale.delete({ where: { id } });
          // A sale that fulfilled a request puts the request back in the queue.
          if (sale.requestId) {
            await tx.feedRequest.update({ where: { id: sale.requestId }, data: { status: "pending" } });
          }
          return;
        }
        case "invMove": {
          const m = await tx.invMove.findUnique({ where: { id } });
          if (!m) throw gone();
          if (m.vaccinationId || m.medicationId) {
            throw new RuleError("This is a health record's draw — delete the health record instead.");
          }
          // Undoing a move takes the quantity back out of where it went.
          if (m.toLoc) {
            await refuseIfShort(
              takeFromLocation(tx, m.itemId, m.toLoc, m.qty),
              `Some of it has already been moved on from ${m.toLoc} — undo those moves first.`
            );
          }
          await tx.invMove.delete({ where: { id } });
          return;
        }
        case "feedRequest": {
          const q = removed as { status: string };
          if (q.status === "fulfilled") throw new RuleError("It was fulfilled — delete its feed sale first.");
          await tx.feedRequest.delete({ where: { id } });
          return;
        }
        case "ingredient": {
          const used =
            (await tx.ingredientDelivery.count({ where: { ingredientId: id } })) +
            (await tx.runLine.count({ where: { ingredientId: id } }));
          if (used) throw new RuleError(`It has ${used} deliveries or production runs — delete those first.`);
          await tx.ingredient.delete({ where: { id } });
          return;
        }
        case "product": {
          const used =
            (await tx.productionRun.count({ where: { productId: id } })) +
            (await tx.feedSale.count({ where: { productId: id } })) +
            (await tx.feedRequest.count({ where: { productId: id } })) +
            (await tx.layersFeedDelivery.count({ where: { productId: id } })) +
            (await tx.feedUse.count({ where: { productId: id } })) +
            (await tx.broilerFeedDelivery.count({ where: { productId: id } })) +
            (await tx.broilerDaily.count({ where: { productId: id } }));
          if (used) throw new RuleError(`It has ${used} runs, sales, requests or feed records — delete those first.`);
          await tx.feedProduct.delete({ where: { id } });
          return;
        }
        case "credit": {
          const c = removed as { customerId: number; paymentId: number | null; orderId: number | null; kind: string };
          if (c.paymentId) throw new RuleError("That's a payment on an invoice — delete the payment instead.");
          if (c.orderId && c.kind === "order") throw new RuleError("That paid for an order — use undo payment on the order.");
          await tx.customerCredit.delete({ where: { id } });
          if ((await creditBalance(tx, c.customerId)) < 0) {
            throw new RuleError("That credit has already been used on invoices — delete those payments first.");
          }
          return;
        }
        case "order": {
          const o = await tx.eggOrder.findUnique({ where: { id }, include: { invoice: { select: { id: true } } } });
          if (!o) throw gone();
          if (o.invoice) throw new RuleError("It has an invoice — delete the invoice first.");
          if (o.paidAt || (await paidTowardsOrder(tx, id)) > 0) {
            throw new RuleError("It has money recorded — undo the payment first.");
          }
          await tx.eggOrder.delete({ where: { id } });
          return;
        }
        case "birdOut": {
          // Deaths and culls only; sold hens go with their invoice.
          const o = removed as { batchCode: string; houseCode: string | null; birds: number; invoiceId: number | null };
          if (o.invoiceId) throw new RuleError("These hens were sold — delete the sale's invoice instead.");
          await returnBirds(tx, o);
          await tx.birdOut.delete({ where: { id } });
          return;
        }
        case "invoice": {
          const v = await tx.invoice.findUnique({ where: { id } });
          if (!v) throw gone();
          // Its payments go with it (a credit draw goes back to the buyer's credit).
          // Hens sold on it go back into their batch.
          for (const o of await tx.birdOut.findMany({ where: { invoiceId: id } })) {
            await returnBirds(tx, o);
            await tx.birdOut.delete({ where: { id: o.id } });
          }
          // Animals sold on it go back on the farm.
          await tx.animal.updateMany({ where: { invoiceId: id }, data: { status: "active", leftOn: null, invoiceId: null } });
          // Broilers sold on it go back into their batch (the sale goes with the invoice).
          // Fish sold on it go back to their pond's stocking.
          for (const s of await tx.fishSale.findMany({ where: { invoiceId: id } })) {
            await tx.fishBatch.update({ where: { code: s.batchCode }, data: { status: "active", closedAt: null } });
          }
          for (const s of await tx.broilerSale.findMany({ where: { invoiceId: id } })) {
            await tx.broilerBatch.update({ where: { code: s.batchCode }, data: { status: "active", closedAt: null } });
          }
          void alertAdmins("An invoice was deleted", "An admin deleted an unpaid invoice — see Activity.");
          await tx.invoice.delete({ where: { id } });
          // An order's invoice going away puts the order back to pending.
          if (v.orderId) {
            await tx.eggOrder.update({ where: { id: v.orderId }, data: { status: "pending" } });
          }
          return;
        }
      }
    }),
);

// ── Email ───────────────────────────────────────────────────────────────────

/** Sends the buyer their invoice, with a link to it in their portal. */
export const emailInvoice = act("emailInvoice", id, async (invoiceId, { note }) => {
  if (!emailEnabled()) throw new RuleError("Email isn't set up yet.");
  const sent = await mailInvoice(invoiceId);
  if (!sent.ok) throw new RuleError(sent.error);
  note(`INV-${String(invoiceId).padStart(5, "0")} emailed`);
});

/**
 * Emails an invite link (again) to the address it was made for. The link
 * must be a live invite — the token is checked, not trusted.
 */
export const emailInvite = act("emailInvite", z.object({ path: z.string().max(200) }), async ({ path }, ctx) => {
  const { note } = ctx;
  if (!emailEnabled()) throw new RuleError("Email isn't set up yet.");
  const token = path.match(/^\/invite\/([A-Za-z0-9_-]{20,100})$/)?.[1];
  const invite = token ? await findOpenInvite(token) : null;
  if (!invite) throw new RuleError("That invite link has expired or was replaced.");
  await assertInviteMine({ role: invite.role, access: invite.access }, ctx);
  const sent = await mailInvite({
    email: invite.email,
    role: invite.role,
    buyer: invite.customer?.name ?? invite.name,
    path,
  });
  if (!sent.ok) throw new RuleError(sent.error);
  note(`invite emailed to ${invite.email}`);
});
