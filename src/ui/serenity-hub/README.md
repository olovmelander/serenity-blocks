# Serenity Hub

The sheet that holds everything around a calm game: the world you play in (themes), what
you hear (music), rhythms to follow (breathing worlds) and guided journeys (Sukha sessions).
It opens over Serenity mode (H, Y on a pad, or the lotus tile) and from the main menu.

The visual language is **Keystone** — see
[docs/MENU_UI_OVERHAUL_2026-10.md](../../../docs/MENU_UI_OVERHAUL_2026-10.md) for the
tokens and primitives (`.sb-panel`, `.sb-key`, `.sb-btn`, `.sb-kbd`, `.sb-hints`, `.sb-chip`,
`.sb-meter`, `.sb-toggle`). Breathing content follows
[docs/BREATHING_OVERHAUL_2026-10.md](../../../docs/BREATHING_OVERHAUL_2026-10.md) and
[docs/SUKHA_SESSIONS_2026-10.md](../../../docs/SUKHA_SESSIONS_2026-10.md).

## Files

| File | Role |
|------|------|
| `SerenityHub.js` | The sheet: lotus tile, Sukha sessions tile, backdrop, header, tab strip, footer hints, open/close, keyboard and gamepad routing, the controls overlay (`/` or Select). |
| `ThemesTab.js` | The library of worlds: the grid of art cards, labelled search, category chips, Random theme, thumbnail hydration, Tornado's live controls. |
| `ThemeCollectionView.js` | What the collection adds to the Themes tab: the featured world and its action bar, the heading with the count and the progress tiles, the All / Collected / To discover filter. |
| `theme-card-interactions.js` | Pointer spotlight on theme cards (writes `--mx` / `--my`). |
| `theme-thumbnail-manifest.js` | Resolves bundled theme thumbnails (the Themes cards, the featured world, the Music tab's artwork). |
| `MusicTab.js` | Now playing with its world's artwork, seek slider, transport, volume sliders, the soundtrack with a thumbnail on every row. |
| `MusicCollectionView.js` | Which songs are yours (a song comes with its theme) and the panel for one that is not. |
| `BreathingTab.js` | The twelve breathing worlds and the guide's settings. |
| `SessionsTab.js` | The Sukha catalogue and its full-screen flow (prepare, countdown, complete). |
| `hub-scroll-utils.js` | Wheel / gamepad scrolling of the shared `.hub-tab-content` scroller. |
| `serenity-drift-panel.js` | The Themes tab's "Serenity Mode" panel: Drift and Rest as pills. Shown only while Serenity Mode runs (it asks the mode's `ui`). |

`SerenityMode.js` creates the hub for the mode; `main.js` (`initializeGlobalSerenityHub`)
creates a shared one for the menu and other modes with a small `deps` wrapper.

Serenity Mode's own chrome (the world bar with the theme arrows, Drift, Rest, notices, touching
the world, the wake lock, the media keys) lives beside the Hub in `src/ui/serenity-mode/`; see
[docs/SERENITY_MODE_DRIFT_2026-10.md](../../../docs/SERENITY_MODE_DRIFT_2026-10.md).

## Sheet structure

```
.serenity-hub-backdrop                 solid night scrim, data-wheel-lock
#serenity-hub-panel.serenity-hub       role=dialog aria-modal, data-tab=<current tab>
  header.hub-panel-header
    .hub-eyebrow                       "Breathe · …", follows the tab
    h2#hub-title                       "Serenity Hub" (focused on open)
    button.hub-close-btn               "Close" + Esc / B keycaps
  nav.hub-tabs[role=tablist]           #hub-tab-<id>, roving tabindex
  .hub-tab-content                     the one scroller (is-scrolling mode, lazy panels)
    #tab-<id>.tab-panel[role=tabpanel] aria-labelledby="hub-tab-<id>"
  footer.hub-footer > ul.sb-hints      input hints (keyboard or pad by body class)
```

Tab ids are `themes`, `music`, `breathing`, `sessions` (see `HUB_TABS`). Each tab module
builds its content on first use; `switchTab()` remembers each tab's scroll position.

The `.serenity-hub` class is load-bearing: SerenityMode ignores clicks inside it (the
sheet, the lotus and Sukha tiles, the controls overlay). Keep it on anything new that floats
over the game.

## Themes tab

The Breathing tab's shape, for sixty-one worlds:

```
.themes-lib
  section.themes-lib__hero            the featured world: the theme that is on, or one you look at
    .themes-lib__hero-art > __hero-pic   its artwork (and the "Not collected yet" seal)
    .themes-lib__hero-body               eyebrow, h3#theme-detail-title, words, song, route note
  .themes-lib__bar                    its actions; sticky, so it stays while the grid scrolls
    [data-collection-apply]              "Use this theme" / "Current theme"
    [data-collection-explore]            "Continue Odyssey" for a world not collected yet
    p.themes-lib__line[role=status]      which world, where it stands, "Theme applied."
    #random-theme-btn
  #theme-params                       Tornado's live controls, only while Tornado is on
  section.themes-lib__browse
    h3.themes-lib__heading               "Worlds  15 of 61 collected · …"
    .theme-collection__progress          one tile for every world, collected ones lit
    .themes-toolbar                      search + collection filter, then the category chips
    #themes-grid > .theme-card           art, name, one line (its group, or "Odyssey orb 41")
```

- **Choosing shows, the bar uses.** Pressing a card puts its world in the featured spot and
  nothing else: no theme is switched and no renderer loads. "Use this theme" applies a
  collected world; pressing the chosen card again does the same (a double click, a second
  Enter, a second A), and the card says so ("Press again to use"). A world not collected yet
  shows the orb that brings it home and "Continue Odyssey".
