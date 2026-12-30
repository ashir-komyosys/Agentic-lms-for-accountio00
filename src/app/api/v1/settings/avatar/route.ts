import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { checkIntegrationReadiness } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_EXT = new Set(["png", "jpg", "jpeg", "webp"]);

function avatarDir() {
  return path.join(process.cwd(), ".data", "avatars");
}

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

async function getReadyContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  }
  if (!context) {
    return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  }
  if (context.mode === "demo_mock" && !isDemoModeRuntimeActive()) {
    return { context: null, response: NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 }) };
  }
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  }
  return { context, response: null };
}

export async function GET() {
  const { context, response } = await getReadyContext();
  if (!context) return response!;

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const user = store.users.find((item) => item.id === context.userId) as ({ avatarStorageKey?: string | null } & (typeof store.users)[number]) | undefined;
    const key = user?.avatarStorageKey;
    if (!key) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    try {
      const bytes = await readFile(path.join(avatarDir(), path.basename(key)));
      const detected = detectImageType(bytes);
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": detected?.mime ?? "application/octet-stream",
          "Cache-Control": "private, max-age=300",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  const supabase = createSupabaseAdminClient();
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("avatar_url")
    .eq("id", context.userId)
    .maybeSingle();
  if (!profile?.avatar_url) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const { data: blob, error } = await supabase.storage.from("avatars").download(profile.avatar_url);
  if (error || !blob) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const detected = detectImageType(bytes);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": detected?.mime ?? "application/octet-stream",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request) {
  const { context, response } = await getReadyContext();
  if (!context) return response!;

  const form = await request.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "Choose a PNG, JPG, or WEBP image." }, { status: 400 });
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json({ error: "FILE_TOO_LARGE", message: "Profile photo must be 2 MB or smaller." }, { status: 413 });
  }

  const extFromName = file.name.split(".").pop()?.toLowerCase() ?? "";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageType(bytes);
  if (!detected || (extFromName && !ALLOWED_EXT.has(extFromName))) {
    return NextResponse.json({ error: "INVALID_FILE", message: "Only valid PNG, JPG, or WEBP images are allowed." }, { status: 422 });
  }

  const versionTag = Date.now();
  const avatarUrl = `/api/v1/settings/avatar?v=${versionTag}`;

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const user = store.users.find((item) => item.id === context.userId) as ({ avatarStorageKey?: string | null; avatarUrl?: string | null } & (typeof store.users)[number]) | undefined;
    if (!user) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
    const fileName = `${context.userId}.${detected.ext}`;
    await mkdir(avatarDir(), { recursive: true });
    await writeFile(path.join(avatarDir(), fileName), bytes);
    user.avatarStorageKey = fileName;
    user.avatarUrl = avatarUrl;
    appendDemoAuditLog(store, {
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      organizationId: user.organizationId,
      action: "USER_AVATAR_UPDATED",
      resourceType: "user_profiles",
      resourceId: context.userId,
      details: { ext: detected.ext },
    });
    return NextResponse.json({ avatarUrl });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  const supabase = createSupabaseAdminClient();
  const storagePath = `${context.userId}/avatar.${detected.ext}`;
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(storagePath, Buffer.from(bytes), { contentType: detected.mime, upsert: true });
  if (uploadError) {
    return NextResponse.json({ error: "UPLOAD_FAILED", message: "Could not upload profile photo." }, { status: 503 });
  }

  const { error: updateError } = await supabase
    .from("user_profiles")
    .update({ avatar_url: storagePath, updated_at: new Date().toISOString() })
    .eq("id", context.userId);
  if (updateError) {
    return NextResponse.json({ error: "UPDATE_FAILED", message: "Could not save profile photo." }, { status: 503 });
  }
  await supabase.from("audit_logs").insert({
    actor_user_id: context.userId,
    actor_role: context.primaryRole,
    action: "USER_AVATAR_UPDATED",
    resource_type: "user_profiles",
    resource_id: context.userId,
    outcome: "SUCCESS",
    details: { ext: detected.ext },
  });

  return NextResponse.json({ avatarUrl });
}

export async function DELETE() {
  const { context, response } = await getReadyContext();
  if (!context) return response!;

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const user = store.users.find((item) => item.id === context.userId) as ({ avatarStorageKey?: string | null; avatarUrl?: string | null } & (typeof store.users)[number]) | undefined;
    if (user?.avatarStorageKey) {
      await rm(path.join(avatarDir(), path.basename(user.avatarStorageKey)), { force: true });
      user.avatarStorageKey = null;
      user.avatarUrl = null;
    }
    return NextResponse.json({ avatarUrl: null });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  const supabase = createSupabaseAdminClient();
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("avatar_url")
    .eq("id", context.userId)
    .maybeSingle();
  if (profile?.avatar_url) {
    await supabase.storage.from("avatars").remove([profile.avatar_url]);
  }
  const { error: clearError } = await supabase
    .from("user_profiles")
    .update({ avatar_url: null, updated_at: new Date().toISOString() })
    .eq("id", context.userId);
  if (clearError) {
    return NextResponse.json({ error: "UPDATE_FAILED", message: "Could not remove profile photo." }, { status: 503 });
  }
  return NextResponse.json({ avatarUrl: null });
}
