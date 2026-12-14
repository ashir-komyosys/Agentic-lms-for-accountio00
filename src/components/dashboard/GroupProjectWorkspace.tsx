"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, ClipboardList, ExternalLink, Users } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { DemoGroupProject, DemoProjectContribution, DemoProjectResource, DemoProjectTask, DemoGroupProjectSubmission } from "@/lib/demo/types";
import type { AppRoleCode } from "@/types/domain";

type ProjectMember = { id: string; name: string };
type ProjectGroup = {
  id: string; projectId: string; name: string; leaderUserId: string; memberUserIds: string[]; members: ProjectMember[];
  tasks: Array<DemoProjectTask & { assigneeName: string; canUpdate: boolean }>;
  resources: DemoProjectResource[];
  contributions: Array<DemoProjectContribution & { authorName: string }>;
  submission: DemoGroupProjectSubmission | null;
  currentUserIndividualScore: number | null;
  canManage: boolean; canGrade: boolean; canContribute: boolean;
};
type Project = DemoGroupProject & { courseTitle: string; batchName: string; groups: ProjectGroup[] };
type BatchOption = { id: string; name: string; courseId: string; courseTitle: string; students: Array<ProjectMember & { organizationId: string | null }> };
type WorkspaceRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;

const initialDueDate = () => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 16);

