"use client";

import { useState, useTransition } from "react";

import { acceptInviteAction } from "@/app/invite/actions";
import type { Role } from "@/lib/roles";
import { AuthFrame } from "@/components/AuthFrame";
import { Logo } from "@/components/Logo";

/** Where an invite link lands: choose a password, and you're in. */
export function AcceptInvite({
  token,
  email,
  name,
  role,
}: {
  token: string;
  email: string;
  name: string;
  role: Role;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, startBusy] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setError("");
    startBusy(async () => {
      // On success the action redirects, so a result means it failed.
      const r = await acceptInviteAction({ token, password, confirm });
      if (r && !r.ok) setError(r.error);
    });
  };

  const field =
    "mt-1.5 w-full rounded-lg border border-[#d7ddda] bg-white px-3 py-2.5 text-[14px] text-[#111814] outline-none focus:border-[#055a5b]";

  return (
    <AuthFrame>
      <form
        onSubmit={submit}
        className="w-full max-w-[400px] rounded-2xl border border-[#e8ecea] bg-white p-8 shadow-[0_24px_60px_-28px_rgba(5,70,71,0.35)]"
      >
        <Logo />
        <h1 className="font-display mt-7 text-[24px] font-bold text-[#111814]">Set up your account</h1>
        <p className="mt-2 text-[13.5px] text-[#5e6b66]">
          {role !== "customer"
            ? `Welcome, ${name}. Choose a password for your ${role === "admin" ? "admin" : "staff"} account.`
            : `Choose a password to order for ${name} on the buyer portal.`}
        </p>

        <label className="mt-6 block text-[12.5px] font-semibold text-[#5e6b66]">
          Email (your sign-in name)
          <input value={email} readOnly className={`${field} bg-[#f3f5f4] text-[#5e6b66]`} />
        </label>
        <label className="mt-4 block text-[12.5px] font-semibold text-[#5e6b66]">
          Password (8+ characters)
          <input
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>
        <label className="mt-4 block text-[12.5px] font-semibold text-[#5e6b66]">
          Confirm password
          <input
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={field}
          />
        </label>

        {error ? <p className="mt-3 text-[13px] text-[#c7264b]">{error}</p> : null}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-lg bg-[#055a5b] px-4 py-2.5 text-[13.5px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Setting up…" : "Create my account"}
        </button>
      </form>
    </AuthFrame>
  );
}
