import { academicRequest } from "@/lib/supabase/academic";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import { resolveEffectivePolicy } from "@/lib/policy/engine";
import type { DemoQuestion, DemoQuizAttempt } from "@/lib/demo/types";

const questionFields = z.object({ courseId: z.string().uuid(), topic: z.string().trim().min(2).max(100), difficulty: z.enum(["EASY", "MEDIUM", "HARD"]), questionType: z.enum(["SINGLE_MCQ", "MULTIPLE_MCQ", "TRUE_FALSE", "NUMERICAL", "SHORT_ANSWER", "SUBJECTIVE", "CODING"]), prompt: z.string().trim().min(5).max(10000), marks: z.number().positive().max(1000), options: z.array(z.object({ key: z.string().min(1).max(10), text: z.string().min(1).max(500), isCorrect: z.boolean() })).max(20).default([]), correctAnswer: z.string().max(1000).default(""), explanation: z.string().max(3000).default(""), learningObjective: z.string().max(300).default("") });
const questionSchema = questionFields.extend({ action: z.literal("create_question") });
const editQuestionSchema = questionFields.extend({ action: z.literal("edit_question"), questionId: z.string().uuid() });
const questionOperationSchema = z.object({ action: z.enum(["duplicate_question", "archive_question"]), questionId: z.string().uuid() });
const quizSchema = z.object({ action: z.literal("create_quiz"), courseId: z.string().uuid(), lectureId: z.string().uuid(), batchId: z.string().uuid(), title: z.string().trim().min(3).max(160), instructions: z.string().max(5000).default(""), timeLimitMinutes: z.number().int().min(1).max(600), passingPercentage: z.number().min(0).max(100).optional(), maxAttempts: z.number().int().min(1).max(100).optional(), isMandatory: z.boolean(), questionIds: z.array(z.string().uuid()).min(1).max(100) });
const updateQuizSchema = z.object({ action: z.literal("update_quiz"), quizId: z.string().uuid(), title: z.string().trim().min(3).max(160).optional(), instructions: z.string().max(5000).optional(), timeLimitMinutes: z.number().int().min(1).max(600).optional(), passingPercentage: z.number().min(0).max(100).optional(), maxAttempts: z.number().int().min(1).max(100).optional(), isMandatory: z.boolean().optional() });
const directResetSchema = z.object({ action: z.literal("direct_reset"), quizId: z.string().uuid(), studentId: z.string().uuid(), grantedAttempts: z.number().int().min(1).max(20).default(1), reason: z.string().trim().min(5).max(500) });
const attemptSchema = z.object({ action: z.literal("start_attempt"), quizId: z.string().uuid() });
const resumeAttemptSchema = z.object({ action: z.literal("resume_attempt"), attemptId: z.string().uuid() });
const saveAnswersSchema = z.object({ action: z.literal("save_answers"), attemptId: z.string().uuid(), answers: z.record(z.string(), z.string().max(5000)) });
const gradeAttemptSchema = z.object({ action: z.literal("grade_attempt"), attemptId: z.string().uuid(), scores: z.record(z.string(), z.number().nonnegative()), feedback: z.string().trim().min(1).max(5000) });
const submitSchema = z.object({ action: z.literal("submit_attempt"), attemptId: z.string().uuid(), answers: z.record(z.string(), z.string().max(5000)) });
const resetSchema = z.object({ action: z.literal("request_reset"), quizId: z.string().uuid(), reason: z.string().trim().min(10).max(2000) });
const bodySchema = z.discriminatedUnion("action", [questionSchema, editQuestionSchema, questionOperationSchema.extend({ action: z.literal("duplicate_question") }), questionOperationSchema.extend({ action: z.literal("archive_question") }), quizSchema, updateQuizSchema, directResetSchema, attemptSchema, resumeAttemptSchema, saveAnswersSchema, gradeAttemptSchema, submitSchema, resetSchema]);

