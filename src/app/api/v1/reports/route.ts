import { academicRequest } from "@/lib/supabase/academic";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { reportCsv, reportXlsx } from "@/lib/reports/spreadsheet";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";

const reportTypes = ["students", "attendance", "assignments", "quiz-attempts", "progress", "certificates"] as const;
const formats = ["CSV", "XLSX", "PDF", "ZIP"] as const;
const exportSchema = z.object({ reportType: z.enum(reportTypes), format: z.enum(formats), courseId: z.string().optional(), batchId: z.string().optional(), studentId: z.string().optional(), dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).refine((input) => !input.dateFrom || !input.dateTo || input.dateFrom <= input.dateTo, { message: "dateFrom must be before dateTo" });
type Row = Record<string, string | number | boolean | null>;

async function asPdf(title: string, rows: Row[]) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const keys = Object.keys(rows[0] ?? { message: "No records match these filters." });
  const lines = ["ACCOUNTIO · DEMONSTRATION REPORT", title, `Generated ${new Date().toISOString()}`, `${rows.length} rows`, "", keys.join("  |  "), ...rows.map((row) => keys.map((key) => String(row[key] ?? "").replaceAll(/\s+/g, " ").slice(0, 44)).join("  |  "))];
  for (let offset = 0; offset < lines.length; offset += 42) {
    const page = document.addPage([842, 595]);
    page.drawText("Accountio", { x: 36, y: 552, size: 15, font: bold, color: rgb(0.91, 0.31, 0.01) });
    lines.slice(offset, offset + 42).forEach((line, index) => page.drawText(line.slice(0, 130), { x: 36, y: 525 - index * 12, size: index < 4 && offset === 0 ? 9 : 7, font: index < 2 && offset === 0 ? bold : font, color: rgb(0.12, 0.16, 0.22), maxWidth: 770 }));
  }
  return document.save();
}

