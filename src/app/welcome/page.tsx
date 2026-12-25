import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { BrandBadge } from "@/components/Logo";

export const metadata: Metadata = {
  title: "Argandu Farms",
  description: "Fresh eggs by the crate from our farm in Bauchi State, for Abuja, Jos and Bauchi.",
};

/**
 * The public landing page. Signed-out visitors see it at "/" (see
 * src/proxy.ts). Eggs are the only thing on sale; the rest of the farm is
 * shown, not sold. Copy and layout follow docs/landing.
 */

const WHATSAPP = "https://wa.me/2348142396062";

const FARM = [
  { src: "/landing/laying-house.jpg", name: "Laying hens", alt: "Hens in a laying house" },
  { src: "/landing/cow-road.jpg", name: "Cattle and goats", alt: "A white long-horned cow on the farm road" },
  { src: "/landing/maize.jpg", name: "Maize and greenhouses", alt: "A maize field below rocky hills", standIn: true },
  { src: "/landing/silo.jpg", name: "Feed mill", alt: "The feed mill silo" },
];

const STEPS = [
  ["Message us", "We open a buyer account for you with a set number of crates each week."],
  ["Order and pay", "Order online and pay by card, transfer or USSD."],
  ["Collect or get delivery", "Pick up in Asokoro, Abuja, or ask us to deliver."],
];

const heading = "font-['Ojuju'] font-extrabold text-[#055A5B]";

export default function Landing() {
  return (
    <main className="min-h-screen bg-[#FFFBEA] px-5 font-['Jost'] text-[#0D1D1D] sm:px-14">
      <nav className="flex items-center justify-between py-5">
        <Link href="/" aria-label="Argandu Farms">
          <BrandBadge height={44} />
        </Link>
        <div className="flex gap-6 text-[16px] sm:gap-7">
          <Link href="/portal" className="hover:text-[#055A5B]">Buyer sign in</Link>
          <Link href="/login" className="hover:text-[#055A5B]">Staff sign in</Link>
        </div>
      </nav>

      <section className="flex flex-col gap-6 pb-10 pt-6 lg:flex-row lg:items-end lg:justify-between lg:gap-16 lg:pt-9">
        <h1 className={`text-[44px] leading-[1.02] sm:text-[60px] lg:text-[76px] lg:leading-[0.98] ${heading}`}>
          Fresh eggs from our farm in Bauchi State
        </h1>
        <div className="flex shrink-0 flex-col gap-5 lg:w-[400px]">
          <p className="text-[19px] leading-[1.5]">
            We sell eggs by the crate to shops, kitchens and families in Abuja, Jos and Bauchi.
          </p>
          <a
            href={WHATSAPP}
            target="_blank"
            rel="noreferrer"
            className="flex h-[52px] items-center self-start bg-[#055A5B] px-6 text-[17px] font-semibold text-[#FFFBEA] hover:bg-[#044A4B]"
          >
            Message us on WhatsApp
          </a>
        </div>
      </section>

      <div className="relative h-[300px] overflow-hidden sm:h-[480px] lg:h-[640px]">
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
      </div>

      <section className="pt-20 lg:pt-28">
        <Row title="The farm">
          <p className="text-[19px] leading-[1.55]">
            Argandu Farms is a farm and ranch. Eggs are what we sell today. We also keep cattle and goats, grow maize
            in fields and greenhouses, and make our own feed.
          </p>
        </Row>
        <div className="grid grid-cols-2 gap-4 pt-7 lg:grid-cols-4">
          {FARM.map((f) => (
            <figure key={f.name} className="flex flex-col gap-2.5">
              <div className="relative h-[160px] overflow-hidden sm:h-[220px]">
                <Image src={f.src} alt={f.alt} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
                {f.standIn ? (
                  <span
                    title="Made with AI until we have a real photo"
                    className="absolute right-2 top-2 bg-[#0D1D1D]/75 px-2 py-0.5 text-[12px] text-[#FFFBEA]"
                  >
                    Stand-in image
                  </span>
                ) : null}
              </div>
              <figcaption className="text-[17px] font-medium">{f.name}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="pt-20 lg:pt-28">
        <Row title="How to buy">
          <ol className="grid gap-6 sm:grid-cols-3 sm:gap-10">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex flex-col gap-1.5">
                <span className="text-[18px] font-semibold">
                  {i + 1}. {title}
                </span>
                <span className="text-[16px] leading-6 text-[#3A4A47]">{body}</span>
              </li>
            ))}
          </ol>
        </Row>
      </section>

      <section className="pb-20 pt-20 lg:pb-24 lg:pt-28">
        <Row title="Contact">
          <dl className="grid gap-6 text-[17px] leading-[26px] sm:grid-cols-3 sm:gap-10">
            <div>
              <dt className="text-[#6B7774]">WhatsApp</dt>
              <dd>
                <a href={WHATSAPP} target="_blank" rel="noreferrer" className="hover:text-[#055A5B]">
                  0814 239 6062
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-[#6B7774]">Email</dt>
              <dd>
                <a href="mailto:argandupoultry@gmail.com" className="hover:text-[#055A5B]">
                  argandupoultry@gmail.com
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-[#6B7774]">Opening hours</dt>
              <dd>Monday to Saturday, 9am to 6pm</dd>
              <dd>Sunday, 11am to 4pm</dd>
            </div>
          </dl>
        </Row>
      </section>

      <footer className="flex justify-between border-t border-[#E9E2C6] py-6 text-[15px] text-[#6B7774]">
        <span>© 2026 Argandu Farms</span>
        <Link href="/privacy" className="hover:text-[#0D1D1D]">Privacy</Link>
      </footer>
    </main>
  );
}

/** A section: its title on the left, its content beside it. */
function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:gap-16">
      <h2 className={`shrink-0 text-[36px] leading-[1.05] lg:w-[420px] lg:text-[44px] ${heading}`}>{title}</h2>
      <div className="flex-1">{children}</div>
    </div>
  );
}
