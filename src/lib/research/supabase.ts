import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type UploadedResearchArtifact = {
  fileName: string;
  bytes: Uint8Array;
  contentType: string;
};

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

function scopeUnavailable(code: string) {
  return NextResponse.json(
    { error: code, message: "You do not have access to this research record in the current scope." },
    { status: 403 }
  );
}

function artifactTypeForExtension(ext: string): string {
  if (["csv", "json"].includes(ext)) return "ANNOTATIONS";
  if (["onnx", "pt", "h5"].includes(ext)) return "MODEL_WEIGHTS";
  if (["pdf", "md", "txt"].includes(ext)) return "EVALUATION_REPORT";
  return "CODE";
}

function hasOrgAccess(context: ServerAuthContext, organizationId: string | null): boolean {
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "ADMIN" && context.subject.activeOrgMemberships.length === 0) return true;
  return Boolean(organizationId && context.subject.activeOrgMemberships.includes(organizationId));
}

async function writeResearchAudit(
  supabase: AdminClient,
  context: ServerAuthContext,
  action: string,
  resourceType: string,
  resourceId: string,
  organizationId: string | null,
  details: Record<string, unknown>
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

export async function getSupabaseResearchWorkspace(context: ServerAuthContext) {
  const supabase = createSupabaseAdminClient();
  const [
    { data: projectsData, error: projectsError },
    { data: orgsData },
    { data: tasksData, error: tasksError },
    { data: assignmentsData },
    { data: contributionsData, error: contribError },
    { data: reviewsData },
    { data: artifactsData },
    { data: versionsData },
    { data: teacherAssignmentsData },
    { data: batchOrgsData },
  ] = await Promise.all([
    supabase.from("research_projects").select("id, slug, name, domain, description, governance_notes, status").eq("status", "ACTIVE").order("created_at", { ascending: false }),
    supabase.from("organizations").select("id, name, short_code, status").eq("status", "ACTIVE").is("archived_at", null).order("name"),
    supabase.from("research_tasks").select("id, project_id, organization_id, title, description, due_at, status, created_by, created_at").neq("status", "ARCHIVED").order("created_at", { ascending: false }),
    supabase.from("research_task_assignments").select("task_id, user_id, assignment_role"),
    supabase.from("research_contributions").select("id, project_id, task_id, contributor_id, organization_id, title, dataset_version, annotation_format, evaluation_metrics, review_status, usage_authorized, usage_authorization_scope, authorized_by, authorized_at, contribution_terms_accepted, version_number, created_at").order("created_at", { ascending: false }),
    supabase.from("research_reviews").select("id, contribution_id, reviewer_id, decision, technical_notes, created_at").order("created_at", { ascending: false }),
    supabase.from("research_artifacts").select("id, contribution_id, version_number, file_name, storage_path, file_size_bytes, created_at").order("created_at", { ascending: false }),
    supabase.from("research_contribution_versions").select("id, contribution_id, version_number, title, dataset_version, created_at").order("version_number", { ascending: false }),
    supabase.from("teacher_assignments").select("teacher_id, batch_id").eq("is_active", true),
    supabase.from("batch_organizations").select("batch_id, organization_id"),
  ]);

  if (projectsError || tasksError || contribError) {
    return NextResponse.json(
      { error: "RESEARCH_LOAD_FAILED", message: "Could not load research workspace from Supabase." },
      { status: 500 }
    );
  }

  const allProjects = projectsData ?? [];
  const allOrgs = orgsData ?? [];
  const allTasks = tasksData ?? [];
  const allAssignments = assignmentsData ?? [];
  const allContributions = contributionsData ?? [];
  const allReviews = reviewsData ?? [];
  const allArtifacts = artifactsData ?? [];
  const allVersions = versionsData ?? [];

  const userIds = new Set<string>();
  for (const row of allAssignments) userIds.add(row.user_id);
  for (const row of allContributions) {
    userIds.add(row.contributor_id);
    if (row.authorized_by) userIds.add(row.authorized_by);
  }
  for (const row of allReviews) userIds.add(row.reviewer_id);
  for (const row of teacherAssignmentsData ?? []) userIds.add(row.teacher_id);

  const { data: usersData } = userIds.size
    ? await supabase
        .from("user_profiles")
        .select("id, full_name, primary_role_code, account_status")
        .in("id", [...userIds])
    : { data: [] };

  const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));
  const orgMap = new Map(allOrgs.map((o) => [o.id, o]));
  const projectMap = new Map(allProjects.map((p) => [p.id, p]));

  const reviewerIdsByTask = new Map<string, string[]>();
  const contributorIdsByTask = new Map<string, string[]>();
  for (const row of allAssignments) {
    if (row.assignment_role === "REVIEWER") {
      const list = reviewerIdsByTask.get(row.task_id) ?? [];
      list.push(row.user_id);
      reviewerIdsByTask.set(row.task_id, list);
    } else if (row.assignment_role === "CONTRIBUTOR") {
      const list = contributorIdsByTask.get(row.task_id) ?? [];
      list.push(row.user_id);
      contributorIdsByTask.set(row.task_id, list);
    }
  }

  const canManageOrg = (orgId: string | null) =>
    ["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) &&
    authorizeAction(context, "research.manage", { organizationId: orgId }).allowed &&
    hasOrgAccess(context, orgId);

  const canReviewTask = (task: { id: string; organization_id: string }) => {
    if (!authorizeAction(context, "research.review", { organizationId: task.organization_id }).allowed) return false;
    if (context.primaryRole === "SUPER_ADMIN") return true;
    if (context.primaryRole === "TEACHER") {
      return (reviewerIdsByTask.get(task.id) ?? []).includes(context.userId);
    }
    return ["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) && hasOrgAccess(context, task.organization_id);
  };

  const canViewTask = (task: { id: string; organization_id: string; status: string }) => {
    if (canManageOrg(task.organization_id) || canReviewTask(task)) return true;
    if (context.primaryRole !== "STUDENT" || task.status !== "OPEN") return false;
    if (
      !context.subject.activeOrgMemberships.includes(task.organization_id) ||
      !authorizeAction(context, "research.contribute", { organizationId: task.organization_id }).allowed
    ) {
      return false;
    }
    const assignedContributors = contributorIdsByTask.get(task.id);
    return !assignedContributors?.length || assignedContributors.includes(context.userId);
  };

  const visibleTasks = allTasks.filter(canViewTask);
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  const canViewContribution = (c: (typeof allContributions)[number]) => {
    if (c.contributor_id === context.userId) return true;
    if (canManageOrg(c.organization_id)) return true;
    if (
      ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) &&
      authorizeAction(context, "research.usage.authorize", { organizationId: c.organization_id }).allowed &&
      hasOrgAccess(context, c.organization_id)
    ) {
      return true;
    }
    const task = c.task_id ? taskMap.get(c.task_id) : null;
    return Boolean(task && canReviewTask(task));
  };

  const visibleContributions = allContributions.filter(canViewContribution);
  const visibleProjects = allProjects.filter(
    (p) =>
      context.primaryRole === "SUPER_ADMIN" ||
      context.primaryRole === "ADMIN" ||
      visibleTasks.some((t) => t.project_id === p.id) ||
      visibleContributions.some((c) => c.project_id === p.id)
  );

  const organizations = allOrgs.filter((o) => canManageOrg(o.id)).map(({ id, name, short_code }) => ({
    id,
    name,
    shortCode: short_code,
  }));
  const allowedOrgIds = new Set(organizations.map((o) => o.id));

  const batchOrgsMap = new Map<string, string[]>();
  for (const bo of batchOrgsData ?? []) {
    const list = batchOrgsMap.get(bo.batch_id) ?? [];
    list.push(bo.organization_id);
    batchOrgsMap.set(bo.batch_id, list);
  }
  const reviewerOrgMap = new Map<string, Set<string>>();
  for (const ta of teacherAssignmentsData ?? []) {
    const u = userMap.get(ta.teacher_id);
    if (!u || u.primary_role_code !== "TEACHER" || u.account_status !== "ACTIVE") continue;
    for (const orgId of batchOrgsMap.get(ta.batch_id) ?? []) {
      if (!allowedOrgIds.has(orgId)) continue;
      const set = reviewerOrgMap.get(ta.teacher_id) ?? new Set<string>();
      set.add(orgId);
      reviewerOrgMap.set(ta.teacher_id, set);
    }
  }
  const reviewers = [...reviewerOrgMap.entries()].map(([id, orgSet]) => ({
    id,
    fullName: userMap.get(id)?.full_name ?? "Teacher",
    organizationIds: [...orgSet],
  }));

  return NextResponse.json({
    projects: visibleProjects.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      domain: p.domain,
      description: p.description,
      governanceNotes: p.governance_notes ?? "",
    })),
    organizations,
    reviewers,
    tasks: visibleTasks.map((t) => ({
      id: t.id,
      projectId: t.project_id,
      projectName: projectMap.get(t.project_id)?.name ?? "Research project",
      organizationId: t.organization_id,
      organizationName: orgMap.get(t.organization_id)?.name ?? "Organization",
      title: t.title,
      description: t.description,
      dueAt: t.due_at,
      status: t.status,
      reviewerNames: (reviewerIdsByTask.get(t.id) ?? []).map((id) => userMap.get(id)?.full_name ?? "Assigned reviewer"),
      contributionCount: visibleContributions.filter((c) => c.task_id === t.id).length,
    })),
    contributions: visibleContributions.map((c) => {
      const task = c.task_id ? taskMap.get(c.task_id) : null;
      const reviews = allReviews
        .filter((r) => r.contribution_id === c.id)
        .map((r) => ({
          id: r.id,
          decision: r.decision,
          technicalNotes: r.technical_notes,
          reviewerName: userMap.get(r.reviewer_id)?.full_name ?? "Reviewer",
          createdAt: r.created_at,
        }));
      return {
        id: c.id,
        taskId: c.task_id,
        projectName: projectMap.get(c.project_id)?.name ?? "Research project",
        taskTitle: task?.title ?? "Contribution",
        contributorId: c.contributor_id,
        contributorName: userMap.get(c.contributor_id)?.full_name ?? "Contributor",
        organizationId: c.organization_id,
        title: c.title,
        datasetVersion: c.dataset_version,
        annotationFormat: c.annotation_format ?? "",
        evaluationMetrics: (c.evaluation_metrics ?? {}) as Record<string, string | number>,
        reviewStatus: c.review_status,
        usageAuthorized: c.usage_authorized,
        usageAuthorizationScope: c.usage_authorization_scope,
        usageAuthorizedBy: c.authorized_by ? userMap.get(c.authorized_by)?.full_name ?? c.authorized_by : null,
        usageAuthorizedAt: c.authorized_at,
        termsAccepted: c.contribution_terms_accepted,
        versionNumber: c.version_number,
        createdAt: c.created_at,
        technicalNotes: reviews[0]?.technicalNotes ?? null,
        reviewerCanReview: Boolean(task && canReviewTask(task) && c.contributor_id !== context.userId),
        canAuthorizeUsage:
          ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) &&
          authorizeAction(context, "research.usage.authorize", { organizationId: c.organization_id }).allowed &&
          hasOrgAccess(context, c.organization_id),
        reviews,
        artifacts: allArtifacts
          .filter((a) => a.contribution_id === c.id)
          .map((a) => ({
            id: a.id,
            versionNumber: a.version_number,
            fileName: a.file_name,
            sizeBytes: a.file_size_bytes ?? 0,
            createdAt: a.created_at,
          })),
        versions: allVersions
          .filter((v) => v.contribution_id === c.id)
          .map((v) => ({
            id: v.id,
            versionNumber: v.version_number,
            title: v.title,
            datasetVersion: v.dataset_version,
            createdAt: v.created_at,
            artifactIds: allArtifacts
              .filter((a) => a.contribution_id === c.id && a.version_number === v.version_number)
              .map((a) => a.id),
          })),
      };
    }),
  });
}

