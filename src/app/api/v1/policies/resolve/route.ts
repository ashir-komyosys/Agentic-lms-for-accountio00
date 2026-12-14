import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadServerAuthContext } from "@/lib/auth/session";
import {
  DEFAULT_POLICY_CATALOG,
  resolveEffectivePolicy,
  type PolicyExceptionRecord,
  type PolicyVersionRecord,
} from "@/lib/policy/engine";

const resolveSchema = z.object({
  policyKey: z.string().min(1),
  organizationId: z.string().uuid().nullable().optional(),
  courseId: z.string().uuid().nullable().optional(),
  batchId: z.string().uuid().nullable().optional(),
  lectureId: z.string().uuid().nullable().optional(),
  assessmentId: z.string().uuid().nullable().optional(),
  userId: z.string().uuid().nullable().optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = resolveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  }

  const readiness = checkIntegrationReadiness();
  if (!readiness.supabaseConfigured) {
    const resolved = resolveEffectivePolicy(parsed.data.policyKey, [], [], parsed.data);
    return NextResponse.json({ resolved, source: "catalog_default" });
  }

  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: policyRow } = await supabase
    .from("policies")
    .select("id, key")
    .eq("key", parsed.data.policyKey)
    .maybeSingle();

  if (!policyRow && !DEFAULT_POLICY_CATALOG[parsed.data.policyKey]) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Unknown policy key." }, { status: 404 });
  }

  let versions: PolicyVersionRecord[] = [];
  let exceptions: PolicyExceptionRecord[] = [];

  if (policyRow) {
    const { data: vRows } = await supabase
      .from("policy_versions")
      .select("*")
      .eq("policy_id", policyRow.id)
      .eq("status", "PUBLISHED");

    versions = (vRows ?? []).map((v) => ({
      id: v.id,
      policyKey: policyRow.key,
      versionNumber: v.version_number,
      scope: v.scope,
      scopeEntityId: v.scope_entity_id,
      value: v.value,
      status: v.status,
      changeReason: v.change_reason,
      effectiveFrom: v.effective_from,
      effectiveUntil: v.effective_until,
    }));

    if (parsed.data.userId) {
      const { data: eRows } = await supabase
        .from("policy_exceptions")
        .select("*")
        .eq("policy_id", policyRow.id)
        .eq("user_id", parsed.data.userId)
        .eq("is_active", true);

      exceptions = (eRows ?? []).map((e) => ({
        id: e.id,
        policyKey: policyRow.key,
        userId: e.user_id,
        contextEntityId: e.context_entity_id,
        overrideValue: e.override_value,
        reason: e.reason,
        expiresAt: e.expires_at,
        isActive: Boolean(e.is_active),
      }));
    }
  }

  const resolved = resolveEffectivePolicy(parsed.data.policyKey, versions, exceptions, parsed.data);
  return NextResponse.json({ resolved, source: "database" });
}
