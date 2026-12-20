import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Clock3,
  Download,
  FileText,
  FlaskConical,
  GraduationCap,
  Layers3,
  LockKeyhole,
  PlayCircle,
  QrCode,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  UserRoundCheck,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  ADMIN_NAV,
  ORG_NAV,
  STUDENT_NAV,
  SUPER_ADMIN_NAV,
  TEACHER_NAV,
} from "@/components/layout/RoleNav";
import { BatchManager } from "@/components/dashboard/BatchManager";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";
import { EnrollmentTrendChart, WeeklyBarChart } from "@/components/ui/charts";
import {
  Card,
  KpiCard,
  PageHeader,
  ProgressBar,
  ProgressRing,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import type { ServerAuthContext } from "@/lib/auth/session";

function AttentionRow({
  href,
  icon,
  title,
  meta,
  tone = "brand",
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  meta: string;
  tone?: "brand" | "info" | "ai" | "warning";
}) {
  const iconStyles = {
    brand: "bg-[var(--primary-subtle)] text-[var(--primary)]",
    info: "bg-[var(--success-bg)] text-[var(--success)]",
    ai: "bg-[var(--ai-accent-bg)] text-[var(--ai-accent)]",
    warning: "bg-[var(--warning-bg)] text-[var(--warning)]",
  };
  return (
    <Link
      href={href}
      className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 transition hover:border-[var(--primary)]/35 hover:bg-[var(--surface)]"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconStyles[tone]}`}>
          {icon}
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{title}</p>
          <p className="truncate text-[11px] text-[var(--text-muted)]">{meta}</p>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
    </Link>
  );
}

function QuickActionTile({
  href,
  icon,
  label,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3 py-3.5 text-center transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:bg-[var(--surface)] hover:shadow-[var(--shadow-sm)]"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)] transition-transform group-hover:scale-105">
        {icon}
      </span>
      <span className="text-[11px] font-semibold text-[var(--text-primary)] leading-tight">
        {label}
      </span>
    </Link>
  );
}

export function DemoRoleDashboard({ context }: { context: ServerAuthContext }) {
  const store = getDemoStore();
  const role = context.primaryRole;
  const account = store.users.find((user) => user.id === context.userId);
  const organization = store.organizations.find((item) => item.id === account?.organizationId);
  const orgStudents = store.users.filter(
    (item) => item.primaryRole === "STUDENT" && item.organizationId === organization?.id
  );
  const enrollments = store.enrollments.filter((item) => item.studentId === context.userId);
  const batches = store.batches.filter(
    (item) => role !== "TEACHER" || item.teacherIds.includes(context.userId)
  );
  const activeBatches = store.batches.filter((item) => item.status === "ACTIVE");
  const pending = store.approvalRequests.filter((item) => item.status === "PENDING");
  const teacherClasses = store.scheduledClasses.filter((item) => item.teacherId === context.userId);
  const activeQr = store.attendanceSessions.filter(
    (item) => item.teacherId === context.userId && item.status === "ACTIVE"
  );
  const attempts = store.quizAttempts.filter((item) => item.studentId === context.userId);

  const course =
    role === "STUDENT"
      ? store.courses.find(
          (item) =>
            item.status === "PUBLISHED" &&
            enrollments.some((enrollment) => enrollment.status === "ACTIVE" && enrollment.courseId === item.id)
        )
      : store.courses.find((item) => item.status === "PUBLISHED") ?? store.courses[0];

  const progress = course ? evaluateDemoLectureProgression(store, context.userId, course.id) : [];
  const completed = progress.filter((item) => item.isCompleted).length;
  const progressPercent = progress.length ? Math.round((completed / progress.length) * 100) : 0;
  const currentLecture = progress.find((item) => item.unlocked && !item.isCompleted) ?? progress[0];

  const roleNav =
    role === "SUPER_ADMIN"
      ? SUPER_ADMIN_NAV
      : role === "ADMIN"
      ? ADMIN_NAV
      : role === "ORGANIZATION_COORDINATOR"
      ? ORG_NAV
      : role === "TEACHER"
      ? TEACHER_NAV
      : STUDENT_NAV;

  const roleLabel =
    role === "SUPER_ADMIN"
      ? "Super Admin"
      : role === "ADMIN"
      ? "Accountio Admin"
      : role === "ORGANIZATION_COORDINATOR"
      ? "Organization Coordinator"
      : role === "TEACHER"
      ? "Teacher"
      : "Student";

  const nameParts = context.fullName.trim().split(/\s+/);
  const honorifics = new Set(["Dr.", "Prof.", "Engr.", "Mr.", "Ms.", "Mrs."]);
  const greetingName =
    honorifics.has(nameParts[0] ?? "") && nameParts[1]
      ? `${nameParts[0]} ${nameParts[1]}`
      : (nameParts[0] ?? context.fullName);
  const roleTitle =
    role === "SUPER_ADMIN"
      ? "Platform overview"
      : role === "ADMIN"
      ? "Academic operations"
      : role === "ORGANIZATION_COORDINATOR"
      ? "Institution overview"
      : role === "TEACHER"
      ? `Good morning, ${greetingName}`
      : `Welcome back, ${greetingName}`;

  const teacherAssignments = store.assignments.filter((item) =>
    batches.some((batch) => batch.id === item.batchId)
  );
  const studentAssignments = store.assignments.filter((item) =>
    store.enrollments.some(
      (enrollment) => enrollment.studentId === context.userId && enrollment.batchId === item.batchId
    )
  );
  const resetQueue = store.quizResetRequests.filter((item) => item.status === "PENDING").length;

  const orgChartData = store.organizations.map((org) => ({
    label: org.shortCode || org.name.slice(0, 6),
    value: store.users.filter((u) => u.organizationId === org.id).length,
  }));

  const batchChartData = batches.slice(0, 6).map((b) => ({
    label: b.code,
    value: store.enrollments.filter((e) => e.batchId === b.id && e.status === "ACTIVE").length,
  }));

  const studentAttendedCount = store.attendanceRecords.filter(
    (item) => item.studentId === context.userId && ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(item.status)
  ).length;
  const studentTotalRecords = store.attendanceRecords.filter(
    (item) => item.studentId === context.userId
  ).length;
  const studentAttendancePct = studentTotalRecords
    ? Math.round((studentAttendedCount / studentTotalRecords) * 100)
    : 0;

  return (
    <AppShell
      roleLabel={`${roleLabel} Workspace`}
      roleCode={role}
      userName={context.fullName}
      userEmail={context.email}
      organizationName={organization?.name}
      isDemoMode
      navGroups={roleNav}
      breadcrumbs={[{ label: roleLabel }, { label: "Overview" }]}
    >
      <div className="space-y-6">
        {/* Role Page Header */}
        <PageHeader
          eyebrow={organization?.name ? `${organization.name} · ${roleLabel}` : `${roleLabel} · Accountio Agentic LMS`}
          title={roleTitle}
          description={
            role === "SUPER_ADMIN"
              ? "Platform governance, partner institutions, policy versions, and cross-organization operations."
              : role === "ADMIN"
              ? "Manage courses, batches, enrollments, operational approvals, and certificate readiness."
              : role === "ORGANIZATION_COORDINATOR"
              ? "Isolated institutional workspace for student applications, progress monitoring, and certificate distribution."
              : role === "TEACHER"
              ? "Run live QR attendance, manage coursework and grading, and guide student progress."
              : "Continue your sequential learning roadmap, submit deliverables, and track attendance."
          }
          actions={
            role === "SUPER_ADMIN" ? (
              <Link
                href="/dashboard/super-admin/organizations"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
              >
                <Building2 className="h-3.5 w-3.5" /> Add organization
              </Link>
            ) : role === "ADMIN" ? (
              <Link
                href="/dashboard/admin/action-center"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
              >
                <CheckSquare className="h-3.5 w-3.5" /> Review requests
              </Link>
            ) : role === "ORGANIZATION_COORDINATOR" ? (
              <Link
                href="/dashboard/admin/action-center"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
              >
                <CheckSquare className="h-3.5 w-3.5" /> Review applications
              </Link>
            ) : role === "TEACHER" ? (
              <Link
                href="/dashboard/teacher/attendance"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
              >
                <QrCode className="h-3.5 w-3.5" /> Start QR attendance
              </Link>
            ) : (
              <Link
                href="/dashboard/student/attendance"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
              >
                <QrCode className="h-3.5 w-3.5" /> Scan attendance QR
              </Link>
            )
          }
        />

        {/* Featured Student / Teacher Action Hero */}
        {role === "STUDENT" && (
          <div className="relative overflow-hidden rounded-[22px] border border-[var(--border)] bg-[#1F1A17] text-white shadow-[var(--shadow-md)]">
            <div className="grid items-center gap-6 p-5 sm:p-7 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="relative z-10 space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#FF8747]">
                  <Sparkles className="h-3 w-3" /> Continue learning
                </span>
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                  {currentLecture
                    ? `Lecture ${String(currentLecture.lecture.lectureNumber).padStart(2, "0")} · ${currentLecture.lecture.title}`
                    : course?.title ?? "Start your enrolled course"}
                </h2>
                <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                  {course?.title ?? "Enrolled course"} · {completed} of {progress.length} lectures completed ({progressPercent}%)
                </p>
                <div className="pt-1 flex flex-wrap gap-2.5">
                  <Link
                    href="/dashboard/student/learning-path"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#191817] transition hover:bg-orange-50"
                  >
                    <PlayCircle className="h-4 w-4 text-[#EA5003]" /> Resume lecture
                  </Link>
                  <Link
                    href="/dashboard/student/assignments"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
                  >
                    View assignments
                  </Link>
                </div>
              </div>
              <div className="relative hidden h-40 overflow-hidden rounded-2xl lg:block">
                <Image
                  src="/images/hero-students.jpg"
                  alt="Students studying AI and Python together"
                  fill
                  sizes="400px"
                  className="object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-l from-transparent to-[#1F1A17]/60" />
              </div>
            </div>
          </div>
        )}

        {role === "TEACHER" && (
          <div className="relative overflow-hidden rounded-[22px] border border-[var(--border)] bg-[#1F1A17] text-white shadow-[var(--shadow-md)]">
            <div className="grid items-center gap-6 p-5 sm:p-7 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="relative z-10 space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#FF8747]">
                  <CalendarDays className="h-3 w-3" /> Next teaching session
                </span>
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                  {teacherClasses[0]?.title ?? "Ready for your assigned classes"}
                </h2>
                <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                  {batches.length} assigned batch(es) · {activeQr.length} active QR session(s) · {teacherAssignments.length} published assignments
                </p>
                <div className="pt-1 flex flex-wrap gap-2.5">
                  <Link
                    href="/dashboard/teacher/attendance"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#191817] transition hover:bg-orange-50"
                  >
                    Open attendance <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/dashboard/teacher/assignments"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
                  >
                    Review submissions
                  </Link>
                </div>
              </div>
              <div className="relative hidden h-40 overflow-hidden rounded-2xl lg:block">
                <Image
                  src="/images/hero-students.jpg"
                  alt="Classroom collaboration"
                  fill
                  sizes="400px"
                  className="object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-l from-transparent to-[#1F1A17]/60" />
              </div>
            </div>
          </div>
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {(role === "SUPER_ADMIN"
            ? [
                ["Institutions", store.organizations.length, <Building2 key="o" className="h-4 w-4" />],
                ["Active students", store.users.filter((u) => u.primaryRole === "STUDENT").length, <GraduationCap key="s" className="h-4 w-4" />],
                ["Teachers", store.users.filter((u) => u.primaryRole === "TEACHER").length, <Users key="t" className="h-4 w-4" />],
                ["Active courses", store.courses.filter((c) => c.status === "PUBLISHED").length, <BookOpen key="c" className="h-4 w-4" />],
                ["Pending requests", pending.length, <CheckSquare key="p" className="h-4 w-4" />],
                ["Active batches", activeBatches.length, <Activity key="b" className="h-4 w-4" />],
              ]
            : role === "ADMIN"
            ? [
                ["Active batches", activeBatches.length, <Layers3 key="b" className="h-4 w-4" />],
                ["Enrolled students", store.enrollments.filter((e) => e.status === "ACTIVE").length, <Users key="s" className="h-4 w-4" />],
                ["Active teachers", store.users.filter((u) => u.primaryRole === "TEACHER" && u.accountStatus === "ACTIVE").length, <UserRoundCheck key="t" className="h-4 w-4" />],
                ["Quiz resets", resetQueue, <RotateCcw key="q" className="h-4 w-4" />],
                ["Pending requests", pending.length, <CheckSquare key="a" className="h-4 w-4" />],
                ["Certificates", store.certificates.length, <Award key="c" className="h-4 w-4" />],
              ]
            : role === "ORGANIZATION_COORDINATOR"
            ? [
                ["Our students", orgStudents.length, <Users key="s" className="h-4 w-4" />],
                ["Active courses", store.courses.filter((c) => c.status === "PUBLISHED").length, <BookOpen key="c" className="h-4 w-4" />],
                ["Check-ins", store.attendanceRecords.filter((r) => r.organizationId === organization?.id && r.status === "PRESENT").length, <CalendarDays key="a" className="h-4 w-4" />],
                ["Certificates", store.certificates.filter((c) => c.organizationId === organization?.id).length, <Award key="f" className="h-4 w-4" />],
                ["Pending apps", pending.filter((p) => p.organizationId === organization?.id).length, <CheckSquare key="r" className="h-4 w-4" />],
                ["Scope", organization?.shortCode ?? "Org", <ShieldCheck key="o" className="h-4 w-4" />],
              ]
            : role === "TEACHER"
            ? [
                ["Assigned batches", batches.length, <Layers3 key="b" className="h-4 w-4" />],
                ["My students", store.enrollments.filter((e) => batches.some((b) => b.id === e.batchId)).length, <Users key="s" className="h-4 w-4" />],
                ["Assignments", teacherAssignments.length, <ClipboardCheck key="a" className="h-4 w-4" />],
                ["Quizzes", store.quizzes.filter((q) => batches.some((b) => b.courseId === q.courseId)).length, <CircleHelp key="q" className="h-4 w-4" />],
                ["Live QR", activeQr.length, <QrCode key="r" className="h-4 w-4" />],
                ["Classes", teacherClasses.length, <CalendarDays key="c" className="h-4 w-4" />],
              ]
            : [
                ["Enrolled courses", enrollments.length, <BookOpen key="c" className="h-4 w-4" />],
                ["Course progress", `${progressPercent}%`, <Layers3 key="p" className="h-4 w-4" />],
                ["Attendance", `${studentAttendedCount}`, <CalendarDays key="a" className="h-4 w-4" />],
                ["Assignments", studentAssignments.length, <ClipboardCheck key="w" className="h-4 w-4" />],
                ["Quiz attempts", attempts.length, <CircleHelp key="q" className="h-4 w-4" />],
                ["Certificates", store.certificates.filter((c) => c.studentId === context.userId).length, <Award key="f" className="h-4 w-4" />],
              ]
          ).map(([label, value, icon]) => (
            <KpiCard
              key={String(label)}
              label={String(label)}
              value={value as string | number}
              icon={icon as React.ReactNode}
            />
          ))}
        </div>

        {/* SUPER ADMIN WORKSPACE */}
        {role === "SUPER_ADMIN" && (
          <>
            <div className="grid gap-5 xl:grid-cols-12">
              <Card className="p-5 xl:col-span-7">
                <SectionHeader
                  icon={<BarChart3 className="h-4 w-4" />}
                  title="Users by Institution"
                  description="Distribution of registered users across partner organizations in the demo workspace."
                />
                <div className="mt-4">
                  <EnrollmentTrendChart data={orgChartData} valueLabel="Users" height={210} />
                </div>
              </Card>

              <Card className="p-5 xl:col-span-5">
                <SectionHeader
                  icon={<CheckSquare className="h-4 w-4" />}
                  title="Needs attention"
                  description="Requests awaiting decision or governance review"
                  action={
                    <Link
                      href="/dashboard/admin/action-center"
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      View all →
                    </Link>
                  }
                />
                <div className="mt-4 space-y-2.5">
                  <AttentionRow
                    href="/dashboard/admin/action-center"
                    icon={<GraduationCap className="h-4 w-4" />}
                    title="Pending approvals"
                    meta={`${pending.length} requests awaiting review`}
                    tone="brand"
                  />
                  <AttentionRow
                    href="/dashboard/super-admin/policies"
                    icon={<Settings2 className="h-4 w-4" />}
                    title="Centralized Policy Engine"
                    meta="Quiz pass threshold, attempts & QR rules"
                    tone="info"
                  />
                  <AttentionRow
                    href="/dashboard/super-admin/permissions"
                    icon={<ShieldCheck className="h-4 w-4" />}
                    title="Permission Simulator & Overrides"
                    meta="Inspect effective access and scoped denials"
                    tone="ai"
                  />
                </div>
              </Card>
            </div>

            <Card className="p-5">
              <SectionHeader
                icon={<Layers3 className="h-4 w-4" />}
                title="Quick actions"
                description="Jump directly to platform governance and academic workspaces"
              />
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                <QuickActionTile href="/dashboard/super-admin/organizations" icon={<Building2 className="h-4 w-4" />} label="Organizations" />
                <QuickActionTile href="/dashboard/admin/action-center" icon={<CheckSquare className="h-4 w-4" />} label="Action Center" />
                <QuickActionTile href="/dashboard/super-admin/permissions" icon={<ShieldCheck className="h-4 w-4" />} label="Permissions" />
                <QuickActionTile href="/dashboard/super-admin/policies" icon={<Settings2 className="h-4 w-4" />} label="Policy Engine" />
                <QuickActionTile href="/dashboard/admin#courses" icon={<BookOpen className="h-4 w-4" />} label="Courses" />
                <QuickActionTile href="/dashboard/super-admin/research" icon={<FlaskConical className="h-4 w-4" />} label="Research" />
                <QuickActionTile href="/dashboard/super-admin/certificates" icon={<Award className="h-4 w-4" />} label="Certificates" />
                <QuickActionTile href="/dashboard/super-admin/reports" icon={<Download className="h-4 w-4" />} label="Reports" />
              </div>
            </Card>

            <Card id="audit" className="p-5">
              <SectionHeader
                icon={<Activity className="h-4 w-4" />}
                title="Recent platform activity"
                description="Latest audited actions recorded in this local workspace"
              />
              {store.auditLogs.length ? (
                <div className="mt-4 divide-y divide-[var(--border)]">
                  {store.auditLogs
                    .slice(-6)
                    .reverse()
                    .map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {log.action.replaceAll("_", " ")}
                          </span>
                          <span className="text-[var(--text-muted)]">· {log.resourceType}</span>
                        </div>
                        <StatusBadge tone={log.outcome === "DENIED" ? "error" : "success"}>
                          {log.outcome}
                        </StatusBadge>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="mt-4 text-xs text-[var(--text-muted)]">
                  Platform actions will appear here as you use the demo workspace.
                </p>
              )}
            </Card>
          </>
        )}

        {/* ACCOUNTIO ADMIN WORKSPACE */}
        {role === "ADMIN" && (
          <>
            <div className="grid gap-5 xl:grid-cols-12">
              <Card className="p-5 xl:col-span-7">
                <SectionHeader
                  icon={<BarChart3 className="h-4 w-4" />}
                  title="Active Enrollments by Batch"
                  description="Live distribution of active student enrollments across cohorts"
                />
                <div className="mt-4">
                  <WeeklyBarChart data={batchChartData} valueLabel="Enrolled" height={205} />
                </div>
              </Card>

              <Card className="p-5 xl:col-span-5">
                <SectionHeader
                  icon={<CheckSquare className="h-4 w-4" />}
                  title="Needs attention"
                  action={
                    <Link
                      href="/dashboard/admin/action-center"
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Action Center →
                    </Link>
                  }
                />
                <div className="mt-4 space-y-2.5">
                  <AttentionRow
                    href="/dashboard/admin/action-center"
                    icon={<Users className="h-4 w-4" />}
                    title="Applications & approvals"
                    meta={`${pending.length} pending item(s)`}
                    tone="brand"
                  />
                  <AttentionRow
                    href="/dashboard/admin/attendance"
                    icon={<QrCode className="h-4 w-4" />}
                    title="Attendance monitoring"
                    meta="Review check-ins and authorized corrections"
                    tone="info"
                  />
                  <AttentionRow
                    href="/dashboard/admin/certificates"
                    icon={<Award className="h-4 w-4" />}
                    title="Certificate preparation"
                    meta={`${store.certificates.length} total certificate records`}
                    tone="ai"
                  />
                </div>
              </Card>
            </div>

            <Card className="p-5">
              <SectionHeader icon={<Layers3 className="h-4 w-4" />} title="Quick actions" />
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                <QuickActionTile href="/dashboard/admin#courses" icon={<BookOpen className="h-4 w-4" />} label="Courses" />
                <QuickActionTile href="/dashboard/admin#batches" icon={<Layers3 className="h-4 w-4" />} label="Batches" />
                <QuickActionTile href="/dashboard/admin#enrollments" icon={<Users className="h-4 w-4" />} label="Enrollments" />
                <QuickActionTile href="/dashboard/admin/action-center" icon={<CheckSquare className="h-4 w-4" />} label="Approvals" />
                <QuickActionTile href="/dashboard/admin/schedules" icon={<CalendarDays className="h-4 w-4" />} label="Timetable" />
                <QuickActionTile href="/dashboard/admin/reports" icon={<Download className="h-4 w-4" />} label="Reports" />
                <QuickActionTile href="/dashboard/admin/certificates" icon={<Award className="h-4 w-4" />} label="Certificates" />
              </div>
            </Card>

            <div id="courses">
              <CourseManager isDemoMode />
            </div>
            <div id="batches">
              <BatchManager isDemoMode />
            </div>
            <div id="enrollments">
              <EnrollmentManager />
            </div>
          </>
        )}

        {/* ORGANIZATION COORDINATOR WORKSPACE */}
        {role === "ORGANIZATION_COORDINATOR" && (
          <>
            <div className="grid gap-5 lg:grid-cols-12">
              <Card id="students" className="p-5 lg:col-span-7">
                <SectionHeader
                  icon={<Users className="h-4 w-4" />}
                  title="Organization Students"
                  description="Learners affiliated with your institution"
                />
                {orgStudents.length ? (
                  <div className="mt-4 divide-y divide-[var(--border)]">
                    {orgStudents.slice(0, 6).map((student) => (
                      <div
                        key={student.id}
                        className="flex items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--text-primary)]">
                            {student.fullName}
                          </p>
                          <p className="truncate text-[var(--text-muted)]">{student.email}</p>
                        </div>
                        <StatusBadge tone={student.accountStatus === "ACTIVE" ? "success" : "warning"}>
                          {student.accountStatus}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 py-6 text-center text-xs text-[var(--text-muted)]">
                    No students linked to this organization yet.
                  </p>
                )}
              </Card>

              <Card id="approvals" className="p-5 lg:col-span-5">
                <SectionHeader
                  icon={<CheckSquare className="h-4 w-4" />}
                  title="Needs attention"
                  description="Applications and institution tasks"
                  action={
                    <Link
                      href="/dashboard/admin/action-center"
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Open →
                    </Link>
                  }
                />
                <div className="mt-4 space-y-2.5">
                  <AttentionRow
                    href="/dashboard/admin/action-center"
                    icon={<GraduationCap className="h-4 w-4" />}
                    title="Student applications"
                    meta={`${pending.filter((p) => p.organizationId === organization?.id).length} pending review`}
                    tone="brand"
                  />
                  <AttentionRow
                    href="/dashboard/organization/certificates"
                    icon={<Award className="h-4 w-4" />}
                    title="Certificate distribution"
                    meta="Track soft-copy and hard-copy releases"
                    tone="info"
                  />
                  <AttentionRow
                    href="/dashboard/organization/reports"
                    icon={<Download className="h-4 w-4" />}
                    title="Institution reports"
                    meta="Export attendance and progress records"
                    tone="ai"
                  />
                </div>
              </Card>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card id="progress" className="p-5">
                <SectionHeader
                  icon={<BookOpen className="h-4 w-4" />}
                  title="Published Programs"
                  description="Courses open to your institution's cohorts"
                />
                <div className="mt-4 space-y-3">
                  {store.courses
                    .filter((item) => item.status === "PUBLISHED")
                    .slice(0, 4)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--text-primary)]">{item.title}</p>
                          <p className="text-[var(--text-muted)]">
                            {item.durationWeeks} weeks · {item.totalSessions} sessions
                          </p>
                        </div>
                        <StatusBadge tone="success">Published</StatusBadge>
                      </div>
                    ))}
                </div>
              </Card>

              <Card id="permissions" className="p-5">
                <SectionHeader
                  icon={<ShieldCheck className="h-4 w-4" />}
                  title="Institutional Scope & Authority"
                  description="Enforced across all queries and exports"
                />
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {[
                    "Review own student applications",
                    "View own organization learners",
                    "Monitor cohort attendance",
                    "Distribute allocated certificates",
                  ].map((text) => (
                    <div
                      key={text}
                      className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs text-[var(--text-primary)]"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />
                      <span>{text}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}

        {/* TEACHER WORKSPACE */}
        {role === "TEACHER" && (
          <>
            <Card className="p-5">
              <SectionHeader icon={<Layers3 className="h-4 w-4" />} title="Teaching quick actions" />
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                <QuickActionTile href="/dashboard/teacher/attendance" icon={<QrCode className="h-4 w-4" />} label="Start QR" />
                <QuickActionTile href="/dashboard/teacher/assignments" icon={<ClipboardCheck className="h-4 w-4" />} label="Assignments" />
                <QuickActionTile href="/dashboard/teacher/quizzes" icon={<CircleHelp className="h-4 w-4" />} label="Quizzes" />
                <QuickActionTile href="/dashboard/teacher/schedules" icon={<CalendarDays className="h-4 w-4" />} label="Timetable" />
                <QuickActionTile href="/dashboard/teacher/resources" icon={<FileText className="h-4 w-4" />} label="Resources" />
                <QuickActionTile href="/dashboard/teacher/research" icon={<FlaskConical className="h-4 w-4" />} label="Research" />
                <QuickActionTile href="/dashboard/teacher/reports" icon={<Download className="h-4 w-4" />} label="Reports" />
                <QuickActionTile href="/dashboard/teacher/certificates" icon={<Award className="h-4 w-4" />} label="Recommend" />
              </div>
            </Card>

            <div className="grid gap-5 xl:grid-cols-12">
              <Card className="p-5 xl:col-span-5">
                <SectionHeader
                  icon={<CalendarDays className="h-4 w-4" />}
                  title="Today's & upcoming classes"
                  action={
                    <Link
                      href="/dashboard/teacher/schedules"
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Timetable →
                    </Link>
                  }
                />
                {teacherClasses.length ? (
                  <div className="mt-4 space-y-2.5">
                    {teacherClasses.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
                      >
                        <span className="w-1 shrink-0 rounded-full bg-[var(--primary)]" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--text-primary)]">{item.title}</p>
                          <p className="mt-0.5 text-[var(--text-muted)] tabular-nums">
                            {item.startsAt
                              ? new Date(item.startsAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : item.sessionDate}{" "}
                            · {item.classroomLocation}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 py-6 text-center text-xs text-[var(--text-muted)]">
                    No classes scheduled yet.
                  </p>
                )}
              </Card>

              <Card id="assignments" className="p-5 xl:col-span-4">
                <SectionHeader
                  icon={<ClipboardCheck className="h-4 w-4" />}
                  title="Needs attention"
                  action={
                    <Link
                      href="/dashboard/teacher/assignments"
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Gradebook →
                    </Link>
                  }
                />
                <div className="mt-4 space-y-2.5">
                  <AttentionRow
                    href="/dashboard/teacher/assignments"
                    icon={<ClipboardCheck className="h-4 w-4" />}
                    title="Assignment submissions"
                    meta={`${teacherAssignments.length} active assignment(s)`}
                    tone="brand"
                  />
                  <AttentionRow
                    href="/dashboard/teacher/quizzes"
                    icon={<CircleHelp className="h-4 w-4" />}
                    title="Written quiz review"
                    meta="Check subjective & coding answers"
                    tone="info"
                  />
                  <AttentionRow
                    href="/dashboard/teacher/research"
                    icon={<FlaskConical className="h-4 w-4" />}
                    title="Research reviews"
                    meta="AI Munshi & OfficeSight tasks"
                    tone="ai"
                  />
                </div>
              </Card>

              <Card id="courses" className="p-5 xl:col-span-3">
                <SectionHeader icon={<BookOpen className="h-4 w-4" />} title="Assigned batches" />
                <div className="mt-4 space-y-2.5">
                  {batches.slice(0, 4).map((batch) => (
                    <div
                      key={batch.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--text-primary)]">{batch.code}</p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">{batch.name}</p>
                      </div>
                      <StatusBadge tone="success">{batch.status}</StatusBadge>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}

        {/* STUDENT WORKSPACE */}
        {role === "STUDENT" && (
          <>
            <div className="grid gap-5 xl:grid-cols-12">
              <Card id="roadmap" className="p-5 xl:col-span-7">
                <SectionHeader
                  icon={<Layers3 className="h-4 w-4" />}
                  title="Course Learning Path"
                  description={course?.title ?? "Your sequential learning roadmap"}
                  action={
                    <Link
                      href="/dashboard/student/learning-path"
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Open full roadmap →
                    </Link>
                  }
                />
                {course ? (
                  <div className="mt-4 space-y-2.5">
                    {progress.slice(0, 6).map((item) => (
                      <Link
                        key={item.lecture.id}
                        href={
                          item.unlocked
                            ? `/dashboard/student/learning-path?courseId=${course.id}`
                            : "/dashboard/student/learning-path"
                        }
                        className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                          item.isCompleted
                            ? "border-[var(--success)]/25 bg-[var(--success-bg)]/50"
                            : item.unlocked
                            ? "border-[var(--primary)]/30 bg-[var(--primary-soft)]"
                            : "border-[var(--border)] bg-[var(--background)] opacity-85"
                        }`}
                      >
                        <span
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                            item.isCompleted
                              ? "bg-[var(--success)] text-white"
                              : item.unlocked
                              ? "bg-[var(--primary)] text-white"
                              : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                          }`}
                        >
                          {item.isCompleted ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : item.unlocked ? (
                            <PlayCircle className="h-4 w-4" />
                          ) : (
                            <LockKeyhole className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            Lecture {String(item.lecture.lectureNumber).padStart(2, "0")} ·{" "}
                            {item.lecture.title}
                          </p>
                          {!item.unlocked && item.lockReasons.length > 0 && (
                            <p className="mt-0.5 truncate text-[11px] text-[var(--warning)]">
                              {item.lockReasons.join(" ")}
                            </p>
                          )}
                        </div>
                        <StatusBadge
                          tone={item.isCompleted ? "success" : item.unlocked ? "brand" : "neutral"}
                        >
                          {item.isCompleted ? "Completed" : item.unlocked ? "In Progress" : "Locked"}
                        </StatusBadge>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 py-6 text-center text-xs text-[var(--text-muted)]">
                    No published learning path is available yet.
                  </p>
                )}
              </Card>

              <div className="space-y-5 xl:col-span-5">
                <Card className="p-5">
                  <SectionHeader
                    icon={<Clock3 className="h-4 w-4" />}
                    title="Up next"
                    description="Actionable coursework and checks"
                  />
                  <div className="mt-4 space-y-2.5">
                    {studentAssignments.slice(0, 3).map((item) => (
                      <AttentionRow
                        key={item.id}
                        href="/dashboard/student/assignments"
                        icon={<ClipboardCheck className="h-4 w-4" />}
                        title={item.title}
                        meta={`Due ${new Date(item.dueAt).toLocaleDateString()}`}
                        tone="brand"
                      />
                    ))}
                    <AttentionRow
                      href="/dashboard/student/quizzes"
                      icon={<CircleHelp className="h-4 w-4" />}
                      title="Quizzes & practice checks"
                      meta={`${attempts.length} attempt(s) recorded`}
                      tone="info"
                    />
                    <AttentionRow
                      href="/dashboard/student/research"
                      icon={<FlaskConical className="h-4 w-4" />}
                      title="Research projects"
                      meta="AI Munshi & OfficeSight tasks"
                      tone="ai"
                    />
                  </div>
                </Card>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Card id="attendance" className="p-5">
                    <div className="flex items-center gap-4">
                      <ProgressRing value={studentAttendancePct} label="Attend" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-primary)]">Attendance</p>
                        <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                          {studentAttendedCount} check-ins
                        </p>
                        <Link
                          href="/dashboard/student/attendance"
                          className="mt-1.5 inline-block text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                        >
                          Open scanner →
                        </Link>
                      </div>
                    </div>
                  </Card>

                  <Card id="certificates" className="p-5">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Certificate progress
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {progressPercent === 100
                        ? "Course lectures complete."
                        : "Follow your roadmap to become eligible."}
                    </p>
                    <div className="mt-3">
                      <ProgressBar value={progressPercent} label="Completion" />
                    </div>
                  </Card>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
