"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Eye,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { AlertBanner, StatusBadge } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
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

type CategoryDef = {
  id: string;
  title: string;
  subtitle: string;
  keys: string[];
};

const CATEGORIES: CategoryDef[] = [
  {
    id: "users",
    title: "User management",
    subtitle: "Create, approve, edit, and oversee accounts.",
    keys: ["users.manage", "users.approve", "students.approve", "students.manage", "teachers.approve", "teachers.manage", "support.manage", "announcements.manage"],
  },
  {
    id: "academics",
    title: "Academic management",
    subtitle: "Courses, curriculum, batches, enrollments, schedules & resources.",
    keys: ["courses.read", "courses.create", "courses.publish", "curriculum.manage", "batches.manage", "enrollments.manage", "schedules.manage", "resources.manage"],
  },
  {
    id: "assessments",
    title: "Assessments & attendance",
    subtitle: "Assignments, grading, quizzes, reset approvals & attendance.",
    keys: ["assignments.create", "assignments.grade", "assignments.submit", "submissions.download", "quizzes.create", "quizzes.grade", "quizzes.reset.approve", "attendance.start", "attendance.correct", "discussions.view", "discussions.moderate", "group_projects.view", "group_projects.manage", "group_projects.grade", "portfolios.review"],
  },
  {
    id: "research",
    title: "Research & AI",
    subtitle: "Manage AI Munshi, OfficeSight research & Munshi Tutor.",
    keys: ["research.manage", "research.recommend", "research.review", "research.usage.authorize", "agents.execute"],
  },
  {
    id: "reports",
    title: "Reports & certificates",
    subtitle: "View, export reports, and manage certificates.",
    keys: ["reports.export", "certificates.recommend", "certificates.prepare", "certificates.distribute"],
  },
  {
    id: "orgs",
    title: "Organization management",
    subtitle: "Manage universities, partner institutes & coordinators.",
    keys: ["organizations.manage", "organizations.approve"],
  },
  {
    id: "governance",
    title: "Settings & governance",
    subtitle: "Platform policies, permissions & protected settings.",
    keys: ["permissions.manage", "policies.manage", "system.settings.manage"],
  },
];

const SUPABASE_ACADEMIC_KEYS = new Set([
  "courses.read", "courses.create", "courses.publish", "curriculum.manage", "batches.manage",
  "enrollments.manage", "schedules.manage", "resources.manage", "assignments.create",
  "assignments.grade", "assignments.submit", "submissions.download", "quizzes.create",
  "attendance.start", "attendance.correct", "reports.export",
]);