export async function createSupabaseProject(
  context: ServerAuthContext,
  input: { slug: string; name: string; domain: string; description: string; governanceNotes: string }
) {
  if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "research.manage").allowed) {
    return scopeUnavailable("FORBIDDEN");
  }
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase.from("research_projects").select("id").eq("slug", input.slug).maybeSingle();
  if (existing) return NextResponse.json({ error: "SLUG_EXISTS" }, { status: 409 });

  const { data: project, error } = await supabase
    .from("research_projects")
    .insert({
      slug: input.slug,
      name: input.name,
      domain: input.domain,
      description: input.description,
      governance_notes: input.governanceNotes,
      lead_reviewer_id: context.userId,
    })
    .select("id, slug, name, domain, description, governance_notes")
    .single();

  if (error || !project) {
    return NextResponse.json({ error: "PROJECT_CREATE_FAILED", message: error?.message ?? "Could not create project." }, { status: 500 });
  }
  await writeResearchAudit(supabase, context, "RESEARCH_PROJECT_CREATED", "research_project", project.id, null, { slug: project.slug });
  return NextResponse.json(
    {
      project: {
        id: project.id,
        slug: project.slug,
        name: project.name,
        domain: project.domain,
        description: project.description,
        governanceNotes: project.governance_notes ?? "",
      },
    },
    { status: 201 }
  );
}

