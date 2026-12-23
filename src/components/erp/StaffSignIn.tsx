"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";
import { AuthFrame } from "@/components/AuthFrame";
import { Logo } from "@/components/Logo";

/** Staff sign-in, in the ERP's own dress. Accounts are issued, not signed up. */
export function StaffSignIn({ notice }: { notice?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await authClient.signIn.email({
      email: email.trim(),
      password,
    });
    if (error) {
      setError(
        error.status === 429
          ? "Too many attempts. Wait a few seconds and try again."
          : error.status === 403
            ? "This account's access has been removed. Contact the farm."
            : "Sign-in failed. Check your email and password."
      );
      setBusy(false);
      return;
    }
    router.push("/");
    router.refresh();
  };

  const field =
    "mt-1.5 h-11 w-full rounded-[10px] border border-[#d7ddda] bg-white px-3.5 text-[14.5px] text-[#111814] outline-none transition-shadow focus:border-[#055a5b] focus:ring-[3px] focus:ring-[#e4f0ef]";

  return (
    <AuthFrame>
      <form
        onSubmit={submit}
        className="w-full max-w-[400px] rounded-[20px] border border-[#e8ecea] bg-white p-8"
      >
        <Logo caption="Farm ERP" />
        <h1 className="font-display mt-7 text-[26px] text-[#111814]">Sign in</h1>
        <p className="mt-1 text-[14px] text-[#5e6b66]">Use the staff account the farm set up for you.</p>

        {notice ? (
          <p className="mt-4 rounded-[10px] bg-[#e2f5ec] px-3 py-2 text-[13px] text-[#0e8a5f]">
            {notice}
          </p>
        ) : null}

        <label className="mt-6 block text-[12.5px] font-medium text-[#5e6b66]">
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
        </label>
        <label className="mt-4 block text-[12.5px] font-medium text-[#5e6b66]">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>

        <div className="mt-2 text-right">
          <a href="/forgot-password" className="text-[12.5px] font-medium text-[#055a5b] hover:underline">
            Forgot password?
          </a>
        </div>

        {error ? <p className="mt-3 text-[13px] text-[#c7264b]">{error}</p> : null}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 h-11 w-full rounded-[10px] bg-[#055a5b] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#044a4b] disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="mt-5 border-t border-[#e8ecea] pt-4 text-center text-[13px] text-[#8d9893]">
          Buying eggs? Use the{" "}
          <a href="/portal" className="font-medium text-[#055a5b] hover:underline">
            buyer portal
          </a>
          .
        </p>
      </form>
    </AuthFrame>
  );
}
