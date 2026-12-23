"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Archive,
  BellRing,
  ChartColumn,
  ChartLine,
  ChevronRight,
  Droplets,
  Egg,
  Factory,
  FlaskConical,
  Gauge,
  HeartPulse,
  Inbox,
  Layers,
  LayoutGrid,
  LogOut,
  NotebookPen,
  Package,
  PackageCheck,
  PawPrint,
  ReceiptText,
  Scale,
  ShoppingBag,
  Sprout,
  Stethoscope,
  Tag,
  Truck,
  type LucideIcon,
  WalletMinimal,
  Warehouse,
  WavesHorizontal,
  Wheat,
} from "lucide-react";

import { areaOf, homeOf, roleLabels, type Area } from "@/lib/access";
import { BrandBadge } from "@/components/Logo";
import { Sticker, type StickerName } from "@/components/erp/Stickers";
import { authClient } from "@/lib/auth-client";
import { useErp } from "@/lib/erp/store";

/**
 * The white sidebar: icon + label per section, divisions as expandable
 * groups, field-green for where you are and for work that's waiting.
 */

type Leaf = { label: string; href: string; sticker?: StickerName };
type Group = { label: string; base: string; sticker: StickerName; items: Leaf[] };

const TOP: Leaf = { label: "Dashboard", href: "/", sticker: "dashboard" };

/** A small line icon for each kind of page inside a division. */
const PAGE_ICON: Record<string, LucideIcon> = {
  Overview: LayoutGrid,
  "Daily entry": NotebookPen,
  Production: Egg,
  Mortality: HeartPulse,
  Manure: Sprout,
  "Flock analysis": ChartLine,
  "Egg inventory": Archive,
  "Egg orders": ShoppingBag,
  "Sales & invoices": ReceiptText,
  Batches: Layers,
  Houses: Warehouse,
  Feed: Wheat,
  Health: Stethoscope,
  Water: Droplets,
  Weighing: Scale,
  Weights: Scale,
  Processing: Factory,
  Sales: Tag,
  Expenses: WalletMinimal,
  Analysis: ChartColumn,
  Dispatch: Truck,
  Animals: PawPrint,
  "Ponds & stockings": WavesHorizontal,
  "Water quality": Droplets,
  Sampling: FlaskConical,
  Ingredients: Wheat,
  Deliveries: Truck,
  "Production runs": Factory,
  Products: Package,
  Capacity: Gauge,
  "Finished & sales": PackageCheck,
  Requests: Inbox,
};

