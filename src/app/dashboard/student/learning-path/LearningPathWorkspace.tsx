"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, Circle, Clock3, LockKeyhole, PlayCircle, RotateCw } from "lucide-react";
import { Card, StatusBadge } from "@/components/ui/primitives";

type Lecture = { id: string; lectureNumber: number; title: string; summary: string; contentMarkdown: string; durationMinutes: number; status: string; unlocked: boolean; completed: boolean; lockReasons: string[]; mandatoryAssignmentCount: number; mandatoryQuizCount: number };
type Course = { id: string; title: string; description: string; batchName: string; modules: Array<{ id: string; moduleNumber: number; title: string; lectures: Lecture[] }> };

export function LearningPathWorkspace() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("courseId") ?? "");
  const [selectedLectureId, setSelectedLectureId] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/learning-path", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load your learning path.");
      const nextCourses = data.courses as Course[];
      setCourses(nextCourses);
      setSelectedCourseId((current) => nextCourses.some((course) => course.id === current) ? current : nextCourses[0]?.id ?? "");
      setSelectedLectureId((current) => nextCourses.flatMap((course) => course.modules.flatMap((module) => module.lectures)).some((lecture) => lecture.id === current) ? current : "");
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load your learning path.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const course = courses.find((item) => item.id === selectedCourseId);
  const lectures = useMemo(() => course?.modules.flatMap((module) => module.lectures) ?? [], [course]);
  const selected = lectures.find((lecture) => lecture.id === selectedLectureId) ?? lectures.find((lecture) => lecture.unlocked) ?? null;
  const doneCount = lectures.filter((lecture) => lecture.completed).length;
  const completion = lectures.length ? Math.round(doneCount / lectures.length * 100) : 0;

  async function completeActivity() {
    if (!selected) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/learning-path", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "complete_activity", lectureId: selected.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not record lecture completion.");
      setMessage("Lecture activity completed. Your next steps have been recalculated.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not record lecture completion.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="space-y-5">
    <Card className="border-orange-200 bg-gradient-to-r from-orange-50 to-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Sequential course journey</p><h1 className="mt-1 text-2xl font-extrabold">Learning Roadmap</h1><p className="mt-1 max-w-2xl text-sm text-slate-600">Open published lectures in order. Assignment, quiz, and policy requirements control when the next lecture unlocks.</p></div><button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-xs font-bold"><RotateCw className="h-4 w-4"/>Refresh</button></div>
      {courses.length > 1 && <label className="mt-4 block max-w-lg text-xs font-semibold">Course<select value={selectedCourseId} onChange={(event) => { setSelectedCourseId(event.target.value); setSelectedLectureId(""); }} className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">{courses.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.batchName}</option>)}</select></label>}
      {course && <div className="mt-4"><div className="flex justify-between text-xs"><span className="font-semibold">{course.title}</span><span>{doneCount} of {lectures.length} lectures · {completion}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-100"><div className="h-full rounded-full bg-gradient-to-r from-orange-400 to-[#EA5003] transition-all" style={{ width: `${completion}%` }}/></div></div>}
    </Card>

    {message && <div role="status" className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">{message}</div>}
    {loading ? <Card className="p-8 text-center text-sm text-slate-500">Loading your roadmap…</Card> : !course ? <Card className="p-8 text-center"><BookOpen className="mx-auto h-8 w-8 text-orange-500"/><h2 className="mt-3 font-bold">No active course enrollment</h2><p className="mt-1 text-sm text-slate-500">An active course enrollment will appear here when your organization adds you to a batch.</p></Card> : <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
      <Card className="p-4"><div className="mb-3 flex items-center justify-between"><div><h2 className="font-extrabold">Course modules</h2><p className="text-xs text-slate-500">Locked lectures show the specific requirement to continue.</p></div><StatusBadge tone="brand">{lectures.length} lectures</StatusBadge></div>
        <div className="space-y-4">{course.modules.map((module) => <section key={module.id}><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Module {module.moduleNumber} · {module.title}</h3><div className="space-y-2">{module.lectures.map((lecture) => <button key={lecture.id} type="button" disabled={!lecture.unlocked} onClick={() => setSelectedLectureId(lecture.id)} className={`w-full rounded-xl border p-3 text-left transition ${selected?.id === lecture.id ? "border-orange-400 bg-orange-50" : lecture.unlocked ? "border-slate-200 bg-white hover:border-orange-200" : "cursor-not-allowed border-slate-100 bg-slate-50 opacity-80"}`}>
          <span className="flex items-center gap-2">{lecture.completed ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600"/> : lecture.unlocked ? <PlayCircle className="h-4 w-4 shrink-0 text-[#EA5003]"/> : <LockKeyhole className="h-4 w-4 shrink-0 text-slate-400"/>}<b className="min-w-0 flex-1 truncate text-sm">{String(lecture.lectureNumber).padStart(2, "0")} · {lecture.title}</b><StatusBadge tone={lecture.completed ? "success" : lecture.unlocked ? "brand" : "neutral"}>{lecture.completed ? "Complete" : lecture.unlocked ? "Open" : "Locked"}</StatusBadge></span>
          {!lecture.unlocked && lecture.lockReasons.length > 0 && <span className="mt-2 block pl-6 text-xs leading-5 text-amber-800">{lecture.lockReasons.join(" ")}</span>}
        </button>)}</div></section>)}</div>
      </Card>

      <Card className="min-h-[420px] p-5">{selected ? <><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-xs font-semibold text-[#EA5003]"><BookOpen className="h-4 w-4"/>Lecture {String(selected.lectureNumber).padStart(2, "0")}</div><h2 className="mt-1 text-xl font-extrabold">{selected.title}</h2><p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5"/>{selected.durationMinutes} minutes · {course.title}</p></div><StatusBadge tone={selected.completed ? "success" : "brand"}>{selected.completed ? "Completed" : "In progress"}</StatusBadge></div>
        {selected.summary && <p className="mt-4 rounded-xl bg-orange-50 p-3 text-sm text-slate-700">{selected.summary}</p>}
        <article className="prose prose-sm mt-5 max-w-none whitespace-pre-wrap text-sm leading-7 text-slate-700">{selected.contentMarkdown || "Your instructor has not added lecture notes yet."}</article>
        <div className="mt-6 grid gap-2 sm:grid-cols-2"><Link href={`/dashboard/student/assignments?courseId=${course.id}&lectureId=${selected.id}`} className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-center text-xs font-bold text-[#EA5003]">Assignments {selected.mandatoryAssignmentCount ? `(${selected.mandatoryAssignmentCount} required)` : ""}</Link><Link href={`/dashboard/student/quizzes?courseId=${course.id}&lectureId=${selected.id}`} className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-center text-xs font-bold text-[#EA5003]">Quizzes {selected.mandatoryQuizCount ? `(${selected.mandatoryQuizCount} required)` : ""}</Link></div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"><div className="flex items-start gap-2 text-xs text-slate-600"><Circle className="mt-0.5 h-4 w-4 text-orange-500"/><span>Mark the lecture activity complete after reviewing its content. Required assignments, quizzes, and attendance can still keep the next lecture locked.</span></div><button type="button" disabled={selected.completed || saving} onClick={() => void completeActivity()} className="shrink-0 rounded-xl bg-gradient-to-r from-orange-500 to-[#EA5003] px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{selected.completed ? "Activity complete" : saving ? "Saving…" : "Mark activity complete"}</button></div>
      </> : <div className="grid min-h-[380px] place-items-center text-center text-sm text-slate-500">No unlocked lecture is available yet. Review the lock reasons in the roadmap.</div>}</Card>
    </div>}
  </div>;
}
