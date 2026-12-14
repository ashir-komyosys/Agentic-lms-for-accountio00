"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Activity, BadgeCheck, CalendarClock, CheckCircle2, Download, FlaskConical, LockKeyhole, Plus, ShieldCheck, Upload, Users } from "lucide-react";
import type { AppRoleCode } from "@/types/domain";

type ResearchRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
type Project = { id: string; slug: string; name: string; domain: string; description: string; governanceNotes: string };
type Organization = { id: string; name: string; shortCode: string };
type Reviewer = { id: string; fullName: string; organizationIds: string[] };
type Task = { id: string; projectId: string; projectName: string; organizationId: string; organizationName: string; title: string; description: string; dueAt: string | null; status: "OPEN" | "CLOSED"; reviewerNames: string[]; contributionCount: number };
type Artifact = { id: string; fileName: string; versionNumber: number; sizeBytes: number; createdAt: string };
type Review = { id: string; decision: string; technicalNotes: string; reviewerName: string; createdAt: string };
type Contribution = {
  id: string; taskId: string | null; projectName: string; taskTitle: string; contributorId: string;
  contributorName: string; organizationId: string | null; title: string; datasetVersion: string;
  annotationFormat: string; evaluationMetrics: Record<string, string | number>; reviewStatus: string;
  usageAuthorized: boolean; usageAuthorizationScope: string | null; usageAuthorizedBy: string | null;
  usageAuthorizedAt: string | null; termsAccepted: boolean; versionNumber: number; createdAt: string;
  technicalNotes: string | null; reviewerCanReview: boolean; canAuthorizeUsage: boolean;
  reviews: Review[]; artifacts: Artifact[];
  versions: Array<{ id: string; versionNumber: number; title: string; datasetVersion: string; createdAt: string; artifactIds: string[] }>;
};
type WorkspaceData = { projects: Project[]; organizations: Organization[]; reviewers: Reviewer[]; tasks: Task[]; contributions: Contribution[] };

const blankData: WorkspaceData = { projects: [], organizations: [], reviewers: [], tasks: [], contributions: [] };
const roleNames: Record<ResearchRole, string> = {
  SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student",
};
const statusTone: Record<string, string> = {
  RECOMMENDED: "bg-amber-100 text-amber-800", UNDER_TECHNICAL_REVIEW: "bg-sky-100 text-sky-800",
  CHANGES_REQUESTED: "bg-orange-100 text-orange-800", APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-rose-100 text-rose-800", ARCHIVED: "bg-slate-100 text-slate-600",
};

