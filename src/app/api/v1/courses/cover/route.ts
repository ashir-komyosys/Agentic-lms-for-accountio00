import { NextResponse } from "next/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { isDemoModeRuntimeActive } from "@/lib/demo/store";
import { checkIntegrationReadiness } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_COVER_BYTES = 5 * 1024 * 1024;

function detectImageType(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  }
  if (context.mode === "demo_mock" && !isDemoModeRuntimeActive()) {
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  }

  const canCreate =
    context.primaryRole === "SUPER_ADMIN" ||
    authorizeAction(context, "courses.create").allowed;
  if (!canCreate) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "Image file is required." }, { status: 400 });
  }
  if (file.size > MAX_COVER_BYTES) {
    return NextResponse.json({ error: "FILE_TOO_LARGE", message: "Cover image must be 5 MB or smaller." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageType(bytes);
  if (!detected) {
    return NextResponse.json({ error: "INVALID_FILE_TYPE", message: "Only PNG, JPG, and WEBP images are supported." }, { status: 400 });
  }

  if (context.mode === "demo_mock") {
    const base64 = Buffer.from(bytes).toString("base64");
    return NextResponse.json({ url: `data:${detected.mime};base64,${base64}` });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  const admin = createSupabaseAdminClient();
  const objectPath = `covers/${crypto.randomUUID()}.${detected.ext}`;
  const { error } = await admin.storage.from("course-covers").upload(objectPath, bytes, {
    contentType: detected.mime,
    upsert: false,
  });
  if (error) {
    return NextResponse.json({ error: "UPLOAD_FAILED", message: error.message }, { status: 500 });
  }
  const { data } = admin.storage.from("course-covers").getPublicUrl(objectPath);
  return NextResponse.json({ url: data.publicUrl });
}