export async function createSupabaseTask(
  context: ServerAuthContext,
  input: { projectId: string; organizationId: string; title: string; description: string; dueAt: string | null; reviewerIds: string[] }
) {
  if (
    !["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) ||
    !authorizeAction(context, "research.manage", { organizationId: input.organizationId }).allowed ||
    !hasOrgAccess(context, input.organizationId)
  ) {
    return scopeUnavailable("FORBIDDEN");
  }
  const supabase = createSupabaseAdminClient();
  const [{ data: project }, { data: org }, { data: teacherAssignments }, { data: reviewerProfiles }] = await Promise.all([
    supabase.from("research_projects").select("id").eq("id", input.projectId).eq("status", "ACTIVE").maybeSingle(),
    supabase.from("organizations").select("id").eq("id", input.organizationId).eq("status", "ACTIVE").is("archived_at", null).maybeSingle(),
    supabase.from("teacher_assignments").select("teacher_id, batch_id").in("teacher_id", input.reviewerIds).eq("is_active", true),
    supabase.from("user_profiles").select("id, primary_role_code, account_status").in("id", input.reviewerIds),
  ]);
  if (!project || !org) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });

  const batchIds = (teacherAssignments ?? []).map((t) => t.batch_id);
  const { data: batchOrgs } = batchIds.length
    ? await supabase.from("batch_organizations").select("batch_id, organization_id").in("batch_id", batchIds).eq("organization_id", input.organizationId)
    : { data: [] };
  const validBatchIds = new Set((batchOrgs ?? []).map((b) => b.batch_id));
  const validTeacherIds = new Set(
    (teacherAssignments ?? []).filter((t) => validBatchIds.has(t.batch_id)).map((t) => t.teacher_id)
  );
  const profileMap = new Map((reviewerProfiles ?? []).map((p) => [p.id, p]));
  const reviewersValid = input.reviewerIds.every((id) => {
    const p = profileMap.get(id);
    return Boolean(p && p.primary_role_code === "TEACHER" && p.account_status === "ACTIVE" && validTeacherIds.has(id));
  });
  if (!reviewersValid) {
    return NextResponse.json(
      { error: "REVIEWER_OUT_OF_SCOPE", message: "Every reviewer must be an active teacher assigned to a batch in this organization." },
      { status: 422 }
    );
  }

  const { data: task, error } = await supabase
    .from("research_tasks")
    .insert({
      project_id: input.projectId,
      organization_id: input.organizationId,
      title: input.title,
      description: input.description,
      due_at: input.dueAt,
      status: "OPEN",
      created_by: context.userId,
    })
    .select("id, project_id, organization_id, title, description, due_at, status, created_by, created_at")
    .single();
  if (error || !task) {
    return NextResponse.json({ error: "TASK_CREATE_FAILED", message: error?.message ?? "Could not create research task." }, { status: 500 });
  }

  await supabase.from("research_task_assignments").insert(
    input.reviewerIds.map((userId) => ({
      task_id: task.id,
      user_id: userId,
      assignment_role: "REVIEWER",
      assigned_by: context.userId,
    }))
  );
  await writeResearchAudit(supabase, context, "RESEARCH_TASK_CREATED", "research_task", task.id, task.organization_id, {
    projectId: task.project_id,
    reviewerIds: input.reviewerIds,
  });
  return NextResponse.json({ task }, { status: 201 });
}

