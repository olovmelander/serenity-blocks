# Theme fleet at 400 fps: the finished pass and its handover (2026-12-09)

The optimization pass that [THEME_FLEET_240_HANDOVER_2026-12.md](THEME_FLEET_240_HANDOVER_2026-12.md)
set up: every theme at 400 fps or more in its worst window on High, and every theme at least as
stunning as before. **The pass is finished**: all twelve themes are on main and a closing run of the
whole fleet found none under 400. This page says what was done, what is open, which levers did the
work, and how to set the bench up again. Each theme that was worked on has its own record in
`docs/theme-fleet-400/<theme>.md`, with its before and after, what changed, and every change of its
look; the fleet record's §15 ([THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md)) has the tables.

Measured throughout on the record's machine in Performance mode, on AC, lid open (the panel at
240 Hz), GPU power limit 175 W. Day one against main `59bd3d4da`, day two against `dac229cac`
(Grainfields), `61e78d6cf` (Spring) and `f96c5c8fc` (Kaleidosonic).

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
| Spring | 335-342 | 404-409 | none (mean 0.07-0.17 of 255) | **merged**, PR 440 |
| Kaleidosonic | 306-311 | 478-493 | none at 240 fps or slower; above about 276 fps each frame marches half of the temple's pixels (below) | **merged**, PR 441 |

All twelve are at the bar and on main (`96002ac88`).

Every merged theme holds 240 Hz with under 0.5 % late frames in each window, and its tiers are
still in order; the figures are in each record. The gains reach the other tiers too: Medium to
Extreme gain about as much as High in every theme, Minimal and Low only where they have what
changed.

**Kaleidosonic's gain is of another kind, and should be quoted with that said.** Its frame is one
march of the temple at every pixel, with nothing to pace, hold or move. When frames come faster
than a 240 Hz panel shows them (above about 276 a second) each frame marches half of the picture's
2 × 2 blocks and keeps the other half from the frame before. At 240 frames a second or slower every
frame is whole, as on main; a still moment is identical pixel for pixel; a moving one lies between
two whole frames about 2 ms apart (its record has the figures and an eight-times zoom). The owner
was told in these words on 2026-12-09.

## 2. The owner's decisions

1. **No review of changes of look is needed**, on any theme (2026-12-08). (This waives the review
   step. It is not leave for a plain trim that leaves a theme poorer: the pass's own rule stands.)
2. **Themes that are finished may be merged**, through pull requests (2026-12-08).
3. **Spring and Kaleidosonic were to go on until they reached 400** (2026-12-09); both did.
4. **Nothing is skipped** (2026-12-09): every step of a theme's "done" list is carried out, and a
   measured lever is built, not left as a plan.
5. **The session runs until the usage limit, and never shuts the computer down** (2026-12-09). So a
   session can end without a wrap-up: this page is kept current as the work goes, and §5 lists the
   servers and loggers that may still be running. (Later the same day: the owner resets the usage
   before it runs out, so the work goes on.)

## 3. What is left, in order

Nothing: the twelve themes are on main and the closing fleet run is read (below).

**The closing fleet run.** All 63 themes on High, uncapped, one round, on the build with all twelve changes
(`opt-fleet-final-r1`, 2026-12-09): 63 cells, no errors, no throttling, and **no theme under 400 in
its worst window**. The lowest: Neon District 410, Spring 412, Grainfields 414, Bioluminescence 427,
Verdant Hills 435, Luminous Tides 437, Summer 439. The fleet record has the whole table and what it
shows beside the baseline ([THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md), §15b): the
themes the pass did not touch read a median 4 % under their baseline figure, part of it the
Anti-aliasing switch that reached every theme on 2026-12-05, and Black Hole's cell (682) was a slow
spell on the CPU side (measured again the same day: 1034-1038).

**Open, outside the pass** (found on the way; none is from a change the pass made):

- **Kaleidosonic at Low can freeze as it takes over.** In the bench, uncapped, the page froze
  (frames and timers both) at the moment the theme before it was retired and Kaleidosonic ran alone:
  in 2 of 14 Low cells on main's own build, 5 of 29 on the branch, never at another tier. The
  renderer does not crash and the console stays empty. Cause not found; whether a player can meet
  it is not known. Kaleidosonic's record has the runs (`opt-ks2-mainLow`, `-dbg`: the build
  `ks-w2dbg` logs once a second from the theme's own frame).
- **A 240 Hz cell that reads about 32 fps from start to end** was seen once on the first day
  (Kaleidosonic, main), cause unknown; its repeat ran at 240.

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
8b. **A cloud of many transparent layers in a half-size map of its own** (Spring's spray,
   `spring-mist.js` `MIST_MAP`): where soft puffs lie many deep over a 4× multisampled scene, every
   layer is blended into every sample. Drawn into a single-sampled map at half size and laid over
   the scene by one triangle that stands where the puffs stood in the scene's order (it discards
   where the map is empty, so it is not the full-screen copy of lever 8), the same cloud costs a
   sixteenth of the blending, and what is drawn after it and the bloom see the scene they saw.
   The puffs read the scene pass's depth themselves (`texture(scenePass.renderTarget.depthTexture)`,
   not the pass's texture node, which would redraw the scene first) and fade where they meet the
   land. The map is drawn before the scene, at the paced rate. Spring's worst window went from
   347-349 to 404-409 fps on this alone; discarding the puffs' empty pixels had gained nothing,
   which is how to tell blending from shading.
