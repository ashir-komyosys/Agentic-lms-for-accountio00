"use client";

import { hosted, exceedsCourseworkLimit } from "@/lib/upload-limits";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ClipboardCheck } from "lucide-react";
import { PromptDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

type Item = {
  id: string;
  title: string;
  courseId: string;
  lectureId: string;
  batchId: string;
  maxMarks: number;
  dueAt: string;
  isMandatory: boolean;
  instructionsMarkdown: string;
  canManage?: boolean;
  status?: "DRAFT" | "PUBLISHED";
  allowLateSubmissions?: boolean;
  allowResubmission?: boolean;
  referenceFiles?: Array<{
    name: string;
    sizeLabel: string;
    sizeBytes?: number;
    downloadUrl?: string;
    contentDataUrl?: string;
  }>;
  rubricCriteria?: Array<{ id: string; criterion: string; maxScore: number }>;
  deliverables: Array<{
    id: string;
    fieldKey: string;
    label: string;
    allowedExtensions: string[];
    maxFileSizeMb: number;
    isRequired: boolean;
  }>;
};
type Batch = { id: string; name: string; code: string; courseId: string };
type Course = { id: string; title: string };
type Lecture = { id: string; title: string; courseId: string; lectureNumber: number };
type Submission = {
  id: string;
  assignmentId: string;
  assignmentTitle?: string | null;
  studentId: string;
  studentName?: string | null;
  studentEmail?: string | null;
  status: string;
  gradeDraft?: { score: number; feedback: string; rubric: Array<{ criterion: string; score: number }> };
  currentVersion: number;
  score: number | null;
  maxMarks: number;
  feedback: string | null;
  versions: Array<{
    submittedAt: string;
    files: Array<{ fieldKey: string; fileName: string; downloadUrl?: string; sizeBytes: number }>;
  }>;
};
type UploadFile = {
  fieldKey: string;
  fileName: string;
  sizeBytes: number;
  contentDataUrl: string;
};

function encodeFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("File could not be read."));
    reader.readAsDataURL(file);
  });
}

