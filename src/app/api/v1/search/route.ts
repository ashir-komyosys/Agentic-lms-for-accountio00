import { NextResponse } from "next/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { getDemoStore } from "@/lib/demo/store";
import { DEFAULT_POLICY_CATALOG } from "@/lib/policy/engine";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export interface GlobalSearchItem {
  id: string;
  category: "Action" | "User" | "Organization" | "Course" | "Batch" | "Policy" | "Research" | "Report";
  title: string;
  subtitle: string;
  href: string;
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
    roles?: string[];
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

  // Policy catalog search (only when authorized)
  if (authorizeAction(context, "policies.manage").allowed && isSuper) {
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
    const orgScopeIds = new Set(context.assignedRoles.map((r) => r.organizationId).filter(Boolean) as string[]);

    if (isSuper || isAdmin || context.primaryRole === "ORGANIZATION_COORDINATOR") {
      for (const user of store.users) {
        if (results.length >= 28) break;
        if (user.accountStatus === "ARCHIVED") continue;
        if (!isSuper && !isAdmin && (!user.organizationId || !orgScopeIds.has(user.organizationId) || user.primaryRole !== "STUDENT")) {
          continue;
        }
        if (isAdmin && user.primaryRole === "SUPER_ADMIN") continue;
        if (matches(user.fullName) || matches(user.email) || matches(user.primaryRole)) {
          results.push({
            id: `usr-${user.id}`,
            category: "User",
            title: user.fullName,
            subtitle: `${user.primaryRole.replaceAll("_", " ")} · ${user.email}`,
            href: isSuper
              ? `/dashboard/super-admin/users?q=${encodeURIComponent(user.email)}`
              : `/dashboard/${baseSlug}/users?q=${encodeURIComponent(user.email)}`,
          });
        }
      }
    }

    if (authorizeAction(context, "organizations.manage").allowed) {
      for (const org of store.organizations) {
        if (org.status === "ARCHIVED") continue;
        if (!authorizeAction(context, "organizations.manage", { organizationId: org.id }).allowed) continue;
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
    }

    for (const course of store.courses) {
      if (course.status === "ARCHIVED") continue;
      if (context.primaryRole === "STUDENT" && !store.enrollments.some((e) => e.studentId === context.userId && e.courseId === course.id)) continue;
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

    if (isSuper || isAdmin) {
      for (const batch of store.batches) {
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

  const queries: Promise<void>[] = [];

  if (isSuper || (isAdmin && context.assignedRoles.some((r) => r.roleCode === "ADMIN" && r.organizationId === null && !r.customRoleId))) {
    queries.push(
      (async () => {
        let query = db
          .from("user_profiles")
          .select("id, full_name, email, primary_role_code")
          .is("archived_at", null)
          .limit(6);
        if (!isSuper) query = query.in("primary_role_code", ["STUDENT", "TEACHER"]);
        if (escaped) query = query.or(`full_name.ilike.%${escaped}%,email.ilike.%${escaped}%`);
        const { data } = await query;
        for (const row of data ?? []) {
          results.push({
            id: `usr-${row.id}`,
            category: "User",
            title: row.full_name,
            subtitle: `${String(row.primary_role_code).replaceAll("_", " ")} · ${row.email}`,
            href: isSuper
              ? `/dashboard/super-admin/users?q=${encodeURIComponent(row.email)}`
              : `/dashboard/admin/users`,
          });
        }
      })()
    );
  }

  if (authorizeAction(context, "organizations.manage").allowed) {
    queries.push(
      (async () => {
        let query = db
          .from("organizations")
          .select("id, name, short_code, city, status")
          .is("archived_at", null)
          .limit(5);
        if (escaped) query = query.or(`name.ilike.%${escaped}%,short_code.ilike.%${escaped}%,city.ilike.%${escaped}%`);
        const { data } = await query;
        for (const row of data ?? []) {
          if (!authorizeAction(context, "organizations.manage", { organizationId: row.id }).allowed) continue;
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

  if (isSuper || isAdmin) {
    queries.push(
      (async () => {
        let query = db.from("courses").select("id, title, status, duration_weeks").is("archived_at", null).limit(5);
        if (escaped) query = query.ilike("title", `%${escaped}%`);
        const { data } = await query;
        for (const row of data ?? []) {
          results.push({
            id: `crs-${row.id}`,
            category: "Course",
            title: row.title,
            subtitle: `${row.duration_weeks ?? 24} weeks · ${row.status}`,
            href: isSuper
              ? `/dashboard/super-admin/academics?tab=courses&courseId=${row.id}`
              : `/dashboard/admin#courses`,
          });
        }
      })()
    );
    queries.push(
      (async () => {
        let query = db.from("batches").select("id, name, code, status").limit(5);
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
