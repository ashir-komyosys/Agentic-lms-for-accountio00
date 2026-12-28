import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

const BUCKET = "portfolio-artifacts";

type PortfolioRow = {
  id: string;
  student_id: string;
  course_id: string | null;
  title: string;
  summary: string;
  repository_url: string | null;
  verified_skills: string[];
  is_approved: boolean;
  review_status: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  visibility: "PRIVATE" | "ORGANIZATION" | "PUBLIC";
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
};

type ArtifactRow = {
  id: string;
  portfolio_id: string;
  storage_path: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
};

async function writePortfolioAudit(
  supabase: AdminClient,
  context: ServerAuthContext,
  action: string,
  resourceType: string,
  resourceId: string,
  organizationId: string | null,
  details: Record<string, unknown> = {}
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

function formatPortfolioItem(
  row: PortfolioRow,
  courseMap: Map<string, string>,
  artifacts: ArtifactRow[]
) {
  return {
    id: row.id,
    studentId: row.student_id,
    courseId: row.course_id ?? "",
    title: row.title,
    summary: row.summary,
    verifiedSkills: Array.isArray(row.verified_skills) ? row.verified_skills : [],
    repositoryUrl: row.repository_url ?? "",
    isApproved: row.is_approved,
    reviewStatus: row.review_status,
    visibility: row.visibility,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    reviewNotes: row.review_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    courseTitle: (row.course_id && courseMap.get(row.course_id)) || "Course",
    artifacts: artifacts
      .filter((a) => a.portfolio_id === row.id)
      .map((a) => ({
        id: a.id,
        fileName: a.file_name,
        contentType: a.content_type,
        sizeBytes: a.size_bytes,
        createdAt: a.created_at,
      })),
  };
}

export async function getSupabasePortfolios(context: ServerAuthContext) {
  const supabase = createSupabaseAdminClient();

  if (context.primaryRole === "STUDENT") {
    const [{ data: enrollments }, { data: portfolios }, { data: coursesData }] = await Promise.all([
      supabase
        .from("enrollments")
        .select("course_id, organization_id, status")
        .eq("student_id", context.userId)
        .in("status", ["ACTIVE", "COMPLETED"]),
      supabase
        .from("portfolios")
        .select("*")
        .eq("student_id", context.userId)
        .order("updated_at", { ascending: false }),
      supabase.from("courses").select("id, title"),
    ]);

    const courseMap = new Map((coursesData ?? []).map((c) => [c.id, c.title]));
    const manageableCourseIds = new Set(
      (enrollments ?? [])
        .filter((e) => authorizeAction(context, "portfolios.manage", { organizationId: e.organization_id, studentEnrolled: true }).allowed)
        .map((e) => e.course_id)
    );
    const portfolioIds = (portfolios ?? []).map((p) => p.id);
    const { data: artifactsData } = portfolioIds.length
      ? await supabase.from("portfolio_artifacts").select("*").in("portfolio_id", portfolioIds).order("created_at", { ascending: false })
      : { data: [] };

    const courses = [...manageableCourseIds].map((id) => ({ id, title: courseMap.get(id) ?? "Course" }));
    const items = ((portfolios ?? []) as PortfolioRow[]).map((row) => ({
      ...formatPortfolioItem(row, courseMap, (artifactsData ?? []) as ArtifactRow[]),
      canManage: Boolean(row.course_id && manageableCourseIds.has(row.course_id)),
    }));

    return NextResponse.json({ mode: "owner", canManage: courses.length > 0, courses, items });
  }

  const [{ data: portfolios }, { data: coursesData }, { data: enrollmentsData }, { data: teacherData }] = await Promise.all([
    supabase.from("portfolios").select("*").order("updated_at", { ascending: false }).limit(200),
    supabase.from("courses").select("id, title"),
    supabase.from("enrollments").select("student_id, course_id, organization_id, status").in("status", ["ACTIVE", "COMPLETED"]),
    context.primaryRole === "TEACHER"
      ? supabase.from("teacher_assignments").select("course_id").eq("teacher_id", context.userId).eq("is_active", true)
      : Promise.resolve({ data: [] as Array<{ course_id: string }> }),
  ]);

  const courseMap = new Map((coursesData ?? []).map((c) => [c.id, c.title]));
  const teacherCourseIds = new Set((teacherData ?? []).map((t) => t.course_id));
  const enrollmentOrgMap = new Map<string, string>();
  for (const e of enrollmentsData ?? []) {
    enrollmentOrgMap.set(`${e.student_id}:${e.course_id}`, e.organization_id);
  }

  const canReviewRow = (row: PortfolioRow) => {
    const orgId = (row.course_id && enrollmentOrgMap.get(`${row.student_id}:${row.course_id}`)) || null;
    if (!authorizeAction(context, "portfolios.review", { organizationId: orgId }).allowed) return false;
    if (context.primaryRole === "SUPER_ADMIN") return true;
    if (context.primaryRole === "TEACHER") return Boolean(row.course_id && teacherCourseIds.has(row.course_id));
    if (context.primaryRole === "ADMIN") {
      return context.subject.activeOrgMemberships.length === 0 || Boolean(orgId && context.subject.activeOrgMemberships.includes(orgId));
    }
    return Boolean(orgId && context.subject.activeOrgMemberships.includes(orgId));
  };

  const canViewRow = (row: PortfolioRow) => {
    if (canReviewRow(row)) return true;
    if (row.review_status !== "APPROVED" || !row.is_approved) return false;
    if (row.visibility === "PUBLIC") return true;
    if (row.visibility === "ORGANIZATION") {
      const orgId = (row.course_id && enrollmentOrgMap.get(`${row.student_id}:${row.course_id}`)) || null;
      return Boolean(orgId && context.subject.activeOrgMemberships.includes(orgId));
    }
    return false;
  };

  const visibleRows = ((portfolios ?? []) as PortfolioRow[]).filter(canViewRow).slice(0, 100);
  const portfolioIds = visibleRows.map((p) => p.id);
  const studentIds = [...new Set(visibleRows.map((p) => p.student_id))];
  const [{ data: artifactsData }, { data: studentsData }] = await Promise.all([
    portfolioIds.length
      ? supabase.from("portfolio_artifacts").select("*").in("portfolio_id", portfolioIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    studentIds.length
      ? supabase.from("user_profiles").select("id, full_name").in("id", studentIds)
      : Promise.resolve({ data: [] }),
  ]);

  const studentMap = new Map((studentsData ?? []).map((s) => [s.id, s.full_name]));
  const items = visibleRows
    .sort((a, b) => (a.review_status === "PENDING_REVIEW" ? -1 : 1) - (b.review_status === "PENDING_REVIEW" ? -1 : 1))
    .map((row) => ({
      ...formatPortfolioItem(row, courseMap, (artifactsData ?? []) as ArtifactRow[]),
      canReview: canReviewRow(row),
      studentName: studentMap.get(row.student_id) ?? "Student",
    }));

  if (!items.some((item) => item.canReview) && !authorizeAction(context, "portfolios.review").allowed) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  return NextResponse.json({ mode: "review", items });
}

export async function postSupabasePortfolio(
  context: ServerAuthContext,
  input:
    | { action: "create"; courseId: string; title: string; summary: string; verifiedSkills: string[]; repositoryUrl: string }
    | { action: "update"; portfolioId: string; courseId: string; title: string; summary: string; verifiedSkills: string[]; repositoryUrl: string }
    | { action: "submit"; portfolioId: string; visibility: "PRIVATE" | "ORGANIZATION" | "PUBLIC" }
    | { action: "review"; portfolioId: string; decision: "APPROVE" | "REJECT"; notes: string }
    | { action: "delete"; portfolioId: string }
) {
  const supabase = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const { data: coursesData } = await supabase.from("courses").select("id, title");
  const courseMap = new Map((coursesData ?? []).map((c) => [c.id, c.title]));

  if (input.action === "create" || input.action === "update") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const { data: enrollment } = await supabase
      .from("enrollments")
      .select("organization_id")
      .eq("student_id", context.userId)
      .eq("course_id", input.courseId)
      .in("status", ["ACTIVE", "COMPLETED"])
      .maybeSingle();

    if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId: enrollment.organization_id, studentEnrolled: true }).allowed) {
      return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    }
    if (new Set(input.verifiedSkills.map((s) => s.toLowerCase())).size !== input.verifiedSkills.length) {
      return NextResponse.json({ error: "DUPLICATE_SKILLS" }, { status: 422 });
    }

    if (input.action === "create") {
      const { data: created, error } = await supabase
        .from("portfolios")
        .insert({
          student_id: context.userId,
          course_id: input.courseId,
          title: input.title,
          summary: input.summary,
          verified_skills: input.verifiedSkills,
          repository_url: input.repositoryUrl || null,
          is_approved: false,
          review_status: "DRAFT",
          visibility: "PRIVATE",
          is_public: false,
        })
        .select("*")
        .single();
      if (error || !created) return NextResponse.json({ error: "CREATE_FAILED", message: error?.message }, { status: 500 });
      await writePortfolioAudit(supabase, context, "PORTFOLIO_ENTRY_CREATED", "portfolio", created.id, enrollment.organization_id);
      return NextResponse.json({ item: formatPortfolioItem(created as PortfolioRow, courseMap, []) }, { status: 201 });
    }

    const { data: existing } = await supabase
      .from("portfolios")
      .select("*")
      .eq("id", input.portfolioId)
      .eq("student_id", context.userId)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: "PORTFOLIO_NOT_FOUND" }, { status: 404 });
    if (!["DRAFT", "REJECTED"].includes(existing.review_status)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });

    const { data: updated, error } = await supabase
      .from("portfolios")
      .update({
        course_id: input.courseId,
        title: input.title,
        summary: input.summary,
        verified_skills: input.verifiedSkills,
        repository_url: input.repositoryUrl || null,
        is_approved: false,
        review_status: "DRAFT",
        visibility: "PRIVATE",
        is_public: false,
        reviewed_by: null,
        reviewed_at: null,
        review_notes: null,
        updated_at: now,
      })
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error || !updated) return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });

    const { data: artifacts } = await supabase.from("portfolio_artifacts").select("*").eq("portfolio_id", existing.id);
    await writePortfolioAudit(supabase, context, "PORTFOLIO_ENTRY_UPDATED", "portfolio", existing.id, enrollment.organization_id);
    return NextResponse.json({ item: formatPortfolioItem(updated as PortfolioRow, courseMap, (artifacts ?? []) as ArtifactRow[]) });
  }

  const { data: item } = await supabase.from("portfolios").select("*").eq("id", input.portfolioId).maybeSingle();
  if (!item) return NextResponse.json({ error: "PORTFOLIO_NOT_FOUND" }, { status: 404 });

  const { data: enrollment } = item.course_id
    ? await supabase
        .from("enrollments")
        .select("organization_id")
        .eq("student_id", item.student_id)
        .eq("course_id", item.course_id)
        .in("status", ["ACTIVE", "COMPLETED"])
        .maybeSingle()
    : { data: null };
  const organizationId = enrollment?.organization_id ?? null;

  if (input.action === "submit") {
    if (item.student_id !== context.userId || context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (!["DRAFT", "REJECTED"].includes(item.review_status)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
    if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId, studentEnrolled: true }).allowed) {
      return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    }
    const { data: artifacts } = await supabase.from("portfolio_artifacts").select("*").eq("portfolio_id", item.id);
    if (!item.repository_url && (!artifacts || artifacts.length === 0)) {
      return NextResponse.json({ error: "EVIDENCE_REQUIRED", message: "Add a repository link or an artifact before submitting this portfolio entry." }, { status: 422 });
    }

    const { data: updated, error } = await supabase
      .from("portfolios")
      .update({
        visibility: input.visibility,
        review_status: "PENDING_REVIEW",
        is_approved: false,
        is_public: false,
        reviewed_by: null,
        reviewed_at: null,
        review_notes: null,
        updated_at: now,
      })
      .eq("id", item.id)
      .select("*")
      .single();
    if (error || !updated) return NextResponse.json({ error: "SUBMIT_FAILED" }, { status: 500 });
    await writePortfolioAudit(supabase, context, "PORTFOLIO_ENTRY_SUBMITTED", "portfolio", item.id, organizationId, { visibility: input.visibility });
    return NextResponse.json({ item: formatPortfolioItem(updated as PortfolioRow, courseMap, (artifacts ?? []) as ArtifactRow[]) });
  }

  if (input.action === "review") {
    if (item.review_status !== "PENDING_REVIEW" || !authorizeAction(context, "portfolios.review", { organizationId }).allowed) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    if (input.decision === "REJECT" && input.notes.length < 8) {
      return NextResponse.json({ error: "REVIEW_REASON_REQUIRED" }, { status: 422 });
    }

    const approved = input.decision === "APPROVE";
    const nextVisibility = approved ? item.visibility : "PRIVATE";
    const { data: updated, error } = await supabase
      .from("portfolios")
      .update({
        review_status: approved ? "APPROVED" : "REJECTED",
        is_approved: approved,
        approved_by: approved ? context.userId : null,
        reviewed_by: context.userId,
        reviewed_at: now,
        review_notes: input.notes || null,
        visibility: nextVisibility,
        is_public: approved && nextVisibility === "PUBLIC",
        updated_at: now,
      })
      .eq("id", item.id)
      .select("*")
      .single();
    if (error || !updated) return NextResponse.json({ error: "REVIEW_FAILED" }, { status: 500 });

    const { data: artifacts } = await supabase.from("portfolio_artifacts").select("*").eq("portfolio_id", item.id);
    await writePortfolioAudit(supabase, context, approved ? "PORTFOLIO_ENTRY_APPROVED" : "PORTFOLIO_ENTRY_REJECTED", "portfolio", item.id, organizationId);
    await supabase.from("notifications").insert({
      recipient_user_id: item.student_id,
      category: "PORTFOLIO",
      title: approved ? "Portfolio entry approved" : "Portfolio entry needs revision",
      body: approved ? `${item.title} is now available at the visibility you selected.` : `${item.title} was returned for revision. ${input.notes}`,
    });
    return NextResponse.json({ item: formatPortfolioItem(updated as PortfolioRow, courseMap, (artifacts ?? []) as ArtifactRow[]) });
  }

  if (item.student_id !== context.userId || context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!["DRAFT", "REJECTED"].includes(item.review_status)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
  if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId, studentEnrolled: true }).allowed) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const { data: artifacts } = await supabase.from("portfolio_artifacts").select("storage_path").eq("portfolio_id", item.id);
  const paths = (artifacts ?? []).map((a) => a.storage_path).filter(Boolean);
  if (paths.length) {
    await supabase.storage.from(BUCKET).remove(paths);
  }
  await supabase.from("portfolios").delete().eq("id", item.id);
  await writePortfolioAudit(supabase, context, "PORTFOLIO_ENTRY_DELETED", "portfolio", item.id, organizationId);
  return NextResponse.json({ deleted: true });
}

