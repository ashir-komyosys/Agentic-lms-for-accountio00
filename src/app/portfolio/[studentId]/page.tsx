import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, ExternalLink, FileText, ShieldCheck } from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { Card, StatusBadge } from "@/components/ui/primitives";
import { isDemoModeRuntimeActive } from "@/lib/demo/store";
import { publicPortfolio } from "@/lib/portfolio/access";

export const dynamic = "force-dynamic";

export default async function PublicPortfolioPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  if (!isDemoModeRuntimeActive()) notFound();
  const profile = publicPortfolio(studentId);
  if (!profile) notFound();

  return (
    <main className="min-h-dvh bg-[var(--background)] px-4 py-10 text-[var(--text-primary)] sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/">
            <AccountioLogo subtitle="Student Portfolio" />
          </Link>
          <StatusBadge tone="warning">DEVELOPMENT DEMO · SAMPLE PORTFOLIO</StatusBadge>
        </header>

        <Card className="p-6 sm:p-8 acc-animate-fade-up">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--primary-accessible)]">
            Verified Student Portfolio
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">
            {profile.student.fullName}
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Reviewed course projects and verified skills shared by this student.
          </p>
          <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-[var(--success)]/25 bg-[var(--success-bg)] p-3.5 text-xs text-[var(--success)]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Only entries approved for public sharing appear here. Contact information and private coursework are hidden.
            </span>
          </div>
        </Card>

        <section className="space-y-4">
          {profile.items.map((item) => (
            <Card key={item.id} className="space-y-4 p-5 sm:p-6">
              <div className="flex items-start gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                  <Award className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-bold">{item.title}</h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                    {item.courseTitle} · Reviewed {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                {item.summary}
              </p>
              <div className="flex flex-wrap gap-2">
                {item.verifiedSkills.map((skill) => (
                  <StatusBadge key={skill} tone="brand">
                    {skill}
                  </StatusBadge>
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                {item.repositoryUrl && (
                  <a
                    href={item.repositoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                  >
                    Project repository <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {item.artifacts.map((artifact) => (
                  <a
                    key={artifact.id}
                    href={`/api/v1/portfolio/artifacts/${artifact.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
                    {artifact.fileName}
                  </a>
                ))}
              </div>
            </Card>
          ))}
        </section>

        <footer className="text-center text-xs text-[var(--text-muted)]">
          Sample demonstration data. Accountio does not verify real-world identity, employment, or external repository contents.
        </footer>
      </div>
    </main>
  );
}
