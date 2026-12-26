"use client";

import React, { useMemo, useState } from "react";
import { CheckSquare, Search, Shield, Users } from "lucide-react";
import ActionCenter from "@/app/dashboard/admin/action-center/ActionCenter";
import { Card, StatusBadge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export type OrgStudentRow = {
  id: string;
  fullName: string;
  email: string;
  rollOrReg: string;
  department: string;
  status: string;
};

interface OrgStudentsHubProps {
  organizationName: string;
  students: OrgStudentRow[];
  canApproveStudents: boolean;
  canResetQuizzes: boolean;
  canDistributeCerts: boolean;
  canExportReports: boolean;
}

type Tab = "approvals" | "students" | "authorities";

export function OrgStudentsHub({
  organizationName,
  students,
  canApproveStudents,
  canResetQuizzes,
  canDistributeCerts,
  canExportReports,
}: OrgStudentsHubProps) {
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return canApproveStudents ? "approvals" : "students";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "students" || tab === "authorities") return tab;
    if (tab === "approvals" && canApproveStudents) return "approvals";
    return canApproveStudents ? "approvals" : "students";
  });
  const [query, setQuery] = useState("");

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.rollOrReg.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q)
    );
  }, [query, students]);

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
            Students &amp; Approvals
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage {organizationName} student applications, active roster, and institutional authorities.
          </p>
        </div>

        <div role="tablist" aria-label="Organization students sections" className="flex flex-wrap gap-1">
          {canApproveStudents && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "approvals"}
              onClick={() => selectTab("approvals")}
              className={cn(
                "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
                activeTab === "approvals"
                  ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <CheckSquare className="h-4 w-4" />
              Approvals
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "students"}
            onClick={() => selectTab("students")}
            className={cn(
              "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
              activeTab === "students"
                ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <Users className="h-4 w-4" />
            Our Students ({students.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "authorities"}
            onClick={() => selectTab("authorities")}
            className={cn(
              "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
              activeTab === "authorities"
                ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <Shield className="h-4 w-4" />
            Assigned Authorities
          </button>
        </div>
      </div>

      {activeTab === "approvals" && canApproveStudents && (
        <ActionCenter manageAccounts={false} showAccountDirectory={false} embedded />
      )}

      {activeTab === "students" && (
        <Card className="p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Our Organization Students</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Approved and enrolled learners scoped strictly to {organizationName}.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, reg no, dept…"
                className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--text-muted)]">
              No students match your search in this institution.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-3 py-3">Registration No.</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-[var(--background)]/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--text-primary)]">{s.fullName}</p>
                        {s.email && <p className="text-[11px] text-[var(--text-muted)]">{s.email}</p>}
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">{s.rollOrReg}</td>
                      <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">{s.department}</td>
                      <td className="px-4 py-3 text-right">
                        <StatusBadge tone={s.status === "ACTIVE" ? "success" : "warning"}>
                          {s.status}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeTab === "authorities" && (
        <Card className="p-5">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Assigned Institutional Authorities
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Configured by Accountio Super Admin. Official certificate issuance remains Accountio-only.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
              <span className="font-medium text-[var(--text-primary)]">Approve Own Students</span>
              <StatusBadge tone={canApproveStudents ? "success" : "neutral"}>
                {canApproveStudents ? "Granted" : "Not Granted"}
              </StatusBadge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
              <span className="font-medium text-[var(--text-primary)]">Approve Quiz Resets</span>
              <StatusBadge tone={canResetQuizzes ? "success" : "neutral"}>
                {canResetQuizzes ? "Granted" : "Restricted to Accountio"}
              </StatusBadge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
              <span className="font-medium text-[var(--text-primary)]">Distribute Allocated Certificates</span>
              <StatusBadge tone={canDistributeCerts ? "success" : "neutral"}>
                {canDistributeCerts ? "Granted" : "Not Granted"}
              </StatusBadge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
              <span className="font-medium text-[var(--text-primary)]">Export Organization Reports</span>
              <StatusBadge tone={canExportReports ? "success" : "neutral"}>
                {canExportReports ? "Granted" : "Not Granted"}
              </StatusBadge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 sm:col-span-2">
              <span className="font-medium text-[var(--text-primary)]">Issue Official Certificates</span>
              <StatusBadge tone="error">Accountio Only</StatusBadge>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
