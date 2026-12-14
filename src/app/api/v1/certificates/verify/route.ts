import { NextResponse } from "next/server";
import { checkIntegrationReadiness, isMockDataEnabled } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getDemoStore } from "@/lib/demo/store";

/**
 * Public Certificate Verification API.
 * Strictly exposes ONLY public certificate validity metadata — NEVER private grades or student emails/records.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code")?.trim().toUpperCase();

  if (!code || code.length < 6) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Provide a valid certificate verification code." },
      { status: 400 }
    );
  }

  if (isMockDataEnabled()) {
    const certificate = getDemoStore().certificates.find((item) => item.verificationCode.toUpperCase() === code);
    if (!certificate) return NextResponse.json({ valid: false, status: "NOT_FOUND", message: "No certificate found with that ID." }, { status: 404 });
    const valid = ["ISSUED", "ALLOCATED", "DISTRIBUTED"].includes(certificate.status) && !certificate.revokedAt;
    return NextResponse.json({ valid, certificate: { verificationCode: certificate.verificationCode, recipientName: certificate.studentNameSnapshot, organizationName: certificate.organizationNameSnapshot, courseTitle: certificate.courseTitleSnapshot, duration: certificate.durationLabel, trainingHours: certificate.trainingHours, completionDate: certificate.completionDate, status: certificate.status, issuedBy: "Accountio AI Academy", issuedAt: certificate.issuedAt, revokedAt: certificate.revokedAt }, simulated: true });
  }

  const readiness = checkIntegrationReadiness();
  if (!readiness.supabaseAdminConfigured) {
    return NextResponse.json(
      { error: "SERVICE_UNAVAILABLE", message: "Certificate registry is not configured." },
      { status: 503 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: cert } = await admin
    .from("certificates")
    .select(
      "verification_code, student_name_snapshot, organization_name_snapshot, course_title_snapshot, duration_label, training_hours, completion_date, status, issued_at, revoked_at"
    )
    .eq("verification_code", code)
    .maybeSingle();

  if (!cert) {
    return NextResponse.json({ valid: false, status: "NOT_FOUND", message: "No certificate found with that ID." }, { status: 404 });
  }

  const isIssuedAndActive = ["ISSUED", "ALLOCATED", "DISTRIBUTED"].includes(cert.status) && !cert.revoked_at;

  return NextResponse.json({
    valid: isIssuedAndActive,
    certificate: {
      verificationCode: cert.verification_code,
      recipientName: cert.student_name_snapshot,
      organizationName: cert.organization_name_snapshot,
      courseTitle: cert.course_title_snapshot,
      duration: cert.duration_label,
      trainingHours: cert.training_hours,
      completionDate: cert.completion_date,
      status: cert.status,
      issuedBy: "Accountio AI Academy",
      issuedAt: cert.issued_at,
      revokedAt: cert.revoked_at,
    },
  });
}
