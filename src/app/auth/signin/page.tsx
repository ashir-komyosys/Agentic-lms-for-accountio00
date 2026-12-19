"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Building2, Check, Copy, Crown, GraduationCap, Landmark, LockKeyhole, Mail, RotateCcw, ShieldCheck, Sparkles, UserRound, Users, UserRoundCheck } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { createSupabaseBrowserClient, isSupabaseBrowserConfigured } from "@/lib/supabase/client";
import type { AppRoleCode } from "@/types/domain";

const roleOptions: Array<{ code: AppRoleCode; label: string; icon: React.ReactNode }> = [
  { code: "SUPER_ADMIN", label: "Super Admin", icon: <Crown /> },
  { code: "ADMIN", label: "Admin", icon: <ShieldCheck /> },
  { code: "ORGANIZATION_COORDINATOR", label: "Organization", icon: <Landmark /> },
  { code: "TEACHER", label: "Teacher", icon: <UserRoundCheck /> },
  { code: "STUDENT", label: "Student", icon: <GraduationCap /> },
];

export default function SignInPage() {
  const [role, setRole] = useState<AppRoleCode>("TEACHER");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [demoPassword, setDemoPassword] = useState("");
  const [recovery, setRecovery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<Array<{ id: string; fullName: string; email: string; role: string; password: string; note?: string; organizationName?: string }>>([]);
  const [demoActionMessage, setDemoActionMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/demo/session")
      .then(async (response) => response.ok ? response.json() : null)
      .then((data) => {
        if (data?.enabled && data.mockModeActive && Array.isArray(data.accounts)) {
          setDemoAccounts(data.accounts);
          setDemoEnabled(true);
          const sharedPassword = String(data.demoPassword ?? "");
          setDemoPassword(sharedPassword);
          const firstTeacher = data.accounts.find((account: { role: string }) => account.role === "TEACHER");
          if (firstTeacher) { setEmail((current) => current || firstTeacher.email); setPassword((current) => current || firstTeacher.password); }
          else setPassword(sharedPassword);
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

  const handleSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (demoEnabled) {
        const response = await fetch("/api/v1/demo/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim().toLowerCase(), password, role }),
        });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.message ?? "Email, password, or selected role is incorrect.");
        window.location.assign(data.redirectTo);
        return;
      }

      if (!isSupabaseBrowserConfigured()) {
        throw new Error("Supabase configuration is incomplete. Add both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local, or set ACCOUNTIO_BACKEND_MODE=demo to use local development accounts.");
      }
      const supabase = createSupabaseBrowserClient();
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (authError) throw new Error(authError.message);
      let sessionResponse = await fetch("/api/v1/auth/session", { cache: "no-store" });
      for (let attempt = 0; attempt < 2 && !sessionResponse.ok; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        sessionResponse = await fetch("/api/v1/auth/session", { cache: "no-store" });
      }
      const sessionData = await sessionResponse.json();
      if (!sessionResponse.ok || !sessionData.user) throw new Error("Your account signed in, but the server could not verify the session. Please try again in a moment.");
      if (sessionData.user.primaryRole !== role) {
        await supabase.auth.signOut({ scope: "local" });
        throw new Error(`This account uses the ${String(sessionData.user.primaryRole).replaceAll("_", " ")} role. Select that role and sign in again.`);
      }
      if (sessionData.user.accountStatus !== "ACTIVE") {
        window.location.assign("/auth/status");
        return;
      }
      const destination: Record<AppRoleCode, string> = {
        SUPER_ADMIN: "/dashboard/super-admin", ADMIN: "/dashboard/admin", ORGANIZATION_COORDINATOR: "/dashboard/organization", TEACHER: "/dashboard/teacher", STUDENT: "/dashboard/student", CUSTOM: "/auth/status",
      };
      window.location.assign(destination[sessionData.user.primaryRole as AppRoleCode] ?? "/auth/status");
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
      setDemoActionMessage(response.ok ? "Demo data restored to its original sample state." : data.message ?? "Could not reset demo data.");
    } catch {
      setDemoActionMessage("Could not reset demo data.");
    }
  };

  const previewAccounts = demoAccounts.filter((account) => account.role === role);

  return (
    <main className="acc-auth-page min-h-dvh text-[#171B24]">
      <header className="acc-auth-header">
        <Link href="/" aria-label="Accountio home"><AccountioLogo subtitle="accountio.ai" /></Link>
        <Link href="/" className="hidden text-sm font-semibold text-slate-600 hover:text-[#EA5003] sm:block">Back to home</Link>
      </header>

      <div className="mx-auto grid max-w-[1450px] gap-8 px-5 pb-10 pt-5 lg:grid-cols-[0.92fr_1.08fr] lg:gap-12 lg:px-10 lg:pt-7">
        <section className="relative flex min-h-[740px] flex-col overflow-hidden rounded-[30px] px-1 py-5 sm:px-3 lg:px-2">
          <div className="relative z-10 max-w-xl">
            <span className="acc-eyebrow"><Sparkles className="h-4 w-4" /> AI-Powered Learning Management System</span>
            <h1 className="mt-5 text-5xl font-extrabold leading-[0.98] tracking-[-0.055em] sm:text-6xl">Accountio<br />Agentic <span className="text-[#F05A0A]">LMS</span></h1>
            <p className="mt-3 text-lg font-bold text-slate-500">accountio.ai</p>
            <p className="mt-3 max-w-lg text-base leading-7 text-slate-700">A complete, agentic LMS to run learning, assessment, operations, and collaboration across your academic ecosystem.</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
              {[[<Sparkles key="i" />, "AI-Powered"], [<ShieldCheck key="i" />, "Secure"], [<BookOpen key="i" />, "Scalable"]].map(([icon, label]) => <span key={String(label)} className="acc-feature-pill">{icon}{label}</span>)}
            </div>
          </div>

          <div className="acc-mini-laptop relative z-10 mt-6 hidden max-w-[560px] lg:block" aria-label="Accountio LMS dashboard preview">
            <div className="acc-laptop-screen">
              <aside><b>✚ Accountio</b><span className="active">▦ Dashboard</span><span>▤ Courses</span><span>▣ Assignments</span><span>▧ Quizzes</span><span>◉ Attendance</span><span>▥ Analytics</span><span>♙ Certificates</span></aside>
              <div className="acc-laptop-content"><div className="flex items-center justify-between"><div><b>Welcome back, Dr. Rizal 👋</b><small>Teaching at Accountio University</small></div><span className="acc-avatar">DR</span></div><div className="acc-mini-stats"><b>142<small>Total students</small></b><b>3<small>Active courses</small></b><b>92%<small>Avg. progress</small></b><b>98%<small>Attendance</small></b></div><div className="acc-mini-chart"><div><b>Learning Progress</b><div className="acc-chart-bars"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><small>W1　 W2　 W3　 W4　 W5　 W6</small></div><div className="acc-mini-quick"><b>Quick Actions</b><span>＋ Add Attendance</span><span>＋ Create Assignment</span><span>＋ Create Quiz</span><span>＋ Issue Certificate</span></div></div></div>
            </div>
            <div className="acc-laptop-base" />
          </div>

          <div className="relative z-10 mt-7 lg:mt-auto">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Teach. Learn. Manage. Certify.</h2>
            <span className="my-3 block h-1 w-16 rounded-full bg-[#F05A0A]" />
            <p className="max-w-xl text-sm leading-6 text-slate-700">A role-based LMS for organizations, teachers, and students — with approval workflows for secure, trusted access.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[[<Users key="i"/>,"QR Attendance","Fast, secure, contactless attendance with real-time records."],[<BookOpen key="i"/>,"Assignments & Quizzes","Create, distribute, and automatically grade assessments."],[<Sparkles key="i"/>,"Progress Analytics","Track learning progress with clear insights."],[<GraduationCap key="i"/>,"Certificates","Issue verified certificates for courses and programs."]].map(([icon,title,body])=><div className="acc-capability" key={String(title)}><span>{icon}</span><div><b>{title}</b><p>{body}</p></div></div>)}
            </div>
          </div>
          <div className="acc-campus-art" aria-hidden="true" />
        </section>

        <section className="acc-login-panel">
          <div className="acc-auth-tabs"><span className="active"><UserRound className="h-4 w-4"/>Sign In</span><Link href="/auth/register"><UserRoundCheck className="h-4 w-4"/>Create Account</Link></div>
          <h2 className="mt-7 text-2xl font-extrabold tracking-tight">Sign In to Accountio Agentic LMS</h2>
          <p className="mt-1 text-sm text-slate-600">Access your account based on your role.</p>

          <form id="sign-in-form" onSubmit={handleSignIn}>
            <fieldset className="mt-5">
              <legend className="mb-3 text-base font-bold">Choose Your Role</legend>
              <div className="grid grid-cols-5 gap-2">
                {roleOptions.map((option) => <button key={option.code} type="button" onClick={() => { setRole(option.code); const account = demoAccounts.find((item) => item.role === option.code); if (account) { setEmail(account.email); setPassword(account.password); } }} className={`acc-role-choice ${role === option.code ? "selected" : ""}`} aria-pressed={role === option.code}><span>{option.icon}</span><b>{option.label}</b>{role === option.code && <i><Check className="h-3 w-3"/></i>}</button>)}
              </div>
            </fieldset>

            {demoEnabled && previewAccounts.length > 0 && <div className="mt-3 space-y-2 rounded-xl border border-orange-100 bg-orange-50/50 p-3 text-xs text-slate-600"><div className="flex flex-wrap items-center gap-2"><span>Development demo account:</span><select className="min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5" value={email} onChange={(event) => { const selected = previewAccounts.find((account) => account.email === event.target.value); setEmail(event.target.value); if (selected) setPassword(selected.password); }} aria-label="Choose a demo account">{previewAccounts.map((account) => <option key={account.id} value={account.email}>{account.fullName} · {account.email}</option>)}</select></div><p className="font-medium text-slate-700">{previewAccounts.find((account) => account.email === email)?.note ?? previewAccounts.find((account) => account.email === email)?.organizationName}</p><div className="flex flex-wrap gap-2"><button type="button" className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 font-semibold text-[#B9470C]" onClick={() => void copyDemoValue(email, "Email")}><Copy className="h-3 w-3"/>Copy email</button><button type="button" className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 font-semibold text-[#B9470C]" onClick={() => void copyDemoValue(password, "Password")}><Copy className="h-3 w-3"/>Copy password</button><button type="button" className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 font-semibold text-[#B9470C]" onClick={() => (document.getElementById("sign-in-form") as HTMLFormElement | null)?.requestSubmit()}>Quick sign in <ArrowRight className="h-3 w-3"/></button><button type="button" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-600" onClick={() => void resetDemoData()}><RotateCcw className="h-3 w-3"/>Reset demo data</button></div>{demoActionMessage && <p role="status" className="font-semibold text-emerald-700">{demoActionMessage}</p>}</div>}

            <label className="acc-auth-label mt-5" htmlFor="email">Email</label>
            <div className="acc-auth-input"><Mail/><input id="email" autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email address"/></div>
            <div className="mt-3 flex items-center justify-between"><label className="acc-auth-label" htmlFor="password">Password</label><span className="text-xs font-semibold text-[#EA5003]">{demoEnabled ? "Development demo" : "Verified account"}</span></div>
            <div className="acc-auth-input"><LockKeyhole/><input id="password" autoComplete={demoEnabled ? "off" : "current-password"} readOnly={demoEnabled} type="password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password"/></div>
            {demoEnabled && <p className="mt-2 text-xs text-slate-500">Development demo password for this account: <code className="font-semibold text-slate-700">{password || demoPassword}</code></p>}
            {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
            {!demoEnabled && <div className="mt-2 text-right text-sm">
            <button type="button" disabled={loading} className="font-semibold text-orange-700" onClick={async () => {
              if (!email.trim()) { setError("Enter your email address first."); return; }
              setLoading(true); setError(null);
              try {
                const { error } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), {
                  redirectTo: new URL("/auth/set-password", window.location.origin).toString(),
                });
                setRecovery(error ? "Could not request a reset. Try again later." : "If the account exists, check your email for the reset link.");
              } catch { setError("Password recovery is unavailable."); } finally { setLoading(false); }
            }}>Forgot password?</button>
            {recovery && <p role="status">{recovery}</p>}
          </div>}
          <button className="acc-auth-submit mt-5" disabled={loading}>{loading ? "Signing in…" : <>Sign In <ArrowRight className="h-5 w-5"/></>}</button>
          </form>

          <div className="acc-approval-note mt-5"><ShieldCheck/><div><b>Account Approval Required</b><p>New accounts and role requests may need verification and review before access is granted.</p></div></div>
          <div className="acc-auth-info mt-4"><h3><span>ⓘ</span> How Accountio Authentication Works</h3><div><span><Users/></span><p><b>Login for All Roles</b><small>Sign in as Super Admin, Admin, Organization, Teacher, or Student using your assigned account.</small></p></div><div><span><UserRoundCheck/></span><p><b>Signup for Teacher and Student</b><small>Teachers and students can request access. Organization accounts follow institutional onboarding.</small></p></div><div><span><Building2/></span><p><b>Organization Accounts</b><small>Organization access is provisioned through an approved institutional onboarding process.</small></p></div><div><span><Crown/></span><p><b>Admin Accounts</b><small>Super Admin and Admin accounts are internal roles available through sign in only.</small></p></div></div>
        </section>
      </div>
      <div className="mx-auto mb-6 grid max-w-[1350px] grid-cols-2 gap-2 px-5 sm:grid-cols-4"><div className="acc-proof"><Users/><b>5</b><span>Role workspaces</span></div><div className="acc-proof"><Landmark/><b>Multi-org</b><span>Institution isolation</span></div><div className="acc-proof"><BookOpen/><b>Sequential</b><span>Learning paths</span></div><div className="acc-proof"><ShieldCheck/><b>Policy-led</b><span>Access control</span></div></div>
    </main>
  );
}
