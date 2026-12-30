"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Bell, Check, LogOut, Moon, ShieldCheck, Sun, Trash2, Upload, UserRound } from "lucide-react";
import { useTheme } from "@/components/providers/ThemeProvider";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

type UserSettings = {
  theme: "light" | "dark" | "system";
  preferredLocale: "en" | "ur" | "roman-ur";
  sidebarCollapsed: boolean;
  reducedMotion: boolean;
  notifications: {
    announcements: boolean;
    academicReminders: boolean;
    attendanceUpdates: boolean;
    gradeUpdates: boolean;
    researchUpdates: boolean;
    supportUpdates: boolean;
    simulatedEmail: boolean;
  };
  updatedAt: string;
};

type SettingsResponse = {
  profile: {
    userId: string;
    fullName: string;
    displayName: string;
    email: string;
    phone: string;
    biography: string;
    role: string;
    avatarUrl?: string | null;
    organizationName: string | null;
    academic: { rollNumber: string | null; department: string | null; semester: string | null };
  };
  settings: UserSettings;
  security: {
    sessionType: string;
    mfaAvailable: boolean;
    passwordChangeAvailable: boolean;
    notice: string;
  };
};

const notificationChoices: Array<{
  key: keyof UserSettings["notifications"];
  label: string;
  description: string;
}> = [
  {
    key: "announcements",
    label: "Announcements",
    description: "Updates from your platform, organization, courses, and batches.",
  },
  {
    key: "academicReminders",
    label: "Academic reminders",
    description: "Upcoming classes, assignment deadlines, and learning activity reminders.",
  },
  {
    key: "attendanceUpdates",
    label: "Attendance updates",
    description: "Attendance session and record changes for your account.",
  },
  {
    key: "gradeUpdates",
    label: "Grades and feedback",
    description: "Assessment results, grading feedback, and review decisions.",
  },
  {
    key: "researchUpdates",
    label: "Research activity",
    description: "Tasks, contributions, technical reviews, and authorization updates.",
  },
  {
    key: "supportUpdates",
    label: "Support replies",
    description: "Replies and status changes for your support tickets.",
  },
  {
    key: "simulatedEmail",
    label: "Simulated email preference",
    description: "Saved for future integration; no email is sent in demo mode.",
  },
];

function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center justify-between gap-5 border-b border-[var(--border)] py-3 last:border-0"
    >
      <span>
        <span className="block text-sm font-semibold text-[var(--text-primary)]">{label}</span>
        <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{description}</span>
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-9 shrink-0 accent-[var(--primary)]"
      />
    </label>
  );
}

