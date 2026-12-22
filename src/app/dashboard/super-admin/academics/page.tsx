import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { SuperAdminAcademicsWorkspace } from "@/components/dashboard/SuperAdminAcademicsWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { readOrganizations } from "@/lib/supabase/organizations";

type Tab = "courses" | "batches" | "curriculum" | "assessments" | "attendance" | "timetable" | "resources";
const validTabs = new Set<Tab>(["courses", "batches", "curriculum", "assessments", "attendance", "timetable", "resources"]);

export default async function SuperAdminAcademicsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; courseId?: string }>;
}) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const params = await searchParams;
  const tab: Tab = validTabs.has(params.tab as Tab) ? (params.tab as Tab) : "courses";

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    return (
      <AppShell
        roleLabel="Super Admin · Academic Management"
        roleCode="SUPER_ADMIN"
        userName={context.fullName}
        userEmail={context.email}
        isDemoMode
        navGroups={SUPER_ADMIN_NAV}
        breadcrumbs={[{ label: "Academic Management" }]}
      >
        <SuperAdminAcademicsWorkspace
          mode="demo_mock"
          initialTab={tab}
          initialCourseId={params.courseId ?? ""}
          kpiCounts={{
            activeCourses: store.courses.filter((c) => c.status === "PUBLISHED").length,
            enrolledStudents: store.enrollments.filter((e) => e.status === "ACTIVE").length,
            upcomingClasses: store.scheduledClasses.filter((s) => s.status === "SCHEDULED").length,
          }}
          organizations={store.organizations.filter((o) => o.status === "ACTIVE").map((o) => ({ id: o.id, name: o.name }))}
        />
      </AppShell>
    );
  }

  const db = createSupabaseAdminClient();
  const [coursesRes, enrollmentsRes, classesRes, orgs] = await Promise.all([
    db.from("courses").select("id", { count: "exact", head: true }).eq("status", "PUBLISHED").is("archived_at", null),
    db.from("enrollments").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    db.from("scheduled_classes").select("id", { count: "exact", head: true }).eq("status", "SCHEDULED"),
    readOrganizations(context),
  ]);

  return (
    <AppShell
      roleLabel="Super Admin · Academic Management"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Academic Management" }]}
    >
      <SuperAdminAcademicsWorkspace
        mode="supabase"
        initialTab={tab}
        initialCourseId={params.courseId ?? ""}
        kpiCounts={{
          activeCourses: coursesRes.error ? null : coursesRes.count ?? 0,
          enrolledStudents: enrollmentsRes.error ? null : enrollmentsRes.count ?? 0,
          upcomingClasses: classesRes.error ? null : classesRes.count ?? 0,
        }}
        organizations={(orgs ?? []).filter((o) => o.status === "ACTIVE").map((o) => ({ id: o.id, name: o.name }))}
      />
    </AppShell>
  );
}
