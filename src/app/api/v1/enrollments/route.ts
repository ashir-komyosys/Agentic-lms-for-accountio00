import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { recordAuditEvent } from "@/lib/audit/logger";

const enrollmentSchema = z.object({ batchId: z.string().uuid(), studentId: z.string().uuid() });

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!authorizeAction(context, "enrollments.manage").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    return NextResponse.json({ mode: "demo_mock", enrollments: store.enrollments, batches: store.batches, students: store.users.filter((u) => u.primaryRole === "STUDENT" && u.accountStatus === "ACTIVE").map(({ id, fullName, email, organizationId }) => ({ id, fullName, email, organizationId })), canManage: true });
  }
  const admin = createSupabaseAdminClient();
  const [enrollments, batches, students] = await Promise.all([
    admin.from("enrollments").select("id, batch_id, course_id, student_id, organization_id, status, enrolled_at").order("enrolled_at", { ascending: false }),
    admin.from("batches").select("id, code, name, course_id, status, batch_organizations(organization_id)").in("status", ["ACTIVE", "PLANNED"]).order("name"),
    admin.from("user_profiles").select("id, full_name, email, organization_memberships!organization_memberships_user_id_fkey(organization_id,status,membership_role)").eq("primary_role_code", "STUDENT").eq("account_status", "ACTIVE").eq("email_verified",true).is("archived_at",null).order("full_name"),
  ]);
  const error = enrollments.error ?? batches.error ?? students.error;
  if (error) return NextResponse.json({ error: "QUERY_FAILED", message: error.message }, { status: 500 });
  return NextResponse.json({ enrollments: enrollments.data ?? [], batches: batches.data ?? [], students: students.data ?? [], canManage: true });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!authorizeAction(context, "enrollments.manage").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = enrollmentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { batchId, studentId } = parsed.data;
  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const batch = store.batches.find((item) => item.id === batchId && ["ACTIVE", "PLANNED"].includes(item.status));
    const student = store.users.find((item) => item.id === studentId && item.primaryRole === "STUDENT" && item.accountStatus === "ACTIVE");
    if (!batch) return NextResponse.json({ error: "BATCH_UNAVAILABLE" }, { status: 422 });
    if (!student) return NextResponse.json({ error: "STUDENT_UNAVAILABLE" }, { status: 422 });
    if (student.organizationId && !batch.organizationIds.includes(student.organizationId)) return NextResponse.json({ error: "ORGANIZATION_NOT_ALLOCATED" }, { status: 422 });
    if (store.enrollments.some((item) => item.batchId === batchId && item.studentId === studentId)) return NextResponse.json({ error: "ALREADY_ENROLLED" }, { status: 409 });
    const enrollment = { id: crypto.randomUUID(), batchId, courseId: batch.courseId, studentId, organizationId: student.organizationId, status: "ACTIVE" as const };
    store.enrollments.unshift(enrollment);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "STUDENT_ENROLLED", resourceType: "enrollments", resourceId: enrollment.id, details: { batchId, studentId } });
    return NextResponse.json({ mode: "demo_mock", enrollment }, { status: 201 });
  }
  const admin = createSupabaseAdminClient();
  const [batchResult, studentResult] = await Promise.all([
    admin.from("batches").select("id, course_id, batch_organizations(organization_id)").eq("id", batchId).in("status", ["ACTIVE", "PLANNED"]).maybeSingle(),
    admin.from("user_profiles").select("id, organization_memberships!organization_memberships_user_id_fkey(organization_id,status,membership_role)").eq("id", studentId).eq("primary_role_code", "STUDENT").eq("account_status", "ACTIVE").eq("email_verified",true).is("archived_at",null).maybeSingle(),
  ]);
  if (batchResult.error || studentResult.error) return NextResponse.json({ error: "QUERY_FAILED", message: batchResult.error?.message ?? studentResult.error?.message }, { status: 500 });
  if (!batchResult.data) return NextResponse.json({ error: "BATCH_UNAVAILABLE" }, { status: 422 });
  if (!studentResult.data) return NextResponse.json({ error: "STUDENT_UNAVAILABLE" }, { status: 422 });
  const orgIds = (batchResult.data.batch_organizations ?? []).map((allocation: { organization_id: string }) => allocation.organization_id);
  const memberships = studentResult.data.organization_memberships.filter(m => m.membership_role === "STUDENT");
  const matches = memberships.filter(m => m.status === "ACTIVE" && orgIds.includes(m.organization_id));
  const organizationId = matches[0]?.organization_id ?? null;
  if (memberships.length && matches.length !== 1) return NextResponse.json({ error: "ORGANIZATION_NOT_ALLOCATED" }, { status: 422 });
  const { data, error } = await admin.from("enrollments").insert({ batch_id: batchId, course_id: batchResult.data.course_id, student_id: studentId, organization_id: organizationId, status: "ACTIVE", enrolled_by: context.userId }).select("id, batch_id, course_id, student_id, organization_id, status").single();
  if (error?.code === "23505") return NextResponse.json({ error: "ALREADY_ENROLLED" }, { status: 409 });
  if (error) return NextResponse.json({ error: "ENROLLMENT_CREATE_FAILED", message: error.message }, { status: 500 });
  await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole, action: "STUDENT_ENROLLED", resourceType: "enrollments", resourceId: data.id, details: { batchId, studentId } });
  return NextResponse.json({ enrollment: data }, { status: 201 });
}