const liveSchema = z.union([
  quizSchema.extend({ status: z.enum(["DRAFT", "PUBLISHED"]).default("PUBLISHED"),
    availableFrom: z.string().datetime().optional(), availableUntil: z.string().datetime().optional() }).strict(),
  z.object({ action: z.enum(["publish_quiz", "archive_quiz"]), quizId: z.string().uuid() }),
  bodySchema.refine((body) => body.action !== "create_quiz"),
]);

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: errorCode ?? "UNAUTHENTICATED" }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  if (context.mode !== "demo_mock") return academicRequest(context, "academic_quizzes", { action: "list" });
  const store = getDemoStore();
  const visibleBatchIds = new Set(store.batches.filter((batch) => {
    if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN") return true;
    if (context.primaryRole === "TEACHER") return batch.teacherIds.includes(context.userId);
    if (context.primaryRole === "STUDENT") return store.enrollments.some((enrollment) => enrollment.batchId === batch.id && enrollment.studentId === context.userId && enrollment.status === "ACTIVE");
    return batch.organizationIds.includes(context.assignedRoles[0]?.organizationId ?? "");
  }).map((batch) => batch.id));
  const visibleCourseIds = new Set(store.batches.filter((batch) => visibleBatchIds.has(batch.id)).map((batch) => batch.courseId));
  const quizzes = store.quizzes.filter((quiz) => quiz.batchId ? visibleBatchIds.has(quiz.batchId) : visibleCourseIds.has(quiz.courseId)).map((quiz) => {
    const q = quiz as typeof quiz & { passingPercentage?: number; maxAttempts?: number };
    const maximumAttempts = q.maxAttempts ?? Number(resolveEffectivePolicy("quiz.max_attempts", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: quiz.courseId, userId: context.userId }).value);
    const passingPercentage = q.passingPercentage ?? Number(resolveEffectivePolicy("quiz.passing_percentage", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: quiz.courseId, userId: context.userId }).value);
    const additionalAttempts = store.quizAttemptGrants.filter((item) => item.quizId === quiz.id && item.studentId === context.userId).reduce((sum, item) => sum + item.grantedAttempts, 0);
    return { ...quiz, passingPercentage, maxAttempts: maximumAttempts, effectiveAttemptLimit: maximumAttempts + additionalAttempts, canManage: context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN" || authorizeAction(context, "quizzes.create").allowed, canManageSettings: context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "quizzes.settings.manage").allowed };
  });
  const quizIds = new Set(quizzes.map((quiz) => quiz.id));
  const userMap = new Map(store.users.map((u) => [u.id, u]));
  const attempts = store.quizAttempts.filter((attempt) => quizIds.has(attempt.quizId) && (context.primaryRole !== "STUDENT" || attempt.studentId === context.userId)).map((attempt) => {
    const quiz = store.quizzes.find((item) => item.id === attempt.quizId);
    const student = userMap.get(attempt.studentId);
    const questions = context.primaryRole === "STUDENT" ? undefined : (quiz?.questionIds ?? []).map((id) => store.questions.find((question) => question.id === id)).filter((question): question is DemoQuestion => Boolean(question)).map((question) => ({ id: question.id, prompt: question.prompt, questionType: question.questionType, marks: question.marks, answer: attempt.answers[question.id] ?? "" }));
    return { ...attempt, studentName: student?.fullName ?? null, studentEmail: student?.email ?? null, scorePercentage: attempt.status === "GRADED" ? attempt.scorePercentage : null, earnedMarks: attempt.status === "GRADED" ? attempt.earnedMarks : null, passed: attempt.status === "GRADED" ? attempt.passed : null, quizTitle: quiz?.title ?? "Quiz", ...(questions ? { questions } : {}) };
  });
  const questions = context.primaryRole === "TEACHER" || context.primaryRole === "ADMIN" || context.primaryRole === "SUPER_ADMIN" ? store.questions.filter((question) => question.status !== "ARCHIVED" && visibleCourseIds.has(question.courseId)) : [];
  const canManageSettings = context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "quizzes.settings.manage").allowed;
  const canReset = context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "quizzes.reset.approve").allowed;
  return NextResponse.json({ quizzes, questions, attempts, canManageSettings, canReset, courses: store.courses.filter((course) => visibleCourseIds.has(course.id)), batches: store.batches.filter((batch) => visibleBatchIds.has(batch.id)), lectures: store.lectures.filter((lecture) => visibleCourseIds.has(lecture.courseId)), source: "demo_mock" });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: errorCode ?? "UNAUTHENTICATED" }, { status: errorCode === "NOT_CONFIGURED" ? 503 : 401 });
  if (context.mode !== "demo_mock") {
    const parsed = liveSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    return academicRequest(context, "academic_quizzes", parsed.data, ["create_question","duplicate_question","create_quiz","start_attempt","request_reset"].includes(parsed.data.action) ? 201 : 200);
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;
  const store = getDemoStore();

  if (data.action === "create_question" || data.action === "edit_question") {
    const decision = authorizeAction(context, "quizzes.create");
    if (!decision.allowed) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    if (!store.courses.some((course) => course.id === data.courseId)) return NextResponse.json({ error: "NOT_FOUND", message: "Course not found." }, { status: 404 });
    const managesCourse = context.primaryRole === "SUPER_ADMIN" || (context.primaryRole === "ADMIN" && store.batches.some((batch) => batch.courseId === data.courseId && batch.organizationIds.includes(context.assignedRoles[0]?.organizationId ?? ""))) || (context.primaryRole === "TEACHER" && store.batches.some((batch) => batch.courseId === data.courseId && batch.teacherIds.includes(context.userId)));
    if (!managesCourse) return NextResponse.json({ error: "FORBIDDEN", message: "You do not have an assigned class for this course." }, { status: 403 });
    if (["SINGLE_MCQ", "MULTIPLE_MCQ", "TRUE_FALSE"].includes(data.questionType) && !data.options.length) return NextResponse.json({ error: "OPTIONS_REQUIRED" }, { status: 422 });
    if (data.questionType === "TRUE_FALSE" && (data.options.length !== 2 || data.options.filter((option) => option.isCorrect).length !== 1)) return NextResponse.json({ error: "ANSWER_KEY_INVALID" }, { status: 422 });
    if (data.questionType === "SINGLE_MCQ" && data.options.filter((option) => option.isCorrect).length !== 1) return NextResponse.json({ error: "ANSWER_KEY_INVALID" }, { status: 422 });
    if (data.questionType === "MULTIPLE_MCQ" && !data.options.some((option) => option.isCorrect)) return NextResponse.json({ error: "ANSWER_KEY_INVALID" }, { status: 422 });
    if (data.questionType === "NUMERICAL" && !data.correctAnswer.trim()) return NextResponse.json({ error: "ANSWER_KEY_REQUIRED" }, { status: 422 });
    let question: DemoQuestion;
    if (data.action === "edit_question") {
      const existing = store.questions.find((item) => item.id === data.questionId);
      if (!existing) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      if (existing.courseId !== data.courseId) return NextResponse.json({ error: "RELATIONSHIP_IMMUTABLE" }, { status: 422 });
      if (store.quizzes.some((quiz) => quiz.status === "PUBLISHED" && quiz.questionIds.includes(existing.id))) return NextResponse.json({ error: "QUESTION_IN_USE", message: "Duplicate this question before changing content used by a published quiz." }, { status: 409 });
      const { action: _action, questionId: _questionId, ...fields } = data; void _action; void _questionId;
      Object.assign(existing, { ...fields, status: existing.status ?? "ACTIVE" }); question = existing;
    } else {
      const { action: _action, ...fields } = data; void _action;
      question = { id: crypto.randomUUID(), ...fields, reviewStatus: "APPROVED", status: "ACTIVE" };
      store.questions.unshift(question);
    }
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: data.action === "edit_question" ? "QUESTION_UPDATED" : "QUESTION_CREATED", resourceType: "question", resourceId: question.id, details: { topic: question.topic, type: question.questionType } });
    return NextResponse.json({ question }, { status: data.action === "edit_question" ? 200 : 201 });
  }

  if (data.action === "duplicate_question" || data.action === "archive_question") {
    const decision = authorizeAction(context, "quizzes.create"); if (!decision.allowed) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    const question = store.questions.find((item) => item.id === data.questionId);
    if (!question) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const managesCourse = context.primaryRole === "SUPER_ADMIN" || (context.primaryRole === "ADMIN" && store.batches.some((batch) => batch.courseId === question.courseId && batch.organizationIds.includes(context.assignedRoles[0]?.organizationId ?? ""))) || (context.primaryRole === "TEACHER" && store.batches.some((batch) => batch.courseId === question.courseId && batch.teacherIds.includes(context.userId)));
    if (!managesCourse) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (data.action === "duplicate_question") {
      const copy: DemoQuestion = { ...question, id: crypto.randomUUID(), prompt: `${question.prompt} (copy)`, status: "ACTIVE" };
      store.questions.unshift(copy); appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "QUESTION_DUPLICATED", resourceType: "question", resourceId: copy.id, details: { sourceQuestionId: question.id } });
      return NextResponse.json({ question: copy }, { status: 201 });
    }
    question.status = "ARCHIVED"; appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "QUESTION_ARCHIVED", resourceType: "question", resourceId: question.id, details: { topic: question.topic } });
    return NextResponse.json({ question });
  }

  if (data.action === "create_quiz") {
    const decision = authorizeAction(context, "quizzes.create");
    if (!decision.allowed) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    const { courseId, lectureId, batchId, questionIds } = data;
    const batch = store.batches.find((item) => item.id === batchId);
    const lecture = store.lectures.find((item) => item.id === lectureId);
    if (!batch || !lecture || batch.courseId !== courseId || lecture.courseId !== courseId || questionIds.some((id) => !store.questions.some((question) => question.id === id && question.courseId === courseId && question.status !== "ARCHIVED"))) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    if (context.primaryRole === "TEACHER" && !batch.teacherIds.includes(context.userId)) return NextResponse.json({ error: "FORBIDDEN", message: "You are not assigned to the selected batch." }, { status: 403 });
    const quiz = {
      id: crypto.randomUUID(),
      courseId,
      lectureId,
      batchId,
      title: data.title,
      instructions: data.instructions,
      isMandatory: data.isMandatory,
      timeLimitMinutes: data.timeLimitMinutes,
      ...(data.passingPercentage !== undefined ? { passingPercentage: data.passingPercentage } : {}),
      ...(data.maxAttempts !== undefined ? { maxAttempts: data.maxAttempts } : {}),
      questionIds,
      status: "PUBLISHED" as const,
    };
    store.quizzes.unshift(quiz);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "QUIZ_PUBLISHED", resourceType: "quiz", resourceId: quiz.id, details: { batchId, questionCount: questionIds.length } });
    return NextResponse.json({ quiz }, { status: 201 });
  }

  if (data.action === "update_quiz") {
    const decision = authorizeAction(context, "quizzes.settings.manage");
    if (context.primaryRole !== "SUPER_ADMIN" && !decision.allowed) {
      return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    }
    const quiz = store.quizzes.find((item) => item.id === data.quizId) as (typeof store.quizzes[number] & { passingPercentage?: number; maxAttempts?: number }) | undefined;
    if (!quiz) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (data.title !== undefined) quiz.title = data.title;
    if (data.instructions !== undefined) quiz.instructions = data.instructions;
    if (data.timeLimitMinutes !== undefined) quiz.timeLimitMinutes = data.timeLimitMinutes;
    if (data.passingPercentage !== undefined) quiz.passingPercentage = data.passingPercentage;
    if (data.maxAttempts !== undefined) quiz.maxAttempts = data.maxAttempts;
    if (data.isMandatory !== undefined) quiz.isMandatory = data.isMandatory;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "QUIZ_SETTINGS_UPDATED", resourceType: "quiz", resourceId: quiz.id, details: { timeLimitMinutes: quiz.timeLimitMinutes, passingPercentage: quiz.passingPercentage, maxAttempts: quiz.maxAttempts } });
    return NextResponse.json({ quiz });
  }

  if (data.action === "direct_reset") {
    const decision = authorizeAction(context, "quizzes.reset.approve");
    if (context.primaryRole !== "SUPER_ADMIN" && !decision.allowed) {
      return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    }
    const quiz = store.quizzes.find((item) => item.id === data.quizId);
    if (!quiz) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    store.quizAttemptGrants.unshift({ quizId: quiz.id, studentId: data.studentId, grantedAttempts: data.grantedAttempts, reason: data.reason });
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "QUIZ_DIRECT_RESET", resourceType: "quiz", resourceId: quiz.id, details: { studentId: data.studentId, grantedAttempts: data.grantedAttempts, reason: data.reason } });
    return NextResponse.json({ grantedAttempts: data.grantedAttempts });
  }

  if (data.action === "start_attempt") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const quiz = store.quizzes.find((item) => item.id === data.quizId && item.status !== "DRAFT" && item.status !== "ARCHIVED");
    if (!quiz) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (quiz.batchId && !store.enrollments.some((item) => item.studentId === context.userId && item.batchId === quiz.batchId && item.status === "ACTIVE")) return NextResponse.json({ error: "FORBIDDEN", message: "You are not enrolled in this quiz's batch." }, { status: 403 });
    const progression = evaluateDemoLectureProgression(store, context.userId, quiz.courseId).find((item) => item.lecture.id === quiz.lectureId);
    if (!progression?.unlocked) return NextResponse.json({ error: "LECTURE_LOCKED", message: progression?.lockReasons.join(" ") ?? "This lecture is locked." }, { status: 423 });
    const quizOverrides = quiz as typeof quiz & { passingPercentage?: number; maxAttempts?: number };
    const maxAttempts = quizOverrides.maxAttempts ?? Number(resolveEffectivePolicy("quiz.max_attempts", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: quiz.courseId, userId: context.userId }).value);
    const granted = store.quizAttemptGrants.filter((item) => item.quizId === quiz.id && item.studentId === context.userId).reduce((sum, item) => sum + item.grantedAttempts, 0);
    const priorAttempts = store.quizAttempts.filter((item) => item.quizId === quiz.id && item.studentId === context.userId);
    if (priorAttempts.some((item) => item.status === "IN_PROGRESS")) return NextResponse.json({ error: "ATTEMPT_IN_PROGRESS" }, { status: 409 });
    if (priorAttempts.length >= maxAttempts + granted) return NextResponse.json({ error: "ATTEMPTS_EXHAUSTED", attemptsUsed: priorAttempts.length, maxAttempts: maxAttempts + granted }, { status: 429 });
    const questions = quiz.questionIds.map((id) => store.questions.find((question) => question.id === id)).filter((question): question is DemoQuestion => Boolean(question));
    const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
    const passingPercentageSnapshot = quizOverrides.passingPercentage ?? Number(resolveEffectivePolicy("quiz.passing_percentage", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: quiz.courseId, userId: context.userId }).value);
    const attempt: DemoQuizAttempt = { id: crypto.randomUUID(), quizId: quiz.id, studentId: context.userId, organizationId: context.assignedRoles[0]?.organizationId ?? null, attemptNumber: priorAttempts.length + 1, status: "IN_PROGRESS", totalMarks, earnedMarks: 0, scorePercentage: 0, passingPercentageSnapshot, passed: false, startedAt: new Date().toISOString(), submittedAt: null, answers: {} };
    store.quizAttempts.unshift(attempt);
    const safeQuestions = questions.map((question) => {
      const safeQuestion = { ...question, options: question.options.map(({ key, text }) => ({ key, text })) };
      delete (safeQuestion as Partial<DemoQuestion>).correctAnswer;
      delete (safeQuestion as Partial<DemoQuestion>).explanation;
      return safeQuestion;
    });
    return NextResponse.json({ attempt, questions: safeQuestions, maxAttempts: maxAttempts + granted }, { status: 201 });
  }

  if (data.action === "grade_attempt") {
    if (!["TEACHER", "ADMIN", "SUPER_ADMIN"].includes(context.primaryRole)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const attempt = store.quizAttempts.find((item) => item.id === data.attemptId);
    if (!attempt || attempt.status !== "SUBMITTED") return NextResponse.json({ error: "ATTEMPT_NOT_READY" }, { status: 409 });
    const quiz = store.quizzes.find((item) => item.id === attempt.quizId);
    const batch = quiz?.batchId ? store.batches.find((item) => item.id === quiz.batchId) : null;
    if (!quiz || !batch) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    const decision = authorizeAction(context, "quizzes.grade", { organizationId: attempt.organizationId, teacherBatchAssigned: context.primaryRole !== "TEACHER" || batch.teacherIds.includes(context.userId) });
    if (!decision.allowed || (context.primaryRole === "ADMIN" && !batch.organizationIds.includes(context.assignedRoles[0]?.organizationId ?? ""))) return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    const questions = quiz.questionIds.map((id) => store.questions.find((question) => question.id === id)).filter((question): question is DemoQuestion => Boolean(question));
    const reviewQuestions = questions.filter((question) => ["SUBJECTIVE", "CODING", "SHORT_ANSWER"].includes(question.questionType));
    const expectedIds = new Set(reviewQuestions.map((question) => question.id));
    if (Object.keys(data.scores).length !== expectedIds.size || Object.keys(data.scores).some((id) => !expectedIds.has(id))) return NextResponse.json({ error: "RUBRIC_MISMATCH", message: "Provide a score for every written or coding response only." }, { status: 422 });
    if (reviewQuestions.some((question) => data.scores[question.id] > question.marks)) return NextResponse.json({ error: "INVALID_GRADE" }, { status: 422 });
    const reviewedMarks = Object.values(data.scores).reduce((sum, score) => sum + score, 0);
    const earnedMarks = attempt.earnedMarks + reviewedMarks;
    const scorePercentage = attempt.totalMarks ? Math.round(earnedMarks / attempt.totalMarks * 10000) / 100 : 0;
    attempt.earnedMarks = earnedMarks; attempt.scorePercentage = scorePercentage; attempt.passed = scorePercentage >= attempt.passingPercentageSnapshot; attempt.status = "GRADED"; attempt.teacherFeedback = data.feedback; attempt.reviewedBy = context.userId; attempt.reviewedAt = new Date().toISOString();
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: attempt.organizationId, action: "QUIZ_ATTEMPT_REVIEWED", resourceType: "quiz_attempt", resourceId: attempt.id, details: { quizId: quiz.id, scorePercentage, reviewedQuestionCount: reviewQuestions.length } });
    return NextResponse.json({ attempt, result: { earnedMarks, totalMarks: attempt.totalMarks, scorePercentage, passingPercentage: attempt.passingPercentageSnapshot, passed: attempt.passed } });
  }

  if (data.action === "resume_attempt" || data.action === "save_answers") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const attempt = store.quizAttempts.find((item) => item.id === data.attemptId && item.studentId === context.userId && item.status === "IN_PROGRESS");
    if (!attempt) return NextResponse.json({ error: "ATTEMPT_NOT_FOUND" }, { status: 404 });
    const quiz = store.quizzes.find((item) => item.id === attempt.quizId);
    if (!quiz) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    const remainingSeconds = Math.max(0, quiz.timeLimitMinutes * 60 - Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000));
    if (data.action === "save_answers") {
      if (!remainingSeconds) return NextResponse.json({ error: "TIME_EXPIRED", message: "Quiz time expired; the last saved answers are being submitted." }, { status: 409 });
      attempt.answers = data.answers;
      return NextResponse.json({ saved: true, savedAt: new Date().toISOString() });
    }
    const questions = quiz.questionIds.map((id) => store.questions.find((question) => question.id === id)).filter((question): question is DemoQuestion => Boolean(question)).map((question) => ({ id: question.id, prompt: question.prompt, questionType: question.questionType, marks: question.marks, options: question.options.map(({ key, text }) => ({ key, text })) }));
    return NextResponse.json({ attempt, questions, remainingSeconds });
  }

  if (data.action === "request_reset") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const quiz = store.quizzes.find((item) => item.id === data.quizId);
    if (!quiz) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const attempts = store.quizAttempts.filter((item) => item.quizId === quiz.id && item.studentId === context.userId);
    const maxAttempts = Number(resolveEffectivePolicy("quiz.max_attempts", store.policyVersions, store.policyExceptions, { organizationId: context.assignedRoles[0]?.organizationId, courseId: quiz.courseId, userId: context.userId }).value);
    const grants = store.quizAttemptGrants.filter((item) => item.quizId === quiz.id && item.studentId === context.userId).reduce((sum, item) => sum + item.grantedAttempts, 0);
    if (attempts.length < maxAttempts + grants || attempts.some((item) => item.passed)) return NextResponse.json({ error: "ATTEMPTS_REMAIN", message: "A reset request is available after all allowed attempts are exhausted without passing." }, { status: 409 });
    const existing = store.quizResetRequests.find((item) => item.quizId === quiz.id && item.studentId === context.userId && item.status === "PENDING");
    if (existing) return NextResponse.json({ error: "REQUEST_PENDING", requestId: existing.id }, { status: 409 });
    const orgId = context.assignedRoles[0]?.organizationId ?? null;
    const bestScorePercentage = attempts.reduce((best, item) => Math.max(best, item.scorePercentage), 0);
    const reset = { id: crypto.randomUUID(), quizId: quiz.id, studentId: context.userId, organizationId: orgId, courseId: quiz.courseId, bestScorePercentage, lifetimeAttemptsAtRequest: attempts.length, reason: data.reason, status: "PENDING" as const, additionalAttemptsGranted: null, reviewedBy: null, decisionReason: null, createdAt: new Date().toISOString() };
    store.quizResetRequests.unshift(reset);
    const requestCode = `QR-${Date.now().toString().slice(-8)}`;
    const approval = { id: crypto.randomUUID(), requestCode, requestType: "QUIZ_RESET" as const, applicantUserId: context.userId, organizationId: orgId, targetEntityId: reset.id, title: `Quiz reset: ${quiz.title}`, reason: data.reason, status: "PENDING" as const, assignedReviewerRole: "ORGANIZATION_COORDINATOR" as const, decisionReason: null, decidedBy: null, decidedAt: null, version: 1, createdAt: new Date().toISOString() };
    store.approvalRequests.unshift(approval);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: orgId, action: "QUIZ_RESET_REQUESTED", resourceType: "quiz_reset", resourceId: reset.id, details: { quizId: quiz.id, attempts: attempts.length, bestScorePercentage } });
    return NextResponse.json({ request: reset, approval }, { status: 201 });
  }

  if (data.action !== "submit_attempt") return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  const attempt = store.quizAttempts.find((item) => item.id === data.attemptId && item.studentId === context.userId && item.status === "IN_PROGRESS");
  if (context.primaryRole !== "STUDENT" || !attempt) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const quiz = store.quizzes.find((item) => item.id === attempt.quizId);
  if (!quiz) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
  const questions = quiz.questionIds.map((id) => store.questions.find((question) => question.id === id)).filter((question): question is DemoQuestion => Boolean(question));
  const timeExpired = Date.now() >= new Date(attempt.startedAt).getTime() + quiz.timeLimitMinutes * 60_000;
  const submittedAnswers = timeExpired ? attempt.answers : data.answers;
  let earnedMarks = 0;
  let reviewRequired = false;
  for (const question of questions) {
    const answer = submittedAnswers[question.id]?.trim() ?? "";
    if (["SUBJECTIVE", "CODING", "SHORT_ANSWER"].includes(question.questionType)) { reviewRequired = true; continue; }
    const correct = question.questionType === "MULTIPLE_MCQ"
      ? answer.split(",").map((item) => item.trim()).sort().join(",") === question.options.filter((option) => option.isCorrect).map((option) => option.key).sort().join(",")
      : answer.toLowerCase() === (question.correctAnswer || question.options.find((option) => option.isCorrect)?.key || "").toLowerCase();
    if (correct) earnedMarks += question.marks;
  }
  const scorePercentage = attempt.totalMarks ? Math.round(earnedMarks / attempt.totalMarks * 10000) / 100 : 0;
  const submittedAt = new Date().toISOString();
  attempt.answers = submittedAnswers; attempt.earnedMarks = earnedMarks; attempt.scorePercentage = scorePercentage; attempt.passed = !reviewRequired && scorePercentage >= attempt.passingPercentageSnapshot; attempt.status = reviewRequired ? "SUBMITTED" : "GRADED"; attempt.submittedAt = submittedAt;
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: timeExpired ? "QUIZ_ATTEMPT_AUTO_SUBMITTED" : "QUIZ_ATTEMPT_SUBMITTED", resourceType: "quiz_attempt", resourceId: attempt.id, details: { quizId: quiz.id, scorePercentage, reviewRequired } });
  return NextResponse.json({ attempt, reviewRequired, timeExpired, result: reviewRequired ? null : { earnedMarks, totalMarks: attempt.totalMarks, scorePercentage, passingPercentage: attempt.passingPercentageSnapshot, passed: attempt.passed } });
}
