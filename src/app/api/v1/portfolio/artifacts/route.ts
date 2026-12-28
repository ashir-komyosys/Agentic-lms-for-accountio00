import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { uploadSupabasePortfolioArtifact } from "@/lib/portfolio/supabase";

export const runtime = "nodejs";

const maxBytes = 8 * 1024 * 1024;
const fileTypes: Record<string, { mime: string; extension: string }> = {
  "application/pdf": { mime: "application/pdf", extension: "pdf" },
  "image/png": { mime: "image/png", extension: "png" },
  "image/jpeg": { mime: "image/jpeg", extension: "jpg" },
  "image/webp": { mime: "image/webp", extension: "webp" },
};
function storageDirectory() { return path.join(process.cwd(), ".data", "portfolio-artifacts"); }

export async function POST(request: Request) {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode !== "supabase" && (context.mode !== "demo_mock" || !isDemoModeRuntimeActive())) return NextResponse.json({ error: "DEMO_WORKFLOW_ONLY" }, { status: 501 });
  if (context.mode === "supabase" && !checkIntegrationReadiness().supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (context.primaryRole !== "STUDENT" || context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const portfolioId = form?.get("portfolioId");
  const file = form?.get("file");
  if (typeof portfolioId !== "string" || !file || typeof file === "string" || typeof file.arrayBuffer !== "function" || typeof file.name !== "string" || !file.size) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  if (file.size > maxBytes) return NextResponse.json({ error: "FILE_TOO_LARGE", message: "Portfolio evidence must be 8 MB or smaller." }, { status: 413 });
  const type = fileTypes[file.type];
  if (!type) return NextResponse.json({ error: "UNSUPPORTED_FILE", message: "Upload a PDF, PNG, JPEG, or WebP file." }, { status: 415 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const prefix = Buffer.from(bytes).subarray(0, 12);
  const validSignature = type.extension === "pdf" ? prefix.subarray(0, 5).toString("ascii") === "%PDF-"
    : type.extension === "png" ? prefix.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : type.extension === "jpg" ? prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff
        : prefix.subarray(0, 4).toString("ascii") === "RIFF" && prefix.subarray(8, 12).toString("ascii") === "WEBP";
  if (!validSignature) return NextResponse.json({ error: "INVALID_FILE_SIGNATURE" }, { status: 422 });
  const safeName = path.basename(file.name).replace(/[\u0000-\u001f\\/]/g, "_").trim().slice(0, 160) || `portfolio-evidence.${type.extension}`;

  if (context.mode === "supabase") {
    return uploadSupabasePortfolioArtifact(context, portfolioId, safeName, type.mime, type.extension, bytes);
  }

  const store = getDemoStore();
  const item = store.portfolios.find((entry) => entry.id === portfolioId && entry.studentId === context.userId);
  if (!item) return NextResponse.json({ error: "PORTFOLIO_NOT_FOUND" }, { status: 404 });
  if (!["DRAFT", "REJECTED"].includes(item.reviewStatus)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
  const enrollment = store.enrollments.find((entry) => entry.studentId === context.userId && entry.courseId === item.courseId && ["ACTIVE", "COMPLETED"].includes(entry.status));
  if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId: enrollment.organizationId, studentEnrolled: true }).allowed) return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
  if (store.portfolioArtifacts.filter((artifact) => artifact.portfolioId === item.id).length >= 5) return NextResponse.json({ error: "TOO_MANY_ARTIFACTS" }, { status: 413 });

  const id = crypto.randomUUID();
  const storageKey = `${crypto.randomUUID()}.${type.extension}`;
  try {
    await mkdir(storageDirectory(), { recursive: true });
    await writeFile(path.join(storageDirectory(), storageKey), bytes, { flag: "wx" });
  } catch {
    return NextResponse.json({ error: "ARTIFACT_STORAGE_FAILED" }, { status: 500 });
  }
  const artifact = { id, portfolioId: item.id, fileName: safeName, storageKey, contentType: type.mime, sizeBytes: bytes.byteLength, sha256: crypto.createHash("sha256").update(bytes).digest("hex"), uploadedBy: context.userId, createdAt: new Date().toISOString() };
  store.portfolioArtifacts.unshift(artifact);
  item.updatedAt = artifact.createdAt;
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: enrollment.organizationId, action: "PORTFOLIO_ARTIFACT_UPLOADED", resourceType: "portfolio_artifact", resourceId: artifact.id, details: { portfolioId: item.id, sizeBytes: artifact.sizeBytes, contentType: artifact.contentType } });
  return NextResponse.json({ artifact: { id: artifact.id, fileName: artifact.fileName, contentType: artifact.contentType, sizeBytes: artifact.sizeBytes, createdAt: artifact.createdAt } }, { status: 201 });
}
