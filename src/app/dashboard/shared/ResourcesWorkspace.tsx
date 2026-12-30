"use client";

import { hosted, resourceLimitMb } from "@/lib/upload-limits";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  Link as LinkIcon,
  RefreshCw,
  Search,
  StickyNote,
  Upload,
} from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { MarkdownReader } from "@/components/ui/MarkdownReader";

type Role = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type Target = {
  id: string;
  title: string;
  maxUploadMb: number;
  modules: Array<{ id: string; title: string }>;
  lectures: Array<{ id: string; title: string; weekNumber: number; status: string }>;
  assignments: Array<{ id: string; title: string; lectureId: string }>;
};
type Resource = {
  id: string;
  courseId: string;
  resourceType: "FILE" | "URL" | "NOTE";
  resourceUrl: string | null;
  noteContent: string | null;
  entityType: string;
  entityId: string;
  weekNumber: number | null;
  category: string;
  description: string;
  publicationStatus: "DRAFT" | "PUBLISHED";
  isArchived: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  versions: Array<{
    version: number;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    checksumSha256: string;
    createdAt: string;
  }>;
  downloadUrl: string | null;
  previewUrl: string | null;
};
type Payload = {
  mode?: string;
  resources: Resource[];
  targets: Target[];
  canManage: boolean;
  maxUploadMb: number;
};
const sizeLabel = (size: number) =>
  size > 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;