9. **A march in the output pass moved to a map of its own** (High Coast's shafts, Spring's): paced,
   and at half size where it is soft light. `rtt(node, null, null, { autoUpdate: false, resolutionScale })`,
   `map.textureNeedsUpdate = true` on the frames that want it, `paced.add(map)`.
9b. **A full-screen march in two fields when frames outrun the panel** (Kaleidosonic,
   `kaleidosonic-fields.js`): for a theme whose frame is one march at every pixel, with nothing to
   pace, hold or move. Above about 276 frames a second each frame marches half of the picture's
   2 × 2 blocks and the scene pass keeps the other half (`scenePass.autoClearColor = false` on a
   split frame). The resting blocks are cut by a depth mask drawn first, not by a branch or a
   discard in the shader: the four pixels of a quad run together, so those save nothing, and the
   blocks must be the rasteriser's own quads for `fwidth` to hold. At 240 frames a second or
   slower every frame is whole. This is a change of what is drawn, not a cheaper frame: a still
   moment is identical, a moving one lies between two frames. Say so wherever the number is quoted.
10. **Fewer pixels** (a change of look): the march's size, High's pixel ratio. Last.

**Facts that cost time.** In three r187 a full-screen output pass to the canvas is single-sampled
whatever `renderer.samples` says, so "a 4× canvas under a post chain" (the fleet record) costs
nothing any more. `pass(scene, camera)` with no `samples` inherits the renderer's. A regex written
inside a patch module's template literal loses its backslashes: build them from
`String.fromCharCode(92)` or edit the file directly. A TSL `Return()` inside an `If` is a WGSL parse
error. Pacing three's `reflector()` by wrapping its `updateBefore` made the frame slower. A theme's
playground switch must be listed in `src/ui/url-parameters/playground-parameters.js` where the theme
has a catalog test (High Coast, Grainfields, Painted Ages, Pyrestorm). A browser that draws as fast
as it can hands out its frames in bursts (half a millisecond apart, then four): judge a pace on the
mean of the last frames, never frame by frame. The game's pass profile draws under 240 frames a
second while it reads its timers, so anything that switches on above that must be held on for the
profile. `pgprobe.mjs` on the WebGL2 backend ends with an error after its rows (no GPU timers
there): check afterwards that it left no headless Chrome running.

## 5. How to resume

**Conditions, before any measurement.** Performance mode, on AC, lid open. Check
`nvidia-smi --query-gpu=enforced.power.limit --format=csv,noheader` prints 175.00 W (95 W means
Balanced: ask the owner to switch) and that a 240 Hz cell reads about 240 fps. No vitest, build,
lint or capture while a bench cell runs.

**Trees.** Three work trees of the repo were used and are left in place: the work tree
`C:\Users\olovm\repos\serenity-blocks-fleet400` (one theme's branch at a time), main's build tree
`C:\Users\olovm\repos\serenity-blocks-fleet400-main` (detached at `f96c5c8fc`;
`builds\main-f96c5c8fc` is built from it) and `C:\Users\olovm\repos\serenity-blocks-fleet400-trial`.
"Before" is today's main: when main has moved, update the build tree and build main again before the
next A/B. Before any `git worktree remove`, take a tree's `node_modules` junction away with
`cmd /c rmdir`, never `rm -rf`. Never switch the shared checkout's branch, never `git stash`,
never `npm ci` in the shared checkout.

**Servers and loggers.** The pass's own were stopped by PID when it ended (`logs\day3-pids.txt`
lists every one that was started). Stop a server only by its PID, after checking its command line
(`Get-CimInstance Win32_Process -Filter "ProcessId=<pid>"`); never by image name. To start them
again:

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
profile draws under 240 frames a second, so a paced pass still shows on every frame there. A 240 Hz
cell that reads about 32 fps throughout is a bad run (seen once, cause unknown): run it again. A
cell that ends "ERROR exec-timeout" froze (§3, open): the driver runs it once more, and a browser it
leaves behind disturbs the cells after it, so run that ladder again. Do not run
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
game's own windows. `PG_DIAG=<key>` prints that key of the effect's diagnostics under each row.
Murmuration's frame on High is 2135 × 1333, most others' 1964 × 1227.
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

## 6. If a theme falls under the bar again

Three themes stand within 4 % of it in the closing run (Neon District 410, Spring 412, Grainfields
414), and a later change to any theme can cost it its margin. To check one: build main, serve it,
`run ab <tag> <theme> 3` against the last build that held the bar, and read its worst window. To lift
one: §4's levers in order, measured step by step, with the theme's record in
`docs/theme-fleet-400/` as the pattern for what to write down.
