import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { getSupabaseCertificates, postSupabaseCertificateAction } from "@/lib/certificates/supabase";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { evaluateCertificateEligibility } from "@/lib/certificates/eligibility";
import { checkIntegrationReadiness } from "@/lib/env";
import type { DemoCertificate, DemoCertificateCorrection } from "@/lib/demo/types";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request_document"), courseId: z.string().uuid(), batchId: z.string().uuid(), requestScope: z.enum(["CERTIFICATE", "INTERNSHIP_LETTER", "BOTH"]), notes: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("review_request"), requestId: z.string().uuid(), decision: z.enum(["APPROVED", "REJECTED"]), directRelease: z.boolean().optional(), registrationNumber: z.string().trim().max(80).optional(), notes: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("recommend"), studentId: z.string().uuid(), courseId: z.string().uuid(), batchId: z.string().uuid(), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal("request_correction"), certificateId: z.string().min(1), requestedChanges: z.object({ studentNameSnapshot: z.string().trim().min(2).max(120).optional(), organizationNameSnapshot: z.string().trim().min(2).max(180).nullable().optional(), courseTitleSnapshot: z.string().trim().min(2).max(180).optional() }).strict().refine((changes) => Object.values(changes).some((value) => value !== undefined)), reason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal("review_correction"), correctionId: z.string().min(1), decision: z.enum(["APPROVED", "REJECTED"]), reviewReason: z.string().trim().min(8).max(500) }),
  z.object({ action: z.literal("reissue"), correctionId: z.string().min(1) }),
  z.object({ action: z.literal("prepare"), certificateId: z.string().min(1) }),
  z.object({ action: z.literal("issue"), certificateId: z.string().min(1) }),
  z.object({ action: z.literal("allocate"), certificateId: z.string().min(1), distributionMode: z.enum(["SOFT_COPY", "HARD_COPY", "BOTH"]) }),
  z.object({ action: z.literal("distribute"), certificateId: z.string().min(1) }),
  z.object({ action: z.literal("revoke"), certificateId: z.string().min(1), reason: z.string().trim().min(8).max(500) }),
]);

function visibleCertificate(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, certificate: ReturnType<typeof getDemoStore>["certificates"][number]) {
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === context.userId);
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "ADMIN") return !user?.organizationId || certificate.organizationId === user.organizationId;
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") return Boolean(user?.organizationId && certificate.organizationId === user.organizationId);
  if (context.primaryRole === "STUDENT") return certificate.studentId === context.userId;
  return context.primaryRole === "TEACHER" && store.batches.some((batch) => batch.id === certificate.batchId && batch.teacherIds.includes(context.userId));
}

async function certificatePdf(certificate: ReturnType<typeof getDemoStore>["certificates"][number]) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([842, 595]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  page.drawRectangle({ x: 30, y: 30, width: 782, height: 535, borderWidth: 3, borderColor: rgb(0.91, 0.31, 0.01) });
  page.drawText("ACCOUNTIO AI ACADEMY", { x: 210, y: 490, size: 18, font: bold, color: rgb(0.91, 0.31, 0.01) });
  page.drawText("CERTIFICATE OF COMPLETION", { x: 180, y: 425, size: 28, font: bold, color: rgb(0.08, 0.12, 0.19) });
  page.drawText("This confirms that", { x: 350, y: 370, size: 13, font });
  page.drawText(certificate.studentNameSnapshot, { x: 120, y: 320, size: 26, font: bold, color: rgb(0.08, 0.12, 0.19) });
  page.drawText(`has completed ${certificate.courseTitleSnapshot}`, { x: 120, y: 275, size: 16, font });
  page.drawText(`${certificate.durationLabel} · ${certificate.trainingHours} training hours`, { x: 120, y: 240, size: 13, font });
  page.drawText(`Completion date: ${certificate.completionDate}`, { x: 120, y: 205, size: 13, font });
  page.drawText(`Verification code: ${certificate.verificationCode}`, { x: 120, y: 115, size: 12, font: bold });
  page.drawText("DEMO CERTIFICATE · NOT AN OFFICIAL CREDENTIAL", { x: 120, y: 80, size: 10, font: bold, color: rgb(0.7, 0.2, 0.05) });
  return pdf.save();
}

