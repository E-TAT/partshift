---
name: "PARTSHIFT — Obsidian Green"
description: "A mature, neutral-first hyperlocal shift marketplace design system pairing deep obsidian dark surfaces and crisp daylight operational surfaces with a single Emerald Green accent."
---

## Overview

PARTSHIFT is an on-demand shift staffing marketplace connecting 18+ workers with local businesses across hospitality, catering, events, retail, and logistics. The visual identity combines **Minimalism** and **Corporate / Modern** craft: 80% neutral surfaces, 15% supporting tonal containers, and 5% Emerald Green brand accent.

- **Worker Mobile App (Dark Mode Default):** Deep obsidian charcoal (`#101112`) and solid slate-graphite cards (`#1B1D1F`) deliver calm, high-contrast legibility with generous breathing room. Selective **Apple Liquid Glass** (`backdrop-blur-xl`, subtle translucency, and hairline specular edge highlights) is reserved for floating bottom navigation, sticky headers, search bars, filter controls, and modal sheets.
- **Business Web Dashboard & Admin Operations Console (Light Mode Default):** Crisp off-white canvas (`#F7F8FA`) and pure white cards (`#FFFFFF`) with `#16804D` Deep Emerald create an authoritative, Linear- and Stripe-inspired operational workspace, applying Liquid Glass conservatively to sticky headers and search inputs.
- **Strict Restraint:** Zero blue or purple glows, zero decorative gradients, and zero loud AI-hype badges. Solid Emerald Green is reserved for primary actions, active states, and verification.

## Colors

The **Obsidian Green** palette anchors both modes in neutral zinc/charcoal tones so financial figures, shift times, and verification badges read with zero visual noise.

- **Primary (Emerald Green):** `#35B87F` in dark mode (paired with `#101112` button text) and `#16804D` in light mode (paired with `#FFFFFF` button text). Used exclusively for primary CTAs, active nav states, verified badges, and settled payouts.
- **Surfaces:** Three-step neutral hierarchy (`background` → `surface` → `surface-elevated`) with crisp 1px borders (`outline`).
- **Semantic Status:** `success` (`#22C55E`), `error` (`#EF4444`), `warning` (`#F59E0B`), and `info` (`#64748B`), paired with accessible tonal containers from the generated tonal spread.

```yaml
colors:
  success: "#22C55E"
  on-success: "#002109"
  error: "#EF4444"
  on-error: "#101112"
  warning: "#F59E0B"
  on-warning: "#2A1700"
  info: "#64748B"
  on-info: "#FFFFFF"
  light:
    background: "#F7F8FA"
    on-background: "#18181B"
    surface: "#FFFFFF"
    on-surface: "#18181B"
    surface-elevated: "#F0F1F3"
    on-surface-elevated: "#18181B"
    on-surface-variant: "#71717A"
    outline: "#E4E4E7"
    primary: "#16804D"
    on-primary: "#FFFFFF"
    primary-container: "#C1FFD3"
    on-primary-container: "#00210F"
    success-container: "#C5FFC9"
    on-success-container: "#002109"
    warning-container: "#FFDDB8"
    on-warning-container: "#2A1700"
    error-container: "#FFDAD7"
    on-error-container: "#410004"
    info-container: "#F0F1F3"
    on-info-container: "#18181B"
  dark:
    background: "#101112"
    on-background: "#F5F5F5"
    surface: "#1B1D1F"
    on-surface: "#F5F5F5"
    surface-elevated: "#292C30"
    on-surface-elevated: "#F5F5F5"
    on-surface-variant: "#A1A1AA"
    outline: "#303236"
    primary: "#35B87F"
    on-primary: "#101112"
    primary-container: "#003822"
    on-primary-container: "#7EFABB"
    success-container: "#003915"
    on-success-container: "#6BFF8F"
    warning-container: "#472A00"
    on-warning-container: "#FFDDB8"
    error-container: "#68000A"
    on-error-container: "#FFDAD7"
    info-container: "#292C30"
    on-info-container: "#F5F5F5"
```

## Typography

**Inter** is the primary typeface across mobile, web dashboard, and admin console, paired with **JetBrains Mono** for 4-digit check-in OTPs, GSTIN numbers, and transaction IDs. All currency amounts, hourly rates, distances, timestamps, and table figures use `tabular-nums`.

Icons: Material Symbols Outlined (clean 1.5px-weight stroke aesthetic).

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.3px
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Inter"
    fontSize: 19px
    fontWeight: 700
    lineHeight: 25px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.2px
```

## Layout & Spacing

A strict **8-point spacing grid** (with a 4px half-step for micro-alignments) governs all mobile and desktop layouts:

- **Mobile App (390px):** Fluid single-column layout with `16px` horizontal page margins, `12px`–`16px` vertical card gaps, and `44px`–`48px` minimum touch targets. Bottom navigation holds at most 5 primary destinations (`Shifts`, `Schedule`, `Wallet`, `Alerts`, `Profile`).
- **Desktop Web (1280px+):** Persistent `240px` left sidebar navigation (`bg-light-surface`) paired with a fluid main workspace (`max-w-[1280px]`, `24px` page padding, `16px`–`24px` grid gutters).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal surface steps and 1px hairline borders** (`border-light-outline dark:border-dark-outline`) rather than heavy drop shadows. In dark mode, cards sit on `#1B1D1F` above `#101112`, with interactive sheets and popovers stepping up to `#292C30`. In light mode, white `#FFFFFF` cards sit cleanly on `#F7F8FA` with subtle 1px `#E4E4E7` borders.

## Shapes

Moderately rounded corners (`12px`–`16px` for cards, `8px`–`12px` for buttons and inputs, `9999px` for status pills and avatars) create a crisp, approachable marketplace feel without looking bubbly or overly pill-shaped.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, purposeful, and built for React Native Reanimated / Gesture Handler on mobile and CSS transforms on web. Everyday state changes land in `150ms`–`200ms`; bottom sheets and confirmation transitions take `250ms`–`300ms`. Always respect `prefers-reduced-motion` and animate only `transform`, `opacity`, and color.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
  confirmation:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, transparent, operational. Say `"Apply for Shift"`, `"Confirm Lock-In"`, `"Approve & Pay ₹18,443"`—never `"Submit"`, `"OK"`, or `"Click Here"`.
- **Capitalisation:** Sentence case for headings, labels, and table headers. Avoid unnecessary all-caps.
- **Financial & Shift Formats:** Indian Rupee (`₹`) with comma grouping (`₹1,250`, `₹18,443.40`), 12-hour time ranges (`2:00 PM – 10:00 PM`), distances in `km` or `m` (`1.4 km`, `85 m`).
- **Do's and Don'ts:**
  - **Do** show Verified Worker / Verified Business badges clearly with an emerald checkmark icon.
  - **Do** keep shift cards focused on role, business, distance, timing, pay, spots left, and one clear action.
  - **Don't** use decorative gradients, neon glows, glassmorphism, or generic AI hype copy.
  - **Don't** make every number or heading green—keep 80%+ of typography in neutral primary/secondary text.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
