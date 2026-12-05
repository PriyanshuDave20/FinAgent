# Oracl UI Design Spec

A complete description of Oracl's visual language and screen layouts, written so another developer or AI agent can reproduce the look faithfully. The stack is **Next.js (app router) + Tailwind CSS v4**, but every value is given explicitly so it can be ported anywhere.

**One-line summary:** a premium, dark, "developer-tool" aesthetic (think Linear / Vercel / Raycast): near-black canvas, hairline translucent borders, glassy cards, one electric-blue accent with a cyan gradient, monospace micro-labels, big tight-tracked display headings, and soft blue glows.

---

## 1. Design tokens

### Colors

| Token | Value | Use |
|---|---|---|
| `ink` | `#06070a` | Page background (near-black, faint blue) |
| `panel` | `#0c0e13` | Sidebar, drawers, palette |
| `panel-2` | `#11141b` | Menus/popovers, raised surfaces |
| `line` | `rgba(255,255,255,0.07)` | Default hairline border/divider |
| `line-2` | `rgba(255,255,255,0.12)` | Stronger border (buttons, inputs, hover) |
| `fg` | `#eceef2` | Primary text |
| `dim` | `#9aa1ad` | Secondary text, body copy |
| `faint` | `#5d6470` | Tertiary text, labels, placeholders |
| `brand` | `#3d8bff` | Accent: active tab underline, eyebrows, primary actions |
| `brand-2` | `#6ee7ff` | Cyan, the second stop of brand gradients |
| `ok` | `#34d399` | Success / high confidence / inflows |
| `warn` | `#fbbf24` | Needs review / medium / low confidence |
| `bad` | `#f87171` | Failed / critical / unmatched |
| (soft brand text) | `#9cc4ff` | Brand-colored text on dark tints |
| (button hover) | `#dfe9ff` | Hover color of white primary buttons |
| (high severity) | Tailwind `orange-300` / `orange-400` | "High" severity badge |

**Tint rule:** colored surfaces are never solid. Use the color at 5–15% alpha for the fill, 25–30% for a 1px inset ring/border, and the full color for text. Examples: `bg-warn/10 text-warn ring-1 ring-inset ring-warn/25` and `bg-bad/[0.07] border-bad/30`.

**White overlays:** surfaces are built from `rgba(255,255,255, .02 / .03 / .04 / .06)` on top of `ink`. Hover typically adds +0.02–0.04 alpha.

### Typography

- **Display/UI font:** Space Grotesk (Google Fonts) is used for everything by default.
- **Mono font:** JetBrains Mono. It is used for eyebrows, labels, numbers in tables, dates, IDs, badges, code and the terminal.
- **Hero H1:** `text-5xl sm:text-7xl`, `font-semibold`, `leading-[1.02]`, `tracking-[-0.03em]`.
- **Section H2:** `text-3xl sm:text-5xl font-semibold tracking-tight`.
- **App page H1:** `text-3xl font-semibold tracking-tight` (job page: `text-2xl sm:text-3xl`, truncated).
- **Body:** `text-base` / `text-sm`, `leading-relaxed`, color `dim`.
- **Eyebrow / micro-label (signature element):** mono, `text-[10px]`–`text-[11px]`, `uppercase`, letter-spacing `0.18em`–`0.25em`. It is `brand` above headings and `faint` for table headers and card labels.
- **Numbers:** always `tabular-nums`. KPI values are `text-3xl font-semibold tracking-tight`.
- Gradient headline text (`.text-gradient`): `linear-gradient(100deg, #fff 0%, #b9d4ff 40%, #6ee7ff 100%)` clipped to text. It is used on the first line of the hero, the CTA headline and the landing stats.

### Shape, spacing, depth

- **Radius:** cards/panels `rounded-2xl` (16px); inner tiles, inputs and menu items `rounded-xl` / `rounded-lg`; badges `rounded-md` (severity) or `rounded-full` (status); **all buttons are pills (`rounded-full`)**.
- **Borders:** 1px `line` everywhere; `line-2` for interactive outlines. Sections are separated with `border-t border-line`.
- **Content width:** `max-w-6xl` centered, padding `px-6` (marketing) or `px-4 sm:px-8` (app). Section vertical rhythm is `py-24 sm:py-32`.
- **Shadows:** no grey drop shadows on cards. Depth comes from **blue glows**:
  - primary white button: `0 0 0 1px rgba(255,255,255,.1), 0 8px 40px -8px rgba(61,139,255,.6)`
  - blue "Ask" button: `0 8px 30px -10px rgba(61,139,255,.9)`
  - hero product shot: `0 40px 120px -30px rgba(61,139,255,.45)`
  - floating menus/drawers: `shadow-2xl shadow-black/50`