export function ResourcesWorkspace({ role }: { role: Role }) {
  const [payload, setPayload] = useState<Payload>({
    resources: [],
    targets: [],
    canManage: false,
    maxUploadMb: 20,
  });
  const [loading, setLoading] = useState(true);
  const [sent, setSent] = useState<number | null>(null);
  const [typeFilter, setTypeFilter] = useState<"ALL" | "FILE" | "URL" | "NOTE">("ALL");
  const [readingNote, setReadingNote] = useState<Resource | null>(null);

  function transfer(form: FormData) {
    return new Promise<Response>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/v1/resources");
      xhr.timeout = 120000;
      setSent(0);
      xhr.upload.onprogress = e => {
        if (e.lengthComputable) setSent(Math.round(100 * e.loaded / e.total));
      };
      xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status }));
      xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(new Error("Upload interrupted. Refresh to check its status before retrying."));
      xhr.onloadend = () => setSent(null);
      xhr.send(form);
    });
  }

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [courseId, setCourseId] = useState("");
  const [entityType, setEntityType] = useState("LECTURE");
  const [entityId, setEntityId] = useState("");
  const [weekNumber, setWeekNumber] = useState(1);
  const [category, setCategory] = useState("Lecture notes");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [publishNow, setPublishNow] = useState(false);
  const [sourceType, setSourceType] = useState<"FILE" | "URL" | "NOTE">("FILE");
  const [externalUrl, setExternalUrl] = useState("");
  const [noteContent, setNoteContent] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/resources", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load learning resources.");
      setPayload(data);
      setMessage("");
    } catch (error) {
      setPayload({ resources: [], targets: [], canManage: false, maxUploadMb: 0 });
      setMessage(error instanceof Error ? error.message : "Could not load learning resources.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!courseId && payload.targets[0]) setCourseId(payload.targets[0].id);
  }, [courseId, payload.targets]);

  const target = payload.targets.find((item) => item.id === courseId);
  const uploadLimitMb = Math.min(target?.maxUploadMb ?? payload.maxUploadMb, hosted ? resourceLimitMb : Infinity);
  const parentOptions = useMemo(
    () =>
      entityType === "COURSE"
        ? target
          ? [{ id: target.id, title: target.title }]
          : []
        : entityType === "MODULE"
        ? target?.modules ?? []
        : entityType === "LECTURE"
        ? target?.lectures.filter((item) => item.status !== "ARCHIVED") ?? []
        : entityType === "ASSIGNMENT"
        ? target?.assignments ?? []
        : [],
    [entityType, target]
  );

  useEffect(() => {
    if (
      entityType !== "WEEK" &&
      parentOptions.length &&
      !parentOptions.some((item) => item.id === entityId)
    ) {
      setEntityId(parentOptions[0].id);
    }
  }, [entityType, entityId, parentOptions]);

  const visible = useMemo(
    () =>
      payload.resources.filter((item) =>
        `${item.category} ${item.description} ${item.resourceUrl ?? ""} ${item.noteContent ?? ""} ${
          item.versions.at(-1)?.fileName ?? ""
        }`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [payload.resources, query]
  );

  const readyToSave = Boolean(
    courseId &&
      (entityType === "WEEK" || entityId) &&
      (sourceType === "FILE" ? file : sourceType === "URL" ? externalUrl.trim() : noteContent.trim())
  );

  async function update(
    resource: Resource,
    action: "archive" | "restore" | "publish" | "unpublish"
  ) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/resources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "archive" || action === "restore"
            ? { action, resourceId: resource.id }
            : {
                action: "set_status",
                resourceId: resource.id,
                publicationStatus: action === "publish" ? "PUBLISHED" : "DRAFT",
              }
        ),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Resource update failed.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Resource update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function editStaticResource(event: FormEvent<HTMLFormElement>, resource: Resource) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      action: resource.resourceType === "URL" ? "edit_link" : "edit_note",
      resourceId: resource.id,
      category: String(form.get("category") ?? ""),
      description: String(form.get("description") ?? ""),
      ...(resource.resourceType === "URL"
        ? { url: String(form.get("content") ?? "") }
        : { content: String(form.get("content") ?? "") }),
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/resources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Resource update failed.");
      await load();
      setMessage("Resource updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Resource update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function replaceResource(resource: Resource, replacement: File) {
    if (replacement.size > uploadLimitMb * 1024 * 1024) {
      setMessage(`This file is larger than the ${uploadLimitMb} MB limit.`);
      return;
    }
    setBusy(true);
    setMessage("");
    const form = new FormData();
    form.set("action", "replace");
    form.set("resourceId", resource.id);
    form.set("courseId", resource.courseId);
    form.set("category", resource.category);
    form.set("description", resource.description);
    form.set("file", replacement);
    try {
      const response = await transfer(form);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Resource replacement failed.");
      setMessage(`Stored ${replacement.name} as version ${data.resource.currentVersion}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Resource replacement failed.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courseId || (entityType !== "WEEK" && !entityId)) {
      setMessage("Choose a course and a resource location.");
      return;
    }
    if (
      (sourceType === "FILE" && !file) ||
      (sourceType === "URL" && !externalUrl.trim()) ||
      (sourceType === "NOTE" && !noteContent.trim())
    ) {
      setMessage("Add the file, link, or note content for this resource.");
      return;
    }
    if (sourceType === "FILE" && file && file.size > uploadLimitMb * 1024 * 1024) {
      setMessage(`This file is larger than the ${uploadLimitMb} MB limit.`);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      let response: Response;
      if (sourceType === "FILE") {
        const form = new FormData();
        form.set("action", "upload");
        form.set("courseId", courseId);
        form.set("entityType", entityType);
        form.set("entityId", entityType === "WEEK" ? courseId : entityId);
        if (entityType === "WEEK") form.set("weekNumber", String(weekNumber));
        form.set("category", category);
        form.set("description", description);
        form.set("publicationStatus", publishNow ? "PUBLISHED" : "DRAFT");
        form.set("file", file!);
        response = await transfer(form);
      } else {
        const action = sourceType === "URL" ? "create_link" : "create_note";
        response = await fetch("/api/v1/resources", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            courseId,
            entityType,
            entityId: entityType === "WEEK" ? courseId : entityId,
            ...(entityType === "WEEK" ? { weekNumber } : {}),
            category,
            description,
            publicationStatus: publishNow ? "PUBLISHED" : "DRAFT",
            ...(sourceType === "URL" ? { url: externalUrl } : { content: noteContent }),
          }),
        });
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Resource could not be saved.");
      const created =
        sourceType === "FILE"
          ? `${data.resource.versions.at(-1)?.fileName ?? file?.name} uploaded to ${data.mode === "supabase" ? "private storage" : "local demo storage"}.`
          : sourceType === "URL"
          ? "External learning link saved."
          : "Text note saved.";
      setFile(null);
      setExternalUrl("");
      setNoteContent("");
      setDescription("");
      await load();
      setMessage(created);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Resource could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={payload.mode === "demo_mock" ? "Learning Library · Private Local Storage" : "Learning Library"}
        title={role === "STUDENT" ? "Learning Resources" : "Resource Library"}
        description="Publish files, trusted external links, and text notes across courses, modules, weeks, lectures, and assignments."
        badge={payload.mode && <StatusBadge tone={payload.mode === "supabase" ? "success" : "warning"}>{payload.mode === "supabase" ? "PRIVATE STORAGE" : "DEMO STORAGE"}</StatusBadge>}
      />

      {sent !== null && <div role="status" className="flex items-center gap-3 text-xs">
        <progress aria-label="Upload progress" value={sent} max={100} />
        {sent === 100 ? "Checking the file and saving its details…" : `Uploading ${sent}%`}
      </div>}
      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {payload.canManage && (
        <Card className="p-5">
          <SectionHeader
            icon={<Upload className="h-4 w-4" />}
            title="Add a learning resource"
            description="Access follows course and lesson permissions. The LMS never runs uploaded scripts or notebooks."
          />
          <form
            onSubmit={(event) => void upload(event)}
            className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <label className="acc-form-field">
              Course
              <select
                value={courseId}
                onChange={(event) => {
                  setCourseId(event.target.value);
                  setEntityId("");
                }}
              >
                <option value="">Choose course</option>
                {payload.targets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Attach to
              <select
                value={entityType}
                onChange={(event) => {
                  setEntityType(event.target.value);
                  setEntityId("");
                }}
              >
                <option value="COURSE">Course</option>
                <option value="MODULE">Module</option>
                <option value="WEEK">Week</option>
                <option value="LECTURE">Lecture</option>
                <option value="ASSIGNMENT">Assignment</option>
              </select>
            </label>
            {entityType === "WEEK" ? (
              <label className="acc-form-field">
                Week number
                <input
                  type="number"
                  min={1}
                  max={52}
                  value={weekNumber}
                  onChange={(event) => setWeekNumber(Number(event.target.value))}
                />
              </label>
            ) : (
              <label className="acc-form-field">
                Location
                <select value={entityId} onChange={(event) => setEntityId(event.target.value)}>
                  <option value="">Choose location</option>
                  {parentOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="acc-form-field">
              Material type
              <select
                value={sourceType}
                onChange={(event) => setSourceType(event.target.value as "FILE" | "URL" | "NOTE")}
              >
                <option value="FILE">File</option>
                <option value="URL">External link</option>
                <option value="NOTE">Text note</option>
              </select>
            </label>
            <label className="acc-form-field">
              Category
              <input
                required
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              />
            </label>
            <label className="acc-form-field sm:col-span-2">
              Description
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                maxLength={2000}
              />
            </label>
            {sourceType === "FILE" && (
              <label className="acc-form-field sm:col-span-2">
                Choose file · max {uploadLimitMb} MB
                <input
                  required
                  type="file"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.wav,.csv,.xlsx,.json,.zip,.py,.ipynb,.txt,.md"
                  className="text-xs"
                />
              </label>
            )}
            {sourceType === "URL" && (
              <label className="acc-form-field sm:col-span-2">
                External URL
                <input
                  required
                  type="url"
                  value={externalUrl}
                  onChange={(event) => setExternalUrl(event.target.value)}
                  placeholder="https://example.org/learning-material"
                />
              </label>
            )}
            {sourceType === "NOTE" && (
              <label className="acc-form-field sm:col-span-4">
                Note content
                <textarea
                  required
                  value={noteContent}
                  onChange={(event) => setNoteContent(event.target.value)}
                  rows={5}
                  maxLength={20000}
                  placeholder="Write a reading guide, instructions, or short text resource…"
                />
              </label>
            )}
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(event) => setPublishNow(event.target.checked)}
                className="h-4 w-4 rounded accent-[var(--primary)]"
              />
              Publish immediately when lecture access allows
            </label>
            <div className="flex items-center justify-end sm:col-span-2 xl:col-span-3">
              <button
                disabled={busy || !readyToSave}
                className="rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {busy
                  ? "Saving…"
                  : `Save ${
                      sourceType === "FILE" ? "file" : sourceType === "URL" ? "link" : "note"
                    }`}
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold">Available resources</h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {visible.length} resources in your authorized scope
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {role === "STUDENT" && (
              <select
                aria-label="Filter by resource type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as "ALL" | "FILE" | "URL" | "NOTE")}
                className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
              >
                <option value="ALL">All types</option>
                <option value="FILE">Slides &amp; Files</option>
                <option value="URL">Links &amp; Videos</option>
                <option value="NOTE">Reading Notes</option>
              </select>
            )}
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search titles, links, and notes…"
                aria-label="Search resources"
                className="h-9 w-52 rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs"
              />
            </label>
            <button
              onClick={() => void load()}
              disabled={loading}
              aria-label="Refresh library"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {visible
            .filter((r) => role !== "STUDENT" || typeFilter === "ALL" || r.resourceType === typeFilter)
            .map((resource) => {
            const version = resource.versions.find(
              (item) => item.version === resource.currentVersion
            );
            const title =
              resource.resourceType === "FILE"
                ? version?.fileName ?? "File"
                : resource.resourceType === "URL"
                ? resource.resourceUrl
                : "Text note";

            return (
              <article
                key={resource.id}
                className={`flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 ${
                  resource.isArchived ? "opacity-60" : ""
                }`}
              >
                <div className="flex min-w-64 flex-1 items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                    {resource.resourceType === "FILE" ? (
                      <FileText className="h-4 w-4" />
                    ) : resource.resourceType === "URL" ? (
                      <LinkIcon className="h-4 w-4" />
                    ) : (
                      <StickyNote className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <b className="break-all text-sm text-[var(--text-primary)]">{title}</b>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {resource.category} · {resource.entityType.toLowerCase()}
                      {resource.weekNumber ? ` ${resource.weekNumber}` : ""}
                      {resource.resourceType === "FILE" && version
                        ? ` · ${sizeLabel(version.sizeBytes)}`
                        : ""}
                    </p>
                    {resource.description && (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {resource.description}
                      </p>
                    )}
                    {role !== "STUDENT" && resource.resourceType === "FILE" && version && (
                      <>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                          Version {resource.currentVersion} · SHA-256{" "}
                          {version.checksumSha256.slice(0, 12)}… ·{" "}
                          {new Date(resource.updatedAt).toLocaleDateString()}
                        </p>
                        <details className="mt-2 text-[11px] text-[var(--text-muted)]">
                          <summary className="cursor-pointer font-medium">
                            Version history ({resource.versions.length})
                          </summary>
                          <ul className="mt-1 space-y-1 tabular-nums">
                            {resource.versions.map((item) => (
                              <li key={item.version}>
                                v{item.version} · {item.fileName} · {sizeLabel(item.sizeBytes)} ·{" "}
                                {new Date(item.createdAt).toLocaleString()}
                              </li>
                            ))}
                          </ul>
                        </details>
                      </>
                    )}
                    {role !== "STUDENT" &&
                      resource.resourceType === "URL" &&
                      resource.resourceUrl &&
                      !resource.isArchived &&
                      resource.publicationStatus === "PUBLISHED" && (
                        <a
                          href={resource.resourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[var(--primary-accessible)] hover:underline"
                        >
                          Open external resource <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    {role !== "STUDENT" && resource.resourceType === "NOTE" && resource.noteContent && (
                      <details className="mt-2 text-xs text-[var(--text-secondary)]">
                        <summary className="cursor-pointer font-semibold text-[var(--primary-accessible)]">
                          Read note
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap rounded-xl bg-[var(--background)] p-3">
                          {resource.noteContent}
                        </p>
                      </details>
                    )}
                    {payload.canManage &&
                      !resource.isArchived &&
                      resource.resourceType !== "FILE" && (
                        <details className="mt-2 text-xs">
                          <summary className="cursor-pointer font-semibold text-[var(--primary-accessible)]">
                            Edit resource
                          </summary>
                          <form
                            onSubmit={(event) => void editStaticResource(event, resource)}
                            className="mt-2 grid gap-2 sm:grid-cols-2"
                          >
                            <label className="acc-form-field">
                              Category
                              <input
                                name="category"
                                required
                                minLength={2}
                                maxLength={60}
                                defaultValue={resource.category}
                              />
                            </label>
                            <label className="acc-form-field sm:col-span-2">
                              {resource.resourceType === "URL" ? "External URL" : "Note content"}
                              {resource.resourceType === "URL" ? (
                                <input
                                  name="content"
                                  type="url"
                                  required
                                  defaultValue={resource.resourceUrl ?? ""}
                                />
                              ) : (
                                <textarea
                                  name="content"
                                  required
                                  maxLength={20000}
                                  defaultValue={resource.noteContent ?? ""}
                                  rows={4}
                                />
                              )}
                            </label>
                            <label className="acc-form-field sm:col-span-2">
                              Description
                              <textarea
                                name="description"
                                maxLength={2000}
                                defaultValue={resource.description}
                                rows={2}
                              />
                            </label>
                            <button
                              disabled={busy}
                              className="rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                            >
                              Save changes
                            </button>
                          </form>
                        </details>
                      )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {role !== "STUDENT" && (
                    <StatusBadge
                      tone={
                        resource.isArchived
                          ? "neutral"
                          : resource.publicationStatus === "PUBLISHED"
                          ? "success"
                          : "warning"
                      }
                    >
                      {resource.isArchived ? "ARCHIVED" : resource.publicationStatus}
                    </StatusBadge>
                  )}
                  {role === "STUDENT" && resource.resourceType === "NOTE" && resource.noteContent && (
                    <button
                      type="button"
                      onClick={() => setReadingNote(resource)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                    >
                      <Eye className="h-3.5 w-3.5" /> Read
                    </button>
                  )}
                  {role === "STUDENT" && resource.resourceType === "URL" && resource.resourceUrl && (
                    <a
                      href={resource.resourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                    >
                      Open <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {!resource.isArchived &&
                    resource.publicationStatus === "PUBLISHED" &&
                    resource.resourceType === "FILE" &&
                    resource.previewUrl && (
                      <>
                        <a
                          href={resource.previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                        >
                          <Eye className="h-3.5 w-3.5" /> Preview
                        </a>
                        {resource.downloadUrl ? (
                          <a
                            href={resource.downloadUrl}
                            className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-subtle)]"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
                          </a>
                        ) : role === "STUDENT" ? (
                          <StatusBadge tone="neutral">View-only</StatusBadge>
                        ) : null}
                      </>
                    )}
                  {payload.canManage &&
                    !resource.isArchived &&
                    resource.resourceType === "FILE" && (
                      <>
                        <input
                          type="file"
                          className="hidden"
                          id={`resource-replace-${resource.id}`}
                          onChange={(event) => {
                            const replacement = event.currentTarget.files?.[0];
                            if (replacement) void replaceResource(resource, replacement);
                            event.currentTarget.value = "";
                          }}
                        />
                        <button
                          disabled={busy}
                          onClick={() =>
                            document.getElementById(`resource-replace-${resource.id}`)?.click()
                          }
                          className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                        >
                          Replace
                        </button>
                      </>
                    )}
                  {payload.canManage && !resource.isArchived && (
                    <>
                      {resource.publicationStatus === "DRAFT" ? (
                        <button
                          disabled={busy}
                          onClick={() => void update(resource, "publish")}
                          className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Publish
                        </button>
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() => void update(resource, "unpublish")}
                          className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                        >
                          Unpublish
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() => void update(resource, "archive")}
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                      >
                        Archive
                      </button>
                    </>
                  )}
                  {payload.canManage && resource.isArchived && (
                    <button
                      disabled={busy}
                      onClick={() => void update(resource, "restore")}
                      className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                    >
                      Restore
                    </button>
                  )}
                </div>
              </article>
            );
          })}

          {loading && !visible.length && (
            <p className="p-8 text-center text-xs text-[var(--text-muted)]">
              Loading resource library…
            </p>
          )}
          {!loading && !visible.length && (
            <p className="p-8 text-center text-xs text-[var(--text-muted)]">
              <FileArchive className="mx-auto mb-2 h-6 w-6" />
              {role === "STUDENT"
                ? "No published resources are available to you yet."
                : "No resources have been uploaded in this workspace."}
            </p>
          )}
        </div>
      </Card>

      <Dialog
        open={Boolean(readingNote)}
        onClose={() => setReadingNote(null)}
        title={readingNote?.description || readingNote?.category || "Reading Note"}
        description="Formatted lecture reading material."
        maxWidth="max-w-3xl"
      >
        {readingNote?.noteContent && (
          <div className="max-h-[70vh] overflow-y-auto pr-1">
            <MarkdownReader content={readingNote.noteContent} />
          </div>
        )}
      </Dialog>
    </div>
  );
}
