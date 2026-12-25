import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { BrandBadge } from "@/components/Logo";

export const metadata: Metadata = {
  title: "Argandu Farms — Old ways, new abundance",
  description:
    "A working farm and ranch in Bauchi State: laying houses, cattle and goats, maize and greenhouses, and our own feed mill. Fresh eggs by the crate for Abuja, Jos and Bauchi.",
};

/**
 * The public landing page (Argandu Field design system, docs/landing).
 * Signed-out visitors see it at "/" (see src/proxy.ts); staff go on to the
 * dashboard. Eggs are the only thing on sale, so every other part of the
 * farm is shown, not sold.
 */

const WHATSAPP =
  "https://wa.me/2348142396062?text=" +
  encodeURIComponent("Hello Argandu, I'd like to become an egg buyer.");

const display = "font-['Ojuju'] font-extrabold uppercase";
const label = "font-['Acme'] uppercase tracking-[0.1em]";

type Division = {
  name: string;
  note: string;
  colour: string;
  photos: { src: string; alt: string; standIn?: boolean }[];
  onSale?: boolean;
};

const DIVISIONS: Division[] = [
  {
    name: "Poultry",
    note: "Laying houses and brooders.",
    colour: "#D62F2F",
    photos: [{ src: "/landing/laying-house.jpg", alt: "Hens in the cages of a laying house" }],
    onSale: true,
  },
  {
    name: "Livestock",
    note: "Cattle and goats on open range.",
    colour: "#9C2525",
    photos: [
      { src: "/landing/cow-road.jpg", alt: "A white long-horned cow on the farm road" },
      { src: "/landing/goat.jpg", alt: "A goat on the rocks above the farm" },
    ],
  },
  {
    name: "Crops",
    note: "Maize fields and greenhouses.",
    colour: "#2FA38F",
    photos: [
      { src: "/landing/maize.jpg", alt: "A maize field below rocky hills", standIn: true },
      { src: "/landing/greenhouses.jpg", alt: "A row of greenhouses", standIn: true },
    ],
  },
  {
    name: "Feed mill",
    note: "Our own feed, milled on the farm.",
    colour: "#8C9AB8",
    photos: [{ src: "/landing/silo.jpg", alt: "The feed mill silo beside the laying houses" }],
  },
  {
    name: "Fishery",
    note: "Catfish and tilapia ponds.",
    colour: "#5B74E0",
    photos: [{ src: "/landing/fish-ponds.jpg", alt: "Rows of fish ponds", standIn: true }],
  },
  {
    name: "Manure",
    note: "Back to the soil.",
    colour: "#FCAE18",
    photos: [],
  },
];

const STEPS = [
  ["Message us for a buyer account", "We set you up with a weekly allowance of crates."],
  ["Order and pay online", "Card, transfer or USSD. Your price is fixed the moment you order."],
  ["Pick up or get it delivered", "Pickup in Asokoro, Abuja. Delivery across Abuja, Jos and Bauchi."],
];

const VISIT = [
  ["The farm", "Bauchi State, Nigeria"],
  ["Egg pickup", "Asokoro, Abuja"],
  ["Delivery", "Abuja, Jos and Bauchi"],
  ["Open", "Mon–Sat 9am–6pm · Sun 11am–4pm"],
  ["Write to us", "argandupoultry@gmail.com"],
];

export default function Landing() {
  return (
    <main className="bg-[#FFFBEA] font-['Jost'] text-[#0D1D1D]">
      <Hero />
      <Story />
      <Raise />
      <Eggs />
      <Visit />
    </main>
  );
}

function SectionLabel({ children, tone = "sun" }: { children: React.ReactNode; tone?: "sun" | "teal" }) {
  const c = tone === "sun" ? "text-[#FEEA0D]" : "text-[#055A5B]";
  const bar = tone === "sun" ? "bg-[#FEEA0D]" : "bg-[#055A5B]";
  return (
    <div className={`flex items-center gap-3 text-[14px] leading-5 sm:text-[16px] ${label} ${c}`}>
      <span className={`h-[3px] w-8 ${bar}`} />
      {children}
    </div>
  );
}

function Caption({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`absolute flex items-center gap-3 text-[14px] leading-5 text-[#FFFBEA] drop-shadow ${className}`}>
      <span className="h-[3px] w-7 bg-[#FEEA0D]" />
      {children}
    </div>
  );
}

/** A small tag on AI-made images that stand in until real photos arrive. */
function StandIn() {
  return (
    <span className={`absolute right-2 top-2 bg-[#0D1D1D]/75 px-2 py-0.5 text-[11px] leading-4 text-[#FFFBEA] ${label}`}>
      Stand-in image
    </span>
  );
}

