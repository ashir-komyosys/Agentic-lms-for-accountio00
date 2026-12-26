"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Award, Download, Megaphone } from "lucide-react";
import { ReportsWorkspace } from "@/app/dashboard/shared/ReportsWorkspace";
import { CertificatesWorkspace } from "@/app/dashboard/shared/CertificatesWorkspace";
import { AnnouncementsWorkspace } from "@/app/dashboard/shared/AnnouncementsWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type ReportsTab = "reports" | "certificates" | "announcements";

export function AdminReportsHub({ initialTab = "reports" }: { initialTab?: ReportsTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<ReportsTab>(initialTab);

  function switchTab(next: ReportsTab) {
    setTab(next);
    router.replace(
      next === "reports" ? "/dashboard/admin/reports" : `/dashboard/admin/reports?tab=${next}`,
      { scroll: false }
    );
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Credentials &amp; Reporting
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Reports &amp; Certificates
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Generate institutional exports, prepare eligible certificates, and publish announcements.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "reports", label: "Reports & Exports", icon: <Download className="h-3.5 w-3.5" /> },
            { id: "certificates", label: "Certificates", icon: <Award className="h-3.5 w-3.5" /> },
            { id: "announcements", label: "Announcements", icon: <Megaphone className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "reports" && <ReportsWorkspace role="ADMIN" />}
      {tab === "certificates" && <CertificatesWorkspace role="ADMIN" />}
      {tab === "announcements" && <AnnouncementsWorkspace role="ADMIN" />}
    </div>
  );
}
