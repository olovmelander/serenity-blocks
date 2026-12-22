# Serenity Hub

The Hub connects the world you play in, its soundtrack, twelve breathing worlds and guided Sukha sessions.
Open it from the main menu, with H or View, or with the lotus tile in Serenity mode.

See the [Keystone guide](../../../docs/keystone/guide.md) for the visual language,
the [coverage tracker](../../../docs/keystone/coverage.md) for verification and
[the component specimen](../../../tools/keystone/index.html) for the Hub artwork and controls.
Breathing content follows
[docs/BREATHING_OVERHAUL_2026-10.md](../../../docs/BREATHING_OVERHAUL_2026-10.md) and
[docs/SUKHA_SESSIONS_2026-10.md](../../../docs/SUKHA_SESSIONS_2026-10.md).

## Files

| File | Role |
|------|------|
| `SerenityHub.js` | Full-screen dialog, lotus and Sukha tiles, navigation, input routing, footer hints and controls overlay. |
| `ThemesTab.js` | Worlds grid, search, categories, random selection, thumbnails and live controls for Tornado. |
| `ThemeCollectionView.js` | Preview, apply, full view, progress ridge, next discovery, soundtrack link and ownership filters. |
| `theme-card-interactions.js` | Pointer spotlight on theme cards (writes `--mx` / `--my`). |
| `theme-thumbnail-manifest.js` | Resolves bundled theme thumbnails (the Themes cards, the featured world, the Music tab's artwork). |
| `MusicTab.js` | Now playing with its world's artwork, seek slider, transport, volume sliders, the soundtrack with a thumbnail on every row. |
| `MusicCollectionView.js` | Which songs are yours (a song comes with its theme) and the panel for one that is not. |
| `BreathingTab.js` | The twelve breathing worlds and the guide's settings. |
| `SessionsTab.js` | The Sukha catalogue and its full-screen flow (prepare, countdown, complete). |
| `hub-scenes.js` | Shared scenery, crest, active tab and collection progress. |
| `hub-score.js` | Music response, breath cycle and Sukha stage drawing. |
| `world-lines.js` | An observation and focal position for each landscape. |
| `world-favorites.js` | Device-local bookmarks, independent of collection progress. |
| `hub-scroll-utils.js` | Wheel / gamepad scrolling of the shared `.hub-tab-content` scroller. |
| `serenity-drift-panel.js` | The Themes tab's "Serenity Mode" panel: Drift and Rest as pills. Shown only while Serenity Mode runs (it asks the mode's `ui`). |

`main.js` creates the shared Hub in `initializeGlobalSerenityHub()`.
`SerenityMode.js` reuses it and changes the active mode with `setMode()`.
An isolated Serenity Mode without a global app can create its own instance.

Serenity Mode's own chrome (the world bar with the theme arrows, Drift, Rest, notices, touching
the world, the wake lock, the media keys) lives beside the Hub in `src/ui/serenity-mode/`; see
[docs/SERENITY_MODE_DRIFT_2026-10.md](../../../docs/SERENITY_MODE_DRIFT_2026-10.md).

## Full-screen Hub

`#serenity-hub-panel` remains the modal dialog. Keep the `.serenity-hub` class so that the underlying mode ignores its clicks. The header includes the title, controls, close and a roving tablist. The tab IDs are unchanged. The theme tab reads Worlds.

`hub-scenes.js` owns the two still layers, the lotus, tab wake and collection ridge. The shell opens with focus on its current tab and gives the active panel a single scroll container. In desktop layouts the left page stays pinned. If enlarged text or a safety note overflows that page, wheel and keyboard input must still reach its final control. The narrow layout returns to the chosen subject on selection.

World cards are previews. Only Use this theme or selecting an available preview twice commits it. The Full view button keeps the same lead and lets the player step through the currently filtered worlds. Hide details gives the image the entire window. The same button covers the image for a tap or key press to restore the controls. Escape or B brings the shelves back. The Soundtrack button reveals the matching song without playing it. The icon crops still come from the theme registry. Keep one 2560 × 1440 capture in `public/assets/hub-worlds` per world and a matching focal position in `hub-scenes.js`. A stale decode cannot replace a more recent selection.

`hub-score.js` draws a three-band response using the existing music clock, a flower with the real cycle durations and a map of guided stages. The Music panel follows the audible track and labels any pending track separately. The breathing preview stays still for locked and strong techniques. See `docs/keystone/guide.md` and `tests/unit/hub-scenes.test.js`.

## Input

| Keyboard | Pad | Action |
|----------|-----|--------|
| H | View | Open or close the Hub |
| / | | Search worlds or music on those tabs |
| ← → in Full view | D-pad ← → | Browse the visible collection without applying a world |
| / | Y | Serenity controls when search does not own the shortcut |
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
| `public/styles/keystone-hub.css` | Full-screen layout, Worlds, Music, Sukha tile, controls overlay, responsive, reduced motion. Loaded after `keystone.css` and `keystone-menu.css`. |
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

- When the menu is idle, `prepareWorlds()` can build the inactive collection, decode the selected still
  and request six small inventory images. A one-shot observer checks the next twelve for any others near the viewport. It must leave the mode, focus, active collection and music alone.
  Once the still is ready, the inert panel paints briefly beneath the opaque menu. Opening it cancels
  that step. Keep the menu cover above this layer and keep the closed dialog out of the focus order.
  Other panels render lazily. Theme thumbnails hydrate through an IntersectionObserver rooted on
  `.hub-tab-content` in the browser and in packaged Electron. Observe each card because the image inside a skipped card may not have a layout box. The soundtrack's row thumbnails load lazily
  on the web and at once in a packaged build.
- A pending initial renderer warmup waits while the Hub is open. A short return to the menu
  leaves it pending. Teardown or entering a mode before the timer expires cancels it.
- Theme cards use `content-visibility: auto`.
- While the content scrolls, `.is-scrolling` on the panel pauses hover and spotlight work.
- Filtering updates existing cards in place (`applyThemeCardFilter`).

## Tests

`tests/unit/serenity-hub-performance.test.js`, `serenity-hub-hidden-work.test.js`,
`hub-entry.test.js`, `hub-scenes.test.js`, `music-tab-lifecycle.test.js`, `theme-selection-event-isolation.test.js`,
`breathing-library.test.js`, `breathwork-sessions-presentation.test.js`,
`sukha-session-entry.test.js`, `breathing-guide.test.js`, `menu-coverage.test.js`.

## Adding a tab

1. Add an entry to `HUB_TABS` in `SerenityHub.js` (id, label, eyebrow, icon).
2. Create `<Name>Tab.js` with `constructor(hub)`, `render()` returning markup, and
   `destroy()`; build it in `loadTabContent()` and clean it up in `destroy()`.
3. Give the tab a hue in `keystone-hub.css` (`#serenity-hub-panel[data-tab='<id>']`).
4. Verify at 1600×900 and 390×844 before calling it done.
