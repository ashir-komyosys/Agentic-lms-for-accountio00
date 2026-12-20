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
    return false;
  }

  try {
    const admin = createSupabaseAdminClient();
    // 018 records these events inside the write. Keep 017 compatible until the migration is approved.
    if (params.resourceId && params.actorUserId && (params.outcome ?? "SUCCESS") === "SUCCESS"
        && ["ATTENDANCE_QR_CHECKIN", "POLICY_VERSION_PUBLISHED"].includes(params.action)) {
      const receipt = await admin.from("audit_logs").select("id").eq("action", params.action)
        .eq("resource_id", params.resourceId).eq("resource_type", params.resourceType)
        .eq("actor_user_id", params.actorUserId).eq("outcome", "SUCCESS").limit(1).maybeSingle();
      if (receipt.error) throw receipt.error;
      if (receipt.data) return true;
    }
    const { error } = await admin.from("audit_logs").insert({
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
    if (error) throw error;
    return true;
  } catch {
    console.error("[AuditLog] Could not confirm audit event", params.action);
    return false;
  }
}
