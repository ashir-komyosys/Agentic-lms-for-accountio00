"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CheckSquare, Mail, XCircle } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import AccountAccess from "./AccountAccess";

interface ApprovalItem {
  id: string;
  request_code: string;
  request_type: string;
  title: string;
  reason: string | null;
  status: string;
  version: number;
  created_at: string;
  applicant_email_verified?: boolean | null;
}

export default function ActionCenter({
  manageAccounts,
  showAccountDirectory,
  embedded = false,
  initialTypeFilter = "",
}: {
  manageAccounts: boolean;
  showAccountDirectory: boolean;
  embedded?: boolean;
  initialTypeFilter?: string;
}) {
  const router = useRouter();
  const [requests, setRequests] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [typeFilter, setTypeFilter] = useState(initialTypeFilter);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Record<string, string>>({});
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setRequests([]);
    setError(null);
    fetch(`/api/v1/approvals?status=${encodeURIComponent(statusFilter)}${typeFilter ? `&type=${encodeURIComponent(typeFilter)}` : ""}`, {
      signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (!signal.aborted) {
          setLive(data.mode !== "demo_mock");
          setRequests(data.requests);
        }
      })
      .catch(() => {
        if (!signal.aborted) setError("Could not load approvals.");
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [statusFilter, typeFilter, revision]);

  const handleDecision = async (req: ApprovalItem, decision: "APPROVED" | "REJECTED" | "INFO_REQUESTED") => {
    setMessage(null);
    setError(null);
    const reason = decision === "INFO_REQUESTED" ? questions[req.id]?.trim() :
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
      refresh((n) => n + 1);
      router.refresh();
    }
  };

  const handleResendVerification = async (req: ApprovalItem) => {
    setMessage(null);
    setError(null);
    setResendingId(req.id);
    try {
      const res = await fetch("/api/v1/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: req.id, action: "resend_verification" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not resend verification email.");
      } else {
        setMessage(data.message ?? `Verification email resent for ${req.request_code}.`);
        if (data.alreadyVerified) refresh((n) => n + 1);
      }
    } catch {
      setError("Network error while resending verification email.");
    } finally {
      setResendingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {!embedded ? (
        <PageHeader
          eyebrow="Operational Review Queue"
          title="Centralized Action Center"
          description="Transactional approval queue preventing duplicate concurrent decisions across applications, quiz resets, and escalations."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter request type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              >
                <option value="">All types</option>
                <option value="STUDENT_APPLICATION">Student Applications</option>
                <option value="TEACHER_APPLICATION">Teacher Requests</option>
                <option value="QUIZ_RESET">Quiz Resets</option>
              </select>
              <select
                aria-label="Filter approval status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              >
                <option value="PENDING">Pending</option>
                <option value="INFO_REQUESTED">Info Requested</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Approvals & Action Queue</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Review student registrations, teacher applications, and quiz reset requests transactionally.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter request type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">All types</option>
              <option value="STUDENT_APPLICATION">Student Applications</option>
              <option value="TEACHER_APPLICATION">Teacher Requests</option>
              <option value="QUIZ_RESET">Quiz Resets</option>
            </select>
            <select
              aria-label="Filter approval status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="PENDING">Pending</option>
              <option value="INFO_REQUESTED">Info Requested</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>
      )}

      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}
      {message && <AlertBanner tone="success">{message}</AlertBanner>}

      <Card className="p-5">
        {loading ? (
          <div className="space-y-3">
            <SkeletonBlock className="h-14 w-full" />
            <SkeletonBlock className="h-14 w-full" />
            <SkeletonBlock className="h-14 w-full" />
          </div>
        ) : requests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <CheckSquare className="h-8 w-8 text-[var(--text-muted)]" />
            <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
              No requests matching status {statusFilter.replaceAll("_", " ")}.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--primary-accessible)]">
                      {req.request_code}
                    </span>
                    <StatusBadge tone="neutral">{req.request_type.replaceAll("_", " ")}</StatusBadge>
                    {live && req.request_type !== "QUIZ_RESET" && req.applicant_email_verified === false && (
                      <StatusBadge tone="warning">Email unverified</StatusBadge>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{req.title}</p>
                  {live && req.request_type !== "QUIZ_RESET" && req.status === "PENDING" && (
                    <form className="mt-2 flex flex-wrap items-center gap-2 text-xs" onSubmit={e => {
                      e.preventDefault();
                      void handleDecision(req, "INFO_REQUESTED");
                    }}>
                      <input
                        aria-label={"Question for " + req.request_code}
                        className="h-9 min-w-[210px] rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                        placeholder="What needs clarification?"
                        required
                        minLength={3}
                        maxLength={2000}
                        value={questions[req.id] ?? ""}
                        onChange={e => setQuestions({ ...questions, [req.id]: e.target.value })}
                      />
                      <button
                        type="submit"
                        disabled={(questions[req.id]?.trim().length ?? 0) < 3}
                        className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] disabled:opacity-50"
                      >
                        Request information
                      </button>
                    </form>
                  )}
                  {req.reason && (
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{req.reason}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                      {live && req.request_type !== "QUIZ_RESET" && req.applicant_email_verified === false && (
                        <button
                          type="button"
                          disabled={resendingId === req.id}
                          onClick={() => void handleResendVerification(req)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:text-[var(--primary-accessible)] disabled:opacity-50"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          {resendingId === req.id ? "Sending…" : "Resend verification"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDecision(req, "APPROVED")}
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--success)] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(req, "REJECTED")}
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--danger)] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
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

      {manageAccounts && <AccountAccess showDirectory={showAccountDirectory} />}
    </div>
  );
}
