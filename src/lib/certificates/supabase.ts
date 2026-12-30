import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/auth/session";
import { renderStampedDocumentPdf, type DocumentType, type TemplateFieldLayout } from "@/lib/certificates/pdf";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const BUCKET = "certificates";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

async function writeCertAudit(
  supabase: AdminClient,
  context: ServerAuthContext,
  action: string,
  resourceType: string,
  resourceId: string,
  organizationId: string | null,
  details: Record<string, unknown> = {}
) {
  await supabase.from("audit_logs").insert({
    actor_user_id: context.userId,
    actor_role: context.primaryRole,
    organization_id: organizationId,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    outcome: "SUCCESS",
    details,
  });
}

function hasOrgScope(context: ServerAuthContext, orgId: string | null) {
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "ADMIN" && context.subject.activeOrgMemberships.length === 0) return true;
  return Boolean(orgId && context.subject.activeOrgMemberships.includes(orgId));
}

async function resolveActiveTemplate(
  supabase: AdminClient,
  documentType: DocumentType,
  courseId: string
) {
  const { data: templates } = await supabase
    .from("certificate_templates")
    .select("*")
    .eq("document_type", documentType)
    .order("is_default", { ascending: false })
    .order("updated_at", { ascending: false });

  const list = templates ?? [];
  const template =
    list.find((t) => t.course_id === courseId) ??
    list.find((t) => t.course_id === null && t.is_default) ??
    list.find((t) => t.course_id === null) ??
    null;

  if (!template || !template.template_storage_path) {
    return {
      templateId: template?.id ?? null,
      templateBytes: null,
      templateMimeType: null,
      layoutConfig: (template?.template_config ?? null) as Partial<TemplateFieldLayout> | null,
    };
  }

  const { data: blob } = await supabase.storage.from(BUCKET).download(template.template_storage_path);
  const templateBytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  return {
    templateId: template.id as string,
    templateBytes,
    templateMimeType: (template.template_mime_type as string | null) ?? null,
    layoutConfig: (template.template_config ?? null) as Partial<TemplateFieldLayout> | null,
  };
}

async function generateAndStoreCertificatePdf(
  supabase: AdminClient,
  cert: {
    id: string;
    studentId: string;
    courseId: string;
    documentType: DocumentType;
    studentNameSnapshot: string;
    registrationNumberSnapshot: string | null;
    courseTitleSnapshot: string;
    organizationNameSnapshot: string | null;
    issueDate: string;
    verificationCode: string;
    durationLabel: string;
    trainingHours: number;
  }
) {
  const tpl = await resolveActiveTemplate(supabase, cert.documentType, cert.courseId);
  const pdfBytes = await renderStampedDocumentPdf({
    documentType: cert.documentType,
    studentName: cert.studentNameSnapshot,
    registrationNumber: cert.registrationNumberSnapshot,
    courseTitle: cert.courseTitleSnapshot,
    organizationName: cert.organizationNameSnapshot,
    issueDate: cert.issueDate,
    verificationCode: cert.verificationCode,
    durationLabel: cert.durationLabel,
    trainingHours: cert.trainingHours,
    templateBytes: tpl.templateBytes,
    templateMimeType: tpl.templateMimeType,
    layoutConfig: tpl.layoutConfig,
  });

  const storagePath = `issued/${cert.studentId}/${cert.verificationCode}.pdf`;
  await supabase.storage.from(BUCKET).upload(storagePath, Buffer.from(pdfBytes), {
    contentType: "application/pdf",
    upsert: true,
  });
  await supabase
    .from("certificates")
    .update({
      template_id: tpl.templateId,
      pdf_storage_bucket: BUCKET,
      pdf_storage_path: storagePath,
    })
    .eq("id", cert.id);

  return pdfBytes;
}

