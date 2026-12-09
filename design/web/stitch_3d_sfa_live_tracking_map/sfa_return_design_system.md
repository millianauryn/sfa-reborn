---
name: "SFA Return Architectural Map System"
description: "Minimalist architectural monochrome 3D map UI with high-contrast Obsidian Charcoal chrome, Pure White floating HUDs, and Electric Lime telemetry."
---

## Overview

SFA Return is an Indonesian FMCG Sales Force Automation admin platform built for precision field operations, route compliance, and Dual-GPS audit verification. The visual language pairs a crisp architectural monochrome 3D city map with high-contrast tactile floating HUD controls. Dark Obsidian Charcoal anchors the persistent command sidebar and active filter states, while Pure White floating cards and pills sit cleanly above a desaturated slate-gray isometric terrain. Electric Lime is reserved exclusively for active route telemetry and live coverage progress, while Crimson Red signals non-route deviations.

## Colors

The palette preserves the exact architectural monochrome and high-contrast telemetry colors specified for SFA Return:

- **Obsidian Charcoal (`#111827`):** Persistent left navigation rail, active HUD filter dock buttons, and primary audit CTAs.
- **Pure White (`#FFFFFF`):** Top header bar, street network, floating HUD pills, map controls, and the outlet inspector card.
- **Architectural Map Greys (`#F1F5F9`, `#E2E8F0`, `#CBD5E1`):** Ground plane, hairline borders, and isometric 3D building massing.
- **Electric Lime (`#84CC16`):** Active sales rep breadcrumb paths, live pulsing indicator dot, and call plan coverage progress fill.
- **Crimson Red (`#DC2626`):** Non-route visit deviation trails and alert indicators.
- **GPS Verified Green (`#16A34A`):** Dual-GPS verification badge and confirmed check-in status.

```yaml
colors:
  obsidian-charcoal: "#111827"
  on-obsidian-charcoal: "#FFFFFF"
  pure-white: "#FFFFFF"
  electric-lime: "#84CC16"
  on-electric-lime: "#102000"
  electric-lime-soft: "#F9FFE8"
  crimson-red: "#DC2626"
  on-crimson-red: "#FFFFFF"
  crimson-red-soft: "#FFEDEA"
  gps-verified: "#16A34A"
  on-gps-verified: "#272727"
  gps-verified-soft: "#F6FFF1"
  map-ground: "#F1F5F9"
  cool-alabaster: "#F8FAFC"
  enterprise-blue: "#1E40AF"
  royal-cobalt: "#2563EB"
  warm-amber: "#D97706"
  warm-amber-soft: "#FEF3C7"
  on-warm-amber: "#461F09"
  map-block-light: "#E2E8F0"
  map-block-mid: "#CBD5E1"
  sidebar-muted: "#A4ABBF"
  sidebar-hover: "#1F2937"
  light:
    primary: "#111827"
    on-primary: "#FFFFFF"
    secondary: "#84CC16"
    on-secondary: "#102000"
    surface: "#FFFFFF"
    on-surface: "#111827"
    surface-container-low: "#F1F5F9"
    surface-container: "#E2E8F0"
    surface-container-high: "#CBD5E1"
    on-surface-variant: "#3E4852"
    outline: "#CBD5E1"
    outline-variant: "#E2E8F0"
    error: "#DC2626"
    on-error: "#FFFFFF"
```

## Typography

A unified **Source Sans 3** typographic hierarchy powers every screen across the Web Admin Dashboard and Android Mobile App: **Bold (700)** with `-0.01em` tracking for headings and screen titles, **SemiBold (600)** for subheadings, table headers, and navigation items, and **Regular (400) / Medium (500)** for body text, inputs, badges, and micro-labels. All 24-hour clocks, stopwatches, numeric Outlet IDs, Sales Codes, IDR currency figures, GPS coordinates, and multi-unit quantity steppers use `Source Sans 3` with `font-variant-numeric: tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Source Sans 3"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.01em
  display-lg-mobile:
    fontFamily: "Source Sans 3"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: "Source Sans 3"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: "Source Sans 3"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.01em
  title-md:
    fontFamily: "Source Sans 3"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Source Sans 3"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Source Sans 3"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Source Sans 3"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Source Sans 3"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Sans 3"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-sm:
    fontFamily: "Source Sans 3"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop Web Admin layout at 1440px width: a fixed 250px left navigation sidebar, a 60px top utility header, and a full-bleed map canvas viewport with floating HUD controls anchored 20px–24px from the map edges. Spacing follows a strict 4px/8px grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 20px
  gutter-2xl: 24px
  sidebar-width: 250px
  header-height: 60px
```

## Elevation & Depth

Architectural flat chrome for the fixed shell (1px `#E2E8F0` hairline border under the top header, zero drop shadow on the sidebar) contrasted with crisp, diffused floating HUD shadows (`0 12px 32px -8px rgba(17, 24, 39, 0.14), 0 2px 6px -1px rgba(17, 24, 39, 0.06)`) on the map overlay cards, icon docks, and timeline scrubber.

## Shapes

Floating HUD surfaces use generous tactile radii: `24px` (`xl`) for the Outlet Inspector Card, `10px` (`dock`) for the vertical icon dock and map controls, `9999px` (`full`) for the Coverage HUD pill, Timeline Scrubber, status badges, and CTA pill button.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  dock: 10px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Crisp, telemetry-grade transitions. Interactive buttons and map layer toggles respond within 120ms using `ease-out`; pulsing GPS rings use a subtle 2.4s radial expansion on active sales rep markers only.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Operational, concise, and telemetry-driven. Indonesian retail & FMCG domain terms (`Toko`, `Karton`, `Box`, `PCS`, `Rp`, `Banjarmasin`) are paired with crisp English admin labels.
- **Numbers:** Always use `tabular-nums` for percentages (`78.8%`), counts (`142 / 180`), distances (`8m`), timestamps (`08:00 – 16:00`), and Rupiah totals (`Rp 4.850.000`).
- **Action Labels:** Direct verb phrases (`Inspect Audit Log`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
