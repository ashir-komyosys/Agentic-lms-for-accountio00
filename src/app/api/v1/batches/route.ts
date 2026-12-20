import { academicRequest } from "@/lib/supabase/academic";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";

const createBatchSchema = z.object({
  courseId: z.string().uuid(), code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(3).max(160), startDate: z.string().date(), endDate: z.string().date(),
  organizationIds: z.array(z.string().uuid()).min(1).max(100), teacherIds: z.array(z.string().uuid()).min(1).max(50),
}).refine(v => new Set(v.organizationIds).size === v.organizationIds.length && new Set(v.teacherIds).size === v.teacherIds.length)
  .refine((value) => value.endDate >= value.startDate, { message: "End date must be on or after start date." });

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    const filter = z.object({ offset: z.coerce.number().int().min(0).max(1000000).optional(), search: z.string().trim().max(160).optional(), batchId: z.uuid().optional(), status: z.string().max(20).optional() })
      .safeParse(request ? Object.fromEntries(new URL(request.url).searchParams) : {});
    if (!filter.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    return academicRequest(context, "academic_batches", { action: "list", ...filter.data });
  }
  const authz = authorizeAction(context, "batches.manage");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  const store = getDemoStore();
  return NextResponse.json({ mode: "demo_mock", batches: store.batches, courses: store.courses.filter((item) => item.status === "PUBLISHED"), organizations: store.organizations.filter((item) => item.status === "ACTIVE"), teachers: store.users.filter((item) => item.primaryRole === "TEACHER" && item.accountStatus === "ACTIVE").map(({ id, fullName, email }) => ({ id, fullName, email })), canManage: true });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    const parsed = createBatchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    return academicRequest(context, "academic_batches", { ...parsed.data, action: "create" }, 201);
  }
  const authz = authorizeAction(context, "batches.manage");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  const parsed = createBatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (new Set(input.organizationIds).size !== input.organizationIds.length || new Set(input.teacherIds).size !== input.teacherIds.length) return NextResponse.json({ error: "VALIDATION_ERROR", message: "Organization and teacher selections must be unique." }, { status: 400 });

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

export async function PATCH(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAVAILABLE" }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  const parsed = z.union([
    createBatchSchema.safeExtend({ batchId: z.uuid(), action: z.literal("edit") }),
    z.object({ action: z.literal("status"), batchId: z.uuid(), status: z.enum(["PLANNED","ACTIVE","COMPLETED","ARCHIVED"]) }),
  ]).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
  return academicRequest(context, "academic_batches", parsed.data);
}
