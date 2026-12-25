"use client";

import { useErp } from "@/lib/erp/store";
import type { PaymentProof } from "@/lib/erp/types";
import { saleAreaOf } from "@/lib/erp/broilers";
import { fmtN } from "@/lib/erp/derive";
import { Badge } from "@/components/erp/ui";
import { UploadReceipt } from "@/components/portal/UploadReceipt";
import { promptDialog } from "@/components/Dialogs";

const TONE = {
  submitted: { label: "to check", bg: "#fcf2de", fg: "#9a6a12" },
  accepted: { label: "accepted", bg: "#e2f0ed", fg: "#016559" },
  rejected: { label: "not accepted", bg: "#fde8ec", fg: "#c7264b" },
} as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Receipts for an order or invoice that waits on a payment made outside the app. */
export const proofsFor = (proofs: PaymentProof[], target: { orderId: number } | { invoiceId: number }) =>
  proofs.filter((p) => ("orderId" in target ? p.orderId === target.orderId : p.invoiceId === target.invoiceId));

/** What the receipts waiting to be checked add up to. */
export const openTotal = (proofs: PaymentProof[]) =>
  proofs.filter((p) => p.status === "submitted").reduce((a, p) => a + p.amount, 0);

/** The compact line on a table row: "3 receipts for ₦500,000 sent  View 1  View 2  View 3". */
export function ReceiptChip({ proofs }: { proofs: PaymentProof[] }) {
  const open = proofs.filter((p) => p.status === "submitted");
  const accepted = proofs.filter((p) => p.status === "accepted");
  // Those waiting to be checked, else those accepted, else the latest.
  const shown = open.length ? open : accepted.length ? accepted : proofs.slice(0, 1);
  if (shown.length === 0) return null;
  const total = shown.reduce((a, p) => a + p.amount, 0);
  const n = shown.length;
  const what = n > 1 ? `${n} receipts` : "Receipt";
  const text = open.length
    ? `${what} for ${fmtN(total)} sent`
    : accepted.length
      ? `${what} for ${fmtN(total)} accepted`
      : `Receipt ${TONE[shown[0].status].label}`;
  return (
    <div
      className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-[12px]"
      title={`Uploaded by ${[...new Set(shown.map((p) => p.by))].join(", ")}`}
    >
      <span className={open.length ? "font-semibold text-[#9a6a12]" : "text-[#8d9893]"}>{text}</span>
      {[...shown].reverse().map((p, i) => (
        <a
          key={p.id}
          href={`/api/proofs/${p.id}`}
          target="_blank"
          rel="noopener"
          className="font-semibold text-[#055a5b] underline"
        >
          {n > 1 ? `View ${i + 1}` : "View"}
        </a>
      ))}
    </div>
  );
}

/** Every receipt in full, for the Mark paid / Record payment drawers. */
export function ReceiptList({ proofs }: { proofs: PaymentProof[] }) {
  const S = useErp();
  const money = S.canDo("money", "admin");
  if (proofs.length === 0) {
    return <div className="text-[12.5px] text-[#8d9893]">No receipt uploaded.</div>;
  }
  const open = proofs.filter((p) => p.status === "submitted");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-[#5e6b66]">Receipts</span>
        {open.length > 1 ? (
          <span className="text-[12.5px] text-[#5e6b66]">
            <span className="font-semibold">{fmtN(openTotal(open))}</span> to check
          </span>
        ) : null}
      </div>
      {proofs.map((p) => (
        <div key={p.id} className="rounded-xl border border-[#e8ecea] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{fmtN(p.amount)}</span>
            {p.status === "accepted" ? null : (
              <Badge label={TONE[p.status].label} bg={TONE[p.status].bg} fg={TONE[p.status].fg} />
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] text-[#5e6b66]">
            {p.reference ? <span>Ref {p.reference}</span> : null}
            <span>Uploaded by {p.by}</span>
            <span>{when(p.createdAt)}</span>
          </div>
          {p.note ? <div className="mt-0.5 text-[12.5px] text-[#5e6b66]">“{p.note}”</div> : null}
          {p.status === "rejected" && p.rejectReason ? (
            <div className="mt-0.5 text-[12.5px] text-[#c7264b]">
              {p.reviewedBy ? `${p.reviewedBy}: ` : ""}
              {p.rejectReason}
            </div>
          ) : null}
          {p.status === "accepted" ? (
            <div className="mt-0.5 text-[12.5px] text-[#016559]">Accepted{p.reviewedBy ? ` by ${p.reviewedBy}` : ""}</div>
          ) : null}
          <div className="mt-1.5 flex gap-3">
            <a
              href={`/api/proofs/${p.id}`}
              target="_blank"
              rel="noopener"
              className="text-[12.5px] font-semibold text-[#055a5b] underline"
            >
              Open {p.mimeType === "application/pdf" ? "PDF" : "image"}
            </a>
            {money && p.status === "submitted" ? (
              <button
                type="button"
                disabled={S.saving}
                onClick={async () => {
                  const reason = await promptDialog({
                    title: "Don't accept this receipt?",
                    body:
                      p.cust === undefined
                        ? `${fmtN(p.amount)}. Whoever uploaded it sees your reason and can upload another.`
                        : `${fmtN(p.amount)}. The customer sees your reason and can send another.`,
                    label: "Why?",
                    placeholder: "Amount doesn't match our statement",
                    confirmLabel: "Don't accept",
                    danger: true,
                  });
                  if (reason) void S.rejectProof(p.id, reason);
                }}
                className="text-[12.5px] font-semibold text-[#b3473a]"
              >
                Don&apos;t accept…
              </button>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * "Upload receipt" for staff, on a buyer's behalf — registered or walk-in.
 * Whoever sells that product can, and admins of egg sales or money; the
 * receipt keeps their name.
 */
export function StaffUpload({
  kind,
  id,
  due,
  product = "Eggs (crates)",
}: {
  kind: "order" | "invoice";
  id: number;
  due: number;
  /** What was sold: decides whose sale it is. */
  product?: string;
}) {
  const S = useErp();
  const allowed = S.canDo("eggsales", "admin") || S.canDo("money", "admin") || S.canDo(saleAreaOf(product));
  if (!allowed) return null;
  // What's left after receipts already waiting to be checked.
  const sent = openTotal(proofsFor(S.proofs, kind === "order" ? { orderId: id } : { invoiceId: id }));
  return (
    <UploadReceipt
      kind={kind}
      id={id}
      due={Math.max(0, due - sent)}
      endpoint="/api/erp/proofs"
      label={sent ? "Add receipts" : "Upload receipts"}
      small
    />
  );
}
