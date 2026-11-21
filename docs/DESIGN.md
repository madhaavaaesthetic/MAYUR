# MAYUR — Design System (DESIGN.md)

**Version:** 2.0 — blended palette (MAYUR peacock logo × Madhaav website)
**Authority:** This file is the single source of truth for MAYUR's visual design. Where PRD §7 or IMPLEMENTATION §6 disagree with this file, this file wins.
**Derived from:** the MAYUR peacock logo (`public/logo.png` — peacock blue, teal→green gradient, gold crown), the Madhaav Aesthetic website we built (`d:\Freelance\madhav\madhaav-web\src\app\globals.css` + component audit — warm cream/ember/cocoa system, DM Sans + Playfair, pill buttons, arch motif, glass), and **Cliniceo** screenshots (+ TrueAtoms patterns per PRD §7.2) for application UX.

---

> **v3 colours (2026-11-21, client request):** the app now takes its colours from the MAYUR logo, not the Madhaav website or Cliniceo. Primary royal blue `#0A4DB3` (hover `#083B8C`), sidebar deep peacock navy `#0A2A5E` with a green active marker `#3CC28A`, accent peacock teal `#12A39A`, info teal `#0E8A9C`, green `#24A95A`, lime `#8CC63F`, gold `#C9B22A`; neutrals are cool blue-greys (canvas `#F4F8FC`, sunken `#EBF2F9`, border `#D7E3EE`, text navy `#12264A`, muted `#546F8A`). Status colours are unchanged. Token names stay the same (`ember`, `cocoa`, `blush`… now hold the new values); `app/globals.css` is the source of truth where this file lists older hex values.

## 1. Design position — how the two palettes combine

Peacock teal/blue and ember orange are near-complements: used carelessly they clash, divided by role they make a distinctive, premium combination (peacock-and-terracotta). The split:

| Role | Source | Colors |
|---|---|---|
| **Foundation** (canvas, surfaces, text, borders, shadows) | Website | shell, cream, white, sand, cocoa, clay — the warm Madhaav feel |
| **Structure & actions** (sidebar, buttons, links, selected states) | Logo | deep peacock teal sidebar, peacock-blue primary — calm, clinical, trustworthy; also matches Cliniceo's own dark-teal chassis |
| **Warm accent** (focus, active indicators, highlights, portal CTAs) | Website | ember — small doses that pop against the teal/blue |
| **Destructive** | Website | crimson/vermilion |
| **Brand moments** (auth hero, portal branding, report covers) | Logo | blue→teal→green peacock gradient; gold micro-accents |

**Three hard rules:**
1. Ember is *accent-only*: never body text, never large fills behind text, never a status color.
2. Peacock blue (button shade) and gold are never status colors either; statuses use the functional palette in §4.
3. Only one hero gradient per screen — peacock gradient *or* ember glow, never both.

---

## 2. Color

### 2.1 Combined brand palette

| Token | Hex | Source | Role |
|---|---|---|---|
| `peacock` | `#1D63AC` | logo | Primary actions, links |
| `peacock-deep` | `#164E8C` | logo (darkened) | Primary hover/pressed |
| `teal-night` | `#0F4C52` | logo teal × Cliniceo sidebar | Sidebar, dark panels |
| `teal` | `#0E7490` | logo | Secondary emphasis, info surfaces |
| `pea-green` | `#22A06B` | logo | Gradient member; growth/wallet accents |
| `lime` | `#7AC143` | logo | Gradient tail only (never standalone UI) |
| `gold` | `#D4B106` | logo crown | Ratings, VIP/membership tags, achievements — micro-doses |
| `ember` | `#F26A21` | website | Warm accent: focus rings, active nav indicator, selected day, progress |
| `vermilion` | `#C8321F` | website | Strong warning emphasis, portal CTA gradient member |
| `crimson` | `#A61E22` | website | Destructive actions |
| `cocoa` | `#3A1D18` | website | Text |
| `night` | `#1C0E0B` | website | Deepest dark (toasts, photo-library canvas) |
| `cream` | `#F6EEE7` | website | Sunken surfaces, table headers, input fills |
| `shell` | `#FBF7F3` | website | App canvas |
| `sand` | `#E8D6C6` | website | Borders, dividers |
| `blush` | `#F4D9CA` | website | Soft warm tint fills |
| `clay` | `#8A5A4A` | website | Muted/secondary text |

### 2.2 Application semantic tokens (paste into app `globals.css`)

