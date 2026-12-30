import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { academicRequest } from "@/lib/supabase/academic";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const listSchema = z.object({
  courseId: z.uuid().optional(), status: z.enum(["PUBLISHED","DRAFT","SCHEDULED","ARCHIVED"]).optional(),
  search: z.string().trim().max(160).optional(), limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(1000000).optional(),
});
const createCourseSchema = z.object({
  ownerOrganizationId: z.uuid().nullable().optional(),
  sourceCourseId: z.uuid().optional(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(5000),
  coverImageUrl: z.string().trim().max(2048).nullable().optional(),
  durationWeeks: z.number().int().positive().max(520),
  totalSessions: z.number().int().positive().max(2000),
  trainingHours: z.number().int().positive().max(10000),
  isFree: z.boolean().default(true),
  feeAmountPkr: z.number().nonnegative().max(100_000_000).default(0),
}).refine((value) => value.isFree || value.feeAmountPkr > 0, { message: "Paid courses need a positive fee." });

const statusSchema = z.object({
  courseId: z.string().uuid(),
  status: z.enum(["PUBLISHED", "ARCHIVED", "RESTORE"]),
}).strict();
const detailsSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().trim().min(3).max(160).optional(),
  subtitle: z.string().trim().max(240).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  coverImageUrl: z.string().trim().max(2048).nullable().optional(),
  durationWeeks: z.number().int().positive().max(520).optional(),
  totalSessions: z.number().int().positive().max(2000).optional(),
  trainingHours: z.number().int().positive().max(10000).optional(),
  isFree: z.boolean().optional(),
  feeAmountPkr: z.number().nonnegative().max(100_000_000).optional(),
}).strict()
  .refine((value) => Object.keys(value).some((key) => key !== "courseId"), { message: "Provide course details to update." });
const updateCourseSchema = z.union([statusSchema, detailsSchema]);

function makeSlug(title: string) {
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140);
}

export async function GET(request: Request) {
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
  const parsed = listSchema.safeParse(request ? Object.fromEntries(new URL(request.url).searchParams) : {});
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  return academicRequest(context, "academic_courses", { action: "list", ...parsed.data });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "demo_mock" && !authorizeAction(context, "courses.create").allowed)
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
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

  const slug = `${makeSlug(parsed.data.title) || "course"}-${crypto.randomUUID().slice(0, 8)}`;
  return academicRequest(context, "academic_courses", { ...parsed.data, action: "create", slug }, 201);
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
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });

  if (context.mode === "demo_mock") {
    const authz = authorizeAction(context, "courses.publish");
    if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
    if (!isStatusChange) return NextResponse.json({ error: "DEMO_DETAILS_UNAVAILABLE" }, { status: 501 });
    if (!status || status === "RESTORE") return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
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

  return academicRequest(context, "academic_courses", { ...parsed.data, action: status ?? "edit" });
}

const deleteCourseSchema = z.object({ courseId: z.string().uuid() }).strict();

export async function DELETE(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });

  const urlCourseId = new URL(request.url).searchParams.get("courseId");
  const body = urlCourseId ? { courseId: urlCourseId } : await request.json().catch(() => null);
  const parsed = deleteCourseSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { courseId } = parsed.data;

  if (context.mode === "demo_mock") {
    const authz = authorizeAction(context, "courses.create");
    if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
    const store = getDemoStore();
    const course = store.courses.find((item) => item.id === courseId);
    if (!course) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (course.status !== "DRAFT" && course.status !== "ARCHIVED") {
      return NextResponse.json({ error: "COURSE_ACTIVE", message: "Archive this course before deleting it permanently." }, { status: 422 });
    }
    const inUse =
      store.batches.some((b) => b.courseId === courseId) ||
      store.enrollments.some((e) => e.courseId === courseId) ||
      store.certificates.some((c) => c.courseId === courseId);
    if (inUse) {
      return NextResponse.json({ error: "COURSE_IN_USE", message: "This course has batches, enrollments, or certificates and cannot be deleted. Archive it instead." }, { status: 422 });
    }
    store.courses = store.courses.filter((item) => item.id !== courseId);
    store.modules = store.modules.filter((item) => item.courseId !== courseId);
    store.lectures = store.lectures.filter((item) => item.courseId !== courseId);
    store.learningResources = store.learningResources.filter((item) => item.courseId !== courseId);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "COURSE_DELETED", resourceType: "courses", resourceId: courseId, details: { title: course.title } });
    return NextResponse.json({ mode: "demo_mock", deleted: true, courseId });
  }

  const res = await academicRequest(context, "academic_courses", { action: "delete", courseId });
  if (!res.ok) return res;
  const payload = await res.json();
  const storagePaths = Array.isArray(payload.storagePaths) ? payload.storagePaths.filter((p: unknown): p is string => typeof p === "string" && p.length > 0) : [];
  if (storagePaths.length > 0) {
    await createSupabaseAdminClient().storage.from("lecture-materials").remove(storagePaths).catch(() => undefined);
  }
  return NextResponse.json({ deleted: true, courseId });
}
