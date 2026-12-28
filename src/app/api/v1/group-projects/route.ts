import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, getDemoStore, getDemoUserOrganizationIds, isDemoModeRuntimeActive } from "@/lib/demo/store";
import type { DemoGroupProject, DemoProjectGroup } from "@/lib/demo/types";
import { canContributeToGroupProject, canGradeGroupProject, canManageGroupProject, canViewGroupProject, groupForUser } from "@/lib/group-projects/access";
import { getSupabaseGroupProjects, postSupabaseGroupProject } from "@/lib/group-projects/supabase";

export const runtime = "nodejs";

const safeUrl = z.string().trim().url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "Only HTTP(S) URLs are allowed.").nullable().default(null);
const createSchema = z.object({ action: z.literal("create"), courseId: z.string().uuid(), batchId: z.string().uuid(), title: z.string().trim().min(4).max(160), instructions: z.string().trim().min(20).max(10000), dueAt: z.string().datetime(), maxMarks: z.number().int().min(1).max(10000), groupSize: z.number().int().min(2).max(8), allowLateSubmission: z.boolean().default(false), individualMarks: z.boolean().default(false) });
const addTaskSchema = z.object({ action: z.literal("add_task"), projectId: z.string().uuid(), groupId: z.string().uuid(), title: z.string().trim().min(3).max(160), assignedTo: z.string().uuid() });
const updateTaskSchema = z.object({ action: z.literal("update_task"), taskId: z.string().uuid(), status: z.enum(["TODO", "IN_PROGRESS", "DONE"]) });
const addResourceSchema = z.object({ action: z.literal("add_resource"), projectId: z.string().uuid(), groupId: z.string().uuid(), title: z.string().trim().min(2).max(160), kind: z.enum(["LINK", "NOTE"]), url: safeUrl, note: z.string().trim().max(4000).nullable().default(null) });
const contributionSchema = z.object({ action: z.literal("contribute"), projectId: z.string().uuid(), summary: z.string().trim().min(10).max(2000), artifactUrl: safeUrl });
const submitSchema = z.object({ action: z.literal("submit"), projectId: z.string().uuid(), summary: z.string().trim().min(20).max(10000), artifactUrl: safeUrl });
const gradeSchema = z.object({ action: z.literal("grade"), submissionId: z.string().uuid(), score: z.number().min(0), individualScores: z.record(z.string(), z.number().min(0)).default({}), feedback: z.string().trim().min(1).max(5000) });
const revisionSchema = z.object({ action: z.literal("request_revision"), submissionId: z.string().uuid(), feedback: z.string().trim().min(1).max(5000) });
const schema = z.discriminatedUnion("action", [createSchema, addTaskSchema, updateTaskSchema, addResourceSchema, contributionSchema, submitSchema, gradeSchema, revisionSchema]);

async function loadDemoContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
    }
    return { context, response: null };
  }
  if (!isDemoModeRuntimeActive()) return { context: null, response: NextResponse.json({ error: "DEMO_WORKFLOW_ONLY" }, { status: 501 }) };
  return { context, response: null };
}

function permissionAllowed(context: NonNullable<Awaited<ReturnType<typeof loadDemoContext>>["context"]>, store: ReturnType<typeof getDemoStore>, permission: string) {
  const user = store.users.find((item) => item.id === context.userId);
  const organizations = user ? getDemoUserOrganizationIds(store, user) : [];
  const targets = organizations.length ? organizations : [null];
  return targets.some((organizationId) => authorizeAction(context, permission, { organizationId }).allowed);
}

function groupIsFullyInOrganization(store: ReturnType<typeof getDemoStore>, group: DemoProjectGroup, organizationId: string | null) {
  const project = store.groupProjects.find((item) => item.id === group.projectId);
  return Boolean(organizationId && project) && group.memberUserIds.every((id) => {
    const user = store.users.find((candidate) => candidate.id === id);
    const enrollment = store.enrollments.find((candidate) => candidate.studentId === id && candidate.batchId === project?.batchId && candidate.courseId === project?.courseId && candidate.status === "ACTIVE");
    return (enrollment?.organizationId ?? user?.organizationId) === organizationId;
  });
}

