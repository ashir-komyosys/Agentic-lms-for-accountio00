# Accountio Agentic LMS — Animation & Motion System

**Implementation:** `D:\NEW_LMS\src\app\globals.css`, `src/components/ui/primitives.tsx`, `src/components/ui/dialog.tsx`, `src/components/ui/interactive.tsx`, `src/components/dashboard/UserSettingsWorkspace.tsx`

## 1. Timing & Easing Tokens

Defined as CSS custom properties in `:root`:
- `--ease-accountio: cubic-bezier(0.22, 1, 0.36, 1)`
- `--duration-fast: 140ms` (button/input focus, hover background/border feedback)
- `--duration-base: 220ms` (dropdowns, modal entry, tab transitions)
- `--duration-slow: 320ms` (card/alert entrance and drawer transitions)

## 2. Shared Keyframe Utilities

- `.acc-animate-fade-up`: Subtle `8px` vertical reveal (`acc-fade-up`) used on KPI cards, alert banners, and expandable accordion panels.
- `.acc-animate-scale-in`: Gentle `0.98 → 1` scale-in (`acc-scale-in`) used on modals and overlays.
- `.acc-animate-slide-right` / `.acc-animate-slide-left`: Directional slide-ins for notification panels and mobile drawers.
- `.acc-shimmer`: Linear gradient shimmer animation on `SkeletonBlock` loading states.
- **Progress Transitions:** `ProgressBar` animates `width` (`duration-500`) and `ProgressRing` animates `stroke-dashoffset` (`duration-700`) using `--ease-accountio`.
- **Interactive Buttons:** Subtle `active:scale-[0.99]` or `active:scale-[0.98]` feedback without layout shift.

## 3. Motion Safety & Reduced-Motion Support

- `@media (prefers-reduced-motion: reduce)` in `globals.css` sets `scroll-behavior: auto` and collapses animation/transition durations to `0.01ms` across all elements and pseudo-elements.
- User-configurable `reducedMotion` setting in `UserSettingsWorkspace` toggles `html.reduce-motion`, applying the same `0.01ms` override globally and persisting via `/api/v1/settings`.
- Classroom QR codes in `AttendancePresentation` and `AttendanceWorkspace` remain completely static (`stroke`/matrix untouched by animation) so distance scanning is never impaired.
