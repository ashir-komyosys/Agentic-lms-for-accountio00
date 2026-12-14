"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { TEACHER_NAV } from "@/components/layout/RoleNav";
import { Card } from "@/components/ui/primitives";

type Item = { id: string; title: string; courseId: string; lectureId: string; batchId: string; maxMarks: number; dueAt: string; isMandatory: boolean; instructionsMarkdown: string; status?: "DRAFT" | "PUBLISHED"; allowLateSubmissions?: boolean; allowResubmission?: boolean; referenceFiles?: Array<{ name: string; sizeLabel: string; sizeBytes?: number; contentDataUrl?: string }>; rubricCriteria?: Array<{ id: string; criterion: string; maxScore: number }>; deliverables: Array<{ id: string; fieldKey: string; label: string; allowedExtensions: string[]; maxFileSizeMb: number; isRequired: boolean }> };
type Batch = { id: string; name: string; code: string; courseId: string };
type Course = { id: string; title: string };
type Lecture = { id: string; title: string; courseId: string; lectureNumber: number };
type Submission = { id: string; assignmentId: string; studentId: string; status: string; currentVersion: number; score: number | null; maxMarks: number; feedback: string | null; versions: Array<{ submittedAt: string; files: Array<{ fieldKey: string; fileName: string; sizeBytes: number }> }> };
type UploadFile = { fieldKey: string; fileName: string; sizeBytes: number; contentDataUrl: string };

function encodeFile(file: File): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("File could not be read.")); reader.readAsDataURL(file); }); }