function canSeeWholeGroup(context: NonNullable<Awaited<ReturnType<typeof loadDemoContext>>["context"]>, store: ReturnType<typeof getDemoStore>, group: DemoProjectGroup) {
  if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "TEACHER") return true;
  if (context.primaryRole === "STUDENT") return group.memberUserIds.includes(context.userId);
  const actor = store.users.find((item) => item.id === context.userId);
  return actor ? getDemoUserOrganizationIds(store, actor).some((organizationId) => groupIsFullyInOrganization(store, group, organizationId)) : false;
}

function canManageTeam(context: NonNullable<Awaited<ReturnType<typeof loadDemoContext>>["context"]>, store: ReturnType<typeof getDemoStore>, project: DemoGroupProject, group: DemoProjectGroup) {
  return canManageGroupProject(context, store, project) && canSeeWholeGroup(context, store, group);
}

function notifyGroup(store: ReturnType<typeof getDemoStore>, group: DemoProjectGroup, actorId: string, projectId: string, title: string, body: string) {
  const rolePath: Record<string, string> = { SUPER_ADMIN: "super-admin", ADMIN: "admin", ORGANIZATION_COORDINATOR: "organization", TEACHER: "teacher", STUDENT: "student" };
  const createdAt = new Date().toISOString();
  for (const recipientUserId of group.memberUserIds) {
    if (recipientUserId === actorId) continue;
    const recipient = store.users.find((user) => user.id === recipientUserId);
    const slug = recipient ? rolePath[recipient.primaryRole] : null;
    store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId, category: "GROUP_PROJECT", title, body, actionUrl: slug ? `/dashboard/${slug}/group-projects?projectId=${projectId}` : null, isRead: false, readAt: null, createdAt });
  }
}

function projectView(context: NonNullable<Awaited<ReturnType<typeof loadDemoContext>>["context"]>, store: ReturnType<typeof getDemoStore>, project: DemoGroupProject) {
  const actor = store.users.find((item) => item.id === context.userId);
  const visibleOrganizations = context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "TEACHER"
    ? project.organizationIds
    : project.organizationIds.filter((id) => getDemoUserOrganizationIds(store, actor!).includes(id));
  const canGrade = canGradeGroupProject(context, store, project);
  const groups = store.projectGroups.filter((group) => group.projectId === project.id && canSeeWholeGroup(context, store, group))
    .map((group) => {
      const fullScope = canSeeWholeGroup(context, store, group);
      const allowedMembers = fullScope ? group.memberUserIds : group.memberUserIds.filter((id) => store.users.find((user) => user.id === id)?.organizationId === store.users.find((user) => user.id === context.userId)?.organizationId);
      const savedSubmission = store.groupProjectSubmissions.find((item) => item.projectId === project.id && item.groupId === group.id);
      const visibleSubmission = !fullScope || !savedSubmission ? null : context.primaryRole === "STUDENT"
        ? { ...savedSubmission, individualScores: Object.hasOwn(savedSubmission.individualScores, context.userId) ? { [context.userId]: savedSubmission.individualScores[context.userId] } : {} }
        : savedSubmission;
      return {
        id: group.id,
        projectId: group.projectId,
        name: group.name,
        leaderUserId: group.leaderUserId,
        memberUserIds: allowedMembers,
        members: allowedMembers.map((id) => ({ id, name: store.users.find((user) => user.id === id)?.fullName ?? "Student" })),
        tasks: store.projectTasks.filter((task) => task.groupId === group.id && (fullScope || allowedMembers.includes(task.assignedTo))).map((task) => ({ ...task, assigneeName: store.users.find((user) => user.id === task.assignedTo)?.fullName ?? "Student", canUpdate: canManageTeam(context, store, project, group) || task.assignedTo === context.userId && canContributeToGroupProject(context, store, project) })),
        resources: fullScope ? store.projectResources.filter((resource) => resource.groupId === group.id) : [],
        contributions: store.projectContributions.filter((item) => item.groupId === group.id && (fullScope || allowedMembers.includes(item.userId))).map((item) => ({ ...item, authorName: store.users.find((user) => user.id === item.userId)?.fullName ?? "Student" })),
        submission: visibleSubmission,
        currentUserIndividualScore: context.primaryRole === "STUDENT" ? savedSubmission?.individualScores[context.userId] ?? null : null,
        canManage: canManageTeam(context, store, project, group),
        canGrade: canGrade && fullScope,
        canContribute: canContributeToGroupProject(context, store, project) && group.memberUserIds.includes(context.userId),
      };
    });
  const batch = store.batches.find((item) => item.id === project.batchId);
  const course = store.courses.find((item) => item.id === project.courseId);
  return { ...project, organizationIds: visibleOrganizations, courseTitle: course?.title ?? "Course", batchName: batch?.name ?? "Batch", groups };
}