export async function getSupabaseCertificates(context: ServerAuthContext, request: Request) {
  const supabase = createSupabaseAdminClient();
  const downloadId = new URL(request.url).searchParams.get("download");

  if (downloadId) {
    const { data: cert } = await supabase.from("certificates").select("*").eq("id", downloadId).maybeSingle();
    if (!cert) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });

    const allowed =
      context.primaryRole === "SUPER_ADMIN" ||
      (context.primaryRole === "STUDENT" && cert.student_id === context.userId) ||
      (["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) && hasOrgScope(context, cert.organization_id));
    if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

    if (cert.status !== "DISTRIBUTED" || cert.revoked_at) {
      return NextResponse.json(
        { error: "CERTIFICATE_UNAVAILABLE", message: "Only active distributed documents can be downloaded." },
        { status: 409 }
      );
    }

    let bytes: Uint8Array | null = null;
    if (cert.pdf_storage_path) {
      const { data: blob } = await supabase.storage.from(cert.pdf_storage_bucket || BUCKET).download(cert.pdf_storage_path);
      if (blob) bytes = new Uint8Array(await blob.arrayBuffer());
    }
    if (!bytes) {
      bytes = await generateAndStoreCertificatePdf(supabase, {
        id: cert.id,
        studentId: cert.student_id,
        courseId: cert.course_id,
        documentType: (cert.document_type ?? "CERTIFICATE") as DocumentType,
        studentNameSnapshot: cert.student_name_snapshot,
        registrationNumberSnapshot: cert.registration_number_snapshot ?? null,
        courseTitleSnapshot: cert.course_title_snapshot,
        organizationNameSnapshot: cert.organization_name_snapshot ?? null,
        issueDate: cert.issued_at ? String(cert.issued_at).slice(0, 10) : cert.completion_date,
        verificationCode: cert.verification_code,
        durationLabel: cert.duration_label,
        trainingHours: cert.training_hours,
      });
    }

    return new NextResponse(new Uint8Array(bytes).buffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${cert.verification_code}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const [
    { data: certsData },
    { data: requestsData },
    { data: templatesData },
    { data: correctionsData },
    { data: enrollmentsData },
    { data: coursesData },
    { data: batchesData },
    { data: orgsData },
    { data: teacherData },
  ] = await Promise.all([
    supabase.from("certificates").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("certificate_requests").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("certificate_templates").select("id, name, description, course_id, document_type, template_storage_path, template_mime_type, template_config, is_default, updated_at").order("updated_at", { ascending: false }),
    supabase.from("certificate_corrections").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("enrollments").select("id, student_id, course_id, batch_id, organization_id, status, roll_or_registration_number").in("status", ["ACTIVE", "COMPLETED"]),
    supabase.from("courses").select("id, title, duration_weeks"),
    supabase.from("batches").select("id, name"),
    supabase.from("organizations").select("id, name"),
    context.primaryRole === "TEACHER"
      ? supabase.from("teacher_assignments").select("batch_id").eq("teacher_id", context.userId).eq("is_active", true)
      : Promise.resolve({ data: [] as Array<{ batch_id: string }> }),
  ]);

  const teacherBatchIds = new Set((teacherData ?? []).map((t) => t.batch_id));
  const courseMap = new Map((coursesData ?? []).map((c) => [c.id, c]));
  const batchMap = new Map((batchesData ?? []).map((b) => [b.id, b.name]));
  const orgMap = new Map((orgsData ?? []).map((o) => [o.id, o.name]));

  const visibleEnrollments = (enrollmentsData ?? []).filter((e) => {
    if (context.primaryRole === "SUPER_ADMIN") return true;
    if (context.primaryRole === "ADMIN" || context.primaryRole === "ORGANIZATION_COORDINATOR") {
      return hasOrgScope(context, e.organization_id);
    }
    if (context.primaryRole === "TEACHER") return teacherBatchIds.has(e.batch_id);
    return context.primaryRole === "STUDENT" && e.student_id === context.userId;
  });

  const userIds = new Set<string>();
  for (const e of visibleEnrollments) userIds.add(e.student_id);
  for (const c of certsData ?? []) userIds.add(c.student_id);
  for (const r of requestsData ?? []) userIds.add(r.student_id);
  const { data: usersData } = userIds.size
    ? await supabase.from("user_profiles").select("id, full_name, email").in("id", [...userIds])
    : { data: [] };
  const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));

  const visibleCerts = (certsData ?? []).filter((c) => {
    if (context.primaryRole === "SUPER_ADMIN") return true;
    if (context.primaryRole === "STUDENT") return c.student_id === context.userId;
    if (context.primaryRole === "TEACHER") return teacherBatchIds.has(c.batch_id);
    return hasOrgScope(context, c.organization_id);
  });

  const visibleRequests = (requestsData ?? []).filter((r) => {
    if (context.primaryRole === "SUPER_ADMIN") return true;
    if (context.primaryRole === "STUDENT") return r.student_id === context.userId;
    if (context.primaryRole === "TEACHER") return teacherBatchIds.has(r.batch_id);
    return hasOrgScope(context, r.organization_id);
  });

  const certMap = new Map(visibleCerts.map((c) => [c.id, c]));
  const visibleCorrections = (correctionsData ?? []).filter((cor) => certMap.has(cor.certificate_id));

  const eligibilities = visibleEnrollments.map((e) => {
    const u = userMap.get(e.student_id);
    const c = courseMap.get(e.course_id);
    const completed = e.status === "COMPLETED";
    return {
      studentId: e.student_id,
      studentName: u?.full_name ?? "Student",
      registrationNumber: e.roll_or_registration_number ?? null,
      courseId: e.course_id,
      courseName: c?.title ?? "Course",
      batchId: e.batch_id,
      batchName: batchMap.get(e.batch_id) ?? "Batch",
      organizationId: e.organization_id,
      eligible: completed,
      eligibleByException: false,
      exceptionReason: null,
      requirements: [
        {
          key: "enrollment",
          label: "Course enrollment status",
          current: e.status,
          required: "COMPLETED",
          passed: completed,
          applicable: true,
        },
      ],
      unresolvedRequirements: completed ? [] : ["Course completion pending"],
    };
  });

  const primaryOrg = context.subject.activeOrgMemberships[0] ?? null;
  const canManageTemplates =
    context.primaryRole !== "ORGANIZATION_COORDINATOR" &&
    (context.primaryRole === "SUPER_ADMIN" ||
      authorizeAction(context, "certificates.templates.manage", { organizationId: primaryOrg }).allowed);
  const canIssue =
    context.primaryRole === "SUPER_ADMIN" ||
    (context.primaryRole === "ADMIN" && authorizeAction(context, "certificates.issue", { organizationId: primaryOrg }).allowed);
  const canPrepare =
    ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) &&
    authorizeAction(context, "certificates.prepare", { organizationId: primaryOrg }).allowed;
  const canAllocate =
    context.primaryRole === "SUPER_ADMIN" ||
    (context.primaryRole === "ADMIN" && authorizeAction(context, "certificates.allocate", { organizationId: primaryOrg }).allowed);
  const canDistribute =
    context.primaryRole === "SUPER_ADMIN" ||
    (["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) &&
      authorizeAction(context, "certificates.distribute", { organizationId: primaryOrg }).allowed);
  const canRevoke =
    context.primaryRole === "SUPER_ADMIN" ||
    (context.primaryRole === "ADMIN" && authorizeAction(context, "certificates.revoke", { organizationId: primaryOrg }).allowed);

  return NextResponse.json({
    mode: "supabase",
    certificates: visibleCerts.map((c) => ({
      id: c.id,
      verificationCode: c.verification_code,
      documentType: c.document_type ?? "CERTIFICATE",
      studentId: c.student_id,
      courseId: c.course_id,
      batchId: c.batch_id,
      studentNameSnapshot: c.student_name_snapshot,
      registrationNumberSnapshot: c.registration_number_snapshot ?? null,
      organizationId: c.organization_id,
      organizationNameSnapshot: c.organization_name_snapshot,
      courseTitleSnapshot: c.course_title_snapshot,
      completionDate: c.completion_date,
      trainingHours: c.training_hours,
      status: c.status,
      distributionMode: null,
      issuedAt: c.issued_at,
      revokedAt: c.revoked_at,
      revocationReason: c.revocation_reason,
      reissuedFromId: c.reissued_from_id,
    })),
    requests: visibleRequests.map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentName: userMap.get(r.student_id)?.full_name ?? "Student",
      studentEmail: userMap.get(r.student_id)?.email ?? "",
      registrationNumber:
        visibleEnrollments.find((e) => e.student_id === r.student_id && e.batch_id === r.batch_id)?.roll_or_registration_number ?? null,
      organizationId: r.organization_id,
      organizationName: (r.organization_id && orgMap.get(r.organization_id)) || "Independent Learner",
      courseId: r.course_id,
      courseName: courseMap.get(r.course_id)?.title ?? "Course",
      batchId: r.batch_id,
      batchName: batchMap.get(r.batch_id) ?? "Batch",
      requestScope: r.request_scope,
      status: r.status,
      notes: r.notes,
      createdAt: r.created_at,
    })),
    templates: canManageTemplates
      ? (templatesData ?? []).map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description ?? "",
          courseId: t.course_id,
          documentType: t.document_type,
          hasFile: Boolean(t.template_storage_path),
          isDefault: t.is_default,
          layoutConfig: t.template_config,
          updatedAt: t.updated_at,
        }))
      : [],
    eligibilities,
    certificateCorrections: visibleCorrections.map((cor) => {
      const cert = certMap.get(cor.certificate_id);
      return {
        id: cor.id,
        certificateId: cor.certificate_id,
        requestedBy: cor.requested_by,
        requestedChanges: cor.requested_changes,
        reason: cor.reason,
        status: cor.status,
        reviewedBy: cor.reviewed_by,
        reviewedAt: cor.reviewed_at,
        createdAt: cor.created_at,
        certificateCode: cert?.verification_code ?? "",
        certificateName: cert?.student_name_snapshot ?? "",
        courseTitle: cert?.course_title_snapshot ?? "",
        reissuedCertificateId: null,
      };
    }),
    canManageTemplates,
    canRecommend: context.primaryRole === "TEACHER" && authorizeAction(context, "certificates.recommend", { organizationId: primaryOrg }).allowed,
    canPrepare,
    canIssue,
    canAllocate,
    canDistribute,
    canRevoke,
    canRequestCorrection: context.primaryRole === "STUDENT",
    canReviewCorrections: canPrepare,
    canReissue: canIssue,
  });
}

