import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness } from "@/lib/env";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { canReadOrganizationDirectory, readOrganizations } from "@/lib/supabase/organizations";

const noStore = { "Cache-Control": "private, no-store" };
const organizationTypes = ["UNIVERSITY", "COLLEGE", "INSTITUTE", "ACADEMY", "CORPORATE"] as const;
const createSchema = z.object({
  name: z.string().trim().min(3, "Organization name must be at least 3 characters.").max(180),
  shortCode: z
    .string()
    .trim()
    .min(2, "Short code must be at least 2 characters.")
    .max(12, "Short code must be 12 characters or fewer.")
    .regex(/^[A-Za-z0-9-]+$/, "Short code can only contain letters, numbers, and hyphens (-)."),
  organizationType: z.enum(organizationTypes),
  city: z.string().trim().min(2, "City must be at least 2 characters.").max(100),
});
const updateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(3).max(180).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  organizationType: z.enum(organizationTypes).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "ARCHIVED"]).optional(),
}).refine((input) => Object.keys(input).some((key) => key !== "id"), {
  message: "Provide at least one field to update.",
});

type DatabaseOrganization = {
  id: string;
  name: string;
  slug: string;
  short_code: string | null;
  organization_type: string;
  city: string | null;
  status: string;
};

function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140);
}

function toWorkspaceOrganization(row: DatabaseOrganization) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    shortCode: row.short_code ?? "",
    organizationType: row.organization_type,
    city: row.city ?? "",
    status: row.status,
    permissions: {} as Record<string, "ALLOW" | "DENY">,
  };
}

function mapOrganizationRpcError(code: string | undefined) {
  if (code === "42501") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (code === "23505") return NextResponse.json({ error: "ORGANIZATION_EXISTS", message: "An organization with that name or short code already exists." }, { status: 409 });
  if (code === "P0002") return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ error: "ORGANIZATION_OPERATION_FAILED", message: "The organization could not be saved. Check the Supabase connection and try again." }, { status: 500 });
}

