import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import { Award, BookOpen, Calendar, FileCheck2, QrCode, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { TEACHER_NAV } from "@/components/layout/RoleNav";
import { Card, KpiCard, StatusBadge } from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function TeacherDashboardPage() {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [assignments, scheduled, activeSessions] = await Promise.all([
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
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Teacher Delivery Workspace</h1>
          <p className="text-xs text-[var(--acc-text-secondary)]">
            Scoped to your assigned courses and mixed-organization batches. Quiz reset &amp; progression override remain disabled unless explicitly granted by Super Admin.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Assigned Batches" value={assignments.error ? "Unavailable" : (assignments.data ?? []).length} icon={<Users className="h-4 w-4" />} />
          <KpiCard label="Upcoming Classes" value={scheduled.error ? "Unavailable" : scheduled.count ?? "Unavailable"} icon={<Calendar className="h-4 w-4" />} />
          <KpiCard
            label="Active QR Sessions"
            value={activeSessions.error ? "Unavailable" : activeSessions.count ?? "Unavailable"}
            sublabel="Current open windows"
            icon={<QrCode className="h-4 w-4" />}
          />
          <KpiCard label="Grading & Rubrics" value="Not connected" icon={<FileCheck2 className="h-4 w-4" />} />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card id="courses" className="p-5 lg:col-span-6">
            <div className="flex items-center gap-2 mb-3">
              <BookOpen className="h-4 w-4 text-[#EA5003]" />
              <h2 className="text-sm font-bold">Assigned Courses & Batches</h2>
            </div>
            {assignments.error ? (
              <p className="py-6 text-xs text-red-700">Assignments are temporarily unavailable.</p>
            ) : (assignments.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--acc-text-secondary)]">
                No batches assigned yet. Accountio Admin assigns batches after teacher approval.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {(assignments.data ?? []).map((a) => {
                  const batch = Array.isArray(a.batches) ? a.batches[0] : a.batches;
                  const course = Array.isArray(a.courses) ? a.courses[0] : a.courses;
                  return (
                    <div key={a.batch_id} className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3">
                      <div>
                        <p className="font-semibold">{course?.title ?? "Course"}</p>
                        <p className="text-[var(--acc-text-secondary)]">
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
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[#EA5003]" />
                <h2 className="text-sm font-bold">Live Dynamic QR Attendance</h2>
              </div>
              <StatusBadge tone="info">Configured per session</StatusBadge>
            </div>
            {activeSessions.error ? (
              <p className="py-6 text-xs text-red-700">Attendance sessions are temporarily unavailable.</p>
            ) : (activeSessions.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--acc-text-secondary)]">
                No active QR attendance sessions right now. Start a session from a scheduled class to enter LCD display mode.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {(activeSessions.data ?? []).map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3">
                    <div>
                      <p className="font-mono font-bold">{s.session_code}</p>
                      <p className="text-[var(--acc-text-secondary)]">
                        Rotates every {s.rotation_seconds}s · Window {s.window_minutes}m
                      </p>
                    </div>
                    <StatusBadge tone="success">{s.status}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2 text-xs text-[var(--acc-text-secondary)]">
              <Award className="h-4 w-4 text-[#EA5003]" />
              Teachers can recommend eligible students for certification &amp; research review.
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
