"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Plus, RefreshCw } from "lucide-react";
import { Dialog, PromptDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import {
  calendarDateKeys,
  karachiDateKey,
  shiftCalendarMonth,
  shiftKarachiDateKey,
} from "@/lib/schedule/calendar";

type Role = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type ClassItem = {
  id: string;
  batchId: string;
  courseId: string;
  lectureId: string;
  teacherId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  deliveryMode: "IN_PERSON" | "HYBRID" | "ONLINE";
  classroomLocation: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  courseName: string;
  batchName: string;
  lectureTitle: string;
  teacherName: string;
  canStartAttendance: boolean;
};
type BatchChoice = {
  id: string;
  courseId: string;
  name: string;
  courseName: string;
  lectures: Array<{ id: string; title: string; lectureNumber: number }>;
  teachers: Array<{ id: string; name: string }>;
};
type ChangeRequest = {
  id: string;
  classId: string;
  classTitle: string;
  requesterName: string;
  requestedStartsAt: string;
  requestedEndsAt: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decisionReason: string | null;
};
type Payload = {
  classes: ClassItem[];
  batches: BatchChoice[];
  scheduleChangeRequests: ChangeRequest[];
  canManage: boolean;
  canReviewRequests: boolean;
  timezone: string;
};

type ScheduleDialog =
  | { kind: "edit_time"; item: ClassItem }
  | { kind: "reschedule_time"; item: ClassItem }
  | { kind: "reschedule_reason"; item: ClassItem; proposed: string }
  | { kind: "review"; item: ChangeRequest; decision: "APPROVED" | "REJECTED" }
  | { kind: "cancel"; item: ClassItem };

const localInput = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
};
const karachiIso = (local: string) => new Date(`${local}:00+05:00`).toISOString();
const dateInKarachi = (date: string, options: Intl.DateTimeFormatOptions = {}) =>
  new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", ...options }).format(
    new Date(date)
  );

