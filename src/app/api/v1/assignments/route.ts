import { exceedsCourseworkLimit } from "@/lib/upload-limits";
import { academicRequest } from "@/lib/supabase/academic";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { extensions, contentMatchesExtension } from "@/lib/academic-files";
import type { ServerAuthContext } from "@/lib/auth/session";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import { resolveEffectivePolicy } from "@/lib/policy/engine";
import type { DemoAssignment, DemoSubmission } from "@/lib/demo/types";

const deliverableSchema = z.object({
  fieldKey: z.string().min(2).max(50).regex(/^[a-z0-9_-]+$/),
  label: z.string().trim().min(2).max(100),
  allowedExtensions: z.array(z.string().regex(/^\.[a-z0-9]{1,8}$/)).min(1).max(20),
  maxFileSizeMb: z.number().int().min(1).max(500),
  isRequired: z.boolean(),
});
const storedFileSchema = z.object({ fieldKey: z.string().min(1).max(50), fileName: z.string().min(1).max(255), sizeBytes: z.number().int().nonnegative().max(25 * 1024 * 1024), contentDataUrl: z.string().startsWith("data:").max(35 * 1024 * 1024) });
const assignmentInput = z.object({ courseId: z.string().uuid(), lectureId: z.string().uuid(), batchId: z.string().uuid(), title: z.string().trim().min(3).max(160), instructionsMarkdown: z.string().trim().min(10).max(20000), maxMarks: z.number().positive().max(10000), dueAt: z.string().datetime(), isMandatory: z.boolean(), deliverables: z.array(deliverableSchema).min(1).max(12), referenceFiles: z.array(storedFileSchema).max(8).default([]), allowLateSubmissions: z.boolean().default(false), allowResubmission: z.boolean().default(true), rubricCriteria: z.array(z.object({ criterion: z.string().trim().min(2).max(120), maxScore: z.number().positive().max(10000) })).max(20).default([]) });
const actionSchema = z.discriminatedUnion("action", [
  assignmentInput.extend({ action: z.literal("create"), status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED") }),
  assignmentInput.extend({ action: z.literal("edit_draft"), assignmentId: z.string().uuid() }),
  z.object({ action: z.literal("publish"), assignmentId: z.string().uuid() }),
  z.object({ action: z.literal("save_draft"), assignmentId: z.string().uuid(), notes: z.string().max(4000).default(""), files: z.array(storedFileSchema).max(12).default([]) }),
  z.object({ action: z.literal("submit"), assignmentId: z.string().uuid(), notes: z.string().max(4000).default(""), files: z.array(storedFileSchema).min(1).max(12) }),
  z.object({ action: z.literal("grade"), submissionId: z.string().min(1), version: z.number().int().positive().optional(), score: z.number().nonnegative(), feedback: z.string().trim().min(1).max(5000), rubric: z.array(z.object({ criterion: z.string().min(1).max(120), score: z.number().nonnegative(), maxScore: z.number().positive() })).max(20) }),
  z.object({ action: z.literal("save_grade"), submissionId: z.string().min(1), version: z.number().int().positive().optional(), score: z.number().nonnegative(), feedback: z.string().trim().min(1).max(5000), rubric: z.array(z.object({ criterion: z.string().min(1).max(120), score: z.number().nonnegative(), maxScore: z.number().positive() })).max(20) }),
  z.object({ action: z.literal("archive"), assignmentId: z.string().uuid() }),
  z.object({ action: z.literal("request_revision"), submissionId: z.string().min(1), version: z.number().int().positive().optional(), feedback: z.string().trim().min(1).max(5000) }),
]);

async function coursework(context: ServerAuthContext, input: z.infer<typeof actionSchema>) {
  if ("submissionId" in input && (!z.string().uuid().safeParse(input.submissionId).success || !input.version))
    return NextResponse.json({ error: "VERSION_REQUIRED" }, { status: 400 });
  const payload: Record<string, unknown> = { ...input };
  delete payload.referenceFiles;
  delete payload.files;
  const files = "referenceFiles" in input ? input.referenceFiles : "files" in input ? input.files : [];
  if (exceedsCourseworkLimit(files, process.env.VERCEL === "1"))
    return NextResponse.json({ error: "FILE_TOO_LARGE", message: "Attach at most 3 MB in total." }, { status: 413 });
  if (files.length) {
    const buffers: Buffer[] = [];
    const metadata = [];
    for (const file of files) {
      const name = file.fileName;
      const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
      const match = /^data:[^,]*;base64,([a-zA-Z0-9+/]+=*)$/.exec(file.contentDataUrl);
      const bytes = match ? Buffer.from(match[1], "base64") : Buffer.alloc(0);
      if (!name.includes(".") || /[\\/]/.test(name) || !Object.hasOwn(extensions, ext) || !bytes.length ||
          bytes.length !== file.sizeBytes || !contentMatchesExtension(ext, bytes))
        return NextResponse.json({ error: "INVALID_FILE", message: "Check the file name, type and size." }, { status: 422 });
      buffers.push(bytes);
      metadata.push({ fieldKey: file.fieldKey, fileName: name, sizeBytes: bytes.length, mime: extensions[ext].mime,
        checksum: crypto.createHash("sha256").update(bytes).digest("hex") });
    }
    const prepared = await academicRequest(context, "academic_assignments", {
      action: "prepare", batchId: payload.batchId, assignmentId: payload.assignmentId, files: metadata,
    });
    if (!prepared.ok) return prepared;
    const { uploads } = await prepared.json();
    const storage = createSupabaseAdminClient().storage;
    const finalized = [];
    for (const [index, file] of metadata.entries()) {
      const slot = uploads?.[index];
      if (!slot?.id || !slot.objectName || slot.bucket !== ("referenceFiles" in input ? "assignments" : "submissions"))
        return NextResponse.json({ error: "INVALID_RESERVATION" }, { status: 503 });
      const { error } = await storage.from(slot.bucket).upload(slot.objectName, buffers[index], { contentType: file.mime, upsert: false });
      if (error) return NextResponse.json({ error: "UPLOAD_FAILED", message: "Your work was not submitted. Retry the upload." }, { status: 503 });
      finalized.push({ ...file, uploadId: slot.id });
    }
    payload.files = finalized;
  }
  return academicRequest(context, "academic_assignments", payload, input.action === "create" ? 201 : 200);
}

async function downloadWork(context: ServerAuthContext, params: URLSearchParams) {
  const key = params.has("file") ? "file" : "reference";
  const id = params.get(key);
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "INVALID_FILE" }, { status: 400 });
  const grant = await academicRequest(context, "academic_assignments", { action: "download", [key]: id });
  if (!grant.ok) return grant;
  const { bucket, objectName, fileName, checksum } = await grant.json();
  if (!checksum || bucket !== (key === "file" ? "submissions" : "assignments"))
    return NextResponse.json({ error: "FILE_UNAVAILABLE" }, { status: 404 });
  const { data, error } = await createSupabaseAdminClient().storage.from(bucket).download(objectName);
  if (!data || error) return NextResponse.json({ error: "FILE_UNAVAILABLE" }, { status: 503 });
  const bytes = await data.arrayBuffer();
  if (crypto.createHash("sha256").update(Buffer.from(bytes)).digest("hex") !== checksum)
    return NextResponse.json({ error: "INVALID_CONTENT" }, { status: 502 });
  return new NextResponse(bytes, { headers: { "Cache-Control": "private, no-store", "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`, "X-Content-Type-Options": "nosniff" } });
}

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: errorCode ?? "UNAUTHENTICATED" }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  if (context.mode !== "demo_mock") {
    const params = new URL(request.url).searchParams;
    if (params.has("file") || params.has("reference")) return downloadWork(context, params);
    return academicRequest(context, "academic_assignments", { action: "list" });
  }
  const store = getDemoStore();
  const visibleBatches = store.batches.filter((batch) => {
    if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN") return true;
    if (context.primaryRole === "TEACHER") return batch.teacherIds.includes(context.userId);
    if (context.primaryRole === "STUDENT") return store.enrollments.some((enrollment) => enrollment.batchId === batch.id && enrollment.studentId === context.userId && enrollment.status === "ACTIVE");
    return batch.organizationIds.includes(context.assignedRoles[0]?.organizationId ?? "");
  });
  const batchIds = new Set(visibleBatches.map((batch) => batch.id));
  const assignments = store.assignments.filter((assignment) => {
    if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN") return true;
    if (context.primaryRole === "STUDENT" && assignment.status === "DRAFT") return false;
    return batchIds.has(assignment.batchId);
  });
  const assignmentIds = new Set(assignments.map((assignment) => assignment.id));
  const assignmentMap = new Map(assignments.map((assignment) => [assignment.id, assignment]));
  const userMap = new Map(store.users.map((user) => [user.id, user]));
  const submissions = store.submissions
    .filter((submission) => assignmentIds.has(submission.assignmentId) && (context.primaryRole !== "STUDENT" || submission.studentId === context.userId))
    .map((submission) => {
      const student = userMap.get(submission.studentId);
      return {
        ...submission,
        studentName: student?.fullName ?? null,
        studentEmail: student?.email ?? null,
        assignmentTitle: assignmentMap.get(submission.assignmentId)?.title ?? null,
      };
    });
  const courseIds = new Set(visibleBatches.map((batch) => batch.courseId));
  const batches = visibleBatches;
  const courses = store.courses.filter((course) => courseIds.has(course.id));
  const lectures = store.lectures.filter((lecture) => courseIds.has(lecture.courseId));
  const maxUploadMb = Number(resolveEffectivePolicy("assignment.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId }).value);
  return NextResponse.json({ assignments, submissions, batches, courses, lectures, canCreate: authorizeAction(context, "assignments.create").allowed, maxUploadMb: Math.max(1, Math.min(maxUploadMb, 25)), source: "demo_mock" });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: errorCode ?? "UNAUTHENTICATED" }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  if (context.mode !== "demo_mock" && Number(request.headers.get("content-length")) > 36 * 1024 * 1024)
    return NextResponse.json({ error: "FILE_TOO_LARGE" }, { status: 413 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;
  if (context.mode !== "demo_mock") return coursework(context, data);
  const store = getDemoStore();
  const now = new Date().toISOString();

  if (data.action === "create") {
    const decision = authorizeAction(context, "assignments.create");
    if (!decision.allowed) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    const { courseId, lectureId, batchId } = data;
    const batch = store.batches.find((item) => item.id === batchId);
    const lecture = store.lectures.find((item) => item.id === lectureId);
    if (!batch || !lecture || batch.courseId !== courseId || lecture.courseId !== courseId) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    if (context.primaryRole === "TEACHER" && !batch.teacherIds.includes(context.userId)) return NextResponse.json({ error: "FORBIDDEN", message: "You are not assigned to this batch." }, { status: 403 });
    const adminOrgId = context.assignedRoles[0]?.organizationId;
    if (context.primaryRole === "ADMIN" && adminOrgId && !batch.organizationIds.includes(adminOrgId)) return NextResponse.json({ error: "FORBIDDEN", message: "This batch is outside your organization scope." }, { status: 403 });
    if (data.deliverables.some((deliverable) => data.deliverables.filter((other) => other.fieldKey === deliverable.fieldKey).length > 1)) return NextResponse.json({ error: "DUPLICATE_DELIVERABLE" }, { status: 422 });
    if (data.rubricCriteria.length && data.rubricCriteria.reduce((sum, item) => sum + item.maxScore, 0) !== data.maxMarks) return NextResponse.json({ error: "RUBRIC_TOTAL_MISMATCH", message: "Rubric criterion points must add up to maximum marks." }, { status: 422 });
    const maxUploadMb = Math.max(1, Math.min(Number(resolveEffectivePolicy("assignment.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: batch.organizationIds[0], courseId, batchId, userId: context.userId }).value), 25));
    if (data.referenceFiles.some((file) => file.sizeBytes > maxUploadMb * 1024 * 1024)) return NextResponse.json({ error: "FILE_TOO_LARGE", message: `Reference files must be no larger than ${maxUploadMb} MB.` }, { status: 413 });
    const assignment: DemoAssignment = { id: crypto.randomUUID(), courseId, lectureId, batchId, title: data.title, assignmentType: "DELIVERABLES", instructionsMarkdown: data.instructionsMarkdown, maxMarks: data.maxMarks, dueAt: data.dueAt, isMandatory: data.isMandatory, referenceFiles: data.referenceFiles.map(({ fileName, sizeBytes, contentDataUrl }) => ({ name: fileName, sizeBytes, sizeLabel: `${(sizeBytes / 1024).toFixed(0)} KB`, contentDataUrl })), deliverables: data.deliverables.map((item) => ({ id: crypto.randomUUID(), ...item })), status: data.status, allowLateSubmissions: data.allowLateSubmissions, allowResubmission: data.allowResubmission, rubricCriteria: data.rubricCriteria.map((item) => ({ id: crypto.randomUUID(), ...item })) };
    store.assignments.unshift(assignment);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: context.assignedRoles[0]?.organizationId, action: "ASSIGNMENT_CREATED", resourceType: "assignment", resourceId: assignment.id, details: { title: assignment.title, batchId } });
    return NextResponse.json({ assignment }, { status: 201 });
  }

  if (data.action === "edit_draft" || data.action === "publish") {
    const assignment = store.assignments.find((item) => item.id === data.assignmentId);
    if (!assignment) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const batch = store.batches.find((item) => item.id === assignment.batchId);
    if (!batch) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    const adminOrgId = context.assignedRoles[0]?.organizationId;
    const decision = authorizeAction(context, "assignments.create", { organizationId: batch?.organizationIds[0], teacherBatchAssigned: context.primaryRole !== "TEACHER" || Boolean(batch?.teacherIds.includes(context.userId)) });
    if (!decision.allowed || (context.primaryRole === "ADMIN" && adminOrgId && !batch?.organizationIds.includes(adminOrgId))) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    if (assignment.status !== "DRAFT") return NextResponse.json({ error: "DRAFT_ONLY" }, { status: 409 });
    if (data.action === "edit_draft") {
      const { action: _action, assignmentId: _assignmentId, courseId, lectureId, batchId, ...content } = data;
      void _action; void _assignmentId;
      if (courseId !== assignment.courseId || lectureId !== assignment.lectureId || batchId !== assignment.batchId) return NextResponse.json({ error: "RELATIONSHIP_IMMUTABLE" }, { status: 422 });
      const maxUploadMb = Math.max(1, Math.min(Number(resolveEffectivePolicy("assignment.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: batch.organizationIds[0], courseId, batchId, userId: context.userId }).value), 25));
      if (content.referenceFiles.some((file) => file.sizeBytes > maxUploadMb * 1024 * 1024)) return NextResponse.json({ error: "FILE_TOO_LARGE", message: `Reference files must be no larger than ${maxUploadMb} MB.` }, { status: 413 });
      if (content.rubricCriteria.length && content.rubricCriteria.reduce((sum, item) => sum + item.maxScore, 0) !== content.maxMarks) return NextResponse.json({ error: "RUBRIC_TOTAL_MISMATCH", message: "Rubric criterion points must add up to maximum marks." }, { status: 422 });
      Object.assign(assignment, { ...content, referenceFiles: content.referenceFiles.map(({ fileName, sizeBytes, contentDataUrl }) => ({ name: fileName, sizeBytes, sizeLabel: `${(sizeBytes / 1024).toFixed(0)} KB`, contentDataUrl })), deliverables: content.deliverables.map((item) => ({ id: assignment.deliverables.find((old) => old.fieldKey === item.fieldKey)?.id ?? crypto.randomUUID(), ...item })) });
      assignment.rubricCriteria = content.rubricCriteria.map((item) => ({ id: assignment.rubricCriteria?.find((old) => old.criterion === item.criterion)?.id ?? crypto.randomUUID(), ...item }));
    } else assignment.status = "PUBLISHED";
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: batch?.organizationIds[0], action: data.action === "publish" ? "ASSIGNMENT_PUBLISHED" : "ASSIGNMENT_DRAFT_EDITED", resourceType: "assignment", resourceId: assignment.id, details: { title: assignment.title } });
    return NextResponse.json({ assignment });
  }

  if (data.action === "save_draft") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const assignment = store.assignments.find((item) => item.id === data.assignmentId && item.status !== "DRAFT");
    if (!assignment) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const enrolled = store.enrollments.some((item) => item.studentId === context.userId && item.batchId === assignment.batchId && item.status === "ACTIVE");
    if (!enrolled) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const progression = evaluateDemoLectureProgression(store, context.userId, assignment.courseId).find((item) => item.lecture.id === assignment.lectureId);
    if (!progression?.unlocked) return NextResponse.json({ error: "LECTURE_LOCKED", message: progression?.lockReasons.join(" ") ?? "This lecture is locked." }, { status: 423 });
    const maxUploadMb = Math.max(1, Math.min(Number(resolveEffectivePolicy("assignment.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: assignment.courseId, batchId: assignment.batchId, userId: context.userId }).value), 25));
    for (const file of data.files) {
      const deliverable = assignment.deliverables.find((item) => item.fieldKey === file.fieldKey);
      const extension = file.fileName.includes(".") ? `.${file.fileName.split(".").pop()!.toLowerCase()}` : "";
      if (!deliverable || !deliverable.allowedExtensions.map((item) => item.toLowerCase()).includes(extension)) return NextResponse.json({ error: "INVALID_DELIVERABLE_FILE", message: `${file.fileName} does not match a requested deliverable.` }, { status: 422 });
      if (file.sizeBytes > Math.min(deliverable.maxFileSizeMb, maxUploadMb) * 1024 * 1024) return NextResponse.json({ error: "FILE_TOO_LARGE", message: `Each file must be no larger than ${Math.min(deliverable.maxFileSizeMb, maxUploadMb)} MB.` }, { status: 413 });
    }
    const prior = store.submissions.find((item) => item.assignmentId === assignment.id && item.studentId === context.userId);
    if (prior && assignment.allowResubmission === false && prior.status !== "DRAFT") return NextResponse.json({ error: "RESUBMISSION_DISABLED" }, { status: 409 });
    const version = { versionNumber: (prior?.currentVersion ?? 0) + 1, submittedAt: now, isDraft: true, notes: data.notes, files: data.files };
    let submission: DemoSubmission;
    if (prior) { prior.versions.push(version); prior.currentVersion = version.versionNumber; prior.status = "DRAFT"; submission = prior; }
    else { submission = { id: crypto.randomUUID(), assignmentId: assignment.id, batchId: assignment.batchId, studentId: context.userId, organizationId: context.assignedRoles[0]?.organizationId ?? null, status: "DRAFT", currentVersion: 1, versions: [version], score: null, maxMarks: assignment.maxMarks, feedback: null, rubricBreakdown: [], gradedBy: null, gradedAt: null }; store.submissions.unshift(submission); }
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "ASSIGNMENT_DRAFT_SAVED", resourceType: "submission", resourceId: submission.id, details: { assignmentId: assignment.id, version: version.versionNumber } });
    return NextResponse.json({ submission });
  }

  if (data.action === "submit") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const assignment = store.assignments.find((item) => item.id === data.assignmentId);
    if (!assignment) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (assignment.status === "DRAFT") return NextResponse.json({ error: "NOT_PUBLISHED" }, { status: 409 });
    const enrolled = store.enrollments.some((item) => item.studentId === context.userId && item.batchId === assignment.batchId && item.status === "ACTIVE");
    if (!enrolled) return NextResponse.json({ error: "FORBIDDEN", message: "You are not enrolled in this assignment's batch." }, { status: 403 });
    const progression = evaluateDemoLectureProgression(store, context.userId, assignment.courseId).find((item) => item.lecture.id === assignment.lectureId);
    if (!progression?.unlocked) return NextResponse.json({ error: "LECTURE_LOCKED", message: progression?.lockReasons.join(" ") ?? "This lecture is locked." }, { status: 423 });
    const requiredFields = assignment.deliverables.filter((item) => item.isRequired).map((item) => item.fieldKey);
    const maxUploadMb = Math.max(1, Math.min(Number(resolveEffectivePolicy("assignment.max_upload_mb", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: assignment.courseId, batchId: assignment.batchId, userId: context.userId }).value), 25));
    const submittedFields = new Set(data.files.map((file) => file.fieldKey));
    if (requiredFields.some((field) => !submittedFields.has(field))) return NextResponse.json({ error: "MISSING_DELIVERABLE", message: "Submit every required deliverable." }, { status: 422 });
    for (const file of data.files) {
      const deliverable = assignment.deliverables.find((item) => item.fieldKey === file.fieldKey);
      const extension = file.fileName.includes(".") ? `.${file.fileName.split(".").pop()!.toLowerCase()}` : "";
      if (!deliverable || !deliverable.allowedExtensions.map((item) => item.toLowerCase()).includes(extension) || file.sizeBytes > Math.min(deliverable.maxFileSizeMb, maxUploadMb) * 1024 * 1024) {
        return NextResponse.json({ error: "INVALID_DELIVERABLE_FILE", message: `File ${file.fileName} does not meet the format or size requirements.` }, { status: 422 });
      }
    }
    const prior = store.submissions.find((item) => item.assignmentId === assignment.id && item.studentId === context.userId);
    if (prior && assignment.allowResubmission === false && prior.status !== "DRAFT") return NextResponse.json({ error: "RESUBMISSION_DISABLED" }, { status: 409 });
    if (Date.now() > new Date(assignment.dueAt).getTime() && !assignment.allowLateSubmissions) return NextResponse.json({ error: "DEADLINE_PASSED", message: "This assignment is past its deadline and late submissions are disabled." }, { status: 409 });
    const version = { versionNumber: (prior?.currentVersion ?? 0) + 1, submittedAt: now, isDraft: false, notes: data.notes, files: data.files };
    let submission: DemoSubmission;
    if (prior) {
      prior.versions.push(version); prior.currentVersion = version.versionNumber; prior.status = "SUBMITTED"; prior.feedback = null; prior.score = null; prior.rubricBreakdown = []; prior.gradedBy = null; prior.gradedAt = null; submission = prior;
    } else {
      submission = { id: crypto.randomUUID(), assignmentId: assignment.id, batchId: assignment.batchId, studentId: context.userId, organizationId: context.assignedRoles[0]?.organizationId ?? null, status: "SUBMITTED", currentVersion: 1, versions: [version], score: null, maxMarks: assignment.maxMarks, feedback: null, rubricBreakdown: [], gradedBy: null, gradedAt: null };
      store.submissions.unshift(submission);
    }
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "ASSIGNMENT_SUBMITTED", resourceType: "submission", resourceId: submission.id, details: { assignmentId: assignment.id, version: version.versionNumber } });
    return NextResponse.json({ submission }, { status: 201 });
  }

  if (data.action !== "grade" && data.action !== "request_revision") return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  const submission = store.submissions.find((item) => item.id === data.submissionId);
  if (!submission) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const assignment = store.assignments.find((item) => item.id === submission.assignmentId);
  const batch = store.batches.find((item) => item.id === submission.batchId);
  if (!assignment || !batch) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
  if (submission.status !== "SUBMITTED" && submission.status !== "REVISION_REQUESTED") return NextResponse.json({ error: "SUBMISSION_NOT_READY", message: "Only submitted work can be reviewed." }, { status: 409 });
  const decision = authorizeAction(context, "assignments.grade", { organizationId: submission.organizationId, teacherBatchAssigned: context.primaryRole !== "TEACHER" || batch.teacherIds.includes(context.userId) });
  if (!decision.allowed) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
  if (context.primaryRole === "ADMIN" && !batch.organizationIds.includes(context.assignedRoles[0]?.organizationId ?? "")) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (data.action === "grade") {
    const rubricTotal = data.rubric.reduce((sum, criterion) => sum + criterion.score, 0);
    if (data.score > assignment.maxMarks || data.rubric.some((criterion) => criterion.score > criterion.maxScore) || rubricTotal > data.score) return NextResponse.json({ error: "INVALID_GRADE" }, { status: 422 });
    if (assignment.rubricCriteria?.length && (data.rubric.length !== assignment.rubricCriteria.length || data.rubric.some((criterion) => !assignment.rubricCriteria?.some((configured) => configured.criterion === criterion.criterion && configured.maxScore === criterion.maxScore)) || rubricTotal !== data.score)) return NextResponse.json({ error: "RUBRIC_MISMATCH", message: "Grade every configured rubric criterion and make the score equal their total." }, { status: 422 });
    submission.status = "GRADED"; submission.score = data.score; submission.feedback = data.feedback; submission.rubricBreakdown = data.rubric; submission.gradedBy = context.userId; submission.gradedAt = now;
  } else {
    submission.status = "REVISION_REQUESTED"; submission.feedback = data.feedback;
  }
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: submission.organizationId, action: data.action === "grade" ? "SUBMISSION_GRADED" : "SUBMISSION_REVISION_REQUESTED", resourceType: "submission", resourceId: submission.id, details: { assignmentId: assignment.id } });
  return NextResponse.json({ submission });
}
