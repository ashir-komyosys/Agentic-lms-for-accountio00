import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type TopicRow = {
  id: string;
  organization_id: string;
  course_id: string;
  batch_id: string | null;
  lecture_id: string | null;
  author_id: string;
  title: string;
  body: string;
  status: "OPEN" | "RESOLVED" | "ARCHIVED";
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
};

type ScopeEntry = {
  courseId: string;
  courseTitle: string;
  organizationId: string;
  batchId: string | null;
  batchName: string;
};

async function loadActorScope(context: ServerAuthContext, supabase: AdminClient) {
  const [
    { data: batchesData },
    { data: batchOrgsData },
    { data: coursesData },
    { data: teacherData },
    { data: enrollmentsData },
  ] = await Promise.all([
    supabase.from("batches").select("id, course_id, name, status").eq("status", "ACTIVE"),
    supabase.from("batch_organizations").select("batch_id, organization_id"),
    supabase.from("courses").select("id, title, status").neq("status", "ARCHIVED"),
    context.primaryRole === "TEACHER"
      ? supabase.from("teacher_assignments").select("batch_id, course_id").eq("teacher_id", context.userId).eq("is_active", true)
      : Promise.resolve({ data: [] as Array<{ batch_id: string; course_id: string }> }),
    context.primaryRole === "STUDENT"
      ? supabase.from("enrollments").select("batch_id, course_id, organization_id").eq("student_id", context.userId).in("status", ["ACTIVE", "COMPLETED"])
      : Promise.resolve({ data: [] as Array<{ batch_id: string; course_id: string; organization_id: string }> }),
  ]);

  const courseMap = new Map((coursesData ?? []).map((c) => [c.id, c]));
  const batchMap = new Map((batchesData ?? []).map((b) => [b.id, b]));
  const orgsByBatch = new Map<string, string[]>();
  for (const bo of batchOrgsData ?? []) {
    const list = orgsByBatch.get(bo.batch_id) ?? [];
    list.push(bo.organization_id);
    orgsByBatch.set(bo.batch_id, list);
  }
  const teacherBatchIds = new Set((teacherData ?? []).map((t) => t.batch_id));
  const studentEnrollments = enrollmentsData ?? [];

  function canAccessScope(
    courseId: string,
    batchId: string | null,
    organizationId: string,
    permission: string
  ): boolean {
    if (!authorizeAction(context, permission, { organizationId }).allowed) return false;
    if (context.primaryRole === "SUPER_ADMIN") return true;
    if (context.primaryRole === "ADMIN") {
      return context.subject.activeOrgMemberships.length === 0 || context.subject.activeOrgMemberships.includes(organizationId);
    }
    if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
      return context.subject.activeOrgMemberships.includes(organizationId);
    }
    if (context.primaryRole === "TEACHER") {
      if (batchId) {
        return teacherBatchIds.has(batchId) && (orgsByBatch.get(batchId) ?? []).includes(organizationId);
      }
      return (batchesData ?? []).some(
        (b) => b.course_id === courseId && teacherBatchIds.has(b.id) && (orgsByBatch.get(b.id) ?? []).includes(organizationId)
      );
    }
    return studentEnrollments.some(
      (e) => e.course_id === courseId && e.organization_id === organizationId && (!batchId || e.batch_id === batchId)
    );
  }

  function buildScopeOptions(): ScopeEntry[] {
    const results = new Map<string, ScopeEntry>();
    for (const batch of batchesData ?? []) {
      const course = courseMap.get(batch.course_id);
      if (!course) continue;
      for (const orgId of orgsByBatch.get(batch.id) ?? []) {
        if (canAccessScope(course.id, null, orgId, "discussions.create")) {
          results.set(`${course.id}:${orgId}:course`, {
            courseId: course.id,
            courseTitle: course.title,
            organizationId: orgId,
            batchId: null,
            batchName: "Course-wide",
          });
        }
        if (canAccessScope(course.id, batch.id, orgId, "discussions.create")) {
          results.set(`${course.id}:${orgId}:${batch.id}`, {
            courseId: course.id,
            courseTitle: course.title,
            organizationId: orgId,
            batchId: batch.id,
            batchName: batch.name,
          });
        }
      }
    }
    return [...results.values()];
  }

  return { courseMap, batchMap, canAccessScope, buildScopeOptions };
}

