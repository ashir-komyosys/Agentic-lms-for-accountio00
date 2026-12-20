# Accountio Agentic LMS — Accessibility Notes

## Implemented Accessibility Controls (Observed in Code)

1. **Semantic Structure & Landmarks:**
   - All pages expose a single primary `<h1>` landmark inside `<main>` (verified across all 25 captured browser views: `hasH1: true`) plus `<header>`, `<aside>`, `<nav aria-label="...">`, and `<footer>` elements.
   - Breadcrumbs use `<nav aria-label="Breadcrumb">` in `AppShell.tsx`.
2. **Accessible Focus & Keyboard Support:**
   - Global `:focus-visible` rule (`2px solid var(--primary)`, `2px` offset) in `globals.css`.
   - `AppShell.tsx` binds `Ctrl+K` / `⌘K` for workspace search (`Escape` closes search and mobile/notification overlays).
   - `Dialog`, `ConfirmDialog`, and `PromptDialog` (`src/components/ui/dialog.tsx`) set `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, trap/move focus on open, close on `Escape`, and restore focus to the triggering element on close.
   - Replaced native blocking `window.confirm` and `window.prompt` calls with accessible modal forms containing explicit `<label>` elements and validation character counters.
3. **ARIA Roles, Labels & Live Status:**
   - `AlertBanner` distinguishes live feedback (`role="status"` / `role="alert"`) from static informational notes (`role="note"`).
   - `ProgressBar` exposes `role="progressbar"`, `aria-valuenow`, `aria-valuemin="0"`, and `aria-valuemax="100"`.
   - `Accordion` buttons expose `aria-expanded` and `aria-controls`; `TabList` exposes `role="tablist"`, `role="tab"`, and `aria-selected`.
   - Password inputs include accessible `"Show password"` / `"Hide password"` button labels (`signin/page.tsx`, `register/page.tsx`, `set-password/page.tsx`).
   - Status communication pairs text labels with color and icons (`StatusBadge`) rather than relying on color alone.
4. **Reduced Motion & Contrast:**
   - Honors OS `prefers-reduced-motion: reduce` and persisted user `reducedMotion` (`html.reduce-motion`) in `globals.css` and `UserSettingsWorkspace.tsx`.
   - Uses darker accessible orange (`#B93D00` light / `#FF8747` dark) for small text/eyebrows while keeping `#EA5003` / `#F26419` for primary fills and large accents.

## Accessibility Verification Status

- Keyboard navigation, Escape handling, dialog labeling, role attributes, and DOM focus behaviors were exercised indirectly via the 11 Playwright E2E acceptance journeys and visual DOM inspection.
- A formal automated WCAG 2.2 AA audit (e.g., `@axe-core/playwright`) and screen-reader assistive-technology pass (NVDA/VoiceOver) have **not** yet been run and remain recommended before production launch.