export async function GET() {
  const { context, response } = await loadDemoContext();
  if (!context) return response!;
  if (context.mode === "supabase") return getSupabaseGroupProjects(context);
  const store = getDemoStore();
  if (!permissionAllowed(context, store, "group_projects.view")) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const projects = store.groupProjects.filter((project) => canViewGroupProject(context, store, project) && (context.primaryRole !== "STUDENT" || project.status !== "DRAFT")).map((project) => projectView(context, store, project));
  const batches = store.batches.filter((batch) => batch.status === "ACTIVE").flatMap((batch) => {
    const virtualProject: DemoGroupProject = { id: "00000000-0000-4000-8000-000000000000", courseId: batch.courseId, batchId: batch.id, organizationIds: batch.organizationIds, teacherId: context.userId, title: "Authorization scope", instructions: "Authorization scope only.", dueAt: new Date().toISOString(), maxMarks: 1, groupSize: 2, allowLateSubmission: false, individualMarks: false, status: "DRAFT", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const canManage = canManageGroupProject(context, store, virtualProject);
    if (!canManage) return [];
    const course = store.courses.find((item) => item.id === batch.courseId);
    const students = store.enrollments.filter((item) => item.batchId === batch.id && item.status === "ACTIVE").flatMap((enrollment) => {
      const student = store.users.find((user) => user.id === enrollment.studentId && user.accountStatus === "ACTIVE");
      return student ? [{ id: student.id, name: student.fullName, organizationId: enrollment.organizationId ?? student.organizationId }] : [];
    });
    const permittedOrganizations = context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "TEACHER" ? batch.organizationIds : batch.organizationIds.filter((id) => getDemoUserOrganizationIds(store, store.users.find((user) => user.id === context.userId)!).includes(id));
    return [{ id: batch.id, name: batch.name, courseId: batch.courseId, courseTitle: course?.title ?? "Course", organizationIds: permittedOrganizations, students: students.filter((student) => context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "TEACHER" || permittedOrganizations.includes(student.organizationId ?? "")) }];
  });
  return NextResponse.json({ source: "demo_mock", projects, batches });
}

export async function POST(request: Request) {
  const { context, response } = await loadDemoContext();
  if (!context) return response!;
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: input.error.flatten() }, { status: 422 });
  if (context.mode === "supabase") return postSupabaseGroupProject(context, input.data);
  const store = getDemoStore();
  const actor = store.users.find((item) => item.id === context.userId);
  if (!actor) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const now = new Date().toISOString();

  if (input.data.action === "create") {
    const data = input.data;
    const batch = store.batches.find((item) => item.id === data.batchId && item.courseId === data.courseId && item.status === "ACTIVE");
    if (!batch) return NextResponse.json({ error: "INVALID_BATCH" }, { status: 422 });
    const project: DemoGroupProject = { id: crypto.randomUUID(), courseId: data.courseId, batchId: batch.id, organizationIds: [...batch.organizationIds], teacherId: context.userId, title: data.title, instructions: data.instructions, dueAt: data.dueAt, maxMarks: data.maxMarks, groupSize: data.groupSize, allowLateSubmission: data.allowLateSubmission, individualMarks: data.individualMarks, status: "PUBLISHED", createdAt: now, updatedAt: now };
    if (!canManageGroupProject(context, store, project)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const enrolledStudents = store.enrollments.filter((item) => item.batchId === batch.id && item.courseId === batch.courseId && item.status === "ACTIVE").flatMap((enrollment) => {
      const student = store.users.find((user) => user.id === enrollment.studentId && user.accountStatus === "ACTIVE" && user.emailVerified);
      const organizationId = enrollment.organizationId ?? student?.organizationId ?? batch.organizationIds[0];
      return student && organizationId ? [{ student, organizationId }] : [];
    });
    if (enrolledStudents.some((item) => !batch.organizationIds.includes(item.organizationId))) return NextResponse.json({ error: "ENROLLMENT_OUTSIDE_BATCH_SCOPE" }, { status: 422 });
    if (enrolledStudents.length < 2) return NextResponse.json({ error: "GROUPS_NEED_TWO_STUDENTS" }, { status: 409 });
    const cohorts = new Map<string, typeof enrolledStudents>();
    for (const enrollment of enrolledStudents) cohorts.set(enrollment.organizationId, [...(cohorts.get(enrollment.organizationId) ?? []), enrollment]);
    const teams: Array<Array<(typeof enrolledStudents)[number]>> = [];
    for (const cohort of cohorts.values()) {
      const teamCount = Math.ceil(cohort.length / data.groupSize);
      const balancedTeamSize = Math.ceil(cohort.length / teamCount);
      for (let index = 0; index < cohort.length; index += balancedTeamSize) teams.push(cohort.slice(index, index + balancedTeamSize));
    }
    const groups: DemoProjectGroup[] = teams.map((team, index) => {
      const members = team.map((item) => item.student);
      return { id: crypto.randomUUID(), projectId: project.id, name: `Team ${index + 1}`, leaderUserId: members[0].id, memberUserIds: members.map((member) => member.id) };
    });
    store.groupProjects.unshift(project);
    store.projectGroups.push(...groups);
    for (const group of groups) notifyGroup(store, group, context.userId, project.id, "New group project", `${project.title} is ready. Review your team's instructions and deadline.`);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: batch.organizationIds[0], action: "GROUP_PROJECT_CREATED", resourceType: "group_project", resourceId: project.id, details: { batchId: batch.id, groupCount: groups.length } });
    return NextResponse.json({ project: projectView(context, store, project) }, { status: 201 });
  }

  if (input.data.action === "grade" || input.data.action === "request_revision") {
    const data = input.data;
    const submission = store.groupProjectSubmissions.find((item) => item.id === data.submissionId);
    const project = submission && store.groupProjects.find((item) => item.id === submission.projectId);
    const group = submission && store.projectGroups.find((item) => item.id === submission.groupId);
    if (!submission || !project || !group || !canGradeGroupProject(context, store, project) || !canSeeWholeGroup(context, store, group)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (submission.status !== "SUBMITTED") return NextResponse.json({ error: "SUBMISSION_NOT_AWAITING_REVIEW" }, { status: 409 });
    if (data.action === "request_revision") {
      submission.status = "REVISION_REQUESTED";
      submission.feedback = data.feedback;
      submission.gradedBy = context.userId;
      submission.gradedAt = now;
      notifyGroup(store, group, context.userId, project.id, "Revision requested", `Your team needs to revise “${project.title}”: ${data.feedback}`);
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: "GROUP_PROJECT_REVISION_REQUESTED", resourceType: "group_project_submission", resourceId: submission.id, details: { projectId: project.id } });
      return NextResponse.json({ submission });
    }
    if (data.score > project.maxMarks || Object.values(data.individualScores).some((score) => score > project.maxMarks)) return NextResponse.json({ error: "SCORE_EXCEEDS_MAXIMUM" }, { status: 422 });
    const validMemberIds = new Set(group.memberUserIds);
    if (!project.individualMarks && Object.keys(data.individualScores).length) return NextResponse.json({ error: "INDIVIDUAL_MARKS_DISABLED" }, { status: 422 });
    if (Object.keys(data.individualScores).some((userId) => !validMemberIds.has(userId))) return NextResponse.json({ error: "STUDENT_OUTSIDE_GROUP" }, { status: 422 });
    if (project.individualMarks && group.memberUserIds.some((userId) => data.individualScores[userId] === undefined)) return NextResponse.json({ error: "INDIVIDUAL_MARKS_REQUIRED" }, { status: 422 });
    submission.status = "GRADED";
    submission.score = data.score;
    submission.individualScores = data.individualScores;
    submission.feedback = data.feedback;
    submission.gradedBy = context.userId;
    submission.gradedAt = now;
    notifyGroup(store, group, context.userId, project.id, "Group project graded", `Your team received ${data.score}/${project.maxMarks} for “${project.title}”.`);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: "GROUP_PROJECT_GRADED", resourceType: "group_project_submission", resourceId: submission.id, details: { projectId: project.id, individualMarkCount: Object.keys(data.individualScores).length } });
    return NextResponse.json({ submission });
  }

  if (input.data.action === "add_task" || input.data.action === "update_task") {
    const data = input.data;
    const task = data.action === "update_task" ? store.projectTasks.find((item) => item.id === data.taskId) : null;
    const projectId = data.action === "add_task" ? data.projectId : task?.projectId;
    const groupId = data.action === "add_task" ? data.groupId : task?.groupId;
    const project = store.groupProjects.find((item) => item.id === projectId);
    const group = store.projectGroups.find((item) => item.id === groupId && item.projectId === projectId);
    if (!project || !group || !canViewGroupProject(context, store, project)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const member = group.memberUserIds.includes(context.userId);
    if (data.action === "add_task") {
      if (!canManageTeam(context, store, project, group) && !(member && canContributeToGroupProject(context, store, project))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      if (!group.memberUserIds.includes(data.assignedTo)) return NextResponse.json({ error: "ASSIGNEE_OUTSIDE_GROUP" }, { status: 422 });
      const newTask = { id: crypto.randomUUID(), projectId: project.id, groupId: group.id, title: data.title, assignedTo: data.assignedTo, status: "TODO" as const, createdBy: context.userId, createdAt: now, updatedAt: now };
      store.projectTasks.unshift(newTask);
      if (data.assignedTo !== context.userId) store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: data.assignedTo, category: "GROUP_PROJECT", title: "New group task", body: `${actor.fullName} assigned you “${data.title}”.`, actionUrl: `/dashboard/student/group-projects?projectId=${project.id}`, isRead: false, readAt: null, createdAt: now });
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: "GROUP_PROJECT_TASK_CREATED", resourceType: "group_project_task", resourceId: newTask.id, details: { projectId: project.id, groupId: group.id } });
      return NextResponse.json({ task: newTask }, { status: 201 });
    }
    if (!task || !(canManageTeam(context, store, project, group) || member && task.assignedTo === context.userId && canContributeToGroupProject(context, store, project))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    task.status = data.status;
    task.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: "GROUP_PROJECT_TASK_UPDATED", resourceType: "group_project_task", resourceId: task.id, details: { projectId: project.id, groupId: group.id, status: task.status } });
    return NextResponse.json({ task });
  }

  if (input.data.action === "add_resource") {
    const data = input.data;
    if (data.kind === "LINK" ? !data.url : !data.note?.trim()) return NextResponse.json({ error: "RESOURCE_CONTENT_REQUIRED" }, { status: 422 });
    const project = store.groupProjects.find((item) => item.id === data.projectId);
    const group = store.projectGroups.find((item) => item.id === data.groupId && item.projectId === data.projectId);
    if (!project || !group || !canViewGroupProject(context, store, project)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const member = group.memberUserIds.includes(context.userId);
    if (!canManageTeam(context, store, project, group) && !(member && canContributeToGroupProject(context, store, project))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const resource = { id: crypto.randomUUID(), projectId: project.id, groupId: group.id, title: data.title, kind: data.kind, url: data.url, note: data.note, createdBy: context.userId, createdAt: now };
    store.projectResources.unshift(resource);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: "GROUP_PROJECT_RESOURCE_ADDED", resourceType: "group_project_resource", resourceId: resource.id, details: { projectId: project.id, groupId: group.id, kind: resource.kind } });
    return NextResponse.json({ resource }, { status: 201 });
  }

  if (input.data.action === "contribute" || input.data.action === "submit") {
    const data = input.data;
    const project = store.groupProjects.find((item) => item.id === data.projectId);
    if (!project || !canContributeToGroupProject(context, store, project)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const group = groupForUser(store, project.id, context.userId);
    if (!group) return NextResponse.json({ error: "GROUP_NOT_FOUND" }, { status: 404 });
    if (data.action === "contribute") {
      const contribution = { id: crypto.randomUUID(), projectId: project.id, groupId: group.id, userId: context.userId, summary: data.summary, artifactUrl: data.artifactUrl, createdAt: now };
      store.projectContributions.unshift(contribution);
      notifyGroup(store, group, context.userId, project.id, "New project contribution", `${actor.fullName} added a contribution to “${project.title}”.`);
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: "GROUP_PROJECT_CONTRIBUTION_ADDED", resourceType: "group_project_contribution", resourceId: contribution.id, details: { projectId: project.id, groupId: group.id } });
      return NextResponse.json({ contribution }, { status: 201 });
    }
    if (project.status !== "PUBLISHED" || (!project.allowLateSubmission && Date.now() > new Date(project.dueAt).getTime())) return NextResponse.json({ error: "SUBMISSION_CLOSED" }, { status: 409 });
    const existing = store.groupProjectSubmissions.find((item) => item.projectId === project.id && item.groupId === group.id);
    if (existing && existing.status !== "REVISION_REQUESTED") return NextResponse.json({ error: "ALREADY_SUBMITTED" }, { status: 409 });
    const submission = existing ?? { id: crypto.randomUUID(), projectId: project.id, groupId: group.id, submittedBy: context.userId, summary: "", artifactUrl: null, submittedAt: now, status: "SUBMITTED" as const, score: null, individualScores: {}, feedback: null, gradedBy: null, gradedAt: null };
    Object.assign(submission, { submittedBy: context.userId, summary: data.summary, artifactUrl: data.artifactUrl, submittedAt: now, status: "SUBMITTED" as const, score: null, individualScores: {}, feedback: null, gradedBy: null, gradedAt: null });
    if (!existing) store.groupProjectSubmissions.unshift(submission);
    notifyGroup(store, group, context.userId, project.id, "Group project submitted", `${actor.fullName} submitted “${project.title}” for review.`);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: project.organizationIds[0], action: existing ? "GROUP_PROJECT_RESUBMITTED" : "GROUP_PROJECT_SUBMITTED", resourceType: "group_project_submission", resourceId: submission.id, details: { projectId: project.id, groupId: group.id } });
    return NextResponse.json({ submission }, { status: 201 });
  }

  return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
}
