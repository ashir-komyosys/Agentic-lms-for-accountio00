"use client";

import React, { useEffect, useState } from "react";
import { Check, Eye, Shield } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { Card, StatusBadge } from "@/components/ui/primitives";

interface SimulationResult {
  userId: string;
  accountStatus: string;
  organizationId: string | null;
  effectivePermissions: Array<{ key: string; allowed: boolean; matchedRule: string; reason: string }>;
  accessiblePages: Array<{ route: string; label: string }>;
}

interface WorkspacePreviewResult {
  readOnly: true;
  impersonatesAccount: false;
  consequentialActionsEnabled: false;
  account: { id: string; fullName: string; roleCode: string; accountStatus: string; organizationName: string | null };
  metrics: Array<{ label: string; value: number }>;
  accessiblePages: Array<{ route: string; label: string }>;
}

export default function PermissionSimulatorPage() {
  const [userId, setUserId] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [workspacePreview, setWorkspacePreview] = useState<WorkspacePreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<Array<{ id: string; fullName: string; email: string; role: string; organizationId: string | null }>>([]);
  const [isDemoMode, setIsDemoMode] = useState(false);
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

  useEffect(() => {
    fetch("/api/v1/demo/session")
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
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
        body: JSON.stringify({ userId: userId.trim(), organizationId: organizationId.trim() || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Unable to preview this workspace.");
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
        body: JSON.stringify({ userId, permissionKey, effect, organizationId: organizationId || null, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null, reason: userChangeReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Unable to update access.");
      setSaveMessage(`${permissionKey}: ${effect === "INHERIT" ? "inherited access restored" : `${effect.toLowerCase()} saved`}.`);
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
        body: JSON.stringify({ roleCode: targetRole, organizationId: roleOrganizationId || null, permissionKey: rolePermissionKey, effect: roleEffect, reason: changeReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Unable to update role access.");
      setSaveMessage(`${targetRole.replaceAll("_", " ")} · ${rolePermissionKey}: ${roleEffect.toLowerCase()} saved.`);
      setChangeReason("");
    } catch (cause) {
      setSaveMessage(cause instanceof Error ? cause.message : "Unable to update role access.");
    }
  };

  return (
    <AppShell
      roleLabel="Super Admin · Permission Simulator"
      roleCode="SUPER_ADMIN"
      userName={demoAccounts.find((account) => account.id === userId)?.fullName ?? "Platform Owner"}
      userEmail={demoAccounts.find((account) => account.id === userId)?.email ?? "rbac@accountio.ai"}
      isDemoMode={isDemoMode}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[
        { label: "Super Admin", href: "/dashboard/super-admin" },
        { label: "Permission Simulator" },
      ]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dynamic RBAC Permission Simulator</h1>
          <p className="text-xs text-[var(--acc-text-secondary)]">
            Preview effective pages and action permissions for any user and organization scope without modifying records.
          </p>
        </div>

        <Card className="p-5">
          <form onSubmit={handleSimulate} className="grid gap-3 sm:grid-cols-4 sm:items-end">
            <div>
              <label className="block text-xs font-semibold mb-1">Target User</label>
              {demoAccounts.length ? (
                <select required value={userId} onChange={(e) => {
                  const account = demoAccounts.find((item) => item.id === e.target.value);
                  setUserId(e.target.value);
                  setOrganizationId(account?.organizationId ?? "");
                }} className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs">
                  {demoAccounts.map((account) => <option key={account.id} value={account.id}>{account.role.replaceAll("_", " ")} · {account.fullName}</option>)}
                </select>
              ) : (
                <input required value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs font-mono" />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Organization Scope UUID (Optional)</label>
              <input
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="Optional organization UUID"
                className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA5003] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D94700]"
            >
              <Shield className="h-4 w-4" />
              {loading ? "Simulating..." : "Run Simulation"}
            </button>
            <button
              type="button"
              disabled={!userId || previewLoading}
              onClick={() => void handleWorkspacePreview()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-semibold text-[#C94709] hover:bg-orange-100 disabled:opacity-50"
            >
              <Eye className="h-4 w-4" />
              {previewLoading ? "Loading preview..." : "Preview workspace"}
            </button>
          </form>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}
          {previewError && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {previewError}
            </div>
          )}
        </Card>

        {workspacePreview && (
          <Card className="overflow-hidden border-orange-200">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--acc-border)] bg-orange-50/70 p-5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#C94709]">Read-only role workspace preview</p>
                <h2 className="mt-1 text-lg font-bold">{workspacePreview.account.fullName} · {workspacePreview.account.roleCode.replaceAll("_", " ")}</h2>
                <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">
                  {workspacePreview.account.organizationName ?? "Platform scope"} · {workspacePreview.account.accountStatus.replaceAll("_", " ")}
                </p>
              </div>
              <span className="rounded-full border border-orange-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#9A3700]">No impersonation · Actions disabled</span>
            </div>
            <div className="p-5">
              <p className="mb-3 text-xs text-[var(--acc-text-secondary)]">This snapshot uses demo records and the selected account’s effective access. It does not sign in as that account, change its session, or run any action.</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {workspacePreview.metrics.map((metric) => (
                  <div key={metric.label} className="rounded-xl border border-[var(--acc-border)] bg-[var(--acc-bg)] p-3">
                    <p className="text-[11px] text-[var(--acc-text-secondary)]">{metric.label}</p>
                    <p className="mt-1 text-xl font-extrabold">{metric.value.toLocaleString()}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5">
                <h3 className="text-sm font-bold">Accessible workspace areas ({workspacePreview.accessiblePages.length})</h3>
                {workspacePreview.accessiblePages.length ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {workspacePreview.accessiblePages.map((page) => (
                      <div key={page.route} className="rounded-lg border border-[var(--acc-border)] p-3">
                        <p className="text-xs font-semibold">{page.label}</p>
                        <p className="mt-1 break-all font-mono text-[10px] text-[var(--acc-text-secondary)]">{page.route}</p>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-2 rounded-lg bg-[var(--acc-bg-subtle)] p-3 text-xs">No role workspace pages are currently available for this account.</p>}
              </div>
            </div>
          </Card>
        )}

        <Card className="p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold">Role-wide Permission Configuration</h2>
            <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">Role rules apply to all matching accounts; organization scope narrows the rule to one institution. Explicit role denials override that role’s inherited grants.</p>
          </div>
          <form onSubmit={handleRolePermissionChange} className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <label className="text-xs font-semibold">Role<select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs"><option value="ADMIN">Admin</option><option value="ORGANIZATION_COORDINATOR">Organization Coordinator</option><option value="TEACHER">Teacher</option><option value="STUDENT">Student</option></select></label>
            <label className="text-xs font-semibold">Permission key<input required value={rolePermissionKey} onChange={(e) => setRolePermissionKey(e.target.value)} placeholder="reports.export" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-mono text-xs" /></label>
            <label className="text-xs font-semibold">Decision<select value={roleEffect} onChange={(e) => setRoleEffect(e.target.value as typeof roleEffect)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs"><option value="ALLOW">Allow</option><option value="DENY">Explicit deny</option><option value="INHERIT">Inherit role defaults</option></select></label>
            <label className="text-xs font-semibold">Organization scope (optional)<input value={roleOrganizationId} onChange={(e) => setRoleOrganizationId(e.target.value)} placeholder="All organizations" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-mono text-xs" /></label>
            <label className="text-xs font-semibold md:col-span-2">Change reason<input required minLength={5} maxLength={500} value={changeReason} onChange={(e) => setChangeReason(e.target.value)} placeholder="Why is this role access changing?" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs" /></label>
            <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA5003] px-4 py-2 text-xs font-semibold text-white"><Check className="h-4 w-4" />Publish role access</button>
          </form>
        </Card>

        <Card className="p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold">User Access Overrides</h2>
            <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">Grant or explicitly deny one permission for the selected user. Leave expiry empty for ongoing access; temporary access expires within 30 days.</p>
          </div>
          <form onSubmit={handlePermissionChange} className="grid gap-3 md:grid-cols-2 xl:grid-cols-6 xl:items-end">
            <label className="text-xs font-semibold">Permission key<input required value={permissionKey} onChange={(e) => setPermissionKey(e.target.value)} placeholder="reports.export" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-mono text-xs" /></label>
            <label className="text-xs font-semibold">Decision<select value={effect} onChange={(e) => setEffect(e.target.value as typeof effect)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs"><option value="ALLOW">Allow</option><option value="DENY">Explicit deny</option><option value="INHERIT">Inherit role access</option></select></label>
            <label className="text-xs font-semibold">Organization scope<input value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} placeholder="Global" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-mono text-xs" /></label>
            <label className="text-xs font-semibold">Expires (optional)<input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs" /></label>
            <label className="text-xs font-semibold md:col-span-2">Change reason<input required minLength={5} maxLength={500} value={userChangeReason} onChange={(e) => setUserChangeReason(e.target.value)} placeholder="Why is this user access changing?" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs" /></label>
            <button type="submit" disabled={!userId} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA5003] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4" />Save access</button>
          </form>
          {saveMessage && <p role="status" className="mt-3 rounded-lg bg-[var(--acc-bg-subtle)] p-3 text-xs">{saveMessage}</p>}
        </Card>

        {result && (
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-5">
              <h2 className="text-sm font-bold mb-3">Accessible Workspace Pages</h2>
              <div className="space-y-2 text-xs">
                {result.accessiblePages.map((p) => (
                  <div key={p.route} className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-2.5">
                    <span className="font-medium">{p.label}</span>
                    <span className="font-mono text-[11px] text-[var(--acc-text-secondary)]">{p.route}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5 lg:col-span-7">
              <h2 className="text-sm font-bold mb-3">Effective Permission Matrix</h2>
              <div className="divide-y divide-[var(--acc-border)] max-h-[420px] overflow-y-auto">
                {result.effectivePermissions.map((perm) => (
                  <div key={perm.key} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <p className="font-mono font-semibold">{perm.key}</p>
                      <p className="text-[11px] text-[var(--acc-text-secondary)]">{perm.reason}</p>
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
    </AppShell>
  );
}
