"use client";

import { useEffect, useState } from "react";
import { AlertBanner, Card, PageHeader } from "@/components/ui/primitives";

type Account = { id: string; role: string; name: string; organizationId: string | null; organization: string | null };
type Rule = {
  userId: string; organizationId: string | null; permissionKey: string; previousVersion: string | null;
  effect: string; allowed: boolean; expiresAt: string | null;
  history: { at: string; details: { effect: string; reason: string } }[];
};
const endpoint = "/api/v1/permissions/overrides";

async function read(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "Permission settings are unavailable. Refresh and try again.");
  return data;
}

export function AcademicPermissions() {
  const [options, setOptions] = useState<{ accounts: Account[]; keys: string[] }>();
  const [index, setIndex] = useState(0);
  const [key, setKey] = useState("");
  const [rule, setRule] = useState<Rule>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [effect, setEffect] = useState("INHERIT");
  const account = options?.accounts[index];

  useEffect(() => {
    fetch(endpoint, { cache: "no-store" }).then(read).then(data => {
      setOptions(data);
      setKey(data.keys[0]);
    }).catch(err => setError(err.message));
  }, []);

  useEffect(() => {
    if (!account || !key) return;
    const abort = new AbortController();
    const query = new URLSearchParams({ userId: account.id, permissionKey: key });
    if (account.organizationId) query.set("organizationId", account.organizationId);
    setError("");
    setMessage("");
    setRule(undefined);
    setEffect("INHERIT");
    fetch(endpoint + "?" + query, { signal: abort.signal, cache: "no-store" })
      .then(read).then(data => { if (!abort.signal.aborted) setRule(data); })
      .catch(err => { if (!abort.signal.aborted) setError(err.message); });
    return () => abort.abort();
  }, [account, key]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rule || busy || !account || rule.userId !== account.id || rule.organizationId !== account.organizationId || rule.permissionKey !== key) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    if (!window.confirm("Apply " + effect + " for " + key + " to " + account.name + " at " + (account.organization ?? "platform scope") + "?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const expires = values.get("expiry");
      const data = await read(await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: rule.userId, organizationId: rule.organizationId, permissionKey: key,
          previousVersion: rule.previousVersion, effect, reason: values.get("reason"),
          expiresAt: expires ? new Date(String(expires)).toISOString() : null }),
      }));
      setRule(data);
      setMessage("Permission saved. The access check below reflects the new rule.");
      form.reset();
      setEffect("INHERIT");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm this change. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-5">
    <PageHeader eyebrow="Access & Security" title="Academic permissions"
      description="Review one account at a time. Course assignments, enrollment and institution restrictions still apply." />
    {error && <AlertBanner tone="error" role="alert">{error}</AlertBanner>}
    {message && <AlertBanner tone="info">{message}</AlertBanner>}
    {!options && !error && <p>Loading accounts…</p>}
    {options && !account && <Card className="p-5">There are no eligible active accounts. Protected owners are excluded.</Card>}
    {options && account && <Card className="space-y-5 p-5">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="acc-form-field">Account and scope
          <select disabled={busy} value={index} onChange={e => setIndex(Number(e.target.value))}>
            {options.accounts.map((a, i) => <option key={i} value={i}>{a.name} · {a.role.replaceAll("_"," ")} · {a.organization ?? "Platform"} · {a.id.slice(0,8)}</option>)}
          </select>
        </label>
        <label className="acc-form-field">Permission
          <select disabled={busy} value={key} onChange={e => setKey(e.target.value)}>
            {options.keys.map(k => <option key={k}>{k}</option>)}
          </select>
        </label>
      </div>
      {rule && rule.userId === account.id && rule.organizationId === account.organizationId && rule.permissionKey === key && <>
        <p>Current rule · {rule.effect} {rule.expiresAt && rule.effect !== "INHERIT" && "until " + new Date(rule.expiresAt).toLocaleString()} · Permission check <strong>{rule.allowed ? "Allowed" : "Denied"}</strong></p>
        <form key={index+key} onSubmit={save} className="grid gap-4 md:grid-cols-2">
          <label className="acc-form-field">New rule
            <select value={effect} onChange={e => setEffect(e.target.value)}>
              <option value="INHERIT">Inherit role permissions</option><option value="DENY">Deny</option><option value="ALLOW">Allow</option>
            </select>
          </label>
          <label className="acc-form-field">Optional expiry within 30 days
            <input name="expiry" type="datetime-local" disabled={effect==="INHERIT"} />
          </label>
          <label className="acc-form-field">Reason for change<input required minLength={5} maxLength={500} name="reason" /></label>
          <button disabled={busy} className="self-end rounded-xl bg-[var(--primary)] px-4 py-3 font-semibold text-white disabled:opacity-60" type="submit">{busy ? "Saving…" : "Review and apply"}</button>
        </form>
        <h2 className="font-semibold">Recent changes</h2>
        {!rule.history.length && <p>No recent changes for this permission.</p>}
        {rule.history.map(item => <p key={item.at} className="text-sm">{new Date(item.at).toLocaleString()} · {item.details.effect} · {item.details.reason}</p>)}
      </>}
    </Card>}
  </div>;
}
