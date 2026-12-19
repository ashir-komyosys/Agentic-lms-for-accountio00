import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { recordAuditEvent } from "@/lib/audit/logger";
import type { ServerAuthContext } from "@/lib/auth/session";

const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(5000),
  durationWeeks: z.number().int().positive().max(520),
  totalSessions: z.number().int().positive().max(2000),
  trainingHours: z.number().int().positive().max(10000),
  isFree: z.boolean().default(true),
  feeAmountPkr: z.number().nonnegative().max(100_000_000).default(0),
}).refine((value) => value.isFree || value.feeAmountPkr > 0, { message: "Paid courses need a positive fee." });

const statusSchema = z.object({
  courseId: z.string().uuid(),
  status: z.enum(["PUBLISHED", "ARCHIVED"]),
}).strict();
const detailsSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().trim().min(3).max(160).optional(),
  subtitle: z.string().trim().max(240).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  durationWeeks: z.number().int().positive().max(520).optional(),
  totalSessions: z.number().int().positive().max(2000).optional(),
  trainingHours: z.number().int().positive().max(10000).optional(),
  isFree: z.boolean().optional(),
  feeAmountPkr: z.number().nonnegative().max(100_000_000).optional(),
}).strict()
  .refine((value) => Object.keys(value).some((key) => key !== "courseId"), { message: "Provide course details to update." });
const updateCourseSchema = z.union([statusSchema, detailsSchema]);

const courseColumns = "id, slug, title, subtitle, description, duration_weeks, total_sessions, training_hours, status, is_free, fee_amount_pkr, created_at, updated_at";
type Context = ServerAuthContext;

function canManageMaster(context: Context, permission: "courses.create" | "courses.publish") {
  return (context.primaryRole === "SUPER_ADMIN" ||
    (context.primaryRole === "ADMIN" && context.assignedRoles.some((role) => role.roleCode === "ADMIN" && role.organizationId === null))) &&
    authorizeAction(context, permission).allowed;
}

async function visibleCourseIds(context: Context, admin: ReturnType<typeof createSupabaseAdminClient>) {
  if (context.primaryRole === "TEACHER") {
    const result = await admin.from("teacher_assignments").select("course_id")
      .eq("teacher_id", context.userId).eq("is_active", true);
    return { ids: [...new Set((result.data ?? []).map((row) => row.course_id as string))], error: result.error };
  }
  if (context.primaryRole === "STUDENT") {
    const result = await admin.from("enrollments").select("course_id")
      .eq("student_id", context.userId).eq("status", "ACTIVE");
    return { ids: [...new Set((result.data ?? []).map((row) => row.course_id as string))], error: result.error };
  }
  const orgIds = context.assignedRoles.filter((role) => role.roleCode === context.primaryRole && role.organizationId &&
    (context.primaryRole !== "ADMIN" ||
      authorizeAction(context, "courses.create", { organizationId: role.organizationId }).allowed ||
      authorizeAction(context, "courses.publish", { organizationId: role.organizationId }).allowed))
    .map((role) => role.organizationId!);
  if (!orgIds.length) return { ids: [] as string[], error: null };
  const allocations = await admin.from("batch_organizations").select("batch_id").in("organization_id", orgIds);
  if (allocations.error || !allocations.data?.length) return { ids: [], error: allocations.error };
  const batches = await admin.from("batches").select("course_id")
    .in("id", allocations.data.map((row) => row.batch_id as string));
  return { ids: [...new Set((batches.data ?? []).map((row) => row.course_id as string))], error: batches.error };
}

async function teacherCanChange(context: Context, admin: ReturnType<typeof createSupabaseAdminClient>, courseId: string, permission: "courses.create" | "courses.publish") {
  if (context.primaryRole !== "TEACHER") return false;
  const assignments = await admin.from("teacher_assignments").select("batch_id")
    .eq("teacher_id", context.userId).eq("course_id", courseId).eq("is_active", true);
  if (assignments.error || !assignments.data?.length) return false;
  const batchIds = assignments.data.map((row) => row.batch_id as string);
  const courseBatches = await admin.from("batches").select("id").eq("course_id", courseId);
  if (courseBatches.error || !courseBatches.data?.length ||
      courseBatches.data.some((batch) => !batchIds.includes(batch.id as string))) return false;
  const allocations = await admin.from("batch_organizations").select("organization_id").in("batch_id", batchIds);
  if (allocations.error) return false;
  const orgIds = [...new Set((allocations.data ?? []).map((row) => row.organization_id as string))];
  return (orgIds.length ? orgIds : [null]).every((organizationId) =>
    authorizeAction(context, permission, { organizationId, teacherBatchAssigned: true }).allowed);
}

