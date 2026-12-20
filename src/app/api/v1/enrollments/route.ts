import { academicRequest } from "@/lib/supabase/academic";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";

const enrollmentSchema = z.object({ batchId: z.string().uuid(), studentId: z.string().uuid(), organizationId: z.uuid().nullable().optional() });

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    const filter = z.object({ offset: z.coerce.number().int().min(0).max(1000000).optional(), search: z.string().trim().max(160).optional(), batchId: z.uuid().optional(), status: z.string().max(20).optional() })
      .safeParse(request ? Object.fromEntries(new URL(request.url).searchParams) : {});
    if (!filter.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    return academicRequest(context, "academic_enrollments", { action: "list", ...filter.data });
  }
  if (!authorizeAction(context, "enrollments.manage").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const store = getDemoStore();
  return NextResponse.json({ mode: "demo_mock", enrollments: store.enrollments, batches: store.batches, students: store.users.filter((u) => u.primaryRole === "STUDENT" && u.accountStatus === "ACTIVE").map(({ id, fullName, email, organizationId }) => ({ id, fullName, email, organizationId })), canManage: true });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    const parsed = enrollmentSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    return academicRequest(context, "academic_enrollments", { ...parsed.data, action: "enroll" }, 201);
  }
  if (!authorizeAction(context, "enrollments.manage").allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = enrollmentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { batchId, studentId } = parsed.data;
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

export async function PATCH(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAVAILABLE" }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  const parsed = z.object({ action: z.enum(["withdraw","restore"]), enrollmentId: z.uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
  return academicRequest(context, "academic_enrollments", parsed.data);
}
