"use client";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { Card } from "@/components/ui/primitives";

type Deliverable = { id: string; fieldKey: string; label: string; allowedExtensions: string[]; maxFileSizeMb: number; isRequired: boolean };
type Assignment = { id: string; title: string; courseId: string; lectureId: string; batchId: string; maxMarks: number; dueAt: string; isMandatory: boolean; instructionsMarkdown: string; referenceFiles?: Array<{ name: string; sizeLabel: string; contentDataUrl?: string }>; rubricCriteria?: Array<{ id: string; criterion: string; maxScore: number }>; deliverables: Deliverable[] };
type Uploaded = { fieldKey: string; fileName: string; sizeBytes: number; contentDataUrl: string };
type Submission = { id: string; assignmentId: string; status: string; currentVersion: number; score: number | null; maxMarks: number; feedback: string | null; rubricBreakdown?: Array<{ criterion: string; score: number; maxScore: number }>; versions: Array<{ submittedAt: string; isDraft?: boolean; notes?: string; files: Array<{ fieldKey: string; fileName: string; sizeBytes: number; contentDataUrl?: string }> }> };

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("File could not be read.")); reader.readAsDataURL(file);
  });
}

export default function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [selected, setSelected] = useState("");
  const [files, setFiles] = useState<Record<string, Uploaded>>({});
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [maxUploadMb, setMaxUploadMb] = useState(10);
  const [scope, setScope] = useState<{ courseId: string; lectureId: string }>({ courseId: "", lectureId: "" });
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/assignments", { cache: "no-store" }); const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load your assignments.");
      setAssignments(data.assignments); setSubmissions(data.submissions); setMaxUploadMb(data.maxUploadMb ?? 10);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load assignments."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const params = new URLSearchParams(window.location.search); setScope({ courseId: params.get("courseId") ?? "", lectureId: params.get("lectureId") ?? "" }); const assignmentId = params.get("assignmentId"); if (assignmentId) setSelected(assignmentId); }, []);
  const visibleAssignments = assignments.filter((item) => (!scope.courseId || item.courseId === scope.courseId) && (!scope.lectureId || item.lectureId === scope.lectureId));
  const currentAssignment = visibleAssignments.find((item) => item.id === selected);
  const submittedFor = (assignmentId: string) => submissions.find((submission) => submission.assignmentId === assignmentId);
  const handleFile = async (deliverable: Deliverable, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    const extension = file.name.includes(".") ? `.${file.name.split(".").pop()!.toLowerCase()}` : "";
    if (!deliverable.allowedExtensions.map((item) => item.toLowerCase()).includes(extension)) { setMessage(`${file.name}: choose ${deliverable.allowedExtensions.join(", ")}.`); event.target.value = ""; return; }
    if (file.size > deliverable.maxFileSizeMb * 1024 * 1024 || file.size > maxUploadMb * 1024 * 1024) { setMessage(`${file.name} exceeds the ${Math.min(deliverable.maxFileSizeMb, maxUploadMb)} MB upload policy.`); event.target.value = ""; return; }
    try { const contentDataUrl = await readFile(file); setFiles((current) => ({ ...current, [deliverable.fieldKey]: { fieldKey: deliverable.fieldKey, fileName: file.name, sizeBytes: file.size, contentDataUrl } })); setMessage(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not read this file."); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (!currentAssignment) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "submit", assignmentId: currentAssignment.id, notes, files: Object.values(files) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message ?? data.error ?? "Submission failed.");
      setMessage("Your files were submitted and saved. You can review this version in your submission history."); setFiles({}); setNotes(""); setSelected(""); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Submission failed."); }
    finally { setBusy(false); }
  };
  const saveDraft = async () => {
    if (!currentAssignment) return; setBusy(true); setMessage("");
    try { const response = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save_draft", assignmentId: currentAssignment.id, notes, files: Object.values(files) }) }); const data = await response.json(); if (!response.ok) throw new Error(data.message ?? data.error ?? "Draft could not be saved."); setMessage("Submission draft saved. You can return and finish it later."); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Draft could not be saved."); } finally { setBusy(false); }
  };
  const statusTone = (status?: string) => status === "GRADED" ? "text-emerald-700 bg-emerald-50" : status === "REVISION_REQUESTED" ? "text-orange-700 bg-orange-50" : status === "SUBMITTED" ? "text-blue-700 bg-blue-50" : "text-slate-600 bg-slate-100";

  return <AppShell roleLabel="Student Workspace · Assignments" roleCode="STUDENT" userName="Student" userEmail="student@demo.accountio.test" isDemoMode navGroups={STUDENT_NAV} breadcrumbs={[{ label: "Student", href: "/dashboard/student" }, { label: "Assignments" }]}>
    <div className="mx-auto max-w-5xl space-y-6"><header><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Coursework</p><h1 className="mt-1 text-2xl font-bold">My Assignments</h1><p className="mt-1 text-sm text-[var(--acc-text-secondary)]">Review instructions, upload each required file, and track feedback and resubmissions.</p></header>
      {message && <div role="status" className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm">{message}</div>}
      {loading ? <Card className="p-8 text-center text-sm">Loading your enrolled coursework…</Card> : <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
        <Card className="p-4"><h2 className="font-bold">Assigned work <span className="text-xs text-slate-500">{visibleAssignments.length}</span></h2>{(scope.courseId || scope.lectureId) && <button type="button" onClick={() => { setScope({ courseId: "", lectureId: "" }); window.history.replaceState(null, "", window.location.pathname); }} className="mt-1 text-xs font-semibold text-[#EA5003]">Clear lecture filter</button>}<div className="mt-3 space-y-2">{visibleAssignments.map((assignment) => { const submission = submittedFor(assignment.id); return <button key={assignment.id} type="button" onClick={() => { setSelected(assignment.id); const draft = submission?.versions.find((version) => version.isDraft); setNotes(draft?.notes ?? ""); setFiles(Object.fromEntries((draft?.files ?? []).filter((file): file is typeof file & { contentDataUrl: string } => Boolean(file.contentDataUrl)).map((file) => [file.fieldKey, file]))); }} className={`w-full rounded-xl border p-3 text-left ${selected === assignment.id ? "border-orange-400 bg-orange-50/50" : "border-slate-200 hover:border-orange-200"}`}><div className="flex justify-between gap-2"><b className="text-sm">{assignment.title}</b><span className={`h-fit rounded-full px-2 py-1 text-[10px] font-semibold ${statusTone(submission?.status)}`}>{submission?.status ?? "PENDING"}</span></div><p className="mt-1 text-xs text-slate-500">{assignment.deliverables.length} deliverables · {assignment.maxMarks} marks</p><p className="mt-1 text-[11px] text-slate-500">Due {new Date(assignment.dueAt).toLocaleString()}</p>{submission?.feedback && <p className="mt-2 rounded-lg bg-white p-2 text-xs">Feedback: {submission.feedback}</p>}{submission?.score !== null && submission?.score !== undefined && <p className="mt-1 text-xs font-bold">Grade: {submission.score}/{submission.maxMarks}</p>}</button>; })}{!visibleAssignments.length && <p className="py-8 text-center text-sm text-slate-500">{assignments.length ? "No assignments are attached to this lecture." : "No assignments are available for your active enrollments."}</p>}</div></Card>
        <Card className="p-5">{currentAssignment ? <><div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{currentAssignment.title}</h2><p className="mt-1 text-xs text-slate-500">Due {new Date(currentAssignment.dueAt).toLocaleString()} · Maximum {currentAssignment.maxMarks} marks {currentAssignment.isMandatory ? "· Required for course progression" : ""}</p></div><button onClick={() => setSelected("")} className="rounded-lg border px-3 py-1.5 text-xs">Close</button></div><div className="mt-4 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm">{currentAssignment.instructionsMarkdown}</div>{submittedFor(currentAssignment.id)?.rubricBreakdown?.length ? <section className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3"><h3 className="text-sm font-bold">Rubric feedback</h3>{submittedFor(currentAssignment.id)?.rubricBreakdown?.map((criterion) => <div key={criterion.criterion} className="mt-2 flex justify-between text-xs"><span>{criterion.criterion}</span><b>{criterion.score}/{criterion.maxScore}</b></div>)}</section> : null}{currentAssignment.referenceFiles?.length ? <section className="mt-4 rounded-xl border p-3"><h3 className="text-sm font-bold">Learning resources</h3><div className="mt-2 flex flex-wrap gap-2">{currentAssignment.referenceFiles.filter((resource) => resource.contentDataUrl).map((resource) => <a key={resource.name} href={resource.contentDataUrl} download={resource.name} className="rounded-lg border border-orange-200 px-3 py-2 text-xs font-semibold text-[#EA5003]">Download {resource.name} · {resource.sizeLabel}</a>)}</div></section> : null}{currentAssignment.referenceFiles?.length ? <section className="mt-4 rounded-xl border p-3"><h3 className="text-sm font-bold">Learning resources</h3><div className="mt-2 flex flex-wrap gap-2">{currentAssignment.referenceFiles.filter((resource) => resource.contentDataUrl).map((resource) => <a key={resource.name} href={resource.contentDataUrl} download={resource.name} className="rounded-lg border border-orange-200 px-3 py-2 text-xs font-semibold text-[#EA5003]">Download {resource.name} · {resource.sizeLabel}</a>)}</div></section> : null}
          <form onSubmit={submit} className="mt-4 space-y-3"><h3 className="text-sm font-bold">Required deliverables</h3>{currentAssignment.deliverables.map((deliverable) => <label key={deliverable.id} className="block rounded-xl border p-3"><span className="flex items-center justify-between gap-2 text-sm font-semibold"><span>{deliverable.label}</span><span className="text-[10px] text-slate-500">{deliverable.isRequired ? "Required" : "Optional"} · {deliverable.allowedExtensions.join(", ")} · max {Math.min(deliverable.maxFileSizeMb, maxUploadMb)} MB</span></span><input type="file" accept={deliverable.allowedExtensions.join(",")} required={deliverable.isRequired && !files[deliverable.fieldKey]} onChange={(event) => void handleFile(deliverable, event)} className="mt-2 block w-full text-xs" />{files[deliverable.fieldKey] && <span className="mt-1 block text-xs text-emerald-700">Ready: {files[deliverable.fieldKey].fileName} ({(files[deliverable.fieldKey].sizeBytes / 1024).toFixed(0)} KB)</span>}</label>)}<label className="block text-xs font-semibold">Notes for your teacher<textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm" placeholder="Optional submission notes" /></label><p className="text-[11px] text-slate-500">The local demo upload policy allows {maxUploadMb} MB per file. Files are not executed.</p><div className="grid gap-2 sm:grid-cols-2"><button type="button" disabled={busy} onClick={() => void saveDraft()} className="rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50">Save Draft</button><button disabled={busy} className="w-full rounded-xl bg-[#EA5003] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving your submission…" : "Submit assignment"}</button></div></form><div className="mt-5 border-t pt-4"><h3 className="text-sm font-bold">Submission history</h3>{submittedFor(currentAssignment.id)?.versions.map((version, index) => <div key={`${version.submittedAt}-${index}`} className="mt-2 rounded-lg border p-3 text-xs"><b>Version {index + 1}</b><span className="ml-2 text-slate-500">{new Date(version.submittedAt).toLocaleString()}</span><p className="mt-1">{version.files.map((file) => file.fileName).join(" · ")}</p></div>) ?? <p className="mt-2 text-xs text-slate-500">No submission yet.</p>}</div></> : <div className="flex min-h-64 items-center justify-center text-center text-sm text-slate-500">Select an assignment to read the requirements and submit your work.</div>}</Card>
      </div>}
    </div>
  </AppShell>;
}