- **Blur:** sticky headers `bg-ink/70 backdrop-blur-xl`; sidebar `bg-panel/80 backdrop-blur`; drawer `bg-panel/95 backdrop-blur-xl`; modal scrim `bg-black/60 backdrop-blur-sm`.

---

## 2. Signature effects (global CSS)

```css
html { color-scheme: dark; background: #06070a; }
body { background: #06070a; color: #eceef2; overflow-x: clip; }
::selection { background: rgba(61,139,255,.35); }
* { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.12) transparent; }

/* Glass card: the default container for everything */
.glass {
  background: linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.015));
  border: 1px solid rgba(255,255,255,.07);
  backdrop-filter: blur(12px);
}

/* Aurora: blurred radial glows behind hero/CTA sections */
.aurora { position: relative; isolation: isolate; }
.aurora::before {
  content: ""; position: absolute; inset: -20% -10% auto -10%; height: 720px; z-index: -1;
  background:
    radial-gradient(40% 50% at 30% 30%, rgba(61,139,255,.28), transparent 70%),
    radial-gradient(35% 45% at 75% 20%, rgba(110,231,255,.16), transparent 70%),
    radial-gradient(50% 50% at 50% 80%, rgba(124,58,237,.12), transparent 70%);
  filter: blur(20px); pointer-events: none;
}

/* Faint 56px grid behind the hero, faded out radially */
.grid-bg {
  background-image:
    linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px);
  background-size: 56px 56px;
  mask-image: radial-gradient(ellipse at 50% 0%, black 30%, transparent 75%);
}

/* Gradient hairline border for "hero" surfaces (blue → cyan → transparent → violet) */
.glow-border { position: relative; }
.glow-border::after {
  content: ""; position: absolute; inset: -1px; border-radius: inherit; padding: 1px;
  background: linear-gradient(140deg, rgba(61,139,255,.7), rgba(110,231,255,.15) 40%, transparent 60%, rgba(124,58,237,.5));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none;
}

/* Keyboard hints appear throughout the UI */
kbd { font-family: var(--font-mono); font-size: 10px; padding: 1px 5px; border-radius: 5px;
      border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); color: #9aa1ad; }
```

**Motion** (all inside `@media (prefers-reduced-motion: no-preference)`):
- `.reveal`: scroll-driven fade-up (opacity 0 → 1, translateY 14px → 0) using `animation-timeline: view()`, range `entry 0% entry 45%`. Wrapped in `@supports`, so it is static where unsupported.
- `.row-in`: 0.45s ease-out fade-up of 6px for rows appearing in lists and the terminal.
- `.pulse-dot`: 1.6s pulsing blue ring (`box-shadow 0 → 6px`) on a 6px dot that marks "running".
- `.caret`: blinking `▍` in brand color at the end of streaming AI text.
- `.shimmer`: moving white-alpha gradient (0.03 → 0.09) used as the AI "thinking" placeholder bar.
- Transitions are `transition-colors` on hovers. The gauge ring animates `stroke-dashoffset` over 900ms with `cubic-bezier(.2,.8,.2,1)`.

---

## 3. Components

**Buttons (all pill-shaped):**
- *Primary (marketing):* white bg, `ink` text, `px-6 py-3 text-sm font-semibold`, blue glow shadow, hover `#dfe9ff`. It starts with a `▶` icon when it launches something.
- *Secondary/ghost:* `border border-line-2 bg-white/[0.03] text-fg`, hover `bg-white/[0.07]`.
- *AI action ("✦ Ask Oracl"):* `bg-gradient-to-r from-brand to-[#4fb6ff] text-white`, blue glow, hover `brightness-110`, with an inline `kbd` showing `/`.
- *Danger (quiet):* text-only `text-faint`, hover `bg-bad/10 text-bad`.
- *Success action (Resolve):* `bg-ok` fill with dark text. Buttons show their shortcut in a `kbd`.
- *Loading:* a 14px spinning ring (`border-2 border-current border-t-transparent animate-spin`) plus progress wording ("Spinning up a demo company…").

**Badges:**
- *Status (pill, `ring-1 ring-inset`, `text-xs font-medium`):* Queued (white/5, dim), Reconciling (brand/10, `#9cc4ff`, with a pulse-dot), Reconciled (ok), Needs review (warn), Failed (bad).
- *Severity (`rounded-md`, mono, `text-[10px]`, uppercase, wide tracking):* CRITICAL = bad/15, HIGH = orange-400/10 with orange-300 text, MEDIUM = warn/10, LOW = white/5 dim.
- *Confidence tier text (mono 11px uppercase):* high = ok, medium = `#9cc4ff`, low = warn, unmatched = bad.
- *"NEW"/"DEMO DATA" chip:* `bg-brand/15–20 text-[#9cc4ff]`, mono 10px uppercase.

