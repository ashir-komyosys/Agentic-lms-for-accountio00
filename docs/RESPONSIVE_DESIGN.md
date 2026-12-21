# Accountio Agentic LMS — Responsive Design

V3 uses a viewport-height shell. The main and sidebar have independent scroll containers and the header stays outside the main pane. Below the desktop breakpoint, navigation opens as a native modal drawer. Tables retain horizontal scrolling within their card. The public program showcase changes to native swipe and scroll snapping on smaller screens. See [browser results](UI_TEST_RESULTS.md) for verified widths. Architecture

## 1. Breakpoint Strategy

Implemented mobile-first using Tailwind CSS v4 breakpoints (`sm`, `md`, `lg`, `xl`) and verified in Chromium (Microsoft Edge) at:
- **Mobile:** `360×800`, `390×844`
- **Tablet:** `768×1024`, `1024×768`
- **Laptop / Desktop:** `1366×768`, `1440×900`

## 2. Shell & Navigation Adaptation

- **Desktop (`lg:` / `1024px+`):** Persistent left sidebar (`w-[260px]` expanded, `w-[76px]` collapsed) with collapsible navigation groups, sticky top bar with breadcrumbs, `Ctrl+K` / `⌘K` search command modal, Ask AI header trigger, theme toggle, notification popover, and settings shortcut.
- **Mobile & Narrow Tablet (`< lg`):**
  - Left sidebar converts into a slide-in overlay drawer opened from the header menu button or mobile bottom bar.
  - Persistent bottom navigation bar provides 4 role-specific quick destinations (`Home`, 2 primary role tools, plus `All tools` drawer trigger) with `pb-24` main scroll padding so content is never obscured.
  - Floating bottom-right `Ask AI Munshi` pill (`FloatingAgentPanel.tsx`) is hidden below `md:` (`hidden ... md:inline-flex`) so it never collides with the mobile bottom navigation bar; mobile users launch Ask AI directly from the top header sparkle button (`accountio:open-ai-assistant`).

## 3. Grids, Tables, Auth & Landing Adaptation

- **Landing (`src/app/page.tsx`):** Responsive navbar collapses secondary anchor links into a mobile toggle menu (`LandingNavbar`); split hero stacks copy above imagery seamlessly; feature grids adapt `grid-cols-1 → md:grid-cols-2/3 → lg:grid-cols-4`.
- **Authentication (`AuthSplitShell.tsx`):** Decorative charcoal left panel stacks cleanly on `< lg` screens while prioritizing the form panel; `max-w-md` form container prevents excessive line lengths.
- **KPIs & Tables:** Dashboard KPI rows progress `grid-cols-2 → md:grid-cols-3 → xl:grid-cols-6`; data tables use `overflow-x-auto` containers and responsive stacked card layouts on narrow screens.

## 4. Measured Horizontal Overflow Verification

All 25 captured screenshots across `360px`, `390px`, `768px`, `1024px`, `1366px`, and `1440px` measured `documentElement.scrollWidth === window.innerWidth` (`overflowPx: 0`).
