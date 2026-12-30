"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  HelpCircle,
  Layers,
  Plus,
  QrCode,
  Search,
  Users,
} from "lucide-react";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { BatchManager } from "@/components/dashboard/BatchManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";
import { CurriculumEditor } from "@/components/dashboard/CurriculumEditor";
import { AttendanceWorkspace } from "@/app/dashboard/shared/AttendanceWorkspace";
import { ScheduleWorkspace } from "@/app/dashboard/shared/ScheduleWorkspace";
import { ResourcesWorkspace } from "@/app/dashboard/shared/ResourcesWorkspace";
import { AlertBanner, Card, ProgressBar, StatusBadge } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { invalidateClientCache, readClientCache, writeClientCache } from "@/lib/cache/client-swr";
import { cn } from "@/lib/utils";

type AcademicTab =
  | "courses"
  | "batches"
  | "curriculum"
  | "assessments"
  | "attendance"
  | "timetable"
  | "resources";

type CourseRow = {
  id: string;
  title: string;
  slug: string;
  description?: string;
  cover_image_url?: string | null;
  coverImageUrl?: string | null;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  duration_weeks?: number;
  durationWeeks?: number;
  total_sessions?: number;
  totalSessions?: number;
  training_hours?: number;
  is_free?: boolean;
  fee_amount_pkr?: number;
  ownerName?: string | null;
  canEdit?: boolean;
  canPublish?: boolean;
  moduleCount?: number;
  lectureCount?: number;
  publishedLectureCount?: number;
};

type BatchRow = {
  id: string;
  courseId?: string;
  course_id?: string;
  name: string;
  code: string;
  status: string;
};

type ModuleSummary = {
  id: string;
  moduleNumber: number;
  title: string;
  start: number;
  end: number;
  lectureCount: number;
  publishedCount: number;
};

type AssignmentRow = {
  id: string;
  title: string;
  courseId: string;
  maxMarks: number;
  dueAt: string;
  status?: string;
  isMandatory: boolean;
};

type QuizRow = {
  id: string;
  title: string;
  courseId: string;
  timeLimitMinutes: number;
  status?: string;
  questionIds?: string[];
};

