"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { Card, StatusBadge } from "@/components/ui/primitives";

type Role = {
  id: string; code: string; name: string; description: string; baseRole: string;
  permissions: string[]; deniedPermissions: string[]; isArchived: boolean; archivedAt: string | null;
  createdAt: string; updatedAt: string; assignmentCount: number; totalAssignmentCount: number;
};
type User = { id: string; fullName: string; email: string; primaryRole: string; organizationIds: string[] };
type Organization = { id: string; name: string; shortCode: string };
type Assignment = {
  id: string; customRoleId: string; roleName: string; baseRole: string | null; userId: string; userName: string;
  userEmail: string; organizationId: string; organizationName: string; startsAt: string; expiresAt: string | null;
  reason: string; assignedAt: string; revokedAt: string | null; revokedBy: string | null;
  revocationReason: string | null; state: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "REVOKED" | "INACTIVE";
};
type History = { id: string; customRoleId: string; assignmentId: string | null; actorUserId: string; targetUserId: string | null; organizationId: string | null; action: string; reason: string; details: Record<string, unknown>; createdAt: string };
type Payload = { roles: Role[]; assignments: Assignment[]; users: User[]; organizations: Organization[]; baseRoles: string[]; permissionCatalog: string[]; history: History[] };
type RoleDraft = { name: string; description: string; baseRole: string; permissions: string[]; deniedPermissions: string[] };
type Preview = { kind: string; userId?: string; userName?: string; roleName?: string; organizationId?: string; startsAt?: string; expiresAt?: string | null; scheduled?: boolean; effectiveBefore?: string[]; effectiveAfter?: string[]; activeAssignments?: number; affectedUsers?: number; changedPermissionDecisions?: number; newlyAllowed?: string[]; newlyDenied?: string[]; changes?: Array<{ permissionKey: string; before: boolean; after: boolean }>; impacts?: Array<{ userId: string; fullName: string; organizationId: string; changes: Array<{ permissionKey: string; before: boolean; after: boolean }> }> };

const emptyPayload: Payload = { roles: [], assignments: [], users: [], organizations: [], baseRoles: [], permissionCatalog: [], history: [] };
const roleLabel = (code: string) => code.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const initialDraft: RoleDraft = { name: "", description: "", baseRole: "TEACHER", permissions: [], deniedPermissions: [] };

