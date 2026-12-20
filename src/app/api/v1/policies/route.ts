import { NextResponse } from "next/server";
import { checkIntegrationReadiness } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { DEFAULT_POLICY_CATALOG, policyPublishSchema, validatePolicyMutation } from "@/lib/policy/engine";
import { recordAuditEvent } from "@/lib/audit/logger";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";

export async function GET() {
  const readiness = checkIntegrationReadiness();
  const { context, errorCode } = await loadServerAuthContext();
  if (context?.mode === "demo_mock") {
    const permission = authorizeAction(context, "policies.manage");
    if (!permission.allowed) return NextResponse.json({ error: "FORBIDDEN", message: permission.reason }, { status: 403 });
    const store = getDemoStore();
    const policies = Object.values(DEFAULT_POLICY_CATALOG).map((definition) => ({
      key: definition.key,
      category: definition.category,
      name: definition.name,
      value_type: definition.valueType,
      default_value: definition.defaultValue,
      is_security_invariant: definition.isSecurityInvariant,
      policy_versions: store.policyVersions.filter((item) => item.policyKey === definition.key).map((item) => ({
        id: item.id,
        version_number: item.versionNumber,
        scope: item.scope,
        scope_entity_id: item.scopeEntityId,
        value: item.value,
        status: item.status,
        change_reason: item.changeReason,
        effective_from: item.effectiveFrom,
        effective_until: item.effectiveUntil,
      })),
    }));
    return NextResponse.json({ source: "demo_mock", policies });
  }
  if (!readiness.supabaseConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }

  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: policies, error } = await supabase
    .from("policies")
    .select(
      `
      *,
      policy_versions (
        id, version_number, scope, scope_entity_id, value, status, change_reason, effective_from, effective_until, published_at, created_at
      )
    `
    )
    .order("category", { ascending: true });

  if (error) {
    return NextResponse.json({ error: "QUERY_FAILED", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ policies: policies ?? [] });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const decision = authorizeAction(context, "policies.manage");
  if (!decision.allowed) {
    if (context.mode === "demo_mock") {
      appendDemoAuditLog(getDemoStore(), { actorUserId: context.userId, actorRole: context.primaryRole, action: "POLICY_PUBLISH_DENIED", resourceType: "policies", outcome: "DENIED", details: { reason: decision.reason } });
      return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
    }
    await recordAuditEvent({
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      action: "POLICY_PUBLISH_DENIED",
      resourceType: "policies",
      outcome: "DENIED",
      details: { reason: decision.reason },
    });
    return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  }

  const parsed = policyPublishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { policyKey, scope, scopeEntityId, value, changeReason } = parsed.data;
  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const definition = DEFAULT_POLICY_CATALOG[policyKey];
    if (!definition) return NextResponse.json({ error: "NOT_FOUND", message: "Policy key not found." }, { status: 404 });
    const validation = validatePolicyMutation(definition, scope, value);
    if (!validation.valid) return NextResponse.json({ error: "POLICY_CONSTRAINT_VIOLATION", message: validation.error }, { status: 422 });
    const versionNumber = Math.max(0, ...store.policyVersions.filter((item) => item.policyKey === policyKey).map((item) => item.versionNumber)) + 1;
    const version = {
      id: crypto.randomUUID(),
      policyKey,
      versionNumber,
      scope,
      scopeEntityId: scopeEntityId ?? null,
      value,
      status: "PUBLISHED" as const,
      changeReason,
      effectiveFrom: new Date().toISOString(),
      effectiveUntil: null,
    };
    store.policyVersions.push(version);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "POLICY_VERSION_PUBLISHED", resourceType: "policy_versions", resourceId: version.id, details: { policyKey, scope, versionNumber, value, changeReason } });
    return NextResponse.json({ mode: "demo_mock", version: { id: version.id, version_number: version.versionNumber, scope: version.scope, value: version.value, status: version.status, change_reason: version.changeReason } }, { status: 201 });
  }
  const admin = createSupabaseAdminClient();

  const { data: policyRow, error: policyErr } = await admin
    .from("policies")
    .select("*")
    .eq("key", policyKey)
    .single();

  if (policyErr || !policyRow) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Policy key not found." }, { status: 404 });
  }

  const validation = validatePolicyMutation(
    {
      key: policyRow.key,
      category: policyRow.category,
      name: policyRow.name,
      valueType: policyRow.value_type,
      defaultValue: policyRow.default_value,
      isSecurityInvariant: Boolean(policyRow.is_security_invariant),
      allowLowerScopeOverride: Boolean(policyRow.allow_lower_scope_override),
    },
    scope,
    value
  );

  if (!validation.valid) {
    return NextResponse.json({ error: "POLICY_CONSTRAINT_VIOLATION", message: validation.error }, { status: 422 });
  }

  const { data: latestVer } = await admin
    .from("policy_versions")
    .select("version_number")
    .eq("policy_id", policyRow.id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersionNumber = (latestVer?.version_number ?? 0) + 1;

  const { data: inserted, error: insertErr } = await admin
    .from("policy_versions")
    .insert({
      policy_id: policyRow.id,
      version_number: nextVersionNumber,
      scope,
      scope_entity_id: scopeEntityId ?? null,
      value,
      status: "PUBLISHED",
      change_reason: changeReason,
      created_by: context.userId,
      published_by: context.userId,
      published_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (insertErr) {
    return NextResponse.json({ error: "INSERT_FAILED", message: "The change could not be saved." }, { status: 500 });
  }

  const audited = await recordAuditEvent({
    actorUserId: context.userId,
    actorRole: context.primaryRole,
    action: "POLICY_VERSION_PUBLISHED",
    resourceType: "policy_versions",
    resourceId: inserted.id,
    details: { policyKey, scope, versionNumber: nextVersionNumber, value, changeReason },
  });

  if (audited === false) return NextResponse.json({
    error: "AUDIT_UNCONFIRMED", message: "The record was saved but its audit could not be confirmed. Refresh before retrying.",
  }, { status: 503 });
  return NextResponse.json({ version: inserted }, { status: 201 });
}
