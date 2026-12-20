"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Award, CheckCircle2, Search, ShieldAlert } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { Card, StatusBadge } from "@/components/ui/primitives";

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
  issuedAt: string | null;
  revokedAt: string | null;
}

export default function VerifyCertificatePage() {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ valid: boolean; certificate: VerifiedCert } | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`/api/v1/certificates/verify?code=${encodeURIComponent(code.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Unable to verify certificate.");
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
    <div className="min-h-dvh bg-[var(--background)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <AccountioLogo subtitle="Certificate Verification" />
          </Link>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </Link>
            <Link
              href="/auth/signin"
              className="rounded-xl bg-[var(--primary)] px-3.5 py-2 text-white hover:bg-[var(--primary-hover)]"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <Card className="p-6 sm:p-8 acc-animate-fade-up">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)]">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Public Registry
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">
                Public Certificate Verification
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Verify official credentials issued by Accountio AI Academy. Only minimal public credential metadata is disclosed.
              </p>
            </div>
          </div>

          <form onSubmit={handleVerify} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter Certificate ID (e.g. ACC-CERT-2026-0001)"
                aria-label="Certificate ID"
                className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-10 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="h-11 rounded-xl bg-[var(--primary)] px-6 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
            >
              {loading ? "Verifying…" : "Verify"}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-bg)] p-3.5 text-xs text-[var(--danger)]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5 acc-animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`h-5 w-5 ${
                      result.valid ? "text-[var(--success)]" : "text-[var(--danger)]"
                    }`}
                  />
                  <span className="text-sm font-bold">
                    {result.valid
                      ? "Verified Authentic Certificate"
                      : "Certificate Revoked or Inactive"}
                  </span>
                </div>
                <StatusBadge tone={result.valid ? "success" : "error"}>
                  {result.certificate.status}
                </StatusBadge>
              </div>

              <dl className="mt-4 grid gap-3.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--text-muted)]">Recipient</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    {result.certificate.recipientName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Partner Organization</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    {result.certificate.organizationName ?? "Independent Learner"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Program / Course</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    {result.certificate.courseTitle}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Training Hours</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                    {result.certificate.duration} ({result.certificate.trainingHours} hrs)
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Official Issuer</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    {result.certificate.issuedBy}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Completion Date</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                    {result.certificate.completionDate}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
