"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Shield, Search } from "lucide-react";
import {
  AlertBanner,
  Card,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type Account = {
  id: string;
  full_name: string;
  email: string;
  primary_role_code: string;
  account_status: "ACTIVE" | "SUSPENDED";
};

export default function AccountAccess({ showDirectory, directoryPage = false }: { showDirectory: boolean; directoryPage?: boolean }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [email, setEmail] = useState("");
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [filterText, setFilterText] = useState("");
  const [verified, setVerified] = useState("");
  const [offset, setOffset] = useState(0);
  const [appliedFilters, setAppliedFilters] = useState("");
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const [message, setMessage] = useState("");

  const loadDirectory = useCallback(async (pageOffset = 0, roleOverride?: string, useAppliedFilters = false) => {
    setDirectoryBusy(true);
    try {
      const nextRole = roleOverride ?? role;
      const params = useAppliedFilters ? new URLSearchParams(appliedFilters) : new URLSearchParams({ list: "true", q: filterText.trim() });
      if (!useAppliedFilters) {
        if (nextRole) params.set("role", nextRole);
        if (status) params.set("status", status);
        if (verified) params.set("verified", verified);
      }
      const currentFilters = params.toString();
      params.set("offset", String(pageOffset));
      const response = await fetch("/api/v1/accounts?" + params, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setRoles(data.manageableRoles);
      setAccounts(data.accounts);
      setOffset(pageOffset);
      setAppliedFilters(currentFilters);
      setNextOffset(data.nextOffset);
    } catch {
      setMessage("Could not load accounts. Try again.");
    } finally {
      setDirectoryBusy(false);
    }
  }, [role, status, filterText, verified, appliedFilters]);

  useEffect(() => {
    if (!showDirectory || typeof window === "undefined") return;
    const initialRole = new URLSearchParams(window.location.search).get("role") ?? "";
    if (directoryPage || initialRole || window.location.hash === "#accounts") {
      if (initialRole) setRole(initialRole);
      void loadDirectory(0, initialRole);
    }
    // Run once on mount when opened via filtered dashboard links or #accounts anchor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDirectory, directoryPage]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      if (!account) {
        const response = await fetch(
          "/api/v1/accounts?email=" + encodeURIComponent(email.trim()),
          { cache: "no-store" }
        );
        if (!response.ok) throw new Error();
        const data = await response.json();
        setAccount(data.account);
        if (!data.account) setMessage("No manageable account found for this address.");
      } else {
        const recovery = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "recovery";
        const suspend = account.account_status === "ACTIVE";
        const response = await fetch("/api/v1/accounts", {
          method: recovery ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: account.id, ...(recovery ? {} : { suspend }), reason: form.get("reason") }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        setMessage(recovery ? data.message : account.full_name + (suspend ? " was suspended." : " was restored."));
        setAccount(null);
        if (accounts) await loadDirectory(offset, undefined, true);
      }
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "Unable to complete the request. Check your permissions and the current account status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="accounts" className="space-y-4 p-5">
      <SectionHeader
        icon={<Shield className="h-4 w-4" />}
        title="Account access"
        description="Find an account to suspend, restore or request password recovery."
      />

      <form className="flex flex-wrap items-center gap-3" onSubmit={submit}>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            name="email"
            required
            type="email"
            readOnly={!!account || busy}
            aria-label="Account email"
            placeholder="Account email"
            className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs text-[var(--text-primary)]"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        {account && (
          <>
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {account.full_name} · {account.primary_role_code} · {account.account_status}
            </span>
            <input
              required
              name="reason"
              minLength={5}
              maxLength={500}
              aria-label="Reason for this account action"
              placeholder="Reason for changing access"
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--text-primary)]"
            />
            <button
              disabled={busy}
              type="button"
              onClick={() => setAccount(null)}
              className="h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold"
            >
              Cancel
            </button>
          </>
        )}
        <button
          disabled={busy}
          className="h-10 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
        >
          {!account
            ? "Find account"
            : account.account_status === "ACTIVE"
            ? "Suspend access"
            : "Restore access"}
        </button>
        {account?.account_status === "ACTIVE" && <button type="submit" value="recovery" disabled={busy}
          className="h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold">Request password recovery</button>}
      </form>

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {showDirectory && (
        <div className="space-y-3 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            disabled={directoryBusy}
            onClick={() => void loadDirectory()}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            {directoryBusy
              ? "Loading accounts…"
              : accounts
              ? "Refresh accounts"
              : "Browse accounts"}
          </button>
          {accounts && (
            <div className="flex flex-wrap gap-3">
              <label className="acc-form-field min-w-[180px] flex-1">Search by name or email
                <input
                  maxLength={100}
                  value={filterText}
                  onChange={event => setFilterText(event.target.value)}
                  placeholder="Name or email…"
                />
              </label>
              <label className="acc-form-field">Role
                <select value={role} onChange={event => setRole(event.target.value)}>
                  <option value="">All manageable roles</option>
                  {roles.map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
                </select>
              </label>
              <label className="acc-form-field">Account status
                <select value={status} onChange={event => setStatus(event.target.value)}>
                  <option value="">Any status</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>
              </label>
              <label className="acc-form-field">Email verification
                <select value={verified} onChange={event => setVerified(event.target.value)}>
                  <option value="">Any verification state</option>
                  <option value="true">Verified</option>
                  <option value="false">Unverified</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => void loadDirectory()}
                disabled={directoryBusy}
                className="self-end h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] disabled:opacity-50"
              >
                Apply filters
              </button>
            </div>
          )}
          {accounts && (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {accounts.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 font-semibold">{item.full_name}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">{item.email}</td>
                      <td className="px-3 py-2.5">
                        {item.primary_role_code.replaceAll("_", " ")}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge tone={item.account_status === "ACTIVE" ? "success" : "error"}>
                          {item.account_status}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          className="font-semibold text-[var(--primary-accessible)] hover:underline"
                          onClick={() => {
                            setEmail(item.email);
                            setAccount(item);
                            setMessage("");
                          }}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!accounts.length && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        No manageable accounts in these results.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {accounts && (
            <nav aria-label="Account pages" className="flex flex-wrap items-center gap-3 text-sm">
              <button type="button" disabled={directoryBusy || offset === 0}
                onClick={() => void loadDirectory(Math.max(0, offset - 20), undefined, true)} className="rounded-lg border border-[var(--border)] px-3 py-2 disabled:opacity-50">Previous</button>
              <span role="status">Page {offset / 20 + 1}</span>
              <button type="button" disabled={directoryBusy || nextOffset == null}
                onClick={() => nextOffset != null && void loadDirectory(nextOffset, undefined, true)} className="rounded-lg border border-[var(--border)] px-3 py-2 disabled:opacity-50">Next</button>
            </nav>
          )}
        </div>
      )}
    </Card>
  );
}