async function getContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  const allowed = context.primaryRole === "STUDENT" || ["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER"].includes(context.primaryRole);
  if (!allowed) return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  if (context.mode === "supabase" && !checkIntegrationReadiness().supabaseAdminConfigured) {
    return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  }
  return { context, response: null };
}

export async function GET(request: Request) {
  const { context, response } = await getContext(); if (!context) return response!;
  if (context.mode === "supabase") return getSupabaseCertificates(context, request);
  const store = getDemoStore();
  const certificates = store.certificates.filter((item) => visibleCertificate(context, item));
  const downloadId = new URL(request.url).searchParams.get("download");
  if (downloadId) {
    const certificate = certificates.find((item) => item.id === downloadId);
    if (!certificate) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    if (certificate.status !== "DISTRIBUTED" || certificate.revokedAt) return NextResponse.json({ error: "CERTIFICATE_UNAVAILABLE", message: "Only active distributed certificates can be downloaded." }, { status: 409 });
    const bytes = await certificatePdf(certificate);
    return new NextResponse(new Uint8Array(bytes).buffer, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${certificate.verificationCode}.pdf"`, "Cache-Control": "no-store", "X-Accountio-Simulated": "true" } });
  }
  const user = store.users.find((item) => item.id === context.userId);
  const visibleEnrollments = store.enrollments.filter((enrollment) => {
    if (enrollment.status !== "ACTIVE" && enrollment.status !== "COMPLETED") return false;
    if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN" && !user?.organizationId) return true;
    if (context.primaryRole === "ADMIN" || context.primaryRole === "ORGANIZATION_COORDINATOR") return Boolean(user?.organizationId && enrollment.organizationId === user.organizationId);
    if (context.primaryRole === "TEACHER") return store.batches.find((batch) => batch.id === enrollment.batchId)?.teacherIds.includes(context.userId) ?? false;
    return context.primaryRole === "STUDENT" && enrollment.studentId === context.userId;
  });
  const eligibilities = visibleEnrollments.map((enrollment) => evaluateCertificateEligibility(store, enrollment));
  const canPrepare = ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) && authorizeAction(context, "certificates.prepare", { organizationId: user?.organizationId }).allowed;
  const canRecommend = context.primaryRole === "TEACHER" && authorizeAction(context, "certificates.recommend", { organizationId: user?.organizationId }).allowed;
  const canDistribute = context.primaryRole === "ORGANIZATION_COORDINATOR" && authorizeAction(context, "certificates.distribute", { organizationId: user?.organizationId }).allowed;
  const canIssue = context.primaryRole === "SUPER_ADMIN" && authorizeAction(context, "certificates.issue").allowed;
  const canAllocate = context.primaryRole === "SUPER_ADMIN" && authorizeAction(context, "certificates.allocate").allowed;
  const canRevoke = context.primaryRole === "SUPER_ADMIN" && authorizeAction(context, "certificates.revoke").allowed;
  const canRequestCorrection = context.primaryRole === "STUDENT";
  const canReviewCorrections = ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) && authorizeAction(context, "certificates.prepare", { organizationId: user?.organizationId }).allowed;
  const certificateCorrections = store.certificateCorrections
    .filter((correction) => certificates.some((certificate) => certificate.id === correction.certificateId))
    .map((correction) => {
      const certificate = store.certificates.find((item) => item.id === correction.certificateId);
      const replacement = store.certificates.find((item) => item.reissuedFromId === correction.certificateId);
      return { ...correction, certificateCode: certificate?.verificationCode ?? "", certificateName: certificate?.studentNameSnapshot ?? "", courseTitle: certificate?.courseTitleSnapshot ?? "", reissuedCertificateId: replacement?.id ?? null };
    });
  return NextResponse.json({ mode: "demo_mock", simulated: true, certificates, eligibilities, certificateCorrections, canRecommend, canPrepare, canIssue, canAllocate, canDistribute, canRevoke, canRequestCorrection, canReviewCorrections, canReissue: canIssue });
}

