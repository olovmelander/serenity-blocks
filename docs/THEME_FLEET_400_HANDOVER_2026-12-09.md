# Theme fleet at 400 fps: handover (2026-12-09, the second day)

The optimization pass that [THEME_FLEET_240_HANDOVER_2026-12.md](THEME_FLEET_240_HANDOVER_2026-12.md)
set up: every theme at 400 fps or more in its worst window on High, and every theme at least as
stunning as before. This page says what is finished, what is left, and where to pick it up. Each
theme that was worked on has its own record in `docs/theme-fleet-400/<theme>.md`, with its before and
after, what changed, and every change of its look: on main for the merged themes, on the theme's
branch for the others.

Measured throughout on the record's machine in Performance mode, on AC, lid open (the panel at
240 Hz), GPU power limit 175 W. Day one against main `59bd3d4da`, day two against `dac229cac`.

## 1. Where the twelve themes stand

Worst window on High, uncapped, interleaved A/B against main (fps).

| Theme | Main | Now | Look | State |
|---|---:|---:|---|---|
| Thermal Bloom | 235-239 | 431-440 | two small changes (High) | **merged**, PR 430 |
| Fluid Dreams | 273-295 | 451-474 | the crater and the funnel drawn more exactly | **merged**, PR 431 |
| Verdant Hills | 284-292 | 427-435 | see its record | **merged**, PR 432 |
| Summer | 306-314 | 415-418 | none | **merged**, PR 433 |
| Sunbraid | 311-314 | 628-631 | none | **merged**, PR 434 |
| Moonlit Greenhouse | 311-312 | 461-468 | none at a fixed moment | **merged**, PR 435 |
| Sunfall | 320-325 | 437-449 | far crowns from fewer triangles | **merged**, PR 436 |
| Murmuration | 352-354 | 433-440 | none | **merged**, PR 437 |
| High Coast | 351-370 | 501-525 | the shafts' haze a little smoother (mean 0.2 of 255) | **merged**, PR 438 |
| Grainfields | 272-275 | 409-416 | far shelterbelts from a third of the needles, each three times as wide: the same at the game's size; nothing else | **merged**, PR 439 |
| Spring | 320-324 | 347-349 | none | **not at the bar**; pushed (`perf/fleet-400-spring` `11998dadd`, main merged in), no PR |
| Kaleidosonic | 314-318 | 315-319 (rest 470-483 → 516-519) | none | **not at the bar**; pushed (`perf/fleet-400-kaleidosonic` `49a6455c7`), no PR |

Ten of the twelve are at the bar and on main (`61e78d6cf`).
Spring and Kaleidosonic are faster than main with nothing to see of it in the picture, and under the bar.

Every merged theme holds 240 Hz with under 0.5 % late frames in each window, and its tiers are
still in order; the figures are in each record. The gains reach the other tiers too: Medium to
Extreme gain about as much as High in every theme, Minimal and Low only where they have what
changed.

## 2. The owner's decisions

1. **No review of changes of look is needed**, on any theme (2026-12-08). (This waives the review
   step. It is not leave for a plain trim that leaves a theme poorer: the pass's own rule stands.)
2. **Themes that are finished may be merged**, through pull requests (2026-12-08).
3. **Spring and Kaleidosonic are not merged**: gains with no change of look, under the bar. Ask the
   owner whether to merge them as they are. (Each branch has main merged in or starts from the
   second day's main, and its tests pass.)
4. **Nothing is skipped** (2026-12-09): every step of a theme's "done" list is carried out, and a
   measured lever is built, not left as a plan.
5. **The session runs until the usage limit, and never shuts the computer down** (2026-12-09). So a
   session can end without a wrap-up: this page is kept current as the work goes, and §5 lists the
   servers and loggers that may still be running.

## 3. What is left, in order

1. **Spring.** 0.4 ms short (2.87 ms a frame in the worst window, 348 fps; rest 378). Measured
   again on day two with a hide switch that works (`opt\spring\patch\temp-hide.mjs` adds one to
   the playground effect; never commit it. A probe with `hide=` on the effect as committed hides
   nothing and proves nothing). The scene pass in the playground (`opt\spring\pg\probe-33-flood-parts.txt`):
   2.2 ms at rest, 2.33 to 2.42 in a flood (`combo=8&event=quad&eventAge=1.5&locks=10`). In the
   flood **the fall's mist is 0.27 ms**, the storm's whole extra cost and more, and the river 0.41
   (0.35 at rest); the fall's water, the motes, the air, the bow, the fish and the birds measure
   nothing. Tried and dropped, no gain: the meadow's eight patch rows switched off (`probe-31`);
   the empty pixels of a puff's card discarded before their light is worked out (`probe-34`,
   `patch\p5.mjs`). So the mist's cost is its covered pixels, blended over the 4× target: 360
   puffs, many deep, each swollen by the flood. What is left for it is the mist in a map of its
   own at half size, laid over the scene by the output pass (levers 8 and 9 below). It needs the
   scene's depth, so the meadow's blades and the trees in front still hide it, and an upsample
   that keeps their edges: a piece of work of its own. That takes the storm windows to about
   rest's 378. The last 0.15 ms then has to come from the river (seventeen of its reads still
   take the 8× filter; its rows are a tenth of a pixel tall where it runs away from the eye) or
   from the meadow's far plants (fewer, wider, by size on screen, as Grainfields' `coarseSpray()`
   does for needles). The exact levers noted on day one (the banks' early out, the sky's plain
   filter) are smaller than the probe's noise. Spring's record on its branch still says the
   flood's cost is the mist without the number: add these figures when the branch is next touched.