export async function postSupabaseCertificateAction(
  context: ServerAuthContext,
  input: Record<string, unknown>
) {
  const supabase = createSupabaseAdminClient();
  const action = String(input.action ?? "");
  const now = new Date().toISOString();

  if (action === "request_document") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const courseId = String(input.courseId ?? "");
    const batchId = String(input.batchId ?? "");
    const requestScope = String(input.requestScope ?? "CERTIFICATE");
    if (!["CERTIFICATE", "INTERNSHIP_LETTER", "BOTH"].includes(requestScope)) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 422 });
    }

    const { data: enrollment } = await supabase
      .from("enrollments")
      .select("id, organization_id, status")
      .eq("student_id", context.userId)
      .eq("course_id", courseId)
      .eq("batch_id", batchId)
      .in("status", ["ACTIVE", "COMPLETED"])
      .maybeSingle();
    if (!enrollment) return NextResponse.json({ error: "NOT_ENROLLED" }, { status: 403 });

    const { data: reqRow, error } = await supabase
      .from("certificate_requests")
      .insert({
        student_id: context.userId,
        organization_id: enrollment.organization_id,
        course_id: courseId,
        batch_id: batchId,
        request_scope: requestScope,
        status: "PENDING",
        notes: typeof input.notes === "string" ? input.notes.trim().slice(0, 500) : null,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json({ error: "REQUEST_PENDING", message: "You already have a pending request for this document." }, { status: 409 });
      }
      return NextResponse.json({ error: "REQUEST_FAILED", message: error.message }, { status: 500 });
    }

    await writeCertAudit(supabase, context, "CERTIFICATE_REQUEST_SUBMITTED", "certificate_request", reqRow.id, enrollment.organization_id, {
      requestScope,
    });
    return NextResponse.json({ request: reqRow }, { status: 201 });
  }

  if (action === "review_request") {
    const requestId = String(input.requestId ?? "");
    const decision = String(input.decision ?? "");
    const directRelease = Boolean(input.directRelease);
    const manualReg = typeof input.registrationNumber === "string" ? input.registrationNumber.trim().slice(0, 80) : "";

    const { data: reqRow } = await supabase.from("certificate_requests").select("*").eq("id", requestId).maybeSingle();
    if (!reqRow || reqRow.status !== "PENDING") {
      return NextResponse.json({ error: "REQUEST_NOT_FOUND" }, { status: 404 });
    }
    const allowed =
      context.primaryRole === "SUPER_ADMIN" ||
      (context.primaryRole === "ADMIN" &&
        authorizeAction(context, "certificates.issue", { organizationId: reqRow.organization_id }).allowed &&
        hasOrgScope(context, reqRow.organization_id));
    if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

    if (decision === "REJECTED") {
      await supabase
        .from("certificate_requests")
        .update({ status: "REJECTED", reviewed_by: context.userId, reviewed_at: now, notes: typeof input.notes === "string" ? input.notes : reqRow.notes })
        .eq("id", reqRow.id);
      await supabase.from("notifications").insert({
        recipient_user_id: reqRow.student_id,
        category: "ACADEMIC",
        title: "Certificate / Letter request update",
        body: typeof input.notes === "string" && input.notes.trim() ? input.notes.trim() : "Your document request was declined.",
      });
      return NextResponse.json({ status: "REJECTED" });
    }

    const [{ data: student }, { data: course }, { data: enrollment }, { data: org }] = await Promise.all([
      supabase.from("user_profiles").select("id, full_name").eq("id", reqRow.student_id).single(),
      supabase.from("courses").select("id, title, duration_weeks, training_hours").eq("id", reqRow.course_id).single(),
      supabase
        .from("enrollments")
        .select("status, roll_or_registration_number")
        .eq("student_id", reqRow.student_id)
        .eq("batch_id", reqRow.batch_id)
        .maybeSingle(),
      reqRow.organization_id
        ? supabase.from("organizations").select("name").eq("id", reqRow.organization_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!enrollment || enrollment.status !== "COMPLETED") {
      return NextResponse.json(
        { error: "NOT_ELIGIBLE", message: "Student must complete the course enrollment before credential issuance." },
        { status: 409 }
      );
    }

    if (reqRow.request_scope === "INTERNSHIP_LETTER" || reqRow.request_scope === "BOTH") {
      const { data: approvedContrib } = await supabase
        .from("research_contributions")
        .select("id")
        .eq("contributor_id", reqRow.student_id)
        .eq("review_status", "APPROVED")
        .limit(1);
      if (!approvedContrib?.length) {
        return NextResponse.json(
          { error: "NOT_ELIGIBLE", message: "Internship letter requires at least one approved practical project contribution." },
          { status: 409 }
        );
      }
    }

    const regNo = manualReg || enrollment?.roll_or_registration_number || null;
    const docTypes: DocumentType[] =
      reqRow.request_scope === "BOTH"
        ? ["CERTIFICATE", "INTERNSHIP_LETTER"]
        : [reqRow.request_scope as DocumentType];

    const finalStatus = !reqRow.organization_id || directRelease ? "DISTRIBUTED" : "ALLOCATED";
    const issueDate = now.slice(0, 10);
    const createdCerts = [];

    for (const docType of docTypes) {
      const prefix = docType === "INTERNSHIP_LETTER" ? "ACC-INT-" : "ACC-CERT-";
      const verificationCode = prefix + crypto.randomBytes(5).toString("hex").toUpperCase();
      const durationWeeks = course?.duration_weeks ?? 12;
      const durationLabel = `${durationWeeks} weeks`;
      const trainingHours = course?.training_hours ?? durationWeeks * 10;

      const { data: cert, error } = await supabase
        .from("certificates")
        .insert({
          verification_code: verificationCode,
          document_type: docType,
          student_id: reqRow.student_id,
          organization_id: reqRow.organization_id,
          course_id: reqRow.course_id,
          batch_id: reqRow.batch_id,
          student_name_snapshot: student?.full_name ?? "Student",
          registration_number_snapshot: regNo,
          organization_name_snapshot: org?.name ?? null,
          course_title_snapshot: course?.title ?? "Course",
          duration_label: durationLabel,
          training_hours: trainingHours,
          completion_date: issueDate,
          status: finalStatus,
          issued_by: context.userId,
          issued_at: now,
          allocated_to_org_at: reqRow.organization_id ? now : null,
          released_to_student_at: finalStatus === "DISTRIBUTED" ? now : null,
        })
        .select("*")
        .single();

      if (error || !cert) {
        return NextResponse.json({ error: "ISSUE_FAILED", message: error?.message }, { status: 500 });
      }

      await generateAndStoreCertificatePdf(supabase, {
        id: cert.id,
        studentId: cert.student_id,
        courseId: cert.course_id,
        documentType: docType,
        studentNameSnapshot: cert.student_name_snapshot,
        registrationNumberSnapshot: regNo,
        courseTitleSnapshot: cert.course_title_snapshot,
        organizationNameSnapshot: cert.organization_name_snapshot,
        issueDate,
        verificationCode,
        durationLabel,
        trainingHours,
      });

      createdCerts.push(cert);
    }

    await supabase
      .from("certificate_requests")
      .update({ status: "APPROVED", reviewed_by: context.userId, reviewed_at: now })
      .eq("id", reqRow.id);

    await supabase.from("notifications").insert({
      recipient_user_id: reqRow.student_id,
      category: "ACADEMIC",
      title: finalStatus === "DISTRIBUTED" ? "Certificate / Letter ready for download" : "Certificate / Letter issued",
      body:
        finalStatus === "DISTRIBUTED"
          ? `${course?.title ?? "Course"} document is ready to download.`
          : `${course?.title ?? "Course"} document was issued and sent to your organization coordinator for release.`,
    });

    await writeCertAudit(supabase, context, "CERTIFICATE_REQUEST_APPROVED", "certificate_request", reqRow.id, reqRow.organization_id, {
      requestScope: reqRow.request_scope,
      finalStatus,
    });
    return NextResponse.json({ status: "APPROVED", certificates: createdCerts });
  }

  if (action === "distribute") {
    const certificateId = String(input.certificateId ?? "");
    const { data: cert } = await supabase.from("certificates").select("*").eq("id", certificateId).maybeSingle();
    if (!cert) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    const allowed =
      context.primaryRole === "SUPER_ADMIN" ||
      (["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) &&
        authorizeAction(context, "certificates.distribute", { organizationId: cert.organization_id }).allowed &&
        hasOrgScope(context, cert.organization_id));
    if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (!["ISSUED", "ALLOCATED"].includes(cert.status)) {
      return NextResponse.json({ error: "INVALID_STATE" }, { status: 409 });
    }

    await supabase
      .from("certificates")
      .update({ status: "DISTRIBUTED", released_to_student_at: now })
      .eq("id", cert.id);
    await supabase.from("certificate_distributions").insert({
      certificate_id: cert.id,
      organization_id: cert.organization_id,
      distribution_mode: "SOFT_COPY",
      distributed_by: context.userId,
    });
    await supabase.from("notifications").insert({
      recipient_user_id: cert.student_id,
      category: "ACADEMIC",
      title: "Document released for download",
      body: `${cert.course_title_snapshot} (${cert.verification_code}) is now available to download.`,
    });
    await writeCertAudit(supabase, context, "CERTIFICATE_DISTRIBUTED", "certificates", cert.id, cert.organization_id);
    return NextResponse.json({ status: "DISTRIBUTED" });
  }

  if (action === "revoke") {
    const certificateId = String(input.certificateId ?? "");
    const reason = String(input.reason ?? "");
    const { data: cert } = await supabase.from("certificates").select("*").eq("id", certificateId).maybeSingle();
    if (!cert) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    const allowed =
      context.primaryRole === "SUPER_ADMIN" ||
      (context.primaryRole === "ADMIN" && authorizeAction(context, "certificates.revoke", { organizationId: cert.organization_id }).allowed);
    if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

    await supabase
      .from("certificates")
      .update({ status: "REVOKED", revoked_by: context.userId, revoked_at: now, revocation_reason: reason })
      .eq("id", cert.id);
    await writeCertAudit(supabase, context, "CERTIFICATE_REVOKED", "certificates", cert.id, cert.organization_id, { reason });
    return NextResponse.json({ status: "REVOKED" });
  }

  if (action === "request_correction") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const certificateId = String(input.certificateId ?? "");
    const { data: cert } = await supabase.from("certificates").select("*").eq("id", certificateId).eq("student_id", context.userId).maybeSingle();
    if (!cert) return NextResponse.json({ error: "CERTIFICATE_NOT_FOUND" }, { status: 404 });
    const { data: cor, error } = await supabase
      .from("certificate_corrections")
      .insert({
        certificate_id: cert.id,
        requested_by: context.userId,
        requested_changes: input.requestedChanges ?? {},
        reason: String(input.reason ?? ""),
        status: "PENDING",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: "CORRECTION_FAILED", message: error.message }, { status: 500 });
    return NextResponse.json({ correction: cor }, { status: 201 });
  }

  if (action === "review_correction") {
    const correctionId = String(input.correctionId ?? "");
    const decision = String(input.decision ?? "");
    const { data: cor } = await supabase.from("certificate_corrections").select("*").eq("id", correctionId).maybeSingle();
    const { data: cert } = cor ? await supabase.from("certificates").select("*").eq("id", cor.certificate_id).maybeSingle() : { data: null };
    if (!cor || !cert) return NextResponse.json({ error: "CORRECTION_NOT_FOUND" }, { status: 404 });
    const allowed =
      context.primaryRole === "SUPER_ADMIN" ||
      (context.primaryRole === "ADMIN" && authorizeAction(context, "certificates.prepare", { organizationId: cert.organization_id }).allowed);
    if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

    await supabase
      .from("certificate_corrections")
      .update({ status: decision, reviewed_by: context.userId, reviewed_at: now })
      .eq("id", cor.id);
    if (decision === "APPROVED") {
      const changes = (cor.requested_changes ?? {}) as { studentNameSnapshot?: string; organizationNameSnapshot?: string | null; courseTitleSnapshot?: string };
      const prefix = cert.document_type === "INTERNSHIP_LETTER" ? "ACC-INT-" : "ACC-CERT-";
      const newCode = prefix + crypto.randomBytes(5).toString("hex").toUpperCase();
      await supabase.from("certificates").update({ status: "REVOKED", revoked_by: context.userId, revoked_at: now, revocation_reason: "Superseded by approved correction" }).eq("id", cert.id);
      const { data: reissued } = await supabase
        .from("certificates")
        .insert({
          verification_code: newCode,
          document_type: cert.document_type,
          student_id: cert.student_id,
          organization_id: cert.organization_id,
          course_id: cert.course_id,
          batch_id: cert.batch_id,
          student_name_snapshot: changes.studentNameSnapshot ?? cert.student_name_snapshot,
          registration_number_snapshot: cert.registration_number_snapshot,
          organization_name_snapshot: changes.organizationNameSnapshot !== undefined ? changes.organizationNameSnapshot : cert.organization_name_snapshot,
          course_title_snapshot: changes.courseTitleSnapshot ?? cert.course_title_snapshot,
          duration_label: cert.duration_label,
          training_hours: cert.training_hours,
          completion_date: cert.completion_date,
          status: cert.status === "DISTRIBUTED" ? "DISTRIBUTED" : "ALLOCATED",
          issued_by: context.userId,
          issued_at: now,
          released_to_student_at: cert.status === "DISTRIBUTED" ? now : null,
          reissued_from_id: cert.id,
        })
        .select("*")
        .single();
      if (reissued) {
        await generateAndStoreCertificatePdf(supabase, {
          id: reissued.id,
          studentId: reissued.student_id,
          courseId: reissued.course_id,
          documentType: (reissued.document_type ?? "CERTIFICATE") as DocumentType,
          studentNameSnapshot: reissued.student_name_snapshot,
          registrationNumberSnapshot: reissued.registration_number_snapshot,
          courseTitleSnapshot: reissued.course_title_snapshot,
          organizationNameSnapshot: reissued.organization_name_snapshot,
          issueDate: now.slice(0, 10),
          verificationCode: newCode,
          durationLabel: reissued.duration_label,
          trainingHours: reissued.training_hours,
        });
      }
    }
    return NextResponse.json({ status: decision });
  }

  return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
}