function makeSlug(title: string) {
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140);
}

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  if (context.mode === "demo_mock") {
    const authz = authorizeAction(context, "courses.create");
    if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
    return NextResponse.json({ mode: "demo_mock", courses: getDemoStore().courses, canCreate: true,
      canPublish: authorizeAction(context, "courses.publish").allowed });
  }
  const admin = createSupabaseAdminClient();
  const canCreate = canManageMaster(context, "courses.create");
  const canPublish = canManageMaster(context, "courses.publish");
  const broadRead = context.primaryRole === "SUPER_ADMIN" ||
    (context.primaryRole === "ADMIN" && context.assignedRoles.some((role) => role.roleCode === "ADMIN" && role.organizationId === null)
      && (canCreate || canPublish));
  if (context.primaryRole === "ADMIN" && !broadRead && !context.assignedRoles.some((role) =>
    role.roleCode === "ADMIN" && role.organizationId &&
      (authorizeAction(context, "courses.create", { organizationId: role.organizationId }).allowed ||
       authorizeAction(context, "courses.publish", { organizationId: role.organizationId }).allowed))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (context.primaryRole === "SUPER_ADMIN" && !broadRead) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  let ids: string[] | null = null;
  if (!broadRead) {
    const scope = await visibleCourseIds(context, admin);
    if (scope.error) return NextResponse.json({ error: "COURSE_SCOPE_UNAVAILABLE" }, { status: 503 });
    ids = scope.ids;
  }
  if (ids && !ids.length) return NextResponse.json({ mode: "supabase", courses: [], canCreate: false, canPublish: false });
  let query = admin.from("courses").select(courseColumns).is("archived_at", null).order("created_at", { ascending: false });
  if (ids) query = query.in("id", ids);
  if (context.primaryRole === "STUDENT") query = query.eq("status", "PUBLISHED");
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "QUERY_FAILED" }, { status: 503 });
  return NextResponse.json({ mode: "supabase", courses: data ?? [], canCreate,
    canPublish: canPublish || (context.primaryRole === "TEACHER" && (ids?.length ?? 0) > 0 &&
      context.assignedRoles.some((role) => role.roleCode === "TEACHER" &&
        authorizeAction(context, "courses.publish", { organizationId: role.organizationId, teacherBatchAssigned: true }).allowed)) });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = context.mode === "demo_mock" ? authorizeAction(context, "courses.create") :
    { allowed: canManageMaster(context, "courses.create"), reason: "Master course creation requires platform course authority." };
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const parsed = createCourseSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const baseSlug = makeSlug(parsed.data.title);
    const slug = `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`;
    const course = { id: crypto.randomUUID(), slug, subtitle: "", ...parsed.data, status: "DRAFT" as const, versionNumber: 1 };
    store.courses.unshift(course);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "COURSE_CREATED", resourceType: "courses", resourceId: course.id, details: { slug, title: course.title } });
    return NextResponse.json({ mode: "demo_mock", course }, { status: 201 });
  }

  const admin = createSupabaseAdminClient();
  const slug = `${makeSlug(parsed.data.title)}-${crypto.randomUUID().slice(0, 8)}`;
  const { title, description, durationWeeks, totalSessions, trainingHours, isFree, feeAmountPkr } = parsed.data;
  const { data, error } = await admin.from("courses").insert({
    title,
    description,
    slug,
    duration_weeks: durationWeeks,
    total_sessions: totalSessions,
    training_hours: trainingHours,
    is_free: isFree,
    fee_amount_pkr: isFree ? 0 : feeAmountPkr,
    created_by: context.userId,
  }).select("id, slug, title, subtitle, description, duration_weeks, total_sessions, training_hours, status, is_free, fee_amount_pkr").single();
  if (error) return NextResponse.json({ error: "INSERT_FAILED" }, { status: 503 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: "COURSE_CREATED", resourceType: "courses", resourceId: data.id, details: { slug, title: data.title } });
  return NextResponse.json({ course: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const parsed = updateCourseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { courseId } = parsed.data;
  const isStatusChange = "status" in parsed.data;
  const status = "status" in parsed.data ? parsed.data.status : null;
  const permission = isStatusChange ? "courses.publish" : "courses.create";
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });

  if (context.mode === "demo_mock") {
    const authz = authorizeAction(context, "courses.publish");
    if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
    if (!isStatusChange) return NextResponse.json({ error: "DEMO_DETAILS_UNAVAILABLE" }, { status: 501 });
    if (!status) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    const store = getDemoStore();
    const course = store.courses.find((item) => item.id === courseId);
    if (!course) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (status === "PUBLISHED" && !store.lectures.some((item) => item.courseId === courseId && item.status === "PUBLISHED")) {
      return NextResponse.json({ error: "COURSE_NOT_READY", message: "Publish at least one lecture before publishing this course." }, { status: 422 });
    }
    course.status = status;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: status === "PUBLISHED" ? "COURSE_PUBLISHED" : "COURSE_ARCHIVED", resourceType: "courses", resourceId: courseId });
    return NextResponse.json({ mode: "demo_mock", course });
  }

  const admin = createSupabaseAdminClient();
  const allowed = canManageMaster(context, permission) || await teacherCanChange(context, admin, courseId, permission);
  if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const current = await admin.from("courses").select("id,status,is_free,fee_amount_pkr")
    .eq("id", courseId).is("archived_at", null).maybeSingle();
  if (current.error) return NextResponse.json({ error: "QUERY_FAILED" }, { status: 503 });
  if (!current.data) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (status === "PUBLISHED") {
    const { count, error: countError } = await admin.from("lectures").select("id", { count: "exact", head: true }).eq("course_id", courseId).eq("status", "PUBLISHED");
    if (countError) return NextResponse.json({ error: "QUERY_FAILED" }, { status: 503 });
    if (!count) return NextResponse.json({ error: "COURSE_NOT_READY", message: "Publish at least one lecture before publishing this course." }, { status: 422 });
  }
  let changes: Record<string, unknown>;
  if (status) {
    changes = { status,
      ...(status === "ARCHIVED" ? { archived_at: new Date().toISOString() } : { published_at: new Date().toISOString() }) };
  } else {
    const input = parsed.data as z.infer<typeof detailsSchema>;
    const isFree = input.isFree ?? current.data.is_free;
    const fee = input.feeAmountPkr ?? Number(current.data.fee_amount_pkr);
    if (!isFree && (!Number.isFinite(fee) || fee <= 0)) return NextResponse.json({ error: "INVALID_FEE" }, { status: 422 });
    changes = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.subtitle !== undefined ? { subtitle: input.subtitle } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.durationWeeks !== undefined ? { duration_weeks: input.durationWeeks } : {}),
      ...(input.totalSessions !== undefined ? { total_sessions: input.totalSessions } : {}),
      ...(input.trainingHours !== undefined ? { training_hours: input.trainingHours } : {}),
      ...(input.isFree !== undefined ? { is_free: input.isFree } : {}),
      ...(input.isFree === true ? { fee_amount_pkr: 0 } : input.feeAmountPkr !== undefined ? { fee_amount_pkr: input.feeAmountPkr } : {}),
    };
  }
  const { data, error } = await admin.from("courses").update(changes).eq("id", courseId)
    .eq("status", current.data.status).is("archived_at", null).select(courseColumns).maybeSingle();
  if (error) return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 503 });
  if (!data) return NextResponse.json({ error: "COURSE_CHANGED" }, { status: 409 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole,
    action: status ? (status === "PUBLISHED" ? "COURSE_PUBLISHED" : "COURSE_ARCHIVED") : "COURSE_UPDATED",
    resourceType: "courses", resourceId: courseId, details: { fields: Object.keys(changes) } });
  return NextResponse.json({ course: data });
}
