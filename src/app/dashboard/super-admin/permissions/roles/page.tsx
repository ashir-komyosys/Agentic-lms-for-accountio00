import { CustomRolesWorkspace } from "@/components/dashboard/CustomRolesWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function CustomRolesPage() {
  const access = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in access) return access.unconfigured;
  return <CustomRolesWorkspace
    userName={access.context.fullName}
    userEmail={access.context.email}
    isDemoMode={access.context.mode === "demo_mock"}
  />;
}
