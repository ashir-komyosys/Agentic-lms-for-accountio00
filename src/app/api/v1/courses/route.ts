import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { recordAuditEvent } from "@/lib/audit/logger";

const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(5000),
  durationWeeks: z.number().int().positive().max(520),
  totalSessions: z.number().int().positive().max(2000),
  trainingHours: z.number().int().positive().max(10000),
  isFree: z.boolean().default(true),
  feeAmountPkr: z.number().nonnegative().max(100_000_000).default(0),
}).refine((value) => value.isFree || value.feeAmountPkr > 0, { message: "Paid courses need a positive fee." });

const updateCourseSchema = z.object({
  courseId: z.string().uuid(),
  status: z.enum(["PUBLISHED", "ARCHIVED"]),
});

function makeSlug(title: string) {
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140);
}

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, "courses.create");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  const canPublish = authorizeAction(context, "courses.publish").allowed;

  if (context.mode === "demo_mock") return NextResponse.json({ mode: "demo_mock", courses: getDemoStore().courses, canCreate: true, canPublish });
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("courses").select("id, slug, title, subtitle, description, duration_weeks, total_sessions, training_hours, status, is_free, fee_amount_pkr, created_at, updated_at").is("archived_at", null).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "QUERY_FAILED", message: error.message }, { status: 500 });
  return NextResponse.json({ courses: data ?? [], canCreate: true, canPublish });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, "courses.create");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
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
  if (error) return NextResponse.json({ error: "INSERT_FAILED", message: error.message }, { status: 500 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: "COURSE_CREATED", resourceType: "courses", resourceId: data.id, details: { slug, title: data.title } });
  return NextResponse.json({ course: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, "courses.publish");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  const parsed = updateCourseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { courseId, status } = parsed.data;

  if (context.mode === "demo_mock") {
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
  if (status === "PUBLISHED") {
    const { count, error: countError } = await admin.from("lectures").select("id", { count: "exact", head: true }).eq("course_id", courseId).eq("status", "PUBLISHED");
    if (countError) return NextResponse.json({ error: "QUERY_FAILED", message: countError.message }, { status: 500 });
    if (!count) return NextResponse.json({ error: "COURSE_NOT_READY", message: "Publish at least one lecture before publishing this course." }, { status: 422 });
  }
  const { data, error } = await admin.from("courses").update({ status, archived_at: status === "ARCHIVED" ? new Date().toISOString() : null, ...(status === "PUBLISHED" ? { published_at: new Date().toISOString() } : {}) }).eq("id", courseId).select("id, slug, title, status").single();
  if (error || !data) return NextResponse.json({ error: "UPDATE_FAILED", message: error?.message ?? "Course not found." }, { status: error?.code === "PGRST116" ? 404 : 500 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: status === "PUBLISHED" ? "COURSE_PUBLISHED" : "COURSE_ARCHIVED", resourceType: "courses", resourceId: courseId });
  return NextResponse.json({ course: data });
}
