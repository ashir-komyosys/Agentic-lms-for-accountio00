"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  FileText,
  Globe2,
  LockKeyhole,
  Plus,
  Send,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import type { DemoPortfolioItem } from "@/lib/demo/types";
import type { AppRoleCode } from "@/types/domain";

type PortfolioArtifact = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
};
type PortfolioItem = DemoPortfolioItem & {
  courseTitle: string;
  artifacts: PortfolioArtifact[];
  studentName?: string;
  canReview?: boolean;
  canManage?: boolean;
};
type CourseOption = { id: string; title: string };
type Visibility = DemoPortfolioItem["visibility"];
type Draft = {
  id: string | null;
  title: string;
  summary: string;
  courseId: string;
  verifiedSkills: string;
  repositoryUrl: string;
  visibility: Visibility;
};
const emptyDraft: Draft = {
  id: null,
  title: "",
  summary: "",
  courseId: "",
  verifiedSkills: "",
  repositoryUrl: "",
  visibility: "PRIVATE",
};
const visibilityLabels: Record<Visibility, string> = {
  PRIVATE: "Private",
  ORGANIZATION: "My organization",
  PUBLIC: "Public",
};
const statusLabels: Record<PortfolioItem["reviewStatus"], string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "In review",
  APPROVED: "Approved",
  REJECTED: "Revision requested",
};