const GROUPS: Group[] = [
  {
    label: "Layers",
    base: "/layers",
    sticker: "egg",
    items: [
      { label: "Overview", href: "/layers" },
      { label: "Daily entry", href: "/layers/daily" },
      { label: "Production", href: "/layers/production" },
      { label: "Mortality", href: "/layers/mortality" },
      { label: "Manure", href: "/layers/manure" },
      { label: "Flock analysis", href: "/layers/flocks" },
      { label: "Egg inventory", href: "/layers/egg-inventory" },
      { label: "Egg orders", href: "/layers/orders" },
      { label: "Sales & invoices", href: "/layers/sales" },
      { label: "Batches", href: "/layers/batches" },
      { label: "Houses", href: "/layers/houses" },
      { label: "Feed", href: "/layers/feed" },
      { label: "Health", href: "/layers/health" },
      { label: "Water", href: "/layers/water" },
    ],
  },
  {
    label: "Broilers",
    base: "/broilers",
    sticker: "chick",
    items: [
      { label: "Overview", href: "/broilers" },
      { label: "Daily entry", href: "/broilers/daily" },
      { label: "Batches", href: "/broilers/batches" },
      { label: "Weighing", href: "/broilers/weighing" },
      { label: "Feed", href: "/broilers/feed" },
      { label: "Health", href: "/broilers/health" },
      { label: "Processing", href: "/broilers/processing" },
      { label: "Sales", href: "/broilers/sales" },
      { label: "Expenses", href: "/broilers/expenses" },
      { label: "Analysis", href: "/broilers/analysis" },
    ],
  },
  {
    label: "Brooding",
    base: "/brooding",
    sticker: "brooding",
    items: [
      { label: "Overview", href: "/brooding" },
      { label: "Daily entry", href: "/brooding/daily" },
      { label: "Batches", href: "/brooding/batches" },
      { label: "Weighing", href: "/brooding/weighing" },
      { label: "Feed", href: "/brooding/feed" },
      { label: "Health", href: "/brooding/health" },
      { label: "Dispatch", href: "/brooding/dispatch" },
      { label: "Sales", href: "/brooding/sales" },
      { label: "Expenses", href: "/brooding/expenses" },
      { label: "Analysis", href: "/brooding/analysis" },
    ],
  },
  {
    label: "Ruminants",
    base: "/ruminants",
    sticker: "cow",
    items: [
      { label: "Overview", href: "/ruminants" },
      { label: "Animals", href: "/ruminants/animals" },
      { label: "Weights", href: "/ruminants/weights" },
      { label: "Health", href: "/ruminants/health" },
      { label: "Feed", href: "/ruminants/feed" },
      { label: "Sales", href: "/ruminants/sales" },
      { label: "Expenses", href: "/ruminants/expenses" },
    ],
  },
  {
    label: "Fish",
    base: "/fish",
    sticker: "fish",
    items: [
      { label: "Overview", href: "/fish" },
      { label: "Daily entry", href: "/fish/daily" },
      { label: "Ponds & stockings", href: "/fish/ponds" },
      { label: "Water quality", href: "/fish/water" },
      { label: "Sampling", href: "/fish/sampling" },
      { label: "Feed", href: "/fish/feed" },
      { label: "Health", href: "/fish/health" },
      { label: "Sales", href: "/fish/sales" },
      { label: "Expenses", href: "/fish/expenses" },
    ],
  },
  {
    label: "Feed mill",
    base: "/feed",
    sticker: "feed",
    items: [
      { label: "Overview", href: "/feed" },
      { label: "Ingredients", href: "/feed/ingredients" },
      { label: "Deliveries", href: "/feed/deliveries" },
      { label: "Production runs", href: "/feed/runs" },
      { label: "Products", href: "/feed/products" },
      { label: "Capacity", href: "/feed/capacity" },
      { label: "Finished & sales", href: "/feed/finished" },
      { label: "Requests", href: "/feed/requests" },
    ],
  },
];

const BOTTOM: Leaf[] = [
  { label: "Inventory", href: "/inventory", sticker: "inventory" },
  { label: "Customers", href: "/customers", sticker: "customers" },
  { label: "Payments", href: "/payments", sticker: "payments" },
  { label: "Finance", href: "/finance", sticker: "finance" },
  { label: "Reports", href: "/reports", sticker: "reports" },
  { label: "Team", href: "/team", sticker: "team" },
];

/** Admin-only links. */
const ADMIN: Leaf[] = [
  { label: "Activity", href: "/activity", sticker: "activity" },
  { label: "Email log", href: "/emails", sticker: "email" },
  { label: "Settings", href: "/settings", sticker: "settings" },
];

/** Every page, for the top bar's search. */
export const ALL_PAGES: { label: string; href: string; section: string }[] = [
  { label: TOP.label, href: TOP.href, section: "Overview" },
  ...GROUPS.flatMap((g) =>
    g.items.map((i) => ({
      label: i.label === "Overview" ? `${g.label} overview` : i.label,
      href: i.href,
      section: g.label,
    }))
  ),
  ...BOTTOM.map((i) => ({ label: i.label, href: i.href, section: "Shared" })),
  ...ADMIN.map((i) => ({ label: i.label, href: i.href, section: "Admin" })),
];

