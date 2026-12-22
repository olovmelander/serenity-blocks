# Keystone • The waterline

The well is a dark, open place. An object settles into it, fills a space and leaves a line behind. Use that sequence to explain selection and commitment. Leave the game’s tempo to the player.

## Why this direction

The gallery contains three early menu and HUD pairs. They use historical images and illustrative scores. The current menu uses new captures.

- **A · Cut paper.** Eight names in reading order, a single navigation direction and a score alongside the well. This was the easiest to navigate in grayscale. The pale column pulled attention away from the world. The stepped cuts on individual controls looked like rendering errors at small sizes.
- **B · Cadence.** A row across the foot and a hard timing bar over the well. Fast to scan in a short session. Labels became tiny across eight columns, selection and action were far apart and the bar pulled the eye above the queue.
- **C · Orbit.** An aperture around the view and a round ledger. The most inviting image for breathing. Two separate lists made the direction to the next item ambiguous and pushed the numbers into a narrow column.

I kept the vertical navigation from A and compared three softer treatments in play. A light selected row was quick to spot but drew attention away from Play. A wash without edges lost its shape at a distance. The final row combines an even edge with a wake that reads in silhouette. On the well the geometry follows lines, scores and the current objective. The screen needs a single picture at rest, with a temporary second picture during a switch. Side lighting is limited to the visible margins of wide screens.

## A second comparison at the well

The first redesign let the landscape almost fill the menu. Hiding the logo exposed its weakness. The ocean said little about what a player would do. Repeating the wave over every heading gave unrelated activities the same emphasis. The new studies in **Position studies** use the first redesign as their starting point.

| Composition | What survived the comparison |
|---|---|
| Well above the explanation, level and score on opposite sides | Clear silhouette in grayscale. The action moved too far down on short screens. A glance between score and level crossed both the board and the subject of Forest. |
| A horizontal line of pieces, score strip at the floor | Quick to read. A row alone lost the sense of falling and occupied the place where a player watches for a clear. |
| Well sharing the horizon, level arc beside the score | The action sits under the explanation. The falling piece and its outlined space line up even in grayscale. The dial keeps each number near the well and leaves the owl and the landing visible. |

A T in the Single Player illustration closes two lines. When they vanish, the left and right banks drop three places to complete a third line. The illustration returns to its starting pose and stays there. It uses the same outline tracer as the Stillfall supply. A single gradient and a fine rim follow each whole silhouette. The shadow reuses the falling piece’s outline. The two clear boundaries cut across existing silhouettes so each remaining piece keeps its lighting as it falls. Gameplay still draws its own pieces. The positions in Infinity, Stillfall and Versus describe a climb, the opening puzzle and opposing stacks. Each has a test for a clear path to its resting place. Serenity and Sukha leave the scene open.

The chapter route rises from the bottom. Each ring has one bead per orb, in registry order from noon clockwise. The amber chapter follows the saved level, the filled beads mark cleared orbs. The numbers and light distinguish the current stop without color. Continue still goes to the playable map. Records uses the same progress on a linear scale.

## Three rules

1. **Let the world meet the well.** At home the horizon and list meet across a soft fade. Keep the text opaque. A warm primary action under the horizon tells the player what happens next. Use a dark ground for reading and a plain well for play. A world can tint labels and the board edge. Leave warning copy and binding names on stable surfaces.
2. **Carry identity through the smallest marks.** A small wave and a bead mark the current destination. The focus outline follows input independently. In Versus, a rounded rectangle, circle, curved hexagon and shield follow P1 through P4 from setup to the wells. Keep the numbers. Odyssey uses one flag from goal to debrief. Reserve stars for earned goals. Avoid attaching marks to every field.
3. **Leave a row behind.** A change of selection sends the small wake forward and brings the world to rest. A counted cell compresses to a baseline to show elapsed time. On pause four small lights fill and empty with the breath. Reduced motion keeps the current state visible without travel. Voice, practice and photosensitivity timings stay independent of these effects.

## Production vocabulary