export function GroupProjectWorkspace({ role }: { role: WorkspaceRole }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [batchId, setBatchId] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueAt, setDueAt] = useState(initialDueDate);
  const [maxMarks, setMaxMarks] = useState(100);
  const [groupSize, setGroupSize] = useState(4);
  const [individualMarks, setIndividualMarks] = useState(true);
  const [taskDrafts, setTaskDrafts] = useState<Record<string, { title: string; assignedTo: string }>>({});
  const [resourceDrafts, setResourceDrafts] = useState<Record<string, { title: string; kind: "LINK" | "NOTE"; url: string; note: string }>>({});
  const [contributionDrafts, setContributionDrafts] = useState<Record<string, { summary: string; artifactUrl: string }>>({});
  const [submissionDrafts, setSubmissionDrafts] = useState<Record<string, { summary: string; artifactUrl: string }>>({});
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { score: string; feedback: string; individual: Record<string, string> }>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/group-projects", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load group projects.");
      const nextProjects = data.projects as Project[];
      const nextBatches = data.batches as BatchOption[];
      setProjects(nextProjects);
      setBatches(nextBatches);
      setBatchId((current) => current && nextBatches.some((item) => item.id === current) ? current : nextBatches[0]?.id ?? "");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replaceAll("_", " ") : "Could not load group projects.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedBatch = useMemo(() => batches.find((item) => item.id === batchId) ?? null, [batches, batchId]);
  const canCreate = batches.length > 0;
  const roleLabel = role.replaceAll("_", " ").toLowerCase();

  async function mutate(payload: Record<string, unknown>, success: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/v1/group-projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "The change could not be saved.");
      setMessage(success);
      await load();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replaceAll("_", " ") : "The change could not be saved.");
      return false;
    } finally { setBusy(false); }
  }

  async function createProject(event: FormEvent) {
    event.preventDefault();
    if (!selectedBatch) return;
    const ok = await mutate({ action: "create", courseId: selectedBatch.courseId, batchId: selectedBatch.id, title, instructions, dueAt: new Date(dueAt).toISOString(), maxMarks, groupSize, individualMarks }, "Group project created and students allocated to teams.");
    if (ok) { setTitle(""); setInstructions(""); }
  }

  return <div className="mx-auto max-w-6xl space-y-6">
    <header>
      <p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Shared academic work</p>
      <h1 className="mt-1 text-2xl font-bold">Group Projects</h1>
      <p className="mt-1 max-w-3xl text-sm text-[var(--acc-text-secondary)]">Plan team work, divide tasks, share safe resources, record each contribution, and submit one project for feedback. Teams only see their own work. Current workspace: {roleLabel}.</p>
    </header>
    {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {canCreate && batches.length > 0 && <Card className="p-5">
      <h2 className="text-base font-bold">Create a group project</h2>
      <p className="mt-1 text-xs text-slate-500">Students in the selected active batch are split into balanced teams. The teacher can review every team in their assigned batch.</p>
      <form onSubmit={(event) => void createProject(event)} className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="text-xs font-semibold">Class<select value={batchId} onChange={(event) => setBatchId(event.target.value)} className="mt-1 w-full rounded-lg border p-2">{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.courseTitle} · {batch.name} ({batch.students.length} learners)</option>)}</select></label>
        <label className="text-xs font-semibold">Project title<input required minLength={4} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-lg border p-2" placeholder="e.g. Bilingual receipt validation" /></label>
        <label className="text-xs font-semibold md:col-span-2">Instructions<textarea required minLength={20} maxLength={10000} rows={3} value={instructions} onChange={(event) => setInstructions(event.target.value)} className="mt-1 w-full rounded-lg border p-2" placeholder="Explain the project goals, deliverables, and data handling rules." /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold">Due date<input required type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="text-xs font-semibold">Maximum group marks<input required type="number" min={1} max={10000} value={maxMarks} onChange={(event) => setMaxMarks(Number(event.target.value))} className="mt-1 w-full rounded-lg border p-2" /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold">Team size<select value={groupSize} onChange={(event) => setGroupSize(Number(event.target.value))} className="mt-1 w-full rounded-lg border p-2">{[2, 3, 4, 5, 6, 7, 8].map((size) => <option key={size} value={size}>{size} members</option>)}</select></label>
          <label className="flex items-center gap-2 self-end rounded-lg border p-3 text-xs font-semibold"><input type="checkbox" checked={individualMarks} onChange={(event) => setIndividualMarks(event.target.checked)} />Allow individual marks</label>
        </div>
        <button disabled={busy || !batchId} className="rounded-xl bg-[#EA5003] px-4 py-3 text-sm font-bold text-white disabled:opacity-50 md:col-span-2">{busy ? "Creating teams…" : "Create project and allocate teams"}</button>
      </form>
    </Card>}

    {loading ? <Card className="p-6 text-sm text-slate-500">Loading group projects…</Card> : projects.length === 0 ? <Card className="p-8 text-center"><Users className="mx-auto h-8 w-8 text-[#EA5003]"/><h2 className="mt-3 font-bold">No group projects yet</h2><p className="mt-1 text-sm text-slate-500">Projects appear here when your teacher creates one for an active class.</p></Card> : <div className="space-y-5">
      {projects.map((project) => <Card key={project.id} className="overflow-hidden">
        <div className="border-b bg-gradient-to-r from-orange-50 to-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">{project.courseTitle} · {project.batchName}</p><h2 className="mt-1 text-xl font-bold">{project.title}</h2><p className="mt-2 max-w-4xl whitespace-pre-wrap text-sm text-slate-600">{project.instructions}</p></div><span className="rounded-full border bg-white px-3 py-1 text-xs font-semibold">Due {new Date(project.dueAt).toLocaleDateString()}</span></div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500"><span>{project.groups.length} teams in your authorized scope</span><span>Team size up to {project.groupSize}</span><span>{project.maxMarks} marks{project.individualMarks ? " · individual marks enabled" : ""}</span></div>
        </div>
        {project.groups.length === 0 ? <p className="p-5 text-sm text-slate-500">No teams are visible in your organization scope.</p> : <div className="grid gap-4 p-4 xl:grid-cols-2">{project.groups.map((group) => {
          const taskDraft = taskDrafts[group.id] ?? { title: "", assignedTo: group.memberUserIds[0] ?? "" };
          const resourceDraft = resourceDrafts[group.id] ?? { title: "", kind: "NOTE" as const, url: "", note: "" };
          const contributionDraft = contributionDrafts[group.id] ?? { summary: "", artifactUrl: "" };
          const submissionDraft = submissionDrafts[group.id] ?? { summary: "", artifactUrl: "" };
          const gradeDraft = gradeDrafts[group.id] ?? { score: "", feedback: "", individual: {} };
          const isMember = group.memberUserIds.length > 0;
          return <section key={group.id} data-testid={`project-group-${group.id}`} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{group.name}</h3><p className="mt-1 text-xs text-slate-500">Team lead: {group.members.find((member) => member.id === group.leaderUserId)?.name ?? "Team member"}</p></div><span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-1 text-[10px] font-semibold text-[#EA5003]"><Users className="h-3 w-3"/>{group.members.length} members</span></div>
            <div className="mt-2 flex flex-wrap gap-1">{group.members.map((member) => <span key={member.id} className="rounded-full border px-2 py-1 text-[10px]">{member.name}{member.id === group.leaderUserId ? " · lead" : ""}</span>)}</div>

            <div className="mt-4 rounded-xl bg-slate-50 p-3"><h4 className="flex items-center gap-2 text-sm font-bold"><ClipboardList className="h-4 w-4 text-[#EA5003]"/>Tasks</h4>
              <div className="mt-2 space-y-2">{group.tasks.map((task) => <div key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2 text-xs"><span><b>{task.title}</b><span className="ml-2 text-slate-500">{task.assigneeName}</span></span>{task.canUpdate ? <select aria-label={`Task status: ${task.title}`} value={task.status} onChange={(event) => void mutate({ action: "update_task", taskId: task.id, status: event.target.value }, "Task status updated.")} className="rounded-lg border px-2 py-1"><option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="DONE">Done</option></select> : <span>{task.status.replaceAll("_", " ")}</span>}</div>)}{group.tasks.length === 0 && <p className="text-xs text-slate-500">No tasks have been divided yet.</p>}</div>
              {(group.canManage || group.canContribute) && <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "add_task", projectId: project.id, groupId: group.id, title: taskDraft.title, assignedTo: taskDraft.assignedTo }, "Task added to the team plan.").then((ok) => { if (ok) setTaskDrafts((current) => ({ ...current, [group.id]: { ...taskDraft, title: "" } })); }); }} className="mt-3 grid gap-2 sm:grid-cols-[1fr_150px_auto]"><input required minLength={3} value={taskDraft.title} onChange={(event) => setTaskDrafts((current) => ({ ...current, [group.id]: { ...taskDraft, title: event.target.value } }))} className="rounded-lg border px-3 py-2 text-xs" placeholder="Add a task"/><select aria-label="Assign task to" value={taskDraft.assignedTo} onChange={(event) => setTaskDrafts((current) => ({ ...current, [group.id]: { ...taskDraft, assignedTo: event.target.value } }))} className="rounded-lg border px-2 py-2 text-xs">{group.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><button disabled={busy || !taskDraft.assignedTo} className="rounded-lg border px-3 py-2 text-xs font-semibold">Add task</button></form>}
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border p-3"><h4 className="text-sm font-bold">Shared resources</h4><div className="mt-2 space-y-2">{group.resources.map((resource) => <div key={resource.id} className="rounded-lg bg-slate-50 p-2 text-xs"><b>{resource.title}</b>{resource.url && <a className="ml-2 inline-flex items-center gap-1 text-[#EA5003]" href={resource.url} target="_blank" rel="noreferrer">Open <ExternalLink className="h-3 w-3"/></a>}{resource.note && <p className="mt-1 whitespace-pre-wrap text-slate-600">{resource.note}</p>}</div>)}{group.resources.length === 0 && <p className="text-xs text-slate-500">No shared resources yet.</p>}</div>
                {(group.canManage || group.canContribute) && <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "add_resource", projectId: project.id, groupId: group.id, title: resourceDraft.title, kind: resourceDraft.kind, url: resourceDraft.kind === "LINK" ? resourceDraft.url : null, note: resourceDraft.kind === "NOTE" ? resourceDraft.note : null }, "Shared resource added.").then((ok) => { if (ok) setResourceDrafts((current) => ({ ...current, [group.id]: { ...resourceDraft, title: "", url: "", note: "" } })); }); }} className="mt-3 space-y-2"><input required minLength={2} value={resourceDraft.title} onChange={(event) => setResourceDrafts((current) => ({ ...current, [group.id]: { ...resourceDraft, title: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" placeholder="Resource title"/><select value={resourceDraft.kind} onChange={(event) => setResourceDrafts((current) => ({ ...current, [group.id]: { ...resourceDraft, kind: event.target.value as "LINK" | "NOTE" } }))} className="w-full rounded-lg border px-3 py-2 text-xs"><option value="NOTE">Private note</option><option value="LINK">HTTPS resource link</option></select>{resourceDraft.kind === "NOTE" ? <textarea required value={resourceDraft.note} onChange={(event) => setResourceDrafts((current) => ({ ...current, [group.id]: { ...resourceDraft, note: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" rows={2} placeholder="Write a note for your team"/> : <input required type="url" value={resourceDraft.url} onChange={(event) => setResourceDrafts((current) => ({ ...current, [group.id]: { ...resourceDraft, url: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" placeholder="https://…"/>}<button disabled={busy} className="rounded-lg border px-3 py-2 text-xs font-semibold">Share with team</button></form>}
              </div>
              <div className="rounded-xl border p-3"><h4 className="text-sm font-bold">Individual contributions</h4><div className="mt-2 space-y-2">{group.contributions.map((contribution) => <div key={contribution.id} className="rounded-lg bg-slate-50 p-2 text-xs"><b>{contribution.authorName}</b><p className="mt-1 whitespace-pre-wrap text-slate-600">{contribution.summary}</p>{contribution.artifactUrl && <a className="mt-1 inline-flex items-center gap-1 text-[#EA5003]" href={contribution.artifactUrl} target="_blank" rel="noreferrer">Open artifact <ExternalLink className="h-3 w-3"/></a>}</div>)}{group.contributions.length === 0 && <p className="text-xs text-slate-500">Each member can record their work here.</p>}</div>
                {group.canContribute && <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "contribute", projectId: project.id, summary: contributionDraft.summary, artifactUrl: contributionDraft.artifactUrl || null }, "Contribution added to the project record.").then((ok) => { if (ok) setContributionDrafts((current) => ({ ...current, [group.id]: { summary: "", artifactUrl: "" } })); }); }} className="mt-3 space-y-2"><textarea required minLength={10} maxLength={2000} rows={2} value={contributionDraft.summary} onChange={(event) => setContributionDrafts((current) => ({ ...current, [group.id]: { ...contributionDraft, summary: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" placeholder="What did you contribute?"/><input type="url" value={contributionDraft.artifactUrl} onChange={(event) => setContributionDrafts((current) => ({ ...current, [group.id]: { ...contributionDraft, artifactUrl: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" placeholder="Optional HTTPS artifact link"/><button disabled={busy} className="rounded-lg border px-3 py-2 text-xs font-semibold">Log contribution</button></form>}
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-orange-100 bg-orange-50/40 p-3"><h4 className="text-sm font-bold">Group submission</h4>{group.submission ? <div className="mt-2 text-xs"><p className="font-semibold">{group.submission.status.replaceAll("_", " ")} · submitted {new Date(group.submission.submittedAt).toLocaleString()}</p><p className="mt-1 whitespace-pre-wrap text-slate-600">{group.submission.summary}</p>{group.submission.artifactUrl && <a className="mt-1 inline-flex items-center gap-1 text-[#EA5003]" href={group.submission.artifactUrl} target="_blank" rel="noreferrer">Open submission <ExternalLink className="h-3 w-3"/></a>}{group.submission.score !== null && <p className="mt-2 font-bold">Score: {group.submission.score}/{project.maxMarks}{group.currentUserIndividualScore !== null ? ` · your individual score: ${group.currentUserIndividualScore}` : ""}</p>}{group.submission.feedback && <p className="mt-2 rounded-lg bg-white p-2">Feedback: {group.submission.feedback}</p>}{group.canContribute && group.submission.status === "REVISION_REQUESTED" && <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "submit", projectId: project.id, summary: submissionDraft.summary, artifactUrl: submissionDraft.artifactUrl || null }, "Revised group submission sent for review."); }} className="mt-3 space-y-2"><textarea required minLength={20} value={submissionDraft.summary} onChange={(event) => setSubmissionDrafts((current) => ({ ...current, [group.id]: { ...submissionDraft, summary: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" rows={3} placeholder="Describe the revised group work"/><input type="url" value={submissionDraft.artifactUrl} onChange={(event) => setSubmissionDrafts((current) => ({ ...current, [group.id]: { ...submissionDraft, artifactUrl: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" placeholder="Optional HTTPS submission link"/><button disabled={busy} className="rounded-lg bg-[#EA5003] px-3 py-2 text-xs font-bold text-white">Resubmit project</button></form>}</div> : group.canContribute ? <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "submit", projectId: project.id, summary: submissionDraft.summary, artifactUrl: submissionDraft.artifactUrl || null }, "Group submission sent to the teaching team."); }} className="mt-2 space-y-2"><p className="text-xs text-slate-500">One member submits the final team summary for everyone.</p><textarea required minLength={20} maxLength={10000} value={submissionDraft.summary} onChange={(event) => setSubmissionDrafts((current) => ({ ...current, [group.id]: { ...submissionDraft, summary: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" rows={3} placeholder="Summarize the completed work, methods, and results."/><input type="url" value={submissionDraft.artifactUrl} onChange={(event) => setSubmissionDrafts((current) => ({ ...current, [group.id]: { ...submissionDraft, artifactUrl: event.target.value } }))} className="w-full rounded-lg border px-3 py-2 text-xs" placeholder="Optional HTTPS report or repository link"/><button disabled={busy} className="rounded-lg bg-[#EA5003] px-3 py-2 text-xs font-bold text-white">Submit group project</button></form> : <p className="mt-2 text-xs text-slate-500">The team has not submitted this project.</p>}</div>
            {group.canGrade && group.submission && group.submission.status === "SUBMITTED" && <form onSubmit={(event) => { event.preventDefault(); const individualScores = Object.fromEntries(Object.entries(gradeDraft.individual).filter(([, value]) => value.trim()).map(([id, value]) => [id, Number(value)])); void mutate({ action: "grade", submissionId: group.submission!.id, score: Number(gradeDraft.score), individualScores, feedback: gradeDraft.feedback }, "Group grade published with feedback."); }} className="mt-3 grid gap-2 border-t pt-3 sm:grid-cols-2"><label className="text-xs font-semibold">Group score<input required type="number" min={0} max={project.maxMarks} value={gradeDraft.score} onChange={(event) => setGradeDrafts((current) => ({ ...current, [group.id]: { ...gradeDraft, score: event.target.value } }))} className="mt-1 w-full rounded-lg border p-2"/></label><label className="text-xs font-semibold">Feedback<input required value={gradeDraft.feedback} onChange={(event) => setGradeDrafts((current) => ({ ...current, [group.id]: { ...gradeDraft, feedback: event.target.value } }))} className="mt-1 w-full rounded-lg border p-2"/></label>{project.individualMarks && group.members.map((member) => <label key={member.id} className="text-xs">{member.name} individual mark<input required type="number" min={0} max={project.maxMarks} value={gradeDraft.individual[member.id] ?? ""} onChange={(event) => setGradeDrafts((current) => ({ ...current, [group.id]: { ...gradeDraft, individual: { ...gradeDraft.individual, [member.id]: event.target.value } } }))} className="mt-1 w-full rounded-lg border p-2"/></label>)}<div className="flex items-end gap-2"><button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Publish grade</button><button type="button" disabled={busy} onClick={() => void mutate({ action: "request_revision", submissionId: group.submission!.id, feedback: gradeDraft.feedback || "Please address the feedback and resubmit." }, "Revision requested from the group.")} className="rounded-lg border px-3 py-2 text-xs font-semibold">Request revision</button></div></form>}
            {!isMember && !group.canManage && !group.canGrade && <p className="sr-only">You have read-only access to this team summary.</p>}
          </section>;
        })}</div>}
      </Card>)}
    </div>}
    {!loading && projects.length === 0 && canCreate && batches.length === 0 && <p className="text-xs text-slate-500">No active class is assigned to your account for project setup.</p>}
    <div className="flex items-start gap-2 text-xs text-slate-500"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/><p>Group membership, assignments, and grading use the local development store. Shared resource and artifact links accept HTTP(S) only; private academic files remain in their existing access-controlled workflows.</p></div>
  </div>;
}
