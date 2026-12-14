"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, FileText, Globe2, LockKeyhole, Plus, Send, Trash2, Upload, Users } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { DemoPortfolioItem } from "@/lib/demo/types";
import type { AppRoleCode } from "@/types/domain";

type PortfolioArtifact = { id: string; fileName: string; contentType: string; sizeBytes: number; createdAt: string };
type PortfolioItem = DemoPortfolioItem & { courseTitle: string; artifacts: PortfolioArtifact[]; studentName?: string; canReview?: boolean; canManage?: boolean };
type CourseOption = { id: string; title: string };
type Visibility = DemoPortfolioItem["visibility"];
type Draft = { id: string | null; title: string; summary: string; courseId: string; verifiedSkills: string; repositoryUrl: string; visibility: Visibility };
const emptyDraft: Draft = { id: null, title: "", summary: "", courseId: "", verifiedSkills: "", repositoryUrl: "", visibility: "PRIVATE" };
const visibilityLabels: Record<Visibility, string> = { PRIVATE: "Private", ORGANIZATION: "My organization", PUBLIC: "Public" };
const statusLabels: Record<PortfolioItem["reviewStatus"], string> = { DRAFT: "Draft", PENDING_REVIEW: "In review", APPROVED: "Approved", REJECTED: "Revision requested" };