| Use | Contract |
|---|---|
| Ground | Deep water #06181e, solid reading surface #0c252c, raised #1b3c40. Use the actual image at the top and a stable reading ground at the bottom. Avoid live backdrop blur. |
| Text | #fff6dd, secondary #c5d6cd, quiet #abc2bd. Ink #0c3034 on paper #f5ebd2. Amber #ffbe65 with #162e2c is reserved for commitment. Attach text or shape to state colors. |
| Type | Fraunces variable, typically 560, for destination names, ceremonies and the main voice. Manrope for reading, controls and tabular digits. Use system monospace for code. Preserve original standalone branding and platform marks. |
| Layout | Start at 4 px. Use 8, 12, 16, 24 and 32 px intervals. Readable surfaces align header, tabs and body to one inset. Short landscape windows retain the two columns down to 48 em wide and 23 em tall. Below either threshold the home screen becomes a scrollable illustrated list. The board remains authoritative for HUD size. |
| Curves | Use the five radius tokens at 6, 10, 14, 18 and 24 px. Use even corners for keycaps, controls, grouped rows, reading panels and sheets. Let an edge run straight only where it joins another surface. Keep piece silhouettes, the open well and the earned skyline literal. |
| Icons | Draw on 24 units with 1.8-unit round-ended lines and cut solids. Open the smallest counters at 16 px. The library has 115 drawings under 116 names. Cycle and Refresh share one mark. Give icon-only buttons their own accessible names. Keep decorations hidden from screen readers. Static copies must match the canonical inner paths. |
| Input | Up and down select a destination. Confirm launches. Escape from the home screen opens Settings. In play it pauses. The Settings sheet returns focus to its opener on the pause plate. Keep nested dialogs in charge of escape and repeats. |
| Hub | Keep the subject in view while the library scrolls. A first press previews, a second press on an available world applies it. Full view uses the current filters. A bookmark stays on this device and grants no ownership. Slash selects search on Worlds and Music. Escape steps out of the preview, song detail or search first. |
| Motion | Reuse the lock ease. Keep menu art handoff at 360 ms, animate translation and opacity, and stop pointer work when hidden. The system preference and the game preference both suppress travel. Flash protection remains a separate setting. |

## Reading a board

- **Single Player.** Each of fifteen notches is one line. The game supplies the fraction and the exact count below the arc. On portrait and very short displays the same data goes to a compact strip. Murmuration keeps its horizontal composition. Keep the numbers clear of the active cells. The next queue is one continuous shelf with a keyed rim. Its first piece has a separate seat.
- **Infinity and Stillfall.** The summit, flag and horizontal height marks sit behind the climb. Keep the ruler on the opposite side of the well. Stillfall has a placement diagram and the real supply in the order the pieces appear. The puzzle waits for input.
- **Versus.** Seat, name, live place and deciding score share the space over the queue. Divide small goals into one place per point up to twenty. Use a continuous fill for larger targets, converting thousands to points just once. Time and endless play have no count target. The number remains readable when the meter is empty. A local team shares its goal.
- **Materials.** Reserve the small wake for the active menu item and the introduction. The Hub carries a folded lotus and star. Its line changes from a collection count to a live score, then a breath and a path through practice. Settings gets tuning pins, Versus gets two crossing flights, Replays gets a rotation sequence. Small sheets shed the illustration first.

## Building and inspecting

Run the development server from this checkout and open `/tools/keystone/`. This page imports the game’s real CSS and icon functions. Its controls switch positions, animation time, grounds, captions and icon scale. The timeline samples the live CSS animations. It hides when reduced motion disables them. `node tools/keystone/inventory.mjs` regenerates [icon ownership](icons.md). The local icon studies in artifacts/drawings.html compare seven sets of sketches with the final paths. The [field review](coverage.md) distinguishes interactive tests, disposable simulations and code inspection. The local review viewer at `artifacts/index.html` and the standalone specimen at `artifacts/specimen.html` stay outside production.

## Menu art recipe

Capture individual current worlds at 1600 × 840. Save full-frame sRGB WebP at quality 84. Each row is an isolated session. No gameplay, old UI or lettering is baked into the picture. The Sukha poster comes from the current practice library. Use `playground.html?hud=0&orbit=0&maxFps=24&quality=High&effect=` followed by the entry below. The historical menu-art script stages old HUD compositions and is unsuitable for these plates.

