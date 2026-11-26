@AGENTS.md

# Design & engineering rules

These rules apply to every UI change. If a request conflicts with them, say so before building.

## Direction

Simple, intentional, easy to navigate. Every screen should make sense to a first-time user.

- **References:** FotMob (clean list rows, grouped sections, details on tap), United Airlines app
  (one clear primary action per screen; "what matters to you now" at the top), ESPN Tournament
  Challenge (pick status readable at a glance, simple leaderboards).
- **Not Sleeper's density.** Show less at once; put secondary stats behind a tap.
- **Tone:** precise, calm, confident, competitive. Not playful or flashy.
- **Copy:** sentence case everywhere (the "bracketball" wordmark stays lowercase). Short and literal.
  No marketing clichés ("unlock", "seamless", "elevate", "supercharge", "command center").
  Never show raw technical errors (e.g. "TypeError: failed to fetch") to users.

## Never

- Gradients (especially purple/blue), gradient text, glows, glassmorphism / backdrop blur
- Centered hero + two buttons as the default layout
- Rows of identical icon cards, emoji, decorative stock icons
- Scroll-triggered or page-load fade-ins on sections
- Background textures or decorative radial "light" effects
- Hard-coded colors, font sizes, radii, shadows or durations — use tokens

## Design tokens (app/globals.css, top of file)

Use only these. If a value is missing, add a token rather than a one-off.

- **Color:** neutrals `--background`, `--surface`, `--surface-muted`, `--surface-2`, `--foreground`,
  `--muted-foreground`, `--border-color`, `--border-strong`. One accent: `--primary`
  (+ `--primary-hover`, `--primary-foreground`). Semantic only: `--up`, `--down`, `--live`,
  `--warning` and their `-bg` / `-border` variants. Red means live or negative, never decoration.
- **Themes:** light is the base; dark overrides color tokens only. Every color must work in both
  (`[data-theme="dark"]` + the `prefers-color-scheme` fallback). Check both themes before shipping.
- **Type:** `--font-sans` (Manrope) for all UI text. `--font-display` (Barlow Condensed) only for
  numbers — scores, ranks, points — via the `.num` class. Sizes `--text-xs`…`--text-4xl`;
  weights `--weight-regular|medium|bold|black`.
- **Space:** `--space-1`…`--space-16` on a 4px grid.
- **Radius:** `--radius-sm`/`--radius-md` (8px) for controls; `--radius-lg`/`--radius-xl` (12px) for
  sections; `--radius-pill` for chips only.
- **Shadow:** surfaces are separated by 1px borders. `--shadow-*` only on overlays (menus, modals,
  toasts).
- **Motion:** `--duration-fast|base|slow` (150/200/300ms) with `--ease-out`. Animate `transform` and
  `opacity` only, for feedback and state changes, never decoration. No layout shift.
  `prefers-reduced-motion` is handled globally — don't override it.

## Engineering bar

- Semantic HTML (landmarks, headings in order, real `<button>`/`<a>`), full keyboard access,
  visible `:focus-visible` states (global ring is defined — don't remove outlines), WCAG AA contrast
  in both themes.
- Responsive down to 320px with no horizontal scroll.
- Lighthouse 95+ performance and accessibility; no console errors.
- Every data view has loading, empty and error states, written in plain language.
- Prefer shared components (`app/components/ui/primitives.tsx`) and CSS classes over inline
  `style={{}}`. When touching a file, move its inline styles to classes using tokens.
- Remove dead code and unused styles you come across in files you change.

## Process

Work one section at a time. After each section: screenshot desktop (1440) and mobile (390, and
320 when layout is tight) in **both themes**, critique the result against these rules, fix issues,
then show the user. Run `npm run lint`, `npm run build` and `npm test` before reporting done.
