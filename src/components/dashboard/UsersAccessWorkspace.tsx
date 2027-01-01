"use client";

import React, { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  KeyRound,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { AlertBanner, Card, SkeletonBlock, StatusBadge, type BadgeTone } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import {
  ManageAuthoritiesPanel,
  type ManagedUserSummary,
} from "@/components/dashboard/ManageAuthoritiesPanel";
import { OrganizationsWorkspace } from "@/app/dashboard/shared/OrganizationsWorkspace";
import { CustomRolesWorkspace } from "@/components/dashboard/CustomRolesWorkspace";
import { PermissionTemplatesPanel } from "@/components/dashboard/PermissionTemplatesPanel";
import { PermissionSimulatorPanel } from "@/components/dashboard/PermissionSimulatorPanel";
import ActionCenter from "@/app/dashboard/admin/action-center/ActionCenter";
import { cn } from "@/lib/utils";

type MainTab = "users" | "orgs" | "roles" | "approvals";
type RolesSubTab = "system" | "custom" | "templates" | "simulator";

type OrgOption = { id: string; name: string; shortCode: string };

type UserDetailPayload = {
  user: {
    id: string;
    full_name: string;
    email: string;
    phone?: string | null;
    primary_role_code: string;
    account_status: string;
    email_verified: boolean;
    organization_id: string | null;
    organization_name: string;
  };
  activity: Array<{ id: string; action: string; resourceType: string; outcome: string; createdAt: string }>;
  enrollments: Array<{ id: string; courseTitle: string; batchName: string; status: string; enrolledAt: string }>;
};

const ROLE_BADGE: Record<string, BadgeTone> = {
  SUPER_ADMIN: "brand",
  ADMIN: "info",
  ORGANIZATION_COORDINATOR: "ai",
  TEACHER: "success",
  STUDENT: "neutral",
};

const SYSTEM_ROLES = [
  {
    code: "SUPER_ADMIN",
    title: "Super Admin",
    scope: "Platform Owner",
    summary: "Highest Accountio authority across institutions, policies, permission overrides, and security invariants.",
  },
  {
    code: "ADMIN",
    title: "Accountio Admin",
    scope: "Global or Scoped Operations",
    summary: "Day-to-day operations across courses, batches, enrollments, teachers, approvals, and reports as delegated by Super Admin.",
  },
  {
    code: "ORGANIZATION_COORDINATOR",
    title: "Organization Coordinator",
    scope: "Assigned Institution",
    summary: "University or partner institute representative managing student approvals, progress review, and certificate distribution.",
  },
  {
    code: "TEACHER",
    title: "Teacher",
    scope: "Assigned Batches",
    summary: "Manages lectures, assignments, grading rubrics, quizzes, QR attendance sessions, resources, and research mentorship.",
  },
  {
    code: "STUDENT",
    title: "Student",
    scope: "Enrolled Courses",
    summary: "Learns via sequential lectures, submits deliverables, attempts quizzes, scans attendance QR, and accesses Munshi Tutor.",
  },
];

const USERS_CACHE_TTL_MS = 60_000;
const usersDirectoryCache = new Map<
  string,
  { accounts: ManagedUserSummary[]; totalCount: number; nextOffset: number | null; fetchedAt: number }
>();

export function UsersAccessWorkspace({
  mode,
  userName,
  userEmail,
  initialTab = "users",
  initialRole = "",
  initialQuery = "",
  initialAction = "",
  initialApprovalType = "",
  organizations,
  hideHeaderAndTabs = false,
  delegatedAdmin = false,
  canInviteUsers = true,
  canDeleteUsers = true,
}: {
  mode: "demo_mock" | "supabase";
  userName: string;
  userEmail: string;
  initialTab?: MainTab;
  initialRole?: string;
  initialQuery?: string;
  initialAction?: string;
  initialApprovalType?: string;
  organizations: OrgOption[];
  hideHeaderAndTabs?: boolean;
  delegatedAdmin?: boolean;
  canInviteUsers?: boolean;
  canDeleteUsers?: boolean;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<MainTab>(initialTab);
  const [rolesSubTab, setRolesSubTab] = useState<RolesSubTab>("system");

  // Directory state (hydrated from short-lived cache for instant back-navigation)
  const initialCacheKey = `${userEmail}:${mode}:${initialRole}:${""}:${""}:${initialQuery}:0`;
  const initialCached = usersDirectoryCache.get(initialCacheKey);
  const initialHasCache = Boolean(initialCached && Date.now() - initialCached.fetchedAt < USERS_CACHE_TTL_MS);

  const [users, setUsers] = useState<ManagedUserSummary[]>(initialHasCache ? initialCached!.accounts : []);
  const [totalCount, setTotalCount] = useState(initialHasCache ? initialCached!.totalCount : 0);
  const [loading, setLoading] = useState(!initialHasCache);
  const [search, setSearch] = useState(initialQuery);
  const [roleFilter, setRoleFilter] = useState(initialRole);
  const [orgFilter, setOrgFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState<10 | 25 | 50>(25);
  const [nextOffset, setNextOffset] = useState<number | null>(initialHasCache ? initialCached!.nextOffset : null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkConfirmPhrase, setBulkConfirmPhrase] = useState("");
  const [bulkPassword, setBulkPassword] = useState("");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const portalMenuRef = useRef<HTMLDivElement>(null);
  const [authorityUser, setAuthorityUser] = useState<ManagedUserSummary | null>(null);
  const [focusExpiry, setFocusExpiry] = useState(false);

  // Modals
  const [addOpen, setAddOpen] = useState(initialAction === "add-user");
  const [addName, setAddName] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState<"ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">("ADMIN");
  const [addOrgId, setAddOrgId] = useState("");
  const [addPhone, setAddPhone] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRole, setBulkRole] = useState<"STUDENT" | "TEACHER" | "ORGANIZATION_COORDINATOR" | "ADMIN">("STUDENT");
  const [bulkOrgId, setBulkOrgId] = useState("");
  const [bulkCsv, setBulkCsv] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [detailDialog, setDetailDialog] = useState<{
    open: boolean;
    tab: "profile" | "activity" | "progress";
    loading: boolean;
    payload: UserDetailPayload | null;
  }>({ open: false, tab: "profile", loading: false, payload: null });

  const [actionModal, setActionModal] = useState<
    | { kind: "edit"; user: ManagedUserSummary; fullName: string; phone: string; reason: string }
    | { kind: "role"; user: ManagedUserSummary; role: string; reason: string }
    | { kind: "org"; user: ManagedUserSummary; organizationId: string; reason: string }
    | { kind: "recovery"; user: ManagedUserSummary; reason: string }
    | { kind: "suspend"; user: ManagedUserSummary; suspend: boolean; reason: string }
    | { kind: "archive"; user: ManagedUserSummary; reason: string }
    | { kind: "restore_archived"; user: ManagedUserSummary; reason: string }
    | { kind: "delete_account"; user: ManagedUserSummary; confirmEmail: string; reauthPassword: string; reason: string; previewLoading: boolean; dependencies: Record<string, number> | null; hasHistory: boolean }
    | null
  >(null);

  const [previewData, setPreviewData] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    accountName: string;
    roleCode: string;
    metrics: Array<{ label: string; value: number }>;
    pages: Array<{ route: string; label: string }>;
  }>({ open: false, loading: false, error: null, accountName: "", roleCode: "", metrics: [], pages: [] });

  const loadUsers = useCallback(async (pageOffset: number, options?: { bypassCache?: boolean; limit?: number }) => {
    const effectiveLimit = options?.limit ?? pageSize;
    const cacheKey = `${userEmail}:${mode}:${roleFilter}:${orgFilter}:${statusFilter}:${search}:${effectiveLimit}:${pageOffset}`;
    const cached = !options?.bypassCache ? usersDirectoryCache.get(cacheKey) : undefined;
    const hasFresh = Boolean(cached && Date.now() - cached.fetchedAt < USERS_CACHE_TTL_MS);

    if (hasFresh && cached) {
      setUsers(cached.accounts);
      setTotalCount(cached.totalCount);
      setNextOffset(cached.nextOffset);
      setOffset(pageOffset);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        list: "true",
        limit: String(effectiveLimit),
        offset: String(pageOffset),
      });
      if (search.trim()) params.set("q", search.trim());
      if (roleFilter) params.set("role", roleFilter);
      if (orgFilter) params.set("organizationId", orgFilter);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/v1/accounts?${params}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Unable to load users.");
      const nextAccounts = (data.accounts ?? []) as ManagedUserSummary[];
      const nextTotal = Number(data.totalCount ?? nextAccounts.length);
      const nextPageOffset = (data.nextOffset ?? null) as number | null;
      usersDirectoryCache.set(cacheKey, {
        accounts: nextAccounts,
        totalCount: nextTotal,
        nextOffset: nextPageOffset,
        fetchedAt: Date.now(),
      });
      setUsers(nextAccounts);
      setTotalCount(nextTotal);
      setNextOffset(nextPageOffset);
      setOffset(pageOffset);
    } catch (err) {
      if (!hasFresh) {
        setErrorMsg(err instanceof Error ? err.message : "Unable to load users.");
      }
    } finally {
      setLoading(false);
    }
  }, [userEmail, mode, pageSize, search, roleFilter, orgFilter, statusFilter]);

  const didMountUsersRef = useRef(false);
  useEffect(() => {
    if (activeTab !== "users") return;
    if (!didMountUsersRef.current) {
      didMountUsersRef.current = true;
      void loadUsers(0);
      return;
    }
    const timer = setTimeout(() => void loadUsers(0), 180);
    return () => clearTimeout(timer);
  }, [activeTab, search, roleFilter, orgFilter, statusFilter, pageSize, loadUsers]);

  useEffect(() => {
    if (!openMenuUserId) return;
    const closeMenu = () => {
      setOpenMenuUserId(null);
      setMenuPosition(null);
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (!menuRef.current || !menuRef.current.contains(target)) &&
        (!portalMenuRef.current || !portalMenuRef.current.contains(target))
      ) {
        closeMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", closeMenu);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", closeMenu);
    };
  }, [openMenuUserId]);

  function switchTab(next: MainTab) {
    setActiveTab(next);
    const url = next === "users" ? "/dashboard/super-admin/users" : `/dashboard/super-admin/users?tab=${next}`;
    router.replace(url, { scroll: false });
  }

  function exportCsv() {
    if (!users.length) return;
    const header = ["Name", "Email", "Role", "Organization", "Status"];
    const escape = (v: string) => `"${String(v).replaceAll('"', '""')}"`;
    const rows = users.map((u) =>
      [u.full_name, u.email, u.primary_role_code, u.organization_name, u.account_status].map(escape).join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `accountio-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function openDetailDrawer(user: ManagedUserSummary, tab: "profile" | "activity" | "progress") {
    setOpenMenuUserId(null);
    setDetailDialog({ open: true, tab, loading: true, payload: null });
    try {
      const res = await fetch(`/api/v1/accounts?detail=${encodeURIComponent(user.id)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Could not load account details.");
      setDetailDialog({ open: true, tab, loading: false, payload: data });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load user profile.");
      setDetailDialog((prev) => ({ ...prev, open: false, loading: false }));
    }
  }

  async function openWorkspacePreview(user: ManagedUserSummary) {
    setOpenMenuUserId(null);
    setPreviewData({
      open: true,
      loading: true,
      error: null,
      accountName: user.full_name,
      roleCode: user.primary_role_code,
      metrics: [],
      pages: [],
    });
    try {
      const res = await fetch("/api/v1/permissions/workspace-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, organizationId: user.organization_id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Workspace preview requires development demo mode or permission simulator.");
      setPreviewData({
        open: true,
        loading: false,
        error: null,
        accountName: data.account?.fullName ?? user.full_name,
        roleCode: data.account?.roleCode ?? user.primary_role_code,
        metrics: data.metrics ?? [],
        pages: data.accessiblePages ?? [],
      });
    } catch (err) {
      setPreviewData((p) => ({
        ...p,
        loading: false,
        error: err instanceof Error ? err.message : "Preview unavailable.",
      }));
    }
  }

  async function submitAddUser(e: FormEvent) {
    e.preventDefault();
    if (modalBusy) return;
    setModalBusy(true);
    setModalError(null);
    try {
      const res = await fetch("/api/v1/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_user",
          fullName: addName.trim(),
          email: addEmail.trim(),
          role: addRole,
          organizationId: addOrgId || null,
          phone: addPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Could not add user.");
      setNoticeMsg(data.message ?? "User added.");
      setAddOpen(false);
      setAddName("");
      setAddEmail("");
      setAddPhone("");
      setAddOrgId("");
      usersDirectoryCache.clear();
      await loadUsers(0, { bypassCache: true });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed adding user.");
    } finally {
      setModalBusy(false);
    }
  }

  async function submitActionModal(e: FormEvent) {
    e.preventDefault();
    if (!actionModal || modalBusy) return;
    setModalBusy(true);
    setModalError(null);

    try {
      if (actionModal.kind === "recovery") {
        const res = await fetch("/api/v1/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: actionModal.user.id, reason: actionModal.reason }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Recovery failed.");
        setNoticeMsg(data.message);
      } else if (actionModal.kind === "suspend") {
        const res = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: actionModal.user.id, suspend: actionModal.suspend, reason: actionModal.reason }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Could not update status.");
        setNoticeMsg(
          actionModal.suspend
            ? `${actionModal.user.full_name} was suspended.`
            : `${actionModal.user.full_name} was restored.`
        );
      } else if (actionModal.kind === "edit") {
        const res = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "edit_profile",
            target: actionModal.user.id,
            fullName: actionModal.fullName,
            phone: actionModal.phone,
            reason: actionModal.reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Profile update failed.");
        setNoticeMsg(`Updated profile for ${actionModal.fullName}.`);
      } else if (actionModal.kind === "role") {
        const res = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "change_role",
            target: actionModal.user.id,
            role: actionModal.role,
            reason: actionModal.reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Role change failed.");
        setNoticeMsg(`Updated primary role for ${actionModal.user.full_name}.`);
      } else if (actionModal.kind === "org") {
        const res = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "change_organization",
            target: actionModal.user.id,
            organizationId: actionModal.organizationId || null,
            reason: actionModal.reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Organization change failed.");
        setNoticeMsg(`Updated organization membership for ${actionModal.user.full_name}.`);
      } else if (actionModal.kind === "archive") {
        const res = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "archive",
            target: actionModal.user.id,
            reason: actionModal.reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Archive failed.");
        setNoticeMsg(`Archived ${actionModal.user.full_name} while preserving historical records.`);
      } else if (actionModal.kind === "restore_archived") {
        const res = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "restore_archived",
            target: actionModal.user.id,
            reason: actionModal.reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Restore failed.");
        setNoticeMsg(`Restored archived account for ${actionModal.user.full_name}.`);
      } else if (actionModal.kind === "delete_account") {
        const res = await fetch("/api/v1/accounts", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target: actionModal.user.id,
            confirmEmail: actionModal.confirmEmail.trim(),
            reauthPassword: actionModal.reauthPassword,
            reason: actionModal.reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? data.error ?? "Account deletion failed.");
        setNoticeMsg(
          data.anonymizedHistory
            ? `Permanently removed personal access for ${actionModal.user.full_name} while anonymizing retained academic records.`
            : `Permanently deleted ${actionModal.user.full_name} and revoked all sessions.`
        );
      }

      setActionModal(null);
      usersDirectoryCache.clear();
      await loadUsers(offset, { bypassCache: true });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setModalBusy(false);
    }
  }

  const tabs: Array<{ id: MainTab; label: string }> = [
    { id: "users", label: "All users" },
    { id: "approvals", label: "Approvals" },
  ];

  const startNum = totalCount === 0 ? 0 : offset + 1;
  const endNum = Math.min(offset + users.length, totalCount);
  const eligibleUsers = users.filter((u) => u.primary_role_code !== "SUPER_ADMIN");
  const allEligibleSelected =
    eligibleUsers.length > 0 &&
    eligibleUsers.slice(0, 25).every((u) => selectedUserIds.includes(u.id));

  async function submitBulkDelete(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedUserIds.length) return;
    setBulkDeleteBusy(true);
    setBulkDeleteError(null);
    try {
      const res = await fetch("/api/v1/accounts/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targets: selectedUserIds,
          confirmPhrase: bulkConfirmPhrase,
          reauthPassword: bulkPassword,
          reason: bulkReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Bulk delete failed.");
      const succeeded = Number(data.succeeded ?? 0);
      const failed = Number(data.failed ?? 0);
      setNoticeMsg(
        `Processed ${succeeded} user${succeeded === 1 ? "" : "s"} permanently${failed > 0 ? ` (${failed} failed)` : ""}.`
      );
      setBulkDeleteOpen(false);
      setSelectedUserIds([]);
      setBulkConfirmPhrase("");
      setBulkPassword("");
      setBulkReason("");
      usersDirectoryCache.clear();
      await loadUsers(0, { bypassCache: true });
    } catch (err) {
      setBulkDeleteError(err instanceof Error ? err.message : "Bulk delete failed.");
    } finally {
      setBulkDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      {!hideHeaderAndTabs && (
        <>
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            Users &amp; Access
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manage platform accounts, partner organizations, role authorities, and pending approvals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setAddOpen(true);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-4 w-4" /> Add user
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkError(null);
              setBulkOpen(true);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]"
          >
            <UserPlus className="h-3.5 w-3.5 text-[var(--primary)]" /> Bulk CSV invite
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={activeTab !== "users" || !users.length}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
        </div>
      </div>

      {/* Main Horizontal Tabs */}
      <div role="tablist" aria-label="Users & Access sections" className="flex flex-wrap gap-6 border-b border-[var(--border)]">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => switchTab(tab.id)}
              className={cn(
                "relative pb-3 text-[13px] font-semibold transition-colors",
                isActive
                  ? "text-[var(--primary-accessible)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--primary)]" />
              )}
            </button>
          );
        })}
      </div>
        </>
      )}

      {noticeMsg && <AlertBanner tone="success">{noticeMsg}</AlertBanner>}
      {errorMsg && <AlertBanner tone="error" role="alert">{errorMsg}</AlertBanner>}

      {/* TAB 1: ALL USERS + SLIDE-OVER MANAGE AUTHORITIES */}
      {activeTab === "users" && (
        <div className="grid grid-cols-1 gap-5 acc-animate-fade-up">
          <Card className="overflow-visible p-4 sm:p-5">
            {/* Filters Row */}
            <div className="grid gap-2.5 pb-4 sm:grid-cols-[minmax(200px,1fr)_165px_185px_160px_auto]">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search users by name or email..."
                  aria-label="Search users by name or email"
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              >
                <option value="">Role: All roles</option>
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="ADMIN">Accountio Admin</option>
                <option value="ORGANIZATION_COORDINATOR">Organization Coordinator</option>
                <option value="TEACHER">Teacher</option>
                <option value="STUDENT">Student</option>
              </select>

              <select
                aria-label="Filter by organization"
                value={orgFilter}
                onChange={(e) => setOrgFilter(e.target.value)}
                className="h-10 max-w-[200px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              >
                <option value="">Organization: All</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              >
                <option value="">Status: All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="ARCHIVED">Archived</option>
              </select>

              {(search || roleFilter || orgFilter || statusFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setRoleFilter("");
                    setOrgFilter("");
                    setStatusFilter("");
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--primary)] hover:text-[var(--primary-accessible)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Compact action bar when embedded */}
            {hideHeaderAndTabs && (
              <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
                {canInviteUsers && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setAddOpen(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add user
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkError(null);
                        setBulkOpen(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-[var(--primary)]" /> Bulk CSV invite
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={exportCsv}
                  disabled={!users.length}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" /> Export
                </button>
              </div>
            )}

            {/* Bulk Selection Bar */}
            {canDeleteUsers && selectedUserIds.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {selectedUserIds.length} user{selectedUserIds.length === 1 ? "" : "s"} selected (max 25)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds([])}
                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkDeleteError(null);
                      setBulkConfirmPhrase("");
                      setBulkPassword("");
                      setBulkReason("");
                      setBulkDeleteOpen(true);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--danger)] px-3 font-semibold text-white hover:opacity-90"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete selected permanently
                  </button>
                </div>
              </div>
            )}

            {/* Users Table */}
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[680px] text-left text-[13px]">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="w-10 px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all eligible users on page"
                        checked={allEligibleSelected}
                        disabled={eligibleUsers.length === 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedUserIds(eligibleUsers.slice(0, 25).map((u) => u.id));
                          } else {
                            setSelectedUserIds([]);
                          }
                        }}
                        className="h-4 w-4 rounded accent-[var(--primary)]"
                      />
                    </th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Organization</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={`skeleton-${idx}`}>
                        <td className="px-3 py-3.5"><SkeletonBlock className="h-4 w-4 rounded" /></td>
                        <td className="px-4 py-3.5"><SkeletonBlock className="h-8 w-44 rounded-lg" /></td>
                        <td className="px-4 py-3.5"><SkeletonBlock className="h-6 w-24 rounded-full" /></td>
                        <td className="px-4 py-3.5"><SkeletonBlock className="h-4 w-28 rounded" /></td>
                        <td className="px-4 py-3.5"><SkeletonBlock className="h-6 w-16 rounded-full" /></td>
                        <td className="px-4 py-3.5 text-right"><SkeletonBlock className="ml-auto h-7 w-16 rounded-lg" /></td>
                      </tr>
                    ))
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                        No users match your current filters.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const initials =
                        u.full_name
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase() || "U";
                      const isOwner = u.primary_role_code === "SUPER_ADMIN";
                      const menuOpen = openMenuUserId === u.id;
                      const isSelected = selectedUserIds.includes(u.id);
                      return (
                        <tr
                          key={u.id}
                          className={cn(
                            "transition-colors hover:bg-[var(--background)]/75",
                            authorityUser?.id === u.id && "bg-[var(--primary-soft)]/50",
                            isSelected && "bg-[var(--danger-bg)]/40"
                          )}
                        >
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${u.full_name}`}
                              disabled={isOwner || (!isSelected && selectedUserIds.length >= 25)}
                              checked={isSelected}
                              title={isOwner ? "Protected owner account" : "Select user for bulk action"}
                              onChange={(e) => {
                                setSelectedUserIds((prev) =>
                                  e.target.checked
                                    ? prev.length < 25
                                      ? [...prev, u.id]
                                      : prev
                                    : prev.filter((id) => id !== u.id)
                                );
                              }}
                              className="h-4 w-4 rounded accent-[var(--primary)] disabled:opacity-35"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-xs font-bold text-[var(--text-primary)]">
                                {initials}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[var(--text-primary)]">{u.full_name}</p>
                                <p className="truncate text-xs text-[var(--text-muted)]">{u.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge tone={ROLE_BADGE[u.primary_role_code] ?? "neutral"}>
                              {u.primary_role_code.replaceAll("_", " ")}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {u.organization_name}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              dot
                              tone={
                                u.account_status === "ACTIVE"
                                  ? "success"
                                  : u.account_status === "SUSPENDED"
                                  ? "error"
                                  : "neutral"
                              }
                            >
                              {u.account_status === "ACTIVE"
                                ? "Active"
                                : u.account_status === "SUSPENDED"
                                ? "Suspended"
                                : "Archived"}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div ref={menuOpen ? menuRef : undefined} className="inline-block text-left">
                              <button
                                type="button"
                                onClick={(event) => {
                                  if (menuOpen) {
                                    setOpenMenuUserId(null);
                                    setMenuPosition(null);
                                    return;
                                  }
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  const spaceBelow = window.innerHeight - rect.bottom - 12;
                                  const spaceAbove = rect.top - 12;
                                  const flipUp = spaceBelow < 320 && spaceAbove > spaceBelow;
                                  const maxHeight = Math.max(180, Math.min(420, (flipUp ? spaceAbove : spaceBelow) - 8));
                                  setMenuPosition({
                                    ...(flipUp
                                      ? { bottom: window.innerHeight - rect.top + 6 }
                                      : { top: rect.bottom + 6 }),
                                    right: Math.max(12, window.innerWidth - rect.right),
                                    maxHeight,
                                  });
                                  setOpenMenuUserId(u.id);
                                }}
                                aria-expanded={menuOpen}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]/40"
                              >
                                <span>Manage</span>
                                <ChevronDown className={cn("h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150", menuOpen && "rotate-180 text-[var(--primary)]")} />
                              </button>

                              {menuOpen &&
                                menuPosition &&
                                typeof document !== "undefined" &&
                                createPortal(
                                  <div
                                    ref={portalMenuRef}
                                    style={{
                                      top: menuPosition.top,
                                      bottom: menuPosition.bottom,
                                      right: menuPosition.right,
                                      maxHeight: menuPosition.maxHeight,
                                    }}
                                    className="acc-scroll fixed z-[70] w-56 overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-xs shadow-[var(--shadow-float)] acc-animate-scale-in"
                                  >
                                  <button
                                    type="button"
                                    onClick={() => void openDetailDrawer(u, "profile")}
                                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                  >
                                    <UserCheck className="h-3.5 w-3.5 text-[var(--text-muted)]" /> View profile
                                  </button>
                                  {!isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuUserId(null);
                                        setModalError(null);
                                        setActionModal({ kind: "edit", user: u, fullName: u.full_name, phone: "", reason: "" });
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                    >
                                      <Edit3 className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Edit account
                                    </button>
                                  )}
                                  {!delegatedAdmin && !isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuUserId(null);
                                        setFocusExpiry(false);
                                        setAuthorityUser(u);
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-left font-semibold text-[var(--primary-accessible)]"
                                    >
                                      <Shield className="h-3.5 w-3.5" /> Manage authorities
                                    </button>
                                  )}
                                  {!isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuUserId(null);
                                        setModalError(null);
                                        setActionModal({ kind: "role", user: u, role: u.primary_role_code, reason: "" });
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                    >
                                      <Users className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Change role
                                    </button>
                                  )}
                                  {!isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuUserId(null);
                                        setModalError(null);
                                        setActionModal({ kind: "org", user: u, organizationId: u.organization_id ?? "", reason: "" });
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                    >
                                      <Building2 className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Change organization
                                    </button>
                                  )}
                                  {!isOwner && u.account_status === "ACTIVE" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuUserId(null);
                                        setModalError(null);
                                        setActionModal({ kind: "recovery", user: u, reason: "" });
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                    >
                                      <KeyRound className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Reset password
                                    </button>
                                  )}
                                  {!delegatedAdmin && !isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuUserId(null);
                                        setFocusExpiry(true);
                                        setAuthorityUser(u);
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                    >
                                      <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Temporary access
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void openDetailDrawer(u, "activity")}
                                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                  >
                                    <Activity className="h-3.5 w-3.5 text-[var(--text-muted)]" /> View activity
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void openDetailDrawer(u, "progress")}
                                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                  >
                                    <BookOpen className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Academic progress
                                  </button>
                                  {!delegatedAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => void openWorkspacePreview(u)}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--primary-soft)]"
                                    >
                                      <Eye className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Workspace preview
                                    </button>
                                  )}
                                  {!isOwner && u.account_status !== "ARCHIVED" && (
                                    <>
                                      <div className="my-1 border-t border-[var(--border)]" />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuUserId(null);
                                          setModalError(null);
                                          setActionModal({
                                            kind: "suspend",
                                            user: u,
                                            suspend: u.account_status === "ACTIVE",
                                            reason: "",
                                          });
                                        }}
                                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--warning-bg)]"
                                      >
                                        {u.account_status === "ACTIVE" ? (
                                          <>
                                            <PauseCircle className="h-3.5 w-3.5 text-[var(--warning)]" /> Suspend
                                          </>
                                        ) : (
                                          <>
                                            <RotateCcw className="h-3.5 w-3.5 text-[var(--success)]" /> Restore
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuUserId(null);
                                          setModalError(null);
                                          setActionModal({ kind: "archive", user: u, reason: "" });
                                        }}
                                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                                      >
                                        <Archive className="h-3.5 w-3.5" /> Archive
                                      </button>
                                    </>
                                  )}
                                  {!isOwner && u.account_status === "ARCHIVED" && (
                                    <>
                                      <div className="my-1 border-t border-[var(--border)]" />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuUserId(null);
                                          setModalError(null);
                                          setActionModal({ kind: "restore_archived", user: u, reason: "" });
                                        }}
                                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium hover:bg-[var(--success-bg)]"
                                      >
                                        <RotateCcw className="h-3.5 w-3.5 text-[var(--success)]" /> Restore archived
                                      </button>
                                    </>
                                  )}
                                  {canDeleteUsers && !isOwner && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setOpenMenuUserId(null);
                                        setModalError(null);
                                        setActionModal({
                                          kind: "delete_account",
                                          user: u,
                                          confirmEmail: "",
                                          reauthPassword: "",
                                          reason: "",
                                          previewLoading: true,
                                          dependencies: null,
                                          hasHistory: false,
                                        });
                                        try {
                                          const r = await fetch(`/api/v1/accounts?deletePreview=${encodeURIComponent(u.id)}`, { cache: "no-store" });
                                          const d = await r.json();
                                          if (!r.ok) throw new Error(d.message ?? "Could not inspect dependencies.");
                                          setActionModal((curr) =>
                                            curr?.kind === "delete_account"
                                              ? { ...curr, previewLoading: false, dependencies: d.dependencies, hasHistory: Boolean(d.hasRetainedAcademicHistory) }
                                              : curr
                                          );
                                        } catch (err) {
                                          setModalError(err instanceof Error ? err.message : "Could not inspect dependencies.");
                                          setActionModal((curr) => (curr?.kind === "delete_account" ? { ...curr, previewLoading: false } : curr));
                                        }
                                      }}
                                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" /> Permanently delete
                                    </button>
                                  )}
                                  </div>,
                                  document.body
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
              <span className="tabular-nums">
                Showing {startNum}–{endNum} of {totalCount} users
              </span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Users per page"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value) as 10 | 25 | 50)}
                  className="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs font-medium"
                >
                  <option value={10}>10 per page</option>
                  <option value={25}>25 per page</option>
                  <option value={50}>50 per page</option>
                </select>
                <button
                  type="button"
                  disabled={loading || offset === 0}
                  onClick={() => void loadUsers(Math.max(0, offset - pageSize))}
                  aria-label="Previous page"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-[var(--primary-subtle)] px-2.5 font-bold text-[var(--primary-accessible)] tabular-nums">
                  {Math.floor(offset / pageSize) + 1}
                </span>
                <button
                  type="button"
                  disabled={loading || nextOffset === null}
                  onClick={() => nextOffset !== null && void loadUsers(nextOffset)}
                  aria-label="Next page"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </Card>

          {/* Slide-Over Manage Authorities Drawer */}
          {authorityUser && (
            <div
              className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px]"
              onClick={(e) => {
                if (e.target === e.currentTarget) setAuthorityUser(null);
              }}
            >
              <div className="h-full w-full max-w-[540px] p-3 sm:p-4 acc-animate-slide-right">
                <ManageAuthoritiesPanel
                  key={authorityUser.id}
                  user={authorityUser}
                  organizations={organizations}
                  mode={mode}
                  focusExpiry={focusExpiry}
                  onClose={() => setAuthorityUser(null)}
                  onSaved={() => void loadUsers(offset)}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ORGANIZATIONS */}
      {activeTab === "orgs" && (
        <OrganizationsWorkspace
          mode={mode}
          embedded
          autoOpenCreate={initialAction === "create-org"}
        />
      )}

      {/* TAB 3: ROLES & PERMISSIONS */}
      {activeTab === "roles" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2">
            {(
              [
                ["system", "System roles"],
                ["custom", "Custom roles"],
                ["templates", "Permission templates"],
                ["simulator", "Permission simulator"],
              ] as Array<[RolesSubTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRolesSubTab(id)}
                className={cn(
                  "rounded-xl px-3.5 py-2 text-xs font-semibold transition",
                  rolesSubTab === id
                    ? "bg-[var(--primary-subtle)] text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {rolesSubTab === "system" && (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {SYSTEM_ROLES.map((sr) => (
                <Card key={sr.code} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">{sr.title}</h3>
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">{sr.scope}</p>
                    </div>
                    <StatusBadge tone={ROLE_BADGE[sr.code] ?? "neutral"}>{sr.code}</StatusBadge>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">{sr.summary}</p>
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setRoleFilter(sr.code);
                        switchTab("users");
                      }}
                      className="font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Filter directory →
                    </button>
                    <button
                      type="button"
                      onClick={() => setRolesSubTab("simulator")}
                      className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Simulate access
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {rolesSubTab === "custom" && (
            <CustomRolesWorkspace
              embedded
              userName={userName}
              userEmail={userEmail}
              isDemoMode={mode === "demo_mock"}
            />
          )}

          {rolesSubTab === "templates" && <PermissionTemplatesPanel embedded />}
          {rolesSubTab === "simulator" && <PermissionSimulatorPanel mode={mode} />}
        </div>
      )}

      {/* TAB 4: APPROVALS */}
      {activeTab === "approvals" && (
        <ActionCenter
          embedded
          manageAccounts={false}
          showAccountDirectory={false}
          initialTypeFilter={initialApprovalType}
        />
      )}

      {/* BULK CSV INVITE MODAL */}
      <Dialog
        open={bulkOpen}
        onClose={() => !bulkBusy && setBulkOpen(false)}
        title="Bulk CSV user invite"
        description="Onboard a cohort of students, teachers, or coordinators in one step. Format: Full Name, email, phone (optional)."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBulkBusy(true);
            setBulkError(null);
            try {
              const rows = bulkCsv
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => line.split(",").map((cell) => cell.replace(/^"|"$/g, "").trim()))
                .filter((cells, idx) => !(idx === 0 && (cells[1] ?? "").toLowerCase() === "email"))
                .map((cells) => ({
                  fullName: cells[0] ?? "",
                  email: (cells[1] ?? "").toLowerCase(),
                  phone: cells[2] ?? "",
                }))
                .filter((r) => r.fullName.length >= 2 && r.email.includes("@"));
              if (!rows.length) {
                throw new Error("Add at least one valid row: Full Name, email@domain.com");
              }
              if (bulkRole === "ORGANIZATION_COORDINATOR" && !bulkOrgId) {
                throw new Error("Select an active organization for Organization Coordinators.");
              }
              let created = 0;
              let existing = 0;
              let failed = 0;
              for (const row of rows.slice(0, 100)) {
                const res = await fetch("/api/v1/accounts", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "create_user",
                    fullName: row.fullName,
                    email: row.email,
                    role: bulkRole,
                    organizationId: bulkRole === "ADMIN" ? null : (bulkOrgId || null),
                    phone: row.phone,
                  }),
                });
                if (res.status === 201) created += 1;
                else if (res.status === 200 || res.status === 409) existing += 1;
                else failed += 1;
              }
              setNoticeMsg(
                `Bulk invite complete: ${created} invited${existing ? `, ${existing} already existed` : ""}${failed ? `, ${failed} failed` : ""}.`
              );
              setBulkOpen(false);
              setBulkCsv("");
              await loadUsers(0, { bypassCache: true });
            } catch (err) {
              setBulkError(err instanceof Error ? err.message : "Bulk invite failed.");
            } finally {
              setBulkBusy(false);
            }
          }}
          className="space-y-3.5 text-xs"
        >
          {bulkError && <AlertBanner tone="error" role="alert">{bulkError}</AlertBanner>}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="acc-form-field">
              Role
              <select value={bulkRole} onChange={(e) => setBulkRole(e.target.value as typeof bulkRole)}>
                <option value="STUDENT">Student</option>
                <option value="TEACHER">Teacher</option>
                <option value="ORGANIZATION_COORDINATOR">Organization Coordinator</option>
                <option value="ADMIN">Accountio Admin</option>
              </select>
            </label>
            {bulkRole !== "ADMIN" && (
              <label className="acc-form-field">
                Organization {bulkRole === "ORGANIZATION_COORDINATOR" ? "(required)" : "(optional)"}
                <select
                  required={bulkRole === "ORGANIZATION_COORDINATOR"}
                  value={bulkOrgId}
                  onChange={(e) => setBulkOrgId(e.target.value)}
                >
                  <option value="">Platform / Independent</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.shortCode})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">CSV rows (max 100 per batch)</span>
            <label className="cursor-pointer rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--primary)]">
              Upload .csv file
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={async (e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) setBulkCsv(await file.text());
                }}
              />
            </label>
          </div>

          <textarea
            required
            rows={6}
            value={bulkCsv}
            onChange={(e) => setBulkCsv(e.target.value)}
            placeholder={"Ayesha Khan, ayesha@uaf.edu.pk, +923001234567\nBilal Ahmed, bilal@uaf.edu.pk"}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-[11px]"
          />

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => setBulkOpen(false)}
              className="h-9 rounded-xl border border-[var(--border)] px-3.5 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={bulkBusy || !bulkCsv.trim()}
              className="h-9 rounded-xl bg-[var(--primary)] px-4 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {bulkBusy ? "Inviting…" : "Send bulk invites"}
            </button>
          </div>
        </form>
      </Dialog>

      {/* ADD USER MODAL */}
      <Dialog
        open={addOpen}
        onClose={() => !modalBusy && setAddOpen(false)}
        title="Add or invite user"
        description={
          mode === "supabase"
            ? "Admins and Organization Coordinators receive secure Supabase invitation emails without plaintext passwords."
            : "Provision a user into the local persistent demo store with audit logging."
        }
      >
        <form onSubmit={submitAddUser} className="space-y-3.5 text-xs">
          {modalError && <AlertBanner tone="error" role="alert">{modalError}</AlertBanner>}

          <label className="acc-form-field">
            Full name
            <input required minLength={2} maxLength={255} value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Dr. Ayesha Tariq" />
          </label>
          <label className="acc-form-field">
            Email address
            <input required type="email" maxLength={254} value={addEmail} onChange={(e) => setAddEmail(e.target.value)} placeholder="name@institution.edu.pk" />
          </label>
          <label className="acc-form-field">
            Primary role
            <select value={addRole} onChange={(e) => setAddRole(e.target.value as typeof addRole)}>
              <option value="ADMIN">Accountio Admin</option>
              <option value="ORGANIZATION_COORDINATOR">Organization Coordinator</option>
              <option value="TEACHER">Teacher</option>
              <option value="STUDENT">Student</option>
            </select>
          </label>

          {addRole !== "ADMIN" && (
            <label className="acc-form-field">
              Organization {addRole === "ORGANIZATION_COORDINATOR" ? "(required)" : "(optional)"}
              <select
                required={addRole === "ORGANIZATION_COORDINATOR"}
                value={addOrgId}
                onChange={(e) => setAddOrgId(e.target.value)}
              >
                <option value="">Platform / Independent</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.shortCode})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="acc-form-field">
            Phone (optional)
            <input maxLength={40} value={addPhone} onChange={(e) => setAddPhone(e.target.value)} placeholder="+92 300 0000000" />
          </label>

          {mode === "supabase" && (addRole === "TEACHER" || addRole === "STUDENT") && (
            <AlertBanner tone="info">
              In Supabase mode, Teachers and Students register via{" "}
              <Link href="/auth/register" className="font-bold underline">
                Self-Registration
              </Link>{" "}
              and verify their email before appearing in the Approvals queue.
            </AlertBanner>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" disabled={modalBusy} onClick={() => setAddOpen(false)} className="rounded-xl border border-[var(--border)] px-4 py-2 font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={modalBusy} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50">
              <UserPlus className="h-3.5 w-3.5" /> {modalBusy ? "Submitting…" : mode === "supabase" ? "Send invite" : "Create user"}
            </button>
          </div>
        </form>
      </Dialog>

      {/* USER PROFILE / ACTIVITY / PROGRESS DIALOG */}
      <Dialog
        open={detailDialog.open}
        onClose={() => setDetailDialog((p) => ({ ...p, open: false }))}
        title={detailDialog.payload?.user.full_name ?? "User details"}
        description={detailDialog.payload?.user.email ?? "Loading account details…"}
        maxWidth="max-w-2xl"
      >
        {detailDialog.loading || !detailDialog.payload ? (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">Loading account details…</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex gap-3 border-b border-[var(--border)]">
              {(["profile", "activity", "progress"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDetailDialog((p) => ({ ...p, tab: t }))}
                  className={cn(
                    "pb-2.5 font-semibold capitalize",
                    detailDialog.tab === t ? "border-b-2 border-[var(--primary)] text-[var(--primary-accessible)]" : "text-[var(--text-muted)]"
                  )}
                >
                  {t === "progress" ? "Academic progress" : t}
                </button>
              ))}
            </div>

            {detailDialog.tab === "profile" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Primary role</p>
                  <p className="mt-1 font-bold">{detailDialog.payload.user.primary_role_code.replaceAll("_", " ")}</p>
                </div>
                <div className="rounded-xl border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Organization</p>
                  <p className="mt-1 font-bold">{detailDialog.payload.user.organization_name}</p>
                </div>
                <div className="rounded-xl border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Status</p>
                  <p className="mt-1 font-bold">{detailDialog.payload.user.account_status}</p>
                </div>
                <div className="rounded-xl border border-[var(--border)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Email verification</p>
                  <p className="mt-1 font-bold">{detailDialog.payload.user.email_verified ? "Verified" : "Unverified"}</p>
                </div>
              </div>
            )}

            {detailDialog.tab === "activity" && (
              <div className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)]">
                {detailDialog.payload.activity.length ? (
                  detailDialog.payload.activity.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div>
                        <p className="font-mono font-semibold">{item.action}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{item.resourceType}</p>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="p-6 text-center text-[var(--text-muted)]">No audited activity recorded for this user yet.</p>
                )}
              </div>
            )}

            {detailDialog.tab === "progress" && (
              <div className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)]">
                {detailDialog.payload.enrollments.length ? (
                  detailDialog.payload.enrollments.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div>
                        <p className="font-semibold">{e.courseTitle}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{e.batchName}</p>
                      </div>
                      <StatusBadge tone="brand">{e.status}</StatusBadge>
                    </div>
                  ))
                ) : (
                  <p className="p-6 text-center text-[var(--text-muted)]">No student course enrollments recorded for this account.</p>
                )}
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* MANAGE ACTION MODAL (Edit / Role / Org / Password Recovery / Suspend / Archive) */}
      <Dialog
        open={Boolean(actionModal)}
        onClose={() => !modalBusy && setActionModal(null)}
        title={
          actionModal?.kind === "edit"
            ? `Edit account: ${actionModal.user.full_name}`
            : actionModal?.kind === "role"
            ? `Change role: ${actionModal.user.full_name}`
            : actionModal?.kind === "org"
            ? `Change organization: ${actionModal.user.full_name}`
            : actionModal?.kind === "recovery"
            ? `Initiate password recovery: ${actionModal.user.full_name}`
            : actionModal?.kind === "suspend"
            ? `${actionModal.suspend ? "Suspend" : "Restore"} ${actionModal.user.full_name}`
            : actionModal?.kind === "archive"
            ? `Archive ${actionModal.user.full_name}`
            : actionModal?.kind === "restore_archived"
            ? `Restore archived account: ${actionModal.user.full_name}`
            : actionModal?.kind === "delete_account"
            ? `Permanently delete ${actionModal.user.full_name}`
            : "Account action"
        }
      >
        {actionModal && (
          <form onSubmit={submitActionModal} className="space-y-3.5 text-xs">
            {modalError && <AlertBanner tone="error" role="alert">{modalError}</AlertBanner>}

            {actionModal.kind === "edit" && (
              <>
                <label className="acc-form-field">
                  Full name
                  <input
                    required
                    minLength={2}
                    maxLength={255}
                    value={actionModal.fullName}
                    onChange={(e) => setActionModal({ ...actionModal, fullName: e.target.value })}
                  />
                </label>
                <label className="acc-form-field">
                  Phone
                  <input
                    maxLength={40}
                    value={actionModal.phone}
                    onChange={(e) => setActionModal({ ...actionModal, phone: e.target.value })}
                  />
                </label>
              </>
            )}

            {actionModal.kind === "role" && (
              <label className="acc-form-field">
                New primary role
                <select
                  value={actionModal.role}
                  onChange={(e) => setActionModal({ ...actionModal, role: e.target.value })}
                >
                  <option value="ADMIN">Accountio Admin</option>
                  <option value="ORGANIZATION_COORDINATOR">Organization Coordinator</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="STUDENT">Student</option>
                </select>
              </label>
            )}

            {actionModal.kind === "org" && (
              <label className="acc-form-field">
                Organization assignment
                <select
                  value={actionModal.organizationId}
                  onChange={(e) => setActionModal({ ...actionModal, organizationId: e.target.value })}
                >
                  <option value="">Accountio (Platform / Independent)</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.shortCode})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {actionModal.kind === "recovery" && (
              <AlertBanner tone="info">
                Password hashes are never viewed or exposed. Initiating recovery triggers an audited Supabase reset link to {actionModal.user.email}.
              </AlertBanner>
            )}

            {actionModal.kind === "archive" && (
              <AlertBanner tone="warning">
                Archiving disables sign-in while preserving all historical submissions, attendance, grades, and certificates.
              </AlertBanner>
            )}

            {actionModal.kind === "delete_account" && (
              <div className="space-y-3">
                <AlertBanner tone="error">
                  Permanent deletion revokes Auth identity, sessions, and permission overrides.
                  {actionModal.hasHistory
                    ? " Retained academic records (enrollments, grades, submissions, attendance, research, certificates) will be anonymized to preserve academic audit history."
                    : " No dependent academic history was found; the profile will be permanently removed."}
                </AlertBanner>
                {actionModal.previewLoading ? (
                  <p className="text-[var(--text-muted)]">Calculating dependent records…</p>
                ) : actionModal.dependencies ? (
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                    {Object.entries(actionModal.dependencies).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span className="capitalize text-[var(--text-secondary)]">{k.replace(/([A-Z])/g, " $1")}</span>
                        <b className="tabular-nums">{v}</b>
                      </div>
                    ))}
                  </div>
                ) : null}
                <label className="acc-form-field">
                  Type {actionModal.user.email} to confirm permanent deletion
                  <input
                    required
                    type="email"
                    value={actionModal.confirmEmail}
                    onChange={(e) => setActionModal({ ...actionModal, confirmEmail: e.target.value })}
                    placeholder={actionModal.user.email}
                  />
                </label>
                <label className="acc-form-field">
                  Reauthenticate: Enter your current Super Admin password
                  <input
                    required
                    type="password"
                    minLength={8}
                    autoComplete="current-password"
                    value={actionModal.reauthPassword}
                    onChange={(e) => setActionModal({ ...actionModal, reauthPassword: e.target.value })}
                    placeholder="Current Super Admin password"
                  />
                </label>
              </div>
            )}

            <label className="acc-form-field">
              Audit reason (minimum 5 characters)
              <textarea
                required
                minLength={5}
                maxLength={500}
                rows={3}
                value={actionModal.reason}
                onChange={(e) => setActionModal({ ...actionModal, reason: e.target.value })}
                placeholder="Document why this change is being performed…"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={modalBusy} onClick={() => setActionModal(null)} className="rounded-xl border border-[var(--border)] px-4 py-2 font-semibold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalBusy}
                className={cn(
                  "rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50",
                  actionModal.kind === "archive" ||
                    actionModal.kind === "delete_account" ||
                    (actionModal.kind === "suspend" && actionModal.suspend)
                    ? "bg-[var(--danger)] hover:opacity-90"
                    : "bg-[var(--primary)] hover:bg-[var(--primary-hover)]"
                )}
              >
                {modalBusy
                  ? "Applying…"
                  : actionModal.kind === "delete_account"
                  ? "Permanently delete"
                  : "Confirm change"}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      {/* BULK DELETE MODAL */}
      <Dialog
        open={bulkDeleteOpen}
        onClose={() => !bulkDeleteBusy && setBulkDeleteOpen(false)}
        title={`Permanently delete ${selectedUserIds.length} user${selectedUserIds.length === 1 ? "" : "s"}`}
        description="Auth identities and sessions will be revoked. Users with academic or audit history are anonymized to preserve integrity."
      >
        <form onSubmit={(e) => void submitBulkDelete(e)} className="space-y-3.5 text-xs">
          {bulkDeleteError && <AlertBanner tone="error" role="alert">{bulkDeleteError}</AlertBanner>}

          <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
            {users
              .filter((u) => selectedUserIds.includes(u.id))
              .map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-[var(--text-primary)]">{u.full_name}</span>
                  <span className="truncate text-[var(--text-muted)]">{u.email}</span>
                </div>
              ))}
          </div>

          <label className="acc-form-field">
            Type {`DELETE ${selectedUserIds.length} USER${selectedUserIds.length === 1 ? "" : "S"}`} to confirm
            <input
              required
              value={bulkConfirmPhrase}
              onChange={(e) => setBulkConfirmPhrase(e.target.value)}
              placeholder={`DELETE ${selectedUserIds.length} USER${selectedUserIds.length === 1 ? "" : "S"}`}
            />
          </label>

          <label className="acc-form-field">
            Reauthenticate: Enter your current Super Admin password
            <input
              required
              type="password"
              minLength={8}
              autoComplete="current-password"
              value={bulkPassword}
              onChange={(e) => setBulkPassword(e.target.value)}
              placeholder="Current Super Admin password"
            />
          </label>

          <label className="acc-form-field">
            Audit reason (minimum 5 characters)
            <textarea
              required
              minLength={5}
              maxLength={500}
              rows={2}
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              placeholder="Document why these accounts are being permanently deleted…"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={bulkDeleteBusy}
              onClick={() => setBulkDeleteOpen(false)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={bulkDeleteBusy}
              className="rounded-xl bg-[var(--danger)] px-4 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {bulkDeleteBusy ? "Deleting…" : `Delete ${selectedUserIds.length} permanently`}
            </button>
          </div>
        </form>
      </Dialog>

      {/* READ-ONLY WORKSPACE PREVIEW */}
      <Dialog
        open={previewData.open}
        onClose={() => setPreviewData((p) => ({ ...p, open: false }))}
        title={`Workspace preview: ${previewData.accountName}`}
        description={`Read-only effective view as ${previewData.roleCode.replaceAll("_", " ")}`}
      >
        <div className="space-y-4 text-xs">
          {previewData.loading ? (
            <p className="py-6 text-center text-[var(--text-muted)]">Simulating effective workspace…</p>
          ) : previewData.error ? (
            <AlertBanner tone="warning">{previewData.error}</AlertBanner>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                {previewData.metrics.map((m) => (
                  <div key={m.label} className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">{m.label}</p>
                    <p className="mt-1 text-lg font-bold tabular-nums">{m.value}</p>
                  </div>
                ))}
              </div>
              <div>
                <p className="mb-2 font-bold">Accessible routes</p>
                <div className="flex flex-wrap gap-1.5">
                  {previewData.pages.map((p) => (
                    <StatusBadge key={p.route} tone="neutral">{p.label}</StatusBadge>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </Dialog>
    </div>
  );
}
