"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Eye,
  FileCheck2,
  Globe,
  History,
  Lock,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { AlertBanner, Card, StatusBadge } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { UserSettingsWorkspace } from "@/components/dashboard/UserSettingsWorkspace";
import { AnnouncementsWorkspace } from "@/app/dashboard/shared/AnnouncementsWorkspace";
import { SupportWorkspace } from "@/app/dashboard/shared/SupportWorkspace";
import { PermissionSimulatorPanel } from "@/components/dashboard/PermissionSimulatorPanel";
import { invalidateClientCache, readClientCache, writeClientCache } from "@/lib/cache/client-swr";
import { cn } from "@/lib/utils";

type Tab = "policies" | "history" | "audit" | "security" | "preview";
type SecuritySection = "overview" | "profile" | "announcements" | "support";

export interface AuditRow {
  id: string;
  action: string;
  actorName: string;
  actorRole: string;
  resourceType: string;
  outcome: string;
  reason: string;
  createdAt: string;
}

interface PolicyRecord {
  key: string;
  category: string;
  name: string;
  value_type?: string;
  valueType?: string;
  default_value?: unknown;
  defaultValue?: unknown;
  is_security_invariant?: boolean;
  isSecurityInvariant?: boolean;
  policy_versions?: Array<{
    id: string;
    version_number: number;
    scope: string;
    value: unknown;
    status: string;
    change_reason: string;
    created_at?: string;
  }>;
}

const POLICY_GROUPS: Array<{
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  keys: Array<{ key: string; label: string; help: string; unit?: string }>;
}> = [
  {
    id: "progression",
    title: "Learning progression",
    subtitle: "Define completion rules and prerequisites for course learning.",
    icon: <BookOpen className="h-4 w-4 text-[var(--primary)]" />,
    keys: [
      { key: "progression.require_assignment_submission", label: "Require assignment submission", help: "Learners must submit required assignments before unlocking the next lecture." },
      { key: "progression.sequential_enabled", label: "Sequential lecture progression", help: "Require learners to complete lectures in ordered sequence." },
      { key: "progression.require_mandatory_quiz_pass", label: "Require mandatory quiz pass", help: "Learners must meet pass mark on mandatory lecture quizzes." },
      { key: "progression.require_teacher_assignment_approval", label: "Require teacher approval", help: "Wait for teacher approval on submitted assignments before advancing." },
      { key: "progression.require_attendance", label: "Require attendance check-in", help: "Require verified lecture attendance before advancing." },
    ],
  },
  {
    id: "quiz",
    title: "Quiz policy",
    subtitle: "Configure quiz passing criteria and attempt limits.",
    icon: <Sliders className="h-4 w-4 text-[var(--primary)]" />,
    keys: [
      { key: "quiz.passing_percentage", label: "Pass mark", help: "Minimum score percentage required to pass a quiz.", unit: "%" },
      { key: "quiz.max_attempts", label: "Attempts", help: "Maximum number of attempts allowed per quiz before reset request." },
      { key: "quiz.reset_additional_attempts", label: "Additional attempts after reset", help: "Extra attempts granted when a quiz reset request is approved." },
    ],
  },
  {
    id: "attendance",
    title: "Attendance policy",
    subtitle: "Configure QR-based attendance settings for classes and sessions.",
    icon: <Calendar className="h-4 w-4 text-[var(--primary)]" />,
    keys: [
      { key: "attendance.qr_rotation_seconds", label: "QR rotation", help: "How often a new encrypted QR nonce is generated during live class.", unit: "sec" },
      { key: "attendance.qr_window_minutes", label: "QR validity", help: "How long a live attendance QR session stays open.", unit: "min" },
      { key: "attendance.late_grace_minutes", label: "Late grace period", help: "Minutes after class start before check-in is marked Late.", unit: "min" },
    ],
  },
  {
    id: "uploads",
    title: "Submissions & uploads",
    subtitle: "Configure file upload limits for deliverables and curriculum resources.",
    icon: <FileCheck2 className="h-4 w-4 text-[var(--primary)]" />,
    keys: [
      { key: "assignment.max_upload_mb", label: "Assignment upload cap", help: "Maximum file size per student deliverable upload.", unit: "MB" },
      { key: "resource.max_upload_mb", label: "Learning resource cap", help: "Maximum upload size for lecture resource files.", unit: "MB" },
    ],
  },
];

