# Menu and UI overhaul — the Keystone interface language (2026-10)

**Status:** Reference (record of shipped work). Owner surfaces: every DOM menu, sheet,
modal and overlay. Not covered: WebGPU/TSL themes, Odyssey chapters, Phaser board art.

The menus worked but looked like a generic sci-fi kit: centred glass boxes, Orbitron
titles in a different accent per screen, monospace copy with wide tracking, unlabelled
icon buttons, and at least seven button systems. This pass gives the whole game one
interface language that grows out of the Serenity Blocks logo itself.

---

## 1. The language

### 1.1 Origin

The logo (`public/assets/branding/serenity-blocks-logo.svg`) has one signature: the
coral tile that completes the **O** of BLOCKS. A calm, cool structure — cream
lettering over a lavender → aqua → mint spectrum — completed by one warm block falling
into place. That gesture *is* the game (stack, breath, ascend), so the interface is built
from it and the language is named after it: **Keystone**.

### 1.2 Five rules

1. **One warm block.** Night ink, cream type, spectrum light. Coral marks what happens
   next (the one primary action) and where you are in a meter (its current cell). If two
   things on a screen are coral, one of them is wrong. No coral corner tiles (§1.7).
2. **Built from tiles.** Rounded squares, never pills. Corners follow the logo's soft
   block lettering. Meters are rows of cells; separators are cleared lines of tile dots.
3. **Whole panels.** Panels keep all four rounded corners. (Until 2026-10-14 hero panels
   left the top-right corner open for a coral tile; §1.7.)
4. **Breathe, then lock.** Ambient light breathes slowly (5.5 s, sine). Interactions drop
   and lock: short, crisp ease-out (`--sb-ease-lock`). Nothing bounces or spins. Reduced
   motion keeps the lock and drops the breathing.
5. **Say it plainly.** Words over icons; every icon has a visible label or an accessible
   name; one primary action per screen; a visible way back; input hints in the footer
   that switch between keys and controller buttons.

### 1.3 Tokens (`public/styles/keystone.css`)

| Group | Token | Value | Use |
|---|---|---|---|
| Brand | `--sb-cream` | `#fff6e9` | All primary text |
| | `--sb-lavender` / `--sb-aqua` / `--sb-mint` | `#b8a4ff` / `#9ee8ed` / `#c5f1cf` | The spectrum (`--sb-spectrum`), identity tints |
| | `--sb-coral` = `--sb-keystone` | `#ffac88` | Primary button, "current" cells only |
| Support hues | `--sb-gold` / `--sb-rose` / `--sb-sky` | `#f3d28d` / `#f5aed0` / `#94c8ff` | Per-mode identity (tints and lines, never fills) |
| Surfaces | `--sb-surface`, `--sb-surface-raised`, `--sb-surface-hover` | night glass fills | Panels, rows, hover |
| Lines | `--sb-line`, `--sb-line-strong` | cream at 10 % / 20 % | Hairlines |
| Text | `--sb-text`, `--sb-text-muted`, `--sb-text-faint` | cream at 100 / 70 / 50 % | Hierarchy (faint was 46 % until 2026-11-30, just under AA). Faint has its own value in two places only: Odyssey's chapter glass (`--ody-ink-faint`, 62 %) and the themed solo ledgers' opaque tints (§10, pass 4) |
| Status | `--sb-success`, `--sb-warning`, `--sb-danger` | pastel | Never harsh red |
| Type | `--sb-font-display` | Unbounded | Titles, labels, numbers, buttons, tabs |
| | `--sb-font-text` | Manrope | Descriptions, rows, body; the page's `body` (2026-11-30) |
| | `--sb-font-mono` | the system's monospace | Real code only: a file name in Credits & legal, the boot failure's stack (2026-11-30) |
| | `--sb-fs-hero`, `-title`, `-heading`, `-body`, `-small`, `-caption`, `-label`, `-micro` | clamp(2.2rem, 3.6vw, 3.4rem), clamp(1.45rem, 2.1vw, 1.9rem), then 17 / 15 / 13 / 12 / 11 / 10 px (in rem) | Every type size in the sheets (§1.4) |
| Shape | `--sb-r-xs … --sb-r-xl` | 6 / 10 / 14 / 20 / 28 px | Radii. The primitives sit on the scale: `.sb-btn` md, `.sb-chip` and `.sb-kbd` xs, `.sb-toggle` and `.sb-tab` sm. 2 and 3 px hairlines stay literals |
| Space | `--sb-space-1 … --sb-space-6` | 4 / 8 / 12 / 16 / 24 / 32 px | Gaps and padding in `keystone.css`'s primitives (2026-11-30); surfaces may use them |
| Layers | `--sb-z-world`, `-hud`, `-rail`, `-sheet`, `-flow-overlay`, `-toast`, `-select-list`, `-warning` | -1 / 100 / 1000 / 2000 / 10020 / 2147460000 / 2147483000 / 2147483600 | z-index, lowest first: the numbers the game always stacked by, named (2026-11-30). Steps between them are written from the nearest name (`calc(var(--sb-z-sheet) + 100)` for Settings over the Hub). index.html's photosensitivity warning keeps its own inline copy (ADR-0021), as SinglePlayerMode keeps the stage's `100`; a guard test holds them equal |
| Motion | `--sb-ease-lock`, `--sb-ease-breathe`, `--sb-dur-1/2/3`, `--sb-breath` | | See rule 4 |

Per-mode identity: Single Player aqua, Infinity lavender, Local Versus rose, Online Versus
sky, Serenity and Sukha Sessions mint, Odyssey gold.

The legacy `--cs-*` tokens (`cosmic-tokens.css`) now carry brand values too, so anything
still built on them reads as the same family.

### 1.4 Type

Fonts are vendored (`public/fonts/unbounded`, `public/fonts/manrope`, OFL-1.1) and declared
in `fonts.css` with **relative** URLs — absolute `/fonts/...` URLs break under `file://`
(packaged Electron) and a GitHub Pages sub-path.

- **Unbounded** (wide, soft-cornered) echoes the logo's block lettering: screen titles,
  labels/eyebrows (small caps, `0.2em` tracking), numbers (`tabular-nums`), buttons, tabs.
- **Manrope** is for reading: descriptions, setting rows, helper text, chat.
- Orbitron and Space Mono stay loaded only for canvas/HUD code that names them; new UI
  never uses them, and since 2026-11-30 nothing falls back to them: `body` is Manrope. `Inter` and `Rajdhani` were referenced but never bundled — do not use.
- Titles in sentence case ("Settings", "Records"); labels without trailing colons;
  buttons start with a verb ("Play", "Find a match", "Choose a session").
- **Sizes come from the scale** (`--sb-fs-*`, §1.3), written by name: a size equal to a
  token is the token. They are rem, so the browser's text size reaches them. The scale runs
  heading 17, body 15, small 13, caption 12, label 11 and micro 10 px; micro is the floor
  (plate labels, chips, keycap glyphs). Nothing in Keystone's own type is 9 px since
  2026-11-30. A size between two steps stays a literal (14 px, 0.875rem: 32 uses, the owner's
  call whether they snap to 13 or 15).
- **In-game HUD type is px** on purpose: the HUD is measured against the board, not the
  reader's text, and its plates have px heights. Local versus and online scale theirs by the
  board (`calc(… * var(--lv-u))`); a few of those floors (`max(8px, …)`) sit under 10 px and
  only reach them on small boards.
- **Breakpoints are em** (px / 16) on the menu and every sheet (Settings, Records and the
  other modals, the Hub, the multiplayer sheets, the shared head and tab bar), so a larger
  browser text size takes the narrower layout. A short window still counts in px too, beside
  the em condition, as the menu's do. Sheet widths are rem (Settings `60rem`, the local setup
  `67.5rem`), so a sheet grows with the text. The HUD's breakpoints stay px.
- The tagline is **Stack · Breathe · Ascend** (three verbs; the game changed "Breath" to
  "Breathe" on 2026-11-03).

### 1.5 Primitives (`keystone.css`)

| Class | What |
|---|---|
| `.sb-eyebrow` (`--quiet`) | Spaced capitals with a tile bullet; colour from `--sb-accent-rgb`; line height 1.5 so a wrapped eyebrow never overlaps itself |
| `.sb-panel` | Night-glass panel |
| `.sb-btn` (`--primary`, `--quiet`) | 48 px buttons, radius md (14 px; 13 until 2026-11-30); primary is the coral keystone |
| `.sb-kbd[data-key]` / `.sb-kbd[data-pad]` | Keycaps; the body class `sb-input-gamepad` swaps key hints for pad hints. `.sb-kbd--pad` is the pad cap shown always (a pad binding in Settings › Controls, 2026-11-30) |
| `.sb-hints` | Footer hint list (`<ul class="sb-hints"><li><kbd …>Enter</kbd>Play</li>…`) |
| `.sb-chip` | Rounded-square tag (radius xs) |
| `.sb-meter > i` (`.is-filled`, `.is-current`, `.is-break`) | Progress drawn as cells; the current cell is the keystone |
| `.sb-divider` | A cleared line of tile dots |
| `input[type=checkbox].sb-toggle` | Switch whose knob is a tile; on = a lit cream tile on the spectrum track (not coral: toggles stack) |
| `.sb-sheet__head` (`__titles`, `__title`, `__actions`, `__close`) | Every sheet's head (2026-11-30): eyebrow and title on the left, one Close at the top right. Close is a quiet outlined tile, 40 px, radius 12, the word and its Esc / B keycaps (the keys drop on phones and touch), never a ✕. Side padding is `--sb-sheet-pad` |
| `.sb-tabs` (`--fit`, `--small`, `--rail`) / `.sb-tab` (`__icon`) | Every sheet's tab bar (2026-11-30), but Records', which is its skyline since 2026-12-02 (§13). A strip is a night track whose tabs wrap; a rail is the same tabs as a vertical list. The chosen tab (`aria-selected`, `aria-pressed` or `aria-current`) is a filled tile with an inset hairline; focus is only the cream ring outside it. Icons 16 px at 1.8 |
| `.sb-sr-only` | Read to screen readers, never drawn |
| `.sb-focus-ring` | The focus ring (below) |

### 1.6 The focus ring

`src/ui/keystone/focus-ring.js`: one cream ring follows keyboard and controller focus
across every menu, drawn around the focused control (its rect plus 3 px, its corner radius
plus 3 px) — the same ring `:focus-visible` draws. It shows only where the control is not
drawing an outline of its own: always for a controller, and for keyboard focus on a control
without an outline. It is decorative (`aria-hidden`). It ignores pointer users, text
fields and anything marked `data-focus-ring="none"` or `.game-mode-card` (which draws its
own). No per-frame work at rest: it is placed on focus changes, scroll and resize, with a
short settle burst. (It replaced the coral focus tile on 2026-10-14; §1.7.)

`src/ui/keystone/input-mode.js` publishes the current input as `sb-input-keyboard |
sb-input-pointer | sb-input-gamepad` on `<body>` (the gamepad poll reports activity only
while the mode is not already gamepad). A controller moves focus with `.focus()`, which
never matches `:focus-visible` once the mouse has been used — the ring uses the input
mode instead, so controller players always see where they are. (Chromium 140/141 ignore
`focus({ focusVisible: true })`, which would have made the ring unnecessary.)

### 1.7 No corner tiles (2026-10-14)

The coral tile that sat on the top-right corner of panels, cards, rows and buttons is gone
everywhere, at Olov's request ("I don't like that orange small square"), and with it the
open-corner notch the hero panels cut for it. What it marked is still marked:

| Was | Now |
|---|---|
| Tile in the open corner of the menu stage, every sheet (Settings, Records, Replays, game over), the Hub, the multiplayer sheets, the waiting room and results, the Odyssey sheets and level panel, the Sukha prepare panel and the countdown plate | Nothing: whole rounded panels |
| Tile on the current mode, Settings section and controls set, theme card, breathing world, playing track and next Odyssey level | Their existing state alone: tinted fill and frame, the "Current" label, the coral frame on the next level |
| The focus tile (`keystone-focus.js`, `.sb-keystone`) | The cream focus ring (§1.6) |
| Small inline tiles: the Hub's "Current" and "press again" hints, the local and online match bars, the goal-complete banner | Nothing (the words carry it) |
| The tile on a dropdown's chosen option | A cream check |

Coral stays on the primary button, a meter's current cell, Sukha's practised-today cell,
the countdown's GO, the next Odyssey level's frame and a few thin bars
and outlines. `@keyframes sb-key-drop` stays (the local results crown uses it).

### 1.7 Performance rules (unchanged from CORE_UI_PERFORMANCE_FIXES_2026-10)

- **No `backdrop-filter` on menu shells, rows or tiles.** Menus float over live WebGPU
  scenes; depth comes from layered fills, hairlines and shadow.
  `scripts/windows-menu-visual-validation.mjs` asserts this for the mode list.
- Animate `opacity` and transforms (including `translate`) only.
- No per-frame layout reads; covered menus pause their animations (`.menu-covered`).

### 1.8 Icons: Keystone glyphs (2026-10-25)

Until 2026-10-25 the icons predated Keystone: generic line glyphs defined in about twenty
places with three stroke weights, and several stock drawings (Feather's "users" and "globe" on
the mode list, Lucide's trophy and swords on the scoreboards, Material's headset on the menu
footer). Now there is one set, `src/ui/components/cosmic-icons.js`, all 24-unit, 1.8 stroke.

- **Identity glyphs carry the tile.** An icon that names a place in the game (the eight modes,
  the dock and play rail, Odyssey's Chapters button, the Hub's four sections) is a line form
  completed by one solid rounded tile (`.cs-tile`), the logo's gesture. Built from the game's
  nouns: an open well is a board, a breath curve is a breath. Single Player is the logo's own
  ring; Records is a podium with the tile on the top step; Settings is two sliders whose knob is
  the tile (the old gear read as a sun). The lotus stays the Serenity Hub's mark without one.
- **The tile takes the icon's colour,** never coral by default, so the one primary action
  keeps coral (rule 1). When a mode becomes current its tile locks in once (`sb-tile-lock`,
  a scale, never a fall); the old per-icon idle loops (a spinning globe, a 150 % pop) are gone.
- **Utilities stay conventional:** close, chevron, search, info, play and the like. The
  multiplayer sheets (`mpIcon`), scoreboards, toasts and the Odyssey star, crown and lock all
  draw from the same set; Settings has one sprite (`#sb-ico-*`) of the set's drawings.
