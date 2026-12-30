import { academicRequest } from "@/lib/supabase/academic";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";

const moduleSchema = z.object({ action: z.literal("create_module"), courseId: z.string().min(1), moduleNumber: z.number().int().positive(), title: z.string().trim().min(3).max(160), description: z.string().max(3000).optional(), weekStart: z.number().int().positive().optional(), weekEnd: z.number().int().positive().optional() });
const lectureSchema = z.object({ action: z.literal("create_lecture"), prerequisiteLectureId: z.uuid().nullable().optional(), courseId: z.string().min(1), moduleId: z.string().min(1), lectureNumber: z.number().int().positive(), weekNumber: z.number().int().positive(), title: z.string().trim().min(3).max(200), summary: z.string().max(3000).optional(), contentMarkdown: z.string().max(50000).optional(), videoUrl: z.string().trim().max(2048).nullable().optional(), durationMinutes: z.number().int().positive().max(1440).default(180) });
const publicationSchema = z.object({ action: z.literal("update_lecture_status"), lectureId: z.string().min(1), status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]) });
const editModule = moduleSchema.extend({ action: z.literal("edit_module"), moduleId: z.uuid() }).partial({ title: true, moduleNumber: true });
const moduleState = z.object({ action: z.enum(["archive_module","restore_module","delete_module"]), courseId: z.uuid(), moduleId: z.uuid() });
const reorderModule = z.object({ action: z.literal("reorder_module"), courseId: z.uuid(), moduleId: z.uuid(), direction: z.enum(["UP", "DOWN"]) });
const deleteLecture = z.object({ action: z.literal("delete_lecture"), courseId: z.uuid(), lectureId: z.uuid() });
const editLecture = lectureSchema.extend({ action: z.literal("edit_lecture"), lectureId: z.uuid(), durationMinutes: z.number().int().min(1).max(1440).optional() })
  .partial({ title: true, lectureNumber: true, weekNumber: true, moduleId: true });
const liveSchema = z.discriminatedUnion("action", [moduleSchema, lectureSchema, publicationSchema, editModule, moduleState, reorderModule, deleteLecture, editLecture]);
const curriculumSchema = z.discriminatedUnion("action", [moduleSchema, lectureSchema, publicationSchema]);

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get("courseId"));
    if (!id.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    return academicRequest(context, "academic_curriculum", { action: "list", courseId: id.data });
  }
  const canRead =
    authorizeAction(context, "courses.create").allowed ||
    authorizeAction(context, "courses.publish").allowed ||
    authorizeAction(context, "courses.read").allowed;
  if (!canRead) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const courseId = new URL(request.url).searchParams.get("courseId");
  if (!courseId) return NextResponse.json({ error: "VALIDATION_ERROR", message: "courseId is required." }, { status: 400 });
  const store = getDemoStore();
  if (!store.courses.some((item) => item.id === courseId)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ mode: "demo_mock", modules: store.modules.filter((item) => item.courseId === courseId).sort((a,b) => a.moduleNumber-b.moduleNumber), lectures: store.lectures.filter((item) => item.courseId === courseId).sort((a,b) => a.lectureNumber-b.lectureNumber) });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    const live = liveSchema.safeParse(body);
    if (!live.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    const res = await academicRequest(context, "academic_curriculum", live.data, live.data.action.startsWith("create_") ? 201 : 200);
    if (!res.ok) return res;
    if (live.data.action === "delete_module" || live.data.action === "delete_lecture") {
      const data = await res.json();
      const storagePaths = Array.isArray(data.storagePaths) ? data.storagePaths.filter((p: unknown): p is string => typeof p === "string" && p.length > 0) : [];
      if (storagePaths.length > 0) {
        await createSupabaseAdminClient().storage.from("lecture-materials").remove(storagePaths).catch(() => undefined);
      }
      return NextResponse.json(data);
    }
    return res;
  }
  const parsed = curriculumSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (input.action === "create_module" && input.weekStart !== undefined && input.weekEnd !== undefined && input.weekEnd < input.weekStart) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "End week must be at or after start week." }, { status: 400 });
  }
  const authz = authorizeAction(context, input.action === "update_lecture_status" ? "courses.publish" : "courses.create");
  if (!authz.allowed) return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });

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
    const lecture = { id: crypto.randomUUID(), courseId: lectureInput.courseId, moduleId: lectureInput.moduleId, lectureNumber: lectureInput.lectureNumber, weekNumber: lectureInput.weekNumber, title: lectureInput.title, summary: lectureInput.summary ?? "", contentMarkdown: lectureInput.contentMarkdown ?? "", videoUrl: lectureInput.videoUrl ?? "", durationMinutes: lectureInput.durationMinutes, prerequisiteLectureId: null, status: "DRAFT" as const, resources: [] };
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
