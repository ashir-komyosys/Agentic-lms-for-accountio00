import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit/logger";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const bulkDeleteSchema = z.object({
  targets: z.array(z.string().uuid()).min(1).max(25),
  confirmPhrase: z.string().trim(),
  reauthPassword: z.string().min(8).max(200),
  reason: z.string().trim().min(5).max(500),
}).strict();

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  const canBulkDelete =
    context &&
    context.accountStatus === "ACTIVE" &&
    context.emailVerified &&
    (context.primaryRole === "SUPER_ADMIN" ||
      (context.primaryRole === "ADMIN" && authorizeAction(context, "users.delete").allowed));
  if (errorCode === "NOT_CONFIGURED" || !canBulkDelete) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const parsed = bulkDeleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Select 1–25 users, enter the confirmation phrase, your current password, and a reason.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const uniqueTargets = [...new Set(parsed.data.targets)];
  const expectedPhrase = `DELETE ${uniqueTargets.length} USER${uniqueTargets.length === 1 ? "" : "S"}`;
  if (parsed.data.confirmPhrase.toUpperCase() !== expectedPhrase) {
    return NextResponse.json(
      { error: "CONFIRMATION_MISMATCH", message: `Type "${expectedPhrase}" to confirm.` },
      { status: 422 }
    );
  }

  if (uniqueTargets.includes(context.userId)) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "You cannot delete your own Super Admin account." },
      { status: 403 }
    );
  }

  if (context.mode === "demo_mock") {
    const expectedDemoPassword = process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!";
    if (parsed.data.reauthPassword !== expectedDemoPassword) {
      return NextResponse.json(
        { error: "REAUTH_REQUIRED", message: "Recent reauthentication failed. Enter your current demo password." },
        { status: 401 }
      );
    }

    const store = getDemoStore();
    const results: Array<{ userId: string; email: string; status: "deleted" | "anonymized" | "failed"; error?: string }> = [];

    for (const target of uniqueTargets) {
      const idx = store.users.findIndex((u) => u.id === target);
      if (idx === -1) {
        results.push({ userId: target, email: "", status: "failed", error: "User not found." });
        continue;
      }
      const user = store.users[idx];
      if (user.primaryRole === "SUPER_ADMIN") {
        results.push({ userId: target, email: user.email, status: "failed", error: "Protected owner account." });
        continue;
      }
      const hasHistory =
        store.enrollments.some((e) => e.studentId === target) ||
        store.submissions.some((s) => s.studentId === target || s.gradedBy === target) ||
        store.attendanceRecords.some((a) => a.studentId === target) ||
        store.researchContributions.some((r) => r.contributorId === target) ||
        store.certificates.some((c) => c.studentId === target) ||
        store.auditLogs.some((l) => l.actorUserId === target);

      appendDemoAuditLog(store, {
        actorUserId: context.userId,
        actorRole: context.primaryRole,
        organizationId: user.organizationId,
        action: "ACCOUNT_PERMANENTLY_DELETED",
        resourceType: "user_profiles",
        resourceId: target,
        details: { retainedAcademicHistory: hasHistory, reason: parsed.data.reason, bulk: true, simulated: true },
      });

      store.userPermissionOverrides = store.userPermissionOverrides.filter((o) => o.userId !== target);
      if (hasHistory) {
        user.fullName = "Deleted Account";
        user.email = `deleted-${target.slice(0, 8)}@deleted.invalid`;
        user.phone = "";
        user.accountStatus = "ARCHIVED";
        user.emailVerified = false;
        results.push({ userId: target, email: user.email, status: "anonymized" });
      } else {
        const email = user.email;
        store.users.splice(idx, 1);
        results.push({ userId: target, email, status: "deleted" });
      }
    }

    const succeeded = results.filter((r) => r.status !== "failed").length;
    const failed = results.length - succeeded;
    return NextResponse.json({ results, succeeded, failed });
  }

  const env = getServerEnv();
  const reauthClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: reauthErr } = await reauthClient.auth.signInWithPassword({
    email: context.email,
    password: parsed.data.reauthPassword,
  });
  if (reauthErr) {
    await recordAuditEvent({
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      action: "BULK_ACCOUNT_DELETE_REAUTH_FAILED",
      resourceType: "user_profiles",
      outcome: "DENIED",
      details: { targetCount: uniqueTargets.length },
    });
    return NextResponse.json(
      { error: "REAUTH_REQUIRED", message: "Recent reauthentication failed. Verify your Super Admin password and retry." },
      { status: 401 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: profiles } = await admin
    .from("user_profiles")
    .select("id, email, primary_role_code")
    .in("id", uniqueTargets);
  const profileMap = new Map((profiles ?? []).map((p) => [p.id as string, p]));

  const results: Array<{ userId: string; email: string; status: "deleted" | "anonymized" | "failed"; error?: string }> = [];

  for (const target of uniqueTargets) {
    const prof = profileMap.get(target);
    if (!prof) {
      results.push({ userId: target, email: "", status: "failed", error: "User not found." });
      continue;
    }
    if (prof.primary_role_code === "SUPER_ADMIN") {
      results.push({ userId: target, email: String(prof.email), status: "failed", error: "Protected owner account." });
      continue;
    }

    const { data: rpcData, error: rpcErr } = await admin.rpc("super_admin_manage_account", {
      actor: context.userId,
      payload: {
        action: "delete_account",
        target,
        confirmEmail: prof.email,
        reason: parsed.data.reason,
      },
    });
    if (rpcErr) {
      results.push({
        userId: target,
        email: String(prof.email),
        status: "failed",
        error: rpcErr.message || "Database delete failed.",
      });
      continue;
    }

    const anonymized = Boolean(rpcData?.anonymizedHistory);
    const { error: authDelErr } = anonymized
      ? await admin.auth.admin.updateUserById(target, {
          email: `deleted-${target.replace(/-/g, "")}@deleted.invalid`,
          password: crypto.randomBytes(32).toString("hex"),
          ban_duration: "876000h",
          user_metadata: { deleted: true, full_name: "Deleted Account" },
        })
      : await admin.auth.admin.deleteUser(target);
    if (authDelErr) {
      await admin.rpc("super_admin_manage_account", {
        actor: context.userId,
        payload: { action: "delete_mark_state", target, state: "FAILED", lastError: authDelErr.message },
      });
      results.push({
        userId: target,
        email: String(prof.email),
        status: "failed",
        error: "Auth cleanup failed; retry.",
      });
      continue;
    }

    await admin.rpc("super_admin_manage_account", {
      actor: context.userId,
      payload: { action: "delete_mark_state", target, state: "COMPLETED", lastError: "" },
    });

    results.push({
      userId: target,
      email: String(prof.email),
      status: rpcData?.anonymizedHistory ? "anonymized" : "deleted",
    });
  }

  const succeeded = results.filter((r) => r.status !== "failed").length;
  const failed = results.length - succeeded;
  return NextResponse.json({ results, succeeded, failed });
}
