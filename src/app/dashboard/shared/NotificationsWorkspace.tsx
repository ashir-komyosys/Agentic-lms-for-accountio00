"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(id?: string) {
    const response = await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(id ? { action: "read", id } : { action: "read_all" }),
    });
    if (!response.ok) {
      setError("Could not update notification status.");
      return;
    }
    const now = new Date().toISOString();
    setNotifications((items) =>
      items.map((item) => (!id || item.id === id ? { ...item, isRead: true, readAt: now } : item))
    );
  }

  const unreadCount = notifications.filter((item) => !item.isRead).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Updates"
        title="Notification Center"
        description="Academic, assessment, and support activity delivered to this account."
        actions={
          <button
            type="button"
            disabled={!unreadCount}
            onClick={() => void markRead()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" /> Mark all as read
          </button>
        }
      />

      {error && (
        <AlertBanner tone="error" role="alert">
          {error.replaceAll("_", " ")}
        </AlertBanner>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--primary)]" />
            <b className="text-sm">Recent notifications</b>
          </div>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {unreadCount} unread · {notifications.length} total
          </span>
        </div>

        {loading ? (
          <div className="p-5 space-y-3">
            <SkeletonBlock className="h-14 w-full" />
            <SkeletonBlock className="h-14 w-full" />
          </div>
        ) : notifications.length ? (
          <ul className="divide-y divide-[var(--border)]">
            {notifications.map((item) => (
              <li
                key={item.id}
                className={`flex flex-wrap items-start gap-3 p-4 sm:px-5 ${
                  item.isRead ? "bg-[var(--surface)]" : "bg-[var(--primary-soft)]/60"
                }`}
              >
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                    item.isRead ? "bg-[var(--border-strong)]" : "bg-[var(--primary)]"
                  }`}
                  aria-label={item.isRead ? "Read" : "Unread"}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">{item.title}</h2>
                    <StatusBadge tone="neutral">
                      {item.category.replaceAll("_", " ")}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.body}
                  </p>
                  <time
                    className="mt-1.5 block text-[11px] text-[var(--text-muted)] tabular-nums"
                    dateTime={item.createdAt}
                  >
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </div>
                <div className="flex items-center gap-3">
                  {item.actionUrl?.startsWith("/") && (
                    <Link
                      href={item.actionUrl}
                      onClick={() => !item.isRead && void markRead(item.id)}
                      className="text-xs font-bold text-[var(--primary-accessible)] hover:underline"
                    >
                      Open
                    </Link>
                  )}
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void markRead(item.id)}
                      className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-10 text-center text-xs text-[var(--text-muted)]">
            You&apos;re all caught up. New academic and support updates will appear here.
          </p>
        )}
      </Card>
    </div>
  );
}
