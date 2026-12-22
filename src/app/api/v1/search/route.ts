import { NextResponse } from "next/server";
import { authorizeAction, loadServerAuthContext, type ServerAuthContext } from "@/lib/auth/session";
import { getDemoStore, getDemoUserOrganizationIds } from "@/lib/demo/store";
import { DEFAULT_POLICY_CATALOG } from "@/lib/policy/engine";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export interface GlobalSearchItem {
  id: string;
  category: "Action" | "User" | "Organization" | "Course" | "Batch" | "Policy" | "Research" | "Report";
  title: string;
  subtitle: string;
  href: string;
}

function canManageAnyUser(context: ServerAuthContext, orgId: string | null = null): boolean {
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "ADMIN") {
    return (
      authorizeAction(context, "users.manage", { organizationId: orgId }).allowed ||
      authorizeAction(context, "students.manage", { organizationId: orgId }).allowed ||
      authorizeAction(context, "teachers.manage", { organizationId: orgId }).allowed
    );
  }
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
    return Boolean(orgId) && authorizeAction(context, "students.manage", { organizationId: orgId }).allowed;
  }
  return false;
}

function isGlobalAdmin(context: ServerAuthContext): boolean {
  return (
    context.primaryRole === "ADMIN" &&
    context.assignedRoles.some((r) => r.roleCode === "ADMIN" && r.organizationId === null && !r.customRoleId)
  );
}

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  if (!context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const rawQ = new URL(request.url).searchParams.get("q") ?? "";
  const q = rawQ.trim().slice(0, 80);
  const needle = q.toLowerCase();
  const isSuper = context.primaryRole === "SUPER_ADMIN";
  const isAdmin = context.primaryRole === "ADMIN";
  const baseSlug =
    context.primaryRole === "ORGANIZATION_COORDINATOR"
      ? "organization"
      : context.primaryRole.toLowerCase().replace("_", "-");

  const results: GlobalSearchItem[] = [];
  const matches = (text: string | null | undefined) =>
    !needle || Boolean(text && text.toLowerCase().includes(needle));

  // Role-authorized quick actions
  const actionCandidates: Array<{
    id: string;
    title: string;
    subtitle: string;
    href: string;
    permission?: string;
  }> = isSuper
    ? [
        { id: "act-add-user", title: "Invite or add user", subtitle: "Users & Access · All users", href: "/dashboard/super-admin/users?action=add-user", permission: "users.manage" },
        { id: "act-create-org", title: "Create organization", subtitle: "Users & Access · Organizations", href: "/dashboard/super-admin/users?tab=orgs&action=create-org", permission: "organizations.manage" },
        { id: "act-approvals", title: "Review pending approvals", subtitle: "Users & Access · Approvals", href: "/dashboard/super-admin/users?tab=approvals", permission: "users.approve" },
        { id: "act-create-course", title: "Create or manage courses", subtitle: "Academic Management · Courses", href: "/dashboard/super-admin/academics?tab=courses&action=create-course", permission: "courses.create" },
        { id: "act-create-batch", title: "Create cohort batch", subtitle: "Academic Management · Batches", href: "/dashboard/super-admin/academics?tab=batches&action=create-batch", permission: "batches.manage" },
        { id: "act-assign-research", title: "Assign research task", subtitle: "Research & AI · Tasks", href: "/dashboard/super-admin/research?tab=tasks&action=assign-task", permission: "research.manage" },
        { id: "act-gen-report", title: "Generate academic or compliance report", subtitle: "Reports & Certificates", href: "/dashboard/super-admin/reports", permission: "reports.export" },
        { id: "act-policies", title: "Configure platform policies", subtitle: "Settings & Governance · Policies", href: "/dashboard/super-admin/settings?tab=policies", permission: "policies.manage" },
      ]
    : [];

  for (const act of actionCandidates) {
    if (act.permission && !authorizeAction(context, act.permission).allowed) continue;
    if (matches(act.title) || matches(act.subtitle)) {
      results.push({ id: act.id, category: "Action", title: act.title, subtitle: act.subtitle, href: act.href });
    }
  }

  // Policy catalog search (Super Admin with policies.manage only)
  if (isSuper && authorizeAction(context, "policies.manage").allowed) {
    for (const policy of Object.values(DEFAULT_POLICY_CATALOG)) {
      if (results.length >= 25) break;
      if (matches(policy.name) || matches(policy.key) || matches(policy.category)) {
        results.push({
          id: `policy-${policy.key}`,
          category: "Policy",
          title: policy.name,
          subtitle: `${policy.category} · ${policy.key}`,
          href: `/dashboard/super-admin/settings?tab=policies&policy=${encodeURIComponent(policy.key)}`,
        });
      }
    }
  }

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const actorUser = store.users.find((u) => u.id === context.userId);
    const activeOrgIds = new Set(actorUser ? getDemoUserOrganizationIds(store, actorUser) : []);
    const globalAdmin = isGlobalAdmin(context);

    // Users: strict tenant + permission check
    if (isSuper || isAdmin || context.primaryRole === "ORGANIZATION_COORDINATOR") {
      for (const user of store.users) {
        if (results.length >= 28) break;
        if (user.accountStatus === "ARCHIVED") continue;
        if (user.primaryRole === "SUPER_ADMIN" && !isSuper) continue;

        if (!isSuper) {
          const targetOrg = user.organizationId;
          if (!globalAdmin && (!targetOrg || !activeOrgIds.has(targetOrg))) continue;
          if (context.primaryRole === "ORGANIZATION_COORDINATOR" && user.primaryRole !== "STUDENT") continue;
          const permKey = `${user.primaryRole.toLowerCase()}s.manage`;
          if (!authorizeAction(context, permKey, { organizationId: targetOrg }).allowed &&
              !authorizeAction(context, "users.manage", { organizationId: targetOrg }).allowed) {
            continue;
          }
        }

        if (matches(user.fullName) || matches(user.email) || matches(user.primaryRole)) {
          results.push({
            id: `usr-${user.id}`,
            category: "User",
            title: user.fullName,
            subtitle: `${user.primaryRole.replaceAll("_", " ")} · ${user.email}`,
            href: isSuper
              ? `/dashboard/super-admin/users?q=${encodeURIComponent(user.email)}`
              : context.primaryRole === "ORGANIZATION_COORDINATOR"
              ? `/dashboard/organization#students`
              : `/dashboard/${baseSlug}/users?q=${encodeURIComponent(user.email)}`,
          });
        }
      }
    }

    // Organizations: check per-organization permission
    for (const org of store.organizations) {
      if (org.status === "ARCHIVED") continue;
      if (!isSuper && !authorizeAction(context, "organizations.manage", { organizationId: org.id }).allowed) continue;
      if (matches(org.name) || matches(org.shortCode) || matches(org.city)) {
        results.push({
          id: `org-${org.id}`,
          category: "Organization",
          title: org.name,
          subtitle: `${org.shortCode} · ${org.city} · ${org.status}`,
          href: isSuper
            ? `/dashboard/super-admin/users?tab=orgs&q=${encodeURIComponent(org.shortCode)}`
            : `/dashboard/${baseSlug}/organizations`,
        });
      }
    }

    // Courses: respect enrollment, batch teaching, or course management authority
    const enrolledCourseIds = new Set(
      store.enrollments.filter((e) => e.studentId === context.userId && e.status === "ACTIVE").map((e) => e.courseId)
    );
    const teacherCourseIds = new Set(
      store.batches.filter((b) => b.teacherIds.includes(context.userId)).map((b) => b.courseId)
    );
    const orgCourseIds = new Set(
      store.batches.filter((b) => b.organizationIds.some((id) => activeOrgIds.has(id))).map((b) => b.courseId)
    );

    for (const course of store.courses) {
      if (course.status === "ARCHIVED") continue;
      const canSeeCourse =
        isSuper ||
        (isAdmin && (authorizeAction(context, "courses.create").allowed || authorizeAction(context, "courses.publish").allowed)) ||
        (context.primaryRole === "TEACHER" && teacherCourseIds.has(course.id)) ||
        (context.primaryRole === "ORGANIZATION_COORDINATOR" && orgCourseIds.has(course.id)) ||
        (context.primaryRole === "STUDENT" && enrolledCourseIds.has(course.id) && authorizeAction(context, "courses.read").allowed);

      if (!canSeeCourse) continue;
      if (matches(course.title) || matches(course.slug)) {
        results.push({
          id: `crs-${course.id}`,
          category: "Course",
          title: course.title,
          subtitle: `${course.durationWeeks} weeks · ${course.status}`,
          href: isSuper
            ? `/dashboard/super-admin/academics?tab=courses&courseId=${course.id}`
            : context.primaryRole === "STUDENT"
            ? `/dashboard/student/learning-path`
            : `/dashboard/admin#courses`,
        });
      }
    }

    // Batches: strict permission & org/teacher scope
    for (const batch of store.batches) {
      const hasOrgAccess = batch.organizationIds.some((id) =>
        authorizeAction(context, "batches.manage", { organizationId: id }).allowed
      );
      const canSeeBatch =
        isSuper ||
        (isAdmin && (globalAdmin ? authorizeAction(context, "batches.manage").allowed : hasOrgAccess)) ||
        (context.primaryRole === "TEACHER" && batch.teacherIds.includes(context.userId));
      if (!canSeeBatch) continue;

      if (matches(batch.name) || matches(batch.code)) {
        results.push({
          id: `bch-${batch.id}`,
          category: "Batch",
          title: batch.name,
          subtitle: `${batch.code} · ${batch.status}`,
          href: isSuper
            ? `/dashboard/super-admin/academics?tab=batches&q=${encodeURIComponent(batch.code)}`
            : `/dashboard/admin#batches`,
        });
      }
    }

    if (authorizeAction(context, "research.manage").allowed || authorizeAction(context, "research.contribute").allowed) {
      for (const project of store.researchProjects) {
        if (matches(project.name) || matches(project.domain)) {
          results.push({
            id: `res-${project.id}`,
            category: "Research",
            title: project.name,
            subtitle: project.domain,
            href: `/dashboard/${baseSlug}/research`,
          });
        }
      }
    }

    return NextResponse.json({ results: results.slice(0, 24) }, { headers: { "Cache-Control": "private, no-store" } });
  }

  // Live Supabase scoped search
  const db = createSupabaseAdminClient();
  const escaped = needle.replace(/[\\%_*]/g, "\\$&");
  const activeOrgs = context.subject.activeOrgMemberships;
  const globalAdmin = isGlobalAdmin(context);
  const queries: Promise<void>[] = [];

  // 1. Users (Super Admin, authorized Global Admin, or scoped Admin/Coordinator within active orgs)
  if (isSuper || (isAdmin && globalAdmin && canManageAnyUser(context)) || (activeOrgs.length > 0 && canManageAnyUser(context, activeOrgs[0]))) {
    queries.push(
      (async () => {
        let allowedUserIds: string[] | null = null;
        if (!isSuper && !globalAdmin) {
          const { data: mems } = await db
            .from("organization_memberships")
            .select("user_id, organization_id")
            .in("organization_id", activeOrgs)
            .eq("status", "ACTIVE")
            .limit(500);
          allowedUserIds = (mems ?? []).map((m) => m.user_id);
          if (!allowedUserIds.length) return;
        }

        let query = db
          .from("user_profiles")
          .select("id, full_name, email, primary_role_code")
          .is("archived_at", null)
          .limit(10);
        if (!isSuper) {
          query = query.in(
            "primary_role_code",
            context.primaryRole === "ORGANIZATION_COORDINATOR" ? ["STUDENT"] : ["STUDENT", "TEACHER"]
          );
        }
        if (allowedUserIds) query = query.in("id", allowedUserIds);
        if (escaped) query = query.or(`full_name.ilike.%${escaped}%,email.ilike.%${escaped}%`);
        const { data } = await query;

        for (const row of data ?? []) {
          if (!isSuper) {
            const rolePerm = `${String(row.primary_role_code).toLowerCase()}s.manage`;
            const allowedGlobal = globalAdmin && authorizeAction(context, rolePerm).allowed;
            const allowedOrg = activeOrgs.some((orgId) =>
              authorizeAction(context, rolePerm, { organizationId: orgId }).allowed
            );
            if (!allowedGlobal && !allowedOrg) continue;
          }
          results.push({
            id: `usr-${row.id}`,
            category: "User",
            title: row.full_name,
            subtitle: `${String(row.primary_role_code).replaceAll("_", " ")} · ${row.email}`,
            href: isSuper
              ? `/dashboard/super-admin/users?q=${encodeURIComponent(row.email)}`
              : context.primaryRole === "ORGANIZATION_COORDINATOR"
              ? `/dashboard/organization#students`
              : `/dashboard/admin/users`,
          });
        }
      })()
    );
  }

  // 2. Organizations (global or scoped organizations.manage)
  const canSearchAnyOrg =
    isSuper ||
    authorizeAction(context, "organizations.manage").allowed ||
    activeOrgs.some((orgId) => authorizeAction(context, "organizations.manage", { organizationId: orgId }).allowed);

  if (canSearchAnyOrg) {
    queries.push(
      (async () => {
        let query = db
          .from("organizations")
          .select("id, name, short_code, city, status")
          .is("archived_at", null)
          .limit(8);
        if (!isSuper && !authorizeAction(context, "organizations.manage").allowed) {
          if (!activeOrgs.length) return;
          query = query.in("id", activeOrgs);
        }
        if (escaped) query = query.or(`name.ilike.%${escaped}%,short_code.ilike.%${escaped}%,city.ilike.%${escaped}%`);
        const { data } = await query;
        for (const row of data ?? []) {
          if (!isSuper && !authorizeAction(context, "organizations.manage", { organizationId: row.id }).allowed) continue;
          results.push({
            id: `org-${row.id}`,
            category: "Organization",
            title: row.name,
            subtitle: `${row.short_code ?? "ORG"} · ${row.city ?? ""} · ${row.status}`,
            href: isSuper
              ? `/dashboard/super-admin/users?tab=orgs&q=${encodeURIComponent(row.short_code ?? row.name)}`
              : `/dashboard/admin/organizations`,
          });
        }
      })()
    );
  }

  // 3. Courses (strictly permission & enrollment/scope checked)
  const canSearchCourses =
    isSuper ||
    (isAdmin && (authorizeAction(context, "courses.create").allowed || authorizeAction(context, "courses.publish").allowed)) ||
    (context.primaryRole === "STUDENT" && authorizeAction(context, "courses.read").allowed) ||
    context.primaryRole === "TEACHER";

  if (canSearchCourses) {
    queries.push(
      (async () => {
        let scopedCourseIds: string[] | null = null;
        if (context.primaryRole === "STUDENT") {
          const { data: enrs } = await db
            .from("enrollments")
            .select("course_id")
            .eq("student_id", context.userId)
            .eq("status", "ACTIVE");
          scopedCourseIds = (enrs ?? []).map((e) => e.course_id);
          if (!scopedCourseIds.length) return;
        } else if (context.primaryRole === "TEACHER") {
          const { data: tBatches } = await db
            .from("teacher_assignments")
            .select("batches!inner(course_id)")
            .eq("teacher_id", context.userId)
            .eq("is_active", true);
          scopedCourseIds = (tBatches ?? [])
            .map((row: Record<string, unknown>) => {
              const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
              return (b as { course_id?: string } | null)?.course_id;
            })
            .filter((id): id is string => Boolean(id));
          if (!scopedCourseIds.length) return;
        }

        let query = db
          .from("courses")
          .select("id, title, status, duration_weeks, owner_organization_id")
          .is("archived_at", null)
          .limit(6);
        if (scopedCourseIds) query = query.in("id", scopedCourseIds);
        if (isAdmin && !globalAdmin && activeOrgs.length) {
          query = query.or(`owner_organization_id.is.null,owner_organization_id.in.(${activeOrgs.join(",")})`);
        }
        if (escaped) query = query.ilike("title", `%${escaped}%`);
        const { data } = await query;

        for (const row of data ?? []) {
          if (isAdmin && !authorizeAction(context, "courses.create", { organizationId: row.owner_organization_id }).allowed &&
              !authorizeAction(context, "courses.publish", { organizationId: row.owner_organization_id }).allowed) {
            continue;
          }
          results.push({
            id: `crs-${row.id}`,
            category: "Course",
            title: row.title,
            subtitle: `${row.duration_weeks ?? 24} weeks · ${row.status}`,
            href: isSuper
              ? `/dashboard/super-admin/academics?tab=courses&courseId=${row.id}`
              : context.primaryRole === "STUDENT"
              ? `/dashboard/student/learning-path`
              : context.primaryRole === "TEACHER"
              ? `/dashboard/teacher`
              : `/dashboard/admin#courses`,
          });
        }
      })()
    );
  }

  // 4. Batches (strictly permission + batch_organizations / teacher_assignments scoped)
  const canSearchBatches =
    isSuper ||
    (isAdmin && authorizeAction(context, "batches.manage").allowed) ||
    context.primaryRole === "TEACHER";

  if (canSearchBatches) {
    queries.push(
      (async () => {
        let scopedBatchIds: string[] | null = null;
        if (context.primaryRole === "TEACHER") {
          const { data: ta } = await db
            .from("teacher_assignments")
            .select("batch_id")
            .eq("teacher_id", context.userId)
            .eq("is_active", true);
          scopedBatchIds = (ta ?? []).map((t) => t.batch_id);
          if (!scopedBatchIds.length) return;
        } else if (isAdmin && !globalAdmin) {
          if (!activeOrgs.length) return;
          const { data: bo } = await db
            .from("batch_organizations")
            .select("batch_id")
            .in("organization_id", activeOrgs);
          scopedBatchIds = (bo ?? []).map((b) => b.batch_id);
          if (!scopedBatchIds.length) return;
        }

        let query = db.from("batches").select("id, name, code, status").limit(6);
        if (scopedBatchIds) query = query.in("id", scopedBatchIds);
        if (escaped) query = query.or(`name.ilike.%${escaped}%,code.ilike.%${escaped}%`);
        const { data } = await query;
        for (const row of data ?? []) {
          results.push({
            id: `bch-${row.id}`,
            category: "Batch",
            title: row.name,
            subtitle: `${row.code} · ${row.status}`,
            href: isSuper
              ? `/dashboard/super-admin/academics?tab=batches&q=${encodeURIComponent(row.code)}`
              : context.primaryRole === "TEACHER"
              ? `/dashboard/teacher`
              : `/dashboard/admin#batches`,
          });
        }
      })()
    );
  }

  await Promise.all(queries);

  return NextResponse.json(
    { results: results.slice(0, 24) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
