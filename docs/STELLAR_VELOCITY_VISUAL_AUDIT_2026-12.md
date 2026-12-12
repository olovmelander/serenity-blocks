# Stellar Velocity visual audit · 12 December 2026

![Six hard drops in the solo game](stellar-velocity-2026-12/play.jpg)

The off-centre sun, piece-coloured hoops and the pause before a jump were worth
keeping. They connect the player's actions on the board to a destination in the sky.
The previous [November pass](STELLAR_VELOCITY_LIVING_2026-11.md) also gave the
journey six regions. This pass concentrates on what players can see between moves,
how they can recognise a move from its silhouette and where the light falls during play.

## What the captures showed

![Matching frames at one second, 245 seconds and 1.6 seconds into a perfect clear](stellar-velocity-2026-12/comparison.jpg)

| Area | Finding | Change |
| --- | --- | --- |
| Star and optics | The disc sometimes merged into the surrounding gas. The halo looked like a fixed circle and the horizontal flare faded quickly. | A narrower white core, moving fine rays and a long two-width streak give the star a clear centre. The halo expands under thrust. Its spectrum varies around the arc. Lens reflections stay faint. Low and Minimal retain a simpler streak and ring. |
| Cloud banks | The large near wall became a broad smear. The old sampling pattern left small diamonds along the opening. | Start the volume walk nearer the visible wall. A 2 × 2 pattern works with the existing reconstruction filter. A separate layer of turbulence follows the heading and depth of the gas, adding folds, torn edges and secondary light once per pixel outside the march. |
| Opening and depth | Bright clumps filled the line of sight. The far sky was evenly sprinkled and hard to separate from nearby dust. | The dark opening changes width with the region and light. Dense knots and gaps in the distant stars stay behind the moving clouds. A few closer stars twinkle. Narrow tracers accelerate in gusts among slower points. Wrapping only the head prevents a long trail breaking in flight. |
| Colour and motion | Blue was often pale teal. The rose phase lost structure and most of the gas changed together. | Indigo shadows and cold blue highlights sit alongside hot pink dust. The dust can catch light independently as a level wave advances. The walls sway, the star pulses at uneven intervals and bursts vary in angle and direction. |
| Event hierarchy | Short bursts often shared the same rings. A perfect clear could look like a regular four. At high speed a change of sharpness across colour channels drew an oval across the curved lanes. | Give each move its own path. Preserve the perfect clear's gold throughout the jump. Fade in lens dispersion before zoom blur so all three channels share the exposure. |
| Board, queue and HUD | Glare behind the translucent board made busy moments compete with the falling piece. Garbage was close in value to the backing. | Limit colour and glare under the measured cards. Give ordinary solo play a navy well, indigo rails, a highlighted next piece and a subtle spectrum on the stats panel. Lift garbage to slate, keep the seven piece identities and soften the trails. Danger and special modes keep their own styles. |

## A changing sky

![Eight frames from four seconds through ten minutes and twenty seconds](stellar-velocity-2026-12/sky.jpg)

The six palettes still advance every 85 seconds and turn back at the ends. A new
level starts a colour wave. The six regions advance every 72 seconds, shuffle on
later rounds and change on arrival from a jump. The lighting of the dust, lateral
drift, rim and gusts each have their own timing, so the view keeps changing during
a quiet stretch. The render uses the existing procedural volumes and noise textures.
There are no new scene models or downloaded sky textures.

## Reading the events

The dark cards in this sheet mark the board and HUD in the playground. The
[perfect jump](stellar-velocity-2026-12/jump.jpg) and
[winged arrival](stellar-velocity-2026-12/arrival.jpg) show the live solo game.

![Eighteen event and transition frames](stellar-velocity-2026-12/events.jpg)

