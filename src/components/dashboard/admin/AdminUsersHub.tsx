"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CheckSquare, Users } from "lucide-react";
import AccountAccess from "@/app/dashboard/admin/action-center/AccountAccess";
import ActionCenter from "@/app/dashboard/admin/action-center/ActionCenter";
import { OrganizationsWorkspace } from "@/app/dashboard/shared/OrganizationsWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";
import { AlertBanner } from "@/components/ui/primitives";

type UsersTab = "users" | "orgs" | "approvals";

export function AdminUsersHub({
  mode,
  initialTab = "users",
  canManageUsers,
  canListUsers,
  canReadOrganizations,
  manageAccountsInActionCenter,
}: {
  mode: "demo_mock" | "supabase";
  initialTab?: UsersTab;
  canManageUsers: boolean;
  canListUsers: boolean;
  canReadOrganizations: boolean;
  manageAccountsInActionCenter: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<UsersTab>(initialTab);

  function switchTab(next: UsersTab) {
    setTab(next);
    router.replace(next === "users" ? "/dashboard/admin/users" : `/dashboard/admin/users?tab=${next}`, {
      scroll: false,
    });
  }

  const tabs: Array<{ id: UsersTab; label: string; icon: React.ReactNode }> = [
    { id: "users", label: "Users Directory", icon: <Users className="h-3.5 w-3.5" /> },
    ...(canReadOrganizations
      ? [{ id: "orgs" as const, label: "Organizations", icon: <Building2 className="h-3.5 w-3.5" /> }]
      : []),
    { id: "approvals", label: "Approvals & Quiz Resets", icon: <CheckSquare className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Users &amp; Institutions
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Users &amp; Organizations
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manage accounts, partner institutions, applications, and quiz reset approvals within your delegated scope.
          </p>
        </div>
        <TeacherTabBar active={tab} onChange={switchTab} tabs={tabs} />
      </div>

      {tab === "users" && (
        canManageUsers ? (
          mode === "supabase" ? (
            <AccountAccess showDirectory={canListUsers} directoryPage />
          ) : (
            <AlertBanner tone="info">The account directory requires Supabase mode.</AlertBanner>
          )
        ) : (
          <AlertBanner tone="warning">
            You do not have permission to manage user accounts. Switch to Approvals or Organizations if authorized.
          </AlertBanner>
        )
      )}

      {tab === "orgs" && canReadOrganizations && (
        <OrganizationsWorkspace mode={mode} readOnly />
      )}

      {tab === "approvals" && (
        <ActionCenter
          manageAccounts={manageAccountsInActionCenter}
          showAccountDirectory={canListUsers && mode === "supabase"}
        />
      )}
    </div>
  );
}
