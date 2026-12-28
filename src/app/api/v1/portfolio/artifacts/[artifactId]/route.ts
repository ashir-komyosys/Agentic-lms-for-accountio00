import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { canViewPortfolio, portfolioOrganizationId } from "@/lib/portfolio/access";
import { deleteSupabasePortfolioArtifact, downloadSupabasePortfolioArtifact } from "@/lib/portfolio/supabase";

export const runtime = "nodejs";
function artifactPath(storageKey: string) {
  if (!/^[a-f0-9-]{36}\.(pdf|png|jpg|webp)$/.test(storageKey)) return null;
  return path.join(process.cwd(), ".data", "portfolio-artifacts", storageKey);
}

export async function GET(_request: Request, { params }: { params: Promise<{ artifactId: string }> }) {
  const { context } = await loadServerAuthContext();
  if (context && (context.accountStatus !== "ACTIVE" || !context.emailVerified)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { artifactId } = await params;
  if (context?.mode === "supabase" || (!context && !isDemoModeRuntimeActive())) {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
    return downloadSupabasePortfolioArtifact(context, artifactId);
  }
  const store = getDemoStore();
  const artifact = store.portfolioArtifacts.find((item) => item.id === artifactId);
  const portfolio = artifact && store.portfolios.find((item) => item.id === artifact.portfolioId);
  if (!artifact || !portfolio || !canViewPortfolio(context, store, portfolio)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  try {
    const filePath = artifactPath(artifact.storageKey);
    if (!filePath) return NextResponse.json({ error: "ARTIFACT_MISSING" }, { status: 404 });
    const bytes = await readFile(filePath);
    const filename = encodeURIComponent(artifact.fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": artifact.contentType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return NextResponse.json({ error: "ARTIFACT_MISSING" }, { status: 404 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ artifactId: string }> }) {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  const { artifactId } = await params;
  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
    return deleteSupabasePortfolioArtifact(context, artifactId);
  }
  if (!isDemoModeRuntimeActive()) return NextResponse.json({ error: "DEMO_WORKFLOW_ONLY" }, { status: 501 });
  const store = getDemoStore();
  const artifact = store.portfolioArtifacts.find((item) => item.id === artifactId);
  const portfolio = artifact && store.portfolios.find((item) => item.id === artifact.portfolioId);
  if (!artifact || !portfolio || portfolio.studentId !== context.userId) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!["DRAFT", "REJECTED"].includes(portfolio.reviewStatus)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
  if (!authorizeAction(context, "portfolios.manage", { organizationId: portfolioOrganizationId(store, portfolio), studentEnrolled: true }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const filePath = artifactPath(artifact.storageKey);
  if (filePath) await unlink(filePath).catch(() => undefined);
  store.portfolioArtifacts = store.portfolioArtifacts.filter((item) => item.id !== artifact.id);
  portfolio.updatedAt = new Date().toISOString();
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: portfolioOrganizationId(store, portfolio), action: "PORTFOLIO_ARTIFACT_DELETED", resourceType: "portfolio_artifact", resourceId: artifact.id, details: { portfolioId: portfolio.id } });
  return NextResponse.json({ deleted: true });
}
