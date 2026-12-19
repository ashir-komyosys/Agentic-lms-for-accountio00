"use client";

import { useState, type FormEvent } from "react";
import { Card } from "@/components/ui/primitives";

type Account = { id: string; full_name: string; email: string; primary_role_code: string; account_status: "ACTIVE" | "SUSPENDED" };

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
    } finally { setDirectoryBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      if (!account) {
        const response = await fetch("/api/v1/accounts?email=" + encodeURIComponent(email.trim()), { cache: "no-store" });
        if (!response.ok) throw new Error();
        const data = await response.json();
        setAccount(data.account);
        if (!data.account) setMessage("No manageable account found for this address.");
      } else {
        const suspend = account.account_status === "ACTIVE";
        const response = await fetch("/api/v1/accounts", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: account.id, suspend, reason: form.get("reason") }),
        });
        if (!response.ok) throw new Error();
        setMessage(account.full_name + (suspend ? " was suspended." : " was restored."));
        setAccount(null);
        if (accounts) await loadDirectory();
      }
    } catch {
      setAccount(null);
      setMessage("Unable to complete the request. Check your permissions and the current account status.");
    } finally { setBusy(false); }
  }

  return <Card className="space-y-3 p-5">
    <h2 className="font-bold">Account access</h2>
    <form className="flex flex-wrap items-center gap-3" onSubmit={submit}>
      <input name="email" required type="email" readOnly={!!account || busy} aria-label="Account email" placeholder="Account email" className="rounded-lg border p-2" value={email} onChange={event => setEmail(event.target.value)} />
      {account && <>
        <span>{account.full_name} · {account.primary_role_code} · {account.account_status}</span>
        <input required name="reason" minLength={5} maxLength={500} aria-label="Reason for changing access" placeholder="Reason for changing access" className="rounded-lg border p-2" />
        <button disabled={busy} type="button" onClick={() => setAccount(null)}>Cancel</button>
      </>}
      <button disabled={busy} className="rounded-lg bg-orange-700 px-4 py-2 text-white">
        {!account ? "Find account" : account.account_status === "ACTIVE" ? "Suspend access" : "Restore access"}
      </button>
    </form>
    <p role="status">{message}</p>
    {showDirectory && <>
      <button type="button" disabled={directoryBusy} onClick={() => void loadDirectory()} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50">
        {directoryBusy ? "Loading accounts…" : accounts ? "Refresh recent accounts" : "Browse recent accounts"}
      </button>
      {accounts && <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody>
        {accounts.map(item => <tr key={item.id} className="border-t"><td className="p-2">{item.full_name}</td><td className="p-2">{item.email}</td><td className="p-2">{item.primary_role_code.replaceAll("_", " ")}</td><td className="p-2">{item.account_status}</td><td className="p-2"><button type="button" className="font-semibold text-orange-700" onClick={() => { setEmail(item.email); setAccount(item); setMessage(""); }}>Manage</button></td></tr>)}
        {!accounts.length && <tr><td colSpan={5} className="p-2 text-slate-500">No manageable accounts yet.</td></tr>}
      </tbody></table></div>}
      <p className="text-xs text-slate-500">Shows up to 20 recent manageable accounts. The protected owner account is excluded. Search by email to find others.</p>
    </>}
  </Card>;
}
