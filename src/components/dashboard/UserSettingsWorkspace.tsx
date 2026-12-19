"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Bell, Check, LogOut, Moon, ShieldCheck, Sun, UserRound, Waves } from "lucide-react";
import { useTheme } from "@/components/providers/ThemeProvider";
import { Card } from "@/components/ui/primitives";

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
    organizationName: string | null;
    academic: { rollNumber: string | null; department: string | null; semester: string | null };
  };
  settings: UserSettings;
  security: { sessionType: string; mfaAvailable: boolean; passwordChangeAvailable: boolean; notice: string };
};

const notificationChoices: Array<{ key: keyof UserSettings["notifications"]; label: string; description: string }> = [
  { key: "announcements", label: "Announcements", description: "Updates from your platform, organization, courses, and batches." },
  { key: "academicReminders", label: "Academic reminders", description: "Upcoming classes, assignment deadlines, and learning activity reminders." },
  { key: "attendanceUpdates", label: "Attendance updates", description: "Attendance session and record changes for your account." },
  { key: "gradeUpdates", label: "Grades and feedback", description: "Assessment results, grading feedback, and review decisions." },
  { key: "researchUpdates", label: "Research activity", description: "Tasks, contributions, technical reviews, and authorization updates." },
  { key: "supportUpdates", label: "Support replies", description: "Replies and status changes for your support tickets." },
  { key: "simulatedEmail", label: "Simulated email preference", description: "Saved for future integration; no email is sent in demo mode." },
];

