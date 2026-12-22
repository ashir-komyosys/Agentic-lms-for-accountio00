"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { PromptDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type Role = {
  id: string;
  code: string;
  name: string;
  description: string;
  baseRole: string;
  permissions: string[];
  deniedPermissions: string[];
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignmentCount: number;
  totalAssignmentCount: number;
};
type User = {
  id: string;
  fullName: string;
  email: string;
  primaryRole: string;
  organizationIds: string[];
};
type Organization = { id: string; name: string; shortCode: string };
type Assignment = {
  id: string;
  customRoleId: string;
  roleName: string;
  baseRole: string | null;
  userId: string;
  userName: string;
  userEmail: string;
  organizationId: string;
  organizationName: string;
  startsAt: string;
  expiresAt: string | null;
  reason: string;
  assignedAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revocationReason: string | null;
  state: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "REVOKED" | "INACTIVE";
};
type History = {
  id: string;
  customRoleId: string;
  assignmentId: string | null;
  actorUserId: string;
  targetUserId: string | null;
  organizationId: string | null;
  action: string;
  reason: string;
  details: Record<string, unknown>;
  createdAt: string;
};
type Payload = {
  roles: Role[];
  assignments: Assignment[];
  users: User[];
  organizations: Organization[];
  baseRoles: string[];
  permissionCatalog: string[];
  history: History[];
};
type RoleDraft = {
  name: string;
  description: string;
  baseRole: string;
  permissions: string[];
  deniedPermissions: string[];
};
type Preview = {
  kind: string;
  userId?: string;
  userName?: string;
  roleName?: string;
  organizationId?: string;
  startsAt?: string;
  expiresAt?: string | null;
  scheduled?: boolean;
  effectiveBefore?: string[];
  effectiveAfter?: string[];
  activeAssignments?: number;
  affectedUsers?: number;
  changedPermissionDecisions?: number;
  newlyAllowed?: string[];
  newlyDenied?: string[];
  changes?: Array<{ permissionKey: string; before: boolean; after: boolean }>;
  impacts?: Array<{
    userId: string;
    fullName: string;
    organizationId: string;
    changes: Array<{ permissionKey: string; before: boolean; after: boolean }>;
  }>;
};

type PromptAction =
  | { kind: "duplicate_name"; role: Role }
  | { kind: "duplicate_reason"; role: Role; name: string }
  | { kind: "state"; role: Role; action: "archive" | "restore" }
  | { kind: "revoke"; assignment: Assignment };

const emptyPayload: Payload = {
  roles: [],
  assignments: [],
  users: [],
  organizations: [],
  baseRoles: [],
  permissionCatalog: [],
  history: [],
};
const roleLabel = (code: string) =>
  code
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const initialDraft: RoleDraft = {
  name: "",
  description: "",
  baseRole: "TEACHER",
  permissions: [],
  deniedPermissions: [],
};

