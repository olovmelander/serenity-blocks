# Theme fleet at 400 fps: handover (2026-12-08, end of the day)

The optimization pass that [THEME_FLEET_240_HANDOVER_2026-12.md](THEME_FLEET_240_HANDOVER_2026-12.md)
set up: every theme at 400 fps or more in its worst window on High, and every theme at least as
stunning as before. This page says what is finished, what is left, and where to pick it up. Each
theme that was worked on has its own record in `docs/theme-fleet-400/<theme>.md`, with its before and
after, what changed, and every change of its look: on main for the merged themes, on the theme's
branch for the others.

Measured throughout on the record's machine in Performance mode, on AC, lid open (the panel at
240 Hz), GPU power limit 175 W, against main `59bd3d4da`.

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
| Murmuration | 352-354 | 433-440 | none | at the bar; **PR 437 open** (`perf/fleet-400-murmuration` `a8cb5b1a3`), see §2 |
| Spring | 320-324 | 347-349 | none | **not at the bar**; pushed (`perf/fleet-400-spring` `345de3e0a`), no PR |
| Grainfields | 259-261 | 269-273 | none | **not at the bar**; pushed (`perf/fleet-400-grainfields` `16d99a607`), no PR |
| High Coast | 387 (the fleet record's) | not benched | a small one | **work in progress**, pushed (`perf/fleet-400-high-coast` `6d02f78bd`), see §3 |
| Kaleidosonic | 325 (the fleet record's) | | | profiled only, no branch |

Main is at `3e2cdb454` with the seven merges. Its tree is the one the combined gate was run on
(typecheck, both ratchets, architecture fitness, theme lifecycle, boundaries, the whole unit suite,
budgets, release gates, build, IP strings: all clean; three tests timed out under load and pass
alone). Its last "Build and Deploy Pages" run was still going when this was written: check it went
green (`gh run list --branch main --limit 3`).

Every finished theme holds 240 Hz with under 0.5 % late frames in each window, and its tiers are
still in order; the figures are in each record.

## 2. The owner's decisions on 2026-12-08

1. **No review of changes of look is needed**, on any theme. (This waives the review step. It is
   not leave for a plain trim that leaves a theme poorer: the pass's own rule stands.)
2. **Themes that are finished may be merged**, through pull requests. Seven were. Murmuration is at
   the bar and falls under the same go-ahead: when PR 437's two checks are green,
   `gh pr merge 437 --merge --subject "Merge Murmuration: 400 fps on High (worst window 352-354 → 433-440) (#437)" --body-file <its description> --match-head-commit a8cb5b1a3f38daa915197fc99f39844ca8e577eb`.
   It was merged onto today's main in a trial tree and its tests pass there. Check first that no
   other session's deploy is running on main (a push cancels it).
3. **Spring and Grainfields are not merged**: they are gains with no change of look, but under the
   bar. Ask the owner whether to merge them as they are.

## 3. What is left, in order

1. **Murmuration**: merge PR 437 (§2).
2. **High Coast** (most of a session's work is done). On its branch: the sun shafts' march moved out
   of the output pass into a map at half the frame's size, and the bloom and that map paced. In the
   playground at the game's size the mean frame is 2.77-2.84 ms on main and 1.85-1.89 on the branch
   (2.37-2.45 with `pace=0`, so displays at 120 Hz and under gain too). Captures against main:
   mean 0.2 of 255, at most 8, where the shafts lie (the haze a little smoother); the morning, the
   night and Medium are the same; WebGL2 is like WebGPU; consoles clean. Its tests pass
   (`tests/unit/high-coast*`, `paced-passes`, the two contract tests), ESLint and the IP gate are
   clean. **Left**: build it, bench it in the game (A/B three rounds, 240 Hz, tiers, the pass
   profile, as §5), copy the game's shots, write `docs/theme-fleet-400/high-coast.md`, append the
   §15 pointer, `npm run lint:ci`, push, open a PR and merge it if it is at the bar. Data so far:
   `opt\high-coast\pg\probe-1.txt` (the map at full size), `probe-2.txt` (as built),
   `opt\high-coast\shots\` (`main-*`, `b2-*` and `diff2-*` are the final code; `b1-*` the full-size
   map, which matched main to one level; `pair-half-*.png` are 3× crops).
3. **Kaleidosonic** (a session of its own). Profile on main: the scene pass is 1.41 ms at rest and
   2.29 in the storm. The cost is the trance (a chain of 8): it deepens the marched field from 3
   inversions to 5 (`TEMPLE.detailRest`, `detailDeep`), 1.43 → 2.07 ms in the playground. The march's
   step count feeds the stone's shading (`occ = 1 − used/steps`), so any change to the march is a
   change of look. Not tried: the strike factors worked out on the CPU (both strike loops take an
   `exp()` of uniforms at every pixel), early outs in `beamsAlong`, the paced bloom, skipping levels
   finer than a pixel. Data in `opt\kaleidosonic\pg\`.
4. **Grainfields, a second try.** Pace its bloom, its light in the air and its cloud deck's march
   (0.30 ms at rest, 0.52 in the storm). It needs about 1.2 ms out of a 3.7 ms frame, so this alone
   will not do it; its record lays out the choice that is left (4× multisampling against today's
   barley density, pictures in `opt\grainfields\shots\barley-*.png`).
5. **Spring.** 0.4 ms short. What is left needs a change of look; its record lists the candidates.
6. **Afterwards**: `src/themes/shared/paced-passes.js` says the soft light "trails by 8 ms at most".
   That holds at 120 and 240 Hz; at a 144 Hz display the pace falls on every other frame (14 ms).
   Correct the comment (the file is now on main, so one edit).

## 4. The levers, in the order to try them

What changes no pixel first, then what looks the same, then what looks different and at least as
good. Measure every step: the first guess at where the time went was wrong in most themes.

1. **Instances nearest the lens first, inside one draw** (no pixel changes). `SummerMeadow.nearestFirst()`.
2. **The sky drawn last among the solids** (no pixel changes): a `renderOrder` above the rest,
   `depthTest` on, `depthWrite` off.
3. **A cheap test before an expensive loop** (no pixel changes): `nearCasters()` in `sunbraid-tsl.js`.
4. **Soft full-screen passes at their own pace** (`src/themes/shared/paced-passes.js`): the bloom's
   twelve passes, god rays, a march in the air. At most 120 times a second, at once when the lens
   turns or moves. Nothing changes up to a 120 Hz display. A pass costs far more of the frame than
   its GPU time (the CPU sets each one up).
5. **A slow march paced, with its last result reprojected** (Verdant Hills' clouds).
6. **Level of detail by size on screen** for instanced meshes whose triangles are smaller than a
   pixel under 4× multisampling (`sunfall-crown-lod.js`).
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
to switch). No vitest, build, lint or capture while a bench cell runs.

**Trees.** Work tree `C:\Users\olovm\repos\serenity-blocks-fleet400` (left on
`perf/fleet-400-handover`; switch it to the theme's branch). Main's build tree
`C:\Users\olovm\repos\serenity-blocks-fleet400-main` is detached at `59bd3d4da` and
`builds\main-59bd3d4da` is built from it: **main has moved to `3e2cdb454`**, so update that tree,
build main again and measure "before" again before the next A/B (the merges touch no High Coast,
Kaleidosonic, Grainfields or Spring file, but "before" is today's main). The High Coast branch
starts at `59bd3d4da`; the shared pacing file it adds is byte for byte main's, so it merges clean.
Never switch the shared checkout's branch, never `git stash`, never `npm ci` in the shared checkout.

**Servers** (all stopped at the end of this session; start them again):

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
(about 25 s), then swap the server on 4372.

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
profile runs near 60 fps, so a paced pass still shows on every frame there. Do not run
`tools/report-ab.mjs`.

**The playground probes** (same folder):

```bash
node pgprobe.mjs 2 1964 1227 "main=http://localhost:5271/playground.html?effect=<id>&quality=High" "work=http://localhost:5272/…" > out.txt
timeout 150 node pgeval.mjs 1964 1227 "<url>&maxFps=30&t=20" trivial-eval.js shot.png 3500
node pngdiff.mjs main.png new.png diff.png 8
node where.mjs main.png new.png 24          # where two captures differ (the playground's own fps label can)
```

`pgprobe`'s "frame" is a median: for anything paced, read `mean` on the same line, and trust the
game's own windows. Murmuration's frame on High is 2135 × 1333, most others' 1964 × 1227.
`opt\<theme>\patch\apply.mjs <module>` applies exact-string patches, all or nothing.

**Before each push**: the theme's tests with `paced-passes`, `theme-settings-contract` and
`theme-post-look-antialias` (`npx vitest run …` from Bash inside the work tree), `npm run lint:ci`
(409 errors is the baseline), `git add`, then `npm run check:ip-strings` (it prints "chiral is down
to 751": that is on main too; do not `--update`).

**For each theme**: a branch from origin/main; "before" measured on today's main; the record in
`docs/theme-fleet-400/<theme>.md`; the §15 pointer is on main now, so nothing to append; the game's
shots copied beside the fleet's (`bench-out\perf-lidopen-high-vsync\shots\<theme>.{rest,storm}.opt-{before,after}.jpg`).

**Landing a finished theme** (the owner's routine): a pull request against main; when its test and
build checks are green and no other session's deploy is running on main,
`gh pr merge <n> --merge --subject "Merge <title> (#<n>)" --body-file <description> --match-head-commit <full sha>`.

## 6. A prompt to start the next session

> Continue the theme fleet's 400 fps pass. Read `docs/THEME_FLEET_400_HANDOVER_2026-12-08.md` on the
> branch `perf/fleet-400-handover` (a copy is at
> `C:\Users\olovm\bench-runs\theme-fleet-2026-12\HANDOVER-400-2026-12-08.md`) and the records in
> `docs/theme-fleet-400/`. Same rules as before: one theme to a branch from origin/main, measure
> "before" on today's main, no pixel changed where that is enough, never a plain trim. I do not need
> to review changes of look, and a theme that reaches the bar may be merged through a pull request.
> Check the power limit (175 W) and the 240 Hz panel before measuring, and stop your own servers and
> loggers by PID when you are done. Take §3 in order: merge Murmuration's PR 437 if it is still
> open, finish High Coast, then Kaleidosonic, then Grainfields' second try.
