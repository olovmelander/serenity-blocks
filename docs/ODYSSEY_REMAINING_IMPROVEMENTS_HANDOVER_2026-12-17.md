# Odyssey remaining improvements handover

Baseline `a134977de` on `main`, deployed on 17 December 2026. Chapter travel, Current orb, the gameplay HUD, Focus HUD and the updated pause menu shipped in PR #544. The compact selection card is specified in its own handover. This document covers the work around it, from finishing an attempt to returning to the live world. It is a prioritized implementation plan based on the shipped code and existing playtest records.

Start with the results, failure and reward screens. They follow every attempt, and their words should carry forward the information the player just used on the board. The visual pass has already established the eight chapters, their crossings, the Atlas, the opening flight and First Light. Use that work as the baseline for targeted fixes. [Orb card handover](ODYSSEY_ORB_CARD_HANDOVER_2026-12-17.md) · [Interface audit](ODYSSEY_INTERFACE_AUDIT_2026-12-17.md) · [December journey review](ODYSSEY_JOURNEY_REVIEW_2026-12.md)

## Status

| Priority | State on 17 December 2026 |
| --- | --- |
| 1 · Results, failure and rewards | Built (PR #547). The clear that finishes the campaign was not played live; it is unit-tested. |
| 2 · Input, accessibility, menu continuity | Built (PR #548): see the findings under section 2. A physical controller, real touch and Edge are untested. |
| 3 · Arrivals, rules and charms | Built: see the findings under section 3. Chapter arrivals 3 to 8 were read from their data, not ridden to; a physical controller and real touch are untested. |
| 4 to 6, and the parallel verification | Not started. |

## Recommended order

| Priority | Work | Player outcome |
| --- | --- | --- |
| 1 | Results, failure and rewards | Understand what happened, what was earned and what to do next without scrolling. |
| 2 | Input, accessibility and continuity between menus | Browse, pause and return using any supported input, with focus and selection restored predictably. |
| 3 | First arrival, chapter briefings and charms | Discover one relevant action or rule when it matters, with help available on demand. |
| 4 | Chapter Atlas and replay | Find an unfinished orb, a missing star or a reward while keeping the illustrated route easy to browse. |
| 5 | Everyday travel and landmark framing | Let each stretch show something worth seeing, with the selected orb and the world readable together. |
| 6 | Audio cues and First Light | Hear the major stages of the journey clearly and retain control through the ending. |
| Parallel verification | Frame pacing, recovery and release | Confirm that the presentation holds on the current build under realistic settings. |

## 1. Results, failure and rewards

**Start with a two-star clear of Nimbus Veil and a failed replay.** The HUD already distinguishes a star deadline from a level timeout, and bonuses can be achieved, missed or on track. The results sheet already explains the tiers and lists run statistics. The journey ceremony has a separate layout with rewards and the destination. Use the same rule wording and reading order across both. The most useful answer after a clear is what the player earned and, when there is a missing star, which condition was short in that attempt. [ResultsModal](../src/ui/odyssey/ResultsModal.js) · [Star notes](../src/ui/odyssey/odyssey-star-notes.js) · [JourneyFlowOverlay](../src/ui/odyssey/JourneyFlowOverlay.js)

- Give victory a short illustrated header, an earned-star row, one line on the next star if applicable and a clear destination action. Keep the chapter accent, ivory text and gold earned stars from the HUD and Atlas. Leave the held board or world visible around the sheet where it reads well.
- Put the full star breakdown, score, line count, records and eligible Steam comparisons in the detailed view. Show a new theme or song with its artwork and a clear indication of what was actually collected. Make the same unlock recognizable in the Hub and Music. Derive new rewards and save warnings from the existing result and reward receipt. A charmed clear earns its stars and follows its existing time-board eligibility. [ThemeUnlockReward](../src/ui/odyssey/ThemeUnlockReward.js) · [Completion and save](../src/core/game-modes/odyssey-completion.js)
- Give failure one cause, the most relevant measured shortfall or duel score, and one practical retry cue. Put a granted charm beside the tip with its effect and use prompt. A duel rematch should make its reset to 0–0 clear. Keep Retry and Back to map within reach even if the body scrolls. [FailureModal](../src/ui/odyssey/FailureModal.js) · [Objective and debrief wording](../src/ui/odyssey/objective-copy.js)
- Keep Continue as the primary action when a playable destination exists. Keep Map and the route to a replay discoverable. Route any direct replay through the mode's session lifecycle after the old attempt has been banked. Preserve the existing reading pause when the player opens detailed results, and wait for confirmation at chapter arrivals. [Journey flow](../src/ui/odyssey/odyssey-journey-flow.js)

**Acceptance.** Compare a first clear, a replay with improved stars, a replay with no change, a timed loss, a duel loss, a charm-assisted clear, a reward save failure, a victory lap, and a final missing clear on an earlier orb. Check the first screen at 1366 × 768 and 390 × 844. Confirm the actions stay reachable and repeated input cannot award, advance or retry twice. The outcome sheets should use the evaluator's recorded result even after the player changes focus or continues. [Journey flow tests](../tests/unit/odyssey-journey-flow.test.js) · [Reward tests](../tests/unit/odyssey-theme-unlock-completion.test.js)

## 2. Make returning from menus predictable

Run the full input sequence with keyboard, mouse, touch and a physical controller. Prior coverage includes simulated phone viewports and controller presses. Start with Map → Atlas → Show on the map → Charms → Settings → Map, then test Pause → Settings → Resume during an orb and Pause → Finish during a victory lap. Close a sheet back to its opener, or focus the new selection if the opener was replaced. Preserve Details and scroll where the player is returning to the same selection. If opening a sheet interrupted a trip, match the restored focus to the actual camera destination.

- Use the existing sheet and input handlers. Keep the underlying map inert while a sheet owns input. Make a single press perform a single action. Check Enter, Escape, A and B on open, locked and cleared selections, including a held press across a sheet closing. [Sheet input](../src/ui/sheet-input.js) · [Map input](../src/ui/odyssey/odyssey-map-input.js) · [Pause actions](../src/ui/odyssey/odyssey-pause-actions.js)
- Prioritize the goal, timer, warnings, board and active action on short screens. Check timer and rival contrast against hot lava, bright clouds and neon. Keep earned, pending and missed states distinguishable through words and shape. Announce new warnings or decisive changes without reading the clock on every tick. Use the HUD dock and pause layout as the starting point. [Gameplay HUD](../src/ui/odyssey/OdysseyHUD.js) · [HUD styling](../public/styles/keystone-overlays.css)
- Check keyboard and controller focus, touch targets, browser zoom, enlarged system text, and short landscape viewports. Preserve independent motion and flashing preferences, including after a quality change or reload. Compare Edge and Chrome at the same in-game and OS settings before attributing an abrupt transition to a browser. [Flashing policy](adr/0021-photosensitivity-warning-and-reduce-flashing.md)

**Findings and fixes, 17 December.** The walks ran in the real game with real keys, real mouse clicks, touch emulation and a simulated standard controller.

- **A held Enter pressed whatever took the focus.** Held on the Chapters button, the pause menu's Chapters row, the Atlas's Close or Show on the map, it went on to launch the orb; held on the card's Details it toggled it 29 times. A repeating Enter now presses nothing on the map's surfaces ([map input](../src/ui/odyssey/odyssey-map-input.js)).
- **A controller press held while a sheet closed acted on the map too.** The B that closed the charm guide toggled the card's Details; the same gap let an A launch an orb. The map now ignores a press held from before it owned the pad, until it is let go.
- **Closing the Atlas dropped the focus.** It goes back to the control the Atlas was opened from. Show on the map by key or controller lands on the shown orb's action.
- **The flow switch lives on the map's pause menu,** off the orb's card.
- **The in-game panel speaks decisive changes once:** a star or bonus earned or missed, and the failure clock at a minute, thirty seconds and ten. The clock itself is not a live region.
- **A window too short for the panel** (a phone on its side) shows the goal, the clock, the star goals and the charms first; the rules and the guide follow.
- **Touch:** the play rail's hover label no longer sticks over what a tap opened, and the Atlas's back and arrow buttons and the card's disclosure reach 40 px.

Checked and left as they were: pause freezes the clock and resumes the same attempt; Finish orb in a victory lap saves once; Details and its scroll survive every round trip; a sheet opened mid-trip lands on the orb the camera reached; the timer, goal and rival score read at 12:1 or better over lava, bright clouds and neon; Reduce motion and Reduce flashing stay independent through a quality change, the map's rebuild and a reload; at 150 % and 200 % zoom everything off screen scrolls into view on focus.

**Acceptance.** Return to the same orb and useful control after each round trip. Resume the same attempt from Pause with its clock and goal progress intact. Use a staged save where orb 9 is current and the camera is in Sky. The header should identify both places, and Current orb should return to 9.

## 3. Arrivals, rules and charms

The opening flight, chapter title artwork, fresh welcome and optional breathing beat exist. Check their timing as a new player sees them. Give the chapter reveal room, then show its name, first orb and one actual change in play. Keep scene descriptions in the illustrated Atlas and make the briefing useful even when revisiting a chapter out of order. When a rule raises the stakes immediately, such as a failure clock, mirror controls or a duel, bring it ahead of optional copy. [First arrival](../src/ui/odyssey/odyssey-first-arrival.js) · [Opening sweep](../src/ui/odyssey/odyssey-opening-sweep.js) · [Level briefing](../src/ui/odyssey/odyssey-level-briefing.js)

Let a new player learn the charm at the moment it appears. Keep its icon, name, key or touch prompt and count consistent from the reward to the bag and the HUD. Explain why a charm is unavailable for this orb, already used or empty through the existing guide and refusal states. Long Breath affects the level's failure clock. Its guide should keep the star deadline distinct. [Charm guide](ODYSSEY_CHARM_GUIDE_2026-10.md) · [Charm HUD input](../src/ui/odyssey/odyssey-charm-input.js)

**Findings and fixes, 17 December.** The walks ran in the real game at 1366 × 768 and 390 × 844, with real keys, touch emulation and staged saves.

- **The HUD showed all four charm tiles lit, whatever the bag held.** The tiles' `display: flex` outranked `hidden`, so a player with Tide and Hearth saw Still Air and Long Breath too, under "Press 1–4 to use". A charm not held has no tile now; each tile keeps its quarter of the row ([HUD styling](../public/styles/keystone-overlays.css)).
- **A first charm was named and never explained.** The reward said "Found: Hearth · Tide" and "Press 1 or 4", in a different order from the keys. A charm the journey has never held now comes with its lesson on the reward (name, what it does, how to use it), in the order of the HUD's tiles, and is taught once: the save remembers which charms it has met ([charm bag](../src/core/odyssey/odyssey-charm-bag.js) · [charm copy](../src/ui/odyssey/odyssey-charm-copy.js)). The first arrival no longer talks about charms.
- **Touch was told to press keys.** The reward, the road's gift and the HUD say "Tap it" on a touch-first device and name the controller's own button while a controller is the input (`.sb-when-keys` and `.sb-when-touch` in [keystone.css](../public/styles/keystone.css)). The tile's key badge is hidden on touch.
- **A gift left for a retry was behind a tab on a phone.** The retry's HUD opens on the Charms page with the tile glowing. A charm met for the first time marks the tab with a dot and leaves the orb's rules in front.
- **The tray's caption says what can really be used:** the one usable charm with what it does, several by their keys ("Press 1 or 4 to use"), and when none can, why ("Long Breath · No time limit here"). Hearth pressed again while armed says "Already armed".
- **Long Breath said "the clock" beside three countdowns.** It adds to the orb's time limit and says so, "not to its star times"; its refusal reads "No time limit here". After it is used the rule under the clock follows the limit ("Reach the goal within 5:00."). The orb card's Details says why a held charm does nothing on that orb.
- **The welcome appeared the instant loading ended, 155 words over the first orb, while the map drifted up the path under it.** The first arrival now holds the view on orb 1 as every chapter arrival does, frames the orb between the words and the breathing light, and gives the world 1.4 s alone before the name, the first orb and its one rule come in; the three notes follow. Begin chapter and Map answer from the first frame. It reads 116 words and fits 1366 × 768 and 390 × 844 without scrolling.
- **An arrival briefs the chapter's first orb as it stands,** time limit first, then reversed controls, a duel's attack or rising rubble, then the rest: never "Solo play resumes" after the duel that ends every chapter. The scenery line is the Atlas's alone.
- **A step during a saved journey's opening flight landed on the locked orb beside the player's.** It lands on the player's orb.

Checked and left as they were: a saved journey flies from orb 1 to its orb in about 5.5 s and opens its card; Enter during the flight starts that orb and Escape opens the pause menu over it; a chapter arrival after a clear waits (15 s watched) with automatic continuation on, Begin chapter starts the first orb and Escape pauses it at once, Map lands on the first orb with the arrows live; Tide, Still Air and Hearth work, refuse a second press and are gone on Retry; the road's gift after a third fall is in the tray on Retry and works. A charm key pressed during the 3-2-1 cue does nothing and says nothing.

**Acceptance.** Run a fresh save, a saved mid-chapter opening, a skipped opening and a chapter arrival after a clear with automatic continuation enabled. Confirm the player can start when ready, leave for the map and return to the correct orb. Test all four charms across available, inapplicable and spent states, including a gifted charm on Retry. Confirm Pause and map input are usable as soon as the briefing releases control.

## 4. Chapter Atlas and replay

Keep the chapter paintings, vertical ascent, glowing route and two balanced Space rows. Use the Atlas as the place to compare orbs and read about worlds. First check whether the existing route, progress and current marker let players find three things quickly: the next playable orb, the next missing star on a finished orb and where a reward came from. Improve labels and emphasis before adding filters or another menu. Separate Play and Show on the map in layout and focus. A locked preview should identify its prerequisite and offer a way back to playable progress. [Atlas model](../src/ui/odyssey/odyssey-navigator-model.js) · [Atlas rendering and input](../src/ui/odyssey/odyssey-navigator-list.js) · [Atlas styling](../public/styles/odyssey-navigator.css)

**Acceptance.** Reopen Chapters from a late orb and preserve the useful selection. Move through all 14 Space stops at laptop and phone widths without losing the selected stop. Check long titles and rapid chapter switching, as well as a fresh save, a save with gaps and a finished campaign. Ensure stars, rewards, and descriptions agree with the map and results. Keep Steam-specific records conditional on availability.

## 5. Everyday map travel and crossings

Start at Earth Core using the new card and normal adjacent-orb input. Record the approach, stop, idle, reversal and interrupted selection. If a landmark or orb is obscured, test the card footprint or camera framing first. Change the route only when a specific shot needs it, and check every affected orb, the neighbouring entry and exit, and the lit frontier. Earlier captures were largely separate chapter rides and staged crossings. Prioritize a live sequence with the shipped UI and the next proposed card. [Visual handover](ODYSSEY_HANDOVER_2026-12-16.md) · [Camera controller](../src/rendering/odyssey/OdysseyCameraController.js)

| Chapter | Where to check and what to protect |
| --- | --- |
| 1 · Earth Core, orbs 1–5 | Keep the lava falls and lake visible around the first orb. See the shaft and gold steam before the black smokers. Inspect 5 → 6 and the return. |
| 2 · Deep Ocean, 6–10 | Give the reef, seamount and wildlife distinct views as the light increases. Check surface refraction, spray and the dolphin reveal at 10 → 11. |
| 3 · Surface World, 11–18 | Check shore, meadow, forest and tarn from playable stops. Verify the rainbow and wildlife still have room with the card showing. Watch the valley shadow as the route reaches 19. |
| 4 · Mountains, 19–26 | Use the ridgeline for scale. Pause beside rock and snow, look for animal and mist continuity, and check how the summit leads into Sky at 26 → 27. |
| 5 · Sky, 27–34 | Follow the near clouds through the higher layers into the orbital view. Recheck 34 → 35 forward, backward and from a stop midway. Inspect local contrast on Earth and clouds for a moving texture boundary. |
| 6 · Space, 35–48 | Give Earth, the ringed planet and the comet their own reads. Check that the shipped occasional starfall leaves room for the route and the held black-hole approach. Check the dive at 48 → 49. |
| 7 · Black Hole, 49–56 | Check that the eight rooms register individually. Watch the last fold, reflected lights and city silhouettes at 56 → 57. Recheck the lighting and geometry during reversal and a rapid chapter jump. |
| 8 · Urban Dreams, 57–60 | Keep the wet boulevard, signs and distant spire readable. Give the ignition, fireworks and sunrise their own uninterrupted beats when the player lets the finale play. |

The Earth surface and cloud transition, city lighting handoff and occasional Space starfall shipped in PR #543. These are regression checks. Capture the route in both directions and compare the same camera positions before editing. Treat chapters 2–5 as one continuous environment and check shared orbs and ribbon in both bright and dark chapters if their treatment changes. [PR #543](https://github.com/olovmelander/serenity-blocks/pull/543) · [Continuous world decision](adr/0022-retire-the-old-chapter-worlds.md)

## 6. Audio cues and First Light

Most visual review clips were silent. Play with music and effects enabled and listen for jumps as the player opens an orb, returns, crosses a chapter boundary or cancels an ascent. Check that pause and mute work during the same cues. Give a genuinely new reward a clear audio moment, and show “Playing now” only when the track is audible. Reuse existing music and cues for the first pass. [Audio policy](../src/core/game-modes/odyssey-audio-policy.js) · [Journey flow](../src/ui/odyssey/odyssey-journey-flow.js)

Run one live finale with a test save and return through each existing finale action. Let the successful last clear lead into the eight memories and First Light without a second panel over the ignition or sunrise. Respect reduced motion and flashing. Confirm immediate input takeover during the ending, a clear destination after an interruption, and that replaying a completed final orb does not duplicate first-time rewards. Keep campaign completion tied to the saved campaign, including a final missing clear from an earlier chapter. [Campaign finale](../src/ui/odyssey/CampaignFinale.js) · [Finale journey model](../src/ui/odyssey/odyssey-campaign-finale.js)

## Performance, recovery and release

- **Frame pacing.** Reproduce the December audit's concerns on the current build before changing scheduling. Check menu-to-map on cold and warm starts, the first few seconds after the cover, an orb's first playable frame, active play, and a sequence of returns where render scale can drift. Time interaction-to-ready and frame gaps. Record hardware, adapter, power mode, viewport, renderer, quality setting, cap and render scale. The earlier audit found costly stretches in chapters 3–4 and the Sky-to-Space seam. Recheck those when the deferred High 400 fps measurement resumes. A capped visual capture and draw counts cannot verify it. [Performance audit](ODYSSEY_PERF_AUDIT_2026-12-09.md) · [Measurement decision](adr/0016-perf-claims-require-a-verified-instrument.md)
- **Visual verification.** Keep GPU capture to one chapter and its adjacent crossings per session. For WebGPU or TSL changes, use the repository's Playground workflow first, take a screenshot, inspect the browser console, then check the live map. Record camera position, direction of travel and settings for repeatable comparisons. Use Blender when an asset would improve materially, and confirm the revised silhouette and cost in the actual distance range. [WebGPU workflow](WEBGPU_THREEJS_WORKFLOW.md)
- **Recovery.** Use disposable saves for first clears, retries, failures during save, old-save gaps and campaign completion. Include a Settings rebuild, a return from a hidden tab and a failed launch. Confirm the correct orb, progress and control ownership after recovery. Keep the existing save notices and the world-build failure path visible. [Progress schema](../src/core/odyssey/odyssey-progress-schema.js) · [World-build failure reporting](../src/rendering/odyssey/world/world-build-failure-report.js)
- **Ship in small passes.** Keep the 60-orb campaign, level design, star rules and save ownership in their existing systems. Run focused tests around the changed surface, type checking and the production build. Use the Pages CI gates and smoke-test the deployed game under its project URL. Record separately what was measured, what was seen in live play and what remains a proposal. [Architecture roadmap](ARCHITECTURAL_REMEDIATION_PLAN.md) · [Pages workflow](../.github/workflows/pages.yml)
