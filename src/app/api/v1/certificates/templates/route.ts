import crypto from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { NextResponse } from "next/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { renderStampedDocumentPdf, resolveLayout, type DocumentType } from "@/lib/certificates/pdf";
import { checkIntegrationReadiness } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const BUCKET = "certificates";
const MAX_TEMPLATE_BYTES = 3.5 * 1024 * 1024;

function detectTemplateType(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length >= 5 && Buffer.from(bytes.subarray(0, 5)).toString("ascii") === "%PDF-") {
    return { ext: "pdf", mime: "application/pdf" };
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  return null;
}

async function requireTemplateManager() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  }
  if (!context) {
    return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  }
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  }
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
    return { context: null, response: NextResponse.json({ error: "FORBIDDEN", message: "Coordinators cannot manage certificate or letter templates." }, { status: 403 }) };
  }
  const orgId = context.subject.activeOrgMemberships[0] ?? null;
  const allowed =
    context.primaryRole === "SUPER_ADMIN" ||
    (context.primaryRole === "ADMIN" && authorizeAction(context, "certificates.templates.manage", { organizationId: orgId }).allowed);
  if (!allowed) {
    return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  if (context.mode !== "supabase" || !checkIntegrationReadiness().supabaseAdminConfigured) {
    return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  }
  return { context, response: null };
}

export async function GET(request: Request) {
  const { context, response } = await requireTemplateManager();
  if (!context) return response!;

  const previewId = new URL(request.url).searchParams.get("preview");
  const supabase = createSupabaseAdminClient();

  if (previewId) {
    const { data: tpl } = await supabase.from("certificate_templates").select("*").eq("id", previewId).maybeSingle();
    if (!tpl) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

    let templateBytes: Uint8Array | null = null;
    if (tpl.template_storage_path) {
      const { data: blob } = await supabase.storage.from(BUCKET).download(tpl.template_storage_path);
      if (blob) templateBytes = new Uint8Array(await blob.arrayBuffer());
    }

    const pdfBytes = await renderStampedDocumentPdf({
      documentType: (tpl.document_type ?? "CERTIFICATE") as DocumentType,
      studentName: "Ayesha Siddiqa (Sample)",
      registrationNumber: "UAF-2026-0042",
      courseTitle: "Applied AI & Machine Learning",
      organizationName: "Accountio AI Academy",
      issueDate: new Date().toISOString().slice(0, 10),
      verificationCode: tpl.document_type === "INTERNSHIP_LETTER" ? "ACC-INT-SAMPLE" : "ACC-CERT-SAMPLE",
      templateBytes,
      templateMimeType: tpl.template_mime_type,
      layoutConfig: tpl.template_config,
    });

    return new NextResponse(new Uint8Array(pdfBytes).buffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="preview-${tpl.id}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const { data: templates } = await supabase
    .from("certificate_templates")
    .select("*")
    .order("updated_at", { ascending: false });
  return NextResponse.json({ templates: templates ?? [] });
}

export async function POST(request: Request) {
  const { context, response } = await requireTemplateManager();
  if (!context) return response!;

  const form = await request.formData().catch(() => null);
  const name = String(form?.get("name") ?? "").trim();
  const documentType = String(form?.get("documentType") ?? "CERTIFICATE") as DocumentType;
  const courseIdRaw = String(form?.get("courseId") ?? "").trim();
  const isDefault = String(form?.get("isDefault") ?? "true") === "true";
  const file = form?.get("file");

  if (!name || !["CERTIFICATE", "INTERNSHIP_LETTER"].includes(documentType)) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "Provide a template name and document type." }, { status: 422 });
  }
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "Upload a PDF, PNG, or JPG template file." }, { status: 400 });
  }
  if (file.size > MAX_TEMPLATE_BYTES) {
    return NextResponse.json({ error: "FILE_TOO_LARGE", message: "Template file must be 3.5 MB or smaller." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectTemplateType(bytes);
  if (!detected) {
    return NextResponse.json({ error: "INVALID_FILE", message: "Only valid PDF, PNG, or JPG files are supported." }, { status: 422 });
  }
  if (detected.mime === "application/pdf") {
    try {
      await PDFDocument.load(bytes);
    } catch {
      return NextResponse.json(
        { error: "ENCRYPTED_OR_INVALID_PDF", message: "This PDF is encrypted or corrupted. Export an unlocked PDF or PNG." },
        { status: 422 }
      );
    }
  }

  let layoutRaw: Record<string, unknown> | null = null;
  try {
    const rawJson = form?.get("layoutConfig");
    if (typeof rawJson === "string" && rawJson.trim()) {
      layoutRaw = JSON.parse(rawJson) as Record<string, unknown>;
    }
  } catch {
    layoutRaw = null;
  }
  const layoutConfig = resolveLayout(documentType, layoutRaw);

  const supabase = createSupabaseAdminClient();
  const storagePath = `templates/${documentType.toLowerCase()}/${crypto.randomUUID()}.${detected.ext}`;
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, Buffer.from(bytes), { contentType: detected.mime, upsert: false });
  if (uploadError) {
    return NextResponse.json({ error: "UPLOAD_FAILED", message: "Could not store template in private bucket." }, { status: 503 });
  }

  if (isDefault) {
    await supabase
      .from("certificate_templates")
      .update({ is_default: false })
      .eq("document_type", documentType);
  }

  const { data: created, error } = await supabase
    .from("certificate_templates")
    .insert({
      name,
      document_type: documentType,
      course_id: courseIdRaw || null,
      template_storage_path: storagePath,
      template_mime_type: detected.mime,
      template_config: layoutConfig,
      is_default: isDefault,
      created_by: context.userId,
    })
    .select("*")
    .single();

  if (error || !created) {
    return NextResponse.json({ error: "TEMPLATE_SAVE_FAILED", message: error?.message }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    actor_user_id: context.userId,
    actor_role: context.primaryRole,
    action: "CERTIFICATE_TEMPLATE_UPLOADED",
    resource_type: "certificate_templates",
    resource_id: created.id,
    outcome: "SUCCESS",
    details: { documentType, name, mime: detected.mime },
  });

  return NextResponse.json({ template: created }, { status: 201 });
}

export async function DELETE(request: Request) {
  const { context, response } = await requireTemplateManager();
  if (!context) return response!;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });

  const supabase = createSupabaseAdminClient();
  const { data: tpl } = await supabase.from("certificate_templates").select("*").eq("id", id).maybeSingle();
  if (!tpl) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (tpl.template_storage_path) {
    await supabase.storage.from(BUCKET).remove([tpl.template_storage_path]);
  }
  await supabase.from("certificate_templates").delete().eq("id", id);
  return NextResponse.json({ deleted: true });
}
