import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Code2,
  Cpu,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import {
  InlineCertificateVerifier,
  LandingFaq,
  LandingNavbar,
  LearningExperienceShowcase,
  Reveal,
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
    meta: "AI Munshi & OfficeSight labs",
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
    featured: false,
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
    title: "AI & Machine Learning",
    badge: "Most Popular",
    difficulty: "Foundation to Applied",
    featured: true,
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
    title: "Data Science & Computer Vision",
    badge: "Cohort Track",
    difficulty: "Intermediate",
    featured: false,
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
  { n: "01", title: "Create & verify", detail: "Register as a Student or Teacher and complete institutional approval." },
  { n: "02", title: "Sequential learning", detail: "Follow your batch roadmap with live classes and dynamic QR attendance." },
  { n: "03", title: "Projects & AI Tutor", detail: "Submit versioned labs, get rubric feedback, and ask Munshi Tutor." },
  { n: "04", title: "Verified certificate", detail: "Meet eligibility rules and receive a publicly verifiable credential." },
];

const universityBenefits = [
  { title: "Dedicated Institution Workspace", detail: "Isolated student records, batches, and oversight per university.", icon: <Building2 className="h-4 w-4" /> },
  { title: "Student Approval Management", detail: "Review and approve student applications within your institution's scope.", icon: <ShieldCheck className="h-4 w-4" /> },
  { title: "Attendance & Progress", detail: "Monitor class attendance, assignment completion, and quiz outcomes.", icon: <BarChart3 className="h-4 w-4" /> },
  { title: "Certificate Distribution", detail: "Track allocated certificates for soft-copy and hard-copy release.", icon: <Award className="h-4 w-4" /> },
];

