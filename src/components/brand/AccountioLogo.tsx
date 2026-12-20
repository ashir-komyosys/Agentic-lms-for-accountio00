import React from "react";

interface AccountioLogoProps {
  variant?: "light-bg" | "dark-bg" | "auto";
  compact?: boolean;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
}

/**
 * Accountio AI official brand mark + wordmark.
 * Preserves the #EA5003 cross geometry with signature corner dots.
 */
export function AccountioLogo({
  variant = "auto",
  compact = false,
  subtitle = "accountio.ai",
  size = "md",
}: AccountioLogoProps) {
  const textColor =
    variant === "dark-bg"
      ? "text-white"
      : variant === "light-bg"
      ? "text-[#191817]"
      : "text-[var(--text-primary)]";
  const subColor =
    variant === "dark-bg"
      ? "text-zinc-400"
      : variant === "light-bg"
      ? "text-[#686B73]"
      : "text-[var(--text-muted)]";

  const iconSize = size === "sm" ? 24 : size === "lg" ? 34 : 28;

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="13" y="3" width="10" height="30" rx="2.5" fill="#EA5003" />
        <rect x="3" y="13" width="30" height="10" rx="2.5" fill="#EA5003" />
        <circle
          cx="7.5"
          cy="7.5"
          r="3"
          className={variant === "dark-bg" ? "fill-white" : variant === "light-bg" ? "fill-[#191817]" : "fill-[#191817] dark:fill-white"}
        />
        <circle
          cx="28.5"
          cy="28.5"
          r="3"
          className={variant === "dark-bg" ? "fill-white" : variant === "light-bg" ? "fill-[#191817]" : "fill-[#191817] dark:fill-white"}
        />
      </svg>

      {!compact && (
        <div className="flex flex-col leading-none">
          <span className={`text-[15px] font-bold tracking-tight ${textColor}`}>
            accountio<span className="text-[#EA5003]">.ai</span>
          </span>
          {subtitle && subtitle !== "accountio.ai" && (
            <span className={`mt-0.5 text-[11px] font-medium ${subColor}`}>
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
