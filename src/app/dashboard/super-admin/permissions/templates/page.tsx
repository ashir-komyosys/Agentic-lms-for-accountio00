"use client";

import { useCallback, useEffect, useState } from "react";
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

type Rule = { permissionKey: string; effect: "ALLOW" | "DENY" | "INHERIT" };
type Template = {
  id: string;
  name: string;
  description: string;
  roleCode: string;
  organizationId: string | null;
  rules: Rule[];
  isArchived: boolean;
  updatedAt: string;
};
type ChangeSet = {
  id: string;
  templateId: string;
  roleCode: string;
  organizationId: string | null;
  affectedPermissionKeys: string[];
  reason: string;
  createdAt: string;
  rolledBackAt: string | null;
};
type Preview = {
  accountCount: number;
  accountsWithChanges: number;
  changedPermissionCount: number;
  unchangedAccountCount: number;
  impacts: Array<{
    userId: string;
    fullName: string;
    email: string;
    organizationId: string | null;
    changedPermissionCount: number;
    changes: Array<{ permissionKey: string; before: boolean; after: boolean }>;
  }>;
};
type Payload = {
  templates: Template[];
  organizations: Array<{ id: string; name: string; shortCode: string }>;
  changeSets: ChangeSet[];
};
const roles = ["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT", "CUSTOM"];

