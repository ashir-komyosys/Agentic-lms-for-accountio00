"use client";

import { hosted, courseworkLimitMb, exceedsCourseworkLimit } from "@/lib/upload-limits";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { UploadCloud } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import {
  AlertBanner,
  Card,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

type Deliverable = {
  id: string;
  fieldKey: string;
  label: string;
  allowedExtensions: string[];
  maxFileSizeMb: number;
  isRequired: boolean;
};
type Assignment = {
  id: string;
  title: string;
  courseId: string;
  lectureId: string;
  batchId: string;
  maxMarks: number;
  dueAt: string;
  isMandatory: boolean;
  instructionsMarkdown: string;
  referenceFiles?: Array<{ name: string; sizeLabel: string; downloadUrl?: string; contentDataUrl?: string }>;
  rubricCriteria?: Array<{ id: string; criterion: string; maxScore: number }>;
  deliverables: Deliverable[];
};
type Uploaded = {
  fieldKey: string;
  fileName: string;
  sizeBytes: number;
  contentDataUrl: string;
};
type Submission = {
  id: string;
  assignmentId: string;
  status: string;
  currentVersion: number;
  score: number | null;
  maxMarks: number;
  feedback: string | null;
  rubricBreakdown?: Array<{ criterion: string; score: number; maxScore: number }>;
  versions: Array<{
    submittedAt: string;
    isDraft?: boolean;
    notes?: string;
    files: Array<{
      fieldKey: string;
      fileName: string;
      sizeBytes: number;
      downloadUrl?: string; contentDataUrl?: string;
    }>;
  }>;
};

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("File could not be read."));
    reader.readAsDataURL(file);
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
  const [scope, setScope] = useState<{ courseId: string; lectureId: string }>({
    courseId: "",
    lectureId: "",
  });
  const [sessionUser, setSessionUser] = useState<{
    fullName: string;
    email: string;
    isDemoMode: boolean;
  }>({ fullName: "Student", email: "", isDemoMode: false });

  useEffect(() => {
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setSessionUser({
            fullName: data.user.fullName || "Student",
            email: data.user.email || "",
            isDemoMode: data.mode === "demo_mock",
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/assignments", { cache: "no-store" });
      if (response.status === 413) throw new Error("This submission is too large. Select smaller files.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load your assignments.");
      setAssignments(data.assignments);
      setSubmissions(data.submissions);
      setMaxUploadMb(Math.min(data.maxUploadMb ?? 10, hosted ? courseworkLimitMb : Infinity));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load assignments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setScope({ courseId: params.get("courseId") ?? "", lectureId: params.get("lectureId") ?? "" });
    const assignmentId = params.get("assignmentId");
    if (assignmentId) setSelected(assignmentId);
  }, []);

  const visibleAssignments = assignments.filter(
    (item) =>
      (!scope.courseId || item.courseId === scope.courseId) &&
      (!scope.lectureId || item.lectureId === scope.lectureId)
  );
  const currentAssignment = visibleAssignments.find((item) => item.id === selected);
  const submittedFor = (assignmentId: string) =>
    submissions.find((submission) => submission.assignmentId === assignmentId);

  const handleFile = async (deliverable: Deliverable, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const others = Object.values(files).filter(item => item.fieldKey !== deliverable.fieldKey);
    if (exceedsCourseworkLimit([...others, { sizeBytes: file.size }])) {
      setMessage("Attach at most 3 MB in total. Your other files are still selected.");
      event.target.value = "";
      return;
    }
    const extension = file.name.includes(".") ? `.${file.name.split(".").pop()!.toLowerCase()}` : "";
    if (!deliverable.allowedExtensions.map((item) => item.toLowerCase()).includes(extension)) {
      setMessage(`${file.name}: choose ${deliverable.allowedExtensions.join(", ")}.`);
      event.target.value = "";
      return;
    }
    if (
      file.size > deliverable.maxFileSizeMb * 1024 * 1024 ||
      file.size > maxUploadMb * 1024 * 1024
    ) {
      setMessage(
        `${file.name} exceeds the ${Math.min(deliverable.maxFileSizeMb, maxUploadMb)} MB upload policy.`
      );
      event.target.value = "";
      return;
    }
    try {
      const contentDataUrl = await readFile(file);
      setFiles((current) => ({
        ...current,
        [deliverable.fieldKey]: {
          fieldKey: deliverable.fieldKey,
          fileName: file.name,
          sizeBytes: file.size,
          contentDataUrl,
        },
      }));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read this file.");
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentAssignment) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          assignmentId: currentAssignment.id,
          notes,
          files: Object.values(files),
        }),
      });
      if (response.status === 413) throw new Error("This submission is too large. Select smaller files.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Submission failed.");
      setMessage(
        "Your files were submitted and saved. You can review this version in your submission history."
      );
      setFiles({});
      setNotes("");
      setSelected("");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!currentAssignment) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_draft",
          assignmentId: currentAssignment.id,
          notes,
          files: Object.values(files),
        }),
      });
      if (response.status === 413) throw new Error("This submission is too large. Select smaller files.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Draft could not be saved.");
      setMessage("Submission draft saved. You can return and finish it later.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Draft could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const statusTone = (status?: string) =>
    status === "GRADED"
      ? "success"
      : status === "REVISION_REQUESTED"
      ? "warning"
      : status === "SUBMITTED"
      ? "info"
      : "neutral";

  return (
    <AppShell
      roleLabel="Student Workspace · Assignments"
      roleCode="STUDENT"
      userName={sessionUser.fullName}
      userEmail={sessionUser.email}
      isDemoMode={sessionUser.isDemoMode}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Student", href: "/dashboard/student" }, { label: "Assignments" }]}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader
          eyebrow="Coursework & Deliverables"
          title="My Assignments"
          description="Review assignment instructions, upload each required file deliverable, and track rubric feedback and resubmissions."
        />

        {message && <AlertBanner tone="info">{message}</AlertBanner>}

        {loading ? (
          <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
            <SkeletonBlock className="h-80 w-full" />
            <SkeletonBlock className="h-80 w-full" />
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
            <Card className="p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Assigned work</h2>
                <StatusBadge tone="neutral">{visibleAssignments.length}</StatusBadge>
              </div>
              {(scope.courseId || scope.lectureId) && (
                <button
                  type="button"
                  onClick={() => {
                    setScope({ courseId: "", lectureId: "" });
                    window.history.replaceState(null, "", window.location.pathname);
                  }}
                  className="mt-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                >
                  Clear lecture filter
                </button>
              )}

              <div className="mt-3 space-y-2.5">
                {visibleAssignments.map((assignment) => {
                  const submission = submittedFor(assignment.id);
                  return (
                    <button
                      key={assignment.id}
                      type="button"
                      onClick={() => {
                        setSelected(assignment.id);
                        const draft = submission?.versions.at(-1)?.isDraft ? submission.versions.at(-1) : undefined;
                        setNotes(draft?.notes ?? "");
                        setFiles(
                          Object.fromEntries(
                            (draft?.files ?? [])
                              .filter((file): file is typeof file & { contentDataUrl: string } =>
                                Boolean(file.contentDataUrl)
                              )
                              .map((file) => [file.fieldKey, file])
                          )
                        );
                      }}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        selected === assignment.id
                          ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                          : "border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/40"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <b className="text-sm text-[var(--text-primary)]">{assignment.title}</b>
                        <StatusBadge tone={statusTone(submission?.status)}>
                          {submission?.status ?? "PENDING"}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                        {assignment.deliverables.length} deliverables · {assignment.maxMarks} marks
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                        Due {new Date(assignment.dueAt).toLocaleString()}
                      </p>
                      {submission?.feedback && (
                        <p className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-xs">
                          Feedback: {submission.feedback}
                        </p>
                      )}
                      {submission?.score !== null && submission?.score !== undefined && (
                        <p className="mt-1.5 text-xs font-bold text-[var(--success)] tabular-nums">
                          Grade: {submission.score}/{submission.maxMarks}
                        </p>
                      )}
                    </button>
                  );
                })}
                {!visibleAssignments.length && (
                  <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                    {assignments.length
                      ? "No assignments are attached to this lecture."
                      : "No assignments are available for your active enrollments."}
                  </p>
                )}
              </div>
            </Card>

            <Card className="p-5">
              {currentAssignment ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold">{currentAssignment.title}</h2>
                      <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                        Due {new Date(currentAssignment.dueAt).toLocaleString()} · Maximum{" "}
                        {currentAssignment.maxMarks} marks{" "}
                        {currentAssignment.isMandatory ? "· Required for course progression" : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected("")}
                      className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                    >
                      Close
                    </button>
                  </div>

                  <div className="mt-4 whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                    {currentAssignment.instructionsMarkdown}
                  </div>

                  {submittedFor(currentAssignment.id)?.rubricBreakdown?.length ? (
                    <section className="mt-4 rounded-xl border border-[var(--success)]/25 bg-[var(--success-bg)] p-3.5">
                      <h3 className="text-xs font-bold text-[var(--success)]">Rubric feedback</h3>
                      {submittedFor(currentAssignment.id)?.rubricBreakdown?.map((criterion) => (
                        <div
                          key={criterion.criterion}
                          className="mt-2 flex justify-between text-xs text-[var(--text-primary)] tabular-nums"
                        >
                          <span>{criterion.criterion}</span>
                          <b>
                            {criterion.score}/{criterion.maxScore}
                          </b>
                        </div>
                      ))}
                    </section>
                  ) : null}

                  {currentAssignment.referenceFiles?.length ? (
                    <section className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
                      <h3 className="text-xs font-bold">Learning resources</h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {currentAssignment.referenceFiles
                          .filter((resource) => resource.downloadUrl || resource.contentDataUrl)
                          .map((resource) => (
                            <a
                              key={resource.name}
                              href={resource.downloadUrl ?? resource.contentDataUrl}
                              download={resource.name}
                              className="rounded-xl border border-[var(--primary)]/30 bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                            >
                              Download {resource.name} · {resource.sizeLabel}
                            </a>
                          ))}
                      </div>
                    </section>
                  ) : null}

                  <form onSubmit={submit} className="mt-4 space-y-3.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Required deliverables
                    </h3>
                    {currentAssignment.deliverables.map((deliverable) => (
                      <label
                        key={deliverable.id}
                        className="block rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--background)] p-3.5 transition hover:border-[var(--primary)]"
                      >
                        <span className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span className="flex items-center gap-2">
                            <UploadCloud className="h-4 w-4 text-[var(--primary)]" />
                            {deliverable.label}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {deliverable.isRequired ? "Required" : "Optional"} ·{" "}
                            {deliverable.allowedExtensions.join(", ")} · max{" "}
                            {Math.min(deliverable.maxFileSizeMb, maxUploadMb)} MB
                          </span>
                        </span>
                        <input
                          type="file"
                          accept={deliverable.allowedExtensions.join(",")}
                          required={deliverable.isRequired && !files[deliverable.fieldKey]}
                          onChange={(event) => void handleFile(deliverable, event)}
                          className="mt-2 block w-full text-xs"
                        />
                        {files[deliverable.fieldKey] && (
                          <span className="mt-1.5 block text-xs font-semibold text-[var(--success)] tabular-nums">
                            Ready: {files[deliverable.fieldKey].fileName} (
                            {(files[deliverable.fieldKey].sizeBytes / 1024).toFixed(0)} KB)
                          </span>
                        )}
                      </label>
                    ))}

                    <label className="acc-form-field">
                      Notes for your teacher
                      <textarea
                        rows={3}
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Optional submission notes"
                      />
                    </label>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Upload up to {maxUploadMb} MB {hosted ? "in total" : "per file"}. Your course may set a lower limit. Reattach saved files before submitting a new version.
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void saveDraft()}
                        className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold hover:bg-[var(--surface-muted)] disabled:opacity-50"
                      >
                        Save Draft
                      </button>
                      <button
                        disabled={busy}
                        className="h-11 w-full rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                      >
                        {busy ? "Saving your submission…" : "Submit assignment"}
                      </button>
                    </div>
                  </form>

                  <div className="mt-5 border-t border-[var(--border)] pt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Submission history
                    </h3>
                    {submittedFor(currentAssignment.id)?.versions.map((version, index) => (
                      <div
                        key={`${version.submittedAt}-${index}`}
                        className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs tabular-nums"
                      >
                        <b>Version {index + 1}</b>
                        <span className="ml-2 text-[var(--text-muted)]">
                          {new Date(version.submittedAt).toLocaleString()}
                        </span>
                        <p className="mt-1 text-[var(--text-secondary)]">
                          {version.files.map((file) => file.downloadUrl
                            ? <a className="mr-2 underline" key={file.fieldKey} href={file.downloadUrl}>{file.fileName}</a>
                            : file.fileName + " ")}
                        </p>
                      </div>
                    )) ?? (
                      <p className="mt-2 text-xs text-[var(--text-muted)]">No submission yet.</p>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex min-h-64 items-center justify-center text-center text-xs text-[var(--text-muted)]">
                  Select an assignment to read the requirements and submit your work.
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