export function SuperAdminSettingsWorkspace({
  mode,
  auditLogs,
  initialTab = "policies",
  initialSection = "overview",
}: {
  mode: "demo_mock" | "supabase";
  auditLogs: AuditRow[];
  initialTab?: Tab;
  initialSection?: SecuritySection;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [securitySection, setSecuritySection] = useState<SecuritySection>(initialSection);

  // Policies state
  const [scope, setScope] = useState<"GLOBAL" | "ORGANIZATION" | "COURSE" | "BATCH">("GLOBAL");
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [loadingPolicies, setLoadingPolicies] = useState(true);
  const [openPolicyGroups, setOpenPolicyGroups] = useState<Record<string, boolean>>({ progression: true });
  const [savedValues, setSavedValues] = useState<Record<string, string | number | boolean>>({});
  const [draftValues, setDraftValues] = useState<Record<string, string | number | boolean>>({});
  const [changeReason, setChangeReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Audit filters
  const [auditSearch, setAuditSearch] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");

  const applyPolicyList = useCallback((list: PolicyRecord[]) => {
    setPolicies(list);
    const current: Record<string, string | number | boolean> = {};
    for (const p of list) {
      const scopedVersions = (p.policy_versions ?? []).filter((v) => v.scope === scope);
      const latest = scopedVersions[scopedVersions.length - 1] ?? p.policy_versions?.[p.policy_versions.length - 1];
      const rawVal = latest ? latest.value : (p.default_value ?? p.defaultValue);
      current[p.key] = (typeof rawVal === "boolean" || typeof rawVal === "number" ? rawVal : String(rawVal ?? "")) as string | number | boolean;
    }
    setSavedValues(current);
    setDraftValues(current);
  }, [scope]);

  const loadPolicies = useCallback(async (forceRefresh = false) => {
    const cacheKey = "settings:policies";
    const cached = forceRefresh ? null : readClientCache<PolicyRecord[]>(cacheKey);
    if (cached) {
      applyPolicyList(cached.data);
      setLoadingPolicies(false);
      setError(null);
      if (cached.fresh) return;
    } else {
      setLoadingPolicies(true);
      setError(null);
    }
    try {
      const res = await fetch("/api/v1/policies", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Could not load policies.");
      const list = (data.policies ?? []) as PolicyRecord[];
      writeClientCache(cacheKey, list);
      applyPolicyList(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load policies.");
    } finally {
      setLoadingPolicies(false);
    }
  }, [applyPolicyList]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  function switchTab(next: Tab) {
    setActiveTab(next);
    router.replace(next === "policies" ? "/dashboard/super-admin/settings" : `/dashboard/super-admin/settings?tab=${next}`, {
      scroll: false,
    });
  }

  const changedPolicyKeys = useMemo(
    () =>
      Object.keys(draftValues).filter(
        (key) => String(draftValues[key]) !== String(savedValues[key])
      ),
    [draftValues, savedValues]
  );

  const latestVersionMeta = useMemo(() => {
    let maxVer = 1;
    let latestReason = "Default platform baseline";
    for (const p of policies) {
      for (const v of p.policy_versions ?? []) {
        if (v.version_number >= maxVer) {
          maxVer = v.version_number;
          latestReason = v.change_reason;
        }
      }
    }
    return { maxVer, latestReason };
  }, [policies]);

  async function saveChanges() {
    if (!changedPolicyKeys.length || saving) return;
    if (changeReason.trim().length < 5) {
      setError("Provide a short audit reason (at least 5 characters) before saving policy updates.");
      return;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      for (const key of changedPolicyKeys) {
        const res = await fetch("/api/v1/policies", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            policyKey: key,
            scope,
            value: draftValues[key],
            changeReason: changeReason.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? `Failed updating ${key}.`);
      }
      setFeedback(`Published ${changedPolicyKeys.length} policy change(s) at ${scope} scope.`);
      setChangeReason("");
      invalidateClientCache("settings:policies");
      await loadPolicies(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish policy changes.");
    } finally {
      setSaving(false);
    }
  }

  const permissionHistoryRows = useMemo(
    () =>
      auditLogs.filter((log) =>
        log.action.includes("PERMISSION") ||
        log.action.includes("CUSTOM_ROLE") ||
        log.resourceType.includes("permission")
      ),
    [auditLogs]
  );

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (outcomeFilter && log.outcome !== outcomeFilter) return false;
      if (q && !`${log.action} ${log.actorName} ${log.resourceType} ${log.reason}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [auditLogs, auditSearch, outcomeFilter]);

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "policies", label: "Policies" },
    { id: "history", label: "Permissions history" },
    { id: "audit", label: "Audit log" },
    { id: "security", label: "Security & Profile" },
    { id: "preview", label: "Workspace preview" },
  ];

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header */}
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
          Settings &amp; Governance
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Manage centralized academic policies, permission audit history, platform security invariants, and personal preferences.
        </p>
      </div>

      {/* 5 Horizontal Tabs */}
      <div role="tablist" aria-label="Settings and Governance tabs" className="flex flex-wrap gap-6 border-b border-[var(--border)]">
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

      {error && <AlertBanner tone="error" role="alert">{error}</AlertBanner>}
      {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

      {/* TAB 1: POLICIES */}
      {activeTab === "policies" && (
        <div className="space-y-5">
          {/* Scope & Version History Header */}
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <span>Scope</span>
              <div className="relative">
                <Globe className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <select
                  aria-label="Policy scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as typeof scope)}
                  className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 text-xs font-semibold"
                >
                  <option value="GLOBAL">Global</option>
                  <option value="ORGANIZATION">Organization</option>
                  <option value="COURSE">Course</option>
                  <option value="BATCH">Batch</option>
                </select>
              </div>
            </label>

            <button
              type="button"
              onClick={() => setVersionHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              <History className="h-3.5 w-3.5" /> Version history
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
            {/* Left Grouped Policy Cards */}
            <div className="space-y-4">
              {loadingPolicies ? (
                <Card className="p-8 text-center text-xs text-[var(--text-muted)]">
                  Loading centralized policies…
                </Card>
              ) : (
                POLICY_GROUPS.map((group) => {
                  const isOpen = Boolean(openPolicyGroups[group.id]);
                  const dirtyCount = group.keys.filter(
                    (item) => String(draftValues[item.key]) !== String(savedValues[item.key])
                  ).length;
                  return (
                  <Card key={group.id} className="overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpenPolicyGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                      }
                      className="flex w-full items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--primary-soft)] px-5 py-3.5 text-left transition hover:bg-[var(--primary-subtle)]/60"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] shadow-xs">
                          {group.icon}
                        </span>
                        <div>
                          <h2 className="text-sm font-bold text-[var(--text-primary)]">{group.title}</h2>
                          <p className="text-xs text-[var(--text-secondary)]">{group.subtitle}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {dirtyCount > 0 ? (
                          <StatusBadge tone="brand">{dirtyCount} modified</StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral">{group.keys.length} rules</StatusBadge>
                        )}
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 text-[var(--text-muted)] transition-transform duration-150",
                            isOpen && "rotate-180"
                          )}
                        />
                      </div>
                    </button>

                    {isOpen && (
                    <div className="divide-y divide-[var(--border)] px-5 acc-animate-fade-up">
                      {group.keys.map((item) => {
                        const policyMeta = policies.find((p) => p.key === item.key);
                        const valueType = policyMeta?.value_type ?? policyMeta?.valueType ?? "NUMBER";
                        const currentVal = draftValues[item.key];
                        const isDirty = String(currentVal) !== String(savedValues[item.key]);

                        return (
                          <div key={item.key} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                                  {item.label}
                                </span>
                                {isDirty && <StatusBadge tone="brand">Modified</StatusBadge>}
                              </div>
                              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.help}</p>
                            </div>

                            {valueType === "BOOLEAN" ? (
                              <button
                                type="button"
                                role="switch"
                                aria-checked={Boolean(currentVal)}
                                aria-label={item.label}
                                onClick={() =>
                                  setDraftValues((prev) => ({ ...prev, [item.key]: !Boolean(prev[item.key]) }))
                                }
                                className={cn(
                                  "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                                  Boolean(currentVal) ? "bg-[var(--primary)]" : "bg-[var(--border-strong)]"
                                )}
                              >
                                <span
                                  className={cn(
                                    "inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform",
                                    Boolean(currentVal) ? "translate-x-5" : "translate-x-0.5"
                                  )}
                                />
                              </button>
                            ) : (
                              <div className="flex h-9 w-36 shrink-0 items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 focus-within:border-[var(--primary)]">
                                <input
                                  type="number"
                                  aria-label={item.label}
                                  value={Number(currentVal ?? 0)}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                                  }
                                  className="w-full bg-transparent text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:outline-none"
                                />
                                {item.unit && (
                                  <span className="ml-1.5 text-xs text-[var(--text-muted)]">{item.unit}</span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </Card>
                  );
                })
              )}

              {/* Account Security Invariant Notice Card */}
              <Card className="overflow-hidden">
                <div className="flex items-start gap-3 border-b border-[var(--border)] bg-[var(--primary-soft)] px-5 py-3.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] shadow-xs">
                    <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">Account security</h2>
                    <p className="text-xs text-[var(--text-secondary)]">Manage account access and authentication safeguards.</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                      Require two-factor authentication (2FA)
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Managed at the Supabase Auth provider layer (informational in this workspace; not overridden locally).
                    </p>
                  </div>
                  <StatusBadge tone="neutral">Auth Provider Managed</StatusBadge>
                </div>
              </Card>
            </div>

            {/* Right Status Sidebar */}
            <aside className="space-y-4">
              <Card className="p-5 space-y-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs text-[var(--text-muted)]">Policy version</p>
                    <p className="text-base font-bold text-[var(--text-primary)] tabular-nums">
                      v{latestVersionMeta.maxVer}.0 (Active)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{latestVersionMeta.latestReason}</p>
                  </div>
                </div>

                <div className="border-t border-[var(--border)] pt-4 flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--text-primary)]">
                    <Shield className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs text-[var(--text-muted)]">Protected owner</p>
                    <p className="text-sm font-bold text-[var(--text-primary)]">Super Admin (System)</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Only active Super Admins can publish or scope policy versions.
                    </p>
                  </div>
                </div>

                <div className="border-t border-[var(--border)] pt-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Audit safeguards
                  </div>
                  <ul className="mt-3 space-y-2 text-xs text-[var(--text-secondary)]">
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" /> All policy changes are logged
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" /> Previous versions are retained
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" /> Changes record actor, time &amp; reason
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" /> Historical grades remain preserved
                    </li>
                  </ul>
                </div>
              </Card>
            </aside>
          </div>

          {/* Sticky Bottom Action Bar */}
          <Card className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 border-[var(--border-strong)] bg-[var(--surface)]/95 p-4 shadow-[var(--shadow-lg)] backdrop-blur-md">
            <div className="min-w-[220px] flex-1">
              <input
                type="text"
                maxLength={300}
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                disabled={!changedPolicyKeys.length}
                placeholder={
                  changedPolicyKeys.length
                    ? `Reason for ${changedPolicyKeys.length} policy update(s) (min 5 chars)…`
                    : "Edit any rule above to publish a new policy version"
                }
                aria-label="Policy change reason"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!changedPolicyKeys.length || saving}
                onClick={() => {
                  setDraftValues(savedValues);
                  setChangeReason("");
                }}
                className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-45"
              >
                Discard changes
              </button>
              <button
                type="button"
                disabled={!changedPolicyKeys.length}
                onClick={() => setPreviewOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--primary)]/35 bg-[var(--primary-soft)] px-4 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-subtle)] disabled:opacity-45"
              >
                <Eye className="h-3.5 w-3.5" /> Preview impact
              </button>
              <button
                type="button"
                disabled={!changedPolicyKeys.length || saving || changeReason.trim().length < 5}
                onClick={() => void saveChanges()}
                className="h-10 rounded-xl bg-[var(--primary)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-45"
              >
                {saving ? "Publishing…" : "Save changes"}
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: PERMISSIONS HISTORY */}
      {activeTab === "history" && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Permissions &amp; Authority Audit History</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Immutable history of user overrides, custom roles, and template applications.
              </p>
            </div>
            <Link
              href="/dashboard/super-admin/users?tab=roles"
              className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              Manage roles &amp; template rollbacks →
            </Link>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Reason / Details</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {permissionHistoryRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">
                      No permission changes logged yet.
                    </td>
                  </tr>
                ) : (
                  permissionHistoryRows.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--background)]/75">
                      <td className="px-4 py-3 font-mono font-semibold">{log.action}</td>
                      <td className="px-4 py-3">{log.actorName}</td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{log.reason}</td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={log.outcome === "DENIED" ? "error" : "success"}>{log.outcome}</StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-muted)] tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: AUDIT LOG */}
      {activeTab === "audit" && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Platform Security &amp; Compliance Audit Log</h2>
              <p className="text-xs text-[var(--text-muted)]">Append-only record of critical platform events.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search audit logs…"
                  aria-label="Search audit logs"
                  className="h-9 rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs"
                />
              </div>
              <select
                aria-label="Filter audit outcome"
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value)}
                className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
              >
                <option value="">All outcomes</option>
                <option value="SUCCESS">Success</option>
                <option value="DENIED">Denied</option>
                <option value="ERROR">Error</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 font-semibold text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredAudits.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[var(--text-muted)]">
                      No audit events match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredAudits.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--background)]/75">
                      <td className="px-4 py-3 font-mono font-semibold text-[var(--text-primary)]">{log.action}</td>
                      <td className="px-4 py-3">{log.actorName}</td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{log.resourceType}</td>
                      <td className="px-4 py-3 max-w-xs truncate text-[var(--text-secondary)]">{log.reason}</td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={log.outcome === "DENIED" ? "error" : log.outcome === "ERROR" ? "warning" : "success"}>
                          {log.outcome}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-muted)] tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 4: SECURITY, PROFILE & COMMS */}
      {activeTab === "security" && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2">
            {(
              [
                ["overview", "Owner Security & Access"],
                ["profile", "My Profile & Theme Preferences"],
                ["announcements", "Platform Announcements"],
                ["support", "Support Inbox"],
              ] as Array<[SecuritySection, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSecuritySection(id)}
                className={cn(
                  "rounded-xl px-3.5 py-2 text-xs font-semibold transition",
                  securitySection === id
                    ? "bg-[var(--primary-subtle)] text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {securitySection === "overview" && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[var(--primary)]" />
                  <h2 className="text-sm font-bold">Protected Owner Invariant</h2>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  The active Super Admin account is shielded by server-side RBAC, SQL `require_owner` checks, and `manage_lms_account` safeguards against demotion, suspension, archival, or restrictive permission overrides.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <StatusBadge tone="success">Mode: {mode === "supabase" ? "Live Supabase" : "Development Demo"}</StatusBadge>
                  <StatusBadge tone="brand">Audit Log Active</StatusBadge>
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--info)]" />
                  <h2 className="text-sm font-bold">Quick Governance Shortcuts</h2>
                </div>
                <div className="grid gap-2 text-xs">
                  <Link href="/dashboard/super-admin/notifications" className="rounded-xl border border-[var(--border)] px-3.5 py-2.5 font-semibold hover:border-[var(--primary)]">
                    Open Notification Center →
                  </Link>
                  <Link href="/dashboard/super-admin/policies" className="rounded-xl border border-[var(--border)] px-3.5 py-2.5 font-semibold hover:border-[var(--primary)]">
                    Classic Policy Engine Route →
                  </Link>
                </div>
              </Card>
            </div>
          )}

          {securitySection === "profile" && <UserSettingsWorkspace roleLabel="Super Admin" />}
          {securitySection === "announcements" && <AnnouncementsWorkspace role="SUPER_ADMIN" />}
          {securitySection === "support" && <SupportWorkspace role="SUPER_ADMIN" />}
        </div>
      )}

      {/* TAB 5: WORKSPACE PREVIEW */}
      {activeTab === "preview" && <PermissionSimulatorPanel mode={mode} />}

      {/* Policy Preview Modal */}
      <Dialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Policy Change Impact Preview"
        description={`Dry run at ${scope} scope — historical grades and records remain untouched.`}
      >
        <div className="space-y-3 text-xs">
          {changedPolicyKeys.map((key) => (
            <div key={key} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] p-3">
              <span className="font-mono font-semibold">{key}</span>
              <div className="flex items-center gap-2">
                <StatusBadge tone="neutral">{String(savedValues[key])}</StatusBadge>
                <span>→</span>
                <StatusBadge tone="brand">{String(draftValues[key])}</StatusBadge>
              </div>
            </div>
          ))}
          <div className="flex justify-end pt-2">
            <button type="button" onClick={() => setPreviewOpen(false)} className="rounded-xl border border-[var(--border)] px-4 py-2 font-semibold">
              Close preview
            </button>
          </div>
        </div>
      </Dialog>

      {/* Version History Modal */}
      <Dialog
        open={versionHistoryOpen}
        onClose={() => setVersionHistoryOpen(false)}
        title="Policy Version History"
        description="Published rule versions recorded across scopes."
        maxWidth="max-w-2xl"
      >
        <div className="max-h-96 divide-y divide-[var(--border)] overflow-y-auto text-xs">
          {policies
            .flatMap((p) =>
              (p.policy_versions ?? []).map((v) => ({
                key: p.key,
                name: p.name,
                ...v,
              }))
            )
            .sort((a, b) => b.version_number - a.version_number)
            .slice(0, 30)
            .map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    {row.name} <span className="font-mono text-[11px] text-[var(--text-muted)]">({row.key})</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    v{row.version_number} · {row.scope} · {row.change_reason}
                  </p>
                </div>
                <StatusBadge tone="brand">{JSON.stringify(row.value)}</StatusBadge>
              </div>
            ))}
        </div>
      </Dialog>
    </div>
  );
}
