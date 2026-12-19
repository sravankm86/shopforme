# Design Language Specification (Airbnb-Inspired Minimal)

A portable, product-agnostic design system focused on **clarity, photography, crisp typography, universal icons, and minimal text**. Drop this file into any web, PWA, or mobile project and map its tokens to CSS variables, Tailwind, or native themes.

---

## 1. Core Principles

1. **Image First, Text Last:** Photos and visual artifacts carry meaning. Cards show the image cleanly with zero overlaid clutter beyond a single small badge or icon button.
2. **Radical Brevity:** Never write a sentence where 2 words or an icon work. Prefer labels (`Lock`, `Pass`, `Owned`) and metadata chips (`Navy · M · $68`) over explanatory paragraphs.
3. **Clear Hierarchy:** Every screen has exactly one focal heading, scannable bold item titles, and quiet gray secondary metadata.
4. **Universal Iconography:** Pair familiar 1.75px stroke icons with short 1-word labels. Never use decorative emojis or obscure symbols in navigation or primary actions.
5. **Generous Whitespace:** Breathing room creates calm. Separate sections with spacing and subtle 1px hairlines rather than heavy nested boxes or drop shadows.

---

## 2. Color Tokens

### Light Mode (Default)
| Token | Hex | Usage |
| --- | --- | --- |
| `--bg` | `#FFFFFF` | Primary canvas & bottom sheet surface |
| `--surface` | `#F7F7F7` | Subtle image wells, pill backgrounds, secondary tiles |
| `--surface-hover` | `#EFEFEF` | Hover/pressed state on neutral surfaces |
| `--ink` | `#222222` | Headings, titles, primary labels (15.8:1 on white) |
| `--ink-muted` | `#717171` | Secondary metadata, inactive icons, placeholders |
| `--line` | `#EBEBEB` | Soft dividers, card outlines, hairline borders |
| `--line-strong` | `#DDDDDD` | Inputs, interactive pill borders, segmented controls |
| `--accent` | `#FF385C` | Primary CTA, active brand indicator, notification dot |
| `--accent-hover` | `#E00B41` | Pressed/hover primary CTA |
| `--accent-soft` | `#FFF0F3` | Subtle active/selected highlight background |
| `--positive` | `#008A05` | Confirmed / Kept / Buy / Locked status |
| `--positive-soft` | `#EAF6EA` | Positive badge fill |
| `--caution` | `#C13515` | Reject / Pass / Error / Destructive actions |
| `--caution-soft` | `#FDEEEB` | Destructive badge fill |

### Dark Mode (`prefers-color-scheme: dark`)
| Token | Hex |
| --- | --- |
| `--bg` | `#121212` |
| `--surface` | `#1E1E1E` |
| `--surface-hover` | `#2A2A2A` |
| `--ink` | `#F5F5F5` |
| `--ink-muted` | `#A3A3A3` |
| `--line` | `#2C2C2C` |
| `--line-strong` | `#3D3D3D` |
| `--accent` | `#FF385C` |
| `--accent-hover` | `#FF5A78` |
| `--accent-soft` | `#3B121B` |
| `--positive` | `#34C759` |
| `--positive-soft` | `#132E19` |
| `--caution` | `#FF6B57` |
| `--caution-soft` | `#3A1914` |

---

## 3. Typography

- **Font Stack:** `-apple-system, BlinkMacSystemFont, "Inter", "Circular", "Segoe UI", system-ui, sans-serif`
- **Tabular numerals:** `font-variant-numeric: tabular-nums` for prices, counts, and indices.

| Role | Size | Weight | Tracking | Line Height | Example |
| --- | --- | --- | --- | --- | --- |
| Display / Screen Title | `22px` (`1.375rem`) | `600` (Semibold) | `-0.02em` | `1.2` | `Outfits` |
| Sheet / Section Title | `16px` (`1rem`) | `600` (Semibold) | `-0.015em` | `1.25` | `Quick Add` |
| Card Title | `14px` (`0.875rem`) | `600` (Semibold) | `-0.01em` | `1.3` | `Navy Linen Shirt` |
| Body / Input | `14px` (`0.875rem`) | `400` (Regular) | `0` | `1.4` | Input value, short note |
| Meta / Subtitle | `13px` (`0.8125rem`) | `400` (Regular) | `0` | `1.35` | `Uniqlo · M · All` |
| Micro / Tab / Badge | `11px` (`0.6875rem`) | `600` (Semibold) | `0.01em` | `1.2` | `Buy`, `Locked`, `Wardrobe` |