- **Nothing moves.** The list keeps its scroll position and focus stays on the card; the
  bar is the part that stays in reach. Cards and filters carry a `scroll-margin-top` so focus
  never lands under it (not `scroll-padding` on the scroller: that makes the browser treat
  the stuck bar as out of view and drag the page up when its buttons take focus).
  `ThemesTab.holdGridPlace()` takes up a change in the featured world's height while it is
  scrolled out of sight, for browsers without scroll anchoring.
- **Card states** are separate: `.active` + `aria-current` is the theme that is on
  ("Current"), `aria-pressed` is the one in the featured spot, `.is-new` and `.is-locked` come
  from the collection. `updateThemeSelection()` touches only the cards whose state changed.
- **Artwork.** Themes have one picture, a round 512 px icon. Cards, the featured world and
  the Music tab all show it cropped to a rectangle that sits inside the circle (the image is
  as wide as the frame's diagonal: 118% for a 16:10 frame, `hypot(100cqw, 100cqh)` where the
  frame's shape varies).

The Music tab uses the same artwork: `MusicTab.getTrackArt()` maps a track to its theme's
icon for the playing track's panel and for each row's thumbnail.

## Input

| Keyboard | Pad | Action |
|----------|-----|--------|
| H | View | Open or close the Hub |
| / | Y | Serenity controls while in Serenity Mode |
| Q / E anywhere in the Hub; ← → on a tab, Home / End on a tab | LB / RB (whatever Serenity binds there); D-pad ← → on a tab | Switch tabs |
| Tab | D-pad | Move between controls |
| Enter / Space | A | Choose |
| Esc | B | Close (in search, Esc first clears the text; in Music, it first closes a song's panel) |
| Enter / A again on the chosen theme card | | Use that theme |
| ← → / Page Up / Page Down / Home / End on the seek bar | | Seek 5 s / 30 s / to either end |

The Hub opens with focus on its open tab, so the focus ring shows at once (the dialog is named by
its title through `aria-labelledby`).

While the search field has focus, typed letters stay in the field (Serenity's single-key
shortcuts are not fired). While the Hub is open it owns the keyboard: of Serenity's own keys only
H, F and / reach the mode, and Q / E are always the Hub's tabs (E does not also open the effects
tray). Bindings for the controls overlay come from
`settings.serenityKeyBindings` / `serenityGamepadBindings` over `DEFAULT_*_BINDINGS` (the
keyboard defaults are `DEFAULT_SETTINGS.serenityKeyBindings` in `src/core/constants.js`).

In Serenity Mode the closed Hub leaves the D-pad and arrows to the theme or guide.
Space or X starts and ends a practice. E opens Effects. Moving the left stick highlights
Effects on the dock, where A opens the tray. The stick or D-pad moves within it and B closes
it. The Controls card reads the active input, captures its own keys and stays up until
dismissed. See the [full table](../../../docs/SERENITY_MODE_DRIFT_2026-10.md#keys).

## Styles

| Sheet | Scope |
|-------|-------|
| `public/styles/keystone-hub.css` | The sheet, Themes, Music, Sukha tile, controls overlay, responsive, reduced motion. Loaded after `keystone.css` and `keystone-menu.css`. |
| `public/styles/breathing-library.css` | Breathing tab (`.breath-lib`). |
| `public/styles/breathwork-sessions.css` | Sukha catalogue and `.sukha-flow`. |
| `public/styles/breathing-guide.css` | The guide's DOM chrome (`#breathing-guide`). |
| `public/styles/serenity-hub.css` | Floating icons only (lotus, records, replays, navigator). |

Rules stay scoped under `#serenity-hub-panel`, `.sukha-flow` or `#breathing-guide`; do not add
bare generic class rules (`.progress-fill`, `.section-title`, …) — they leak onto other
screens. No `backdrop-filter`; motion is transform / opacity only, and everything has a
`prefers-reduced-motion` path. Give controls the cream `:focus-visible` outline; the shared focus ring
(`src/ui/keystone/focus-ring.js`) draws the same ring for a controller, and for a control
without an outline. Mark a control `data-focus-ring="none"` only when the ring looks wrong
on it.

## Performance

- Panels render lazily; theme thumbnails hydrate through an IntersectionObserver rooted on
  `.hub-tab-content` (first visible row eagerly). The soundtrack's row thumbnails load lazily
  on the web and at once in a packaged build.
- Theme cards use `content-visibility: auto`.
- While the content scrolls, `.is-scrolling` on the panel pauses hover and spotlight work.
- Filtering updates existing cards in place (`applyThemeCardFilter`).

## Tests

`tests/unit/serenity-hub-performance.test.js`, `serenity-hub-hidden-work.test.js`,
`music-tab-lifecycle.test.js`, `theme-selection-event-isolation.test.js`,
`breathing-library.test.js`, `breathwork-sessions-presentation.test.js`,
`sukha-session-entry.test.js`, `breathing-guide.test.js`, `menu-coverage.test.js`.

## Adding a tab

1. Add an entry to `HUB_TABS` in `SerenityHub.js` (id, label, eyebrow, icon).
2. Create `<Name>Tab.js` with `constructor(hub)`, `render()` returning markup, and
   `destroy()`; build it in `loadTabContent()` and clean it up in `destroy()`.
3. Give the tab a hue in `keystone-hub.css` (`#serenity-hub-panel[data-tab='<id>']`).
4. Verify at 1600×900 and 390×844 before calling it done.
