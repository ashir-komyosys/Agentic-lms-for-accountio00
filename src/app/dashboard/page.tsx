import { redirect } from "next/navigation";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { getRoleDashboardPath } from "@/lib/auth/session";

export default async function DashboardPage() {
  const guard = await requireRoleWorkspace([
    "SUPER_ADMIN",
    "ADMIN",
    "ORGANIZATION_COORDINATOR",
    "TEACHER",
    "STUDENT",
  ]);
  if ("unconfigured" in guard) return guard.unconfigured;

  redirect(getRoleDashboardPath(guard.context.primaryRole));
}
