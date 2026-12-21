"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Download,
  FlaskConical,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import {
  AlertBanner,
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import type { AppRoleCode } from "@/types/domain";

type ResearchRole = Extract<
  AppRoleCode,
  "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT"
>;
type Project = {
  id: string;
  slug: string;
  name: string;
  domain: string;
  description: string;
  governanceNotes: string;
};
type Organization = { id: string; name: string; shortCode: string };
type Reviewer = { id: string; fullName: string; organizationIds: string[] };
type Task = {
  id: string;
  projectId: string;
  projectName: string;
  organizationId: string;
  organizationName: string;
  title: string;
  description: string;
  dueAt: string | null;
  status: "OPEN" | "CLOSED";
  reviewerNames: string[];
  contributionCount: number;
};
type Artifact = {
  id: string;
  fileName: string;
  versionNumber: number;
  sizeBytes: number;
  createdAt: string;
};
type Review = {
  id: string;
  decision: string;
  technicalNotes: string;
  reviewerName: string;
  createdAt: string;
};
type Contribution = {
  id: string;
  taskId: string | null;
  projectName: string;
  taskTitle: string;
  contributorId: string;
  contributorName: string;
  organizationId: string | null;
  title: string;
  datasetVersion: string;
  annotationFormat: string;
  evaluationMetrics: Record<string, string | number>;
  reviewStatus: string;
  usageAuthorized: boolean;
  usageAuthorizationScope: string | null;
  usageAuthorizedBy: string | null;
  usageAuthorizedAt: string | null;
  termsAccepted: boolean;
  versionNumber: number;
  createdAt: string;
  technicalNotes: string | null;
  reviewerCanReview: boolean;
  canAuthorizeUsage: boolean;
  reviews: Review[];
  artifacts: Artifact[];
  versions: Array<{
    id: string;
    versionNumber: number;
    title: string;
    datasetVersion: string;
    createdAt: string;
    artifactIds: string[];
  }>;
};
type WorkspaceData = {
  projects: Project[];
  organizations: Organization[];
  reviewers: Reviewer[];
  tasks: Task[];
  contributions: Contribution[];
};

const blankData: WorkspaceData = {
  projects: [],
  organizations: [],
  reviewers: [],
  tasks: [],
  contributions: [],
};
const roleNames: Record<ResearchRole, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  ORGANIZATION_COORDINATOR: "Organization Coordinator",
  TEACHER: "Teacher",
  STUDENT: "Student",
};
const statusToneMap: Record<string, "warning" | "info" | "brand" | "success" | "error" | "neutral"> = {
  RECOMMENDED: "warning",
  UNDER_TECHNICAL_REVIEW: "info",
  CHANGES_REQUESTED: "brand",
  APPROVED: "success",
  REJECTED: "error",
  ARCHIVED: "neutral",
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
  const hasOpenTask = useMemo(
    () => data.tasks.some((item) => item.id === taskId && item.status === "OPEN"),
    [data.tasks, taskId]
  );
  const selectedReviewers = useMemo(
    () => data.reviewers.filter((item) => item.organizationIds.includes(organizationId)),
    [data.reviewers, organizationId]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/v1/research", { cache: "no-store" });
      const result = await response.json();
      if (response.status === 501 || result.error === "DEMO_WORKFLOW_ONLY") {
        throw new Error("Research workspace contributions are currently available in development demo mode only. Live Supabase persistence for this module is pending.");
      }
      if (!response.ok) {
        throw new Error(result.message ?? result.error ?? "Could not load the research workspace.");
      }
      setData(result as WorkspaceData);
      setOrganizationId((current) => current || result.organizations?.[0]?.id || "");
      setProjectId((current) => current || result.projects?.[0]?.id || "");
      setTaskId(
        (current) =>
          current || result.tasks?.find((item: Task) => item.status === "OPEN")?.id || ""
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the research workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function sendJson(body: Record<string, unknown>) {
    const response = await fetch("/api/v1/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? result.error ?? "The research action failed.");
    return result;
  }

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await action();
      setMessage(successMessage);
      await refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The research action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (
      await runAction(
        async () =>
          sendJson({
            action: "create_project",
            slug: form.get("slug"),
            name: form.get("name"),
            domain: form.get("domain"),
            description: form.get("description"),
            governanceNotes: form.get("governanceNotes"),
          }),
        "Research project created."
      )
    ) {
      formElement.reset();
    }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const reviewers = Array.from(form.getAll("reviewerIds").map(String));
    const dueValue = String(form.get("dueAt") ?? "");
    if (
      await runAction(
        async () =>
          sendJson({
            action: "create_task",
            projectId: form.get("projectId"),
            organizationId: form.get("organizationId"),
            title: form.get("title"),
            description: form.get("description"),
            dueAt: dueValue ? new Date(dueValue).toISOString() : null,
            reviewerIds: reviewers,
          }),
        "Research task assigned to its organization and reviewers."
      )
    ) {
      formElement.reset();
    }
  }

  async function submitContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    let metrics: Record<string, string | number>;
    try {
      metrics = JSON.parse(metricsText) as Record<string, string | number>;
    } catch {
      setError("Evaluation metrics must be valid JSON.");
      return;
    }
    await runAction(async () => {
      const payload = new FormData();
      payload.set("action", "submit_contribution");
      payload.set("taskId", String(values.get("taskId") ?? ""));
      payload.set("title", String(values.get("title") ?? ""));
      payload.set("datasetVersion", String(values.get("datasetVersion") ?? ""));
      payload.set("annotationFormat", String(values.get("annotationFormat") ?? ""));
      payload.set("evaluationMetrics", JSON.stringify(metrics));
      payload.set("termsAccepted", termsAccepted ? "true" : "false");
      for (const file of Array.from(values.getAll("artifacts"))) {
        if (file instanceof File && file.size) payload.append("artifacts", file);
      }
      const response = await fetch("/api/v1/research", { method: "POST", body: payload });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message ?? result.error ?? "Contribution submission failed.");
      }
      form.reset();
      setTermsAccepted(false);
      return result;
    }, "Contribution submitted for technical review.");
  }

  async function reviewContribution(event: FormEvent<HTMLFormElement>, contribution: Contribution) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await runAction(
      async () =>
        sendJson({
          action: "review_contribution",
          contributionId: contribution.id,
          decision: form.get("decision"),
          technicalNotes: form.get("technicalNotes"),
        }),
      "Technical review recorded. Usage authorization remains a separate decision."
    );
  }

  async function setUsage(
    contribution: Contribution,
    authorized: boolean,
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await runAction(
      async () =>
        sendJson({
          action: "set_usage_authorization",
          contributionId: contribution.id,
          authorized,
          scope: form.get("scope") ?? "",
          reason: form.get("reason"),
        }),
      authorized
        ? "Research usage authorized for the stated scope."
        : "Research usage authorization revoked."
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Accountio Research Workspace · Simulated Data"
        title="Research projects & contributions"
        description={`${roleNames[role]} workspace for AI Munshi & OfficeSight tasks, artifact versions, and technical review. Research acceptance never alters academic grades.`}
        badge={<StatusBadge tone="warning">DEMO WORKSPACE</StatusBadge>}
      />

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          label="Research projects"
          value={data.projects.length}
          icon={<FlaskConical className="h-4 w-4" />}
        />
        <KpiCard
          label={isStudent ? "Tasks available" : "Open tasks"}
          value={data.tasks.filter((item) => item.status === "OPEN").length}
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <KpiCard
          label={isStudent ? "My contributions" : "Visible contributions"}
          value={data.contributions.length}
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      <section className="grid gap-5 xl:grid-cols-2">
        <Card className="p-5">
          <SectionHeader
            icon={<FlaskConical className="h-4 w-4" />}
            title="Research projects"
            description="AI Munshi and OfficeSight use separate research governance and privacy boundaries."
          />
          <div className="mt-4 space-y-3">
            {data.projects.map((project) => (
              <article
                key={project.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-[var(--text-primary)]">{project.name}</h3>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--primary-accessible)]">
                      {project.domain}
                    </p>
                  </div>
                  <StatusBadge tone="brand">Demo</StatusBadge>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {project.description}
                </p>
                <p className="mt-3 rounded-xl border border-[var(--warning)]/25 bg-[var(--warning-bg)] p-3 text-xs text-[var(--warning)]">
                  <b>Governance:</b> {project.governanceNotes}
                </p>
              </article>
            ))}
            {!data.projects.length && (
              <Empty>Projects appear here when available to your role.</Empty>
            )}
          </div>
        </Card>

        {canCreateProjects && (
          <Card className="p-5 h-fit">
            <SectionHeader
              icon={<Plus className="h-4 w-4" />}
              title="Create project"
              description="Add an approved research stream to the shared workspace."
            />
            <form onSubmit={createProject} className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field name="name" label="Project name" placeholder="e.g. AI Munshi" required />
              <Field name="slug" label="Project slug" placeholder="ai-munshi" required />
              <Field
                name="domain"
                label="Research domain"
                placeholder="Document AI and multilingual NLP"
                required
              />
              <Field
                name="governanceNotes"
                label="Governance notes"
                placeholder="Data use and safety boundaries"
                required
              />
              <label className="acc-form-field sm:col-span-2">
                Project description
                <textarea
                  name="description"
                  minLength={10}
                  maxLength={3000}
                  required
                  rows={3}
                  placeholder="Research objective and scope"
                />
              </label>
              <button
                disabled={busy}
                className="h-11 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50 sm:col-span-2"
              >
                Create research project
              </button>
            </form>
          </Card>
        )}
      </section>

      {canManageTasks && (
        <Card className="p-5">
          <SectionHeader
            icon={<Users className="h-4 w-4" />}
            title="Assign research task"
            description="Tasks belong to an organization and require a named technical reviewer."
          />
          {data.projects.length && data.organizations.length ? (
            <form onSubmit={createTask} className="mt-4 grid gap-3 md:grid-cols-2">
              <label className="acc-form-field">
                Project
                <select
                  name="projectId"
                  value={projectId}
                  onChange={(event) => setProjectId(event.target.value)}
                  required
                >
                  {data.projects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="acc-form-field">
                Organization
                <select
                  name="organizationId"
                  value={organizationId}
                  onChange={(event) => {
                    setOrganizationId(event.target.value);
                    setReviewerIds([]);
                  }}
                  required
                >
                  {data.organizations.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                name="title"
                label="Task title"
                placeholder="Review bilingual receipt annotations"
                required
              />
              <label className="acc-form-field">
                Due date (optional)
                <input name="dueAt" type="datetime-local" />
              </label>
              <label className="acc-form-field md:col-span-2">
                Task instructions
                <textarea
                  name="description"
                  minLength={10}
                  maxLength={4000}
                  required
                  rows={3}
                  placeholder="Describe the research task and dataset boundaries"
                />
              </label>
              <fieldset className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 md:col-span-2">
                <legend className="px-1 text-xs font-semibold">
                  Technical reviewer · choose at least one
                </legend>
                {selectedReviewers.length ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedReviewers.map((reviewer) => (
                      <label
                        key={reviewer.id}
                        className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                      >
                        <input
                          type="checkbox"
                          name="reviewerIds"
                          value={reviewer.id}
                          checked={reviewerIds.includes(reviewer.id)}
                          onChange={(event) =>
                            setReviewerIds((current) =>
                              event.target.checked
                                ? [...current, reviewer.id]
                                : current.filter((id) => id !== reviewer.id)
                            )
                          }
                          className="h-4 w-4 rounded accent-[var(--primary)]"
                        />
                        {reviewer.fullName}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    No teacher is assigned to a batch at this organization yet.
                  </p>
                )}
              </fieldset>
              <button
                disabled={busy || !selectedReviewers.length || !reviewerIds.length}
                className="h-11 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50 md:col-span-2"
              >
                Assign task
              </button>
            </form>
          ) : (
            <div className="mt-4">
              <Empty>There are no project or organization options in your authorized scope.</Empty>
            </div>
          )}
        </Card>
      )}

      {isStudent && (
        <Card className="p-5">
          <SectionHeader
            icon={<Upload className="h-4 w-4" />}
            title="Submit a research contribution"
            description="Choose an open task in your institution. Your consent is recorded with each version."
          />
          {data.tasks.filter((item) => item.status === "OPEN").length ? (
            <form onSubmit={submitContribution} className="mt-4 grid gap-3 md:grid-cols-2">
              <label className="acc-form-field md:col-span-2">
                Research task
                <select
                  name="taskId"
                  value={taskId}
                  onChange={(event) => setTaskId(event.target.value)}
                  required
                >
                  {data.tasks
                    .filter((item) => item.status === "OPEN")
                    .map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.projectName} · {task.title}
                      </option>
                    ))}
                </select>
              </label>
              <Field
                name="title"
                label="Contribution title"
                placeholder="Urdu receipt field annotations"
                required
              />
              <Field
                name="datasetVersion"
                label="Dataset version"
                placeholder="v1.0.0"
                required
              />
              <Field
                name="annotationFormat"
                label="Annotation format"
                placeholder="CSV labels + UTF-8 transcript"
                required
              />
              <label className="acc-form-field">
                Evaluation metrics (JSON)
                <textarea
                  value={metricsText}
                  onChange={(event) => setMetricsText(event.target.value)}
                  rows={2}
                  className="font-mono text-xs"
                />
              </label>
              <label className="acc-form-field md:col-span-2">
                Research artifacts (optional, up to 5 files; 5 MB each)
                <input
                  name="artifacts"
                  type="file"
                  multiple
                  accept=".csv,.json,.pdf,.zip,.md,.txt,.py,.ipynb,.onnx,.pt,.h5"
                  className="text-xs"
                />
                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                  Files are private in this development demo. Code and notebooks are stored as files and never executed.
                </span>
              </label>
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-3.5 text-xs leading-5 text-[var(--warning)] md:col-span-2">
                <input
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                  type="checkbox"
                  required
                  className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                />
                <span>
                  I confirm that I have permission to submit this work and understand its stated research review and data-use scope. This consent does not authorize commercial or model-training use.
                </span>
              </label>
              <button
                disabled={busy || !hasOpenTask || !termsAccepted}
                className="h-11 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50 md:col-span-2"
              >
                Submit for technical review
              </button>
            </form>
          ) : (
            <div className="mt-4">
              <Empty>No open research tasks are assigned to your organization right now.</Empty>
            </div>
          )}
        </Card>
      )}

      <Card className="p-5">
        <SectionHeader
          icon={<ShieldCheck className="h-4 w-4" />}
          title={isStudent ? "My contributions" : "Contribution review queue"}
          description="Every change is recorded. Technical approval and usage authorization remain separate."
        />
        <div className="mt-4">
          {loading ? (
            <SkeletonBlock className="h-36 w-full" />
          ) : data.contributions.length ? (
            <div className="space-y-4">
              {data.contributions.map((contribution) => (
                <ContributionCard
                  key={contribution.id}
                  contribution={contribution}
                  isStudent={isStudent}
                  busy={busy}
                  onReview={reviewContribution}
                  onUsage={setUsage}
                />
              ))}
            </div>
          ) : (
            <Empty>No contributions are visible in your current scope.</Empty>
          )}
        </div>
      </Card>

      <AlertBanner tone="info" icon={<LockKeyhole className="h-4 w-4" />}>
        <b>Research use safeguards.</b> Contributions are private to the contributor, assigned reviewers, and authorized institutional staff. OfficeSight tasks must use authorized data and aggregate observations; never infer personal attention, emotion, intent, or productivity.
      </AlertBanner>
    </main>
  );
}

function ContributionCard({
  contribution,
  isStudent,
  busy,
  onReview,
  onUsage,
}: {
  contribution: Contribution;
  isStudent: boolean;
  busy: boolean;
  onReview: (event: FormEvent<HTMLFormElement>, item: Contribution) => void;
  onUsage: (item: Contribution, authorized: boolean, event: FormEvent<HTMLFormElement>) => void;
}) {
  const [usageReason, setUsageReason] = useState("");
  const tone = statusToneMap[contribution.reviewStatus] ?? "brand";
  return (
    <article className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary-accessible)]">
            {contribution.projectName} · {contribution.taskTitle}
          </p>
          <h3 className="mt-1 text-base font-bold text-[var(--text-primary)]">
            {contribution.title}
          </h3>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {isStudent ? "Submitted by you" : `Contributor: ${contribution.contributorName}`} · Dataset{" "}
            {contribution.datasetVersion} · {contribution.annotationFormat}
          </p>
        </div>
        <StatusBadge tone={tone}>{contribution.reviewStatus.replaceAll("_", " ")}</StatusBadge>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {Object.entries(contribution.evaluationMetrics).map(([key, value]) => (
          <StatusBadge key={key} tone="neutral">
            {key}: {value}
          </StatusBadge>
        ))}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <h4 className="text-xs font-bold tabular-nums">
            Version history · {contribution.versions.length}
          </h4>
          <div className="mt-2 space-y-1">
            {contribution.versions
              .slice()
              .reverse()
              .map((version) => (
                <div
                  key={version.id}
                  className="flex items-center justify-between gap-3 text-[11px]"
                >
                  <span>
                    v{version.versionNumber} · {version.title}
                  </span>
                  <time className="text-[var(--text-muted)] tabular-nums">
                    {new Date(version.createdAt).toLocaleDateString()}
                  </time>
                </div>
              ))}
          </div>
          {contribution.artifacts.length > 0 && (
            <div className="mt-3 border-t border-[var(--border)] pt-2">
              <h5 className="text-[11px] font-semibold">Private artifacts</h5>
              <div className="mt-1 space-y-1">
                {contribution.artifacts.map((artifact) => (
                  <a
                    key={artifact.id}
                    href={`/api/v1/research/artifacts/${artifact.id}`}
                    className="flex items-center gap-2 text-xs font-medium text-[var(--primary-accessible)] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {artifact.fileName}
                    <span className="text-[var(--text-muted)] tabular-nums">
                      v{artifact.versionNumber} · {(artifact.sizeBytes / 1024).toFixed(0)} KB
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <h4 className="text-xs font-bold tabular-nums">
            Technical reviews · {contribution.reviews.length}
          </h4>
          {contribution.reviews.length ? (
            <div className="mt-2 space-y-2">
              {contribution.reviews.map((review) => (
                <div
                  key={review.id}
                  className="border-l-2 border-[var(--primary)] pl-2.5 text-[11px]"
                >
                  <b>{review.decision.replaceAll("_", " ")}</b>
                  <span className="ml-2 text-[var(--text-muted)] tabular-nums">
                    {review.reviewerName} · {new Date(review.createdAt).toLocaleDateString()}
                  </span>
                  <p className="mt-1 text-[var(--text-secondary)]">{review.technicalNotes}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[var(--text-muted)]">No technical review recorded yet.</p>
          )}
        </div>
      </div>

      {!isStudent &&
        contribution.reviewerCanReview &&
        !["APPROVED", "REJECTED", "ARCHIVED"].includes(contribution.reviewStatus) && (
          <form
            onSubmit={(event) => onReview(event, contribution)}
            className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_2fr_auto]"
          >
            <label className="acc-form-field">
              Technical decision
              <select name="decision">
                <option value="UNDER_TECHNICAL_REVIEW">Continue review</option>
                <option value="CHANGES_REQUESTED">Request changes</option>
                <option value="APPROVED">Approve contribution</option>
                <option value="REJECTED">Reject contribution</option>
              </select>
            </label>
            <label className="acc-form-field">
              Review notes
              <textarea
                name="technicalNotes"
                minLength={5}
                required
                rows={1}
                placeholder="Quality, reproducibility, privacy and technical feedback"
              />
            </label>
            <button
              disabled={busy}
              className="h-[42px] self-end rounded-xl border border-[var(--primary)] px-3.5 text-xs font-bold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
            >
              Record review
            </button>
          </form>
        )}

      {!isStudent &&
        contribution.canAuthorizeUsage &&
        contribution.reviewStatus === "APPROVED" && (
          <div className="mt-4 rounded-xl border border-[var(--success)]/30 bg-[var(--success-bg)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--success)]">
              <BadgeCheck className="h-4 w-4" /> Separate usage authorization
            </div>
            {contribution.usageAuthorized ? (
              <>
                <p className="mt-2 text-xs text-[var(--text-primary)]">
                  Authorized scope: {contribution.usageAuthorizationScope}
                </p>
                <form
                  onSubmit={(event) => onUsage(contribution, false, event)}
                  className="mt-2 flex flex-wrap gap-2"
                >
                  <input
                    required
                    minLength={5}
                    value={usageReason}
                    onChange={(event) => setUsageReason(event.target.value)}
                    name="reason"
                    className="min-w-56 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                    placeholder="Reason for revoking authorization"
                  />
                  <button
                    disabled={busy}
                    className="rounded-xl border border-[var(--danger)]/30 bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--danger)] disabled:opacity-50"
                  >
                    Revoke usage authorization
                  </button>
                </form>
              </>
            ) : (
              <form
                onSubmit={(event) => onUsage(contribution, true, event)}
                className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
              >
                <input
                  required
                  minLength={5}
                  name="scope"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                  placeholder="Specific allowed model or research use"
                />
                <input
                  required
                  minLength={5}
                  name="reason"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                  placeholder="Authorization reason"
                />
                <button
                  disabled={busy}
                  className="rounded-xl bg-[var(--success)] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  Authorize scope
                </button>
              </form>
            )}
          </div>
        )}

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
        {contribution.termsAccepted
          ? "Contributor terms accepted"
          : "Legacy demo record; terms acceptance was not captured"}{" "}
        · {contribution.versionNumber} version{contribution.versionNumber === 1 ? "" : "s"}
      </p>
    </article>
  );
}

function Field({
  name,
  label,
  placeholder,
  required = false,
}: {
  name: string;
  label: string;
  placeholder: string;
  required?: boolean;
}) {
  return (
    <label className="acc-form-field">
      {label}
      <input name={name} required={required} minLength={2} placeholder={placeholder} />
    </label>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--background)] p-6 text-center text-xs text-[var(--text-muted)]">
      {children}
    </div>
  );
}
