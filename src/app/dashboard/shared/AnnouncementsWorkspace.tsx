"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Megaphone, Send } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import type { DemoAnnouncement } from "@/lib/demo/types";

type Role = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type Announcement = DemoAnnouncement & {
  authorName: string;
  organizationName: string | null;
  courseName: string | null;
  batchName: string | null;
  canEdit: boolean;
};
type Targets = {
  canSchedule?: boolean;
  canCreate: boolean;
  organizations: Array<{ id: string; name: string }>;
  courses: Array<{ id: string; title: string }>;
  batches: Array<{
    id: string;
    name: string;
    courseId: string;
    courseName: string;
    organizationIds: string[];
  }>;
};
const emptyTargets: Targets = { canCreate: false, organizations: [], courses: [], batches: [] };
const scopeLabels: Record<DemoAnnouncement["targetScope"], string> = {
  PLATFORM: "Platform",
  ORGANIZATION: "Organization",
  COURSE: "Course",
  BATCH: "Batch",
};

export function AnnouncementsWorkspace({ role }: { role: Role }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [targets, setTargets] = useState<Targets>(emptyTargets);
  const [targetScope, setTargetScope] = useState<DemoAnnouncement["targetScope"]>(
    role === "TEACHER" ? "BATCH" : "ORGANIZATION"
  );
  const [organizationId, setOrganizationId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<"ANNOUNCEMENT" | "ALERT">("ANNOUNCEMENT");
  const [mode, setMode] = useState<"PUBLISH_NOW" | "SAVE_DRAFT" | "SCHEDULE">("PUBLISH_NOW");
  const [scheduledAt, setScheduledAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const availableBatches = useMemo(
    () =>
      targets.batches.filter(
        (batch) =>
          (!organizationId || batch.organizationIds.includes(organizationId)) &&
          (targetScope !== "COURSE" || !courseId || batch.courseId === courseId)
      ),
    [targets.batches, organizationId, targetScope, courseId]
  );
  const availableCourses = useMemo(
    () =>
      targets.courses.filter((course) =>
        targets.batches.some(
          (batch) => batch.courseId === course.id && batch.organizationIds.includes(organizationId)
        )
      ),
    [targets.courses, targets.batches, organizationId]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/announcements", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load announcements.");
      setAnnouncements(data.announcements as Announcement[]);
      setTargets(data.targets as Targets);
      setOrganizationId((current) => current || data.targets.organizations[0]?.id || "");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load announcements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!availableBatches.some((batch) => batch.id === batchId)) {
      setBatchId(availableBatches[0]?.id ?? "");
    }
  }, [availableBatches, batchId]);

  useEffect(() => {
    if (!availableCourses.some((course) => course.id === courseId)) {
      setCourseId(availableCourses[0]?.id ?? "");
    }
  }, [availableCourses, courseId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (targetScope !== "PLATFORM" && !organizationId) {
      setError("Choose an organization for this audience.");
      return;
    }
    if ((targetScope === "COURSE" && !courseId) || (targetScope === "BATCH" && !batchId)) {
      setError("Choose the course or batch audience.");
      return;
    }
    if (mode === "SCHEDULE" && (!scheduledAt || new Date(scheduledAt).getTime() <= Date.now())) {
      setError("Choose a future publication time.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          title,
          body,
          category,
          targetScope,
          organizationId: targetScope === "PLATFORM" ? null : organizationId,
          courseId: targetScope === "COURSE" ? courseId : null,
          batchId: targetScope === "BATCH" ? batchId : null,
          mode,
          scheduledAt: mode === "SCHEDULE" ? new Date(scheduledAt).toISOString() : null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Announcement could not be saved.");
      setTitle("");
      setBody("");
      setScheduledAt("");
      setMode("PUBLISH_NOW");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Announcement could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function transition(announcement: Announcement, action: "publish" | "archive") {
    setBusy(true);
    try {
      const response = await fetch("/api/v1/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, announcementId: announcement.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Announcement could not be updated.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Announcement could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Updates & Notices"
        title="Announcements"
        description="Share platform, organization, course, or batch updates. Published announcements notify their selected audience."
      />

      {error && (
        <AlertBanner tone="error" role="alert">
          {error.replaceAll("_", " ")}
        </AlertBanner>
      )}

      {targets.canCreate && (
        <Card className="p-5">
          <SectionHeader
            icon={<Megaphone className="h-4 w-4" />}
            title="Compose announcement"
            description="Audience scope is checked by the server against your account and assigned work."
          />
          <form onSubmit={submit} className="mt-4 space-y-3.5">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="acc-form-field">
                Audience scope
                <select
                  disabled={role === "TEACHER"}
                  value={targetScope}
                  onChange={(event) => {
                    setTargetScope(event.target.value as typeof targetScope);
                    setCourseId("");
                    setBatchId("");
                  }}
                >
                  {(role === "TEACHER"
                    ? ["BATCH"]
                    : role === "ORGANIZATION_COORDINATOR"
                    ? ["ORGANIZATION", "COURSE", "BATCH"]
                    : ["PLATFORM", "ORGANIZATION", "COURSE", "BATCH"]
                  ).map((item) => (
                    <option key={item} value={item}>
                      {scopeLabels[item as keyof typeof scopeLabels]}
                    </option>
                  ))}
                </select>
              </label>

              {role === "SUPER_ADMIN" && (
                <label className="acc-form-field">
                  Message type
                  <select
                    value={category}
                    onChange={(event) => setCategory(event.target.value as "ANNOUNCEMENT" | "ALERT")}
                  >
                    <option value="ANNOUNCEMENT">Announcement (floating notice + bell)</option>
                    <option value="ALERT">Urgent Alert (highlighted floating alert + bell)</option>
                  </select>
                </label>
              )}

              {targetScope !== "PLATFORM" && (
                <label className="acc-form-field">
                  Organization
                  <select
                    value={organizationId}
                    onChange={(event) => {
                      setOrganizationId(event.target.value);
                      setBatchId("");
                    }}
                  >
                    <option value="">Choose organization</option>
                    {targets.organizations.map((organization) => (
                      <option key={organization.id} value={organization.id}>
                        {organization.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {targetScope === "COURSE" && (
                <label className="acc-form-field">
                  Course
                  <select
                    value={courseId}
                    onChange={(event) => {
                      setCourseId(event.target.value);
                      setBatchId("");
                    }}
                  >
                    <option value="">Choose course</option>
                    {availableCourses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {targetScope === "BATCH" && (
                <label className="acc-form-field">
                  Batch
                  <select value={batchId} onChange={(event) => setBatchId(event.target.value)}>
                    <option value="">Choose batch</option>
                    {availableBatches.map((batch) => (
                      <option key={batch.id} value={batch.id}>
                        {batch.name} · {batch.courseName}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="acc-form-field">
                Publication
                <select
                  value={mode}
                  onChange={(event) => setMode(event.target.value as typeof mode)}
                >
                  <option value="PUBLISH_NOW">Publish now</option>
                  <option value="SAVE_DRAFT">Save draft</option>
                  {targets.canSchedule !== false && <option value="SCHEDULE">Schedule</option>}
                </select>
              </label>

              {mode === "SCHEDULE" && (
                <label className="acc-form-field">
                  Publish at
                  <input
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(event) => setScheduledAt(event.target.value)}
                  />
                </label>
              )}
            </div>

            <label className="acc-form-field">
              Title
              <input
                required
                minLength={4}
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Short announcement title"
              />
            </label>
            <label className="acc-form-field">
              Message
              <textarea
                required
                minLength={10}
                maxLength={8000}
                rows={4}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Write the update for your audience"
              />
            </label>
            <button
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {mode === "PUBLISH_NOW"
                ? "Publish announcement"
                : mode === "SCHEDULE"
                ? "Schedule announcement"
                : "Save draft"}
            </button>
          </form>
        </Card>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">
            {targets.canCreate ? "Manage announcements" : "For you"}
          </h2>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {announcements.length} updates
          </span>
        </div>

        {loading ? (
          <SkeletonBlock className="h-36 w-full" />
        ) : announcements.length ? (
          announcements.map((item) => (
            <Card id={`announcement-${item.id}`} key={item.id} className="scroll-mt-24 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[var(--text-primary)]">{item.title}</h3>
                    <StatusBadge
                      tone={
                        item.status === "PUBLISHED"
                          ? "success"
                          : item.status === "SCHEDULED"
                          ? "info"
                          : item.status === "DRAFT"
                          ? "neutral"
                          : "brand"
                      }
                    >
                      {item.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {scopeLabels[item.targetScope]}
                    {item.organizationName ? ` · ${item.organizationName}` : ""}
                    {item.courseName ? ` · ${item.courseName}` : ""}
                    {item.batchName ? ` · ${item.batchName}` : ""} · {item.authorName}
                  </p>
                </div>

                {item.canEdit && (
                  <div className="flex gap-2">
                    {item.status !== "PUBLISHED" && item.status !== "ARCHIVED" && (
                      <button
                        disabled={busy}
                        onClick={() => void transition(item, "publish")}
                        className="rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3 py-1.5 text-xs font-bold text-[var(--primary-accessible)]"
                      >
                        Publish now
                      </button>
                    )}
                    {item.status !== "ARCHIVED" && (
                      <button
                        disabled={busy}
                        onClick={() => void transition(item, "archive")}
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        Archive
                      </button>
                    )}
                  </div>
                )}
              </div>

              <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                {item.body}
              </p>

              {role === "STUDENT" && item.courseId && (
                <Link
                  href={`/dashboard/student/learning-path?courseId=${encodeURIComponent(
                    item.courseId
                  )}`}
                  className="mt-3 inline-flex rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3.5 py-2 text-xs font-bold text-[var(--primary-accessible)]"
                >
                  Open related course
                </Link>
              )}

              <p className="mt-3 text-[11px] text-[var(--text-muted)] tabular-nums">
                {item.status === "SCHEDULED" && item.scheduledAt
                  ? `Scheduled for ${new Date(item.scheduledAt).toLocaleString()}`
                  : item.publishedAt
                  ? `Published ${new Date(item.publishedAt).toLocaleString()}`
                  : `Created ${new Date(item.createdAt).toLocaleString()}`}
              </p>
            </Card>
          ))
        ) : (
          <Card className="p-8 text-center text-xs text-[var(--text-muted)]">
            No announcements are available to this account.
          </Card>
        )}
      </section>
    </div>
  );
}
