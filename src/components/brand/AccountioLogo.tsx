import React from "react";

interface AccountioLogoProps {
  variant?: "light-bg" | "dark-bg";
  compact?: boolean;
  subtitle?: string;
}

/**
 * Accountio AI brand mark + wordmark.
 * Matches the Accountio visual identity (#EA5003 cross mark with two accent dots).
 */
export function AccountioLogo({
  variant = "light-bg",
  compact = false,
  subtitle = "accountio.ai",
}: AccountioLogoProps) {
  const textColor = variant === "dark-bg" ? "text-white" : "text-[#171717] dark:text-white";
  const subColor = variant === "dark-bg" ? "text-zinc-400" : "text-[#626872] dark:text-zinc-400";
  const dotColor = variant === "dark-bg" ? "#FFFFFF" : "#171717";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Accountio orange cross */}
        <rect x="13" y="3" width="10" height="30" rx="2.5" fill="#EA5003" />
        <rect x="3" y="13" width="30" height="10" rx="2.5" fill="#EA5003" />
        {/* Signature two accent dots */}
        <circle cx="7.5" cy="7.5" r="3" fill={dotColor} />
        <circle cx="28.5" cy="28.5" r="3" fill={dotColor} />
      </svg>

      {!compact && (
        <div className="flex flex-col leading-tight">
          <span className={`text-base font-bold tracking-tight ${textColor}`}>
            Accountio
          </span>
          {subtitle && (
            <span className={`text-[11px] font-medium ${subColor}`}>{subtitle}</span>
          )}
        </div>
      )}
    </div>
  );
}
