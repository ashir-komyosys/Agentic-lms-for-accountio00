const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as settingsGet, PATCH as settingsPatch } from "@/app/api/v1/settings/route";
import { GET as notificationsGet } from "@/app/api/v1/notifications/route";

function useContext(userId: string, mode: "demo_mock" | "supabase" = "demo_mock", overrides: Partial<ServerAuthContext> = {}) {
  const store = getDemoStore();
  const user = store.users.find((candidate) => candidate.id === userId)!;
  const subject = buildDemoAuthorizationSubject(store, user);
  const context: ServerAuthContext = {
    mode, userId: user.id, email: user.email, fullName: user.fullName, primaryRole: user.primaryRole,
    accountStatus: subject.accountStatus, emailVerified: user.emailVerified, mfaEnabled: false,
    preferredTheme: "light", preferredLocale: "en", assignedRoles: [], subject, ...overrides,
  };
  loadContext.mockResolvedValue({ context, errorCode: null });
  return { store, user };
}

function patch(body: unknown) {
  return new Request("http://localhost/api/v1/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("self-service user settings", () => {
  it("returns only the signed-in user's profile and saves validated preferences persistently", async () => {
    const store = getDemoStore();
    const user = store.users.find((candidate) => candidate.primaryRole === "STUDENT" && candidate.accountStatus === "ACTIVE" && candidate.emailVerified)!;
    const originalName = user.fullName;
    const otherUser = store.users.find((candidate) => candidate.id !== user.id)!;
    useContext(user.id);

    const read = await settingsGet();
    const profile = await read.json();
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    expect(profile.profile.userId).toBe(user.id);
    expect(profile.profile.email).toBe(user.email);
    expect(profile.profile).not.toHaveProperty("password");
    expect(JSON.stringify(profile)).not.toContain(otherUser.email);

    const save = await settingsPatch(patch({
      displayName: "Learner Profile",
      phone: "+92 300 1234567",
      biography: "Studying applied machine learning and accessible data tools.",
      theme: "dark",
      preferredLocale: "roman-ur",
      reducedMotion: true,
      notifications: { gradeUpdates: false, supportUpdates: false, simulatedEmail: true },
    }));
    const saved = await save.json();
    expect(save.status).toBe(200);
    expect(saved.saved).toBe(true);
    expect(saved.profile.displayName).toBe("Learner Profile");
    expect(saved.profile.fullName).toBe(originalName);
    expect(user.phone).toBe("+92 300 1234567");
    const settings = store.userSettings.find((candidate) => candidate.userId === user.id)!;
    expect(settings).toMatchObject({ theme: "dark", preferredLocale: "roman-ur", reducedMotion: true });
    expect(settings.notifications).toMatchObject({ gradeUpdates: false, supportUpdates: false, simulatedEmail: true });
    expect(store.auditLogs[0]).toMatchObject({ action: "USER_SETTINGS_UPDATED", resourceType: "user_settings", resourceId: user.id });
    expect(JSON.stringify(store.auditLogs[0].details)).not.toContain("1234567");
    expect(JSON.stringify(store.auditLogs[0].details)).not.toContain("Studying applied");

    const reread = await settingsGet();
    expect((await reread.json()).settings).toMatchObject({ theme: "dark", preferredLocale: "roman-ur", reducedMotion: true });

    store.notifications.push(
      { id: "preference-support", recipientUserId: user.id, category: "SUPPORT", title: "Optional support update", body: "A ticket reply is available.", isRead: false, createdAt: new Date().toISOString() },
      { id: "preference-security", recipientUserId: user.id, category: "ACCOUNT_SECURITY", title: "Security notice", body: "A sign-in was recorded.", isRead: false, createdAt: new Date().toISOString() },
    );
    const visibleNotifications = await notificationsGet();
    const notificationPayload = await visibleNotifications.json();
    expect(notificationPayload.notifications.map((item: { id: string }) => item.id)).toContain("preference-security");
    expect(notificationPayload.notifications.map((item: { id: string }) => item.id)).not.toContain("preference-support");
    expect(store.notifications.find((item) => item.id === "preference-support")?.isRead).toBe(false);
  });

  it("rejects cross-user fields, invalid options, and empty updates", async () => {
    const { store, user } = useContext(getDemoStore().users.find((candidate) => candidate.primaryRole === "STUDENT")!.id);
    const other = store.users.find((candidate) => candidate.id !== user.id)!;
    expect((await settingsPatch(patch({ userId: other.id, displayName: "Should not apply" }))).status).toBe(400);
    expect((await settingsPatch(patch({ email: other.email }))).status).toBe(400);
    expect((await settingsPatch(patch({ theme: "unrestricted" }))).status).toBe(400);
    expect((await settingsPatch(patch({}))).status).toBe(400);
    expect(store.userSettings.find((candidate) => candidate.userId === user.id)?.displayName).toBe(user.fullName);
  });

  it("requires an active verified account and scopes Supabase settings to that account", async () => {
    const store = getDemoStore();
    const activeUser = store.users.find((candidate) => candidate.primaryRole === "TEACHER" && candidate.accountStatus === "ACTIVE")!;
    useContext(activeUser.id, "demo_mock", { emailVerified: false });
    expect((await settingsGet()).status).toBe(403);

    useContext(activeUser.id, "supabase");
    rpc.mockResolvedValueOnce({ data: { settings: {} }, error: null }).mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    expect((await settingsGet()).status).toBe(200);
    expect((await settingsPatch(patch({ theme: "dark" }))).status).toBe(403);
    expect(rpc).toHaveBeenLastCalledWith("workspace_settings", { actor: activeUser.id, changes: { theme: "dark" } });

    loadContext.mockResolvedValue({ context: null, errorCode: "UNAUTHENTICATED" });
    expect((await settingsGet()).status).toBe(401);
  });
});