/** Work waiting behind a link: pending orders, receipts to check and feed requests. */
function usePending(href: string) {
  const { orders, reqs, invoices, proofs } = useErp();
  const open = proofs.filter((p) => p.status === "submitted");
  // Paid orders to fulfil, and unpaid ones with a receipt to check.
  if (href === "/layers/orders") {
    const unpaid = new Set(orders.filter((o) => o.status === "pending" && !o.paidAt).map((o) => o.id));
    return (
      orders.filter((o) => o.status === "pending" && o.paidAt).length +
      new Set(open.filter((p) => p.orderId && unpaid.has(p.orderId)).map((p) => p.orderId)).size
    );
  }
  // Unpaid invoices with a receipt to check.
  if (href === "/layers/sales") {
    const unpaid = new Set(invoices.filter((v) => v.status === "pending").map((v) => v.id));
    return new Set(open.filter((p) => p.invoiceId && unpaid.has(p.invoiceId)).map((p) => p.invoiceId)).size;
  }
  if (href === "/feed/requests") return reqs.filter((q) => q.status === "pending").length;
  return 0;
}

/** For a division that asks the mill for feed but doesn't run it. */
const REQUESTS: Leaf = { label: "Feed requests", href: "/feed/requests", sticker: "truck" };

function Count({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="ml-auto min-w-5 rounded-full bg-[#055a5b] px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
      {n}
    </span>
  );
}

const itemCls = (active: boolean) =>
  `relative flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[14px] transition-colors ${
    active ? "bg-[#eaeeec] font-medium text-[#111814]" : "text-[#5e6b66] hover:bg-[#eef1ef] hover:text-[#111814]"
  }`;

/** Kept so the active row still reads at a glance on the grey shell. */
const ActiveBar = () => null;

function LeafLink({ item }: { item: Leaf }) {
  const pathname = usePathname();
  const active = pathname === item.href;
  const pending = usePending(item.href);
  return (
    <Link href={item.href} className={itemCls(active)} aria-current={active ? "page" : undefined}>
      {active ? <ActiveBar /> : null}
      {item.sticker ? <Sticker name={item.sticker} size={22} /> : null}
      {item.label}
      <Count n={pending} />
    </Link>
  );
}