export async function POST(request: Request) {
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { context, response } = await getContext(); if (!context) return response!;
  if (context.mode === "supabase") return postSupabaseCertificateAction(context, parsed.data as Record<string, unknown>);
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === context.userId);
  const input = parsed.data;
  if (input.action === "recommend") {
    if (context.primaryRole !== "TEACHER" || !authorizeAction(context, "certificates.recommend", { organizationId: user?.organizationId, teacherBatchAssigned: true }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const batch = store.batches.find((item) => item.id === input.batchId && item.courseId === input.courseId && item.teacherIds.includes(context.userId));
    const enrollment = store.enrollments.find((item) => item.studentId === input.studentId && item.batchId === input.batchId && item.courseId === input.courseId && (item.status === "ACTIVE" || item.status === "COMPLETED"));
    if (!batch || !enrollment) return NextResponse.json({ error: "ENROLLMENT_NOT_FOUND" }, { status: 404 });
    if (store.certificates.some((item) => item.studentId === input.studentId && item.courseId === input.courseId && item.batchId === input.batchId && item.status !== "REVOKED")) return NextResponse.json({ error: "CERTIFICATE_EXISTS", message: "A certificate workflow already exists for this enrollment." }, { status: 409 });
    const eligibility = evaluateCertificateEligibility(store, enrollment);
    if (!eligibility.eligible) return NextResponse.json({ error: "NOT_ELIGIBLE", unresolvedRequirements: eligibility.unresolvedRequirements }, { status: 422 });
    const student = store.users.find((item) => item.id === enrollment.studentId);
    const organization = store.organizations.find((item) => item.id === enrollment.organizationId);
    const course = store.courses.find((item) => item.id === enrollment.courseId);
    const certificate: DemoCertificate = { id: crypto.randomUUID(), verificationCode: `ACC-CERT-${crypto.randomBytes(5).toString("hex").toUpperCase()}`, studentId: enrollment.studentId, organizationId: enrollment.organizationId, batchId: enrollment.batchId, studentNameSnapshot: student?.fullName ?? "Student", organizationNameSnapshot: organization?.name ?? null, courseId: enrollment.courseId, courseTitleSnapshot: course?.title ?? "Course", durationLabel: `${course?.durationWeeks ?? 0} weeks`, trainingHours: course?.trainingHours ?? 0, completionDate: new Date().toISOString().slice(0, 10), status: "RECOMMENDED", distributionMode: null, issuedAt: null, releasedToStudentAt: null, revokedAt: null, revocationReason: null, recommendationReason: input.reason, eligibilitySnapshot: { calculatedAt: eligibility.calculatedAt, policyVersionIds: eligibility.policyVersionIds, requirements: eligibility.requirements.map(({ key, label, current, required, passed, applicable }) => ({ key, label, current, required, passed, applicable })), exceptionReason: eligibility.exceptionReason } };
    store.certificates.unshift(certificate);
    store.users.filter((item) => item.primaryRole === "ADMIN" || item.primaryRole === "SUPER_ADMIN").forEach((recipient) => store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: recipient.id, category: "CERTIFICATE", title: "Certificate recommendation awaiting review", body: `${certificate.studentNameSnapshot} was recommended for ${certificate.courseTitleSnapshot}.`, isRead: false, createdAt: new Date().toISOString() }));
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: user?.organizationId, action: "CERTIFICATE_RECOMMENDED", resourceType: "certificates", resourceId: certificate.id, details: { courseId: certificate.courseId, batchId: certificate.batchId, reason: input.reason, eligibilitySnapshot: certificate.eligibilitySnapshot, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, certificate, eligibility }, { status: 201 });
  }
  if (input.action === "request_correction") {
    const certificate = store.certificates.find((item) => item.id === input.certificateId);
    if (!certificate) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    if (context.primaryRole !== "STUDENT" || certificate.studentId !== context.userId || !visibleCertificate(context, certificate)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (certificate.status !== "DISTRIBUTED" || certificate.revokedAt) return NextResponse.json({ error: "CERTIFICATE_UNAVAILABLE", message: "Only active, distributed certificates can be corrected." }, { status: 409 });
    if (store.certificateCorrections.some((item) => item.certificateId === certificate.id && ["PENDING", "APPROVED"].includes(item.status))) return NextResponse.json({ error: "CORRECTION_ALREADY_PENDING" }, { status: 409 });
    const requestedChanges = Object.fromEntries(Object.entries(input.requestedChanges).filter(([key, value]) => value !== undefined && value !== certificate[key as keyof typeof certificate])) as DemoCertificateCorrection["requestedChanges"];
    if (!Object.keys(requestedChanges).length) return NextResponse.json({ error: "NO_CORRECTION_NEEDED" }, { status: 422 });
    const correction: DemoCertificateCorrection = { id: crypto.randomUUID(), certificateId: certificate.id, requestedBy: context.userId, requestedChanges, reason: input.reason, status: "PENDING", reviewedBy: null, reviewedAt: null, createdAt: new Date().toISOString() };
    store.certificateCorrections.unshift(correction);
    store.users.filter((recipient) => recipient.primaryRole === "SUPER_ADMIN" || recipient.primaryRole === "ADMIN" && (!recipient.organizationId || recipient.organizationId === certificate.organizationId)).forEach((recipient) => store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: recipient.id, category: "CERTIFICATE", title: "Certificate correction awaiting review", body: `${certificate.verificationCode} has a correction request awaiting review.`, actionUrl: "/dashboard/admin/certificates", isRead: false, readAt: null, createdAt: new Date().toISOString() }));
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: certificate.organizationId, action: "CERTIFICATE_CORRECTION_REQUESTED", resourceType: "certificate_corrections", resourceId: correction.id, details: { certificateId: certificate.id, changedFields: Object.keys(requestedChanges), reason: input.reason, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, correction }, { status: 201 });
  }
  if (input.action === "review_correction") {
    const correction = store.certificateCorrections.find((item) => item.id === input.correctionId);
    if (!correction) return NextResponse.json({ error: "CORRECTION_NOT_FOUND" }, { status: 404 });
    const certificate = store.certificates.find((item) => item.id === correction.certificateId);
    if (!certificate) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    if (!visibleCertificate(context, certificate) || !["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "certificates.prepare", { organizationId: user?.organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (correction.status !== "PENDING") return NextResponse.json({ error: "INVALID_CORRECTION_TRANSITION", status: correction.status }, { status: 409 });
    correction.status = input.decision;
    correction.reviewedBy = context.userId;
    correction.reviewedAt = new Date().toISOString();
    const approved = input.decision === "APPROVED";
    store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: correction.requestedBy, category: "CERTIFICATE", title: approved ? "Certificate correction approved" : "Certificate correction declined", body: `${certificate.verificationCode}: ${input.reviewReason}`, actionUrl: "/dashboard/student/certificates", isRead: false, readAt: null, createdAt: new Date().toISOString() });
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: user?.organizationId, action: `CERTIFICATE_CORRECTION_${input.decision}`, resourceType: "certificate_corrections", resourceId: correction.id, details: { certificateId: certificate.id, changedFields: Object.keys(correction.requestedChanges), reason: input.reviewReason, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, correction });
  }
  if (input.action === "reissue") {
    const correction = store.certificateCorrections.find((item) => item.id === input.correctionId);
    if (!correction) return NextResponse.json({ error: "CORRECTION_NOT_FOUND" }, { status: 404 });
    const certificate = store.certificates.find((item) => item.id === correction.certificateId);
    if (!certificate) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    if (context.primaryRole !== "SUPER_ADMIN" || !authorizeAction(context, "certificates.issue").allowed || !visibleCertificate(context, certificate)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (correction.status !== "APPROVED" || certificate.status !== "DISTRIBUTED" || certificate.revokedAt) return NextResponse.json({ error: "INVALID_CORRECTION_TRANSITION", status: correction.status }, { status: 409 });
    if (store.certificates.some((item) => item.reissuedFromId === certificate.id)) return NextResponse.json({ error: "CERTIFICATE_ALREADY_REISSUED" }, { status: 409 });
    const replacement: DemoCertificate = { ...certificate, ...correction.requestedChanges, id: crypto.randomUUID(), verificationCode: `ACC-CERT-${crypto.randomBytes(5).toString("hex").toUpperCase()}`, status: "PREPARED", distributionMode: null, issuedAt: null, releasedToStudentAt: null, revokedAt: null, revocationReason: null, reissuedFromId: certificate.id, recommendationReason: `Correction approved: ${correction.reason}` };
    store.certificates.unshift(replacement);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: certificate.organizationId, action: "CERTIFICATE_REISSUE_PREPARED", resourceType: "certificates", resourceId: replacement.id, details: { reissuedFromId: certificate.id, correctionId: correction.id, changedFields: Object.keys(correction.requestedChanges), simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, certificate: replacement, correction });
  }
  if (input.action === "request_document" || input.action === "review_request") {
    return NextResponse.json({ error: "DEMO_WORKFLOW_ONLY" }, { status: 501 });
  }
  const certificate = store.certificates.find((item) => item.id === input.certificateId);
  if (!certificate) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
  if (!visibleCertificate(context, certificate)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (input.action === "prepare") {
    if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "certificates.prepare", { organizationId: user?.organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (certificate.status !== "RECOMMENDED" && certificate.status !== "ELIGIBLE") return NextResponse.json({ error: "INVALID_CERTIFICATE_TRANSITION", status: certificate.status }, { status: 409 });
    const enrollment = store.enrollments.find((item) => item.studentId === certificate.studentId && item.courseId === certificate.courseId && item.batchId === certificate.batchId);
    if (!enrollment) return NextResponse.json({ error: "ENROLLMENT_NOT_FOUND" }, { status: 404 });
    const eligibility = evaluateCertificateEligibility(store, enrollment);
    if (!eligibility.eligible) return NextResponse.json({ error: "NOT_ELIGIBLE", unresolvedRequirements: eligibility.unresolvedRequirements }, { status: 422 });
    certificate.eligibilitySnapshot = { calculatedAt: eligibility.calculatedAt, policyVersionIds: eligibility.policyVersionIds, requirements: eligibility.requirements.map(({ key, label, current, required, passed, applicable }) => ({ key, label, current, required, passed, applicable })), exceptionReason: eligibility.exceptionReason };
    certificate.status = "PREPARED";
  } else if (input.action === "issue") {
    if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "certificates.issue").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (certificate.status !== "PREPARED") return NextResponse.json({ error: "INVALID_CERTIFICATE_TRANSITION", status: certificate.status }, { status: 409 });
    const original = certificate.reissuedFromId ? store.certificates.find((item) => item.id === certificate.reissuedFromId) : null;
    if (certificate.reissuedFromId && (!original || original.status !== "DISTRIBUTED" || original.revokedAt)) return NextResponse.json({ error: "ORIGINAL_CERTIFICATE_UNAVAILABLE" }, { status: 409 });
    const issuedAt = new Date().toISOString();
    certificate.status = "ISSUED"; certificate.issuedAt = issuedAt;
    if (original) {
      original.status = "REVOKED";
      original.revokedAt = issuedAt;
      original.revocationReason = `Superseded by corrected certificate ${certificate.verificationCode}`;
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: certificate.organizationId, action: "CERTIFICATE_SUPERSEDED", resourceType: "certificates", resourceId: original.id, details: { replacementCertificateId: certificate.id, replacementVerificationCode: certificate.verificationCode, simulated: true } });
    }
  } else if (input.action === "allocate") {
    if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "certificates.allocate").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (certificate.status !== "ISSUED" || !certificate.organizationId) return NextResponse.json({ error: "INVALID_CERTIFICATE_TRANSITION", status: certificate.status }, { status: 409 });
    certificate.status = "ALLOCATED"; certificate.distributionMode = input.distributionMode;
  } else if (input.action === "distribute") {
    if (context.primaryRole !== "ORGANIZATION_COORDINATOR" || !authorizeAction(context, "certificates.distribute", { organizationId: user?.organizationId }).allowed || !user?.organizationId || certificate.organizationId !== user.organizationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (certificate.status !== "ALLOCATED") return NextResponse.json({ error: "INVALID_CERTIFICATE_TRANSITION", status: certificate.status }, { status: 409 });
    certificate.status = "DISTRIBUTED"; certificate.releasedToStudentAt = new Date().toISOString();
    store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: certificate.studentId, category: "CERTIFICATE", title: "Certificate released", body: `Your ${certificate.courseTitleSnapshot} certificate is ready to download.`, isRead: false, createdAt: new Date().toISOString() });
  } else {
    if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "certificates.revoke").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (!["ISSUED", "ALLOCATED", "DISTRIBUTED"].includes(certificate.status)) return NextResponse.json({ error: "INVALID_CERTIFICATE_TRANSITION", status: certificate.status }, { status: 409 });
    certificate.status = "REVOKED"; certificate.revokedAt = new Date().toISOString(); certificate.revocationReason = input.reason;
  }
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: user?.organizationId, action: `CERTIFICATE_${input.action.toUpperCase()}`, resourceType: "certificates", resourceId: certificate.id, details: { status: certificate.status, simulated: true, ...(input.action === "revoke" ? { reason: input.reason } : {}) } });
  return NextResponse.json({ mode: "demo_mock", simulated: true, certificate });
}
