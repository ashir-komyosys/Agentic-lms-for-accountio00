import React from "react";
import Link from "next/link";
import { ArrowLeft, QrCode, ShieldCheck, Sparkles } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";

interface AuthSplitShellProps {
  eyebrow?: string;
  headline: string;
  description: string;
  children: React.ReactNode;
}

export function AuthSplitShell({
  eyebrow = "Accountio AI Academy",
  headline,
  description,
  children,
}: AuthSplitShellProps) {
  return (
    <main className="min-h-dvh bg-[var(--surface)] text-[var(--text-primary)]">
      {/* Mobile Header */}
      <header className="flex h-16 items-center justify-between border-b border-[var(--border)] px-4 sm:px-6 lg:hidden">
        <Link href="/" aria-label="Accountio home">
          <AccountioLogo variant="auto" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Home
        </Link>
      </header>

      <div className="mx-auto grid min-h-dvh max-w-[1440px] lg:grid-cols-[0.92fr_1.08fr] lg:gap-8 lg:p-6">
        {/* Left Dark Charcoal Brand Panel */}
        <aside className="relative hidden overflow-hidden rounded-[28px] bg-[#191817] p-10 text-white shadow-[var(--shadow-lg)] lg:flex lg:flex-col lg:justify-between">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_55%_45%,rgba(234,80,3,0.22),transparent_62%)]"
          />
          <div className="relative z-10 flex items-center justify-between">
            <Link href="/" aria-label="Accountio home">
              <AccountioLogo variant="dark-bg" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-zinc-300 backdrop-blur-xs transition hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to academy
            </Link>
          </div>

          {/* Parametric Orange Wave SVG Artwork + Floating Ecosystem Badges */}
          <div
            className="pointer-events-none relative my-auto flex items-center justify-center py-8"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 520 340"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full max-w-[480px] opacity-95"
            >
              <defs>
                <linearGradient id="accWaveGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FF9633" />
                  <stop offset="55%" stopColor="#EA5003" />
                  <stop offset="100%" stopColor="#7A2400" />
                </linearGradient>
              </defs>
              {Array.from({ length: 24 }, (_, idx) => {
                const offset = idx * 8.5;
                return (
                  <path
                    key={idx}
                    d={`M ${-40 + offset * 0.6} ${230 - offset * 0.35} C ${110 + offset * 0.8} ${
                      30 + offset * 0.9
                    }, ${290 - offset * 0.5} ${310 - offset * 0.7}, ${540 - offset * 0.4} ${
                      110 + offset * 0.45
                    }`}
                    stroke="url(#accWaveGrad)"
                    strokeWidth="1.35"
                    strokeOpacity={0.22 + (idx / 24) * 0.62}
                  />
                );
              })}
            </svg>

            <div className="acc-float-slow absolute left-2 top-8 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-[#FF7A38]" />
              <span>Munshi AI Tutor · Online</span>
            </div>
            <div className="acc-float-delayed absolute right-2 top-20 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md">
              <QrCode className="h-3.5 w-3.5 text-emerald-400" />
              <span>Dynamic QR Attendance</span>
            </div>
            <div className="acc-float-slow absolute bottom-6 left-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
              <span>5-Role Secure Workspaces</span>
            </div>
          </div>

          <div className="relative z-10 max-w-md">
            <div className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-300">
              <span className="h-0.5 w-6 rounded-full bg-[#EA5003]" aria-hidden="true" />
              {eyebrow}
            </div>
            <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-white xl:text-4xl">
              {headline}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">{description}</p>
            <p className="mt-4 text-[11px] font-medium text-zinc-500">
              Trusted by partner universities across Pakistan
            </p>
          </div>
        </aside>

        {/* Right Form Panel */}
        <section className="flex flex-col items-center justify-center px-4 py-8 sm:px-8 lg:px-12">
          <div className="w-full max-w-[460px] acc-animate-fade-up">{children}</div>
        </section>
      </div>
    </main>
  );
}
