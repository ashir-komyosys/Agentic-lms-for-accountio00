"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { ReportsWorkspace } from "@/app/dashboard/shared/ReportsWorkspace";

type ReportsTab = "reports" | "certificates" | "announcements";

export function AdminReportsHub({ initialTab = "reports" }: { initialTab?: ReportsTab }) {
  const router = useRouter();

  useEffect(() => {
    if (initialTab === "certificates") {
      router.replace("/dashboard/admin/certificates");
    } else if (initialTab === "announcements") {
      router.replace("/dashboard/admin/announcements");
    }
  }, [initialTab, router]);

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Credentials &amp; Reporting
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Reports &amp; Exports
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Generate institutional exports for enrollments, attendance, assessments, and project contributions.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
          <Download className="h-3.5 w-3.5 text-[var(--primary)]" />
          <span>CSV &amp; Institutional Exports</span>
        </div>
      </div>

      <ReportsWorkspace role="ADMIN" />
    </div>
  );
}