export default function TeacherAssignmentsPage() {
  const [live, setLive] = useState(false);
  const [canCreate, setCanCreate] = useState(true);
  const [submissionFilter, setSubmissionFilter] = useState<"ALL" | "PENDING" | "GRADED" | "REVISION">("ALL");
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
  const [deliverablesText, setDeliverablesText] = useState(
    "Notebook|.ipynb|yes\nMetrics JSON|.json|yes\nReport|.pdf,.xlsx|optional"
  );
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
  const [revisionSubmissionId, setRevisionSubmissionId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/assignments", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load assignments.");
      setLive(data.source === "supabase");
      setCanCreate(data.canCreate !== false);
      setAssignments(data.assignments);
      setSubmissions(data.submissions);
      setCourses(data.courses);
      setBatches(data.batches);
      setLectures(data.lectures);
      setCourseId((current) => current || data.courses[0]?.id || "");
      setBatchId(
        (current) =>
          current ||
          data.batches.find((item: Batch) => item.courseId === (current || data.courses[0]?.id))
            ?.id ||
          ""
      );
      setLectureId(
        (current) =>
          current ||
          data.lectures.find((item: Lecture) => item.courseId === (current || data.courses[0]?.id))
            ?.id ||
          ""
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load assignments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const visibleBatches = useMemo(
    () => batches.filter((item) => item.courseId === courseId),
    [batches, courseId]
  );
  const visibleLectures = useMemo(
    () => lectures.filter((item) => item.courseId === courseId),
    [lectures, courseId]
  );

  const createAssignment = async (event: FormEvent, publish: boolean) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const deliverables = deliverablesText
      .split("\n")
      .map((line, index) => {
        const [label = "", extensions = "", required = "yes"] = line.split("|");
        return {
          fieldKey: `deliverable_${index + 1}`,
          label: label.trim(),
          allowedExtensions: extensions
            .split(",")
            .map((item) => item.trim().toLowerCase())
            .filter(Boolean),
          maxFileSizeMb: 20,
          isRequired: required.trim().toLowerCase() !== "optional",
        };
      })
      .filter((item) => item.label && item.allowedExtensions.length);

    try {
      const rubricCriteria = rubricText
        .split("\n")
        .map((line) => {
          const [criterion = "", scoreText = ""] = line.split("|");
          return { criterion: criterion.trim(), maxScore: Number(scoreText.trim()) };
        })
        .filter((item) => item.criterion && Number.isFinite(item.maxScore) && item.maxScore > 0);
      const payload = {
        courseId,
        batchId,
        lectureId,
        title,
        instructionsMarkdown: instructions,
        maxMarks,
        dueAt: new Date(dueAt).toISOString(),
        isMandatory: mandatory,
        deliverables,
        referenceFiles,
        allowLateSubmissions: allowLate,
        allowResubmission,
        rubricCriteria,
      };
      const response = await fetch("/api/v1/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          draftId
            ? { action: "edit_draft", assignmentId: draftId, ...payload }
            : { action: "create", ...payload, status: publish ? "PUBLISHED" : "DRAFT" }
        ),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Could not publish assignment.");
      }
      setAssignments((current) => [
        data.assignment,
        ...current.filter((item) => item.id !== data.assignment.id),
      ]);
      if (publish && data.assignment.status === "DRAFT") {
        const publishResponse = await fetch("/api/v1/assignments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "publish", assignmentId: data.assignment.id }),
        });
        const published = await publishResponse.json();
        if (!publishResponse.ok) {
          throw new Error(published.message ?? published.error ?? "Could not publish draft.");
        }
        setAssignments((current) =>
          current.map((item) => (item.id === data.assignment.id ? published.assignment : item))
        );
      }
      setDraftId("");
      setTitle("");
      setInstructions("");
      setReferenceFiles([]);
      setMessage(
        publish
          ? "Assignment published and saved for the selected batch."
          : "Draft saved. You can edit or publish it later."
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not publish assignment.");
    } finally {
      setBusy(false);
    }
  };

  const review = async (event: FormEvent) => {
    event.preventDefault();
    const draft = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "draft";
    const submission = submissions.find((item) => item.id === selectedSubmission);
    const assignment = assignments.find((item) => item.id === submission?.assignmentId);
    const rubric = (assignment?.rubricCriteria ?? []).map((criterion) => ({
      criterion: criterion.criterion,
      maxScore: criterion.maxScore,
      score: rubricScores[`${selectedSubmission}:${criterion.id}`] ?? 0,
    }));
    const gradeScore = rubric.length
      ? rubric.reduce((sum, criterion) => sum + criterion.score, 0)
      : Number(score);
    const response = await fetch("/api/v1/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: draft ? "save_grade" : "grade",
        version: submission?.currentVersion,
        submissionId: selectedSubmission,
        score: gradeScore,
        feedback,
        rubric,
      }),
    });
    const data = await response.json();
    setMessage(
      response.ok
        ? draft ? "Grade saved privately." : "Grade published. The student can now see the feedback."
        : data.message ?? data.error ?? "Grade could not be published."
    );
    if (response.ok) {
      setSelectedSubmission("");
      setScore("");
      setFeedback("");
      await reload();
    }
  };

  const submitRevisionRequest = async (reason: string) => {
    if (!revisionSubmissionId) return;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_revision",
          submissionId: revisionSubmissionId,
          version: submissions.find((item) => item.id === revisionSubmissionId)?.currentVersion,
          feedback: reason,
        }),
      });
      const data = await response.json();
      setMessage(
        response.ok
          ? "Revision requested; the student can submit a new version."
          : data.message ?? data.error ?? "Unable to request revision."
      );
      if (response.ok) await reload();
    } finally {
      setBusy(false);
      setRevisionSubmissionId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Teaching and Assessment"
        title="Assignments & Grading"
        description="Publish multi-file assignments, configure grading rubrics, review student submissions, and return structured feedback."
      />

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      <div className={canCreate ? "grid gap-5 xl:grid-cols-[1.05fr_.95fr]" : "space-y-5"}>
        {canCreate ? (
          <Card className="p-5">
            <SectionHeader
              icon={<ClipboardCheck className="h-4 w-4" />}
              title={draftId ? "Edit draft assignment" : "Create assignment"}
              description="Choose the class, define file deliverables and rubric criteria, preview, then publish."
            />
          {loading ? (
            <div className="mt-4 space-y-3">
              <SkeletonBlock className="h-12 w-full" />
              <SkeletonBlock className="h-32 w-full" />
            </div>
          ) : courses.length === 0 || batches.length === 0 || lectures.length === 0 ? (
            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-xs text-[var(--text-secondary)]">
              No assigned course, batch, and published lecture are available yet. Ask an administrator to assign a class to your account.
            </div>
          ) : (
            <form onSubmit={(event) => void createAssignment(event, false)} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="acc-form-field">
                  Course
                  <select
                    required
                    value={courseId}
                    onChange={(e) => {
                      setCourseId(e.target.value);
                      setBatchId("");
                      setLectureId("");
                    }}
                  >
                    {courses.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="acc-form-field">
                  Batch
                  <select required value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                    {visibleBatches.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name || item.code}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="acc-form-field">
                Lecture
                <select required value={lectureId} onChange={(e) => setLectureId(e.target.value)}>
                  {visibleLectures.map((item) => (
                    <option key={item.id} value={item.id}>
                      Lecture {item.lectureNumber}: {item.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="acc-form-field">
                Assignment title
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Model Evaluation Report"
                />
              </label>
              <label className="acc-form-field">
                Instructions
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Explain the task and expected outcomes."
                />
              </label>
              <label className="acc-form-field">
                Reference files
                <input
                  type="file"
                  multiple
                  onChange={(event) => {
                    const selected = Array.from(event.target.files ?? []);
                    if (selected.length > 8 || exceedsCourseworkLimit(selected.map(file => ({ sizeBytes: file.size })))) {
                      setMessage(selected.length > 8 ? "Choose at most 8 files." : "Attach at most 3 MB in total.");
                      event.target.value = "";
                      setReferenceFiles([]);
                      return;
                    }
                    void Promise.all(
                      selected.slice(0, 8).map(async (file, index) => ({
                        fieldKey: `reference_${index}`,
                        fileName: file.name,
                        sizeBytes: file.size,
                        contentDataUrl: await encodeFile(file),
                      }))
                    )
                      .then(setReferenceFiles)
                      .catch((error: unknown) =>
                        setMessage(error instanceof Error ? error.message : "File upload failed.")
                      );
                  }}
                  className="text-xs"
                />
                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                  Up to 8 reference files, {hosted ? "3 MB in total" : "subject to your course limit"}. Existing attachments stay on the draft when you add files.
                </span>
                {referenceFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {referenceFiles.map((file) => (
                      <StatusBadge key={file.fieldKey} tone="brand">
                        {file.fileName}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </label>
              <label className="acc-form-field">
                <span>
                  Deliverables{" "}
                  <span className="font-normal text-[var(--text-muted)]">
                    (one per line: Name | .extension,.extension | yes/optional)
                  </span>
                </span>
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {[
                    { label: "+ Annotation JSON/CSV", line: "Annotations|.json,.csv|yes" },
                    { label: "+ Notebook (.ipynb)", line: "Notebook|.ipynb|yes" },
                    { label: "+ Slide Deck (.pptx/.pdf)", line: "Slides|.pptx,.pdf|yes" },
                    { label: "+ Code Archive (.zip)", line: "Project Archive|.zip|optional" },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDeliverablesText((prev) =>
                          prev.includes(preset.line) ? prev : [prev.trim(), preset.line].filter(Boolean).join("\n")
                        )
                      }
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--primary)]/40 hover:text-[var(--primary-accessible)]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  rows={4}
                  value={deliverablesText}
                  onChange={(e) => setDeliverablesText(e.target.value)}
                  className="font-mono text-xs"
                />
              </label>
              <label className="acc-form-field">
                <span>
                  Grading rubric{" "}
                  <span className="font-normal text-[var(--text-muted)]">
                    (one criterion per line: Name | marks; total must equal maximum marks)
                  </span>
                </span>
                <textarea
                  rows={4}
                  value={rubricText}
                  onChange={(e) => setRubricText(e.target.value)}
                  className="font-mono text-xs"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="acc-form-field">
                  Deadline
                  <input
                    required
                    type="datetime-local"
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                  />
                </label>
                <label className="acc-form-field">
                  Maximum marks
                  <input
                    required
                    type="number"
                    min={1}
                    max={10000}
                    value={maxMarks}
                    onChange={(e) => setMaxMarks(Number(e.target.value))}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-semibold text-[var(--text-secondary)]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={mandatory}
                    onChange={(e) => setMandatory(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                  />
                  Mandatory for lecture progression
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowLate}
                    onChange={(e) => setAllowLate(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                  />
                  Accept late submissions
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowResubmission}
                    onChange={(e) => setAllowResubmission(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--primary)]"
                  />
                  Allow resubmission
                </label>
              </div>

              <div className="rounded-xl border border-[var(--primary)]/20 bg-[var(--primary-soft)] p-3 text-xs">
                <b>Preview</b>
                <p className="mt-1 text-[var(--text-secondary)] tabular-nums">
                  {title || "Assignment title"} ·{" "}
                  {deliverablesText.split("\n").filter(Boolean).length} deliverables ·{" "}
                  {referenceFiles.length} resources · {maxMarks} marks
                </p>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="submit"
                  disabled={busy || !batchId || !lectureId}
                  className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                >
                  {busy ? "Saving…" : draftId ? "Save Draft Changes" : "Save Draft"}
                </button>
                <button
                  type="button"
                  disabled={busy || !batchId || !lectureId}
                  onClick={(event) => {
                    const form = event.currentTarget.form;
                    if (form?.reportValidity()) {
                      void createAssignment(
                        { preventDefault: () => {}, currentTarget: form } as unknown as FormEvent,
                        true
                      );
                    }
                  }}
                  className="h-11 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                >
                  {busy ? "Publishing…" : draftId ? "Save & Publish" : "Publish Assignment"}
                </button>
              </div>
            </form>
          )}
          </Card>
        ) : (
          <AlertBanner tone="info">
            Assignment formats and rubrics are managed by Super Admin or an authorized Admin. You can review submitted files and grade students below.
          </AlertBanner>
        )}

        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Assignments</h2>
              <StatusBadge tone="brand">{assignments.length}</StatusBadge>
            </div>
            <div className="mt-3 space-y-2.5">
              {assignments.length ? (
                assignments.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold">{item.title}</h3>
                        <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                          {item.deliverables.length} deliverables · {item.referenceFiles?.length ?? 0}{" "}
                          resources · {item.maxMarks} marks · due{" "}
                          {new Date(item.dueAt).toLocaleString()}
                        </p>
                      </div>
                      <StatusBadge tone={item.status === "DRAFT" ? "warning" : "success"}>
                        {item.status ?? "PUBLISHED"} · {item.isMandatory ? "Mandatory" : "Optional"}
                      </StatusBadge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.deliverables.map((d) => (
                        <StatusBadge key={d.id} tone="neutral">
                          {d.label} · {d.allowedExtensions.join(", ")}
                        </StatusBadge>
                      ))}
                    </div>
                    {item.referenceFiles?.map((file, i) => file.downloadUrl && <a key={i} className="mr-2 text-xs underline" href={file.downloadUrl}>{file.name}</a>)}
                    {live && item.canManage && <button type="button" className="m-2 text-xs font-semibold" onClick={async () => {
                      if (!window.confirm("Archive this assignment? Students will lose access.")) return;
                      const result = await fetch("/api/v1/assignments", { method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "archive", assignmentId: item.id }) });
                      if (result.ok) await reload();
                      else setMessage("Could not archive this assignment.");
                    }}>Archive</button>}
                    {item.status === "DRAFT" && item.canManage !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftId(item.id);
                          setCourseId(item.courseId);
                          setBatchId(item.batchId);
                          setLectureId(item.lectureId);
                          setTitle(item.title);
                          setInstructions(item.instructionsMarkdown);
                          setMaxMarks(item.maxMarks);
                          setMandatory(item.isMandatory);
                          setDeliverablesText(
                            item.deliverables
                              .map(
                                (d) =>
                                  `${d.label}|${d.allowedExtensions.join(",")}|${
                                    d.isRequired ? "yes" : "optional"
                                  }`
                              )
                              .join("\n")
                          );
                          setRubricText(
                            (item.rubricCriteria ?? [])
                              .map((criterion) => `${criterion.criterion} | ${criterion.maxScore}`)
                              .join("\n")
                          );
                          setAllowLate(Boolean(item.allowLateSubmissions));
                          setAllowResubmission(item.allowResubmission !== false);
                          setReferenceFiles(
                            (item.referenceFiles ?? [])
                              .filter(
                                (
                                  file
                                ): file is typeof file & {
                                  contentDataUrl: string;
                                  sizeBytes: number;
                                } => Boolean(file.contentDataUrl && file.sizeBytes)
                              )
                              .map((file, index) => ({
                                fieldKey: `reference_${index}_${file.name}`,
                                fileName: file.name,
                                sizeBytes: file.sizeBytes!,
                                contentDataUrl: file.contentDataUrl!,
                              }))
                          );
                        }}
                        className="mt-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
                      >
                        Edit draft
                      </button>
                    )}
                  </article>
                ))
              ) : (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  No assignments published for your batches yet.
                </p>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">Grading queue</h2>
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {submissions.filter((item) => ["SUBMITTED", "LATE_SUBMITTED"].includes(item.status)).length} awaiting review
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "PENDING", label: "Awaiting review" },
                    { id: "GRADED", label: "Graded" },
                    { id: "REVISION", label: "Revision" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSubmissionFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      submissionFilter === f.id
                        ? "bg-[var(--primary)] text-white"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 space-y-2.5">
              {submissions
                .filter((item) => {
                  if (submissionFilter === "PENDING") return ["SUBMITTED", "LATE_SUBMITTED"].includes(item.status);
                  if (submissionFilter === "GRADED") return item.status === "GRADED";
                  if (submissionFilter === "REVISION") return item.status === "REVISION_REQUESTED";
                  return true;
                })
                .map((item) => {
                  const assignmentTitle =
                    item.assignmentTitle ??
                    assignments.find((entry) => entry.id === item.assignmentId)?.title ??
                    "Assignment";
                  return (
                <article
                  key={item.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-sm">{item.studentName ?? "Student"}</b>
                        {item.studentEmail && (
                          <span className="text-xs text-[var(--text-muted)]">{item.studentEmail}</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
                        {assignmentTitle}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        Version {item.currentVersion} · {item.status}
                        {item.score !== null ? ` · ${item.score}/${item.maxMarks}` : ""} ·{" "}
                        {item.versions.at(-1)?.files.map((file) => file.downloadUrl
                          ? <a className="mr-2 underline" href={file.downloadUrl} key={file.fieldKey}>{file.fileName}</a>
                          : file.fileName + " ")}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={live && (!["SUBMITTED", "LATE_SUBMITTED"].includes(item.status) || !assignments.find((entry) => entry.id === item.assignmentId)?.allowResubmission)}
                        onClick={() => setRevisionSubmissionId(item.id)}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold"
                      >
                        Request revision
                      </button>
                      <button
                        type="button"
                        disabled={live && !["SUBMITTED", "LATE_SUBMITTED"].includes(item.status)}
                        onClick={() => {
                          setSelectedSubmission(item.id);
                          setScore(item.gradeDraft?.score.toString() ?? "");
                          setFeedback(item.gradeDraft?.feedback ?? "");
                          const rubric = assignments.find((entry) => entry.id === item.assignmentId)?.rubricCriteria ?? [];
                          setRubricScores(Object.fromEntries(rubric.flatMap((row) => {
                            const value = item.gradeDraft?.rubric.find((mark) => mark.criterion === row.criterion);
                            return value ? [[item.id + ":" + row.id, value.score]] : [];
                          })));
                        }}
                        className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Grade
                      </button>
                    </div>
                  </div>
                  {selectedSubmission === item.id && (
                    <form
                      onSubmit={review}
                      className="mt-3 grid gap-2.5 border-t border-[var(--border)] pt-3 sm:grid-cols-[120px_1fr_auto]"
                    >
                      {assignments
                        .find((assignment) => assignment.id === item.assignmentId)
                        ?.rubricCriteria?.map((criterion) => (
                          <label key={criterion.id} className="acc-form-field">
                            <span>
                              {criterion.criterion} · /{criterion.maxScore}
                            </span>
                            <input
                              required
                              type="number"
                              min="0"
                              max={criterion.maxScore}
                              step="0.25"
                              value={rubricScores[`${item.id}:${criterion.id}`] ?? 0}
                              onChange={(event) =>
                                setRubricScores((current) => ({
                                  ...current,
                                  [`${item.id}:${criterion.id}`]: Number(event.target.value),
                                }))
                              }
                            />
                          </label>
                        )) ?? (
                        <input
                          required
                          type="number"
                          min="0"
                          max={item.maxMarks}
                          value={score}
                          onChange={(e) => setScore(e.target.value)}
                          className="h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                          placeholder={`0–${item.maxMarks}`}
                        />
                      )}
                      <input
                        required
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        className="h-[42px] self-end rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                        placeholder="Feedback for student"
                      />
                      <button className="h-[42px] self-end rounded-xl bg-[var(--success)] px-4 text-xs font-semibold text-white">
                        Publish grade
                      </button>
                      {live && <button type="submit" value="draft" className="rounded-xl border p-2 text-xs font-semibold">Save draft grade</button>}
                    </form>
                  )}
                </article>
                  );
                })}
              {!submissions.length && (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Submitted student work will appear here.
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>

      <PromptDialog
        open={Boolean(revisionSubmissionId)}
        onClose={() => setRevisionSubmissionId(null)}
        onSubmit={(reason) => void submitRevisionRequest(reason)}
        busy={busy}
        title="Request submission revision"
        label="Feedback the student must address before resubmitting"
        minLength={5}
        confirmLabel="Request revision"
      />
    </div>
  );
}