export default function LandingPage() {
  return (
    <div id="top" className="min-h-dvh bg-[var(--background)] text-[var(--text-primary)]">
      <LandingNavbar />

      <main>
        {/* 1. Hero Banner + Floating Micro-Badges + Starting Points */}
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
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#211712] via-[#211712]/90 to-[#211712]/25 sm:via-[#211712]/80 lg:to-transparent"
              />

              <div className="acc-hero-enter relative z-10 flex h-full max-w-2xl flex-col justify-center px-6 py-12 sm:px-10 sm:py-16 lg:px-14 lg:py-20">
                <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-orange-200">
                  <span className="h-0.5 w-6 rounded-full bg-[#EA5003]" aria-hidden="true" />
                  Accountio AI Academy
                </div>

                <h1 className="mt-4 text-4xl font-extrabold leading-[1.03] tracking-tight text-white sm:text-5xl lg:text-[60px]">
                  Learn AI.
                  <br />
                  <span className="text-[#FF7A38]">Build Real Products.</span>
                </h1>

                <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-zinc-200 sm:text-base">
                  Master Python, Machine Learning, and Applied AI through structured cohorts, live QR
                  attendance, and Munshi AI Tutor.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <a
                    href="#programs"
                    className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#EA5003] px-5 text-sm font-bold text-white shadow-md transition hover:bg-[#D94700] active:scale-[0.99]"
                  >
                    Explore programs <ArrowRight className="h-4 w-4" />
                  </a>
                  <a
                    href="#how-it-works"
                    className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
                  >
                    How it works
                  </a>
                </div>
              </div>

              {/* Floating Feature Pills on Desktop */}
              <div className="pointer-events-none relative z-10 hidden px-10 pb-8 lg:flex lg:items-center lg:gap-3">
                <div className="acc-float-slow inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#1A0D00]/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
                  <Calendar className="h-3.5 w-3.5 text-[#FF7A38]" />
                  <span>3–6 Month Cohorts</span>
                </div>
                <div className="acc-float-delayed inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#1A0D00]/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
                  <QrCode className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Live QR Attendance</span>
                </div>
                <div className="acc-float-slow inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#1A0D00]/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
                  <Award className="h-3.5 w-3.5 text-amber-300" />
                  <span>Verified Certificates</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {startingPoints.map((item) => (
              <a
                key={item.title}
                href={item.href}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${item.tone}`}>
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">{item.title}</p>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{item.meta}</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
              </a>
            ))}
          </div>
        </section>

        {/* 2. Programs Built for Real Careers */}
        <section id="programs" className="border-t border-[var(--border)] bg-[var(--surface)] py-14 lg:py-20">
          <Reveal className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                  Structured Training Programs
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                  Programs built for real careers
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Course schedules, weekly session cadence, and progression policies adapt to each university or cohort batch.
              </p>
            </div>

            <div className="mt-8 grid gap-5 lg:grid-cols-3">
              {programs.map((program) => (
                <article
                  key={program.title}
                  className={`flex flex-col justify-between rounded-2xl border bg-[var(--background)] p-6 transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-md)] ${
                    program.featured
                      ? "border-t-4 border-t-[#EA5003] border-[var(--primary)]/35 bg-[var(--surface)] shadow-[var(--shadow-sm)]"
                      : "border-[var(--border)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge tone={program.featured ? "brand" : "neutral"}>{program.badge}</StatusBadge>
                      <span className="text-xs font-medium text-[var(--text-muted)]">{program.difficulty}</span>
                    </div>
                    <h3 className="mt-4 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                      {program.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {program.summary}
                    </p>

                    <div className="mt-4 space-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-secondary)]">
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
          </Reveal>
        </section>

        {/* 3. Connected Platform Showcase + 4-Step Journey */}
        <section id="how-it-works" className="border-t border-[var(--border)] bg-[var(--surface-warm)] py-14 lg:py-20">
          <Reveal className="mx-auto max-w-[1380px] space-y-10 px-4 sm:px-6 lg:px-10">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Connected Learning Workspace
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                One connected platform from signup to certificate
              </h2>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {journeySteps.map((step) => (
                <div
                  key={step.n}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--primary-subtle)] text-xs font-bold text-[var(--primary-accessible)] tabular-nums">
                    {step.n}
                  </span>
                  <h3 className="mt-2.5 text-sm font-bold text-[var(--text-primary)]">{step.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{step.detail}</p>
                </div>
              ))}
            </div>

            <LearningExperienceShowcase />
          </Reveal>
        </section>

        {/* 4. Applied Research & Universities Split */}
        <section id="research" className="border-t border-[var(--border)] bg-[var(--surface)] py-14 lg:py-20">
          <Reveal className="mx-auto grid max-w-[1380px] gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-10">
            {/* Left: AI Munshi & OfficeSight */}
            <div className="space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                  Practical Industry Research
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                  Applied Accountio AI products
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Learners work exclusively on approved, reviewed, and de-identified educational datasets.
                </p>
              </div>

              <div className="space-y-4">
                <article className="acc-research-card rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                        <FileSpreadsheet className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-[var(--text-primary)]">AI Munshi</h3>
                        <p className="text-xs text-[var(--text-muted)]">Conversational Bookkeeping &amp; Financial NLP</p>
                      </div>
                    </div>
                    <StatusBadge tone="brand">Applied NLP</StatusBadge>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Prepare and evaluate Urdu/Roman Urdu financial language datasets, receipt OCR, and transaction categorization.
                  </p>
                </article>

                <article className="acc-research-card rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ai-accent-bg)] text-[var(--ai-accent)]">
                        <Eye className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-[var(--text-primary)]">OfficeSight</h3>
                        <p className="text-xs text-[var(--text-muted)]">Responsible Computer Vision Research</p>
                      </div>
                    </div>
                    <StatusBadge tone="ai">Computer Vision</StatusBadge>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Annotate consented, de-identified visual datasets for object detection, pose estimation, and model QA.
                  </p>
                </article>
              </div>
            </div>

            {/* Right: For Universities */}
            <div id="universities" className="space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                  For Universities &amp; Partners
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                  Built for institutions across Pakistan
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Scoped coordinator workspaces with strict tenant isolation, role-based approvals, and verifiable outcomes.
                </p>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {universityBenefits.map((benefit) => (
                  <div
                    key={benefit.title}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/35 hover:shadow-[var(--shadow-sm)]"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                      {benefit.icon}
                    </span>
                    <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">{benefit.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{benefit.detail}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/auth/signin"
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
                >
                  Partner with Accountio <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/verify"
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                >
                  Verify a credential
                </Link>
              </div>
            </div>
          </Reveal>
        </section>

        {/* 5. Certificate Verification & FAQ */}
        <section id="verify" className="border-t border-[var(--border)] bg-[var(--surface-warm)] py-14 lg:py-16">
          <Reveal className="mx-auto max-w-4xl space-y-12 px-4 sm:px-6 lg:px-10">
            <InlineCertificateVerifier />

            <div id="faq">
              <div className="mb-6 text-center">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                  Frequently Asked Questions
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
                  Common questions about Accountio AI Academy
                </h2>
              </div>
              <LandingFaq />
            </div>
          </Reveal>
        </section>

        {/* 6. Unified Dark CTA & Footer */}
        <section className="bg-[#191817] text-white">
          <div className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-10 lg:py-14">
            <div className="flex flex-col items-start justify-between gap-6 border-b border-white/10 pb-10 sm:flex-row sm:items-center">
              <div className="max-w-xl">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#FF7A38]">
                  Accountio Agentic LMS
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                  Start your AI learning journey today.
                </h2>
                <p className="mt-2 text-sm text-zinc-300">
                  Create a Student or Teacher account, or sign in to your university workspace.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-3">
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

            <footer className="flex flex-col gap-5 pt-8 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <AccountioLogo variant="dark-bg" />
                <p className="text-xs text-zinc-400">
                  Accountio AI Academy · Student &amp; Teacher self-registration · Privileged roles by invitation.
                </p>
              </div>
              <nav className="flex flex-wrap gap-5 text-xs font-semibold text-zinc-300">
                <a href="#programs" className="hover:text-white">Programs</a>
                <Link href="/auth/signin" className="hover:text-white">Sign in</Link>
                <Link href="/auth/register" className="hover:text-white">Create account</Link>
                <Link href="/verify" className="hover:text-white">Verify certificate</Link>
                <a href="#universities" className="hover:text-white">Universities</a>
                <a href="https://accountio.ai" target="_blank" rel="noreferrer" className="hover:text-white">
                  accountio.ai
                </a>
              </nav>
            </footer>
          </div>
        </section>
      </main>
    </div>
  );
}
