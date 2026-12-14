import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { recordAuditEvent } from "@/lib/audit/logger";

const createBatchSchema = z.object({
  courseId: z.string().uuid(), code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(3).max(160), startDate: z.string().date(), endDate: z.string().date(),
  organizationIds: z.array(z.string().uuid()).min(1).max(100), teacherIds: z.array(z.string().uuid()).min(1).max(50),
}).refine((value) => value.endDate >= value.startDate, { message: "End date must be on or after start date." });

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, "batches.manage");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    return NextResponse.json({ mode: "demo_mock", batches: store.batches, courses: store.courses.filter((item) => item.status === "PUBLISHED"), organizations: store.organizations.filter((item) => item.status === "ACTIVE"), teachers: store.users.filter((item) => item.primaryRole === "TEACHER" && item.accountStatus === "ACTIVE").map(({ id, fullName, email }) => ({ id, fullName, email })), canManage: true });
  }
  const admin = createSupabaseAdminClient();
  const [batches, courses, organizations, teachers] = await Promise.all([
    admin.from("batches").select("id, course_id, code, name, start_date, end_date, status, batch_organizations(organization_id), teacher_assignments(teacher_id)").order("created_at", { ascending: false }),
    admin.from("courses").select("id, title").eq("status", "PUBLISHED").is("archived_at", null).order("title"),
    admin.from("organizations").select("id, name, short_code").eq("status", "ACTIVE").is("archived_at", null).order("name"),
    admin.from("user_profiles").select("id, full_name, email").eq("primary_role_code", "TEACHER").eq("account_status", "ACTIVE").order("full_name"),
  ]);
  const error = batches.error ?? courses.error ?? organizations.error ?? teachers.error;
  if (error) return NextResponse.json({ error: "QUERY_FAILED", message: error.message }, { status: 500 });
  return NextResponse.json({ batches: batches.data ?? [], courses: courses.data ?? [], organizations: organizations.data ?? [], teachers: teachers.data ?? [], canManage: true });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, "batches.manage");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  const parsed = createBatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (new Set(input.organizationIds).size !== input.organizationIds.length || new Set(input.teacherIds).size !== input.teacherIds.length) return NextResponse.json({ error: "VALIDATION_ERROR", message: "Organization and teacher selections must be unique." }, { status: 400 });

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const course = store.courses.find((item) => item.id === input.courseId && item.status === "PUBLISHED");
    if (!course) return NextResponse.json({ error: "COURSE_NOT_PUBLISHED", message: "Select a published course." }, { status: 422 });
    if (store.batches.some((item) => item.code.toLowerCase() === input.code.toLowerCase())) return NextResponse.json({ error: "CONFLICT", message: "Batch code already exists." }, { status: 409 });
    const organizations = store.organizations.filter((item) => input.organizationIds.includes(item.id) && item.status === "ACTIVE");
    const teachers = store.users.filter((item) => input.teacherIds.includes(item.id) && item.primaryRole === "TEACHER" && item.accountStatus === "ACTIVE");
    if (organizations.length !== input.organizationIds.length) return NextResponse.json({ error: "ORGANIZATION_NOT_ACTIVE", message: "Every selected organization must be active." }, { status: 422 });
    if (teachers.length !== input.teacherIds.length) return NextResponse.json({ error: "TEACHER_NOT_ACTIVE", message: "Every selected teacher must be active." }, { status: 422 });
    const batch = { id: crypto.randomUUID(), courseId: course.id, code: input.code, name: input.name, isMultiOrganization: organizations.length > 1, organizationIds: organizations.map((item) => item.id), teacherIds: teachers.map((item) => item.id), startDate: input.startDate, endDate: input.endDate, status: "PLANNED" as const };
    store.batches.unshift(batch);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "BATCH_CREATED", resourceType: "batches", resourceId: batch.id, details: { code: batch.code, organizationIds: batch.organizationIds, teacherIds: batch.teacherIds } });
    return NextResponse.json({ mode: "demo_mock", batch }, { status: 201 });
  }
  const admin = createSupabaseAdminClient();
  const { data: batchId, error } = await admin.rpc("create_batch_with_allocations", {
    p_course_id: input.courseId, p_code: input.code, p_name: input.name, p_start_date: input.startDate,
    p_end_date: input.endDate, p_organization_ids: input.organizationIds, p_teacher_ids: input.teacherIds, p_created_by: context.userId,
  });
  if (error) return NextResponse.json({ error: "BATCH_CREATE_FAILED", message: error.message }, { status: 422 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: "BATCH_CREATED", resourceType: "batches", resourceId: batchId, details: { code: input.code } });
  return NextResponse.json({ batchId }, { status: 201 });
}
