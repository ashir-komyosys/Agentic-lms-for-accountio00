import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { getDemoStore, getOrCreateDemoUserSettings } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const schema = z.union([
  z.object({ action: z.literal("read"), id: z.string().min(1) }),
  z.object({ action: z.literal("read_all") }),
  z.object({ action: z.literal("dismiss_popup"), id: z.string().min(1) }),
]);

type NotificationPreferences = {
  announcements_enabled?: boolean;
  academic_reminders_enabled?: boolean;
  attendance_updates_enabled?: boolean;
  grade_updates_enabled?: boolean;
  research_updates_enabled?: boolean;
  support_updates_enabled?: boolean;
};

type DatabaseNotification = {
  id: string;
  recipient_user_id: string;
  category: string;
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  read_at: string | null;
  popup_dismissed_at?: string | null;
  created_at: string;
};

function safeActionUrl(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/")) return null;
  try {
    const base = new URL("https://accountio.invalid");
    const parsed = new URL(value, base);
    if (parsed.origin !== base.origin) return null;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

function preferenceAllows(categoryValue: string, preferences: NotificationPreferences) {
  const category = categoryValue.toUpperCase();
  if (["SECURITY", "ACCOUNT_SECURITY", "AUTH_SECURITY"].some((required) => category.includes(required))) return true;
  if (category.includes("ANNOUNCEMENT")) return preferences.announcements_enabled !== false;
  if (category.includes("ATTENDANCE")) return preferences.attendance_updates_enabled !== false;
  if (["GRADE", "QUIZ", "PROGRESSION", "RECOVERY", "CERTIFICATE"].some((optional) => category.includes(optional))) {
    return preferences.grade_updates_enabled !== false;
  }
  if (category.includes("RESEARCH")) return preferences.research_updates_enabled !== false;
  if (category.includes("SUPPORT")) return preferences.support_updates_enabled !== false;
  if (["ACADEMIC", "ASSIGNMENT", "DISCUSSION", "GROUP_PROJECT", "PORTFOLIO"].some((optional) => category.includes(optional))) {
    return preferences.academic_reminders_enabled !== false;
  }
  return true;
}

function notificationPayload(item: DatabaseNotification) {
  return {
    id: item.id,
    recipientUserId: item.recipient_user_id,
    category: item.category,
    title: item.title,
    body: item.body,
    actionUrl: safeActionUrl(item.action_url),
    isRead: item.is_read,
    readAt: item.read_at,
    popupDismissedAt: item.popup_dismissed_at ?? null,
    createdAt: item.created_at,
  };
}

async function authorizedContext() {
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
  return { context, response: null };
}

export async function GET() {
  const { context, response } = await authorizedContext();
  if (!context) return response!;

  if (context.mode === "supabase") {
    const supabase = createSupabaseAdminClient();
    const [notificationResult, preferenceResult] = await Promise.all([
      supabase.from("notifications")
        .select("id, recipient_user_id, category, title, body, action_url, is_read, read_at, popup_dismissed_at, created_at")
        .eq("recipient_user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.from("user_notification_preferences")
        .select("announcements_enabled, academic_reminders_enabled, attendance_updates_enabled, grade_updates_enabled, research_updates_enabled, support_updates_enabled")
        .eq("user_id", context.userId)
        .maybeSingle(),
    ]);
    if (notificationResult.error || preferenceResult.error) {
      return NextResponse.json({ error: "NOTIFICATIONS_UNAVAILABLE" }, { status: 503 });
    }

    const preferences = (preferenceResult.data ?? {}) as NotificationPreferences;
    const notifications = ((notificationResult.data ?? []) as DatabaseNotification[])
      .filter((item) => preferenceAllows(item.category, preferences));
    return NextResponse.json({
      notifications: notifications.map(notificationPayload),
      unreadCount: notifications.filter((item) => !item.is_read).length,
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const store = getDemoStore();
  const preferences = getOrCreateDemoUserSettings(store, context.userId)?.notifications;
  const notifications = store.notifications
    .filter((item) => item.recipientUserId === context.userId)
    .filter((item) => {
      const category = item.category.toUpperCase();
      if (["SECURITY", "ACCOUNT_SECURITY", "AUTH_SECURITY"].some((required) => category.includes(required))) return true;
      if (category.includes("ANNOUNCEMENT")) return preferences?.announcements !== false;
      if (category.includes("ATTENDANCE")) return preferences?.attendanceUpdates !== false;
      if (["GRADE", "QUIZ", "PROGRESSION", "RECOVERY", "CERTIFICATE"].some((optional) => category.includes(optional))) return preferences?.gradeUpdates !== false;
      if (category.includes("RESEARCH")) return preferences?.researchUpdates !== false;
      if (category.includes("SUPPORT")) return preferences?.supportUpdates !== false;
      if (["ACADEMIC", "ASSIGNMENT", "DISCUSSION", "GROUP_PROJECT", "PORTFOLIO"].some((optional) => category.includes(optional))) return preferences?.academicReminders !== false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return NextResponse.json({
    notifications: notifications.map((item) => ({ ...item, actionUrl: safeActionUrl(item.actionUrl) })),
    unreadCount: notifications.filter((item) => !item.isRead).length,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  const payload = await request.json().catch(() => null);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const now = new Date().toISOString();

  if (context.mode === "supabase") {
    const supabase = createSupabaseAdminClient();
    if (input.action === "read_all") {
      const { data, error } = await supabase.from("notifications")
        .update({ is_read: true, read_at: now })
        .eq("recipient_user_id", context.userId)
        .eq("is_read", false)
        .select("id");
      if (error) return NextResponse.json({ error: "NOTIFICATIONS_UNAVAILABLE" }, { status: 503 });
      return NextResponse.json({ updated: true, count: data?.length ?? 0 });
    }

    if (!z.string().uuid().safeParse(input.id).success) {
      return NextResponse.json({ error: "NOTIFICATION_NOT_FOUND" }, { status: 404 });
    }
    if (input.action === "dismiss_popup") {
      const { data, error } = await supabase.from("notifications")
        .update({ popup_dismissed_at: now })
        .eq("id", input.id)
        .eq("recipient_user_id", context.userId)
        .select("id")
        .maybeSingle();
      if (error) return NextResponse.json({ error: "NOTIFICATIONS_UNAVAILABLE" }, { status: 503 });
      if (!data) return NextResponse.json({ error: "NOTIFICATION_NOT_FOUND" }, { status: 404 });
      return NextResponse.json({ updated: true });
    }
    const { data, error } = await supabase.from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("id", input.id)
      .eq("recipient_user_id", context.userId)
      .select("id")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "NOTIFICATIONS_UNAVAILABLE" }, { status: 503 });
    if (!data) return NextResponse.json({ error: "NOTIFICATION_NOT_FOUND" }, { status: 404 });
    return NextResponse.json({ updated: true });
  }

  const store = getDemoStore();
  if (input.action === "read_all") {
    for (const notification of store.notifications) {
      if (notification.recipientUserId === context.userId && !notification.isRead) {
        notification.isRead = true;
        notification.readAt = now;
      }
    }
    return NextResponse.json({ updated: true });
  }
  const notification = store.notifications.find((item) => item.id === input.id && item.recipientUserId === context.userId);
  if (!notification) return NextResponse.json({ error: "NOTIFICATION_NOT_FOUND" }, { status: 404 });
  if (input.action === "dismiss_popup") {
    (notification as { popupDismissedAt?: string | null }).popupDismissedAt = now;
    return NextResponse.json({ updated: true });
  }
  notification.isRead = true;
  notification.readAt = now;
  return NextResponse.json({ updated: true });
}