export async function submitSupabaseContribution(
  context: ServerAuthContext,
  input: {
    taskId: string;
    title: string;
    datasetVersion: string;
    annotationFormat: string;
    evaluationMetrics: Record<string, string | number>;
    termsAccepted: boolean;
  },
  uploaded: UploadedResearchArtifact[]
) {
  const supabase = createSupabaseAdminClient();
  const { data: task } = await supabase
    .from("research_tasks")
    .select("id, project_id, organization_id, status, due_at")
    .eq("id", input.taskId)
    .maybeSingle();

  if (
    context.primaryRole !== "STUDENT" ||
    !task ||
    !authorizeAction(context, "research.contribute", { organizationId: task.organization_id }).allowed ||
    !context.subject.activeOrgMemberships.includes(task.organization_id)
  ) {
    return scopeUnavailable("FORBIDDEN");
  }
  const { data: taskContributors } = await supabase
    .from("research_task_assignments")
    .select("user_id")
    .eq("task_id", task.id)
    .eq("assignment_role", "CONTRIBUTOR");
  if (taskContributors?.length && !taskContributors.some((row) => row.user_id === context.userId)) {
    return scopeUnavailable("FORBIDDEN");
  }
  if (task.status !== "OPEN" || (task.due_at && new Date(task.due_at).getTime() < Date.now())) {
    return NextResponse.json({ error: "TASK_CLOSED", message: "This research task is closed or past its deadline." }, { status: 409 });
  }
  if (!input.termsAccepted) {
    return NextResponse.json({ error: "TERMS_REQUIRED", message: "Accept the research use terms before submitting a contribution." }, { status: 422 });
  }
  if (Object.keys(input.evaluationMetrics).length > 20) {
    return NextResponse.json({ error: "TOO_MANY_METRICS" }, { status: 422 });
  }

  const { data: existing } = await supabase
    .from("research_contributions")
    .select("id, review_status, version_number")
    .eq("task_id", task.id)
    .eq("contributor_id", context.userId)
    .maybeSingle();

  if (existing && existing.review_status !== "CHANGES_REQUESTED") {
    return NextResponse.json(
      { error: "CONTRIBUTION_LOCKED", message: "A contribution for this task is already under review or has a final decision." },
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const versionNumber = (existing?.version_number ?? 0) + 1;
  let contributionId = existing?.id;

  if (existing) {
    const { error } = await supabase
      .from("research_contributions")
      .update({
        title: input.title,
        dataset_version: input.datasetVersion,
        annotation_format: input.annotationFormat,
        evaluation_metrics: input.evaluationMetrics,
        review_status: "RECOMMENDED",
        usage_authorized: false,
        usage_authorization_scope: null,
        authorized_by: null,
        authorized_at: null,
        contribution_terms_accepted: true,
        contribution_terms_accepted_at: now,
        version_number: versionNumber,
      })
      .eq("id", existing.id);
    if (error) return NextResponse.json({ error: "CONTRIBUTION_UPDATE_FAILED" }, { status: 500 });
  } else {
    const { data: inserted, error } = await supabase
      .from("research_contributions")
      .insert({
        project_id: task.project_id,
        task_id: task.id,
        contributor_id: context.userId,
        organization_id: task.organization_id,
        title: input.title,
        dataset_version: input.datasetVersion,
        annotation_format: input.annotationFormat,
        evaluation_metrics: input.evaluationMetrics,
        review_status: "RECOMMENDED",
        usage_authorized: false,
        contribution_terms_accepted: true,
        contribution_terms_accepted_at: now,
        version_number: versionNumber,
      })
      .select("id")
      .single();
    if (error || !inserted) return NextResponse.json({ error: "CONTRIBUTION_CREATE_FAILED" }, { status: 500 });
    contributionId = inserted.id;
  }

  const storage = supabase.storage.from("research");
  const artifactRows = [];
  for (const file of uploaded) {
    const ext = file.fileName.split(".").pop()?.toLowerCase() ?? "bin";
    const storagePath = `${task.id}/${context.userId}/v${versionNumber}-${crypto.randomUUID()}.${ext}`;
    const { error: uploadErr } = await storage.upload(storagePath, Buffer.from(file.bytes), {
      contentType: file.contentType,
      upsert: false,
    });
    if (uploadErr) {
      return NextResponse.json({ error: "ARTIFACT_STORAGE_FAILED", message: "Could not store artifact in research bucket." }, { status: 500 });
    }
    artifactRows.push({
      contribution_id: contributionId!,
      artifact_type: artifactTypeForExtension(ext),
      file_name: file.fileName,
      storage_bucket: "research",
      storage_path: storagePath,
      file_size_bytes: file.bytes.byteLength,
      sha256_checksum: crypto.createHash("sha256").update(file.bytes).digest("hex"),
      version_number: versionNumber,
    });
  }
  if (artifactRows.length) {
    await supabase.from("research_artifacts").insert(artifactRows);
  }
  await supabase.from("research_contribution_versions").insert({
    contribution_id: contributionId!,
    version_number: versionNumber,
    title: input.title,
    dataset_version: input.datasetVersion,
    annotation_format: input.annotationFormat,
    evaluation_metrics: input.evaluationMetrics,
    submitted_by: context.userId,
    contribution_terms_accepted: true,
    contribution_terms_accepted_at: now,
  });
  await writeResearchAudit(supabase, context, "RESEARCH_CONTRIBUTION_SUBMITTED", "research_contribution", contributionId!, task.organization_id, {
    taskId: task.id,
    versionNumber,
    artifactCount: artifactRows.length,
  });

  return NextResponse.json(
    { contribution: { id: contributionId, title: input.title, reviewStatus: "RECOMMENDED", versionNumber } },
    { status: existing ? 200 : 201 }
  );
}

export async function reviewSupabaseContribution(
  context: ServerAuthContext,
  input: { contributionId: string; decision: "UNDER_TECHNICAL_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED"; technicalNotes: string }
) {
  const supabase = createSupabaseAdminClient();
  const { data: contribution } = await supabase
    .from("research_contributions")
    .select("id, task_id, contributor_id, organization_id, review_status")
    .eq("id", input.contributionId)
    .maybeSingle();
  if (!contribution || !contribution.task_id) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  if (
    contribution.contributor_id === context.userId ||
    !authorizeAction(context, "research.review", { organizationId: contribution.organization_id }).allowed
  ) {
    return scopeUnavailable("FORBIDDEN");
  }
  let allowed = context.primaryRole === "SUPER_ADMIN";
  if (!allowed && context.primaryRole === "TEACHER") {
    const { data: assigned } = await supabase
      .from("research_task_assignments")
      .select("id")
      .eq("task_id", contribution.task_id)
      .eq("user_id", context.userId)
      .eq("assignment_role", "REVIEWER")
      .maybeSingle();
    allowed = Boolean(assigned);
  } else if (!allowed && ["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole)) {
    allowed = hasOrgAccess(context, contribution.organization_id);
  }
  if (!allowed) return scopeUnavailable("FORBIDDEN");

  if (["APPROVED", "REJECTED", "ARCHIVED"].includes(contribution.review_status)) {
    return NextResponse.json({ error: "FINAL_REVIEW", message: "A final technical decision has already been recorded." }, { status: 409 });
  }

  const { data: review, error: reviewErr } = await supabase
    .from("research_reviews")
    .insert({
      contribution_id: contribution.id,
      reviewer_id: context.userId,
      decision: input.decision,
      technical_notes: input.technicalNotes,
    })
    .select("id, contribution_id, reviewer_id, decision, technical_notes, created_at")
    .single();
  if (reviewErr || !review) return NextResponse.json({ error: "REVIEW_FAILED" }, { status: 500 });

  const updateFields: Record<string, unknown> = { review_status: input.decision };
  if (input.decision !== "APPROVED") {
    updateFields.usage_authorized = false;
    updateFields.usage_authorization_scope = null;
    updateFields.authorized_by = null;
    updateFields.authorized_at = null;
  }
  await supabase.from("research_contributions").update(updateFields).eq("id", contribution.id);
  await writeResearchAudit(supabase, context, "RESEARCH_TECHNICAL_REVIEW_RECORDED", "research_contribution", contribution.id, contribution.organization_id, {
    decision: input.decision,
  });
  return NextResponse.json({ review, usageAuthorized: false });
}

export async function authorizeSupabaseResearchUsage(
  context: ServerAuthContext,
  input: { contributionId: string; authorized: boolean; scope: string; reason: string }
) {
  const supabase = createSupabaseAdminClient();
  const { data: contribution } = await supabase
    .from("research_contributions")
    .select("id, organization_id, review_status, contribution_terms_accepted")
    .eq("id", input.contributionId)
    .maybeSingle();
  if (!contribution) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  if (
    !["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) ||
    !authorizeAction(context, "research.usage.authorize", { organizationId: contribution.organization_id }).allowed ||
    !hasOrgAccess(context, contribution.organization_id)
  ) {
    return scopeUnavailable("FORBIDDEN");
  }
  if (input.authorized && (contribution.review_status !== "APPROVED" || !contribution.contribution_terms_accepted || !input.scope)) {
    return NextResponse.json(
      { error: "USAGE_GATES_NOT_MET", message: "Usage requires an approved technical review, accepted contribution terms, and a specific authorization scope." },
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const { error: usageErr } = await supabase
    .from("research_contributions")
    .update({
      usage_authorized: input.authorized,
      usage_authorization_scope: input.authorized ? input.scope : null,
      authorized_by: input.authorized ? context.userId : null,
      authorized_at: input.authorized ? now : null,
    })
    .eq("id", contribution.id);
  if (usageErr) {
    return NextResponse.json(
      { error: "USAGE_AUTHORIZATION_FAILED", message: "Could not update company usage authorization." },
      { status: 500 }
    );
  }
  await writeResearchAudit(
    supabase,
    context,
    input.authorized ? "RESEARCH_USAGE_AUTHORIZED" : "RESEARCH_USAGE_AUTHORIZATION_REVOKED",
    "research_contribution",
    contribution.id,
    contribution.organization_id,
    { scope: input.authorized ? input.scope : null, reason: input.reason }
  );
  return NextResponse.json({
    contributionId: contribution.id,
    usageAuthorized: input.authorized,
    usageAuthorizationScope: input.authorized ? input.scope : null,
  });
}

export async function downloadSupabaseResearchArtifact(context: ServerAuthContext, artifactId: string) {
  const supabase = createSupabaseAdminClient();
  const { data: artifact } = await supabase
    .from("research_artifacts")
    .select("id, contribution_id, file_name, storage_bucket, storage_path, sha256_checksum")
    .eq("id", artifactId)
    .maybeSingle();
  if (!artifact) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const { data: contribution } = await supabase
    .from("research_contributions")
    .select("id, task_id, contributor_id, organization_id")
    .eq("id", artifact.contribution_id)
    .maybeSingle();
  if (!contribution) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  let canView = contribution.contributor_id === context.userId;
  if (!canView && ["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole)) {
    canView =
      (authorizeAction(context, "research.manage", { organizationId: contribution.organization_id }).allowed ||
        authorizeAction(context, "research.review", { organizationId: contribution.organization_id }).allowed ||
        authorizeAction(context, "research.usage.authorize", { organizationId: contribution.organization_id }).allowed) &&
      hasOrgAccess(context, contribution.organization_id);
  }
  if (!canView && context.primaryRole === "TEACHER" && contribution.task_id) {
    const { data: assigned } = await supabase
      .from("research_task_assignments")
      .select("id")
      .eq("task_id", contribution.task_id)
      .eq("user_id", context.userId)
      .eq("assignment_role", "REVIEWER")
      .maybeSingle();
    canView = Boolean(
      assigned && authorizeAction(context, "research.review", { organizationId: contribution.organization_id }).allowed
    );
  }
  if (!canView) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const { data: blob, error } = await supabase.storage.from(artifact.storage_bucket || "research").download(artifact.storage_path);
  if (error || !blob) return NextResponse.json({ error: "ARTIFACT_MISSING" }, { status: 404 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (artifact.sha256_checksum) {
    const actualHash = crypto.createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== artifact.sha256_checksum) {
      return NextResponse.json({ error: "FILE_INTEGRITY_ERROR" }, { status: 503 });
    }
  }
  const safeName = encodeURIComponent(artifact.file_name).replace(/['()]/g, escape);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename*=UTF-8''${safeName}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
