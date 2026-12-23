import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy — Argandu Farms" };

/** What the website and the staff app keep about people, in plain words. Linked from the app stores. */
export default function PrivacyPage() {
  const contact = process.env.CONTACT_EMAIL?.trim();
  return (
    <main className="mx-auto w-full max-w-[720px] px-5 py-12 text-[15px] leading-[1.65] text-[#24403f]">
      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#055a5b]">Argandu Farms</p>
      <h1 className="mt-1 text-[30px] font-semibold leading-tight text-[#0d1d1d]">Privacy</h1>
      <p className="mt-1 text-[13px] text-[#738080]">Covers the farm website, the buyer portal and the Argandu Farms staff app. Last updated 23 December 2026.</p>

      <h2 className="mt-8 text-[18px] font-semibold text-[#0d1d1d]">Who uses it</h2>
      <p className="mt-2">
        The staff app and the farm system are for Argandu Farms staff, with accounts the farm creates. The buyer portal is for the
        farm&apos;s customers. Neither is meant for children.
      </p>

      <h2 className="mt-8 text-[18px] font-semibold text-[#0d1d1d]">What we keep</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li>Your name, email address and phone number, and your password (stored scrambled, never readable).</li>
        <li>The farm records you enter — production, feed, sales, payments — with who entered them and when.</li>
        <li>Photos of payment receipts, when you take or attach one.</li>
        <li>For buyers: orders, invoices, payments and delivery details.</li>
      </ul>
      <p className="mt-3">
        The staff app uses the camera and photos only to attach a receipt, and only when you choose to. It keeps entries made
        without signal on the phone until they&apos;re sent, and keeps you signed in with a token held in the phone&apos;s secure
        storage. It does not track your location, show adverts, or use analytics or advertising trackers.
      </p>

      <h2 className="mt-8 text-[18px] font-semibold text-[#0d1d1d]">How it&apos;s used</h2>
      <p className="mt-2">
        Only to run the farm: record its work, sell its produce, send invoices and receipts by email, and keep its accounts. We
        don&apos;t sell or rent anyone&apos;s information.
      </p>

      <h2 className="mt-8 text-[18px] font-semibold text-[#0d1d1d]">Where it&apos;s kept</h2>
      <p className="mt-2">
        On servers run for the farm by Railway (the database) and Cloudflare (receipt photos), sent over encrypted connections.
        Emails go out through the farm&apos;s email service. Payments by card are handled by Paystack; the farm never sees card numbers.
      </p>

      <h2 className="mt-8 text-[18px] font-semibold text-[#0d1d1d]">How long, and your choices</h2>
      <p className="mt-2">
        Farm records are kept as long as the farm needs them for its accounts. You can ask to see the information held about you,
        to correct it, or to have your account closed and your personal details removed; records the farm must keep for its
        accounts stay, without your name where possible.
      </p>

      <h2 className="mt-8 text-[18px] font-semibold text-[#0d1d1d]">Contact</h2>
      <p className="mt-2">
        {contact ? (
          <>
            Write to{" "}
            <a href={`mailto:${contact}`} className="font-semibold text-[#055a5b] underline">
              {contact}
            </a>{" "}
            or speak to the farm office.
          </>
        ) : (
          "Speak to the farm office."
        )}
      </p>
    </main>
  );
}