- **One drawing, turned or filled where a surface needs it** (2026-11-30, `keystone.css`):
  `.cs-icon--down` turns the chevron down (every dropdown), `.cs-icon--back` turns it back
  (All sessions, Serenity's previous theme), `.cs-icon--solid` fills a glyph (a charm in the bag).
  No Unicode character stands in for a mark: no ◆ ◇ ★ ☆ ✦ ▾ ⏸ ⏹ ♪ × ‹ ›. The arrows and
  ▲▼◀▶ ☰ inside `.sb-kbd` keycaps are key labels and stay.
- **Added 2026-11-30:** `charm` (a rounded tile turned 45°; a line for a charm not in the bag,
  filled for one held), `stop` (the replay's and the effects tour's), `document` (Credits & legal).
  `mode-local` was redrawn: its two wells' inner walls stood 2 units apart, so at 24 px the gap
  between them was 0.2 px and the wells merged; now the gap is 1.8 units and each tile clears
  its walls by 0.6 or more.
- **Odyssey's star is one glyph in one place:** `ODYSSEY_STAR_GLYPH` in
  `src/ui/odyssey/odyssey-orb-art.js` (the set's `star`), drawn by `odysseyStarHtml` /
  `createOdysseyStar` / `createOdysseyStarRow` and styled once (`.sb-ody-star`,
  `odyssey-shared.css`): the set's 1.8 stroke; earned, filled in `--sb-gold`; not earned, the line
  alone. Another star look (the audit's idea D, the owner's pick) is that one line.
- **Retired 2026-11-30**, drawn nowhere and reached by no lookup: `gear` (Controls › Overview
  shows the sliders), `globe`, `heart`, `triangle`, `butterfly`, `mist`, `rain`, `bowl`,
  `chime`, `bomb`, `back`, `square` (renamed `stop`), the three unused Sukha glyphs
  (`sukha-elixir`, `-rest`, `-flow`), the eleven breathing-world glyphs (the worlds show their
  posters) and the `audio` alias (the sprite's `#sb-ico-audio` is the `volume` drawing).
  `code` stayed: the URL parameters tab now draws it from the sprite, as Credits & legal draws
  `document`, instead of inline copies.
- `tests/unit/keystone-glyphs.test.js` keeps index.html's static copies identical to the
  module, one tile per identity glyph, every sprite reference resolved, no stock drawings
  (Feather's star and check joined the list in 2026-11), no glyph that nothing draws, no
  character marks, the `mode-local` clearances and the one Odyssey star.
- The app mark (favicon, Windows icon) is the logo's O on a night tile: `docs/desktop-icons.md`.

---

## 2. Architecture

- `public/styles/keystone.css` — tokens and primitives.
- `public/styles/keystone-<surface>.css` — one layer per surface, linked **last** in
  `index.html`, scoped by the surface root id so it wins over the older layers without
  `!important`.
- `src/ui/keystone/` — input mode, the focus ring and the in-game play rail.
- `src/ui/local-versus-hud.js` and `src/ui/local-versus-layout.js` — local versus: the
  match bar, the name plates, the stats lines and the board sizing (§5.6), out of
  `LocalMultiplayerMode.js` (−569 lines).
- `src/ui/main-menu/main-menu.js` — the main menu (imported by `main.js` in place of
  `menu-card-interactions.js`, which it imports in turn; `main.js` stays at its line
  ceiling). It also imports `components/toast.js`, so the `serenity:toast` listener is
  installed at boot.
- Shared input: `src/ui/sheet-input.js` (Settings, Records, Replays, results: Escape / B
  back, focus trap, initial focus), `src/ui/components/mp-sheet.js` (multiplayer back
  stack, in-app confirm), `src/ui/odyssey/keystone-sheet.js` (Odyssey sheets). The
  gamepad controller scopes navigation to whichever of these is on top.
- A legacy layer is deleted once its surface's keystone layer fully replaces it. Gone:
  `menu-aaa.css`, `settings-aaa.css`, `high-scores-aaa.css`, `demo-browser-aaa.css`,
  `game-over-aaa.css`, `serenity-hub-aaa.css`, `lobby-browser-aaa.css`,
  `lobby-room-aaa.css`, `match-config-aaa.css`, `lobby-styles.css`,
  `match-config-styles.css`, `scroll-opt.css`. Still loaded for structure and layout,
  with their dead rules pruned: `odyssey-aaa.css` (navigator base, HUD layout),
  `overlays-aaa.css`, `multiplayer-ui.css`, `multiplayer-hud-aaa.css`,
  `single-player-hud-aaa.css`, `serenity-hub.css` (floating icons only) and `main.css`.
- Pruning was mechanical and conservative: a rule went only when a class or id it needs
  appears nowhere in `src/`, `index.html`, `electron/` or `public/` scripts, and was not
  built from a template. In `main.css` only menu-related dead rules went (−1,482 lines);
  the ~400 dead tokens left there belong to the old DOM theme effects and are the theme
  owners' call.

Ids, classes and copy that JavaScript or tests depend on are preserved (each surface's
section lists them).

---

## 3. Main menu (`#start-modal`)

**Before:** a 2 × 3 grid of near-identical glass cards; monospace descriptions; four
unlabelled icon tiles on the right edge; a floating "Sukha sessions" pill.

**After:**

- **Brand** top left: the DOM wordmark is the menu logo on every platform (the path
  packaged Electron already used). The intro title still flies into it — the handoff
  targets `.main-menu-logo img` whenever the shrunken intro title is not displayed.
- **Modes as a list grouped by the tagline:** Stack (Single Player, Infinity, Local
  Versus, Online Versus), Breath (Serenity, Sukha Sessions), Ascend (Odyssey). The current
  item is lit in its mode's hue. Every `.game-mode-card` keeps its id and `data-mode`
  (game-mode-ui.js, gamepad card navigation, tests). Sukha Sessions is now a list entry
  (`#sukha-card-btn`, `data-mode="sukha"`) that opens the guided sessions; the floating pill
  is hidden on the menu.
- **Stage** for the current mode: a picture of the mode across the top (§3.1), the
  custom-lettered mode wordmark (the same alphabet as the logo,
  `public/assets/branding/modes/`) rising into the picture's fade, what the mode is, the
  player's own facts (Single Player's best score, level and games from its own counters,
  `byMode.single` in `score-statistics.js`, since Records' totals count Infinity runs too;
  Odyssey levels, stars and chapter from the save; Sukha sessions open, streak and practice
  time; Serenity's worlds collected, as the Hub
  counts them, breathing worlds open and drift, with a note naming a new player's first world
  and where more come from), an Odyssey meter with a cell per level
  grouped by chapter and the keystone on the next level, and one primary action. The panel
  keeps one height for every mode, sized for the longest copy (Sukha Sessions with its
  note), so the button never moves. Odyssey's level and chapter counts are read from the
  registry (lazy-loaded — `levels.js` alone is 142 KB) instead of hard-coded copy; the old
  card said "56 levels across 7 chapters", the game had 59 in 8 (60 since).
- **Dock** with labelled buttons (Serenity Hub, Records, Replays, Settings) that proxy to
  the existing global controls, so every existing handler keeps working; in game those
  controls live in the play rail (§5.5). Desktop builds end the
  dock with **Quit** (`desktop:quit` over the preload bridge), set apart from the places
  by a hairline (a wider gap between the tiles of the narrow layout); it asks for a second
  press ("Press again to quit", resets after 4 s or when focus leaves), so a stray
  controller press never closes the game. The pause sheet has the same Quit (§9).
- **Hints** footer (↑↓ Choose · Enter Play · Esc Settings; controller glyphs when a pad is
  in use). Arrow keys walk the list, → reaches the stage button, Home/End jump, and Enter
  with nothing focused plays the mode the stage is showing.
- Under 900 px wide the stage folds away and each row shows its description; the dock
  becomes a four-column bar.
- Wider than 1920 px (ultrawide, QHD and up) the menu keeps its 1080p layout as one
  centred frame (`--sb-menu-max`), with the scene in the margins. The stage used to sit
  in the middle of all the extra width: 708 px from the list at 2560 wide, 1,148 px at
  3440 × 1440, 1,988 px at 5120 × 1440. Now it stays where a 1920-wide screen of the
  same height puts it (388 px from the list at 1080 tall and up). The ambient light
  (scrim and aura) lies on the frame as it lies on a 1080p screen, and the Steam player
  card keeps to the frame's top-right corner. Up to 1920 px nothing moves.

### 3.1 Stage art (2026-10-14)

The stage used to be text on night glass, with the mode's line icon drawn large and faint
in the corner. It now opens with a picture of the mode, taken from the game itself.

- **What each mode shows:**

  | Mode | Picture |
  |---|---|
  | Single Player | Waves: a stack in the well, the right column open, an I piece over it |
  | Infinity | Halcyon Apex: an 80-row tower, the camera at its top, the tower map beside it |
  | Local Versus | Sakura Twilight: four bots playing |
  | Online Versus | Fall: a six-player match |
  | Serenity | Golden Forest |
  | Odyssey | The chapter the player's next level is in (`odyssey-<n>.webp`, 1–8), with a caption ("Chapter 4 · Mountains") |
  | Sukha Sessions | The poster of the newest session open on the breath path (`public/assets/breathing/<world>.webp`), with the session's name as caption |

  The Odyssey and Sukha pictures follow the player, so the stage shows where they are.
  Retaken on 12 Nov 2026 on the current board (landing shadow, world garbage, Single
  Player's violet walls); Infinity and Online Versus moved to worlds whose piece colours are
  calm, so the pictures lead with the world rather than a field of saturated pieces.
- **Layout:** the picture lies across the top of the panel (`--sb-art-h`: 176–300 px,
  160–210 px in windows under 800 px tall) and fades into it by a mask. The eyebrow and
  wordmark rise into the fade (`--sb-art-rise`), so the copy below stays on plain glass. A
  night wash from the lower left carries the wordmark. The panel's rounded corners clip
  the picture. The stage is 720 px wide (780 px from
  1600 × 900).
- **Motion:** a new picture drops in over the old one and locks (opacity and scale, 0.76 s,
  the lock ease). At rest it drifts over 30 s and leans up to 7 px away from the pointer.
  Reduced motion keeps the crossfade only. Covered menus pause it with every other menu
  animation (`.menu-covered`).
- **Loading:** the current mode's picture loads with the stage. The other modes' pictures
  load in idle time after the menu first shows: about 1 MB, Odyssey's for the player's
  chapter only (all fourteen files are 1.9 MB). While a picture loads, or if a file is
  missing, the layer shows the mode's hue glow.
- **Code:** `src/ui/main-menu/stage-art.js` (the layer, the crossfade, the lean) and
  `artFor()` in `main-menu.js`, which reads the Odyssey shape and the breath collection,
  both lazy-loaded. `tests/unit/main-menu-stage-art.test.js` checks the chapter and session
  choice, and that a file exists for every mode, chapter and session.
- **Files:** `public/assets/menu-art/*.webp`, about 1600 × 640 (2.5 : 1), webp quality 0.86.
- **Retaking a picture** (after a theme rebuild, say) with `scripts/capture-menu-art.mjs`:
  - It plays each mode on a dev server and stages it with `scripts/menu-art/stage.js`:
    - single player and Infinity get a generated stack (7-bag pieces dropped by a placement
      score, never a full row) with gravity off;
    - Infinity gets rows added and its camera pinned at the tower's top;
    - Local Versus runs a peaceful bot match with stacks added after the countdown;
    - Online Versus runs the dev mock lobby (`testMultiplayer`), whose dummies' silence is
      waived so they stay in the match, with the side column hidden and the test names
      replaced.
  - It scales each board's stage with CSS so the board sits inside its world (the themes
    compose around the smaller board) and hides the interface.
  - It then crops a 2.5 : 1 band and encodes webp.
  - Odyssey pictures come from `scripts/odyssey-chapter-capture.mjs`; the same script then
    bakes them with `--odyssey=<dir>`.
  - `--software` is a dry run without the GPU lock: SwiftShader, Forest at Low, for
    checking the staging only.
  - The bots' boards differ every run: `--takes=3` shoots three moments to choose from.
    The shipped Local Versus picture is a take with the stacks high in the band.

---

## 4. UX defects fixed along the way

| Defect | Fix |
|---|---|
| A background click on the main menu started a game | `controls.js` restarts on tap only from game over |
| Enter/Space on any focused menu button (Replays, game-over Main Menu) also started a game | `controls.js` leaves Enter/Space to the focused control |
| Gamepad B never closed Settings or High Scores (`.active` vs `.visible`) | `navigateMenuBack` checks `.visible` |
| `.modal p` made every paragraph in every menu pulse and turn violet | Scoped to the game-over restart prompt |
| Font URLs were absolute (`/fonts/...`) | Relative to the stylesheet |
| Odyssey copy promised 56 levels in 7 chapters | Read from the level registry (59 in 8) |
| Local and Online Versus were titled "Multiplayer" on the stage | Their own wordmarks (`local-versus.svg`, `online-versus.svg`; C and V added to the alphabet in `generate-mode-wordmarks.mjs`) |
| Single Player's best score and games counted Infinity runs; one Infinity run hid the new-player note | Per-mode counters (`byMode`), merged across devices like the totals; a save from before the split counts as Single Player |
| The loading screen after Local or Online Versus still said "Multiplayer", and a team match "Free-for-all" | The Versus wordmarks; under Local Versus, how the match is played (`LOCAL VERSUS · TEAMS · HOT POTATO`, `mode-loading-wordmarks.js`) |
| The game-over career card, comparisons and record chip counted Infinity runs against Single Player | Per mode: `statisticsForMode()`, and scores now carry their mode for `getRank(score, { mode })` |
| Records mixed every mode in one top-10 and one set of statistics; Infinity runs pushed Single Player scores out of the shared top 100 | A tab per mode with its own facts and list; scores stored and trimmed per mode (§5.1) |
| Steam's status line used old names ("Local Multiplayer", "FFA Match", "Level 1" forever) and raw text that the friends list never shows | Menu names, only reported details, and localization tokens (`steam/rich-presence/`, to upload in Steamworks) |
| Mode copy: Local Versus promised "outlast everyone" (matches are won by frags, lines, score or time); Infinity's "build upward instead of down"; Sukha listed its last four sessions as if open | Copy audit 2026-10-17: rewritten, Sukha shows sessions open (1 / 9) |
| The desktop game had no way to quit from its menus (Alt+F4 only, in fullscreen) | Quit in the main menu dock, two presses |
| A failed game start raised a browser `alert` | A Keystone toast (the toast listener now installs at boot, with the main menu) |
| On game over every controller face button restarted, B included, and a button still held from play fired at once | B is Main menu (like Escape); A, X, Y or Start play again; the sheet arms only after a neutral release |
| Controller B ignored the multiplayer back stack | B goes back like Escape, and pad navigation stays inside the top multiplayer surface |
| The floating Sukha sessions pill crowded every mode (Serenity most), and with the corner tiles covered the online chat and, on phones, the board | One play rail; Sukha lives in the Hub (§5.5) |
| The controls took the online chat's corner (the chat column was shortened for them) and sat on player 4's board in 4-player local versus | One identical tray at the top-right in every mode; the layouts keep that corner free (§5.5) |
| Rotating left with Y opened the Serenity Hub mid-run in every mode; LB/RB, LT/RT, L3 and R3 reached the Hub's music, volume, random-theme and fullscreen shortcuts during play | Serenity's pad shortcuts apply in Serenity Mode (and in the open Hub) only |
| A controller could not reach the Hub outside Serenity | Serenity Hub on the pause sheet (Start, then the button) |
| The D-pad stuck on the pause sheet's Resume: the focus finder's `[href]` matched the buttons' SVG `<use href>` icons | One `FOCUSABLE_SELECTOR` (`a[href]`, not `[href]`) for spatial navigation and the sheets' Tab trap |
| Opening the Hub in an Odyssey level left the level running behind it | The Hub pauses Odyssey as Settings does |
| The online scoreboard hid every name at ≤1200 px windows (0 px left for them), cut names to six letters at 1600 px, and its status pill spilled out of the row | Names take the row's free width (about 19 characters at 1024 px; with frags and score both shown in every window wider than 1200 px, 17 at 1280–1366 px, 19 at 1600 px and about 29 at 1920 px; longer names end in an ellipsis with the full name on hover); status always shows (§5.2) |
| Timed matches are won on score, but both scoreboards ranked them by frags (the gold leader could be the wrong player); a lines match never showed lines | Both rank and lead with the number that decides the match (`src/ui/scoreboard-metrics.js`) |
| Local versus showed every number twice — a standings bar on top (frags, score, level, lines) and a six-icon bar under each board (frags, deaths, score, lines, level, incoming) — named players only by a colour square, and ranked a 0–0 start 1st, 2nd, 3rd, "4th" | One place per number: the deciding number on each board's name plate, ranked only once someone leads (ties share a place); the rest on one labelled line under the board; the match in one bar (§5.6) |
| Local boards said only "P1"–"P4": no names, no sign of a bot, no hint of who plays on which keys | Each plate names the player, their keys or controller, or the bot and its skill; each human board shows its controls for the first seconds (§5.6) |
| Four-player local versus overflowed a 1024 px window (the stage had `min-width: 1200px`) and its standings bar ran under the tray | The boards are sized to the window for 2–4 players, 1024 px to 4K, the next queue in a row above each board (§5.6) |
| The local next previews were fitted to the pieces' rotation matrices (the I piece's 4 × 4, the others' 3 × 3), so the I drew at a quarter of its room and every piece sat off-centre | They fit and centre the piece itself, with the single-player queue's trim (now shared, `trimShape` in `canvas-drawing-utils.js`) |
| Local garbage was a slab in the attacker's own colour, so it read like a stack of their pieces | Solid slate, faintly tinted by the attacker; holes stay plain to see (§5.6) |
| The falling piece showed faint bright lines between its cells: its gloss was drawn cell by cell with overlapping rects in additive blend, so every overlap doubled | The gloss is one exact rect per run of cells; every mode's pieces are seamless (`glossPass` in `base-board-scene.js`) |
| The garbage meter sat inside the well as a dark channel: the stack met the right wall but stopped short of the left one, and an empty meter could not be seen | The meter stands outside the left wall as a visible track; the pieces meet both walls (§5.6) |
| The single-player and Infinity boards stopped growing near 300 × 600: a 1920 × 1080 window left almost half its height unused, and 1280 × 720 got 232 × 460 | The board is as tall as the window allows: 285 × 569 at 1280 × 720, 369 × 738 at 1600 × 900, 456 × 912 at 1920 × 1080 (§5.7) |
| On a phone, Infinity's HUD and map were squeezed into slivers on either side of the board, their words cut off letter by letter | The HUD becomes a strip under the board (height and score) and the tower map a slim rail beside it; single player gets the same strip (§5.7) |
| Infinity's map drew the whole 1,000-row ceiling as a gradient with one purple bar for the build and a sweeping scanline, so no piece could be seen and a young tower was a sliver at the bottom | A tower map: the build cell by cell in its colours, cells square, from the floor to a little above the summit; the rows on screen framed, the summit in gold, the climb to the ceiling on a rail (§5.7) |
| Infinity's HUD blurred the scene behind it every frame (`backdrop-filter`), measured the tower on every update and rebuilt its stats with `innerHTML` | An opaque panel; the height is measured only when the board changes, and a number is written only when it changes |
| Single player's seven stat tiles each had an icon and a box, and "Next Lv 15" did not say fifteen of what | One ledger: the score large, the level with a bar and "15 lines to go", the lines, the pace (§5.7) |
| Nothing warned that a single-player stack was nearing the top | The well turns coral and breathes when the stack stands 15 rows high, calming only three rows lower (§5.7) |
| Infinity said an empty board was 1 row high (the shared `calculateTopRow` reports an empty board's bottom row) | 0 rows, and the tower map draws no summit until something stands |
| Local timed matches promised "the highest score when time runs out wins", but the standings ranked by frags and the match went to whoever won the last round | Timed matches rank, lead and are won on score, for players and teams; the clock is in the match bar and turns to "Last round" at zero |
| In team play a frag goal counts rounds won, but the standings summed players' frags | The match bar races teams by their rule (rounds won, or the team's points or lines); each teammate's goal bar fills by the team |
| A knock-out showed a 💀 emoji and "ELIMINATED" in red Arial | A Keystone card: "Out", the seat's colour, "Back next round" |
| A "NET" badge of raw network numbers (RTT, loss, snapshot rate) sat over every online match | Removed; the numbers stay in the console's network summary for diagnosis |
| Cancel or Escape from Create match left a blank screen; Escape over the multiplayer menus opened Settings | One back stack for every multiplayer sheet |
| A failed create or join hid its sheet and said nothing (or used `alert`) | The sheet stays open with the reason |
| `serenity:toast` events ("removed by the host", lobby full, version mismatch) had no listener | Keystone toasts |
| `player-card.js` injected global CSS that hit the boards' `.player-card`; lobby CSS enlarged the HUD scoreboard header | Scoped |
| Results chat showed empty messages; non-hex player colours fell back to one colour | Fixed |
| Escape on Records, Replays or game over opened Settings on top | Escape goes back (game over: to the main menu) |
| Any click inside the game-over sheet restarted the game | Only Play again, Enter/Space or a controller face button restart |
| A controller A that started a key capture was bound immediately; B or Escape during a capture closed Settings; Escape with an option list open closed Settings | Captures and lists own their keys |
| "Reset all bindings" only reset gamepads; resetting keys left the key tiles stale | "Reset controller bindings", tiles refresh |
| An imported replay's `gameMode` was inserted as HTML | Escaped |
| Replays: focus was lost after a delete; the browser never fired `modalShown`/`modalHidden` | Focus moves on; events fire |
| Typing in the theme search fired Serenity's shortcuts (B random theme, T, F, H, Space) | The search owns its keys; the first Esc clears it, the second closes the Hub |
| Space/Enter on a Hub button also reached the game; the closed Hub could still take focus | Contained in the Hub; the closed Hub is inert |
| A Sukha flow or breathing guide opened from the main menu let Space/Enter reach the menu (and reopen the Hub), and the menu kept animating underneath | The menu stands down while either is open; both count as menu surfaces, so the menu behind them is marked covered |
| A global `.gamepad-focused { outline: … !important }` drew an indigo ring over every focus style | Removed; the cream outline marks focus (the focus ring for a controller, §1.6) |
| Hub tab panels were labelled by themselves; `serenity-hub.css` redefined `@keyframes pulse` for the whole game | Labelled by their tabs; Hub keyframes are its own |
| Tabbing to "Back to Map" in the Odyssey failure sheet and pressing Enter retried the level | A focused button owns Enter/Space; Retry takes focus when the sheet opens |
| The Odyssey HUD progress fill filled its whole section (an unscoped absolute `.progress-fill` in `serenity-hub.css`) | The HUD keeps its fill in flow inside the track |
| The countdown plate, Odyssey HUD and single-player stat rail blurred the live scene every frame | Opaque layered fills |
| The online countdown named four keyframes that were never defined (it never animated), blurred the board at 15 px and counted in a traffic light to a green "GO!" | Keyframes defined (scale only — its inline opacity/transform are `!important`); the spectrum walks to a coral GO, Unbounded, no blur |
| The Steam player card said "Offline" twice (status line and pill) in Orbitron with pill chips | One "Offline" with the reason in its tooltip; Keystone type and tile chips |
| Replay controls were emoji glyphs named only by `title`, and the speed menu kept showing the last speed after a new replay reset to 1× | SVG buttons with labels; the speed row follows the player |
| Odyssey results, failure, navigator and board views each injected a `<style>` block at runtime | Styles live in `keystone-overlays.css` |
| Additive light darkened other light on the transparent board canvas (Phaser's `ADD` is `[ONE, DST_ALPHA]`): dark bands beside a clear's blade, a dark square behind the perfect-clear ring | A true additive blend, `[ONE, ONE]`, for every light (§5.8) |
| Single player stopped the board scene before the results, so a top-out's effect never showed: the well went blank at once | The board stays up for the death; the next start or leaving the mode stops it |
| A cascade's later waves looked exactly like its first (the depth physics passes with each impact was dropped) | Each wave reads its depth |
| Garbage arriving on a local versus board had no effect on the board | The stack heaves, as online |
| Combo counts stacked: dismissing the newest brought an older count back under it | Each wave's count replaces the last |
| From ten waves a cascade fired its biggest effect at every wave | It is the move's finale, once (§5.8) |
| Online cascades counted nothing on your board: the online physics callbacks dropped a wave's depth, and the online popup counted consecutive clears | The depth goes through; the count is the wave's |
| A peer never saw an opponent's clean canvas (peers do not run an opponent's physics) | The host's per-wave clear message says which wave empties the board |
| Rings froze as a bullseye in the middle of the well during a hit stop | Dark until they have opened out |
| Opponent tiles painted: a full-tile wash in the player's colour every lock, flat white stripes for a clear, a red wash for garbage and a red gradient for a knock-out, "3x Combo!" pills | Light at tile size, a grey drain under the Out card (§5.8) |
| Emoji in online status: ⏳ NEXT ROUND, 🔌 DISCONNECTED, ⚔️ frags, 👁 SPECTATING, the drop-in banner's hourglass, local versus' fallback "🏆 … WINS! 🏆" | Words: "Next round", "Offline", "3 frags", "Watching", "… wins" |

---

## 5. Surfaces

| Surface | Layer | Status |
|---|---|---|
| Main menu, dock, corner tiles, player card | `keystone-menu.css` | Shipped. 2026-10-21: the player card is a Keystone tile read from `steamService` on every show, absent in browser builds (no Steam client); the selected mode lights the page (`menu-light.js`). See [UI_NAVIGATOR_STANDARD_PASS_2026-10.md](UI_NAVIGATOR_STANDARD_PASS_2026-10.md). |
| Settings (also the pause sheet), Records, Replays, game over, replay complete | `keystone-settings.css`, `keystone-modals.css` | Shipped |
| Serenity Hub (Themes, Music, Breathing, Sukha sessions), Sukha flow, breathing guide chrome, Serenity controls overlay | `keystone-hub.css`, `breathwork-sessions.css`, `breathing-library.css`, `breathing-guide.css` | Shipped |
| Multiplayer (local setup, lobby browser, create match, waiting room, results, toasts, invite, in-game HUD type) | `keystone-multiplayer.css` | Shipped |
| Loading, countdown, Odyssey overlays and HUD, replay playback bar, single-player and Infinity HUD type | `keystone-overlays.css` | Shipped |
| In-game controls (the play rail: Chapters, Serenity Hub, Settings) | `keystone-overlays.css`, `src/ui/keystone/play-rail.js` | Shipped |
| Local versus (match bar, name plates, boards, stats lines, knock-out and controls cards) | `keystone-versus.css`, `src/ui/local-versus-hud.js`, `src/ui/local-versus-layout.js` | Shipped |
| Single player and Infinity (the well, the queue, the ledger, Infinity's HUD and tower map) | `keystone-solo.css`, `src/ui/infinity/InfinityHUD.js`, `src/ui/infinity/InfinityMinimap.js` | Shipped |

### 5.1 Settings, pause, Records, Replays, results (`keystone-settings.css`, `keystone-modals.css`)

Shared behaviour lives in `src/ui/sheet-input.js`: Escape and controller B go back on
every sheet, Tab and gamepad navigation stay inside the open sheet (the mode list behind
used to take the input), each sheet focuses its main control on open and hands focus back
on close.

- **Settings** is one sheet with icon tabs (full ARIA tabs; arrows, Home/End, Q/E or
  LB/RB switch section). Every row is a label, a line of help (`aria-describedby`) and
  its control: switches say On/Off, sliders fill with the spectrum and show a unit chip,
  selects use the restyled option list. Controls is rebuilt: player-coloured navigation,
  key tiles with arrow glyphs and spoken labels, a controller status list, Detect and
  Reset in the overview.
- **Pause:** pausing opens the same modal on the **breath plate** (§12, 2026-12-02): the game
  steps aside, the world stays the picture, Resume is the primary (focused first), and the rows
  under it are Settings, Serenity Hub, Main menu and, in desktop builds, **Quit game** (§9). The
  Settings row opens this sheet; its Close goes back to the plate. From the main menu there is
  no plate. (Until 2026-12-02 pausing opened Settings itself under a "Paused" strip.)
- **Records:** "Your best", one tab per mode that keeps records (Single Player · Infinity ·
  Odyssey; `src/ui/records/records-view.js`). Each tab leads with four fact tiles for what
  its mode is about, then its list: Single Player's top scores (level · lines, Watch when a
  replay exists); Infinity's best runs by cascade and run length; Odyssey's stars, levels,
  chapters and three-star levels, the journey as cells (`keystone/odyssey-meter.js`, shared
  with the menu stage) and a row per chapter (Complete, Up next). It opens on the mode
  being played, else the menu stage's mode, else the tab shown last; ←/→ on the tabs, Q/E
  in the sheet and LB/RB switch tabs (the Settings strip's look); a record set today says
  "Today"; an empty tab offers its mode from the main menu; all modes' lifetime totals are
  one quiet line in the footer. Scores are stored per mode (IndexedDB v2, a (mode, score)
  index, 100 kept per mode here and in Steam Cloud), so one mode's runs never trim another's.
  Since 2026-12-02 the tab bar is a skyline of six lots and the sheet is 960 px wide: §13
  replaces this paragraph's three tabs and its Odyssey meter.
- **Replays:** cards with a mode chip, date, time and four stats; icon buttons with
  names; Import in the header; a status line instead of `alert`/`confirm`; delete asks
  for a second press; empty, loading and error states.
- **Game over** keeps "The cycle ends." with a hero score, rank chips (no "New record"
  for a 0-point game), four cards (Performance, Pace, Career best, Session), an unranked
  variant, the Steam leaderboard restyled, and **Play again** as the primary with Main
  menu beside it. **Replay complete** uses the same layout: Watch again, Browse replays,
  Main menu.

`settings-aaa.css`, `high-scores-aaa.css`, `demo-browser-aaa.css` and `game-over-aaa.css`
are deleted (their structural rules ported first); the demo-complete and `.demo-btn`
rules left `overlays-aaa.css`.

### 5.2 Multiplayer (`keystone-multiplayer.css`)

Sheets share `src/ui/components/mp-sheet.js` (layers with a back stack: Escape, ✕ and
Back always return to the screen you came from) and an in-app confirm in place of
`window.confirm`.

- **Local setup** ("Local versus"): seat cards in the team hues (sky, rose, mint, gold)
  with kind, bot skill, team and handicap; rules as segmented controls and steppers with
  "More rules"; Start match as the primary, Back quiet; inline errors; the last setup is
  remembered (`serenity.localMatch.lastSetup`). `buildLocalMatchConfig` is unchanged.
- **Lobby browser** ("Online versus"): Create match, Refresh, Join by ID; rows with a
  capacity meter and "2/4", the win condition in words, a status chip and Join / Drop
  in / Watch / Full with drawn icons; empty state and a match count.
- **Create match** returns to the browser on Cancel/✕/Escape; a failed create keeps the
  sheet open with the reason, a failed join keeps the browser open with the reason.
- **Waiting room:** three columns; player cards in their colour with ready / host / you
  states; Ready ↔ Not ready; the host's Start match is the primary; Leave and Kick
  confirm in-app.
- **Results:** online results lead with the winner and a standings table (player
  colours, tabular numbers); local results moved out of `LocalMultiplayerMode` into
  `src/ui/local-match-end-overlay.js`. Rematch / Play again takes focus; Escape is Main
  menu.
- **Toasts** (`src/ui/components/toast.js`): `serenity:toast` events now show —
  bottom-centre, announced politely, auto-dismiss, no blur. The invite toast is an
  alert with focusable Decline and Join and a draining bar.
- **In-game HUD:** type and colour only. Every panel box was compared against HEAD's
  stylesheets at 1600 × 900 and 1280 × 720 and matches; `.player-card[data-player]` and
  `.single-player-stats-bar` keep their names (themes read them).
- **Scoreboard** (`src/ui/online-scoreboard.js`, rules in `src/ui/scoreboard-metrics.js`
  shared with the Tab scoreboard): ranked by the number that decides the match — frags,
  score for points and timed matches, lines — shown first in bold, with the second number
  beside it when the info column is at least 300 px, which it is in every window wider
  than 1200 px (the Tab scoreboard always shows both). The head and every row share one
  grid (subgrids): the number and status columns are as wide as their widest entry, each
  keeping room for its usual size from the start (`data-primary`), and names take the
  rest — with both numbers about 17 characters at 1280–1366 px and 19 at 1600 px (one
  fewer in timed matches, whose score leads). A name ends in an ellipsis only when it must
  (the full name is the cell's title); "You" is a tag that never covers your name's start.
  Every row ends in its status (Alive, Out, Waiting). Rank is a numeral, gold / cream /
  bronze for the top three, so the trophy keeps meaning score as it does under the
  boards; the metric heads use the stat bar's icons, named for screen readers. The info
  column is the container (`container: sb-info`): below 300 px (260 px at ≤1200 px
  windows) the second number steps aside and names get about 19 characters (14 when a
  score leads), and up to 309 px the panel's sides tighten to 12 px; with five or more
  players the rows tighten so the battle log and chat keep their room.

`lobby-styles.css`, `match-config-styles.css`, `match-config-aaa.css`,
`lobby-browser-aaa.css` and `lobby-room-aaa.css` are deleted (3,537 lines);
`multiplayer-ui.css` went from 4,470 to 3,426 lines. `LocalMultiplayerMode.js` dropped
from 3,822 to 3,198 lines (the dead `_showRoundEnd` and the extracted results overlay);
the fitness ceilings are lowered to match.

### 5.3 Serenity Hub (`keystone-hub.css`)

**Before:** a centred glass box titled in spaced Orbitron, mono copy, a red ✕, pill chips
and saturated purple/teal/green thumbnail backdrops behind every theme orb.

**After:**

- **One sheet**, an eyebrow per tab ("Breath · The world
  you play in", "What you hear", "Rhythms to follow", "Guided journeys"), the title
  "Serenity Hub", a labelled Close (Esc / B) and a solid scrim. Tabs are an ARIA tab strip
  with a spectrum underline (←/→, Home/End, LB/RB; Tab still moves between controls), each
  tab keeps its scroll position, and the footer carries the hints. Focus lands on the
  title when the Hub opens.
- **Themes:** a labelled search that also matches categories ("Nature" finds the biomes),
  category chips with counts (`aria-pressed`), "Try a random theme", the current theme's
  card carries a "Current" label, an empty state with "Clear filters".
  The 3D tilt is gone; lazy thumbnails and `content-visibility` stay.
- **Music:** the track in Unbounded with "Track 09 of 36", a keyboard-operable seek
  slider (arrows ±5 s, Page Up/Down ±30 s) that fills with the spectrum, a coral
  play/pause between named previous/next, labelled volume sliders, playlist rows as
  buttons with `aria-current` on the playing track.
- **Themes and Music, 2026-10-10:** the Themes tab took the Breathing tab's shape. One
  featured world (the theme that is on, or one you look at) with its artwork, then every
  world as an art card; the collection header, the "Current" badge and the separate detail
  page are gone. Choosing a card shows it in place, and a sticky action bar under the
  featured world applies it ("Use this theme", or the chosen card pressed again) or leads to
  its orb, so the list never loses its place. The collection's progress is a row of tiles,
  one for every world. Category chips are words and counts (their 13 px icons went, so the
  labels could grow and still fit one row). Tornado's live controls sit under its featured
  world, closed until asked for. The Music tab wears the same artwork: the playing track's
  world beside its controls, a thumbnail on every row. The round theme icons are cropped to
  rectangles that sit inside the circle; no new assets. Details:
  [src/ui/serenity-hub/README.md](../src/ui/serenity-hub/README.md#themes-tab).
- **Breathing:** one coral Begin, the chosen world framed in its own light, Keystone toggles.
- **Sukha sessions and the flow:** catalogue, a prepare panel, a
  four-beat meter on the countdown and a completion screen with the holds as bars.
- **Breathing guide chrome and the Serenity controls overlay (`/`):** keycaps for every
  key, the controls overlay built from the player's own bindings, the end confirmation's
  controller line as A / B keycaps.

`serenity-hub.css` went from 2,576 to 412 lines (only the floating icons remain);
`serenity-hub-aaa.css` (1,297) and the unreferenced `scroll-opt.css` are deleted. Every
bare generic rule the Hub used to leak (`.progress-*`, `.section-title`, `.control-btn`,
keyframes `pulse`/`spin`/`float`) is gone.

### 5.4 In-game overlays (`keystone-overlays.css`)

**Before:** Orbitron and Space Mono over violet glass; every Odyssey view injected its
own styles from JavaScript; the countdown was a traffic light (green, amber, red, then
a gold "GO!") on a plate blurring the scene at 24 px; "VICTORY LAP" / "COMPLETE!"
shouted from the HUD.

**After:**

- **Countdown** walks down the spectrum: 3 lavender, 2 aqua, 1 mint, then **GO** in
  coral (`data-count="high|two|one|go"` on the layer drives the CSS). The plate
  is opaque; nothing blurs the scene that is about to start.
- **Odyssey results and failure** are Keystone sheets built by
  `src/ui/odyssey/keystone-sheet.js` (`createKeystoneSheet`, `appendKeyHint`): the
  level's name is the hero, earned stars land in gold one beat apart, score / lines /
  time are fact tiles, and there is one coral action (Continue, Retry) with key and
  controller hints. The unranked notice ("Experimental Session · Unranked") is kept, and
  the Steam leaderboard panel uses the same Keystone treatment as on game over.
- **Goal complete** is a quiet banner at the top with an `Enter Finish` hint; play continues underneath.
- **Navigator** (`#odyssey-level-select`): rebuilt 2026-10-19 as the journey at a glance —
  the ascent of chapters beside a stage with the selected orb's world as a card and its
  chapter's route, each chapter in its own light, select-then-play, keys, controller and
  Escape back to the map. Record: [ODYSSEY_NAVIGATOR_2026-10.md](ODYSSEY_NAVIGATOR_2026-10.md).
- **Board view** (`#odyssey-board-overlay`): header bar, chapter arrival card and level
  panel restyled; the level panel's tip is a `.level-tip` line, not inline styles.
- **Odyssey HUD**: Unbounded numbers, Manrope text, a gold chapter label, a spectrum
  bar in a tile-cornered track, sentence-case copy ("Clear 32 lines", "Victory lap",
  "Complete") and a keycap for Enter. READY / GO cues use the same type (READY aqua,
  GO coral).
- **Single-player stat rail and Infinity HUD**: Unbounded numbers, Manrope labels, no
  backdrop blur. The rail keeps its sizes — themes read its rect for composition.
- **Replay playback bar** (`#playback-controls`, `src/ui/playback-controls.js`): a
  two-row card in the bottom-left corner beside the board (at 1280 × 720 only ~40 px
  remain under the board, so a centred bar would cover cells). Play/pause is the coral
  primary with a visible label, Stop is quiet, "Replay 01:23 / 04:56" in Unbounded, the
  position fills with the spectrum, and speed is a radio row of tiles (0.5× 1× 2× 4×,
  arrow keys move it) that follows the player — a new replay starts at 1×.

Kept for JavaScript and tests: `#odyssey-results-modal`, `#odyssey-failure-modal`,
`#goal-complete-overlay`, `#odyssey-level-select` and its `#odyssey-*` value ids,
`data-odyssey-wheel-lock`, `.steam-leaderboard-panel`, the "Back to Map" label.

`odyssey-aaa.css` went from 1,317 to about 400 lines: the preview, results and
level-card rules left with the markup they styled. What remains is the navigator's
show/hide base and the HUD layout.

---

### 5.5 In-game controls: the play rail (`src/ui/keystone/play-rail.js`)

**Before:** separate floating tiles stacked up the right edge (the Serenity Hub lotus, the
settings gear, Odyssey's navigator) plus a 190 px "Sukha sessions" pill beside them in
every mode. A first rail gathered them into one row in the bottom-right corner — the right
idea in the wrong place: online versus shortened its chat column to make room, the row sat
on player 4's board in 4-player local versus, the lotus and gear were the old filled
drawings with an idle blurred glow, and nothing named them.

**After:** one tray at the top-right, identical in every mode — the same place (16 px
from the top and right edges), size, icons, names and keys. The bottom of the screen
belongs to the game: boards, chat, stats, touch controls and toasts.

| Control | Shown | Name and keys |
|---|---|---|
| Chapters | Odyssey's board view | "Chapters" (opens the chapter and orb list, which also holds Main menu) |
| Serenity Hub | every mode | "Serenity Hub"; H in every mode (the Hub key, rebindable), Y on a pad in Serenity |
| Settings | every mode, outermost | "Settings"; Esc / ☰ (no Esc in Serenity, where Escape goes back to the menu). While a game runs it opens the pause sheet; in Odyssey between orbs (the map, an arrival, an orb's results) it opens the journey strip: Back to the map, Chapters (on the map), Serenity Hub and Main menu |

- **The tray:** a small night tile in the corner holding the main-menu dock's line icons. It rests at 72 % opacity and wakes under
  the pointer or focus; names and keys appear beneath it on hover or focus. No idle motion
  (the lotus glow is gone); a mint ring breathes in the Hub tile only while a breathing
  session runs. In Serenity the tray leaves with the cursor (`cursor-hidden`).
- **Named on the first runs:** the first three runs of each mode unroll the names inside
  the tray for 3.6 s once the tray is actually in view (after the loading veil and the
  countdown), then fold them back (`serenity.playRail.peeks`). Not on touch screens, not
  in Odyssey's board view.
- **The layouts make room, the tray never moves.** Online versus gives its grid a toolbar
  row (`auto 1fr`, the opponents column a subgrid): the spectator toolbar on the left and,
  on the right, `.sb-play-room`, an empty slot the tray floats in, so the scoreboard starts
  below it and the chat runs to the bottom corner; below 901 px the stacked spectator row
  ends before the tray. Local versus puts its match bar in the tray's row and starts the
  boards below it (§5.6). Odyssey's board header lines up with the tray and ends its chips
  before it; there the tray sits above the board overlay (whose header takes the
  pointer) and the level list it opens (z-index 1003). The metrics are tokens on `:root`
  (`--sb-play-tile`, `--sb-play-inset`, `--sb-play-tray`) so every reservation follows
  the tray.
- **Differences kept on purpose:** Chapters shows on the Odyssey map alone (it does nothing
  elsewhere); touch screens get 44 px tiles and no keyboard keys; phones a 6 px corner,
  with the single-player board starting beneath the tray; Serenity fades the tray while
  the cursor rests.
- **Every input reaches both:** pointer and touch through the tiles; keyboard Esc and H;
  a controller through Start, then the pause sheet's **Serenity Hub** (it closes the sheet
  as Resume does and opens the Hub as its tile does, in one task, so no frame of play runs
  between; the Hub pauses again). Serenity keeps Y and Start. H leaves text fields alone,
  steps aside when a player has the key bound, and closes an open Hub.
- **Fixed with it:** Serenity's pad shortcuts were live in every mode (the always-loaded
  Hub registers them at startup); they now apply in Serenity Mode and in the open Hub
  only (`GamepadController.serenityShortcutsLive`). The Hub now pauses an Odyssey level
  as Settings does. The D-pad no longer sticks on the pause sheet
  (`FOCUSABLE_SELECTOR`, `src/ui/spatial-navigation.js`).
- The rail **adopts** the existing controls (`#odyssey-navigator-btn`,
  `#serenity-hub-icon`, `#settings-btn-global`): ids, handlers and the code that shows,
  hides or activates them are unchanged. It is hidden on the main menu (the dock replaces
  it) and while the breathing guide or a Sukha flow is open.

### 5.6 Local versus (`keystone-versus.css`)

Couch play for two to four people, so every board answers "whose is this, how do they
play, and how are they doing" at a glance, and every number lives in one place.

- **The top row:** the match bar, centred in the tray's row (the tray keeps the right):
  the mode (Free-for-all, Teams, Hot potato, Infinity) in small capitals, the goal
  ("First to 7 frags", "First team to 7 rounds", "Highest score in 3 min", "Last one
  standing"), the round, the clock in a timed match (coral under 30 s, "Last round" at
  zero) and, in team play, each team's total by the team rule. Below 861 px it keeps the
  goal and the clock.
- **A station per player** (`.player-card[data-player]`, which themes read for their
  composition, keeps its name and box): a name plate, the next queue in a row over the
  well's open top, the well (the board between its walls) with the incoming-garbage
  meter just outside its left wall, and one line of stats under the board.
- **The name plate:** the seat (P1–P4) in its colour, the name, how they play ("Arrow
  keys", "WASD", "Controller 3", "Bot · Master", read from the key bindings), a team chip
  in team play, the rank once someone leads (gold, cream, coral; ties share a place;
  teams are ranked in the bar instead) and the number that decides the match with its
  unit (Frags, Points, Lines, To roof), a bar along its foot filling toward the goal (by
  the team's total in team play). An eliminated player's plate dims until the round ends.
- **The next queue:** above the board, "Next", then the next piece in a tile lit with the
  seat's hue and the two after it smaller and quieter, standing in line on the well's
  mouth. The tiles are wide, as pieces are, and each preview fits and centres the piece
  itself (not its rotation matrix), so it draws at about half a block.
- **The well:** the board has no lid. Its walls rise from the floor in the seat's hue and
  fade out toward the top, the glass is plain (no lines on the board), and the pieces
  meet both walls. The garbage meter stands just outside the left wall: a quiet track
  that fades in from the open top like the walls and fills from the floor with incoming
  garbage (20 lines fill it; from 8 it glows); an attack lands in it with a flash and a
  "+n" on the board beside it. When the stack is within five rows of the top the walls
  turn coral and breathe, and they calm only once it is three rows lower (no flicker at
  the line). A knocked-out well goes quiet. The whole well, meter included, shakes and
  dips with the board's juice.
- **The boards' look (`src/rendering/board-look.js`, every board since 2026-11-08):**
  pieces and the stack keep the game's solid, fused shapes. Garbage is the world's own
  material (its palette's GARBAGE colour), lifted until it reads on the dark field, faintly
  tinted by the attacker and laid in rows a shade apart, so it never passes for a stack of
  pieces and its holes stay plain to see. Where the piece will land,
  its whole shape lies as a smooth shadow in its own colour, faint at the top
  and deepening toward where it rests, with no outline (2026-11-08: the glow alone did not
  show the shape well enough to play by).
  (`BaseBoardScene.setWellStyle` still marks the boards in a well; the look no longer
  depends on it.)
- **The match told as it happens:** a streak flies from the attacker's board to each
  target's meter with the lines it carries; a frag pops "+1" on the plate; the
  knock-out card names who did it ("By Ada" in their colour) or says "Topped out"; and as
  the next round starts a banner gives the result ("Round 2 · Ada takes it", "A draw",
  "Topped out, no frag"). Reduced motion keeps the facts and drops the flight.
- **The stats line** shows what the plate does not: level, lines, score or frags. Deaths
  and incoming garbage left the live HUD (the results keep deaths; the meter shows
  garbage).
- **Sizing (`local-versus-layout.js`):** the largest block that fits below the top row
  with the queue above every board; stations wrap onto two rows on tall windows. Plates
  and type scale with the block (×0.85–1.6), the smallest type never below 8 px. The
  sizes reach the stylesheet as variables on `#multiplayer-container` (`--lv-block`,
  `--board-width`, `--lv-next-w`, …, `data-rows`), never on `:root`, so other modes'
  boards never inherit them. Board sizes (px): with the queue above every board, two and
  three players give up about a tenth of the height the queue beside the board allowed
  (1920 × 1080: 440 × 880 before), and four players gain or keep theirs, the tiles being
  wider than tall:

  | Window | 2 players | 3 players | 4 players |
  |---|---|---|---|
  | 1024 × 768 | 270 × 540 | 270 × 540 | 210 × 420 (overflowed before the redesign) |
  | 1280 × 720 | 250 × 500 | 250 × 500 | 250 × 500 (was 240 × 480) |
  | 1366 × 768 | 270 × 540 | 270 × 540 | 270 × 540 (was 260 × 520) |
  | 1920 × 1080 | 410 × 820 | 410 × 820 | 410 × 820 (was 390 × 780) |
  | 2560 × 1440 | 560 × 1120 | 560 × 1120 | 560 × 1120 (was 530 × 1060) |

- **Knock-out:** the board fades and dims as before, and a card rises: "Out", a stroke of
  the seat's colour, who did it, "Back next round".
- **Controls card:** for the first six seconds of a match each human board shows its
  keys as keycaps on the board's foot (Move ← →, Turn ↑ Z, Drop ↓ Space; a controller's
  D-pad, A Y, ↓ B). The setup sheet says the same under each seat ("Arrow keys ·
  Controller 1", "Controller 3", a bot "Plays on its own"); both read
  `src/ui/local-seat-controls.js`.
- **Hot potato:** the holder's plate glows coral and a chip on its top edge, over the
  deciding number's corner, counts down.
- **Rules made consistent:** timed matches are won on score (what the setup sheet
  promises), for teams on the team's score; the results say the same goal as the bar.
- Hooks kept: `#p{n}-phaser-container`, `#p{n}-next-0…2`, `#p{n}-garbage-bar`,
  `.player-card[data-player]`, `.hot-potato-holder` / `data-potato-time`,
  `.infinity-lms` (the minimap sits beside the board). Gone with the old HUD:
  `#global-standings-hud` and its CSS in four stylesheets, the per-board six-stat bars
  (`#p{n}-frags` …), the avatar header, the inline colours `_applyPlayerColors` wrote (it
  now sets the seat's hue variables only), the queue beside the board (`data-queue`), and
  the mode's own garbage-meter writes (the HUD fills the meter from `incoming`).
- **Online:** the "NET" network badge (`src/ui/network-qos.js`) and its styles are gone.

### 5.7 Single player and Infinity (`keystone-solo.css`)

Both modes stand their board in the same open-top well as local versus, as large as the
window allows, with every number in one place beside it.

- **The stage** (`.single-player-stage[data-board='well']`, set by `SinglePlayerMode`
  and `InfinityMode` while they run and removed when they stop): the whole window under
  the tray's row, laid out in a row at every width (`main.css` stacked a narrow stage
  into a centred column with a 900 × 720 minimum, so phones scrolled). The board is
  2 : 1, 140–640 px wide, as tall as the window allows under the queue:

  | Window | Before | Now |
  |---|---|---|
  | 1280 × 720 | 232 × 460 | 285 × 569 |
  | 1600 × 900 | 296 × 590 (Infinity 306 × 610) | 369 × 738 |
  | 1920 × 1080 | 296 × 590 | 456 × 912 |
  | 2560 × 1440 | — | 636 × 1272 |
  | 390 × 844 (phone) | 296 × 592, the stats pushed off the screen | 310 × 621, the strip under it |

- **The theme's share (2026-10-25).** Olov: "we can make the game canvases a little
  smaller, to make a little more room for the theme behind." Every mode's board now stands
  at 85 % of the height it could fill (`--sb-board-fill` on `:root`, keystone-overlays.css),
  never shorter than 520 px unless the room itself is (`--sb-board-floor`), and the queue
  and the well stand in the middle of the window instead of hanging from the tray's row.
  Portrait screens keep the whole height. The solo well (single player, Infinity,
  Stillfall, Odyssey) applies it in `keystone-solo.css` (`--sp-board-h`; `--sp-top` now
  follows the board, so the room is measured from `--sp-head`, the tray's row);
  `local-versus-layout.js` reads the same tokens for both versus stages (`BOARD_FILL`,
  `boardShare`), and online versus centres your station and keeps the field no taller than
  it. The same pass removed the old card's `backdrop-filter: blur(4px)`
  (`multiplayer-ui.css .player-card`), which frosted the theme round the queue and left an
  empty frosted band over Stillfall's well. Tests: `board-fill-layout.test.js`, the two
  versus layout tests.

  | Window | Solo board before | Solo board now | 2-player versus block |
  |---|---|---|---|
  | 1280 × 720 | 285 × 569 | 260 × 520 (the floor) | 25 → 25 |
  | 1600 × 900 | 369 × 738 | ≈ 314 × 627 | 33 → 29 |
  | 1709 × 1068 (2560 × 1600 at 150 %) | 450 × 900 | 383 × 765 | 40 → 35 |
  | 1920 × 1080 | 456 × 912 | ≈ 388 × 775 | 41 → 35 |
  | 2560 × 1440 | 636 × 1272 | ≈ 541 × 1081 | 56 → 49 |
  | 390 × 844 (phone) | 310 × 621 | 310 × 621 | — |

- **The queue:** on the well's mouth, as in local versus: "Next", the next piece in a
  tile lit in the mode's hue, the two after it smaller and quieter, each preview fitted
  and centred on the piece itself.
- **The well:** walls in the mode's hue (lavender in single player, aqua in Infinity)
  rise from the floor and fade out toward the top; the glass is plain; the pieces meet
  both walls; the ghost and garbage have the well look (§5.6). When the stack stands 15
  rows high (five from the top) a coral haze falls from the open top and the walls turn
  coral and breathe; they calm only once the stack is three rows lower, so it never
  flickers at the line (`updateWellDanger` in `draw.js`, measured only when the board
  changes; the stage's `data-danger` is the state, and leaving single player clears it
  with the well, so Infinity never starts coral). In Infinity, while the camera is above
  the ground (the tower map marks `data-off-floor`), the well has no floor and its walls
  fade out at both ends.
- **The ledger (single player):** one panel beside the well, from its top, the mode's
  hue along its left edge, like a seat's plate: the score large and grouped (12,480),
  the level with a bar toward the next one and "15 lines to go", the lines, and the
  pace (speed, BPM, PPM) in a row of small numbers. It replaces seven boxed tiles with
  icons. Hooks kept: `#score`, `#level`, `#next-level`, `#lines`, `#speed`, `#bpm`,
  `#ppm` and `.single-player-stats-bar` (themes measure it); new: `#level-progress`
  (its `--sp-level` share, written by `draw.js`).
- **Infinity's HUD (`InfinityHUD.js`):** a panel as tall as the well on its left.
  Height: the rows built, a bar toward the next milestone with the rows left ("149 rows
  to 250"), the milestones (a tenth, a quarter, half, three quarters and all of the
  ceiling) passed in gold with the next one lit, and the rows left to the ceiling. This
  climb: score, blocks, lines. Best of this climb: the biggest cascade, the most lines
  from one piece, the longest chain, the cascades set off. A chaining cascade (×2 and
  up) is counted over the board. The height is measured only when the board changes
  and every number is written only when it changes (the panel was 829 lines with an
  injected stylesheet; it is 235).
- **The tower map (`InfinityMinimap.js`, also beside each Last Standing board):** a
  miniature of the build itself, every cell in its own colour (garbage in slate) and
  square — never squeezed or stretched to fill the box — from the floor to a little
  above the summit (about a third of the build again, at least 12 rows). A young tower
  is as wide as the map, in whole-pixel cells, with sky above it; as it grows the map
  zooms out in steps and the tower narrows, centred, keeping its true shape. The rows
  on screen are framed and the rest recedes; the summit has a gold line; a slim rail on
  the left fills toward the ceiling with the milestones on it. Dragging it still pauses
  the climb to look around the tower, and play resumes on release. It redraws only
  when the board, the camera or its size changes, and keeps the build as a
  one-pixel-per-cell image redrawn only with the board (the old map was 1,119 lines;
  it is about 450). Its backing store follows its laid-out size (sharp at any pixel
  ratio), so the box always has a definite size: Infinity and Last Standing size it,
  and Odyssey's tall boards take the default 96 × 420.
- **Infinity's layout:** the HUD, the well and the tower in a row, their feet on the
  well's floor. 1280 × 720: HUD 218 px, tower 77 px; 1600 × 900 and up: 264 and 92 px.
- **Portrait:** the ledger becomes one strip under the board (score, level with its
  bar, lines); Infinity's HUD becomes the same strip (height with its bar, score) and
  the tower a slim rail beside the board (`display: grid !important`, since the mode
  sets the container's display inline).

### 5.8 Board effects (`src/rendering/phaser/shared-effects.js`, `fx/`)

Every board event — single player, Infinity, local versus and online — speaks one
language: **light, weight, grace**. The boards run on Phaser 4.2.1 (npm's latest when
this was written); the knock-out and top-out drains use its camera colour filter.

**Rules**

1. Light, never paint: additive light from soft textures, in the piece's colour or the
   event's tone; no opaque fill and no flat full-board flash.
2. No vertical lines: speed is a short tapered smear and sparks, never a beam down the
   well; the walls glow as a wide haze, not a line.
3. Grounded: an effect starts where the event happened (the contact edge, the cleared
   rows, the roof, the floor).
4. One vocabulary that escalates: the same marks get brighter, wider and longer with
   the lines cleared, the combo, back-to-back and a cascade's depth.
5. Keystone type: callouts in Unbounded with a Manrope kicker, cream with a glow in the
   tone and a light underline; no skewed bands, no Orbitron.
6. Tones: cream (impact), gold (achievement), aqua (a chain), lavender (a spin, a level),
   coral (danger, loss).
7. Cheap: soft textures drawn once per game on a canvas, tinted sprites tweened (no
   Graphics redrawn every frame for the lit path), particle and object caps per board.
8. Reduced motion: no shake, no flying particles, no fireworks; fades and light stay.

**The kit (`fx/fx-kit.js`).** Nine textures (glow, ember, band, slab, flare, smear,
ring, rise, shard), the tones, `addLight()`, and the light blend. Phaser's `ADD` is
`[ONE, DST_ALPHA]`, additive only on an opaque canvas; the board canvas is transparent
(the well shows through), so every light laid over another light dimmed it across its
whole quad — dark bands beside a clear's blade, a dark square behind the perfect-clear
ring, dark boxes around embers. `lightBlend()` registers `[ONE, ONE]` once per renderer
(premultiplied, valid on either canvas) and every light, emitter and fallback uses it.
Phaser 4.2's `addBlendMode` returns the index before the new mode, so the kit reads the
index back from the renderer.

| Event | Before | Now |
|---|---|---|
| Hard drop | A rectangle 1.6× the piece wide down the whole drop, white core, shrinking to a hairline; an ellipse ring at the foot | The piece flashes in its colour; one short smear per run of top cells; where it rests (the floor or the stack, not its own cells) a pool of light and a bright edge that spread further the further it fell; sparks kick out sideways from the ends and fall |
| Lock | Silhouette stamp plus a three-cell ring every lock | The stamp only |
| Single–triple | A stripe in the theme tint, three square shards per cell, an upward fountain of streaks | The rows turn to light the instant they clear: one even slab per run of rows (a quad is one block, not four stripes), held, then bloomed away; a bright blade across it; chunks of the cells burst outward and fall; embers drift up |
| Quad | + a full-board white wash, green dashes over the whole well | + a gold bloom from the rows and a "Four lines / Quad" callout (once per 1.2 s, however a cascade repeats it) |
| Perfect clear | White supernova, three rings, "PERFECT / CLEAR" in Orbitron on a skewed band | "Clean canvas", named by the move that made it, first; a gold bloom, dawn rising from the floor, two to four soft rings, gold motes, all scaled by the move (below) |
| Cascade | Only the popup counted the depth (wave 5 lit like wave 1); a hundred streaks at 5+ that began as a white disc | Each wave reads its depth (physics passes it with the impact): more of the chain's tone (aqua → gold → coral → hot pink), a longer hold, a bigger blade, more embers and weight; from wave 3 the walls haze and the rows bloom in the tone; what a wave drops lands in light; the move is summed up when it settles (below) |
| Combo, T-spin, back-to-back | Orbitron with red/cyan fringes on skewed bands | The depth's number in Unbounded with "COMBO" under it, in the tone; "T-spin / Double" with a lavender ring; "Back to back" in gold |
| Level up | A flat cyan box sweeping up | A band of lavender light sweeps up the well, the walls glow, "Level up / 5" |
| Garbage in | An orange rail and dust; local versus showed nothing on the board | The stack heaves: light rises from the floor with a coral edge, dust is forced up, the walls flare; local versus now calls it too |
| Top-out | A red flash; the board scene was stopped before the results, so the well went blank at once | The roof flares coral, a dark tide wipes down the well on a coral seam while its colour drains (camera filter), the longest hit-stop in the game; the board stays up for the beat (0.76 s, 0.32 s reduced) and the results arrive over it |
| Knock-out (versus) | A white DOM overlay over the card, the board at 0.3 alpha; online, a red card | The same tide and drain, pieces break off the stack and fall out of the well in slate, the board settles dim; the "Out" card (who did it) rises over it, local and online (`ui/keystone/out-card.js`); a new round undoes the filter |
| Round won (versus) | `camera.flash` (a solid gold board), blob fireworks for a second, confetti | Gold light rises from the floor of the winner's well and two fireworks climb as one bright mote each and burst (flash, ring, embers in the winner's colour); the round waits 1.5 s on the outcome |
| Match won (versus) | Nothing on the boards; the results faded in | A 2.4 s beat before the results: the boards hold still, the winner's well lights, a halo breathes behind it, five shells go up, a "Match won / Victory / name" crest rises in their colour (`local-versus-hud.js` `showVictory`), the other wells dim |

**Cascades.** Here cleared rows hold for 160 ms, then the stack falls 20 ms per row.
In Quadra a *move* is everything one piece sets off: its **depth** is the
lines it clears in all, its **complexity** the waves — what this game calls the combo —
and the score rewards lines over waves. When a move settles Quadra scrolls one line
summing it up (its lines, "Double", "Triple", "Quad", and its points); a block's
landing thud grows with how far it fell and the clear's pitch drops with each wave; an
emptied well scrolls "Clean canvas!" and pays bonus lines. Sources:
[harddrop.com/wiki/Quadra](https://harddrop.com/wiki/Quadra) and
the genre wiki/Quadra. The boards follow it

- **Each wave counts**: the depth's number in the chain's tone; the next replaces it.
- **What a wave drops lands**: a piece that fell two rows or more lights where it comes
  to rest — a pool and a bright edge, wider and brighter the further it fell, dust from
  three rows — the longest falls first, at most six a settle; a one-row shift says
  nothing. The board watches its locked pieces from a wave's flash to the move's end
  (`observeSettling`, called by the scene each frame, idle until a line clears), against
  a snapshot taken as the rows leave, so a slow frame cannot shorten a fall.
- **The move's finale**: when the physics lets go of the board, a move of two waves or
  more is summed up low on the board, "Combo ×3 / 7 lines" in the chain's tone; from
  ten waves the big "×n / Cascade" with the lines as its kicker. A lock's own clear says
  nothing more (its light and the Quad callout carried it).
- **Clean canvas** replaces the finale: "Combo ×4 · 9 lines / Clean canvas" ("Perfect
  clear / Clean canvas" for one clear), its hold, type, rings, wall glow, motes, shake
  and hit stop scaled by the move. Rings stay dark until they have opened out, since a
  hit stop froze them at their first frame as a bullseye.

**Opponents' boards online** (`ui/effects/canvas-board-effects.js`) speak the same
language at tile size, on a 2D overlay added with `'lighter'`: never a fill.

| Event | Before | Now |
|---|---|---|
| Clear | A flat white stripe per row and a wash | One slab per run of rows and a blade; a gold bloom for a quad; a few embers |
| Wave | A "3x Combo!" pill in the player's colour | The count in Keystone type with a soft ring in the chain's tone; the light takes the tone |
| Clean canvas | A "Perfect Clear" pill, on the host only | A gold dawn, a bloom, two rings, "Combo ×4 · 4 lines / Clean canvas", on every client: the host's per-wave clear message (`GAME_LINES_CLEAR`) carries `clean` on the wave that empties the board, and the tile lands it as that wave's rows go, once per move |
| Hard drop | A burst and a full-tile pulse | Light pools along the edge it struck; sparks |
| Lock | A full-tile wash in the player's colour | Nothing: the board shows it |
| Garbage | A red tile wash | Coral light rises from the floor; dust |
| Out | A red gradient over the tile | The tile drains to grey under the Out card |
| Status | ⏳ NEXT ROUND, 🔌 DISCONNECTED, ⚔️ frags | "Next round" (aqua) and "Offline" (slate) cards in the Out card's anatomy (`createStatusCard`); "3 frags" |

**Recipes.** Instant beats appear at full strength when created, since a tween can
start a frame late on a slow device. Bright-edged textures keep their last rows clear,
so a wrapping sampler never carries the bright foot to the top. Light that crosses
cells stays a shade under white so the cells' colours read through it.

### 5.9 Online versus (`keystone-online.css`)

**Audit (October 2026).** Every online surface captured on the mock Steam transport
(two and three browser windows on `?localMp=host|join|watch|browse`, and the game's
`testLobby(n)`, `testMultiplayer(n)` and `testPostMatch(n)` helpers) at 1280 × 720,
1366 × 768, 1600 × 900, 1920 × 1080 and 390 × 844: the lobby browser (empty, with an
open match, with a match under way), Create a match, the waiting room (alone, two,
four, eight players, ready and not), the countdown, play with 1, 3 and 7 opponents,
a spectator, a mid-match drop-in, Esc in a match, a peer that drops, a knock-out, a
round ending and a match won by a cascade, and the results for host and peer.

The screens before a match (lobby browser, Create a match, waiting room) and the results
already speak Keystone (§5.2). The match itself never got past type and colour, and its
round and match endings cut the moments the board effects build:

1. **Your board is small and the stage is empty.** Three fixed columns: a 400 px watch
   panel, a 320 px rail, your board centred in what is left — 245 px wide at
   1600 × 900 (a 24.5 px block, about half the window's height), with 280–330 px of
   nothing on each side of it.
2. **Opponents hide.** The watch panel shows four at most; in a five-to-eight player
   match up to three opponents are off screen behind Select. Tiles keep one size
   whatever the count, a lone third tile leaves a hole, and in a duel the opponent is a
   side tile (with "Watching 1/4") rather than your peer.
3. **The watch header is noise:** Auto Watch, an AUTO badge, "Watching n/4" and Select,
   in mixed case; "Auto Watch" wraps at 1280 × 720.
4. **Your board is a closed neon box**, not the open-top well of every other mode: a
   coloured border round the whole card plus one round the board (inline styles from
   `OnlineMultiplayerMode`), a garbage meter standing apart with a gap (fixed in local
   versus), and five icon-only stats in five colours under it (the trophy reads as
   wins).
5. **Opponent tiles** repeat it small: full neon rectangles, a gap-separated meter, the
   name and "0 frags" under the board.
6. **The rail** keeps a large battle log and an always-open chat (old "SEND" button)
   empty for most of a match.
7. **Rounds end without an ending.** The host restarts the round the moment one player
   is left: the knocked-out board never drains, no Out card, no round won — in a duel,
   every knock-out — then the old "ROUND START / ROUND 2" stinger (sci-fi type in a box).
8. **Matches end mid-move.** The results cover the boards about a second after the
   deciding move, cutting its effects; local versus holds a 2.4 s victory beat first.
9. **The results table overflows:** twelve columns, the last one cut at 1600 × 900,
   several of them zero for most matches.
10. **The lobby browser** puts Join by ID above the list of matches it is for.
11. **Phones** (390 × 844): the watch header overlaps your board, the opponents and the
    rail are off screen. The sheets before and after a match stack correctly.
12. **Bugs:** a mid-match drop-in throws `Cannot read properties of null (reading
    'setPlayers')` (a player list can arrive before the watch manager exists); the
    drop-in banner and the board frame are inline styles.

**The stage** (`src/ui/online-versus-layout.js`, `src/ui/online-versus-hud.js`,
`keystone-online.css`). One solver sizes everything from the window and the roster, as
local versus does, and hands the sizes to the stylesheet as variables:

- **Your station is the hero, in the middle of the window** (findings 1, 4). Two equal
  columns stand beside it, so it stays centred whatever is in them. It has local
  versus' anatomy: a plate (your name, "You", and the number that decides the match
  with its unit — frags, points or lines), the next queue over the well's open top, the
  open-top well (walls in your colour fading toward the top), the garbage meter just
  outside the left wall, and one line of stats under the board (the two numbers the
  plate leaves, and the garbage waiting). At 1600 × 900 your board is 330 px wide (a
  33 px block; 245 px before).
- **Every opponent stays on screen** (findings 2, 3, 5): the field in the left column,
  up to seven, each a smaller station of the same make (plate, next piece — the whole
  queue on large stations — open-top well, meter outside the left wall). The grid that
  gives the largest boards wins; opponents keep 34–64 % of your block by roster size,
  and a duel's opponent stands at your size. Small stations show the frag count as the
  number alone, so the name keeps its room. The watch header (Auto Watch, AUTO,
  Watching n/4, Select) is gone: there is nothing left to pick.
- **A match bar** at the top centre: the mode, the goal, the round, and how many are
  still in.
- **The rail** (finding 6) keeps the column on the right: scoreboard (a frag lights its
  row), battle log, chat with the lobby's field and send.
- **A spectator** gets the spotlight in your station's place: a plate naming who they
  watch, then that board in an open-top well in the player's colour.
- **Narrow and tall windows** (finding 11) stack: the field in a row over your station,
  no rail. Nothing passes the window from 390 × 844 to 3840 × 2160 with 0–7 opponents
  (`tests/unit/online-versus-layout.test.js`).

**The endings** (findings 7, 8; `ffa-round-policy.js`, `online-versus-hud.js`):

- **A round-over beat.** The host holds the round's end for 2.4 s
  (`ROUND_OVER_BEAT_MS`) before `restartMatch()`, heartbeat kept, fenced by the round's
  generation, the phase and disposal; every client hears the round end (the host
  locally, peers from the match-end message).
- **The knock-out shows from the death message itself** — the round's last one
  included — and stays Out against a late snapshot until the round resets; the Out
  card keeps who did it when the field is rebuilt.
- **A round banner** over your station in the taker's colour: "Round 2 · You take it ·
  Next round in a moment", "Round 2 · *name* · takes the round" (a long name whole, set
  smaller), or "A draw"; your board celebrates when it was you. As the next round
  starts, its number and the goal for a moment. The old "ROUND START" stinger is gone,
  with its rules in `multiplayer-ui.css`.
- **The round's last word.** The game loops stop as a round ends, so the rail, the bar
  and your plate take the round's final standings from the host's final stats (the
  last knock-out read "Alive" and "2 of 2 in" before).
- **The match won** holds 2.4 s (0.9 s with reduced motion) before the results, as
  local versus does: a crest over the winner's well — "Match won", "Victory", the name
  in their colour — your board's victory light or the opponent tile's (light rising in
  their colour and gold, shells of motes; its move's callouts give way to the crest,
  the late waves' light stays), every other board stepped back. A tile too
  small to hold the crest (a phone, a full field) gets it over the stage. The stage
  steps out over the beat's last 320 ms and the results fade in, so no empty window
  shows between them.

**Before and after the match** (findings 9, 10):

- **Results.** The table keeps seven numbers — frags, deaths, score, lines, pieces per
  second, attacks per minute, lines sent (blocks per minute, points per minute and the
  attack count said those again) — and marks the column that decided the match in
  gold; a phone keeps place, player, frags, score and lines. The standings rank by
  what decided the match, the winner first: frags always came first, so a lines race's
  winner card and first place could disagree. The winner's line leads with the
  deciding number ("40 lines · 9,800 points"), a draw has none, and the goal reads
  right when the host sends it as text.
- **Lobby browser.** The open matches come first, under their heading with Refresh;
  Join by lobby ID moves to a band under the list, for the match the list can't show.
- **Waiting room.** A spectator no longer gets a Ready that does nothing: the room says
  they are watching and that the host starts the match.
- **One sentence for a goal** on every online surface (lobby list, waiting room, match
  bar, scoreboard heads, results): "First to 10,000 points", "First to 1 frag",
  "3-minute match".

**Fixed along the way** (finding 12): the drop-in no longer throws (the field is
guarded until the match UI exists); the drop-in card and the board frames are
stylesheet work (a status card; `--player-primary` on each station). Steam reports
lobby member counts as BigInt, which the lobby browser could not add to a number: the
counts are numbers from the bridge on (`electron/steam-integration.js`,
`steam-networking.js`, `lobby-browser.js`).

## 6. Verification

- Every surface captured with Playwright (Chromium, WebGPU) at 1600 × 900 and 390 × 844,
  most also at 1280 × 720, before and after; controller paths driven with a simulated
  standard pad (game over B / A, multiplayer back, sheet focus).
- The play rail: every mode's layout measured for free zones (single, Infinity, Serenity,
  local versus for 2–4, online for 2 and 4) at 1024 × 768, 1280 × 720, 1366 × 768,
  1600 × 900, 1920 × 1080, 820 × 1180 and 390 × 844, then the result captured in each;
  Odyssey's board header rendered on its own (its world needs a GPU). The pad drove
  Y in play (no Hub), Start → D-pad → Serenity Hub → A (Hub open, game paused) → B
  (resumed); the keyboard drove H, Esc and the pause sheet's Serenity Hub.
- Gates on the final tree: `npm test` (579 files), `npm run typecheck`,
  `node scripts/ts-ratchet-check.mjs`, `npm run lint:ci` (baseline lowered 1,033 → 831),
  `node scripts/architecture-fitness-check.mjs` (ceilings lowered),
  `npm run audit:theme-lifecycle`, `npm run check:boundaries`,
  `npm run perf:budgets:gate`, `npm run check:release-gates`, `npm run build` (boot
  closure), `npm run check:ip-strings`, `npm run check:pages-artifact`.
- Local versus (§5.6): 2–4 players captured and measured at 1024 × 768, 1280 × 720,
  1366 × 768, 1600 × 900, 1920 × 1080, 2560 × 1440, 3840 × 2160 and 390 × 844 (no station
  past the window at any size), and a knock-out, team play, Hot potato, a timed match to
  its last round and results, a score race and Infinity captured from real matches set
  up through the sheet; unit tests for the layout and the HUD
  (`tests/unit/local-versus-*.test.js`). The well, the queue above the board and the
  boards' look captured again from all-bot and human-seat matches at 1024 × 768,
  1280 × 720, 1366 × 768, 1600 × 900, 1920 × 1080 and 1080 × 1920 (2–4 players, Infinity,
  Hot potato), with the danger walls checked against the stacks' heights; preview fit in
  `tests/unit/next-preview-presentation.test.js`.
- Single player and Infinity (§5.7): captured from real play (random moves with hard
  drops) before and after at 1280 × 720, 1600 × 900, 1920 × 1080 and 390 × 844, after
  also at 820 × 1180; the boxes measured at those sizes and at 1366 × 768 and
  2560 × 1440 (no overlaps, nothing past the window); the danger walls
  checked against the stack's height; the tower map captured with young and 127-row
  towers, on a phone and beside Last Standing boards, its cells checked square in
  enlarged crops. Unit tests: `tests/unit/infinity-minimap-presentation.test.js`
  (square cells, zoom, row picking, off-floor), `tests/unit/infinity-hud.test.js`, and
  the ledger's grouping, level bar and danger in
  `tests/unit/hud-stat-pulse-batching.test.js`.
- Board effects (§5.8): every event recorded frame by frame at 1600 × 900 with the CDP
  screencast, before and after, and replayed in slow motion (the page's clocks — rAF,
  `performance.now`, `Date.now` and timers — dilated 2–4× before boot, since Phaser and
  its tween manager keep their own references): a hard drop from the top, single,
  quad and perfect clears, a five-wave cascade (a board found by searching with the
  game's own `resolveCascade`), back-to-back clears, a level up, a top-out, Infinity's
  quad and perfect clear, and local versus with 2 and 3 players (incoming garbage, a
  knock-out, a round won, the match won); the T-spin, back-to-back and chain callouts
  shot on their own. Pixel profiles confirmed the dark bands and square came from the
  blend. The online knock-out's card and the shared knock-out are unit tested; the
  two-client run below found the round-ending knock-out never showed, which the round-over beat now fixes (§5.9). Unit tests: `tests/unit/fx-kit.test.js`,
  `fx-moments.test.js`, `shared-effects-cascade-depth.test.js`, `out-card.test.js`, the
  victory crest in `local-versus-hud.test.js`, the victory beat in
  `local-multiplayer-loop-ownership.test.js`, and the updated shared-effects suites.
- Cascades and online (§5.8): the landings measured from real five-wave and clean-canvas
  cascades (each fall logged against the snapshot) and recorded slowed ×8 for the
  callouts. Online with two clients on the mock transport (`?localMp=host` /
  `?localMp=join`): the host's clean-canvas cascade recorded on its own board and on the
  joiner's tile of it; every tile effect fired on the host's tile of the joiner; the
  host topped out with both windows recording. Unit tests:
  `shared-effects-cascade-finale.test.js` (landings, budget, finale, clean canvas,
  popups, reset), `canvas-board-effects.test.js`, `ffa-opponent-clean-canvas.test.js`,
  the ring in `shared-effects-cascade-depth.test.js`, the status cards in
  `out-card.test.js`, the routing in `opponent-watch-animation.test.js`.
- Online versus (§5.9): captured on the mock transport before and after at 1280 × 720,
  1600 × 900 and 390 × 844, the stage also at 1920 × 1080, with 1, 3 and 7 opponents,
  a spectator, a drop-in on both windows, Esc, a dropped peer, and the endings from
  real two-window matches: the host topping out (the round banner on both windows, the
  scoreboard and bar showing the knock-out, "Round 2" as it starts) and the host winning
  a lines race with a cascade (the crest on both windows, the other boards stepped
  back, then the results). Instrumented, the two windows held the match won
  2,401–2,458 ms before the results; with 8 players the banner (a long name) and the
  crest were captured at 1600 × 900, 1280 × 720 and 390 × 844. The lobby browser with a
  live host's match at 1600 × 900 and 390 × 844; the results for 4 and 8 players at
  1600 × 900, 1280 × 720 and 390 × 844 (the table inside its panel at each). No page
  errors. Unit
  tests: `online-versus-layout.test.js`, `online-versus-hud.test.js`,
  `online-match-endings.test.js`, `ffa-round-over-beat.test.js`,
  `frag-tracker-host-authority.test.js`, the tile's victory in
  `canvas-board-effects.test.js`, the stations' colour in
  `opponent-watch-hud-performance.test.js`, the standings, table and winner's line in
  `online-results.test.js`, the spectator's waiting room in
  `lobby-waiting-room-spectator.test.js`. Gates: 599 test files (7,820 tests), lint
  at its baseline, typecheck, the TypeScript ratchet (two new checked files), fitness
  ceilings lowered (`ffa-p2p-game-state` 4,534 → 4,513 lines, `OnlineMultiplayerMode`
  3,101 → 2,901, core DOM globals 457 → 438, core rAF drivers 25 → 23), boundaries,
  theme lifecycle, perf budgets, release gates, build and boot closure, IP strings,
  pages artifact. `check:palette` fails on a palette this work does not touch.
- Main menu on wide screens (§3): the real menu markup, stylesheets and `main-menu.js`
  rendered in Chromium 141 over a stand-in for the intro sky, measured and captured at
  1024 × 768 through 5120 × 1440. With animations frozen, every size up to 1920 px wide
  (and 820 × 1180, 390 × 844) is pixel-identical to before; on a flat backdrop the frame
  at 2560, 3440 and 5120 × 1080 matches 1920 × 1080 within 3 levels (gradient
  dithering). The light is drawn with plain `calc()`: Chromium rejects `min()` in a
  radial gradient's size, which drops the whole `background`.
- No `backdrop-filter` remains on any Keystone surface.

## 7. Open follow-ups

- **Online versus.** A player who leaves mid-match is not noticed: no departure reaches
  the match (the transport's leave is not wired into the roster), so their station keeps
  its last board and the Offline card (`_showDisconnectOverlay`) never shows. The host
  stops syncing as a match ends, so a peer sees the winner's board as of the snapshot
  before the deciding move (the crest covers its top); one last snapshot before the
  match-end message would show the move. A host migration is silent: the new host
  emits `HOST_MIGRATED` (`host-migration.js`), peers emit nothing, and nothing listens; a
  battle-log line ("*name* hosts now") wants the peers' side in `ffa-p2p-game-state.js`
  (at its line ceiling) and a three-window migration run. Everything online was
  verified on the mock transport only; the endings' timing and the lobby counts want a
  run on two machines with Steam.
- **Board effects.** Odyssey still plays the top-out on a board its own flow tears down;
  give it the beat online versus now has (§5.9). A consecutive-clear
  combo (one clear per piece) is shown only by the light's tone, by design (local
  versus's read); a popup for it is a product call. Quadra's sound cues (a landing thud
  by fall height, a lower pitch per wave) wait on the audio pass.

- ~~**One sheet primitive.**~~ Done 2026-11-30 (§10, pass 3): every sheet's head (eyebrow,
  title, one Close) is `.sb-sheet__head` and every sheet's tab bar is `.sb-tabs`, both in
  `keystone.css`. The panel fill, the scrolling body and the foot still live in each family's
  layer (`keystone-modals.css`, `keystone-multiplayer.css`, `keystone-overlays.css`,
  `keystone-hub.css`); they differ by surface more than the head did, and promoting them is a
  smaller follow-up.
- **More primitives** suggested by the surface work: segmented control, stepper,
  `.sb-empty`, `.sb-chip--gold/--accent`, and a player-colour helper
  (`color-mix(in oklab, var(--player-color) 58%, #fff6e9)`). `.sb-sr-only` and `.sb-tabs`
  landed 2026-11-30 (§10, pass 3).
- `main.js` writes inline colours on the controller status lines (Settings overrides
  them with `!important`); move them to classes when `main.js` has room.
- `SerenityMode._onKeyPress` should ignore keys typed into text fields centrally (the
  Hub's search guards itself today).
- Odyssey's tall-board map listens for `minimap-jump` but reads `event.detail.row`; the
  map has always sent `targetRow`, so a click there hands the camera `undefined`.
  Reading `targetRow` (and pausing as Infinity does while exploring) wants a GPU run of
  a tall Odyssey level to verify.

---

## 8. Audit pass (2026-10-21)

Every DOM surface was captured in the real game on the GPU (Electron, WebGPU, a private dev
server; the launch, the main menu with each mode's stage, every Settings tab and controls
subtab, Records, Replays, the Hub's four tabs, Sukha's prepare and countdown, single player
with the play rail, pause, game over, Infinity, Stillfall and its atlas, Local Versus setup,
match and results, the online browser, create, waiting room, match and results, Odyssey's
arrival and navigator, Serenity and its controls overlay, toasts, the loading cover and the
countdown), in pointer and gamepad hint modes, at 1600 x 900, 1280 x 720, 1024 x 768,
1920 x 1080, 390 x 844 and with the browser's default text at 24 and 32 px. Found and fixed:

| Defect | Fix |
|---|---|
| Every sheet (Settings and pause, Records, Replays, game over) let the screen behind it read through its 95 % panel: the menu stage's wordmark, copy and coral Play as a dark ghost inside Records and Replays, the game's ledger numbers through pause and game over | Solid panel fills: the menu sheets, every multiplayer sheet (`.sb-mp-sheet__panel`), the Odyssey outcome sheets, the Tab scoreboard and the Hub's header band (`tests/unit/keystone-ui-guards.test.js`). The scrims stay as they were; in-game HUD panels keep their slight translucency over the worlds |
| Toasts stacked bottom-centre, over the menu stage's Play button (three of them covered it) | With the stage beside the list they hang from the top centre, over the free band above the stage and its picture, dropping in and lifting out (`keystone-multiplayer.css`); narrow windows keep bottom-centre above the dock |
| A toast's kind was an 8 px square told apart by colour only | A 28 px tile in the tone's hue with its mark (info, check, alert, error; `TONE_ICONS` in `toast.js`, the icons in `mp-sheet.js`) and a hairline of the hue along the leading edge |
| At 1024 x 768 the footer wrapped and left Settings alone on a second row (desktop builds with Quit wrapped up to 1100 px wide) | Under 1280 px the headphones note goes in every build and the dock tightens, under 1100 px the hints keep Play and Settings, under 980 px the dock tightens again: one line from 901 px up, measured with and without Quit |
| With the browser's text at 24 or 32 px the menu broke: the tagline over the first label, "Online Versus" cut to "O.", the dock over the list, the stage past the bottom (open since the navigator pass) | The menu's breakpoints are in em and its list column in rem: larger text widens the list and reaches the stacked layout sooner (a 1600-wide window at 32 px; 1920 x 1080 at 32 px, whose height is 33.75 em); under 648 px tall the stacked layout takes over at any text size (the list ran into the footer from 640 px). Identical at 16 px |
| Stillfall's atlas put its Back to the puzzle under the play rail while the tray named its controls (a mode's first three runs) | The atlas folds a peek when it opens, and no peek starts while it is open (`foldPlayRailPeek`, `RAIL_SHY_SURFACES` in `play-rail.js`) |
| Local Versus results left by any way but their own buttons (the pause sheet's Main menu, a quit to menu) stayed over every screen that followed, the menu, the online lobby and Odyssey included | The overlay leaves when the main menu is shown (`modalShown` with `start`; `tests/unit/local-match-end-overlay.test.js`) |
| The multiplayer sheets (Local versus, Online versus, Create a match) closed with an icon-only ✕, the one sheet family without words | The labelled Close with its Esc and B keycaps that Settings, Records, Replays and the Hub carry |
| Sukha Sessions was the one mode stage titled in plain text | Its own wordmark, SUKHA over SESSIONS, in the logo's alphabet (an H added to `generate-mode-wordmarks.mjs`; a short row scales up no further than LOCAL over VERSUS, so every other wordmark is byte-identical) |
| The breathing guide's ELIXIR accent (255, 150, 120) sat beside coral | Keystone gold (243, 210, 141), as the Hub has it |
| The photosensitivity warning broke the path to its setting after "Reduce" | The path stays on one line from 560 px wide (inline style; still plain white on black, ADR-0021) |

Seen and left as they are, on purpose:

- The Settings tab **URL parameters** is a developer reference that tells players
  `unlockAll=1` works; its removal before release is the owner's call
  ([URL_PARAMETER_REFERENCE.md](URL_PARAMETER_REFERENCE.md), audit item UI-09).
- Dates and numbers follow the player's locale everywhere ("21 okt. 2026", "1 786" on a
  Swedish system); one surface in English formatting would stand out.
- Stillfall's coral in the list and on its stage is its in-game hue (the well and the
  panel's edge).

## 9. Quitting the game (2026-10-26)

Asked for: "we need to add a button for exiting the game somewhere! Now do an audit where
that button should be and look like and implement it!"

**Audit** (desktop build, real game in Electron with its own preload, 1707 x 1067 at 150 %,
the owner's screen):

| Where a player looks | Before | Verdict |
|---|---|---|
| Main menu | Quit existed (since `83273b8e`) as the last of the dock's five dim text buttons, bottom left, with the same weight as Records or Settings: it read as one more place to go | Right place (last in the menu's secondary row, as Quit/Exit is in most PC games' menus), too easy to miss |
| Pause (Esc in a game) | Resume, Serenity Hub, Main menu: no way out of the game. Quitting mid-run meant Main menu, then finding the dock | The missing one. Esc, then Quit is where PC players look first, and in fullscreen there is no window chrome to fall back on |
| Esc on the main menu | Opens Settings | Left as it is (the hints say so; a quit prompt there would take Settings' key) |
| Game over, results, Odyssey's map | Main menu | Left as they are: those screens lead back to the menu, which has Quit |
| Web build | Nothing | Correct: a browser tab cannot close itself |

**Implemented:**

- `src/ui/desktop-quit.js`: one two-press Quit for both surfaces (`canQuitDesktop`,
  `requestDesktopQuit`, `armTwoPressQuit`). The first press arms it ("Press again to quit",
  warning colour), the second quits; it disarms after 4 s, when focus leaves, when the
  sheet closes, and when its wiring is torn down (the settings sheet is wired again on
  re-init, and two sets of listeners on one button would arm and quit on one press). The
  quit itself is the existing `desktop:quit`, so the shell still runs the game's cleanup
  (mode end, Odyssey save, the run's autosave, settings, Steam Cloud) before closing.
- **Pause:** `#settings-quit-btn`, "Quit game" with a power glyph, hidden in the
  markup and shown only where the desktop bridge exists. Since 2026-12-02 it is the last row
  of the pause plate (§12), muted until hovered, focused or armed; armed, the row says "Press
  again to quit" on a rose tint. What follows describes the strip it sat on until then. It closes the strip's row at the
  far end, apart from the ways back into the game, in muted text until hovered, focused or
  armed. The actions take a row of their own under "Paused" (the strip had no room for a
  fourth button beside the state); mid-orb in Odyssey the row wraps and Quit stays at the
  end; under 700 px it becomes a full-width bar under the others.
- **Main menu:** the dock's Quit is set apart from the places by a hairline (in the narrow
  layout's tiles, a wider gap). The footer stays one line at every width from 902 to
  1600 px (58 px tall, measured).
- The power glyph joined the icon module (`power` in `cosmic-icons.js`, `sb-ico-power` in
  the settings sprite) and is drawn at the family's 1.8 stroke; it was a one-off 1.6-stroke
  SVG in `main-menu.js`. No keystone tile: it is an action, not a place.

**Checked** in the real game (Electron 44, the app's preload, WebGPU on): the pause strip
idle and armed, with Odyssey's two orb buttons shown as mid-orb (set by script, not a
played orb), at 1280 x 720 and 660 px wide; the main menu wide and narrow; mouse (two
clicks → one `desktop:quit`), keyboard (focus, Enter, Enter → one `desktop:quit`),
close-and-reopen disarms; with no preload (the web build) neither Quit appears. Not driven
with a real controller (they are plain focusable buttons on the sheet's spatial navigation,
as Main menu is). Tests: `tests/unit/desktop-quit.test.js`, the sprite check in
`keystone-glyphs.test.js`.

## 10. Audit pass (2026-11-30)

The 2026-11-30 UI audit is carried out pass by pass. Each pass was captured in the real game
(headless Chrome, WebGPU, 1707 x 1067, a private dev server) before and after.

### Pass 1: visible slips

| Defect | What changed | Where |
|---|---|---|
| S2 Records' cloud note was a bare paragraph and two white system buttons; "Steam Cloud sync pending" showed in a browser, which has no Steam | One quiet line on a night tile, Retry Steam Cloud and Save local recovery copy as `.sb-btn--quiet`; Import local records too. Said only where the desktop bridge exists: in a browser uploads only queue, nothing is pending and nothing failed. On the desktop a pending or failed sync still always shows its actions | `modals.js` (`recordsCloudNotice`), `keystone-modals.css` (`.hs-cloud`) |
| S1 The Settings tab strip clipped its last tab (seven tabs in dev builds; six at 24 or 32 px text), the active one could sit off-screen | The strip wraps to a second row (third at 32 px with seven tabs); a strip that still scrolls brings the chosen tab into view. The pause sheet is the same sheet; Records' three tabs are unchanged | `keystone-settings.css`, `settings.js` (`revealSettingsTab`) |
| N6 Odyssey drew the cream focus ring round its chapter title (and round the completion eyebrow, the results and finale titles) | Words that take focus only to be read out carry `data-focus-ring="none"` (`focusOnlyToAnnounce` in `keystone-sheet.js`); also the Hub's music detail title | `JourneyFlowOverlay.js`, `ResultsModal.js`, `CampaignFinale.js`, `MusicCollectionView.js` |
| H1 "Next" vanished over bright worlds (Nimbus Veil, Winter, Grainfields) | The caption sits on a small night plate in the tiles' own ink, muted cream; single player, Infinity and Odyssey share it, local versus's queue label matches | `keystone-solo.css`, `keystone-versus.css` (`.next-label`) |
| H2 Local versus's Deaths / Lines / Score under each board were faint caps on the ground | A night plate of the name plate's family in the line's own height (layout unchanged); labels muted, numbers cream. Checked at 2, 3 and 4 players and at 1024 x 768 | `keystone-versus.css` (`.lv-meta`) |
| N3 Game over never showed the pad its way back | The hint reads Esc / B Main menu in both modes (the stale keys-only rule is gone); the Main menu button carries Esc and B keycaps as Play again carries Enter and A | `index.html`, `keystone-modals.css`, `modals.js` (`BACK_KEYS`) |
| N9 Keyboard-only keycaps shown to pad players | The Hub's "During a practice": ← → / D-pad ◀▶ Change world, Esc / X End it (Serenity's pad bindings). The breathing guide's End: Esc / X in a practice, Esc / B in a session; its Continue: Esc / A | `BreathingTab.js`, `breathing-guide.js` |
| R2 A first game said "Previous best 0 · 18 420 higher" | With no earlier game of the mode it says "Your first record" | `modals.js` (game over) |
| S8 Faint text was 4.3–4.4:1 over the sheets | `--sb-text-faint` is cream at 50 % (4.8–5.0:1). The local redefinitions stay for pass 4 | `keystone.css` |
| E3 This doc named the tagline "Stack · Breath · Ascend" | §1.4 matches the game: Stack · Breathe · Ascend | this doc |
| Chromadelic Highway's theme icon was an opaque square, the one icon of 63 that was not a disc | Its own pixels inside the disc 20 icons share (Galaxy's alpha: radius 256 px, a 1 px antialiased edge), colours untouched, re-packed losslessly (334 KB); the passage palettes re-baked (unchanged) | `src/themes/chromadelic-highway/` |

Tests: `keystone-ui-guards.test.js` (a block per fix that a scan can hold), the new
`theme-icon-discs.test.js` (every icon RGBA with transparent corners), and unit tests for the
cloud note, the first record, the game-over keycaps, the guide's keycaps and the chapter
title's ring.

### Pass 2: input paths

How keyboard and controller players move through the menus. The decisions of
[INPUT_HOLD_UP_2026-10.md](INPUT_HOLD_UP_2026-10.md) stand (menu hold-repeat, latches, Escape
closes one level, arrows never change a setting on the way). Walked in the real game with real key
events and a simulated pad, logging the focused element after every press, before and after.

| Defect | What changed | Where |
|---|---|---|
| N1 Three dropdowns: the mouse opened the Keystone list, Enter the unstyled OS list (and Home / End on a focused select changed the value with no list at all), the pad an inline slate list re-skinned with `!important`, a coral bar and no check | One list for every input. Enter, Space, Alt+Down and A open the portaled `.cosmic-select__overlay` on the chosen option; focus stays on the select, which names the highlighted option (`aria-activedescendant`, the list is no longer `aria-hidden`); ↑ ↓ Home End and letters walk it, stopping at the ends; Enter / A pick (one `change`, only when the value changes); Escape / B close it and leave the sheet open. Both dropdown kinds share one API on `_cosmicSelect` (`isOpen`, `open`, `close`, `move`, `pick`), which the pad drives with the menu hold-repeat. The pad's own select overlay and edit mode, and their CSS re-skin, are gone. Every select checked: Settings (overlay), URL parameters' category (overlay), the Odyssey Records board picker (overlay), the local setup's bot skill, handicap and team (combobox); the local setup's rule rows and Create a match are segmented controls | `cosmic-select.js`, `keyboard-menu-navigation.js`, `gamepad-controller.js`, `keystone-settings.css` |
| N2 With nothing focused (every reduced-motion player, anyone who clicked to begin) the first ↓ skipped the highlighted mode, by key and by pad | The first arrow key or D-pad press focuses the mode the menu shows and stays; the next press steps (→ then goes to Play). Mouse use is unchanged | `main-menu/main-menu.js`, `main-menu/menu-walk.js`, `gamepad-controller.js` (`processGameModeSelection`) |
| N7 ↓ stopped at Odyssey; the dock was out of reach by arrows | ↓ from the last mode goes into the dock (Serenity Hub, Records, Replays, Settings, Quit); ← → walk it and stop at its ends; ↑ goes back to the mode the menu shows. → to Play and Tab order unchanged. Checked at 820 px, where the dock is a row of tiles | `menu-walk.js` (one map for keys and pad), `main-menu.js`, `gamepad-controller.js` |
| N4 The Hub ignored Q / E; its LB / RB rode on Serenity's rebindable song buttons while the footer always printed LB / RB | Q / E switch the Hub's tabs from anywhere in it (not while typing in its search); LB / RB are its tabs whatever Serenity binds there, and an action bound to a shoulder waits while the Hub is open. The Hub's keys win over Serenity Mode: E does not also open the effects tray, even rebound. ← → on a tab still walk the strip (now on the D-pad too). Footer and the controls overlay say Q E / LB RB. Settings and Records already used Q / E and fixed LB / RB; the Odyssey navigator, charm guide and Stillfall atlas are vertical rails with their own keys and keep them | `SerenityHub.js`, `hub-tab-keys.js`, `SerenityMode.js`, `gamepad-controller.js` (`processSerenityModeInput`), `serenity-hub/README.md` |
| N5 The Hub opened with focus on its title, which draws no ring | It opens on its open tab (`role=tab`), so the ring shows at once; the dialog keeps its name from the title (`aria-labelledby`) | `SerenityHub.js` (`show`) |
| N8 An empty Records tab focused Close, not its Play | Its Play (`.hs-empty__play`) comes before Close; switching tabs from a Play or replay button puts focus on the new tab's first instead of losing it | `sheet-input.js`, `modals.js` |
| Pass 1 find: a practice the Hub started outside Serenity Mode had no pad way out (its hints were Serenity's X and ◀▶), and on the main menu the D-pad walked the mode list hidden behind the guide | While the breathing guide is up outside Serenity Mode it owns the pad: B ends a practice (a session asks first, as Escape does), ◀ ▶ change a practice's world, A answers a session, Start opens Settings and View the Hub; held buttons wait for their release either side. In Serenity Mode B ends a practice too (`backAction`). The guide's End and the Hub's "During a practice" keycaps say B | `effects/breathing/breathing-guide-pad.js`, `breathing-guide.js`, `BreathingTab.js`, `gamepad-controller.js` |

Tests: `cosmic-select-one-list.test.js` (keys, mouse and pad on one list, both dropdown kinds),
`input-paths-pass2.test.js` (the pad on an open list, the first press and the dock, the Hub's
fixed shoulders and Q / E, the guide on a pad, Records' first focus), a case each in
`serenity-mode-keys.test.js` and `breathing-guide.test.js`, and a pass 2 block in
`keystone-ui-guards.test.js`. Open: the Sukha flow's own screens (preparation, countdown, result)
outside Serenity Mode were not walked on a pad; no real controller was used.

### Pass 3: one sheet head, one tab bar

§7's open follow-up. Every sheet now opens on one head and switches sections on one tab bar,
both promoted to `keystone.css` (§1.5), so a player learns "back" and "tabs" once. Ids, classes
and data attributes that code and tests use stay; the primitive classes sit beside them.

| Defect | What changed | Where |
|---|---|---|
| Three sheet heads (`.sb-sheet__*` scoped to five ids, `.sb-mp-sheet__*`, the Hub's own) and Close drawn five ways: plain text on Settings and Replays, outlined on Records only while focused, ✕ and word on the Hub (✕ alone on phones), "Close" spilling out of a 40 px box in Local versus on phones | One head, `.sb-sheet__head`: eyebrow and title left, Close at the top right. Close is a quiet outlined tile (40 px, radius 12, the word and its Esc / B keycaps, no ✕), measured at 1707 x 1067 at 32 px from the panel's top and 34 px from its right on Settings, Records, Replays and the Hub (33 / 35 on the multiplayer sheets, whose panel draws its hairline inside). Phones keep the word and drop the keys; touch-first devices drop the keys. One side padding, `--sb-sheet-pad`, for every sheet's head, strip, body and foot (the multiplayer sheets were 40 px, the Hub 36 px) | `keystone.css`, `index.html`, `SerenityHub.js`, `local-match-config-modal.js`, `lobby-browser.js`, `match-config-modal.js`; the scoped head rules left `keystone-modals.css`, `keystone-multiplayer.css` and `keystone-hub.css` |
| Close in the head and Back in the foot on Local versus, Online versus and Create a match | Local versus and Online versus: both went to the main menu, so the foot's Back went (the hint reads Esc / B Close). Create a match: both go back one step, to the match list, so Back stays in the foot named for where it goes, **Back to matches** | `local-match-config-modal.js`, `lobby-browser.js`, `match-config-modal.js` |
| The waiting room's Leave was a small text button with a door glyph and no keys; Odyssey's charm guide and navigator drew Back to the map at 44 px | The same tile with their own words (they do more than close: Leave asks first and leaves the lobby; the Odyssey pages cover the map and name where you land), with their Esc / B keys | `lobby-waiting-room.js`, `odyssey-charm-guide.js`, `LevelSelectOverlay.js`, `odyssey-charms.css`, `odyssey-navigator.css` |
| Six tab bars: Settings' boxed chips, Records' segmented track, the Hub's underline (its icons forced to a 1.6 stroke), Credits & legal's plain caps, the Controls side list, and the Steam leaderboard's boards and views as violet-glow pills in Records (main.css and overlays-aaa.css). In Settings a focused tab that was not the chosen one read as chosen (the ring on it, the chosen one only filled) | One strip, `.sb-tabs`: a night track whose tabs wrap; the chosen tab a filled tile with an inset hairline; focus only the cream ring 3 px outside, never a fill. Settings, Records, the Hub (no underline; each chosen tab's icon in its own hue), Credits & legal (a strip as wide as its tabs, `--fit`, on its sticky band; still pressed toggles) and the Steam boards and views (`--fit --small`, on game over, Records, Odyssey's results and level panel) use it. Controls is the rail, `.sb-tabs--rail`: the chosen set is the same filled tile and each player's hue stays on its icon (the hue-tinted fill went). Phones: a strip's tabs pair up, two to a row (Settings 5 rows to 4, the Hub's clipped row to 2). Every tab icon at 1.8 (two Settings glyphs were 1.7). Roles, `aria-selected` / `aria-pressed` / `aria-current`, the arrows, and Q / E, LB / RB from pass 2 are unchanged | `keystone.css`, `index.html`, `SerenityHub.js`, `steam-leaderboard-panel.js`, `keystone-settings.css`, `keystone-hub.css`, `keystone-modals.css` |
| Nine local screen-reader rules | `.sb-sr-only` in `keystone.css`; seven copies gone (the Hub's, the multiplayer captions and kill feed, Odyssey's charm announcer and flow hint, Stillfall's, URL parameters', the breathing guide's). Two stay, being other rules: the menu's mode description (shown as a line in the narrow layout) and the custom select's native control (hidden but focusable, no pointer) | `keystone.css` and the eleven files that used them |
| Old layers styling what the primitives now draw | Pruned: `#settings-modal h1`, `#game-over-modal h1`, `#demo-complete-modal h1`, `.settings-tabs`, `.settings-tab*`, `.controls-subtab*` and the leaderboard tab rules from `main.css`; the leaderboard tab rules from `overlays-aaa.css` | `main.css`, `overlays-aaa.css` |

Pause keeps its strip (Resume, Serenity Hub, Main menu, Quit game) and no Close; game over and
replay complete keep their actions in the foot. The Odyssey chapter list, Stillfall's tiers and the
charm guide's rail are navigators, not sheet tabs, and are unchanged.

Checked with captures before and after (headless Chrome, WebGPU, 1707 x 1067): each head
(Settings, pause, Records, Replays, game over, Local versus, Online versus, Create a match, the
waiting room, Odyssey's charm guide and navigator, the Hub) and each tab bar in keyboard mode with
focus on a tab other than the chosen one, Settings and the Hub with the browser's text at 32 px, and
a 390 px-wide window (Settings, Records, the Hub, Local versus). Tests: a pass 3 block in
`keystone-ui-guards.test.js` (every Close on the shared tile, no ✕, no doubled Back, every tab bar on
`.sb-tabs`, focus never fills, 1.8 strokes, one `.sb-sr-only`); `input-paths-pass2.test.js` and
`cosmic-select-one-list.test.js` still pass.

### Pass 4: tokens that hold

Keystone's tokens are now what the stylesheets use (§1.3, §1.4). Mechanical: the look is the
same except for the three changes meant to show, 9 px type raised to 10 px, pills turned into
tiles, and the large-text fixes.

| Defect | What changed | Where |
|---|---|---|
| Type sizes written as literals: of 345 literal sizes, 130 rem sizes restated a token exactly, and two steps had no token | `--sb-fs-caption` (12 px) and `--sb-fs-micro` (10 px, the floor) join the scale; every rem size equal to a token is the token (pixels unchanged). px sizes stay px: they are the HUD's, measured against the board | `keystone.css` and the nine `keystone-*.css` |
| 9 px type (26 × 0.5625rem, 14 × 9px), small capitals that do not read | Raised to 10 px (micro, or 10px in the px HUD). Checked where they land: Settings' toggle states and Controls headings and buttons, the Steam board tabs, the Hub's Current mark, the menu's Steam chip and stage facts, the match list head, the waiting room's labels and badges, the online scoreboard head, Infinity's ledger labels, ruler and tower title. All fit (Infinity's "Biggest cascade" wraps to two lines, as it did). Sub-10 sizes left: board-scaled floors (`max(8px, …)`, `clamp(9px, …)`) and a few 8 / 8.5 / 9.5 px HUD captions, for a later pass | as above |
| 14 px between steps | Left as literals for the owner (32: settings 3, modals 6, multiplayer 17, overlays 3, menu 1, hub 1, solo 1): snap to 13 or 15? | — |
| Primitives off the radius scale; 33 literal radii equal to a token | `.sb-btn` 13 → 14 (md), `.sb-chip` 7 → 6 (xs), `.sb-toggle` 9 → 10 (sm); the 33 literals are tokens | `keystone.css`, all sheets |
| Pills (rule 2): the Serenity notice and first-visit keys, Infinity's caption and way home, local versus's respawn note and controls line; garbage meters with `999px` feet | Tiles: sm for the small ones, md for the Serenity pair (their fill is a radial fade, so the corner hardly shows). The four garbage meters' feet are `--sb-r-xs`; on an 8 px meter xs still meets in the middle, so they look as before | `keystone-overlays.css`, `keystone-solo.css`, `keystone-versus.css`, `keystone-online.css` |
| No spacing tokens | `--sb-space-1…6` (4 to 32 px), used in `keystone.css`'s own primitives (button, hints, sheet head, tabs, rail); surfaces not swept | `keystone.css` |
| z-index as bare numbers in a dozen files | Eight named layers with the old values, in the old order (§1.3): the scene, the play field, the rail, the sheets, Odyssey's flow pages, toasts, the open list, the warning. Set by name where they live; steps between are written from the nearest name (the Hub's scrim `sheet - 1`, Settings `sheet + 100`, Records `rail + 1`, the confirm `toast + 10000`, the focus ring `select-list - 1000`) | `keystone.css`, `keystone-hub.css`, `keystone-multiplayer.css`, `keystone-overlays.css`, `keystone-modals.css`, `main.css`, `odyssey-flow.css`, `cosmic-select.css` |
| Breakpoints in px: only the menu followed the browser's text size | em (px / 16) in Settings, the Hub, the multiplayer sheets, and also the modals and `keystone.css`'s head and tab bar (they draw the same sheets); a short window still counts in px too, as the menu's do. Sheet widths in rem. The versus match bar's one query stays px (its type is px; an em query would only hide its mode and round at large text) | `keystone.css`, `keystone-settings.css`, `keystone-hub.css`, `keystone-multiplayer.css`, `keystone-modals.css` |
| L1 Local versus at 24 / 32 px: rule options ran into each other ("STANDARDBLIND", "HOT POTATO" over "PEACEFUL"), "HANDIC…" ran into its dropdown | Segmented options are never narrower than their longest word with its padding and wrap to another row past that (phones keep three to a row); the seat label's column is `5.25rem` (84 px at 16 px). With the em breakpoints and a rem sheet, the setup is one column at 24 / 32 px and nothing overlaps; at 1024 x 768 with 32 px text it takes the phone layout (five options three to a row), and a rules column squeezed to 520 px at 32 px wraps Attacks and Win condition to a second row. At 16 px two rows shift a few px where a word already pressed into its padding: Attacks at 1024 wide (Standard 84 → 89.5 px, the rest 84 → 81.5) and Create a match's Win condition (Endless 68 → 78, the rest 68 → 66) | `keystone-multiplayer.css` |
| L2 Settings kept 960 px at 32 px text, its lines wrapping every few words | `--sb-sheet-w: 60rem` and `height: min(50rem, 100%)`: 960 x 800 at 16 px, 1440 at 24 px, the window's width at 32 px. At 32 px Controls takes the stacked layout; its groups' columns are `9.375rem` (150 px at 16 px) so the headings and names keep their room | `keystone-settings.css` |
| `--sb-text-faint` redefined 16 times | None restates the token, so none went. Kept, each needed: Odyssey's five (`--ody-ink-faint`, 62 %): its chapter glass is 88 % opaque over the lit map, and cream at 50 % holds only 4.6-5.0:1 on the darkest scene; the eleven solo ledger tints (ten in `keystone-solo.css`, Moonlit Greenhouse's in `main.css`): on those themes' lighter ledger fills cream at 50 % drops to 4.2-4.7:1, the tints give 7.5-11:1 | — |

Recounts over `keystone*.css` (declarations; a `font` shorthand counts its size), at this pass's
start (3f569c5b7) and after:

| | Before | After |
|---|---|---|
| Font sizes from a token / literal / local calc | 29 / 345 / 36 | 185 / 189 / 36 |
| rem literals equal to a token | 130 | 0 |
| 9 px literals | 40 | 0 |
| Radii from a token / literal (non-zero) | 48 / 217 | 98 / 167 |
| Literal radii equal to a token; pills (`999px`) | 33; 8 | 0; 0 |
| Media queries px-only / em-only / mixed (no size: 38) | 43 / 2 / 10 | 19 / 20 / 16 |

The 19 px-only queries left: `keystone-overlays.css` (18: Odyssey's sheets and the in-game
overlays) and the versus match bar.

Checked with captures before and after (headless Chrome, WebGPU, 1707 x 1067) and a dump of every
rendered element's box, type size, radii, colours and z-index on each surface, compared: the menu,
every Settings tab, Records (with the Steam boards), Replays, the Hub's four tabs, pause, game
over, the single player and Infinity HUDs (with the tower look's caption and way home), Serenity's
notice and first keys, Local versus setup, Online versus, Create a match, the waiting room, a
local versus match (controls line, a knock-out card's respawn note) and an online match. Every
difference is one of the intended ones or follows from a 10 px label's extra pixel of height.
Settings and Local versus were also captured at 24 and 32 px text and at 1024 x 768 and 390 x 844,
and the Hub at 24 and 32 px. Tests: a pass 4 block in `keystone-ui-guards.test.js` (no rem size
restating a token, no 9 px, no pill, no literal radius on the scale, the primitives' radii, the
space and layer tokens in order with index.html's and SinglePlayerMode's copies equal, sheet
breakpoints in em with px only as height guards, the L1 and L2 rules, the faint redefinitions).

### Pass 5: every mark in the set

Every mark is a glyph of the one set (§1.8), drawn at its 1.8 stroke; no character stands in for one.

| Defect | What changed | Where |
|---|---|---|
| I1 Odyssey drew its star four ways: the set's star stroked at 1.4 (1.6 in the navigator's star goals), Feather's star at stroke 2 in the HUD, ★ / ☆ as text (the map header's fallback line, the orb panel's first frame and its no-document fallbacks), ✦ as text (the ceremony's stars, the chapter's recognition line, the star notes, the theme reward's seal) | One star: `ODYSSEY_STAR_GLYPH` (the set's `star`) in `odyssey-orb-art.js`, drawn by `odysseyStarHtml` / `createOdysseyStar` / `createOdysseyStarRow` and styled once (`.sb-ody-star`): 1.8 stroke, earned filled in `--sb-gold`, not earned the line alone. Counts: the HUD's star goals, the map header line, the orb panel, the ceremony's three stars, its star notes (a line star for a goal not earned, where a `·` stood), the results sheet, the navigator's chapter, stage, route and postcard stars, the finale's tallies and the chapter recognition line ("★ 12 of 15", "stars" said to readers). Decoration: the theme reward's seal wears the line star; the first arrival's orientation list drops ✦ for the eyebrow's tile bullet. The no-document fallbacks say it in words ("2 stars", "2 of 3 stars"). A later star direction (idea D) is the one line | `odyssey-orb-art.js`, `OdysseyHUD.js`, `OdysseyMode.js`, `BoardInfoOverlay.js`, `odyssey-level-panel.js`, `JourneyFlowOverlay.js`, `odyssey-star-notes.js`, `ThemeUnlockReward.js`, `odyssey-navigator-list.js`, `CampaignFinale.js`; `odyssey-shared.css`, `odyssey-aaa.css`, `odyssey-flow.css`, `odyssey-outcome.css`, `odyssey-navigator.css`, `odyssey-finale.css`, `keystone-overlays.css` |
| I2 Stock drawings in the HUD: Feather's star (stroke 2) and Feather's check (stroke 3) | The set's `star` (through I1) and `check`; both Feather signatures joined the stock list | `OdysseyHUD.js`, `keystone-glyphs.test.js` |
| I3 Local Versus' glyph merged its wells: inner walls 2 units apart under a 1.8 stroke (0.2 px clear at 24 px) | Redrawn on the brief's proposal, adjusted: walls at 2 / 10.2 and 13.8 / 22 (a 1.8-unit gap), the solid tile 4.8 at (3.7, 13.8), the hollow tile 4.3 at (15.75, 9.45); each clears its walls by 0.8 / 0.6 (the proposal's hollow tile cleared by 0.45 and 0.15). Seen in the menu at its drawn 26 px and on the glyph sheet at 16 / 20 / 24 / 48 px. index.html's copy follows | `cosmic-icons.js`, `index.html` |
| I4 Unicode marks standing in for icons | ◆ / ◇ charm mark: a new `charm` glyph, a rounded tile turned 45°, filled (`.cs-icon--solid`) in the bag and a line out of it, on the HUD's charm tiles, the charm sprites (map, sheets, guide), the map's first header frame and the ceremony's found line; the charm copy says its lines in words (the ◆ left `ODYSSEY_CHARM_GLYPH` and the spoken words). ▾ in every dropdown: the set's `chevron` turned down (`.cs-icon--down`; open, it turns up); the multiplayer sheets' border-drawn chevron and the legacy purple triangle in main.css went; Settings' selects draw the same chevron path in their background. × closes: `close` (the effects tray, the GPU guidance's dismiss, now a tile, not a pill). ♪ in the song notice: `showSongNotice` puts the set's `note` where the notice's tile bullet stands. Typed → / ← in the Hub's buttons (Explore Sukha sessions, Begin …, All sessions, Continue Odyssey ×2): `chevron`, turned back for All sessions | `cosmic-icons.js`, `odyssey-charm-bag.js`, `odyssey-charm-copy.js`, `odyssey-charm-icon-stage.js`, `cosmic-select.js`, `serenity-effects-tray.js`, `desktop-gpu-remediation.js`, `serenity-notice.js`, `serenity-mode-ui.js`, the four Hub views; `keystone.css`, `cosmic-select.css`, `keystone-multiplayer.css`, `keystone-settings.css`, `keystone-overlays.css`, `odyssey-charms.css`, `main.css` |
| I5 Replay transport in solid stock shapes (and ⏸ ⏹ in index.html's shell); "Watching replay" an emerald pulsing pill with ▶ in Space Mono | The set's line `play` and `pause`, and `stop` (a rounded square outline); index.html keeps an empty shell that `playback-controls.js` fills. `#demo-indicator` is an `.sb-chip` (tile radius, Unbounded) with the set's `play`, in Single Player's aqua on night, breathing over 5.5 s (`--sb-breath`; still under reduced motion); the emerald rules left main.css | `playback-controls.js`, `index.html`, `keystone-overlays.css`, `main.css` |
| I6 The retired gear on Controls › Overview › General | The sliders; `gear` left the sprite and the module | `index.html`, `cosmic-icons.js` |
| I7 25 glyphs drawn nowhere | Every dynamic lookup checked: `csIcon(tab.icon)` (the Hub's four tabs), `intent.icon` (Sukha intentions), `getThemeFallbackIconName` (theme pictograms), the versus results rows, the world bar's tiles, `chatIcon`, `mpIcon` (with the toasts' tones). Retired: globe, heart, triangle, butterfly, mist, rain, bowl, chime, bomb, back, sukha-elixir, sukha-rest, sukha-flow, the eleven breathing-world glyphs, the `audio` alias, and (I6) gear. Kept: `code` (the URL parameters tab now uses a sprite ref, as Credits & legal does with the new `document`), `ocean-tide` (Luminous Tides' pictogram), `sukha-base` (the Hub's sessions entry); `square` became `stop`. A test now fails on any glyph that nothing names, refers to or copies | `cosmic-icons.js`, `index.html`, `serenity-world-bar.js`, `keystone-glyphs.test.js` |
| S5 Pad bindings spelled out ("A (Cross)", "D-Left", "Menu (Start)") | Each binding tile shows the hint system's pad keycap (`.sb-kbd--pad`: A, LB, View, ☰, ▲▼◀▶ …); the words stay its accessible name (`Move left: D-Left`) and its tooltip. Capture, swap and Escape work as before (the tile still says "Press a button…" while it waits) | `settings.js`, `keystone.css`, `keystone-settings.css` |
| Serenity's world bar arrows (‹ › as type) | Tiles of the dock's family (radius md, the dock's night gradient) with the set's `chevron`, turned back for previous | `serenity-world-bar.js`, `keystone-overlays.css` |

Checked with captures before and after (headless Chrome, WebGPU, 1707 x 1067): the menu (the
Local Versus row), Settings (the tab strip, Controls' rail, Player 1's and Serenity's pad bindings,
a Settings dropdown open, the local setup's dropdowns), the Hub (Breathing's Explore, Sessions'
Begin and All sessions), Serenity (the world bar, the song notice, the effects tray's close),
replay playback (playing and paused, the chip) and Odyssey (the map header and orb panel, the charm
guide, orb 4's HUD with a star earned and a bonus done, the ceremony's stars, notes and found line;
the navigator after only), and a glyph sheet of every new or redrawn glyph at 16 / 20 / 24 / 48 px.
Tests: a pass 5 block in `keystone-glyphs.test.js` (no orphan glyphs, the `mode-local` clearances,
no character marks in `src/ui`, `src/core/game-modes` or index.html, the one Odyssey star, the replay
glyphs and chip, the chevrons) and in `keystone-ui-guards.test.js` (the pad keycaps, the world bar's
tiles, the close glyph, the song note, the helper classes); the Odyssey star, charm copy and flow
tests follow the words. Open: the chapter recognition line keeps its CSS ✓ and its pill shape, and
Stillfall's Hint and the versus results' Clean lines keep the set's plain `star` (not Odyssey's).

### Pass 6: leftover surfaces

The last surfaces outside Keystone, and layout slips on a few screens.

| Defect | What changed | Where |
|---|---|---|
| E2 The launch screens spoke Space Mono: `body` was Space Mono and nothing reset it, so the startup shell's tagline and breath words, the intro's tagline and prompt, the loading cover, Settings' legal code (and every element that only inherits) were set in it | `body` is Manrope, in `keystone.css` (`--sb-font-text`) and in `main.css` itself; both are linked in `<head>`, so the shell's first frame has it. Spaced capitals take the display face at 500 (the startup, intro and cover taglines, the breath words, now at the 10 px floor, the intro's prompt, the cover's variant line); the prompt's "or click to begin" is a Manrope sentence at 11 px. Real code only (Credits & legal, the boot stack) is in `--sb-font-mono`, the system's own monospace, at 400. A scan of every visible element on the menu, Settings, the Hub, single player, pause, game over, Serenity, Stillfall, both versus modes and the intro finds no text in Space Mono (the menu's mode descriptions, read to screen readers only on the desktop, keep their own rule) | `keystone.css`, `main.css`, `intro-animation.css`, `cinematic-loading.css`, `keystone-settings.css` |
| H3 The performance overlay (Show FPS counter, F3) was Courier green on black with a red frame rate, styled inline and rebuilt as an HTML string twice a second | A quiet plate in the top-left corner: `--sb-surface`, a hairline, radius md; numbers in Unbounded, tabular; names (quality, mode, GPU, hot sections) in Manrope; status only in `--sb-success` / `--sb-warning` / `--sb-danger` (the old thresholds; frame drops are a warning, not red). The plate is built once; an update writes `textContent` and a `data-status` only where a value changed, toggles `hidden` on empty sections and redraws the graph in the status tokens (read once). No inline styles, no layout reads; shown and hidden by `[hidden]` | `performance-overlay-view.js` (new), `performance-monitor.js`, `keystone-overlays.css` |
| E1 The startup failure: hard-coded blue-greys, a raw monospace stack, a native scrollbar, a 999px Restart and `outline: none` | A Keystone panel under the logo: "Serenity Blocks could not start", one sentence ("Something went wrong while the game was loading. Restarting usually fixes it."), a primary Restart (focused, the cream ring), and Show details: the failed step and the stack in the system monospace on a thin scroller, with Copy details (the clipboard in the click; refused, the details are selected and the button says Ctrl+C). It needs no module: the inline script fills and wires it, `main.css` and `keystone.css` draw it. Triggered as the audit did, with a desktop bridge missing `.on`. The box shown after the shell has gone (`startup-error-box.js`, red on Arial) is the same panel now | `index.html`, `main.css`, `startup-error-box.js` |
| E4 `.steam-leaderboard-panel` kept `blur(10px) saturate(130%)` in Records and Odyssey's orb records | Cancelled in the base rule, with an opaque night fill under the gold wash; game over's and Odyssey results' own cancel went. The dead `.sidebar` / `.panel` rules (blur included) left `main.css`: nothing in `src`, `index.html`, `electron` or `public` names them | `overlays-aaa.css`, `keystone-modals.css`, `main.css` |
| R1 The online waiting room: cards bottom-left in an empty panel, ready players looking dimmed, names cut at 12 characters | The seats fill the Players panel, laid out by their count (`data-seats`): two or three in a row, four as two by two, five or six three across, seven or eight four across; a narrow panel drops a column before a card gets under 150 px. A row stops at 18 rem and the rows sit in the panel's middle, so two seats are two cards, not two full-height columns (found in review). Ready seats are lit in the player's hue with the mint Ready mark; not-ready seats are quieter (neutral line, avatar and name at 55 %). Only a player who just sat down rises in: every roster update used to fade all the cards in again, likely what the audit saw as dimmed. Names take two lines, breaking after `_ . -`. Wide seats show a larger avatar. The frame behind the waiting room and results is opaque, so nothing ghosts through beside a panel sized to its content | `lobby-waiting-room.js`, `keystone-multiplayer.css` |
| R3 Results voids: four standings rows in a full-height panel (online); a long stats table with no sign it scrolls (local) | Online: the standings panel is as tall as its rows (a long table stops at the column and scrolls), the battle log and chat keep their column; under 77.5em the standings row is `fit-content(62%)` and the log and chat share the rest. Local: while the table runs on below, its foot fades out and a "More below" tile shows; a passive scroll listener and resize measure it, never a frame loop | `keystone-multiplayer.css`, `local-match-end-overlay.js` |
| H4 Infinity's left panel ran the well's full height with an empty middle; milestone chips and labels at 8-10 px | The plate is as tall as its content, its top on the well's (as single player's score plate). The milestones are a `.sb-meter` row of cells, passed filled in gold, the next the meter's current cell, with their numbers under them (11 px, 10 px in a narrow HUD; the next one cream and `aria-current`); a cell reached locks in once (a transform, no glow). Labels 11 / 10 px. Every value stays | `InfinityHUD.js`, `keystone-solo.css` |
| H5 The play rail at rest: two dark tiles that read as smudges over bright skies | At rest a cream hairline (26 %) and a near-opaque plate, at 90 % instead of 72 %; touch screens 96 %. Peek still unrolls the names | `keystone-overlays.css` |
| R4 The online countdown in a round ring | A rounded square, radius xl, its timing unchanged. Local versus' cover countdown (the same light, `countdown-light.js`) was a circle too and follows, so the two stay one | `keystone-multiplayer.css`, `keystone-overlays.css` |
| Pass 5 find: a star goal that wrapped stranded its star at the panel's left edge | Each goal is one run of text led by its star (a block, the star inline beside the first word), in the ceremony and the results sheet | `odyssey-flow.css`, `odyssey-outcome.css` |
| Pass 5 find: the chapter recognition line drew a CSS ✓ on a pill | A tile (radius sm) led by the set's `check` once the chapter is complete | `JourneyFlowOverlay.js`, `odyssey-flow.css` |

`#demo-indicator` was already an `.sb-chip` (pass 5) and is unchanged. Checked with captures before
and after (headless Chrome, WebGPU, 1707 x 1067): the startup shell, the intro's title and prompt,
a mode's loading cover, the startup failure (closed and with its details open, Copy pressed), the
performance overlay over play, Records with the Steam boards (the capability shown in a browser),
the waiting room with 2, 4 of 6 (one not ready, a long name) and 8 players and at 1024 x 768, the
online countdown and results (4 and 8 players, and 1024 x 768), Local versus' countdown and its
results at the top and the end of the table, Infinity at 1707 and 1024, the play rail at rest over
Nimbus Veil, Winter and Cosmic Noir and in its peek, the ceremony's star notes with orb 4's long goal,
the chapter arrival's line, and Credits & legal's code. The legal code and the Steam panel's before
frames were taken with the old rule put back on the page. Tests: a pass 6 block in
`keystone-ui-guards.test.js` (`body` never Space Mono, no blur on the Steam panel, the overlay a plate
written as text, the failure panel, the seats, the results, Infinity's meter, the rail, the countdowns,
the star notes and the chapter line), the new `performance-overlay-view.test.js`, and cases in
`local-match-end-overlay.test.js`, `infinity-hud.test.js` and `startup-error-box.test.js`.

The audit's fix passes 1-6 are done. Pass 7 (the theme icon re-bakes) and pass 8 (the bigger ideas,
A to E) wait for the owner.

Pass 7 began on 2026-12-02. Winter was re-baked and Stellar Velocity was checked and kept: its rings
are today's hoops. The record is in `docs/THEME_ICON_AUDIT_2026-10-23.md`. The other eleven flagged
icons were re-baked the same day, at the owner's word, so pass 7 is done.

## 11. World key and countdown cells (2026-12-01)

Two of pass 8's bigger ideas, the owner's picks: B1 "world key" and E1 "count in cells". Captured in
the real game before and after (headless Chrome, WebGPU, 1707 x 1067, a private dev server).

### B1: the HUD takes the world's light

Until now the in-game plates were the same night ink in every world. Each world already has a
palette baked from its theme icon (`ODYSSEY_THEME_PASSAGE_PALETTES[themeId] = [light, body, second,
deep, keyLuminance]`, `src/core/odyssey/theme-passage-palettes.js`); the solo HUD now borrows two
colours from it.

- **The key**, from `second`, colours each plate's one accent edge and the frames. **The label**,
  from `light`, colours the small capitals labels and the eyebrows. Numbers stay cream.
- `src/ui/keystone/world-key.js` (pure): `worldKeyFor(themeId)` returns `{ key, keyRgb, label,
  labelRgb }`, or `null` for a theme with no palette row (the CSS then keeps today's look).
- `src/ui/keystone/world-key-root.js` writes `--sb-world-key`, `--sb-world-key-rgb`,
  `--sb-world-label` and `--sb-world-label-rgb` on `<html>` on the event bus's `THEME_CHANGED`
  (payload `themeName`) and once when installed (from `initMainMenu`, beside the focus ring and the
  rail); it removes them for a theme with no row, and writes nothing when the theme is the one already
  applied. Never per frame, no raw window listener, and no colour transition (the theme change has its
  own; the performance rules animate only opacity and transform).
- **Contrast.** The key reaches at least 3:1 (a line, WCAG 1.4.11) against the HUD plate's
  effective colour: the lightest of the ledger's top stop (`rgb(25 21 56 / 92%)`), the Next
  caption's plate (`rgb(12 10 30 / 82%)`, the most see-through) and the lightest themed ledger fill
  (Aurora's teal, `rgb(26 54 59 / 98%)`), each over the world's own light. The label sits in a
  band on the same plate: at least 4.5:1 (small text) and at most 5.6:1, so it stays a label. Today's
  labels (cream at 50 %) measure 4.1 to 4.2:1 on that plate and 4.5 to 4.8:1 on the ledger itself;
  the ceiling is 6.5 to 6.9:1 on the ledger, against the numbers' 16:1. A colour short of its floor
  is mixed toward cream in steps of 1 %; a label past its ceiling is mixed toward the plate's own ink
  (`rgb(25 21 56)`), as today's translucent labels are, so it keeps its hue but stays a label. Each
  goes no further than it must. Until the follow-up of the same day there was no ceiling, and the
  near-white worlds' labels (Forest 13.7:1 on the ledger) read as bright as the numbers.
- **Coral.** Coral is the one primary-action colour, so neither colour may land near it. Coral's band
  is OKLCH hue 20 to 70 with chroma of 0.05 or more: the reds, salmons, corals and oranges (coral
  itself sits at 44). Picked over the warm worlds: Blood Moon's red (30), Cinder Drift's and
  Pyrestorm's embers (50), Sunset's and Void Ember's oranges (52 to 56) all read as coral's family on
  the night plates once lifted to their floors; from 70 the ambers and golds (Grainfields' caramel,
  Tornado's ochre, gold itself at 85) do not, and below 20 the crimsons and pinks (Solar Eclipse's
  rose, Pyrestorm's plum) do not. A colour in the band turns to hue 72, keeping its lightness, with no
  more chroma than `--sb-gold` (0.095), so an ember becomes a brass, not a mustard; then it is held
  to its floor again.
- **What the rules did** over the 63 rows: 21 keys and 3 labels were only mixed toward cream (the
  darker keys, such as Pyrestorm's plum `#4f283b` to `#92767d`, Black Hole's blue `#355682` to
  `#6c819e`, Cosmic Noir's grey `#606060` to `#7e7d7a`; the labels of Fluid Dreams, Luminous Tides
  and Moonlit Greenhouse, by 1 to 6 %); 54 labels were darkened toward the ink to the ceiling (Forest
  `#fcfbf8` to `#b1afb9`, Nimbus Veil `#ffe8cd` to `#bcaba2`, Chromatic Impasto `#c7daa8` to
  `#a4b392`, Winter `#c2fefb` to `#8eb6bf`); and 19 worlds had a colour turned off coral (15 keys, 7
  labels), among them Cinder Drift (key `#c9692a` to `#aa7d42`, label `#f78934` to `#cfa065`),
  Pyrestorm (label `#e68144` to `#c4965b`), Sunset (key `#fc8b3c` to `#d2a368`, label `#ffa13a` to
  `#d4a56a`), Blood Moon (key `#993428` to `#a2753a`, label `#c65133` to `#c3955a`), Void Ember (key
  `#d8761c` to `#b78a4f`) and Verdant Hills (key `#fc3923` to `#b28449`). Solar Eclipse needed no
  turn (its key is a rose, its light nearly grey). Labels on the ledger: Forest 6.5:1, Nimbus Veil
  6.5:1, Cinder Drift 6.6:1 (today 4.5, 4.5 and 4.7:1).

| Surface | Key | Label | Where |
|---|---|---|---|
| Single player's ledger | its left edge (the mode's lavender, or a theme's own `--sp-hue`, until now) | Score, Level, Lines, Speed, BPM, PPM | `keystone-solo.css` |
| Infinity's HUD | none (it has no accent edge) | the Infinity eyebrow and its tile, every label; the gold "Best of this climb" stays gold | `keystone-solo.css` |
| Stillfall's panel | its left edge (the mode's coral until now) | the eyebrow and labels | `stillfall.css` |
| Odyssey's orb HUD | none (its accent edge has been hidden since the Keystone pass) | the chapter (its eyebrow, gold until now) and the labels; a reached goal's label stays gold | `keystone-overlays.css` |
| The "Next" caption (single player, Infinity, Odyssey, Stillfall) | its frame | the word; the four themed captions (Chromatic Impasto, Waves, Blood Moon, Aether Tides) keep their plates and take the label too | `keystone-solo.css` |
| The play rail at rest | its line (cream at 26 % until now), in every mode but the two versus | | `keystone-overlays.css` |
| Serenity's world bar | | the eyebrow and its tile (the theme's icon accent until now) | `keystone-overlays.css` |

Every rule keeps today's value as its fallback (`var(--sb-world-key, <today>)`).

**One accent line per plate.** The first pass of the same day added a 2 px top hairline in the key
to the four plates; on a ledger whose left edge carried another hue the two met at the corner in
two colours. The hairline went: the key now takes the plate's existing left edge instead
(`var(--sb-world-key, var(--sp-hue))` on the ledger, `var(--sb-world-key, var(--sb-coral))` on
Stillfall), and a plate without that edge (Infinity, Odyssey) shows the world in its labels only.
The themed edges: the eighteen themes that tint the ledger with their own `--sp-hue` in
`keystone-solo.css` (Bioluminescence, Chromadelic Highway, Himalayan Peak, Grainfields,
Kaleidosonic, Koi Pond, Black Hole, Luminous Tides, Aurora, Lunara, Ice Temple, Chromatic Impasto,
Crystal Cave, Cinder Drift, Blood Moon, Aether Tides, Astral Weave, Waves) all have a palette row,
so the world key replaces their edge tint; their `--sp-hue` still colours the next piece's tile and
the level bar, and would show on the edge again for a theme without a row.

Left out on purpose: the board walls and the well's frame (`board-look.js`, `board-walls.js`, the
owner's earlier decisions, and the per-theme `--sp-hue` / `--sp-wall` in `keystone-solo.css`, which
also keep the ledger's left edge, the next piece's tile and the level bar); the versus surfaces
(local and online use the players' colours as identity, and the rail there keeps its cream); menus
and sheets; the themed ledgers' own fills; units and mode marks (Infinity's "rows", the tower map's
title, Odyssey's goal text and guide link in aqua); Serenity's hint row and dock (they have no
eyebrow; "lightly" stayed at the eyebrow) and the song's note glyph.

Open for the owner: the warm worlds' keys and labels share one brass family after the turn; the
near-white worlds' labels, held under the ceiling, are a quiet grey with a touch of the plate's
violet, close to today's.

Tests: `world-key.test.js` (every palette row at its floors on every plate and the label under its
ceiling, the near-white lights darkened only as far as the ceiling asks, nothing in coral's band,
the warm worlds on its gold side with no more than gold's chroma, null for an unknown id, the four
properties written and removed, THEME_CHANGED followed with one listener, no frame loop), and a
block in `keystone-ui-guards.test.js` (the left edges and no top hairline, the labels and fallbacks
on each surface; nothing in
the versus, menu or sheet stylesheets or the wall modules; no colour transition on a rule that reads
the key).

### E1: count in cells

The online match countdown and Local Versus' cover countdown (`src/ui/countdown-light.js`, called by
`ffa-p2p-game-state.js` `showCountdown` and `cinematic-loading-overlay.js`) drew each count as one
tile of light holding its numeral. They are a meter now (rule 2: meters are rows of cells).

- A row of cells, one per number of the real count and a GO cell: 5 4 3 2 1 GO at a match start and
  on the cover, 3 2 1 GO after ROUND OVER. The cover passes its `startCount`; the online element
  reads the length from the counts it has shown (`countdownMeterStart`: a number no lower than the
  one before opens a new meter), since `showCountdown` hands it only the number on screen.
- Each count the next cell locks in: `sb-count-lock`, a scale from 0.86 to 1 with opacity, on
  `--sb-dur-2` and `--sb-ease-lock`, compositor-only. The lit cell carries its numeral in its spectrum
  hue (`COUNTDOWN_HUES`: lavender, aqua, mint) and a full 2 px line of it; the cells already counted
  are filled in their hue (36 %) with a hairline of it (85 %), the cells to come are empty outlines
  (cream at 24 %), and GO lights in coral with "GO". (The first pass of the same day filled counted
  cells at 9 to 13 %, too close to the empty ones for the row to read as a meter.)
  The online count's 0 (shown for a frame before GO) lights nothing new.
- Timing is exactly as before: no timer or delay changed. `ffa-p2p-game-state.js` is untouched; the
  cover keeps its schedule and lost its tile of light and its per-count WAAPI drops. The online
  element's own pulse (`countdownPulse`, `countdownGo`, set inline by `showCountdown`) is held still
  while it shows a meter (`[data-meter]`), so the row never pulses as a whole; its tile of light
  (`::before`) steps aside.
- The gold line before the count (ROUND OVER) is unchanged: type on its tile of light, with its fade
  in and out.
- Screen readers: the count is announced as before (a `.sb-sr-only` span with the number; the cells
  are `aria-hidden`), in the same live regions.
- Reduced motion: no animation, the cell just appears. ADR-0021: one step a second, no flash or
  strobe.
- Cells are `clamp(44px, min((90vw - gaps) / cells, 24vh), 220px)` square, radius 18 % of the cell:
  220 px at 1707 x 1067, the numeral 64 % of it (141 px, near the old tile's 156 px; the first pass
  drew 160 px cells and a 96 px numeral). Six cells span 1424 px there, 146 px each at 1024 x 768.

| What | Where |
|---|---|
| The cells, their states, the meter's start, drawing it (`countdownCells`, `countdownMeterStart`, `drawCountdownMeter`, `paintCountdown`) | `countdown-light.js` |
| The cover draws its meter in `.cinematic-countdown__text`; its tile of light (`.cinematic-countdown__plate`) went | `cinematic-loading-overlay.js` |
| `.sb-count-meter`, `.sb-count-cell` (`[data-state=past/current/next]`, `--go`), `sb-count-lock` | `keystone-overlays.css` |
| The online element with a meter: no tile behind it, no whole-element pulse | `keystone-multiplayer.css` |

Tests: `countdown-light.test.js` (the cell states at every count for 5 and 3, the meter's start over
a match start and a round restart, the spoken count and hidden cells, the online paint from ROUND
OVER through GO, the lock's keyframes and reduced motion), `cinematic-loading-overlay.test.js` (the
cover's meter at each count, no plate), and R4 in `keystone-ui-guards.test.js` now holds the cells'
rounded squares.

## 12. Pause as a breath (2026-12-02)

The 2026-11-30 audit's idea A1, the owner's pick. Until now pausing a game opened the whole
Settings sheet (25 rows) under a thin "Paused" strip. Now the game steps aside, the world stays the
picture, and one small plate floats in it; Settings is one press away. Captured in the real game
before and after (headless Chrome, WebGPU, 1707 x 1067, a private dev server).

### Two views of one modal

`#settings-modal` still owns the pause: while it is visible the game stays paused (`resumeGame()`
refuses), and closing it resumes. Nothing about that changed, so every way into and out of a pause
is the one it was. In a game the modal has two views, `data-view="plate" | "sheet"`
(`src/ui/pause-plate.js`):

- **The plate** is what a pause opens on: Esc, a pad's Start, the rail's Settings button and the
  focus-loss pause all land there, and so does Settings on Odyssey's map (`journey`). (The
  keyboard has no P for pause: Esc is its one pause key, and Serenity's is the rail.) Resume, Esc, B
  and Start close the modal, which resumes.
- **The sheet** is the Settings sheet as it was, without the strip, reached from the plate's
  Settings row. Close, Esc, B and Start go **back to the plate** there, focus on the Settings row;
  they do not resume. The sheet's Close and its footer hint say "Back".
- From the main menu (`data-context="menu"`) there is no plate: Settings is just Settings.

The old buttons kept their ids and their wiring and moved onto the plate (`#settings-resume-btn`,
`#settings-odyssey-retry-btn`, `-map-btn`, `-chapters-btn`, `#settings-hub-btn`,
`#change-game-mode-btn`, `#settings-quit-btn`); `#pause-settings-btn` is new. Resume, the Hub row and
Odyssey's rows still click `#close-settings`; on the plate that closes. `backToPausePlate()` is the
one place that turns a close into a step back (the Close button's handler and Escape's, both in
`modals.js`). A way out that is not on the plate, a controller's Hub button pressed over the sheet,
closes for good (`closeSettingsOutright()`).

### The plate

| Part | What |
|---|---|
| Head | Four breath cells, a standing piece; the mode's name as the eyebrow; the title; one line of note |
| Breath | Breathing in stacks the cells from the floor, breathing out clears them from the top: one Keystone breath (5.5 s), opacity only. "Breathe in" / "Breathe out" cross-fade at the top right in time with them. The cells start on the in-breath each time the plate opens |
| Resume | The one coral on the screen: 56 px, label left, keycap right (Esc, or B on a pad) |
| Rows | Panels of 48 px rows, an icon and a word each. Odyssey only: Retry orb and Back to map during an orb, Chapters on the settled map. Then Settings (with a chevron), Serenity Hub, Main menu and, in desktop builds, Quit game with its two-press confirm (§9) |
| Hints | ↑ ↓ Choose · Enter Select; on a pad ▲▼ and A (`.sb-kbd[data-key]` / `[data-pad]`) |
| Colours | The cells and the plate's corner light take `--sb-world-key` (mint without one); the eyebrow, the cue and the caption's label take `--sb-world-label` (§11). Coral is Resume alone |
| Veil | The modal's backdrop in the plate view: a radial veil of night, 62 % behind the plate and 12 % at the edges, so the world still reads. Where the layer under the plate stays (an online match, the journey: `data-aside="false"`), the veil is an even 62 %, so nothing behind it competes with the plate's coral (the map's own Play did). No `backdrop-filter`. The sheet view keeps the sheets' scrim |
| A long title | "Match in progress" is set at 26 px (`data-long`), so it keeps to one line |
| Caption | A small night plate at the bottom left, "The world" and the theme's display name (`getThemeMeta(id).displayName`: Neon Quarter, not its id). In a paused game or an online match with a theme on; not on the journey, not under 720 px wide or 560 px high |

What it says:

| Context | Eyebrow | Title | Note | Resume |
|---|---|---|---|---|
| A paused game | the mode's name | Paused | Your game waits where you left it. | Resume |
| An Odyssey orb | Odyssey | Paused | Orb N · Name waits where you left it. | Resume |
| An online match | Online Versus | Match in progress | Online matches keep going while this is open. | Back to the match |
| Odyssey's map | Odyssey | Journey saved | The map waits where you left it. | Back to the map |
| Odyssey elsewhere between orbs | Odyssey | Journey saved | (none) | Back to Odyssey |

Icons come from the set (§1.8): `sliders`, `lotus`, `home`, `power` and `chevron` were there; Retry
orb takes `cycle` (the drawing Stillfall's Restart has); `map` is new, a folded sheet, for Back to
map and Chapters. The settings sprite gained `#sb-ico-cycle`, `-map` and `-chevron` and moved out of
the sheet's panel to the modal's root, since both views draw from it.

### The game steps aside

While the pause is open over a game, `<body>` carries `sb-pause-aside` and one rule list in
`keystone-pause.css` fades the 2D game layer to nothing, opacity only (`--sb-dur-2` out; back in
`--sb-dur-1` when the modal closes, as play continues). No layout changes and no display toggles,
so the boards keep their place and a resume shows them where they were. Not in an online match (it
keeps going under the plate) and not on Odyssey's journey (nothing is paused there). The sheet view
of a pause keeps the layer away too.

| Mode | The layer |
|---|---|
| Single Player, Stillfall, Infinity, an Odyssey orb | `.single-player-stage`: the well, the Next queue, the ledger or the mode's HUD plate (Infinity's HUD and tower map, Stillfall's panel, `#odyssey-hud`); Odyssey's goal banner (`#goal-complete-overlay`) |
| Local Versus | `#multiplayer-container`: the boards and the match bar |
| Serenity | `#serenity-world-bar`, `#serenity-first-hints`, `#serenity-effects` |
| A replay | `#playback-controls`, `#demo-indicator` |
| Every mode | the play rail, `#sb-play-rail` |

What the WebGPU world draws stays: Infinity's tower. `SinglePlayerMode` set the stage's inline
opacity `!important`, which no stylesheet can beat; it is a plain inline value now.

**The worlds' calm zones leave with the board.** Many themes draw a calmer, darker zone behind the
well and the ledger, and read where those are from the page (`readLayoutRects`: a board card that is
hidden is skipped, and with no card on screen the zones ease out). So:
- Once the layer has faded, the board cards are hidden (`.player-card[data-player]`: a flip after the
  fade, not an animation). The stage itself cannot be hidden from a stylesheet, because the modes set
  its visibility inline, `!important`.
- `pause-plate.js` asks the active world to look again (`scheduleLayoutReads`, the themes' own
  frame-time re-read), when the layer steps aside and again when it returns.

Without this, Winter kept a dark ghost column where the well stood.

### Input

- **Keyboard:** focus starts on Resume. Up and Down walk Resume and the rows (the shared arrow-key
  navigation, scoped to the view that shows: `getSheetContainer()`), Tab stays inside the plate,
  Enter and Space activate. Esc resumes from the plate and goes back from the sheet. Q and E switch
  sections only in the sheet.
- **Controller:** the D-pad and the stick move, A selects, B and Start resume from the plate and go
  back from the sheet; LB and RB wait for the sheet. A row draws its own ring inside itself (cream,
  2 px) for `:focus-visible` and for any focus while a pad is the input; the rows are
  `data-focus-ring="none"` so the shared ring does not draw a second one outside them. Resume keeps
  the buttons' ring.
- **Mouse:** rows light on hover (a fill that fades by opacity). A click on the veil does nothing.

### Motion, reduced motion, small windows

- **Enter:** the veil fades in over `--sb-dur-2`; the plate rises 10 px and scales from 0.97 on
  `--sb-ease-lock` over `--sb-dur-3`. It leaves in `--sb-dur-1`, with the game's return.
- Every keyframe and transition in `keystone-pause.css` moves opacity or transform only. No
  per-frame JS: the breath is CSS, restarted once per opening through the element's own animations.
- **Reduced motion** (the system preference, and the game's own Reduce motion through
  `data-reduced-motion` on the plate): no rise, two cells lit and still, no cue. ADR-0021: nothing
  flashes; the fastest change is a 220 ms fade.
- **Small windows:** the plate is 28.5 rem wide (456 px at 16 px text) or the window's width less
  its gutters. Under 640 px of height it tightens (26 px title, 48 px Resume, 42 px rows); when even
  that is too tall (a short landscape window with Odyssey's rows) it scrolls inside itself, nothing
  squeezed.

| What | Where |
|---|---|
| The views, the copy, Odyssey's rows, the caption, the step-aside class (`readPauseState`, `pauseCopy`, `odysseyWays`, `pauseStepsAside`, `openPauseView`, `backToPausePlate`, `closeSettingsOutright`) | `src/ui/pause-plate.js` |
| The context, the wiring of the rows, Q/E | `src/ui/settings.js` (`applySettingsContext`, `setupSettingsSheet`) |
| Close and Escape step back before they close | `src/ui/modals.js` |
| The view's container for arrows and D-pad; LB/RB; the Hub button | `sheet-input.js`, `keyboard-menu-navigation.js`, `gamepad-controller.js` |
| The plate, the veil, the caption, the step-aside rule | `public/styles/keystone-pause.css` |
| The markup | `index.html` (`#pause-plate`, `#pause-world`) |

**Left out:** a world that draws for the board without re-reading the page (it has no
`scheduleLayoutReads`) keeps what it draws while paused; a resume countdown; a key that hides the
plate to view the world; the online match's HUD (it keeps going, so it
stays, under the veil); Serenity's rest veil and its toast; the Hub (it pauses on its own and has no
plate).

Tests: `pause-plate.test.js` (the copy table, Odyssey's rows, the state read from the mode, the
step-aside class per context and its one rule list, the two views and each way between them, the
caption, the breath's restart, Reduce motion), `odyssey-pause-actions.test.js` and
`desktop-quit.test.js` (the plate in place of the strip), `keystone-glyphs.test.js` (the sprite's
three new symbols) and a block in `keystone-ui-guards.test.js` (one coral, no `backdrop-filter`,
opacity and transform only, reduced motion stills the cells, the dialog and its title, the rows and
their ids, small windows).

## 13. Records as a skyline (2026-12-02)

Pass 8's idea C, the owner's pick. Records was three tabs of tables, and an empty one was the first
thing a new player met. Now the six modes that keep records are six lots on one ground line, every
game is a column of cells, and the lots are the sheet's tab bar: a player sees what they have built
before reading a number. Designed as a mock first, then ported; captured in the real game (headless
Chrome, WebGPU, 1707 x 1067, a private dev server, a throwaway profile seeded through the game's own
stores).

**Nothing new is saved.** The skyline is drawn from what the game already keeps:

| Lot | Read from |
|---|---|
| Single Player, Infinity | the saved games (`high-scores.js`, up to 100 a mode: score, level, lines, duration, cascade, timestamp) and the lifetime statistics |
| Stillfall | the solved puzzle ids (`serenity.stillfall.solved`) against the bank: 138 puzzles in 12 tiers (`puzzle-bank.js`) |
| Odyssey | the saved journey against the level registry: 60 orbs in 8 chapters (5, 5, 8, 8, 8, 14, 8, 4) |
| Sukha | the practice log (`breathwork-practice-log.js`: one entry per sitting with its session, time, seconds and whether it was completed; the totals) against the catalogue's nine sessions |
| Versus | the online matches in the record book (`record-book.js`, mode `ffa`: win, kills, lines, duration in whole minutes) |

**Local Versus has no lot:** a local match saves nothing, and no save data was added for it. An online
match keeps no date either, so Versus lists its matches in the order they were saved, without one.

### The model (`src/ui/records/skyline-model.js`)

Pure: no DOM, no storage. `buildSkyline(saved)` returns six lots, each `{ id, name, hue, value, unit,
columns, empty, spaced, label }`. A column is a list of cell states from the floor up: `on` (lit in
the lot's hue), `best` (gold), `last` (outlined), `off` (a faint plot). A lot is at most 12 columns
by 12 rows.

| Lot | Hue | Columns | Height | Value · unit |
|---|---|---|---|---|
| Single Player | aqua | the 12 most recent saved games, oldest left | the level reached | best score · "best score" |
| Infinity | lavender | the 12 most recent saved runs | how long the run lasted | longest run as m:ss · "longest run" |
| Stillfall | coral | 12 columns: one cell per puzzle in bank order, row by row from the floor | lit when solved | "23 / 138" · "puzzles solved" |
| Odyssey | gold | one column per chapter, standing apart | one cell per orb, lit when cleared | "14 / 60" · "orbs cleared" |
| Sukha | mint | one column per session of the catalogue, standing apart | times practised, 12 at most | "4 / 9" · "sessions practised" |
| Versus | sky | the 12 most recent online matches | a win stands `kills + 1` cells, a loss is one outlined cell | "8 wins" · "of 12 matches" |

- **The best game is always shown.** The best score of a game lot that is older than its twelve
  latest takes the oldest one's place. Its column is `best`; of two equal scores, the newer.
- **The newest column is `last`**, unless it is also the best.
- **Scaling.** Up to twelve, a value is its own height; once the tallest shown is over twelve, all
  scale so the tallest stands twelve rows. Anything played is at least one cell.
- **Infinity.** A run with no saved length stands by its score instead, against the best score shown.
  With no length saved at all, the lot's value is the best score. Gold marks the run the lot is
  named for: the longest run, where runs kept their length (the legend says "Your longest run"), and
  the best score otherwise. The longest run is always among the twelve shown.
- **Odyssey.** A three-star orb is `best`, the next orb to play is `last`. Gold is Odyssey's own hue,
  so there a cleared orb is a soft gold (50 %) and a three-star orb the full gold; the legend names
  "Three stars" once there is one. A chapter of
  more than twelve orbs (the sixth has fourteen) is eleven cells and a twelfth for the rest: lit when
  all of those are cleared, `last` when some are or the next orb is among them.
- **Versus.** The win with the most knockouts is `best` (the newer of two). The value counts every
  saved match, not only the twelve shown.
- **Stillfall.** A solve the bank no longer has is not counted. If the bank ever holds more than 144
  puzzles a cell stands for several: lit when all are solved, `last` when some are.
- **Sukha.** Times practised counts every sitting the log kept, finished or not (the log drops
  an unfinished sitting under a minute).
- **An empty lot** has one `off` cell per column, the value "—" and the unit "no games yet" (Single
  Player) or "not yet". While every lot is empty the skyline stands 5 rows, not 12.
- **Untrusted values.** Saved values can arrive through Steam Cloud: each is coerced to a finite,
  non-negative number, a cell state is one of the four names, and value, unit and label are written
  as text, never markup (audit SCORE-17).

### The tab bar

`#hs-tabs` is a `role="tablist"` of six `role="tab"` buttons (`.hs-tab.sk__lot`, static in
`index.html`); `skyline-view.js` fills each with its cells (`aria-hidden`), value, unit and its
accessible name ("Single Player: best score 18,420", "Versus: no matches yet"). The chosen lot is lit,
named in its hue, tinted (7 %) and marked with a 3 px line on the ground line; the others sit back
(cells at 58 %, 80 % under the pointer). Focus is the cream ring inside the lot, for keys and for a
controller. One tab stop; arrows, Home / End, Q / E and LB / RB move as before, and focus on a lot
now follows Q / E as it follows the arrows. The sheet opens on the running mode's lot, else the
menu's, else the lot shown last (online versus is the Versus lot; a mode with no lot changes nothing).
The saved data is read once each time the sheet opens (and again after an import or a Steam Cloud
retry); switching lots only draws another page.

- **Width.** The sheet is 60rem (960 px; it was 720). Six lots abreast need all of it: from 860 to
  980 px the cells are 6 px. Under 860 px the lots stand three by two and the facts two by two. On a
  phone the cells are 6 px (5 px under 375 px) with a 1 px gap, the numerals smaller, and a name or
  unit too long for its lot wraps while the lots' rows stay level (subgrid). The smallest lot, at
  360 px, is 100 x 176 px: far over a 44 px target.
- **Short windows.** Under 640 px of height, or with the lots three by two in anything but a tall
  window (a phone), the skyline and its page scroll as one (`.hs-scroll`), so the page is never
  squeezed under a skyline that will not move.
- **Whole pixels.** Cells and gaps are px, and the gap between columns that stand apart is rounded
  down to a whole pixel, so no cell blurs.
- **Motion.** Each time the sheet opens the columns rise left to right: 10 px and opacity,
  `--sb-dur-3`, `--sb-ease-lock`, 14 ms apart (`sb-sk-rise`, scoped to `#high-scores-modal.visible`;
  the last column lands after 1.4 s). The lot's tint and its cells' light fade on opacity alone. No
  script drives any of it; reduced motion drops the rise and the fades.
- **Colour.** The lots wear the modes' menu hues (`--sb-mode` in `keystone-menu.css`; a guard test
  holds them equal). Stillfall's is coral, as in the menu and its own HUD: the mode's identity, not a
  second primary action. Gold means "your best" in the game lots and Versus, and is Odyssey's hue.

### The six pages

Each page opens with one line that says what a column and a cell of its lot mean (`.hs-legend`, its
keys drawn as the lot's own cells), then four fact tiles, then its list: one tile with hairlines
between its rows.

| Lot | Facts | List |
|---|---|---|
| Single Player | Best score, Highest level, Games, Average | Top scores (10): level · lines, the date ("Today" in mint), Watch where a replay exists |
| Infinity | Best cascade, Longest run, Best score, Runs | Best runs (10): cascade · run length · lines |
| Stillfall | Solved, Remaining, Tiers open, Tiers complete | Tiers: the bank's twelve, each "n of m puzzles solved" and Complete / Open / Locked |
| Odyssey | Stars, Orbs, Chapters, Three stars | Chapters: orbs and stars, Complete / Up next. The journey's meter of cells left the page: the lot is that picture now |
| Sukha | Sessions practised, Days practised, Sessions completed, Time practised | Sessions: the catalogue's nine, each "Practised n times" (and how many completed, if fewer) with its last sitting |
| Versus | Matches, Wins, Knockouts, Most in a match | Latest matches (the lot's twelve, newest first): Win or Loss, knockouts · lines · minutes. No date: a match saves none |

Medal tiles are solid: gold, silver and bronze for the first three games; gold alone for a chapter or
tier complete and for the match with the most knockouts. An empty lot's page is a sentence, what a
column of it will be, and its mode's button where the menu has a card that can be played (Play, Begin
the journey, Choose a session, Find a match): from the main menu only, never over a game, and never
for online versus without Steam, where it says "Online matches you finish land here." A new player's
first lot says "Your first game lays the first column." Kept as before: the replay Watch buttons, the
Steam boards beside the list on the lots Steam ranks (Single Player, Infinity, Odyssey) with Import
local records, the Steam Cloud note under the facts, the "All modes" line in the foot.

### Where

| What | Where |
|---|---|
| The rules: saved data to six lots | `src/ui/records/skyline-model.js` (pure, `// @ts-check`) |
| Reading the stores, nothing written | `src/ui/records/records-data.js` (`loadRecordsData`, `stillfallRecords`, `sukhaRecords`, `versusRecords`, `skylineOf`) |
| Drawing the lots | `src/ui/records/skyline-view.js` (`skylineCellsHtml`, `paintSkyline`) |
| The six pages, their legends and empty states | `src/ui/records/records-view.js` |
| Opening, choosing a lot, keys | `src/ui/modals.js` (`renderRecordsTab`, `pickRecordsMode`, `canStartFromRecords`) |
| The lots' markup | `index.html` (`#high-scores-modal` only) |
| `.sk`, `.sk__lot`, `.sk__cells`, `.sk__col`, `sb-sk-rise`, `.hs-legend`, the restyled facts and list | `keystone-modals.css` |

### Against the mock

The mock drew its own sheet; the game keeps its shared one. What differs on purpose:

- The head is the shared sheet head (§1.5): the title is `--sb-fs-title` (30 px at this size, the
  mock's was 34), Close is the shared 40 px tile with its keycaps, and the side padding is
  `--sb-sheet-pad` (34 px, the mock's 32).
- The panel is solid, as every sheet's (§8); the mock's was 96 % opaque. Its light falls from the
  title's corner as in the mock.
- Type sizes are the scale's tokens and rem, the breakpoints em (§1.4); the pixels are the mock's.
- The lot's tint fades on a layer's opacity, not on its background colour (§1.7 animates opacity and
  transform only).
- Watch keeps the set's `play` glyph (the mock typed a ▸, which §1.8 rules out).
- Odyssey has eight chapters, not the mock's seven, and Sukha's nine columns stand 6 px apart, not 7,
  so they fit the lot.
- A new player's skyline is 5 rows (the brief's rule; the mock's empty frame kept 12).
- Records' tab bar no longer uses `.sb-tabs`: the guard for "every tab bar on `.sb-tabs`" now names
  the skyline as Records' own.

Three selectors for the old strip (`#high-scores-modal .hs-tabs`, twice, and `.hs-tab` under reduced
motion) are left in `keystone-settings.css`, where they match nothing or only help; they can go with
the next change to that file.

Checked with captures: each of the six lots chosen, a new player, one lot empty beside five played,
1280 x 720, 1024 x 768, 900 x 700, 820 x 1180, 390 x 844 and 360 x 740, reduced motion, keyboard focus
on a lot, a controller (RB with focus on a lot, the pad hints), the rise as six frames stepped to
exact times, the Steam boards (the capability shown in a browser) and the Steam Cloud note. Tests:
`skyline-model.test.js` (every rule above: nothing saved, one game, a hundred, the best outside the
twelve, a level over twelve, runs with no length, NaN and strings, a bank over 144, a chapter of
fourteen), `skyline-view.test.js`, `records-view.test.js` (the six pages and their data readers),
`high-scores-modal-records.test.js` (which lot it opens on, one read per opening, Q / E round the
six, focus following, the empty lots' buttons), `records-under-settings.test.js`, and a block in
`keystone-ui-guards.test.js` (the tablist, the menu's hues, the chosen lot and the focus ring, no
blur, only opacity and transform, reduced motion, the widths, the pure model).

Open: no real controller was used (a simulated pad); the Electron build and Steam itself were not run
(the boards were shown by setting the capability in a browser); large browser text (24 / 32 px) was
not captured.
