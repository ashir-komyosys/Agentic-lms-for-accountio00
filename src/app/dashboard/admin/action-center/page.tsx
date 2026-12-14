"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV } from "@/components/layout/RoleNav";
import { Card, StatusBadge } from "@/components/ui/primitives";

interface ApprovalItem {
  id: string;
  request_code: string;
  request_type: string;
  title: string;
  reason: string | null;
  status: string;
  version: number;
  created_at: string;
}

export default function ActionCenterPage() {
  const [requests, setRequests] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const fetchRequests = () => {
    setLoading(true);
    fetch(`/api/v1/approvals?status=${encodeURIComponent(statusFilter)}`)
      .then((r) => r.json())
      .then((d) => { setRequests(d.requests ?? []); setIsDemoMode(d.mode === "demo_mock"); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleDecision = async (req: ApprovalItem, decision: "APPROVED" | "REJECTED") => {
    setMessage(null);
    setError(null);
    const reason =
      decision === "APPROVED"
        ? "Approved after verification in Action Center."
        : "Rejected during Action Center review.";

    const res = await fetch("/api/v1/approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: req.id,
        decision,
        reason,
        expectedVersion: req.version,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.message ?? "Decision failed.");
    } else {
      setMessage(`${req.request_code} marked as ${decision}.`);
      fetchRequests();
    }
  };

  return (
    <AppShell
      roleLabel="Centralized Action Center"
      roleCode="ADMIN"
      userName="Reviewer"
      userEmail="operations@accountio.ai"
      isDemoMode={isDemoMode}
      navGroups={ADMIN_NAV}
      breadcrumbs={[
        { label: "Admin", href: "/dashboard/admin" },
        { label: "Action Center" },
      ]}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Centralized Action Center</h1>
            <p className="text-xs text-[var(--acc-text-secondary)]">
              Transactional approval queue preventing duplicate concurrent decisions.
            </p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[var(--acc-border)] bg-[var(--acc-surface)] px-3 py-2 text-xs font-semibold"
          >
            <option value="PENDING">Pending</option>
            <option value="INFO_REQUESTED">Info Requested</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
        )}
        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
            {message}
          </div>
        )}

        <Card className="p-5">
          {loading ? (
            <p className="text-xs text-[var(--acc-text-secondary)]">Loading approval queue...</p>
          ) : requests.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--acc-text-secondary)]">
              No requests matching status {statusFilter}.
            </p>
          ) : (
            <div className="divide-y divide-[var(--acc-border)]">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#EA5003]">{req.request_code}</span>
                      <StatusBadge tone="neutral">{req.request_type}</StatusBadge>
                    </div>
                    <p className="mt-1 text-sm font-semibold">{req.title}</p>
                    {req.reason && (
                      <p className="text-xs text-[var(--acc-text-secondary)]">{req.reason}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={
                        req.status === "APPROVED"
                          ? "success"
                          : req.status === "REJECTED"
                          ? "error"
                          : "warning"
                      }
                    >
                      {req.status}
                    </StatusBadge>
                    {req.status === "PENDING" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDecision(req, "APPROVED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(req, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
