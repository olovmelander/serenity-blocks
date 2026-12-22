# Thermal Bloom visual audit and changes

22 December 2026 · [Previous basin audit](THERMAL_BLOOM_LIVING_BASIN_2026-11.md)

The two frames below use the same morning, seed, camera controls, High tier and 960 × 540 viewport.
The first is the starting point. The second includes the revised landscape framing.

![Before. The left edge cuts into the dark spring and the foreground is mostly brown.](thermal-bloom-captures/basin-before.jpg)

![After. The shelf, new channels, silver snags, mountains and pale waterlines are visible at play size.](thermal-bloom-captures/basin-after.jpg)

## What changed

| Area | Finding at play size | Treatment |
| --- | --- | --- |
| Great spring | The left edge cropped much of the cobalt center. The shallow water and the warm bands blended together. | Move the landscape anchor inwards. Deepen the blue throat, vary the light across the submerged ledge, draw broken caustics and ripple rings, and separate turquoise, green, sulfur yellow and orange. Keep the existing heat expansion away from the board. |
| Mats and runoff | The branching layout worked. The olive middle tones and smooth channels hid the current. | Warm the summer ramp. Put darker wet cuts, broken salt deposits, rippling highlights and patches of mineral crust along the branches. Keep the other seasonal ramps. |
| Terraces | Water in successive pools looked painted on. The faces were hard to distinguish from the lips. | Read the existing terrace map uphill to shade the water under each lip. Vary depth, refracted light and wind, then put falling sheets in selected flutes. |
| Cone and steam | A pale mound against a pale column lost its edge. Distant vents rose in similar columns. | Add layers of sinter, rust in grooves, a wet throat and blue strands in the column. Light steam with a cool shaded side and silver edge. Vary the height of individual vents and let some spread low along the ground. |
| Dead trees | The nearest trunks had straight stubs and little contact with the floor. | Three Blender skins have root flares, broken tops, forks and tapering branches. Ground contact, pale grain and grazing light help separate them from the orange mats. Keep the cheaper distant stands. |
| Horizon and sky | At rest, a smooth ridge behind a dark band gave few distance cues. | Stack snow-streaked peaks, nearer foothills, irregular lodgepole crowns and drifting mist. Shear the high clouds, light their edges at sunset and let them cross the moon and stars. |
| Change over time | A short run could finish during one hour and season. The old drift multiplied a changing wind vector by total play time. | Vary cloud cover, light, water and vent height on shorter clocks within the five hours and six seasons. Use continuous displacement through the event clock wrap. Reduced motion holds the added weather clock, stills the droplet pattern and reduces the light of the jets. |
| Board and picker | The shared well and queue had little connection to the basin. The old icon depicted the previous spring. | Keep the seven mineral tile colors and existing ghost. Put a dark blue well, turquoise edge, gold first preview and mineral arcs on the standard solo interface. Preserve the danger and special-mode styles. Render a new icon from the spring itself. |

![Night with the moon over the spring and cold light on the terrace lips.](thermal-bloom-captures/basin-night.jpg)

## Event checks

Run `npm run dev:playground` and open [the morning frame](http://localhost:5173/playground.html?effect=thermal-bloom&maxFps=30&t=20).
Use `t=40` and append the controls in the second column. Add `board=1` for the board and score masks,
`hudSide=left` for the mirror, or `reduce=1` to check reduced motion.

| Beat | Playground controls | What to look for |
| --- | --- | --- |
| Lock | `event=lock&eventAge=0.55` | A low cup in the piece color over its new spring. |
| Hard drop | `event=drop&dist=18&eventAge=0.65` | Taller, tighter jets with a height driven by distance. |
| Clear | `event=clear&lines=2&eventAge=0.9` | Outward arches at the cleared rows, fresh lips and pools on both banks. |
| Cascade | `event=clear&lines=3&cascade=3&eventAge=1.2` | Staggered arches, spouters and a wider response from the vents. |
| Twist | `event=twist&lines=2&eventAge=1.5` | Twin threads winding around moving steam funnels. Try `lines=0` for the smaller response. |
| Combo | `chain=10` | Paired vents grow hotter up the two sides. |
| Combo release | `event=release&peak=6&eventAge=1.6` | The hottest vents fall outward first and leave low steam. |
| Four lines | `event=quad&eventAge=2.5` | A jet fan on the geyser, spray, flooding and a bow in the mist. |
| Back-to-back | `event=b2b&b2b=2&eventAge=1.4` | The flower opens over the spring with a rising ring of water. Its size follows the streak. |
| Streak break | `event=b2bBreak&b2b=3&eventAge=1.35` | Pale arches fold inward toward the center. |
| Perfect clear | `event=perfect&eventAge=3&hour=1` | Two flights of twelve colored jets, the cone fan and companion eruptions, a double bow and a turquoise renewal wave. |
| Level up | `event=levelUp&eventAge=2` | A warm, broken edge follows the new season across the channels and catches terrace lips. |
| Game over | `event=gameOver&eventAge=4&locks=6` | The water retreats, color fades and pale deposits close over the shelf. |
| Next run | `event=refill&eventAge=0.89` | Turquoise water returns from the cone down the stairs. |

## In the game

These are captures from the running single-player game. The first two use WebGPU. The second
uses a perfect-clear signal sent to the theme director during a run with pieces on the board to
check readability. The last shows an actual hard drop with WebGL2 forced for this theme.

![Single-player board with the Thermal Bloom score panel and preview queue.](thermal-bloom-captures/basin-play.jpg)

![The two fountains frame the active board during the perfect-clear effect.](thermal-bloom-captures/basin-perfect.jpg)

![A rust-colored hard drop throws narrow jets over the right bank at golden hour.](thermal-bloom-captures/basin-webgl.jpg)

## Implementation and verification

- The new water uses one shared instanced strip geometry, bounded by the existing event limits.
  Only the live rows are drawn and uploaded. The light falls away at both the card and the HUD.
  The new surfaces use the existing bakes and post stack.
- The editable tree cages are reproducible with `scripts/blender/thermal_bloom_snags.py` in Blender 5.3.
  The three indexed meshes total 5,954 triangles. The game reads quantized Y-up vertices and indices.
- The picker uses a 1024 px square render at `t=20&icon=1&iconFov=46&iconPitch=-4&heat=0.8&breath=0.7`.
  The 842 px square starts at (18, 118). The disc uses 1.08 contrast, a 1.5 px soft edge and the
  512 px PNG master. Rebuild the runtime twin with `scripts/bake-theme-icon-runtime.mjs`.
- Checked the canvas and browser console on WebGPU and WebGL2, including Minimal, a 390 × 844
  portrait viewport, mirrored HUD, night, reduced motion and overlapping events. The live demo ran
  under the playground's 30 fps cap. Fixed-time captures replay gameplay to reconstruct the scene
  and are unsuitable for measuring live frame cost. Physical mobile hardware and uncapped
  performance were outside this check.
