# Accountio Agentic LMS — Reusable UI Component Library

All shared UI components are implemented in TypeScript under `D:\NEW_LMS\src\components\` and consume semantic tokens from `globals.css`.

## Core Primitives (`src/components/ui/primitives.tsx`)

- **`Card`**: Elevation-aware container (`surface`, `interactive` with hover elevation, `warm`, and `muted` variants; `rounded-2xl` border and shadow tokens).
- **`StatusBadge`**: Semantic pill supporting `brand`, `success`, `warning`, `error`, `info`, `ai`, and `neutral` tones plus optional status dot and leading icon.
- **`KpiCard`**: Metric tile with label, tabular numeric value, optional `sublabel`, optional `StatusBadge` trend indicator, and tinted `h-9 w-9` icon badge.
- **`PageHeader`**: Consistent page title bar with uppercase eyebrow, `<h1>`, subtitle description, optional `badge`, and responsive `actions` slot.
- **`SectionHeader`**: Panel heading with optional icon badge, `<h2>`, subtitle, and right-aligned action link/control.
- **`AlertBanner`**: Accessible notice banner (`role="status" | "alert" | "note" | "region"`) supporting `info`, `success`, `warning`, and `error` tones.
- **`ProgressBar`** & **`ProgressRing`**: Smooth width/stroke-dashoffset SVG & CSS progress meters with `role="progressbar"` and `tabular-nums` percentage readouts.
- **`EmptyState`** & **`SkeletonBlock`**: Consistent empty guidance frames with call-to-action slots and shimmer loading placeholders.
- **`buttonVariants`**: Standardized Tailwind class sets for `primary`, `secondary`, `ghost`, and `danger` actions.

## Accessible Dialogs (`src/components/ui/dialog.tsx`)

Replaced all browser-native `window.confirm` and `window.prompt` calls across workspaces with focus-managed modals:
- **`Dialog`**: Backdrop-blur modal container (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`), Escape key handler, initial focus, and trigger focus restoration on close.
- **`ConfirmDialog`**: Primary or destructive confirmation modal with busy/disabled states.
- **`PromptDialog`**: Reason-validated modal `<form>` with configurable `minLength` character enforcement and live character counter (used in quiz reset requests, certificate revocations, recommendation reasons, and correction approvals/rejections).

## Interactive Controls (`src/components/ui/interactive.tsx`)

- **`Accordion`**: Keyboard-accessible FAQ and detail accordion with `aria-expanded` and `aria-controls`.
- **`TabList`**: Accessible `role="tablist"` / `role="tab"` switcher with `aria-selected` and tabular optional counts.

## Data Visualization (`src/components/ui/charts.tsx`)

Built with Recharts (`ResponsiveContainer`, theme CSS variable tooltips):
- **`EnrollmentTrendChart`**: Orange area/line chart used on platform/institutional overview cards and reports.
- **`WeeklyBarChart`**: Rounded vertical bar chart used on Operations dashboards and Reports previews.

## Layout & Brand Modules

- **`AccountioLogo`** (`src/components/brand/AccountioLogo.tsx`): Multi-variant logo mark (`auto`, `light-bg`, `dark-bg`).
- **`AuthSplitShell`** (`src/components/auth/AuthSplitShell.tsx`): V2 charcoal (`#191817`) left showcase panel with layered `#EA5003` SVG wave lines + responsive right form frame.
- **`LandingInteractive`** (`src/components/landing/LandingInteractive.tsx`): `LandingNavbar`, `LearningExperienceShowcase`, `InlineCertificateVerifier`, and `LandingFaq`.
- **`AppShell`** (`src/components/layout/AppShell.tsx`) & **`RoleNav`** (`src/components/layout/RoleNav.tsx`): Unified workspace chrome across all 5 roles.
- **`FloatingAgentPanel`** (`src/components/agents/FloatingAgentPanel.tsx`): Contextual Ask AI Munshi drawer connected to `/api/v1/agents`.