export default function PermissionTemplatesPage() {
  const [data, setData] = useState<Payload>({
    templates: [],
    organizations: [],
    changeSets: [],
  });
  const [viewer, setViewer] = useState({ fullName: "Platform Owner", email: "", isDemoMode: false });
  const [demoOnlyUnavailable, setDemoOnlyUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [roleCode, setRoleCode] = useState("TEACHER");
  const [organizationId, setOrganizationId] = useState("");
  const [rulesText, setRulesText] = useState(
    "courses.publish=ALLOW\nschedules.manage=ALLOW\nattendance.start=ALLOW\nreports.export=DENY"
  );
  const [editingId, setEditingId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [promptTarget, setPromptTarget] = useState<
    | { kind: "apply"; template: Template }
    | { kind: "rollback"; changeSet: ChangeSet }
    | null
  >(null);

  useEffect(() => {
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((session) => {
        if (session?.user) {
          setViewer({
            fullName: session.user.fullName || "Platform Owner",
            email: session.user.email || "",
            isDemoMode: session.mode === "demo_mock",
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/permissions/templates", { cache: "no-store" });
      const result = await response.json();
      if (response.status === 501 || result.error === "DEMO_ONLY") {
        setDemoOnlyUnavailable(true);
        setData({ templates: [], organizations: [], changeSets: [] });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not load templates.");
      setDemoOnlyUnavailable(false);
      setData(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load templates.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function parseRules(): Rule[] {
    const rules = rulesText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const match = line.match(
          /^([a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+)\s*=\s*(ALLOW|DENY|INHERIT)$/i
        );
        if (!match) {
          throw new Error(
            `Invalid rule: ${line}. Use permission.key=ALLOW, DENY, or INHERIT.`
          );
        }
        return { permissionKey: match[1], effect: match[2].toUpperCase() as Rule["effect"] };
      });
    if (!rules.length) throw new Error("Add at least one permission rule.");
    if (new Set(rules.map((item) => item.permissionKey)).size !== rules.length) {
      throw new Error("Each permission key can appear only once.");
    }
    return rules;
  }

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/permissions/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message ?? result.error ?? "Permission template action failed.");
      }
      if (result.preview) setPreview(result.preview);
      else setMessage("Permission template change saved to the persistent demo store.");
      await load();
      return result;
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Permission template action failed."
      );
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const template = {
        name,
        description,
        roleCode,
        organizationId: organizationId || null,
        rules: parseRules(),
      };
      const result = await send(
        editingId ? { action: "update", templateId: editingId, template } : { action: "create", template }
      );
      if (result) {
        setEditingId("");
        setName("");
        setDescription("");
        setMessage(editingId ? "Template updated." : "Template created.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Check the permission rules.");
    }
  }

  function edit(item: Template) {
    setEditingId(item.id);
    setName(item.name);
    setDescription(item.description);
    setRoleCode(item.roleCode);
    setOrganizationId(item.organizationId ?? "");
    setRulesText(item.rules.map((rule) => `${rule.permissionKey}=${rule.effect}`).join("\n"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <AppShell
      roleLabel="Super Admin · Permission Templates"
      roleCode="SUPER_ADMIN"
      userName={viewer.fullName}
      userEmail={viewer.email}
      isDemoMode={viewer.isDemoMode}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[
        { label: "Super Admin", href: "/dashboard/super-admin" },
        { label: "Permissions", href: "/dashboard/super-admin/permissions" },
        { label: "Templates" },
      ]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow={viewer.isDemoMode ? "Governance · Persistent Demo Controls" : "Governance · Permission Templates"}
          title="Permission templates"
          description="Define reusable role access bundles, preview their account-level effect, apply with an audit record, and roll back safely."
        />

        {demoOnlyUnavailable && (
          <AlertBanner tone="warning" role="alert">
            Permission templates are currently available in development demo mode only. Use Academic Permissions on the Permission Simulator page for live Supabase Super Admin overrides.
          </AlertBanner>
        )}
        {message && <AlertBanner tone="info">{message}</AlertBanner>}

        {!demoOnlyUnavailable && (<><Card className="p-5">
          <SectionHeader title={editingId ? "Edit template" : "Create template"} />
          <form
            onSubmit={(event) => void save(event)}
            className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4"
          >
            <label className="acc-form-field">
              Template name
              <input
                required
                minLength={3}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="acc-form-field">
              Role
              <select value={roleCode} onChange={(event) => setRoleCode(event.target.value)}>
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {role.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Scope
              <select
                value={organizationId}
                onChange={(event) => setOrganizationId(event.target.value)}
              >
                <option value="">All organizations</option>
                {data.organizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.shortCode} · {organization.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Description
              <input
                maxLength={500}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label className="acc-form-field md:col-span-2 xl:col-span-3">
              <span>
                Permission rules{" "}
                <span className="font-normal text-[var(--text-muted)]">
                  (one per line: permission.key=ALLOW, DENY, or INHERIT)
                </span>
              </span>
              <textarea
                required
                rows={5}
                value={rulesText}
                onChange={(event) => setRulesText(event.target.value)}
                className="font-mono text-xs"
              />
            </label>
            <div className="flex items-end gap-2">
              <button
                disabled={busy}
                className="h-[42px] rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                {busy ? "Saving…" : editingId ? "Save changes" : "Create template"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => setEditingId("")}
                  className="h-[42px] rounded-xl border border-[var(--border)] px-3 text-xs font-semibold"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </Card>

        {preview && (
          <Card className="border-[var(--primary)]/30 p-5 acc-animate-fade-up">
            <SectionHeader
              title="Impact preview"
              description="No permissions changed during preview."
              action={
                <button
                  onClick={() => setPreview(null)}
                  className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                >
                  Dismiss
                </button>
              }
            />
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                Accounts in scope <b className="tabular-nums">{preview.accountCount}</b>
              </div>
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                Accounts changed <b className="tabular-nums">{preview.accountsWithChanges}</b>
              </div>
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                Decisions changed <b className="tabular-nums">{preview.changedPermissionCount}</b>
              </div>
              <div className="rounded-xl bg-[var(--background)] p-3 text-xs">
                No effective change <b className="tabular-nums">{preview.unchangedAccountCount}</b>
              </div>
            </div>
            <div className="mt-3 divide-y divide-[var(--border)]">
              {preview.impacts
                .filter((item) => item.changedPermissionCount)
                .slice(0, 20)
                .map((item) => (
                  <div key={item.userId} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
                    <b>
                      {item.fullName} · {item.email}
                    </b>
                    <span className="font-mono text-[var(--text-secondary)]">
                      {item.changes
                        .map(
                          (change) =>
                            `${change.permissionKey}: ${change.before ? "ALLOW" : "DENY"} → ${
                              change.after ? "ALLOW" : "DENY"
                            }`
                        )
                        .join("; ")}
                    </span>
                  </div>
                ))}
            </div>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="border-b border-[var(--border)] p-4 sm:p-5">
            <h2 className="text-sm font-bold">Saved templates</h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {data.templates.length} active templates · Super Admin only
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {data.templates.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
              >
                <div className="min-w-60 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm">{item.name}</b>
                    <StatusBadge tone="neutral">{item.roleCode.replaceAll("_", " ")}</StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {item.description || "No description"} ·{" "}
                    {item.organizationId
                      ? data.organizations.find((org) => org.id === item.organizationId)?.shortCode ??
                        "Organization"
                      : "All organizations"}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {item.rules.map((rule) => `${rule.permissionKey}=${rule.effect}`).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={busy}
                    onClick={() => edit(item)}
                    className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                  >
                    Edit
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void send({ action: "preview", templateId: item.id })}
                    className="rounded-xl border border-[var(--primary)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                  >
                    Preview impact
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => setPromptTarget({ kind: "apply", template: item })}
                    className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                  >
                    Apply
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void send({ action: "archive", templateId: item.id })}
                    className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                  >
                    Archive
                  </button>
                </div>
              </div>
            ))}
            {!loading && !data.templates.length && (
              <p className="p-8 text-center text-xs text-[var(--text-muted)]">
                No templates yet. Create one above.
              </p>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-[var(--border)] p-4 sm:p-5">
            <h2 className="text-sm font-bold">Permission change history</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Rollback preserves prior history and refuses to overwrite later changes to the same permission keys.
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {data.changeSets.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <b className="text-sm">
                    {data.templates.find((template) => template.id === item.templateId)?.name ??
                      "Permission template"}
                  </b>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {item.roleCode.replaceAll("_", " ")} ·{" "}
                    {item.organizationId ? "Organization scope" : "Global scope"} ·{" "}
                    {item.affectedPermissionKeys.length} keys · {item.reason}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    Applied {new Date(item.createdAt).toLocaleString()}
                    {item.rolledBackAt
                      ? ` · Rolled back ${new Date(item.rolledBackAt).toLocaleString()}`
                      : ""}
                  </p>
                </div>
                {item.rolledBackAt ? (
                  <StatusBadge tone="neutral">ROLLED BACK</StatusBadge>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => setPromptTarget({ kind: "rollback", changeSet: item })}
                    className="rounded-xl border border-[var(--danger)]/30 px-3 py-1.5 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                  >
                    Rollback
                  </button>
                )}
              </div>
            ))}
            {!data.changeSets.length && (
              <p className="p-8 text-center text-xs text-[var(--text-muted)]">
                Template applications will appear here.
              </p>
            )}
          </div>
        </Card></>)}
      </div>

      <PromptDialog
        open={Boolean(promptTarget)}
        onClose={() => setPromptTarget(null)}
        onSubmit={(reason) => {
          if (!promptTarget) return;
          if (promptTarget.kind === "apply") {
            void send({ action: "apply", templateId: promptTarget.template.id, reason });
          } else {
            void send({ action: "rollback", changeSetId: promptTarget.changeSet.id, reason });
          }
          setPromptTarget(null);
        }}
        busy={busy}
        tone={promptTarget?.kind === "rollback" ? "danger" : "primary"}
        title={
          promptTarget?.kind === "apply"
            ? `Apply “${promptTarget.template.name}”`
            : "Rollback permission change"
        }
        label="Audit reason (minimum 5 characters)"
        minLength={5}
        confirmLabel={promptTarget?.kind === "apply" ? "Apply template" : "Confirm rollback"}
      />
    </AppShell>
  );
}
