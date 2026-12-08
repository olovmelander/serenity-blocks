# Theme fleet at 400 fps: handover (2026-12-08)

The optimization pass that [THEME_FLEET_240_HANDOVER_2026-12.md](THEME_FLEET_240_HANDOVER_2026-12.md)
set up: every theme at 400 fps or more in its worst window on High, and every theme at least as
stunning as before. This page says what the first session finished, what is left, and where to pick
it up. Each finished theme has its own record in `docs/theme-fleet-400/<theme>.md` **on that theme's
branch** (none is merged), with its before and after, what changed, and every change of its look.

Measured throughout on the record's machine in Performance mode, on AC, lid open (the panel at
240 Hz), GPU power limit 175 W, against main `59bd3d4da`.

## 1. Where the twelve themes stand

Worst window on High, uncapped, interleaved A/B against main (fps). Every branch is pushed and
**none is merged: the owner says when.**

| Theme | Branch (`perf/fleet-400-…`) | Main | Branch | Look | State |
|---|---|---:|---:|---|---|
| Thermal Bloom | `thermal-bloom` `ca0851101` | 235-239 | 431-440 | two changes to judge | done |
| Grainfields | `grainfields` `16d99a607` | 259-261 | 269-273 | none | **not at the bar** |
| Fluid Dreams | `fluid-dreams` `fa2553d64` | 273-295 | 451-474 | two changes to judge | done |
| Verdant Hills | `verdant-hills` `13b6aef94` | 288-293 | 411-414 | one change to judge | done |
| Kaleidosonic | none | 325 (the record's) | | | profiled only |
| Summer | `summer` `4ea70fc16` | 306-314 | 415-418 | none | done |
| Sunbraid | `sunbraid` `8132736db` | 311-314 | 628-631 | none | done |
| Moonlit Greenhouse | none | 339 (the record's) | | | a patch written, not applied or measured |
| Sunfall | none | 349 (the record's) | | | not started |
| Spring | none | 351 (the record's) | | | not started |
| Murmuration | none | 380 (the record's) | | | not started (profile it first) |
| High Coast | none | 387 (the record's) | | | not started |

Sunbraid in wet weather (its heaviest state): 269-270 on main, 559-560 on the branch. One of
Summer's six rounds on the branch read 390 / 366 / 313, the first cell after its server started, with
no cause found; the other five agree within 1 % and its record says so.

Every finished theme holds 240 Hz with under 0.5 % late frames in each window, and its tiers are
still in order; the figures are in each record.

## 2. What the owner has to judge

**Changes of look**, each with pictures of main and the branch at the same moment. The folders are
under `C:\Users\olovm\bench-runs\theme-fleet-2026-12\`.

1. **Thermal Bloom**, High only. The steam is marched at 0.42 of the frame's size, not 0.50, and
   High's pixel ratio is 1.10, not 1.15. `opt\thermal-bloom\shots\pair-rest-stair.png`,
   `pair-rest-far.png`, `pair-storm-steam.png`. Without these two steps the heaviest storm is 388 fps.
2. **Fluid Dreams.** A new march finds the same liquid more exactly; two places show it. The crater
   a second after a four-line clear is a slim bright crescent along its rim, where main drew a flat
   white slab with a jagged end (`opt\fluid-dreams\shots\pair-crater.png`: main, branch, reference).
   A twist's funnel has a smooth lip, where main ringed it with saw teeth (`pair-funnel.png`). If the
   larger glow in the crater is missed it can be put back on purpose in the shading, at no cost.
3. **Verdant Hills**, High only. The pixel ratio is 1.15, not 1.25. `opt\verdant-hills\shots\pair-rest-grass-2x.png`, `pair-rest-grass-1x.png`,
   `pair-rest-hills-1x.png`, `pair-rest-sky-1x.png`. Without it the worst storm is 384-391 fps.
   **This one may not be needed any more**: see §4, item 1.

Summer and Sunbraid have nothing to judge at a fixed moment: their captures are the same as main's
(Sunbraid's byte for byte). What is new in both is in motion only, above a 120 Hz display rate: the
bloom and the soft light in the air are drawn at most 120 times a second (§5, lever 4).

**One open decision, Grainfields.** It cannot reach 400 with 4× multisampling at today's barley
density by the levers tried on its branch. Its record lays out the choice (pictures in
`opt\grainfields\shots\barley-*.png`). Before deciding, try lever 4 there (§4, item 2): it was found
after Grainfields was done.

**Merging.** Six theme branches wait (and `perf/fleet-400-handover`, which holds only this page). Each adds one file under `docs/theme-fleet-400/` and the same five
lines at the end of `docs/THEME_FLEET_240_2026-12.md` (byte for byte, so they merge in any order).
Summer and Sunbraid both add `src/themes/shared/paced-passes.js` and its test, the same file in both.

## 3. In the game's own shots

Before and after from the game at the same moments, beside the fleet's shots, in
`bench-out\perf-lidopen-high-vsync\shots\`: `<theme>.rest.opt-before.jpg`, `.rest.opt-after.jpg`,
`.storm.opt-before.jpg`, `.storm.opt-after.jpg`, for thermal-bloom, grainfields, fluid-dreams,
verdant-hills, summer and sunbraid.

## 4. What is left, in order

1. **Verdant Hills, a second look (short).** Pace its bloom and sun shafts (lever 4), then measure
   with High's pixel ratio back at 1.25. If the worst window holds 400, the branch needs no change
   of look at all. In Summer the same step was worth 0.47 ms of a 2.67 ms frame.
2. **Grainfields.** Pace its bloom, its light in the air and its cloud deck's march (0.30 ms at rest,
   0.52 in the storm). It already draws its barley nearest first. It needs about 1.2 ms out of a
   3.7 ms frame, so this alone will not do it, but it changes what the owner's call is about.
3. **Kaleidosonic** (a session of its own). Profile on main: the scene pass is 1.41 ms at rest and
   2.29 in the storm. The cost is the trance (a chain of 8): it deepens the marched field from 3
   inversions to 5 (`TEMPLE.detailRest`, `detailDeep`), 1.43 → 2.07 ms in the playground. The march's
   step count feeds the stone's shading (`occ = 1 − used/steps`), so any change to the march is a
   change of look. Not tried: the strike factors worked out on the CPU (both strike loops take an
   `exp()` of uniforms at every pixel), early outs in `beamsAlong`, the paced bloom, skipping levels
   finer than a pixel. Data in `opt\kaleidosonic\pg\`.
4. **Moonlit Greenhouse.** Its 1.04 ms pass is the march through the misty air at half size, drawn
   on every frame. `opt\moonlit-greenhouse\patch\p1.mjs` paces it and the bloom (apply it with
   `node apply.mjs p1.mjs` in that folder, on a new branch; it is **written but never applied, built
   or measured**). Its camera sways slowly enough for the pace to hold, but a hard drop's jolt and
   the pointer turn the lens every frame, and on those frames the march is drawn as before: check the
   storm windows, not only rest. Add the test line (`post.paced.nodes`) as Sunbraid's branch does.
5. **Sunfall**: six instanced jungle sets, about 1.1 ms together (try lever 1, nearest first), and
   a full-size quad pass of 0.62 ms (find out what it is first).
6. **Spring**: the meadow 0.49 ms, the river 0.41, the forest 0.28.
7. **Murmuration**: profile it first. The audit found a 4× canvas under a post chain, where the 4×
   changes no pixel.
8. **High Coast**: the final canvas pass costs 0.84 ms where a copy elsewhere costs 0.05-0.10.

## 5. The levers, in the order to try them

What changes no pixel first, then what looks the same, then what looks different and at least as
good. Measure every step: in Verdant Hills, Summer and Sunbraid the first guess at where the time went
was wrong.

1. **Instances nearest the lens first, inside one draw** (no pixel changes). Sorted once when the
   scene is built, into 2048 steps of depth. Verdant Hills' scene pass 2.19 → 1.72 ms, Summer's
   1.87 → 1.63. `SummerMeadow.nearestFirst()` is the pattern.
2. **The sky drawn last among the solids** (no pixel changes): a `renderOrder` above the rest,
   `depthTest` on, `depthWrite` off. Summer 1.63 → 1.45 ms. Sunbraid already did this.
3. **A cheap test before an expensive loop** (no pixel changes). Sunbraid's land asked 44 shadow
   cylinders about 3 suns at every pixel; one bounding cylinder for each tower, tested first, took
   the scene pass from 1.77 to 0.88 ms (`nearCasters()` in `sunbraid-tsl.js`). Find such a loop by
   switching parts of a shader off from the URL, one at a time (`opt\sunbraid\patch\e1.mjs`).
4. **Soft full-screen passes at their own pace** (nothing changes up to a 120 Hz display; above
   it the soft light trails what moves by 8 ms at most). three's bloom is twelve render passes, and
   a pass costs far more of the frame than its GPU time: Summer's fifteen read 0.30 ms and cost
   0.5 ms. `src/themes/shared/paced-passes.js` wraps a node's `updateBefore` and draws it at most
   120 times a second, and at once when the lens has turned 0.02° or moved 5 mm, or the frame has
   changed size. Use: `this.paced = new PacedPasses().add(bloomNode).add(airNode)`, then
   `this.paced.begin(camera, renderer)` before `pipeline.render()`. **Copy the file and its test
   byte for byte** (`git checkout perf/fleet-400-summer -- src/themes/shared/paced-passes.js
   tests/unit/paced-passes.test.js`). What a paced pass draws must be applied with its gain in the
   output pass, so a flash still follows every frame.
5. **A slow march paced, with its last result reprojected** (Verdant Hills' clouds at 75 Hz).
6. **Fewer pixels** (a change of look): the march's size, High's pixel ratio. Last, and shown.

**Measured not to help**: wind or vertex arithmetic in a meadow, leaving out plants outside the
frame, drawing the ground after the grass, pacing three's `reflector()` by wrapping its
`updateBefore` (the mean frame got slower: 4.0 ms against 2.65). A TSL `Return()` inside an `If` is a
WGSL parse error in r187.

## 6. How to resume

**Conditions, before any measurement.** Performance mode, on AC, lid open. Check
`nvidia-smi -q -d POWER` prints "Current Power Limit : 175.00 W" (95 W means Balanced: ask the owner
to switch). No vitest, build, lint or capture while a bench cell runs.

**Trees.** Work tree `C:\Users\olovm\repos\serenity-blocks-fleet400` (a branch for each theme, from
origin/main). Main's build tree `C:\Users\olovm\repos\serenity-blocks-fleet400-main` (detached at
`59bd3d4da`; if origin/main has moved, rebuild main and measure "before" again). Never switch the
shared checkout's branch, never `git stash`, never `npm ci` in the shared checkout.

**Servers** (all stopped at the end of this session; start them again):

```powershell
# the game, built: main on 4371, the branch on 4372
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','preview','--outDir','C:/Users/olovm/bench-runs/theme-fleet-2026-12/builds/main-59bd3d4da','--port','4371','--strictPort','--host','127.0.0.1' -WorkingDirectory C:\Users\olovm\repos\serenity-blocks-fleet400-main -WindowStyle Hidden -PassThru
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','preview','--outDir','C:/Users/olovm/bench-runs/theme-fleet-2026-12/builds/<build>','--port','4372','--strictPort','--host','127.0.0.1' -WorkingDirectory C:\Users\olovm\repos\serenity-blocks-fleet400 -WindowStyle Hidden -PassThru
# the playground: main's tree on 5271, the work tree on 5272; in each tree:
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','--port','<5271 or 5272>','--strictPort','--host','127.0.0.1' -WorkingDirectory <tree> -WindowStyle Hidden -PassThru
```

Write every PID you start into `logs\day3-pids.txt`, and stop only those, by PID, after checking each
one's command line. The two loggers (nvidia-smi and GPU processes) start as the first handover's §3
shows.

**Build a branch**: in the work tree,
`VITE_DEV_HARNESS=1 node node_modules/vite/bin/vite.js build --outDir C:/Users/olovm/bench-runs/theme-fleet-2026-12/builds/<name> --emptyOutDir`
(about 23 s), then swap the server on 4372.

**The bench** (`C:\Users\olovm\bench-runs\theme-fleet-2026-12\tools\`; A is main, B the branch):

```bash
run() { node mkplan-opt.mjs "$@" > /dev/null && node drive2.mjs ../plans/$2.json > ../logs/drive-$2.log 2>&1; }
run ab opt-xx-ab1 <theme> 3                 # interleaved A/B, three rounds
run vsync opt-xx-vsyncB <theme> B           # 240 Hz, with shots; then: node analyze.mjs cadence opt-xx-vsyncB
run tiers opt-xx-tiersB <theme> B           # six tiers
node mkplan-opt.mjs probe opt-xx-after <theme> B passes,passes-storm   # GPU ms per pass (also census)
```

A fourth argument passes extra bench arguments (Sunbraid's wet weather:
`--eval-file=…/tools/own/sunbraid.js`). Each log line reads "rest X fps, storms S1 / S2". A probe
cell ends with "ERROR exit-after-eval" by design; its data is in
`bench-out\<tag>\cells\<theme>.json` under `phases.evalAfterLoad`. The pass profile runs near 60 fps,
so a paced pass still shows on every frame there. Do not run `tools/report-ab.mjs`.

**The playground probes** (same folder):

```bash
node pgprobe.mjs 2 1964 1227 "main=http://localhost:5271/playground.html?effect=<id>&quality=High" "new=http://localhost:5272/…" | tee out.txt; node pgmin.mjs "scene|,frame" < out.txt
timeout 120 node pgeval.mjs 1964 1227 "<url>&maxFps=30&t=20" ../opt/summer/pg/ok.js shot.png 2500
node pngdiff.mjs main.png new.png diff.png 8
```

`pgprobe`'s "frame" is a median: for anything paced, read `mean` on the same line, and trust the
game's own windows. `opt\<theme>\patch\apply.mjs <module>` applies exact-string patches, all or
nothing; the patch modules of each theme are its change, step by step.

**Before each push**: the theme's tests with `theme-settings-contract` and
`theme-post-look-antialias` (vitest from PowerShell, at `C:\…` with a capital drive letter),
`npm run lint:ci`, `git add`, then `npm run check:ip-strings` (it prints "chiral is down to 751": that
is on main too; do not `--update`). A shader has a size budget in its theme's shader test (Sunbraid's
land went over it with four inline copies of a test, and under it again with one laid-out function).

**For each theme**: a branch from origin/main; "before" measured on today's main; the record in
`docs/theme-fleet-400/<theme>.md`; the §15 pointer appended with
`git show perf/fleet-400-thermal-bloom:docs/THEME_FLEET_240_2026-12.md | tail -n 5 >> docs/THEME_FLEET_240_2026-12.md`
(check `git diff perf/fleet-400-grainfields -- docs/THEME_FLEET_240_2026-12.md` prints nothing); the
game's shots copied beside the fleet's; push, do not merge.

## 7. A prompt to start the next session

> Continue the theme fleet's 400 fps pass. Read `docs/THEME_FLEET_400_HANDOVER_2026-12-08.md` on the
> branch `perf/fleet-400-handover` (a copy is at
> `C:\Users\olovm\bench-runs\theme-fleet-2026-12\HANDOVER-400-2026-12-08.md`) and the newest records
> on the `perf/fleet-400-*` branches. Same rules as before: one theme to a branch from origin/main,
> measure "before" on today's main, no pixel changed where that is enough, show me every change of
> look, push but do not merge until I say so. Check the power limit (175 W) and the 240 Hz panel
> before measuring, and stop your own servers and loggers by PID when you are done. Take §4 in order:
> Verdant Hills' second look, Grainfields, Kaleidosonic, Moonlit Greenhouse, Sunfall, Spring,
> Murmuration, High Coast.