export function UserSettingsWorkspace({ roleLabel }: { roleLabel: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/v1/settings", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message ?? "Settings could not be loaded.");
        return body as SettingsResponse;
      })
      .then((body) => {
        if (!active) return;
        setData(body);
        document.documentElement.classList.toggle("reduce-motion", body.settings.reducedMotion);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Settings could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateProfile(field: "displayName" | "phone" | "biography", value: string) {
    setData((current) =>
      current ? { ...current, profile: { ...current.profile, [field]: value } } : current
    );
  }

  function updateSetting<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    if (key === "theme") {
      setTheme(value as UserSettings["theme"]);
    }
    if (key === "reducedMotion") {
      document.documentElement.classList.toggle("reduce-motion", Boolean(value));
    }
    setData((current) =>
      current ? { ...current, settings: { ...current.settings, [key]: value } } : current
    );
  }

  function updateNotification(key: keyof UserSettings["notifications"], value: boolean) {
    setData((current) =>
      current
        ? {
            ...current,
            settings: {
              ...current.settings,
              notifications: { ...current.settings.notifications, [key]: value },
            },
          }
        : current
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/v1/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: data.profile.displayName,
          phone: data.profile.phone,
          biography: data.profile.biography,
          theme: resolvedTheme,
          preferredLocale: data.settings.preferredLocale,
          sidebarCollapsed: data.settings.sidebarCollapsed,
          reducedMotion: data.settings.reducedMotion,
          notifications: data.settings.notifications,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Settings could not be saved.");
      setData(body as SettingsResponse);
      setTheme(body.settings.theme === "system" ? resolvedTheme : body.settings.theme);
      document.documentElement.classList.toggle("reduce-motion", body.settings.reducedMotion);
      window.dispatchEvent(
        new CustomEvent("accountio:user-settings-updated", { detail: body.settings })
      );
      setMessage("Your settings have been saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Settings could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarBusy(true);
    setMessage("");
    setError("");
    try {
      const formData = new FormData();
      formData.append("avatar", file);
      const response = await fetch("/api/v1/settings/avatar", { method: "POST", body: formData });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Photo upload failed.");
      setData((current) =>
        current ? { ...current, profile: { ...current.profile, avatarUrl: body.avatarUrl } } : current
      );
      setAvatarLoadFailed(false);
      window.dispatchEvent(new CustomEvent("accountio:user-avatar-updated", { detail: { avatarUrl: body.avatarUrl } }));
      setMessage("Profile photo updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Photo upload failed.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function removeAvatar() {
    setAvatarBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/v1/settings/avatar", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not remove profile photo.");
      setData((current) =>
        current ? { ...current, profile: { ...current.profile, avatarUrl: null } } : current
      );
      setAvatarLoadFailed(false);
      window.dispatchEvent(new CustomEvent("accountio:user-avatar-updated", { detail: { avatarUrl: null } }));
      setMessage("Profile photo removed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove profile photo.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/auth/signout", { method: "POST" });
      if (!response.ok) throw new Error("Sign out could not be completed. Please try again.");
      window.location.assign("/auth/signin");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign out could not be completed.");
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading your settings">
        <SkeletonBlock className="h-14 w-64" />
        <SkeletonBlock className="h-72 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-bold">Settings unavailable</h1>
        <p role="alert" className="mt-2 text-xs text-[var(--danger)]">
          {error || "Your account settings could not be loaded."}
        </p>
      </Card>
    );
  }

  const initials =
    data.profile.displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${roleLabel} · Account`}
        title="Profile & Settings"
        description="Manage your personal profile, appearance preferences, accessibility, and notification choices."
        actions={
          <button
            form="account-settings-form"
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save settings"}
          </button>
        }
      />

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}

      <form
        id="account-settings-form"
        onSubmit={save}
        className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]"
      >
        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader
              icon={<UserRound className="h-4 w-4" />}
              title="Personal profile"
              description="Your verified account details and public-facing display name."
            />

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--primary-soft)] p-4">
              <div className="flex items-center gap-4">
                {data.profile.avatarUrl && !avatarLoadFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.profile.avatarUrl}
                    alt={`${data.profile.displayName || data.profile.fullName} profile photo`}
                    onError={() => setAvatarLoadFailed(true)}
                    className="h-14 w-14 shrink-0 rounded-full border border-[var(--border)] object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[var(--primary)] text-lg font-bold text-white"
                  >
                    {initials}
                  </span>
                )}
                <div>
                  <p className="text-sm font-semibold">Profile photo</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Private storage enabled for all roles (PNG, JPG, or WEBP up to 2 MB).
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)]">
                  <Upload className="h-3.5 w-3.5" />
                  {avatarBusy ? "Uploading…" : data.profile.avatarUrl ? "Change photo" : "Upload photo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={avatarBusy}
                    onChange={(e) => void uploadAvatar(e)}
                    className="sr-only"
                  />
                </label>
                {data.profile.avatarUrl && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => void removeAvatar()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="acc-form-field">
                Preferred display name
                <input
                  required
                  minLength={2}
                  maxLength={255}
                  value={data.profile.displayName}
                  onChange={(event) => updateProfile("displayName", event.target.value)}
                />
              </label>
              <label className="acc-form-field">
                Verified full name
                <input value={data.profile.fullName} readOnly aria-readonly="true" />
                <small className="text-[11px] font-normal text-[var(--text-muted)]">
                  Legal name changes may require account review.
                </small>
              </label>
              <label className="acc-form-field">
                Email address
                <input value={data.profile.email} readOnly aria-readonly="true" />
                <small className="text-[11px] font-normal text-[var(--text-muted)]">
                  Email change and verification require the authentication provider.
                </small>
              </label>
              <label className="acc-form-field">
                Contact phone
                <input
                  maxLength={40}
                  value={data.profile.phone}
                  onChange={(event) => updateProfile("phone", event.target.value)}
                />
              </label>
              <label className="acc-form-field sm:col-span-2">
                Biography
                <textarea
                  rows={3}
                  maxLength={800}
                  value={data.profile.biography}
                  onChange={(event) => updateProfile("biography", event.target.value)}
                  placeholder="A short introduction for your learning or teaching profile"
                />
              </label>
            </div>

            <div className="mt-4 grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 text-xs sm:grid-cols-3">
              <p>
                <span className="block text-[var(--text-muted)]">Role</span>
                <span className="mt-1 block font-semibold">
                  {data.profile.role.replaceAll("_", " ")}
                </span>
              </p>
              <p>
                <span className="block text-[var(--text-muted)]">Organization</span>
                <span className="mt-1 block font-semibold">
                  {data.profile.organizationName ?? "Accountio platform"}
                </span>
              </p>
              <p>
                <span className="block text-[var(--text-muted)]">Academic details</span>
                <span className="mt-1 block font-semibold">
                  {[
                    data.profile.academic.department,
                    data.profile.academic.semester,
                    data.profile.academic.rollNumber,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Managed by your organization"}
                </span>
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader
              icon={<Sun className="h-4 w-4" />}
              title="Appearance & accessibility"
              description="These preferences are saved to your account."
            />

            <fieldset className="mt-5">
              <legend className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                Color theme
              </legend>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {(["light", "dark"] as const).map((theme) => (
                  <label
                    key={theme}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-3 text-xs font-semibold capitalize transition ${
                      resolvedTheme === theme
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="theme"
                      value={theme}
                      checked={resolvedTheme === theme}
                      onChange={() => updateSetting("theme", theme)}
                      className="accent-[var(--primary)]"
                    />
                    {theme === "dark" ? (
                      <Moon className="h-4 w-4" />
                    ) : (
                      <Sun className="h-4 w-4" />
                    )}
                    {theme}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="acc-form-field">
                Language preference
                <select
                  value={data.settings.preferredLocale}
                  onChange={(event) =>
                    updateSetting(
                      "preferredLocale",
                      event.target.value as UserSettings["preferredLocale"]
                    )
                  }
                >
                  <option value="en">English</option>
                  <option value="ur">Urdu</option>
                  <option value="roman-ur">Roman Urdu</option>
                </select>
                <small className="text-[11px] font-normal text-[var(--text-muted)]">
                  Saved as a preference; full interface translation is not yet available.
                </small>
              </label>

              <div className="space-y-2">
                <SwitchRow
                  id="sidebar-collapsed"
                  label="Start with compact navigation"
                  description="Open the sidebar in its collapsed layout."
                  checked={data.settings.sidebarCollapsed}
                  onChange={(value) => updateSetting("sidebarCollapsed", value)}
                />
                <SwitchRow
                  id="reduced-motion"
                  label="Reduce motion"
                  description="Limit non-essential interface animation."
                  checked={data.settings.reducedMotion}
                  onChange={(value) => updateSetting("reducedMotion", value)}
                />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader
              icon={<Bell className="h-4 w-4" />}
              title="Notification preferences"
              description="Choose which optional updates you want highlighted. Account security notices remain mandatory."
            />
            <div className="mt-3">
              {notificationChoices
                .filter(
                  (c) =>
                    c.key !== "simulatedEmail" || data.security.sessionType === "DEVELOPMENT_DEMO"
                )
                .map((choice) => (
                  <SwitchRow
                    key={choice.key}
                    id={`notification-${choice.key}`}
                    label={choice.label}
                    description={choice.description}
                    checked={data.settings.notifications[choice.key]}
                    onChange={(value) => updateNotification(choice.key, value)}
                  />
                ))}
            </div>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <SectionHeader
              icon={<ShieldCheck className="h-4 w-4" />}
              title="Security & session"
              description={
                data.security.sessionType === "SUPABASE"
                  ? "Supabase session"
                  : "Development demo session"
              }
            />
            <div className="mt-4 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-4 text-xs leading-relaxed text-[var(--warning)]">
              {data.security.notice}
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span>Current session</span>
                <StatusBadge tone="success">Active in this browser</StatusBadge>
              </div>
              <div className="flex items-center justify-between">
                <span>Multi-factor authentication</span>
                <span className="font-semibold text-[var(--text-muted)]">Unavailable here</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Password changes</span>
                <span className="font-semibold text-[var(--text-muted)]">Unavailable here</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={busy}
              className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" /> Sign out this browser
            </button>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Check className="h-4 w-4 text-[var(--success)]" /> Saved to your account
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {data.security.sessionType === "SUPABASE"
                ? "Your settings are saved to your account."
                : "Your changes are stored in this local demonstration workspace."}
            </p>
            <p className="mt-3 text-[11px] text-[var(--text-muted)] tabular-nums">
              {data.settings.updatedAt
                ? `Last saved ${new Date(data.settings.updatedAt).toLocaleString()}`
                : "Not saved yet"}
            </p>
          </Card>
        </aside>
      </form>
    </div>
  );
}