2. **Kaleidosonic.** Its frame is one march of the temple at every pixel (2.29 of 2.76 ms in the
   trance), and in a trance the kaleidoscope wheels the lens, so the pace helps only at rest. Its
   record lists what was weighed and not taken; together the three that keep the look are about
   0.6 ms on paper (390 fps): the bloom allowed to trail a wheeling lens by one of its own texels
   (needs a `turn` option on `PacedPasses`), the march under the board's card at a coarser grain,
   FXAA folded into the output pass. Reaching 400 honestly needs a cheaper temple: a design decision.
3. **When all twelve are done**: one fleet run on High (the first handover's §3) to confirm no theme
   is under 400, and the fleet record's table brought up to date.

## 4. The levers, in the order to try them

What changes no pixel first, then what looks the same, then what looks different and at least as
good. Measure every step: the first guess at where the time went was wrong in most themes.

1. **Instances nearest the lens first, inside one draw** (no pixel changes). `SummerMeadow.nearestFirst()`.
2. **The sky drawn last among the solids** (no pixel changes): a `renderOrder` above the rest,
   `depthTest` on, `depthWrite` off.
3. **A cheap test before an expensive loop** (no pixel changes): `nearCasters()` in `sunbraid-tsl.js`;
   Grainfields' `gapBounds` (one circle round every live row of an event table, written on the CPU;
   a point outside it skips the loop). Look for it wherever the storm windows are the worst: a
   table of live events read in a loop by a full-screen function is paid at every pixel of the sky
   and at every step of a march. In Grainfields that loop was the whole of the storm's extra cost
   (the deck's march 0.53 → 0.28 ms, the scene 0.1 ms), and no playground state without locks showed it.
   (Moving a value that is one for a whole instance, a tree's sunlight, from the pixels to the
   vertex stage was no gain there: a far needle has as many vertices as shaded pixels under 4×
   multisampling and more without it, so Minimal to Medium ran 3 to 7 % slower. Measure the tiers.)
4. **Soft full-screen passes at their own pace** (`src/themes/shared/paced-passes.js`): the bloom's
   twelve passes, god rays, a march in the air. At most 120 times a second, at once when the lens
   turns or moves. Nothing changes up to a 120 Hz display. A pass costs far more of the frame than
   its GPU time (the CPU sets each one up): Grainfields gained 1 ms where the passes' GPU time said
   0.5. A far, slow march can take a slower pace of its own (`new PacedPasses({ hz: 60 })`,
   Grainfields' cloud deck); a lens that only breathes never trips the turn test.
5. **A slow march paced, with its last result reprojected** (Verdant Hills' clouds).
6. **Level of detail by size on screen** for instanced meshes whose triangles are smaller than a
   pixel under 4× multisampling (`sunfall-crown-lod.js`; Grainfields' `coarseSpray()` in
   `grainfields-forest.js`: beyond 240 m every third needle, three times as wide, in a draw of its
   own, so a crown covers what it covered). Find the cost first by leaving parts out under
   `pace=0`: there the foliage was 0.46 ms and the bark, the stems and the far sprites nothing.
7. **An anisotropic filter only on the reads that show it** (Spring's river: a second copy of the
   noise texture with `anisotropy` 1).
8. **A slow, costly background held in a texture of its own** (Murmuration's sky): drawn at the
   paced rate, added by the post chain's output pass, with only the quick parts left in the scene.
   Add it in the output pass, do not have a mesh in the scene show it: a full-screen copy into a 4×
   multisampled target costs 0.14 ms by itself.
9. **A march in the output pass moved to a map of its own** (High Coast's shafts, Spring's): paced,
   and at half size where it is soft light. `rtt(node, null, null, { autoUpdate: false, resolutionScale })`,
   `map.textureNeedsUpdate = true` on the frames that want it, `paced.add(map)`.
10. **Fewer pixels** (a change of look): the march's size, High's pixel ratio. Last.

**Facts that cost time.** In three r187 a full-screen output pass to the canvas is single-sampled
whatever `renderer.samples` says, so "a 4× canvas under a post chain" (the fleet record) costs
nothing any more. `pass(scene, camera)` with no `samples` inherits the renderer's. A regex written
inside a patch module's template literal loses its backslashes: build them from
`String.fromCharCode(92)` or edit the file directly. A TSL `Return()` inside an `If` is a WGSL parse
error. Pacing three's `reflector()` by wrapping its `updateBefore` made the frame slower. A theme's
playground switch must be listed in `src/ui/url-parameters/playground-parameters.js` where the theme
has a catalog test (High Coast, Grainfields, Painted Ages, Pyrestorm).

## 5. How to resume

**Conditions, before any measurement.** Performance mode, on AC, lid open. Check
`nvidia-smi -q -d POWER` prints "Current Power Limit : 175.00 W" (95 W means Balanced: ask the owner
to switch) and that the display probe reads about 240 fps. No vitest, build, lint or capture while a
bench cell runs.

**Trees.** Work tree `C:\Users\olovm\repos\serenity-blocks-fleet400` (on
`perf/fleet-400-grainfields`; switch it to the theme's branch). Main's build tree
`C:\Users\olovm\repos\serenity-blocks-fleet400-main` is detached at `dac229cac` and
`builds\main-dac229cac` is built from it. Main has moved since (High Coast, Grainfields): no Spring or
Kaleidosonic file changed, but "before" is today's main, so update that tree and build main again
before the next A/B. The trial tree `C:\Users\olovm\repos\serenity-blocks-fleet400-trial` holds the
branch `perf/fleet-400-handover` (this page). Before any `git worktree remove`, take a tree's
`node_modules` junction away with `cmd /c rmdir`, never `rm -rf`.
Never switch the shared checkout's branch, never `git stash`, never `npm ci` in the shared checkout.

**Servers and loggers.** `logs\day3-pids.txt` lists every PID the second day started. If the session
ended at the usage limit they are still running: the nvidia-smi logger (13140, writing
`logs\nvidia-smi-1s-day4.csv`), the GPU-process logger (26916), the previews on 4371 (25100,
`builds\main-dac229cac`) and 4372 (the last "preview 4372" line of
`day3-pids.txt`; earlier lines are servers already stopped), the playground servers on 5271 (34364,
main's tree) and 5272 (17828, the work tree). Check each one's command line
(`Get-CimInstance Win32_Process -Filter "ProcessId=<pid>"`) and stop it by PID; never by image
name. A restart of the computer ends them too. To start them again:

```powershell
# the game, built: main on 4371, the branch on 4372
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','preview','--outDir','C:/Users/olovm/bench-runs/theme-fleet-2026-12/builds/<main build>','--port','4371','--strictPort','--host','127.0.0.1' -WorkingDirectory C:\Users\olovm\repos\serenity-blocks-fleet400-main -WindowStyle Hidden -PassThru
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','preview','--outDir','C:/Users/olovm/bench-runs/theme-fleet-2026-12/builds/<build>','--port','4372','--strictPort','--host','127.0.0.1' -WorkingDirectory C:\Users\olovm\repos\serenity-blocks-fleet400 -WindowStyle Hidden -PassThru
# the playground: main's tree on 5271, the work tree on 5272; in each tree:
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','--port','<5271 or 5272>','--strictPort','--host','127.0.0.1' -WorkingDirectory <tree> -WindowStyle Hidden -PassThru
```

Write every PID you start into `logs\day3-pids.txt`, and stop only those, by PID, after checking each
one's command line. The two loggers (nvidia-smi and GPU processes) start as the first handover's §3
shows.

**Build a branch**: in the work tree,
`VITE_DEV_HARNESS=1 node node_modules/vite/bin/vite.js build --outDir C:/Users/olovm/bench-runs/theme-fleet-2026-12/builds/<name> --emptyOutDir`
(about 32 s), then swap the server on 4372.

**The bench** (`C:\Users\olovm\bench-runs\theme-fleet-2026-12\tools\`; A is main, B the branch):

```bash
run() { node mkplan-opt.mjs "$@" > /dev/null && node drive2.mjs ../plans/$2.json > ../logs/drive-$2.log 2>&1; }
run ab opt-xx-ab1 <theme> 3                 # interleaved A/B, three rounds
run vsync opt-xx-vsyncB <theme> B           # 240 Hz, with shots; then: node analyze.mjs cadence opt-xx-vsyncB
run tiers opt-xx-tiersB <theme> B           # six tiers
run probe opt-xx-after <theme> B passes,passes-storm   # GPU ms per pass
```

Each log line reads "rest X fps, storms S1 / S2". A probe cell ends with "ERROR exit-after-eval" by
design; its data is in `bench-out\<tag>\cells\<theme>.json` under `phases.evalAfterLoad`. The pass
profile runs near 60 fps, so a paced pass still shows on every frame there. A 240 Hz cell that reads
about 32 fps throughout is a bad run (seen once, cause unknown): run it again. Do not run
`tools/report-ab.mjs`.

**The playground probes** (same folder):

```bash
node pgprobe.mjs 2 1964 1227 "main=http://localhost:5271/playground.html?effect=<id>&quality=High" "work=http://localhost:5272/…" > out.txt
timeout 150 node pgeval.mjs 1964 1227 "<url>&maxFps=30&t=20" trivial-eval.js shot.png 3500
node pngdiff.mjs main.png new.png diff.png 8
node where.mjs main.png new.png 24          # where two captures differ (the playground's own fps label can)
node crop.mjs in.png out.png x y w h 4      # a region, enlarged; node pair.mjs out.png a.png b.png puts two side by side
```

`pgprobe`'s "frame" is a median: for anything paced, read `mean` on the same line, and trust the
game's own windows. Murmuration's frame on High is 2135 × 1333, most others' 1964 × 1227.
`opt\<theme>\patch\` holds each theme's exact-string patch scripts, all or nothing per file.

**Before each push**: the theme's tests with `paced-passes`, `theme-settings-contract`,
`theme-post-look-antialias` and `url-parameter-catalog` (`npx vitest run …` from Bash inside the
work tree), `npm run lint:ci` (409 errors is the baseline), `git add`, then
`npm run check:ip-strings` (it prints "chiral is down to 751": that is on main too; do not `--update`).

**For each theme**: a branch from origin/main; "before" measured on today's main; the record in
`docs/theme-fleet-400/<theme>.md`; the game's shots copied beside the fleet's
(`bench-out\perf-lidopen-high-vsync\shots\<theme>.{rest,storm}.opt-{before,after}.jpg`).

**Landing a finished theme** (the owner's routine): a pull request against main; when its test
(about 18 minutes) and build checks are green and no other session's deploy is running on main
(`gh run list --branch main`; a push cancels it),
`gh pr merge <n> --merge --subject "Merge <title> (#<n>)" --body-file <description> --match-head-commit <full sha>`.

**Usage.** `node tools\usage-live.mjs fable` prints the weekly window the owner quotes
(`seven_day_overage_included.utilization`). The second day ran at about 5 points an hour.

## 6. A prompt to start the next session

> Continue the theme fleet's 400 fps pass. Read `docs/THEME_FLEET_400_HANDOVER_2026-12-09.md` on the
> branch `perf/fleet-400-handover` (a copy is at
> `C:\Users\olovm\bench-runs\theme-fleet-2026-12\HANDOVER-400-2026-12-09.md`) and the records in
> `docs/theme-fleet-400/`. Same rules as before: one theme to a branch from origin/main, measure
> "before" on today's main, no pixel changed where that is enough, never a plain trim, nothing
> skipped. I do not need to review changes of look, and a theme that reaches the bar may be merged
> through a pull request. Check the power limit (175 W) and the 240 Hz panel before measuring, and
> stop your own servers and loggers by PID when you are done (§5 lists any the last session left
> running). Take §3 in order.
