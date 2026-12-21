import { redirect } from "next/navigation";
import { Bot } from "lucide-react";
import { AlertBanner, Card, PageHeader } from "@/components/ui/primitives";
import { authorizeAction, getRoleDashboardPath } from "@/lib/auth/session";
import { AgentWorkspace } from "@/app/dashboard/shared/AgentWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import type { AppRoleCode } from "@/types/domain";

type AgentRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
const navByRole = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };
const roleName: Record<AgentRole, string> = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student" };

export async function RoleAgentPage({ role }: { role: AgentRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const current = context.primaryRole;
  if (current !== role) redirect(getRoleDashboardPath(current) + "/ai");
  const organizationId = context.assignedRoles.find(item => item.roleCode === role)?.organizationId ?? null;
  if (!authorizeAction(context, "agents.execute", { organizationId }).allowed) redirect(getRoleDashboardPath(role));
  const demo = context.mode === "demo_mock";
  return <AppShell roleLabel={roleName[role]} roleCode={role} userName={context.fullName} userEmail={context.email} organizationName={context.assignedRoles.find((item) => item.roleCode === role)?.organizationName} navGroups={navByRole[role]} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: roleName[role] }, { label: "Munshi Tutor" }]}>
    {demo ? <AgentWorkspace role={role} /> : (
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader title="Munshi Tutor" description="Learning and teaching assistance for your workspace." />
        <Card className="p-6 sm:p-8">
          <Bot aria-hidden="true" className="mb-4 h-8 w-8 text-[var(--primary)]" />
          <AlertBanner tone="info">Chat is unavailable until a supported AI provider is connected.</AlertBanner>
        </Card>
      </div>
    )}
  </AppShell>;
}
