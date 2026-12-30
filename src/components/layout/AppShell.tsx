"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Home,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Menu,
  Moon,
  QrCode,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { AccountioLogo } from "@/components/brand/AccountioLogo";
import { useTheme } from "@/components/providers/ThemeProvider";
import { Dialog } from "@/components/ui/dialog";
import { ADMIN_ROUTE_GROUPS, ORG_ROUTE_GROUPS, SECONDARY_ROUTE_PERMISSIONS, STUDENT_ROUTE_GROUPS, TEACHER_ROUTE_GROUPS } from "@/components/layout/RoleNav";
import { cn } from "@/lib/utils";
import type { AppRoleCode } from "@/types/domain";

type GlobalSearchItem = {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  href: string;
};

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

type ShellNotification = {
  id: string;
  title: string;
  body: string;
  category: string;
  createdAt: string;
  isRead: boolean;
  popupDismissedAt?: string | null;
  actionUrl: string | null;
};

type ShellCacheEntry = {
  settingsFetchedAt?: number;
  sidebarCollapsed?: boolean;
  theme?: "light" | "dark" | "system";
  reducedMotion?: boolean;
  sessionFetchedAt?: number;
  identity?: { name: string; email: string };
  avatarUrl?: string | null;
  effectivePermissions?: string[];
  notificationsFetchedAt?: number;
  notifications?: ShellNotification[];
  unreadNotifications?: number;
};

const SHELL_CACHE_TTL_MS = 15_000;
const shellBootstrapCache = new Map<string, ShellCacheEntry>();
const InsideAppShellContext = React.createContext(false);

const ROUTE_BREADCRUMB_LABELS: Record<string, string> = {
  users: "Users & Access",
  academics: "Courses & Curriculum",
  courses: "My Courses",
  research: "Research & AI",
  reports: "Reports & Certificates",
  settings: "Settings & Governance",
  organizations: "Organizations",
  permissions: "Roles & Permissions",
  policies: "Policies",
  "action-center": "Action Center",
  students: "Students & Approvals",
  "learning-path": "My Learning",
  assessments: "Assessments",
  "schedule-attendance": "Schedule & Attendance",
  projects: "My Projects",
  progress: "My Progress",
  assignments: "Assignments",
  quizzes: "Quizzes",
  attendance: "Attendance",
  schedules: "Timetable",
  certificates: "Certificates",
  portfolio: "Portfolio",
  resources: "Resources",
  discussions: "Discussions",
  "group-projects": "Group Projects",
  announcements: "Announcements",
  notifications: "Notifications",
  support: "Help & Support",
  ai: "Munshi Tutor",
};

