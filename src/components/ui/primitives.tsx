import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      className={cn(
        "rounded-xl border border-[var(--acc-border)] bg-[var(--acc-surface)] shadow-xs transition-colors",
        className
      )}
    >
      {children}
    </div>
  );
}

export function StatusBadge({
  tone = "neutral",
  children,
}: {
  tone?: "brand" | "success" | "warning" | "error" | "info" | "neutral";
  children: React.ReactNode;
}) {
  const tones = {
    brand: "bg-[#FFF7F2] text-[#EA5003] border-[#EA5003]/25 dark:bg-[#2A1810] dark:text-[#FF7A38]",
    success: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
    warning: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
    error: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800",
    info: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
    neutral: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        tones[tone]
      )}
    >
      {children}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--acc-text-secondary)]">{label}</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--acc-text-primary)]">
            {value}
          </p>
          {sublabel && (
            <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">{sublabel}</p>
          )}
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--acc-warm-surface)] text-[#EA5003]">
          {icon}
        </div>
      </div>
    </Card>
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
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--acc-border)] bg-[var(--acc-surface)] px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--acc-warm-surface)] text-[#EA5003]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[var(--acc-text-primary)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--acc-text-secondary)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70",
        className
      )}
    />
  );
}
