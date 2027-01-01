"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Building2, Plus, RefreshCw, Search, UserPlus } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type Organization = {
  id: string;
  name: string;
  slug: string;
  shortCode: string;
  organizationType: "UNIVERSITY" | "COLLEGE" | "INSTITUTE" | "ACADEMY" | "CORPORATE";
  city: string;
  status: "PENDING_APPROVAL" | "INFO_REQUESTED" | "ACTIVE" | "SUSPENDED" | "REJECTED" | "ARCHIVED";
  permissions: Record<string, "ALLOW" | "DENY">;
};

type Props = { mode: "demo_mock" | "supabase"; readOnly?: boolean; canDelete?: boolean; embedded?: boolean; autoOpenCreate?: boolean };

export function OrganizationsWorkspace({ mode, readOnly = false, canDelete = true, embedded = false, autoOpenCreate = false }: Props) {
  const router = useRouter();
  const request = useRef<AbortController | null>(null);
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Organization | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [organizationType, setOrganizationType] =
    useState<Organization["organizationType"]>("UNIVERSITY");
  const [city, setCity] = useState("");
  const [internalAdmin, setInternalAdmin] = useState(false);
  const [coordinatorOrgId, setCoordinatorOrgId] = useState("");
  const [coordinatorName, setCoordinatorName] = useState("");
  const [coordinatorEmail, setCoordinatorEmail] = useState("");
  const [coordinatorPhone, setCoordinatorPhone] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Organization | null>(null);
  const [deleteConfirmCode, setDeleteConfirmCode] = useState("");

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const response = await fetch(archived ? "/api/v1/organizations?archived=true" : "/api/v1/organizations", { cache: "no-store", signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load organizations.");
      if (controller.signal.aborted) return;
      setOrganizations(data.organizations);
      setErrorMsg("");
    } catch (error) {
      if (!controller.signal.aborted) setErrorMsg(error instanceof Error ? error.message : "Could not load organizations.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [archived]);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  useEffect(() => {
    if (autoOpenCreate && !readOnly) {
      edit(null);
      setErrorMsg("");
      setEditorOpen(true);
    }
  }, [autoOpenCreate, readOnly]);

  function edit(organization: Organization | null) {
    setEditing(organization);
    setName(organization?.name ?? "");
    setShortCode(organization?.shortCode ?? "");
    setCity(organization?.city ?? "");
    setOrganizationType(organization?.organizationType ?? "UNIVERSITY");
  }

  function applySaved(organization: Organization) {
    request.current?.abort();
    setLoading(false);
    setOrganizations(rows => {
      const otherRows = rows.filter(row => row.id !== organization.id);
      return (organization.status === "ARCHIVED") === archived ? [organization, ...otherRows] : otherRows;
    });
    router.refresh();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || readOnly) return;
    setBusy(true);
    setMessage("");
    setErrorMsg("");
    try {
      const response = await fetch("/api/v1/organizations", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { id: editing.id, name, organizationType, ...(city.trim() ? { city } : {}) }
          : { name, shortCode, organizationType, city }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not create organization.");
      applySaved(data.organization);
      setMessage(`${data.organization.name} was ${editing ? "updated" : "created"}.`);
      edit(null);
      setEditorOpen(false);
      if (archived && data.organization.status !== "ARCHIVED") setArchived(false);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Could not create organization.");
    } finally {
      setBusy(false);
    }
  }

  async function inviteCoordinator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setErrorMsg("");
    try {
      const response = await fetch("/api/v1/organizations/coordinator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: internalAdmin ? undefined : coordinatorOrgId,
          internalAdmin,
          fullName: coordinatorName,
          email: coordinatorEmail,
          phone: coordinatorPhone || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not invite coordinator.");
      setCoordinatorName("");
      setCoordinatorEmail("");
      setCoordinatorPhone("");
      setMessage(data.message);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Could not invite coordinator.");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(organization: Organization, status: "ACTIVE" | "SUSPENDED" | "ARCHIVED") {
    if (busy || readOnly) return;
    if (status === "ARCHIVED" && !window.confirm(`Archive ${organization.name}?`)) return;
    if (status === "ACTIVE" && organization.status === "ARCHIVED" &&
      !window.confirm(`Restore ${organization.name} to active registration?`)) return;
    setBusy(true);
    setMessage("");
    setErrorMsg("");
    try {
      const response = await fetch("/api/v1/organizations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: organization.id, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not update organization.");
      applySaved(data.organization);
      if (editing?.id === organization.id) edit(null);
      setMessage(`${data.organization.name} is ${status.toLowerCase()}.`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Could not update organization.");
    } finally {
      setBusy(false);
    }
  }

  const visible = organizations.filter((item) =>
    `${item.name} ${item.shortCode} ${item.city}`.toLowerCase().includes(search.toLowerCase())
  );
  const activeOrganizations = organizations.filter((item) => item.status === "ACTIVE");

  return (
    <div className="space-y-5">
      {!embedded ? (
        <PageHeader
          eyebrow="Platform Governance"
          title="Organization Management"
          description={readOnly ? "View institutions within your authorized scope." : "Onboard institutions and manage their access."}
          actions={!readOnly && <button type="button" disabled={busy || loading} onClick={() => { edit(null); setErrorMsg(""); setEditorOpen(true); }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]">
            <Plus aria-hidden="true" className="h-4 w-4" /> Add institution
          </button>}
          badge={
            <StatusBadge tone={mode === "supabase" ? "success" : "warning"}>
              {mode === "supabase" ? "SUPABASE DATABASE" : "PERSISTENT DEMO DATA"}
            </StatusBadge>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Partner Organizations</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Onboard universities and partner institutes, assign coordinators, and control status.
            </p>
          </div>
          {!readOnly && (
            <button type="button" disabled={busy || loading} onClick={() => { edit(null); setErrorMsg(""); setEditorOpen(true); }}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]">
              <Plus aria-hidden="true" className="h-4 w-4" /> Create organization
            </button>
          )}
        </div>
      )}

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {errorMsg && !editorOpen && (
        <AlertBanner tone="error" role="alert">
          {errorMsg}
        </AlertBanner>
      )}

      <div>
        {!readOnly && <Dialog open={editorOpen} title={editing ? "Edit institution" : "Add institution"}
          onClose={() => { if (!busy) setEditorOpen(false); }}>
          {errorMsg && <AlertBanner tone="error" role="alert">{errorMsg}</AlertBanner>}
          <form onSubmit={(event) => void save(event)} className="mt-4 space-y-3.5">
            <label className="acc-form-field">
              Organization name
              <input
                required
                minLength={3}
                maxLength={180}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="University or institute name"
              />
            </label>
            <label className="acc-form-field">
              Short code
              <input
                required
                minLength={2}
                maxLength={12}
                pattern="[A-Za-z0-9-]+"
                title="2–12 characters: letters, numbers, and hyphens (-) only"
                readOnly={!!editing}
                value={shortCode}
                onChange={(event) => setShortCode(event.target.value)}
                placeholder="UAF"
              />
              <span className="mt-1 text-[11px] font-normal text-[var(--text-muted)]">
                2–12 characters · letters, numbers, and hyphens (-) only (no underscores or spaces).
              </span>
            </label>
            <label className="acc-form-field">
              Organization type
              <select
                value={organizationType}
                onChange={(event) =>
                  setOrganizationType(event.target.value as Organization["organizationType"])
                }
              >
                {["UNIVERSITY", "COLLEGE", "INSTITUTE", "ACADEMY", "CORPORATE"].map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              City
              <input
                required={!editing}
                minLength={2}
                maxLength={100}
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="Faisalabad"
              />
            </label>
            <button
              disabled={busy}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {busy ? "Saving…" : editing ? "Save changes" : "Create organization"}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditorOpen(false)} className="text-xs font-semibold">Cancel</button>
          </form>
        </Dialog>}

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4 sm:p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <Building2 className="h-4 w-4" />
              </span>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Institutions{" "}
                <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                  {loading ? "Loading…" : errorMsg ? "" : `(${organizations.length})`}
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!readOnly && <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={archived} disabled={busy} onChange={event => {
                  setOrganizations([]);
                  setLoading(true);
                  edit(null);
                  setArchived(event.target.checked);
                }} /> Archived institutions
              </label>}
              <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  className="h-9 rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search institutions…"
                  aria-label="Search institutions"
                />
              </label>
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading || busy}
                aria-label="Refresh institutions"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3">Institution</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">Access</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visible.map((organization) => (
                  <tr key={organization.id} className="hover:bg-[var(--background)]/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[var(--text-primary)]">{organization.name}</p>
                      <p className="font-mono text-[11px] text-[var(--text-muted)]">
                        {organization.shortCode} · {organization.slug}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">
                      {organization.organizationType}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{organization.city}</td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={organization.status === "ACTIVE" ? "success" : "warning"}>
                        {organization.status}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!readOnly && (
                        <div className="flex justify-end gap-3 font-semibold text-[var(--primary-accessible)]">
                          {organization.status !== "ARCHIVED" &&
                            <button type="button" disabled={busy || loading} onClick={() => { edit(organization); setErrorMsg(""); setEditorOpen(true); }}>Edit</button>}
                          {organization.status === "ACTIVE" &&
                            <button type="button" disabled={busy || loading} onClick={() => void setStatus(organization, "SUSPENDED")}>Suspend</button>}
                          {organization.status === "SUSPENDED" &&
                            <button type="button" disabled={busy || loading} onClick={() => void setStatus(organization, "ACTIVE")}>Reactivate</button>}
                          {["ACTIVE", "SUSPENDED"].includes(organization.status) &&
                            <button type="button" disabled={busy || loading} onClick={() => void setStatus(organization, "ARCHIVED")}>Archive</button>}
                          {organization.status === "ARCHIVED" && (
                            <>
                              <button type="button" disabled={busy || loading} onClick={() => void setStatus(organization, "ACTIVE")}>Restore</button>
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={busy || loading}
                                  onClick={() => {
                                    setErrorMsg("");
                                    setDeleteConfirmCode("");
                                    setDeleteTarget(organization);
                                  }}
                                  className="text-red-600 hover:underline dark:text-red-400"
                                >
                                  Delete
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {!visible.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                      {loading ? "Loading institutions…" : errorMsg ? "Institution list unavailable." : "No institutions match this search."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {!readOnly && !archived && <Card className="p-5">
        <SectionHeader
          icon={<UserPlus className="h-4 w-4" />}
          title={internalAdmin ? "Invite an Accountio Admin" : "Invite an organization coordinator"}
          description={
            internalAdmin
              ? "The invitation grants platform operations access."
              : "The coordinator receives access strictly scoped to one institution."
          }
        />

        {mode === "supabase" && (
          <label className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={internalAdmin}
              onChange={(event) => setInternalAdmin(event.target.checked)}
              className="h-4 w-4 rounded accent-[var(--primary)]"
            />
            Invite an internal Accountio Admin
          </label>
        )}

        <form
          onSubmit={(event) => void inviteCoordinator(event)}
          className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5"
        >
          {!internalAdmin && (
            <label className="acc-form-field">
              Organization
              <select
                required
                value={coordinatorOrgId}
                onChange={(event) => setCoordinatorOrgId(event.target.value)}
              >
                <option value="">Choose an active institution</option>
                {activeOrganizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="acc-form-field">
            Full name
            <input
              required
              minLength={2}
              maxLength={255}
              value={coordinatorName}
              onChange={(event) => setCoordinatorName(event.target.value)}
              placeholder="Coordinator name"
            />
          </label>
          <label className="acc-form-field">
            Email address
            <input
              required
              type="email"
              maxLength={254}
              value={coordinatorEmail}
              onChange={(event) => setCoordinatorEmail(event.target.value)}
              placeholder="name@institution.edu"
            />
          </label>
          <label className="acc-form-field">
            Phone (optional)
            <input
              maxLength={40}
              value={coordinatorPhone}
              onChange={(event) => setCoordinatorPhone(event.target.value)}
              placeholder="+92…"
            />
          </label>
          <div className="flex items-end">
            <button
              disabled={busy || (!internalAdmin && activeOrganizations.length === 0)}
              className="h-[42px] w-full rounded-xl border border-[var(--primary)] bg-[var(--primary-soft)] px-4 text-xs font-bold text-[var(--primary-accessible)] transition hover:bg-[var(--primary)] hover:text-white disabled:opacity-50"
            >
              {busy ? "Sending…" : mode === "supabase" ? "Send invitation" : "Add coordinator"}
            </button>
          </div>
        </form>
      </Card>}

      {!readOnly && (
        <Dialog
          open={Boolean(deleteTarget)}
          onClose={() => { if (!busy) setDeleteTarget(null); }}
          title={deleteTarget ? `Permanently delete ${deleteTarget.name}` : "Delete institution"}
          description="This permanently removes the archived institution. Institutions with linked users, batches, courses, or certificates cannot be deleted."
        >
          {deleteTarget && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setErrorMsg("");
                setMessage("");
                try {
                  const res = await fetch("/api/v1/organizations", {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: deleteTarget.id }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.message ?? data.error ?? "Could not delete institution.");
                  setOrganizations((prev) => prev.filter((item) => item.id !== deleteTarget.id));
                  setMessage(`${deleteTarget.name} was permanently deleted.`);
                  setDeleteTarget(null);
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : "Could not delete institution.");
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3.5 text-xs"
            >
              {errorMsg && <AlertBanner tone="error" role="alert">{errorMsg}</AlertBanner>}
              <label className="acc-form-field">
                Type <strong>{deleteTarget.shortCode}</strong> to confirm permanent deletion
                <input
                  required
                  value={deleteConfirmCode}
                  onChange={(e) => setDeleteConfirmCode(e.target.value)}
                  placeholder={deleteTarget.shortCode}
                />
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteTarget(null)}
                  className="h-9 rounded-xl border border-[var(--border)] px-3.5 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || deleteConfirmCode.trim().toUpperCase() !== deleteTarget.shortCode.toUpperCase()}
                  className="h-9 rounded-xl bg-red-600 px-4 font-semibold text-white transition hover:bg-red-700 disabled:opacity-45"
                >
                  {busy ? "Deleting…" : "Delete permanently"}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