function getRows(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, input: z.infer<typeof exportSchema>): Row[] {
  const store = getDemoStore();
  const profile = store.users.find((user) => user.id === context.userId);
  const isSuper = context.primaryRole === "SUPER_ADMIN";
  const isAdmin = context.primaryRole === "ADMIN";
  const teacherBatchIds = store.batches.filter((batch) => batch.teacherIds.includes(context.userId)).map((batch) => batch.id);
  const orgBatchIds = store.batches.filter((batch) => profile?.organizationId && batch.organizationIds.includes(profile.organizationId)).map((batch) => batch.id);
  const batchInScope = (batchId: string) => {
    if (isSuper) return true;
    if (isAdmin) return profile?.organizationId ? batchInOrganization(batchId, profile.organizationId) : true;
    if (context.primaryRole === "ORGANIZATION_COORDINATOR") return orgBatchIds.includes(batchId);
    if (context.primaryRole === "TEACHER") return teacherBatchIds.includes(batchId);
    return context.primaryRole === "STUDENT" && store.enrollments.some((enrollment) => enrollment.studentId === context.userId && enrollment.batchId === batchId && enrollment.status === "ACTIVE");
  };
  const batchInOrganization = (batchId: string, organizationId: string) => Boolean(store.batches.find((batch) => batch.id === batchId)?.organizationIds.includes(organizationId));
  const studentInScope = (studentId: string) => {
    if (studentId === context.userId || isSuper) return true;
    if (isAdmin) return !profile?.organizationId || store.users.find((user) => user.id === studentId)?.organizationId === profile.organizationId;
    if (context.primaryRole === "ORGANIZATION_COORDINATOR") return store.users.find((user) => user.id === studentId)?.organizationId === profile?.organizationId;
    return context.primaryRole === "TEACHER" && store.enrollments.some((enrollment) => enrollment.studentId === studentId && teacherBatchIds.includes(enrollment.batchId) && enrollment.status === "ACTIVE");
  };
  const dateInRange = (value?: string | null) => value ? (!input.dateFrom || value >= input.dateFrom) && (!input.dateTo || value <= `${input.dateTo}T23:59:59.999Z`) : !input.dateFrom && !input.dateTo;

  if (input.reportType === "students") return store.users.filter((user) => user.primaryRole === "STUDENT" && studentInScope(user.id) && (!input.studentId || user.id === input.studentId) && store.enrollments.some((enrollment) => enrollment.studentId === user.id && enrollment.status === "ACTIVE" && batchInScope(enrollment.batchId) && (!input.courseId || enrollment.courseId === input.courseId) && (!input.batchId || enrollment.batchId === input.batchId))).map((user) => ({ student: user.fullName, email: user.email, organization: store.organizations.find((org) => org.id === user.organizationId)?.name ?? "Independent", status: user.accountStatus, activeEnrollments: store.enrollments.filter((enrollment) => enrollment.studentId === user.id && enrollment.status === "ACTIVE" && batchInScope(enrollment.batchId) && (!input.courseId || enrollment.courseId === input.courseId) && (!input.batchId || enrollment.batchId === input.batchId)).length }));
  if (input.reportType === "attendance") return store.attendanceRecords.filter((record) => studentInScope(record.studentId) && (!input.studentId || record.studentId === input.studentId) && dateInRange(record.checkedInAt)).flatMap((record) => {
    const session = store.attendanceSessions.find((item) => item.id === record.sessionId);
    if (!session || !batchInScope(session.batchId) || (input.batchId && session.batchId !== input.batchId) || (input.courseId && session.courseId !== input.courseId)) return [];
    return [{ student: store.users.find((user) => user.id === record.studentId)?.fullName ?? "Student", organization: store.organizations.find((org) => org.id === record.organizationId)?.name ?? "Independent", course: store.courses.find((course) => course.id === session.courseId)?.title ?? "Course", batch: store.batches.find((batch) => batch.id === session.batchId)?.name ?? "Batch", lecture: store.lectures.find((lecture) => lecture.id === session.lectureId)?.title ?? "Lecture", status: record.status, method: record.checkInMethod, checkedInAt: record.checkedInAt }];
  });
  if (input.reportType === "assignments") return store.assignments.filter((assignment) => batchInScope(assignment.batchId) && (!input.courseId || assignment.courseId === input.courseId) && (!input.batchId || assignment.batchId === input.batchId) && assignment.status !== "DRAFT").flatMap((assignment) => {
    const learners = store.enrollments.filter((enrollment) => enrollment.batchId === assignment.batchId && enrollment.status === "ACTIVE" && studentInScope(enrollment.studentId) && (!input.studentId || input.studentId === enrollment.studentId));
    return learners.map((enrollment) => { const submission = store.submissions.find((item) => item.assignmentId === assignment.id && item.studentId === enrollment.studentId); const submittedAt = submission?.versions.find((version) => version.versionNumber === submission.currentVersion)?.submittedAt; if ((input.dateFrom || input.dateTo) && !dateInRange(submittedAt)) return null; return { student: store.users.find((user) => user.id === enrollment.studentId)?.fullName ?? "Student", assignment: assignment.title, course: store.courses.find((course) => course.id === assignment.courseId)?.title ?? "Course", batch: store.batches.find((batch) => batch.id === assignment.batchId)?.name ?? "Batch", status: submission?.status ?? "NOT_SUBMITTED", score: submission?.score ?? null, maxMarks: assignment.maxMarks, submittedAt: submittedAt ?? null, feedback: submission?.feedback ?? null }; }).filter((row): row is NonNullable<typeof row> => row !== null);
  });
  if (input.reportType === "quiz-attempts") return store.quizAttempts.filter((attempt) => studentInScope(attempt.studentId) && (!input.studentId || attempt.studentId === input.studentId) && dateInRange(attempt.submittedAt)).flatMap((attempt) => {
    const quiz = store.quizzes.find((item) => item.id === attempt.quizId); if (!quiz || (input.courseId && quiz.courseId !== input.courseId)) return [];
    const lecture = store.lectures.find((item) => item.id === quiz.lectureId);
    const batchId = store.enrollments.find((item) => item.studentId === attempt.studentId && item.courseId === quiz.courseId && item.status === "ACTIVE")?.batchId;
    if (!batchId || !batchInScope(batchId) || (input.batchId && input.batchId !== batchId)) return [];
    return [{ student: store.users.find((user) => user.id === attempt.studentId)?.fullName ?? "Student", quiz: quiz.title, lecture: lecture?.title ?? "Lecture", attempt: attempt.attemptNumber, status: attempt.status, score: attempt.scorePercentage, passed: attempt.passed, submittedAt: attempt.submittedAt }];
  });
  if (input.reportType === "progress") return store.enrollments.filter((enrollment) => enrollment.status === "ACTIVE" && studentInScope(enrollment.studentId) && batchInScope(enrollment.batchId) && (!input.studentId || input.studentId === enrollment.studentId) && (!input.courseId || input.courseId === enrollment.courseId) && (!input.batchId || input.batchId === enrollment.batchId)).flatMap((enrollment) => {
    const path = evaluateDemoLectureProgression(store, enrollment.studentId, enrollment.courseId);
    return [{ student: store.users.find((user) => user.id === enrollment.studentId)?.fullName ?? "Student", organization: store.organizations.find((org) => org.id === enrollment.organizationId)?.name ?? "Independent", course: store.courses.find((course) => course.id === enrollment.courseId)?.title ?? "Course", batch: store.batches.find((batch) => batch.id === enrollment.batchId)?.name ?? "Batch", completedLectures: path.filter((item) => item.isCompleted).length, totalLectures: path.length, progressPercentage: path.length ? Math.round(path.filter((item) => item.isCompleted).length / path.length * 100) : 0, nextUnlocked: path.find((item) => item.unlocked && !item.isCompleted)?.lecture.title ?? "Complete" }];
  });
  return store.certificates.filter((certificate) => studentInScope(certificate.studentId) && (!input.studentId || input.studentId === certificate.studentId) && dateInRange(certificate.issuedAt) && (!input.courseId || certificate.courseId === input.courseId) && (!input.batchId || certificate.batchId === input.batchId) && batchInScope(certificate.batchId)).map((certificate) => ({ student: store.users.find((user) => user.id === certificate.studentId)?.fullName ?? "Student", certificate: certificate.verificationCode, status: certificate.status, issuedAt: certificate.issuedAt, course: store.courses.find((course) => course.id === certificate.courseId)?.title ?? "Course" }));
}