export function ResearchWorkspace({ role }: { role: ResearchRole }) {
  const [data, setData] = useState<WorkspaceData>(blankData);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [reviewerIds, setReviewerIds] = useState<string[]>([]);
  const [taskId, setTaskId] = useState("");
  const [metricsText, setMetricsText] = useState('{"sampleCount": 1}');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const isStudent = role === "STUDENT";
  const canManageTasks = ["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(role);
  const canCreateProjects = ["SUPER_ADMIN", "ADMIN"].includes(role);
  const hasOpenTask = useMemo(() => data.tasks.some((item) => item.id === taskId && item.status === "OPEN"), [data.tasks, taskId]);
  const selectedReviewers = useMemo(() => data.reviewers.filter((item) => item.organizationIds.includes(organizationId)), [data.reviewers, organizationId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/v1/research", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not load the research workspace.");
      setData(result as WorkspaceData);
      setOrganizationId((current) => current || result.organizations?.[0]?.id || "");
      setProjectId((current) => current || result.projects?.[0]?.id || "");
      setTaskId((current) => current || result.tasks?.find((item: Task) => item.status === "OPEN")?.id || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the research workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function sendJson(body: Record<string, unknown>) {
    const response = await fetch("/api/v1/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? result.error ?? "The research action failed.");
    return result;
  }

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true); setMessage(""); setError("");
    try { await action(); setMessage(successMessage); await refresh(); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The research action failed."); return false; }
    finally { setBusy(false); }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (await runAction(async () => sendJson({ action: "create_project", slug: form.get("slug"), name: form.get("name"), domain: form.get("domain"), description: form.get("description"), governanceNotes: form.get("governanceNotes") }), "Research project created.")) formElement.reset();
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const reviewers = Array.from(form.getAll("reviewerIds").map(String));
    const dueValue = String(form.get("dueAt") ?? "");
    if (await runAction(async () => sendJson({ action: "create_task", projectId: form.get("projectId"), organizationId: form.get("organizationId"), title: form.get("title"), description: form.get("description"), dueAt: dueValue ? new Date(dueValue).toISOString() : null, reviewerIds: reviewers }), "Research task assigned to its organization and reviewers.")) formElement.reset();
  }

  async function submitContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    let metrics: Record<string, string | number>;
    try { metrics = JSON.parse(metricsText) as Record<string, string | number>; }
    catch { setError("Evaluation metrics must be valid JSON."); return; }
    await runAction(async () => {
      const payload = new FormData();
      payload.set("action", "submit_contribution");
      payload.set("taskId", String(values.get("taskId") ?? ""));
      payload.set("title", String(values.get("title") ?? ""));
      payload.set("datasetVersion", String(values.get("datasetVersion") ?? ""));
      payload.set("annotationFormat", String(values.get("annotationFormat") ?? ""));
      payload.set("evaluationMetrics", JSON.stringify(metrics));
      payload.set("termsAccepted", termsAccepted ? "true" : "false");
      for (const file of Array.from(values.getAll("artifacts"))) if (file instanceof File && file.size) payload.append("artifacts", file);
      const response = await fetch("/api/v1/research", { method: "POST", body: payload });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Contribution submission failed.");
      form.reset(); setTermsAccepted(false);
      return result;
    }, "Contribution submitted for technical review.");
  }

  async function reviewContribution(event: FormEvent<HTMLFormElement>, contribution: Contribution) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await runAction(async () => sendJson({ action: "review_contribution", contributionId: contribution.id, decision: form.get("decision"), technicalNotes: form.get("technicalNotes") }), "Technical review recorded. Usage authorization remains a separate decision.");
  }

  async function setUsage(contribution: Contribution, authorized: boolean, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await runAction(async () => sendJson({ action: "set_usage_authorization", contributionId: contribution.id, authorized, scope: form.get("scope") ?? "", reason: form.get("reason") }), authorized ? "Research usage authorized for the stated scope." : "Research usage authorization revoked.");
  }

  return <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
    <header className="acc-dashboard-heading">
      <div><span className="acc-eyebrow"><FlaskConical className="h-4 w-4"/>Accountio Research Workspace · Simulated data</span><h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Research projects & contributions</h1><p className="mt-2 max-w-3xl text-sm text-slate-600">{roleNames[role]} workspace for project tasks, artifact submissions and technical review. Research acceptance does not affect academic grades.</p></div>
      <div className="hidden rounded-2xl border border-orange-100 bg-white/80 p-5 text-[#EA5003] sm:block"><FlaskConical className="h-10 w-10"/></div>
    </header>

    {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-3"><Metric label="Research projects" value={data.projects.length} icon={<FlaskConical/>}/><Metric label={isStudent ? "Tasks available" : "Open tasks"} value={data.tasks.filter((item) => item.status === "OPEN").length} icon={<CalendarClock/>}/><Metric label={isStudent ? "My contributions" : "Visible contributions"} value={data.contributions.length} icon={<Activity/>}/></div>

    <section className="grid gap-5 xl:grid-cols-2">
      <Panel title="Research projects" subtitle="AI Munshi and OfficeSight use separate research governance rules." icon={<FlaskConical/>}>
        <div className="space-y-3">{data.projects.map((project) => <article key={project.id} className="rounded-xl border border-[var(--acc-border)] bg-white p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{project.name}</h3><p className="mt-1 text-xs font-semibold text-[#EA5003]">{project.domain}</p></div><span className="rounded-full bg-orange-50 px-2.5 py-1 text-[10px] font-bold text-orange-800">Demo</span></div><p className="mt-2 text-sm text-slate-600">{project.description}</p><p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><b>Governance:</b> {project.governanceNotes}</p></article>)}{!data.projects.length && <Empty>Projects appear here when available to your role.</Empty>}</div>
      </Panel>
      {canCreateProjects && <Panel title="Create project" subtitle="Add an approved research stream to the shared workspace." icon={<Plus/>}>
        <form onSubmit={createProject} className="grid gap-3 sm:grid-cols-2"><Field name="name" label="Project name" placeholder="e.g. AI Munshi" required/><Field name="slug" label="Project slug" placeholder="ai-munshi" required/><Field name="domain" label="Research domain" placeholder="Document AI and multilingual NLP" required/><Field name="governanceNotes" label="Governance notes" placeholder="Data use and safety boundaries" required/><label className="text-xs font-semibold sm:col-span-2">Project description<textarea name="description" minLength={10} maxLength={3000} required className="mt-1 min-h-20 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm" placeholder="Research objective and scope"/></label><button disabled={busy} className="rounded-xl bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">Create research project</button></form>
      </Panel>}
    </section>

    {canManageTasks && <Panel title="Assign research task" subtitle="Tasks belong to an organization and have a named technical reviewer." icon={<Users/>}>
      {data.projects.length && data.organizations.length ? <form onSubmit={createTask} className="grid gap-3 md:grid-cols-2">
        <label className="text-xs font-semibold">Project<select name="projectId" value={projectId} onChange={(event) => setProjectId(event.target.value)} required className="mt-1 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm">{data.projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs font-semibold">Organization<select name="organizationId" value={organizationId} onChange={(event) => { setOrganizationId(event.target.value); setReviewerIds([]); }} required className="mt-1 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm">{data.organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <Field name="title" label="Task title" placeholder="Review bilingual receipt annotations" required/>
        <label className="text-xs font-semibold">Due date (optional)<input name="dueAt" type="datetime-local" className="mt-1 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm"/></label>
        <label className="text-xs font-semibold md:col-span-2">Task instructions<textarea name="description" minLength={10} maxLength={4000} required className="mt-1 min-h-20 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm" placeholder="Describe the research task and dataset boundaries"/></label>
        <fieldset className="rounded-xl border border-[var(--acc-border)] p-3 md:col-span-2"><legend className="px-1 text-xs font-semibold">Technical reviewer · choose at least one</legend>{selectedReviewers.length ? <div className="flex flex-wrap gap-2">{selectedReviewers.map((reviewer) => <label key={reviewer.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"><input type="checkbox" name="reviewerIds" value={reviewer.id} checked={reviewerIds.includes(reviewer.id)} onChange={(event) => setReviewerIds((current) => event.target.checked ? [...current, reviewer.id] : current.filter((id) => id !== reviewer.id))}/>{reviewer.fullName}</label>)}</div> : <p className="text-xs text-slate-500">No teacher is assigned to a batch at this organization yet.</p>}</fieldset>
        <button disabled={busy || !selectedReviewers.length || !reviewerIds.length} className="rounded-xl bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 md:col-span-2">Assign task</button>
      </form> : <Empty>There are no project or organization options in your authorized scope.</Empty>}
    </Panel>}

    {isStudent && <Panel title="Submit a research contribution" subtitle="Choose an open task in your institution. Your consent is recorded with each version." icon={<Upload/>}>
      {data.tasks.filter((item) => item.status === "OPEN").length ? <form onSubmit={submitContribution} className="grid gap-3 md:grid-cols-2">
        <label className="text-xs font-semibold md:col-span-2">Research task<select name="taskId" value={taskId} onChange={(event) => setTaskId(event.target.value)} required className="mt-1 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm">{data.tasks.filter((item) => item.status === "OPEN").map((task) => <option key={task.id} value={task.id}>{task.projectName} · {task.title}</option>)}</select></label>
        <Field name="title" label="Contribution title" placeholder="Urdu receipt field annotations" required/><Field name="datasetVersion" label="Dataset version" placeholder="v1.0.0" required/><Field name="annotationFormat" label="Annotation format" placeholder="CSV labels + UTF-8 transcript" required/>
        <label className="text-xs font-semibold">Evaluation metrics (JSON)<textarea value={metricsText} onChange={(event) => setMetricsText(event.target.value)} className="mt-1 min-h-20 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 font-mono text-xs"/></label>
        <label className="text-xs font-semibold md:col-span-2">Research artifacts (optional, up to 5 files; 5 MB each)<input name="artifacts" type="file" multiple accept=".csv,.json,.pdf,.zip,.md,.txt,.py,.ipynb,.onnx,.pt,.h5" className="mt-1 block w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm"/><span className="mt-1 block font-normal text-slate-500">Files are private in this development demo. Code and notebooks are stored as files and are never executed.</span></label>
        <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950 md:col-span-2"><input checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} type="checkbox" required className="mt-1"/><span>I confirm that I have permission to submit this work and understand its stated research review and data-use scope. This consent does not authorize commercial or model-training use.</span></label>
        <button disabled={busy || !hasOpenTask || !termsAccepted} className="rounded-xl bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 md:col-span-2">Submit for technical review</button>
      </form> : <Empty>No open research tasks are assigned to your organization right now.</Empty>}
    </Panel>}

    <Panel title={isStudent ? "My contributions" : "Contribution review queue"} subtitle="Every change is recorded. Technical approval and usage authorization are separate." icon={<ShieldCheck/>}>
      {loading ? <p className="p-6 text-sm text-slate-500">Loading research records…</p> : data.contributions.length ? <div className="space-y-4">{data.contributions.map((contribution) => <ContributionCard key={contribution.id} contribution={contribution} isStudent={isStudent} busy={busy} onReview={reviewContribution} onUsage={setUsage}/>)}</div> : <Empty>No contributions are visible in your current scope.</Empty>}
    </Panel>

    <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-[#EA5003]"/><p><b>Research use safeguards.</b> Contributions are private to the contributor, assigned reviewers and authorized institutional staff. Technical acceptance never grants model training or commercial use. OfficeSight tasks must use authorized data and aggregate observations; do not infer personal attention, emotion, intent or productivity.</p></div>
  </main>;
}

function ContributionCard({ contribution, isStudent, busy, onReview, onUsage }: {
  contribution: Contribution; isStudent: boolean; busy: boolean;
  onReview: (event: FormEvent<HTMLFormElement>, item: Contribution) => void;
  onUsage: (item: Contribution, authorized: boolean, event: FormEvent<HTMLFormElement>) => void;
}) {
  const [usageReason, setUsageReason] = useState("");
  const status = statusTone[contribution.reviewStatus] ?? statusTone.RECOMMENDED;
  return <article className="rounded-2xl border border-[var(--acc-border)] bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-[#EA5003]">{contribution.projectName} · {contribution.taskTitle}</p><h3 className="mt-1 text-base font-bold">{contribution.title}</h3><p className="mt-1 text-xs text-slate-500">{isStudent ? "Submitted by you" : `Contributor: ${contribution.contributorName}`} · Dataset {contribution.datasetVersion} · {contribution.annotationFormat}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${status}`}>{contribution.reviewStatus.replaceAll("_", " ")}</span></div>
    <div className="mt-3 flex flex-wrap gap-2">{Object.entries(contribution.evaluationMetrics).map(([key, value]) => <span key={key} className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] text-slate-700">{key}: {value}</span>)}</div>
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <div className="rounded-xl bg-slate-50 p-3"><h4 className="text-xs font-bold">Version history · {contribution.versions.length}</h4><div className="mt-2 space-y-1">{contribution.versions.slice().reverse().map((version) => <div key={version.id} className="flex items-center justify-between gap-3 text-[11px]"><span>v{version.versionNumber} · {version.title}</span><time className="text-slate-500">{new Date(version.createdAt).toLocaleDateString()}</time></div>)}</div>{contribution.artifacts.length > 0 && <div className="mt-3 border-t pt-2"><h5 className="text-[11px] font-semibold">Private artifacts</h5><div className="mt-1 space-y-1">{contribution.artifacts.map((artifact) => <a key={artifact.id} href={`/api/v1/research/artifacts/${artifact.id}`} className="flex items-center gap-2 text-xs font-medium text-[#EA5003] hover:underline"><Download className="h-3.5 w-3.5"/>{artifact.fileName}<span className="text-slate-400">v{artifact.versionNumber} · {(artifact.sizeBytes / 1024).toFixed(0)} KB</span></a>)}</div></div>}</div>
      <div className="rounded-xl bg-slate-50 p-3"><h4 className="text-xs font-bold">Technical reviews · {contribution.reviews.length}</h4>{contribution.reviews.length ? <div className="mt-2 space-y-2">{contribution.reviews.map((review) => <div key={review.id} className="border-l-2 border-orange-300 pl-2 text-[11px]"><b>{review.decision.replaceAll("_", " ")}</b><span className="ml-2 text-slate-500">{review.reviewerName} · {new Date(review.createdAt).toLocaleDateString()}</span><p className="mt-1 text-slate-600">{review.technicalNotes}</p></div>)}</div> : <p className="mt-2 text-xs text-slate-500">No technical review recorded yet.</p>}</div>
    </div>
    {!isStudent && contribution.reviewerCanReview && !["APPROVED", "REJECTED", "ARCHIVED"].includes(contribution.reviewStatus) && <form onSubmit={(event) => onReview(event, contribution)} className="mt-4 grid gap-2 sm:grid-cols-[1fr_2fr_auto]"><label className="text-[11px] font-semibold">Technical decision<select name="decision" className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-white p-2 text-xs"><option value="UNDER_TECHNICAL_REVIEW">Continue review</option><option value="CHANGES_REQUESTED">Request changes</option><option value="APPROVED">Approve contribution</option><option value="REJECTED">Reject contribution</option></select></label><label className="text-[11px] font-semibold">Review notes<textarea name="technicalNotes" minLength={5} required className="mt-1 min-h-10 w-full rounded-lg border border-[var(--acc-border)] bg-white p-2 text-xs" placeholder="Quality, reproducibility, privacy and technical feedback"/></label><button disabled={busy} className="self-end rounded-lg border border-[#EA5003] px-3 py-2 text-xs font-bold text-[#EA5003] disabled:opacity-50">Record review</button></form>}
    {!isStudent && contribution.canAuthorizeUsage && contribution.reviewStatus === "APPROVED" && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3"><div className="flex items-center gap-2 text-xs font-bold text-emerald-900"><BadgeCheck className="h-4 w-4"/>Separate usage authorization</div>{contribution.usageAuthorized ? <><p className="mt-2 text-xs text-emerald-900">Authorized scope: {contribution.usageAuthorizationScope}</p><form onSubmit={(event) => onUsage(contribution, false, event)} className="mt-2 flex flex-wrap gap-2"><input required minLength={5} value={usageReason} onChange={(event) => setUsageReason(event.target.value)} name="reason" className="min-w-56 flex-1 rounded-lg border border-emerald-200 bg-white p-2 text-xs" placeholder="Reason for revoking authorization"/><button disabled={busy} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Revoke usage authorization</button></form></> : <form onSubmit={(event) => onUsage(contribution, true, event)} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input required minLength={5} name="scope" className="rounded-lg border border-emerald-200 bg-white p-2 text-xs" placeholder="Specific allowed model or research use"/><input required minLength={5} name="reason" className="rounded-lg border border-emerald-200 bg-white p-2 text-xs" placeholder="Authorization reason"/><button disabled={busy} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Authorize scope</button></form>}</div>}
    <p className="mt-3 flex items-center gap-1 text-[10px] text-slate-500"><CheckCircle2 className="h-3 w-3"/>{contribution.termsAccepted ? "Contributor terms accepted" : "Legacy demo record; terms acceptance was not captured"} · {contribution.versionNumber} version{contribution.versionNumber === 1 ? "" : "s"}</p>
  </article>;
}

function Panel({ title, subtitle, icon, children }: { title: string; subtitle: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-[var(--acc-border)] bg-white p-4 shadow-sm sm:p-5"><header className="mb-4 flex items-start gap-3"><span className="rounded-xl bg-orange-50 p-2 text-[#EA5003]">{icon}</span><div><h2 className="text-sm font-extrabold">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div></header>{children}</section>;
}

function Metric({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return <div className="rounded-2xl border border-[var(--acc-border)] bg-white p-4 shadow-sm"><div className="flex items-center justify-between text-[#EA5003]"><span className="text-xs font-semibold text-slate-600">{label}</span>{icon}</div><p className="mt-2 text-2xl font-extrabold">{value}</p></div>;
}

function Field({ name, label, placeholder, required = false }: { name: string; label: string; placeholder: string; required?: boolean }) {
  return <label className="text-xs font-semibold">{label}<input name={name} required={required} minLength={2} className="mt-1 w-full rounded-xl border border-[var(--acc-border)] bg-white p-3 text-sm" placeholder={placeholder}/></label>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">{children}</div>;
}
