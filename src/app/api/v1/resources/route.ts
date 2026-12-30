import { resourceLimitMb } from "@/lib/upload-limits";
import { extensions, contentMatchesExtension } from "@/lib/academic-files";
import { academicRequest } from "@/lib/supabase/academic";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import type { DemoLearningResource, DemoLearningResourceVersion } from "@/lib/demo/types";
import { resolveEffectivePolicy } from "@/lib/policy/engine";

export const runtime = "nodejs";


const uploadMetaSchema = z.object({ action: z.enum(["upload", "replace"]), resourceId: z.string().optional(), courseId: z.string().min(1), entityType: z.enum(["COURSE", "MODULE", "WEEK", "LECTURE", "ASSIGNMENT"]).optional(), entityId: z.string().optional(), weekNumber: z.coerce.number().int().positive().max(52).optional(), category: z.string().trim().min(2).max(60).default("Learning material"), description: z.string().trim().max(2000).default(""), publicationStatus: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"), allowDownload: z.preprocess((v) => v === "false" || v === false ? false : true, z.boolean()).default(true) });
const resourceParentFields = z.object({ courseId: z.string().min(1), entityType: z.enum(["COURSE", "MODULE", "WEEK", "LECTURE", "ASSIGNMENT"]), entityId: z.string().optional(), weekNumber: z.coerce.number().int().positive().max(52).optional(), category: z.string().trim().min(2).max(60).default("Learning material"), description: z.string().trim().max(2000).default(""), publicationStatus: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT") });
const safeExternalUrl = z.string().trim().url().max(2048).refine((value) => { try { const parsed = new URL(value); return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password; } catch { return false; } }, "Only HTTP or HTTPS links without embedded credentials are allowed.");
const staticResourceSchema = z.discriminatedUnion("action", [resourceParentFields.extend({ action: z.literal("create_link"), url: safeExternalUrl }), resourceParentFields.extend({ action: z.literal("create_note"), content: z.string().trim().min(1).max(20000) })]).refine((value) => value.entityType === "WEEK" || Boolean(value.entityId), "Choose a resource location.");
const jsonActionSchema = z.discriminatedUnion("action", [z.object({ action: z.literal("set_status"), resourceId: z.string().min(1), publicationStatus: z.enum(["DRAFT", "PUBLISHED"]) }), z.object({ action: z.literal("set_downloadable"), resourceId: z.string().min(1), allowDownload: z.boolean() }), z.object({ action: z.enum(["archive", "restore", "delete"]), resourceId: z.string().min(1) }), z.object({ action: z.literal("edit_link"), resourceId: z.string().min(1), url: safeExternalUrl, category: z.string().trim().min(2).max(60), description: z.string().trim().max(2000) }), z.object({ action: z.literal("edit_note"), resourceId: z.string().min(1), content: z.string().trim().min(1).max(20000), category: z.string().trim().min(2).max(60), description: z.string().trim().max(2000) })]);

function storageDirectory() { return path.join(process.cwd(), ".data", "resources"); }
function storagePath(key: string) { return path.join(storageDirectory(), key); }
function scopeMatches(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, resource: DemoLearningResource) {
  const store = getDemoStore(); const user = store.users.find((item) => item.id === context.userId);
  const batches = store.batches.filter((item) => item.courseId === resource.courseId);
  const assignmentBatchId = resource.assignmentId ? store.assignments.find((item) => item.id === resource.assignmentId)?.batchId : null;
  const canAccessBatch = (organizationId?: string | null) => assignmentBatchId
    ? batches.some((item) => item.id === assignmentBatchId && (!organizationId || item.organizationIds.includes(organizationId)))
    : batches.some((item) => !organizationId || item.organizationIds.includes(organizationId));
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "ADMIN") return !user?.organizationId || canAccessBatch(user.organizationId);
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") return Boolean(user?.organizationId && canAccessBatch(user.organizationId));
  if (context.primaryRole === "TEACHER") {
    return batches.some((item) => item.teacherIds.includes(context.userId) && (!assignmentBatchId || item.id === assignmentBatchId));
  }
  return context.primaryRole === "STUDENT" && store.enrollments.some((item) => item.studentId === context.userId && item.courseId === resource.courseId && item.status === "ACTIVE");
}
function studentCanRead(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, resource: DemoLearningResource) {
  const store = getDemoStore();
  if (resource.publicationStatus !== "PUBLISHED" || resource.isArchived) return false;
  if (resource.entityType === "LECTURE" || resource.entityType === "ASSIGNMENT") {
    const assignment = resource.assignmentId ? store.assignments.find((item) => item.id === resource.assignmentId) : null;
    if (resource.entityType === "ASSIGNMENT" && (!assignment || assignment.status !== "PUBLISHED" || !store.enrollments.some((item) => item.studentId === context.userId && item.batchId === assignment.batchId && item.status === "ACTIVE"))) return false;
    const lectureId = resource.lectureId ?? assignment?.lectureId;
    if (!lectureId) return false;
    const lecture = store.lectures.find((item) => item.id === lectureId);
    if (!lecture || lecture.status !== "PUBLISHED") return false;
    const progression = evaluateDemoLectureProgression(store, context.userId, resource.courseId);
    return progression.find((item) => item.lecture.id === lectureId)?.unlocked ?? false;
  }
  if (resource.entityType === "MODULE" || resource.entityType === "WEEK") {
    const relevantLectures = store.lectures.filter((item) => item.courseId === resource.courseId && item.status === "PUBLISHED" && (resource.entityType === "MODULE" ? item.moduleId === resource.entityId : item.weekNumber === resource.weekNumber));
    if (!relevantLectures.length) return false;
    const progression = evaluateDemoLectureProgression(store, context.userId, resource.courseId);
    return relevantLectures.every((lecture) => progression.find((item) => item.lecture.id === lecture.id)?.unlocked ?? false);
  }
  return store.courses.some((item) => item.id === resource.courseId && item.status === "PUBLISHED");
}
function studentResourceAllowed(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, resource: DemoLearningResource) {
  const enrollment = getDemoStore().enrollments.find((item) => item.studentId === context.userId && item.courseId === resource.courseId && item.status === "ACTIVE");
  return Boolean(enrollment && authorizeAction(context, "courses.read", { organizationId: enrollment.organizationId, studentEnrolled: true }).allowed && studentCanRead(context, resource));
}
function canManage(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, courseId: string, batchId?: string) {
  if (!["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(context.primaryRole)) return false;
  const user = getDemoStore().users.find((item) => item.id === context.userId);
  if (!authorizeAction(context, "resources.manage", { organizationId: user?.organizationId, teacherBatchAssigned: batchId ? getDemoStore().batches.find((batch) => batch.id === batchId)?.teacherIds.includes(context.userId) : undefined }).allowed) return false;
  if (context.primaryRole === "TEACHER") return getDemoStore().batches.some((batch) => batch.courseId === courseId && batch.teacherIds.includes(context.userId) && (!batchId || batch.id === batchId));
  if (context.primaryRole === "ADMIN" && user?.organizationId) return getDemoStore().batches.some((batch) => batch.courseId === courseId && batch.organizationIds.includes(user.organizationId!) && (!batchId || batch.id === batchId));
  return true;
}
function parentIsValid(meta: { courseId: string; entityType?: "COURSE" | "MODULE" | "WEEK" | "LECTURE" | "ASSIGNMENT"; entityId?: string; weekNumber?: number }, store: ReturnType<typeof getDemoStore>) {
  const course = store.courses.find((item) => item.id === meta.courseId);
  if (!course) return false;
  if (meta.entityType === "COURSE") return meta.entityId === meta.courseId;
  if (meta.entityType === "MODULE") return store.modules.some((item) => item.id === meta.entityId && item.courseId === meta.courseId);
  if (meta.entityType === "WEEK") return Boolean(meta.weekNumber && store.lectures.some((item) => item.courseId === meta.courseId && item.weekNumber === meta.weekNumber));
  if (meta.entityType === "LECTURE") return store.lectures.some((item) => item.id === meta.entityId && item.courseId === meta.courseId);
  if (meta.entityType === "ASSIGNMENT") return store.assignments.some((item) => item.id === meta.entityId && item.courseId === meta.courseId);
  return false;
}

function publicVersion(version: DemoLearningResourceVersion): Omit<DemoLearningResourceVersion, "storageKey" | "createdBy"> { return Object.fromEntries(Object.entries(version).filter(([key]) => key !== "storageKey" && key !== "createdBy")) as Omit<DemoLearningResourceVersion, "storageKey" | "createdBy">; }
function publicResource(resource: DemoLearningResource) {
  const allowDownload = resource.allowDownload !== false;
  return {
    ...resource,
    allowDownload,
    versions: resource.versions.map(publicVersion),
    downloadUrl: resource.resourceType === "FILE" && allowDownload ? `/api/v1/resources?download=${encodeURIComponent(resource.id)}` : null,
    previewUrl: resource.resourceType === "FILE" ? `/api/v1/resources?preview=${encodeURIComponent(resource.id)}` : null,
  };
}

async function getContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  return { context, response: null };
}

export async function GET(request: Request) {
  const { context, response } = await getContext(); if (!context) return response!;
  const params = new URL(request.url).searchParams; const downloadId = params.get("download"); const previewId = params.get("preview");
  if (context.mode === "supabase") {
    const resourceId = downloadId || previewId;
    if (!resourceId) return academicRequest(context, "academic_resources", { action: "list", courseId: params.get("courseId") || undefined });
    if (!z.uuid().safeParse(resourceId).success) return NextResponse.json({ error: "INVALID_RESOURCE" }, { status: 400 });
    const grant = await academicRequest(context, "academic_resources", { action: "download", resourceId, mode: previewId ? "preview" : "download" });
    if (!grant.ok) return grant;
    const version = await grant.json();
    const file = await createSupabaseAdminClient().storage.from("lecture-materials").download(version.objectName);
    if (file.error || !file.data) return NextResponse.json({ error: "FILE_UNAVAILABLE" }, { status: 503 });
    const bytes = await file.data.arrayBuffer();
    if (crypto.createHash("sha256").update(Buffer.from(bytes)).digest("hex") !== version.checksum)
      return NextResponse.json({ error: "FILE_INTEGRITY_ERROR" }, { status: 503 });
    const options = extensions[path.extname(version.fileName).slice(1).toLowerCase()];
    const inline = !downloadId && options?.preview && options.mime === version.mimeType;
    return new NextResponse(bytes, { headers: {
      "Content-Type": options?.mime ?? "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(version.fileName)}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'",
    } });
  }
  const store = getDemoStore();
  if (downloadId || previewId) {
    const resource = store.learningResources.find((item) => item.id === (downloadId ?? previewId));
    if (!resource || resource.resourceType !== "FILE" || resource.isArchived || !scopeMatches(context, resource) || context.primaryRole === "STUDENT" && !studentResourceAllowed(context, resource)) return NextResponse.json({ error: "RESOURCE_NOT_FOUND" }, { status: 404 });
    if (downloadId && context.primaryRole === "STUDENT" && resource.allowDownload === false) return NextResponse.json({ error: "DOWNLOAD_DISABLED", message: "This material is view-only." }, { status: 403 });
    const version = resource.versions.find((item) => item.version === resource.currentVersion); if (!version) return NextResponse.json({ error: "RESOURCE_FILE_NOT_FOUND" }, { status: 404 });
    let bytes: Buffer; try { bytes = await readFile(storagePath(version.storageKey)); } catch { return NextResponse.json({ error: "RESOURCE_FILE_NOT_FOUND" }, { status: 404 }); }
    const ext = path.extname(version.fileName).slice(1).toLowerCase(); const options = extensions[ext]; const inline = Boolean(previewId && options?.preview);
    const safeName = version.fileName.replace(/[\r\n"\\]/g, "_");
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": options?.mime ?? "application/octet-stream", "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"`, "Content-Length": String(bytes.byteLength), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'", "X-Accountio-Simulated": "true" } });
  }
  const resources = store.learningResources.filter((item) => (context.primaryRole === "SUPER_ADMIN" || scopeMatches(context, item)) && (context.primaryRole !== "STUDENT" || studentResourceAllowed(context, item)) && (!params.get("courseId") || item.courseId === params.get("courseId")));
  const user = store.users.find((item) => item.id === context.userId);
  const targets = store.courses.filter((course) => canManage(context, course.id)).map((course) => ({ id: course.id, title: course.title, maxUploadMb: Number(resolveEffectivePolicy("resource.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: user?.organizationId, courseId: course.id, userId: context.userId }).value), modules: store.modules.filter((item) => item.courseId === course.id).map(({ id, title }) => ({ id, title })), lectures: store.lectures.filter((item) => item.courseId === course.id).map(({ id, title, weekNumber, status }) => ({ id, title, weekNumber, status })), assignments: store.assignments.filter((item) => item.courseId === course.id && (context.primaryRole !== "TEACHER" || store.batches.find((batch) => batch.id === item.batchId)?.teacherIds.includes(context.userId)) && (context.primaryRole !== "ADMIN" || !user?.organizationId || store.batches.find((batch) => batch.id === item.batchId)?.organizationIds.includes(user.organizationId))).map(({ id, title, lectureId }) => ({ id, title, lectureId })) }));
  return NextResponse.json({ mode: "demo_mock", simulated: true, resources: resources.map(publicResource), targets, canManage: targets.length > 0, maxUploadMb: targets[0]?.maxUploadMb ?? 20 });
}

export async function POST(request: Request) {
  const { context, response } = await getContext(); if (!context) return response!;
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    const parsed = staticResourceSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
    const meta = parsed.data;
    if (context.mode === "supabase") return academicRequest(context, "academic_resources", meta, 201);
    const store = getDemoStore();
    const scopeBatchId = meta.entityType === "ASSIGNMENT" ? store.assignments.find((item) => item.id === meta.entityId)?.batchId : undefined;
    if (!canManage(context, meta.courseId, scopeBatchId)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (!parentIsValid(meta, store)) return NextResponse.json({ error: "INVALID_RESOURCE_PARENT", message: "Choose an existing course, module, lecture, assignment, or course week." }, { status: 422 });
    const entityId = meta.entityType === "WEEK" ? meta.courseId : meta.entityId!;
    const linkedLecture = meta.entityType === "LECTURE" ? store.lectures.find((item) => item.id === entityId) : null;
    const linkedAssignment = meta.entityType === "ASSIGNMENT" ? store.assignments.find((item) => item.id === entityId) : null;
    const resource: DemoLearningResource = {
      id: crypto.randomUUID(), courseId: meta.courseId, resourceType: meta.action === "create_link" ? "URL" : "NOTE",
      resourceUrl: meta.action === "create_link" ? meta.url : null, noteContent: meta.action === "create_note" ? meta.content : null,
      entityType: meta.entityType, entityId, weekNumber: meta.entityType === "WEEK" ? meta.weekNumber! : null,
      lectureId: linkedLecture?.id ?? linkedAssignment?.lectureId ?? null,
      assignmentId: meta.entityType === "ASSIGNMENT" ? entityId : null, category: meta.category, description: meta.description,
      ownerId: context.userId, publicationStatus: meta.publicationStatus, isArchived: false, currentVersion: 0, versions: [],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    store.learningResources.unshift(resource);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: store.users.find((item) => item.id === context.userId)?.organizationId, action: meta.action === "create_link" ? "LEARNING_RESOURCE_LINK_CREATED" : "LEARNING_RESOURCE_NOTE_CREATED", resourceType: "learning_resources", resourceId: resource.id, details: { courseId: resource.courseId, entityType: resource.entityType, category: resource.category, publicationStatus: resource.publicationStatus, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, resource: publicResource(resource) }, { status: 201 });
  }
  if (context.mode === "supabase" && Number(request.headers.get("content-length")) > 51 * 1024 * 1024)
    return NextResponse.json({ error: "FILE_TOO_LARGE" }, { status: 413 });
  const form = await request.formData().catch(() => null); if (!form) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const metaResult = uploadMetaSchema.safeParse(Object.fromEntries(form.entries()));
  if (!metaResult.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: metaResult.error.flatten() }, { status: 400 });
  const meta = metaResult.data; const file = form.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "INVALID_FILE", message: "Choose a non-empty file." }, { status: 400 });
  const safeName = path.basename(file.name).replace(/[\r\n]/g, "_").slice(0, 255); const extension = path.extname(safeName).slice(1).toLowerCase(); const type = extensions[extension];
  if (!Object.hasOwn(extensions, extension)) return NextResponse.json({ error: "UNSUPPORTED_FILE_TYPE", message: "Allowed files: PDF, DOCX, PPTX, images, video, audio, CSV, XLSX, JSON, ZIP, Python, notebooks, text, and Markdown." }, { status: 415 });
  if (context.mode === "supabase") {
    if (file.size > (process.env.VERCEL === "1" ? resourceLimitMb : 50) * 1024 * 1024) return NextResponse.json({ error: "FILE_TOO_LARGE" }, { status: 413 });
    if ((meta.action === "replace") !== Boolean(meta.resourceId)) return NextResponse.json({ error: "INVALID_RESOURCE" }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!contentMatchesExtension(extension, buffer)) return NextResponse.json({ error: "FILE_CONTENT_MISMATCH" }, { status: 415 });
    const reservation = await academicRequest(context, "academic_resources", {
      ...meta, action: "prepare", fileName: safeName, size: file.size, mime: type.mime,
      checksum: crypto.createHash("sha256").update(buffer).digest("hex"),
    });
    if (!reservation.ok) return reservation;
    const { objectName, uploadId } = await reservation.json();
    const result = await createSupabaseAdminClient().storage.from("lecture-materials")
      .upload(objectName, buffer, { contentType: type.mime, upsert: false });
    if (result.error) return NextResponse.json({ error: "UPLOAD_FAILED", message: "Upload failed. Please try again." }, { status: 503 });
    // A lost RPC response may mean commit succeeded. Leave unconfirmed uploads for reconciliation.
    return academicRequest(context, "academic_resources", { ...meta, uploadId }, meta.action === "upload" ? 201 : 200);
  }
  const store = getDemoStore();
  const scopeBatchId = meta.entityType === "ASSIGNMENT" ? store.assignments.find((item) => item.id === meta.entityId)?.batchId : undefined;
  if (!canManage(context, meta.courseId, scopeBatchId)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (meta.action === "upload" && (!meta.entityType || !meta.entityId || !parentIsValid(meta, store))) return NextResponse.json({ error: "INVALID_RESOURCE_PARENT", message: "Choose an existing course, module, lecture, assignment, or course week." }, { status: 422 });
  const existing = meta.action === "replace" ? store.learningResources.find((item) => item.id === meta.resourceId) : null;
  if (meta.action === "replace" && (!existing || existing.resourceType !== "FILE" || existing.isArchived || !scopeMatches(context, existing) || !canManage(context, existing.courseId, existing.assignmentId ? store.assignments.find((item) => item.id === existing.assignmentId)?.batchId : undefined))) return NextResponse.json({ error: "RESOURCE_NOT_FOUND" }, { status: 404 });
  const maxUploadMb = Number(resolveEffectivePolicy("resource.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: store.users.find((item) => item.id === context.userId)?.organizationId, courseId: meta.courseId, batchId: scopeBatchId, userId: context.userId }).value);
  if (!Number.isFinite(maxUploadMb) || maxUploadMb <= 0) return NextResponse.json({ error: "UPLOAD_POLICY_UNAVAILABLE" }, { status: 503 });
  if (file.size > maxUploadMb * 1024 * 1024) return NextResponse.json({ error: "FILE_TOO_LARGE", message: `The current policy limit for this course is ${maxUploadMb} MB.` }, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!contentMatchesExtension(extension, bytes)) return NextResponse.json({ error: "FILE_CONTENT_MISMATCH", message: "The selected file contents do not match the file extension." }, { status: 415 });
  await mkdir(storageDirectory(), { recursive: true });
  const now = new Date().toISOString(); const storageKey = `${crypto.randomUUID()}.${extension}`; await writeFile(storagePath(storageKey), bytes, { flag: "wx" });
  const previousVersion = existing?.versions.find((item) => item.version === existing.currentVersion);
  const nextVersion: DemoLearningResourceVersion = { version: (existing?.currentVersion ?? 0) + 1, storageKey, fileName: safeName, mimeType: type.mime, sizeBytes: bytes.byteLength, checksumSha256: crypto.createHash("sha256").update(bytes).digest("hex"), createdAt: now, createdBy: context.userId };
  if (existing) { existing.versions.push(nextVersion); existing.currentVersion = nextVersion.version; existing.updatedAt = now; existing.description = meta.description || existing.description; existing.category = meta.category || existing.category; }
  else {
    const entityType = meta.entityType!; const entityId = meta.entityId!; const lectureId = entityType === "LECTURE" ? entityId : entityType === "ASSIGNMENT" ? store.assignments.find((item) => item.id === entityId)?.lectureId ?? null : null;
    const resource: DemoLearningResource = { id: crypto.randomUUID(), courseId: meta.courseId, resourceType: "FILE", resourceUrl: null, noteContent: null, entityType, entityId, weekNumber: entityType === "WEEK" ? meta.weekNumber! : null, lectureId, assignmentId: entityType === "ASSIGNMENT" ? entityId : null, category: meta.category, description: meta.description, ownerId: context.userId, publicationStatus: meta.publicationStatus, allowDownload: meta.allowDownload, isArchived: false, currentVersion: 1, versions: [nextVersion], createdAt: now, updatedAt: now };
    store.learningResources.unshift(resource);
  }
  const resource = existing ?? store.learningResources[0];
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: store.users.find((item) => item.id === context.userId)?.organizationId, action: existing ? "LEARNING_RESOURCE_REPLACED" : "LEARNING_RESOURCE_UPLOADED", resourceType: "learning_resources", resourceId: resource.id, details: { courseId: resource.courseId, entityType: resource.entityType, fileName: safeName, fileSize: bytes.byteLength, previousVersion: previousVersion?.version ?? null, version: nextVersion.version, publicationStatus: resource.publicationStatus, simulated: true } });
  return NextResponse.json({ mode: "demo_mock", simulated: true, resource: publicResource(resource) }, { status: existing ? 200 : 201 });
}

export async function PATCH(request: Request) {
  const parsed = jsonActionSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { context, response } = await getContext(); if (!context) return response!;
  if (context.mode === "supabase") {
    const res = await academicRequest(context, "academic_resources", parsed.data);
    if (!res.ok) return res;
    if (parsed.data.action === "delete") {
      const data = await res.json();
      const storagePaths = Array.isArray(data.storagePaths) ? data.storagePaths.filter((p: unknown): p is string => typeof p === "string" && p.length > 0) : [];
      if (storagePaths.length > 0) {
        await createSupabaseAdminClient().storage.from("lecture-materials").remove(storagePaths).catch(() => undefined);
      }
      return NextResponse.json(data);
    }
    return res;
  }
  const store = getDemoStore(); const resource = store.learningResources.find((item) => item.id === parsed.data.resourceId);
  if (!resource || !scopeMatches(context, resource) || !canManage(context, resource.courseId, resource.assignmentId ? store.assignments.find((item) => item.id === resource.assignmentId)?.batchId : undefined)) return NextResponse.json({ error: "RESOURCE_NOT_FOUND" }, { status: 404 });
  if (parsed.data.action === "delete") {
    store.learningResources = store.learningResources.filter((item) => item.id !== resource.id);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: store.users.find((item) => item.id === context.userId)?.organizationId, action: "LEARNING_RESOURCE_DELETED", resourceType: "learning_resources", resourceId: resource.id, details: { courseId: resource.courseId, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, deleted: true, resourceId: resource.id });
  }
  if (parsed.data.action === "set_status") resource.publicationStatus = parsed.data.publicationStatus;
  else if (parsed.data.action === "set_downloadable") resource.allowDownload = parsed.data.allowDownload;
  else if (parsed.data.action === "archive" || parsed.data.action === "restore") resource.isArchived = parsed.data.action === "archive";
  else if (parsed.data.action === "edit_link") {
    if (resource.resourceType !== "URL") return NextResponse.json({ error: "RESOURCE_NOT_FOUND" }, { status: 404 });
    resource.resourceUrl = parsed.data.url; resource.category = parsed.data.category; resource.description = parsed.data.description;
  } else if (parsed.data.action === "edit_note") {
    if (resource.resourceType !== "NOTE") return NextResponse.json({ error: "RESOURCE_NOT_FOUND" }, { status: 404 });
    resource.noteContent = parsed.data.content; resource.category = parsed.data.category; resource.description = parsed.data.description;
  }
  resource.updatedAt = new Date().toISOString();
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: store.users.find((item) => item.id === context.userId)?.organizationId, action: `LEARNING_RESOURCE_${parsed.data.action.toUpperCase()}`, resourceType: "learning_resources", resourceId: resource.id, details: { resourceType: resource.resourceType, publicationStatus: resource.publicationStatus, isArchived: resource.isArchived, simulated: true } });
  return NextResponse.json({ mode: "demo_mock", simulated: true, resource: publicResource(resource) });
}
