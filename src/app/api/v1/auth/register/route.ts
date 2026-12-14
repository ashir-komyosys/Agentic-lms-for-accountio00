import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/audit/logger";
import { appendDemoAuditLog, getDemoStore, isDemoAccountSelectorVisible, isDemoModeRuntimeActive } from "@/lib/demo/store";

const baseRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10, "Password must be at least 10 characters."),
  fullName: z.string().min(2),
  phone: z.string().min(7),
});

const teacherRegisterSchema = baseRegisterSchema.extend({
  applicantType: z.literal("TEACHER"),
  organizationId: z.string().uuid().nullable().optional(),
  designation: z.string().min(2),
  qualifications: z.string().min(2),
  expertise: z.string().min(2),
  experienceYears: z.number().int().min(0).max(70),
});

const studentRegisterSchema = baseRegisterSchema.extend({
  applicantType: z.literal("STUDENT"),
  organizationId: z.string().uuid().nullable().optional(),
  isIndependent: z.boolean().default(false),
  registrationOrRollNumber: z.string().optional(),
  degreeOrDepartment: z.string().optional(),
  semester: z.string().optional(),
  coursePreferenceSlug: z.string().optional(),
  policyConsent: z.literal(true, {
    errorMap: () => ({ message: "You must consent to Accountio academic policies." }),
  }),
});

