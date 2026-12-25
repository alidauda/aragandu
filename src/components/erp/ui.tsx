"use client";

import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";

import { farmToday } from "@/lib/dates";
import type { BulkKind, EntryKind } from "@/lib/erp/actions";
import { fmtD } from "@/lib/erp/derive";
import { useErp } from "@/lib/erp/store";
import { confirmDialog } from "@/components/Dialogs";

/**
 * AFEMS primitives — a field in daylight: white cards on a pale canvas,
 * Manrope throughout, field green for action, figures in tabular digits.
 * Hierarchy shows in radius: cards 16px, controls 10px, pills round.
 */

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-[14px] border border-[#e8ecea] bg-white ${className}`}>
      {children}
    </div>
  );
}

/**
 * A secondary explanation, kept off the page: an info button that shows the
 * text on hover, or on tap and keyboard focus.
 */
export function Help({ children }: { children: React.ReactNode }) {
  return (
    <span className="group relative inline-flex align-middle">
      <button
        type="button"
        aria-label="More information"
        className="grid h-5 w-5 place-items-center rounded-full text-[#8d9893] hover:text-[#111814] focus-visible:text-[#111814]"
      >
        <Info size={14} strokeWidth={2} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute left-1/2 top-full z-30 mt-1.5 w-max max-w-[280px] -translate-x-1/2 rounded-lg bg-[#111814] px-3 py-2 text-left text-[12.5px] font-normal leading-snug text-white opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        {children}
      </span>
    </span>
  );
}

type IconType = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

/**
 * A headline figure, with an optional icon badge. `help` (how it's worked
 * out, what it covers) goes in a tooltip beside the label.
 */
export function Kpi({
  label,
  value,
  help,
  color = "#111814",
  icon: Icon,
}: {
  label: string;
  value: string;
  help?: React.ReactNode;
  color?: string;
  icon?: IconType;
}) {
  return (
    <Card className="px-4 py-4 sm:px-5 sm:py-[18px]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-1 text-[13px] text-[#5e6b66]">
          {label}
          {help ? <Help>{help}</Help> : null}
        </div>
        {Icon ? (
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px]"
            style={{ background: `${color === "#111814" ? "#055a5b" : color}1a`, color: color === "#111814" ? "#055a5b" : color }}
          >
            <Icon size={17} strokeWidth={2} />
          </span>
        ) : null}
      </div>
      <div
        className="font-figure mt-2 text-[21px] leading-tight sm:text-[26px]"
        style={{ color }}
      >
        {value}
      </div>
    </Card>
  );
}

/**
 * The feature figure — deep forest with paddock contours. One per
 * dashboard: the number the page exists to show.
 */