function toIso(value: string) {
  return value ? new Date(value).toISOString() : null;
}
function localDateTime(value: Date) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function CustomRolesWorkspace({
  userName,
  userEmail,
  isDemoMode,
  embedded = false,
}: {
  userName: string;
  userEmail: string;
  isDemoMode: boolean;
  embedded?: boolean;
}) {
  const [data, setData] = useState<Payload>(emptyPayload);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [draft, setDraft] = useState<RoleDraft>(initialDraft);
  const [roleReason, setRoleReason] = useState("");
  const [rolePreview, setRolePreview] = useState<Preview | null>(null);
  const [rolePreviewSignature, setRolePreviewSignature] = useState("");
  const [assignmentRoleId, setAssignmentRoleId] = useState("");
  const [assignmentUserId, setAssignmentUserId] = useState("");
  const [assignmentOrganizationId, setAssignmentOrganizationId] = useState("");
  const [startsAt, setStartsAt] = useState(() => localDateTime(new Date()));
  const [expiresAt, setExpiresAt] = useState("");
  const [assignmentReason, setAssignmentReason] = useState("");
  const [assignmentPreview, setAssignmentPreview] = useState<Preview | null>(null);
  const [assignmentPreviewSignature, setAssignmentPreviewSignature] = useState("");
  const [promptAction, setPromptAction] = useState<PromptAction | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/permissions/custom-roles", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not load custom roles.");
      setData(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load custom roles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const roleDraftSignature = JSON.stringify(draft);
  const selectedRole = data.roles.find((role) => role.id === assignmentRoleId && !role.isArchived);
  const eligibleUsers = useMemo(
    () => data.users.filter((user) => user.primaryRole === selectedRole?.baseRole),
    [data.users, selectedRole]
  );
  const selectedUser = eligibleUsers.find((user) => user.id === assignmentUserId);
  const eligibleOrganizations = data.organizations.filter((organization) =>
    selectedUser?.organizationIds.includes(organization.id)
  );
  const hasUnrevokedAssignments = (roleId: string) =>
    data.assignments.some((assignment) => assignment.customRoleId === roleId && !assignment.revokedAt);
  const roleAssignmentSignature = JSON.stringify({
    assignmentRoleId,
    assignmentUserId,
    assignmentOrganizationId,
    startsAt,
    expiresAt,
  });

  async function send(body: Record<string, unknown>, successMessage?: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/permissions/custom-roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Custom-role action failed.");
      if (result.preview) return result;
      setMessage(successMessage ?? "Change saved to the persistent development store.");
      await load();
      return result;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Custom-role action failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function resetRoleForm() {
    setEditingId("");
    setDraft(initialDraft);
    setRoleReason("");
    setRolePreview(null);
    setRolePreviewSignature("");
  }

  function editRole(role: Role) {
    setEditingId(role.id);
    setDraft({
      name: role.name,
      description: role.description,
      baseRole: role.baseRole,
      permissions: [...role.permissions],
      deniedPermissions: [...role.deniedPermissions],
    });
    setRoleReason("");
    setRolePreview(null);
    setRolePreviewSignature("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setDecision(permissionKey: string, effect: "ALLOW" | "DENY" | "INHERIT") {
    setDraft((current) => ({
      ...current,
      permissions: current.permissions
        .filter((key) => key !== permissionKey)
        .concat(effect === "ALLOW" ? [permissionKey] : []),
      deniedPermissions: current.deniedPermissions
        .filter((key) => key !== permissionKey)
        .concat(effect === "DENY" ? [permissionKey] : []),
    }));
    setRolePreview(null);
    setRolePreviewSignature("");
  }

  async function previewRoleUpdate() {
    if (!editingId) return;
    const result = await send({ action: "preview", roleId: editingId, role: draft });
    if (result?.preview) {
      setRolePreview(result.preview);
      setRolePreviewSignature(roleDraftSignature);
      setMessage("Preview only: no role or user access changed.");
    }
  }

  async function saveRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingId && (!rolePreview || rolePreviewSignature !== roleDraftSignature)) {
      setMessage("Preview these exact role changes before saving them.");
      return;
    }
    if (roleReason.trim().length < 5) {
      setMessage("Enter a reason of at least 5 characters for the audit history.");
      return;
    }
    const result = await send(
      editingId
        ? { action: "update", roleId: editingId, role: draft, reason: roleReason }
        : { action: "create", role: draft, reason: roleReason },
      editingId
        ? "Role updated. Existing assignments use the new permissions immediately."
        : "Custom role created."
    );
    if (result) resetRoleForm();
  }

  async function handlePromptSubmit(value: string) {
    if (!promptAction) return;
    if (promptAction.kind === "duplicate_name") {
      setPromptAction({ kind: "duplicate_reason", role: promptAction.role, name: value });
      return;
    }
    if (promptAction.kind === "duplicate_reason") {
      await send(
        { action: "duplicate", roleId: promptAction.role.id, name: promptAction.name, reason: value },
        "Role duplicated without copying its assignments."
      );
      setPromptAction(null);
      return;
    }
    if (promptAction.kind === "state") {
      await send(
        { action: promptAction.action, roleId: promptAction.role.id, reason: value },
        promptAction.action === "archive"
          ? "Role archived and all current or scheduled assignments revoked."
          : "Role restored. Previous assignments remain revoked."
      );
      setPromptAction(null);
      return;
    }
    if (promptAction.kind === "revoke") {
      await send(
        { action: "revoke", assignmentId: promptAction.assignment.id, reason: value },
        "Assignment revoked."
      );
      setPromptAction(null);
    }
  }

  async function previewAssignment() {
    if (!selectedRole || !assignmentUserId || !assignmentOrganizationId || !startsAt) {
      setMessage("Select a role, user, organization and start time first.");
      return;
    }
    const starts = toIso(startsAt);
    const expires = toIso(expiresAt);
    if (!starts) return;
    const result = await send({
      action: "preview",
      roleId: selectedRole.id,
      role: {
        name: selectedRole.name,
        description: selectedRole.description,
        baseRole: selectedRole.baseRole,
        permissions: selectedRole.permissions,
        deniedPermissions: selectedRole.deniedPermissions,
      },
      userId: assignmentUserId,
      organizationId: assignmentOrganizationId,
      startsAt: starts,
      expiresAt: expires,
    });
    if (result?.preview) {
      setAssignmentPreview(result.preview);
      setAssignmentPreviewSignature(roleAssignmentSignature);
      setMessage("Assignment preview only: the account has not been changed.");
    }
  }

  async function assignRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRole || !assignmentUserId || !assignmentOrganizationId) {
      setMessage("Select a role, user and organization.");
      return;
    }
    if (!assignmentPreview || assignmentPreviewSignature !== roleAssignmentSignature) {
      setMessage("Preview this exact assignment before saving it.");
      return;
    }
    const starts = toIso(startsAt);
    const expires = toIso(expiresAt);
    if (!starts) return;
    const result = await send(
      {
        action: "assign",
        roleId: selectedRole.id,
        userId: assignmentUserId,
        organizationId: assignmentOrganizationId,
        startsAt: starts,
        expiresAt: expires,
        reason: assignmentReason,
      },
      "Custom role assigned with organization scope."
    );
    if (result) {
      setAssignmentPreview(null);
      setAssignmentPreviewSignature("");
      setAssignmentReason("");
    }
  }

  const content = (
    <div className="space-y-5">
      {!embedded && (
        <PageHeader
          eyebrow="Governance · Organization-Scoped Roles"
          title="Custom role management"
          description="Create named permission bundles for Admin, Coordinator, Teacher, or Student accounts. Assignments are tenant-scoped, optionally time-bound, and audited."
        />
      )}

        {!isDemoMode && (
          <AlertBanner tone="warning" role="alert">
            Custom-role changes are development-demo only until the Supabase role lifecycle migration is reviewed and integrated.
          </AlertBanner>
        )}
        {message && <AlertBanner tone="info">{message}</AlertBanner>}

        <AlertBanner tone="info" title="Scope and safety">
          Roles never replace a user&apos;s primary role or create Super Admin access. Every assignment must match the user&apos;s primary role and an active organization in their existing scope.
        </AlertBanner>

        <Card className="p-5">
          <SectionHeader
            title={editingId ? "Edit named role" : "Create named role"}
            description="Role denials override broader role grants within the assigned organization."
            action={
              editingId ? (
                <button
                  type="button"
                  onClick={resetRoleForm}
                  className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                >
                  Cancel editing
                </button>
              ) : undefined
            }
          />
          <form onSubmit={(event) => void saveRole(event)} className="mt-4 space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="acc-form-field">
                Role name
                <input
                  required
                  minLength={3}
                  maxLength={80}
                  value={draft.name}
                  onChange={(event) => {
                    setDraft((value) => ({ ...value, name: event.target.value }));
                    setRolePreview(null);
                    setRolePreviewSignature("");
                  }}
                  placeholder="Department Teaching Assistant"
                />
              </label>
              <label className="acc-form-field">
                Based on primary role
                <select
                  value={draft.baseRole}
                  disabled={Boolean(editingId && hasUnrevokedAssignments(editingId))}
                  onChange={(event) => {
                    setDraft((value) => ({ ...value, baseRole: event.target.value }));
                    setRolePreview(null);
                    setRolePreviewSignature("");
                  }}
                >
                  {(data.baseRoles.length
                    ? data.baseRoles
                    : ["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"]
                  ).map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="acc-form-field">
                Change reason
                <input
                  required
                  minLength={5}
                  maxLength={500}
                  value={roleReason}
                  onChange={(event) => setRoleReason(event.target.value)}
                  placeholder="Document why this authority is needed"
                />
              </label>
              <label className="acc-form-field md:col-span-3">
                Description
                <textarea
                  maxLength={500}
                  rows={2}
                  value={draft.description}
                  onChange={(event) => {
                    setDraft((value) => ({ ...value, description: event.target.value }));
                    setRolePreview(null);
                    setRolePreviewSignature("");
                  }}
                  placeholder="Purpose and intended responsibilities"
                />
              </label>
            </div>

            <div>
              <div className="mb-2.5 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">Permission decisions</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Choose Allow, Deny, or Inherit for each permission supported by the application.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                  {draft.permissions.length} allow · {draft.deniedPermissions.length} deny
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {data.permissionCatalog.map((key) => {
                  const value = draft.permissions.includes(key)
                    ? "ALLOW"
                    : draft.deniedPermissions.includes(key)
                    ? "DENY"
                    : "INHERIT";
                  return (
                    <label
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs"
                    >
                      <span className="font-mono text-[var(--text-primary)]">{key}</span>
                      <select
                        aria-label={`Decision for ${key}`}
                        value={value}
                        onChange={(event) =>
                          setDecision(key, event.target.value as "ALLOW" | "DENY" | "INHERIT")
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-semibold text-[var(--text-primary)]"
                      >
                        <option value="INHERIT">Inherit</option>
                        <option value="ALLOW">Allow</option>
                        <option value="DENY">Deny</option>
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {editingId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void previewRoleUpdate()}
                  className="rounded-xl border border-[var(--primary)]/40 px-4 py-2.5 text-xs font-bold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                >
                  Preview affected accounts
                </button>
              )}
              <button
                disabled={
                  busy ||
                  (Boolean(editingId) && (!rolePreview || rolePreviewSignature !== roleDraftSignature))
                }
                className="rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {busy ? "Saving…" : editingId ? "Save reviewed role" : "Create role"}
              </button>
            </div>
          </form>
        </Card>

        {rolePreview && (
          <Card className="border-[var(--primary)]/30 p-5 acc-animate-fade-up">
            <SectionHeader
              title="Role update impact preview"
              description="No permissions changed. Re-preview after editing any role field."
              action={
                <button
                  onClick={() => {
                    setRolePreview(null);
                    setRolePreviewSignature("");
                  }}
                  className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                >
                  Dismiss
                </button>
              }
            />
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                Active assignments <b className="tabular-nums">{rolePreview.activeAssignments}</b>
              </div>
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                Users affected <b className="tabular-nums">{rolePreview.affectedUsers}</b>
              </div>
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                Permission decisions changed{" "}
                <b className="tabular-nums">{rolePreview.changedPermissionDecisions}</b>
              </div>
            </div>
            <div className="mt-3 divide-y divide-[var(--border)]">
              {rolePreview.impacts?.map((impact) => (
                <div key={`${impact.userId}-${impact.organizationId}`} className="py-2 text-xs">
                  <b>{impact.fullName}</b>
                  <span className="text-[var(--text-muted)]">
                    {" "}
                    · {data.organizations.find((org) => org.id === impact.organizationId)?.shortCode}
                  </span>
                  <p className="mt-1 font-mono text-[var(--text-secondary)]">
                    {impact.changes
                      .map(
                        (change) =>
                          `${change.permissionKey}: ${change.before ? "Allow" : "Deny"} → ${
                            change.after ? "Allow" : "Deny"
                          }`
                      )
                      .join(" · ")}
                  </p>
                </div>
              ))}
              {!rolePreview.impacts?.length && (
                <p className="py-3 text-xs text-[var(--text-muted)]">
                  This edit causes no effective permission changes for active assignments.
                </p>
              )}
            </div>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="border-b border-[var(--border)] p-4 sm:p-5">
            <h2 className="text-sm font-bold">Named roles</h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {data.roles.filter((role) => !role.isArchived).length} active ·{" "}
              {data.roles.filter((role) => role.isArchived).length} archived
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {data.roles.map((role) => (
              <div
                key={role.id}
                className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5"
              >
                <div className="min-w-64 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm">{role.name}</b>
                    <StatusBadge tone={role.isArchived ? "neutral" : "success"}>
                      {role.isArchived ? "ARCHIVED" : roleLabel(role.baseRole)}
                    </StatusBadge>
                    <span className="text-xs text-[var(--text-muted)] tabular-nums">
                      {role.assignmentCount} active · {role.totalAssignmentCount} total assignments
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {role.description || "No description"}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    Allow: {role.permissions.join(", ") || "none"} · Deny:{" "}
                    {role.deniedPermissions.join(", ") || "none"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!role.isArchived && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => editRole(role)}
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                      >
                        Edit
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => setPromptAction({ kind: "duplicate_name", role })}
                        className="rounded-xl border border-[var(--primary)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                      >
                        Duplicate
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          setPromptAction({ kind: "state", role, action: "archive" })
                        }
                        className="rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                      >
                        Archive
                      </button>
                    </>
                  )}
                  {role.isArchived && (
                    <button
                      disabled={busy}
                      onClick={() => setPromptAction({ kind: "state", role, action: "restore" })}
                      className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      Restore
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!loading && !data.roles.length && (
              <p className="p-8 text-center text-xs text-[var(--text-muted)]">
                No named roles yet. Create a role above, then assign it within a user&apos;s existing organization scope.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <SectionHeader
            title="Assign a role"
            description="Assignments can start later and expire automatically. Only active verified accounts in their existing organization scope are eligible."
          />
          <form
            onSubmit={(event) => void assignRole(event)}
            className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
          >
            <label className="acc-form-field">
              Custom role
              <select
                required
                value={assignmentRoleId}
                onChange={(event) => {
                  setAssignmentRoleId(event.target.value);
                  setAssignmentUserId("");
                  setAssignmentOrganizationId("");
                  setAssignmentPreview(null);
                  setAssignmentPreviewSignature("");
                }}
              >
                <option value="">Select a role</option>
                {data.roles
                  .filter((role) => !role.isArchived)
                  .map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name} · {roleLabel(role.baseRole)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="acc-form-field">
              User
              <select
                required
                value={assignmentUserId}
                onChange={(event) => {
                  const user = eligibleUsers.find(
                    (candidate) => candidate.id === event.target.value
                  );
                  setAssignmentUserId(event.target.value);
                  setAssignmentOrganizationId(user?.organizationIds[0] ?? "");
                  setAssignmentPreview(null);
                  setAssignmentPreviewSignature("");
                }}
                disabled={!selectedRole}
              >
                <option value="">Select an active verified account</option>
                {eligibleUsers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName} · {user.email}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Organization scope
              <select
                required
                value={assignmentOrganizationId}
                onChange={(event) => {
                  setAssignmentOrganizationId(event.target.value);
                  setAssignmentPreview(null);
                  setAssignmentPreviewSignature("");
                }}
                disabled={!selectedUser}
              >
                <option value="">Select organization</option>
                {eligibleOrganizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.shortCode} · {organization.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Starts at
              <input
                required
                type="datetime-local"
                value={startsAt}
                onChange={(event) => {
                  setStartsAt(event.target.value);
                  setAssignmentPreview(null);
                  setAssignmentPreviewSignature("");
                }}
              />
            </label>
            <label className="acc-form-field">
              Expires at (optional)
              <input
                type="datetime-local"
                min={startsAt}
                value={expiresAt}
                onChange={(event) => {
                  setExpiresAt(event.target.value);
                  setAssignmentPreview(null);
                  setAssignmentPreviewSignature("");
                }}
              />
            </label>
            <label className="acc-form-field">
              Assignment reason
              <input
                required
                minLength={5}
                maxLength={500}
                value={assignmentReason}
                onChange={(event) => setAssignmentReason(event.target.value)}
                placeholder="Explain the operational need"
              />
            </label>
            <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-3">
              <button
                type="button"
                disabled={
                  busy || !assignmentRoleId || !assignmentUserId || !assignmentOrganizationId
                }
                onClick={() => void previewAssignment()}
                className="rounded-xl border border-[var(--primary)]/40 px-4 py-2.5 text-xs font-bold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
              >
                Preview effective access
              </button>
              <button
                disabled={
                  busy ||
                  !assignmentRoleId ||
                  !assignmentUserId ||
                  !assignmentOrganizationId ||
                  !assignmentPreview ||
                  assignmentPreviewSignature !== roleAssignmentSignature
                }
                className="rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {busy ? "Saving…" : "Assign role"}
              </button>
            </div>
          </form>
        </Card>

        {assignmentPreview && (
          <Card className="border-[var(--primary)]/30 p-5 acc-animate-fade-up">
            <SectionHeader
              title="Assignment access preview"
              description={`${assignmentPreview.userName} · ${assignmentPreview.roleName} · ${
                data.organizations.find((org) => org.id === assignmentPreview.organizationId)?.name
              }${
                assignmentPreview.scheduled
                  ? ` · Scheduled for ${new Date(assignmentPreview.startsAt ?? "").toLocaleString()}`
                  : " · Effective now"
              }`}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <StatusBadge tone="success">
                {assignmentPreview.newlyAllowed?.length ?? 0} newly allowed
              </StatusBadge>
              <StatusBadge tone="neutral">
                {assignmentPreview.newlyDenied?.length ?? 0} newly denied
              </StatusBadge>
            </div>
            <div className="mt-3 space-y-1.5 text-xs">
              <p>
                <b>Newly allowed:</b> {assignmentPreview.newlyAllowed?.join(", ") || "none"}
              </p>
              <p>
                <b>Newly denied:</b> {assignmentPreview.newlyDenied?.join(", ") || "none"}
              </p>
              <p>
                <b>Effective access after assignment:</b>{" "}
                {assignmentPreview.effectiveAfter?.join(", ") || "no permissions in this organization"}
              </p>
            </div>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="border-b border-[var(--border)] p-4 sm:p-5">
            <h2 className="text-sm font-bold">Role assignments</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Scheduled, active, expired, and revoked grants are retained for review.
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {data.assignments.map((assignment) => (
              <div
                key={assignment.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-64 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm">{assignment.userName}</b>
                    <StatusBadge
                      tone={
                        assignment.state === "ACTIVE"
                          ? "success"
                          : assignment.state === "SCHEDULED"
                          ? "neutral"
                          : "warning"
                      }
                    >
                      {assignment.state}
                    </StatusBadge>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {assignment.roleName} · {assignment.organizationName}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                    Starts {new Date(assignment.startsAt).toLocaleString()}
                    {assignment.expiresAt
                      ? ` · Expires ${new Date(assignment.expiresAt).toLocaleString()}`
                      : " · No automatic expiry"}{" "}
                    · {assignment.reason}
                  </p>
                  {assignment.revocationReason && (
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Revoked: {assignment.revocationReason}
                    </p>
                  )}
                </div>
                {assignment.state !== "REVOKED" && assignment.state !== "EXPIRED" && (
                  <button
                    disabled={busy}
                    onClick={() => setPromptAction({ kind: "revoke", assignment })}
                    className="rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
            {!loading && !data.assignments.length && (
              <p className="p-8 text-center text-xs text-[var(--text-muted)]">
                Assignments appear here after they are created.
              </p>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-[var(--border)] p-4 sm:p-5">
            <h2 className="text-sm font-bold">Role history</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Creation, edits, duplication, archive/restore, assignments, and revocations are recorded.
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {data.history.map((entry) => (
              <div key={entry.id} className="flex flex-wrap justify-between gap-2 p-3.5 text-xs">
                <span>
                  <b>{entry.action.replaceAll("_", " ")}</b> ·{" "}
                  {data.roles.find((role) => role.id === entry.customRoleId)?.name ?? "Custom role"} ·{" "}
                  {entry.reason}
                </span>
                <time className="text-[var(--text-muted)] tabular-nums">
                  {new Date(entry.createdAt).toLocaleString()}
                </time>
              </div>
            ))}
            {!loading && !data.history.length && (
              <p className="p-8 text-center text-xs text-[var(--text-muted)]">
                Governance history will appear here.
              </p>
            )}
          </div>
        </Card>

      <PromptDialog
        open={Boolean(promptAction)}
        onClose={() => setPromptAction(null)}
        onSubmit={(val) => void handlePromptSubmit(val)}
        busy={busy}
        tone={
          promptAction?.kind === "revoke" ||
          (promptAction?.kind === "state" && promptAction.action === "archive")
            ? "danger"
            : "primary"
        }
        title={
          promptAction?.kind === "duplicate_name"
            ? `Duplicate “${promptAction.role.name}”`
            : promptAction?.kind === "duplicate_reason"
            ? "Audit reason for duplication"
            : promptAction?.kind === "state"
            ? `${promptAction.action === "archive" ? "Archive" : "Restore"} “${promptAction.role.name}”`
            : promptAction?.kind === "revoke"
            ? `Revoke ${promptAction.assignment.roleName}`
            : "Confirm"
        }
        label={
          promptAction?.kind === "duplicate_name"
            ? "Name for the copied role"
            : "Audit reason"
        }
        defaultValue={
          promptAction?.kind === "duplicate_name" ? `${promptAction.role.name} Copy` : ""
        }
        minLength={promptAction?.kind === "duplicate_name" ? 3 : 5}
        confirmLabel={
          promptAction?.kind === "duplicate_name"
            ? "Next"
            : promptAction?.kind === "revoke"
            ? "Revoke assignment"
            : "Confirm"
        }
      />
    </div>
  );

  if (embedded) return content;

  return (
    <AppShell
      roleLabel="Super Admin · Custom Roles"
      roleCode="SUPER_ADMIN"
      userName={userName}
      userEmail={userEmail}
      isDemoMode={isDemoMode}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[
        { label: "Super Admin", href: "/dashboard/super-admin" },
        { label: "Permissions", href: "/dashboard/super-admin/permissions" },
        { label: "Custom Roles" },
      ]}
    >
      {content}
    </AppShell>
  );
}
