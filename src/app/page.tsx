import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Code2,
  Cpu,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import {
  InlineCertificateVerifier,
  LandingFaq,
  LandingNavbar,
  LearningExperienceShowcase,
} from "@/components/landing/LandingInteractive";
import { StatusBadge } from "@/components/ui/primitives";

const startingPoints = [
  {
    title: "Python Foundations",
    meta: "3 months · Beginner friendly",
    href: "#programs",
    icon: <Code2 className="h-5 w-5" />,
    tone: "bg-[var(--primary-subtle)] text-[var(--primary)]",
  },
  {
    title: "AI & Machine Learning",
    meta: "6 months · 48 guided sessions",
    href: "#programs",
    icon: <Cpu className="h-5 w-5" />,
    tone: "bg-[var(--success-bg)] text-[var(--success)]",
  },
  {
    title: "Applied Research",
    meta: "Project labs · By enrollment",
    href: "#research",
    icon: <FlaskConical className="h-5 w-5" />,
    tone: "bg-[var(--ai-accent-bg)] text-[var(--ai-accent)]",
  },
];

const programs = [
  {
    title: "Python Foundations",
    badge: "Open for Registration",
    difficulty: "Beginner",
    duration: "3 months · Configurable schedule",
    frequency: "2 sessions / week · Guided labs",
    summary:
      "Start with zero programming knowledge. Master Python syntax, structured data, files, and clean problem-solving habits.",
    outcomes: [
      "Write clean Python scripts and functions",
      "Process CSV, Excel, and JSON datasets",
      "Prepare structured inputs for AI workflows",
    ],
  },
  {
    title: "Artificial Intelligence & Machine Learning",
    badge: "Open for Registration",
    difficulty: "Foundation to Applied",
    duration: "6 months · 24 weeks · ~48 sessions",
    frequency: "2 classes / week · ~144 contact hours",
    summary:
      "Progress from Python and NumPy into supervised machine learning, model evaluation, error analysis, and practical deployment.",
    outcomes: [
      "Train and evaluate ML models responsibly",
      "Conduct structured error analysis",
      "Deliver practical industry-aligned projects",
    ],
  },
  {
    title: "Applied Data Science & Computer Vision",
    badge: "Institutional & Cohort Track",
    difficulty: "Intermediate",
    duration: "3–6 months · Cohort based",
    frequency: "Live lectures + annotation labs",
    summary:
      "Hands-on experience in data cleaning, tabular analytics, Urdu/Roman Urdu NLP workflows, and computer vision evaluation.",
    outcomes: [
      "Build reproducible data cleaning pipelines",
      "Evaluate classification & detection models",
      "Contribute to supervised research datasets",
    ],
  },
];

const journeySteps = [
  { n: "01", title: "Create your account", detail: "Register as a Student or Teacher with your details." },
  { n: "02", title: "Receive approval", detail: "Verify email and complete institutional or Accountio review." },
  { n: "03", title: "Join your course", detail: "Enter your assigned batch and sequential roadmap." },
  { n: "04", title: "Attend live classes", detail: "Follow the timetable and check in with classroom QR." },
  { n: "05", title: "Complete assessments", detail: "Submit versioned deliverables and pass policy quizzes." },
  { n: "06", title: "Work on projects", detail: "Contribute to guided AI Munshi or OfficeSight tasks." },
  { n: "07", title: "Earn your certificate", detail: "Meet eligibility rules and receive a verifiable credential." },
];

const universityBenefits = [
  { title: "Dedicated Institution Workspace", detail: "Isolated student records, batches, and academic oversight per university.", icon: <Building2 className="h-4 w-4" /> },
  { title: "Student Approval Management", detail: "Review and approve student applications within your institution's scope.", icon: <ShieldCheck className="h-4 w-4" /> },
  { title: "Attendance & Progress Visibility", detail: "Monitor class attendance, assignment completion, and quiz outcomes.", icon: <BarChart3 className="h-4 w-4" /> },
  { title: "Certificate Distribution", detail: "Track allocated Accountio certificates for soft-copy and hard-copy release.", icon: <Award className="h-4 w-4" /> },
];