export function SuperAdminAcademicsWorkspace({
  mode,
  initialTab = "courses",
  initialCourseId = "",
  kpiCounts,
  organizations,
}: {
  mode: "demo_mock" | "supabase";
  initialTab?: AcademicTab;
  initialCourseId?: string;
  kpiCounts: {
    activeCourses: number | null;
    enrolledStudents: number | null;
    upcomingClasses: number | null;
  };
  organizations: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AcademicTab>(initialTab);
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);

  // Course overview & module inspector
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [courseSearch, setCourseSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [modules, setModules] = useState<ModuleSummary[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [showFullCourseManager, setShowFullCourseManager] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseRow | null>(null);
  const [deleteTargetCourse, setDeleteTargetCourse] = useState<CourseRow | null>(null);
  const [courseActionBusy, setCourseActionBusy] = useState(false);
  const [courseActionError, setCourseActionError] = useState<string | null>(null);
  const [courseActionNotice, setCourseActionNotice] = useState<string | null>(null);

  // Assessments tab data
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRow[]>([]);
  const [assessmentLoading, setAssessmentLoading] = useState(false);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);

  useEffect(() => {
    if (!createOpen) return;
    const onDown = (e: MouseEvent) => {
      if (createRef.current && !createRef.current.contains(e.target as Node)) setCreateOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [createOpen]);

  const loadOverview = useCallback(async (forceRefresh = false) => {
    const isArchivedView = statusFilter === "ARCHIVED";
    const cacheKey = isArchivedView ? "academics:overview:archived" : "academics:overview";
    const cached = forceRefresh ? null : readClientCache<{ courses: CourseRow[]; batches: BatchRow[] }>(cacheKey);
    if (cached) {
      setCourses(cached.data.courses);
      setBatches(cached.data.batches);
      setSelectedCourseId((curr) =>
        curr && cached.data.courses.some((c) => c.id === curr) ? curr : cached.data.courses[0]?.id ?? ""
      );
      setCoursesLoading(false);
      if (cached.fresh) return;
    } else {
      setCoursesLoading(true);
    }
    try {
      const coursesUrl = isArchivedView ? "/api/v1/courses?status=ARCHIVED" : "/api/v1/courses";
      const [crsRes, bchRes] = await Promise.all([
        fetch(coursesUrl, { cache: "no-store" }),
        fetch("/api/v1/batches", { cache: "no-store" }),
      ]);
      const crsData = crsRes.ok ? await crsRes.json() : { courses: [] };
      const bchData = bchRes.ok ? await bchRes.json() : { batches: [] };
      const list = (crsData.courses ?? []) as CourseRow[];
      const batchList = (bchData.batches ?? []) as BatchRow[];
      setCourses(list);
      setBatches(batchList);
      setSelectedCourseId((curr) => (curr && list.some((c) => c.id === curr) ? curr : list[0]?.id ?? ""));
      if (crsRes.ok && bchRes.ok) {
        writeClientCache(cacheKey, { courses: list, batches: batchList });
      }
    } finally {
      setCoursesLoading(false);
    }
  }, [statusFilter]);

  async function handleCourseStatusChange(course: CourseRow) {
    setCourseActionBusy(true);
    setCourseActionError(null);
    setCourseActionNotice(null);
    const status = course.status === "ARCHIVED" ? "RESTORE" : course.status === "PUBLISHED" ? "ARCHIVED" : "PUBLISHED";
    try {
      const res = await fetch("/api/v1/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: course.id, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Unable to update course status.");
      setCourseActionNotice(`${course.title} is now ${String(data.course?.status ?? status).toLowerCase()}.`);
      invalidateClientCache("academics:");
      await loadOverview(true);
    } catch (err) {
      setCourseActionError(err instanceof Error ? err.message : "Unable to update course status.");
    } finally {
      setCourseActionBusy(false);
    }
  }

  async function confirmDeleteCourse() {
    if (!deleteTargetCourse) return;
    setCourseActionBusy(true);
    setCourseActionError(null);
    setCourseActionNotice(null);
    try {
      const res = await fetch("/api/v1/courses", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: deleteTargetCourse.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Unable to delete course.");
      setCourseActionNotice(`Deleted "${deleteTargetCourse.title}" permanently.`);
      setDeleteTargetCourse(null);
      invalidateClientCache("academics:");
      await loadOverview(true);
    } catch (err) {
      setCourseActionError(err instanceof Error ? err.message : "Unable to delete course.");
      setDeleteTargetCourse(null);
    } finally {
      setCourseActionBusy(false);
    }
  }

  useEffect(() => {
    void loadOverview();
    const onCoursesUpdated = () => {
      invalidateClientCache("academics:");
      void loadOverview(true);
    };
    window.addEventListener("courses-updated", onCoursesUpdated);
    return () => window.removeEventListener("courses-updated", onCoursesUpdated);
  }, [loadOverview]);

  useEffect(() => {
    if (!selectedCourseId) {
      setModules([]);
      return;
    }
    let active = true;
    const cacheKey = `academics:curriculum:${selectedCourseId}`;
    const cached = readClientCache<ModuleSummary[]>(cacheKey);
    if (cached) {
      setModules(cached.data);
      setExpandedModuleId(cached.data[0]?.id ?? null);
      setModulesLoading(false);
      if (cached.fresh) return;
    } else {
      setModulesLoading(true);
    }
    fetch(`/api/v1/curriculum?courseId=${encodeURIComponent(selectedCourseId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const lecs = (data.lectures ?? []) as Array<Record<string, unknown>>;
        const mods = (data.modules ?? []).map((m: Record<string, unknown>) => {
          const id = String(m.id);
          const modLecs = lecs.filter((l) => String(l.moduleId ?? l.module_id) === id);
          return {
            id,
            moduleNumber: Number(m.moduleNumber ?? m.module_number ?? 1),
            title: String(m.title ?? "Module"),
            start: Number(m.week_start ?? m.weekStart ?? 1),
            end: Number(m.week_end ?? m.weekEnd ?? 1),
            lectureCount: modLecs.length,
            publishedCount: modLecs.filter((l) => l.status === "PUBLISHED").length,
          };
        });
        setModules(mods);
        setExpandedModuleId(mods[0]?.id ?? null);
        writeClientCache(cacheKey, mods);
      })
      .finally(() => {
        if (active) setModulesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCourseId]);

  useEffect(() => {
    if (activeTab !== "assessments") return;
    let active = true;
    const cacheKey = "academics:assessments";
    const cached = readClientCache<{ assignments: AssignmentRow[]; quizzes: QuizRow[] }>(cacheKey);
    if (cached) {
      setAssignments(cached.data.assignments);
      setQuizzes(cached.data.quizzes);
      setAssessmentLoading(false);
      setAssessmentError(null);
      if (cached.fresh) return;
    } else {
      setAssessmentLoading(true);
      setAssessmentError(null);
    }
    Promise.all([
      fetch("/api/v1/assignments", { cache: "no-store" }),
      fetch("/api/v1/quizzes", { cache: "no-store" }),
    ])
      .then(async ([aRes, qRes]) => {
        if (!active) return;
        const aData = aRes.ok ? await aRes.json() : null;
        const qData = qRes.ok ? await qRes.json() : null;
        if (!aRes.ok && !qRes.ok) {
          setAssessmentError("Could not load assignments or quizzes.");
        } else {
          const nextAssignments = (aData?.assignments ?? []) as AssignmentRow[];
          const nextQuizzes = (qData?.quizzes ?? []) as QuizRow[];
          setAssignments(nextAssignments);
          setQuizzes(nextQuizzes);
          writeClientCache(cacheKey, { assignments: nextAssignments, quizzes: nextQuizzes });
        }
      })
      .catch(() => {
        if (active) setAssessmentError("Assessment records are temporarily unavailable.");
      })
      .finally(() => {
        if (active) setAssessmentLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab]);

  function switchTab(next: AcademicTab) {
    setActiveTab(next);
    router.replace(next === "courses" ? "/dashboard/super-admin/academics" : `/dashboard/super-admin/academics?tab=${next}`, {
      scroll: false,
    });
  }

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (orgFilter && c.ownerName && !c.ownerName.toLowerCase().includes(orgFilter.toLowerCase())) return false;
      if (q && !`${c.title} ${c.slug} ${c.ownerName ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [courses, courseSearch, statusFilter, orgFilter]);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? filteredCourses[0] ?? null;
  const totalLecturesInSelected = modules.reduce((s, m) => s + m.lectureCount, 0);
  const publishedLecturesInSelected = modules.reduce((s, m) => s + m.publishedCount, 0);
  const completionPct = totalLecturesInSelected
    ? Math.round((publishedLecturesInSelected / totalLecturesInSelected) * 100)
    : 0;

  const tabs: Array<{ id: AcademicTab; label: string }> = [
    { id: "courses", label: "Courses" },
    { id: "batches", label: "Batches" },
    { id: "curriculum", label: "Curriculum" },
    { id: "assessments", label: "Assessments" },
  ];

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            Courses & Curriculum
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manage courses, cohorts, sequential curricula, and assessments across all partner organizations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div ref={createRef} className="relative">
            <button
              type="button"
              onClick={() => setCreateOpen((o) => !o)}
              aria-expanded={createOpen}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-4 w-4" />
              <span>Create</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {createOpen && (
              <div className="absolute right-0 top-12 z-40 w-56 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-xs shadow-[var(--shadow-float)] acc-animate-scale-in">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    switchTab("courses");
                    setShowFullCourseManager(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium hover:bg-[var(--primary-soft)]"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" /> Create course
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    switchTab("batches");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium hover:bg-[var(--primary-soft)]"
                >
                  <Layers className="h-3.5 w-3.5 text-[var(--primary)]" /> Create batch
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    switchTab("curriculum");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium hover:bg-[var(--primary-soft)]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--primary)]" /> Add module / lecture
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    switchTab("assessments");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium hover:bg-[var(--primary-soft)]"
                >
                  <ClipboardCheck className="h-3.5 w-3.5 text-[var(--primary)]" /> Review assessments
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    switchTab("timetable");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium hover:bg-[var(--primary-soft)]"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-[var(--primary)]" /> Schedule class
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    switchTab("resources");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-medium hover:bg-[var(--primary-soft)]"
                >
                  <FileCheck2 className="h-3.5 w-3.5 text-[var(--primary)]" /> Upload resource
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3 Academic KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--success-bg)] text-[var(--success)]">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Active Courses</p>
              <p className="mt-0.5 text-[28px] font-bold leading-none tabular-nums">
                {kpiCounts.activeCourses ?? "Unavailable"}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--success-bg)] text-[var(--success)]">
              <Users className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Enrolled Students</p>
              <p className="mt-0.5 text-[28px] font-bold leading-none tabular-nums">
                {kpiCounts.enrolledStudents ?? "Unavailable"}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--info-bg)] text-[var(--info)]">
              <CalendarDays className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Upcoming Classes</p>
              <p className="mt-0.5 text-[28px] font-bold leading-none tabular-nums">
                {kpiCounts.upcomingClasses ?? "Unavailable"}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* 4 Focused Academic Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)]">
        <div role="tablist" aria-label="Academic Management tabs" className="flex flex-wrap gap-5">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={cn(
                  "relative pb-3 text-[13px] font-semibold transition-colors",
                  isActive
                    ? "text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--primary)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: COURSES */}
      {activeTab === "courses" && (
        <div className="space-y-5">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Search courses..."
                    aria-label="Search courses"
                    className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by institution"
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium focus:border-[var(--primary)] focus:outline-none"
                >
                  <option value="">Institution: All</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.name}>
                      {org.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by course status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium focus:border-[var(--primary)] focus:outline-none"
                >
                  <option value="">Status: All</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingCourse(null);
                  setShowFullCourseManager(true);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
              >
                <Plus className="h-3.5 w-3.5" /> New course
              </button>
            </div>

            {courseActionError && (
              <div className="mb-3">
                <AlertBanner tone="error" role="alert">{courseActionError}</AlertBanner>
              </div>
            )}
            {courseActionNotice && (
              <div className="mb-3">
                <AlertBanner tone="success">{courseActionNotice}</AlertBanner>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[660px] text-left text-[13px]">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Course name</th>
                    <th className="px-4 py-3">Institution scope</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Batches</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                  {coursesLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        Loading courses…
                      </td>
                    </tr>
                  ) : !filteredCourses.length ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                        <p>No courses match your filters.</p>
                        {!courses.length && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCourse(null);
                              setShowFullCourseManager(true);
                            }}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                          >
                            <Plus className="h-3.5 w-3.5" /> Create your first course
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredCourses.map((course) => {
                      const batchCount = batches.filter(
                        (b) => (b.courseId ?? b.course_id) === course.id
                      ).length;
                      const weeks = course.durationWeeks ?? course.duration_weeks ?? 24;
                      const selected = selectedCourse?.id === course.id;
                      return (
                        <tr
                          key={course.id}
                          onClick={() => setSelectedCourseId(course.id)}
                          className={cn(
                            "cursor-pointer transition-colors hover:bg-[var(--background)]/75",
                            selected && "bg-[var(--primary-soft)]/45"
                          )}
                        >
                          <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                            <div className="flex items-center gap-2.5">
                              {(course.coverImageUrl || course.cover_image_url) ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={course.coverImageUrl ?? course.cover_image_url ?? ""}
                                  alt={course.title}
                                  className="h-8 w-12 shrink-0 rounded-lg border border-[var(--border)] object-cover"
                                />
                              ) : (
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                                  <BookOpen className="h-4 w-4" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="truncate">{course.title}</p>
                                {course.moduleCount !== undefined && (
                                  <p className="text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
                                    {course.moduleCount} module{course.moduleCount === 1 ? "" : "s"} · {course.publishedLectureCount ?? 0}/{course.lectureCount ?? 0} lectures published
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                            {course.ownerName || "Accountio (Global Catalog)"}
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                            {weeks} weeks
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold tabular-nums">{batchCount}</td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              dot
                              tone={
                                course.status === "PUBLISHED"
                                  ? "success"
                                  : course.status === "DRAFT"
                                  ? "warning"
                                  : "neutral"
                              }
                            >
                              {course.status === "PUBLISHED"
                                ? "Active"
                                : course.status === "DRAFT"
                                ? "Draft"
                                : course.status}
                            </StatusBadge>
                          </td>
                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {course.status !== "ARCHIVED" && (
                                <button
                                  type="button"
                                  disabled={courseActionBusy}
                                  onClick={() => {
                                    setSelectedCourseId(course.id);
                                    switchTab("curriculum");
                                  }}
                                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                                >
                                  Curriculum
                                </button>
                              )}
                              {course.status !== "ARCHIVED" && (
                                <button
                                  type="button"
                                  disabled={courseActionBusy}
                                  onClick={() => {
                                    setEditingCourse(course);
                                    setShowFullCourseManager(true);
                                  }}
                                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={courseActionBusy}
                                onClick={() => void handleCourseStatusChange(course)}
                                className={cn(
                                  "rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50",
                                  course.status === "DRAFT"
                                    ? "bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]"
                                    : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--text-primary)]"
                                )}
                              >
                                {course.status === "ARCHIVED"
                                  ? "Restore"
                                  : course.status === "PUBLISHED"
                                  ? "Archive"
                                  : "Publish"}
                              </button>
                              {(course.status === "DRAFT" || course.status === "ARCHIVED") && (
                                <button
                                  type="button"
                                  disabled={courseActionBusy}
                                  onClick={() => setDeleteTargetCourse(course)}
                                  className="rounded-lg border border-[var(--danger)]/25 bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--danger)] transition hover:bg-[var(--danger-bg)] disabled:opacity-50"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Bottom Course Modules Inspector Card */}
          {selectedCourse && (
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">{selectedCourse.title}</h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {selectedCourse.durationWeeks ?? selectedCourse.duration_weeks ?? 24} weeks ·{" "}
                    {selectedCourse.totalSessions ?? selectedCourse.total_sessions ?? 48} sessions ·{" "}
                    {selectedCourse.training_hours ?? 144} contact hours
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchTab("curriculum")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
                >
                  Manage Modules
                </button>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-secondary)]">Published curriculum coverage</span>
                  <span className="font-bold text-[var(--text-primary)] tabular-nums">
                    {completionPct}% ({publishedLecturesInSelected}/{totalLecturesInSelected} lectures)
                  </span>
                </div>
                <ProgressBar value={completionPct} />
              </div>

              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Modules
                </h3>
                {modulesLoading ? (
                  <p className="mt-2 text-xs text-[var(--text-muted)]">Loading modules…</p>
                ) : !modules.length ? (
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    No modules added to this course yet. Use Manage Modules to build the sequential curriculum.
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                    {modules.map((mod) => {
                      const open = expandedModuleId === mod.id;
                      return (
                        <div key={mod.id} className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setExpandedModuleId(open ? null : mod.id)}
                            className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--text-primary)]"
                          >
                            <span className="flex items-center gap-2">
                              {open ? <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" /> : <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />}
                              Module {String(mod.moduleNumber).padStart(2, "0")}: {mod.title}
                            </span>
                            <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                              {mod.lectureCount} lecture{mod.lectureCount === 1 ? "" : "s"}
                            </span>
                          </button>
                          {open && (
                            <p className="mt-2 pl-6 text-xs text-[var(--text-secondary)]">
                              Weeks {mod.start}–{mod.end} · {mod.publishedCount} of {mod.lectureCount} lectures published.{" "}
                              <button
                                type="button"
                                onClick={() => switchTab("curriculum")}
                                className="font-semibold text-[var(--primary-accessible)] hover:underline"
                              >
                                Edit lectures →
                              </button>
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          )}

          <Dialog
            open={showFullCourseManager}
            onClose={() => {
              setShowFullCourseManager(false);
              setEditingCourse(null);
            }}
            title={editingCourse ? `Edit course: ${editingCourse.title}` : "Create draft course"}
            description={
              editingCourse
                ? "Update course title, description, cover image, duration, or training hours."
                : "Add a new course with optional cover image, duration, and training hours."
            }
          >
            <CourseManager
              isDemoMode={mode === "demo_mock"}
              formOnly
              initialCourse={
                editingCourse
                  ? {
                      ...editingCourse,
                      description: editingCourse.description ?? "",
                    }
                  : null
              }
              onSaved={() => {
                setShowFullCourseManager(false);
                setEditingCourse(null);
                invalidateClientCache("academics:");
                void loadOverview(true);
              }}
            />
          </Dialog>

          <Dialog
            open={Boolean(deleteTargetCourse)}
            onClose={() => !courseActionBusy && setDeleteTargetCourse(null)}
            title="Delete course permanently?"
            description="Only draft or archived courses with zero batches, enrollments, or certificates can be permanently deleted."
            maxWidth="max-w-md"
          >
            {deleteTargetCourse && (
              <div className="space-y-4 text-xs">
                <p className="text-[var(--text-secondary)]">
                  You are about to permanently delete{" "}
                  <span className="font-bold text-[var(--text-primary)]">{deleteTargetCourse.title}</span>{" "}
                  along with all its modules, lectures, and attached materials. This cannot be undone.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={courseActionBusy}
                    onClick={() => setDeleteTargetCourse(null)}
                    className="h-9 rounded-xl border border-[var(--border)] px-3.5 font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={courseActionBusy}
                    onClick={() => void confirmDeleteCourse()}
                    className="h-9 rounded-xl bg-[var(--danger)] px-4 font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {courseActionBusy ? "Deleting…" : "Delete permanently"}
                  </button>
                </div>
              </div>
            )}
          </Dialog>
        </div>
      )}

      {/* TAB 2: BATCHES */}
      {activeTab === "batches" && (
        <div className="space-y-6">
          <BatchManager isDemoMode={mode === "demo_mock"} />
          <EnrollmentManager />
        </div>
      )}

      {/* TAB 3: CURRICULUM */}
      {activeTab === "curriculum" && (
        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">Sequential Curriculum Editor</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Select a course to create, order, and publish sequential modules and lectures.
                </p>
              </div>
              <select
                aria-label="Choose course for curriculum editor"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="h-10 min-w-[260px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.status})
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {selectedCourseId ? (
            <CurriculumEditor
              courseId={selectedCourseId}
              courseTitle={selectedCourse?.title}
              courseStatus={selectedCourse?.status}
              canAuthor={true}
              canPublish={true}
              live={mode === "supabase"}
              onCourseStatusChanged={() => {
                invalidateClientCache("academics:");
                void loadOverview(true);
              }}
            />
          ) : (
            <AlertBanner tone="info">Create a course first to author its curriculum.</AlertBanner>
          )}
        </div>
      )}

      {/* TAB 4: ASSESSMENTS */}
      {activeTab === "assessments" && (
        <div className="space-y-5">
          {assessmentError && <AlertBanner tone="warning">{assessmentError}</AlertBanner>}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[var(--primary)]" />
                  <h2 className="text-sm font-bold">Assignments Overview</h2>
                </div>
                <StatusBadge tone="brand">{assignments.length} total</StatusBadge>
              </div>
              <div className="mt-4 divide-y divide-[var(--border)] text-xs">
                {assessmentLoading ? (
                  <p className="py-4 text-[var(--text-muted)]">Loading assignments…</p>
                ) : !assignments.length ? (
                  <p className="py-4 text-[var(--text-muted)]">No assignments configured yet.</p>
                ) : (
                  assignments.slice(0, 12).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--text-primary)]">{a.title}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Max {a.maxMarks} marks · Due {new Date(a.dueAt).toLocaleDateString()}
                        </p>
                      </div>
                      <StatusBadge tone={a.status === "DRAFT" ? "warning" : "success"}>
                        {a.status ?? "PUBLISHED"}
                      </StatusBadge>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-[var(--primary)]" />
                  <h2 className="text-sm font-bold">Quizzes &amp; Policy Enforcement</h2>
                </div>
                <StatusBadge tone="info">{quizzes.length} quizzes</StatusBadge>
              </div>
              <div className="mt-4 divide-y divide-[var(--border)] text-xs">
                {assessmentLoading ? (
                  <p className="py-4 text-[var(--text-muted)]">Loading quizzes…</p>
                ) : !quizzes.length ? (
                  <p className="py-4 text-[var(--text-muted)]">No quizzes created yet.</p>
                ) : (
                  quizzes.slice(0, 12).map((q) => (
                    <div key={q.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--text-primary)]">{q.title}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {q.timeLimitMinutes} min · {q.questionIds?.length ?? 0} questions
                        </p>
                      </div>
                      <StatusBadge tone={q.status === "DRAFT" ? "warning" : "success"}>
                        {q.status ?? "PUBLISHED"}
                      </StatusBadge>
                    </div>
                  ))
                )}
              </div>
              <div className="mt-4 border-t border-[var(--border)] pt-3 text-xs">
                <Link
                  href="/dashboard/super-admin/users?tab=approvals&type=QUIZ_RESET"
                  className="font-semibold text-[var(--primary-accessible)] hover:underline"
                >
                  Review pending quiz reset requests →
                </Link>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 5: ATTENDANCE */}
      {activeTab === "attendance" && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <QrCode className="h-4 w-4 text-[var(--primary)]" />
            <span>Monitor live QR sessions and audit manual attendance corrections across partner cohorts.</span>
          </div>
          <AttendanceWorkspace role="SUPER_ADMIN" />
        </div>
      )}

      {/* TAB 6: TIMETABLE */}
      {activeTab === "timetable" && <ScheduleWorkspace role="SUPER_ADMIN" />}

      {/* TAB 7: RESOURCES */}
      {activeTab === "resources" && <ResourcesWorkspace role="SUPER_ADMIN" />}
    </div>
  );
}