function databaseOrganization(data: unknown): DatabaseOrganization | null {
  const row = Array.isArray(data) ? data[0] : data;
  return row && typeof row === "object" ? row as DatabaseOrganization : null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const publicOnly = searchParams.get("public") === "true";
  const readiness = checkIntegrationReadiness();

  if (publicOnly && isDemoModeRuntimeActive()) {
    return NextResponse.json({
      organizations: getDemoStore().organizations.filter((item) => item.status === "ACTIVE")
        .map(({ id, name, slug, shortCode, organizationType, city }) => ({
          id, name, slug, short_code: shortCode, organization_type: organizationType, city,
        })),
      mode: "demo_mock",
      simulated: true,
    });
  }

  if (publicOnly) {
    if (!readiness.supabaseConfigured) {
      return NextResponse.json({ error: "SERVICE_UNAVAILABLE", message: "The institution directory is temporarily unavailable." }, { status: 503 });
    }
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from("organizations")
      .select("id, name, slug, short_code, organization_type, city")
      .order("name");
    if (error) return NextResponse.json({ error: "PUBLIC_ORGANIZATIONS_UNAVAILABLE" }, { status: 503 });
    return NextResponse.json({ organizations: data ?? [], mode: "supabase", simulated: false }, { headers: noStore });
  }

  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (errorCode === "UNAUTHENTICATED" || !context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const archived = searchParams.get("archived") === "true";
  if (!canReadOrganizationDirectory(context) || (archived && context.primaryRole !== "SUPER_ADMIN")) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  if (context.mode === "demo_mock") {
    const organizations = getDemoStore().organizations.filter(item =>
      (item.status === "ARCHIVED") === archived &&
      authorizeAction(context, "organizations.manage", { organizationId: item.id }).allowed
    ).map(item => ({ ...item, permissions: {} }));
    return NextResponse.json({ organizations, mode: "demo_mock", simulated: true }, { headers: noStore });
  }

  if (!readiness.supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const organizations = await readOrganizations(context, archived);
  if (!organizations) return NextResponse.json({ error: "ORGANIZATIONS_QUERY_FAILED", message: "The institution directory is temporarily unavailable." }, { status: 503 });

  return NextResponse.json({
    organizations: organizations.map(toWorkspaceOrganization),
    mode: "supabase",
    simulated: false,
  }, { headers: noStore });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const canCreateOrg =
    ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) &&
    (authorizeAction(context, "organizations.create").allowed ||
      authorizeAction(context, "organizations.manage").allowed);
  if (!canCreateOrg) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Please check the highlighted organization fields.";
    return NextResponse.json({ error: "VALIDATION_ERROR", message: firstIssue, issues: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;
  const shortCode = input.shortCode.toUpperCase();
  const slug = slugify(input.name);
  if (!slug) return NextResponse.json({ error: "INVALID_ORGANIZATION_NAME", message: "Use a name containing letters or numbers." }, { status: 400 });

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    if (store.organizations.some((item) => item.shortCode.toUpperCase() === shortCode || item.slug === slug)) {
      return NextResponse.json({ error: "ORGANIZATION_EXISTS", message: "An organization with that name or short code already exists." }, { status: 409 });
    }
    const organization = {
      id: crypto.randomUUID(), ...input, shortCode, slug, status: "ACTIVE" as const, permissions: {},
    };
    store.organizations.unshift(organization);
    appendDemoAuditLog(store, {
      actorUserId: context.userId, actorRole: context.primaryRole,
      action: "ORGANIZATION_CREATED", resourceType: "organizations", resourceId: organization.id,
      details: { name: organization.name, shortCode: organization.shortCode, simulated: true },
    });
    return NextResponse.json({ mode: "demo_mock", simulated: true, organization }, { status: 201 });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("create_organization_for_super_admin", {
    p_actor_user_id: context.userId,
    p_name: input.name,
    p_slug: slug,
    p_short_code: shortCode,
    p_organization_type: input.organizationType,
    p_city: input.city,
  });
  if (error) return mapOrganizationRpcError(error.code);
  const row = databaseOrganization(data);
  if (!row) return NextResponse.json({ error: "ORGANIZATION_OPERATION_FAILED" }, { status: 500 });
  return NextResponse.json({ mode: "supabase", simulated: false, organization: toWorkspaceOrganization(row) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });

  const canManageOrg =
    ["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) &&
    authorizeAction(context, "organizations.manage", { organizationId: parsed.data.id }).allowed;
  if (!canManageOrg) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const organization = store.organizations.find((item) => item.id === parsed.data.id);
    if (!organization) return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
    const { id, ...changes } = parsed.data;
    Object.assign(organization, changes);
    appendDemoAuditLog(store, {
      actorUserId: context.userId, actorRole: context.primaryRole,
      action: "ORGANIZATION_UPDATED", resourceType: "organizations", resourceId: id,
      details: { changes, simulated: true },
    });
    return NextResponse.json({ mode: "demo_mock", simulated: true, organization });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("update_organization_for_super_admin", {
    p_actor_user_id: context.userId,
    p_organization_id: parsed.data.id,
    p_name: parsed.data.name ?? null,
    p_city: parsed.data.city ?? null,
    p_organization_type: parsed.data.organizationType ?? null,
    p_status: parsed.data.status ?? null,
  });
  if (error) return mapOrganizationRpcError(error.code);
  const row = databaseOrganization(data);
  if (!row) return NextResponse.json({ error: "ORGANIZATION_OPERATION_FAILED" }, { status: 500 });
  return NextResponse.json({ mode: "supabase", simulated: false, organization: toWorkspaceOrganization(row) });
}

export async function DELETE(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.primaryRole !== "SUPER_ADMIN" && !(context.primaryRole === "ADMIN" && authorizeAction(context, "organizations.delete").allowed)) {
    return NextResponse.json({ error: "FORBIDDEN", message: "Permanent institution deletion requires Super Admin or delegated organizations.delete authority." }, { status: 403 });
  }

  const parsed = z.object({ id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "Valid organization id is required." }, { status: 400 });
  }

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const index = store.organizations.findIndex((item) => item.id === parsed.data.id);
    if (index === -1) return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
    const org = store.organizations[index];
    if (org.status !== "ARCHIVED") {
      return NextResponse.json({ error: "ARCHIVE_REQUIRED", message: "Archive this institution first before deleting it permanently." }, { status: 409 });
    }
    const inUse =
      store.users.some((u) => u.organizationId === org.id) ||
      store.enrollments.some((e) => e.organizationId === org.id) ||
      store.batches.some((b) => b.organizationIds.includes(org.id));
    if (inUse) {
      return NextResponse.json({ error: "ORGANIZATION_IN_USE", message: "This institution has linked users, batches, or enrollments and cannot be permanently deleted." }, { status: 409 });
    }
    store.organizations.splice(index, 1);
    appendDemoAuditLog(store, {
      actorUserId: context.userId, actorRole: context.primaryRole,
      action: "ORGANIZATION_DELETED", resourceType: "organizations", resourceId: org.id,
      details: { name: org.name, shortCode: org.shortCode, simulated: true },
    });
    return NextResponse.json({ mode: "demo_mock", deleted: true, id: org.id });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.rpc("delete_organization_for_super_admin", {
    p_actor_user_id: context.userId,
    p_organization_id: parsed.data.id,
  });
  if (error) {
    if (error.message?.includes("ARCHIVE_REQUIRED")) {
      return NextResponse.json({ error: "ARCHIVE_REQUIRED", message: "Archive this institution first before deleting it permanently." }, { status: 409 });
    }
    if (error.code === "23503" || error.message?.includes("ORGANIZATION_IN_USE")) {
      return NextResponse.json({ error: "ORGANIZATION_IN_USE", message: "This institution has linked users, batches, courses, or certificates. Keep it archived instead." }, { status: 409 });
    }
    return mapOrganizationRpcError(error.code);
  }
  return NextResponse.json({ mode: "supabase", deleted: true, id: parsed.data.id });
}
