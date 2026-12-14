import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { recordAuditEvent } from "@/lib/audit/logger";

const moduleSchema = z.object({ action: z.literal("create_module"), courseId: z.string().min(1), moduleNumber: z.number().int().positive(), title: z.string().trim().min(3).max(160), description: z.string().max(3000).optional(), weekStart: z.number().int().positive().optional(), weekEnd: z.number().int().positive().optional() });
const lectureSchema = z.object({ action: z.literal("create_lecture"), courseId: z.string().min(1), moduleId: z.string().min(1), lectureNumber: z.number().int().positive(), weekNumber: z.number().int().positive(), title: z.string().trim().min(3).max(200), summary: z.string().max(3000).optional(), contentMarkdown: z.string().max(50000).optional(), durationMinutes: z.number().int().positive().max(1440).default(180) });
const publicationSchema = z.object({ action: z.literal("update_lecture_status"), lectureId: z.string().min(1), status: z.enum(["PUBLISHED", "ARCHIVED"]) });
const curriculumSchema = z.discriminatedUnion("action", [moduleSchema, lectureSchema, publicationSchema]);

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, "courses.create");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  const courseId = new URL(request.url).searchParams.get("courseId");
  if (!courseId) return NextResponse.json({ error: "VALIDATION_ERROR", message: "courseId is required." }, { status: 400 });
  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    if (!store.courses.some((item) => item.id === courseId)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ mode: "demo_mock", modules: store.modules.filter((item) => item.courseId === courseId).sort((a,b) => a.moduleNumber-b.moduleNumber), lectures: store.lectures.filter((item) => item.courseId === courseId).sort((a,b) => a.lectureNumber-b.lectureNumber) });
  }
  const admin = createSupabaseAdminClient();
  const [{ data: modules, error: moduleError }, { data: lectures, error: lectureError }] = await Promise.all([
    admin.from("modules").select("*").eq("course_id", courseId).order("module_number"),
    admin.from("lectures").select("*").eq("course_id", courseId).order("lecture_number"),
  ]);
  if (moduleError || lectureError) return NextResponse.json({ error: "QUERY_FAILED", message: moduleError?.message ?? lectureError?.message }, { status: 500 });
  return NextResponse.json({ modules: modules ?? [], lectures: lectures ?? [] });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = curriculumSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (input.action === "create_module" && input.weekStart !== undefined && input.weekEnd !== undefined && input.weekEnd < input.weekStart) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "End week must be at or after start week." }, { status: 400 });
  }
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const authz = authorizeAction(context, input.action === "update_lecture_status" ? "courses.publish" : "courses.create");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    if (input.action === "create_module") {
      const moduleInput = input;
      if (!store.courses.some((item) => item.id === moduleInput.courseId)) return NextResponse.json({ error: "NOT_FOUND", message: "Course not found." }, { status: 404 });
      if (store.modules.some((item) => item.courseId === moduleInput.courseId && item.moduleNumber === moduleInput.moduleNumber)) return NextResponse.json({ error: "CONFLICT", message: "That module number already exists." }, { status: 409 });
      const newModule = { id: crypto.randomUUID(), courseId: moduleInput.courseId, moduleNumber: moduleInput.moduleNumber, title: moduleInput.title, weekStart: moduleInput.weekStart ?? 1, weekEnd: moduleInput.weekEnd ?? moduleInput.weekStart ?? 1 };
      store.modules.push(newModule);
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "COURSE_MODULE_CREATED", resourceType: "modules", resourceId: newModule.id, details: { courseId: moduleInput.courseId } });
      return NextResponse.json({ mode: "demo_mock", module: newModule }, { status: 201 });
    }
    if (input.action === "create_lecture") {
      const lectureInput = input;
      const moduleRecord = store.modules.find((item) => item.id === lectureInput.moduleId && item.courseId === lectureInput.courseId);
      if (!moduleRecord) return NextResponse.json({ error: "NOT_FOUND", message: "Course module not found." }, { status: 404 });
      if (store.lectures.some((item) => item.courseId === lectureInput.courseId && item.lectureNumber === lectureInput.lectureNumber)) return NextResponse.json({ error: "CONFLICT", message: "That lecture number already exists in the course." }, { status: 409 });
      const lecture = { id: crypto.randomUUID(), courseId: lectureInput.courseId, moduleId: lectureInput.moduleId, lectureNumber: lectureInput.lectureNumber, weekNumber: lectureInput.weekNumber, title: lectureInput.title, summary: lectureInput.summary ?? "", contentMarkdown: lectureInput.contentMarkdown ?? "", durationMinutes: lectureInput.durationMinutes, prerequisiteLectureId: null, status: "DRAFT" as const, resources: [] };
      store.lectures.push(lecture);
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "LECTURE_CREATED", resourceType: "lectures", resourceId: lecture.id, details: { courseId: lectureInput.courseId, moduleId: lectureInput.moduleId } });
      return NextResponse.json({ mode: "demo_mock", lecture }, { status: 201 });
    }
    const publication = input;
    const lecture = store.lectures.find((item) => item.id === publication.lectureId);
    if (!lecture) return NextResponse.json({ error: "NOT_FOUND", message: "Lecture not found." }, { status: 404 });
    if (publication.status === "PUBLISHED" && lecture.contentMarkdown.trim().length < 20) {
      return NextResponse.json({ error: "LECTURE_NOT_READY", message: "Add at least 20 characters of lecture content before publishing." }, { status: 422 });
    }
    lecture.status = publication.status;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: `LECTURE_${publication.status}`, resourceType: "lectures", resourceId: lecture.id });
    return NextResponse.json({ mode: "demo_mock", lecture });
  }

  const admin = createSupabaseAdminClient();
  if (input.action === "create_module") {
    const moduleInput = input;
    const { data, error } = await admin.from("modules").insert({ course_id: moduleInput.courseId, module_number: moduleInput.moduleNumber, title: moduleInput.title, description: moduleInput.description ?? null, week_start: moduleInput.weekStart ?? null, week_end: moduleInput.weekEnd ?? null }).select("*").single();
    if (error) return NextResponse.json({ error: "INSERT_FAILED", message: error.message }, { status: 500 });
    await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: "COURSE_MODULE_CREATED", resourceType: "modules", resourceId: data.id, details: { courseId: moduleInput.courseId } });
    return NextResponse.json({ module: data }, { status: 201 });
  }
  if (input.action === "create_lecture") {
    const lectureInput = input;
    const { data, error } = await admin.from("lectures").insert({ course_id: lectureInput.courseId, module_id: lectureInput.moduleId, lecture_number: lectureInput.lectureNumber, week_number: lectureInput.weekNumber, title: lectureInput.title, summary: lectureInput.summary ?? null, content_markdown: lectureInput.contentMarkdown ?? "", duration_minutes: lectureInput.durationMinutes, created_by: context.userId }).select("*").single();
    if (error) return NextResponse.json({ error: "INSERT_FAILED", message: error.message }, { status: 500 });
    await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: "LECTURE_CREATED", resourceType: "lectures", resourceId: data.id, details: { courseId: lectureInput.courseId, moduleId: lectureInput.moduleId } });
    return NextResponse.json({ lecture: data }, { status: 201 });
  }
  const publication = input;
  if (publication.status === "PUBLISHED") {
    const { data: draft, error: draftError } = await admin.from("lectures").select("id, content_markdown").eq("id", publication.lectureId).single();
    if (draftError || !draft) return NextResponse.json({ error: "NOT_FOUND", message: draftError?.message ?? "Lecture not found." }, { status: 404 });
    if ((draft.content_markdown ?? "").trim().length < 20) return NextResponse.json({ error: "LECTURE_NOT_READY", message: "Add at least 20 characters of lecture content before publishing." }, { status: 422 });
  }
  const { data, error } = await admin.from("lectures").update({ status: publication.status, ...(publication.status === "PUBLISHED" ? { published_at: new Date().toISOString() } : {}) }).eq("id", publication.lectureId).select("*").single();
  if (error) return NextResponse.json({ error: "UPDATE_FAILED", message: error.message }, { status: 500 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: `LECTURE_${publication.status}`, resourceType: "lectures", resourceId: data.id });
  return NextResponse.json({ lecture: data });
}
