# DESIGN.md: "Cinema"

The design system of הבריחה מהמטריקס. Read this before you change a screen.

## 1. Idea

A streaming service for financial education. The member opens the site and sees rows of courses, picks one,
and watches. The reference is Netflix for the catalogue and the player, and Udemy for the course page.

Rules that make it look built, not generated:

- **Flat.** No glass, no blur, no glow, no gradient text, no gradient buttons.
- **Sharp.** Corner radius is 2–4 px. Only avatars, round icon buttons and switches are round.
- **One accent.** Bitcoin orange `#f7931a`. Everything else is black, grey and white.
- **One typeface.** IBM Plex Sans Hebrew (free, OFL), in place of Heebo. Headings 600–700, body 400, labels 500–600. Leumi uses Simpler Pro (paid Fontef licence); swap it in only with a bought web licence.
- **Content first.** Course art fills the screen. Chrome stays thin and dark.

## 2. Tokens (`client/src/styles/base.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#141414` | Page |
| `--bg-2` | `#181818` | Menus, dialogs |
| `--surface` / `-2` / `-3` | `#1f1f1f` / `#2a2a2a` / `#363636` | Cards, hover, pressed |
| `--line` / `--line-2` | white 10% / 18% | Hairlines |
| `--text` / `-2` / `-3` | white 100% / 74% / 52% | Text levels |
| `--accent` / `--accent-2` / `--accent-ink` | `#f7931a` / `#ffb347` / `#1a0f00` | Accent, its hover, text on it |
| `--ok` / `--danger` | `#46d369` / `#ff5a52` | Status |
| `--r-sm` / `--r` / `--r-lg` | 2 / 3 / 4 px | Corners |
| `--nav-h` / `--tab-h` | 68 / 62 px | Top bar, mobile tab bar |
| `--pad` | `clamp(16px, 4vw, 56px)` | Page side padding |

## 3. Components

- **Buttons** (`.btn`): `--play` white (the main action on dark art), `--accent` orange (join, pay, send),
  `--ghost` grey (second action), `--line` outline (quiet action), `--danger`. Sizes `--sm`, `--lg`, `--block`.
- **Round button** (`.round`): icon-only actions on cards and in the player.
- **Forms** (`ui/bits.tsx`, `ui/kit.tsx`): `TextField`, `PasswordField`, `TextArea`, `SelectField`, `Check`.
  Inputs are 52 px high with a grey border that turns white on focus.
- **Feedback**: `Notice` (one status line with a coloured edge), `Badge` / `StatusBadge`, `Empty`, `LoadError`,
  `Modal` (native `<dialog>`), toasts (`useToast`).
- **Chips** (`.chip`): filters and tabs. Selected = white fill.
- **Cover** (`ui/Cover.tsx`): 16:9 course art. The pictures in `src/assets/art` are 3D renders: eight sets (coins, candles, stacks, blocks, dial, surface, macro, bullion) in three metals (gold, cool, rose), each in two sizes. The slug picks the set and the metal; a `poster` image replaces it. The subject is on the left, so the title sits on the right.
  - To change or add a picture: edit `src/dev/art.ts`, open `/dev/art?name=coins&v=gold` in the dev server, then export with `window.renderArtFile(name, metal, samples)`. `src/three/studio.ts` holds the shared studio light. The coin is a solid model built with Sculta (`src/dev/coin/build.mjs` writes `coin.sculta`; `sculta eval --scene --no-strict --out coin.glb coin.sculta` builds `coin.glb`); `src/dev/coin/coin.ts` adds the metals and the lettering. No illustration and no flat vector art for covers.
- **Row** (`browse/Row.tsx`): a horizontal shelf with arrows, scroll snap and the hover card.
- **Icons** (`ui/Icon.tsx`): 24 px grid, stroke 1.8, square caps, miter joins.

## 4. Screens

| Area | Folder | Notes |
|---|---|---|
| Public | `src/public` | Teaser (no price or content before the reveal), landing, login, register, subscribe, checkout return, cancel, legal placeholders |
| Catalogue | `src/browse` | Home with billboard and rows, all courses, course page, search, instructor |
| Watch | `src/watch`, `src/intro` | Opening sting (three.js, 3.6 s, can be skipped): the Bitcoin sign (the outline of the real logo, as bevelled gold) is drawn stroke by stroke, a ring closes, the camera pushes into lines of light. The sound is synthesized in `intro/sound.ts`. Then the player and the lesson page |
| Live | `src/live` | Weekly classes with countdown and join |
| Community | `src/community` | Feed, post, member page, chat rooms |
| Member | `src/member` | Account, notifications, mentoring |
| Back office | `src/admin` | A separate bundle with its own stylesheet (`admin/index.css`). Same tokens by value; the accent token there is still named `--gold` |

The member app and the back office never share a document: a move between them is a full page load (`src/routing.ts`).

## 5. Layout and motion

- RTL first. Use logical properties (`inline-start`, `inline-end`); never `left` / `right`, except where a rule is direction-specific on purpose.
- Mobile first. Check every screen at 390 px and at 1440 px. No horizontal scroll.
- Motion is short and has a reason: `rise` (content enters), `fade-in`, the hover card scale, the opening sting.
  `prefers-reduced-motion` turns all of it off, and the intro falls back to a still frame.
- Numbers that must not flip in RTL use `.num`.

## 6. Content rules

- No invented instructor names, testimonials, statistics or results.
- Educational content only: no investment advice and no signals. Keep the disclaimers.
- Before the reveal, public screens show no price, no course content and no product screens.
- Legal documents come from the business. Until then `/legal/*` shows a placeholder.
