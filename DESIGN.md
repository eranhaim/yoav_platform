# DESIGN.md: switchable designs

The design system of הבריחה מהמטריקס. Read this before you change any screen.

## 1. Identity

A private learning club for crypto, trading and investing, in Hebrew (RTL), mobile-first.
All designs are bright. Each one tells the brand story ("escape the matrix") in its own way.
Texts are shared by all designs. A design changes the look, the layout and the motion, never the copy or the functions.

## 2. The designs

| id | Name | Idea | Main pieces |
|---|---|---|---|
| `elite` (default) | אליטה | A private gallery in ivory, navy and gold. A 3D host in a suit tosses Bitcoin coins on a marble plinth. | `scene/Host.tsx` (the host, look set in `HOST_LOOK`), `scene/EliteScene.tsx`, `scene/TrackVault.tsx`, `scene/kit.tsx` (coins, lights, soft shadow) |
| `prism` | פריזמה | 3D glass shapes in daylight. | `scene/GlassScene.tsx` |
| `play` | דמויות | Round SVG characters step out of a grey grid into a bright world. | `Critter.tsx`, `Stage.tsx`, `TrackScenes.tsx` |
| `world` | עולם | A low-poly floating island: a grey city, a gate, open land. The camera flies to each track on scroll. | `scene/World.tsx`, `scene/IslandCanvas.tsx`, `scene/TourCanvas.tsx` |

The registry is `client/src/theme/registry.ts`. The visitor picks a design with the switch at the bottom of the screen (in `theme/ThemeProvider.tsx`, styles in `theme/switcher.css`). The choice is kept in `localStorage` (`ym-theme`). `?theme=<id>` in the address also selects it.

## 3. How a design is built

Each design lives in `client/src/themes/<id>/` and provides:

| File | Role |
|---|---|
| `theme.css` | Tokens and component styles. Every rule is scoped under `:root[data-theme='<id>']`. |
| `Offer.tsx` | The sales page (no props). |
| `Teaser.tsx` | The pre-launch teaser (`{ launch }`). |
| `AuthArt.tsx` | The decorative side of login and register (`aria-hidden`). |

`theme/Themed.tsx` lazy-loads these files. All `theme.css` files are imported in `main.tsx`.

Shared content and logic (never copy it into a design):

- Offer: `pages/public/offer/core` (`HERO`, `FEATURES`, `TRACKS`, `STEPS`, `PLAN_LINES`, `PLAN_TERMS`, `faq`, `CtaButton`, `useOfferGate`, `SIM_COPY`).
- Teaser: `pages/public/teaser/core` (`TEASER_TITLE`, `TEASER_DATE`, `CountdownUnits`, `TeaserAction`, `TeaserFoot`, `useTeaser`).
- `GrowthSimulator` has no base styles. Each design styles the `.sim*` classes.

The member and admin pages use the shared components. A design restyles them with CSS only. Example: `elite` turns the top bar into a navy side rail on desktop and a floating dock on mobile. All links, routes and functions stay the same, including the instructor pages.

## 4. 3D rules

- Load every WebGL scene lazily. Show a CSS fallback before it loads, when WebGL fails, and under reduced motion.
- `dpr` is `[1, 1.75]`. Use `frameloop="never"` when off-screen and `"demand"` under reduced motion.
- No `Environment` presets (they fetch files). Light with `Lightformer`s.
- A `ShaderMaterial` needs `#include <colorspace_fragment>`.
- Use `ThreeElements['group']` from `@react-three/fiber` for prop types (React 19 has no global `JSX` namespace).
- One canvas per section at most.

## 5. Content rules

- No invented instructor names, credentials, syllabi, class dates, testimonials or stats.
- No investment advice or signals.
- The teaser shows no price, content or product screens before the reveal.
- A real person's name or likeness goes on the site only with their approval.

## 6. Accessibility

- RTL everywhere. Use logical properties (`inset-inline-start`, `padding-inline`).
- Keep body text contrast at 4.5:1 or more.
- Respect `prefers-reduced-motion`: no motion, all content visible.
- Touch targets are 44 px or larger.