function SwitchRow({ id, label, description, checked, onChange }: { id: string; label: string; description: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-5 border-b border-[var(--acc-border)] py-3 last:border-0">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs text-[var(--acc-text-secondary)]">{description}</span>
      </span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-5 w-9 shrink-0 accent-[#EA5003]" />
    </label>
  );
}

export function UserSettingsWorkspace({ roleLabel }: { roleLabel: string }) {
  const { setTheme } = useTheme();
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [busy, setBusy] = useState(false);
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
        setTheme(body.settings.theme);
        document.documentElement.classList.toggle("reduce-motion", body.settings.reducedMotion);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Settings could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [setTheme]);

  function updateProfile(field: "displayName" | "phone" | "biography", value: string) {
    setData((current) => current ? { ...current, profile: { ...current.profile, [field]: value } } : current);
  }

  function updateSetting<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    setData((current) => current ? { ...current, settings: { ...current.settings, [key]: value } } : current);
  }

  function updateNotification(key: keyof UserSettings["notifications"], value: boolean) {
    setData((current) => current ? { ...current, settings: { ...current.settings, notifications: { ...current.settings.notifications, [key]: value } } } : current);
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
          theme: data.settings.theme,
          preferredLocale: data.settings.preferredLocale,
          sidebarCollapsed: data.settings.sidebarCollapsed,
          reducedMotion: data.settings.reducedMotion,
          notifications: data.settings.notifications,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Settings could not be saved.");
      setData(body as SettingsResponse);
      setTheme(body.settings.theme);
      document.documentElement.classList.toggle("reduce-motion", body.settings.reducedMotion);
      window.dispatchEvent(new CustomEvent("accountio:user-settings-updated", { detail: body.settings }));
      setMessage("Your settings have been saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Settings could not be saved.");
    } finally {
      setBusy(false);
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

  if (loading) return <div className="py-16 text-center text-sm text-[var(--acc-text-secondary)]" role="status">Loading your settings…</div>;
  if (!data) return <Card className="p-6"><h1 className="text-lg font-bold">Settings unavailable</h1><p role="alert" className="mt-2 text-sm text-rose-700">{error || "Your account settings could not be loaded."}</p></Card>;

  const initials = data.profile.displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "U";
  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#EA5003]">{roleLabel} · Account</p>
          <h1 className="mt-1 text-2xl font-bold">Profile & Settings</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--acc-text-secondary)]">Manage your personal profile, workspace preferences, accessibility, and notification choices.</p>
        </div>
        <button form="account-settings-form" type="submit" disabled={busy} className="rounded-xl bg-[#EA5003] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#d94900] disabled:opacity-50">{busy ? "Saving…" : "Save settings"}</button>
      </div>

      {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <form id="account-settings-form" onSubmit={save} className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-orange-50 p-2.5 text-[#EA5003]"><UserRound className="h-5 w-5" /></span><div><h2 className="font-bold">Personal profile</h2><p className="text-xs text-[var(--acc-text-secondary)]">Your verified account details and public-facing display name.</p></div></div>
            <div className="mt-5 flex items-center gap-4 rounded-2xl bg-[var(--acc-warm-surface)] p-4">
              <span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-[#EA5003] text-lg font-bold text-white">{initials}</span>
              <div><p className="text-sm font-semibold">Profile photo</p><p className="mt-1 text-xs text-[var(--acc-text-secondary)]">Photo upload will be available after private storage is connected. This initials avatar is visible only in your settings.</p></div>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="acc-form-field">Preferred display name<input required minLength={2} maxLength={255} value={data.profile.displayName} onChange={(event) => updateProfile("displayName", event.target.value)} /></label>
              <label className="acc-form-field">Verified full name<input value={data.profile.fullName} readOnly aria-readonly="true" /><small className="font-normal text-slate-500">Legal name changes may require account review.</small></label>
              <label className="acc-form-field">Email address<input value={data.profile.email} readOnly aria-readonly="true" /><small className="font-normal text-slate-500">Email change and verification require the authentication provider.</small></label>
              <label className="acc-form-field">Contact phone<input maxLength={40} value={data.profile.phone} onChange={(event) => updateProfile("phone", event.target.value)} /></label>
              <label className="acc-form-field sm:col-span-2">Biography<textarea rows={3} maxLength={800} value={data.profile.biography} onChange={(event) => updateProfile("biography", event.target.value)} placeholder="A short introduction for your learning or teaching profile" /></label>
            </div>
            <div className="mt-4 grid gap-3 rounded-xl border border-[var(--acc-border)] p-4 text-xs sm:grid-cols-3">
              <p><span className="block text-[var(--acc-text-secondary)]">Role</span><span className="mt-1 block font-semibold">{data.profile.role.replaceAll("_", " ")}</span></p>
              <p><span className="block text-[var(--acc-text-secondary)]">Organization</span><span className="mt-1 block font-semibold">{data.profile.organizationName ?? "Accountio platform"}</span></p>
              <p><span className="block text-[var(--acc-text-secondary)]">Academic details</span><span className="mt-1 block font-semibold">{[data.profile.academic.department, data.profile.academic.semester, data.profile.academic.rollNumber].filter(Boolean).join(" · ") || "Managed by your organization"}</span></p>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-orange-50 p-2.5 text-[#EA5003]"><Sun className="h-5 w-5" /></span><div><h2 className="font-bold">Appearance & accessibility</h2><p className="text-xs text-[var(--acc-text-secondary)]">These preferences are saved to your account.</p></div></div>
            <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold">Color theme</legend><div className="grid gap-2 sm:grid-cols-3">{(["light", "dark", "system"] as const).map((theme) => <label key={theme} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm capitalize ${data.settings.theme === theme ? "border-[#EA5003] bg-orange-50 text-[#B9470C]" : "border-[var(--acc-border)]"}`}><input type="radio" name="theme" value={theme} checked={data.settings.theme === theme} onChange={() => updateSetting("theme", theme)} className="accent-[#EA5003]" />{theme === "dark" ? <Moon className="h-4 w-4" /> : theme === "system" ? <Waves className="h-4 w-4" /> : <Sun className="h-4 w-4" />}{theme}</label>)}</div></fieldset>
            <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="acc-form-field">Language preference<select value={data.settings.preferredLocale} onChange={(event) => updateSetting("preferredLocale", event.target.value as UserSettings["preferredLocale"])}><option value="en">English</option><option value="ur">Urdu</option><option value="roman-ur">Roman Urdu</option></select><small className="font-normal text-slate-500">Saved as a preference; full interface translation is not yet available.</small></label><div className="space-y-2"><SwitchRow id="sidebar-collapsed" label="Start with compact navigation" description="Open the sidebar in its collapsed layout." checked={data.settings.sidebarCollapsed} onChange={(value) => updateSetting("sidebarCollapsed", value)} /><SwitchRow id="reduced-motion" label="Reduce motion" description="Limit non-essential interface animation." checked={data.settings.reducedMotion} onChange={(value) => updateSetting("reducedMotion", value)} /></div></div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-orange-50 p-2.5 text-[#EA5003]"><Bell className="h-5 w-5" /></span><div><h2 className="font-bold">Notification preferences</h2><p className="text-xs text-[var(--acc-text-secondary)]">Choose which optional updates you want highlighted. Account security notices remain mandatory.</p></div></div>
            <div className="mt-3">{notificationChoices.filter(c => c.key !== "simulatedEmail" || data.security.sessionType === "DEVELOPMENT_DEMO").map((choice) => <SwitchRow key={choice.key} id={`notification-${choice.key}`} label={choice.label} description={choice.description} checked={data.settings.notifications[choice.key]} onChange={(value) => updateNotification(choice.key, value)} />)}</div>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-orange-50 p-2.5 text-[#EA5003]"><ShieldCheck className="h-5 w-5" /></span><div><h2 className="font-bold">Security & session</h2><p className="text-xs text-[var(--acc-text-secondary)]">{data.security.sessionType === "SUPABASE" ? "Supabase session" : "Development demo session"}</p></div></div>
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">{data.security.notice}</div>
            <div className="mt-4 space-y-3 text-sm"><div className="flex items-center justify-between"><span>Current session</span><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">Active in this browser</span></div><div className="flex items-center justify-between"><span>Multi-factor authentication</span><span className="text-xs font-semibold text-slate-500">Unavailable here</span></div><div className="flex items-center justify-between"><span>Password changes</span><span className="text-xs font-semibold text-slate-500">Unavailable here</span></div></div>
            <button type="button" onClick={() => void signOut()} disabled={busy} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--acc-border)] px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"><LogOut className="h-4 w-4" />Sign out this browser</button>
          </Card>
          <Card className="p-5"><h2 className="flex items-center gap-2 font-bold"><Check className="h-4 w-4 text-emerald-600" />Saved to your account</h2><p className="mt-2 text-xs leading-relaxed text-[var(--acc-text-secondary)]">{data.security.sessionType === "SUPABASE" ? "Your settings are saved to your account." : "Your changes are stored in this local demonstration workspace."}</p><p className="mt-3 text-[11px] text-slate-500">{data.settings.updatedAt ? `Last saved ${new Date(data.settings.updatedAt).toLocaleString()}` : "Not saved yet"}</p></Card>
        </aside>
      </form>
    </div>
  );
}
