"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  GraduationCap,
  Landmark,
  LockKeyhole,
  Mail,
  RotateCcw,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { AuthSplitShell } from "@/components/auth/AuthSplitShell";
import { createSupabaseBrowserClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import type { AppRoleCode } from "@/types/domain";

const roleOptions: Array<{ code: AppRoleCode; label: string; icon: React.ReactNode }> = [
  { code: "STUDENT", label: "Student", icon: <GraduationCap className="h-4 w-4" /> },
  { code: "TEACHER", label: "Teacher", icon: <UserRoundCheck className="h-4 w-4" /> },
  { code: "ORGANIZATION_COORDINATOR", label: "Organization", icon: <Landmark className="h-4 w-4" /> },
  { code: "ADMIN", label: "Admin", icon: <ShieldCheck className="h-4 w-4" /> },
  { code: "SUPER_ADMIN", label: "Super Admin", icon: <Crown className="h-4 w-4" /> },
];

export default function SignInPage() {
  const router = useRouter();
  const [role, setRole] = useState<AppRoleCode>("TEACHER");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [demoPassword, setDemoPassword] = useState("");
  const [recovery, setRecovery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<
    Array<{
      id: string;
      fullName: string;
      email: string;
      role: string;
      password: string;
      note?: string;
      organizationName?: string;
    }>
  >([]);
  const [demoActionMessage, setDemoActionMessage] = useState<string | null>(null);
  const safeNextPath = (() => {
    if (typeof window === "undefined") return null;
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  })();
  const setupComplete =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("setup") === "complete";

  useEffect(() => {
    fetch("/api/v1/demo/session")
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.enabled && data.mockModeActive && Array.isArray(data.accounts)) {
          setDemoAccounts(data.accounts);
          setDemoEnabled(true);
          const sharedPassword = String(data.demoPassword ?? "");
          setDemoPassword(sharedPassword);
          const firstTeacher = data.accounts.find(
            (account: { role: string }) => account.role === "TEACHER"
          );
          if (firstTeacher) {
            setEmail((current) => current || firstTeacher.email);
            setPassword((current) => current || firstTeacher.password);
          } else {
            setPassword(sharedPassword);
          }
        }
      })
      .catch(() => setDemoEnabled(false));
  }, []);

  useEffect(() => {
    if (!demoEnabled) return;
    const roleAccount = demoAccounts.find((account) => account.role === role);
    if (!roleAccount) return;
    setEmail(roleAccount.email);
    setPassword(roleAccount.password);
  }, [demoAccounts, demoEnabled, role]);

  if (process.env.NEXT_PUBLIC_ACCOUNTIO_HOSTED === "true" && !isSupabaseBrowserConfigured()) {
    return (
      <AuthSplitShell
        headline="Your next lesson starts here."
        description="Find your classes, assignments, attendance check-ins, and project feedback in one place."
      >
        <div className="space-y-3">
          <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Sign-in is unavailable on this deployment
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            This deployment has no account connection. Open your institution’s live LMS to sign in or reset your password.
          </p>
          <Link href="/" className="text-sm font-semibold text-[var(--primary-accessible)] hover:underline">
            Back to home
          </Link>
        </div>
      </AuthSplitShell>
    );
  }

  const handleSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (demoEnabled) {
        const response = await fetch("/api/v1/demo/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
            role,
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message ?? "Email, password, or selected role is incorrect.");
        }
        router.replace(safeNextPath ?? data.redirectTo);
        return;
      }

      if (!isSupabaseBrowserConfigured()) {
        throw new Error(
          "Supabase configuration is incomplete. Add both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local, or set ACCOUNTIO_BACKEND_MODE=demo to use local development accounts."
        );
      }

      const supabase = createSupabaseBrowserClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authError) throw new Error(authError.message);

      let sessionResponse = await fetch("/api/v1/auth/session", { cache: "no-store" });
      for (let attempt = 0; attempt < 2 && !sessionResponse.ok; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        sessionResponse = await fetch("/api/v1/auth/session", { cache: "no-store" });
      }
      const sessionData = await sessionResponse.json();
      if (!sessionResponse.ok || !sessionData.user) {
        throw new Error(
          "Your account signed in, but the server could not verify the session. Please try again in a moment."
        );
      }
      if (sessionData.user.primaryRole !== role) {
        await supabase.auth.signOut({ scope: "local" });
        throw new Error(
          `This account uses the ${String(sessionData.user.primaryRole).replaceAll("_", " ")} role. Select that role and sign in again.`
        );
      }
      if (sessionData.user.accountStatus !== "ACTIVE") {
        router.replace("/auth/status");
        return;
      }
      const destination: Record<AppRoleCode, string> = {
        SUPER_ADMIN: "/dashboard/super-admin",
        ADMIN: "/dashboard/admin",
        ORGANIZATION_COORDINATOR: "/dashboard/organization",
        TEACHER: "/dashboard/teacher",
        STUDENT: "/dashboard/student",
        CUSTOM: "/auth/status",
      };
      router.replace(safeNextPath ?? destination[sessionData.user.primaryRole as AppRoleCode] ?? "/auth/status");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const copyDemoValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setDemoActionMessage(`${label} copied.`);
    } catch {
      setDemoActionMessage("Clipboard access is unavailable in this browser.");
    }
  };

  const resetDemoData = async () => {
    setDemoActionMessage(null);
    try {
      const response = await fetch("/api/v1/demo/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_store" }),
      });
      const data = await response.json();
      setDemoActionMessage(
        response.ok
          ? "Demo data restored to its original sample state."
          : data.message ?? "Could not reset demo data."
      );
    } catch {
      setDemoActionMessage("Could not reset demo data.");
    }
  };

  const previewAccounts = demoAccounts.filter((account) => account.role === role);

  return (
    <AuthSplitShell
      headline="Your next lesson starts here."
      description="Find your classes, assignments, attendance check-ins, and project feedback in one place."
    >
      <div>
        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
          Sign In to Accountio Agentic LMS
        </h2>
        <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Welcome back
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Choose your role and sign in to your workspace.
        </p>

        {setupComplete && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-[var(--success)]/25 bg-[var(--success-bg)] px-4 py-3 text-xs font-medium text-[var(--success)]"
          >
            Your password has been set and a confirmation email was sent. Sign in with your email and new password to enter your workspace.
          </div>
        )}

        <form id="sign-in-form" onSubmit={handleSignIn} className="mt-6 space-y-4">
          <fieldset>
            <legend className="mb-2.5 text-xs font-semibold text-[var(--text-primary)]">
              Sign in as
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {roleOptions.map((option) => {
                const selected = role === option.code;
                return (
                  <button
                    key={option.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setRole(option.code);
                      const account = demoAccounts.find((item) => item.role === option.code);
                      if (account) {
                        setEmail(account.email);
                        setPassword(account.password);
                      }
                    }}
                    className={`relative flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all duration-200 ${
                      selected
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-accessible)] shadow-[0_0_0_1px_var(--primary)] scale-[1.01]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className={selected ? "text-[var(--primary)]" : "text-[var(--text-muted)]"}>
                      {option.icon}
                    </span>
                    <span className="truncate">{option.label}</span>
                    {selected && (
                      <span className="acc-animate-scale-in ml-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {demoEnabled && previewAccounts.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary-soft)] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[var(--primary-accessible)]">
                  Development Demo Account
                </span>
                <button
                  type="button"
                  onClick={() => void resetDemoData()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3 w-3" /> Reset demo data
                </button>
              </div>
              <select
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                value={email}
                onChange={(event) => {
                  const selected = previewAccounts.find(
                    (account) => account.email === event.target.value
                  );
                  setEmail(event.target.value);
                  if (selected) setPassword(selected.password);
                }}
                aria-label="Choose a demo account"
              >
                {previewAccounts.map((account) => (
                  <option key={account.id} value={account.email}>
                    {account.fullName} · {account.email}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {previewAccounts.find((account) => account.email === email)?.note ??
                  previewAccounts.find((account) => account.email === email)?.organizationName}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                  onClick={() => void copyDemoValue(email, "Email")}
                >
                  <Copy className="h-3 w-3" /> Copy email
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                  onClick={() => void copyDemoValue(password, "Password")}
                >
                  <Copy className="h-3 w-3" /> Copy password
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 font-semibold text-white hover:bg-[var(--primary-hover)]"
                  onClick={() =>
                    (document.getElementById("sign-in-form") as HTMLFormElement | null)?.requestSubmit()
                  }
                >
                  Quick sign in <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              {demoActionMessage && (
                <p role="status" className="font-semibold text-[var(--success)]">
                  {demoActionMessage}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-primary)]"
            >
              Email
            </label>
            <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 transition focus-within:border-[var(--primary)] focus-within:shadow-[0_0_0_3px_var(--focus-ring)]">
              <Mail className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                id="email"
                autoComplete="username"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:outline-none focus-visible:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="password"
                className="text-xs font-semibold text-[var(--text-primary)]"
              >
                Password
              </label>
              {!demoEnabled ? (
                <button
                  type="button"
                  disabled={loading}
                  className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                  onClick={async () => {
                    if (!email.trim()) {
                      setError("Enter your email address first.");
                      return;
                    }
                    setLoading(true);
                    setError(null);
                    try {
                      const { error: resetError } =
                        await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), {
                          redirectTo: new URL("/auth/set-password", window.location.origin).toString(),
                        });
                      setRecovery(
                        resetError
                          ? "Could not request a reset. Try again later."
                          : "If the account exists, check your email for the reset link."
                      );
                    } catch {
                      setError("Password recovery is unavailable.");
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  Forgot password?
                </button>
              ) : (
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Development demo
                </span>
              )}
            </div>
            <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 transition focus-within:border-[var(--primary)] focus-within:shadow-[0_0_0_3px_var(--focus-ring)]">
              <LockKeyhole className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                id="password"
                autoComplete={demoEnabled ? "off" : "current-password"}
                readOnly={demoEnabled}
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:outline-none focus-visible:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {demoEnabled && (
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                Demo password:{" "}
                <code className="font-mono font-semibold text-[var(--text-primary)]">
                  {password || demoPassword}
                </code>
              </p>
            )}
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
                className="h-4 w-4 rounded accent-[var(--primary)]"
              />
              Remember me
            </label>
          </div>

          {recovery && (
            <p
              role="status"
              className="rounded-xl border border-[var(--success)]/25 bg-[var(--success-bg)] px-3.5 py-2.5 text-xs text-[var(--success)] acc-animate-fade-up"
            >
              {recovery}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)] acc-animate-fade-up"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] text-sm font-semibold text-white shadow-[0_8px_20px_-6px_rgba(234,80,3,0.5)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--primary-hover)] active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                <span>Signing in…</span>
              </>
            ) : (
              <>
                <span>Sign in</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
          New to Accountio?{" "}
          <Link
            href="/auth/register"
            className="font-semibold text-[var(--primary-accessible)] hover:underline"
          >
            Create account
          </Link>
        </p>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
          Coordinators and administrators join by invitation via their secure email setup link.
        </p>
      </div>
    </AuthSplitShell>
  );
}
