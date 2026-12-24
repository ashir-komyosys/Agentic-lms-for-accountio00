import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/audit/logger";
import { appendDemoAuditLog, getDemoStore, isDemoAccountSelectorVisible, isDemoModeRuntimeActive } from "@/lib/demo/store";

const baseRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(10, "Password must be at least 10 characters."),
  fullName: z.string().trim().min(2).max(255),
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
  policyConsent: z.literal(true, { error: "You must consent to Accountio academic policies." }),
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

  if (isDemoModeRuntimeActive()) return NextResponse.json({ error: "DEMO_DISABLED" }, { status: 503 });
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  if (input.applicantType === "STUDENT" && input.isIndependent === Boolean(input.organizationId)) {
    return NextResponse.json({ error: "INVALID_ORGANIZATION" }, { status: 400 });
  }
  if (input.organizationId) {
    const { data, error } = await supabase.from("organizations").select("id").eq("id", input.organizationId).maybeSingle();
    if (error || !data) return NextResponse.json({ error: "INVALID_ORGANIZATION" }, { status: 422 });
  }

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
        message: signUpError?.message || "Unable to create user account.",
      },
      { status: 400 }
    );
  }

  // Supabase Auth returns an empty identities array when the email is already registered
  // (to prevent enumeration when email confirmation is enabled).
  if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
    return NextResponse.json(
      {
        error: "EMAIL_ALREADY_REGISTERED",
        message: "An account with this email already exists. Sign in or reset your password instead.",
      },
      { status: 409 }
    );
  }

  const { email, password, ...form } = input;
  void password;
  const { data: applicationId, error } = await admin.rpc("register_application", {
    p_user: signUpData.user.id, p_email: email.toLowerCase(), p_form: form,
  });
  if (error || !applicationId) {
    if (error?.code === "23505") {
      return NextResponse.json(
        {
          error: "EMAIL_ALREADY_REGISTERED",
          message: "An account with this email already exists. Sign in or reset your password instead.",
        },
        { status: 409 }
      );
    }
    if (error?.code === "P0002") {
      if (!signUpData.user.email_confirmed_at) {
        await admin.auth.admin.deleteUser(signUpData.user.id).catch(() => undefined);
      }
      return NextResponse.json(
        {
          error: "ORGANIZATION_UNAVAILABLE",
          message: "The selected university or institute is not active. Please choose another organization.",
        },
        { status: 422 }
      );
    }
    if (!signUpData.user.email_confirmed_at) {
      await admin.auth.admin.deleteUser(signUpData.user.id).catch(() => undefined);
    }
    return NextResponse.json({
      error: "APPLICATION_FAILED",
      message:
        error?.code === "42501"
          ? "This email already has an active invitation or cannot be registered publicly. Check your email or contact support."
          : "Your application could not be saved. Please try again or contact support.",
    }, { status: 409 });
  }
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