function PortfolioCard({ item, owner, canManage, onEdit, onDelete, onReview }: { item: PortfolioItem; owner: boolean; canManage: boolean; onEdit?: () => void; onDelete?: () => void; onReview?: () => void }) {
  const [notes, setNotes] = useState(item.reviewNotes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function review(decision: "APPROVE" | "REJECT") {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/v1/portfolio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "review", portfolioId: item.id, decision, notes }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Could not save the review.");
      onReview?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the review."); }
    finally { setBusy(false); }
  }
  return <Card className="space-y-3 p-4" id={`portfolio-${item.id}`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-extrabold">{item.title}</h2><span className={`rounded-full px-2 py-1 text-[11px] font-bold ${item.reviewStatus === "APPROVED" ? "bg-emerald-50 text-emerald-700" : item.reviewStatus === "REJECTED" ? "bg-rose-50 text-rose-700" : "bg-orange-50 text-orange-800"}`}>{statusLabels[item.reviewStatus]}</span></div><p className="mt-1 text-xs text-slate-500">{item.courseTitle}{item.studentName ? ` · ${item.studentName}` : ""}</p></div><span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-1 text-[11px] text-slate-600">{item.visibility === "PUBLIC" ? <Globe2 className="h-3 w-3"/> : item.visibility === "ORGANIZATION" ? <Users className="h-3 w-3"/> : <LockKeyhole className="h-3 w-3"/>}{visibilityLabels[item.visibility]}</span></div>
    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.summary}</p>
    {!!item.verifiedSkills.length && <div className="flex flex-wrap gap-2">{item.verifiedSkills.map((skill) => <span key={skill} className="rounded-full border border-orange-100 bg-orange-50/50 px-2.5 py-1 text-xs font-medium text-slate-700">{skill}</span>)}</div>}
    {item.repositoryUrl && <a href={item.repositoryUrl} target="_blank" rel="noreferrer" className="inline-flex text-sm font-semibold text-[#C7460B] underline">Open project repository</a>}
    {!!item.artifacts.length && <ul className="flex flex-wrap gap-2">{item.artifacts.map((artifact) => <li key={artifact.id}><a href={`/api/v1/portfolio/artifacts/${artifact.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"><FileText className="h-3.5 w-3.5 text-[#EA5003]"/>{artifact.fileName}</a></li>)}</ul>}
    {item.reviewNotes && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><b>Review note:</b> {item.reviewNotes}</p>}
    {owner && canManage && ["DRAFT", "REJECTED"].includes(item.reviewStatus) && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3"><button type="button" onClick={onEdit} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">Edit draft</button><button type="button" onClick={onDelete} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700"><Trash2 className="h-3.5 w-3.5"/>Delete</button></div>}
    {!owner && item.canReview && item.reviewStatus === "PENDING_REVIEW" && <div className="space-y-2 border-t border-slate-100 pt-3"><label className="block text-xs font-semibold text-slate-700">Review note <span className="font-normal text-slate-500">(required to request changes)</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1200} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"/></label>{error && <p role="alert" className="text-xs text-rose-700">{error.replaceAll("_", " ")}</p>}<div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void review("APPROVE")} className="rounded-lg bg-[#EA5003] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Approve</button><button type="button" disabled={busy} onClick={() => void review("REJECT")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50">Request revision</button></div></div>}
  </Card>;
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
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/portfolio", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Portfolio access is unavailable for this account.");
      setCanManage(body.canManage === true);
      setItems(body.items as PortfolioItem[]);
      setCourses((body.courses ?? []) as CourseOption[]);
      setDraft((current) => current.courseId || !body.courses?.length ? current : { ...current, courseId: body.courses[0].id });
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load the portfolio."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function saveDraft(): Promise<string | null> {
    setBusy(true); setMessage(""); setError("");
    try {
      const payload = { action: draft.id ? "update" : "create", ...(draft.id ? { portfolioId: draft.id } : {}), courseId: draft.courseId, title: draft.title, summary: draft.summary, verifiedSkills: draft.verifiedSkills.split(",").map((skill) => skill.trim()).filter(Boolean), repositoryUrl: draft.repositoryUrl.trim() };
      const response = await fetch("/api/v1/portfolio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Could not save this portfolio entry.");
      const id = body.item.id as string;
      setDraft((current) => ({ ...current, id }));
      if (artifact) {
        const form = new FormData(); form.set("portfolioId", id); form.set("file", artifact);
        const upload = await fetch("/api/v1/portfolio/artifacts", { method: "POST", body: form });
        const uploaded = await upload.json();
        if (!upload.ok) throw new Error(uploaded.message ?? uploaded.error ?? "Could not upload the artifact.");
        setArtifact(null);
      }
      await load();
      setMessage("Draft saved to your portfolio.");
      return id;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this portfolio entry."); return null; }
    finally { setBusy(false); }
  }

  async function submitForReview() {
    const id = await saveDraft();
    if (!id) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/v1/portfolio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "submit", portfolioId: id, visibility: draft.visibility }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Could not submit for review.");
      setDraft(emptyDraft);
      setMessage("Submitted for review. The selected audience will see this entry after approval.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not submit for review."); }
    finally { setBusy(false); }
  }

  function edit(item: PortfolioItem) {
    setDraft({ id: item.id, title: item.title, summary: item.summary, courseId: item.courseId, verifiedSkills: item.verifiedSkills.join(", "), repositoryUrl: item.repositoryUrl, visibility: item.visibility });
    setMessage(""); setError("");
  }

  async function remove(item: PortfolioItem) {
    if (!window.confirm(`Delete “${item.title}” and its uploaded evidence?`)) return;
    const response = await fetch("/api/v1/portfolio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", portfolioId: item.id }) });
    const body = await response.json();
    if (!response.ok) { setError(body.message ?? body.error ?? "Could not delete the draft."); return; }
    if (draft.id === item.id) setDraft({ ...emptyDraft, courseId: courses[0]?.id ?? "" });
    setMessage("Draft deleted.");
    await load();
  }

  const publicItem = items.find((item) => item.visibility === "PUBLIC" && item.reviewStatus === "APPROVED");
  return <div className="mx-auto max-w-5xl space-y-5"><header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">{isOwner ? "Student profile" : "Learner work"}</p><h1 className="mt-1 text-2xl font-extrabold">{isOwner ? "My Portfolio" : "Student Portfolios"}</h1><p className="mt-1 text-sm text-slate-500">{isOwner ? "Show reviewed projects and skills with the audience you choose." : "Review submitted course work within your authorized organization and teaching scope."}</p></div>{publicItem && <Link href={`/portfolio/${publicItem.studentId}`} target="_blank" className="inline-flex items-center gap-2 rounded-lg border border-orange-200 px-3 py-2 text-sm font-semibold text-[#B9470C]"><Globe2 className="h-4 w-4"/>Open public profile</Link>}</header>
    {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}{error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error.replaceAll("_", " ")}</p>}
    {isOwner && canManage && <Card className="space-y-4 p-5"><div className="flex items-center gap-2"><Award className="h-5 w-5 text-[#EA5003]"/><h2 className="font-extrabold">{draft.id ? "Edit portfolio draft" : "Add a project"}</h2></div>{!courses.length ? <p className="text-sm text-slate-600">Portfolio entries are available after you are enrolled in a course.</p> : <><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Course<select value={draft.courseId} onChange={(event) => setDraft({ ...draft, courseId: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm">{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label><label className="text-xs font-semibold">Project title<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={140} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm" placeholder="What did you build?"/></label></div><label className="block text-xs font-semibold">Project summary<textarea value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} rows={3} maxLength={3000} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm" placeholder="Describe your contribution, outcome, and what you learned."/></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Skills, comma separated<input value={draft.verifiedSkills} onChange={(event) => setDraft({ ...draft, verifiedSkills: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm" placeholder="Python, Data analysis"/></label><label className="text-xs font-semibold">Repository URL<input type="url" value={draft.repositoryUrl} onChange={(event) => setDraft({ ...draft, repositoryUrl: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm" placeholder="https://github.com/…"/></label></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Share after approval<select value={draft.visibility} onChange={(event) => setDraft({ ...draft, visibility: event.target.value as Visibility })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm">{Object.entries(visibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="text-xs font-semibold">Evidence file (PDF or image, max 8 MB)<span className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2"><Upload className="h-4 w-4 text-[#EA5003]"/><input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => setArtifact(event.target.files?.[0] ?? null)} className="min-w-0 text-xs"/></span></label></div>{artifact && <p className="text-xs text-slate-500">Selected: {artifact.name}</p>}<div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !courses.length} onClick={() => void saveDraft()} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Save draft</button><button type="button" disabled={busy || !courses.length} onClick={() => void submitForReview()} className="inline-flex items-center gap-2 rounded-lg bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4"/>Submit for review</button>{draft.id && <button type="button" onClick={() => setDraft({ ...emptyDraft, courseId: courses[0]?.id ?? "" })} className="rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-500">Cancel edit</button>}</div><p className="text-xs text-slate-500">New entries stay private until a reviewer approves them. Public profiles never show your email.</p></>}</Card>}
    <section className="space-y-3"><div className="flex items-center gap-2"><Plus className="h-4 w-4 text-[#EA5003]"/><h2 className="font-extrabold">{isOwner ? "Portfolio entries" : "Entries in your scope"}</h2><span className="text-xs text-slate-500">{items.length}</span></div>{loading ? <Card className="p-8 text-center text-sm text-slate-500">Loading portfolios…</Card> : items.length ? items.map((item) => <PortfolioCard key={item.id} item={item} owner={isOwner} canManage={item.canManage === true} onEdit={() => edit(item)} onDelete={() => void remove(item)} onReview={() => void load()}/>) : <Card className="p-8 text-center"><p className="font-semibold">{isOwner ? "Your portfolio is ready for your first project." : "No student entries are available in your scope."}</p><p className="mt-1 text-sm text-slate-500">{isOwner ? "Add a course project and submit it for review when it is ready." : "New entries will appear here when students submit them for review."}</p></Card>}</section>
  </div>;
}