export async function uploadSupabasePortfolioArtifact(
  context: ServerAuthContext,
  portfolioId: string,
  fileName: string,
  mime: string,
  ext: string,
  bytes: Uint8Array
) {
  const supabase = createSupabaseAdminClient();
  const { data: item } = await supabase
    .from("portfolios")
    .select("*")
    .eq("id", portfolioId)
    .eq("student_id", context.userId)
    .maybeSingle();
  if (!item) return NextResponse.json({ error: "PORTFOLIO_NOT_FOUND" }, { status: 404 });
  if (!["DRAFT", "REJECTED"].includes(item.review_status)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });

  const { data: enrollment } = item.course_id
    ? await supabase
        .from("enrollments")
        .select("organization_id")
        .eq("student_id", context.userId)
        .eq("course_id", item.course_id)
        .in("status", ["ACTIVE", "COMPLETED"])
        .maybeSingle()
    : { data: null };
  if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId: enrollment.organization_id, studentEnrolled: true }).allowed) {
    return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
  }

  const { count } = await supabase.from("portfolio_artifacts").select("id", { count: "exact", head: true }).eq("portfolio_id", item.id);
  if ((count ?? 0) >= 5) return NextResponse.json({ error: "TOO_MANY_ARTIFACTS" }, { status: 413 });

  const storagePath = `${context.userId}/${item.id}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, Buffer.from(bytes), { contentType: mime, upsert: false });
  if (uploadError) return NextResponse.json({ error: "ARTIFACT_STORAGE_FAILED" }, { status: 500 });

  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  const { data: artifact, error } = await supabase
    .from("portfolio_artifacts")
    .insert({
      portfolio_id: item.id,
      storage_path: storagePath,
      file_name: fileName,
      content_type: mime,
      size_bytes: bytes.byteLength,
      sha256,
      uploaded_by: context.userId,
    })
    .select("id, file_name, content_type, size_bytes, created_at")
    .single();
  if (error || !artifact) return NextResponse.json({ error: "ARTIFACT_STORAGE_FAILED" }, { status: 500 });

  await supabase.from("portfolios").update({ updated_at: new Date().toISOString() }).eq("id", item.id);
  await writePortfolioAudit(supabase, context, "PORTFOLIO_ARTIFACT_UPLOADED", "portfolio_artifact", artifact.id, enrollment.organization_id, {
    portfolioId: item.id,
    sizeBytes: artifact.size_bytes,
  });

  return NextResponse.json(
    {
      artifact: {
        id: artifact.id,
        fileName: artifact.file_name,
        contentType: artifact.content_type,
        sizeBytes: artifact.size_bytes,
        createdAt: artifact.created_at,
      },
    },
    { status: 201 }
  );
}

export async function downloadSupabasePortfolioArtifact(context: ServerAuthContext | null, artifactId: string) {
  const supabase = createSupabaseAdminClient();
  const { data: artifact } = await supabase.from("portfolio_artifacts").select("*").eq("id", artifactId).maybeSingle();
  const { data: portfolio } = artifact
    ? await supabase.from("portfolios").select("*").eq("id", artifact.portfolio_id).maybeSingle()
    : { data: null };
  if (!artifact || !portfolio) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  let allowed = false;
  if (portfolio.review_status === "APPROVED" && portfolio.is_approved && portfolio.visibility === "PUBLIC") {
    allowed = true;
  } else if (context) {
    if (portfolio.student_id === context.userId) {
      allowed = true;
    } else if (portfolio.review_status === "APPROVED" && portfolio.is_approved && portfolio.visibility === "ORGANIZATION") {
      const { data: enrollment } = portfolio.course_id
        ? await supabase.from("enrollments").select("organization_id").eq("student_id", portfolio.student_id).eq("course_id", portfolio.course_id).maybeSingle()
        : { data: null };
      allowed = Boolean(enrollment?.organization_id && context.subject.activeOrgMemberships.includes(enrollment.organization_id));
    } else if (authorizeAction(context, "portfolios.review").allowed) {
      allowed = true;
    }
  }
  if (!allowed) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const { data: blob, error } = await supabase.storage.from(BUCKET).download(artifact.storage_path);
  if (error || !blob) return NextResponse.json({ error: "ARTIFACT_MISSING" }, { status: 404 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const filename = encodeURIComponent(artifact.file_name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": artifact.content_type,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function deleteSupabasePortfolioArtifact(context: ServerAuthContext, artifactId: string) {
  const supabase = createSupabaseAdminClient();
  const { data: artifact } = await supabase.from("portfolio_artifacts").select("*").eq("id", artifactId).maybeSingle();
  const { data: portfolio } = artifact
    ? await supabase.from("portfolios").select("*").eq("id", artifact.portfolio_id).maybeSingle()
    : { data: null };
  if (!artifact || !portfolio || portfolio.student_id !== context.userId) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!["DRAFT", "REJECTED"].includes(portfolio.review_status)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });

  const { data: enrollment } = portfolio.course_id
    ? await supabase.from("enrollments").select("organization_id").eq("student_id", context.userId).eq("course_id", portfolio.course_id).maybeSingle()
    : { data: null };
  if (!authorizeAction(context, "portfolios.manage", { organizationId: enrollment?.organization_id ?? null, studentEnrolled: true }).allowed) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  await supabase.storage.from(BUCKET).remove([artifact.storage_path]);
  await supabase.from("portfolio_artifacts").delete().eq("id", artifact.id);
  await supabase.from("portfolios").update({ updated_at: new Date().toISOString() }).eq("id", portfolio.id);
  await writePortfolioAudit(supabase, context, "PORTFOLIO_ARTIFACT_DELETED", "portfolio_artifact", artifact.id, enrollment?.organization_id ?? null, {
    portfolioId: portfolio.id,
  });
  return NextResponse.json({ deleted: true });
}