async function writeDiscussionAudit(
  supabase: AdminClient,
  context: ServerAuthContext,
  action: string,
  resourceType: string,
  resourceId: string,
  organizationId: string,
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

export async function getSupabaseDiscussions(context: ServerAuthContext, request: Request) {
  const supabase = createSupabaseAdminClient();
  const { courseMap, canAccessScope, buildScopeOptions } = await loadActorScope(context, supabase);
  const params = new URL(request.url).searchParams;
  const search = (params.get("q") ?? "").trim().toLocaleLowerCase();
  const requestedStatus = params.get("status");

  const { data: topicsData, error } = await supabase
    .from("discussion_topics")
    .select("id, organization_id, course_id, batch_id, lecture_id, author_id, title, body, status, is_pinned, created_at, updated_at")
    .order("is_pinned", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: "DISCUSSIONS_LOAD_FAILED", message: "Could not load discussions." }, { status: 500 });
  }

  const visibleTopics = ((topicsData ?? []) as TopicRow[])
    .filter((topic) => {
      const canView = canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.view");
      if (!canView) return false;
      const canMod = canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.moderate");
      if (topic.status === "ARCHIVED" && !canMod) return false;
      if (requestedStatus && requestedStatus !== "ALL" && topic.status !== requestedStatus) return false;
      if (search && !`${topic.title} ${topic.body}`.toLocaleLowerCase().includes(search)) return false;
      return true;
    })
    .slice(0, 100);

  const topicIds = visibleTopics.map((t) => t.id);
  const [{ data: repliesData }, { data: reportsData }, { data: lecturesData }] = await Promise.all([
    topicIds.length
      ? supabase
          .from("discussion_replies")
          .select("id, topic_id, author_id, body, is_instructor_response, is_hidden, created_at")
          .in("topic_id", topicIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] }),
    topicIds.length
      ? supabase
          .from("discussion_reports")
          .select("id, topic_id, reply_id, reported_by, reason, status, reviewed_by, reviewed_at, resolution_note, created_at")
          .in("topic_id", topicIds)
          .eq("status", "OPEN")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase.from("lectures").select("id, title, course_id, status").eq("status", "PUBLISHED"),
  ]);

  const userIds = new Set<string>();
  for (const t of visibleTopics) userIds.add(t.author_id);
  for (const r of repliesData ?? []) userIds.add(r.author_id);
  for (const rep of reportsData ?? []) userIds.add(rep.reported_by);

  const { data: usersData } = userIds.size
    ? await supabase.from("user_profiles").select("id, full_name").in("id", [...userIds])
    : { data: [] };
  const userMap = new Map((usersData ?? []).map((u) => [u.id, u.full_name]));

  const scopes = buildScopeOptions();
  const formattedTopics = visibleTopics.map((topic) => {
    const moderator = canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.moderate");
    const canReportBase = topic.status !== "ARCHIVED" && canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.report");
    const topicReplies = (repliesData ?? []).filter((r) => r.topic_id === topic.id && (!r.is_hidden || moderator));
    const openReports = (reportsData ?? []).filter((rep) => rep.topic_id === topic.id);

    return {
      id: topic.id,
      organizationId: topic.organization_id,
      courseId: topic.course_id,
      batchId: topic.batch_id,
      lectureId: topic.lecture_id,
      authorId: topic.author_id,
      title: topic.title,
      body: topic.body,
      status: topic.status,
      isPinned: topic.is_pinned,
      createdAt: topic.created_at,
      updatedAt: topic.updated_at,
      authorName: userMap.get(topic.author_id) ?? "Learner",
      canModerate: moderator,
      canReply: topic.status === "OPEN" && canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.reply"),
      canReport:
        canReportBase &&
        topic.author_id !== context.userId &&
        !openReports.some((rep) => rep.reported_by === context.userId && rep.reply_id === null),
      replies: topicReplies.map((r) => ({
        id: r.id,
        topicId: r.topic_id,
        authorId: r.author_id,
        body: r.body,
        isInstructorResponse: r.is_instructor_response,
        isHidden: Boolean(r.is_hidden && moderator),
        createdAt: r.created_at,
        authorName: userMap.get(r.author_id) ?? "Learner",
        canReport:
          canReportBase &&
          r.author_id !== context.userId &&
          !openReports.some((rep) => rep.reported_by === context.userId && rep.reply_id === r.id),
      })),
      reports: moderator
        ? openReports.map((rep) => ({
            id: rep.id,
            topicId: rep.topic_id,
            replyId: rep.reply_id,
            reportedBy: rep.reported_by,
            reason: rep.reason,
            status: rep.status,
            createdAt: rep.created_at,
            reporterName: userMap.get(rep.reported_by) ?? "User",
          }))
        : [],
    };
  });

  const relevantCourseIds = new Set([...visibleTopics.map((t) => t.course_id), ...scopes.map((s) => s.courseId)]);
  const courses = [...relevantCourseIds]
    .map((id) => courseMap.get(id))
    .filter((c): c is { id: string; title: string; status: string } => Boolean(c))
    .map(({ id, title }) => ({ id, title }));
  const lectures = (lecturesData ?? [])
    .filter((l) => relevantCourseIds.has(l.course_id))
    .map(({ id, title, course_id }) => ({ id, title, courseId: course_id }));

  return NextResponse.json({ mode: "supabase", topics: formattedTopics, scopes, courses, lectures });
}

