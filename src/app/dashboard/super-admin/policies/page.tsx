"use client";

import React, { useEffect, useState } from "react";
import { Sliders, ShieldCheck, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { Card, StatusBadge } from "@/components/ui/primitives";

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
      .catch(() => {})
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
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Centralized Policy Engine</h1>
          <p className="text-xs text-[var(--acc-text-secondary)]">
            Configure academic rules, quiz thresholds, attendance intervals, and certification criteria with version history. Security invariants cannot be disabled.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-7">
            <div className="flex items-center gap-2 mb-4">
              <Sliders className="h-4 w-4 text-[#EA5003]" />
              <h2 className="text-sm font-bold">Registered Policies</h2>
            </div>

            {loading ? (
              <p className="text-xs text-[var(--acc-text-secondary)]">Loading policies...</p>
            ) : (
              <div className="divide-y divide-[var(--acc-border)]">
                {policies.map((p) => {
                  const isInvariant = p.is_security_invariant ?? p.isSecurityInvariant;
                  const defVal = p.default_value ?? p.defaultValue;
                  const latestVer = p.policy_versions?.[p.policy_versions.length - 1];
                  return (
                    <div
                      key={p.key}
                      className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold">{p.name}</span>
                          {isInvariant && (
                            <StatusBadge tone="error">
                              <ShieldCheck className="h-3 w-3" /> Invariant
                            </StatusBadge>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-[var(--acc-text-secondary)]">{p.key}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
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
                            className="font-semibold text-[#EA5003] hover:underline"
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
            <h2 className="text-sm font-bold">Publish New Policy Version</h2>
            <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">
              Changes take effect for new evaluations while preserving finalized historical academic records.
            </p>

            <form onSubmit={handlePublish} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Policy Key</label>
                <select
                  value={selectedKey}
                  onChange={(e) => setSelectedKey(e.target.value)}
                  className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs font-mono"
                >
                  {policies
                    .filter((p) => !(p.is_security_invariant ?? p.isSecurityInvariant))
                    .map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.key}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Scope</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as typeof scope)}
                  className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs"
                >
                  <option value="GLOBAL">Global Platform</option>
                  <option value="ORGANIZATION">Organization</option>
                  <option value="COURSE">Course</option>
                  <option value="BATCH">Batch</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">New Value</label>
                <input
                  required
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="e.g. 70, 10, true, false"
                  className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Change Reason</label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Explain why this policy version is being published..."
                  className="w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 text-xs"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}
              {feedback && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> {feedback}
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-lg bg-[#EA5003] py-2 text-xs font-semibold text-white hover:bg-[#D94700]"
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