**Cards:** `.glass rounded-2xl p-5/p-6`. Hover on marketing cards changes the border to `brand/30`. Feature cards have a 40px icon tile: `rounded-xl border-line-2 bg-gradient-to-br from-brand/20 to-transparent`, text `#9cc4ff`. The icons are **Unicode glyphs**, not an icon library: ⇄ ↺ ✦ ⌨ ▤ ◎ ▦ + ⌘ → ↗ ✓ ✕.

**KPI tile:** glass card; mono micro-label (`faint`); big tabular value colored by meaning (ok / warn / bad / fg); one-line `dim` caption.

**Callouts:** a tinted box with a bold colored lead-in, e.g. `rounded-xl border border-warn/20 bg-warn/[0.05]` with "**Agent handed off to you:** …"; ok and bad variants follow the same pattern.

**Tabs:** a row of text buttons over a `border-b border-line`. Inactive tabs are `faint`, the active tab is `fg`, with a 2px brand underline bar (`absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brand`). Each tab may carry a count pill: mono 10px, `bg-white/[0.06]`, or warn-tinted when it needs attention.

**Tables / ledgers:** inside a glass card. Header row is mono 10px uppercase `faint`. Rows are separated by `border-white/[0.04]`. Amounts are right-aligned, tabular, and green when positive. Rows expand to show the match explanation in mono.

**Inputs:** `rounded-xl border border-line-2 bg-ink/60`, focus `border-brand/60`, placeholder `faint`, no default outline. File drop zones are dashed-border glass areas that highlight in brand on drag.

**Logo:** a 22px SVG ring stroked with a blue→cyan gradient (`#3d8bff → #6ee7ff`) and a white checkmark inside, followed by the wordmark "Oracl" plus a brand-blue underscore (`Oracl_`, terminal cursor feel) in 15px semibold.

**Gauge:** an SVG ring (r=44, stroke 8, track `white/7%`). It is green ≥ target, amber ≥ 70%, red below, with a soft same-color drop-shadow glow and a small white tick at the target. Center shows the % in display font and a mono uppercase caption.

---

## 4. Layouts

### Marketing site (landing `/`, `/about`)

1. **Sticky nav:** `bg-ink/70 backdrop-blur-xl border-b`, max-w-6xl. Logo left; center links (Product, How it works, Explainability, About) `text-sm text-dim`; right side has a ghost "Open app" and a white pill "Start reconciling".
2. **Hero** (`.aurora` + `.grid-bg`), centered, `max-w-3xl`:
   - an announcement pill ("NEW" chip + one-line link)
   - a two-line H1 (gradient first line, plain second)
   - a `dim` sub-paragraph capped at `max-w-xl`
   - two CTAs (white primary + ghost) with a tiny `faint` reassurance line under them
   - below that, a `max-w-5xl` **live product shot**: a fake terminal/app window (glow-border, blue shadow, three grey traffic-light dots, mono title). Rows animate in one at a time with a ledger grid (`date | description + explanation | amount | score+tier`), plus a side panel showing an AI chat bubble typing an answer.
   - a "Works with exports from" mono label and a row of muted partner names
3. **Stats band:** full-width `border-y bg-panel/40`, four columns divided by vertical lines; big gradient numbers, tiny `dim` captions.
4. **Features:** a centered section heading (brand eyebrow → H2 → dim sub), then a 3×2 grid of glass feature cards.
5. **How it works:** `bg-panel/30`. Three numbered steps (mono brand "01/02/03", title, body) joined by fading hairlines, then a glass "Under the hood" strip showing the pipeline as mono node chips with `→` between them (the loop step is warn-tinted).
6. **Explainability:** two columns. Left has the eyebrow, H2, copy and a mono code-like sample box. Right is a glass table of scoring rules (mono brand field name | mono dim detail) with a footer note row.
7. **Compare table:** a glass table, three columns (feature | "Spreadsheet" in faint | "Oracl" in brand header / fg cells).
8. **Founders:** two glass cards with a 64px round photo (or initials in a brand-tinted circle), name, brand-colored role, bio, "LinkedIn ↗".
9. **Final CTA:** `.aurora`, centered big two-line headline (gradient first line), two CTAs.
10. **Footer:** a three-column grid (logo + tagline | Product links | Company links) with mono uppercase column headers, then a bottom bar in mono 11px `faint`.

Section alternation: plain `ink` ↔ `bg-panel/30` bands, always separated by `border-t border-line`.

### App shell (`/dashboard`, `/jobs/*`)