```css
@theme {
  /* Brand — logo */
  --color-peacock: #1D63AC; --color-peacock-deep: #164E8C;
  --color-teal-night: #0F4C52; --color-teal: #0E7490;
  --color-pea-green: #22A06B; --color-lime: #7AC143; --color-gold: #D4B106;
  /* Brand — website */
  --color-ember: #F26A21; --color-vermilion: #C8321F; --color-crimson: #A61E22;
  --color-cocoa: #3A1D18; --color-night: #1C0E0B; --color-cream: #F6EEE7;
  --color-shell: #FBF7F3; --color-sand: #E8D6C6; --color-blush: #F4D9CA;
  --color-clay: #8A5A4A;

  /* Semantic — admin app */
  --color-canvas: #FBF7F3;          /* shell */
  --color-surface: #FFFFFF;         /* cards, tables, modals */
  --color-surface-sunken: #F6EEE7;  /* cream: wells, table headers, input fills */
  --color-border: #E8D6C6;          /* sand */
  --color-border-strong: #D9BFA9;   /* sand −8% for table grids */
  --color-text: #3A1D18;            /* cocoa */
  --color-text-muted: #8A5A4A;      /* clay */
  --color-text-faint: #B08A7A;      /* placeholders, disabled */

  --color-primary: #1D63AC;         /* peacock — solid buttons, links, active tabs */
  --color-primary-hover: #164E8C;
  --color-accent: #F26A21;          /* ember — focus rings, active nav, highlights */
  --color-info: #0E7490;            /* teal — info banners, secondary chips */
  --color-destructive: #A61E22;     /* crimson */
  --color-gold: #D4B106;            /* ratings, VIP */

  --color-sidebar: #0F4C52;         /* teal-night */
  --color-sidebar-hover: #14616A;
  --color-sidebar-active: #F26A21;  /* ember indicator — complementary pop on teal */
  --color-sidebar-text: #CFE3E1;    /* pale teal-sand */
}
```

**Contrast facts behind these choices:** white on peacock `#1D63AC` ≈ 6.1:1 (AA ✓ for all text) — so peacock, not ember, is the solid-button color (white on ember is ≈2.9:1, fails). Sidebar text `#CFE3E1` on `#0F4C52` ≈ 8:1 ✓. Cocoa on shell ≈ 12.9:1 ✓. Clay on shell ≈ 4.6:1 ✓ (floor for text).

### 2.3 Gradients & brand moments
- **Peacock gradient** (admin brand moments — auth hero panel, portal MAYUR-branded cards, report/PDF cover strip): `linear-gradient(120deg, #1D63AC, #0E7490 45%, #22A06B 80%, #7AC143)`.
- **Ember glow** (website `glow` utility — radial `#F58A2A → #E23B2A → transparent`, blur 70px): portal warmth moments and the auth screen's *opposite* corner at low opacity if the peacock gradient isn't present (rule 3 in §1).
- **Gold:** only as 16px icons/stars, thin badge borders, or a 1px top-border on "premium"/VIP cards. Never fills.

---

## 3. Typography

| Role | Face | Usage |
|---|---|---|
| UI / data (default) | **DM Sans** (`--font-sans`, via `next/font`) | Everything in the admin app: body 14px/1.5, tables 13px, labels 12px |
| Display serif | **Playfair Display** (`--font-serif`) | Patient portal headings, auth screens, PDF letterheads, dashboard greeting, KPI numerals (weight 500, tracking −0.015em per website `font-display`) |
| Eyebrow | DM Sans 12px / 600 / tracking 0.22em / uppercase / clay | Section labels, card kickers (website `eyebrow` utility) |
| Money/figures | DM Sans + `tabular-nums` | All amounts, right-aligned in tables |

Scale (admin): 12 · 13 · 14 (base) · 16 · 18 · 22 · 28 · 36. Portal may use the website's fluid clamp sizes. Keep the website's `Rupee` @font-face trick (U+20B9 from system fonts).

---

## 4. Status & data colors (functional palette)

Reserved brand hues (never statuses): ember orange, peacock button-blue, gold. Statuses render as chips with tint fill + solid dot + label, or as 3px left borders on calendar cards.

| Status | Color | Hex | Tint |
|---|---|---|---|
| Draft / Tentative | clay outline | `#8A5A4A` | dashed border, transparent |
| Scheduled | amber | `#D97706` | `#FEF3C7` |
| Confirmed | blue | `#2563EB` | `#DBEAFE` |
| Checked-in | violet | `#7C3AED` | `#EDE9FE` |
| Engaged (in-chair) | teal | `#0D9488` | `#CCFBF1` |
| Completed / Check-out | green | `#16A34A` | `#DCFCE7` |
| No-show / Missed | red | `#DC2626` | `#FEE2E2` |
| Cancelled / Deleted | gray | `#6B7280` | `#F3F4F6` |
| Past-dated (needs approval) | amber outline | `#D97706` | striped tint |

Disambiguation notes: Confirmed blue `#2563EB` is brighter/lighter than button peacock `#1D63AC` and only ever appears as a labeled tinted chip — contexts never overlap. Engaged teal `#0D9488` appears as a mint chip; the brand teal is either near-black (sidebar) or `#0E7490` info surfaces — again context-separated and always labeled.

