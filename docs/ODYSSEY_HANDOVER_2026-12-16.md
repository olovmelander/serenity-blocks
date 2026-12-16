# Odyssey visual handover · 16 December 2026

The visual pass covers all eight chapters, the seven crossings, the opening flight, the
shared orbs and ribbon, entry and return, victory, the chapter atlas and First Light.
The campaign still has 60 orbs. Keep level content, unlock rules and saves independent
of the presentation. The [journey review](ODYSSEY_JOURNEY_REVIEW_2026-12.md) records
the initial problems, later revisions and the limits of each comparison. Its first
table describes the **old** views.

## Where to start

Run `npm run dev` and open the full game. Choose **Odyssey → Chapters**. For a quick
check, browse with the arrows, select a locked orb, then select an earned one. A first
click on another orb changes the selection. A second click or Enter launches an
available level. **Show on the map** travels without launching. Escape returns to the
map. For progression and finale tests use a separate browser profile with a test save.

| Area | Start here | Preserve |
| --- | --- | --- |
| Earth Core · 1–5 | `src/rendering/odyssey/chapter-environments/earth-core*` | The lake, shaft and gold steam lead into the smokers. Check the first orb with the card showing and the vent from both sides. |
| Deep Ocean through Sky · 6–34 | `src/rendering/odyssey/world/`, `composition/odyssey-through-surface.js` and `odyssey-island-close-ups.js` | Chapters 2–5 share a continuous world. Check the breach at 10–11, the moving shadow at 18–19, the summit at 26–27 and cloud drift into orbit at 34–35 in both directions. |
| Space and Black Hole · 35–56 | `composition/odyssey-orbit-earth.js`, `chapter-environments/cosmic-expanse.js`, `transitions/odyssey-fold-rooms.js` under the Odyssey renderer | Preserve the held approach, single lens, plunge timing and eight fold rooms. Check 48–49 and the last door into 57 with rapid selections. |
| Urban Dreams · 57–60 | `chapter-environments/urban-dreams.tsl.js`, `src/ui/odyssey/CampaignFinale.js` | Check street reflections and screen layering, then the last victory, spire ignition, fireworks and sunrise. Keep immediate input takeover during the 66-second ending. |
| Opening, travel and orbs | `OdysseyCameraController.js`, `odyssey-opening-camera.js`, `LevelNodeManager.js` and `OdysseyPathRenderer.js` in `src/rendering/odyssey/` | Test mouse look, focus, manual interruption and reduced motion. Check glass and the lit frontier against bright water and dark sky. Keep the board legible. |
| Gates and progress | `src/rendering/transitions/`, `src/ui/odyssey/odyssey-journey-flow.js` and `src/core/game-modes/odyssey-completion.js` | Check the sequence from an opened orb through victory, earned stars and the next unlock. Replay and an interrupted trip must preserve progress. |
| Chapter atlas | `src/ui/odyssey/odyssey-navigator-{model,list}.js`, `LevelSelectOverlay.js` and `public/styles/odyssey-navigator.css` | The illustrated routes use real registry order and progress. Their heights affect the atlas only. Keep the bottom-up chapter list, two balanced rows for Space on laptops and visible selection on the phone strips. |

The eight WebP landscapes in `public/assets/odyssey/atlas/` are separate captures of
the game without the UI, ribbon or orbs. Each doubles as a chapter thumbnail. For
replacement art, leave the left side readable behind the title and the lower part
clear for the path. Check the phone crop. Blender sources in `scripts/blender/odyssey/`
and the hologram bake script produce artwork offline. The web build uses the checked-in
assets and mesh modules.

## Verification and release

- The targeted test run passed 4,310 tests across 349 files. Production build and boot
  closure passed locally. The visual review covers High WebGPU at 30 fps in separate
  chapter sessions, plus selected Minimal WebGL2 and reduced-motion cases. For the atlas,
  Surface World and Space were checked in game, with Urban Dreams at 430 × 844. Shoulder
  button checks used simulated input. A physical controller remains worth checking.
- Use `npm test` for the whole suite and `npm run build` for the production bundle.
  [The Pages workflow](../.github/workflows/pages.yml) lists the remaining quality
  checks. Pull requests test and build. A push to `main` deploys the full game to
  [GitHub Pages](https://olovmelander.github.io/serenity-blocks/). Check the deployed
  page and its path-relative atlas assets after deployment.
- The comparison viewers under `artifacts/odyssey-visual-review-2026-12-16/` are local
  review material. They are outside the game bundle and do not travel with a clone.
  The chapter artwork ships with the game.
- **High at 400 fps remains unverified.** The owner deferred uncapped benchmarking.
  Capped captures and draw counts cannot establish GPU frame time.

## Recommended next pass

Review ordinary travel between neighbouring orbs with the card visible. Start with
Earth Core and the vent. Compare arriving, lingering, reversing and interrupting a
glide. Then repeat one chapter at a time. Look for an obstructed landmark, an animal
appearing at the edge, a clipped ribbon or a correction in the last frames before
settling. Keep established views that already work. The next camera pass is a proposal.

Follow [the WebGPU workflow](WEBGPU_THREEJS_WORKFLOW.md) for visual changes. Prove one
effect in the Playground, inspect its screenshot and WebGPU console, then check in the
game. Capture only the active chapter and its adjacent crossings in any one session.
Whole-journey GPU captures have previously reset the development machine's driver.
