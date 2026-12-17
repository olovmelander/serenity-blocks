# Odyssey interface review · 17 December 2026

**Make the map the place to travel, the Chapter Atlas the place to plan, and the board the place to play.** Let the same landscape, orb portrait and star shapes tell the player how those three views connect. Give the live world the largest share of the screen.

The local build includes the map controls, compact orb card, Atlas wording, in-level HUD and pause menu. The remaining items are recommendations. Use the screenshot viewer to compare the previous screens with the running build.

[Open the screenshot comparison locally](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/index.html). The review images live in the local `artifacts/odyssey-ui-2026-12-17` folder, outside the shipped game.

The [orb selection study](ODYSSEY_ORB_CARD_REVIEW_2026-12-17.md) explores a smaller default card and gives the results of the follow-up audit. Its [interactive preview](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#30-proposed) is separate from the playable build.

## What to improve first

| Priority | Where the player loses time or attention | Design decision | Status |
| --- | --- | --- | --- |
| 1 | On the map, the old chapter counter described the save while the mountain in view was in a different chapter. The meter looked interactive. The shortcut back was hidden. | Name the chapter in view. Put eight destinations and one illustrated return button beside the totals. | Implemented |
| 2 | In a level, the goal competes with rules, star conditions and the bonus list. On Nimbus Veil the same two choices appeared twice. | Make the goal and its live count the first read. State each bonus once and show how it earns a star. | [Implemented · HUD](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/index.html#hud-now) |
| 3 | The pause menu repeated the world in another corner and hid the run details. | Put the chapter art, orb name, goal progress and time together over Resume. | [Implemented · Pause](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/index.html#pause-now) |
| 4 | After a win or loss, several pieces of information arrive together. The reason for the result matters more than a full run summary. | Show what changed, one useful next step and one primary action. | Proposed |
| 5 | Briefings, charms, settings and the Atlas all offer ways to interrupt travel. | Give each screen a clear way back and preserve the player's place and input focus. | Proposed, with Atlas wording updated |

## Map and Chapter Atlas

The reported case is a useful acceptance test. With eight orbs cleared, the camera can be above the mountain in **Chapter 5 · Sky** while **Current orb 9 · Tarn of Wisps** is waiting in Deep Ocean. Both statements should be visible at once. Neither scrolling nor inspecting a locked destination should move the player's progress.

- **Where am I?** The chapter label over the wordmark follows the camera. A ring and diamond pick out that chapter among the numbered stops. The stars, cleared orbs and thin progress meter still describe the whole save.
- **Where can I go?** Press a chapter number to visit its first orb. In the current route those are 1, 6, 11, 19, 27, 35, 49 and 57. Hover or keyboard focus reveals its Atlas picture, name, stars and destination. A lock means preview only. A tap travels directly.
- **Where do I continue?** The illustrated Current orb button, End and controller X return to the same destination as the Atlas's Next marker. In a regular run this is the latest playable orb. The saved journey also handles gaps in older saves and ends at **Final orb 60**. Browsing, replaying and previewing never choose a new return destination.
- **How do I play?** Travel only selects. Play, Enter or A starts an open orb. During header or arrow travel the old card becomes inactive until the new selection settles. A second destination can interrupt the first trip. The previous arrival cannot reactivate a stale card.
- **How do I enjoy the world?** View map leaves the portrait and Play visible. Details restores the full card. This choice carries across orb selections. Put the lock explanation, goal and stars before the story and tips. Keep Play outside the scrolling content.
- **When do I use Chapters?** Use the Atlas to compare routes, choose an individual orb or read rewards. Keep its illustrated chapter rail, luminous route and separate Play and Show on the map actions. “In progress” describes the saved chapter even when the map is looking elsewhere.

Left and right step between orbs. Up and down step between chapter starts. The D-pad and left stick follow the same directions. Y opens the charm guide. These shortcuts belong to the map and yield to open menus and briefings.

## Gameplay HUD and pause menu

### Playing an orb

The landscape above the orb name comes from the same Atlas print as the map. The glass uses chapter colours while the small labels keep the active world's accent. Beside the goal is its live count. A score with long figures takes a full row. Duels show a head-to-head score, round, incoming lines and a separate rival board. The rival's incoming count sits on the dark plate above its next pieces so it remains visible over bright skies.

- **Star progress** follows the exact tier targets. On Nimbus Veil the second star shows the 3-wave chain count. The third needs those two stars and one of the bonuses beneath it. The HUD only abbreviates this way when the extra condition really is one bonus. A higher score or number of cascades stays explicit.
- **Star deadlines** count down independently of failure. Of 60 orbs, 25 have timed stars and 17 of those have no failure clock. On Mirror of Stars the time beside each star can expire while the main goal remains attainable. Long Breath extends the level limit, leaving the star deadlines intact.
- **Bonuses** distinguish “On track”, “Achieved” and “Missed”. Sixteen orbs start with a piece or single-line constraint already satisfied. These conditions can still be lost, so they only receive a checkmark at the end. On Nimbus Veil, passing the 70-piece limit leaves the 4-wave option available. The final stars still come from the game rules.
- **Small displays** use a tighter header and scoreboard. The portrait phone dock has Rules, Stars and Charms buttons beneath the main goal and clock. The charm page appears when there is a usable or previously used inventory. The short-screen fallback still permits scrolling.
- **Focus HUD** is available during play from Pause. It hides the star list, bonuses and expandable guide. It retains rules, active warnings, counters, charms, rival information and Finish. The choice carries over to retries and other orbs on the same Odyssey mode instance. It adds no save data.

### Pausing and returning

Pause shows the chapter, orb, progress and current clock from the live HUD. The artwork replaces the separate world badge. Resume remains first. Opening Settings and returning keeps the run paused. During a victory lap, Finish orb replaces the two routes that both banked the result. It uses the same finish handler.

On the map, the menu names the current playable orb and offers Back to the map and Chapters. The menu no longer makes a claim about whether progress was saved. The existing save notices and the confirmation before starting a new journey remain in place.

## Recommendations for the next pass

### Rewards, setbacks and first light

Keep the existing earned stars, per-goal explanation and measured shortfall in results. Use the same order and star shapes as the live HUD. Show the newly unlocked theme or song under the result, with details available on demand. Prioritize the next playable orb, and keep Retry and Map easy to find. Preserve the existing save warning whenever a write fails.

On a loss keep the progress comparison, one useful tip and Retry. A gifted charm belongs beside the tip with its name and effect. On the final clear let the spire ignition, memories and First Light play without another competing panel. Give control back through the existing finale actions and leave the last orb easy to revisit.

### Arrivals and helpers

Keep the opening camera and the first view of each chapter clear of extra prompts. Show the name over the world, then let the briefing explain the next action. Preserve the chapter stops that wait for confirmation even with automatic progression enabled. Use the orb portrait again when the briefing gives way to the map.

Use the same charm artwork, name, key and remaining count in the bag, guide and HUD. The guide should answer what a charm does and when it can be used. On return restore the selected orb and the previous Details or View map choice. Keep the global menu controls in their familiar corner.

## Visual and interaction rules

- Borrow the Atlas's dark translucent surfaces, fine light edges and warm ivory type. Use the chapter hue for place, peach for the main action and gold for stars earned. Pair every colour state with a shape or word, including locked previews. Reserve the landscape artwork for a short header or a focused preview while the 3D world is visible.
- Keep Unbounded for names, figures and short headings, Manrope for reading. Use tabular counters that stay put when the digits change. Show the key or controller prompt for the active input. Give each travel control a spoken name, a visible focus treatment and a tappable area larger than its number.
- Reuse the map camera and its reduced-motion setting. Leave new controls available during travel so the player can change direction. Keep motion and flashing preferences independent. Avoid continuous decorative animation over the board.
- Design for a full charm bag, a long orb name and large text together. On narrow screens give travel its own row, compress totals and inventory first, and let the player open Details without losing Play. Never require hover to travel.

## Verification and next pass

The map uses the existing chapter watcher and navigator model. The live counters are in `OdysseyHUD.js` and `odyssey-hud-goals.js`. The pause menu takes a snapshot through `src/ui/pause-plate.js` and uses `odyssey-pause-actions.js` for leaving an orb. These are interface changes. The path, levels, rules, unlocks and save format are unchanged.

| Check | Coverage |
| --- | --- |
| Map, Atlas, board and pause | Isolated local game in Sky, including travel into neighbouring Mountains and Space, a locked preview, a reversal, reduced motion and return to orb 30. No full-journey capture. |
| Layout | 90 interface combinations covering window sizes, text scaling, progress, charm inventory and input prompts. The illustrated review uses 1600 × 900 screenshots. |
| Travel and progression | Checked each chapter destination in the interface harness. Automated coverage includes the eight-clears example, the last orb, interrupted trips, input ownership and controller presses. |
| In-level checks | Live Sky captures of Nimbus Veil, Mirror of Stars and the duel against Zephyr. Checked 1600 × 900, the phone layout at 390 × 844, pause and settings navigation, a retry, return to the map and Chapters. Desktop and compact duel sizing were also checked in an isolated UI harness. |
| Automated checks | All 60 authored sets of objectives, piece limits, remaining bonus choices, exact star cutoffs, duel top-outs, HUD resets, pause snapshots and the victory lap menu. |
| Remaining checks | Physical controller and phone ergonomics, a live victory lap, other chapter backgrounds, and a frame-rate benchmark. |

**Next build target** — carry the same goal order and chapter treatment through results, failure and rewards. After missing a bonus, players should see the exact remaining condition and be able to retry in one action.

Related records include the [Odyssey handover](ODYSSEY_HANDOVER_2026-12-16.md), [journey review](ODYSSEY_JOURNEY_REVIEW_2026-12.md), [navigator design](ODYSSEY_NAVIGATOR_2026-10.md) and [UX review](ODYSSEY_UX_OVERHAUL_2026-10.md).
