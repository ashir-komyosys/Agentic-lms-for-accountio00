"use client";

import React, { useState } from "react";
import { LifeBuoy, Settings } from "lucide-react";
import { SupportWorkspace } from "@/app/dashboard/shared/SupportWorkspace";
import { UserSettingsWorkspace } from "@/components/dashboard/UserSettingsWorkspace";
import { cn } from "@/lib/utils";

type Tab = "profile" | "support";

export function OrgSettingsHub() {
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "profile";
    return new URLSearchParams(window.location.search).get("tab") === "support" ? "support" : "profile";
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
            Settings &amp; Support
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage your coordinator profile, security preferences, and institutional support requests.
          </p>
        </div>

        <div role="tablist" aria-label="Organization settings and support" className="flex flex-wrap gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "profile"}
            onClick={() => selectTab("profile")}
            className={cn(
              "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
              activeTab === "profile"
                ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <Settings className="h-4 w-4" />
            Profile &amp; Settings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "support"}
            onClick={() => selectTab("support")}
            className={cn(
              "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
              activeTab === "support"
                ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <LifeBuoy className="h-4 w-4" />
            Support Requests
          </button>
        </div>
      </div>

      {activeTab === "profile" ? (
        <UserSettingsWorkspace roleLabel="Organization Coordinator" />
      ) : (
        <SupportWorkspace role="ORGANIZATION_COORDINATOR" />
      )}
    </div>
  );
}