function toIso(value: string) { return value ? new Date(value).toISOString() : null; }
function localDateTime(value: Date) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function CustomRolesWorkspace({ userName, userEmail, isDemoMode }: { userName: string; userEmail: string; isDemoMode: boolean }) {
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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/permissions/custom-roles", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not load custom roles.");
      setData(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load custom roles.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const roleDraftSignature = JSON.stringify(draft);
  const selectedRole = data.roles.find((role) => role.id === assignmentRoleId && !role.isArchived);
  const eligibleUsers = useMemo(() => data.users.filter((user) => user.primaryRole === selectedRole?.baseRole), [data.users, selectedRole]);
  const selectedUser = eligibleUsers.find((user) => user.id === assignmentUserId);
  const eligibleOrganizations = data.organizations.filter((organization) => selectedUser?.organizationIds.includes(organization.id));
  const hasUnrevokedAssignments = (roleId: string) => data.assignments.some((assignment) => assignment.customRoleId === roleId && !assignment.revokedAt);
  const roleAssignmentSignature = JSON.stringify({ assignmentRoleId, assignmentUserId, assignmentOrganizationId, startsAt, expiresAt });

  async function send(body: Record<string, unknown>, successMessage?: string) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/v1/permissions/custom-roles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Custom-role action failed.");
      if (result.preview) return result;
      setMessage(successMessage ?? "Change saved to the persistent development store.");
      await load();
      return result;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Custom-role action failed.");
      return null;
    } finally { setBusy(false); }
  }

  function resetRoleForm() {
    setEditingId(""); setDraft(initialDraft); setRoleReason(""); setRolePreview(null); setRolePreviewSignature("");
  }
  function editRole(role: Role) {
    setEditingId(role.id);
    setDraft({ name: role.name, description: role.description, baseRole: role.baseRole, permissions: [...role.permissions], deniedPermissions: [...role.deniedPermissions] });
    setRoleReason(""); setRolePreview(null); setRolePreviewSignature("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function setDecision(permissionKey: string, effect: "ALLOW" | "DENY" | "INHERIT") {
    setDraft((current) => ({
      ...current,
      permissions: current.permissions.filter((key) => key !== permissionKey).concat(effect === "ALLOW" ? [permissionKey] : []),
      deniedPermissions: current.deniedPermissions.filter((key) => key !== permissionKey).concat(effect === "DENY" ? [permissionKey] : []),
    }));
    setRolePreview(null);
    setRolePreviewSignature("");
  }
  async function previewRoleUpdate() {
    if (!editingId) return;
    const result = await send({ action: "preview", roleId: editingId, role: draft });
    if (result?.preview) { setRolePreview(result.preview); setRolePreviewSignature(roleDraftSignature); setMessage("Preview only: no role or user access changed."); }
  }
  async function saveRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingId && (!rolePreview || rolePreviewSignature !== roleDraftSignature)) { setMessage("Preview these exact role changes before saving them."); return; }
    if (roleReason.trim().length < 5) { setMessage("Enter a reason of at least 5 characters for the audit history."); return; }
    const result = await send(editingId ? { action: "update", roleId: editingId, role: draft, reason: roleReason } : { action: "create", role: draft, reason: roleReason }, editingId ? "Role updated. Existing assignments use the new permissions immediately." : "Custom role created.");
    if (result) resetRoleForm();
  }
  async function duplicateRole(role: Role) {
    const name = window.prompt(`Name for the copy of “${role.name}”:`, `${role.name} Copy`)?.trim();
    if (!name) return;
    const reason = window.prompt("Reason for duplicating this role (minimum 5 characters):")?.trim();
    if (!reason || reason.length < 5) return;
    await send({ action: "duplicate", roleId: role.id, name, reason }, "Role duplicated without copying its assignments.");
  }
  async function changeRoleState(role: Role, action: "archive" | "restore") {
    const reason = window.prompt(`${action === "archive" ? "Archive" : "Restore"} “${role.name}” (minimum 5 characters):`)?.trim();
    if (!reason || reason.length < 5) return;
    await send({ action, roleId: role.id, reason }, action === "archive" ? "Role archived and all current or scheduled assignments revoked." : "Role restored. Previous assignments remain revoked.");
  }
  async function previewAssignment() {
    if (!selectedRole || !assignmentUserId || !assignmentOrganizationId || !startsAt) { setMessage("Select a role, user, organization and start time first."); return; }
    const starts = toIso(startsAt);
    const expires = toIso(expiresAt);
    if (!starts) return;
    const result = await send({ action: "preview", roleId: selectedRole.id, role: { name: selectedRole.name, description: selectedRole.description, baseRole: selectedRole.baseRole, permissions: selectedRole.permissions, deniedPermissions: selectedRole.deniedPermissions }, userId: assignmentUserId, organizationId: assignmentOrganizationId, startsAt: starts, expiresAt: expires });
    if (result?.preview) { setAssignmentPreview(result.preview); setAssignmentPreviewSignature(roleAssignmentSignature); setMessage("Assignment preview only: the account has not been changed."); }
  }
  async function assignRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRole || !assignmentUserId || !assignmentOrganizationId) { setMessage("Select a role, user and organization."); return; }
    if (!assignmentPreview || assignmentPreviewSignature !== roleAssignmentSignature) { setMessage("Preview this exact assignment before saving it."); return; }
    const starts = toIso(startsAt); const expires = toIso(expiresAt);
    if (!starts) return;
    const result = await send({ action: "assign", roleId: selectedRole.id, userId: assignmentUserId, organizationId: assignmentOrganizationId, startsAt: starts, expiresAt: expires, reason: assignmentReason }, "Custom role assigned with organization scope.");
    if (result) { setAssignmentPreview(null); setAssignmentPreviewSignature(""); setAssignmentReason(""); }
  }
  async function revokeAssignment(assignment: Assignment) {
    const reason = window.prompt(`Reason for revoking ${assignment.roleName} from ${assignment.userName} (minimum 5 characters):`)?.trim();
    if (!reason || reason.length < 5) return;
    await send({ action: "revoke", assignmentId: assignment.id, reason }, "Assignment revoked.");
  }

  return <AppShell roleLabel="Super Admin · Custom Roles" roleCode="SUPER_ADMIN" userName={userName} userEmail={userEmail} isDemoMode={isDemoMode} navGroups={SUPER_ADMIN_NAV} breadcrumbs={[{ label: "Super Admin", href: "/dashboard/super-admin" }, { label: "Permissions", href: "/dashboard/super-admin/permissions" }, { label: "Custom Roles" }]}>
    <div className="space-y-5">
      <header><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Governance · organization-scoped demo roles</p><h1 className="mt-1 text-2xl font-extrabold">Custom role management</h1><p className="mt-1 max-w-4xl text-sm text-slate-600">Create named permission bundles for existing Admin, Organization Coordinator, Teacher or Student accounts. Each assignment is tenant-scoped, time-bound if needed, visible in the audit trail, and evaluated through the existing deny-by-default permission engine.</p></header>
      {!isDemoMode && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Custom-role changes are development-demo only until the Supabase role lifecycle migration is reviewed and integrated.</p>}
      {message && <p role="status" className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-950">{message}</p>}
      <Card className="border-orange-200 bg-orange-50/60 p-4 text-sm text-slate-700"><b className="text-slate-900">Scope and safety:</b> roles never replace a user’s primary role or create Super Admin access. Every assignment must match the user’s primary role and an active organization in the user’s existing scope. Teacher batch and student enrollment checks remain in force. Course-level custom assignment scopes are not enabled in the current schema.</Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">{editingId ? "Edit named role" : "Create named role"}</h2><p className="mt-1 text-xs text-slate-500">Role denials override that user’s broader role grants within the assigned organization.</p></div>{editingId && <button type="button" onClick={resetRoleForm} className="rounded-lg border px-3 py-2 text-xs font-semibold">Cancel editing</button>}</div>
        <form onSubmit={(event) => void saveRole(event)} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-xs font-semibold">Role name<input required minLength={3} maxLength={80} value={draft.name} onChange={(event) => { setDraft((value) => ({ ...value, name: event.target.value })); setRolePreview(null); setRolePreviewSignature(""); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" placeholder="Department Teaching Assistant" /></label>
            <label className="text-xs font-semibold">Based on primary role<select value={draft.baseRole} disabled={Boolean(editingId && hasUnrevokedAssignments(editingId))} onChange={(event) => { setDraft((value) => ({ ...value, baseRole: event.target.value })); setRolePreview(null); setRolePreviewSignature(""); }} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal">{(data.baseRoles.length ? data.baseRoles : ["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"]).map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select></label>
            <label className="text-xs font-semibold">Change reason<input required minLength={5} maxLength={500} value={roleReason} onChange={(event) => setRoleReason(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" placeholder="Document why this authority is needed" /></label>
            <label className="text-xs font-semibold md:col-span-3">Description<textarea maxLength={500} rows={2} value={draft.description} onChange={(event) => { setDraft((value) => ({ ...value, description: event.target.value })); setRolePreview(null); setRolePreviewSignature(""); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" placeholder="Purpose and intended responsibilities" /></label>
          </div>
          <div><div className="mb-2 flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-bold">Permission decisions</h3><p className="text-xs text-slate-500">Choose Allow, Deny or Inherit for each permission supported by the current application.</p></div><span className="text-xs text-slate-500">{draft.permissions.length} allow · {draft.deniedPermissions.length} deny</span></div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{data.permissionCatalog.map((key) => {
              const value = draft.permissions.includes(key) ? "ALLOW" : draft.deniedPermissions.includes(key) ? "DENY" : "INHERIT";
              return <label key={key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><span className="font-mono text-slate-700">{key}</span><select aria-label={`Decision for ${key}`} value={value} onChange={(event) => setDecision(key, event.target.value as "ALLOW" | "DENY" | "INHERIT")} className="rounded-md border bg-white px-2 py-1 font-semibold"><option value="INHERIT">Inherit</option><option value="ALLOW">Allow</option><option value="DENY">Deny</option></select></label>;
            })}</div>
          </div>
          <div className="flex flex-wrap gap-2">{editingId && <button type="button" disabled={busy} onClick={() => void previewRoleUpdate()} className="rounded-lg border border-orange-300 px-4 py-2.5 text-sm font-bold text-[#B9470C]">Preview affected accounts</button>}<button disabled={busy || (Boolean(editingId) && (!rolePreview || rolePreviewSignature !== roleDraftSignature))} className="rounded-lg bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white">{busy ? "Saving…" : editingId ? "Save reviewed role" : "Create role"}</button></div>
        </form>
      </Card>

      {rolePreview && <Card className="border-orange-200 p-5"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-bold">Role update impact preview</h2><p className="text-xs text-slate-500">No permissions changed. Re-preview after editing any role field.</p></div><button onClick={() => { setRolePreview(null); setRolePreviewSignature(""); }} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Dismiss</button></div><div className="mt-3 grid gap-2 sm:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3 text-sm">Active assignments <b>{rolePreview.activeAssignments}</b></div><div className="rounded-lg bg-slate-50 p-3 text-sm">Users affected <b>{rolePreview.affectedUsers}</b></div><div className="rounded-lg bg-slate-50 p-3 text-sm">Permission decisions changed <b>{rolePreview.changedPermissionDecisions}</b></div></div><div className="mt-3 divide-y">{rolePreview.impacts?.map((impact) => <div key={`${impact.userId}-${impact.organizationId}`} className="py-2 text-xs"><b>{impact.fullName}</b><span className="text-slate-500"> · {data.organizations.find((org) => org.id === impact.organizationId)?.shortCode}</span><p className="mt-1 font-mono text-slate-600">{impact.changes.map((change) => `${change.permissionKey}: ${change.before ? "Allow" : "Deny"} → ${change.after ? "Allow" : "Deny"}`).join(" · ")}</p></div>)}{!rolePreview.impacts?.length && <p className="py-3 text-xs text-slate-500">This edit causes no effective permission changes for active assignments.</p>}</div></Card>}

      <Card className="overflow-hidden"><div className="border-b p-4"><h2 className="font-bold">Named roles</h2><p className="text-xs text-slate-500">{data.roles.filter((role) => !role.isArchived).length} active · {data.roles.filter((role) => role.isArchived).length} archived · changes are saved to local persistent demo data</p></div><div className="divide-y">{data.roles.map((role) => <div key={role.id} className="flex flex-wrap items-start justify-between gap-3 p-4"><div className="min-w-64 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="text-sm">{role.name}</b><StatusBadge tone={role.isArchived ? "neutral" : "success"}>{role.isArchived ? "ARCHIVED" : roleLabel(role.baseRole)}</StatusBadge><span className="text-xs text-slate-500">{role.assignmentCount} active · {role.totalAssignmentCount} total assignments</span></div><p className="mt-1 text-xs text-slate-600">{role.description || "No description"}</p><p className="mt-1 font-mono text-[11px] text-slate-500">Allow: {role.permissions.join(", ") || "none"} · Deny: {role.deniedPermissions.join(", ") || "none"}</p></div><div className="flex flex-wrap gap-2">{!role.isArchived && <><button disabled={busy} onClick={() => editRole(role)} className="rounded-lg border px-3 py-2 text-xs font-bold">Edit</button><button disabled={busy} onClick={() => void duplicateRole(role)} className="rounded-lg border border-orange-200 px-3 py-2 text-xs font-bold text-[#C94709]">Duplicate</button><button disabled={busy} onClick={() => void changeRoleState(role, "archive")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Archive</button></>}{role.isArchived && <button disabled={busy} onClick={() => void changeRoleState(role, "restore")} className="rounded-lg border px-3 py-2 text-xs font-bold">Restore</button>}</div></div>)}{!loading && !data.roles.length && <p className="p-8 text-center text-sm text-slate-500">No named roles yet. Create a role above, then assign it within a user’s existing organization scope.</p>}</div></Card>

      <Card className="p-5"><div><h2 className="font-bold">Assign a role</h2><p className="mt-1 text-xs text-slate-500">Assignments can start later and expire automatically when evaluated. Only active verified accounts in their existing organization scope are eligible.</p></div><form onSubmit={(event) => void assignRole(event)} className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <label className="text-xs font-semibold">Custom role<select required value={assignmentRoleId} onChange={(event) => { setAssignmentRoleId(event.target.value); setAssignmentUserId(""); setAssignmentOrganizationId(""); setAssignmentPreview(null); setAssignmentPreviewSignature(""); }} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="">Select a role</option>{data.roles.filter((role) => !role.isArchived).map((role) => <option key={role.id} value={role.id}>{role.name} · {roleLabel(role.baseRole)}</option>)}</select></label>
        <label className="text-xs font-semibold">User<select required value={assignmentUserId} onChange={(event) => { const user = eligibleUsers.find((candidate) => candidate.id === event.target.value); setAssignmentUserId(event.target.value); setAssignmentOrganizationId(user?.organizationIds[0] ?? ""); setAssignmentPreview(null); setAssignmentPreviewSignature(""); }} disabled={!selectedRole} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="">Select an active verified account</option>{eligibleUsers.map((user) => <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>)}</select></label>
        <label className="text-xs font-semibold">Organization scope<select required value={assignmentOrganizationId} onChange={(event) => { setAssignmentOrganizationId(event.target.value); setAssignmentPreview(null); setAssignmentPreviewSignature(""); }} disabled={!selectedUser} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="">Select organization</option>{eligibleOrganizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.shortCode} · {organization.name}</option>)}</select></label>
        <label className="text-xs font-semibold">Starts at<input required type="datetime-local" value={startsAt} onChange={(event) => { setStartsAt(event.target.value); setAssignmentPreview(null); setAssignmentPreviewSignature(""); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label>
        <label className="text-xs font-semibold">Expires at (optional)<input type="datetime-local" min={startsAt} value={expiresAt} onChange={(event) => { setExpiresAt(event.target.value); setAssignmentPreview(null); setAssignmentPreviewSignature(""); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label>
        <label className="text-xs font-semibold">Assignment reason<input required minLength={5} maxLength={500} value={assignmentReason} onChange={(event) => setAssignmentReason(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal" placeholder="Explain the operational need" /></label>
        <div className="flex flex-wrap gap-2 md:col-span-2 xl:col-span-3"><button type="button" disabled={busy || !assignmentRoleId || !assignmentUserId || !assignmentOrganizationId} onClick={() => void previewAssignment()} className="rounded-lg border border-orange-300 px-4 py-2.5 text-sm font-bold text-[#B9470C]">Preview effective access</button><button disabled={busy || !assignmentRoleId || !assignmentUserId || !assignmentOrganizationId || !assignmentPreview || assignmentPreviewSignature !== roleAssignmentSignature} className="rounded-lg bg-[#EA5003] px-4 py-2.5 text-sm font-bold text-white">{busy ? "Saving…" : "Assign role"}</button></div>
      </form></Card>

      {assignmentPreview && <Card className="border-orange-200 p-5"><div><h2 className="font-bold">Assignment access preview</h2><p className="text-xs text-slate-500">{assignmentPreview.userName} · {assignmentPreview.roleName} · {data.organizations.find((org) => org.id === assignmentPreview.organizationId)?.name}{assignmentPreview.scheduled ? ` · Scheduled for ${new Date(assignmentPreview.startsAt ?? "").toLocaleString()}` : " · Effective now"}</p></div><div className="mt-3 flex flex-wrap gap-2"><StatusBadge tone="success">{assignmentPreview.newlyAllowed?.length ?? 0} newly allowed</StatusBadge><StatusBadge tone="neutral">{assignmentPreview.newlyDenied?.length ?? 0} newly denied</StatusBadge></div><div className="mt-3 space-y-2 text-xs"><p><b>Newly allowed:</b> {assignmentPreview.newlyAllowed?.join(", ") || "none"}</p><p><b>Newly denied:</b> {assignmentPreview.newlyDenied?.join(", ") || "none"}</p><p><b>Effective access after assignment:</b> {assignmentPreview.effectiveAfter?.join(", ") || "no permissions in this organization"}</p></div></Card>}

      <Card className="overflow-hidden"><div className="border-b p-4"><h2 className="font-bold">Role assignments</h2><p className="text-xs text-slate-500">Scheduled, active, expired and revoked grants are retained for review.</p></div><div className="divide-y">{data.assignments.map((assignment) => <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-64 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="text-sm">{assignment.userName}</b><StatusBadge tone={assignment.state === "ACTIVE" ? "success" : assignment.state === "SCHEDULED" ? "neutral" : "warning"}>{assignment.state}</StatusBadge><span className="text-xs text-slate-600">{assignment.roleName} · {assignment.organizationName}</span></div><p className="mt-1 text-xs text-slate-500">Starts {new Date(assignment.startsAt).toLocaleString()}{assignment.expiresAt ? ` · Expires ${new Date(assignment.expiresAt).toLocaleString()}` : " · No automatic expiry"} · {assignment.reason}</p>{assignment.revocationReason && <p className="mt-1 text-xs text-slate-500">Revoked: {assignment.revocationReason}</p>}</div>{assignment.state !== "REVOKED" && assignment.state !== "EXPIRED" && <button disabled={busy} onClick={() => void revokeAssignment(assignment)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Revoke</button>}</div>)}{!loading && !data.assignments.length && <p className="p-8 text-center text-sm text-slate-500">Assignments appear here after they are created.</p>}</div></Card>

      <Card className="overflow-hidden"><div className="border-b p-4"><h2 className="font-bold">Role history</h2><p className="text-xs text-slate-500">Creation, edits, duplication, archive/restore, assignments and revocations are recorded.</p></div><div className="divide-y">{data.history.map((entry) => <div key={entry.id} className="flex flex-wrap justify-between gap-2 p-3 text-xs"><span><b>{entry.action.replaceAll("_", " ")}</b> · {data.roles.find((role) => role.id === entry.customRoleId)?.name ?? "Custom role"} · {entry.reason}</span><time className="text-slate-500">{new Date(entry.createdAt).toLocaleString()}</time></div>)}{!loading && !data.history.length && <p className="p-8 text-center text-sm text-slate-500">Governance history will appear here.</p>}</div></Card>
    </div>
  </AppShell>;
}
