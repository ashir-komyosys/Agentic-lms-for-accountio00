"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, Plus, RefreshCw, Search, UserPlus } from "lucide-react";
import { Card, StatusBadge } from "@/components/ui/primitives";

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
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm";

export function OrganizationsWorkspace({ mode }: Props) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [organizationType, setOrganizationType] = useState<Organization["organizationType"]>("UNIVERSITY");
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
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load organizations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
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
      setMessage(`${data.organization.name} is now available in ${mode === "supabase" ? "Supabase" : "development demo data"}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create organization.");
    } finally {
      setBusy(false);
    }
  }

  async function inviteCoordinator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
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
      setMessage(error instanceof Error ? error.message : "Could not invite coordinator.");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(organization: Organization) {
    const status = organization.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setBusy(true);
    setMessage("");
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
      setMessage(error instanceof Error ? error.message : "Could not update organization.");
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
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Platform governance</p>
          <h1 className="mt-1 text-2xl font-extrabold">Organization Management</h1>
          <p className="mt-1 text-sm text-slate-600">Onboard institutions, invite scoped coordinators, and manage platform access.</p>
        </div>
        <StatusBadge tone={mode === "supabase" ? "success" : "warning"}>
          {mode === "supabase" ? "SUPABASE DATABASE" : "PERSISTENT DEMO DATA"}
        </StatusBadge>
      </header>

      {message && <div role="status" className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-950">{message}</div>}

      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2"><Plus className="h-5 w-5 text-[#EA5003]"/><h2 className="font-bold">Add institution</h2></div>
          <form onSubmit={(event) => void create(event)} className="space-y-3">
            <label className="block text-xs font-semibold">Organization name<input required minLength={3} maxLength={180} className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="University or institute name"/></label>
            <label className="block text-xs font-semibold">Short code<input required minLength={2} maxLength={12} pattern="[A-Za-z0-9-]+" className={inputClass} value={shortCode} onChange={(event) => setShortCode(event.target.value)} placeholder="ABC"/></label>
            <label className="block text-xs font-semibold">Organization type<select className={inputClass} value={organizationType} onChange={(event) => setOrganizationType(event.target.value as Organization["organizationType"])}>{["UNIVERSITY", "COLLEGE", "INSTITUTE", "ACADEMY", "CORPORATE"].map((type) => <option key={type}>{type}</option>)}</select></label>
            <label className="block text-xs font-semibold">City<input required minLength={2} maxLength={100} className={inputClass} value={city} onChange={(event) => setCity(event.target.value)} placeholder="Faisalabad"/></label>
            <button disabled={busy} className="w-full rounded-xl bg-[#EA5003] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Create organization"}</button>
          </form>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-[#EA5003]"/><h2 className="font-bold">Institutions <span className="text-xs font-normal text-slate-500">({organizations.length})</span></h2></div>
            <div className="flex gap-2"><label className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400"/><input className="rounded-lg border py-2 pl-9 pr-3 text-sm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search institutions"/></label><button onClick={() => void load()} disabled={loading} aria-label="Refresh institutions" className="rounded-lg border p-2"><RefreshCw className="h-4 w-4"/></button></div>
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3">Institution</th><th className="p-3">Type</th><th className="p-3">City</th><th className="p-3">Access</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">{visible.map((organization) => <tr key={organization.id}><td className="p-3"><b>{organization.name}</b><div className="font-mono text-xs text-slate-500">{organization.shortCode} · {organization.slug}</div></td><td className="p-3">{organization.organizationType}</td><td className="p-3">{organization.city}</td><td className="p-3"><StatusBadge tone={organization.status === "ACTIVE" ? "success" : "warning"}>{organization.status}</StatusBadge></td><td className="p-3">{["ACTIVE", "SUSPENDED"].includes(organization.status) && <button disabled={busy} onClick={() => void setStatus(organization)} className="rounded-lg border px-3 py-1.5 text-xs font-bold">{organization.status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>}</td></tr>)}{!visible.length && <tr><td colSpan={5} className="p-8 text-center text-sm text-slate-500">{loading ? "Loading institutions…" : "No institutions match this search."}</td></tr>}</tbody></table></div>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2"><UserPlus className="h-5 w-5 text-[#EA5003]"/><div><h2 className="font-bold">{internalAdmin ? "Invite an Accountio Admin" : "Invite an organization coordinator"}</h2><p className="text-xs text-slate-500">{internalAdmin ? "The invitation grants platform operations access." : "The coordinator receives access to one institution."}</p></div></div>
        {mode === "supabase" && <label className="mb-3 block text-sm"><input type="checkbox" checked={internalAdmin} onChange={event => setInternalAdmin(event.target.checked)} /> Invite an internal Accountio Admin</label>}
        <form onSubmit={(event) => void inviteCoordinator(event)} className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {!internalAdmin && <label className="block text-xs font-semibold">Organization<select required className={inputClass} value={coordinatorOrgId} onChange={(event) => setCoordinatorOrgId(event.target.value)}><option value="">Choose an active institution</option>{activeOrganizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>}
          <label className="block text-xs font-semibold">Full name<input required minLength={2} maxLength={255} className={inputClass} value={coordinatorName} onChange={(event) => setCoordinatorName(event.target.value)} placeholder="Coordinator name"/></label>
          <label className="block text-xs font-semibold">Email address<input required type="email" maxLength={254} className={inputClass} value={coordinatorEmail} onChange={(event) => setCoordinatorEmail(event.target.value)} placeholder="name@institution.edu"/></label>
          <label className="block text-xs font-semibold">Phone (optional)<input maxLength={40} className={inputClass} value={coordinatorPhone} onChange={(event) => setCoordinatorPhone(event.target.value)} placeholder="+92…"/></label>
          <div className="flex items-end"><button disabled={busy || (!internalAdmin && activeOrganizations.length === 0)} className="w-full rounded-xl border border-[#EA5003] px-4 py-2.5 text-sm font-bold text-[#EA5003] disabled:opacity-50">{busy ? "Sending…" : mode === "supabase" ? "Send invitation" : "Add coordinator"}</button></div>
        </form>
      </Card>
    </div>
  );
}
