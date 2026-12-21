"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  UserRoundCheck,
} from "lucide-react";
import { AuthSplitShell } from "@/components/auth/AuthSplitShell";

type ApplicantType = "STUDENT" | "TEACHER";
type ActiveOrg = { id: string; name: string; short_code: string | null };

export default function RegisterPage() {
  const [applicantType, setApplicantType] = useState<ApplicantType>("STUDENT");
  const [orgs, setOrgs] = useState<ActiveOrg[]>([]);
  const [directoryError, setDirectoryError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoPassword, setDemoPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    organizationId: "",
    isIndependent: false,
    registrationOrRollNumber: "",
    degreeOrDepartment: "",
    semester: "",
    policyConsent: false,
    designation: "",
    qualifications: "",
    expertise: "",
    experienceYears: 1,
  });

  useEffect(() => {
    fetch("/api/v1/organizations?public=true", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Directory unavailable");
        const data = await response.json();
        setOrgs(data.organizations);
      })
      .catch(() => setDirectoryError(true));

    fetch("/api/v1/demo/session")
      .then((response) => response.json())
      .then((data) => {
        if (data?.enabled && data.mockModeActive) {
          const sharedPassword = String(data.demoPassword ?? "");
          setDemoMode(true);
          setDemoPassword(sharedPassword);
          setForm((current) => ({ ...current, password: sharedPassword }));
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    const payload =
      applicantType === "TEACHER"
        ? {
            applicantType,
            fullName: form.fullName,
            email: form.email,
            phone: form.phone,
            password: form.password,
            organizationId: form.organizationId || null,
            designation: form.designation,
            qualifications: form.qualifications,
            expertise: form.expertise,
            experienceYears: Number(form.experienceYears),
          }
        : {
            applicantType,
            fullName: form.fullName,
            email: form.email,
            phone: form.phone,
            password: form.password,
            organizationId: form.isIndependent ? null : form.organizationId || null,
            isIndependent: form.isIndependent,
            registrationOrRollNumber: form.registrationOrRollNumber,
            degreeOrDepartment: form.degreeOrDepartment,
            semester: form.semester,
            policyConsent: form.policyConsent,
          };

    try {
      const response = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.message ?? "Registration failed.");
      } else {
        setSuccessMsg(
          data.message ?? "Application submitted. Check your email for verification and review steps."
        );
      }
    } catch {
      setError("Network error while submitting your application.");
    } finally {
      setSubmitting(false);
    }
  };

  const update = (key: keyof typeof form, value: string | number | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  return (
    <AuthSplitShell
      headline="Start with Python. Build your first model."
      description="Join a guided program and work on practical AI projects with your classmates and instructors."
    >
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
          Accountio AI Academy Registration
        </p>
        <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Create your account
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Choose how you&apos;ll use Accountio.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          {(
            [
              { id: "STUDENT", label: "Student", icon: <GraduationCap className="h-4 w-4" /> },
              { id: "TEACHER", label: "Teacher", icon: <UserRoundCheck className="h-4 w-4" /> },
            ] as const
          ).map((role) => {
            const selected = applicantType === role.id;
            return (
              <button
                key={role.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setApplicantType(role.id)}
                className={`flex h-12 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                  selected
                    ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-accessible)] shadow-[0_0_0_1px_var(--primary)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                }`}
              >
                {role.icon}
                <span>{role.label}</span>
                {selected && (
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--primary)] text-white">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {successMsg ? (
          <div className="mt-6 space-y-4 rounded-2xl border border-[var(--success)]/30 bg-[var(--success-bg)] p-6 text-sm text-[var(--success)] acc-animate-fade-up">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-5 w-5" />
              <span>Application Submitted</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-primary)]">{successMsg}</p>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/auth/signin"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white"
              >
                Continue to sign in <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/auth/status"
                className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                Check approval status
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="acc-form-field">
                Full name
                <input
                  required
                  minLength={2}
                  value={form.fullName}
                  onChange={(event) => update("fullName", event.target.value)}
                  placeholder="Enter your full name"
                />
              </label>
              <label className="acc-form-field">
                Phone number
                <input
                  required
                  minLength={7}
                  value={form.phone}
                  onChange={(event) => update("phone", event.target.value)}
                  placeholder="+92 300 0000000"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="acc-form-field">
                Email address
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(event) => update("email", event.target.value)}
                  placeholder="you@example.com"
                />
              </label>

              <div className="acc-form-field">
                <label htmlFor="reg-password">
                  {demoMode ? "Shared demo password" : "Password"}
                </label>
                <div className="flex min-h-[42px] items-center rounded-[11px] border border-[var(--border)] bg-[var(--surface)] px-3 focus-within:border-[var(--primary)] focus-within:shadow-[0_0_0_3px_var(--focus-ring)]">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={10}
                    readOnly={demoMode}
                    value={form.password}
                    onChange={(event) => update("password", event.target.value)}
                    placeholder="At least 10 characters"
                    className="!min-h-0 !border-0 !bg-transparent !p-0 !shadow-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="ml-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {demoMode && (
                  <small className="text-[11px] font-normal text-[var(--text-muted)]">
                    Demo password: <b className="text-[var(--text-primary)]">{demoPassword}</b>
                  </small>
                )}
              </div>
            </div>

            {applicantType === "STUDENT" ? (
              <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  University & Academic Details
                </p>
                <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={form.isIndependent}
                    onChange={(event) => update("isIndependent", event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                  />
                  <span>I&apos;m an independent learner, not affiliated with a listed partner organization.</span>
                </label>

                {!form.isIndependent && (
                  <label className="acc-form-field">
                    University or institute
                    {directoryError && <span role="alert">The institution directory could not load. Refresh to try again.</span>}
                    <select disabled={directoryError}
                      value={form.organizationId}
                      onChange={(event) => update("organizationId", event.target.value)}
                    >
                      <option value="">Choose your institution (optional)</option>
                      {orgs.map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                          {org.short_code ? ` · ${org.short_code}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="acc-form-field">
                    Registration no.
                    <input
                      value={form.registrationOrRollNumber}
                      onChange={(event) => update("registrationOrRollNumber", event.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                  <label className="acc-form-field">
                    Department
                    <input
                      value={form.degreeOrDepartment}
                      onChange={(event) => update("degreeOrDepartment", event.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                  <label className="acc-form-field">
                    Semester
                    <input
                      value={form.semester}
                      onChange={(event) => update("semester", event.target.value)}
                      placeholder="Optional"
                    />
                  </label>
                </div>

                <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    required
                    checked={form.policyConsent}
                    onChange={(event) => update("policyConsent", event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                  />
                  <span>
                    I agree to the academic policies, attendance integrity rules, and research contribution terms.
                  </span>
                </label>
              </div>
            ) : (
              <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Teaching Profile & Qualifications
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="acc-form-field">
                    Designation
                    <input
                      required
                      value={form.designation}
                      onChange={(event) => update("designation", event.target.value)}
                      placeholder="Lecturer / Instructor"
                    />
                  </label>
                  <label className="acc-form-field">
                    Qualifications
                    <input
                      required
                      value={form.qualifications}
                      onChange={(event) => update("qualifications", event.target.value)}
                      placeholder="MS Computer Science"
                    />
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="acc-form-field">
                    Area of expertise
                    <input
                      required
                      value={form.expertise}
                      onChange={(event) => update("expertise", event.target.value)}
                      placeholder="Python, ML, Computer Vision"
                    />
                  </label>
                  <label className="acc-form-field">
                    Experience (years)
                    <input
                      type="number"
                      min={0}
                      max={70}
                      required
                      value={form.experienceYears}
                      onChange={(event) => update("experienceYears", Number(event.target.value))}
                    />
                  </label>
                </div>
                <label className="acc-form-field">
                  University or institute (optional)
                  <select
                    value={form.organizationId}
                    onChange={(event) => update("organizationId", event.target.value)}
                  >
                    <option value="">Independent / choose later</option>
                    {orgs.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <span>
                {applicantType === "STUDENT"
                  ? "Verify your email first. Your university coordinator or Accountio reviewer will then review your application."
                  : "Verify your email first. An authorized Accountio reviewer will evaluate your teaching application."}
              </span>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)] active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? (
                "Submitting application…"
              ) : (
                <>
                  Create account <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
          Already have an account?{" "}
          <Link
            href="/auth/signin"
            className="font-semibold text-[var(--primary-accessible)] hover:underline"
          >
            Sign in
          </Link>
        </p>

        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-xs text-[var(--text-secondary)]">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
          <p className="leading-relaxed">
            <strong className="text-[var(--text-primary)]">
              Organization coordinators and admins join by invitation.
            </strong>{" "}
            Super Admin and Accountio Admin roles cannot be created via public signup.
          </p>
        </div>
      </div>
    </AuthSplitShell>
  );
}
