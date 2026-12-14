import Link from "next/link";
import { Clock, ShieldAlert } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { Card, StatusBadge } from "@/components/ui/primitives";
import { loadServerAuthContext } from "@/lib/auth/session";

export default async function AccountStatusPage() {
  const { context } = await loadServerAuthContext();

  return (
    <div className="min-h-dvh bg-[var(--acc-bg)] text-[var(--acc-text-primary)]">
      <header className="border-b border-[var(--acc-border)] bg-[var(--acc-surface)]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <Link href="/">
            <AccountioLogo subtitle="Application Status" />
          </Link>
          <Link href="/auth/signin" className="text-sm font-semibold text-[#EA5003]">
            Sign In
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-14">
        <Card className="p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--acc-warm-surface)] text-[#EA5003]">
              {context?.accountStatus === "REJECTED" || context?.accountStatus === "SUSPENDED" ? (
                <ShieldAlert className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold">Account Verification & Approval Status</h1>
              <p className="text-xs text-[var(--acc-text-secondary)]">
                Protected academic dashboards remain locked until account approval is finalized.
              </p>
            </div>
          </div>

          {context ? (
            <div className="mt-6 space-y-3 rounded-xl border border-[var(--acc-border)] bg-[var(--acc-bg)] p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--acc-text-secondary)]">Applicant</span>
                <span className="font-semibold">{context.fullName} ({context.email})</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--acc-text-secondary)]">Email Verified</span>
                <StatusBadge tone={context.emailVerified ? "success" : "warning"}>
                  {context.emailVerified ? "Verified" : "Pending Verification"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--acc-text-secondary)]">Account Status</span>
                <StatusBadge
                  tone={
                    context.accountStatus === "ACTIVE"
                      ? "success"
                      : context.accountStatus === "REJECTED" || context.accountStatus === "SUSPENDED"
                      ? "error"
                      : "warning"
                  }
                >
                  {context.accountStatus}
                </StatusBadge>
              </div>
            </div>
          ) : (
            <p className="mt-6 text-xs text-[var(--acc-text-secondary)]">
              Sign in with your registered email and password to view your application progress.
            </p>
          )}
        </Card>
      </main>
    </div>
  );
}