export default function TeacherAssignmentsPage() {
  const [assignments, setAssignments] = useState<Item[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [courseId, setCourseId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [lectureId, setLectureId] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [maxMarks, setMaxMarks] = useState(100);
  const [mandatory, setMandatory] = useState(true);
  const [deliverablesText, setDeliverablesText] = useState("Notebook|.ipynb|yes\nMetrics JSON|.json|yes\nReport|.pdf,.xlsx|optional");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedSubmission, setSelectedSubmission] = useState("");
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [referenceFiles, setReferenceFiles] = useState<UploadFile[]>([]);
  const [draftId, setDraftId] = useState("");
  const [allowLate, setAllowLate] = useState(false);
  const [allowResubmission, setAllowResubmission] = useState(true);
  const [rubricText, setRubricText] = useState("Correctness | 50\nMethod | 25\nExplanation | 25");
  const [rubricScores, setRubricScores] = useState<Record<string, number>>({});

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/assignments", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load assignments.");
      setAssignments(data.assignments); setSubmissions(data.submissions); setCourses(data.courses); setBatches(data.batches); setLectures(data.lectures);
      setCourseId((current) => current || data.courses[0]?.id || "");
      setBatchId((current) => current || data.batches.find((item: Batch) => item.courseId === (current || data.courses[0]?.id))?.id || "");
      setLectureId((current) => current || data.lectures.find((item: Lecture) => item.courseId === (current || data.courses[0]?.id))?.id || "");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load assignments."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const visibleBatches = useMemo(() => batches.filter((item) => item.courseId === courseId), [batches, courseId]);
  const visibleLectures = useMemo(() => lectures.filter((item) => item.courseId === courseId), [lectures, courseId]);
  const createAssignment = async (event: FormEvent, publish: boolean) => {
    event.preventDefault(); setBusy(true); setMessage("");
    const deliverables = deliverablesText.split("\n").map((line, index) => {
      const [label = "", extensions = "", required = "yes"] = line.split("|");
      return { fieldKey: `deliverable_${index + 1}`, label: label.trim(), allowedExtensions: extensions.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean), maxFileSizeMb: 20, isRequired: required.trim().toLowerCase() !== "optional" };
    }).filter((item) => item.label && item.allowedExtensions.length);
    try {
      const rubricCriteria = rubricText.split("\n").map((line) => { const [criterion = "", scoreText = ""] = line.split("|"); return { criterion: criterion.trim(), maxScore: Number(scoreText.trim()) }; }).filter((item) => item.criterion && Number.isFinite(item.maxScore) && item.maxScore > 0);
      const payload = { courseId, batchId, lectureId, title, instructionsMarkdown: instructions, maxMarks, dueAt: new Date(dueAt).toISOString(), isMandatory: mandatory, deliverables, referenceFiles, allowLateSubmissions: allowLate, allowResubmission, rubricCriteria };
      const response = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draftId ? { action: "edit_draft", assignmentId: draftId, ...payload } : { action: "create", ...payload, status: publish ? "PUBLISHED" : "DRAFT" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not publish assignment.");
      setAssignments((current) => [data.assignment, ...current.filter((item) => item.id !== data.assignment.id)]);
      if (publish && data.assignment.status === "DRAFT") {
        const publishResponse = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "publish", assignmentId: data.assignment.id }) });
        const published = await publishResponse.json(); if (!publishResponse.ok) throw new Error(published.message ?? published.error ?? "Could not publish draft.");
        setAssignments((current) => current.map((item) => item.id === data.assignment.id ? published.assignment : item));
      }
      setDraftId(""); setTitle(""); setInstructions(""); setReferenceFiles([]); setMessage(publish ? "Assignment published and saved for the selected batch." : "Draft saved. You can edit or publish it later.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not publish assignment."); }
    finally { setBusy(false); }
  };
  const review = async (event: FormEvent) => {
    event.preventDefault();
    const submission = submissions.find((item) => item.id === selectedSubmission);
    const assignment = assignments.find((item) => item.id === submission?.assignmentId);
    const rubric = (assignment?.rubricCriteria ?? []).map((criterion) => ({ criterion: criterion.criterion, maxScore: criterion.maxScore, score: rubricScores[`${selectedSubmission}:${criterion.id}`] ?? 0 }));
    const gradeScore = rubric.length ? rubric.reduce((sum, criterion) => sum + criterion.score, 0) : Number(score);
    const response = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "grade", submissionId: selectedSubmission, score: gradeScore, feedback, rubric }) });
    const data = await response.json(); setMessage(response.ok ? "Grade published. The student can now see the feedback." : data.message ?? data.error ?? "Grade could not be published.");
    if (response.ok) { setSelectedSubmission(""); setScore(""); setFeedback(""); await reload(); }
  };
  const requestRevision = async (submissionId: string) => {
    const reason = window.prompt("Feedback the student must address before resubmitting:");
    if (!reason?.trim()) return;
    const response = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request_revision", submissionId, feedback: reason }) });
    const data = await response.json(); setMessage(response.ok ? "Revision requested; the student can submit a new version." : data.message ?? data.error ?? "Unable to request revision.");
    if (response.ok) await reload();
  };

  return <AppShell roleLabel="Teacher Workspace · Assignments" roleCode="TEACHER" userName="Teacher" userEmail="teacher@demo.accountio.test" isDemoMode navGroups={TEACHER_NAV} breadcrumbs={[{ label: "Teacher", href: "/dashboard/teacher" }, { label: "Assignments" }]}>
    <div className="mx-auto max-w-6xl space-y-6">
      <header><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Teaching and assessment</p><h1 className="mt-1 text-2xl font-bold">Assignments & Grading</h1><p className="mt-1 text-sm text-[var(--acc-text-secondary)]">Publish multi-file assignments, review submissions, and return useful feedback.</p></header>
      {message && <div role="status" className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-slate-700">{message}</div>}
      <div className="grid gap-5 xl:grid-cols-[1.05fr_.95fr]">
        <Card className="p-5"><h2 className="text-base font-bold">Create assignment</h2><p className="mt-1 text-xs text-slate-500">Choose the class, define independent file requirements, preview them, then publish.</p>
          {loading ? <p className="mt-4 text-sm">Loading your classes…</p> : courses.length === 0 || batches.length === 0 || lectures.length === 0 ? <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No assigned course, batch, and published lecture are available yet. Ask an administrator to assign a class to your account.</div> : <form onSubmit={(event) => void createAssignment(event, false)} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Course<select required value={courseId} onChange={(e) => { setCourseId(e.target.value); setBatchId(""); setLectureId(""); }} className="mt-1 w-full rounded-lg border p-2">{courses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="text-xs font-semibold">Batch<select required value={batchId} onChange={(e) => setBatchId(e.target.value)} className="mt-1 w-full rounded-lg border p-2">{visibleBatches.map((item) => <option key={item.id} value={item.id}>{item.name || item.code}</option>)}</select></label></div>
            <label className="block text-xs font-semibold">Lecture<select required value={lectureId} onChange={(e) => setLectureId(e.target.value)} className="mt-1 w-full rounded-lg border p-2">{visibleLectures.map((item) => <option key={item.id} value={item.id}>Lecture {item.lectureNumber}: {item.title}</option>)}</select></label>
            <label className="block text-xs font-semibold">Assignment title<input required minLength={3} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border p-2" placeholder="e.g. Model Evaluation Report" /></label>
            <label className="block text-xs font-semibold">Instructions<textarea required minLength={10} rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="mt-1 w-full rounded-lg border p-2" placeholder="Explain the task and expected outcomes." /></label>
            <label className="block text-xs font-semibold">Reference files<input type="file" multiple onChange={(event) => { const selected = Array.from(event.target.files ?? []); void Promise.all(selected.slice(0, 8).map(async (file, index) => ({ fieldKey: `reference_${index}_${file.name}`, fileName: file.name, sizeBytes: file.size, contentDataUrl: await encodeFile(file) }))).then(setReferenceFiles).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "File upload failed.")); }} className="mt-1 block w-full rounded-lg border p-2 text-xs" /><span className="mt-1 block font-normal text-slate-500">Up to 8 reference files, 10 MB each. Stored in the local demo workspace.</span>{referenceFiles.map((file) => <span key={file.fieldKey} className="mt-1 mr-2 inline-block rounded-full bg-orange-50 px-2 py-1 text-[10px]">{file.fileName}</span>)}</label>
            <label className="block text-xs font-semibold">Deliverables <span className="font-normal text-slate-500">(one per line: Name | .extension,.extension | yes/optional)</span><textarea required rows={4} value={deliverablesText} onChange={(e) => setDeliverablesText(e.target.value)} className="mt-1 w-full rounded-lg border p-2 font-mono text-xs" /></label>
            <label className="block text-xs font-semibold">Grading rubric <span className="font-normal text-slate-500">(one criterion per line: Name | marks; total must equal maximum marks)</span><textarea rows={4} value={rubricText} onChange={(e) => setRubricText(e.target.value)} className="mt-1 w-full rounded-lg border p-2 font-mono text-xs" /></label>
            <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Deadline<input required type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label><label className="text-xs font-semibold">Maximum marks<input required type="number" min={1} max={10000} value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} className="mt-1 w-full rounded-lg border p-2" /></label></div>
            <div className="flex flex-wrap gap-4 text-xs font-semibold"><label className="flex items-center gap-2"><input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} />Mandatory for lecture progression</label><label className="flex items-center gap-2"><input type="checkbox" checked={allowLate} onChange={(e) => setAllowLate(e.target.checked)} />Accept late submissions</label><label className="flex items-center gap-2"><input type="checkbox" checked={allowResubmission} onChange={(e) => setAllowResubmission(e.target.checked)} />Allow resubmission</label></div>
            <div className="rounded-xl border border-orange-100 bg-orange-50/50 p-3 text-xs"><b>Preview</b><p className="mt-1">{title || "Assignment title"} · {deliverablesText.split("\n").filter(Boolean).length} deliverables · {referenceFiles.length} resources · {maxMarks} marks</p></div>
            <div className="grid gap-2 sm:grid-cols-2"><button type="submit" disabled={busy || !batchId || !lectureId} className="rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50">{busy ? "Saving…" : draftId ? "Save Draft Changes" : "Save Draft"}</button><button type="button" disabled={busy || !batchId || !lectureId} onClick={(event) => { const form = event.currentTarget.form; if (form?.reportValidity()) void createAssignment({ preventDefault: () => {}, currentTarget: form } as unknown as FormEvent, true); }} className="rounded-xl bg-[#EA5003] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? "Publishing…" : draftId ? "Save & Publish" : "Publish Assignment"}</button></div>
          </form>}
        </Card>
        <div className="space-y-5"><Card className="p-5"><div className="flex items-center justify-between"><h2 className="font-bold">Assignments</h2><span className="rounded-full bg-orange-50 px-2 py-1 text-xs font-bold text-[#EA5003]">{assignments.length}</span></div><div className="mt-3 space-y-2">{assignments.length ? assignments.map((item) => <article key={item.id} className="rounded-xl border p-3"><div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-semibold">{item.title}</h3><p className="mt-1 text-xs text-slate-500">{item.deliverables.length} deliverables · {item.referenceFiles?.length ?? 0} resources · {item.maxMarks} marks · due {new Date(item.dueAt).toLocaleString()}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">{item.status ?? "PUBLISHED"} · {item.isMandatory ? "Mandatory" : "Optional"}</span></div><div className="mt-2 flex flex-wrap gap-1">{item.deliverables.map((d) => <span key={d.id} className="rounded-full bg-orange-50 px-2 py-1 text-[10px]">{d.label} · {d.allowedExtensions.join(", ")}</span>)}</div>{item.status === "DRAFT" && <button type="button" onClick={() => { setDraftId(item.id); setCourseId(item.courseId); setBatchId(item.batchId); setLectureId(item.lectureId); setTitle(item.title); setInstructions(item.instructionsMarkdown); setMaxMarks(item.maxMarks); setMandatory(item.isMandatory); setDeliverablesText(item.deliverables.map((d) => `${d.label}|${d.allowedExtensions.join(",")}|${d.isRequired ? "yes" : "optional"}`).join("\n")); setRubricText((item.rubricCriteria ?? []).map((criterion) => `${criterion.criterion} | ${criterion.maxScore}`).join("\n")); setAllowLate(Boolean(item.allowLateSubmissions)); setAllowResubmission(item.allowResubmission !== false); setReferenceFiles((item.referenceFiles ?? []).filter((file): file is typeof file & { contentDataUrl: string; sizeBytes: number } => Boolean(file.contentDataUrl && file.sizeBytes)).map((file, index) => ({ fieldKey: `reference_${index}_${file.name}`, fileName: file.name, sizeBytes: file.sizeBytes!, contentDataUrl: file.contentDataUrl! }))); }} className="mt-2 rounded-lg border px-3 py-1.5 text-xs">Edit draft</button>}</article>) : <p className="py-6 text-center text-sm text-slate-500">No assignments published for your batches yet.</p>}</div></Card>
          <Card className="p-5"><h2 className="font-bold">Grading queue <span className="text-xs text-slate-500">{submissions.filter((item) => item.status === "SUBMITTED").length} awaiting review</span></h2><div className="mt-3 space-y-2">{submissions.map((item) => <article key={item.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-sm">Student submission</b><p className="text-xs text-slate-500">Version {item.currentVersion} · {item.status} · {item.versions.at(-1)?.files.map((file) => file.fileName).join(", ")}</p></div><div className="flex gap-2"><button onClick={() => void requestRevision(item.id)} className="rounded-lg border px-3 py-1.5 text-xs">Request revision</button><button onClick={() => setSelectedSubmission(item.id)} className="rounded-lg bg-[#EA5003] px-3 py-1.5 text-xs font-semibold text-white">Grade</button></div></div>{selectedSubmission === item.id && <form onSubmit={review} className="mt-3 grid gap-2 sm:grid-cols-[120px_1fr_auto]">{assignments.find((assignment) => assignment.id === item.assignmentId)?.rubricCriteria?.map((criterion) => <label key={criterion.id} className="text-xs">{criterion.criterion} · /{criterion.maxScore}<input required type="number" min="0" max={criterion.maxScore} step="0.25" value={rubricScores[`${item.id}:${criterion.id}`] ?? 0} onChange={(event) => setRubricScores((current) => ({ ...current, [`${item.id}:${criterion.id}`]: Number(event.target.value) }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" /></label>) ?? <input required type="number" min="0" max={item.maxMarks} value={score} onChange={(e) => setScore(e.target.value)} className="rounded-lg border px-3 py-2 text-sm" placeholder={`0–${item.maxMarks}`} />}<input required value={feedback} onChange={(e) => setFeedback(e.target.value)} className="rounded-lg border px-3 py-2 text-sm" placeholder="Feedback for student" /><button className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">Publish grade</button></form>}</article>)}{!submissions.length && <p className="py-6 text-center text-sm text-slate-500">Submitted student work will appear here.</p>}</div></Card></div>
      </div>
    </div>
  </AppShell>;
}
