import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  id,
  className,
  interactive = false,
  children,
}: {
  id?: string;
  className?: string;
  interactive?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      className={cn(
        "rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] transition-[border-color,box-shadow,transform] duration-200 ease-[var(--ease-accountio)]",
        interactive &&
          "hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export type BadgeTone = "brand" | "success" | "warning" | "error" | "info" | "neutral" | "ai";

export function StatusBadge({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<BadgeTone, string> = {
    brand:
      "bg-[var(--primary-subtle)] text-[var(--primary-accessible)] border-[var(--primary)]/20",
    success:
      "bg-[var(--success-bg)] text-[var(--success)] border-[var(--success)]/20",
    warning:
      "bg-[var(--warning-bg)] text-[var(--warning)] border-[var(--warning)]/20",
    error:
      "bg-[var(--danger-bg)] text-[var(--danger)] border-[var(--danger)]/20",
    info:
      "bg-[var(--info-bg)] text-[var(--info)] border-[var(--info)]/20",
    ai:
      "bg-[var(--ai-accent-bg)] text-[var(--ai-accent)] border-[var(--ai-accent)]/20",
    neutral:
      "bg-[var(--surface-muted)] text-[var(--text-secondary)] border-[var(--border)]",
  };

  const dotColors: Record<BadgeTone, string> = {
    brand: "bg-[var(--primary)]",
    success: "bg-[var(--success)]",
    warning: "bg-[var(--warning)]",
    error: "bg-[var(--danger)]",
    info: "bg-[var(--info)]",
    ai: "bg-[var(--ai-accent)]",
    neutral: "bg-[var(--text-muted)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight",
        tones[tone],
        className
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dotColors[tone])} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  icon,
  trend,
  className,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  trend?: { label: string; tone?: BadgeTone };
  className?: string;
}) {
  return (
    <Card className={cn("p-4 sm:p-4.5 acc-animate-fade-up", className)}>
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium leading-snug text-[var(--text-muted)]">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[26px]">
            {value}
          </p>
          {sublabel && (
            <p className="mt-1 text-xs leading-snug text-[var(--text-secondary)]">{sublabel}</p>
          )}
          {trend && (
            <div className="mt-2">
              <StatusBadge tone={trend.tone ?? "neutral"}>{trend.label}</StatusBadge>
            </div>
          )}
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
          {icon}
        </div>
      </div>
    </Card>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  badge,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            {eyebrow}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}

export function SectionHeader({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <div className="flex items-start gap-2.5 min-w-0">
        {icon && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[var(--text-primary)] sm:text-[15px]">{title}</h2>
          {description && (
            <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">{description}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function AlertBanner({
  tone = "info",
  icon,
  title,
  children,
  action,
  role = "status",
  className,
}: {
  tone?: "info" | "success" | "warning" | "error";
  icon?: React.ReactNode;
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  role?: "status" | "alert" | "note" | "region";
  className?: string;
}) {
  const styles = {
    info: "border-[var(--info)]/25 bg-[var(--info-bg)] text-[var(--info)]",
    success: "border-[var(--success)]/25 bg-[var(--success-bg)] text-[var(--success)]",
    warning: "border-[var(--warning)]/25 bg-[var(--warning-bg)] text-[var(--warning)]",
    error: "border-[var(--danger)]/25 bg-[var(--danger-bg)] text-[var(--danger)]",
  };
  return (
    <div
      role={role}
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm acc-animate-fade-up",
        styles[tone],
        className
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
        <div className="min-w-0">
          {title && <p className="font-bold">{title}</p>}
          <div className="leading-5">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = "brand",
  className,
}: {
  value: number;
  max?: number;
  label?: string;
  tone?: "brand" | "success" | "warning";
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  const barColor =
    tone === "success"
      ? "bg-[var(--success)]"
      : tone === "warning"
      ? "bg-[var(--warning)]"
      : "bg-[var(--primary)]";

  return (
    <div className={cn("w-full", className)}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--text-secondary)]">{label}</span>
          <span className="font-semibold text-[var(--text-primary)] tabular-nums">{pct}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500 ease-[var(--ease-accountio)]", barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function ProgressRing({
  value,
  size = 76,
  strokeWidth = 7,
  label,
}: {
  value: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-muted)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-[var(--ease-accountio)]"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums">{pct}%</span>
        {label && <span className="text-[10px] text-[var(--text-muted)]">{label}</span>}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)]">
        {icon}
      </div>
      <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("acc-shimmer rounded-xl", className)} />;
}

export const buttonVariants = {
  primary:
    "bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] active:bg-[var(--primary-pressed)] active:scale-[0.99] shadow-[var(--shadow-sm)]",
  secondary:
    "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]",
  ghost:
    "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]",
  danger:
    "border border-[var(--danger)]/30 bg-[var(--danger-bg)] text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white",
};
