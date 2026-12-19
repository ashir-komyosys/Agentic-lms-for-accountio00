"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Megaphone, Send } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { DemoAnnouncement } from "@/lib/demo/types";

type Role = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type Announcement = DemoAnnouncement & { authorName: string; organizationName: string | null; courseName: string | null; batchName: string | null; canEdit: boolean };
type Targets = { canSchedule?: boolean; canCreate: boolean; organizations: Array<{ id: string; name: string }>; courses: Array<{ id: string; title: string }>; batches: Array<{ id: string; name: string; courseId: string; courseName: string; organizationIds: string[] }> };
const emptyTargets: Targets = { canCreate: false, organizations: [], courses: [], batches: [] };
const scopeLabels: Record<DemoAnnouncement["targetScope"], string> = { PLATFORM: "Platform", ORGANIZATION: "Organization", COURSE: "Course", BATCH: "Batch" };

export function AnnouncementsWorkspace({ role }: { role: Role }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [targets, setTargets] = useState<Targets>(emptyTargets);
  const [targetScope, setTargetScope] = useState<DemoAnnouncement["targetScope"]>(role === "TEACHER" ? "BATCH" : "ORGANIZATION");
  const [organizationId, setOrganizationId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"PUBLISH_NOW" | "SAVE_DRAFT" | "SCHEDULE">("PUBLISH_NOW");
  const [scheduledAt, setScheduledAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const availableBatches = useMemo(() => targets.batches.filter((batch) => (!organizationId || batch.organizationIds.includes(organizationId)) && (targetScope !== "COURSE" || !courseId || batch.courseId === courseId)), [targets.batches, organizationId, targetScope, courseId]);
  const availableCourses = useMemo(() => targets.courses.filter((course) => targets.batches.some((batch) => batch.courseId === course.id && batch.organizationIds.includes(organizationId))), [targets.courses, targets.batches, organizationId]);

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
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load announcements."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!availableBatches.some((batch) => batch.id === batchId)) setBatchId(availableBatches[0]?.id ?? ""); }, [availableBatches, batchId]);
  useEffect(() => { if (!availableCourses.some((course) => course.id === courseId)) setCourseId(availableCourses[0]?.id ?? ""); }, [availableCourses, courseId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (targetScope !== "PLATFORM" && !organizationId) { setError("Choose an organization for this audience."); return; }
    if (targetScope === "COURSE" && !courseId || targetScope === "BATCH" && !batchId) { setError("Choose the course or batch audience."); return; }
    if (mode === "SCHEDULE" && (!scheduledAt || new Date(scheduledAt).getTime() <= Date.now())) { setError("Choose a future publication time."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/announcements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", title, body, targetScope, organizationId: targetScope === "PLATFORM" ? null : organizationId, courseId: targetScope === "COURSE" ? courseId : null, batchId: targetScope === "BATCH" ? batchId : null, mode, scheduledAt: mode === "SCHEDULE" ? new Date(scheduledAt).toISOString() : null }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Announcement could not be saved.");
      setTitle(""); setBody(""); setScheduledAt(""); setMode("PUBLISH_NOW");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Announcement could not be saved."); }
    finally { setBusy(false); }
  }

  async function transition(announcement: Announcement, action: "publish" | "archive") {
    setBusy(true);
    try {
      const response = await fetch("/api/v1/announcements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, announcementId: announcement.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Announcement could not be updated.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Announcement could not be updated."); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-6xl space-y-5"><header><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Updates &amp; notices</p><h1 className="mt-1 text-2xl font-extrabold">Announcements</h1><p className="mt-1 max-w-3xl text-sm text-slate-500">Share platform, organization, course or batch updates. Published announcements send an in-app notification to their selected audience.</p></header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error.replaceAll("_", " ")}</div>}
    {targets.canCreate && <Card className="p-5"><div className="mb-4 flex items-center gap-2"><Megaphone className="h-5 w-5 text-[#EA5003]"/><div><h2 className="font-bold">Compose announcement</h2><p className="text-xs text-slate-500">Audience scope is checked by the server against your account and assigned work.</p></div></div>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-3"><label className="text-xs font-semibold">Audience scope<select disabled={role === "TEACHER"} value={targetScope} onChange={(event) => { setTargetScope(event.target.value as typeof targetScope); setCourseId(""); setBatchId(""); }} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm disabled:bg-slate-100">{(role === "TEACHER" ? ["BATCH"] : role === "ORGANIZATION_COORDINATOR" ? ["ORGANIZATION", "COURSE", "BATCH"] : ["PLATFORM", "ORGANIZATION", "COURSE", "BATCH"]).map((item) => <option key={item} value={item}>{scopeLabels[item as keyof typeof scopeLabels]}</option>)}</select></label>
          {targetScope !== "PLATFORM" && <label className="text-xs font-semibold">Organization<select value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); setBatchId(""); }} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm"><option value="">Choose organization</option>{targets.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>}
          {targetScope === "COURSE" && <label className="text-xs font-semibold">Course<select value={courseId} onChange={(event) => { setCourseId(event.target.value); setBatchId(""); }} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm"><option value="">Choose course</option>{availableCourses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>}
          {targetScope === "BATCH" && <label className="text-xs font-semibold">Batch<select value={batchId} onChange={(event) => setBatchId(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm"><option value="">Choose batch</option>{availableBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name} · {batch.courseName}</option>)}</select></label>}
          <label className="text-xs font-semibold">Publication<select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm"><option value="PUBLISH_NOW">Publish now</option><option value="SAVE_DRAFT">Save draft</option>{targets.canSchedule !== false && <option value="SCHEDULE">Schedule</option>}</select></label>
          {mode === "SCHEDULE" && <label className="text-xs font-semibold">Publish at<input type="datetime-local" required value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm"/></label>}
        </div>
        <label className="block text-xs font-semibold">Title<input required minLength={4} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5 text-sm" placeholder="Short announcement title"/></label>
        <label className="block text-xs font-semibold">Message<textarea required minLength={10} maxLength={8000} rows={4} value={body} onChange={(event) => setBody(event.target.value)} className="mt-1 w-full rounded-lg border p-2.5 text-sm" placeholder="Write the update for your audience"/></label>
        <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4"/>{mode === "PUBLISH_NOW" ? "Publish announcement" : mode === "SCHEDULE" ? "Schedule announcement" : "Save draft"}</button>
      </form>
    </Card>}
    <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="font-bold">{targets.canCreate ? "Manage announcements" : "For you"}</h2><span className="text-xs text-slate-500">{announcements.length} updates</span></div>{loading ? <Card className="p-8 text-center text-sm text-slate-500">Loading announcements…</Card> : announcements.length ? announcements.map((item) => <Card id={`announcement-${item.id}`} key={item.id} className="scroll-mt-24 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-extrabold">{item.title}</h3><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.status === "PUBLISHED" ? "bg-emerald-50 text-emerald-700" : item.status === "SCHEDULED" ? "bg-blue-50 text-blue-700" : item.status === "DRAFT" ? "bg-slate-100 text-slate-600" : "bg-orange-50 text-orange-700"}`}>{item.status}</span></div><p className="mt-1 text-xs text-slate-500">{scopeLabels[item.targetScope]}{item.organizationName ? ` · ${item.organizationName}` : ""}{item.courseName ? ` · ${item.courseName}` : ""}{item.batchName ? ` · ${item.batchName}` : ""} · {item.authorName}</p></div>{item.canEdit && <div className="flex gap-2">{item.status !== "PUBLISHED" && item.status !== "ARCHIVED" && <button disabled={busy} onClick={() => void transition(item, "publish")} className="rounded-lg border border-orange-200 px-3 py-1.5 text-xs font-bold text-[#B9470C]">Publish now</button>}{item.status !== "ARCHIVED" && <button disabled={busy} onClick={() => void transition(item, "archive")} className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-slate-500">Archive</button>}</div>}</div><p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.body}</p>{role === "STUDENT" && item.courseId && <Link href={`/dashboard/student/learning-path?courseId=${encodeURIComponent(item.courseId)}`} className="mt-3 inline-flex rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-[#B9470C]">Open related course</Link>}<p className="mt-3 text-[11px] text-slate-400">{item.status === "SCHEDULED" && item.scheduledAt ? `Scheduled for ${new Date(item.scheduledAt).toLocaleString()}` : item.publishedAt ? `Published ${new Date(item.publishedAt).toLocaleString()}` : `Created ${new Date(item.createdAt).toLocaleString()}`}</p></Card>) : <Card className="p-8 text-center text-sm text-slate-500">No announcements are available to this account.</Card>}</section>
  </div>;
}
