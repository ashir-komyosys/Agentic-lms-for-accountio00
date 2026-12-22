import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  SuperAdminSettingsWorkspace,
  type AuditRow,
} from "@/components/dashboard/SuperAdminSettingsWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type Tab = "policies" | "history" | "audit" | "security" | "preview";
type Section = "overview" | "profile" | "announcements" | "support";
const validTabs = new Set<Tab>(["policies", "history", "audit", "security", "preview"]);
const validSections = new Set<Section>(["overview", "profile", "announcements", "support"]);

export default async function SuperAdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; section?: string }>;
}) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const params = await searchParams;
  const tab: Tab = validTabs.has(params.tab as Tab) ? (params.tab as Tab) : "policies";
  const section: Section = validSections.has(params.section as Section) ? (params.section as Section) : "overview";

  let auditLogs: AuditRow[] = [];

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const userMap = new Map(store.users.map((u) => [u.id, u.fullName]));
    auditLogs = store.auditLogs.slice(0, 80).map((log) => ({
      id: log.id,
      action: log.action,
      actorName: (log.actorUserId ? userMap.get(log.actorUserId) : null) ?? "System",
      actorRole: log.actorRole ?? "SYSTEM",
      resourceType: log.resourceType,
      outcome: log.outcome,
      reason: typeof log.details?.reason === "string"
        ? log.details.reason
        : JSON.stringify(log.details ?? {}).slice(0, 100),
      createdAt: log.createdAt,
    }));
  } else {
    const db = createSupabaseAdminClient();
    const { data: logs } = await db
      .from("audit_logs")
      .select("id, action, actor_user_id, actor_role, resource_type, outcome, details, created_at")
      .order("created_at", { ascending: false })
      .limit(80);
    const actorIds = [...new Set((logs ?? []).map((l) => l.actor_user_id).filter(Boolean) as string[])];
    const { data: actors } = actorIds.length
      ? await db.from("user_profiles").select("id, full_name").in("id", actorIds)
      : { data: [] };
    const actorMap = new Map((actors ?? []).map((u) => [u.id, u.full_name]));

    auditLogs = (logs ?? []).map((l) => {
      const d = (l.details && typeof l.details === "object" ? l.details : {}) as Record<string, unknown>;
      return {
        id: l.id,
        action: l.action,
        actorName: (l.actor_user_id ? actorMap.get(l.actor_user_id) : null) ?? "System",
        actorRole: String(l.actor_role ?? "SYSTEM"),
        resourceType: l.resource_type,
        outcome: l.outcome,
        reason: typeof d.reason === "string" ? d.reason : JSON.stringify(d).slice(0, 100),
        createdAt: l.created_at,
      };
    });
  }

  return (
    <AppShell
      roleLabel="Super Admin · Settings & Governance"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Settings & Governance" }]}
    >
      <SuperAdminSettingsWorkspace
        mode={context.mode}
        auditLogs={auditLogs}
        initialTab={tab}
        initialSection={section}
      />
    </AppShell>
  );
}