export function ScheduleWorkspace({ role }: { role: Role }) {
  const [payload, setPayload] = useState<Payload>({
    classes: [],
    batches: [],
    scheduleChangeRequests: [],
    canManage: false,
    canReviewRequests: false,
    timezone: "Asia/Karachi",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [startedSessionId, setStartedSessionId] = useState<string | null>(null);
  const [filter, setFilter] = useState("UPCOMING");
  const [calendarDate, setCalendarDate] = useState(() => karachiDateKey(new Date()));
  const [batchId, setBatchId] = useState("");
  const [lectureId, setLectureId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState(localInput(new Date(Date.now() + 86400000)));
  const [endsAt, setEndsAt] = useState(localInput(new Date(Date.now() + 86400000 + 3600000)));
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState<ClassItem["deliveryMode"]>("IN_PERSON");
  const [recurrenceWeeks, setRecurrenceWeeks] = useState(1);
  const [dialog, setDialog] = useState<ScheduleDialog | null>(null);
  const [proposedTime, setProposedTime] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/schedules", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load the timetable.");
      setPayload(data);
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the timetable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedBatch = payload.batches.find((item) => item.id === batchId);
  const weekKeys = useMemo(() => calendarDateKeys(calendarDate, "WEEK"), [calendarDate]);
  const monthKeys = useMemo(() => calendarDateKeys(calendarDate, "MONTH"), [calendarDate]);
  const visibleClasses = useMemo(
    () =>
      payload.classes
        .filter((item) => {
          const day = karachiDateKey(item.startsAt);
          if (filter === "WEEK") return day >= weekKeys[0] && day <= weekKeys.at(-1)!;
          if (filter === "MONTH") return day.slice(0, 7) === calendarDate.slice(0, 7);
          if (filter === "ALL") return true;
          if (filter === "TODAY") return day === karachiDateKey(new Date());
          return (
            new Date(item.endsAt).getTime() >= Date.now() &&
            item.status !== "CANCELLED" &&
            item.status !== "COMPLETED"
          );
        })
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [payload.classes, filter, weekKeys, calendarDate]
  );

  const calendarDays = filter === "WEEK" ? weekKeys : filter === "MONTH" ? monthKeys : [];
  const calendarHeading =
    filter === "WEEK"
      ? `${dateInKarachi(`${weekKeys[0]}T12:00:00+05:00`, { month: "short", day: "numeric" })} – ${dateInKarachi(`${weekKeys[6]}T12:00:00+05:00`, { month: "short", day: "numeric", year: "numeric" })}`
      : dateInKarachi(`${calendarDate.slice(0, 7)}-01T12:00:00+05:00`, {
          month: "long",
          year: "numeric",
        });

  function moveCalendar(direction: number) {
    setCalendarDate((current) =>
      filter === "WEEK"
        ? shiftKarachiDateKey(current, direction * 7)
        : shiftCalendarMonth(current, direction)
    );
  }

  function classesForDay(day: string) {
    return visibleClasses.filter((item) => karachiDateKey(item.startsAt) === day);
  }

  async function mutate(body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Schedule action failed.");
      setMessage(
        body.action === "create"
          ? `${data.classes.length} class${data.classes.length === 1 ? "" : "es"} scheduled.`
          : "Timetable updated."
      );
      await load();
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Schedule action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function createClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!batchId || !lectureId || !title.trim()) {
      setMessage("Select a batch and lecture, and enter a class title.");
      return;
    }
    const ok = await mutate({
      action: "create",
      title,
      batchId,
      lectureId,
      ...(role === "TEACHER" ? {} : { teacherId }),
      startsAt: karachiIso(startsAt),
      endsAt: karachiIso(endsAt),
      deliveryMode: mode,
      classroomLocation: location,
      recurrenceWeeks,
    });
    if (ok) {
      setTitle("");
      setLocation("");
      setRecurrenceWeeks(1);
    }
  }

  async function startAttendance(item: ClassItem) {
    setBusy(true);
    setMessage("");
    setStartedSessionId(null);
    try {
      const response = await fetch("/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_session", scheduledClassId: item.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not start attendance.");
      if (data.session?.id) {
        setStartedSessionId(String(data.session.id));
      }
      setMessage(
        `Live attendance started for ${item.title}.`
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start attendance.");
    } finally {
      setBusy(false);
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Academic Calendar · ${payload.timezone}`}
        title={
          role === "STUDENT"
            ? "My Timetable"
            : role === "TEACHER"
            ? "My Teaching Timetable"
            : role === "ORGANIZATION_COORDINATOR"
            ? "Organization Timetable"
            : "Class Scheduling"
        }
        description="One shared timetable connecting course lectures, batches, assigned teachers, and attendance sessions."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />

      {message && (
        <AlertBanner tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{message}</span>
            {startedSessionId && (
              <Link
                href={`/dashboard/teacher/attendance/lcd/${startedSessionId}`}
                className="inline-flex items-center rounded-lg bg-[#191817] px-3 py-1 text-xs font-semibold text-white hover:bg-black"
              >
                Open classroom LCD →
              </Link>
            )}
          </div>
        </AlertBanner>
      )}

      {payload.canManage && (
        <Card className="p-5">
          <SectionHeader
            icon={<Plus className="h-4 w-4" />}
            title="Schedule a class"
            description="Conflicts are checked before saving; weekly repeats create separate class records."
          />
          <form
            onSubmit={(event) => void createClass(event)}
            className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <label className="acc-form-field">
              Class title
              <input
                required
                minLength={3}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Lecture or class title"
              />
            </label>
            <label className="acc-form-field">
              Batch
              <select
                required
                value={batchId}
                onChange={(event) => {
                  const value = event.target.value;
                  setBatchId(value);
                  setLectureId("");
                  setTeacherId(
                    payload.batches.find((batch) => batch.id === value)?.teachers[0]?.id ?? ""
                  );
                }}
              >
                <option value="">Choose batch</option>
                {payload.batches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.courseName}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Lecture
              <select
                required
                value={lectureId}
                onChange={(event) => setLectureId(event.target.value)}
              >
                <option value="">Choose published lecture</option>
                {selectedBatch?.lectures.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.lectureNumber}. {item.title}
                  </option>
                ))}
              </select>
            </label>
            {role !== "TEACHER" && (
              <div className="acc-form-field">
                <label className="acc-form-field">
                  Assigned teacher
                  <select
                    required
                    value={teacherId}
                    onChange={(event) => setTeacherId(event.target.value)}
                  >
                    <option value="">Choose teacher</option>
                    {selectedBatch?.teachers.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedBatch && (
                  <span className="mt-1 block text-[11px] text-[var(--text-muted)]">
                    Showing {selectedBatch.teachers.length} teacher{selectedBatch.teachers.length === 1 ? "" : "s"} assigned to this batch.{" "}
                    <Link
                      href={role === "ADMIN" ? "/dashboard/admin/academics?tab=batches" : "/dashboard/super-admin/academics?tab=batches"}
                      className="font-semibold text-[var(--primary-accessible)] hover:underline"
                    >
                      Assign teachers in Batches →
                    </Link>
                  </span>
                )}
              </div>
            )}
            <label className="acc-form-field">
              Starts (Asia/Karachi)
              <input
                required
                type="datetime-local"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
              />
            </label>
            <label className="acc-form-field">
              Ends (Asia/Karachi)
              <input
                required
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
              />
            </label>
            <label className="acc-form-field">
              Delivery
              <select
                value={mode}
                onChange={(event) => setMode(event.target.value as ClassItem["deliveryMode"])}
              >
                <option value="IN_PERSON">In person</option>
                <option value="HYBRID">Hybrid</option>
                <option value="ONLINE">Online</option>
              </select>
            </label>
            <label className="acc-form-field">
              Classroom / meeting link
              <input
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Room 204 or meeting link"
              />
            </label>
            <label className="acc-form-field">
              Repeat weekly
              <select
                value={recurrenceWeeks}
                onChange={(event) => setRecurrenceWeeks(Number(event.target.value))}
              >
                {Array.from({ length: 12 }, (_, index) => (
                  <option key={index + 1} value={index + 1}>
                    {index + 1} week{index ? "s" : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <button
                disabled={busy}
                className="h-[42px] w-full rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {busy ? "Saving…" : "Create scheduled class"}
              </button>
            </div>
          </form>
        </Card>
      )}

      {(payload.canReviewRequests ||
        (role === "TEACHER" && payload.scheduleChangeRequests.length > 0)) && (
        <Card className="p-5">
          <SectionHeader title="Reschedule requests" />
          <div className="mt-3 divide-y divide-[var(--border)]">
            {payload.scheduleChangeRequests.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <b className="text-sm">{item.classTitle}</b>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {item.requesterName} · Proposed{" "}
                    {dateInKarachi(item.requestedStartsAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    · {item.reason}
                  </p>
                  {item.decisionReason && (
                    <p className="text-xs text-[var(--text-muted)]">
                      Decision: {item.decisionReason}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    tone={
                      item.status === "APPROVED"
                        ? "success"
                        : item.status === "REJECTED"
                        ? "error"
                        : "warning"
                    }
                  >
                    {item.status}
                  </StatusBadge>
                  {payload.canReviewRequests && item.status === "PENDING" && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => setDialog({ kind: "review", item, decision: "APPROVED" })}
                        className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => setDialog({ kind: "review", item, decision: "REJECTED" })}
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                      >
                        Decline
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {!payload.scheduleChangeRequests.length && (
              <p className="py-4 text-xs text-[var(--text-muted)]">No reschedule requests.</p>
            )}
          </div>
        </Card>
      )}

      {(filter === "WEEK" || filter === "MONTH") && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
            <div>
              <h2 className="text-sm font-bold">
                {filter === "WEEK" ? "Weekly timetable" : "Monthly timetable"}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">{calendarHeading} · Asia/Karachi</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalendarDate(karachiDateKey(new Date()))}
                className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => moveCalendar(-1)}
                className="rounded-xl border border-[var(--border)] p-2 text-[var(--text-secondary)] hover:bg-[var(--primary-soft)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => moveCalendar(1)}
                className="rounded-xl border border-[var(--border)] p-2 text-[var(--text-secondary)] hover:bg-[var(--primary-soft)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              <div className="grid grid-cols-7 border-b border-[var(--border)] bg-[var(--background)] text-center text-[11px] font-bold text-[var(--text-muted)]">
                {[
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                  "Sunday",
                ].map((day) => (
                  <div key={day} className="border-r border-[var(--border)] px-2 py-2.5 last:border-r-0">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {calendarDays.map((day) => {
                  const events = classesForDay(day);
                  const outsideMonth =
                    filter === "MONTH" && day.slice(0, 7) !== calendarDate.slice(0, 7);
                  const isToday = day === karachiDateKey(new Date());
                  return (
                    <div
                      key={day}
                      className={`min-h-28 border-b border-r border-[var(--border)] p-2 last:border-r-0 ${
                        outsideMonth
                          ? "bg-[var(--background)]/70 text-[var(--text-muted)]"
                          : "bg-[var(--surface)]"
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            isToday
                              ? "grid h-6 w-6 place-items-center rounded-full bg-[var(--primary)] text-white"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {Number(day.slice(-2))}
                        </span>
                        {events.length > 0 && (
                          <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                            {events.length}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {events.slice(0, 3).map((item) => (
                          <div
                            key={item.id}
                            title={`${item.title} · ${item.courseName} · ${item.batchName}`}
                            className="truncate rounded-md border-l-2 border-[var(--primary)] bg-[var(--primary-soft)] px-1.5 py-1 text-[10px] leading-4 text-[var(--text-primary)]"
                          >
                            <b className="tabular-nums">
                              {dateInKarachi(item.startsAt, {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </b>{" "}
                            {item.title}
                          </div>
                        ))}
                        {events.length > 3 && (
                          <p className="px-1 text-[10px] text-[var(--text-muted)]">
                            +{events.length - 3} more
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4 sm:p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
              <CalendarDays className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">
                {filter === "TODAY"
                  ? "Today's classes"
                  : filter === "UPCOMING"
                  ? "Upcoming classes"
                  : filter === "WEEK"
                  ? "Classes this week"
                  : filter === "MONTH"
                  ? "Classes this month"
                  : "Academic calendar"}
              </h2>
              <p className="text-xs text-[var(--text-muted)] tabular-nums">
                {visibleClasses.length} classes · displayed in Asia/Karachi
              </p>
            </div>
          </div>
          <select
            aria-label="Filter timetable range"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="h-9 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs font-semibold"
          >
            <option value="UPCOMING">Upcoming</option>
            <option value="TODAY">Today</option>
            <option value="WEEK">This week</option>
            <option value="MONTH">This month</option>
            <option value="ALL">All classes</option>
          </select>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {visibleClasses.map((item) => (
            <article
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
            >
              <div className="min-w-56 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-sm text-[var(--text-primary)]">{item.title}</b>
                  <StatusBadge
                    tone={
                      item.status === "IN_PROGRESS"
                        ? "brand"
                        : item.status === "COMPLETED"
                        ? "success"
                        : item.status === "CANCELLED"
                        ? "error"
                        : "neutral"
                    }
                  >
                    {item.status.replaceAll("_", " ")}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {item.courseName} · {item.batchName} · {item.lectureTitle}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)] tabular-nums">
                  <span>
                    <Clock3 className="mr-1 inline h-3.5 w-3.5" />
                    {dateInKarachi(item.startsAt, {
                      weekday: "short",
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    –{dateInKarachi(item.endsAt, { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span>{item.teacherName}</span>
                  <span>
                    <MapPin className="mr-1 inline h-3.5 w-3.5" />
                    {item.classroomLocation || item.deliveryMode.replace("_", " ")}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {item.canStartAttendance && item.status === "SCHEDULED" && (
                  <button
                    disabled={busy}
                    onClick={() => void startAttendance(item)}
                    className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                  >
                    Start attendance
                  </button>
                )}
                {payload.canManage && item.status === "SCHEDULED" && (
                  <>
                    {role === "TEACHER" ? (
                      <button
                        disabled={busy}
                        onClick={() => {
                          setProposedTime(localInput(new Date(item.startsAt)));
                          setDialog({ kind: "reschedule_time", item });
                        }}
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                      >
                        Request reschedule
                      </button>
                    ) : (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => {
                            setProposedTime(localInput(new Date(item.startsAt)));
                            setDialog({ kind: "edit_time", item });
                          }}
                          className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                        >
                          Reschedule
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setDialog({ kind: "cancel", item })}
                          className="rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </>
                )}
                {payload.canManage &&
                  (item.status === "SCHEDULED" || item.status === "IN_PROGRESS") && (
                    <button
                      disabled={busy}
                      onClick={() => void mutate({ action: "complete", classId: item.id })}
                      className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      Mark complete
                    </button>
                  )}
              </div>
            </article>
          ))}
          {loading && !visibleClasses.length && (
            <p className="p-8 text-center text-xs text-[var(--text-muted)]">Loading timetable…</p>
          )}
          {!loading && !visibleClasses.length && (
            <p className="p-8 text-center text-xs text-[var(--text-muted)]">
              No classes match this calendar view.
            </p>
          )}
        </div>
      </Card>

      {/* Date/Time Reschedule Dialog */}
      <Dialog
        open={dialog?.kind === "edit_time" || dialog?.kind === "reschedule_time"}
        onClose={() => setDialog(null)}
        title={dialog?.kind === "edit_time" ? "Reschedule Class" : "Request Class Reschedule"}
        description="Choose the new start time in Asia/Karachi (PKT). Duration is preserved automatically."
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!dialog || (dialog.kind !== "edit_time" && dialog.kind !== "reschedule_time")) {
              return;
            }
            const start = new Date(`${proposedTime}:00+05:00`);
            if (Number.isNaN(start.getTime())) {
              setMessage("Enter a valid date and time in Asia/Karachi.");
              return;
            }
            if (dialog.kind === "edit_time") {
              const duration =
                new Date(dialog.item.endsAt).getTime() - new Date(dialog.item.startsAt).getTime();
              void mutate({
                action: "update",
                classId: dialog.item.id,
                startsAt: start.toISOString(),
                endsAt: new Date(start.getTime() + duration).toISOString(),
              });
              setDialog(null);
            } else {
              setDialog({
                kind: "reschedule_reason",
                item: dialog.item,
                proposed: proposedTime,
              });
            }
          }}
          className="space-y-4"
        >
          <label className="acc-form-field">
            New start time (Asia/Karachi)
            <input
              type="datetime-local"
              required
              value={proposedTime}
              onChange={(event) => setProposedTime(event.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDialog(null)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
            >
              {dialog?.kind === "edit_time" ? "Save time" : "Next"}
            </button>
          </div>
        </form>
      </Dialog>

      {/* Reason Dialogs */}
      <PromptDialog
        open={
          dialog?.kind === "reschedule_reason" ||
          dialog?.kind === "review" ||
          dialog?.kind === "cancel"
        }
        onClose={() => setDialog(null)}
        onSubmit={(reason) => {
          if (!dialog) return;
          if (dialog.kind === "reschedule_reason") {
            const start = new Date(`${dialog.proposed}:00+05:00`);
            const duration =
              new Date(dialog.item.endsAt).getTime() - new Date(dialog.item.startsAt).getTime();
            void mutate({
              action: "request_reschedule",
              classId: dialog.item.id,
              startsAt: start.toISOString(),
              endsAt: new Date(start.getTime() + duration).toISOString(),
              reason,
            });
          } else if (dialog.kind === "review") {
            void mutate({
              action: "review_reschedule",
              requestId: dialog.item.id,
              classId: dialog.item.classId,
              decision: dialog.decision,
              reason,
            });
          } else if (dialog.kind === "cancel") {
            void mutate({ action: "cancel", classId: dialog.item.id, reason });
          }
          setDialog(null);
        }}
        busy={busy}
        tone={
          dialog?.kind === "cancel" || (dialog?.kind === "review" && dialog.decision === "REJECTED")
            ? "danger"
            : "primary"
        }
        title={
          dialog?.kind === "reschedule_reason"
            ? "Reason for reschedule request"
            : dialog?.kind === "review"
            ? `${dialog.decision === "APPROVED" ? "Approve" : "Decline"} reschedule request`
            : "Cancel scheduled class"
        }
        label="Reason"
        minLength={dialog?.kind === "cancel" ? 5 : 8}
        confirmLabel={dialog?.kind === "cancel" ? "Cancel class" : "Submit"}
      />
    </div>
  );
}
