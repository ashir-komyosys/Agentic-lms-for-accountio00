import { academicRequest } from "@/lib/supabase/academic";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { buildApprovalEmailContent, buildRejectionEmailContent, sendTransactionalEmail } from "@/lib/email/send";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit/logger";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { resolveEffectivePolicy } from "@/lib/policy/engine";

const decisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "INFO_REQUESTED"]),
  reason: z.string().trim().min(3).max(2000),
  expectedVersion: z.number().int().positive().optional(),
});

function requiredApprovalPermission(requestType: string) {
  if (requestType === "QUIZ_RESET") return "quizzes.reset.approve";
  if (requestType === "ORGANIZATION_APPLICATION") return "organizations.approve";
  if (requestType === "TEACHER_APPLICATION") return "teachers.approve";
  return "students.approve";
}

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const requestType = searchParams.get("type");

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const requests = store.approvalRequests
      .filter((item) => !status || item.status === status)
      .filter((item) => !requestType || item.requestType === requestType)
      .filter((item) => authorizeAction(context, requiredApprovalPermission(item.requestType), { organizationId: item.organizationId }).allowed)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((item) => ({
        id: item.id,
        request_code: item.requestCode,
        request_type: item.requestType,
        title: item.title,
        reason: item.reason,
        status: item.status,
        version: item.version,
        created_at: item.createdAt,
      }));
    return NextResponse.json({ mode: "demo_mock", requests });
  }

  if (!checkIntegrationReadiness().supabaseConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }

  if (!context.emailVerified || context.accountStatus !== "ACTIVE" ||
      !["SUPER_ADMIN","ADMIN","ORGANIZATION_COORDINATOR"].includes(context.primaryRole) ||
      (context.primaryRole === "ADMIN" && !context.assignedRoles.some(r => r.roleCode === "ADMIN" && !r.organizationId && !r.customRoleId)))
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const supabase = createSupabaseAdminClient();
  let query = supabase
    .from("approval_requests")
    .select("id,request_code,request_type,organization_id,assigned_reviewer_role,applicant_user_id,title,reason,status,version,created_at")
    .in("request_type", ["STUDENT_APPLICATION","TEACHER_APPLICATION","QUIZ_RESET"])
    .order("created_at", { ascending: false })
    .limit(100);

  if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
    query = query.in("organization_id", context.subject.activeOrgMemberships).eq("assigned_reviewer_role", context.primaryRole).eq("request_type","STUDENT_APPLICATION");
  }
  if (status) query = query.eq("status", status);
  if (requestType) query = query.eq("request_type", requestType);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "QUERY_FAILED", message: "Could not load approvals." }, { status: 500 });
  }

  const authorizedRows = (data ?? []).filter((row) =>
    authorizeAction(context, requiredApprovalPermission(row.request_type), {
      organizationId: row.organization_id,
    }).allowed
  );

  const applicantIds = [
    ...new Set(
      authorizedRows
        .map((row) => row.applicant_user_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];
  const { data: profiles } = applicantIds.length
    ? await supabase
        .from("user_profiles")
        .select("id,email_verified")
        .in("id", applicantIds)
    : { data: [] };
  const verifiedByUserId = new Map(
    (profiles ?? []).map((p) => [p.id as string, Boolean(p.email_verified)])
  );

  return NextResponse.json({
    requests: authorizedRows.map((row) => ({
      ...row,
      applicant_email_verified: row.applicant_user_id
        ? verifiedByUserId.get(row.applicant_user_id) ?? false
        : null,
    })),
  });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const requestId = body?.requestId as string | undefined;
  const action = body?.action as string | undefined;

  if (action === "resend_verification") {
    if (!requestId || !z.uuid().safeParse(requestId).success) {
      return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    }
    if (context.mode === "demo_mock") {
      return NextResponse.json({
        sent: true,
        message: "Demo mode accounts are pre-verified; no email was sent.",
      });
    }
    if (
      !context.emailVerified ||
      context.accountStatus !== "ACTIVE" ||
      !["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) ||
      (context.primaryRole === "ADMIN" &&
        !context.assignedRoles.some(
          (r) => r.roleCode === "ADMIN" && !r.organizationId && !r.customRoleId
        ))
    ) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const admin = createSupabaseAdminClient();
    let lookup = admin
      .from("approval_requests")
      .select("id,request_type,organization_id,applicant_user_id")
      .eq("id", requestId);
    if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
      lookup = lookup
        .in("organization_id", context.subject.activeOrgMemberships)
        .eq("assigned_reviewer_role", context.primaryRole)
        .eq("request_type", "STUDENT_APPLICATION");
    }
    const { data: reqRow, error } = await lookup.maybeSingle();
    if (error) return NextResponse.json({ error: "QUERY_FAILED" }, { status: 503 });
    if (!reqRow || !reqRow.applicant_user_id) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const perm = requiredApprovalPermission(reqRow.request_type);
    const authz = authorizeAction(context, perm, { organizationId: reqRow.organization_id });
    if (!authz.allowed) {
      return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
    }

    await admin.rpc("sync_auth_profile", { actor: reqRow.applicant_user_id });
    const { data: applicant } = await admin
      .from("user_profiles")
      .select("email,email_verified")
      .eq("id", reqRow.applicant_user_id)
      .maybeSingle();

    if (!applicant?.email) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Applicant email not found." }, { status: 404 });
    }
    if (applicant.email_verified) {
      return NextResponse.json({
        alreadyVerified: true,
        message: "This applicant's email is already verified. Refresh and click Approve.",
      });
    }

    const supabase = await createSupabaseServerClient();
    const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
    const { error: resendErr } = await supabase.auth.resend({
      type: "signup",
      email: applicant.email,
      options: { emailRedirectTo: `${appUrl}/auth/callback?next=/auth/status` },
    });

    if (resendErr) {
      return NextResponse.json(
        { error: "RESEND_FAILED", message: resendErr.message || "Could not resend verification email." },
        { status: 502 }
      );
    }

    await recordAuditEvent({
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      organizationId: reqRow.organization_id,
      action: "VERIFICATION_EMAIL_RESENT",
      resourceType: "approval_requests",
      resourceId: requestId,
      outcome: "SUCCESS",
      details: { recipient: applicant.email },
    });

    return NextResponse.json({
      sent: true,
      message: `Verification email resent to ${applicant.email}.`,
    });
  }

  const parsed = decisionSchema.safeParse(body);

  if (!requestId || !parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const demoRequest = store.approvalRequests.find((item) => item.id === requestId);
    if (!demoRequest) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (demoRequest.status !== "PENDING" || (parsed.data.expectedVersion !== undefined && demoRequest.version !== parsed.data.expectedVersion)) {
      return NextResponse.json({ error: "CONFLICT", message: "This request has already changed." }, { status: 409 });
    }
    const permission = requiredApprovalPermission(demoRequest.requestType);
    const authz = authorizeAction(context, permission, { organizationId: demoRequest.organizationId });
    if (!authz.allowed) {
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: demoRequest.organizationId, action: "APPROVAL_DECISION_DENIED", resourceType: "approval_requests", resourceId: requestId, outcome: "DENIED", details: { reason: authz.reason } });
      return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
    }
    demoRequest.status = parsed.data.decision;
    demoRequest.decisionReason = parsed.data.reason;
    demoRequest.decidedBy = context.userId;
    demoRequest.decidedAt = new Date().toISOString();
    demoRequest.version += 1;
    if (demoRequest.requestType === "STUDENT_APPLICATION" || demoRequest.requestType === "TEACHER_APPLICATION") {
      const applicant = store.users.find((user) => user.id === demoRequest.applicantUserId);
      if (applicant) applicant.accountStatus = parsed.data.decision === "APPROVED" ? "ACTIVE" : parsed.data.decision === "REJECTED" ? "REJECTED" : "INFO_REQUESTED";
    } else if (demoRequest.requestType === "ORGANIZATION_APPLICATION") {
      const organization = store.organizations.find((item) => item.id === demoRequest.targetEntityId);
      if (organization) organization.status = parsed.data.decision === "APPROVED" ? "ACTIVE" : parsed.data.decision === "REJECTED" ? "REJECTED" : "INFO_REQUESTED";
    } else if (demoRequest.requestType === "QUIZ_RESET") {
      const resetRequest = store.quizResetRequests.find((item) => item.id === demoRequest.targetEntityId);
      if (resetRequest) {
        resetRequest.status = parsed.data.decision;
        resetRequest.reviewedBy = context.userId;
        resetRequest.decisionReason = parsed.data.reason;
        if (parsed.data.decision === "APPROVED") {
          const additionalAttempts = Number(resolveEffectivePolicy("quiz.reset_additional_attempts", store.policyVersions, store.policyExceptions, {
            organizationId: resetRequest.organizationId,
            courseId: resetRequest.courseId,
            userId: resetRequest.studentId,
          }).value);
          resetRequest.additionalAttemptsGranted = additionalAttempts;
          store.quizAttemptGrants.push({ quizId: resetRequest.quizId, studentId: resetRequest.studentId, grantedAttempts: additionalAttempts, reason: parsed.data.reason });
        }
      }
    }
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: demoRequest.organizationId, action: `APPROVAL_${parsed.data.decision}`, resourceType: "approval_requests", resourceId: requestId, details: { requestType: demoRequest.requestType, reason: parsed.data.reason } });
    return NextResponse.json({ mode: "demo_mock", request: demoRequest });
  }

  if (!context.emailVerified || context.accountStatus !== "ACTIVE" ||
      !["SUPER_ADMIN","ADMIN","ORGANIZATION_COORDINATOR"].includes(context.primaryRole) ||
      (context.primaryRole === "ADMIN" && !context.assignedRoles.some(r => r.roleCode === "ADMIN" && !r.organizationId && !r.customRoleId)))
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!z.uuid().safeParse(requestId).success || !parsed.data.expectedVersion)
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  const admin = createSupabaseAdminClient();
  let lookup = admin
    .from("approval_requests")
    .select("id,request_type,organization_id,applicant_user_id")
    .eq("id", requestId);
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
    lookup = lookup.in("organization_id", context.subject.activeOrgMemberships)
      .eq("assigned_reviewer_role", context.primaryRole).eq("request_type", "STUDENT_APPLICATION");
  }
  const { data: reqRow, error } = await lookup.maybeSingle();
  if (error) return NextResponse.json({ error: "QUERY_FAILED" }, { status: 503 });

  if (!reqRow) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  if (!["TEACHER_APPLICATION","STUDENT_APPLICATION","QUIZ_RESET"].includes(reqRow.request_type)) return NextResponse.json({ error: "WORKFLOW_UNAVAILABLE" }, { status: 501 });
  const requiredPerm =
    reqRow.request_type === "QUIZ_RESET"
      ? "quizzes.reset.approve"
      : reqRow.request_type === "ORGANIZATION_APPLICATION"
      ? "organizations.approve"
      : reqRow.request_type === "TEACHER_APPLICATION"
      ? "teachers.approve"
      : "students.approve";

  const authz = authorizeAction(context, requiredPerm, {
    organizationId: reqRow.organization_id,
  });

  if (!authz.allowed) {
    await recordAuditEvent({
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      organizationId: reqRow.organization_id,
      action: "APPROVAL_DECISION_DENIED",
      resourceType: "approval_requests",
      resourceId: requestId,
      outcome: "DENIED",
      details: { reason: authz.reason, requestType: reqRow.request_type },
    });
    return NextResponse.json({ error: "FORBIDDEN", message: authz.reason }, { status: 403 });
  }

  if (reqRow.request_type === "QUIZ_RESET") {
    if (parsed.data.decision === "INFO_REQUESTED" || !parsed.data.expectedVersion)
      return NextResponse.json({ error: "INVALID_DECISION" }, { status: 422 });
    return academicRequest(context, "academic_quizzes", { action: "review_reset", requestId, ...parsed.data });
  }

  // Ensure applicant email_verified / PENDING_APPROVAL state is synced from Supabase Auth
  // even if the user verified their email link without revisiting /auth/status.
  if (reqRow.applicant_user_id) {
    await admin.rpc("sync_auth_profile", { actor: reqRow.applicant_user_id });
  }

  // Execute transactional atomic decision via PostgreSQL function
  const { data: updated, error: rpcError } = await admin.rpc("review_application", {
    p_request_id: requestId,
    p_reviewer_id: context.userId,
    p_decision: parsed.data.decision,
    p_reason: parsed.data.reason,
    p_expected_version: parsed.data.expectedVersion ?? null,
  });

  if (rpcError) {
    if (rpcError.code === "42501") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const isConflict = rpcError.message.includes("CONFLICT_");
    if (!isConflict) {
      return NextResponse.json({ error: "RPC_FAILED", message: "Decision could not be saved." }, { status: 500 });
    }
    let conflictMessage = "Check email verification and refresh the application.";
    if (rpcError.message.includes("CONFLICT_ALREADY_DECIDED")) {
      conflictMessage = "This request has already been decided. Refresh to view its updated status.";
    } else if (rpcError.message.includes("CONFLICT_VERSION_MISMATCH")) {
      conflictMessage = "This request was updated elsewhere. Refresh and try again.";
    } else if (rpcError.message.includes("CONFLICT_APPLICANT_NOT_READY") && reqRow.applicant_user_id) {
      const { data: prof } = await admin
        .from("user_profiles")
        .select("email_verified,account_status")
        .eq("id", reqRow.applicant_user_id)
        .maybeSingle();
      if (prof && !prof.email_verified) {
        conflictMessage = "Applicant has not verified their email address yet. Ask them to click the confirmation link in their email first.";
      } else if (prof?.account_status === "ACTIVE") {
        conflictMessage = "This applicant's account is already ACTIVE.";
      } else if (prof) {
        conflictMessage = `Applicant cannot be approved while account status is ${prof.account_status}.`;
      }
    }
    return NextResponse.json({ error: "CONFLICT", message: conflictMessage }, { status: 409 });
  }

  let emailStatus: { sent: boolean; reason?: string } | undefined;
  if (
    (parsed.data.decision === "APPROVED" || parsed.data.decision === "REJECTED") &&
    reqRow.applicant_user_id
  ) {
    const { data: applicant } = await admin
      .from("user_profiles")
      .select("email,full_name")
      .eq("id", reqRow.applicant_user_id)
      .maybeSingle();

    if (applicant?.email) {
      const roleLabel = reqRow.request_type === "TEACHER_APPLICATION" ? "Teacher" : "Student";
      const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
      const content =
        parsed.data.decision === "APPROVED"
          ? buildApprovalEmailContent({
              fullName: applicant.full_name || "Learner",
              roleLabel,
              loginUrl: `${appUrl}/auth/signin`,
            })
          : buildRejectionEmailContent({
              fullName: applicant.full_name || "Applicant",
              roleLabel,
              reason: parsed.data.reason,
            });
      const mailResult = await sendTransactionalEmail({
        to: applicant.email,
        ...content,
      });
      emailStatus = mailResult.sent
        ? { sent: true }
        : { sent: false, reason: mailResult.reason };
      const prefix = parsed.data.decision === "APPROVED" ? "APPROVAL" : "REJECTION";
      await recordAuditEvent({
        actorUserId: context.userId,
        actorRole: context.primaryRole,
        organizationId: reqRow.organization_id,
        action: mailResult.sent ? `${prefix}_EMAIL_SENT` : `${prefix}_EMAIL_SKIPPED`,
        resourceType: "approval_requests",
        resourceId: requestId,
        outcome: mailResult.sent ? "SUCCESS" : "ERROR",
        details: mailResult.sent ? { recipient: applicant.email } : { reason: mailResult.reason },
      });
    }
  }

  return NextResponse.json({ request: updated, emailStatus });
}