function PortfolioCard({
  item,
  owner,
  canManage,
  onEdit,
  onDelete,
  onReview,
}: {
  item: PortfolioItem;
  owner: boolean;
  canManage: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onReview?: () => void;
}) {
  const [notes, setNotes] = useState(item.reviewNotes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function review(decision: "APPROVE" | "REJECT") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "review", portfolioId: item.id, decision, notes }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Could not save the review.");
      onReview?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3 p-5" id={`portfolio-${item.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold">{item.title}</h2>
            <StatusBadge
              tone={
                item.reviewStatus === "APPROVED"
                  ? "success"
                  : item.reviewStatus === "REJECTED"
                  ? "error"
                  : "brand"
              }
            >
              {statusLabels[item.reviewStatus]}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {item.courseTitle}
            {item.studentName ? ` · ${item.studentName}` : ""}
          </p>
        </div>
        <StatusBadge tone="neutral">
          {item.visibility === "PUBLIC" ? (
            <Globe2 className="h-3 w-3" />
          ) : item.visibility === "ORGANIZATION" ? (
            <Users className="h-3 w-3" />
          ) : (
            <LockKeyhole className="h-3 w-3" />
          )}
          {visibilityLabels[item.visibility]}
        </StatusBadge>
      </div>

      <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
        {item.summary}
      </p>

      {!!item.verifiedSkills.length && (
        <div className="flex flex-wrap gap-1.5">
          {item.verifiedSkills.map((skill) => (
            <StatusBadge key={skill} tone="brand">
              {skill}
            </StatusBadge>
          ))}
        </div>
      )}

      {item.repositoryUrl && (
        <a
          href={item.repositoryUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex text-xs font-semibold text-[var(--primary-accessible)] underline"
        >
          Open project repository
        </a>
      )}

      {!!item.artifacts.length && (
        <ul className="flex flex-wrap gap-2">
          {item.artifacts.map((artifact) => (
            <li key={artifact.id}>
              <a
                href={`/api/v1/portfolio/artifacts/${artifact.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
                {artifact.fileName}
              </a>
            </li>
          ))}
        </ul>
      )}

      {item.reviewNotes && (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs text-[var(--text-secondary)]">
          <b>Review note:</b> {item.reviewNotes}
        </p>
      )}

      {owner && canManage && ["DRAFT", "REJECTED"].includes(item.reviewStatus) && (
        <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
          >
            Edit draft
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
      )}

      {!owner && item.canReview && item.reviewStatus === "PENDING_REVIEW" && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3">
          <label className="acc-form-field">
            <span>
              Review note{" "}
              <span className="font-normal text-[var(--text-muted)]">
                (required to request changes)
              </span>
            </span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1200}
              rows={2}
            />
          </label>
          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error.replaceAll("_", " ")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void review("APPROVE")}
              className="rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void review("REJECT")}
              className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Request revision
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function PortfolioWorkspace({ role }: { role: AppRoleCode }) {
  const isOwner = role === "STUDENT";
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [artifact, setArtifact] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<PortfolioItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/portfolio", { cache: "no-store" });
      const body = await response.json();
      if (response.status === 501 || body.error === "DEMO_WORKFLOW_ONLY") {
        throw new Error("Student portfolios are currently available in development demo mode only. Live Supabase persistence for this module is pending.");
      }
      if (!response.ok) {
        throw new Error(
          body.message ?? body.error ?? "Portfolio access is unavailable for this account."
        );
      }
      setCanManage(body.canManage === true);
      setItems(body.items as PortfolioItem[]);
      setCourses((body.courses ?? []) as CourseOption[]);
      setDraft((current) =>
        current.courseId || !body.courses?.length
          ? current
          : { ...current, courseId: body.courses[0].id }
      );
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the portfolio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveDraft(skipReload = false): Promise<string | null> {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const payload = {
        action: draft.id ? "update" : "create",
        ...(draft.id ? { portfolioId: draft.id } : {}),
        courseId: draft.courseId,
        title: draft.title,
        summary: draft.summary,
        verifiedSkills: draft.verifiedSkills
          .split(",")
          .map((skill) => skill.trim())
          .filter(Boolean),
        repositoryUrl: draft.repositoryUrl.trim(),
      };
      const response = await fetch("/api/v1/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? body.error ?? "Could not save this portfolio entry.");
      }
      const id = body.item.id as string;
      setDraft((current) => ({ ...current, id }));
      if (artifact) {
        const form = new FormData();
        form.set("portfolioId", id);
        form.set("file", artifact);
        const upload = await fetch("/api/v1/portfolio/artifacts", { method: "POST", body: form });
        const uploaded = await upload.json();
        if (!upload.ok) {
          throw new Error(uploaded.message ?? uploaded.error ?? "Could not upload the artifact.");
        }
        setArtifact(null);
      }
      if (!skipReload) {
        await load();
        setMessage("Draft saved to your portfolio.");
      }
      return id;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save this portfolio entry."
      );
      return null;
    } finally {
      if (!skipReload) {
        setBusy(false);
      }
    }
  }

  async function submitForReview() {
    const id = await saveDraft(true);
    if (!id) {
      setBusy(false);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          portfolioId: id,
          visibility: draft.visibility,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Could not submit for review.");
      setDraft(emptyDraft);
      setMessage("Submitted for review. The selected audience will see this entry after approval.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit for review.");
    } finally {
      setBusy(false);
    }
  }

  function edit(item: PortfolioItem) {
    setDraft({
      id: item.id,
      title: item.title,
      summary: item.summary,
      courseId: item.courseId,
      verifiedSkills: item.verifiedSkills.join(", "),
      repositoryUrl: item.repositoryUrl,
      visibility: item.visibility,
    });
    setMessage("");
    setError("");
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", portfolioId: deleteTarget.id }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.message ?? body.error ?? "Could not delete the draft.");
        return;
      }
      if (draft.id === deleteTarget.id) {
        setDraft({ ...emptyDraft, courseId: courses[0]?.id ?? "" });
      }
      setMessage("Draft deleted.");
      setDeleteTarget(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const publicItem = items.find(
    (item) => item.visibility === "PUBLIC" && item.reviewStatus === "APPROVED"
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow={isOwner ? "Student Profile" : "Learner Work"}
        title={isOwner ? "My Portfolio" : "Student Portfolios"}
        description={
          isOwner
            ? "Show reviewed projects and skills with the audience you choose."
            : "Review submitted course work within your authorized organization and teaching scope."
        }
        actions={
          publicItem ? (
            <Link
              href={`/portfolio/${publicItem.studentId}`}
              target="_blank"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-accessible)]"
            >
              <Globe2 className="h-4 w-4" /> Open public profile
            </Link>
          ) : undefined
        }
      />

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {error && (
        <AlertBanner tone="error" role="alert">
          {error.replaceAll("_", " ")}
        </AlertBanner>
      )}

      {isOwner && canManage && (
        <Card className="space-y-4 p-5">
          <SectionHeader
            icon={<Award className="h-4 w-4" />}
            title={draft.id ? "Edit portfolio draft" : "Add a project"}
          />
          {!courses.length ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Portfolio entries are available after you are enrolled in a course.
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="acc-form-field">
                  Course
                  <select
                    value={draft.courseId}
                    onChange={(event) => setDraft({ ...draft, courseId: event.target.value })}
                  >
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="acc-form-field">
                  Project title
                  <input
                    value={draft.title}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                    maxLength={140}
                    placeholder="What did you build?"
                  />
                </label>
              </div>
              <label className="acc-form-field">
                Project summary
                <textarea
                  value={draft.summary}
                  onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
                  rows={3}
                  maxLength={3000}
                  placeholder="Describe your contribution, outcome, and what you learned."
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="acc-form-field">
                  Skills, comma separated
                  <input
                    value={draft.verifiedSkills}
                    onChange={(event) => setDraft({ ...draft, verifiedSkills: event.target.value })}
                    placeholder="Python, Data analysis"
                  />
                </label>
                <label className="acc-form-field">
                  Repository URL
                  <input
                    type="url"
                    value={draft.repositoryUrl}
                    onChange={(event) => setDraft({ ...draft, repositoryUrl: event.target.value })}
                    placeholder="https://github.com/…"
                  />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="acc-form-field">
                  Share after approval
                  <select
                    value={draft.visibility}
                    onChange={(event) =>
                      setDraft({ ...draft, visibility: event.target.value as Visibility })
                    }
                  >
                    {Object.entries(visibilityLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="acc-form-field">
                  Evidence file (PDF or image, max 8 MB)
                  <span className="flex min-h-[42px] items-center gap-2 rounded-[11px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                    <Upload className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <input
                      type="file"
                      accept="application/pdf,image/png,image/jpeg,image/webp"
                      onChange={(event) => setArtifact(event.target.files?.[0] ?? null)}
                      className="!min-h-0 !border-0 !bg-transparent !p-0 text-xs"
                    />
                  </span>
                </label>
              </div>
              {artifact && (
                <p className="text-xs text-[var(--text-muted)]">Selected: {artifact.name}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !courses.length}
                  onClick={() => void saveDraft()}
                  className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  Save draft
                </button>
                <button
                  type="button"
                  disabled={busy || !courses.length}
                  onClick={() => void submitForReview()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Submit for review
                </button>
                {draft.id && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...emptyDraft, courseId: courses[0]?.id ?? "" })
                    }
                    className="rounded-xl px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]"
                  >
                    Cancel edit
                  </button>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                New entries stay private until a reviewer approves them. Public profiles never show your email.
              </p>
            </>
          )}
        </Card>
      )}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-[var(--primary)]" />
          <h2 className="text-sm font-bold">
            {isOwner ? "Portfolio entries" : "Entries in your scope"}
          </h2>
          <StatusBadge tone="neutral">{items.length}</StatusBadge>
        </div>

        {loading ? (
          <SkeletonBlock className="h-40 w-full" />
        ) : items.length ? (
          items.map((item) => (
            <PortfolioCard
              key={item.id}
              item={item}
              owner={isOwner}
              canManage={item.canManage === true}
              onEdit={() => edit(item)}
              onDelete={() => setDeleteTarget(item)}
              onReview={() => void load()}
            />
          ))
        ) : (
          <Card className="p-8 text-center">
            <p className="text-sm font-semibold">
              {isOwner
                ? "Your portfolio is ready for your first project."
                : "No student entries are available in your scope."}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {isOwner
                ? "Add a course project and submit it for review when it is ready."
                : "New entries will appear here when students submit them for review."}
            </p>
          </Card>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        busy={busy}
        tone="danger"
        title="Delete portfolio draft?"
        description={`Delete “${deleteTarget?.title ?? ""}” and its uploaded evidence?`}
        confirmLabel="Delete draft"
      />
    </div>
  );
}
