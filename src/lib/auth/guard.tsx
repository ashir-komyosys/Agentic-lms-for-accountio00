import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { loadServerAuthContext, type ServerAuthContext } from "@/lib/auth/session";
import { Card } from "@/components/ui/primitives";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import type { AppRoleCode } from "@/types/domain";

export async function requireRoleWorkspace(
  allowedRoles: AppRoleCode[]
): Promise<{ context: ServerAuthContext } | { unconfigured: React.ReactNode }> {
  const { context, errorCode } = await loadServerAuthContext();

  if (errorCode === "NOT_CONFIGURED") {
    return {
      unconfigured: (
        <div className="min-h-dvh bg-[var(--acc-bg)] p-6 flex items-center justify-center">
          <Card className="max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <AccountioLogo subtitle="Configuration Required" />
              <AlertTriangle className="h-5 w-5 text-[#D97706]" />
            </div>
            <h1 className="text-lg font-bold">Supabase Environment Not Configured</h1>
            <p className="text-xs text-[var(--acc-text-secondary)] leading-relaxed">
              Accountio Agentic LMS enforces strict backend authentication and PostgreSQL Row Level
              Security. Demo or mock fallbacks are disabled when Supabase credentials are absent.
            </p>
            <div className="rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] p-3 text-xs font-mono space-y-1">
              <p>1. Copy .env.example to .env.local</p>
              <p>2. Set NEXT_PUBLIC_SUPABASE_URL &amp; NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</p>
              <p>3. Set SUPABASE_SECRET_KEY &amp; QR_SIGNING_SECRET</p>
              <p>4. Run migrations in supabase/migrations/</p>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <Link
                href="/"
                className="rounded-lg border border-[var(--acc-border)] px-3.5 py-2 text-xs font-semibold"
              >
                Back to Home
              </Link>
              <Link
                href="/api/v1/health"
                className="rounded-lg bg-[#EA5003] px-3.5 py-2 text-xs font-semibold text-white"
              >
                Check Health Endpoint
              </Link>
            </div>
          </Card>
        </div>
      ),
    };
  }

  if (errorCode === "UNAUTHENTICATED" || !context) {
    redirect("/auth/signin");
  }

  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    redirect("/auth/status");
  }

  const hasAllowedRole =
    context.primaryRole === "SUPER_ADMIN" ||
    allowedRoles.includes(context.primaryRole) ||
    context.assignedRoles.some((r) => allowedRoles.includes(r.roleCode));

  if (!hasAllowedRole) {
    redirect("/auth/status");
  }

  return { context };
}
