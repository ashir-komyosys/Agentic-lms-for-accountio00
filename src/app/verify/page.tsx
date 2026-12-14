"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, Search, ShieldAlert } from "lucide-react";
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
    <div className="min-h-dvh bg-[var(--acc-bg)] text-[var(--acc-text-primary)]">
      <header className="border-b border-[var(--acc-border)] bg-[var(--acc-surface)]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Link href="/">
            <AccountioLogo subtitle="Certificate Verification" />
          </Link>
          <Link href="/auth/signin" className="text-sm font-semibold text-[#EA5003] hover:underline">
            Sign In
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-12">
        <Card className="p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--acc-warm-surface)] text-[#EA5003]">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Public Certificate Verification</h1>
              <p className="text-xs text-[var(--acc-text-secondary)]">
                Verify official certificates issued by Accountio AI Academy.
              </p>
            </div>
          </div>

          <form onSubmit={handleVerify} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--acc-text-secondary)]" />
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter Certificate ID (e.g. ACC-CERT-2026-0001)"
                className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] py-2.5 pl-9 pr-3 text-sm focus:border-[#EA5003] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-[#EA5003] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D94700] disabled:opacity-60"
            >
              {loading ? "Verifying..." : "Verify"}
            </button>
          </form>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="mt-6 rounded-xl border border-[var(--acc-border)] bg-[var(--acc-bg)] p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`h-5 w-5 ${
                      result.valid ? "text-[#16A34A]" : "text-[#DC2626]"
                    }`}
                  />
                  <span className="font-bold text-sm">
                    {result.valid ? "Verified Authentic Certificate" : "Certificate Revoked or Inactive"}
                  </span>
                </div>
                <StatusBadge tone={result.valid ? "success" : "error"}>
                  {result.certificate.status}
                </StatusBadge>
              </div>

              <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[var(--acc-text-secondary)]">Recipient</dt>
                  <dd className="mt-0.5 font-semibold">{result.certificate.recipientName}</dd>
                </div>
                <div>
                  <dt className="text-[var(--acc-text-secondary)]">Partner Organization</dt>
                  <dd className="mt-0.5 font-semibold">
                    {result.certificate.organizationName ?? "Independent Learner"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--acc-text-secondary)]">Program / Course</dt>
                  <dd className="mt-0.5 font-semibold">{result.certificate.courseTitle}</dd>
                </div>
                <div>
                  <dt className="text-[var(--acc-text-secondary)]">Training Hours</dt>
                  <dd className="mt-0.5 font-semibold">
                    {result.certificate.duration} ({result.certificate.trainingHours} hrs)
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--acc-text-secondary)]">Official Issuer</dt>
                  <dd className="mt-0.5 font-semibold">{result.certificate.issuedBy}</dd>
                </div>
                <div>
                  <dt className="text-[var(--acc-text-secondary)]">Completion Date</dt>
                  <dd className="mt-0.5 font-semibold">{result.certificate.completionDate}</dd>
                </div>
              </dl>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
