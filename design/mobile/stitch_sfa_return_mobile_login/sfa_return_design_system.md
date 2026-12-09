---
name: "SFA Return Architectural Monochrome"
description: "Minimalist architectural monochrome and Obsidian Charcoal tactile UI system for an offline-first Indonesian FMCG field sales application."
---

## Overview

SFA Return is an offline-first field sales automation platform built for Indonesian FMCG sales representatives operating in variable-connectivity environments. The interface embodies **Architectural Minimalism** paired with **Tactile Precision**: crisp monochrome surfaces, high-contrast Obsidian Charcoal interactive controls, hairline structural borders, and unmistakable offline-readiness telemetry. Every element is engineered for single-handed Android legibility under harsh outdoor sunlight.

## Colors

The palette is anchored by **Obsidian Charcoal** (`#111827`) for primary actions and high-contrast typography, set against a cool **Off-White Canvas** (`#F8FAFC`) and pure white elevated cards (`#FFFFFF`) framed by subtle `#E2E8F0` architectural hairlines. **Signal Green** (`#16A34A`) is reserved strictly for live offline/sync readiness indicators.

```yaml
colors:
  obsidian-charcoal: "#111827"
  signal-green: "#16A34A"
  signal-green-text: "#006E2D"
  signal-green-bg: "#F6FFF1"
  electric-lime: "#84CC16"
  amber-sync: "#D97706"
  amber-sync-text: "#92400E"
  amber-sync-bg: "#FFFBEB"
  crimson-red: "#DC2626"
  crimson-red-text: "#991B1B"
  crimson-red-bg: "#FEF2F2"
  enterprise-blue: "#1E40AF"
  enterprise-blue-bg: "#EFF6FF"
  map-building-top: "#E2E8F0"
  map-building-side: "#CBD5E1"
  map-building-dark: "#94A3B8"
  light:
    primary: "#111827"
    on-primary: "#FFFFFF"
    primary-container: "#293040"
    on-primary-container: "#FFFFFF"
    surface: "#F8FAFC"
    surface-container: "#FFFFFF"
    surface-container-low: "#F1F5F9"
    on-surface: "#111827"
    on-surface-variant: "#475569"
    outline: "#94A3B8"
    outline-variant: "#E2E8F0"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
```

## Typography

A single-family, high-readability typographic system: **Source Sans 3** is used exclusively across all Web Admin and Android Mobile roles—**Bold (700)** with tight tracking (`-0.01em`) for screen titles and headings, **SemiBold (600)** for subheadings, table headers, and navigation items, and **Regular (400)** / **Medium (500)** for body copy, form inputs, badges, and micro-labels. All 24-hour clocks (`HH:MM:SS`), stopwatches, Outlet IDs, Sales Codes (`SLS-014`), IDR currency values, GPS coordinates, and quantity steppers use `tabular-nums` (`font-variant-numeric: tabular-nums`) for vertical column alignment.

```yaml
typography:
  headline-lg:
    fontFamily: "Source Sans 3"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: "Source Sans 3"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.01em
  title-md:
    fontFamily: "Source Sans 3"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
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
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Source Sans 3"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Sans 3"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-xs:
    fontFamily: "Source Sans 3"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
```

## Layout & Spacing

Designed for a `390x844px` Android mobile viewport using a single-column fluid layout on a strict `4px` / `8px` spatial grid. Outer horizontal page margins stay at `24px`, while internal card padding uses `24px` to give form controls generous breathing room.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-base: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **Low-Contrast Architectural Outlines** (`1px` solid `#E2E8F0` borders) combined with subtle tonal separation between the `#F8FAFC` canvas and `#FFFFFF` card surfaces. Heavy drop shadows are avoided; instead, primary cards may carry a whisper-light ambient shadow (`0 4px 20px -4px rgba(17, 24, 39, 0.05)`) to reinforce tactile lift without visual noise.

## Shapes

Architectural geometry balances sharp precision with friendly Android touch targets: primary cards use `24px` (`xl`) rounded corners, text inputs use `12px` (`md`) corners, and primary CTA buttons and status badges use full pill geometry (`9999px`).

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  dock: 10px
  md: 12px
  lg: 16px
  card-20: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel immediate and mechanical. Button presses and focus ring transitions land in `120ms` with `ease-out` deceleration. Nothing loops or pulses unless representing an active network sync.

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

Copy is direct, operational, and bilingual where appropriate for Indonesian enterprise field teams—using clear Indonesian for primary actions (`Masuk ke Aplikasi`) paired with concise technical English for system telemetry (`Offline JWT Token Ready • WatermelonDB SQLite`). Sentence case is used for labels and subtitles; avoid marketing fluff or decorative filler.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
