import { CourseManager } from "@/components/dashboard/CourseManager";
import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import Link from "next/link";
import { Award, BookOpen, Calendar, FileCheck2, QrCode, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { TEACHER_NAV } from "@/components/layout/RoleNav";
import {
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function TeacherDashboardPage() {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [assignments, scheduled, activeSessions, coursework] = await Promise.all([
    admin
      .from("teacher_assignments")
      .select("batch_id, course_id, batches(name, code), courses(title)")
      .eq("teacher_id", context.userId)
      .eq("is_active", true),
    admin
      .from("scheduled_classes")
      .select("id, title, session_date, starts_at, ends_at, status, classroom_location", { count: "exact" })
      .eq("teacher_id", context.userId)
      .gte("starts_at", new Date().toISOString())
      .neq("status", "CANCELLED")
      .order("starts_at", { ascending: true })
      .limit(5),
    admin
      .from("attendance_sessions")
      .select("id, session_code, rotation_seconds, window_minutes, status, expires_at", { count: "exact" })
      .eq("teacher_id", context.userId)
      .eq("status", "ACTIVE")
      .gt("expires_at", new Date().toISOString())
      .limit(3),
    admin.rpc("academic_assignments", { actor: context.userId, payload: { action: "list" } }),
  ]);

  return (
    <AppShell
      roleLabel="Teacher Workspace"
      roleCode="TEACHER"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={TEACHER_NAV}
      breadcrumbs={[{ label: "Teacher" }, { label: "Dashboard" }]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Teacher Workspace"
          title={`Welcome, ${context.fullName}`}
          description="Scoped to your assigned courses and mixed-organization batches. Quiz reset and progression overrides follow platform policy."
          actions={
            <Link
              href="/dashboard/teacher/attendance"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              <QrCode className="h-4 w-4" /> Attendance sessions
            </Link>
          }
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <a href="#assignments-summary" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Assigned Batches"
              value={assignments.error ? "Unavailable" : (assignments.data ?? []).length}
              icon={<Users className="h-4 w-4" />}
            />
          </a>
          <Link href="/dashboard/teacher/schedules" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Upcoming Classes"
              value={scheduled.error ? "Unavailable" : scheduled.count ?? "Unavailable"}
              icon={<Calendar className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/teacher/attendance" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Active QR Sessions"
              value={activeSessions.error ? "Unavailable" : activeSessions.count ?? "Unavailable"}
              sublabel="Current open windows"
              icon={<QrCode className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/teacher/assignments" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Assignments"
              value={!coursework.error && Array.isArray(coursework.data?.assignments) ? coursework.data.assignments.length : "Unavailable"}
              icon={<FileCheck2 className="h-4 w-4" />} />
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <Card id="assignments-summary" className="p-5 lg:col-span-6">
            <SectionHeader icon={<BookOpen className="h-4 w-4" />} title="Assigned Courses & Batches" />
            {assignments.error ? (
              <p className="py-6 text-xs text-[var(--danger)]">Assignments are temporarily unavailable.</p>
            ) : (assignments.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)]">
                No batches assigned yet. Accountio Admin assigns batches after teacher approval.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {(assignments.data ?? []).map((a) => {
                  const batch = Array.isArray(a.batches) ? a.batches[0] : a.batches;
                  const course = Array.isArray(a.courses) ? a.courses[0] : a.courses;
                  return (
                    <div
                      key={a.batch_id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                    >
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">{course?.title ?? "Course"}</p>
                        <p className="text-[var(--text-muted)]">
                          {batch?.name ?? a.batch_id} ({batch?.code})
                        </p>
                      </div>
                      <StatusBadge tone="brand">Assigned</StatusBadge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card id="attendance" className="p-5 lg:col-span-6">
            <SectionHeader
              icon={<QrCode className="h-4 w-4" />}
              title="Live Dynamic QR Attendance"
              action={<StatusBadge tone="info">Configured per session</StatusBadge>}
            />
            {activeSessions.error ? (
              <p className="py-6 text-xs text-[var(--danger)]">
                Attendance sessions are temporarily unavailable.
              </p>
            ) : (activeSessions.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)]">
                No active QR attendance sessions right now. Start a session from a scheduled class to enter LCD display mode.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {(activeSessions.data ?? []).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                  >
                    <div>
                      <p className="font-mono font-bold text-[var(--text-primary)]">{s.session_code}</p>
                      <p className="text-[var(--text-muted)] tabular-nums">
                        Rotates every {s.rotation_seconds}s · Window {s.window_minutes}m
                      </p>
                    </div>
                    <StatusBadge tone="success">{s.status}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Award className="h-4 w-4 text-[var(--primary)]" />
              Teachers can recommend eligible students for certification &amp; research review.
            </div>
          </Card>
        </div>
        <div id="courses"><CourseManager /></div>
      </div>
    </AppShell>
  );
}
