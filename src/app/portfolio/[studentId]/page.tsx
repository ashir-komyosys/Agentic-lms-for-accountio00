import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, ExternalLink, FileText, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { isDemoModeRuntimeActive } from "@/lib/demo/store";
import { publicPortfolio } from "@/lib/portfolio/access";

export const dynamic = "force-dynamic";

export default async function PublicPortfolioPage({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await params;
  if (!isDemoModeRuntimeActive()) notFound();
  const profile = publicPortfolio(studentId);
  if (!profile) notFound();
  return <main className="min-h-dvh bg-[var(--acc-bg)] px-4 py-10 text-[var(--acc-text-primary)]"><div className="mx-auto max-w-4xl space-y-6"><header className="flex flex-wrap items-center justify-between gap-3"><Link href="/" className="font-extrabold text-[#EA5003]">Accountio Agentic LMS</Link><span className="rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-bold text-[#B9470C]">DEVELOPMENT DEMO · SAMPLE PORTFOLIO</span></header><Card className="p-6 sm:p-8"><p className="text-xs font-bold uppercase tracking-wider text-[#EA5003]">Student portfolio</p><h1 className="mt-2 text-3xl font-extrabold">{profile.student.fullName}</h1><p className="mt-2 text-sm text-slate-600">Reviewed course projects and verified skills shared by this student.</p><div className="mt-5 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800"><ShieldCheck className="h-4 w-4 shrink-0"/>Only entries approved for public sharing appear here. Contact information and private coursework are hidden.</div></Card><section className="space-y-4">{profile.items.map((item) => <Card key={item.id} className="space-y-4 p-5 sm:p-6"><div className="flex items-start gap-3"><span className="rounded-xl bg-orange-50 p-3 text-[#EA5003]"><Award className="h-5 w-5"/></span><div><h2 className="text-lg font-extrabold">{item.title}</h2><p className="mt-1 text-xs text-slate-500">{item.courseTitle} · Reviewed {new Date(item.createdAt).toLocaleDateString()}</p></div></div><p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.summary}</p><div className="flex flex-wrap gap-2">{item.verifiedSkills.map((skill) => <span key={skill} className="rounded-full border border-orange-100 bg-orange-50/50 px-2.5 py-1 text-xs font-medium">{skill}</span>)}</div><div className="flex flex-wrap gap-3">{item.repositoryUrl && <a href={item.repositoryUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-[#B9470C]">Project repository <ExternalLink className="h-3.5 w-3.5"/></a>}{item.artifacts.map((artifact) => <a key={artifact.id} href={`/api/v1/portfolio/artifacts/${artifact.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-[#B9470C]"><FileText className="h-3.5 w-3.5"/>{artifact.fileName}</a>)}</div></Card>)}</section><footer className="text-center text-xs text-slate-500">Sample demonstration data. Accountio does not verify real-world identity, employment, or external repository contents.</footer></div></main>;
}
