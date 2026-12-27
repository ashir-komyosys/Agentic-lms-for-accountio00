"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  HelpCircle,
  Menu,
  QrCode,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { Accordion, TabList } from "@/components/ui/interactive";
import { StatusBadge } from "@/components/ui/primitives";

export function Reveal({
  children,
  className = "",
  delayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`transition-all duration-500 ease-[var(--ease-accountio)] ${
        visible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function LandingNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "#programs", label: "Programs" },
    { href: "#how-it-works", label: "How it works" },
    { href: "#universities", label: "Universities" },
    { href: "#verify", label: "Verify certificate" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)]/80 bg-[var(--surface)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-[70px] max-w-[1380px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <Link href="/" aria-label="Accountio AI Academy home" className="shrink-0">
          <AccountioLogo variant="auto" />
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-6 text-[13px] font-medium text-[var(--text-secondary)] lg:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="transition-colors hover:text-[var(--text-primary)]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <Link
            href="/auth/signin"
            className="rounded-xl px-4 py-2 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)]"
          >
            Sign in
          </Link>
          <Link
            href="/auth/register"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[var(--shadow-sm)] transition-all hover:bg-[var(--primary-hover)] active:scale-[0.99]"
          >
            Create account <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <Link
            href="/auth/signin"
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            Sign in
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((current) => !current)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)]"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 lg:hidden acc-animate-fade-up">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
            <Link
              href="/auth/signin"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center justify-center rounded-xl border border-[var(--border)] text-sm font-semibold"
            >
              Sign in
            </Link>
            <Link
              href="/auth/register"
              onClick={() => setMobileOpen(false)}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] text-sm font-semibold text-white"
            >
              Create account <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

const experienceTabs = [
  {
    id: "roadmap",
    label: "Learning Roadmap",
    title: "Structured sequential progression from basics to deployment",
    description:
      "Students progress lecture by lecture with transparent unlock rules. Locked lessons always display the exact assignment, quiz threshold, or attendance requirement needed to unlock.",
    items: [
      { label: "Lecture 01 · Introduction to AI & Python Setup", status: "Completed", tone: "success" as const },
      { label: "Lecture 02 · Variables, Lists & Data Types", status: "Completed", tone: "success" as const },
      { label: "Lecture 03 · Control Flow & Functions", status: "In Progress", tone: "brand" as const },
      { label: "Lecture 04 · NumPy & Tabular Data Cleaning", status: "Locked · Pass Lecture 03 quiz", tone: "neutral" as const },
    ],
  },
  {
    id: "assessments",
    label: "Assignments & Quizzes",
    title: "Versioned file deliverables, rubric grading, and timed quizzes",
    description:
      "Submit Python scripts, Jupyter notebooks, CSVs, or annotation packages with automatic format validation. Teachers review with structured rubrics and publish transparent feedback.",
    items: [
      { label: "Python Lab 04 · Transaction Normalization Script", status: "Rubric Graded · 90/100", tone: "success" as const },
      { label: "Functions & Loops Quiz · Policy Threshold 70%", status: "Timed · Autosaved", tone: "info" as const },
      { label: "Revision & Reset Request Queue", status: "Policy-Governed", tone: "brand" as const },
    ],
  },
  {
    id: "attendance",
    label: "QR Attendance",
    title: "Classroom projector QR with rotating cryptographic tokens",
    description:
      "Teachers launch live attendance sessions with high-contrast classroom LCD screens. Students check in from mobile using camera scanning or authorized session codes.",
    items: [
      { label: "Rotating QR Token · Configurable Window", status: "Server Verified", tone: "success" as const },
      { label: "Full-Screen Classroom LCD Mode", status: "Zero PII Exposure", tone: "info" as const },
      { label: "Audited Attendance Corrections", status: "Reason Required", tone: "warning" as const },
    ],
  },
  {
    id: "ai",
    label: "AI Learning Tutor",
    title: "Role-scoped AI support built around academic integrity",
    description:
      "Students ask for concept explanations in English or Roman Urdu, teachers draft lecture outlines and quiz questions, and coordinators review cohort summaries—never silently altering grades.",
    items: [
      { label: "Course-Context Study Guidance", status: "Scoped to Role", tone: "ai" as const },
      { label: "Confirmation-Gated Draft Previews", status: "Human Review", tone: "brand" as const },
      { label: "Honest Provider State", status: "Never Fabricated", tone: "neutral" as const },
    ],
  },
];

export function LearningExperienceShowcase() {
  const [activeId, setActiveId] = useState("roadmap");
  const active = experienceTabs.find((tab) => tab.id === activeId) ?? experienceTabs[0];

  const iconByTab: Record<string, React.ReactNode> = {
    roadmap: <BookOpen className="h-5 w-5" />,
    assessments: <ClipboardCheck className="h-5 w-5" />,
    attendance: <QrCode className="h-5 w-5" />,
    ai: <Sparkles className="h-5 w-5" />,
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <TabList
          tabs={experienceTabs.map((tab) => ({ id: tab.id, label: tab.label }))}
          activeId={activeId}
          onChange={setActiveId}
        />
      </div>

      <div
        key={active.id}
        className="grid gap-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-md)] acc-animate-fade-up lg:grid-cols-[0.95fr_1.05fr] lg:p-8"
      >
        <div className="flex flex-col justify-between gap-5">
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)]">
              {iconByTab[active.id]}
            </div>
            <h3 className="mt-4 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {active.title}
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
              {active.description}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/auth/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              Start learning <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/auth/signin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
            >
              Sign in to workspace
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
            <span>Workspace preview · {active.label}</span>
            <HelpCircle className="h-3.5 w-3.5" />
          </div>
          <div className="space-y-2.5">
            {active.items.map((item) => (
              <div
                key={item.label}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-xs transition-colors hover:border-[var(--primary)]/35"
              >
                <span className="font-semibold text-[var(--text-primary)]">{item.label}</span>
                <StatusBadge tone={item.tone}>{item.status}</StatusBadge>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
              <span>Cohort Progress Indicator</span>
              <span className="tabular-nums text-[var(--primary-accessible)]">
                {active.id === "roadmap" ? "68%" : active.id === "assessments" ? "90%" : active.id === "attendance" ? "94%" : "Live"}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-full bg-[var(--primary)] transition-all duration-500"
                style={{
                  width: active.id === "roadmap" ? "68%" : active.id === "assessments" ? "90%" : active.id === "attendance" ? "94%" : "100%",
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface VerifiedCert {
  verificationCode: string;
  recipientName: string;
  organizationName: string | null;
  courseTitle: string;
  duration: string;
  trainingHours: number;
  completionDate: string;
  status: string;
  issuedBy: string;
}

export function InlineCertificateVerifier() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ valid: boolean; certificate: VerifiedCert } | null>(null);

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch(
        `/api/v1/certificates/verify?code=${encodeURIComponent(code.trim())}`
      );
      const data = await response.json();
      if (!response.ok) {
        setError(data.message ?? "No matching certificate record was found.");
      } else {
        setResult(data);
      }
    } catch {
      setError("Network error while verifying certificate.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-md)] sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)]">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
              Verify an Accountio Certificate
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Enter a certificate verification code to confirm authenticity, completion status, and issuing organization.
            </p>
          </div>
        </div>
        <Link
          href="/verify"
          className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
        >
          Open dedicated verification page →
        </Link>
      </div>

      <form onSubmit={verify} className="mt-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Enter Certificate ID (e.g. ACC-CERT-DEV0001)"
            aria-label="Certificate ID"
            className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-6 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
        >
          {loading ? "Verifying…" : "Verify certificate"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-bg)] p-3.5 text-xs text-[var(--danger)]"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:p-5 acc-animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`h-5 w-5 ${
                  result.valid ? "text-[var(--success)]" : "text-[var(--danger)]"
                }`}
              />
              <span className="text-sm font-bold text-[var(--text-primary)]">
                {result.valid
                  ? "Authentic Issued Certificate"
                  : "Certificate Revoked or Superseded"}
              </span>
            </div>
            <StatusBadge tone={result.valid ? "success" : "error"}>
              {result.certificate.status}
            </StatusBadge>
          </div>
          <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[var(--text-muted)]">Recipient</dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {result.certificate.recipientName}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Program</dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {result.certificate.courseTitle}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Institution</dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {result.certificate.organizationName ?? "Independent Learner"}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}

const faqItems = [
  {
    id: "exp",
    question: "Do I need prior programming experience before starting?",
    answer:
      "No prior coding background is required for our Python Foundations track. Students begin with fundamentals and progress systematically toward data processing, machine learning models, and guided research deliverables.",
  },
  {
    id: "duration",
    question: "How long are Accountio AI Academy programs?",
    answer:
      "Programs vary by curriculum and institutional cohort. Foundation tracks commonly run for 3 months, while comprehensive Applied AI and Machine Learning tracks typically span 6 months (24 weeks, two classes per week, around 48 sessions). All schedules and requirements remain configurable per batch.",
  },
  {
    id: "approval",
    question: "How does registration and university approval work?",
    answer:
      "Students and teachers register online and verify their email address. University-affiliated students are reviewed by their institution's Organization Coordinator; independent learners and teachers are reviewed by authorized Accountio reviewers before dashboard access is activated.",
  },
  {
    id: "attendance",
    question: "How are live class attendance and QR check-ins recorded?",
    answer:
      "During live sessions, instructors present a rotating QR code on the classroom display. Students scan the QR code or submit the authorized session code from their workspace. Attendance verification is recorded on the server and kept strictly separate from research experiments.",
  },
  {
    id: "assessments",
    question: "How do assignments, quizzes, and lecture unlocking work?",
    answer:
      "Courses follow policy-governed sequential progression. Lectures can require activity completion, mandatory file deliverables, or passing a quiz (configurable per policy, commonly 70%). If quiz attempts are exhausted, students can submit a formal reset request for authorized review.",
  },
  {
    id: "certificates",
    question: "How are certificates issued and verified?",
    answer:
      "Certificate eligibility is evaluated against course policies covering completed lectures, mandatory assessments, and attendance. Once prepared and issued by Accountio, partner institutions distribute certificates to their students, and every certificate carries a verifiable public ID.",
  },
];

export function LandingFaq() {
  return <Accordion items={faqItems} defaultOpenId="exp" />;
}
