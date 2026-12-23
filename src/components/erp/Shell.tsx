"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { areaOf, homeOf } from "@/lib/access";
import { useErp } from "@/lib/erp/store";
import { Sidebar } from "@/components/erp/Sidebar";
import { TopBar } from "@/components/erp/TopBar";

/** Sidebar + top bar + page, sharing the phone menu's open state. */
export function Shell({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const close = useCallback(() => setMenu(false), []);
  const S = useErp();
  const pathname = usePathname();
  const router = useRouter();
  const area = areaOf(pathname);
  // Anyone who isn't farm-wide starts on their own home, not the farm dashboard.
  const home = homeOf(S.grants);
  const toHome = area === "dashboard" && !S.farmWide;
  useEffect(() => {
    if (toHome) router.replace(home);
  }, [toHome, home, router]);
  const allowed = toHome || S.can(area);
  // Each division's pages carry its brand colour and pattern.
  const division =
    area === "layers" || area === "eggsales"
      ? { color: "#d62f2f", pattern: "pattern-poultry" }
      : area === "feed" || area === "feedsales"
        ? { color: "#3b465c", pattern: "pattern-feedmill" }
        : null;
  return (
    // A grey shell with the sidebar on it, and the page on a white panel beside it.
    <div
      className="flex h-screen overflow-hidden bg-[#f7f8f7]"
      style={{ ["--division" as string]: division?.color ?? "#055a5b" }}
    >
      <Sidebar open={menu} onClose={close} />
      <div className="flex min-w-0 flex-1 flex-col lg:py-3 lg:pr-3">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-white lg:rounded-2xl lg:border lg:border-[#e8ecea]">
        <TopBar onMenu={() => setMenu(true)} />
        <main className="mx-auto w-full max-w-[1280px] px-4 pb-14 pt-6 md:px-8 md:pt-7">
          {allowed && !toHome && S.readOnly ? (
            <div className="mb-5 rounded-xl border border-[#f0dfb8] bg-[#fdf8ec] px-4 py-2.5 text-[13.5px] text-[#7a5410]">
              <span className="font-semibold">View only.</span> You can look at this page, but you can&apos;t make entries or
              changes here.
            </div>
          ) : null}
          {allowed ? (
            toHome ? null : children
          ) : (
            <div className="mx-auto mt-16 max-w-md rounded-2xl border border-[#e8ecea] bg-white p-8 text-center">
              <div className="font-display text-[20px] font-bold text-[#111814]">Not part of your work</div>
              <p className="mt-2 text-[14px] text-[#5e6b66]">
                Your roles don&apos;t include this part of the farm. Ask the owner or an admin if you need it.
              </p>
              <Link
                href={home}
                className="mt-5 inline-block rounded-[10px] bg-[#055a5b] px-4 py-2.5 text-[14px] font-semibold text-white"
              >
                Go to your home page
              </Link>
            </div>
          )}
        </main>
        </div>
      </div>
    </div>
  );
}
