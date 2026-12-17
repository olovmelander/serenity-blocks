# Odyssey orb card implementation handover

**Built on 17 December 2026.** The map now opens on the compact card. What it says comes from [the card model](../src/ui/odyssey/odyssey-orb-card-model.js), how it is shown (compact, Details, put away) from [the card view](../src/ui/odyssey/odyssey-orb-card-view.js), and its tests are [the model sweep](../tests/unit/odyssey-orb-card-model.test.js) over all 60 orbs. The text below is the brief it was built from.

Two notes on the brief:

- **The automatic travel switch is on the map's pause menu,** as the row *Flow to the next orb* ([pause plate](../src/ui/pause-plate.js)). It reads and writes `odysseyAutoContinue`, the same setting as the completion sheet's switch. The map's key hints stay on the card, under Details › *Tip, charms, records & keys*.
- **A controller opens Details with B.** A brings back a card that was put away, as Enter does, and never plays an orb whose card is not showing.

The map navigation, gameplay HUD and pause menu are on `main` through PR #544. The compact orb card proposed after that work is a local study. The production card still opens expanded. Build the new card over the live world using the proposal for layout and the registry for content.

- Design rationale and measurements are in the [orb card review](ODYSSEY_ORB_CARD_REVIEW_2026-12-17.md).
- The [local comparison](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#30-proposed) requires the existing local review files and Vite. Its examples use staged progress and stills. The four examples cover an open orb, two replays and a locked orb.

## 1. Prepare the content from live state

Start with [the production panel renderer](../src/ui/odyssey/odyssey-level-panel.js). Give the short card a title, orb number, state, earned stars and a primary action. Keep the existing boss, rival and showcase cues. Read progression from the active Odyssey mode. Resolve the name, theme and rules from the registry.

| Selection | Summary | Primary action |
|---|---|---|
| Open | Main goal and the rule most relevant to the first move | Play |
| Cleared with one or two stars | Full requirements for the next unearned tier, within one attempt | Play again |
| Cleared with three stars | All stars earned, plus a verified best when available | Play again |
| Locked | Preview the goal and identify the immediate prerequisite. Name the current playable orb separately when it differs. | Go to current orb |

Use the [briefing](../src/ui/odyssey/odyssey-level-briefing.js) and [objective formatters](../src/ui/odyssey/objective-copy.js). Show the actual failure clock, reversed controls, rising rubble and rival win condition wherever applicable. Check current mechanics even when the previous orb used the same modifier. Keep optional star deadlines separate from the failure clock. Preserve minimum and maximum thresholds, bonus alternatives and post-clear play. Share wording with [the gameplay HUD](../src/ui/odyssey/odyssey-hud-goals.js) where the same conditions can be expressed faithfully. The [victory evaluator](../src/core/odyssey/VictoryConditionEvaluator.js) governs what earns a star.

Use Nimbus Veil and Ashen Dawn as reference cases. Nimbus Veil asks for 10 cascades. Two stars also require a 3-wave chain. Three stars add a 4-wave chain or a finish within 70 pieces. Ashen Dawn's third star requires clearing 20 lines by 1:05 without single-line clears. The exact star cutoff qualifies.

## 2. Build the card and its Details panel

Update [BoardInfoOverlay](../src/ui/odyssey/BoardInfoOverlay.js) and [the map stylesheet](../public/styles/odyssey-map.css). Use the existing chapter glass, type, star glyph and orb artwork. Crop the artwork into a short header and put a dark gradient under the text. Keep the live orb and ribbon clear of the card. Use a lower-right dock on desktop and a bottom dock with safe-area spacing on phones.

Start compact when the player opens a fresh selection. Keep the primary action fixed as Details opens upward. Order Details by star goals, current rules and optional tips, charms and records. Preserve the existing timing notes, local records and Steam comparisons. Keep the authored scenery copy in the Chapter Atlas and available as text. Use practical information in the map summary, such as what counts as a cascade.

Give the chapter label and the return button room to show their names. Reduce the shortcut hints before truncating the name, and show the charm count in the singular when applicable. Move the automatic travel switch to the map pause menu only after that menu can read and write the existing `odysseyAutoContinue` preference. Keep its between-orb control. Chapter arrivals still wait for confirmation.

## 3. Connect the interactions

- Keep selection and launch on the existing Odyssey mode paths. A locked card's action uses current-orb travel with no level launch. Reuse the guard in [map input](../src/ui/odyssey/odyssey-map-input.js) so an interrupted trip cannot leave a previous Play action available.
- Treat compact, expanded and dismissed as presentation states. Preserve an explicit Details choice while comparing adjacent orbs and reset scroll to the top when the orb changes. After dismissal the same orb can be selected again. Restore the relevant focus after returning from a sheet.
- Check mouse, touch, keyboard and controller. Keep Play, chapter travel, current-orb travel, charms and Pause on their established inputs. Give Details and close reachable focus targets. Keep arrows and wheel events used to read the panel from moving the map.
- Use a short reveal and reduced-motion handling. Check the real transition from map to level and back, including parked overlays, a failed launch and rapid reversals.

## 4. Verify before release

Exercise all 60 registry entries through the panel renderer. Include one-star and perfect replays, same-orb reselection, more than one locked step ahead, long names, time limits, bonus choices, survival, duels and showcase orbs. Cover the empty and full charm bag, gamepad focus and sheet return in the map overlay and map input tests. Check that the summary and Details match the actual eligibility rules.

Review the live game one chapter at a time. Start with Earth Core for lava contrast and Sky for bright cloud contrast, then inspect the other chapter palettes. Compare 1366 × 768 and 390 × 844 plus short landscape windows and enlarged text. At ordinary sizing the compact card should fit without scrolling. On constrained screens keep the actions reachable and allow the details body to scroll. Confirm that Play stays in the same place when expanding. The study reduced Nimbus Veil's card coverage from 23.3% to 11.0% at 1366 × 768 and from 60.1% to 27.8% at 390 × 844. Use those as visual references and check the actual camera framing.

Run the focused Odyssey tests, type checking and the production build. Check the Pages workflow after merge. The study used 30 fps captures. An uncapped performance measurement is separate from this UI work.
