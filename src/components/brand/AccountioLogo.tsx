import React from "react";
import Image from "next/image";

interface AccountioLogoProps {
  variant?: "light-bg" | "dark-bg" | "auto";
  compact?: boolean;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
}

/**
 * Accountio AI official brand mark + wordmark.
 * Uses the official Accountio mark assets with light/dark background variants.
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
      {variant === "dark-bg" ? (
        <Image
          src="/images/accountio-logo-white-dots.webp"
          alt="Accountio AI"
          width={iconSize}
          height={iconSize}
          className="shrink-0 object-contain"
          priority
        />
      ) : variant === "light-bg" ? (
        <Image
          src="/images/accountio-logo-dark-dots.png"
          alt="Accountio AI"
          width={iconSize}
          height={iconSize}
          className="shrink-0 object-contain"
          priority
        />
      ) : (
        <>
          <Image
            src="/images/accountio-logo-dark-dots.png"
            alt="Accountio AI"
            width={iconSize}
            height={iconSize}
            className="shrink-0 object-contain [html.dark_&]:hidden"
            priority
          />
          <Image
            src="/images/accountio-logo-white-dots.webp"
            alt="Accountio AI"
            width={iconSize}
            height={iconSize}
            className="hidden shrink-0 object-contain [html.dark_&]:block"
            priority
          />
        </>
      )}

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
