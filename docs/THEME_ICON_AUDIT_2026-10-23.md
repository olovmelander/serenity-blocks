# Theme icon audit (2026-10-23)

**A record.** All 63 theme icons (`src/themes/<id>/<id>-theme-icon.png`) were reviewed against
the worlds they stand for, and the ten that did not show their theme well were re-baked from the
shipping world. The other 53 were kept.

![Before and after](theme-icon-audit-captures/before-after.jpg)

## How the icons were judged

- Every icon at about 230 px and at the picker's size (~88 px), on the picker's dark ground, beside its
  neighbours.
- Every doubtful icon beside a fresh frame of its theme's current world (the playground at
  `36905f74`, `t=20`, High, a private dev server with its own dependency cache, the RTX adapter).
  Several worlds had been rebuilt since their icon was made.
- The new icons in the real game's Serenity Hub → Themes tab (a wide card that shows the middle
  band of the round image) and in the full picker line-up. No console errors in any capture.

## What changed

| theme | the old icon | the new icon |
| --- | --- | --- |
| Ocean | A coral close-up over a sickly iridescent sand smear; no water, no light. | The reef canyon as the game shows it: a manta in the light shafts, the coral wall and an elkhorn fan on the left, the silver school and the surface. |
| Sunfall | A blown-out white column in grey murk. | The doline from the game's eye under Amber Slant light: lianas in front, a warm defined column through the cloud deck landing gold on the canopy, the skylight's trees at the top. |
| Astral Weave | A square image, not a disc (the only one in the picker). | The same loom, rings and nebula as a disc. |
| Rainbark | An abstract bark close-up that did not read as a tree at picker size. | A painted trunk (lime, rust, maroon and slate peel) beside the misty sunlit grove. |
| Luminous Tides | A flat blue strip with a flock over it, chosen from SwiftShader renders. | The dusk beach: palms, the afterglow and a line of glowing surf curving in from the trees. |
| Nimbus Veil | A grey cartoon cloud with a white rim, in a style no other icon uses and from before the theme's rebuild. | The golden sea of cloud: the low sun, a towering cumulus and the cloud floor. |
| Tornado | A funnel wrapped in six neon ribbons, reading as a candy stripe. | The storm over the wheat at golden hour, holding two ribbons (the theme's lock signature, kept to a hint). |
| Thermal Bloom | The prismatic spring at the bottom under a flat grey basin taking the top half. | The spring at the centre: its rings, steam over the pool and the orange runoff channels. |
| Chromatic Impasto | A fisheye whorl that went beige and muddy at picker size. | The painting as it is: bold red, blue, teal, yellow and pink strokes round the dark green whorl. |
| Nebula Flow | The pillar crossed by a pink falling-piece trail that read as a stray laser. | The pillar's head against the blue nebula with its diffraction-spiked stars. |

Both copies were replaced: `src/themes/<id>/` (the one the build reads) and
`public/assets/themes/` (kept with the same bytes by convention). The public copy of Shifting
Sands, still the image from before its 2026-10-01 rebuild, was brought in line with its theme
folder. `public/assets/themes/forest-theme-icon.png` was left alone on purpose:
`scripts/build-win.mjs` used it as the Windows application icon. (Superseded 2026-10-25: the
Windows icon is now the app mark, `docs/desktop-icons.md`.)

## Recipes

Frames from `/playground.html?effect=<id>&hud=0&<query>`, in a shown, off-screen Electron window
at device scale 1 (`force_high_performance_gpu`), 1024 × 1024 unless noted, 3 s after
`__PLAYGROUND_READY__` (Sunfall also waits for `diagnostics().assets === 'ready'`). The bake takes
a square of `crop` × the frame's short side centred at (`cx`, `cy`), resamples it to 512 px, applies
per channel `v = v^(1/gamma)`, then contrast about mid-grey, then saturation about Rec. 709 luma,
and cuts a disc with a 1.5 px anti-aliased edge on a transparent ground.

| theme | query | crop, centre | contrast, saturation, gamma |
| --- | --- | --- | --- |
| ocean | `t=20&icon=1&iconFov=50&iconYaw=0.3&iconPitch=-0.06&visit=mantaLoop&visitK=0.45` | 0.96 | 1.20, 1.28, 0.92 |
| sunfall | `t=20&eye=0,0,0&look=-185,10,-420,44&station=amber-slant` | 0.96 | 1.25, 1.35, 0.80 |
| astral-weave | `t=20` | 0.98 | 1.08, 1.12, 1 |
| rainbark | `t=20&icon=1&iconFov=54&iconYaw=14&iconPitch=8` | 0.96, (0.45, 0.5) | 1.12, 1.25, 1 |
| luminous-tides | `t=42` at 2400 × 1350 | 0.85, (0.66, 0.42) | 1.15, 1.25, 1 |
| nimbus-veil | `t=20&board=0` | 0.96 | 1.10, 1.15, 1 |
| tornado | `t=20&icon=1&iconFov=40&locks=2` | 0.96 | 1.12, 1.15, 1 |
| thermal-bloom | `t=20&icon=1&iconFov=46&iconPitch=-4&heat=0.8&breath=0.7` | 0.96, (0.5, 0.53) | 1.10, 1.12, 1 |
| chromatic-impasto | `t=20` | 0.98 | 1.05, 1.08, 1 |
| nebula-flow | `t=20&icon=1` | 0.96 | 1.10, 1.15, 1 |

Notes from the search:

- Sunfall's own `icon=1` lens (from over the void) frames the column as a wide flat block; every
  station and weather tried there looked like the old icon. The game's eye with a 44° lens puts the
  hanging lianas in front and narrows the column, and Amber Slant warms it. A gamma below 1 darkens
  the walls so the light carries.
- Ocean: a turn of 0.3 rad to the left brings the coral wall into frame; of the sea's visits, the
  looping manta is the one that sits in open water inside the disc.
- Luminous Tides: the icon lens looks at the breaking wave from the side (a flat band). The wide
  frame, cropped toward the palms, is the beach; at `t=42` the glowing surf draws one long curve.
- Chromatic Impasto's `icon=1` lens now frames a black margin beside the painting; the plain square
  frame was used instead.

## Kept, and why

The other 53 icons already show their theme's world and read at picker size. Some were looked at
closely and kept on purpose: Cosmic Noir (monochrome by design, and the lantern reads), Grainfields,
Halcyon Apex, Spring, Stillwater, Sunbraid and Verdant Hills (each shows the theme's own scene or
its signature event). Forest, Shifting Sands, Winter, Vesper Chrysalis and the other themes rebuilt
after their icon was made still match their worlds.

## Not done

- The Odyssey orbs reuse these files through `theme-icon-resolver.js`; they were not captured
  separately.
- The other images in `public/assets/themes/` (`astral-weave-icon.png`, `blood-moon-icon.png` and
  the six `*-hub-icon.png`) are referenced by nothing and were left as they are.

## 2026-12-02: Winter re-baked, Stellar Velocity kept

Pass 7 of the 2026-11-30 UI audit (`docs/MENU_UI_OVERHAUL_2026-10.md` §10) flagged twelve icons
whose worlds had changed a lot since their bake, Winter among them, and Winter and Stellar Velocity
for their palettes. The icon now
feeds three things: the picker and Hub card, the Odyssey orb and its passage colours, and, since
2026-12-01, the solo HUD's world key (§11 there). A stale icon is wrong in all three places. The
first two to be checked were Winter and Stellar Velocity.

**Winter: re-baked.** The old icon was the fox of light alone, a neon-green spirit from the
contour-veil era (the recipe in `docs/WINTER_FOX_FIRES_OVERHAUL_2026-10.md`). Today's world is a
white spruce valley under the aurora, with a moon, an arctic fox and a polar bear. The new icon is
that valley in the deepest hour, with clear air and curtains. The fox of light is halfway across
the sky on a four-line clear, so the theme's idea ("fox fires") is still the subject. On the snow,
the bear stands up to watch it and the fox stands below.

| theme | query | crop, centre | contrast, saturation, gamma |
| --- | --- | --- | --- |
| winter | `t=20&still=1&level=5&weather=clear&form=curtains&event=quad&lines=4&eventAge=5&icon=1&iconFov=46&iconYaw=-0.22&iconPitch=0.12` | 0.96 | 1, 1, 1 |

- **Capture:** 1024 × 1024 at High through `.claude/skills/webgpu-threejs-tsl/scripts/shot.mjs` (a
  private headless Chrome on the RTX, `maxFps=30`, 4.5 s settle, clean console), on a private dev
  server.
- **Disc:** the alpha was copied from the old icon, so the disc is exactly the same. The PNG was
  re-packed losslessly (373 KB).
- **Rejected framings:**
  - The rest view: reads as a generic snowfield at 88 px.
  - The bear or fox lens: white on white.
  - The lighter hours: too little contrast between sky and snow.
  - The spirit earlier in its run (`eventAge=3.5`): its head leaves the disc.
- **Palette:** the passage palettes were re-baked. Winter's row went from `#c2fefb #2decb0 #5597b8
  #2f618c` to `#9efbec #7a94be #4feeb7 #4e6a8f`.
  - The body is now the snow's lavender blue, not neon green.
  - The world key went from steel blue `#5597b8` (invisible on the rail over Winter's blue sky) to
    the aurora's green `#4feeb7`.
  - The HUD labels went from `#8eb6bf` to `#79bbba`.

**Stellar Velocity: kept.** The audit compared its icon (rainbow rings round a white sun) with a
frame that had no pieces laid. The rings are the hoops that locked pieces lay on the course, and
they are still in today's world. A fresh frame with ten locks (`t=20&icon=1&iconFov=36&locks=10`)
gives almost the same picture as the icon. The six voyage regions all read the same at 88 px (a
white sun in teal cloud). The level palettes (violet, amber) are the run's later colours, not its
first look. The starbow streaks (`combo=8`) read as speed but go hazy and busy at picker size. The
icon and its palette row stay as they are.