| Plate | Scene |
|---|---|
| Single | `luminous-tides&t=17&night=1.2` |
| Infinity | `himalayan-peak&t=24` |
| Stillfall | `geode&t=14` |
| Local | `fall&t=11` |
| Online | `chromadelic-highway&t=18` |
| Serenity | `ice-temple&t=24` |
| Odyssey 1 | Isolated in-game Earth Core at entry, `odysseyCaptureChapters=1&odysseyHideLevelNodes=1&odysseyDisableBackgroundLoading=1`, chapter capture overlay suppression |
| Odyssey 2 | `odyssey-world&seat=8&t=13` |
| Odyssey 3 | `odyssey-world&seat=18&islandLife=1&t=12` |
| Odyssey 4 | `odyssey-world&seat=23&mountainLife=1&summit=1&t=14` |
| Odyssey 5 | `odyssey-world&seat=30&planet=1&t=18` |
| Odyssey 6 | `ch6-cosmic-expanse&spaceT=0.45&t=8` |
| Odyssey 7 | `ch7-fall&t=8&fallT=0.25` |
| Odyssey 8 | `ch8-neon&t=9&cityT=0.5` |

## Serenity Hub

Keep the live game behind one full-screen surface. The shared scene holds the last decoded picture until a new one is ready. Use the landscape for the selected world, the audible song’s world, the chosen breathing poster or the opening stage of a guided session. Keep the existing engine idle during preview. Only applying a theme asks it to change the world.

- **Worlds** gives each of the 63 scenes one short observation. The ridge lights a mark for each collected world. Its shortcut previews the first uncollected Odyssey orb. The adventure still opens through the existing guarded route. Full view walks the visible collection in both directions. The player's current world stays marked. Soundtrack reveals a specific song and leaves playback alone.
- **Music** places the playhead on a score drawn from the bass, middle and treble energy already available to the game. The score is a visual response to the present sound. Its horizontal position is the real seek time. During a crossfade the incoming song is identified as Selected. The picture and title follow the audible song. Keep that distinction during any future player changes.
- **Breathing** divides a cycle into the durations supplied by the practice catalogue. The flower rises, holds and settles in time with the phase marks. Locked and strong exercises retain a static diagram. The guide and all acknowledgements stay with the existing practice code.
- **Sukha** draws the relative length of every stage. Rounds have the highest crests. Retentions and quiet intervals sit lower. Focus or hover to inspect, then prepare an open session. A closed session shows its exact Odyssey and practice requirements.
- **Space and light**. The panorama fades into an ink ground on the right. Tall windows leave the selected subject in place while the shelf scrolls. In compact layouts selection brings the subject back into view. Check the brightest skies, longest names, four phases, long safety text and short viewports together. Keep the Back action and manual playback controls reachable when motion is reduced.

Landscape stills are from the game's own Serenity renderer. Every scene has a dedicated 2560 × 1440 High capture. In Full view, Hide details removes the entire overlay. Use the arrows to keep exploring or tap anywhere to restore the controls. Check the brightest and darkest frames with and without the legends. Keep one JPEG named for each theme ID in `public/assets/hub-worlds` with its focal position and observation together in `WORLD_SCENES` in `world-lines.js`. Center the subject in a tall crop and protect the horizon in a wide one. The library thumbnails remain the existing small inventory art. A catalogue coverage test guards the pairing, dimensions and framing. The full-screen comparison in `artifacts/landscapes.html` lets the reviewer move a divider between the original and the new capture. Use the same ID on both sides. The timing of light, weather and moving subjects may differ.

The inactive Hub paints once below the opaque menu after its reveal. Keep it inert and allow an immediate press to interrupt that work. Observe the outer thumbnail cards in both Electron and the browser. Body-wide selectors that watch the inline style attribute turn a single cursor move into a page-wide style update. Use an explicit state such as the replay bar’s `data-replay-open` instead.

Fade the Hub as a single sheet and lift the short preview. Keep the scrolling collection in place, with painting limited to its viewport. Leave the footer for input hints. The repeated vector waterline caused extra work during the first fade on the desktop renderer. Keep the wordmark on its layer during the change from the main menu. The pointer uses a cream center, a dark keyline and a second ring over imagery. Its particles draw in a small area around the pointer. The background game defers its first renderer build while a player is browsing the Hub.