- **Fixed left sidebar** (`w-60`, `lg` and up): `bg-panel/80 backdrop-blur border-r`.
  - logo at the top
  - a "Search… ⌘K" fake input that opens the command palette
  - nav items (`rounded-lg px-3 py-2 text-sm`; active `bg-white/[0.06] text-fg`, idle `text-dim`, glyph icon in `faint`)
  - pinned to the bottom: a promo card (`bg-gradient-to-b from-brand/10 to-transparent`) with a white "▶ Run live demo" button, and a mono version tag `ORACL · v1.0`
- **Mobile:** the sidebar becomes a sticky top bar (logo, Dashboard link, ⌘K button).
- Content: `lg:pl-60`, inner `max-w-6xl px-4 sm:px-8 py-8 sm:py-10`.

**Dashboard:**
- a header (brand mono eyebrow "WORKSPACE", H1 "Reconciliations", dim sub; right side "Press ⌘K to jump anywhere")
- a 4-up KPI row (Avg match rate, Open exceptions, Unreconciled $, Time saved)
- a "Close another period" glass panel with Live demo + blue "+ New reconciliation" buttons, which expands into the upload form (two drop zones, then a row of fields, then collapsible advanced fields)
- a "HISTORY" mono label with a filterable glass table of jobs (name + period + demo chip, status badge, match rate, open exceptions, unreconciled, relative time)

**Job workspace:**
- **Header:** "← Reconciliations" back link, H1 + status badge + "DEMO DATA" chip, and a mono meta line (`period → period · account · entity · ERP`). On the right: a blue gradient "✦ Ask Oracl /" button, an "Export ▾" ghost pill whose dropdown is a `panel-2` menu, and a quiet "Delete".
- **While running:** one glass + glow-border card listing the agent's steps live (pulse-dot on the current step, check marks on done steps).
- **When done:** an optional warn callout, then tabs **Overview · Exceptions (n) · Matched ledger (n) · Audit trail**.
  - *Overview:* a row with the gauge card and a stats grid; a warn/ok banner CTA; a two-column grid of glass sections (recommendations, spend by category, and so on).
  - *Exceptions:* a **two-pane inbox**, `lg:grid-cols-[minmax(0,380px)_1fr]`.
    - Left: a glass list (max-h 70vh, scrollable) with Open / Done / All segmented filters. Each item shows a severity badge, description and a faint subline, with the amount right-aligned in mono. The selected item gets a brand-tinted background.
    - Right: a glass detail card with side-by-side Bank | ERP tiles, "closest unmatched ERP entries" rows each with a small "Match" pill, a resolution note area (preset chips + textarea), then the action row: green "✓ Resolve [r]", ghost "Ignore [i]", and a brand-text link "✦ Ask Oracl about this".
    - Keyboard: j/k move, r/i/u act.
  - *Matched ledger:* a tier filter + search, then an expandable table.
  - *Audit trail:* a vertical timeline of actions (actor, action, detail, time).
- **Copilot drawer:**
  - fixed right, full height, `max-w-[440px]`, `bg-panel/95 backdrop-blur-xl border-l`, slides in with `translate-x` over 300ms
  - header: a 28px gradient (brand → brand-2) tile with ✦, the title "Ask Oracl", and a faint mode line
  - empty state: an intro line plus stacked suggestion buttons (glass rows, hover border brand/40)
  - messages: user bubbles right-aligned `bg-brand/20 rounded-2xl rounded-br-md`; assistant replies are plain `dim` markdown with no bubble, a shimmer bar while waiting, and a blinking caret while streaming
  - composer: a rounded-2xl box with an auto-growing textarea and a small blue send button
  - `/` opens it, Esc closes it
- **Command palette (⌘K):** a centered modal at 14vh from the top, `max-w-xl rounded-2xl bg-panel border-line-2`, over a blurred black scrim. It has a search row with a ⌘ glyph and a list of actions and jobs.
- **Printable report** (`/jobs/:id/report`): the one light page. White background, dark text, a clean document layout, and `.no-print` hides the controls.

---

## 5. Voice and micro-copy (part of the look)

- Short, confident, slightly playful: "Close the books in minutes, not days." / "Three steps. One of them is yours." / "Inbox zero. Every exception is handled."
- Status words are human: Queued, Reconciling, Reconciled, Needs review.
- Numbers are always formatted: `−$47,218.40`, `89.5%`, `$91.8K`, "4m ago".
- Mono text carries technical flavor: node names, `match_rate`, rule names, IDs.

## 6. Do / Don't

- **Do:** keep everything dark; use exactly one accent hue (blue/cyan) plus semantic ok/warn/bad; prefer hairlines and alpha tints over solid fills; show keyboard shortcuts; animate subtly; respect `prefers-reduced-motion`.
- **Don't:** use grey drop shadows, solid saturated backgrounds, more accent colors, square buttons, icon-font libraries, or light surfaces (except the print report).