export default function LandingPage() {
  return (
    <div id="top" className="min-h-dvh bg-[var(--background)] text-[var(--text-primary)]">
      <LandingNavbar />

      <main>
        {/* Hero Banner + Starting Points */}
        <section className="mx-auto max-w-[1380px] px-4 pb-12 pt-5 sm:px-6 lg:px-10 lg:pt-7">
          <div className="relative overflow-hidden rounded-[28px] border border-[var(--border)] bg-[#231914] shadow-[var(--shadow-lg)] sm:rounded-[34px]">
            <div className="relative min-h-[430px] sm:min-h-[480px] lg:min-h-[520px]">
              <Image
                src="/images/hero-students.jpg"
                alt="Pakistani university students collaborating on a laptop during an AI lab session"
                fill
                priority
                sizes="(max-width: 1380px) 100vw, 1380px"
                className="object-cover object-[72%_center] sm:object-right"
              />
              {/* Editorial dark-warm gradient overlay on the left for clear text contrast */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#211712] via-[#211712]/90 to-[#211712]/25 sm:via-[#211712]/80 lg:to-transparent"
              />

              <div className="acc-hero-enter relative z-10 flex h-full max-w-2xl flex-col justify-center px-6 py-12 sm:px-10 sm:py-16 lg:px-14 lg:py-20">
                <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-orange-200">
                  <span className="h-0.5 w-6 rounded-full bg-[#EA5003]" aria-hidden="true" />
                  Accountio AI Academy
                </div>

                <h1 className="mt-4 text-4xl font-extrabold leading-[1.03] tracking-tight text-white sm:text-5xl lg:text-[62px]">
                  Learn AI.
                  <br />
                  <span className="text-[#FF7A38]">Build with it.</span>
                </h1>

                <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-zinc-200 sm:text-base">
                  Start with Python, train your first machine learning model, and gain practical
                  experience through guided industry projects including AI Munshi and OfficeSight.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <a
                    href="#programs"
                    className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-[#191817] shadow-md transition hover:bg-orange-50 active:scale-[0.99]"
                  >
                    Explore courses <ArrowRight className="h-4 w-4" />
                  </a>
                  <a
                    href="#how-it-works"
                    className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
                  >
                    How it works
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Starting Point Strip */}
          <div className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
                Choose your starting point
              </h2>
              <a
                href="#programs"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
              >
                View curriculum tracks <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="mt-3.5 grid gap-3 sm:grid-cols-3">
              {startingPoints.map((item) => (
                <a
                  key={item.title}
                  href={item.href}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{item.meta}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Programs Section */}
        <section id="programs" className="border-t border-[var(--border)] bg-[var(--surface)] py-14 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                  Structured Training Programs
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                  Built for beginners, universities, and applied engineers
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Course schedules, weekly session cadence, and progression policies adapt to each university or cohort batch.
              </p>
            </div>

            <div className="mt-8 grid snap-x snap-mandatory auto-cols-[min(85%,24rem)] grid-flow-col gap-4 overflow-x-auto pb-3 lg:grid-flow-row lg:grid-cols-3 lg:overflow-visible">
              {programs.map((program) => (
                <article
                  key={program.title}
                  className="snap-start flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--background)] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge tone="brand">{program.badge}</StatusBadge>
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        {program.difficulty}
                      </span>
                    </div>
                    <h3 className="mt-4 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                      {program.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {program.summary}
                    </p>

                    <div className="mt-4 space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-secondary)]">
                      <p className="font-semibold text-[var(--text-primary)]">{program.duration}</p>
                      <p>{program.frequency}</p>
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-[var(--text-secondary)]">
                      {program.outcomes.map((outcome) => (
                        <li key={outcome} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                          <span>{outcome}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 flex items-center gap-2.5 border-t border-[var(--border)] pt-4">
                    <Link
                      href="/auth/register"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
                    >
                      Apply or enroll <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href="/auth/signin"
                      className="inline-flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                    >
                      Sign in
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How Learning Works (7 Steps) */}
        <section id="how-it-works" className="py-14 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Transparent Academic Journey
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                How learning works from signup to verified certificate
              </h2>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {journeySteps.map((step) => (
                <div
                  key={step.n}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)]"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--primary-subtle)] text-xs font-bold text-[var(--primary-accessible)] tabular-nums">
                    {step.n}
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {step.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Learning Experience Preview */}
        <section id="experience" className="border-t border-[var(--border)] bg-[var(--surface-warm)] py-14 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            <div className="mx-auto mb-8 max-w-2xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Connected Learning Workspace
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                Designed for clarity, accountability, and practical progress
              </h2>
            </div>
            <LearningExperienceShowcase />
          </div>
        </section>

        {/* Industry Projects: AI Munshi & OfficeSight */}
        <section id="research" className="border-t border-[var(--border)] bg-[var(--surface)] py-14 lg:py-20">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Practical Industry Research
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                Connect classroom learning with applied Accountio AI products
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Learners work exclusively on approved, reviewed, and de-identified educational datasets under explicit usage permissions.
              </p>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              <article className="acc-research-card rounded-3xl border border-[var(--border)] bg-[var(--background)] p-6 sm:p-8">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                      <FileSpreadsheet className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-lg font-bold text-[var(--text-primary)]">AI Munshi</h3>
                      <p className="text-xs text-[var(--text-muted)]">Conversational Bookkeeping & Financial NLP</p>
                    </div>
                  </div>
                  <StatusBadge tone="brand">Applied NLP</StatusBadge>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Students gain practical experience preparing and evaluating financial language datasets built for Pakistani businesses.
                </p>
                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                  {[
                    "Receipt & invoice annotation",
                    "Urdu & Roman Urdu text processing",
                    "Transaction categorization",
                    "Model evaluation & error analysis",
                  ].map((cap) => (
                    <div
                      key={cap}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <Layers className="h-3.5 w-3.5 text-[var(--primary)]" />
                      {cap}
                    </div>
                  ))}
                </div>
              </article>

              <article className="acc-research-card rounded-3xl border border-[var(--border)] bg-[var(--background)] p-6 sm:p-8">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--ai-accent-bg)] text-[var(--ai-accent)]">
                      <Eye className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-lg font-bold text-[var(--text-primary)]">OfficeSight</h3>
                      <p className="text-xs text-[var(--text-muted)]">Responsible Computer Vision Research</p>
                    </div>
                  </div>
                  <StatusBadge tone="ai">Computer Vision</StatusBadge>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Students work on consented, de-identified visual datasets—keeping experimental CV research clearly separate from attendance records.
                </p>
                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                  {[
                    "Object detection annotation",
                    "Human pose & posture estimation",
                    "Occupancy & movement analysis",
                    "Dataset QA & model evaluation",
                  ].map((cap) => (
                    <div
                      key={cap}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--ai-accent)]" />
                      {cap}
                    </div>
                  ))}
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* For Universities */}
        <section id="universities" className="border-t border-[var(--border)] py-14 lg:py-20">
          <div className="mx-auto grid max-w-[1380px] items-center gap-8 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-10">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                For Universities & Partners
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                Isolated institutional workspaces built for scale across Pakistan
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                Every partner university or training institute receives its own scoped coordinator workspace with strict tenant isolation, role-based approvals, and verifiable outcomes.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/auth/signin"
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)]"
                >
                  Partner with Accountio <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/verify"
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                >
                  Verify a credential
                </Link>
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              {universityBenefits.map((benefit) => (
                <div
                  key={benefit.title}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                    {benefit.icon}
                  </span>
                  <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">
                    {benefit.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {benefit.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Inline Certificate Verification */}
        <section id="verify" className="border-t border-[var(--border)] bg-[var(--surface-warm)] py-14 lg:py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-10">
            <InlineCertificateVerifier />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-[var(--border)] py-14 lg:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-10">
            <div className="mb-8 text-center">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Frequently Asked Questions
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                Common questions about Accountio AI Academy
              </h2>
            </div>
            <LandingFaq />
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-[1380px] px-4 pb-16 sm:px-6 lg:px-10">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-[#191817] px-6 py-10 text-white shadow-[var(--shadow-lg)] sm:flex-row sm:items-center sm:px-10 lg:px-14">
            <div className="max-w-xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#FF7A38]">
                Accountio Agentic LMS
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                Start your AI learning journey.
              </h2>
              <p className="mt-2 text-sm text-zinc-300">
                Create a Student or Teacher account, or sign in to your university or administrative workspace.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                href="/auth/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#EA5003] px-5 text-sm font-semibold text-white transition hover:bg-[#D94700]"
              >
                Create account <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/auth/signin"
                className="inline-flex h-12 items-center justify-center rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white transition hover:bg-white/15"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
        <section id="tutor" className="mx-auto max-w-[1380px] px-4 pb-14 sm:px-6 lg:px-10">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h2 className="text-2xl font-bold">Munshi Tutor</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">Open the tutor from your workspace. Chat availability depends on the platform’s AI configuration.</p>
              <Link href="/auth/signin" className="mt-4 inline-flex font-semibold text-[var(--primary-accessible)] hover:underline">Sign in to your workspace</Link>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h2 className="text-2xl font-bold">Account access</h2>
              <div className="mt-3 divide-y divide-[var(--border)]">
                <details className="py-3">
                  <summary className="cursor-pointer font-semibold">Who can create an account?</summary>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">Students and teachers can apply. University coordinators and platform staff are invited.</p>
                </details>
                <details className="py-3">
                  <summary className="cursor-pointer font-semibold">How do I verify a certificate?</summary>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">Enter the certificate code on the <Link href="/verify" className="underline">verification page</Link>.</p>
                </details>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-[1380px] flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
          <div className="space-y-1">
            <AccountioLogo variant="auto" />
            <p className="text-xs text-[var(--text-muted)]">
              Accountio AI Academy · Student & Teacher self-registration · Privileged roles by invitation.
            </p>
          </div>
          <nav className="flex flex-wrap gap-5 text-xs font-semibold text-[var(--text-secondary)]">
            <a href="#programs" className="hover:text-[var(--text-primary)]">Courses</a>
            <Link href="/auth/signin" className="hover:text-[var(--text-primary)]">Sign in</Link>
            <Link href="/auth/register" className="hover:text-[var(--text-primary)]">Create account</Link>
            <Link href="/verify" className="hover:text-[var(--text-primary)]">Verify certificate</Link>
            <a href="#universities" className="hover:text-[var(--text-primary)]">For universities</a>
            <a href="https://accountio.ai" target="_blank" rel="noreferrer" className="hover:text-[var(--text-primary)]">
              accountio.ai
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