export function ForestTile({
  label,
  value,
  help,
  icon: Icon,
}: {
  label: string;
  value: string;
  help?: React.ReactNode;
  icon?: IconType;
}) {
  return (
    <div className="forest-tile rounded-[14px] px-5 py-[18px] text-white">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-1 text-[13px] font-medium text-[#bfdcda]">
          {label}
          {help ? <Help>{help}</Help> : null}
        </div>
        {Icon ? (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white/12 text-[#feea0d]">
            <Icon size={17} strokeWidth={2} />
          </span>
        ) : null}
      </div>
      <div className="font-figure mt-2 text-[32px] leading-tight">
        {value}
      </div>
    </div>
  );
}

/** A status pill, tinted, in sentence case. For exceptions the user must notice. */
export function Badge({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-[3px] text-[12px] font-medium"
      style={{ background: bg, color: fg }}
    >
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}

/**
 * Wraps a page's own entry form: everything in it is switched off when an
 * admin has set this part of the farm to view only for them.
 */
export function Entry({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const { readOnly } = useErp();
  return (
    <fieldset disabled={readOnly} className={`m-0 min-w-0 border-0 p-0 disabled:opacity-60 ${className}`}>
      {children}
    </fieldset>
  );
}

export function CardTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[15px] font-semibold text-[#111814]">{children}</div>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 max-w-[78ch] text-[13px] text-[#8d9893]">{children}</div>;
}

export function Th({
  children,
  right = false,
}: {
  children?: React.ReactNode;
  right?: boolean;
}) {
  return (
    <th
      className={`px-4 py-2.5 text-[12px] font-normal text-[#8d9893] ${
        right ? "text-right" : "text-left"
      }`}
    >
      {children}
    </th>
  );
}

/** Right-aligned cells are figures — their digits line up. */
export function Td({
  children,
  right = false,
  className = "",
  colSpan,
}: {
  children?: React.ReactNode;
  right?: boolean;
  className?: string;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={`px-4 py-3.5 ${
        right ? "font-data text-right text-[13.5px]" : "text-left"
      } ${className}`}
    >
      {children}
    </td>
  );
}

export function Table({ children, pager }: { children: React.ReactNode; pager?: React.ReactNode }) {
  const ref = useStackLabels();
  // On phones each row becomes a card: the first cell is its heading and
  // every other cell sits under its column's name (see .stack-table in
  // globals.css). From sm up it's a table; cells wrap on tablets so it
  // fits, and it scrolls sideways only if it still must.
  return (
    <>
      <div className="sm:overflow-x-auto">
        <table
          ref={ref}
          className="stack-table w-full border-collapse text-[14px] text-[#111814] sm:min-w-[600px] xl:[&_td]:whitespace-nowrap sm:[&_th]:whitespace-nowrap"
        >
          {children}
        </table>
      </div>
      {pager}
    </>
  );
}

/**
 * Gives each body cell its column's name (data-label) so a phone can show
 * "Status · Paid" once the header row is hidden. Re-labels when rows change.
 */
export function useStackLabels() {
  const ref = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const table = ref.current;
    if (!table) return;
    const label = () => {
      const head = table.tHead?.rows[0];
      const names = head ? [...head.cells].flatMap((c) => Array(c.colSpan).fill(c.textContent?.trim() ?? "")) : [];
      for (const body of [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])]) {
        for (const row of body.rows) {
          let col = 0;
          for (const cell of row.cells) {
            const name = cell.colSpan > 1 ? "" : (names[col] ?? "");
            if (cell.dataset.label !== name) cell.dataset.label = name;
            col += cell.colSpan;
          }
        }
      }
    };
    label();
    const watch = new MutationObserver(label);
    watch.observe(table, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return ref;
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="bg-[#f3f5f4]">{children}</tr>
    </thead>
  );
}

export function TRow({ children }: { children: React.ReactNode }) {
  return (
    <tr className="border-t border-[#e8ecea] transition-colors hover:bg-[#f7f8f7]">
      {children}
    </tr>
  );
}

/**
 * Page chrome: a big plain title and the page's actions. Anything that
 * explains the page goes in `help`, a tooltip beside the title.
 */
export function PageHeader({
  title,
  help,
  action,
}: {
  title: string;
  help?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="font-display text-[26px] leading-[1.2] text-[#111814] md:text-[28px]">{title}</h1>
        {help ? <Help>{help}</Help> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2.5">{action}</div> : null}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const { saving } = useErp();
  const off = disabled || saving;
  return (
    <button
      onClick={onClick}
      disabled={off}
      className="rounded-[10px] px-4 py-2 text-[13.5px] font-semibold text-white transition-colors"
      style={{ background: off ? "#c0cbca" : "#055a5b" }}
    >
      {children}
    </button>
  );
}

/**
 * The farm's houses as a select. `value` may be "" (nothing picked yet);
 * `useHouse` resolves that to the first house so what's shown is what's sent.
 */
export function HouseSelect({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (code: string) => void;
  className: string;
}) {
  const { houses } = useErp();
  if (houses.length === 0) {
    return (
      <select disabled className={className}>
        <option>No houses yet</option>
      </select>
    );
  }
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {houses.map((h) => (
        <option key={h.code} value={h.code}>
          {h.code}
        </option>
      ))}
    </select>
  );
}

/** The picked house, falling back to the first one; "" when there are none. */
/**
 * The flock a record is for, only when the house holds several (with one,
 * it's that flock). Empty means no choice has been made.
 */
export const flocksIn = (batches: { st: string; batch: string; placements: { house: string }[] }[], house: string) =>
  batches.filter((b) => b.st === "active" && b.placements.some((p) => p.house === house)).map((b) => b.batch);

export function FlockSelect({
  house,
  value,
  onChange,
  className,
  labelClass,
}: {
  house: string;
  value: string;
  onChange: (batch: string) => void;
  className: string;
  labelClass: string;
}) {
  const flocks = flocksIn(useErp().batches, house);
  if (flocks.length < 2) return null;
  return (
    <div>
      <div className={labelClass}>Flock</div>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
        <option value="">Choose…</option>
        {flocks.map((b) => (
          <option key={b}>{b}</option>
        ))}
      </select>
    </div>
  );
}

export function useHouse(picked: string) {
  const { houses } = useErp();
  return houses.some((h) => h.code === picked) ? picked : (houses[0]?.code ?? "");
}

/**
 * Admin removal of a ledger row. Hidden for staff. The server refuses if
 * stock would go negative. (To correct one in place, see EditButton.)
 */
export function DeleteButton({
  kind,
  id,
  what,
  body = "Re-enter it if it was wrong.",
}: {
  kind: EntryKind;
  id: number;
  /** Shown in the confirm: "Delete the 08 Oct water log?" */
  what: string;
  body?: string;
}) {
  const S = useErp();
  if (!S.isAdmin) return null;
  return (
    <button
      onClick={async () => {
        const ok = await confirmDialog({
          title: `Delete ${what}?`,
          body,
          confirmLabel: "Delete",
          danger: true,
        });
        if (ok) void S.deleteEntry(kind, id);
      }}
      disabled={S.saving}
      title="Delete (admin)"
      className="rounded-md px-1.5 text-[12px] font-semibold text-[#c7264b] opacity-60 transition-opacity hover:opacity-100 disabled:opacity-30"
    >
      Delete
    </button>
  );
}

/** Rows per page of a table. */
const PAGE_SIZE = 20;

/**
 * One page of a table's rows, and the pager to hand to `Table`. Every table
 * uses this; the pager stays hidden until there's a second page. Pass the
 * table's search and filters as `resetOn` so changing them starts at page 1.
 */
export function usePaged<T>(rows: T[], resetOn = "") {
  const [at, setAt] = useState({ page: 1, resetOn });
  const last = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  // Deleting rows can leave you past the end.
  const page = at.resetOn === resetOn ? Math.min(at.page, last) : 1;
  const setPage = (n: number) => setAt({ page: n, resetOn });
  const start = (page - 1) * PAGE_SIZE;
  const button =
    "rounded-lg border border-[#d7ddda] bg-white px-3 py-1.5 text-[13px] font-medium text-[#111814] hover:bg-[#f7f8f7] disabled:opacity-40";
  return {
    rows: rows.slice(start, start + PAGE_SIZE),
    pager:
      last > 1 ? (
        <div className="flex items-center justify-end gap-3 border-t border-[#e8ecea] px-4 py-3 text-[13px] text-[#8d9893]">
          <span className="flex items-center gap-2">
            <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className={button}>
              Previous
            </button>
            <span>
              Page {page} of {last}
            </span>
            <button type="button" disabled={page === last} onClick={() => setPage(page + 1)} className={button}>
              Next
            </button>
          </span>
        </div>
      ) : null,
  };
}

/**
 * Ticking rows to delete together (admins only). `ids` is every row in the
 * table, not just this page, so "select all" reaches the rows you can't see.
 */
export function useBulkDelete(
  kind: BulkKind,
  ids: number[],
  one: string,
  many: string,
  body = "Re-enter any that were right. This can't be undone."
) {
  const S = useErp();
  // Mill transfers belong to the mill, whichever page they show on.
  const allowed = S.canDo(kind === "feedSale" ? "feed" : "layers", "admin");
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const picked = ids.filter((i) => ticked.has(i));
  const flip = (list: number[], on: boolean) => {
    const next = new Set(ticked);
    list.forEach((i) => (on ? next.add(i) : next.delete(i)));
    setTicked(next);
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete ${picked.length} ${picked.length === 1 ? one : many}?`,
      body,
      confirmLabel: "Delete",
      danger: true,
    });
    if (ok && (await S.deleteEntries(kind, picked)).ok) setTicked(new Set());
  };
  const box = "size-4 shrink-0 accent-[#055a5b]";
  return {
    tick: (id: number) =>
      allowed ? (
        <input
          type="checkbox"
          aria-label={`Select ${one}`}
          checked={ticked.has(id)}
          onChange={(e) => flip([id], e.target.checked)}
          className={box}
        />
      ) : null,
    tickPage: (page: number[]) =>
      allowed && page.length ? (
        <input
          type="checkbox"
          aria-label="Select this page"
          checked={page.every((i) => ticked.has(i))}
          onChange={(e) => flip(page, e.target.checked)}
          className={box}
        />
      ) : null,
    bar:
      allowed && picked.length ? (
        <div className="mx-4 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-[#fde8ec] px-3 py-2 text-[13px] text-[#a3203f]">
          <span className="font-semibold">{picked.length} selected</span>
          {picked.length < ids.length ? (
            <button type="button" onClick={() => flip(ids, true)} className="font-semibold underline">
              Select all {ids.length}
            </button>
          ) : null}
          <button type="button" onClick={() => setTicked(new Set())} className="font-semibold underline">
            Clear
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            disabled={S.saving}
            className="ml-auto rounded-lg bg-[#c7264b] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
          >
            Delete selected
          </button>
        </div>
      ) : null,
  };
}

/** "Edit" link for admin-only catalog edits. */
export function EditButton({ onClick }: { onClick: () => void }) {
  const S = useErp();
  if (!S.isAdmin) return null;
  return (
    <button
      onClick={onClick}
      disabled={S.saving}
      className="rounded-md px-1.5 text-[12px] font-semibold text-[#055a5b] opacity-70 transition-opacity hover:opacity-100"
    >
      Edit
    </button>
  );
}

/**
 * When a record was entered, shown under its date. Entered the same day:
 * "recorded 14:32" (or another verb: "placed 14:32"). Entered on a later day (back-dated): "entered 25 Oct,
 * 14:32" in amber, so late entries stand out. Without a date (a catalogue
 * row): "added 12 Oct 2026". Hover for the full time.
 */
export function Recorded({ at, date, verb = "recorded" }: { at?: string; date?: string; verb?: string }) {
  if (!at) return null;
  const t = new Date(at);
  const day = farmToday(t);
  const time = t.toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
  const late = date !== undefined && day > date;
  const text =
    date === undefined
      ? `added ${fmtD(day)} ${day.slice(0, 4)}`
      : day === date
        ? `${verb} ${time}`
        : `entered ${fmtD(day)}, ${time}`;
  const full = t.toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });
  return (
    <div
      title={`Recorded ${full}`}
      className={`mt-0.5 whitespace-nowrap text-[11.5px] font-normal ${late ? "text-[#9a6a12]" : "text-[#8d9893]"}`}
    >
      {text}
    </div>
  );
}
