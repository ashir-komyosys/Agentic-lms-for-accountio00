"use client";

import { AcademicPermissions } from "./AcademicPermissions";
import React, { useEffect, useState } from "react";
import { Check, Eye, Search, Shield } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { UsersAccessWorkspace } from "@/components/dashboard/UsersAccessWorkspace";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

interface SimulationResult {
  userId: string;
  accountStatus: string;
  organizationId: string | null;
  effectivePermissions: Array<{
    key: string;
    allowed: boolean;
    matchedRule: string;
    reason: string;
  }>;
  accessiblePages: Array<{ route: string; label: string }>;
}

interface WorkspacePreviewResult {
  readOnly: true;
  impersonatesAccount: false;
  consequentialActionsEnabled: false;
  account: {
    id: string;
    fullName: string;
    roleCode: string;
    accountStatus: string;
    organizationName: string | null;
  };
  metrics: Array<{ label: string; value: number }>;
  accessiblePages: Array<{ route: string; label: string }>;
}

export default function PermissionSimulatorPage() {
  const [userId, setUserId] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [matrixFilter, setMatrixFilter] = useState("");
  const [workspacePreview, setWorkspacePreview] = useState<WorkspacePreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<
    Array<{
      id: string;
      fullName: string;
      email: string;
      role: string;
      organizationId: string | null;
    }>
  >([]);
  const [isDemoMode, setIsDemoMode] = useState<boolean | null>(null);
  const [viewer, setViewer] = useState({ fullName: "", email: "" });
  const [permissionKey, setPermissionKey] = useState("reports.export");
  const [userChangeReason, setUserChangeReason] = useState("");
  const [effect, setEffect] = useState<"ALLOW" | "DENY" | "INHERIT">("ALLOW");
  const [expiresAt, setExpiresAt] = useState("");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [targetRole, setTargetRole] = useState("ADMIN");
  const [rolePermissionKey, setRolePermissionKey] = useState("reports.export");
  const [roleEffect, setRoleEffect] = useState<"ALLOW" | "DENY" | "INHERIT">("ALLOW");
  const [roleOrganizationId, setRoleOrganizationId] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [hubTab, setHubTab] = useState<"matrix" | "override">("matrix");
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string; shortCode: string }>>([]);

  useEffect(() => {
    fetch("/api/v1/auth/session", { cache: "no-store" }).then(async response => {
      if (response.ok) setViewer((await response.json()).user);
    }).catch(() => setError("Unable to read your session."));
    fetch("/api/v1/organizations", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = Array.isArray(data?.organizations) ? data.organizations : [];
        setOrganizations(
          list
            .filter((o: { status?: string }) => !o.status || o.status === "ACTIVE")
            .map((o: { id: string; name: string; shortCode?: string; short_code?: string }) => ({
              id: o.id,
              name: o.name,
              shortCode: o.shortCode ?? o.short_code ?? "",
            }))
        );
      })
      .catch(() => {});
    fetch("/api/v1/demo/session")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        setIsDemoMode(false);
        if (data?.enabled && data.mockModeActive && Array.isArray(data.accounts)) {
          setDemoAccounts(data.accounts);
          setIsDemoMode(true);
          if (data.accounts[0]) {
            setUserId(data.accounts[0].id);
            setOrganizationId(data.accounts[0].organizationId ?? "");
          }
        }
      })
      .catch(() => setIsDemoMode(false));
  }, []);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/v1/permissions/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: userId.trim(),
          organizationId: organizationId.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Unable to simulate permissions.");
      } else {
        setResult(data.simulation);
      }
    } catch {
      setError("Network error running simulation.");
    } finally {
      setLoading(false);
    }
  };

  const handleWorkspacePreview = async () => {
    if (!userId) return;
    setPreviewLoading(true);
    setPreviewError(null);
    setWorkspacePreview(null);
    try {
      const response = await fetch("/api/v1/permissions/workspace-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: userId.trim(),
          organizationId: organizationId.trim() || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Unable to preview this workspace.");
      }
      setWorkspacePreview(data);
    } catch (cause) {
      setPreviewError(cause instanceof Error ? cause.message : "Unable to preview this workspace.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePermissionChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    try {
      const res = await fetch("/api/v1/permissions/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          permissionKey,
          effect,
          organizationId: organizationId || null,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
          reason: userChangeReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Unable to update access.");
      setSaveMessage(
        `${permissionKey}: ${
          effect === "INHERIT" ? "inherited access restored" : `${effect.toLowerCase()} saved`
        }.`
      );
      setUserChangeReason("");
      await handleSimulate({ preventDefault() {} } as React.FormEvent);
    } catch (cause) {
      setSaveMessage(cause instanceof Error ? cause.message : "Unable to update access.");
    }
  };

  const handleRolePermissionChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    try {
      const res = await fetch("/api/v1/permissions/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleCode: targetRole,
          organizationId: roleOrganizationId || null,
          permissionKey: rolePermissionKey,
          effect: roleEffect,
          reason: changeReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Unable to update role access.");
      setSaveMessage(
        `${targetRole.replaceAll("_", " ")} · ${rolePermissionKey}: ${roleEffect.toLowerCase()} saved.`
      );
      setChangeReason("");
    } catch (cause) {
      setSaveMessage(cause instanceof Error ? cause.message : "Unable to update role access.");
    }
  };

  const filteredPermissions = (result?.effectivePermissions ?? []).filter((perm) =>
    `${perm.key} ${perm.reason} ${perm.matchedRule}`.toLowerCase().includes(matrixFilter.toLowerCase())
  );

  return (
    <AppShell
      roleLabel="Super Admin · Roles & Permissions"
      roleCode="SUPER_ADMIN"
      userName={viewer.fullName || "Super Admin"}
      userEmail={viewer.email}
      isDemoMode={isDemoMode === true}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[
        { label: "Super Admin", href: "/dashboard/super-admin" },
        { label: "Roles & Permissions" },
      ]}
    >
      <div className="space-y-5 acc-animate-fade-up">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            Roles &amp; Permissions
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Configure role authorities, custom roles, permission templates, and individual account overrides.
          </p>
        </div>

        <div role="tablist" aria-label="Roles & Permissions sections" className="flex flex-wrap gap-6 border-b border-[var(--border)]">
          {[
            { id: "matrix" as const, label: "Role Matrix & Templates" },
            { id: "override" as const, label: "User Override & Simulator" },
          ].map((tab) => {
            const active = hubTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setHubTab(tab.id)}
                className={cn(
                  "relative pb-3 text-[13px] font-semibold transition-colors",
                  active
                    ? "text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--primary)]" />
                )}
              </button>
            );
          })}
        </div>

        {hubTab === "matrix" ? (
          isDemoMode === null ? (
            <p className="text-xs text-[var(--text-muted)]">Loading role matrix…</p>
          ) : (
            <UsersAccessWorkspace
              mode={isDemoMode ? "demo_mock" : "supabase"}
              userName={viewer.fullName || "Super Admin"}
              userEmail={viewer.email}
              initialTab="roles"
              organizations={organizations}
              hideHeaderAndTabs
            />
          )
        ) : (
          isDemoMode === null ? <p>Checking access…</p> : !isDemoMode ? <AcademicPermissions /> : (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Access & Security Console"
          title="Dynamic RBAC Permission Simulator"
          description="Preview effective pages and action permissions for any account and organization scope, and manage role-wide or user-level overrides."
        />

        <Card className="p-5">
          <form onSubmit={handleSimulate} className="grid gap-3 sm:grid-cols-4 sm:items-end">
            <label className="acc-form-field">
              Target User
              {demoAccounts.length ? (
                <select
                  required
                  value={userId}
                  onChange={(e) => {
                    const account = demoAccounts.find((item) => item.id === e.target.value);
                    setUserId(e.target.value);
                    setOrganizationId(account?.organizationId ?? "");
                  }}
                >
                  {demoAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.role.replaceAll("_", " ")} · {account.fullName}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="font-mono text-xs"
                />
              )}
            </label>
            <label className="acc-form-field">
              Organization Scope UUID (Optional)
              <input
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="Optional organization UUID"
                className="font-mono text-xs"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              <Shield className="h-4 w-4" />
              {loading ? "Simulating…" : "Run Simulation"}
            </button>
            <button
              type="button"
              disabled={!userId || previewLoading}
              onClick={() => void handleWorkspacePreview()}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-4 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-subtle)] disabled:opacity-50"
            >
              <Eye className="h-4 w-4" />
              {previewLoading ? "Loading preview…" : "Preview workspace"}
            </button>
          </form>

          {error && (
            <AlertBanner tone="error" role="alert" className="mt-4">
              {error}
            </AlertBanner>
          )}
          {previewError && (
            <AlertBanner tone="error" role="alert" className="mt-4">
              {previewError}
            </AlertBanner>
          )}
        </Card>

        {workspacePreview && (
          <Card className="overflow-hidden border-[var(--primary)]/30 acc-animate-fade-up">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] bg-[var(--primary-soft)] p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary-accessible)]">
                  Read-only role workspace preview
                </p>
                <h2 className="mt-1 text-lg font-bold">
                  {workspacePreview.account.fullName} ·{" "}
                  {workspacePreview.account.roleCode.replaceAll("_", " ")}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {workspacePreview.account.organizationName ?? "Platform scope"} ·{" "}
                  {workspacePreview.account.accountStatus.replaceAll("_", " ")}
                </p>
              </div>
              <StatusBadge tone="brand">No impersonation · Actions disabled</StatusBadge>
            </div>
            <div className="p-5">
              <p className="mb-3 text-xs text-[var(--text-secondary)]">
                This snapshot uses demo records and the selected account&apos;s effective access. It does not sign in as that account, change its session, or run any action.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {workspacePreview.metrics.map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
                  >
                    <p className="text-[11px] text-[var(--text-muted)]">{metric.label}</p>
                    <p className="mt-1 text-xl font-extrabold tabular-nums">
                      {metric.value.toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-5">
                <h3 className="text-sm font-bold">
                  Accessible workspace areas ({workspacePreview.accessiblePages.length})
                </h3>
                {workspacePreview.accessiblePages.length ? (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {workspacePreview.accessiblePages.map((page) => (
                      <div
                        key={page.route}
                        className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                      >
                        <p className="text-xs font-semibold">{page.label}</p>
                        <p className="mt-1 break-all font-mono text-[10px] text-[var(--text-muted)]">
                          {page.route}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 rounded-xl bg-[var(--background)] p-3 text-xs text-[var(--text-muted)]">
                    No role workspace pages are currently available for this account.
                  </p>
                )}
              </div>
            </div>
          </Card>
        )}

        <Card className="p-5">
          <SectionHeader
            icon={<Shield className="h-4 w-4" />}
            title="Role-wide Permission Configuration"
            description="Role rules apply to all matching accounts; organization scope narrows the rule to one institution. Explicit role denials override inherited grants."
          />
          <form
            onSubmit={handleRolePermissionChange}
            className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
          >
            <label className="acc-form-field">
              Role
              <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)}>
                <option value="ADMIN">Admin</option>
                <option value="ORGANIZATION_COORDINATOR">Organization Coordinator</option>
                <option value="TEACHER">Teacher</option>
                <option value="STUDENT">Student</option>
              </select>
            </label>
            <label className="acc-form-field">
              Permission key
              <input
                required
                value={rolePermissionKey}
                onChange={(e) => setRolePermissionKey(e.target.value)}
                placeholder="reports.export"
                className="font-mono text-xs"
              />
            </label>
            <label className="acc-form-field">
              Decision
              <select
                value={roleEffect}
                onChange={(e) => setRoleEffect(e.target.value as typeof roleEffect)}
              >
                <option value="ALLOW">Allow</option>
                <option value="DENY">Explicit deny</option>
                <option value="INHERIT">Inherit role defaults</option>
              </select>
            </label>
            <label className="acc-form-field">
              Organization scope (optional)
              <input
                value={roleOrganizationId}
                onChange={(e) => setRoleOrganizationId(e.target.value)}
                placeholder="All organizations"
                className="font-mono text-xs"
              />
            </label>
            <label className="acc-form-field md:col-span-2">
              Change reason
              <input
                required
                minLength={5}
                maxLength={500}
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                placeholder="Why is this role access changing?"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              <Check className="h-4 w-4" /> Publish role access
            </button>
          </form>
        </Card>

        <Card className="p-5">
          <SectionHeader
            icon={<Check className="h-4 w-4" />}
            title="User Access Overrides"
            description="Grant or explicitly deny one permission for the selected user. Temporary access expires within 30 days."
          />
          <form
            onSubmit={handlePermissionChange}
            className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-6 xl:items-end"
          >
            <label className="acc-form-field">
              Permission key
              <input
                required
                value={permissionKey}
                onChange={(e) => setPermissionKey(e.target.value)}
                placeholder="reports.export"
                className="font-mono text-xs"
              />
            </label>
            <label className="acc-form-field">
              Decision
              <select value={effect} onChange={(e) => setEffect(e.target.value as typeof effect)}>
                <option value="ALLOW">Allow</option>
                <option value="DENY">Explicit deny</option>
                <option value="INHERIT">Inherit role access</option>
              </select>
            </label>
            <label className="acc-form-field">
              Organization scope
              <input
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="Global"
                className="font-mono text-xs"
              />
            </label>
            <label className="acc-form-field">
              Expires (optional)
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </label>
            <label className="acc-form-field md:col-span-2">
              Change reason
              <input
                required
                minLength={5}
                maxLength={500}
                value={userChangeReason}
                onChange={(e) => setUserChangeReason(e.target.value)}
                placeholder="Why is this user access changing?"
              />
            </label>
            <button
              type="submit"
              disabled={!userId}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> Save access
            </button>
          </form>
          {saveMessage && (
            <AlertBanner tone="info" className="mt-4">
              {saveMessage}
            </AlertBanner>
          )}
        </Card>

        {result && (
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-5">
              <SectionHeader title="Accessible Workspace Pages" />
              <div className="mt-4 space-y-2 text-xs">
                {result.accessiblePages.map((p) => (
                  <div
                    key={p.route}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                  >
                    <span className="font-semibold">{p.label}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">{p.route}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionHeader title="Effective Permission Matrix" />
                <label className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={matrixFilter}
                    onChange={(e) => setMatrixFilter(e.target.value)}
                    placeholder="Filter permissions…"
                    aria-label="Filter permissions"
                    className="h-9 rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs"
                  />
                </label>
              </div>
              <div className="acc-scroll mt-4 max-h-[420px] divide-y divide-[var(--border)] overflow-y-auto">
                {filteredPermissions.map((perm) => (
                  <div key={perm.key} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-[var(--text-primary)]">{perm.key}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{perm.reason}</p>
                    </div>
                    <StatusBadge tone={perm.allowed ? "success" : "neutral"}>
                      {perm.allowed ? "ALLOW" : "DENY"} · {perm.matchedRule}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
      )
        )}
      </div>
    </AppShell>
  );
}
