import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { canViewResearchContribution } from "@/lib/research/access";
import { downloadSupabaseResearchArtifact } from "@/lib/research/supabase";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ artifactId: string }> }) {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  const { artifactId } = await params;
  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
    }
    return downloadSupabaseResearchArtifact(context, artifactId);
  }
  if (!isDemoModeRuntimeActive()) return NextResponse.json({ error: "DEMO_ARTIFACTS_UNAVAILABLE" }, { status: 503 });
  const store = getDemoStore();
  const artifact = store.researchArtifacts.find((item) => item.id === artifactId);
  const contribution = artifact && store.researchContributions.find((item) => item.id === artifact.contributionId);
  if (!artifact || !contribution || !canViewResearchContribution(context, store, contribution)) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  try {
    const bytes = await readFile(path.join(process.cwd(), ".data", "research-artifacts", artifact.storageKey));
    const safeName = encodeURIComponent(artifact.fileName).replace(/['()]/g, escape);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": artifact.contentType,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename*=UTF-8''${safeName}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "ARTIFACT_MISSING" }, { status: 404 });
  }
}
