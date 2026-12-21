import { authorizeAction, type ServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export function canReadOrganizationDirectory(context: ServerAuthContext) {
  return ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) &&
    (authorizeAction(context, "organizations.manage").allowed ||
      context.assignedRoles.some(role => role.organizationId &&
        role.roleCode === context.primaryRole &&
        authorizeAction(context, "organizations.manage", { organizationId: role.organizationId }).allowed));
}

export async function readOrganizations(context: ServerAuthContext, archived = false) {
  const db = createSupabaseAdminClient();
  const global = authorizeAction(context, "organizations.manage").allowed;
  const scope = context.assignedRoles.flatMap(role =>
    role.roleCode === context.primaryRole && role.organizationId ? [role.organizationId] : []
  );
  const organizations: {
    id: string; name: string; slug: string; short_code: string | null;
    organization_type: string; city: string | null; status: string;
  }[] = [];

  // Authorize every row, including scoped denies against a global Admin grant.
  for (let offset = 0; ; offset += 250) {
    let query = db.from("organizations").select("id,name,slug,short_code,organization_type,city,status");
    query = archived ? query.eq("status", "ARCHIVED") : query.is("archived_at", null);
    if (!global) query = query.in("id", scope);
    const { data, error } = await query.order("created_at", { ascending: false })
      .order("id").range(offset, offset + 249);
    if (error || !data) return null;
    organizations.push(...data.filter(row =>
      authorizeAction(context, "organizations.manage", { organizationId: row.id }).allowed
    ));
    if (data.length < 250) return organizations;
  }
}
