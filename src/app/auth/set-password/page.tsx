"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AccountioLogo } from "@/components/brand/AccountioLogo";

function safeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || new URL(value, window.location.origin).origin !== window.location.origin) return "/dashboard";
  return value;
}

export default function SetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nextPath, setNextPath] = useState("/dashboard");

  useEffect(() => {
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    setNextPath(next);
    try {
      const supabase = createSupabaseBrowserClient();
      void (async () => {
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        const { data: current } = await supabase.auth.getSession();
        if (!current.session && fragment.get("access_token") && fragment.get("refresh_token")) {
          const { error } = await supabase.auth.setSession({
            access_token: fragment.get("access_token")!, refresh_token: fragment.get("refresh_token")!,
          });
          if (error) throw error;
        }
        if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
          setError("This account setup link is no longer active. Sign in or request a new invitation.");
          return;
        }
        setReady(true);
      })().catch(() => setError("Supabase Auth could not be reached. Try again in a moment."));
    } catch {
      setError("Supabase Auth is not configured. Check the public project URL and key.");
    }
  }, []);

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password.length < 12) {
      setError("Use at least 12 characters for your password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw new Error("Supabase could not save this password. Try again or request a new link.");
      setMessage("Your password is ready. Opening your workspace…");
      window.location.assign(nextPath);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your password could not be saved.");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--acc-page-bg)] px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-[var(--acc-border)] bg-white p-7 shadow-xl sm:p-10">
        <div className="mb-8 flex justify-center"><AccountioLogo /></div>
        <p className="text-center text-xs font-bold uppercase tracking-[0.16em] text-[#EA5003]">Secure account setup</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold text-slate-950">Create your password</h1>
        <p className="mt-2 text-center text-sm text-slate-600">Choose a password for your Accountio Agentic LMS account.</p>

        {error && <p role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        {message && <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

        {ready ? (
          <form onSubmit={(event) => void savePassword(event)} className="mt-6 space-y-4">
            <label className="acc-form-field">New password<input required type="password" minLength={12} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <label className="acc-form-field">Confirm password<input required type="password" minLength={12} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
            <p className="text-xs text-slate-500">Use 12 or more characters. Your password is stored only by Supabase Auth.</p>
            <button disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-[#ff9800] to-[#ed3900] px-5 py-3 font-bold text-white shadow-sm disabled:opacity-50">{busy ? "Saving password…" : "Save password and continue"}</button>
          </form>
        ) : !error ? (
          <p role="status" className="mt-6 text-center text-sm text-slate-500">Checking your secure invitation…</p>
        ) : (
          <p className="mt-6 text-center text-sm"><Link href="/auth/signin" className="font-semibold text-[#EA5003] hover:underline">Return to sign in</Link></p>
        )}
      </section>
    </main>
  );
}
