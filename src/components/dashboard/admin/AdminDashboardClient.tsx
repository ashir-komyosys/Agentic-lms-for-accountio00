"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Download,
  GraduationCap,
  Plus,
  Users,
} from "lucide-react";
import { AlertBanner, Card, StatusBadge } from "@/components/ui/primitives";

export interface AdminDashboardData {
  isOwner: boolean;
  canReadOrganizations: boolean;
  organizationsCount: number | null;
  activeBatchesCount: number | null;
  enrolledStudentsCount: number | null;
  pendingApprovalsCount: number | null;
  quizResetsCount: number | null;
  certificatesEligibleCount: number | null;
  organizations: Array<{ id: string; name: string; shortCode: string; status: string }>;
  batches: Array<{ id: string; name: string; code: string; status: string; startDate: string }>;
  requests: Array<{
    id: string;
    title: string;
    requestCode: string;
    requestType: string;
    status: string;
  }>;
  partialError?: string | null;
}

export function AdminDashboardClient({ data }: { data: AdminDashboardData }) {
  const [quickOpen, setQuickOpen] = useState(false);
  const quickRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!quickOpen) return;
    const onDown = (e: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) setQuickOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQuickOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [quickOpen]);

  const totalPending =
    (data.pendingApprovalsCount ?? 0) + (data.quizResetsCount ?? 0);

  const kpis = [
    {
      label: "Partner Organizations",
      value: data.canReadOrganizations ? (data.organizationsCount ?? "Unavailable") : "Scoped",
      sub: data.canReadOrganizations ? "Active institutions" : "Assigned scope",
      href: "/dashboard/admin/users?tab=orgs",
      icon: <Building2 className="h-5 w-5" />,
    },
    {
      label: "Pending Approvals",
      value: data.pendingApprovalsCount ?? "Unavailable",
      sub: `${data.quizResetsCount ?? 0} quiz reset${(data.quizResetsCount ?? 0) === 1 ? "" : "s"} queued`,
      href: "/dashboard/admin/users?tab=approvals",
      icon: <CheckSquare className="h-5 w-5" />,
    },
    {
      label: "Active Batches",
      value: data.activeBatchesCount ?? "Unavailable",
      sub: "Courses & cohorts running",
      href: "/dashboard/admin/academics?tab=batches",
      icon: <BookOpen className="h-5 w-5" />,
    },
    {
      label: "Enrolled Students",
      value: data.enrolledStudentsCount ?? "Unavailable",
      sub: `${data.certificatesEligibleCount ?? 0} certificate eligible`,
      href: "/dashboard/admin/academics?tab=enrollments",
      icon: <Users className="h-5 w-5" />,
    },
  ];

  const quickActions = [
    { label: "Manage Users", href: "/dashboard/admin/users", icon: <Users className="h-4 w-4" /> },
    { label: "Create Course or Batch", href: "/dashboard/admin/academics", icon: <BookOpen className="h-4 w-4" /> },
    { label: "Enroll Students", href: "/dashboard/admin/academics?tab=enrollments", icon: <GraduationCap className="h-4 w-4" /> },
    { label: "Prepare Certificates", href: "/dashboard/admin/reports?tab=certificates", icon: <Award className="h-4 w-4" /> },
    { label: "Export Reports", href: "/dashboard/admin/reports", icon: <Download className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            {data.isOwner ? "Super Admin · Academic Operations" : "Accountio Admin · Operations"}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage partner universities, student approvals, batches, enrollments, and academic delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div ref={quickRef} className="relative">
            <button
              type="button"
              onClick={() => setQuickOpen((o) => !o)}
              aria-expanded={quickOpen}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-4 w-4" />
              <span>Quick Actions</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-85" />
            </button>
            {quickOpen && (
              <div className="absolute right-0 top-12 z-40 w-56 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-float)] acc-animate-scale-in">
                {quickActions.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    prefetch={true}
                    onClick={() => setQuickOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                  >
                    <span className="text-[var(--primary)]">{item.icon}</span>
                    <span>{item.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link
            href="/dashboard/admin/users?tab=approvals"
            prefetch={true}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:text-[var(--primary-accessible)]"
          >
            <CheckSquare className="h-4 w-4 text-[var(--primary)]" />
            <span>Action Center{totalPending > 0 ? ` (${totalPending})` : ""}</span>
          </Link>
        </div>
      </div>

      {data.partialError && <AlertBanner tone="warning">{data.partialError}</AlertBanner>}

      {/* 4 Clickable KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, idx) => (
          <Link
            key={kpi.label}
            href={kpi.href}
            prefetch={true}
            style={{ animationDelay: `${idx * 45}ms` }}
            className="group rounded-2xl acc-animate-fade-up focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            <Card interactive className="h-full p-5">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
                  {kpi.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">{kpi.label}</p>
                  <p className="mt-1 text-[28px] font-bold leading-none tracking-tight text-[var(--text-primary)] tabular-nums">
                    {kpi.value}
                  </p>
                </div>
              </div>
              <p className="mt-3.5 truncate text-xs text-[var(--text-muted)]">{kpi.sub}</p>
            </Card>
          </Link>
        ))}
      </div>

      {/* 2-Column Main Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Action Center Queue */}
        <Card className="p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <CheckSquare className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Action Center Queue
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Pending student approvals, teacher onboarding, and quiz resets
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/admin/users?tab=approvals"
              prefetch={true}
              className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              Open queue →
            </Link>
          </div>

          {data.requests.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-4 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-[var(--success)]" />
              <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                No pending requests right now
              </p>
              <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
                New applications and quiz reset requests within your scope will appear here for one-click review.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              {data.requests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--primary-soft)]/35"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {req.title}
                      </p>
                      <StatusBadge tone={req.status === "PENDING" ? "warning" : "neutral"}>
                        {req.status}
                      </StatusBadge>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {req.requestCode} · {req.requestType.replaceAll("_", " ")}
                    </p>
                  </div>
                  <Link
                    href="/dashboard/admin/users?tab=approvals"
                    prefetch={true}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-soft)]"
                  >
                    <span>Review</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Right: Partner Organizations & Batches */}
        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Organizations &amp; Batches
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Active institutions and cohorts
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/admin/academics"
              prefetch={true}
              className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              Manage →
            </Link>
          </div>

          <div className="mt-4 space-y-2.5">
            {data.organizations.slice(0, 3).map((org) => (
              <div
                key={org.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs transition-colors hover:border-[var(--primary)]/40 hover:bg-[var(--surface)]"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-primary)]">{org.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{org.shortCode}</p>
                </div>
                <StatusBadge tone="success">{org.status}</StatusBadge>
              </div>
            ))}

            {data.batches.slice(0, 3).map((batch) => (
              <div
                key={batch.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs transition-colors hover:border-[var(--primary)]/40 hover:bg-[var(--surface)]"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-primary)]">{batch.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {batch.code} · {batch.startDate}
                  </p>
                </div>
                <StatusBadge tone={batch.status === "ACTIVE" ? "brand" : "neutral"}>
                  {batch.status}
                </StatusBadge>
              </div>
            ))}

            {data.organizations.length === 0 && data.batches.length === 0 && (
              <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No active organizations or batches in your current scope yet.
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
