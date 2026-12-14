"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, GraduationCap, ShieldCheck, UserRoundCheck } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";

type ApplicantType = "STUDENT" | "TEACHER";
type ActiveOrg = { id: string; name: string; short_code: string | null };

export default function RegisterPage() {
  const [applicantType, setApplicantType] = useState<ApplicantType>("STUDENT");
  const [orgs, setOrgs] = useState<ActiveOrg[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoPassword, setDemoPassword] = useState("AccountioDev#2026!");
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "", organizationId: "", isIndependent: false, registrationOrRollNumber: "", degreeOrDepartment: "", semester: "", policyConsent: false, designation: "", qualifications: "", expertise: "", experienceYears: 1 });

  useEffect(() => {
    fetch("/api/v1/organizations?public=true").then((response) => response.json()).then((data) => setOrgs(data.organizations ?? [])).catch(() => {});
    fetch("/api/v1/demo/session").then((response) => response.json()).then((data) => {
      if (data?.enabled && data.mockModeActive) {
        const sharedPassword = String(data.demoPassword ?? "AccountioDev#2026!");
        setDemoMode(true); setDemoPassword(sharedPassword); setForm((current) => ({ ...current, password: sharedPassword }));
      }
    }).catch(() => {});
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault(); setSubmitting(true); setError(null); setSuccessMsg(null);
    const payload = applicantType === "TEACHER" ? {
      applicantType, fullName: form.fullName, email: form.email, phone: form.phone, password: form.password,
      organizationId: form.organizationId || null, designation: form.designation, qualifications: form.qualifications,
      expertise: form.expertise, experienceYears: Number(form.experienceYears),
    } : {
      applicantType, fullName: form.fullName, email: form.email, phone: form.phone, password: form.password,
      organizationId: form.isIndependent ? null : form.organizationId || null, isIndependent: form.isIndependent,
      registrationOrRollNumber: form.registrationOrRollNumber, degreeOrDepartment: form.degreeOrDepartment,
      semester: form.semester, policyConsent: form.policyConsent,
    };
    try {
      const response = await fetch("/api/v1/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) setError(data.message ?? "Registration failed.");
      else setSuccessMsg(data.message ?? "Application submitted. Check your email for next steps.");
    } catch { setError("Network error while submitting your application."); }
    finally { setSubmitting(false); }
  };

  const update = (key: keyof typeof form, value: string | number | boolean) => setForm((current) => ({ ...current, [key]: value }));

  return <main className="acc-auth-page min-h-dvh text-[#171B24]">
    <header className="acc-auth-header"><Link href="/" aria-label="Accountio home"><AccountioLogo subtitle="accountio.ai" /></Link><Link href="/" className="hidden text-sm font-semibold text-slate-600 hover:text-[#EA5003] sm:block">Back to home</Link></header>
    <div className="mx-auto grid max-w-[1450px] gap-8 px-5 pb-12 pt-5 lg:grid-cols-[0.92fr_1.08fr] lg:gap-12 lg:px-10 lg:pt-7">
      <section className="relative flex min-h-[690px] flex-col overflow-hidden px-1 py-5 sm:px-3 lg:px-2">
        <div className="relative z-10 max-w-xl"><span className="acc-eyebrow"><UserRoundCheck className="h-4 w-4"/>Role-based access</span><h1 className="mt-5 text-5xl font-extrabold leading-[0.98] tracking-[-0.055em] sm:text-6xl">Start learning<br/>with <span className="text-[#F05A0A]">Accountio</span></h1><p className="mt-4 max-w-lg text-base leading-7 text-slate-700">Create a Student or Teacher account and request access to the Accountio Agentic LMS.</p></div>
        <div className="relative z-10 mt-10 grid max-w-xl gap-3 sm:grid-cols-2 lg:mt-auto"><div className="acc-capability"><span><GraduationCap/></span><div><b>Student account</b><p>Join an institution or apply as an independent learner.</p></div></div><div className="acc-capability"><span><UserRoundCheck/></span><div><b>Teacher account</b><p>Share your qualifications and request teaching access.</p></div></div></div><div className="acc-campus-art" aria-hidden="true"/>
      </section>

      <section className="acc-login-panel">
        <div className="acc-auth-tabs"><Link href="/auth/signin"><span>Sign In</span></Link><span className="active"><UserRoundCheck className="h-4 w-4"/>Create Account</span></div>
        <h2 className="mt-7 text-2xl font-extrabold tracking-tight">Create your Accountio account</h2><p className="mt-1 text-sm text-slate-600">Signup is available for Teachers and Students. Access is reviewed before activation.</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          {([{ id: "STUDENT", label: "Student", icon: <GraduationCap/> }, { id: "TEACHER", label: "Teacher", icon: <UserRoundCheck/> }] as const).map((role) => <button key={role.id} type="button" onClick={() => setApplicantType(role.id)} className={`acc-signup-role ${applicantType === role.id ? "selected" : ""}`}>{role.icon}<b>{role.label}</b></button>)}
        </div>
        {successMsg ? <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900"><div className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-5 w-5"/>Application Submitted</div><p className="mt-2 text-sm">{successMsg}</p><Link href="/auth/signin" className="mt-4 inline-flex rounded-lg bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white">Continue to Sign In</Link></div> : <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2"><label className="acc-form-field">Full name<input required minLength={2} value={form.fullName} onChange={(event) => update("fullName", event.target.value)} placeholder="Your full name"/></label><label className="acc-form-field">Phone number<input required minLength={7} value={form.phone} onChange={(event) => update("phone", event.target.value)} placeholder="+92 300 0000000"/></label></div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="acc-form-field">Email address<input type="email" required value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="you@example.com"/></label><label className="acc-form-field">{demoMode ? "Shared demo password" : "Password"}<input type="password" required minLength={10} readOnly={demoMode} value={form.password} onChange={(event) => update("password", event.target.value)} placeholder="At least 10 characters"/>{demoMode && <small className="font-normal text-slate-500">Use this same development password when signing in: <b>{demoPassword}</b></small>}</label></div>
          {applicantType === "STUDENT" ? <>
            <label className="flex items-start gap-2 text-sm text-slate-600"><input type="checkbox" checked={form.isIndependent} onChange={(event) => update("isIndependent", event.target.checked)} className="mt-1 accent-[#EA5003]"/><span>I&apos;m an independent learner, not affiliated with a listed partner organization.</span></label>
            {!form.isIndependent && <label className="acc-form-field">Organization<select value={form.organizationId} onChange={(event) => update("organizationId", event.target.value)}><option value="">Select your organization (optional)</option>{orgs.map((org) => <option key={org.id} value={org.id}>{org.name}{org.short_code ? ` · ${org.short_code}` : ""}</option>)}</select></label>}
            <div className="grid gap-3 sm:grid-cols-3"><label className="acc-form-field">Registration no.<input value={form.registrationOrRollNumber} onChange={(event) => update("registrationOrRollNumber", event.target.value)} placeholder="Optional"/></label><label className="acc-form-field">Degree / department<input value={form.degreeOrDepartment} onChange={(event) => update("degreeOrDepartment", event.target.value)} placeholder="Optional"/></label><label className="acc-form-field">Semester<input value={form.semester} onChange={(event) => update("semester", event.target.value)} placeholder="Optional"/></label></div>
            <label className="flex items-start gap-2 text-xs leading-5 text-slate-600"><input type="checkbox" required checked={form.policyConsent} onChange={(event) => update("policyConsent", event.target.checked)} className="mt-1 accent-[#EA5003]"/><span>I agree to the academic policies, attendance integrity rules, and research contribution terms.</span></label>
          </> : <><div className="grid gap-3 sm:grid-cols-2"><label className="acc-form-field">Designation<input required value={form.designation} onChange={(event) => update("designation", event.target.value)} placeholder="Lecturer / Instructor"/></label><label className="acc-form-field">Qualifications<input required value={form.qualifications} onChange={(event) => update("qualifications", event.target.value)} placeholder="MS Computer Science"/></label></div><div className="grid gap-3 sm:grid-cols-2"><label className="acc-form-field">Expertise<input required value={form.expertise} onChange={(event) => update("expertise", event.target.value)} placeholder="AI, accounting, data science"/></label><label className="acc-form-field">Experience (years)<input type="number" min={0} max={70} required value={form.experienceYears} onChange={(event) => update("experienceYears", Number(event.target.value))}/></label></div><label className="acc-form-field">Organization (optional)<select value={form.organizationId} onChange={(event) => update("organizationId", event.target.value)}><option value="">Independent / choose later</option>{orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label></>}
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
          <button className="acc-auth-submit" disabled={submitting}>{submitting ? "Submitting application…" : <>Create Account <span>→</span></>}</button>
        </form>}
        <div className="acc-approval-note mt-5"><ShieldCheck/><div><b>Approval required</b><p>Teacher and Student accounts are reviewed before their role access is activated.</p></div></div>
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4"><div className="flex items-start gap-3"><Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#EA5003]"/><p className="text-xs leading-5 text-slate-600"><b className="text-slate-900">Organization accounts are provisioned separately.</b> Contact Accountio to begin institutional onboarding. Admin and Super Admin accounts are internal roles and cannot self-register.</p></div></div>
      </section>
    </div>
  </main>;
}