async function getContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.mode !== "demo_mock") return { context, response: null };
  const profile = getDemoStore().users.find((user) => user.id === context.userId);
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  const allowed = context.primaryRole === "STUDENT" || authorizeAction(context, "reports.export", { organizationId: profile?.organizationId ?? null }).allowed;
  if (!allowed) return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  return { context, response: null };
}

export async function GET(request: Request) {
  const { context, response } = await getContext(); if (!context) return response!;
  const params = new URL(request.url).searchParams;
  const parsed = exportSchema.safeParse({ reportType: params.get("reportType") ?? "progress", format: params.get("format") ?? "CSV", courseId: params.get("courseId") ?? undefined, batchId: params.get("batchId") ?? undefined, studentId: params.get("studentId") ?? undefined, dateFrom: params.get("dateFrom") ?? undefined, dateTo: params.get("dateTo") ?? undefined });
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  if (context.mode !== "demo_mock") return academicRequest(context, "academic_reports", { ...parsed.data, action: "preview" });
  const rows = getRows(context, parsed.data);
  const store = getDemoStore();
  const exportHistory = store.exportJobs.filter((job) => job.requestedBy === context.userId).slice(0, 10);
  const profile = store.users.find((user) => user.id === context.userId);
  const allowedBatches = store.batches.filter((batch) => context.primaryRole === "SUPER_ADMIN" || (context.primaryRole === "ADMIN" && (!profile?.organizationId || batch.organizationIds.includes(profile.organizationId))) || ((context.primaryRole === "ORGANIZATION_COORDINATOR" || context.primaryRole === "ADMIN") && Boolean(profile?.organizationId && batch.organizationIds.includes(profile.organizationId))) || (context.primaryRole === "TEACHER" && batch.teacherIds.includes(context.userId)) || (context.primaryRole === "STUDENT" && store.enrollments.some((enrollment) => enrollment.studentId === context.userId && enrollment.batchId === batch.id && enrollment.status === "ACTIVE")));
  const allowedBatchIds = new Set(allowedBatches.map((batch) => batch.id));
  const allowedStudents = context.primaryRole === "STUDENT" ? store.users.filter((user) => user.id === context.userId) : store.users.filter((user) => user.primaryRole === "STUDENT" && store.enrollments.some((enrollment) => enrollment.studentId === user.id && allowedBatchIds.has(enrollment.batchId) && enrollment.status === "ACTIVE"));
  const allowedCourseIds = new Set(allowedBatches.map((batch) => batch.courseId));
  const options = { courses: store.courses.filter((course) => allowedCourseIds.has(course.id)).map(({ id, title }) => ({ id, title })), batches: allowedBatches.map(({ id, name }) => ({ id, name })), students: allowedStudents.map(({ id, fullName }) => ({ id, fullName })) };
  return NextResponse.json({ mode: "demo_mock", simulated: true, reportType: parsed.data.reportType, total: rows.length, rows: rows.slice(0, 100), exportHistory, options });
}

