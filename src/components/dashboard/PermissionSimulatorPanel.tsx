"use client";

import React, { useEffect, useState } from "react";
import { Check, Eye, Search, Shield } from "lucide-react";
import { AlertBanner, Card, SectionHeader, StatusBadge } from "@/components/ui/primitives";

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

export function PermissionSimulatorPanel({
  mode,
  initialUserId = "",
  initialOrgId = "",
}: {
  mode: "demo_mock" | "supabase";
  initialUserId?: string;
  initialOrgId?: string;
}) {
  const [userId, setUserId] = useState(initialUserId);
  const [organizationId, setOrganizationId] = useState(initialOrgId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [matrixFilter, setMatrixFilter] = useState("");
  const [workspacePreview, setWorkspacePreview] = useState<WorkspacePreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<
    Array<{ id: string; fullName: string; email: string; role: string; organizationId: string | null }>
  >([]);

  useEffect(() => {
    if (mode !== "demo_mock") return;
    fetch("/api/v1/demo/session")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.enabled && data.mockModeActive && Array.isArray(data.accounts)) {
          setDemoAccounts(data.accounts);
          if (!initialUserId && data.accounts[0]) {
            setUserId(data.accounts[0].id);
            setOrganizationId(data.accounts[0].organizationId ?? "");
          }
        }
      })
      .catch(() => undefined);
  }, [mode, initialUserId]);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId.trim()) return;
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
      if (!res.ok) setError(data.message ?? data.error ?? "Simulation failed.");
      else setResult(data.simulation);
    } catch {
      setError("Network error running permission simulator.");
    } finally {
      setLoading(false);
    }
  };

  const handleWorkspacePreview = async () => {
    if (!userId.trim()) return;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch("/api/v1/permissions/workspace-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: userId.trim(),
          organizationId: organizationId.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) setPreviewError(data.message ?? data.error ?? "Preview unavailable.");
      else setWorkspacePreview(data);
    } catch {
      setPreviewError("Could not load read-only workspace preview.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const filteredPermissions = (result?.effectivePermissions ?? []).filter((perm) =>
    `${perm.key} ${perm.reason} ${perm.matchedRule}`.toLowerCase().includes(matrixFilter.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <SectionHeader
          icon={<Shield className="h-4 w-4" />}
          title="Effective Permission Simulator"
          description="Simulate effective access and preview read-only workspaces without mutating database records."
        />

        <form onSubmit={handleSimulate} className="mt-4 grid gap-3 md:grid-cols-4">
          {demoAccounts.length > 0 ? (
            <label className="acc-form-field">
              User account
              <select
                value={userId}
                onChange={(e) => {
                  setUserId(e.target.value);
                  const found = demoAccounts.find((a) => a.id === e.target.value);
                  if (found) setOrganizationId(found.organizationId ?? "");
                }}
              >
                {demoAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.fullName} ({acc.role.replaceAll("_", " ")})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="acc-form-field">
              User UUID
              <input
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Target user UUID"
                className="font-mono text-xs"
              />
            </label>
          )}

          <label className="acc-form-field">
            Organization UUID (optional)
            <input
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              placeholder="Global / target organization"
              className="font-mono text-xs"
            />
          </label>

          <div className="flex items-end gap-2 md:col-span-2">
            <button
              type="submit"
              disabled={loading || !userId.trim()}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> {loading ? "Simulating…" : "Simulate access"}
            </button>
            <button
              type="button"
              disabled={previewLoading || !userId.trim()}
              onClick={() => void handleWorkspacePreview()}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] disabled:opacity-50"
            >
              <Eye className="h-4 w-4" /> {previewLoading ? "Loading…" : "Workspace preview"}
            </button>
          </div>
        </form>

        {error && <AlertBanner tone="error" className="mt-4">{error}</AlertBanner>}
        {previewError && <AlertBanner tone="warning" className="mt-4">{previewError}</AlertBanner>}
      </Card>

      {workspacePreview && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Read-only Workspace Preview: {workspacePreview.account.fullName}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Role: {workspacePreview.account.roleCode} · Scope:{" "}
                {workspacePreview.account.organizationName ?? "Platform"} · Actions disabled
              </p>
            </div>
            <StatusBadge tone="info">READ-ONLY SIMULATION</StatusBadge>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {workspacePreview.metrics.map((m) => (
              <div key={m.label} className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">{m.label}</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{m.value}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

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
                  aria-label="Filter simulated permissions"
                  className="h-9 rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs"
                />
              </label>
            </div>
            <div className="acc-scroll mt-4 max-h-[380px] divide-y divide-[var(--border)] overflow-y-auto">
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
  );
}
