"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { AuthSplitShell } from "@/components/auth/AuthSplitShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function safeNextPath(value: string | null) {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    new URL(value, window.location.origin).origin !== window.location.origin
  ) {
    return "/dashboard";
  }
  return value;
}

export default function SetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nextPath, setNextPath] = useState("/dashboard");

  useEffect(() => {
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    setNextPath(next);
    try {
      const supabase = createSupabaseBrowserClient();
      void (async () => {
        const query = new URLSearchParams(window.location.search);
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        if (query.has("error") || fragment.has("error")) {
          setError("This password link is invalid or expired. Request a new link from Sign In.");
          return;
        }
        // The browser client exchanges PKCE codes during initialization.
        let { data: current, error: sessionError } = await supabase.auth.getSession();
        const code = query.get("code");
        if (code && new URLSearchParams(window.location.search).has("code")) {
          const exchanged = await supabase.auth.exchangeCodeForSession(code);
          current = { session: exchanged.data.session };
          sessionError = exchanged.error;
        }
        if (code && (sessionError || !current.session)) {
          setError("This password link could not be verified. Open it in the browser where you requested it.");
          return;
        }
        if (code) {
          query.delete("code");
          const nextSearch = query.toString();
          window.history.replaceState(
            null,
            "",
            window.location.pathname + (nextSearch ? `?${nextSearch}` : "") + window.location.hash
          );
        }
        if (fragment.get("access_token") && fragment.get("refresh_token")) {
          const { error: sessionErr } = await supabase.auth.setSession({
            access_token: fragment.get("access_token")!,
            refresh_token: fragment.get("refresh_token")!,
          });
          if (sessionErr) throw sessionErr;
        }
        if (window.location.hash) {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }
        const { data, error: userErr } = await supabase.auth.getUser();
        if (userErr || !data.user) {
          setError(
            "This password link is no longer active. Request a new link from Sign In."
          );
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
      if (updateError) {
        throw new Error("Supabase could not save this password. Try again or request a new link.");
      }
      const completeRes = await fetch("/api/v1/auth/complete-setup", { method: "POST" });
      if (!completeRes.ok) {
        const body = await completeRes.json().catch(() => null);
        throw new Error(body?.message ?? "Your password was saved, but account activation failed.");
      }
      await supabase.auth.signOut().catch(() => undefined);
      setMessage("Password set successfully! A confirmation email has been sent. Redirecting to sign in…");
      window.location.assign(`/auth/signin?setup=complete&next=${encodeURIComponent(nextPath)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your password could not be saved.");
      setBusy(false);
    }
  }

  return (
    <AuthSplitShell
      eyebrow="Secure Account Setup"
      headline="Protect your workspace access."
      description="Create a strong password for your verified Accountio Agentic LMS account."
    >
      <div>
        <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Create your password
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Choose a password of at least 12 characters for your Accountio Agentic LMS account.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-bg)] px-4 py-3 text-xs font-medium text-[var(--danger)]"
          >
            {error}
          </p>
        )}
        {message && (
          <p
            role="status"
            className="mt-5 rounded-xl border border-[var(--success)]/25 bg-[var(--success-bg)] px-4 py-3 text-xs font-medium text-[var(--success)]"
          >
            {message}
          </p>
        )}

        {ready ? (
          <form onSubmit={(event) => void savePassword(event)} className="mt-6 space-y-4">
            <label className="acc-form-field">
              New password
              <div className="flex min-h-[44px] items-center gap-2 rounded-[11px] border border-[var(--border)] bg-[var(--surface)] px-3.5 focus-within:border-[var(--primary)] focus-within:shadow-[0_0_0_3px_var(--focus-ring)]">
                <LockKeyhole className="h-4 w-4 text-[var(--text-muted)]" />
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  minLength={12}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Minimum 12 characters"
                  className="!min-h-0 !border-0 !bg-transparent !p-0 !shadow-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="acc-form-field">
              Confirm password
              <input
                required
                type={showPassword ? "text" : "password"}
                minLength={12}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter your password"
              />
            </label>

            <button
              disabled={busy}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-[var(--primary)] text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {busy ? "Saving password…" : "Save password and continue"}
            </button>
          </form>
        ) : !error ? (
          <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5 text-center text-sm text-[var(--text-secondary)]">
            Checking your secure invitation…
          </div>
        ) : (
          <p className="mt-6 text-sm">
            <Link
              href="/auth/signin"
              className="font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              Return to sign in →
            </Link>
          </p>
        )}
      </div>
    </AuthSplitShell>
  );
}
