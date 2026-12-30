"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import {
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Download,
  QrCode,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import {
  AlertBanner,
  Card,
  KpiCard,
  PageHeader,
  ProgressBar,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

type ClassItem = {
  id: string;
  batchId: string;
  courseId: string;
  lectureId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: string;
  courseName: string;
  batchName: string;
  lectureTitle: string;
};
type Session = {
  id: string;
  scheduledClassId: string | null;
  batchId: string;
  courseId: string;
  lectureId: string | null;
  teacherId: string;
  sessionCode: string;
  status: string;
  windowMinutes: number;
  rotationSeconds: number;
  lateGraceMinutes: number;
  startedAt: string;
  expiresAt: string;
  closedAt: string | null;
  courseName: string;
  batchName: string;
  lectureTitle: string;
  presentCount: number;
  eligibleCount: number;
};
type RecordItem = {
  id: string;
  sessionId: string;
  studentId: string;
  status: string;
  checkedInAt: string | null;
  checkInMethod?: string;
  studentName: string;
  session: Session | null;
};
type RosterStudent = {
  batchId: string;
  batchName?: string;
  courseName?: string;
  studentId: string;
  studentName: string;
  studentEmail?: string;
};

function Scanner({ onToken, onClose }: { onToken: (token: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let timer = 0;
    void (async () => {
      try {
        const Detector = (
          window as unknown as {
            BarcodeDetector?: new (options?: { formats: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }
        ).BarcodeDetector;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (!active || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
        if (!detector && !canvasRef.current) {
          canvasRef.current = document.createElement("canvas");
        }
        const scan = async () => {
          if (!active || !video.current) return;
          try {
            if (detector) {
              const codes = await detector.detect(video.current);
              if (codes[0]?.rawValue) {
                onToken(codes[0].rawValue);
                return;
              }
            } else if (canvasRef.current && video.current.readyState >= 2) {
              const canvas = canvasRef.current;
              const width = video.current.videoWidth || 640;
              const height = video.current.videoHeight || 480;
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.drawImage(video.current, 0, 0, width, height);
                const img = ctx.getImageData(0, 0, width, height);
                const decoded = jsQR(img.data, width, height);
                if (decoded?.data) {
                  onToken(decoded.data);
                  return;
                }
              }
            }
          } catch {
            setError("Could not read the QR. Hold the camera steady and try again.");
          }
          timer = window.setTimeout(() => void scan(), 350);
        };
        void scan();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Camera access was not available.");
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onToken]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan classroom QR"
      className="fixed inset-0 z-[70] grid place-items-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <Card className="w-full max-w-xl p-5 acc-animate-scale-in">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <b className="text-sm">Scan classroom QR</b>
            <p className="text-xs text-[var(--text-muted)]">
              Align the classroom projector QR inside the frame.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close scanner"
            onClick={onClose}
            className="rounded-xl border border-[var(--border)] p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={video} muted playsInline className="aspect-video w-full object-cover" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-dashed border-[#EA5003]/80"
          />
        </div>
        {error && (
          <AlertBanner tone="warning" className="mt-3">
            {error}
          </AlertBanner>
        )}
        <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
          Only scan a code from your current classroom session.
        </p>
      </Card>
    </div>
  );
}

export function AttendanceWorkspace({
  role,
}: {
  role: "TEACHER" | "STUDENT" | "ORGANIZATION_COORDINATOR" | "ADMIN" | "SUPER_ADMIN";
}) {
  const router = useRouter();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [demo, setDemo] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [canCorrect, setCanCorrect] = useState(false);
  const [canCustomizeDuration, setCanCustomizeDuration] = useState(false);
  const [canExport, setCanExport] = useState(false);
  const [minimumAttendancePercent, setMinimumAttendancePercent] = useState(75);
  const [progressQuery, setProgressQuery] = useState("");
  const [progressBatchId, setProgressBatchId] = useState("ALL");
  const [progressFilter, setProgressFilter] = useState<"ALL" | "AT_RISK" | "ON_TRACK">("ALL");
  const [durationMinutes, setDurationMinutes] = useState<number>(10);
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [startingSession, setStartingSession] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [rosterSessionId, setRosterSessionId] = useState<string>("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<"LATE" | "PRESENT" | "ABSENT" | "EXCUSED">("LATE");
  const [bulkReason, setBulkReason] = useState("Manual attendance marked by staff");
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [scanner, setScanner] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/attendance", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Attendance workspace is unavailable.");
      }
      setDemo(data.mode === "demo_mock");
      setClasses(data.classes);
      setSessions(data.sessions);
      setRecords(data.records);
      setRoster(Array.isArray(data.roster) ? data.roster : []);
      setCanManage(data.canManage);
      setCanCorrect(data.canCorrect);
      setCanCustomizeDuration(Boolean(data.canCustomizeDuration));
      setCanExport(Boolean(data.canExport));
      if (typeof data.minimumAttendancePercent === "number") {
        setMinimumAttendancePercent(data.minimumAttendancePercent);
      }
      if (Array.isArray(data.sessions) && data.sessions.length > 0) {
        setRosterSessionId((prev) => prev || data.sessions[0].id);
      }
      setAvailable(true);
      setError("");
    } catch (cause) {
      setAvailable(false);
      setError(cause instanceof Error ? cause.message : "Could not load attendance.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeSessions = sessions.filter(
    (session) => session.status === "ACTIVE" && new Date(session.expiresAt).getTime() > nowMs
  );

  useEffect(() => {
    if (role === "STUDENT" || activeSessions.length === 0) return;
    const tickTimer = window.setInterval(() => setNowMs(Date.now()), 1000);
    const pollTimer = window.setInterval(() => void load(), 10_000);
    return () => {
      window.clearInterval(tickTimer);
      window.clearInterval(pollTimer);
    };
  }, [role, activeSessions.length, load]);

  const startableClasses = useMemo(() => {
    return classes
      .filter((item) => item.status === "SCHEDULED" || (demo && item.status === "IN_PROGRESS"))
      .map((item) => {
        const start = new Date(item.startsAt).getTime();
        const end = new Date(item.endsAt).getTime();
        const windowState: "LIVE" | "UPCOMING" | "ENDED" =
          nowMs >= start && nowMs < end ? "LIVE" : nowMs < start ? "UPCOMING" : "ENDED";
        return { ...item, windowState };
      });
  }, [classes, demo, nowMs]);

  useEffect(() => {
    if (!startableClasses.length) {
      setSelectedClassId("");
      return;
    }
    if (startableClasses.some((c) => c.id === selectedClassId)) return;
    const live = startableClasses.find((c) => c.windowState === "LIVE");
    const upcoming = startableClasses.find((c) => c.windowState === "UPCOMING");
    setSelectedClassId((live ?? upcoming ?? startableClasses[0]).id);
  }, [startableClasses, selectedClassId]);
  const attended = records.filter((record) =>
    ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(record.status)
  ).length;
  const attendanceRate = records.length ? Math.round((attended / records.length) * 100) : 0;

  const progressRows = useMemo(() => {
    if (role === "STUDENT") return [];
    const heldByBatch = new Map<string, Session[]>();
    for (const s of sessions) {
      if (s.status === "CANCELLED") continue;
      const list = heldByBatch.get(s.batchId) ?? [];
      list.push(s);
      heldByBatch.set(s.batchId, list);
    }
    const recordMap = new Map<string, RecordItem>();
    for (const rec of records) {
      recordMap.set(`${rec.sessionId}:${rec.studentId}`, rec);
    }

    return roster.map((student) => {
      const batchSessions = heldByBatch.get(student.batchId) ?? [];
      let present = 0;
      let late = 0;
      let manualPresent = 0;
      let excused = 0;
      let explicitAbsent = 0;
      let lastCheckedInAt: string | null = null;

      for (const s of batchSessions) {
        const rec = recordMap.get(`${s.id}:${student.studentId}`);
        if (!rec) continue;
        if (rec.status === "PRESENT") present += 1;
        else if (rec.status === "LATE") late += 1;
        else if (rec.status === "MANUAL_PRESENT") manualPresent += 1;
        else if (rec.status === "EXCUSED") excused += 1;
        else if (rec.status === "ABSENT") explicitAbsent += 1;

        if (rec.checkedInAt && (!lastCheckedInAt || rec.checkedInAt > lastCheckedInAt)) {
          lastCheckedInAt = rec.checkedInAt;
        }
      }

      const totalSessions = batchSessions.length;
      const attendedCount = present + late + manualPresent;
      const unrecordedMissed = Math.max(0, totalSessions - (attendedCount + excused + explicitAbsent));
      const absent = explicitAbsent + unrecordedMissed;
      const percent = totalSessions > 0 ? Math.round((attendedCount / totalSessions) * 100) : null;
      const status: "ON_TRACK" | "AT_RISK" | "NO_SESSIONS" =
        percent === null ? "NO_SESSIONS" : percent >= minimumAttendancePercent ? "ON_TRACK" : "AT_RISK";

      return {
        ...student,
        courseName: student.courseName ?? batchSessions[0]?.courseName ?? "Course",
        batchName: student.batchName ?? batchSessions[0]?.batchName ?? "Batch",
        totalSessions,
        present,
        late,
        manualPresent,
        excused,
        absent,
        attendedCount,
        percent,
        status,
        lastCheckedInAt,
      };
    });
  }, [role, roster, sessions, records, minimumAttendancePercent]);

  const progressBatches = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of progressRows) {
      map.set(row.batchId, `${row.courseName} · ${row.batchName}`);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [progressRows]);

  const filteredProgress = useMemo(() => {
    const q = progressQuery.trim().toLowerCase();
    return progressRows.filter((row) => {
      if (progressBatchId !== "ALL" && row.batchId !== progressBatchId) return false;
      if (progressFilter === "AT_RISK" && row.status !== "AT_RISK") return false;
      if (progressFilter === "ON_TRACK" && row.status !== "ON_TRACK") return false;
      if (
        q &&
        !row.studentName.toLowerCase().includes(q) &&
        !(row.studentEmail ?? "").toLowerCase().includes(q) &&
        !row.batchName.toLowerCase().includes(q) &&
        !row.courseName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [progressRows, progressBatchId, progressFilter, progressQuery]);

  const progressSummary = useMemo(() => {
    const uniqueStudents = new Set(progressRows.map((r) => r.studentId)).size;
    const evaluated = progressRows.filter((r) => r.percent !== null);
    const avgPercent = evaluated.length
      ? Math.round(evaluated.reduce((sum, r) => sum + (r.percent ?? 0), 0) / evaluated.length)
      : 0;
    const atRiskCount = progressRows.filter((r) => r.status === "AT_RISK").length;
    return { uniqueStudents, avgPercent, atRiskCount };
  }, [progressRows]);

  function exportProgressCsv() {
    const headers = [
      "Student Name",
      "Email",
      "Course",
      "Batch",
      "Sessions Held",
      "Present",
      "Late",
      "Manual Present",
      "Excused",
      "Absent",
      "Attendance %",
      "Status",
      "Last Check-In",
    ];
    const escape = (val: string | number) => `"${String(val).replaceAll('"', '""')}"`;
    const lines = [
      headers.map(escape).join(","),
      ...filteredProgress.map((row) =>
        [
          row.studentName,
          row.studentEmail ?? "",
          row.courseName,
          row.batchName,
          row.totalSessions,
          row.present,
          row.late,
          row.manualPresent,
          row.excused,
          row.absent,
          row.percent === null ? "N/A" : `${row.percent}%`,
          row.status === "AT_RISK"
            ? `Below ${minimumAttendancePercent}%`
            : row.status === "ON_TRACK"
            ? "On Track"
            : "No Sessions",
          row.lastCheckedInAt ? new Date(row.lastCheckedInAt).toLocaleString() : "",
        ]
          .map(escape)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `student-attendance-progress-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function mutate(action: Record<string, unknown>, method = "POST") {
    setError("");
    try {
      const response = await fetch("/api/v1/attendance", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Attendance action failed.");
      }
      await load();
      if (action.action === "check_in") {
        setError("Attendance recorded for this simulated session.");
      }
      return data;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Attendance action failed.");
      return null;
    }
  }

  async function checkInToken(rawValue: string) {
    let token = rawValue.trim();
    if (/^https?:\/\//i.test(token)) {
      try {
        const parsedUrl = new URL(token);
        const t = parsedUrl.searchParams.get("t");
        if (t) token = t;
      } catch {
        // Keep raw value if URL parsing fails
      }
    }
    const response = await fetch("/api/v1/attendance/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.message ?? data.error ?? "Check-in failed.");
      return;
    }
    setScanner(false);
    setCode("");
    await load();
    setError(
      data.simulated
        ? "Attendance recorded for this simulated session."
        : "Attendance check-in recorded."
    );
  }

  const isStudent = role === "STUDENT";
  if (!available) {
    return (
      <div className="space-y-4">
        <PageHeader title="Attendance" />
        <AlertBanner
          tone="warning"
          action={
            <button
              onClick={() => void load()}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              Retry
            </button>
          }
        >
          {error || "Attendance is temporarily unavailable."}
        </AlertBanner>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={demo ? "Attendance · Simulated" : "Attendance"}
        title={
          isStudent
            ? "My Attendance"
            : role === "TEACHER"
            ? "Live Class Attendance"
            : "Attendance Monitoring"
        }
        description={demo ? "Demo records illustrate the attendance workflow." : "Scan the rotating classroom QR code during an active attendance session."}
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />

      {error && (
        <AlertBanner tone="info" icon={<CircleAlert className="h-4 w-4" />}>
          {error}
        </AlertBanner>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          label="Scheduled Classes"
          value={classes.length}
          icon={<CalendarDays className="h-4 w-4" />}
        />
        <KpiCard
          label={isStudent ? "Sessions Attended" : "Active Sessions"}
          value={isStudent ? attended : activeSessions.length}
          icon={<QrCode className="h-4 w-4" />}
        />
        <KpiCard
          label={isStudent ? "Recorded Attendance" : "Check-ins Recorded"}
          value={isStudent ? `${attendanceRate}%` : records.length}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiCard
          label="Students Eligible"
          value={sessions.reduce((sum, session) => sum + session.eligibleCount, 0)}
          icon={<Users className="h-4 w-4" />}
        />
      </div>

      {isStudent ? (
        <>
          <Card className="p-5">
            <SectionHeader title="Today's and upcoming classes" />
            {loading ? (
              <div className="mt-4 space-y-2.5">
                <SkeletonBlock className="h-14 w-full" />
                <SkeletonBlock className="h-14 w-full" />
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border)]">
                {classes.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <b className="text-sm text-[var(--text-primary)]">{item.title}</b>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                        {item.courseName} · {item.batchName} ·{" "}
                        {new Date(item.startsAt).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge tone={item.status === "IN_PROGRESS" ? "brand" : "neutral"}>
                      {item.status.replaceAll("_", " ")}
                    </StatusBadge>
                  </div>
                ))}
                {!classes.length && (
                  <p className="py-6 text-xs text-[var(--text-muted)]">
                    No classes are scheduled for your active batches.
                  </p>
                )}
              </div>
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <SectionHeader title="Active classroom sessions" />
              <div className="mt-4 space-y-3">
                {activeSessions.map((session) => (
                  <div
                    key={session.id}
                    className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)] p-4"
                  >
                    <b className="text-sm text-[var(--text-primary)]">
                      {session.courseName} · {session.lectureTitle}
                    </b>
                    <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                      {session.batchName} · closes{" "}
                      {new Date(session.expiresAt).toLocaleTimeString()}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setScanner(true)}
                        className="rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                      >
                        Scan QR
                      </button>
                      {demo && <label className="flex min-w-48 flex-1 gap-2">
                        <input
                          value={code}
                          onChange={(event) => setCode(event.target.value)}
                          placeholder="Attendance code"
                          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void mutate({ action: "check_in", sessionCode: code })}
                          disabled={!code.trim()}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          Check in
                        </button>
                      </label>}
                    </div>
                  </div>
                ))}
                {!activeSessions.length && (
                  <p className="py-6 text-xs text-[var(--text-muted)]">
                    No active sessions. Your teacher&apos;s live session will appear here.
                  </p>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Attendance history" />
              <div className="mt-4 divide-y divide-[var(--border)]">
                {records.slice(0, 20).map((record) => (
                  <div
                    key={record.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <span>
                      <b className="text-[var(--text-primary)]">
                        {record.session?.courseName ?? "Class session"}
                      </b>{" "}
                      · {record.session?.lectureTitle ?? "Attendance"}
                      <small className="block text-[var(--text-muted)] tabular-nums">
                        {record.checkedInAt
                          ? new Date(record.checkedInAt).toLocaleString()
                          : "No check-in time"}
                      </small>
                    </span>
                    <StatusBadge
                      tone={
                        ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(record.status)
                          ? "success"
                          : "warning"
                      }
                    >
                      {record.status}
                    </StatusBadge>
                  </div>
                ))}
                {!records.length && (
                  <p className="py-6 text-xs text-[var(--text-muted)]">
                    Your recorded check-ins will appear here.
                  </p>
                )}
              </div>
            </Card>
          </div>
        </>
      ) : (
        <>
          {canManage && (role === "TEACHER" || role === "SUPER_ADMIN" || role === "ADMIN") && (() => {
            const selectedClass = startableClasses.find((c) => c.id === selectedClassId);
            const hasLiveClass = startableClasses.some((c) => c.windowState === "LIVE");
            const nextUpcoming = startableClasses.find((c) => c.windowState === "UPCOMING");
            const scheduleHref =
              role === "TEACHER"
                ? "/dashboard/teacher/schedules"
                : role === "ADMIN"
                ? "/dashboard/admin/schedules"
                : "/dashboard/super-admin/schedules";

            const handleStart = async (openLcdAfter: boolean) => {
              if (!selectedClassId) {
                setError("Choose a scheduled class first.");
                return;
              }
              setStartingSession(true);
              const res = await mutate({
                action: "start_session",
                scheduledClassId: selectedClassId,
                ...(canCustomizeDuration ? { durationMinutes } : {}),
              });
              setStartingSession(false);
              if (openLcdAfter && res?.session?.id) {
                router.push(`/dashboard/teacher/attendance/lcd/${res.session.id}`);
              }
            };

            return (
            <Card className="p-5">
              <SectionHeader
                title="Start a class session"
                description={
                  canCustomizeDuration
                    ? "Set the attendance window duration. No QR check-ins are accepted after expiry."
                    : "Session duration and QR rotation are enforced by Super Admin policy."
                }
                action={demo && <StatusBadge tone="warning">DEMO ATTENDANCE</StatusBadge>}
              />

              {!hasLiveClass && (
                <AlertBanner tone="info" className="mt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      {nextUpcoming
                        ? `No class is live right now. Next scheduled class: ${nextUpcoming.courseName} (${nextUpcoming.batchName}) at ${new Date(nextUpcoming.startsAt).toLocaleString()}.`
                        : "No scheduled classes are open for attendance right now. Schedule a class in Timetable first."}
                    </span>
                    <Link href={scheduleHref} className="font-semibold text-[var(--primary-accessible)] underline">
                      Open Timetable →
                    </Link>
                  </div>
                </AlertBanner>
              )}

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_130px_auto_auto]">
                <select
                  id="attendance-class"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  aria-label="Select scheduled class"
                  className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs"
                >
                  <option value="" disabled>
                    Select an assigned class
                  </option>
                  {startableClasses.map((item) => {
                    const tag =
                      item.windowState === "LIVE"
                        ? "[LIVE NOW]"
                        : item.windowState === "UPCOMING"
                        ? "[UPCOMING]"
                        : "[ENDED]";
                    return (
                      <option key={item.id} value={item.id} disabled={!demo && item.windowState === "ENDED"}>
                        {tag} {item.courseName} · {item.batchName} · {item.lectureTitle} (
                        {new Date(item.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}–
                        {new Date(item.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})
                      </option>
                    );
                  })}
                </select>
                <label className="flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs">
                  <span className="text-[var(--text-muted)]">Mins</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    disabled={!canCustomizeDuration}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Math.max(1, Math.min(120, Number(e.target.value) || 10)))}
                    aria-label="Session duration in minutes"
                    className="w-full bg-transparent font-semibold text-[var(--text-primary)] outline-none disabled:opacity-50"
                  />
                </label>
                <button
                  type="button"
                  disabled={startingSession || !selectedClassId || (!demo && selectedClass?.windowState !== "LIVE")}
                  onClick={() => void handleStart(true)}
                  className="h-11 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-45"
                >
                  {startingSession ? "Starting…" : "Start & Open LCD"}
                </button>
                <button
                  type="button"
                  disabled={startingSession || !selectedClassId || (!demo && selectedClass?.windowState !== "LIVE")}
                  onClick={() => void handleStart(false)}
                  className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-muted)] disabled:opacity-45"
                >
                  Start only
                </button>
              </div>
            </Card>
            );
          })()}

          <Card className="p-5">
            <SectionHeader
              icon={<Clock3 className="h-4 w-4" />}
              title={role === "TEACHER" ? "Your sessions" : "Attendance sessions"}
              description={`${sessions.length} sessions · totals update when refreshed`}
            />
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <b className="text-sm text-[var(--text-primary)]">{session.courseName}</b>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        {session.batchName} · {session.lectureTitle}
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        session.status === "ACTIVE" &&
                        new Date(session.expiresAt).getTime() > Date.now()
                          ? "success"
                          : "neutral"
                      }
                    >
                      {session.status}
                    </StatusBadge>
                  </div>

                  <div className="mt-3">
                    <ProgressBar
                      value={session.presentCount}
                      max={Math.max(1, session.eligibleCount)}
                      label={`${session.presentCount} / ${session.eligibleCount} present`}
                      tone="success"
                    />
                  </div>

                  <p className="mt-2.5 text-xs text-[var(--text-muted)] tabular-nums">
                    Code: <strong className="font-mono">{session.sessionCode}</strong> · Ends{" "}
                    {new Date(session.expiresAt).toLocaleTimeString()}
                    {session.status === "ACTIVE" && new Date(session.expiresAt).getTime() > nowMs && (() => {
                      const secs = Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - nowMs) / 1000));
                      const mm = String(Math.floor(secs / 60)).padStart(2, "0");
                      const ss = String(secs % 60).padStart(2, "0");
                      return <span className="ml-2 font-semibold text-[var(--primary-accessible)]">({mm}:{ss} left)</span>;
                    })()}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {session.status === "ACTIVE" && canManage && (
                      <Link
                        href={`/dashboard/teacher/attendance/lcd/${session.id}`}
                        className="rounded-xl bg-[#191817] px-3.5 py-2 text-xs font-semibold text-white hover:bg-black"
                      >
                        Open classroom LCD
                      </Link>
                    )}
                    {session.status === "ACTIVE" && canManage && (
                      <button
                        type="button"
                        onClick={() => void mutate({ action: "close_session", sessionId: session.id })}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold"
                      >
                        Close session
                      </button>
                    )}
                    {canCorrect && (role === "SUPER_ADMIN" || role === "ADMIN") && (
                      <button
                        type="button"
                        onClick={() =>
                          void mutate({
                            action: "extend_session",
                            sessionId: session.id,
                            durationMinutes: 10,
                          })
                        }
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                      >
                        Extend +10m
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {loading && !sessions.length && (
                <SkeletonBlock className="h-32 w-full lg:col-span-2" />
              )}
              {!loading && !sessions.length && (
                <p className="py-6 text-xs text-[var(--text-muted)]">
                  No sessions are available in your authorized scope.
                </p>
              )}
            </div>
          </Card>

          {canCorrect && sessions.length > 0 && (() => {
            const targetSession = sessions.find((s) => s.id === rosterSessionId) ?? sessions[0];
            const sessionStudents = roster.filter((r) => r.batchId === targetSession.batchId);
            const recordByStudent = new Map(
              records.filter((rec) => rec.sessionId === targetSession.id).map((rec) => [rec.studentId, rec])
            );
            return (
              <Card className="overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-[var(--border)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div>
                    <h2 className="text-sm font-bold">Manual Session Roster (Mark Late / Correct)</h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Select enrolled students in the table to manually mark attendance (default: LATE).
                    </p>
                  </div>
                  <select
                    value={targetSession.id}
                    onChange={(e) => {
                      setRosterSessionId(e.target.value);
                      setSelectedStudentIds([]);
                    }}
                    aria-label="Select session for manual marking"
                    className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.courseName} · {s.batchName} ({s.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-xs">
                  <select
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as typeof bulkStatus)}
                    aria-label="Manual mark status"
                    className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 font-semibold"
                  >
                    <option value="LATE">Mark as LATE</option>
                    <option value="PRESENT">Mark as PRESENT</option>
                    <option value="EXCUSED">Mark as EXCUSED</option>
                    <option value="ABSENT">Mark as ABSENT</option>
                  </select>
                  <input
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder="Reason (min 5 chars)"
                    className="h-9 min-w-[200px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
                  />
                  <button
                    type="button"
                    disabled={selectedStudentIds.length === 0 || bulkReason.trim().length < 5}
                    onClick={async () => {
                      const res = await mutate({
                        action: "bulk_mark",
                        sessionId: targetSession.id,
                        studentIds: selectedStudentIds,
                        status: bulkStatus,
                        reason: bulkReason.trim(),
                      });
                      if (res) setSelectedStudentIds([]);
                    }}
                    className="h-9 rounded-xl bg-[var(--primary)] px-4 font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-40"
                  >
                    Apply to {selectedStudentIds.length} selected
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="w-10 px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label="Select all students"
                            checked={
                              sessionStudents.length > 0 &&
                              sessionStudents.every((s) => selectedStudentIds.includes(s.studentId))
                            }
                            onChange={(e) =>
                              setSelectedStudentIds(
                                e.target.checked ? sessionStudents.map((s) => s.studentId) : []
                              )
                            }
                            className="h-4 w-4 rounded accent-[var(--primary)]"
                          />
                        </th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Method</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {sessionStudents.map((student) => {
                        const rec = recordByStudent.get(student.studentId);
                        const checked = selectedStudentIds.includes(student.studentId);
                        return (
                          <tr key={student.studentId} className="hover:bg-[var(--surface-muted)]/60">
                            <td className="px-4 py-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedStudentIds((prev) =>
                                    e.target.checked
                                      ? [...prev, student.studentId]
                                      : prev.filter((id) => id !== student.studentId)
                                  )
                                }
                                className="h-4 w-4 rounded accent-[var(--primary)]"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <b className="text-[var(--text-primary)]">{student.studentName}</b>
                              {student.studentEmail && (
                                <span className="block text-[11px] text-[var(--text-muted)]">
                                  {student.studentEmail}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge
                                tone={
                                  !rec
                                    ? "neutral"
                                    : ["PRESENT", "MANUAL_PRESENT"].includes(rec.status)
                                    ? "success"
                                    : "warning"
                                }
                              >
                                {rec?.status ?? "NOT MARKED"}
                              </StatusBadge>
                            </td>
                            <td className="px-4 py-2.5 text-[var(--text-muted)]">
                              {rec?.checkInMethod ?? "—"}
                            </td>
                          </tr>
                        );
                      })}
                      {sessionStudents.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-[var(--text-muted)]">
                            No enrolled students found for this batch.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          })()}

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-[var(--border)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Student Attendance Progress
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Per-student attendance across all held sessions in your authorized scope · Minimum threshold:{" "}
                  <strong className="text-[var(--text-primary)]">{minimumAttendancePercent}%</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-semibold tabular-nums">
                  {progressSummary.uniqueStudents} students · Avg {progressSummary.avgPercent}%
                </span>
                {progressSummary.atRiskCount > 0 && (
                  <StatusBadge tone="warning">
                    {progressSummary.atRiskCount} below {minimumAttendancePercent}%
                  </StatusBadge>
                )}
                {canExport && filteredProgress.length > 0 && (
                  <button
                    type="button"
                    onClick={exportProgressCsv}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                  >
                    <Download className="h-3.5 w-3.5" /> Export CSV
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)]/60 px-4 py-3 text-xs">
              <label className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  value={progressQuery}
                  onChange={(e) => setProgressQuery(e.target.value)}
                  placeholder="Search student name, email, or batch..."
                  className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pr-3 pl-8 text-xs"
                />
              </label>
              <select
                value={progressBatchId}
                onChange={(e) => setProgressBatchId(e.target.value)}
                aria-label="Filter by course and batch"
                className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
              >
                <option value="ALL">All batches</option>
                {progressBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
              <select
                value={progressFilter}
                onChange={(e) => setProgressFilter(e.target.value as typeof progressFilter)}
                aria-label="Filter by attendance threshold"
                className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
              >
                <option value="ALL">All statuses</option>
                <option value="AT_RISK">Below {minimumAttendancePercent}% (At Risk)</option>
                <option value="ON_TRACK">On Track ({minimumAttendancePercent}%+)</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course / Batch</th>
                    <th className="px-4 py-3 text-right">Held</th>
                    <th className="px-4 py-3 text-right">Present</th>
                    <th className="px-4 py-3 text-right">Late</th>
                    <th className="px-4 py-3 text-right">Absent</th>
                    <th className="px-4 py-3">Attendance %</th>
                    <th className="px-4 py-3">Policy Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredProgress.map((row) => (
                    <tr key={`${row.batchId}:${row.studentId}`} className="hover:bg-[var(--surface-muted)]/50">
                      <td className="px-4 py-3">
                        <b className="text-[var(--text-primary)]">{row.studentName}</b>
                        {row.studentEmail && (
                          <span className="block text-[11px] text-[var(--text-muted)]">
                            {row.studentEmail}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-[var(--text-primary)]">{row.courseName}</span>
                        <span className="block text-[11px] text-[var(--text-muted)]">{row.batchName}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.totalSessions}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--text-primary)]">
                        {row.present + row.manualPresent}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.late}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--text-secondary)]">
                        {row.absent}
                      </td>
                      <td className="px-4 py-3 min-w-[140px]">
                        {row.percent === null ? (
                          <span className="text-[var(--text-muted)]">—</span>
                        ) : (
                          <ProgressBar
                            value={row.percent}
                            max={100}
                            label={`${row.percent}%`}
                            tone={row.status === "ON_TRACK" ? "success" : "warning"}
                          />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          tone={
                            row.status === "ON_TRACK"
                              ? "success"
                              : row.status === "AT_RISK"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {row.status === "ON_TRACK"
                            ? "On Track"
                            : row.status === "AT_RISK"
                            ? `Below ${minimumAttendancePercent}%`
                            : "No Sessions"}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                  {!loading && filteredProgress.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-[var(--text-muted)]">
                        No matching enrolled students found in your authorized scope.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-[var(--border)] p-4 sm:p-5">
              <h2 className="text-sm font-bold">Check-in and correction records</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Recorded</th>
                    <th className="px-4 py-3">Correction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {records.map((record) => (
                    <tr key={record.id}>
                      <td className="px-4 py-3 font-semibold">{record.studentName}</td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {record.session?.courseName ?? "Session"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          tone={
                            ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(record.status)
                              ? "success"
                              : "warning"
                          }
                        >
                          {record.status}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--text-muted)]">
                        {record.checkedInAt
                          ? new Date(record.checkedInAt).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        {canCorrect && record.session && (
                          <CorrectionControl
                            record={record}
                            onCorrect={(status, reason) =>
                              mutate({
                                action: "correct_record",
                                sessionId: record.sessionId,
                                studentId: record.studentId,
                                status,
                                reason,
                              })
                            }
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                  {!records.length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">
                        No attendance records in your authorized scope.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {scanner && (
        <Scanner onToken={(token) => void checkInToken(token)} onClose={() => setScanner(false)} />
      )}
    </div>
  );
}

function CorrectionControl({
  record,
  onCorrect,
}: {
  record: RecordItem;
  onCorrect: (status: string, reason: string) => void;
}) {
  const [status, setStatus] = useState(
    record.status === "PRESENT" || record.status === "LATE" || record.status === "MANUAL_PRESENT"
      ? "PRESENT"
      : record.status === "EXCUSED"
      ? "EXCUSED"
      : "ABSENT"
  );
  const [reason, setReason] = useState("");
  return (
    <div className="flex min-w-[290px] gap-1.5">
      <select
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"
      >
        <option>PRESENT</option>
        <option>ABSENT</option>
        <option>EXCUSED</option>
      </select>
      <input
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="Reason"
        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs"
      />
      <button
        type="button"
        disabled={reason.trim().length < 5}
        onClick={() => onCorrect(status, reason)}
        className="rounded-lg bg-[var(--primary)] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
      >
        Save
      </button>
    </div>
  );
}