function CrateLabel({
  title,
  cells,
  foot,
  className = "",
}: {
  title: string;
  cells: [string, string][];
  foot: string;
  className?: string;
}) {
  return (
    <div className={`border-2 border-[#0D1D1D] bg-[#FFFBEA] text-[#0D1D1D] ${className}`}>
      <div className={`bg-[#0D1D1D] px-3.5 py-2.5 text-center text-[14px] leading-[18px] text-[#FFFBEA] ${label}`}>
        {title}
      </div>
      <div className="flex">
        {cells.map(([k, v], i) => (
          <div key={k} className={`flex-1 px-3.5 py-2.5 ${i < cells.length - 1 ? "border-r border-[#0D1D1D]" : ""}`}>
            <div className="font-['Acme'] text-[11px] leading-[13px] text-[#6B7774]">{k}</div>
            <div className={`whitespace-nowrap text-[22px] leading-7 sm:text-[24px] ${display}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className={`border-t border-dashed border-[#0D1D1D] px-3.5 py-1.5 text-[12px] leading-[15px] ${label}`}>
        {foot}
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="bg-[#033B3C] text-[#FFFBEA]">
      <nav className="flex items-center justify-between px-5 py-5 sm:px-14 sm:py-6">
        <Link href="/" aria-label="Argandu Farms">
          <BrandBadge tone="sun" height={46} />
        </Link>
        <div className={`hidden items-center gap-9 text-[16px] leading-5 lg:flex ${label}`}>
          <a href="#story">Our story</a>
          <a href="#raise">What we raise</a>
          <a href="#eggs">Buy eggs</a>
          <a href="#visit">Visit</a>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/login" className="hidden text-[15px] text-[#FFFBEA]/75 hover:text-[#FFFBEA] sm:block">
            Staff sign in
          </Link>
          <Link
            href="/portal"
            className="flex h-11 items-center border-2 border-[#FFFBEA] px-4 font-['Acme'] text-[16px] hover:bg-[#FFFBEA] hover:text-[#033B3C]"
          >
            Buyer sign in
          </Link>
        </div>
      </nav>

      <div className="px-5 pt-10 sm:px-14 sm:pt-14">
        <SectionLabel>A legacy rooted in Bauchi</SectionLabel>
        <h1 className={`pt-5 text-[60px] leading-[0.9] sm:text-[104px] lg:text-[156px] lg:leading-[0.885] ${display}`}>
          Old ways,
          <br />
          <span className="text-[#FEEA0D]">new abundance.</span>
        </h1>
        <div className="flex flex-col gap-8 pb-12 pt-9 lg:flex-row lg:items-end lg:justify-between">
          <p className="max-w-[560px] text-[19px] leading-[1.5] text-[#FFFBEA]/85 sm:text-[22px]">
            A working farm and ranch in Bauchi State: laying houses, cattle and goats on open land, maize and
            greenhouses, and our own feed mill.
          </p>
          <div className="flex flex-wrap gap-3.5">
            <a
              href="#eggs"
              className="flex h-14 items-center gap-2.5 bg-[#FEEA0D] px-7 font-['Acme'] text-[19px] text-[#033B3C] hover:bg-[#fff36b]"
            >
              Buy fresh eggs <Arrow />
            </a>
            <a
              href="#raise"
              className="flex h-14 items-center border-2 border-[#FFFBEA]/70 px-6 font-['Acme'] text-[19px] hover:border-[#FFFBEA]"
            >
              Walk the farm
            </a>
          </div>
        </div>
      </div>

      <div className="relative h-[380px] overflow-hidden sm:h-[560px] lg:h-[680px]">
        <video
          className="absolute inset-0 h-full w-full object-cover motion-reduce:hidden"
          src="/landing/hero.mp4"
          poster="/landing/hero.jpg"
          autoPlay
          muted
          loop
          playsInline
          aria-hidden
        />
        <Image
          src="/landing/hero.jpg"
          alt="The farm from the air: laying houses below a rocky hill"
          fill
          priority
          sizes="100vw"
          className="hidden object-cover motion-reduce:block"
        />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#033B3C]/80 to-transparent" />
        <Caption className="bottom-6 left-5 sm:bottom-9 sm:left-14">Our laying houses below the hills, Bauchi State</Caption>
        <CrateLabel
          title="Argandu Farms · Crate"
          cells={[
            ["EGGS", "30"],
            ["FROM", "Bauchi"],
            ["PACKED", "Today"],
          ]}
          foot="Laid on our farm · 100% halal"
          className="absolute right-5 top-0 hidden w-[400px] border-t-0 sm:block sm:right-14"
        />
      </div>
    </section>
  );
}

function Story() {
  const cycle = [
    "The fields grow the maize.",
    "The mill turns it into feed.",
    "The birds lay the eggs.",
    "The manure goes back to the soil.",
  ];
  return (
    <section id="story" className="px-5 py-20 sm:px-14 lg:py-36">
      <SectionLabel tone="teal">Our story</SectionLabel>
      <h2 className={`max-w-[1100px] pt-8 text-[44px] leading-[0.95] text-[#055A5B] sm:text-[72px] lg:text-[96px] lg:leading-[0.92] ${display}`}>
        Honoring a royal <span className="text-[#0D1D1D]">agricultural legacy.</span>
      </h2>
      <div className="flex flex-col gap-10 pt-12 lg:flex-row lg:gap-6 lg:pt-14">
        <div className="relative aspect-[4/5] w-full shrink-0 overflow-hidden lg:h-[620px] lg:w-[520px] lg:aspect-auto">
          <Image src="/landing/cow-road.jpg" alt="A white long-horned cow on the farm road" fill sizes="(min-width: 1024px) 520px, 100vw" className="object-cover" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/50 to-transparent" />
          <Caption className="bottom-6 left-6">On the farm road</Caption>
        </div>
        <div className="flex flex-1 flex-col gap-10 lg:pl-24 lg:pt-28">
          <p className="text-[20px] leading-[1.5] sm:text-[24px]">
            Inspiring a new kind of agriculture, one that honors the intelligence of old ways while quietly shaping a
            future where tradition and innovation grow side by side.
          </p>
          <div>
            <div className={`pb-3 text-[14px] leading-[18px] text-[#6B7774] ${label}`}>One farm feeding itself</div>
            {cycle.map((line, i) => (
              <div
                key={line}
                className="flex items-baseline gap-6 border-t border-[#D9D1B0] py-4 last:border-b"
              >
                <span className={`w-10 text-[24px] text-[#055A5B] ${display}`}>{String(i + 1).padStart(2, "0")}</span>
                <span className="text-[18px] leading-[26px] sm:text-[19px]">{line}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Raise() {
  return (
    <section id="raise" className="bg-[#055A5B] px-5 py-20 text-[#FFFBEA] sm:px-14 lg:py-36">
      <div className="flex flex-col gap-6 pb-12 lg:flex-row lg:items-end lg:justify-between lg:pb-14">
        <div className="flex flex-col gap-6">
          <SectionLabel>What we raise</SectionLabel>
          <h2 className={`text-[48px] leading-[0.95] sm:text-[72px] lg:text-[96px] lg:leading-[0.92] ${display}`}>
            One farm,
            <br />
            many hands.
          </h2>
        </div>
        <p className="max-w-[400px] text-[18px] leading-[1.55] text-[#FFFBEA]/80 sm:text-[19px]">
          Six parts, one land. Each has its own team and its own colour. Right now, our eggs are what we sell.
        </p>
      </div>
      <div>
        {DIVISIONS.map((d, i) => (
          <div
            key={d.name}
            className="grid grid-cols-[40px_1fr] items-center gap-x-4 gap-y-4 border-t border-[#FFFBEA]/25 py-6 last:border-b sm:py-7 lg:grid-cols-[56px_14px_380px_1fr_auto] lg:gap-x-8"
          >
            <span className={`text-[26px] text-[#FFFBEA]/50 lg:text-[32px] ${display}`}>{String(i + 1).padStart(2, "0")}</span>
            <span className="hidden h-3.5 w-3.5 lg:block" style={{ backgroundColor: d.colour }} />
            <span className={`flex items-center gap-3 text-[40px] leading-none sm:text-[56px] lg:text-[64px] ${display}`}>
              <span className="h-3 w-3 shrink-0 lg:hidden" style={{ backgroundColor: d.colour }} />
              {d.name}
            </span>
            <div className="col-start-2 flex flex-col gap-2.5 lg:col-start-auto">
              <span className="text-[18px] leading-[27px] text-[#FFFBEA]/85 sm:text-[19px]">{d.note}</span>
              {d.onSale ? (
                <a
                  href="#eggs"
                  className={`self-start bg-[#FEEA0D] px-3 py-1 text-[14px] leading-[18px] text-[#033B3C] ${label}`}
                >
                  Eggs on sale now →
                </a>
              ) : null}
            </div>
            <div className="col-span-2 flex gap-3 lg:col-span-1 lg:w-[316px] lg:justify-end">
              {d.photos.map((p) => (
                <div
                  key={p.src}
                  className={`relative h-[150px] overflow-hidden lg:h-[170px] ${d.photos.length > 1 ? "flex-1 lg:w-[152px] lg:flex-none" : "flex-1 lg:w-[316px] lg:flex-none"}`}
                >
                  <Image src={p.src} alt={p.alt} fill sizes="(min-width: 1024px) 316px, 100vw" className="object-cover" />
                  {p.standIn ? <StandIn /> : null}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Eggs() {
  return (
    <section id="eggs" className="relative flex flex-col lg:min-h-[980px] lg:flex-row">
      <div className="flex flex-1 flex-col gap-9 bg-[#D62F2F] px-5 py-20 text-[#FFFBEA] sm:px-14 lg:py-32 lg:pr-[72px]">
        <SectionLabel>Buy from us</SectionLabel>
        <h2 className={`text-[48px] leading-[0.92] sm:text-[72px] lg:text-[88px] ${display}`}>
          Fresh eggs, ordered <span className="text-[#FEEA0D]">your way.</span>
        </h2>
        <p className="text-[19px] leading-[1.5] text-[#FFFBEA]/90 sm:text-[21px]">
          For shops, kitchens and families who buy by the crate. Once you have a buyer account, you order, pay and
          follow every crate online.
        </p>
        <ol>
          {STEPS.map(([title, body], i) => (
            <li key={title} className="flex gap-6 border-t border-[#FFFBEA]/35 py-5 last:border-b">
              <span className={`w-11 text-[30px] leading-[30px] text-[#FEEA0D] ${display}`}>{String(i + 1).padStart(2, "0")}</span>
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-[20px] font-semibold leading-[26px]">{title}</span>
                <span className="text-[16px] leading-6 text-[#FFFBEA]/80">{body}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3.5">
          <a
            href={WHATSAPP}
            target="_blank"
            rel="noreferrer"
            className="flex h-14 items-center gap-2.5 bg-[#FEEA0D] px-7 font-['Acme'] text-[19px] text-[#033B3C] hover:bg-[#fff36b]"
          >
            <ChatIcon /> Become a buyer
          </a>
          <Link
            href="/portal"
            className="flex h-14 items-center border-2 border-[#FFFBEA] px-6 font-['Acme'] text-[19px] hover:bg-[#FFFBEA] hover:text-[#D62F2F]"
          >
            I already buy from you
          </Link>
        </div>
      </div>
      <div className="relative h-[460px] overflow-hidden lg:h-auto lg:flex-1">
        <Image src="/landing/egg-crates.jpg" alt="Brown eggs in crates of thirty" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
        <StandIn />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/50 to-transparent" />
        <Caption className="bottom-9 right-10">Thirty to a crate</Caption>
      </div>
      <CrateLabel
        title="Argandu Poultry · Crate"
        cells={[
          ["EGGS", "30"],
          ["HALAL", "100%"],
          ["CITIES", "3"],
        ]}
        foot="Abuja · Jos · Bauchi"
        className="absolute left-[calc(50%-80px)] top-[-34px] z-10 hidden w-[400px] -rotate-3 lg:block"
      />
    </section>
  );
}

function Visit() {
  return (
    <section id="visit" className="overflow-hidden bg-[#033B3C] text-[#FFFBEA]">
      <div className="flex flex-col gap-12 px-5 py-20 sm:px-14 lg:flex-row lg:gap-24 lg:pb-28 lg:pt-36">
        <div className="flex flex-[1.3] flex-col gap-7">
          <SectionLabel>Visit us</SectionLabel>
          <h2 className={`text-[44px] leading-[0.92] sm:text-[72px] lg:text-[88px] ${display}`}>
            Come and see where your eggs <span className="text-[#FEEA0D]">come from.</span>
          </h2>
          <div className="pt-3">
            <a
              href={WHATSAPP}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-14 items-center gap-2.5 bg-[#FEEA0D] px-7 font-['Acme'] text-[19px] text-[#033B3C] hover:bg-[#fff36b]"
            >
              <ChatIcon /> WhatsApp 0814 239 6062
            </a>
          </div>
        </div>
        <dl className="flex-1 lg:pt-12">
          {VISIT.map(([k, v]) => (
            <div key={k} className="flex gap-6 border-t border-[#FFFBEA]/20 py-5 last:border-b">
              <dt className={`w-[130px] shrink-0 text-[14px] leading-6 text-[#FEEA0D] ${label}`}>{k}</dt>
              <dd className="text-[18px] leading-[26px] sm:text-[19px]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <footer className="px-5 pb-6 sm:px-14 sm:pb-10">
        <div className="flex flex-col gap-3 border-t border-[#FFFBEA]/20 py-6 text-[15px] text-[#FFFBEA]/70 sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Argandu Farms · @argandu.poultry</span>
          <span className="flex gap-7">
            <Link href="/portal" className="hover:text-[#FFFBEA]">Buyer sign in</Link>
            <Link href="/login" className="hover:text-[#FFFBEA]">Staff sign in</Link>
            <Link href="/privacy" className="hover:text-[#FFFBEA]">Privacy</Link>
          </span>
        </div>
        <div
          aria-hidden
          className="select-none whitespace-nowrap text-center font-['Ojuju'] font-extrabold leading-[0.8] text-[#055A5B] text-[19vw]"
        >
          ARGANDU
        </div>
      </footer>
    </section>
  );
}

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z" />
    </svg>
  );
}
