import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "./server";

type AcademicFunction = "academic_permissions" | "academic_courses" | "academic_curriculum" | "academic_batches" | "academic_enrollments"
  | "academic_reports" | "academic_quizzes" | "academic_assignments" | "academic_resources" | "academic_schedules" | "academic_attendance" | "academic_roadmap" | "academic_application";
export interface CourseScope {
  owner_organization_id: string | null;
  source_course_id: string | null;
  ownerName: string | null;
  canEdit: boolean;
  canPublish: boolean;
  canAuthor: boolean;
}

const validation: Record<string, string> = {
  REPORT_TOO_LARGE: "Narrow your filters to export at most 5,000 rows.",
  QUESTION_IN_USE: "This question belongs to a quiz. Duplicate it to make changes.",
  QUIZ_UNAVAILABLE: "Check the quiz availability window and remaining attempts.",
  DEADLINE_PASSED: "The submission deadline has passed. Contact your teacher for help.",
  INVALID_CLASS_TIME: "Choose a time within the active batch dates.",
  CLASS_UNAVAILABLE: "Start attendance during a scheduled class. Check whether another session is already open.",
  COURSE_NOT_READY: "Keep at least one published lecture in a published course.",
  LECTURE_NOT_READY: "Add at least 20 characters of lecture content before publishing.",
  COURSE_NOT_PUBLISHED: "Choose a published course.",
  CHOOSE_ORGANIZATION: "Select the student's institution for this enrollment.",
  BATCH_UNAVAILABLE: "Select an active or planned batch.",
  BATCH_FULL: "No seats remain for this enrollment.",
  ALLOCATION_IN_USE: "This institution is already in use by the batch.",
  TEACHER_IN_USE: "Reassign upcoming classes and close attendance before removing a teacher.",
  TEACHER_NOT_ACTIVE: "Choose active teachers authorized for this batch.",
  MODULE_IN_USE: "Archive the published lectures before archiving their module.",
  MODULE_HAS_PUBLISHED: "Unpublish all lectures in this module before deleting it.",
  MODULE_NOT_EMPTY_IN_USE: "A lecture in this module has student progress, classes, assignments, or quizzes and cannot be deleted.",
  LECTURE_PUBLISHED: "Unpublish this lecture to draft before deleting it.",
  LECTURE_IN_USE: "This lecture is referenced by student progress, classes, assignments, or quizzes and cannot be deleted.",
  COURSE_ACTIVE: "Archive or unpublish this course before deleting it permanently.",
  COURSE_IN_USE: "This course has batches, enrollments, or certificates and cannot be deleted. Archive it instead.",
  CANNOT_REORDER: "Cannot move this module further in that direction.",
  INVALID_PREREQUISITE: "Choose an earlier lecture in this course. Published lessons require published prerequisites.",
};

export async function academicRequest(context: ServerAuthContext, name: AcademicFunction, payload: Record<string, unknown>, status = 200) {
  const expected = name === "academic_application" ? "INFO_REQUESTED" : "ACTIVE";
  if (context.mode !== "supabase" || context.accountStatus !== expected || !context.emailVerified)
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { data, error } = await createSupabaseAdminClient().rpc(name, { actor: context.userId, payload });
  if (!error && data) return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
  const code = error?.code;
  const reason = error?.message ?? "";
  if (code === "42501") return NextResponse.json({ error: "FORBIDDEN", message: "You don’t have access to this operation." }, { status: 403 });
  if (code === "P0002") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (reason === "FILE_TOO_LARGE") return NextResponse.json({ error: reason, message: "The file exceeds the course upload limit." }, { status: 413 });
  if (reason === "SCHEDULE_CONFLICT") return NextResponse.json({ error: reason, message: "The teacher, batch or room is already booked. No changes were made." }, { status: 409 });
  if (code === "23505" || code === "40001") return NextResponse.json({
    error: "CONFLICT", message: code === "23505" ? "This record or number already exists." : "The record has changed. Refresh and try again."
  }, { status: 409 });
  if (reason === "LECTURE_LOCKED") return NextResponse.json({ error: "LECTURE_LOCKED", message: "Complete the prerequisites first." }, { status: 423 });
  if (Object.hasOwn(validation, reason)) return NextResponse.json({ error: reason, message: validation[reason] }, { status: 422 });
  if (code === "23514" || code === "23503" || code?.startsWith("22")) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
  console.error("[academicRequest]", name, code, reason);
  return NextResponse.json({ error: "ACADEMIC_SERVICE_UNAVAILABLE", message: "Academic records are temporarily unavailable." }, { status: 503 });
}
