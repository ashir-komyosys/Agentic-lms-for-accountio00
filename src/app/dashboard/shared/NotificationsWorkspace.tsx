"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { DemoNotification } from "@/lib/demo/types";

export function NotificationsWorkspace() {
  const [notifications, setNotifications] = useState<DemoNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/v1/notifications", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load notifications.");
      setNotifications(data.notifications as DemoNotification[]);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load notifications."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function markRead(id?: string) {
    const response = await fetch("/api/v1/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { action: "read", id } : { action: "read_all" }) });
    if (!response.ok) { setError("Could not update notification status."); return; }
    const now = new Date().toISOString();
    setNotifications((items) => items.map((item) => (!id || item.id === id) ? { ...item, isRead: true, readAt: now } : item));
  }

  const unreadCount = notifications.filter((item) => !item.isRead).length;
  return <div className="mx-auto max-w-5xl space-y-5"><header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#EA5003]">Updates</p><h1 className="mt-1 text-2xl font-extrabold">Notification Center</h1><p className="mt-1 text-sm text-slate-500">Academic and support activity delivered to this account.</p></div><button type="button" disabled={!unreadCount} onClick={() => void markRead()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50"><CheckCheck className="h-4 w-4"/>Mark all as read</button></header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error.replaceAll("_", " ")}</div>}
    <Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div className="flex items-center gap-2"><Bell className="h-4 w-4 text-[#EA5003]"/><b className="text-sm">Recent notifications</b></div><span className="text-xs text-slate-500">{unreadCount} unread · {notifications.length} total</span></div>{loading ? <p className="p-8 text-center text-sm text-slate-500">Loading notifications…</p> : notifications.length ? <ul className="divide-y divide-slate-100">{notifications.map((item) => <li key={item.id} className={`flex flex-wrap items-start gap-3 p-4 ${item.isRead ? "bg-white" : "bg-orange-50/50"}`}><span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.isRead ? "bg-slate-200" : "bg-[#EA5003]"}`} aria-label={item.isRead ? "Read" : "Unread"}/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-bold">{item.title}</h2><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{item.category.replaceAll("_", " ")}</span></div><p className="mt-1 text-sm text-slate-600">{item.body}</p><time className="mt-2 block text-[11px] text-slate-400" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></div><div className="flex items-center gap-3">{item.actionUrl?.startsWith("/") && <Link href={item.actionUrl} onClick={() => !item.isRead && void markRead(item.id)} className="text-xs font-bold text-[#B9470C]">Open</Link>}{!item.isRead && <button type="button" onClick={() => void markRead(item.id)} className="text-xs font-semibold text-slate-500 hover:text-slate-900">Mark read</button>}</div></li>)}</ul> : <p className="p-10 text-center text-sm text-slate-500">You’re all caught up. New academic and support updates will appear here.</p>}</Card>
  </div>;
}