| Move | What to look for |
| --- | --- |
| Lock | A bolt carries the piece colour from the card to a braided hoop. The hoop stays until it fades or a clear sends it past the camera. |
| Hard drop | A hot shock ring opens on impact and sprays fragments from its circumference. |
| One, two or three lines | Each row sends a comet towards the sun. One arch rises and falls, a second meets it across the disc and the third opens in rose. |
| Four lines | The light draws in. Four broad ridges race through a blue and pink tunnel, then streaks scatter across the next region. |
| Spin and twist clear | A spin draws fragments inward. A clearing twist sends a broad double helix out along the course in the piece colour. |
| Cascade | Successive waves send faster blue fronts and paired fans of sparks. |
| Combo | A gear change releases thin multicolour streaks and a shock ring. The sky draws forward as the chain builds. Breaking it lets the light and speed subside. |
| Back-to-back | Two gold lights trace tilted orbits. On a four they appear on arrival. |
| Perfect clear | Eight gold ridges twist around the mouth of a longer tunnel. Two swept wings unfold on exit. A late perfect notification upgrades the running jump. |
| Level up | A spreading wave paints the gas with the new palette and an extended shower of matching lights passes the camera. |
| Game over and restart | Fragments spiral into the ember as the sky slows to a drift. A fresh radial burst accompanies the returning light. |

The effect preview now reads the theme's piece colours and sends a same-frame perfect
once. Screen-targeted clears start their comets at the supplied position. The jump
uses its own elapsed time so a flight over the old 64-second clock boundary stays
continuous. Ambient rings follow the voyage clock across seeks.

## Rendering and validation

- The existing tiered volume pass stays at 12 to 64 samples. When the tunnel fully
  covers it, the first covered frame writes full transmission for the stars and beacons.
  The renderer reuses that texture until the sky reappears or the target resizes. In the instrumented solo
  run it reused 96 of 97 covered frames and painted all 424 exposed frames.
- Event trails share one instanced mesh with a fixed buffer. The oldest slots are
  recycled at 112 trails on Minimal and Low, or 192 from Medium up. The CPU writes
  on launch and reset. The vertex shader advances each trail. Reduced motion removes
  gusts, lateral drift, tunnel rotation and zoom blur while keeping smaller event cues.
- In the live solo check, six hard drops built the stack. Four rows were then arranged
  with a single gap. A regular hard drop triggered the game's line and perfect-clear
  notifications, one jump, an arrival in the gorge and no dropped theme events.
  The reduced-flashing preference scaled a unit post flash to 0.08. The headless game
  logged blocked music autoplay and Chrome's adapter preference warning.
- Captures used the Stellar Velocity playground alone, capped at 30 fps. The shared
  browser was busy, so the capture runs used the repo's private Chrome helper and
  an isolated Chrome DevTools MCP instance. Both reported playground readiness.
  WebGPU and WebGL2 showed no shader validation errors or TSL warnings. The checks
  included all the events above, six quality tiers, [portrait](stellar-velocity-2026-12/portrait.jpg)
  at 390 × 844 and reduced motion. The portrait captures use desktop emulation.
- The live demo ran on an NVIDIA Blackwell adapter. The machine was shared and frame
  pacing had occasional outliers. This is a capped smoke test. Uncapped performance,
  physical phones and live multiplayer remain unverified.

The 587 tests in the 19 selected suites passed with one Vitest worker. They cover
the theme, both shader builders, the picker and passage colours, board walls,
UI tokens, lifecycle, camera, accessibility
and the skill mirror. The new tests exercise the trail limit, buffer reuse, replay,
screen position, jump timing, reduced motion and render-target reuse on resize.
Type checking, the lifecycle audit and dependency boundaries passed. The scoped
ESLint run had no errors and retained existing line-length warnings.

### Reproducing the frames

Start `npm run dev:playground` and open
`/playground.html?effect=stellar-velocity&hud=0&maxFps=30`. Append the query
parameters below. Wait for `window.__PLAYGROUND_READY__ === true` and allow the
post chain to settle.

| View | Extra parameters |
| --- | --- |
| Opening and pink sky | `&t=1` or `&t=245` |
| Triple with cards | `&t=30&board=1&event=clear&lines=3&eventAge=0.62` |
| Four and perfect | `&t=30&event=quad&eventAge=1.55` or `&t=30&event=perfect&eventAge=1.46` |
| Wings on WebGL2 | `&t=30&event=perfect&eventAge=4.85&forceWebGL=1` |
| Low-end and reduced motion | `&quality=Minimal&reduce=1&t=30&event=perfect&eventAge=1.46` |
| Isolated arcs | `&t=30&event=clear&lines=3&eventAge=0.62&parts=streamers` |
| Live sequence | `&demo=1` |
| Picker image | `&t=4&locks=4&quality=Ultra&icon=1&iconFov=36` in a square 1024 px viewport, captured to a transparent 512 px disc. The AVIF uses the repository's icon recipe. |