export async function postSupabaseDiscussion(
  context: ServerAuthContext,
  input:
    | { action: "create"; courseId: string; organizationId: string; batchId: string | null; lectureId: string | null; title: string; body: string }
    | { action: "reply"; topicId: string; body: string }
    | { action: "moderate"; topicId: string; operation: "pin" | "unpin" | "resolve" | "reopen" | "archive" }
    | { action: "report"; topicId: string; replyId: string | null; reason: string }
    | { action: "resolve_report"; reportId: string; decision: "dismiss" | "action"; note: string }
) {
  const supabase = createSupabaseAdminClient();
  const { canAccessScope } = await loadActorScope(context, supabase);
  const now = new Date().toISOString();

  if (input.action === "create") {
    if (!canAccessScope(input.courseId, input.batchId, input.organizationId, "discussions.create")) {
      return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    }
    if (input.lectureId) {
      const { data: lec } = await supabase
        .from("lectures")
        .select("id")
        .eq("id", input.lectureId)
        .eq("course_id", input.courseId)
        .eq("status", "PUBLISHED")
        .maybeSingle();
      if (!lec) return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    }

    const { data: created, error } = await supabase
      .from("discussion_topics")
      .insert({
        organization_id: input.organizationId,
        course_id: input.courseId,
        batch_id: input.batchId,
        lecture_id: input.lectureId,
        author_id: context.userId,
        title: input.title,
        body: input.body,
        status: "OPEN",
        is_pinned: false,
      })
      .select("id, organization_id, course_id, batch_id, lecture_id, author_id, title, body, status, is_pinned, created_at, updated_at")
      .single();

    if (error || !created) {
      return NextResponse.json({ error: "CREATE_FAILED", message: error?.message ?? "Could not create topic." }, { status: 500 });
    }
    await writeDiscussionAudit(supabase, context, "DISCUSSION_TOPIC_CREATED", "discussion_topic", created.id, created.organization_id, {
      courseId: created.course_id,
      batchId: created.batch_id,
      lectureId: created.lecture_id,
    });
    return NextResponse.json(
      {
        topic: {
          id: created.id,
          organizationId: created.organization_id,
          courseId: created.course_id,
          batchId: created.batch_id,
          lectureId: created.lecture_id,
          authorId: created.author_id,
          title: created.title,
          body: created.body,
          status: created.status,
          isPinned: created.is_pinned,
          createdAt: created.created_at,
          updatedAt: created.updated_at,
          authorName: context.fullName,
          canModerate: canAccessScope(created.course_id, created.batch_id, created.organization_id, "discussions.moderate"),
          canReply: true,
          canReport: false,
          replies: [],
          reports: [],
        },
      },
      { status: 201 }
    );
  }

  if (input.action === "resolve_report") {
    const { data: report } = await supabase
      .from("discussion_reports")
      .select("id, topic_id, reply_id, status")
      .eq("id", input.reportId)
      .eq("status", "OPEN")
      .maybeSingle();
    const { data: topic } = report
      ? await supabase.from("discussion_topics").select("id, organization_id, course_id, batch_id").eq("id", report.topic_id).maybeSingle()
      : { data: null };
    if (!report || !topic || !canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.moderate")) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const nextStatus = input.decision === "dismiss" ? "DISMISSED" : "ACTIONED";
    await supabase
      .from("discussion_reports")
      .update({ status: nextStatus, reviewed_by: context.userId, reviewed_at: now, resolution_note: input.note || null })
      .eq("id", report.id);

    if (input.decision === "action") {
      if (report.reply_id) {
        await supabase.from("discussion_replies").update({ is_hidden: true }).eq("id", report.reply_id);
      } else {
        await supabase.from("discussion_topics").update({ status: "ARCHIVED", updated_at: now }).eq("id", topic.id);
      }
    }
    await writeDiscussionAudit(
      supabase,
      context,
      input.decision === "dismiss" ? "DISCUSSION_REPORT_DISMISSED" : "DISCUSSION_REPORT_ACTIONED",
      "discussion_report",
      report.id,
      topic.organization_id,
      { topicId: topic.id, replyId: report.reply_id }
    );
    return NextResponse.json({ report: { ...report, status: nextStatus } });
  }

  const { data: topic } = await supabase
    .from("discussion_topics")
    .select("id, organization_id, course_id, batch_id, author_id, title, status, is_pinned")
    .eq("id", input.topicId)
    .maybeSingle();
  if (!topic || !canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.view")) {
    return NextResponse.json({ error: "DISCUSSION_NOT_FOUND" }, { status: 404 });
  }

  if (input.action === "reply") {
    if (topic.status !== "OPEN") return NextResponse.json({ error: "DISCUSSION_CLOSED" }, { status: 409 });
    if (!canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.reply")) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    const { data: reply, error } = await supabase
      .from("discussion_replies")
      .insert({
        topic_id: topic.id,
        author_id: context.userId,
        body: input.body,
        is_instructor_response: context.primaryRole === "TEACHER",
      })
      .select("id, topic_id, author_id, body, is_instructor_response, is_hidden, created_at")
      .single();
    if (error || !reply) return NextResponse.json({ error: "REPLY_FAILED" }, { status: 500 });

    await supabase.from("discussion_topics").update({ updated_at: now }).eq("id", topic.id);
    if (topic.author_id !== context.userId) {
      await supabase.from("notifications").insert({
        recipient_user_id: topic.author_id,
        category: "DISCUSSION",
        title: "New course discussion reply",
        body: `${context.fullName} replied to "${topic.title}".`,
      });
    }
    await writeDiscussionAudit(supabase, context, "DISCUSSION_REPLY_CREATED", "discussion_reply", reply.id, topic.organization_id, {
      topicId: topic.id,
    });
    return NextResponse.json(
      {
        reply: {
          id: reply.id,
          topicId: reply.topic_id,
          authorId: reply.author_id,
          body: reply.body,
          isInstructorResponse: reply.is_instructor_response,
          isHidden: false,
          createdAt: reply.created_at,
          authorName: context.fullName,
        },
      },
      { status: 201 }
    );
  }

  if (input.action === "report") {
    if (!canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.report") || topic.status === "ARCHIVED") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    if (input.replyId) {
      const { data: targetReply } = await supabase
        .from("discussion_replies")
        .select("id, author_id")
        .eq("id", input.replyId)
        .eq("topic_id", topic.id)
        .maybeSingle();
      if (!targetReply || targetReply.author_id === context.userId) {
        return NextResponse.json({ error: "INVALID_REPORT_TARGET" }, { status: 422 });
      }
    } else if (topic.author_id === context.userId) {
      return NextResponse.json({ error: "INVALID_REPORT_TARGET" }, { status: 422 });
    }

    const { data: report, error } = await supabase
      .from("discussion_reports")
      .insert({
        topic_id: topic.id,
        reply_id: input.replyId,
        reported_by: context.userId,
        reason: input.reason,
        status: "OPEN",
      })
      .select("id, status")
      .single();
    if (error) {
      if (error.code === "23505") return NextResponse.json({ error: "DUPLICATE_REPORT" }, { status: 409 });
      return NextResponse.json({ error: "REPORT_FAILED" }, { status: 500 });
    }
    await writeDiscussionAudit(supabase, context, "DISCUSSION_CONTENT_REPORTED", "discussion_report", report.id, topic.organization_id, {
      topicId: topic.id,
      replyId: input.replyId,
    });
    return NextResponse.json({ report }, { status: 201 });
  }

  if (!canAccessScope(topic.course_id, topic.batch_id, topic.organization_id, "discussions.moderate")) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const updates: Record<string, unknown> = { updated_at: now };
  if (input.operation === "pin") updates.is_pinned = true;
  if (input.operation === "unpin") updates.is_pinned = false;
  if (input.operation === "resolve") updates.status = "RESOLVED";
  if (input.operation === "reopen") updates.status = "OPEN";
  if (input.operation === "archive") updates.status = "ARCHIVED";

  const { data: updated } = await supabase
    .from("discussion_topics")
    .update(updates)
    .eq("id", topic.id)
    .select("id, status, is_pinned, updated_at")
    .single();
  await writeDiscussionAudit(
    supabase,
    context,
    `DISCUSSION_${input.operation.toUpperCase()}`,
    "discussion_topic",
    topic.id,
    topic.organization_id
  );
  return NextResponse.json({ topic: updated });
}
