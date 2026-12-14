import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { checkIntegrationReadiness } from "@/lib/env";
import type { AppRoleCode } from "@/types/domain";

export async function recordAuditEvent(params: {
  actorUserId?: string | null;
  actorRole?: AppRoleCode | null;
  organizationId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome?: "SUCCESS" | "DENIED" | "ERROR";
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown>;
}) {
  const readiness = checkIntegrationReadiness();
  if (!readiness.supabaseAdminConfigured) {
    return;
  }

  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      actor_user_id: params.actorUserId ?? null,
      actor_role: params.actorRole ?? null,
      organization_id: params.organizationId ?? null,
      action: params.action,
      resource_type: params.resourceType,
      resource_id: params.resourceId ?? null,
      outcome: params.outcome ?? "SUCCESS",
      ip_address: params.ipAddress ?? null,
      user_agent: params.userAgent ?? null,
      details: params.details ?? {},
    });
  } catch (err) {
    console.error("[AuditLog] Failed to persist audit log", err);
  }
}
