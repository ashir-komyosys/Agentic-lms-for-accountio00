"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CheckCircle2, CircleAlert, Clock3, Loader2, ShieldCheck } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { Card, StatusBadge } from "@/components/ui/primitives";

type MarkedState =
  | { kind: "loading" }
  | {
      kind: "marked";
      alreadyMarked?: boolean;
      status: string;
      checkedInAt: string;
      courseName: string;
      batchName: string;
      lectureTitle: string;
    }
  | { kind: "error"; message: string };

function ScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("t") ?? "";
  const [state, setState] = useState<MarkedState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/v1/attendance/qr/exchange", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(token ? { token } : {}),
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;

        if (data.status === "LOGIN_REQUIRED" || res.status === 401) {
          router.replace(`/auth/signin?next=${encodeURIComponent("/attendance/scan")}`);
          return;
        }

        if (res.status === 409 && data.error === "DUPLICATE_CHECKIN") {
          setState({
            kind: "marked",
            alreadyMarked: true,
            status: "PRESENT",
            checkedInAt: new Date().toISOString(),
            courseName: "Class session",
            batchName: "Active batch",
            lectureTitle: "Attendance already recorded",
          });
          return;
        }

        if (!res.ok) {
          setState({
            kind: "error",
            message: data.message ?? data.error ?? "Unable to mark attendance.",
          });
          return;
        }

        const record = data.record ?? {};
        const meta = data.sessionMeta ?? {};
        setState({
          kind: "marked",
          status: record.status ?? "PRESENT",
          checkedInAt: record.checked_in_at ?? record.checkedInAt ?? new Date().toISOString(),
          courseName: meta.courseName ?? "Course",
          batchName: meta.batchName ?? "Batch",
          lectureTitle: meta.lectureTitle ?? "Lecture",
        });
      } catch {
        if (active) {
          setState({ kind: "error", message: "Network error while verifying QR attendance." });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [router, token]);

  const timestamp = state.kind === "marked" ? new Date(state.checkedInAt) : null;

  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--background)] p-4">
      <Card className="w-full max-w-md space-y-5 p-6 text-center acc-animate-scale-in">
        <div className="flex justify-center">
          <AccountioLogo />
        </div>

        {state.kind === "loading" && (
          <div className="space-y-3 py-6">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[var(--primary)]" />
            <h1 className="text-lg font-bold text-[var(--text-primary)]">
              Verifying classroom QR…
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Checking session window and recording your attendance.
            </p>
          </div>
        )}

        {state.kind === "marked" && timestamp && (
          <div className="space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--success)]/15 text-[var(--success)]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)]">
                {state.alreadyMarked ? "Attendance already marked" : "Your attendance is marked"}
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {state.courseName} · {state.batchName}
              </p>
              <p className="text-xs text-[var(--text-muted)]">{state.lectureTitle}</p>
            </div>

            <div className="flex justify-center">
              <StatusBadge tone={state.status === "LATE" ? "warning" : "success"}>
                {state.status}
              </StatusBadge>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-left text-xs">
              <div className="flex items-start gap-2">
                <CalendarDays className="mt-0.5 h-3.5 w-3.5 text-[var(--primary)]" />
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Day &amp; Date
                  </span>
                  <strong className="text-[var(--text-primary)]">
                    {timestamp.toLocaleDateString(undefined, {
                      weekday: "short",
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </strong>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock3 className="mt-0.5 h-3.5 w-3.5 text-[var(--primary)]" />
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Server Time
                  </span>
                  <strong className="text-[var(--text-primary)] tabular-nums">
                    {timestamp.toLocaleTimeString()}
                  </strong>
                </div>
              </div>
            </div>

            <Link
              href="/dashboard/student/schedule-attendance"
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)]"
            >
              Open Schedule &amp; Attendance
            </Link>
          </div>
        )}

        {state.kind === "error" && (
          <div className="space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--danger-bg)] text-[var(--danger)]">
              <CircleAlert className="h-8 w-8" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[var(--text-primary)]">
                Could not mark attendance
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{state.message}</p>
            </div>
            <Link
              href="/dashboard/student/schedule-attendance"
              className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
            >
              Go to Schedule &amp; Attendance
            </Link>
          </div>
        )}

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
          Verified by Accountio server time &amp; signed QR
        </p>
      </Card>
    </main>
  );
}

export default function AttendanceScanPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-[var(--background)] p-4">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
        </main>
      }
    >
      <ScanInner />
    </Suspense>
  );
}
