import ApplicationReply from "./ApplicationReply";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, MailCheck, ShieldAlert } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { Card, StatusBadge } from "@/components/ui/primitives";
import { loadServerAuthContext } from "@/lib/auth/session";

export default async function AccountStatusPage() {
  const { context } = await loadServerAuthContext();

  const isDenied =
    context?.accountStatus === "REJECTED" || context?.accountStatus === "SUSPENDED";
  const isActive = context?.accountStatus === "ACTIVE" && context?.emailVerified;

  return (
    <div className="min-h-dvh bg-[var(--background)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <AccountioLogo subtitle="Application Status" />
          </Link>
          <Link
            href="/auth/signin"
            className="text-sm font-semibold text-[var(--primary-accessible)] hover:underline"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
        <Card className="p-6 sm:p-8 acc-animate-fade-up">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                isDenied
                  ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                  : isActive
                  ? "bg-[var(--success-bg)] text-[var(--success)]"
                  : "bg-[var(--primary-subtle)] text-[var(--primary)]"
              }`}
            >
              {isDenied ? (
                <ShieldAlert className="h-6 w-6" />
              ) : isActive ? (
                <CheckCircle2 className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
                Onboarding & Access
              </p>
              <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                Account Verification & Approval Status
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Protected academic dashboards remain locked until email verification and institutional or Accountio approval are complete.
              </p>
            </div>
          </div>

          {context ? (
            <>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <MailCheck className="h-4 w-4 text-[var(--primary)]" />
                    <span>1. Email</span>
                  </div>
                  <div className="mt-2">
                    <StatusBadge tone={context.emailVerified ? "success" : "warning"}>
                      {context.emailVerified ? "Verified" : "Pending"}
                    </StatusBadge>
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Clock className="h-4 w-4 text-[var(--primary)]" />
                    <span>2. Review</span>
                  </div>
                  <div className="mt-2">
                    <StatusBadge
                      tone={
                        context.accountStatus === "ACTIVE"
                          ? "success"
                          : isDenied
                          ? "error"
                          : "warning"
                      }
                    >
                      {context.accountStatus.replaceAll("_", " ")}
                    </StatusBadge>
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />
                    <span>3. Workspace</span>
                  </div>
                  <div className="mt-2">
                    <StatusBadge tone={isActive ? "success" : "neutral"}>
                      {isActive ? "Ready" : "Locked"}
                    </StatusBadge>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Applicant</span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {context.fullName} ({context.email})
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Requested Role</span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {context.primaryRole.replaceAll("_", " ")}
                  </span>
                </div>
              </div>

              {context.mode === "supabase" && context.emailVerified && context.accountStatus === "INFO_REQUESTED" && (
                <ApplicationReply />
              )}
              {isActive && (
                <div className="mt-5">
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                  >
                    Enter your workspace <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </>
          ) : (
            <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5 text-xs text-[var(--text-secondary)]">
              Sign in with your registered email and password to view your current application and approval status.
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