---

## 4. Spacing, Radii & Elevation

- **Base Grid:** `4px` (`4 / 8 / 12 / 16 / 20 / 24 / 32px`).
- **Page Gutter:** `16px` mobile, `24px` tablet+.
- **Touch Target Minimum:** `44px × 44px` on all icon buttons and interactive controls.
- **Border Radius:**
  - Media cards / thumbnails: `16px` (`rounded-2xl`)
  - Secondary containers / buttons: `12px` (`rounded-xl`)
  - Chips, pills, primary floating action: `9999px` (`rounded-full`)
  - Bottom sheets: `24px` top corners (`rounded-t-3xl`)
- **Elevation:**
  - Flat by default (`1px solid var(--line)` when needed).
  - Floating surfaces (sticky nav, popovers, bottom sheets): subtle diffuse shadow `0 6px 20px rgba(0,0,0,0.08)` + `backdrop-filter: blur(12px)`.

---

## 5. Iconography Rules

- **Style:** Clean outline / stroke icons (`viewBox="0 0 24 24"`, `strokeWidth="1.75"`, `strokeLinecap="round"`, `strokeLinejoin="round"`, `fill="none"`).
- **Sizes:** `22px` bottom nav, `18px` header/buttons, `15px` inline metadata/chips.
- **Standard Mapping:**
  - **Outfits / Looks:** Sparkles / Hanger
  - **Wardrobe / Closet:** Grid / Shirt
  - **Shopping / Watchlist:** Shopping Bag
  - **Inbox / Questions:** Inbox Tray
  - **Settings / Profile:** Sliders / Gear
  - **Add:** Plus (`+`)
  - **Lock / Freeze:** Lock / Unlock
  - **Like / Reject:** Heart / X Circle
  - **Search:** Magnifying Glass
  - **External Link:** Arrow Up-Right
  - **Close / Dismiss:** X

---

## 6. Minimal-Text Microcopy Rules

- **Headers:** Title only (`Outfits`, `Wardrobe`, `Shopping`, `Inbox`, `Settings`) + at most a tiny count (`18`). No marketing taglines or multi-word instructions.
- **Empty States:** 1 icon + 2–4 words (`No outfits yet`, `All caught up`, `Watchlist is empty`).
- **Cards:** Image → Title (1 line) → Meta (1 line, dot-separated `·`). Actions sit cleanly on one row with icons or 1-word labels.
- **Forms:** Concise placeholder labels (`Paste link`, `Add note`), no stacked helper paragraphs.
- **Badges:** 1 word max (`Buy`, `Skip`, `Locked`, `Open`, `Try-on`).

---

## 7. Mobile-First Layout Patterns

1. **Sticky Translucent Header:** Left = Profile pill + screen title; Right = single compact `+` primary action pill.
2. **Horizontal Scroll Filter Bar:** Pill chips with crisp bottom hairline; active chip uses `--ink` fill with `--bg` text.
3. **2-Column Photo Grid (Inventory):** `aspect-square` rounded-2xl media well on `--surface`, title + single meta line underneath with **no outer card border** (true Airbnb listing feel).
4. **Full-Width Editorial Card (Outfits/Looks):** Rounded-2xl `4:5` photo or `2×2` clean collage grid → title + compact icon actions underneath.
5. **Bottom Tab Bar:** 5 icon+1-word tabs, safe-area inset aware, active icon uses `--accent` (`#FF385C`), inactive uses `--ink-muted`.
6. **Bottom Sheets:** Used for detail views, quick add, and rejection reasons instead of jarring full-page modal redirects.
