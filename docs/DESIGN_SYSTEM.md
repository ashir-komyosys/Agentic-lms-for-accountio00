# Accountio Agentic LMS — Design System

## V3 shared controls

AppShell establishes one vertical scroll area for each workspace and one for the navigation. The logo, profile, header and compact mobile navigation retain their fixed positions. Native Dialog provides modal focus, Escape and accessible titles. Use it for focused editing and reserve the existing primary tokens for actions. The public landing retains Accountio orange and existing imagery. See [motion rules](ANIMATION_SYSTEM.md).

**Source of Truth:** `D:\NEW_LMS\src\app\globals.css`, `D:\NEW_LMS\src\app\layout.tsx`, `D:\NEW_LMS\src\components\providers\ThemeProvider.tsx`, `D:\NEW_LMS\src\components\brand\AccountioLogo.tsx`

## 1. Brand Identity

- **Brand:** Accountio AI (`accountio.ai`)
- **Product:** Accountio Agentic LMS
- **Public Educational Identity:** Accountio AI Academy
- **Primary Mark:** `AccountioLogo` (`src/components/brand/AccountioLogo.tsx`) and app favicon `src/app/icon.svg`, preserving the `#EA5003` cross geometry and signature dots with `light-bg`, `dark-bg`, and `auto` (`dark:fill-white`) variants. (Note: `accountiologowithwhitedots.webp` and `appicon(1).png` were not included in the repository media assets; SVG brand assets preserve exact proportions without distortion.)
- **Hero Photography:** `public/images/hero-students.jpg` rendered via `next/image` on the landing hero (`src/app/page.tsx`) and Teacher/Student featured dashboard banners (`src/components/dashboard/DemoRoleDashboard.tsx`).

## 2. Color & Semantic Token Architecture

All surfaces, text layers, focus rings, and semantic statuses use CSS custom properties declared in `:root` and `.dark` inside `src/app/globals.css`:

| Semantic Token | Light Mode Value | Dark Mode (`.dark`) | Usage |
| --- | --- | --- | --- |
| `--background` | `#F8F9FB` | `#111113` | Level 0 application canvas |
| `--surface` | `#FFFFFF` | `#18181B` | Level 1 cards, sidebar, drawers |
| `--surface-elevated` | `#FFFFFF` | `#202024` | Level 2–4 elevated surfaces |
| `--surface-muted` | `#F3F4F6` | `#242429` | Nested summary boxes & tracks |
| `--surface-warm` | `#FFFCF8` | `#1F1815` | Certificate & warm highlight panels |
| `--primary` | `#EA5003` | `#F26419` | Primary brand actions & active indicators |
| `--primary-hover` | `#D94700` | `#FF7833` | Primary hover state |
| `--primary-pressed` | `#B83D00` | `#EA5003` | Active press state |
| `--primary-accessible` | `#B93D00` | `#FF8747` | High-contrast orange text & eyebrows |
| `--primary-subtle` | `#FFF1E8` | `#2C1810` | Active nav & icon chip backgrounds |
| `--primary-soft` | `#FFF7F2` | `#24150F` | Subtle tinted cards & demo bar tint |
| `--text-primary` | `#191817` | `#F4F4F5` | Primary headings & table copy |
| `--text-secondary` | `#53565D` | `#B4B4BE` | Supporting copy & descriptions |
| `--text-muted` | `#686B73` | `#8E8E99` | Metadata, timestamps, field hints |
| `--border` | `#E5E7EB` | `#2A2A30` | Standard hairline borders |
| `--border-strong` | `#D1D5DB` | `#3B3B44` | Hover borders & dashed empty frames |
| `--success` / `--success-bg` | `#167451` / `#EAF8F1` | `#34D399` / `rgba(16,185,129,0.14)` | Approved / Passed / Active states |
| `--warning` / `--warning-bg` | `#A65D00` / `#FFF5E5` | `#FBBF24` / `rgba(245,158,11,0.14)` | Pending / Demo / Late states |
| `--danger` / `--danger-bg` | `#B42318` / `#FFF0EE` | `#F87171` / `rgba(239,68,68,0.14)` | Rejected / Revoked / Explicit Deny |
| `--info` / `--info-bg` | `#2457A7` / `#EEF4FF` | `#60A5FA` / `rgba(59,130,246,0.14)` | Informational & status banners |
| `--ai-accent` / `--ai-accent-bg` | `#6852B7` / `#F3F0FF` | `#A78BFA` / `rgba(139,92,246,0.15)` | AI Munshi / research badges |

## 3. Typography & Spacing

- **Interface Sans:** `Inter` via `next/font/google` (`--font-inter`) with safe CSS `var(--font-inter, ui-sans-serif)` fallback stack so computed styles never fall back to serif.
- **Monospace:** `JetBrains Mono` (`--font-jetbrains-mono`) for credential IDs, tokens, and session codes.
- **Editorial Serif:** `Source Serif 4` (`--font-serif-editorial`), reserved selectively for certificate recipient display typography.
- **Numeric Precision:** `.tabular-nums` (`font-variant-numeric: tabular-nums`) applied across `KpiCard`, progress percentages, grade tables, timestamps, and verification metadata.
- **Spacing & Radii:** 4px/8px grid (`gap-2`..`gap-6`, `p-4`..`p-6`), `11px` form controls (`.acc-form-field`), `16px–20px` cards (`rounded-2xl`), and `22px` dialogs.

## 4. Theme Persistence & Anti-Flash

- `src/app/layout.tsx` injects `themeInitScript` in `<head>` reading `localStorage.getItem('accountio-lms-theme')` and toggling `.dark` prior to hydration (`suppressHydrationWarning` on `<html>` only).
- `ThemeProvider.tsx` synchronizes `light`, `dark`, and `system` media queries (`prefers-color-scheme: dark`).
- `UserSettingsWorkspace.tsx` calls `setTheme(...)` both immediately on radio selection and on persisted save.
