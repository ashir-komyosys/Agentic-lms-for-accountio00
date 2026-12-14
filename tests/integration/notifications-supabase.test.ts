import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext, createAdmin } = vi.hoisted(() => ({ loadContext: vi.fn(), createAdmin: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: createAdmin }));

import { GET as notificationsGet, PATCH as notificationsPatch } from "@/app/api/v1/notifications/route";

type Row = Record<string, string | boolean | null>;
type ListResult = { data: Row[]; error: null };
type SingleResult = { data: Row | null; error: null };
type QueryBuilder = PromiseLike<ListResult> & {
  select: (...columns: string[]) => QueryBuilder;
  update: (values: Row) => QueryBuilder;
  eq: (column: string, value: string | boolean) => QueryBuilder;
  order: (...args: unknown[]) => QueryBuilder;
  limit: (count: number) => QueryBuilder;
  maybeSingle: () => Promise<SingleResult>;
};

function createSupabaseMock(tables: Record<string, Row[]>) {
  const builders: Array<{ table: string; filters: Record<string, string | boolean>; updateValues: Row | null }> = [];
  const client = {
    from(table: string) {
      const state = { table, filters: {} as Record<string, string | boolean>, updateValues: null as Row | null };
      builders.push(state);
      const matchingRows = () => (tables[table] ?? []).filter((row) =>
        Object.entries(state.filters).every(([key, value]) => row[key] === value)
      );
      const query: QueryBuilder = {
        select: () => query,
        update: (values) => { state.updateValues = values; return query; },
        eq: (column, value) => { state.filters[column] = value; return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: async () => ({ data: matchingRows()[0] ?? null, error: null }),
        then: (onfulfilled, onrejected) => Promise.resolve({ data: matchingRows(), error: null }).then(onfulfilled, onrejected),
      };
      return query;
    },
  };
  createAdmin.mockReturnValue(client);
  return { builders };
}

function authenticateAs(userId: string) {
  const user = getDemoStore().users.find((item) => item.id === userId)!;
  const subject = buildDemoAuthorizationSubject(getDemoStore(), user);
  const context: ServerAuthContext = {
    mode: "supabase",
    userId,
    email: user.email,
    fullName: user.fullName,
    primaryRole: user.primaryRole,
    accountStatus: "ACTIVE",
    emailVerified: true,
    mfaEnabled: false,
    preferredTheme: "light",
    preferredLocale: "en",
    assignedRoles: [],
    subject,
  };
  loadContext.mockResolvedValue({ context, errorCode: null });
  return context;
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
  createAdmin.mockReset();
});

describe("Supabase notification repository", () => {
  it("scopes reads to the signed-in user and keeps security notices despite preferences", async () => {
    const userId = getDemoStore().users.find((item) => item.primaryRole === "STUDENT")!.id;
    const otherUserId = getDemoStore().users.find((item) => item.id !== userId)!.id;
    authenticateAs(userId);
    const { builders } = createSupabaseMock({
      notifications: [
        { id: "10000000-0000-4000-8000-000000000001", recipient_user_id: userId, category: "ANNOUNCEMENT", title: "Optional update", body: "Hidden by the account preference.", action_url: "/dashboard/student", is_read: false, read_at: null, created_at: "2026-12-14T00:00:00Z" },
        { id: "10000000-0000-4000-8000-000000000002", recipient_user_id: userId, category: "ACCOUNT_SECURITY", title: "Security notice", body: "A security event needs your attention.", action_url: "//attacker.invalid/path", is_read: false, read_at: null, created_at: "2026-12-13T00:00:00Z" },
        { id: "10000000-0000-4000-8000-000000000003", recipient_user_id: otherUserId, category: "ACCOUNT_SECURITY", title: "Private notice", body: "Must remain private.", action_url: null, is_read: false, read_at: null, created_at: "2026-12-14T00:00:00Z" },
      ],
      user_notification_preferences: [{ user_id: userId, announcements_enabled: false }],
    });

    const response = await notificationsGet();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(body.notifications).toHaveLength(1);
    expect(body.notifications[0]).toMatchObject({ title: "Security notice", actionUrl: null });
    expect(body.unreadCount).toBe(1);
    expect(builders[0].filters).toMatchObject({ recipient_user_id: userId });
    expect(builders[1].filters).toMatchObject({ user_id: userId });
  });

  it("marks only the signed-in user's notification as read", async () => {
    const userId = getDemoStore().users.find((item) => item.primaryRole === "STUDENT")!.id;
    authenticateAs(userId);
    const notificationId = "10000000-0000-4000-8000-000000000001";
    const { builders } = createSupabaseMock({
      notifications: [{ id: notificationId, recipient_user_id: userId, category: "ACADEMIC", title: "Class moved", body: "The class time changed.", action_url: null, is_read: false, read_at: null, created_at: "2026-12-14T00:00:00Z" }],
    });

    const response = await notificationsPatch(new Request("http://localhost/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", id: notificationId }),
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ updated: true });
    expect(builders[0].updateValues).toMatchObject({ is_read: true });
    expect(builders[0].filters).toMatchObject({ id: notificationId, recipient_user_id: userId });
  });
});