function SubLink({ item }: { item: Leaf }) {
  const pathname = usePathname();
  const active = pathname === item.href;
  const pending = usePending(item.href);
  const Icon = PAGE_ICON[item.label];
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-[6px] text-[13.5px] transition-colors ${
        active ? "bg-[#eaeeec] font-medium text-[#111814]" : "text-[#5e6b66] hover:bg-[#eef1ef] hover:text-[#111814]"
      }`}
    >
      {Icon ? <Icon size={15} strokeWidth={1.8} className={`shrink-0 ${active ? "text-[#055a5b]" : "text-[#8d9893]"}`} /> : null}
      {item.label}
      <Count n={pending} />
    </Link>
  );
}

function DivisionGroup({ group }: { group: Group }) {
  const pathname = usePathname();
  const S = useErp();
  const inside = pathname.startsWith(group.base);
  // Work waiting: paid egg orders for Layers, feed requests for the mill.
  const waiting =
    group.base === "/layers"
      ? S.orders.filter((o) => o.status === "pending" && o.paidAt).length
      : group.base === "/feed"
        ? S.reqs.filter((q) => q.status === "pending").length
        : 0;
  // Open when you're inside it; still user-toggleable either way.
  const [open, setOpen] = useState(inside);
  const expanded = open || inside;
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expanded}
        className={itemCls(inside && !expanded) + " w-full"}
      >
        {inside && !expanded ? <ActiveBar /> : null}
        <Sticker name={group.sticker} size={22} />
        <span className={inside ? "font-medium text-[#111814]" : ""}>{group.label}</span>
        {!expanded ? <Count n={waiting} /> : null}
        <ChevronRight
          size={16}
          className={`text-[#8d9893] transition-transform ${expanded ? "rotate-90" : ""} ${
            !expanded && waiting > 0 ? "" : "ml-auto"
          }`}
        />
      </button>
      {expanded ? (
        <div className="mb-1.5 ml-[21px] mt-0.5 flex flex-col gap-px border-l border-[#e3e8e6] pl-2.5">
          {group.items.map((it) => (
            <SubLink key={it.href} item={it} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-1 mt-5 px-2.5 text-[12px] text-[#8d9893]">{children}</div>;
}

/** Lets the browser pop a notification when a new egg order arrives. */
function AlertsToggle() {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported" | null>(null);
  useEffect(() => {
    setPerm("Notification" in window ? Notification.permission : "unsupported");
  }, []);
  if (perm !== "default") return null;
  return (
    <button
      onClick={() => void Notification.requestPermission().then(setPerm)}
      className="mb-2 flex w-full items-center gap-2.5 rounded-[10px] border border-[#e8ecea] bg-white px-3 py-2.5 text-left text-[13px] font-medium text-[#5e6b66] hover:text-[#111814]"
    >
      <BellRing size={17} className="shrink-0 text-[#055a5b]" />
      Alert me about new orders
    </button>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { can, grants, farmWide } = useErp();
  const show = (href: string) => can(areaOf(href) as Area);
  // A group shows only the pages their roles reach (a salesperson sees Layers' orders and sales).
  const groups = GROUPS.map((g) => ({
    ...g,
    // Those who don't run the mill reach its requests by the "Feed requests" link below.
    items: g.items.filter((it) => show(it.href) && !(it.href === "/feed/requests" && !can("feed"))),
  })).filter(
    (g) => g.items.length > 0
  );
  const bottom = BOTTOM.filter((it) => show(it.href));
  const only = Object.keys(grants.divisions);
  const badge = farmWide || only.length !== 1 ? "farm" : only[0];
  const caption = farmWide ? "Farm ERP" : (roleLabels(grants)[0] ?? "Farm ERP");
  const pathname = usePathname();
  const router = useRouter();
  // A tap on a link closes the phone menu.
  useEffect(() => onClose(), [pathname, onClose]);

  const signOut = async () => {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <>
      {open ? (
        <button
          aria-label="Close menu"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-[#111814]/30 lg:hidden"
        />
      ) : null}
      <nav
        className={`fixed inset-y-0 left-0 z-50 flex w-[256px] shrink-0 flex-col overflow-y-auto bg-[#f7f8f7] px-3.5 pb-4 transition-transform lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Link href={homeOf(grants)} className="flex h-[64px] shrink-0 items-center gap-3 px-2.5 pt-3">
          {/* A one-division member gets their division's badge; the primary mark otherwise. */}
          {badge === "layers" ? (
            <BrandBadge tone="poultry" division="POULTRY" height={34} />
          ) : badge === "feed" ? (
            <BrandBadge tone="feedmill" division="FEEDMILL" height={34} />
          ) : (
            <BrandBadge height={34} />
          )}
          <span className="text-[13px] leading-tight text-[#8d9893]">{caption}</span>
        </Link>

        <div className="mt-4 flex flex-col gap-0.5">
          {farmWide ? <LeafLink item={TOP} /> : null}
          {groups.length ? <SectionLabel>Divisions</SectionLabel> : null}
          {groups.map((g) => (
            <DivisionGroup key={g.base} group={g} />
          ))}
          {/* Divisions that ask the mill for feed but don't run it. */}
          {can("requests") && !can("feed") ? <LeafLink item={REQUESTS} /> : null}
          {bottom.length ? <SectionLabel>Across the farm</SectionLabel> : null}
          {bottom.map((it) => (
            <LeafLink key={it.href} item={it} />
          ))}
          {ADMIN.filter((it) => show(it.href)).map((it) => (
            <LeafLink key={it.href} item={it} />
          ))}
        </div>

        <div className="mt-auto pt-6">
          {can("layers") ? <AlertsToggle /> : null}
          <button onClick={() => void signOut()} className={itemCls(false) + " w-full"}>
            <LogOut size={18} strokeWidth={1.8} className="shrink-0 text-[#8d9893]" />
            Sign out
          </button>
        </div>
      </nav>
    </>
  );
}
