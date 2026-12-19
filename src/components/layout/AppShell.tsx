"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { useTheme } from "@/components/providers/ThemeProvider";
import { cn } from "@/lib/utils";
import type { AppRoleCode } from "@/types/domain";

export interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: string | number;
  permissionKey?: string;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

interface AppShellProps {
  roleLabel: string;
  roleCode: AppRoleCode;
  userName: string;
  userEmail: string;
  organizationName?: string | null;
  isDemoMode?: boolean;
  navGroups: NavGroup[];
  breadcrumbs: Array<{ label: string; href?: string }>;
  availableWorkspaces?: Array<{ label: string; href: string; roleCode: AppRoleCode }>;
  children: React.ReactNode;
}

type ShellNotification = { id: string; title: string; body: string; category: string; createdAt: string; isRead: boolean; actionUrl: string | null };

export function AppShell(props: AppShellProps) {
  return <WorkspaceShell key={props.userEmail + ":" + props.roleCode} {...props}/>;
}

function WorkspaceShell({
  roleLabel,
  roleCode,
  userName,
  userEmail,
  organizationName,
  isDemoMode = false,
  navGroups,
  breadcrumbs,
  availableWorkspaces = [],
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [effectivePermissions, setEffectivePermissions] = useState<Set<string> | null>(null);
  const [permissionCheckComplete, setPermissionCheckComplete] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<ShellNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsError, setNotificationsError] = useState("");
  const [notificationsReady, setNotificationsReady] = useState(false);
  const [notificationsUpdating, setNotificationsUpdating] = useState(false);
  const notificationsHref = `/dashboard/${roleCode === "ORGANIZATION_COORDINATOR" ? "organization" : roleCode.toLowerCase().replace("_", "-")}/notifications`;
  const refreshNotifications = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("Notifications could not be loaded.");
      const data = await response.json();
      setNotifications(data.notifications as ShellNotification[]);
      setUnreadNotifications(data.unreadCount as number);
      setNotificationsError("");
    } catch { setNotificationsError("Notifications could not be loaded."); }
    finally { setNotificationsReady(true); }
  }, []);
  const updateNotificationReadState = async (payload: { action: "read_all" } | { action: "read"; id: string }) => {
    setNotificationsUpdating(true);
    setNotificationsError("");
    try {
      const response = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Notification update failed.");
      return true;
    } catch {
      setNotificationsError("Notifications could not be updated. Please try again.");
      return false;
    } finally {
      setNotificationsUpdating(false);
    }
  };
  useEffect(() => { void refreshNotifications(); }, [refreshNotifications]);
  useEffect(() => {
    let active = true;
    fetch("/api/v1/settings", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!active || !data?.settings) return;
        if (["light", "dark", "system"].includes(data.settings.theme)) setTheme(data.settings.theme);
        setCollapsed(Boolean(data.settings.sidebarCollapsed));
        document.documentElement.classList.toggle("reduce-motion", Boolean(data.settings.reducedMotion));
      })
      .catch(() => undefined);
    const applyUpdatedSettings = (event: Event) => {
      const settings = (event as CustomEvent<{ theme?: "light" | "dark" | "system"; sidebarCollapsed?: boolean; reducedMotion?: boolean }>).detail;
      if (settings?.theme) setTheme(settings.theme);
      if (settings?.sidebarCollapsed !== undefined) setCollapsed(settings.sidebarCollapsed);
      if (settings?.reducedMotion !== undefined) document.documentElement.classList.toggle("reduce-motion", settings.reducedMotion);
    };
    window.addEventListener("accountio:user-settings-updated", applyUpdatedSettings);
    return () => {
      active = false;
      window.removeEventListener("accountio:user-settings-updated", applyUpdatedSettings);
    };
  }, [setTheme]);
  useEffect(() => {
    let active = true;
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!active) return;
        setEffectivePermissions(new Set(Array.isArray(data?.effectivePermissions) ? data.effectivePermissions : []));
      })
      .catch(() => { if (active) setEffectivePermissions(new Set()); })
      .finally(() => { if (active) setPermissionCheckComplete(true); });
    return () => { active = false; };
  }, []);
  const visibleNavGroups = useMemo(() => navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.permissionKey || !permissionCheckComplete || effectivePermissions?.has(item.permissionKey) === true),
    }))
    .filter((group) => group.items.length > 0), [navGroups, effectivePermissions, permissionCheckComplete]);
  useEffect(() => {
    if (!permissionCheckComplete) return;
    const activeItem = navGroups.flatMap((group) => group.items).find((item) => !item.href.includes("#") && item.href === pathname && item.permissionKey);
    if (!activeItem || effectivePermissions?.has(activeItem.permissionKey!) === true) return;
    const workspaceHome: Record<AppRoleCode, string> = {
      SUPER_ADMIN: "/dashboard/super-admin", ADMIN: "/dashboard/admin",
      ORGANIZATION_COORDINATOR: "/dashboard/organization", TEACHER: "/dashboard/teacher",
      STUDENT: "/dashboard/student", CUSTOM: "/auth/signin",
    };
    router.replace(workspaceHome[roleCode]);
  }, [permissionCheckComplete, effectivePermissions, navGroups, pathname, roleCode, router]);
  // Keep all role workspaces on the same light Accountio shell, as in the
  // current approved dashboard references. Role differences belong in the
  // navigation and page content, not in a different color system.
  const darkSidebar = false;
  const sidebarText = darkSidebar ? "text-zinc-100" : "text-slate-800";
  const sidebarBorder = darkSidebar ? "border-zinc-800" : "border-slate-200";
  const sidebarMuted = darkSidebar ? "text-zinc-400" : "text-slate-500";
  const sidebarHover = darkSidebar ? "hover:bg-zinc-800 hover:text-white" : "hover:bg-orange-50 hover:text-[#EA5003]";

  const renderSidebarContent = (isMobile: boolean) => (
    <div className={`flex h-full flex-col ${darkSidebar ? "bg-[#171717]" : "bg-white"} ${sidebarText}`}>
      {/* Fixed Brand Header */}
      <div className={`flex h-16 shrink-0 items-center justify-between border-b px-4 ${sidebarBorder}`}>
        <Link href="/" className="focus:outline-none">
          <AccountioLogo
            variant={darkSidebar ? "dark-bg" : "light-bg"}
            compact={!isMobile && collapsed}
            subtitle={!isMobile && collapsed ? "" : "Agentic LMS"}
          />
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className={`rounded-lg p-1.5 ${sidebarMuted} ${sidebarHover}`}
            aria-label="Close navigation drawer"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            className={`rounded-lg p-1.5 ${sidebarMuted} ${sidebarHover}`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Role / Workspace Context Pill */}
      {(!collapsed || isMobile) && (
        <div className={`shrink-0 border-b px-4 py-3 ${sidebarBorder}`}>
          <div className={`rounded-lg px-3 py-2 text-xs font-semibold ${darkSidebar ? "bg-[#EA5003] text-white" : "bg-orange-50 text-[#B9470C]"}`}>
            <div className="truncate">{roleLabel}</div>
            {organizationName && (
              <div className={`mt-0.5 truncate text-[11px] font-normal ${darkSidebar ? "text-orange-100" : "text-orange-700"}`}>
                {organizationName}
              </div>
            )}
          </div>
          {availableWorkspaces.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {availableWorkspaces.map((ws) => (
                <Link
                  key={ws.href}
                  href={ws.href}
                  className={cn(
                    "rounded px-2 py-0.5 text-[11px] transition-colors",
                    pathname.startsWith(ws.href)
                      ? darkSidebar ? "bg-zinc-700 text-white" : "bg-orange-100 text-[#B9470C]"
                      : darkSidebar ? "bg-zinc-800/80 text-zinc-400 hover:text-white" : "bg-slate-100 text-slate-500 hover:text-slate-900"
                  )}
                >
                  {ws.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Independently Scrollable Navigation */}
      <nav
        aria-label="Primary Workspace Navigation"
        className="acc-scroll flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {visibleNavGroups.map((group) => (
          <div key={group.title}>
            {(!collapsed || isMobile) && (
              <p className={`mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider ${sidebarMuted}`}>
                {group.title}
              </p>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href.split("/").length > 3 && pathname.startsWith(item.href));
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={cn(
                        "group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-[#EA5003] text-white"
                          : `${darkSidebar ? "text-zinc-300" : "text-slate-600"} ${sidebarHover}`
                      )}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {(!collapsed || isMobile) && (
                        <>
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.badge !== undefined && (
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                                isActive
                                  ? "bg-white/20 text-white"
                                  : darkSidebar ? "bg-zinc-800 text-zinc-300" : "bg-slate-100 text-slate-600"
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Fixed Bottom Profile & Sign Out */}
      <div className={`shrink-0 border-t p-3 ${sidebarBorder}`}>
        <div className={`flex items-center gap-2.5 rounded-lg p-2 ${darkSidebar ? "bg-zinc-900/90" : "bg-slate-50"}`}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EA5003] text-xs font-bold text-white">
            {userName.slice(0, 2).toUpperCase()}
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0 flex-1">
              <p className={`truncate text-xs font-semibold ${darkSidebar ? "text-white" : "text-slate-900"}`}>{userName}</p>
              <p className={`truncate text-[11px] ${sidebarMuted}`}>{userEmail}</p>
            </div>
          )}
          {(!collapsed || isMobile) && (
            <button
              type="button"
              onClick={async () => {
                const response = await fetch("/api/v1/auth/signout", { method: "POST" }).catch(() => null);
                if (response?.ok) window.location.replace("/auth/signin");
                else window.alert("Could not sign out. Please try again.");
              }}
              title="Sign out"
              className={`rounded-md p-1.5 ${sidebarMuted} ${sidebarHover}`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const toggleSidebar = () => {
    const next = !collapsed;
    setCollapsed(next);
    void fetch("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sidebarCollapsed: next }),
    }).catch(() => undefined);
  };

  return (
    <div className="flex min-h-dvh w-full bg-[var(--acc-bg)] text-[var(--acc-text-primary)]">
      {/* Desktop Sticky 100dvh Sidebar */}
      <aside
        className={cn(
          `hidden lg:block sticky top-0 h-dvh shrink-0 transition-[width] duration-200 border-r ${sidebarBorder}`,
          collapsed ? "w-[72px]" : "w-64"
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-dvh w-72 max-w-[85vw]">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[var(--acc-border)] bg-[var(--acc-surface)]/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-[var(--acc-text-secondary)] hover:bg-zinc-100 dark:hover:bg-zinc-800 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm truncate">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.label}>
                  {idx > 0 && <span className="text-[var(--acc-text-secondary)]">/</span>}
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      className="text-[var(--acc-text-secondary)] hover:text-[#EA5003] truncate"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-semibold text-[var(--acc-text-primary)] truncate">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-2 rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-1.5">
              <Search className="h-4 w-4 text-[var(--acc-text-secondary)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses, users, policies..."
                className="w-48 bg-transparent text-xs text-[var(--acc-text-primary)] placeholder:text-[var(--acc-text-secondary)] focus:outline-none"
                aria-label="Workspace search"
              />
              <kbd className="rounded border border-[var(--acc-border)] px-1.5 py-0.5 text-[10px] text-[var(--acc-text-secondary)]">
                ⌘K
              </kbd>
            </div>

            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="rounded-lg border border-[var(--acc-border)] p-2 text-[var(--acc-text-secondary)] hover:text-[var(--acc-text-primary)]"
              aria-label="Toggle color theme"
              title="Toggle light/dark theme"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => { const opening = !notificationsOpen; setNotificationsOpen(opening); if (opening) void refreshNotifications(); }}
                disabled={!notificationsReady}
                className="relative rounded-lg border border-[var(--acc-border)] p-2 text-[var(--acc-text-secondary)] hover:text-[var(--acc-text-primary)]"
                aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ""}`}
                aria-expanded={notificationsOpen}
                aria-busy={!notificationsReady}
                aria-controls="notification-menu"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#EA5003] px-1 text-center text-[9px] font-bold leading-4 text-white">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}
              </button>
              {notificationsOpen && <div id="notification-menu" className="absolute right-0 top-11 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><b className="text-sm">Notifications</b><p className="text-[11px] text-slate-500">{unreadNotifications} unread</p></div><button type="button" disabled={!unreadNotifications || notificationsUpdating} onClick={async () => { if (!await updateNotificationReadState({ action: "read_all" })) return; setNotifications((items) => items.map((item) => ({ ...item, isRead: true }))); setUnreadNotifications(0); }} className="text-xs font-semibold text-[#B9470C] disabled:opacity-40">Mark all read</button></div>
                {notificationsError && <p role="status" className="px-4 py-3 text-xs text-rose-700">{notificationsError}</p>}
                <div className="max-h-80 overflow-y-auto">{notifications.slice(0, 6).map((item) => <button type="button" disabled={notificationsUpdating} key={item.id} onClick={async () => { if (!item.isRead) { if (!await updateNotificationReadState({ action: "read", id: item.id })) return; setNotifications((items) => items.map((current) => current.id === item.id ? { ...current, isRead: true } : current)); setUnreadNotifications((count) => Math.max(0, count - 1)); } setNotificationsOpen(false); window.location.assign(item.actionUrl && /^\/[^/\\]/.test(item.actionUrl) ? item.actionUrl : notificationsHref); }} className={`block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-orange-50 disabled:cursor-wait ${item.isRead ? "bg-white" : "bg-orange-50/40"}`}><span className="flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.isRead ? "bg-slate-200" : "bg-[#EA5003]"}`}/><span className="min-w-0"><b className="block truncate text-xs">{item.title}</b><span className="mt-0.5 block line-clamp-2 text-[11px] text-slate-500">{item.body}</span></span></span></button>)}{!notifications.length && !notificationsError && <p className="px-4 py-8 text-center text-xs text-slate-500">You’re all caught up.</p>}</div>
                <Link href={notificationsHref} onClick={() => setNotificationsOpen(false)} className="block px-4 py-3 text-center text-xs font-bold text-[#B9470C] hover:bg-orange-50">View notification center</Link>
              </div>}
            </div>
          </div>
        </header>

        {/* Development Demo Mode Banner (never rendered in production) */}
        {isDemoMode && (
          <div className="border-b border-amber-300/70 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 lg:px-6">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                DEVELOPMENT DEMO MODE — Data is saved locally for this development instance; no live Supabase connection
              </span>
              <Link
                href="/auth/signin"
                className="font-bold text-[#EA5003] underline underline-offset-2"
              >
                Switch Demo Role
              </Link>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