Payment chips: Pending `#DC2626` tint · Partial `#D97706` tint · Paid `#16A34A` tint.

**Appointment-type card tints** (on white): Consultation `#FEF9C3` · Counselling `#CFFAFE` · Procedure `#FCE7F3` · Follow-up `#F3E8FF`. Card text always cocoa; 3px status left border.

**Charts (Recharts):** series order `#1D63AC` (peacock) → `#F26A21` (ember) → `#0D9488` (teal) → `#D97706` (amber) → `#7C3AED` (violet) → `#8A5A4A` (clay); grid sand; axis labels clay. Semantic exceptions: collected = green, pending = red, billed = cocoa.

**KPI card tints (TrueAtoms pattern):** revenue/billed = blush `#F4D9CA`; collected = `#DCFCE7`; pending = `#FEE2E2`; packages = `#EDE9FE`; wallet/growth = pale peacock `#E3EEF9` with a thin pea-green top border. Icon in white circle; value in Playfair 28px.

---

## 5. Shape, elevation, texture

- **Radius:** controls & inputs `10px`; buttons **pill** (`rounded-full` — the website's dominant pattern); cards `16px`; modals/drawers `20px`; portal feature cards `28px`. Admin stays at 16px for density.
- **Arch motif** (`border-radius: 999px 999px 28px 28px`): empty-state illustrations, portal profile header, auth side panel, before/after frame mats. Never on data containers.
- **Shadows (warm, from website):** cards `0 1px 2px rgba(58,29,24,.06), 0 8px 24px -16px rgba(58,29,24,.25)`; drawers/popovers `0 24px 60px -28px rgba(58,29,24,.40)`; none on tables.
- **Glass** (website `glass`/`glass-dark`): sticky topbar (light glass over canvas), drawer headers, portal bottom nav. Sparingly.
- Dividers 1px sand; prefer spacing (24/32px) over lines.

---

## 6. App shell (Cliniceo chassis, blended skin)

- **Sidebar:** 248px expanded / 72px collapsed; background **teal-night `#0F4C52`** (this *is* Cliniceo's dark-teal sidebar, now justified by the peacock logo); full-color logo in a white rounded chip at top; nav items: `sidebar-text` pale-teal labels, 20px icons, 10px-radius hover `#14616A`; **active = 3px ember left indicator + ember icon + white text**; module order per PRD §5; collapse toggle bottom; branch/user footer card.
- **Topbar:** 64px, light glass over canvas, sand bottom border. Global search (`⌘K`, pill input, cream fill), BusinessSwitcher · BranchSwitcher (pill dropdowns with building icon — Cliniceo pattern), notification bell (ember dot), help, avatar.
- **Page shell:** 24–32px gutters (website rhythm), max-width 1440 (`wrap`); title row = Playfair page title + eyebrow breadcrumb + right-aligned actions; filter bar (period chips, branch, status chips) in a white card above content.
- **Density:** tables 40px rows (32px compact toggle), 2-column forms ≥1024px, 16px field gaps.

---

## 7. Component specs

| Component | Spec |
|---|---|
| **Button / primary** | Pill, peacock bg, white text, 600, h-40 (h-36 compact); hover peacock-deep; focus 2px ember ring @40%; loading spinner inherits |
| **Button / secondary** | Pill, white bg, sand border, cocoa text; hover cream fill |
| **Button / ghost & destructive** | Ghost: cocoa text, blush hover tint. Destructive: crimson solid or crimson ghost + confirm dialog |
| **Inputs** | 10px radius, shell fill, sand border; focus white fill + ember ring; error crimson border + 12px message; prefix slots ₹ / +91 |
| **Links / active tab text** | peacock, hover peacock-deep underline |
| **StatusBadge** | Pill chip, 12px/600, tint bg + solid dot + label (§4) |
| **Tabs** (patient profile) | Underline style; active = cocoa text + 2px ember underline; inactive clay |
| **DataTable** | Cream header row, eyebrow-style 12px headers; no zebra; hover shell; sticky header; tabular money right-aligned; kebab row actions; footer pagination + CSV secondary pill |
| **KpiCard** | §4 tints; 16px radius; eyebrow label clay, Playfair 28 value, delta chip |
| **Stepper** (booking wizard) | Vertical right rail (TrueAtoms): done = teal `#0E7490` fill check, current = peacock ring + "Current" chip, todo = sand; sticky payment summary below, cream totals row |
| **Calendar card** | Type tint bg + 3px status border; 12px name (600) + 11px service + time |
| **Legend bar** | Pinned calendar footer, white card: clickable status chips (active = solid fill) + type swatches — Cliniceo's bottom legend |
| **Drawer** (appointment detail) | Right 480px, 20px left radii, glass header (patient + status); pill action row |
| **Modal / ConfirmDialog** | 20px radius, Playfair title, max-w 560 |
| **Toast** | Bottom-right, night bg, shell text, status-color icon |
| **EmptyState** | Arch-shaped blush illustration bg with a subtle peacock-gradient feather motif, Playfair 18px title, clay caption, primary pill CTA |
| **Avatar** | Round, blush bg + cocoa initials |
| **VIP/membership tag** | White chip, 1px gold border, gold crown icon, cocoa text |
| **Rating stars** | gold `#D4B106` |

---

## 8. Screen recipes

1. **Login/auth:** split — left panel: **peacock gradient** (§2.3) with white Playfair wordmark, faint feather line-art, tagline; right: shell panel, centered card, OTP inputs as 6 pill boxes, peacock primary button.
2. **Dashboard:** Playfair greeting + date eyebrow; KPI row (§4 tints incl. pale-peacock wallet card); today's appointments (status chips) + revenue donut; alert strip as blush cards with ember icons.
3. **Resource calendar:** PRD §7.2.1 — provider rows (avatar + DOC/THP clay chip), 15-min columns, cards per §7; "Book Session" peacock pill top-right; ember ring on today/selected date; legend bar pinned.
4. **Booking wizard:** 7 steps, center max-w 640 + right stepper; OFF = clay strikethrough chip, FULL = red tint chip; slot pills (selected = peacock fill, white text).
5. **Patient profile:** header — avatar, Playfair 22 name, patient-code chip (cream pill, mono), tags, wallet chip (pale-peacock tint), outstanding chip (red tint), VIP gold tag if applicable; tab strip §7; right meta column (doctor, source, consents).
6. **Treatment plan (Cliniceo §7.2.4):** left stepper card, annotated photo on cocoa frame, right parameter panel — body-area chips selectable pills (selected = teal `#0E7490` fill white text; ≥14px/600), bottom cost summary.
7. **Financial summary (TrueAtoms §7.2.5):** period chips (active = peacock pill), KPI tints, donut with Playfair center total.
8. **Photo library:** masonry on night-tinted canvas; compare slider with arch-top frames; export dialog (watermark/anonymize toggles).
9. **Portal:** website warmth + MAYUR identity — cream canvas, Playfair heroes, arch cards, glass bottom nav (5 tabs); MAYUR-branded cards use the peacock gradient; booking/pay CTAs = peacock pills; promotional/offer cards may use ember-vermilion warmth (one gradient per screen).

---

## 9. Motion

- Easings from website: `--ease-expo: cubic-bezier(.16,1,.3,1)` entrances/drawers; `--ease-silk: cubic-bezier(.65,0,.35,1)` hovers/toggles.
- Durations: hover 150ms · toggles 200ms · drawers/modals 320ms expo · page transitions none.
- Calendar drag: lift + warm shadow + 1.02 scale; invalid drop 2px shake.
- `prefers-reduced-motion` respected. Marquee/spin-slow: portal only.

## 10. Accessibility & modes

- AA: cocoa/shell 12.9:1 ✓; clay/shell 4.6:1 ✓ (text floor); white/peacock 6.1:1 ✓; white/teal `#0E7490` 4.6:1 ✓; sidebar text 8:1 ✓. White-on-ember only ≥18px/700 (avoid; ember is non-text accent). Gold never carries text.
- Focus visible: 2px ember ring, 2px offset — warm ring on cool controls is the system's signature.
- Status never by color alone: chips labeled; cards carry status text.
- Light only in v1 (`color-scheme: light`); dark sidebar is part of the light theme; tokens make dark mode a later re-map.
- Print/PDF: peacock gradient strip + Playfair letterhead; body grayscale-safe.

## 11. Asset inventory

- `public/logo.png` — full-color MAYUR mark: sidebar chip (on white), favicon/PWA icon (on shell rounded square), portal header. The blended palette means the logo now sits *inside* the system — no recolor needed.
- `d:\Freelance\madhav\hor logo dark.png` / `hor logo white.png` — Madhaav horizontal logos (PDF letterhead footer, portal "by Madhaav Aesthetic").
- Photo-export watermark: white MAYUR mark @18% opacity, bottom-right.
- Feather line-art motif (derive from logo) for auth/empty states.

## 12. Implementation notes

- §2.2 is the Tailwind v4 `@theme` block; components reference semantic names only (`bg-primary`, `text-text-muted`) so re-skins are token swaps.
- `config/statuses.ts` imports §4 colors (single source — IMPLEMENTATION §5.4).
- shadcn/ui mapping: `--primary` → peacock, `--ring` → ember, `--destructive` → crimson, `--radius` → 10px; Button overridden to pill.
- Fonts via `next/font`: DM Sans 400/500/600/700; Playfair Display 500/600/800 + italic 500; `Rupee` @font-face.
