"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, Users } from "lucide-react";
import AccountAccess from "@/app/dashboard/admin/action-center/AccountAccess";
import ActionCenter from "@/app/dashboard/admin/action-center/ActionCenter";
import { UsersAccessWorkspace } from "@/components/dashboard/UsersAccessWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";
import { AlertBanner } from "@/components/ui/primitives";

type UsersTab = "users" | "orgs" | "approvals";

export function AdminUsersHub({
  mode,
  userName = "Admin",
  userEmail = "",
  organizations = [],
  initialTab = "users",
  canManageUsers,
  canFullManageUsers = false,
  canDeleteUsers = false,
  canListUsers,
  canReadOrganizations,
  manageAccountsInActionCenter,
}: {
  mode: "demo_mock" | "supabase";
  userName?: string;
  userEmail?: string;
  organizations?: Array<{ id: string; name: string; shortCode: string }>;
  initialTab?: UsersTab;
  canManageUsers: boolean;
  canFullManageUsers?: boolean;
  canDeleteUsers?: boolean;
  canListUsers: boolean;
  canReadOrganizations: boolean;
  manageAccountsInActionCenter: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"users" | "approvals">(initialTab === "approvals" ? "approvals" : "users");

  useEffect(() => {
    if (initialTab === "orgs" && canReadOrganizations) {
      router.replace("/dashboard/admin/organizations");
    }
  }, [initialTab, canReadOrganizations, router]);

  function switchTab(next: "users" | "approvals") {
    setTab(next);
    router.replace(next === "users" ? "/dashboard/admin/users" : `/dashboard/admin/users?tab=${next}`, {
      scroll: false,
    });
  }

  const tabs: Array<{ id: "users" | "approvals"; label: string; icon: React.ReactNode }> = [
    { id: "users", label: "Users Directory", icon: <Users className="h-3.5 w-3.5" /> },
    { id: "approvals", label: "Approvals & Quiz Resets", icon: <CheckSquare className="h-3.5 w-3.5" /> },
  ];

  const useFullDelegatedWorkspace = canFullManageUsers || canDeleteUsers;

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            People &amp; Access
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Users &amp; Approvals
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manage user accounts, review applications, and process quiz reset requests within your delegated scope.
          </p>
        </div>
        <TeacherTabBar active={tab} onChange={switchTab} tabs={tabs} />
      </div>

      {tab === "users" && (
        canManageUsers ? (
          useFullDelegatedWorkspace ? (
            <UsersAccessWorkspace
              mode={mode}
              userName={userName}
              userEmail={userEmail}
              organizations={organizations}
              hideHeaderAndTabs
              delegatedAdmin
              canInviteUsers={canFullManageUsers}
              canDeleteUsers={canDeleteUsers}
            />
          ) : mode === "supabase" ? (
            <AccountAccess showDirectory={canListUsers} directoryPage />
          ) : (
            <AlertBanner tone="info">The account directory requires Supabase mode.</AlertBanner>
          )
        ) : (
          <AlertBanner tone="warning">
            You do not have permission to manage user accounts. Switch to Approvals if authorized.
          </AlertBanner>
        )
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
