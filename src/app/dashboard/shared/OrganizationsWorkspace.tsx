"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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

type Props = { mode: "demo_mock" | "supabase" };

export function OrganizationsWorkspace({ mode }: Props) {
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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/organizations", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not load organizations.");
      setOrganizations(data.organizations);
      setErrorMsg("");
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Could not load organizations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setErrorMsg("");
    try {
      const response = await fetch("/api/v1/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, shortCode, organizationType, city }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not create organization.");
      setName("");
      setShortCode("");
      setCity("");
      setMessage(
        `${data.organization.name} is now available in ${
          mode === "supabase" ? "Supabase" : "development demo data"
        }.`
      );
      await load();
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

  async function setStatus(organization: Organization) {
    const status = organization.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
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
      setMessage(`${organization.name} is ${status.toLowerCase()}.`);
      await load();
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform Governance"
        title="Organization Management"
        description="Onboard universities and partner institutes, invite scoped coordinators, and manage platform access."
        badge={
          <StatusBadge tone={mode === "supabase" ? "success" : "warning"}>
            {mode === "supabase" ? "SUPABASE DATABASE" : "PERSISTENT DEMO DATA"}
          </StatusBadge>
        }
      />

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {errorMsg && (
        <AlertBanner tone="error" role="alert">
          {errorMsg}
        </AlertBanner>
      )}

      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <Card className="p-5 h-fit">
          <SectionHeader icon={<Plus className="h-4 w-4" />} title="Add institution" />
          <form onSubmit={(event) => void create(event)} className="mt-4 space-y-3.5">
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
                value={shortCode}
                onChange={(event) => setShortCode(event.target.value)}
                placeholder="UAF"
              />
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
                required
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
              {busy ? "Saving…" : "Create organization"}
            </button>
          </form>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4 sm:p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <Building2 className="h-4 w-4" />
              </span>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Institutions{" "}
                <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                  ({organizations.length})
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-2">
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
                disabled={loading}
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
                      {["ACTIVE", "SUSPENDED"].includes(organization.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void setStatus(organization)}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]"
                        >
                          {organization.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!visible.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                      {loading ? "Loading institutions…" : "No institutions match this search."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card className="p-5">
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
      </Card>
    </div>
  );
}
