"use client";

import React, { useEffect, useState } from "react";
import { Sliders, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

interface PolicyItem {
  id?: string;
  key: string;
  category: string;
  name: string;
  description?: string;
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
  }>;
}

export default function PolicyEnginePage() {
  const [policies, setPolicies] = useState<PolicyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState("");
  const [scope, setScope] = useState<"GLOBAL" | "ORGANIZATION" | "COURSE" | "BATCH">("GLOBAL");
  const [newValue, setNewValue] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const loadPolicies = () => {
    setLoading(true);
    fetch("/api/v1/policies")
      .then((r) => r.json())
      .then((data) => {
        setIsDemoMode(data.source === "demo_mock");
        setPolicies(data.policies ?? []);
        if ((data.policies ?? []).length > 0 && !selectedKey) {
          setSelectedKey(data.policies[0].key);
        }
      })
      .catch(() => setError("Could not load policies."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPolicies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);

    let parsedVal: unknown = newValue;
    if (newValue === "true") parsedVal = true;
    else if (newValue === "false") parsedVal = false;
    else if (!Number.isNaN(Number(newValue)) && newValue.trim() !== "") parsedVal = Number(newValue);

    const res = await fetch("/api/v1/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        policyKey: selectedKey,
        scope,
        value: parsedVal,
        changeReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.message ?? "Failed to publish policy version.");
    } else {
      setFeedback(`Published version v${data.version.version_number} for ${selectedKey}.`);
      setChangeReason("");
      loadPolicies();
    }
  };

  return (
    <AppShell
      roleLabel="Super Admin · Policy Engine"
      roleCode="SUPER_ADMIN"
      userName="Platform Owner"
      userEmail="policy-engine@accountio.ai"
      isDemoMode={isDemoMode}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[
        { label: "Super Admin", href: "/dashboard/super-admin" },
        { label: "Central Policy Engine" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Governance & Academic Rules"
          title="Centralized Policy Engine"
          description="Configure quiz thresholds, attempt limits, QR intervals, upload limits, and certification rules with version history. Security invariants remain protected."
        />

        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-7">
            <SectionHeader
              icon={<Sliders className="h-4 w-4" />}
              title="Registered Policies"
              description="Click Edit on any configurable rule to stage a new scoped version."
            />

            {loading ? (
              <div className="mt-4 space-y-2.5">
                <SkeletonBlock className="h-12 w-full" />
                <SkeletonBlock className="h-12 w-full" />
                <SkeletonBlock className="h-12 w-full" />
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border)]">
                {policies.map((p) => {
                  const isInvariant = p.is_security_invariant ?? p.isSecurityInvariant;
                  const defVal = p.default_value ?? p.defaultValue;
                  const latestVer = p.policy_versions?.[p.policy_versions.length - 1];
                  return (
                    <div
                      key={p.key}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            {p.name}
                          </span>
                          {isInvariant && (
                            <StatusBadge tone="error">
                              <ShieldCheck className="h-3 w-3" /> Invariant
                            </StatusBadge>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">{p.key}</p>
                      </div>
                      <div className="flex items-center gap-2.5 text-xs shrink-0">
                        <StatusBadge tone="brand">
                          Effective: {JSON.stringify(latestVer ? latestVer.value : defVal)}
                        </StatusBadge>
                        {!isInvariant && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedKey(p.key);
                              setNewValue(String(latestVer ? latestVer.value : defVal));
                            }}
                            className="font-semibold text-[var(--primary-accessible)] hover:underline"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5 lg:col-span-5 h-fit">
            <SectionHeader
              icon={<ShieldCheck className="h-4 w-4" />}
              title="Publish New Policy Version"
              description="Changes apply to new evaluations while preserving finalized historical academic records."
            />

            <form onSubmit={handlePublish} className="mt-4 space-y-3.5">
              <label className="acc-form-field">
                Policy Key
                <select
                  value={selectedKey}
                  onChange={(e) => setSelectedKey(e.target.value)}
                  className="font-mono text-xs"
                >
                  {policies
                    .filter((p) => !(p.is_security_invariant ?? p.isSecurityInvariant))
                    .map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.key}
                      </option>
                    ))}
                </select>
              </label>

              <label className="acc-form-field">
                Scope
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as typeof scope)}
                >
                  <option value="GLOBAL">Global Platform</option>
                  <option value="ORGANIZATION">Organization</option>
                  <option value="COURSE">Course</option>
                  <option value="BATCH">Batch</option>
                </select>
              </label>

              <label className="acc-form-field">
                New Value
                <input
                  required
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="e.g. 70, 10, true, false"
                />
              </label>

              <label className="acc-form-field">
                Change Reason
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Explain why this policy version is being published..."
                />
              </label>

              {error && (
                <AlertBanner tone="error" role="alert">
                  {error}
                </AlertBanner>
              )}
              {feedback && <AlertBanner tone="success">{feedback}</AlertBanner>}

              <button
                type="submit"
                className="flex h-11 w-full items-center justify-center rounded-xl bg-[var(--primary)] text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
              >
                Publish Policy Version
              </button>
            </form>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