const registerSchema = z.discriminatedUnion("applicantType", [
  teacherRegisterSchema,
  studentRegisterSchema,
]);

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "BAD_REQUEST", message: "Invalid JSON payload." }, { status: 400 });
  }

  // Hard security guard: reject any attempt to register privileged internal roles publicly
  if (
    typeof body === "object" &&
    body !== null &&
    "applicantType" in body &&
    ["SUPER_ADMIN", "ADMIN", "ORGANIZATION", "ORGANIZATION_COORDINATOR"].includes(String((body as Record<string, unknown>).applicantType))
  ) {
    if (isDemoModeRuntimeActive()) {
      appendDemoAuditLog(getDemoStore(), { actorUserId: null, actorRole: null, action: "PRIVILEGED_SIGNUP_BLOCKED", resourceType: "auth", outcome: "DENIED", details: { attemptedType: (body as Record<string, unknown>).applicantType } });
    } else if (checkIntegrationReadiness().supabaseAdminConfigured) {
      await recordAuditEvent({ action: "PRIVILEGED_SIGNUP_BLOCKED", resourceType: "auth", outcome: "DENIED", details: { attemptedType: (body as Record<string, unknown>).applicantType } });
    }
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Only Teacher and Student accounts can self-register. Organization, Admin, and Super Admin access requires approved onboarding.",
      },
      { status: 403 }
    );
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "VALIDATION_ERROR",
        message: "Please check your registration details.",
        issues: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (isDemoModeRuntimeActive() && isDemoAccountSelectorVisible()) {
    const store = getDemoStore();
    const email = input.email.trim().toLowerCase();
    if (store.users.some((user) => user.email.toLowerCase() === email)) {
      return NextResponse.json({ error: "EMAIL_ALREADY_REGISTERED", message: "An account with this email already exists." }, { status: 409 });
    }
    const demoPassword = process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!";
    if (input.password !== demoPassword) {
      return NextResponse.json({ error: "DEMO_PASSWORD_REQUIRED", message: "Use the shared development demo password shown on this page." }, { status: 400 });
    }
    const orgId = input.applicantType === "STUDENT"
      ? (input.isIndependent ? null : input.organizationId ?? null)
      : input.organizationId ?? null;
    const org = orgId ? store.organizations.find((item) => item.id === orgId && item.status === "ACTIVE") : null;
    if (orgId && !org) return NextResponse.json({ error: "ORGANIZATION_UNAVAILABLE", message: "Choose an active organization." }, { status: 422 });

    const userId = crypto.randomUUID();
    const primaryRole = input.applicantType === "TEACHER" ? "TEACHER" as const : "STUDENT" as const;
    const user = {
      id: userId, email, fullName: input.fullName.trim(), phone: input.phone.trim(), primaryRole,
      accountStatus: "PENDING_APPROVAL" as const, emailVerified: true, organizationId: orgId,
      ...(input.applicantType === "STUDENT" ? { rollNumber: input.registrationOrRollNumber, department: input.degreeOrDepartment, semester: input.semester } : {}),
    };
    store.users.push(user);
    const requestType = input.applicantType === "TEACHER" ? "TEACHER_APPLICATION" as const : "STUDENT_APPLICATION" as const;
    const requestId = crypto.randomUUID();
    store.approvalRequests.unshift({
      id: requestId, requestCode: `DEMO-${Date.now().toString(36).toUpperCase()}`, requestType,
      applicantUserId: userId, organizationId: orgId, targetEntityId: userId,
      title: `${input.applicantType === "TEACHER" ? "Teacher" : "Student"} Application — ${user.fullName}${org ? ` (${org.shortCode})` : ""}`,
      reason: "Development demo signup application", status: "PENDING",
      assignedReviewerRole: primaryRole === "TEACHER" || !org || org.permissions["students.approve"] !== "ALLOW" ? "ADMIN" : "ORGANIZATION_COORDINATOR",
      decisionReason: null, decidedBy: null, decidedAt: null, version: 1, createdAt: new Date().toISOString(),
    });
    appendDemoAuditLog(store, { actorUserId: userId, actorRole: primaryRole, organizationId: orgId, action: "DEMO_REGISTRATION_SUBMITTED", resourceType: "approval_requests", resourceId: requestId, details: { applicantType: input.applicantType } });
    return NextResponse.json({ success: true, applicationId: requestId, accountStatus: user.accountStatus, message: "Demo application created. Sign in with the shared development password to view its approval status." }, { status: 201 });
  }

  const readiness = checkIntegrationReadiness();
  if (!readiness.supabaseConfigured || !readiness.supabaseAdminConfigured) {
    return NextResponse.json(
      { error: "SERVICE_UNAVAILABLE", message: "Supabase credentials are not configured. Registration requires a configured Supabase backend." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();

  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email: input.email.toLowerCase(),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName,
        requested_applicant_type: input.applicantType,
      },
      emailRedirectTo: new URL("/auth/callback?next=/auth/status", getServerEnv().NEXT_PUBLIC_APP_URL).toString(),
    },
  });

  if (signUpError || !signUpData.user) {
    return NextResponse.json(
      {
        error: "REGISTRATION_FAILED",
        message: signUpError?.message ?? "Unable to create user account.",
      },
      { status: 400 }
    );
  }

  const userId = signUpData.user.id;
  const primaryRole = input.applicantType === "TEACHER" ? "TEACHER" : "STUDENT";

  // Create user_profile in PENDING_EMAIL status — NEVER active or privileged upon signup
  const { error: profileError } = await admin.from("user_profiles").insert({
    id: userId,
    email: input.email.toLowerCase(),
    full_name: input.fullName,
    phone: input.phone,
    primary_role_code: primaryRole,
    account_status: "PENDING_EMAIL",
    email_verified: false,
  });

  if (profileError) {
    return NextResponse.json(
      { error: "PROFILE_CREATE_FAILED", message: profileError.message },
      { status: 500 }
    );
  }

  let applicationId = "";
  let requestType = "STUDENT_APPLICATION";
  let targetEntityType = "student_applications";
  let targetOrgId: string | null = null;
  let assignedReviewerRole: "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" = "ADMIN";

  if (input.applicantType === "TEACHER") {
    requestType = "TEACHER_APPLICATION";
    targetEntityType = "teacher_applications";
    assignedReviewerRole = "ADMIN";
    targetOrgId = input.organizationId ?? null;

    const { data: appRow, error: appErr } = await admin
      .from("teacher_applications")
      .insert({
        applicant_user_id: userId,
        organization_id: targetOrgId,
        full_name: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone,
        designation: input.designation,
        qualifications: input.qualifications,
        expertise: input.expertise,
        experience_years: input.experienceYears,
        status: "PENDING",
      })
      .select("id")
      .single();

    if (appErr || !appRow) {
      return NextResponse.json({ error: "APPLICATION_FAILED", message: appErr?.message }, { status: 500 });
    }
    applicationId = appRow.id;
  } else {
    targetOrgId = input.isIndependent ? null : input.organizationId ?? null;

    // Route student application to org coordinator if org has students.approve authority, else Accountio
    let routedToAccountio = input.isIndependent || !targetOrgId;
    if (targetOrgId && !input.isIndependent) {
      const { data: orgPerm } = await admin
        .from("organization_permissions")
        .select("effect, permissions!inner(key)")
        .eq("organization_id", targetOrgId)
        .eq("permissions.key", "students.approve")
        .maybeSingle();

      if (orgPerm?.effect === "DENY") {
        routedToAccountio = true;
      }
    }

    assignedReviewerRole = routedToAccountio ? "ADMIN" : "ORGANIZATION_COORDINATOR";

    const { data: appRow, error: appErr } = await admin
      .from("student_applications")
      .insert({
        applicant_user_id: userId,
        organization_id: targetOrgId,
        is_independent: input.isIndependent,
        full_name: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone,
        registration_or_roll_number: input.registrationOrRollNumber ?? null,
        degree_or_department: input.degreeOrDepartment ?? null,
        semester: input.semester ?? null,
        course_preference_slug: input.coursePreferenceSlug ?? null,
        policy_consent: input.policyConsent,
        policy_consent_at: new Date().toISOString(),
        routed_to_accountio: routedToAccountio,
        status: "PENDING",
      })
      .select("id")
      .single();

    if (appErr || !appRow) {
      return NextResponse.json({ error: "APPLICATION_FAILED", message: appErr?.message }, { status: 500 });
    }
    applicationId = appRow.id;
  }

  // Enqueue into Centralized Action Center
  await admin.from("approval_requests").insert({
    request_type: requestType,
    applicant_user_id: userId,
    organization_id: targetOrgId,
    target_entity_type: targetEntityType,
    target_entity_id: applicationId,
    title: `${input.applicantType} Application — ${input.fullName}`,
    reason: `Public registration application (${input.applicantType})`,
    status: "PENDING",
    assigned_reviewer_role: assignedReviewerRole,
  });

  await recordAuditEvent({
    actorUserId: userId,
    actorRole: primaryRole,
    organizationId: targetOrgId,
    action: "REGISTRATION_SUBMITTED",
    resourceType: targetEntityType,
    resourceId: applicationId,
    details: { applicantType: input.applicantType },
  });

  return NextResponse.json(
    {
      success: true,
      applicationId,
      accountStatus: "PENDING_EMAIL",
      message: "Account created. Please verify your email address to submit your application for approval.",
    },
    { status: 201 }
  );
}
