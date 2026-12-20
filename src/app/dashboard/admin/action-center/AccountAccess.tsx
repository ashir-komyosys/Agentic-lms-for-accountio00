"use client";

import { useState, type FormEvent } from "react";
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

export default function AccountAccess({ showDirectory }: { showDirectory: boolean }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [email, setEmail] = useState("");
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadDirectory() {
    setDirectoryBusy(true);
    try {
      const response = await fetch("/api/v1/accounts?list=true", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setAccounts(data.accounts);
    } catch {
      setMessage("Could not load recent accounts. Try again.");
    } finally {
      setDirectoryBusy(false);
    }
  }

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
        const suspend = account.account_status === "ACTIVE";
        const response = await fetch("/api/v1/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: account.id, suspend, reason: form.get("reason") }),
        });
        if (!response.ok) throw new Error();
        setMessage(account.full_name + (suspend ? " was suspended." : " was restored."));
        setAccount(null);
        if (accounts) await loadDirectory();
      }
    } catch {
      setAccount(null);
      setMessage(
        "Unable to complete the request. Check your permissions and the current account status."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <SectionHeader
        icon={<Shield className="h-4 w-4" />}
        title="Account access"
        description="Look up a manageable account by exact email to suspend or restore access."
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
              aria-label="Reason for changing access"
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
              ? "Refresh recent accounts"
              : "Browse recent accounts"}
          </button>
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
                        No manageable accounts yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11px] text-[var(--text-muted)]">
            Shows up to 20 recent manageable accounts. The protected owner account is excluded. Search by email to find others.
          </p>
        </div>
      )}
    </Card>
  );
}