export function AppShell(props: AppShellProps) {
  const insideShell = React.useContext(InsideAppShellContext);
  if (insideShell) {
    return <>{props.children}</>;
  }
  return (
    <InsideAppShellContext.Provider value={true}>
      <WorkspaceShell key={props.userEmail + ":" + props.roleCode} {...props} />
    </InsideAppShellContext.Provider>
  );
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
  const cacheKey = `${userEmail}:${roleCode}`;
  const cachedShell = shellBootstrapCache.get(cacheKey);
  const nowOnMount = Date.now();
  const hasFreshSession =
    cachedShell?.sessionFetchedAt !== undefined &&
    nowOnMount - cachedShell.sessionFetchedAt < SHELL_CACHE_TTL_MS;
  const hasFreshSettings =
    cachedShell?.settingsFetchedAt !== undefined &&
    nowOnMount - cachedShell.settingsFetchedAt < SHELL_CACHE_TTL_MS;
  const hasFreshNotifications =
    cachedShell?.notificationsFetchedAt !== undefined &&
    nowOnMount - cachedShell.notificationsFetchedAt < SHELL_CACHE_TTL_MS;

  const [collapsed, setCollapsed] = useState(cachedShell?.sidebarCollapsed ?? false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const drawerTrigger = useRef<HTMLElement | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const scrollKey = `accountio:nav-scroll:${roleCode}`;
  const [identity, setIdentity] = useState(cachedShell?.identity ?? { name: userName, email: userEmail });
  const [avatarUrl, setAvatarUrl] = useState<string | null>(cachedShell?.avatarUrl ?? null);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [remoteSearchResults, setRemoteSearchResults] = useState<GlobalSearchItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [effectivePermissions, setEffectivePermissions] = useState<Set<string> | null>(
    cachedShell?.effectivePermissions ? new Set(cachedShell.effectivePermissions) : null
  );
  const [permissionCheckComplete, setPermissionCheckComplete] = useState(
    Boolean(cachedShell?.effectivePermissions)
  );
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<ShellNotification[]>(
    cachedShell?.notifications ?? []
  );
  const [unreadNotifications, setUnreadNotifications] = useState(
    cachedShell?.unreadNotifications ?? 0
  );
  const [notificationsError, setNotificationsError] = useState("");
  const [notificationsReady, setNotificationsReady] = useState(
    Boolean(cachedShell?.notifications)
  );
  const [notificationsUpdating, setNotificationsUpdating] = useState(false);
  const [signoutError, setSignoutError] = useState("");
  const [quizLocked, setQuizLocked] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);

  useEffect(() => {
    if (roleCode !== "SUPER_ADMIN") return;
    let active = true;
    void fetch("/api/v1/approvals?status=PENDING", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        const count = Array.isArray(json.approvals)
          ? json.approvals.length
          : Array.isArray(json.items)
          ? json.items.length
          : typeof json.total === "number"
          ? json.total
          : 0;
        setPendingApprovalsCount(count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [roleCode, pathname]);

  useEffect(() => {
    const onQuizLock = (event: Event) => {
      const custom = event as CustomEvent<{ locked?: boolean }>;
      setQuizLocked(Boolean(custom.detail?.locked));
    };
    window.addEventListener("accountio:quiz-lock", onQuizLock);
    return () => window.removeEventListener("accountio:quiz-lock", onQuizLock);
  }, []);

  function openDrawer(trigger: HTMLElement) {
    drawerTrigger.current = trigger;
    setMobileOpen(true);
  }

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!mobileOpen || !drawer) return;
    drawer.showModal();
    const media = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (media.matches) setMobileOpen(false); };
    media.addEventListener("change", closeOnDesktop);
    closeOnDesktop();
    return () => {
      media.removeEventListener("change", closeOnDesktop);
      drawer.close();
      drawerTrigger.current?.focus({ preventScroll: true });
    };
  }, [mobileOpen]);

  const roleSlug =
    roleCode === "ORGANIZATION_COORDINATOR"
      ? "organization"
      : roleCode.toLowerCase().replace("_", "-");

  const resolvedBreadcrumbs = useMemo(() => {
    if (roleCode === "CUSTOM") return breadcrumbs;
    const activePath = pendingHref ?? pathname;
    const prefix = `/dashboard/${roleSlug}`;
    if (activePath === prefix || activePath === `${prefix}/`) {
      return [{ label: "Dashboard" }];
    }
    const rest = activePath.startsWith(`${prefix}/`) ? activePath.slice(prefix.length + 1) : "";
    const firstSeg = rest.split("/")[0] || "";
    const label = ROUTE_BREADCRUMB_LABELS[firstSeg];
    return label ? [{ label }] : breadcrumbs;
  }, [breadcrumbs, pathname, pendingHref, roleCode, roleSlug]);
  const notificationsHref = `/dashboard/${roleSlug}/notifications`;
  const settingsHref = `/dashboard/${roleSlug}/settings`;

  const refreshNotifications = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("Notifications could not be loaded.");
      const data = await response.json();
      const nextList = data.notifications as ShellNotification[];
      const nextUnread = data.unreadCount as number;
      setNotifications(nextList);
      setUnreadNotifications(nextUnread);
      setNotificationsError("");
      const prev = shellBootstrapCache.get(cacheKey) ?? {};
      shellBootstrapCache.set(cacheKey, {
        ...prev,
        notificationsFetchedAt: Date.now(),
        notifications: nextList,
        unreadNotifications: nextUnread,
      });
    } catch {
      setNotificationsError("Notifications could not be loaded.");
    } finally {
      setNotificationsReady(true);
    }
  }, [cacheKey]);

  const updateNotificationReadState = async (
    payload: { action: "read_all" } | { action: "read"; id: string } | { action: "dismiss_popup"; id: string }
  ) => {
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

  const pendingPopups = useMemo(() => {
    const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return notifications.filter((n) => {
      const cat = n.category.toUpperCase();
      return (
        (cat === "ANNOUNCEMENT" || cat === "ALERT") &&
        !n.popupDismissedAt &&
        new Date(n.createdAt).getTime() >= cutoff
      );
    });
  }, [notifications]);

  const activePopup = !quizLocked ? pendingPopups[0] ?? null : null;

  async function dismissPopup(id: string) {
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, popupDismissedAt: nowIso } : item))
    );
    const prevCache = shellBootstrapCache.get(cacheKey);
    if (prevCache?.notifications) {
      shellBootstrapCache.set(cacheKey, {
        ...prevCache,
        notifications: prevCache.notifications.map((item) =>
          item.id === id ? { ...item, popupDismissedAt: nowIso } : item
        ),
      });
    }
    await updateNotificationReadState({ action: "dismiss_popup", id });
  }

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!hasFreshNotifications) {
      void refreshNotifications();
    }
  }, [hasFreshNotifications, refreshNotifications]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let active = true;
    if (!hasFreshSettings) {
      fetch("/api/v1/settings", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (!active || !data?.settings) return;
          let hasBrowserPreference = false;
          try {
            const stored = localStorage.getItem("accountio-lms-theme");
            hasBrowserPreference = stored === "light" || stored === "dark";
          } catch {
            // An explicit account preference can still be applied without browser storage.
          }
          if (!hasBrowserPreference && data.settings.theme === "dark") setTheme("dark");
          setCollapsed(Boolean(data.settings.sidebarCollapsed));
          document.documentElement.classList.toggle(
            "reduce-motion",
            Boolean(data.settings.reducedMotion)
          );
          const nextAvatarUrl = typeof data?.profile?.avatarUrl === "string" && data.profile.avatarUrl ? data.profile.avatarUrl : null;
          setAvatarUrl(nextAvatarUrl);
          setAvatarLoadFailed(false);
          const prev = shellBootstrapCache.get(cacheKey) ?? {};
          shellBootstrapCache.set(cacheKey, {
            ...prev,
            settingsFetchedAt: Date.now(),
            avatarUrl: nextAvatarUrl,
            sidebarCollapsed: Boolean(data.settings.sidebarCollapsed),
            theme: data.settings.theme,
            reducedMotion: Boolean(data.settings.reducedMotion),
          });
        })
        .catch(() => undefined);
    }

    const applyUpdatedSettings = (event: Event) => {
      const settings = (
        event as CustomEvent<{
          theme?: "light" | "dark" | "system";
          sidebarCollapsed?: boolean;
          reducedMotion?: boolean;
        }>
      ).detail;
      if (settings?.theme) setTheme(settings.theme);
      if (settings?.sidebarCollapsed !== undefined) setCollapsed(settings.sidebarCollapsed);
      if (settings?.reducedMotion !== undefined) {
        document.documentElement.classList.toggle("reduce-motion", settings.reducedMotion);
      }
      const prev = shellBootstrapCache.get(cacheKey) ?? {};
      shellBootstrapCache.set(cacheKey, {
        ...prev,
        settingsFetchedAt: Date.now(),
        ...(settings?.sidebarCollapsed !== undefined ? { sidebarCollapsed: settings.sidebarCollapsed } : {}),
        ...(settings?.theme !== undefined ? { theme: settings.theme } : {}),
        ...(settings?.reducedMotion !== undefined ? { reducedMotion: settings.reducedMotion } : {}),
      });
    };
    const applyAvatarUpdate = (event: Event) => {
      const nextUrl = (event as CustomEvent<{ avatarUrl?: string | null }>).detail?.avatarUrl ?? null;
      setAvatarUrl(nextUrl);
      setAvatarLoadFailed(false);
      const prev = shellBootstrapCache.get(cacheKey) ?? {};
      shellBootstrapCache.set(cacheKey, { ...prev, avatarUrl: nextUrl });
    };
    window.addEventListener("accountio:user-settings-updated", applyUpdatedSettings);
    window.addEventListener("accountio:user-avatar-updated", applyAvatarUpdate);
    return () => {
      active = false;
      window.removeEventListener("accountio:user-settings-updated", applyUpdatedSettings);
      window.removeEventListener("accountio:user-avatar-updated", applyAvatarUpdate);
    };
  }, [cacheKey, hasFreshSettings, setTheme]);

  useEffect(() => {
    if (hasFreshSession) return;
    let active = true;
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!active) return;
        const nextIdentity =
          data?.user?.fullName && data.user.email
            ? { name: data.user.fullName as string, email: data.user.email as string }
            : undefined;
        const nextPerms: string[] = Array.isArray(data?.effectivePermissions)
          ? data.effectivePermissions
          : [];
        if (nextIdentity) setIdentity(nextIdentity);
        setEffectivePermissions(new Set(nextPerms));
        const prev = shellBootstrapCache.get(cacheKey) ?? {};
        shellBootstrapCache.set(cacheKey, {
          ...prev,
          sessionFetchedAt: Date.now(),
          ...(nextIdentity ? { identity: nextIdentity } : {}),
          effectivePermissions: nextPerms,
        });
      })
      .catch(() => {
        if (active) setEffectivePermissions(new Set());
      })
      .finally(() => {
        if (active) setPermissionCheckComplete(true);
      });
    return () => {
      active = false;
    };
  }, [cacheKey, hasFreshSession]);

  const visibleNavGroups = useMemo(
    () =>
      navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              !item.permissionKey ||
              effectivePermissions?.has(item.permissionKey) === true
          ),
        }))
        .filter((group) => group.items.length > 0),
    [navGroups, effectivePermissions]
  );

  const visibleItems = useMemo(
    () => visibleNavGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.title }))),
    [visibleNavGroups]
  );

  useEffect(() => {
    const nav = sidebarRef.current;
    if (!nav || !permissionCheckComplete) return;
    try { nav.scrollTop = Number(sessionStorage.getItem(scrollKey)) || 0; } catch {}
    const active = nav.querySelector('[aria-current="page"]');
    if (!active) return;
    const navRect = nav.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    if (activeRect.top < navRect.top) nav.scrollTop += activeRect.top - navRect.top;
    else if (activeRect.bottom > navRect.bottom) nav.scrollTop += activeRect.bottom - navRect.bottom;
  }, [pathname, permissionCheckComplete, scrollKey]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleItems.slice(0, 8);
    return visibleItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.href.toLowerCase().includes(q)
    );
  }, [searchQuery, visibleItems]);

  useEffect(() => {
    if (!searchOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(searchQuery.trim())}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted) {
            setRemoteSearchResults(Array.isArray(data.results) ? data.results : []);
          }
        }
      } catch {
        // Ignore abort / transient search fetch errors
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, searchQuery]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!permissionCheckComplete) return;
    const activeItem = navGroups
      .flatMap((group) => group.items)
      .find((item) => !item.href.includes("#") && item.href === pathname && item.permissionKey);
    const secondaryPerm = roleCode === "SUPER_ADMIN" ? SECONDARY_ROUTE_PERMISSIONS[pathname] : undefined;
    const requiredPermission = activeItem?.permissionKey ?? secondaryPerm;
    if (!requiredPermission || effectivePermissions?.has(requiredPermission) === true) return;
    const workspaceHome: Record<AppRoleCode, string> = {
      SUPER_ADMIN: "/dashboard/super-admin",
      ADMIN: "/dashboard/admin",
      ORGANIZATION_COORDINATOR: "/dashboard/organization",
      TEACHER: "/dashboard/teacher",
      STUDENT: "/dashboard/student",
      CUSTOM: "/auth/signin",
    };
    router.replace(workspaceHome[roleCode]);
  }, [permissionCheckComplete, effectivePermissions, navGroups, pathname, roleCode, router]);

  const toggleSidebar = () => {
    const next = !collapsed;
    setCollapsed(next);
    void fetch("/api/v1/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sidebarCollapsed: next }),
    }).catch(() => undefined);
  };

  const handleSignOut = async () => {
    setSignoutError("");
    shellBootstrapCache.clear();
    const response = await fetch("/api/v1/auth/signout", { method: "POST" }).catch(() => null);
    if (response?.ok) {
      window.location.replace("/auth/signin");
    } else {
      setSignoutError("Could not sign out. Please try again.");
    }
  };

  const mobileTabs = useMemo(() => {
    const allowedHrefs = new Set(visibleItems.map((item) => item.href));
    const candidates: Record<AppRoleCode, Array<{ label: string; href: string; icon: React.ReactNode }>> = {
      SUPER_ADMIN: [
        { label: "Home", href: "/dashboard/super-admin", icon: <Home className="h-4 w-4" /> },
        { label: "Users", href: "/dashboard/super-admin/users", icon: <Users className="h-4 w-4" /> },
        { label: "Academics", href: "/dashboard/super-admin/academics", icon: <BookOpen className="h-4 w-4" /> },
        { label: "Settings", href: "/dashboard/super-admin/settings", icon: <Settings className="h-4 w-4" /> },
      ],
      ADMIN: [
        { label: "Home", href: "/dashboard/admin", icon: <Home className="h-4 w-4" /> },
        { label: "Approvals", href: "/dashboard/admin/action-center", icon: <CheckSquare className="h-4 w-4" /> },
        { label: "Courses", href: "/dashboard/admin#courses", icon: <BookOpen className="h-4 w-4" /> },
      ],
      ORGANIZATION_COORDINATOR: [
        { label: "Dashboard", href: "/dashboard/organization", icon: <Home className="h-4 w-4" /> },
        { label: "Students", href: "/dashboard/organization/students", icon: <Users className="h-4 w-4" /> },
        { label: "Progress", href: "/dashboard/organization/academics", icon: <BarChart3 className="h-4 w-4" /> },
        { label: "Reports", href: "/dashboard/organization/reports", icon: <ClipboardList className="h-4 w-4" /> },
        { label: "Settings", href: "/dashboard/organization/settings", icon: <Settings className="h-4 w-4" /> },
      ],
      TEACHER: [
        { label: "Home", href: "/dashboard/teacher", icon: <Home className="h-4 w-4" /> },
        { label: "Attendance", href: "/dashboard/teacher/attendance", icon: <QrCode className="h-4 w-4" /> },
        { label: "Grading", href: "/dashboard/teacher/assignments", icon: <ClipboardList className="h-4 w-4" /> },
      ],
      STUDENT: [
        { label: "Dashboard", href: "/dashboard/student", icon: <Home className="h-4 w-4" /> },
        { label: "Learning", href: "/dashboard/student/learning-path", icon: <BookOpen className="h-4 w-4" /> },
        { label: "Assessments", href: "/dashboard/student/assessments", icon: <ClipboardList className="h-4 w-4" /> },
        { label: "Schedule", href: "/dashboard/student/schedule-attendance", icon: <Calendar className="h-4 w-4" /> },
        { label: "Progress", href: "/dashboard/student/progress", icon: <BarChart3 className="h-4 w-4" /> },
      ],
      CUSTOM: [{ label: "Home", href: "/dashboard", icon: <Home className="h-4 w-4" /> }],
    };

    return candidates[roleCode].filter((tab) =>
      allowedHrefs.has(tab.href) || tab.label === "Home"
    );
  }, [roleCode, visibleItems]);

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-[var(--surface)] text-[var(--text-primary)]">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
        <Link href="/" className="focus:outline-none">
          <AccountioLogo
            variant="auto"
            compact={!isMobile && collapsed}
            subtitle={!isMobile && collapsed ? "" : "Agentic LMS"}
          />
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
            aria-label="Close navigation drawer"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Role / Workspace Context (omitted for compact 5/6-item role sidebars unless multi-workspace) */}
      {(!collapsed || isMobile) && ((roleCode !== "SUPER_ADMIN" && roleCode !== "ADMIN" && roleCode !== "STUDENT" && roleCode !== "TEACHER") || Boolean(organizationName) || availableWorkspaces.length > 1) && (
        <div className="shrink-0 border-b border-[var(--border)] px-3.5 py-3">
          <div className="rounded-xl border border-[var(--primary)]/15 bg-[var(--primary-soft)] px-3 py-2 text-xs">
            <div className="truncate font-bold text-[var(--primary-accessible)]">{roleLabel}</div>
            {organizationName && (
              <div className="mt-0.5 truncate text-[11px] font-medium text-[var(--text-secondary)]">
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
                    "rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors",
                    pathname.startsWith(ws.href)
                      ? "bg-[var(--primary-subtle)] text-[var(--primary-accessible)]"
                      : "bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {ws.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Scrollable Navigation */}
      <nav
        aria-label="Primary Workspace Navigation"
        ref={isMobile ? undefined : sidebarRef}
        onScroll={isMobile ? undefined : (event) => {
          if (!permissionCheckComplete) return;
          try { sessionStorage.setItem(scrollKey, String(event.currentTarget.scrollTop)); } catch {}
        }}
        className="acc-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3"
      >
        {visibleNavGroups.map((group) => {
          const isGroupCollapsed = Boolean(group.title) && Boolean(collapsedGroups[group.title]) && (!collapsed || isMobile);
          return (
            <div key={group.title || "primary"}>
              {group.title && (!collapsed || isMobile) && (
                <button
                  type="button"
                  aria-expanded={!isGroupCollapsed}
                  onClick={() =>
                    setCollapsedGroups((current) => ({
                      ...current,
                      [group.title]: !current[group.title],
                    }))
                  }
                  className="mb-1.5 flex w-full items-center justify-between px-2.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform duration-150",
                      isGroupCollapsed && "-rotate-90"
                    )}
                  />
                </button>
              )}
              {!isGroupCollapsed && (
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const currentSearch =
                      pendingHref && pendingHref.includes("?")
                        ? pendingHref.slice(pendingHref.indexOf("?"))
                        : typeof window !== "undefined"
                        ? window.location.search
                        : "";
                    const effectivePath = (pendingHref ?? pathname).split("?")[0];
                    const mappedStudentParent = roleCode === "STUDENT" ? STUDENT_ROUTE_GROUPS[effectivePath] : undefined;
                    const mappedOrgParent = roleCode === "ORGANIZATION_COORDINATOR" ? ORG_ROUTE_GROUPS[effectivePath] : undefined;
                    const mappedTeacherParent = roleCode === "TEACHER" ? TEACHER_ROUTE_GROUPS[effectivePath] : undefined;
                    const mappedAdminParent = roleCode === "ADMIN" ? ADMIN_ROUTE_GROUPS[effectivePath] : undefined;
                    const [itemPath, itemQuery] = item.href.split("?");
                    const hasQueryMatch = itemQuery
                      ? currentSearch.includes(itemQuery)
                      : !group.items.some(
                          (sibling) =>
                            sibling.href !== item.href &&
                            sibling.href.startsWith(`${itemPath}?`) &&
                            currentSearch.includes(sibling.href.split("?")[1] ?? "")
                        );
                    const isActive =
                      (effectivePath === itemPath && hasQueryMatch) ||
                      mappedStudentParent === item.href ||
                      mappedOrgParent === item.href ||
                      mappedTeacherParent === item.href ||
                      mappedAdminParent === item.href ||
                      (!itemQuery && itemPath.split("/").length > 3 && effectivePath.startsWith(itemPath) && hasQueryMatch);
                    const resolvedBadge =
                      item.href === "/dashboard/super-admin/users?tab=approvals" && pendingApprovalsCount > 0
                        ? pendingApprovalsCount
                        : item.badge;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          prefetch={true}
                          onClick={() => {
                            if (item.href !== `${pathname}${currentSearch}`) setPendingHref(item.href);
                            if (isMobile) setMobileOpen(false);
                          }}
                          aria-current={isActive ? "page" : undefined}
                          aria-label={collapsed && !isMobile ? item.label : undefined}
                          title={collapsed && !isMobile ? item.label : undefined}
                          className={cn(
                            "group flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150",
                            isActive
                              ? "bg-[var(--primary-subtle)] font-semibold text-[var(--primary-accessible)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                          )}
                        >
                          <span
                            className={cn(
                              "shrink-0 transition-colors",
                              isActive
                                ? "text-[var(--primary)]"
                                : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                            )}
                          >
                            {item.icon}
                          </span>
                          {(!collapsed || isMobile) && (
                            <>
                              <span className="flex-1 truncate">{item.label}</span>
                              {resolvedBadge !== undefined && (
                                <span
                                  className={cn(
                                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                                    isActive
                                      ? "bg-[var(--primary)] text-white"
                                      : "bg-[var(--primary-subtle)] text-[var(--primary-accessible)]"
                                  )}
                                >
                                  {resolvedBadge}
                                </span>
                              )}
                            </>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom Profile & Sign Out */}
      <div className="shrink-0 border-t border-[var(--border)] p-3">
        {signoutError && (
          <p role="alert" className="mb-2 rounded-lg bg-[var(--danger-bg)] px-2.5 py-1.5 text-[11px] text-[var(--danger)]">
            {signoutError}
          </p>
        )}
        <div className={cn("flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-2", collapsed && !isMobile && "flex-col")}>
          <Link
            href={settingsHref}
            title="Profile & Settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--primary)] text-xs font-bold text-white"
          >
            {avatarUrl && !avatarLoadFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={identity.name}
                onError={() => setAvatarLoadFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              identity.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0])
                .join("")
                .toUpperCase() || "AC"
            )}
          </Link>
          {(!collapsed || isMobile) && (
            <Link href={settingsHref} className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{identity.name}</p>
              <p className="truncate text-[11px] text-[var(--text-muted)]">{identity.email}</p>
            </Link>
          )}
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
            >
              <LogOut className="h-4 w-4" />
            </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--background)] text-[var(--text-primary)]">
      {/* Desktop Sticky Sidebar */}
      <aside
        className={cn(
          "hidden lg:block h-full min-h-0 shrink-0 border-r border-[var(--border)] transition-[width] duration-200 ease-[var(--ease-accountio)]",
          collapsed ? "w-[72px]" : "w-[248px]"
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <dialog ref={drawerRef} aria-label="Workspace navigation"
          onCancel={event => { event.preventDefault(); setMobileOpen(false); }}
          onClick={event => { if (event.target === event.currentTarget) setMobileOpen(false); }}
          className="m-0 h-dvh max-h-none w-72 max-w-[85vw] overscroll-contain bg-transparent p-0 shadow-[var(--shadow-float)] backdrop:bg-black/50 acc-animate-slide-left">
          {renderSidebarContent(true)}
        </dialog>
      )}

      {/* Main Content Column */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {pendingHref && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-[var(--primary-soft)]"
          >
            <div className="h-full w-1/2 animate-pulse bg-[var(--primary)]" />
          </div>
        )}
        {/* Top Header */}
        <header className="relative z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={event => openDrawer(event.currentTarget)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm">
              <Link
                href={`/dashboard/${roleSlug}`}
                aria-label="Workspace home"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--primary-accessible)]"
              >
                <Home className="h-3.5 w-3.5" />
              </Link>
              {resolvedBreadcrumbs.map((crumb) => (
                <React.Fragment key={crumb.label}>
                  <span className="text-[var(--text-muted)]">&rsaquo;</span>
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      className="truncate text-[var(--text-secondary)] transition-colors hover:text-[var(--primary-accessible)]"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Command Search Trigger */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden h-9 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:inline-flex"
              aria-label="Open workspace search"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search tools & pages…</span>
              <kbd className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] md:hidden"
              aria-label="Search workspace"
            >
              <Search className="h-4 w-4" />
            </button>



            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
              aria-label="Toggle color theme"
              title="Toggle light/dark theme"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {/* Notifications Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const opening = !notificationsOpen;
                  setNotificationsOpen(opening);
                  if (opening) void refreshNotifications();
                }}
                disabled={!notificationsReady}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ""}`}
                aria-expanded={notificationsOpen}
                aria-busy={!notificationsReady}
                aria-controls="notification-menu"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[var(--primary)] px-1 text-center text-[9px] font-bold leading-4 text-white tabular-nums">
                    {unreadNotifications > 99 ? "99+" : unreadNotifications}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  id="notification-menu"
                  className="absolute right-0 top-11 z-50 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-float)] acc-animate-scale-in"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                    <div>
                      <b className="text-sm">Notifications</b>
                      <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {unreadNotifications} unread
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!unreadNotifications || notificationsUpdating}
                      onClick={async () => {
                        if (!(await updateNotificationReadState({ action: "read_all" }))) return;
                        setNotifications((items) =>
                          items.map((item) => ({ ...item, isRead: true }))
                        );
                        setUnreadNotifications(0);
                      }}
                      className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline disabled:opacity-40"
                    >
                      Mark all read
                    </button>
                  </div>

                  {notificationsError && (
                    <p role="status" className="px-4 py-3 text-xs text-[var(--danger)]">
                      {notificationsError}
                    </p>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border)]">
                    {notifications.slice(0, 6).map((item) => (
                      <button
                        type="button"
                        disabled={notificationsUpdating}
                        key={item.id}
                        onClick={async () => {
                          if (!item.isRead) {
                            if (!(await updateNotificationReadState({ action: "read", id: item.id }))) {
                              return;
                            }
                            setNotifications((items) =>
                              items.map((current) =>
                                current.id === item.id ? { ...current, isRead: true } : current
                              )
                            );
                            setUnreadNotifications((count) => Math.max(0, count - 1));
                          }
                          setNotificationsOpen(false);
                          window.location.assign(
                            item.actionUrl && /^\/[^/\\]/.test(item.actionUrl)
                              ? item.actionUrl
                              : notificationsHref
                          );
                        }}
                        className={cn(
                          "block w-full px-4 py-3 text-left transition hover:bg-[var(--primary-soft)] disabled:cursor-wait",
                          item.isRead ? "bg-[var(--surface)]" : "bg-[var(--primary-soft)]/50"
                        )}
                      >
                        <span className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                              item.isRead ? "bg-[var(--border-strong)]" : "bg-[var(--primary)]"
                            )}
                          />
                          <span className="min-w-0">
                            <b className="block truncate text-xs text-[var(--text-primary)]">
                              {item.title}
                            </b>
                            <span className="mt-0.5 block line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                              {item.body}
                            </span>
                          </span>
                        </span>
                      </button>
                    ))}
                    {!notifications.length && !notificationsError && (
                      <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        You&apos;re all caught up.
                      </p>
                    )}
                  </div>

                  <Link
                    href={notificationsHref}
                    onClick={() => setNotificationsOpen(false)}
                    className="block border-t border-[var(--border)] px-4 py-3 text-center text-xs font-bold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                  >
                    View notification center
                  </Link>
                </div>
              )}
            </div>

            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-label="Profile menu"
                aria-expanded={profileMenuOpen}
                title={`${identity.name} (${roleLabel})`}
                className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-[var(--primary)]/25 bg-[var(--primary-subtle)] text-xs font-bold text-[var(--primary-accessible)] transition hover:border-[var(--primary)] hover:bg-[var(--primary)] hover:text-white"
              >
                {avatarUrl && !avatarLoadFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={identity.name}
                    onError={() => setAvatarLoadFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  identity.name
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join("")
                    .toUpperCase() || "AC"
                )}
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-float)] acc-animate-scale-in">
                  <div className="border-b border-[var(--border)] px-4 py-3">
                    <p className="truncate text-xs font-bold text-[var(--text-primary)]">{identity.name}</p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">{identity.email}</p>
                    <span className="mt-1 inline-block rounded-full bg-[var(--primary-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--primary-accessible)]">
                      {roleCode.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div className="p-1.5 text-xs">
                    <Link
                      href={`${settingsHref}${roleCode === "SUPER_ADMIN" ? "?tab=security&section=profile" : ""}`}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                    >
                      <UserRound className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      My profile
                    </Link>
                    <Link
                      href={settingsHref}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Account settings
                    </Link>
                    <Link
                      href={`${settingsHref}${roleCode === "SUPER_ADMIN" ? "?tab=security&section=security" : "#security"}`}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Change password
                    </Link>
                    {roleCode === "STUDENT" && (
                      <>
                        <Link
                          href={`${settingsHref}#notifications`}
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                        >
                          <Bell className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          Notification preferences
                        </Link>
                        <Link
                          href="/dashboard/student/support"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                        >
                          <LifeBuoy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          Help &amp; support
                        </Link>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTheme(resolvedTheme === "dark" ? "light" : "dark");
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)]"
                    >
                      <span className="flex items-center gap-2.5">
                        {resolvedTheme === "dark" ? (
                          <Sun className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        ) : (
                          <Moon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        )}
                        Theme preferences
                      </span>
                      <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                        {resolvedTheme === "dark" ? "Dark" : "Light"}
                      </span>
                    </button>
                  </div>
                  <div className="border-t border-[var(--border)] p-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void handleSignOut();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-[var(--danger)] transition hover:bg-[var(--danger-bg)]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Development Demo Mode Banner (never rendered in production) */}
        {isDemoMode && (
          <div className="border-b border-[var(--warning)]/25 bg-[var(--warning-bg)] px-4 py-2 text-xs text-[var(--warning)] lg:px-6">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                DEVELOPMENT DEMO MODE — Data is saved locally for this development instance; no live Supabase connection
              </span>
              <Link
                href="/auth/signin"
                className="font-bold text-[var(--primary-accessible)] underline underline-offset-2"
              >
                Switch Demo Role
              </Link>
            </div>
          </div>
        )}

        {/* Main Workspace Content */}
        <main id="workspace-content" tabIndex={0} aria-label="Workspace content"
          className="acc-scroll min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1440px] p-4 pb-24 lg:p-6 lg:pb-8">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-[var(--border)] bg-[var(--surface)]/95 px-2 py-1.5 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      >
        {mobileTabs.map((tab) => {
          const active =
            tab.href.split("/").length > 3
              ? pathname.startsWith(tab.href)
              : pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex min-w-[60px] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-semibold transition",
                active ? "text-[var(--primary)]" : "text-[var(--text-muted)]"
              )}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={event => openDrawer(event.currentTarget)}
          className="flex min-w-[60px] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-semibold text-[var(--text-muted)]"
        >
          <LayoutGrid className="h-4 w-4" />
          <span>All tools</span>
        </button>
      </nav>

      {activePopup && (
        <aside
          role="status"
          aria-live="polite"
          className={cn(
            "fixed right-4 top-20 z-[80] w-[calc(100vw-2rem)] max-w-sm rounded-2xl border p-4 shadow-[var(--shadow-float)] acc-animate-scale-in",
            activePopup.category.toUpperCase() === "ALERT"
              ? "border-[var(--warning)]/40 bg-[var(--warning-bg)]"
              : "border-[var(--primary)]/30 bg-[var(--surface)]"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span
                className={cn(
                  "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                  activePopup.category.toUpperCase() === "ALERT"
                    ? "bg-[var(--warning)] text-white"
                    : "bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                )}
              >
                <Bell className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--primary-accessible)]">
                  {activePopup.category.toUpperCase() === "ALERT" ? "Urgent Alert" : "Announcement"}
                  {pendingPopups.length > 1 ? ` · 1 of ${pendingPopups.length}` : ""}
                </p>
                <h3 className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                  {activePopup.title}
                </h3>
                <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                  {activePopup.body}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close floating alert"
              onClick={() => void dismissPopup(activePopup.id)}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2">
            {activePopup.actionUrl && (
              <Link
                href={activePopup.actionUrl}
                onClick={() => void dismissPopup(activePopup.id)}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
              >
                View details
              </Link>
            )}
            <button
              type="button"
              onClick={() => void dismissPopup(activePopup.id)}
              className="rounded-xl bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[var(--primary-hover)]"
            >
              Got it
            </button>
          </div>
        </aside>
      )}

      {effectivePermissions?.has("agents.execute") &&
        !quizLocked &&
        !pathname.endsWith("/ai") &&
        !pathname.startsWith("/dashboard/super-admin/settings") &&
        !pathname.startsWith("/dashboard/super-admin/users") &&
        !pathname.startsWith("/dashboard/super-admin/research") && (
        <Link href={`/dashboard/${roleSlug}/ai`} prefetch={false}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-white shadow-[var(--shadow-float)] transition-colors hover:bg-[var(--primary-hover)] lg:bottom-6 lg:right-6">
          <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask Munshi Tutor
        </Link>
      )}

      {/* Global Search / Command Palette */}
      <Dialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Search Accountio Workspace"
        description="Find authorized users, organizations, courses, policies, reports, or actions."
      >
        <div className="space-y-3">
          <div className="flex h-11 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 focus-within:border-[var(--primary)] focus-within:shadow-[0_0_0_3px_var(--focus-ring)]">
            <Search className="h-4 w-4 text-[var(--text-muted)]" />
            <input
              autoFocus
              onKeyDown={event => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  event.currentTarget.closest("dialog")?.querySelector<HTMLElement>("a[href]")?.focus();
                } else if (event.key === "Enter") {
                  const firstHref = remoteSearchResults[0]?.href ?? searchMatches[0]?.href;
                  if (firstHref) {
                    event.preventDefault();
                    setSearchOpen(false);
                    router.push(firstHref);
                  }
                }
              }}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search users, organizations, courses, policies…"
              aria-label="Search authorized workspace records and pages"
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>
          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {searchMatches.length > 0 && (
              <div className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Workspaces & Pages
                </p>
                {searchMatches.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs transition hover:bg-[var(--primary-soft)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[var(--primary)]">{item.icon}</span>
                      <span className="truncate font-semibold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{item.group || "Workspace"}</span>
                  </Link>
                ))}
              </div>
            )}

            {(searchLoading || remoteSearchResults.length > 0) && (
              <div className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {searchLoading ? "Searching records…" : "Matching Records & Actions"}
                </p>
                {remoteSearchResults.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    prefetch={false}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs transition hover:bg-[var(--primary-soft)]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text-primary)]">{item.title}</p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">{item.subtitle}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                      {item.category}
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {!searchLoading && !searchMatches.length && !remoteSearchResults.length && (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No matching pages or records found in your authorized scope.
              </p>
            )}
          </div>
        </div>
      </Dialog>
    </div>
  );
}
