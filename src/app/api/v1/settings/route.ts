import { workspaceRequest } from "@/lib/supabase/workspace";
import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore, getOrCreateDemoUserSettings, isDemoModeRuntimeActive } from "@/lib/demo/store";
import type { DemoUserSettings } from "@/lib/demo/types";

const notificationSchema = z.object({
  announcements: z.boolean().optional(),
  academicReminders: z.boolean().optional(),
  attendanceUpdates: z.boolean().optional(),
  gradeUpdates: z.boolean().optional(),
  researchUpdates: z.boolean().optional(),
  supportUpdates: z.boolean().optional(),
  simulatedEmail: z.boolean().optional(),
}).strict();

const updateSchema = z.object({
  displayName: z.string().trim().min(2).max(255).optional(),
  phone: z.string().trim().max(40).optional(),
  biography: z.string().trim().max(800).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  preferredLocale: z.enum(["en", "ur", "roman-ur"]).optional(),
  sidebarCollapsed: z.boolean().optional(),
  reducedMotion: z.boolean().optional(),
  notifications: notificationSchema.optional(),
}).strict();

async function authorizedContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.mode === "demo_mock" && !isDemoModeRuntimeActive()) return { context: null, response: NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  }
  return { context, response: null };
}

function settingsPayload(user: { id: string; email: string; fullName: string; phone: string; primaryRole: string; organizationId: string | null; avatarUrl?: string | null; rollNumber?: string; department?: string; semester?: string }, settings: DemoUserSettings, organizationName: string | null) {
  return {
    profile: {
      userId: user.id,
      fullName: user.fullName,
      displayName: settings.displayName,
      email: user.email,
      phone: user.phone,
      biography: settings.biography,
      role: user.primaryRole,
      avatarUrl: user.avatarUrl ?? null,
      organizationName,
      academic: {
        rollNumber: user.rollNumber ?? null,
        department: user.department ?? null,
        semester: user.semester ?? null,
      },
    },
    settings: {
      theme: settings.theme,
      preferredLocale: settings.preferredLocale,
      sidebarCollapsed: settings.sidebarCollapsed,
      reducedMotion: settings.reducedMotion,
      notifications: { ...settings.notifications },
      updatedAt: settings.updatedAt,
    },
    security: {
      sessionType: "DEVELOPMENT_DEMO",
      mfaAvailable: false,
      passwordChangeAvailable: false,
      notice: "Password changes and MFA require the production authentication provider; these demo settings do not enable security controls.",
    },
  };
}

export async function GET() {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  if (context.mode === "supabase") return workspaceRequest("workspace_settings", context.userId);
  const store = getDemoStore();
  const user = store.users.find((candidate) => candidate.id === context.userId);
  const settings = getOrCreateDemoUserSettings(store, context.userId);
  if (!user || !settings) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });
  const organizationName = user.organizationId
    ? store.organizations.find((organization) => organization.id === user.organizationId)?.name ?? null
    : null;
  return NextResponse.json(settingsPayload(user, settings, organizationName), { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;

  const changedFields = Object.keys(input);
  if (!changedFields.length) return NextResponse.json({ error: "EMPTY_UPDATE" }, { status: 400 });

  if (context.mode === "supabase") return workspaceRequest("workspace_settings", context.userId, input);
  const store = getDemoStore();
  const user = store.users.find((candidate) => candidate.id === context.userId);
  const settings = getOrCreateDemoUserSettings(store, context.userId);
  if (!user || !settings) return NextResponse.json({ error: "PROFILE_NOT_FOUND" }, { status: 404 });

  if (input.displayName !== undefined) settings.displayName = input.displayName;
  if (input.phone !== undefined) user.phone = input.phone;
  if (input.biography !== undefined) settings.biography = input.biography;
  if (input.theme !== undefined) settings.theme = input.theme;
  if (input.preferredLocale !== undefined) settings.preferredLocale = input.preferredLocale;
  if (input.sidebarCollapsed !== undefined) settings.sidebarCollapsed = input.sidebarCollapsed;
  if (input.reducedMotion !== undefined) settings.reducedMotion = input.reducedMotion;
  if (input.notifications) settings.notifications = { ...settings.notifications, ...input.notifications };
  settings.updatedAt = new Date().toISOString();

  appendDemoAuditLog(store, {
    actorUserId: context.userId,
    actorRole: context.primaryRole,
    organizationId: user.organizationId,
    action: "USER_SETTINGS_UPDATED",
    resourceType: "user_settings",
    resourceId: context.userId,
    details: { changedFields: changedFields.filter((field) => field !== "phone" && field !== "biography"), profileUpdated: changedFields.some((field) => ["displayName", "phone", "biography"].includes(field)) },
  });

  const organizationName = user.organizationId
    ? store.organizations.find((organization) => organization.id === user.organizationId)?.name ?? null
    : null;
  return NextResponse.json({ saved: true, ...settingsPayload(user, settings, organizationName) }, { headers: { "Cache-Control": "private, no-store" } });
}
