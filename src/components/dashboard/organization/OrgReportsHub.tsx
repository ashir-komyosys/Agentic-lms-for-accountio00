"use client";

import React, { useState } from "react";
import { Award, Download } from "lucide-react";
import { CertificatesWorkspace } from "@/app/dashboard/shared/CertificatesWorkspace";
import { ReportsWorkspace } from "@/app/dashboard/shared/ReportsWorkspace";
import { cn } from "@/lib/utils";

type Tab = "reports" | "certificates";

export function OrgReportsHub({
  isDemoMode = false,
  canExportReports = true,
  canDistributeCerts = true,
}: {
  isDemoMode?: boolean;
  canExportReports?: boolean;
  canDistributeCerts?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return canExportReports ? "reports" : "certificates";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "certificates" && canDistributeCerts) return "certificates";
    return canExportReports ? "reports" : "certificates";
  });

  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
            Reports &amp; Certificates
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Export organization-scoped academic reports and manage allocated certificates.
          </p>
        </div>

        <div role="tablist" aria-label="Organization reports and certificates" className="flex flex-wrap gap-1">
          {canExportReports && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "reports"}
              onClick={() => selectTab("reports")}
              className={cn(
                "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
                activeTab === "reports"
                  ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <Download className="h-4 w-4" />
              Reports &amp; Exports
            </button>
          )}
          {canDistributeCerts && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "certificates"}
              onClick={() => selectTab("certificates")}
              className={cn(
                "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
                activeTab === "certificates"
                  ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <Award className="h-4 w-4" />
              Certificate Distribution
            </button>
          )}
        </div>
      </div>

      {activeTab === "reports" && canExportReports && (
        <ReportsWorkspace role="ORGANIZATION_COORDINATOR" demo={isDemoMode} />
      )}
      {activeTab === "certificates" && canDistributeCerts && (
        <CertificatesWorkspace role="ORGANIZATION_COORDINATOR" />
      )}
    </div>
  );
}
