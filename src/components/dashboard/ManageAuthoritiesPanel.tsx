"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Eye,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { AlertBanner, StatusBadge } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import {
  PERMISSION_CATEGORIES,
  REGISTERED_PERMISSIONS,
} from "@/lib/rbac/permissions";
import { cn } from "@/lib/utils";

export type ManagedUserSummary = {
  id: string;
  full_name: string;
  email: string;
  primary_role_code: string;
  account_status: string;
  organization_id: string | null;
  organization_name: string;
};

type OrgOption = { id: string; name: string; shortCode?: string };
type Effect = "ALLOW" | "DENY" | "INHERIT";

export function ManageAuthoritiesPanel({
  user,
  organizations,
  mode,
  focusExpiry = false,
  onClose,
  onSaved,
}: {
  user: ManagedUserSummary;
  organizations: OrgOption[];
  mode: "demo_mock" | "supabase";
  focusExpiry?: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [scopeOrgId, setScopeOrgId] = useState<string>(user.organization_id ?? "");
  const [permSearch, setPermSearch] = useState("");
  const [expandedCat, setExpandedCat] = useState<Record<string, boolean>>({
    users: true,
    courses: true,
    research: true,
    reports: true,
  });
  const [loadedEffects, setLoadedEffects] = useState<Record<string, Effect>>({});
  const [draftEffects, setDraftEffects] = useState<Record<string, Effect>>({});
  const [previousVersion, setPreviousVersion] = useState<string | null>(null);
  const [effectiveAllowed, setEffectiveAllowed] = useState<Record<string, boolean>>({});
  const [effectiveSources, setEffectiveSources] = useState<Record<string, string>>({});
  const [expiresAt, setExpiresAt] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [impactSummary, setImpactSummary] = useState<{
    newlyGranted: string[];
    newlyRevoked: string[];
    proposedAccessiblePages: Array<{ route: string; label: string }>;
  } | null>(null);
  const [previewPages, setPreviewPages] = useState<Array<{ route: string; label: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isProtectedOwner = user.primary_role_code === "SUPER_ADMIN";

  const editablePermissions = useMemo(
    () => REGISTERED_PERMISSIONS.filter((p) => !p.protectedOwnerOnly),
    []
  );

  const allKeys = useMemo(() => editablePermissions.map((p) => p.key), [editablePermissions]);

  const groupedCategories = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return PERMISSION_CATEGORIES.map((cat) => ({
      ...cat,
      items: editablePermissions.filter(
        (p) =>
          p.categoryId === cat.id &&
          (!q || `${p.key} ${p.label} ${p.description}`.toLowerCase().includes(q))
      ),
    })).filter((cat) => cat.items.length > 0);
  }, [editablePermissions, permSearch]);

  const loadAuthorities = useCallback(async () => {
    if (isProtectedOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      const ovUrl =
        mode === "supabase"
          ? `/api/v1/permissions/overrides?mode=all&userId=${encodeURIComponent(user.id)}${scopeOrgId ? `&organizationId=${encodeURIComponent(scopeOrgId)}` : ""}`
          : `/api/v1/permissions/overrides?userId=${encodeURIComponent(user.id)}`;

      const [ovRes, simRes] = await Promise.all([
        fetch(ovUrl, { cache: "no-store" }),
        fetch("/api/v1/permissions/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: user.id, organizationId: scopeOrgId || null }),
        }),
      ]);

      const ovData = await ovRes.json();
      const simData = simRes.ok ? await simRes.json() : null;
      if (!ovRes.ok) throw new Error(ovData.message ?? "Could not load permission overrides.");

      const effMap: Record<string, Effect> = {};
      const allowMap: Record<string, boolean> = {};
      const sourceMap: Record<string, string> = {};
      for (const k of allKeys) effMap[k] = "INHERIT";

      for (const ov of ovData.overrides ?? []) {
        if ((ov.organizationId ?? "") === scopeOrgId) {
          effMap[ov.permissionKey] = ov.effect;
        }
      }
      for (const eff of simData?.simulation?.effectivePermissions ?? []) {
        allowMap[eff.key] = Boolean(eff.allowed);
        sourceMap[eff.key] = String(eff.matchedRule ?? "").replaceAll("_", " ");
      }

      setLoadedEffects(effMap);
      setDraftEffects(effMap);
      setPreviousVersion(ovData.previousVersion ?? null);
      setEffectiveAllowed(allowMap);
      setEffectiveSources(sourceMap);
      setPreviewPages(simData?.simulation?.accessiblePages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load authorities.");
    } finally {
      setLoading(false);
    }
  }, [user.id, scopeOrgId, mode, isProtectedOwner, allKeys]);

  useEffect(() => {
    void loadAuthorities();
  }, [loadAuthorities]);

  const changedKeys = useMemo(
    () => allKeys.filter((k) => (draftEffects[k] ?? "INHERIT") !== (loadedEffects[k] ?? "INHERIT")),
    [allKeys, draftEffects, loadedEffects]
  );

  const initials =
    user.full_name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join("")
      .toUpperCase() || "AC";

  async function handlePreviewImpact() {
    if (!changedKeys.length) return;
    setPreviewLoading(true);
    setPreviewOpen(true);
    setImpactSummary(null);
    const expiryIso = expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null;
    try {
      const res = await fetch("/api/v1/permissions/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          organizationId: scopeOrgId || null,
          proposedOverrides: changedKeys.map((permissionKey) => {
            const effect = draftEffects[permissionKey] ?? "INHERIT";
            return {
              permissionKey,
              organizationId: scopeOrgId || null,
              effect,
              expiresAt: effect === "INHERIT" ? null : expiryIso,
            };
          }),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.impactPreview) setImpactSummary(data.impactPreview);
      }
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSave() {
    if (isProtectedOwner || !changedKeys.length || saving) return;
    if (reason.trim().length < 5) {
      setError("Enter a clear audit reason (minimum 5 characters) before saving changes.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);

    const expiryIso = expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null;

    try {
      const res = await fetch("/api/v1/permissions/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_user_batch",
          userId: user.id,
          organizationId: scopeOrgId || null,
          previousVersion,
          reason: reason.trim(),
          changes: changedKeys.map((permissionKey) => {
            const effect = draftEffects[permissionKey] ?? "INHERIT";
            return {
              permissionKey,
              effect,
              expiresAt: effect === "INHERIT" ? null : expiryIso,
            };
          }),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message ?? data.error ?? "Failed to save authority changes.");
      }

      setNotice(
        `Saved ${changedKeys.length} authority override${changedKeys.length === 1 ? "" : "s"} transactionally with audit logging.`
      );
      setReason("");
      await loadAuthorities();
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save authority overrides.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside
      aria-label="Manage authorities panel"
      className="flex h-full flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-lg)]"
    >
      {/* Panel Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Manage authorities
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Configure what {user.full_name} can do in the selected scope.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authority panel"
          className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="acc-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {/* Selected User Summary */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-xs font-bold text-white">
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-primary)]">{user.full_name}</p>
              <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
            </div>
          </div>
          <StatusBadge tone="brand">{user.primary_role_code.replaceAll("_", " ")}</StatusBadge>
        </div>

        {isProtectedOwner ? (
          <AlertBanner tone="warning" title="Protected platform owner">
            The final Super Admin owner account retains full platform authority and cannot receive restrictive overrides.
          </AlertBanner>
        ) : (
          <>
            {/* Organization Scope */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)]">
                Organization scope <span className="text-[var(--danger)]">*</span>
              </label>
              <div className="relative mt-1.5">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <select
                  aria-label="Organization scope"
                  value={scopeOrgId}
                  onChange={(e) => setScopeOrgId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                >
                  <option value="">Accountio (Platform / Global)</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} {org.shortCode ? `(${org.shortCode})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {error && <AlertBanner tone="error" role="alert">{error}</AlertBanner>}
            {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

            {/* Search Permissions */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={permSearch}
                onChange={(e) => setPermSearch(e.target.value)}
                placeholder="Search 20 permission categories..."
                aria-label="Search permissions"
                className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            {/* Expandable Permissions */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Permissions ({allKeys.length} registered)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loading || saving}
                    onClick={() => {
                      const next: Record<string, Effect> = {};
                      for (const k of allKeys) next[k] = "ALLOW";
                      setDraftEffects(next);
                    }}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                  >
                    Allow all operational
                  </button>
                  <button
                    type="button"
                    disabled={loading || saving}
                    onClick={() => {
                      const next: Record<string, Effect> = {};
                      for (const k of allKeys) next[k] = "INHERIT";
                      setDraftEffects(next);
                    }}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-muted)] disabled:opacity-50"
                  >
                    Inherit all
                  </button>
                  {changedKeys.length > 0 && (
                    <>
                      <StatusBadge tone="brand">{changedKeys.length} pending</StatusBadge>
                      <button
                        type="button"
                        onClick={() => setDraftEffects(loadedEffects)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" /> Reset
                      </button>
                    </>
                  )}
                </div>
              </div>

              {loading ? (
                <div className="mt-3 space-y-2.5 text-xs text-[var(--text-muted)]">
                  Loading effective permissions…
                </div>
              ) : (
                <div className="mt-2.5 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  {groupedCategories.map((cat) => {
                    const isOpen = Boolean(permSearch.trim()) || Boolean(expandedCat[cat.id]);
                    const catChangedCount = cat.items.filter(
                      (p) => (draftEffects[p.key] ?? "INHERIT") !== (loadedEffects[p.key] ?? "INHERIT")
                    ).length;

                    return (
                      <div key={cat.id} className="p-3">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setExpandedCat((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                          }
                          className="flex w-full items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                              <span>{cat.title}</span>
                              {catChangedCount > 0 && (
                                <span className="rounded-full bg-[var(--primary-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--primary-accessible)]">
                                  {catChangedCount} edited
                                </span>
                              )}
                            </p>
                            <p className="truncate text-[11px] text-[var(--text-muted)]">{cat.subtitle}</p>
                          </div>
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                          )}
                        </button>

                        {isOpen && (
                          <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-2.5">
                            {cat.items.map((perm) => {
                              const current = draftEffects[perm.key] ?? "INHERIT";
                              const effective = effectiveAllowed[perm.key];
                              const source = effectiveSources[perm.key];
                              return (
                                <div key={perm.key} className="flex items-center justify-between gap-2 py-1">
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                      {perm.label}
                                    </p>
                                    <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                                      {perm.key} · {effective ? "Allowed" : "Denied"}
                                      {source ? ` (${source})` : ""}
                                    </p>
                                  </div>
                                  <div className="inline-flex shrink-0 rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px] font-semibold">
                                    {(["ALLOW", "DENY", "INHERIT"] as Effect[]).map((opt) => {
                                      const active = current === opt;
                                      return (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() =>
                                            setDraftEffects((prev) => ({ ...prev, [perm.key]: opt }))
                                          }
                                          className={cn(
                                            "rounded-md px-2 py-1 transition",
                                            active && opt === "ALLOW" && "bg-[#DCFCE7] text-[#15803D]",
                                            active && opt === "DENY" && "bg-[var(--danger)] text-white",
                                            active && opt === "INHERIT" && "bg-[#1F2937] text-white",
                                            !active && "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                          )}
                                        >
                                          {opt === "ALLOW" ? "Allow" : opt === "DENY" ? "Deny" : "Inherit"}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Temporary Expiry */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)]">
                Expiry <span className="font-normal text-[var(--text-muted)]">(optional, max 30 days)</span>
              </label>
              <div className="relative mt-1.5 flex items-center gap-2">
                <div className="relative flex-1">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="date"
                    autoFocus={focusExpiry}
                    value={expiresAt}
                    min={new Date(Date.now() + 86400_000).toISOString().slice(0, 10)}
                    max={new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    aria-label="Temporary access expiry date"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                {expiresAt && (
                  <button
                    type="button"
                    onClick={() => setExpiresAt("")}
                    aria-label="Clear expiry date"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Reason */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-primary)]">
                Reason <span className="text-[var(--danger)]">*</span>
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why these authority overrides are being applied..."
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
              />
              <div className="mt-1 flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Min 5 characters for audit trail.</span>
                <span className="tabular-nums">{reason.length} / 500</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Footer Actions */}
      {!isProtectedOwner && (
        <div className="flex items-center justify-between gap-2.5 border-t border-[var(--border)] bg-[var(--background)] px-5 py-3.5 rounded-b-2xl">
          <button
            type="button"
            disabled={loading || !changedKeys.length}
            onClick={() => void handlePreviewImpact()}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            <Eye className="h-3.5 w-3.5" /> Preview impact
          </button>
          <button
            type="button"
            disabled={loading || saving || !changedKeys.length || reason.trim().length < 5}
            onClick={() => void handleSave()}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      )}

      {/* Preview Impact Dialog */}
      <Dialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Authority Change Impact Preview"
        description="Read-only dry run — no permissions have changed yet."
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
            <p className="font-semibold text-[var(--text-primary)]">
              {user.full_name} ({user.primary_role_code.replaceAll("_", " ")})
            </p>
            <p className="text-[var(--text-muted)]">
              Scope:{" "}
              {scopeOrgId
                ? organizations.find((o) => o.id === scopeOrgId)?.name ?? scopeOrgId
                : "Global Platform"}
              {expiresAt ? ` · Expires ${expiresAt}` : " · Persistent override"}
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-[var(--text-primary)]">Proposed permission changes</p>
            {changedKeys.map((key) => {
              const prev = loadedEffects[key] ?? "INHERIT";
              const next = draftEffects[key] ?? "INHERIT";
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2"
                >
                  <span className="font-mono font-medium">{key}</span>
                  <div className="flex items-center gap-2">
                    <StatusBadge tone="neutral">{prev}</StatusBadge>
                    <span>→</span>
                    <StatusBadge tone={next === "ALLOW" ? "success" : next === "DENY" ? "error" : "info"}>
                      {next}
                    </StatusBadge>
                  </div>
                </div>
              );
            })}
          </div>

          {previewLoading && (
            <p className="text-[var(--text-muted)]">Computing effective permission impact…</p>
          )}
          {impactSummary && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-bg)] p-3">
                <p className="font-bold text-[var(--success)]">
                  Newly Granted ({impactSummary.newlyGranted.length})
                </p>
                <p className="mt-1 font-mono text-[11px]">
                  {impactSummary.newlyGranted.length ? impactSummary.newlyGranted.join(", ") : "None"}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] p-3">
                <p className="font-bold text-[var(--danger)]">
                  Newly Revoked ({impactSummary.newlyRevoked.length})
                </p>
                <p className="mt-1 font-mono text-[11px]">
                  {impactSummary.newlyRevoked.length ? impactSummary.newlyRevoked.join(", ") : "None"}
                </p>
              </div>
            </div>
          )}

          {(impactSummary?.proposedAccessiblePages ?? previewPages).length > 0 && (
            <div className="space-y-1.5">
              <p className="font-bold text-[var(--text-primary)]">
                {impactSummary ? "Resulting accessible workspace pages" : "Currently accessible workspace pages"}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(impactSummary?.proposedAccessiblePages ?? previewPages).slice(0, 8).map((p) => (
                  <StatusBadge key={p.route} tone="neutral">{p.label}</StatusBadge>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl bg-[var(--info-bg)] px-3 py-2 text-[var(--info)]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Revoked authorities take effect immediately across API endpoints and navigation.</span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 font-semibold"
            >
              Close preview
            </button>
          </div>
        </div>
      </Dialog>
    </aside>
  );
}
