# DESIGN.md: "Ledger Noir"

The design system of הבריחה מהמטריקס. Read this before you change any screen.

## 1. Identity

A private learning club for crypto, trading and investing, in Hebrew (RTL), mobile-first.
It must feel like a private bank's research desk after hours, not like a "get rich" funnel and not like a generic SaaS template.

The story is the brand name: **a dark room, a door, daylight.**

- The dark sections are the room: warm black, quiet, ruled like a ledger.
- The brass is the light at the edge of the door. Use it rarely.
- The ivory `.paper` sections are the daylight outside: clarity, numbers you can check.
- The mark is an open door with light spilling onto the floor (`BrandMark` in `components/Shell.tsx`).

## 2. Direction, and why

We looked at three directions:

| Direction | Idea | Result |
|---|---|---|
| **A. Ledger Noir** | Warm black, ivory ink, one flat brass accent, editorial serif, hairline rules | **Chosen.** It keeps the dark-room teaser, it is calm and expensive, and it gives the "escape" a visual story (dark → daylight). |
| B. Private bank daylight | All-ivory pages, navy ink | Breaks continuity with the dark teaser at launch. It is used only as the `.paper` sections. |
| C. Terminal | Green on black, monospace, tickers | Reads as trading signals and as the "Matrix" cliché. The spec forbids signals. |

## 3. Colour (tokens in `client/src/index.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0c0b09` | Page background (warm black, never blue-black) |
| `--bg-2`, `--bg-3` | `#121110`, `#1a1916` | Raised panels, inputs |
| `--text` | `#efe9dc` | Ivory ink. `--text-2/3/4` are 70/50/32% |
| `--line`, `--line-2` | ivory 9% / 17% | Hairline rules. Structure comes from rules, not boxes |
| `--gold` | `#c9a66b` | The only accent. Flat. Primary buttons, eyebrows, a few active states |
| `--gold-light`, `--gold-deep` | `#e3cb98`, `#9c7a43` | Hover; brass on ivory |
| `--paper`, `--ink` | `#efe9dc`, `#16140f` | The daylight sections (`.paper` flips all tokens) |
| `--ok`, `--warn`, `--danger`, `--info` | `#5fbf93`, `#d9b25f`, `#e07a68`, `#8fa6d9` | Status only. Never decoration |

Rules: no gradients on buttons or text, no glow, no purple or blue tints, no glass blur on content. A soft radial "lamp" (`.ambient`) at the top of the page is the only atmosphere.

## 4. Type

| Role | Font | Notes |
|---|---|---|
| Display, headings, big numbers | Frank Ruhl Libre (variable), weight 330–400 | Large and light. `letter-spacing: -0.02em…-0.03em`. Use `font-variant-numeric: lining-nums` for prices |
| UI and body | IBM Plex Sans Hebrew 300–600 | Body 1rem/1.75–1.85. Max line length about 34em |
| Figures, indexes, tabular data | IBM Plex Mono (Latin only) via `.num` | Digits, ₪ amounts, "01 / 03". Never Hebrew text in mono (it falls back to a bad font) |

- Hebrew has no capitals and no italics. Never use `text-transform: uppercase`, wide `letter-spacing` or `font-style: italic` on Hebrew. `.serif-em` is upright brass serif.
- Headings use `text-wrap: balance`.
- Scale: hero 2.9–5.7rem; section title (`.of-title`) 2.2–3.9rem; card/row title 1.4–1.8rem.

## 5. Shape and space

- Corners: `--r-sm 2px`, `--r 3px`, `--r-lg 4px`, `--r-xl 6px`. No pills (`999px`) and no circles, except tiny status dots and video controls.
- Shadows only on floating layers (menus, modals). Nothing "lifts" on hover.
- Spacing is generous: section gaps 96–176px on desktop, 56–96px on mobile.
- Layout is editorial and asymmetric: a heading column (5fr) beside a content column (7fr), sticky headings, staggered track covers. Avoid rows of identical cards.

## 6. Components

- **Buttons:** `.btn` (outline, 48px, 2px corners). `.btn--gold` is a flat brass block; on hover the colour lightens and the arrow moves 4px. `.link-line` is a text link with a rule underneath.
- **Lists, not cards:** ruled rows (`.of-row`), statement lines with dotted leaders (`.of-bill`), accordions with a hairline per item (`.of-faq`).
- **Eyebrow:** brass, small, a 22px rule before it.
- **Tabs and nav:** text with a 2px brass underline on the active item.
- **Inputs:** 2px corners, `--bg-3` background, brass border on focus.
- **Progress:** 2px brass line.
- **Badges:** outline, square dot.

## 7. Imagery

No stock photos, no 3D, no generic icons in circles, no fake screenshots.

- **Track covers** come from `components/TrackArt.tsx`: generated, deterministic hairline drawings for each track slug: crypto (a lattice of blocks with a lit chain), trading (candles with an average line), investing (a compound curve over growing bars), any other slug (concentric rings).
- **The door** (`components/DoorArt.tsx`): the hero picture of the offer page and the side panel of login/register. The door opens on load; behind it, a ruled ivory "outside" with a rising line.
- **The simulator** (`pages/public/GrowthSimulator.tsx`): the signature interaction. Monthly deposit, years, assumed return and inflation; it shows deposits, cash in the bank and the invested sum in today's money. It always shows the "educational illustration only" disclaimer.

## 8. Motion

Purposeful and quiet. Ease `cubic-bezier(0.22, 1, 0.36, 1)`.

- Content rises 14px and fades in (0.7s), staggered 0.05–0.14s. No blur, no scale, no bounce.
- Signature moments only: the door opens (1.6s), lines draw themselves, the ticker moves slowly (70s).
- `MotionConfig reducedMotion="user"` plus `prefers-reduced-motion` blocks turn movement off.

## 9. Responsive

Check every change at 1440, 1024, 768 and 390px.

- Mobile: one column, the bottom tab bar (full-width, hairline top, brass rule on the active tab), 48px touch targets.
- Desktop: the split sections and sticky headings start at 1000px.
- RTL: use logical properties (`inset-inline-start`, `padding-inline-end`, `border-block-end`). Charts run left to right (time), inside `dir="ltr"`.

## 10. Content rules (from the spec)

- Do not invent instructors, credentials, testimonials, member counts, returns or class dates.
- No investment advice, no signals. Every number on a public page is either true (price, 3 tracks) or an illustration the visitor controls, with a disclaimer.
- Before the reveal, the teaser shows no price, content or product screens.

## 11. Anti-patterns (do not do)

Purple or blue gradients · gold gradient text · glow and shimmer · glassmorphism cards · rounded cards everywhere · hover lift · outlined giant numerals · icons in circles · emoji · Hebrew letter-spacing or italics · "AI startup" hero blobs · fake stats or testimonials.