export async function POST(request: Request) {
  const parsed = exportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { context, response } = await getContext(); if (!context) return response!;
  if (context.mode !== "demo_mock") {
    const { format, reportType } = parsed.data;
    if (format !== "CSV" && format !== "XLSX") return NextResponse.json({ error: "UNSUPPORTED_FORMAT" }, { status: 422 });
    const result = await academicRequest(context, "academic_reports", { ...parsed.data, action: "export" });
    if (!result.ok) return result;
    const { rows }: { rows: Row[] } = await result.json();
    const data = format === "CSV" ? Buffer.from(reportCsv(rows), "utf8") : await reportXlsx(rows);
    return new NextResponse(new Uint8Array(data).buffer, { headers: {
      "Content-Type": format === "CSV" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Accountio_${reportType}.${format.toLowerCase()}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Accountio-Record-Count": String(rows.length),
    } });
  }
  const rows = getRows(context, parsed.data);
  const title = `${parsed.data.reportType.replaceAll("-", " ")} · DEMO`;
  const base = `Accountio_${parsed.data.reportType}_${new Date().toISOString().slice(0, 10)}`;
  const xlsxBytes = parsed.data.format === "XLSX" || parsed.data.format === "ZIP" ? await reportXlsx(rows) : null;
  const csvText = reportCsv(rows);
  const pdfBytes = await asPdf(title, rows);
  let bytes: Uint8Array | Buffer;
  let contentType: string;
  let filename: string;
  if (parsed.data.format === "CSV") { bytes = Buffer.from(csvText, "utf8"); contentType = "text/csv; charset=utf-8"; filename = `${base}.csv`; }
  else if (parsed.data.format === "XLSX") { bytes = xlsxBytes!; contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"; filename = `${base}.xlsx`; }
  else if (parsed.data.format === "PDF") { bytes = pdfBytes; contentType = "application/pdf"; filename = `${base}.pdf`; }
  else { const zip = new JSZip(); zip.file("Records.csv", csvText); zip.file("Records.xlsx", xlsxBytes!); zip.file("Report.pdf", pdfBytes); zip.file("Export_Manifest.json", JSON.stringify({ generatedAt: new Date().toISOString(), demonstration: true, reportType: parsed.data.reportType, recordCount: rows.length, filters: { courseId: parsed.data.courseId ?? null, batchId: parsed.data.batchId ?? null, studentId: parsed.data.studentId ?? null, dateFrom: parsed.data.dateFrom ?? null, dateTo: parsed.data.dateTo ?? null } }, null, 2)); bytes = await zip.generateAsync({ type: "nodebuffer" }); contentType = "application/zip"; filename = `${base}.zip`; }
  const store = getDemoStore();
  store.exportJobs.unshift({ id: crypto.randomUUID(), requestedBy: context.userId, requestedRole: context.primaryRole, organizationId: store.users.find((user) => user.id === context.userId)?.organizationId ?? null, exportType: parsed.data.reportType, format: parsed.data.format, status: "COMPLETED", fileName: filename, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60 * 60_000).toISOString() });
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "DEMO_REPORT_EXPORTED", resourceType: "exports", details: { reportType: parsed.data.reportType, format: parsed.data.format, recordCount: rows.length } });
  return new NextResponse(new Uint8Array(bytes).buffer, { status: 200, headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store", "X-Accountio-Record-Count": String(rows.length), "X-Accountio-Simulated": "true" } });
}