function formatPermissionName(key: string) {
  return key
    .replaceAll(".", " · ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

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
  const [expandedCat, setExpandedCat] = useState<Record<string, boolean>>({
    users: true,
    academics: true,
    research: true,
    reports: true,
  });
  const [loadedEffects, setLoadedEffects] = useState<Record<string, Effect>>({});
  const [draftEffects, setDraftEffects] = useState<Record<string, Effect>>({});
  const [previousVersions, setPreviousVersions] = useState<Record<string, string | null>>({});
  const [effectiveAllowed, setEffectiveAllowed] = useState<Record<string, boolean>>({});
  const [expiresAt, setExpiresAt] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPages, setPreviewPages] = useState<Array<{ route: string; label: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isProtectedOwner = user.primary_role_code === "SUPER_ADMIN";

  const visibleCategories = useMemo(() => {
    if (mode === "supabase") {
      return CATEGORIES.map((cat) => ({
        ...cat,
        keys: cat.keys.filter((k) => SUPABASE_ACADEMIC_KEYS.has(k)),
      })).filter((cat) => cat.keys.length > 0);
    }
    return CATEGORIES;
  }, [mode]);

  const allKeys = useMemo(() => visibleCategories.flatMap((c) => c.keys), [visibleCategories]);

  const loadAuthorities = useCallback(async () => {
    if (isProtectedOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === "demo_mock") {
        const [ovRes, simRes] = await Promise.all([
          fetch(`/api/v1/permissions/overrides?userId=${encodeURIComponent(user.id)}`, { cache: "no-store" }),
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
        for (const k of allKeys) effMap[k] = "INHERIT";

        for (const ov of ovData.overrides ?? []) {
          if ((ov.organizationId ?? "") === scopeOrgId) {
            effMap[ov.permissionKey] = ov.effect;
          }
        }
        for (const eff of simData?.simulation?.effectivePermissions ?? []) {
          allowMap[eff.key] = Boolean(eff.allowed);
        }
        setLoadedEffects(effMap);
        setDraftEffects(effMap);
        setEffectiveAllowed(allowMap);
        setPreviewPages(simData?.simulation?.accessiblePages ?? []);
      } else {
        // Supabase mode: inspect scoped academic permissions via academic_permissions RPC
        const effMap: Record<string, Effect> = {};
        const prevMap: Record<string, string | null> = {};
        const allowMap: Record<string, boolean> = {};

        const results = await Promise.all(
          allKeys.map(async (key) => {
            const q = new URLSearchParams({ userId: user.id, permissionKey: key });
            if (scopeOrgId) q.set("organizationId", scopeOrgId);
            const res = await fetch(`/api/v1/permissions/overrides?${q}`, { cache: "no-store" });
            if (!res.ok) return null;
            return (await res.json()) as {
              permissionKey: string;
              effect: Effect;
              allowed: boolean;
              previousVersion: string | null;
            };
          })
        );

        let anySuccess = false;
        for (const r of results) {
          if (!r) continue;
          anySuccess = true;
          effMap[r.permissionKey] = r.effect ?? "INHERIT";
          prevMap[r.permissionKey] = r.previousVersion ?? null;
          allowMap[r.permissionKey] = Boolean(r.allowed);
        }
        if (!anySuccess) {
          throw new Error(
            "This user scope does not have active organization membership or editable academic overrides in Supabase."
          );
        }
        setLoadedEffects(effMap);
        setDraftEffects(effMap);
        setPreviousVersions(prevMap);
        setEffectiveAllowed(allowMap);
      }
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
      for (const permissionKey of changedKeys) {
        const effect = draftEffects[permissionKey] ?? "INHERIT";
        const body: Record<string, unknown> = {
          userId: user.id,
          organizationId: scopeOrgId || null,
          permissionKey,
          effect,
          reason: reason.trim(),
          expiresAt: effect === "INHERIT" ? null : expiryIso,
        };
        if (mode === "supabase") {
          body.previousVersion = previousVersions[permissionKey] ?? null;
        }
        const res = await fetch("/api/v1/permissions/overrides", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.message ?? data.error ?? `Failed updating ${permissionKey}.`);
        }
      }

      setNotice(
        `Saved ${changedKeys.length} authority override${changedKeys.length === 1 ? "" : "s"} with immutable audit log.`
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
      <div className="acc-scroll flex-1 space-y-5 overflow-y-auto px-5 py-4">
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
              {mode === "supabase" && (
                <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                  Live Supabase mode manages the 16 database-verified academic permissions (`academic_permissions`).
                </p>
              )}
            </div>

            {error && <AlertBanner tone="error" role="alert">{error}</AlertBanner>}
            {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

            {/* Expandable Permissions */}
            <div>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[var(--text-primary)]">Permissions</p>
                {changedKeys.length > 0 && (
                  <StatusBadge tone="brand">{changedKeys.length} pending change(s)</StatusBadge>
                )}
              </div>

              {loading ? (
                <div className="mt-3 space-y-2.5 text-xs text-[var(--text-muted)]">
                  Loading effective permissions…
                </div>
              ) : (
                <div className="mt-2.5 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  {visibleCategories.map((cat) => {
                    const isOpen = Boolean(expandedCat[cat.id]);
                    const catChangedCount = cat.keys.filter(
                      (k) => (draftEffects[k] ?? "INHERIT") !== (loadedEffects[k] ?? "INHERIT")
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
                            {cat.keys.map((key) => {
                              const current = draftEffects[key] ?? "INHERIT";
                              const effective = effectiveAllowed[key];
                              return (
                                <div key={key} className="flex items-center justify-between gap-2 py-1">
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                      {formatPermissionName(key)}
                                    </p>
                                    <p className="font-mono text-[10px] text-[var(--text-muted)]">
                                      {key} · {effective === undefined ? "Inherited" : effective ? "Currently allowed" : "Currently denied"}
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
                                            setDraftEffects((prev) => ({ ...prev, [key]: opt }))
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
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why these authority overrides are being applied..."
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
              />
              <div className="mt-1 flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Minimum 5 characters required for immutable audit trail.</span>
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
            onClick={() => setPreviewOpen(true)}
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

      {/* Preview Impact Dialog (Zero DB write) */}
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

          {previewPages.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-bold text-[var(--text-primary)]">Currently accessible workspace pages</p>
              <div className="flex flex-wrap gap-1.5">
                {previewPages.slice(0, 8).map((p) => (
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
