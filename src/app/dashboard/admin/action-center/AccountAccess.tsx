"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  MailCheck,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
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
  email_verified?: boolean;
  organization_name?: string;
  created_at?: string;
};

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function roleBadgeClass(roleCode: string) {
  switch (roleCode) {
    case "ADMIN":
      return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/50";
    case "ORGANIZATION_COORDINATOR":
      return "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/50";
    case "TEACHER":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700";
  }
}

export default function AccountAccess({
  showDirectory,
  directoryPage = false,
}: {
  showDirectory: boolean;
  directoryPage?: boolean;
}) {
  // Exact-email lookup state (used when directory listing is disabled or for direct email lookup)
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);

  // Directory state
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [roles, setRoles] = useState<string[]>([]);
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [filterText, setFilterText] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [verified, setVerified] = useState("");
  const [limit, setLimit] = useState<10 | 20 | 50>(10);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const [directoryError, setDirectoryError] = useState("");

  // Slide-over Manage Drawer state
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [reason, setReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(null);

  // Debounce live search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(filterText.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [filterText]);

  const loadDirectory = useCallback(
    async (
      pageOffset = 0,
      overrides?: { role?: string; limit?: 10 | 20 | 50 }
    ) => {
      if (!showDirectory) return;
      setDirectoryBusy(true);
      setDirectoryError("");
      try {
        const activeRole = overrides?.role ?? role;
        const activeLimit = overrides?.limit ?? limit;
        const params = new URLSearchParams({
          list: "true",
          offset: String(pageOffset),
          limit: String(activeLimit),
        });
        if (debouncedQuery) params.set("q", debouncedQuery);
        if (activeRole) params.set("role", activeRole);
        if (status) params.set("status", status);
        if (verified) params.set("verified", verified);

        const response = await fetch("/api/v1/accounts?" + params.toString(), {
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        setRoles(data.manageableRoles ?? []);
        setAccounts(data.accounts ?? []);
        setTotalCount(data.totalCount ?? (data.accounts?.length ?? 0));
        setOffset(pageOffset);
        setNextOffset(data.nextOffset ?? null);
      } catch {
        setDirectoryError("Could not load accounts. Please try again.");
      } finally {
        setDirectoryBusy(false);
      }
    },
    [showDirectory, role, status, verified, debouncedQuery, limit]
  );

  // Initialize from URL query (?role=...) and auto-load directory when filters change
  useEffect(() => {
    if (!showDirectory || typeof window === "undefined") return;
    const initialRole = new URLSearchParams(window.location.search).get("role") ?? "";
    if (initialRole && !role) {
      setRole(initialRole);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDirectory]);

  useEffect(() => {
    if (!showDirectory) return;
    if (directoryPage || accounts !== null || debouncedQuery || role || status || verified) {
      void loadDirectory(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDirectory, directoryPage, debouncedQuery, role, status, verified, limit]);

  // Close drawer on Escape
  useEffect(() => {
    if (!selectedAccount) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !actionBusy) {
        setSelectedAccount(null);
        setReason("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedAccount, actionBusy]);

  async function handleExactLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookupBusy || !lookupEmail.trim()) return;
    setLookupBusy(true);
    setBanner(null);
    try {
      const response = await fetch(
        "/api/v1/accounts?email=" + encodeURIComponent(lookupEmail.trim()),
        { cache: "no-store" }
      );
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.account) {
        setBanner({ tone: "info", text: "No manageable account found for that email address." });
      } else {
        setSelectedAccount(data.account);
        setReason("");
      }
    } catch {
      setBanner({ tone: "error", text: "Unable to look up that account right now." });
    } finally {
      setLookupBusy(false);
    }
  }

  async function handleAccountAction(mode: "toggle_status" | "recovery") {
    if (!selectedAccount || actionBusy) return;
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setBanner({ tone: "error", text: "Please enter an audit reason (at least 5 characters)." });
      return;
    }

    setActionBusy(true);
    setBanner(null);
    try {
      const suspend = selectedAccount.account_status === "ACTIVE";
      const response = await fetch("/api/v1/accounts", {
        method: mode === "recovery" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "recovery"
            ? { target: selectedAccount.id, reason: trimmedReason }
            : { target: selectedAccount.id, suspend, reason: trimmedReason }
        ),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || "Unable to complete the request.");
      }

      const nextMessage =
        mode === "recovery"
          ? data.message || `Password recovery email sent to ${selectedAccount.email}.`
          : `${selectedAccount.full_name} was ${suspend ? "suspended" : "restored"}.`;

      setBanner({ tone: "success", text: nextMessage });
      setSelectedAccount(null);
      setReason("");
      if (showDirectory) {
        await loadDirectory(offset);
      }
    } catch (error) {
      setBanner({
        tone: "error",
        text:
          error instanceof Error && error.message
            ? error.message
            : "Unable to complete the request. Check your permissions and account status.",
      });
    } finally {
      setActionBusy(false);
    }
  }

  const startIndex = totalCount === 0 ? 0 : offset + 1;
  const endIndex = Math.min(offset + (accounts?.length ?? 0), totalCount);
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  return (
    <div className="space-y-4">
      {banner && (
        <AlertBanner tone={banner.tone === "success" ? "info" : banner.tone}>
          <div className="flex items-center justify-between gap-3">
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-semibold underline opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        </AlertBanner>
      )}

      {/* Quick Email Lookup when directory listing isn't shown */}
      {!showDirectory && (
        <Card id="accounts" className="space-y-4 p-5">
          <SectionHeader
            icon={<Shield className="h-4 w-4" />}
            title="Account access lookup"
            description="Look up a manageable account by exact email to suspend, restore, or trigger password recovery."
          />
          <form className="flex flex-wrap items-center gap-3" onSubmit={handleExactLookup}>
            <div className="relative min-w-[260px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                name="email"
                required
                type="email"
                aria-label="Account email"
                placeholder="Enter exact user email…"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
              />
            </div>
            <button
              disabled={lookupBusy}
              className="h-10 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {lookupBusy ? "Searching…" : "Find account"}
            </button>
          </form>
        </Card>
      )}

      {/* Full Directory View */}
      {showDirectory && (
        <Card id="accounts" className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SectionHeader
              icon={<Shield className="h-4 w-4" />}
              title="Managed User Directory"
              description="Live search, inspect account status, suspend or restore access, and send password recovery links."
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={directoryBusy}
                onClick={() => void loadDirectory(offset)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${directoryBusy ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Live Filters Bar */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                maxLength={100}
                aria-label="Search users by name or email"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search users by name or email…"
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">Role: All manageable</option>
              {roles.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by account status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">Status: All</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
            <select
              aria-label="Filter by email verification"
              value={verified}
              onChange={(e) => setVerified(e.target.value)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="">Email: Any state</option>
              <option value="true">Verified</option>
              <option value="false">Unverified</option>
            </select>
          </div>

          {directoryError && <AlertBanner tone="error">{directoryError}</AlertBanner>}

          {/* Table */}
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                {directoryBusy && accounts === null ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={6} className="px-4 py-3.5">
                        <div className="h-5 w-full animate-pulse rounded bg-[var(--surface-muted)]" />
                      </td>
                    </tr>
                  ))
                ) : accounts && accounts.length > 0 ? (
                  accounts.map((item) => (
                    <tr
                      key={item.id}
                      className="transition hover:bg-[var(--background)]/70"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[11px] font-bold text-[var(--primary-accessible)]">
                            {initialsFor(item.full_name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[var(--text-primary)]">
                              {item.full_name}
                            </p>
                            <p className="truncate text-[11px] text-[var(--text-secondary)]">
                              {item.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${roleBadgeClass(
                            item.primary_role_code
                          )}`}
                        >
                          {item.primary_role_code.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {item.organization_name ?? "Accountio (Platform)"}
                      </td>
                      <td className="px-4 py-3">
                        {item.email_verified ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <MailCheck className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Unverified
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          tone={item.account_status === "ACTIVE" ? "success" : "error"}
                        >
                          {item.account_status}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAccount(item);
                            setReason("");
                            setBanner(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary-accessible)]"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                      {accounts === null
                        ? "Click Refresh or type a search query to browse accounts."
                        : "No manageable accounts match your current filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {accounts && (
            <div className="flex flex-col gap-3 pt-1 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
              <p>
                Showing <span className="font-semibold text-[var(--text-primary)]">{startIndex}–{endIndex}</span> of{" "}
                <span className="font-semibold text-[var(--text-primary)]">{totalCount}</span> users
              </p>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Rows per page"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value) as 10 | 20 | 50)}
                  className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text-primary)]"
                >
                  <option value={10}>10 per page</option>
                  <option value={20}>20 per page</option>
                  <option value={50}>50 per page</option>
                </select>

                <button
                  type="button"
                  disabled={directoryBusy || offset === 0}
                  onClick={() => void loadDirectory(Math.max(0, offset - limit))}
                  aria-label="Previous page"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] transition hover:bg-[var(--surface-muted)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2 font-medium text-[var(--text-primary)]" role="status">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={directoryBusy || nextOffset == null}
                  onClick={() => nextOffset != null && void loadDirectory(nextOffset)}
                  aria-label="Next page"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] transition hover:bg-[var(--surface-muted)] disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Slide-over User Management Drawer */}
      {selectedAccount && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
          onClick={() => {
            if (!actionBusy) {
              setSelectedAccount(null);
              setReason("");
            }
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="manage-user-drawer-title"
            className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl acc-animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-start justify-between border-b border-[var(--border)] px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-sm font-bold text-[var(--primary-accessible)]">
                  {initialsFor(selectedAccount.full_name)}
                </div>
                <div>
                  <h2
                    id="manage-user-drawer-title"
                    className="text-base font-bold text-[var(--text-primary)]"
                  >
                    {selectedAccount.full_name}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {selectedAccount.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setSelectedAccount(null);
                  setReason("");
                }}
                aria-label="Close user management drawer"
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Account Metadata */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-xs">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Role
                  </p>
                  <p className="mt-1 font-semibold text-[var(--text-primary)]">
                    {selectedAccount.primary_role_code.replaceAll("_", " ")}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Account Status
                  </p>
                  <div className="mt-1">
                    <StatusBadge
                      tone={selectedAccount.account_status === "ACTIVE" ? "success" : "error"}
                    >
                      {selectedAccount.account_status}
                    </StatusBadge>
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Organization
                  </p>
                  <p className="mt-1 flex items-center gap-1 font-medium text-[var(--text-primary)]">
                    <Building2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    {selectedAccount.organization_name ?? "Accountio (Platform)"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Email Verification
                  </p>
                  <p className="mt-1 font-medium text-[var(--text-primary)]">
                    {selectedAccount.email_verified ? "Verified" : "Pending verification"}
                  </p>
                </div>
              </div>

              {/* Audit Reason */}
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-account-audit-reason"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Audit reason <span className="text-[var(--text-muted)]">(minimum 5 characters)</span>
                </label>
                <textarea
                  id="admin-account-audit-reason"
                  rows={3}
                  minLength={5}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain why you are suspending, restoring, or sending password recovery…"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              {/* Action Cards */}
              <div className="space-y-3">
                <div className="rounded-xl border border-[var(--border)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        {selectedAccount.account_status === "ACTIVE" ? (
                          <UserX className="h-4 w-4 text-rose-600" />
                        ) : (
                          <UserCheck className="h-4 w-4 text-emerald-600" />
                        )}
                        {selectedAccount.account_status === "ACTIVE"
                          ? "Suspend Account Access"
                          : "Restore Account Access"}
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                        {selectedAccount.account_status === "ACTIVE"
                          ? "Immediately blocks sign-in and revokes active workspace access until restored."
                          : "Re-enables account access so the user can sign in again."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy || reason.trim().length < 5}
                    onClick={() => void handleAccountAction("toggle_status")}
                    className={`mt-3 h-9 w-full rounded-xl text-xs font-semibold text-white transition disabled:opacity-50 ${
                      selectedAccount.account_status === "ACTIVE"
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {actionBusy
                      ? "Processing…"
                      : selectedAccount.account_status === "ACTIVE"
                      ? "Suspend access"
                      : "Restore access"}
                  </button>
                </div>

                <div className="rounded-xl border border-[var(--border)] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <KeyRound className="h-4 w-4 text-[var(--primary)]" />
                    Password Recovery
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {selectedAccount.account_status !== "ACTIVE"
                      ? "Restore the account first before sending a password recovery link."
                      : selectedAccount.email_verified === false
                      ? "Password recovery requires a verified email address."
                      : "Sends an audited password reset email to the user's verified address."}
                  </p>
                  <button
                    type="button"
                    disabled={
                      actionBusy ||
                      selectedAccount.account_status !== "ACTIVE" ||
                      selectedAccount.email_verified === false ||
                      reason.trim().length < 5
                    }
                    onClick={() => void handleAccountAction("recovery")}
                    className="mt-3 h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
                  >
                    Send password recovery email
                  </button>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--background)] px-5 py-3 text-[11px] text-[var(--text-muted)]">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
                Every action is audit-logged
              </span>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setSelectedAccount(null);
                  setReason("");
                }}
                className="font-semibold text-[var(--text-primary)] hover:underline"
              >
                Close
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
