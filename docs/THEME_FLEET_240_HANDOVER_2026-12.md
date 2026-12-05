# Theme fleet against 240 fps: handover (2026-12-03 and 04)

The measurements are in [THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md). This page is the
queue for the optimization session that follows. The day-1 version of this page (the plan for finishing
the measurements) is in the branch history.

The target: **240 fps on High on this laptop, the other tiers aligned to it.** The owner's plan below
(2026-12-05) sets the bar for the optimization: **every theme at least 400 fps on High, and every theme
at least as visually stunning as today.** No code was changed in the measuring sessions.

## The plan (owner's decisions, 2026-12-05)

Decided before the optimization starts (2026-12-06). It sets the order and the rules; the queue in §2
holds the numbers and causes for each item.

- **The floor: every theme at least 400 fps on High**, uncapped, in its slowest window (record §5). At
  400 a theme still holds 240 in Balanced mode (about 1.35× slower, record §5) and on Ultra (a median
  1.32× of High, record §9a). The fleet's median is about 650; that is the stretch goal, not the bar.
  The slowest themes are slow because they draw more. **Twelve themes are under 400 today:**

  | Theme | Worst window fps (record §5) | Where the time goes (measured, record §11) |
  |---|---:|---|
  | Thermal Bloom | 258 | in the storm the scene pass grows 0.75 ms and a half-size quad pass goes 0.38 → 0.92 ms; the basin 0.71, the steam 0.49 (scene pass at 1×) |
  | Grainfields | 284 | the scene pass 2.23 of 3.06 ms; the two nearest barley patches 0.74, larch tufts 0.31; a texture painted on the CPU in storm 1 (§11c) |
  | Fluid Dreams | 285 | the liquid shell mesh, 1.51 of a 2.32 ms uncapped storm frame |
  | Verdant Hills | 307 | near grass 0.90 (18k instances), far grass 0.30, cumulus 0.47 |
  | Kaleidosonic | 325 | the kaleidoscope, 1.66 ms of a 2.68 ms scene pass; the chain-8 trance 1.15× at rest (§10a) |
  | Summer | 332 | the meadow 1.12, the woods 0.29, the sky 0.26 |
  | Sunbraid | 337 | the land mesh 1.29, light in the air 0.39; wet weather 1.17× (§10a) |
  | Moonlit Greenhouse | 339 | one half-size quad pass 1.04 ms |
  | Sunfall | 349 | six instanced jungle sets, about 1.1 together; a full-size quad pass 0.62 |
  | Spring | 351 | the meadow 0.49, the river 0.41, the forest 0.28 |
  | Murmuration | 380 | not profiled: profile first. The audit found its 4× canvas under a post chain, where the 4× changes no pixel (§9b) |
  | High Coast | 387 | the final canvas pass 0.84 (a copy elsewhere costs 0.05-0.10), the sea 0.35 |

  Neon Quarter (432) is next above the line.
- **Looks may change, if each theme stays itself and at least as stunning.** The owner, 2026-12-05: the
  themes do not need to look exactly as they do today, but they need to be similar and visually
  stunning, equally or more; be smart when optimizing, and use the work to make them more beautiful.
  So every part is a lever: the scene pass's MSAA and pixel ratio, how grass, barley and land are drawn,
  distance detail, half-size passes, the shape of an effect. Each is judged by the result, not by pixel
  equality. Smartest first: work that changes no pixel, then what looks the same, then what looks
  different and at least as good. Never a plain trim that leaves a theme poorer. This replaces the
  earlier rule that High stays pixel-identical.
- **Every change shows its before and after**: an interleaved A/B against main (three rounds for
  CPU-bound themes, queue item 9) and screenshots at the same moments, at rest and in an effect, beside
  the shots in `C:\Users\olovm\bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\`.
  The owner judges every change of look before it merges.
- **Done for a theme**: the worst window at 400 or more on High uncapped; under 0.5 % late frames at
  240 Hz; its tiers still in order; the screenshots approved.
- **The settings fix, in main** (built 2026-12-05 on `fix/settings-aa-toggle`, merged the same evening
  in PR #412, before these docs): every Display and
  Visual setting reaches all 63 themes, the same way (owner, 2026-12-05), held by
  `tests/unit/theme-settings-contract.test.js`. Graphics quality now applies live in the four themes
  that took it only at their next load (Chromadelic Highway, Neon Dusk, Nimbus Veil, Synthwave
  Sunset), Piece lock ripple reaches the same four, and Anti-aliasing applies live in every theme (a
  restart at the new setting, as a new quality tier does). Anti-aliasing on: every theme draws its
  tier's smoothing as before, and the 12 shader-drawn themes that had none gain FXAA from Medium up:
  edge-only FXAA (`shared/edge-fxaa.js`, three's FXAA without its subpixel blend, so one-pixel stars
  stay sharp) in Galaxy, Aether Tides, Supernova, Stellar Velocity, Cosmic Noir, Black Hole,
  Chromatic Impasto, Nebula Flow, Solar Eclipse and Starlight; three's full FXAA in Kaleidosonic and
  Astral Weave (thin lit lines). The owner may swap any of the twelve (same-moment shots in
  `C:\Users\olovm\bench-runs\settings-aa\fxaa-choice\`). Off: no MSAA and no FXAA. Before, 22 themes
  took their MSAA from the tier alone, and the forest family, Crystal Cave, Waves and the FXAA-only
  themes kept their FXAA with the switch off. Shared `postLookWithAntialias()` and `sceneFxaa()` in
  `src/themes/shared/scene-antialias.js`. Proved live in all 63 (each setting moved through the real
  Settings controls: `C:\Users\olovm\bench-runs\settings-aa\settings-probe.js`), which found and fixed
  Wolfhour (render quality and anti-aliasing), Stillwater and Moonlit Greenhouse (MSAA with the
  switch off). Render quality stops at 125 % (the worlds
  clamp there; 130-150 % drew the same), and five stored settings with no switch and no reader
  (bloom, shadows, motion blur, particle and texture quality) are gone. Every theme branch starts from
  a main that has it: edge smoothing is one of their levers, every theme changed must keep the switch
  working (on: the tier's smoothing; off: none), and a theme's before is measured on main with the
  switch on. What the new FXAA costs (High, uncapped, rest windows, switch on against off, two
  interleaved rounds, 2026-12-05, **in Balanced mode (95 W GPU limit) with the lid closed**, not the
  baseline's Performance mode): 0.05 to 0.2 ms a frame in the twelve, Kaleidosonic's full FXAA 0.2 to
  0.3 ms (309-336 fps on, 340-360 off: under 400 either way, so it stays in the queue); no other of the
  twelve drops under 400 even at 95 W (lowest: Stellar Velocity 484, Galaxy 491). The fps are Balanced
  fps, lower than the record's: compare them with each other, not with the baseline. Table:
  `C:\Users\olovm\bench-runs\settings-aa\fxaa-cost-table.md`. The fleet bench's `--antialias=0`
  measures a theme with the switch off.
- **Order**: one theme, or one shared change, per branch from origin/main. Push each branch, and merge
  only when the owner says.
  0. The freeze check at vsync (queue item 8, about 30 minutes). If any load freezes, it comes first.
  1. Thermal Bloom, Grainfields, Fluid Dreams: the slowest three, and they stutter or hitch at 240 Hz
     (queue items 1, 2).
  2. Verdant Hills, Kaleidosonic, Summer, Sunbraid (judge it in wet weather, item 6), Moonlit
     Greenhouse, Sunfall, Spring.
  3. Murmuration (profile first), High Coast.
  4. One branch for the hitches and loads that change no pixel: Winter's fox fur pipeline, the
     first-use pipelines, Neon Quarter's shops built twice, Rainbark's near trunks (items 2, 3).
  5. Forest and Fall: main-thread bound, they miss 240 Hz in their storms (item 1).
  6. The tiers: Ultra and Extreme against the new High, and the four themes out of order (item 5).

  About one session per theme: the GPU benches run one at a time on this machine.

## 1. Where it stands

Measured on 2026-12-03 (lid closed) and 2026-12-04 (lid open, the panel at 240 Hz): main `0f789ca3d` at
High, Performance mode 175 W, on AC, dGPU only (record §1 has the table, §2 the conditions).

- **Every step is done**: the November cost (step 0), the fleet uncapped (step 1), the fleet at the
  panel's cadence with loads and shots (steps 2-3, at 178 fps with the lid closed and **at 240 Hz with
  the lid open**), the tiers (step 4), the theme-own states (step 5), where the time goes (step 6) and
  the hang probe.
- **At 240 Hz on the panel, 60/63 themes stay under 0.5 % late frames** in every window (the median of
  three runs where a theme was near the line). **Fluid Dreams, Thermal Bloom and Forest miss**, all in
  the effect storms; Fall and Painted Ages sit on the line. Uncapped, all 63 average over 240 fps in
  their worst window (lowest Thermal Bloom 258).
- **Loads**: 27/63 meet October's medians (0.75 s first visit, 0.52 s revisit); medians 0.80 / 0.45 s;
  no switch frame over 100 ms anywhere.
- **Tiers**: Minimal, Low and Medium hold 240 in all 63 themes; Ultra in 57, Extreme in 52 (a median
  1.32× and 1.65× of High's frame time); four themes have a tier out of order (record §9a).
- **Theme-own states**: 30 themes run (the docs-measured heavier states first, then the slowest): only Sunbraid's
  wet weather (1.17×) and Kaleidosonic's trance at rest (1.15×) cost 10 % or more, and none goes under 240
  (record §10a). The other 33, mostly colour-only states, are written but not run.
- **Not measured**: Balanced mode (the 80-95 W a player gets without switching to Performance), long play
  (minutes in one storm, the higher levels), other machines. §3 has the commands.

## 2. The queue, ranked by what a player would feel most

Each item: what a player would feel, the numbers (record section), the cause as far as it is known
(**measured** or **suspected**), and what to do first. The plan above sets the order of work and the
rules for the look; this queue holds the detail.

1. **Stutter at 240 Hz: Fluid Dreams, Thermal Bloom, Forest.** Measured on the panel in three runs
   (record §7b): in their storms, Fluid Dreams drops 2.0-2.4 % of frames (storm 2), Thermal Bloom
   1.05-1.4 % (storm 2), Forest 0.47-0.68 % (storm 1). Fall (median 0.48 %) and Painted Ages (0.47 %)
   are on the line. Causes (record §11b):
   - **Fluid Dreams, measured**: its liquid shell is 1.51 ms of a 2.32 ms uncapped storm frame. First:
     the shell's fragment cost (its shader, its overdraw).
   - **Thermal Bloom, measured**: in the storm the scene pass grows by 0.75 ms and a half-size quad pass
     goes from 0.38 to 0.92 ms; the basin costs 0.54-0.71 ms. First: the half-size pass during effects.
   - **Forest and Fall, measured for Fall, suspected for Forest**: not GPU-bound (1.2-1.4 ms of GPU a
     frame). 40 % of Fall's storm-1 main thread is its own code (`step`, `write`, `fallTerrainHeight`).
     First: that per-frame code, which changes no pixel.

2. **Hitches a player sees once.** A single long frame each (record §7b, §11c):
   - **Winter: 163-178 ms, about 3.3 s after every switch to it**, in every run on both days, vsync or
     not. Its long-animation-frame entry has no script and no blocking: the frame waits outside the
     page's JavaScript. **Measured** (record §11f): the
     visiting fox's fur pipeline (`WinterFoxVisitorFur`) is built synchronously in the GPU process the first
     time the fox is drawn, 109 ms of a 177 ms task the page waits on. First: build it with the load's
     asynchronous pipelines (or warm it), which changes no pixel.
   - **The first time an effect fires** (storm 1): Starlight 71-89 ms, Fall 71 ms (three runs of three at
     240 Hz), Chromatic Impasto 63-72, Grainfields 54-57, Stillwater 37-50, Neon Quarter 42, Halcyon Apex
     37, Thermal Bloom 33-56, Painted Ages 25-37. **Grainfields, measured**: a texture painted on the CPU
     and uploaded (`writeTexture` 36 % of the main thread in storm 1). **Grainfields' dust devil (51 ms) and gate rays (30 ms)
     and Thermal Bloom's aura (35 ms) are pipelines built synchronously on first use** (GPU traces, record
     §11f); the other stalls did not occur in their traced run and stay **suspected** the same kind.
   First: Grainfields' painted texture (paint it before play or in slices); warm the first-use
   pipelines during the load, as the warm-frame work did for other themes.

3. **Switching themes.** 27/63 meet the load targets (record §8, §8b). **Measured** (record §11d): a switch
   waits on its shader pipelines; it starts running a median 15 ms after its last pipeline compiles
   (correlation 0.84 over 63 themes), with the main thread idle half the time. The levers, none of which
   changes a pixel:
   - one long pipeline: **Rainbark's near trunks 1.06-1.11 s** (its sky 0.84 s and far trunks 0.79 s
     behind it), Thermal Bloom's basin 0.51-0.56 s, Stellar Drift's space 0.46 s, Moonlit Greenhouse's
     water 0.35 s;
   - a duplicate: **Neon Quarter's shops pipeline is compiled twice** (0.65 + 0.57 s);
   - many pipelines: Summer 68, Neon Quarter 63, Moonlit Greenhouse 49;
   - CPU work before the first compile: Spring's terrain (its first pipeline starts at 0.92 s).

4. **Headroom for Balanced mode and weaker GPUs.** Uncapped worst windows (record §5): Thermal Bloom 258,
   Grainfields 284, Fluid Dreams 285, Verdant Hills 307, Kaleidosonic 325, Summer 332, Sunbraid 337,
   Moonlit Greenhouse 339, Sunfall 346, Spring 351 fps. Balanced mode runs about 1.35× slower, which
   puts these at or under 240. **Measured** (record §11a): the main scene pass, 4× MSAA at 1.15-1.25× the
   window, is 60-93 % of their GPU time. Inside it: Sunbraid's land 1.29 ms, Summer's meadow 1.12,
   Verdant Hills' near grass 0.90, Grainfields' nearest barley 0.74, Spring's meadow 0.49 and river 0.41.
   **High Coast's final canvas pass costs 0.84 ms** where a copy elsewhere costs 0.05-0.10: worth a look
   first. Under the plan above, the pass's pixel ratio and MSAA are levers like any other, judged by
   the look.

5. **The tiers.** Measured (record §9a): Minimal, Low and Medium hold 240 everywhere, so the tiers to
   work on are the top two and the order:
   - **Ultra and Extreme** cost a median 1.32× and 1.65× of High. Under 240 at Ultra: Thermal Bloom 141,
     Fluid Dreams 179, Grainfields 200, Moonlit Greenhouse 221, Sunbraid 238, Kaleidosonic 239; at Extreme
     eleven, down to Thermal Bloom 94. **Thermal Bloom's MSAA from Ultra costs 1.83× / 2.74×**, the largest
     tier step in the fleet. Items 1 and 4 lift these with them; what Ultra and Extreme may cost against
     High is the owner's call.
   - **Out of order**: Sakura Twilight's Medium costs more than its High (1.08×); Wolfhour's Medium, High,
     Ultra and Extreme are within 8 % of each other (Ultra the cheapest) and Medium has no antialiasing;
     Chromadelic Highway's and Stellar Velocity's Minimal cost more than their Low.
   - **Medium saves under 10 %** in 17 themes (record §9a); for them Medium is High with less to see.
   - The code audit's other items (record §9b) are look consistency, not cost: the forest family's 4×
     canvas at Minimal and Low still costs far less than Medium.

6. **Theme-own states.** Measured for 30 themes (record §10a): the storm already reaches what costs. **Sunbraid's
   wet weather (the mirror plain) costs 1.17×** (worst window 340 → 289 fps) and **Kaleidosonic's chain-8
   trance 1.15× at rest**; both stay over 240 in Performance mode, but Sunbraid is in item 4's list and its
   wet weather is the state to optimize it in. Run the other 33 pairs
   (`node drive.mjs $RAW/plans/perf-lidopen-own-full-127.json`, about 45 minutes; it has the same tags as
   day 2's own-state run, and the driver skips every cell already on disk, so only the 33 missing themes
   run) before calling the own states done.

7. **What November added, where there is headroom.** Twelve themes lost 14-31 % in their worst window
   (record §6), most of them far above 240: Luminous Tides 640 → 456, Waves 676 → 523, Sunset 919 → 733,
   Void Ember 784 → 637, Supernova 898 → 744, Nimbus Veil 641 → 534, Nebula Flow 684 → 573, Geode 1039 →
   878, Shifting Sands 1098 → 897, Galaxy 778 → 672 fps; Sunbraid (437 → 337) and Fluid Dreams (410 →
   285) are in items 1 and 4. Not felt in Performance mode; in Balanced they are what pushes a theme
   toward 240. Cause: **measured** that it is the November code (A/B); **suspected** where (record §11g).

8. **The freeze after a load (bench mode only so far).** In about 1 % of uncapped bench cells the page stops
   right after a complete load: it draws nothing (the GPU idles for the whole minute) and answers nothing
   (record §13). **Measured**: 10 of 830 uncapped attempts over the two days, **0 of 158 at vsync**;
   Shifting Sands 5×, Verdant Hills 2×, Void Ember, Fluid Dreams, Parhelion; a retry right after a hang
   can hang again. The shipping game always runs with vsync, so **suspected** a stall of the bench's
   vsync-off mode that no player meets, but 0 of 158 is not proof (about a 15 % chance at the uncapped
   rate). First: about 100 loads of Shifting Sands and Verdant Hills at `--vsync=1`; if any hangs, it is a
   player freeze and goes to the top of this queue. Until then, benches treat a hang as an instrument
   effect: retry in a fresh app.

9. **Themes that vary run to run.** Synthwave Sunset ran slow in one run of eight on day 2 (and one of
   four on day 1), Shifting Sands dipped 20 % in two of twelve probe cells, Ice Temple once on day 1.
   **Measured** in Synthwave's slow run: every part of the main thread's work was 1.5-2× slower per
   frame, with the same resolution and draw calls (record §11e). **Suspected**: the renderer's thread on
   the other chiplet of the Ryzen 9 9955HX3D, or at a lower clock, for a whole run. A player would feel
   it as a theme that is sometimes slower. For the optimization work: three or more interleaved rounds
   for any A/B of a CPU-bound theme.

## 3. The runs, and what is left

Everything is in `C:\Users\olovm\bench-runs\theme-fleet-2026-12\` (record §14). The day-2 tags (record §14): `perf-lidopen-high-vsync` (+ `-rep1`, `-rep2`), `-tier-<Tier>`,
`-own-plain/-forced/-forced2`, `-s6-*` (step 6), `-ss-hang-*` (the probe); day 1's are `perf-lidclosed-*`.
The reports are under `reports/theme-fleet-bench/2026-12-0{3,4}-*`. The step-6 digest is
`tools\step6-digest.md`, the trace digests `logs\trace-scan\`.

Left, if wanted (about 30 minutes each, none needed before optimizing items 1-4):

- **Balanced mode**: the ten slowest themes uncapped with the laptop in Balanced (Fn+Q; 80-95 W). This is
  what a player who does not switch to Performance gets.
- **Long play**: the five slowest with `--rest-ms=60000 --storm-ms=600000` (the storm's level climbs every
  3 s in one long window, to levels the 4-8 s windows never reach), looking for drift in frame time or
  heap.
- **The hang at vsync**: about 100 loads of Shifting Sands and Verdant Hills at `--vsync=1` (item 8).

### Resume

```powershell
$RAW = 'C:\Users\olovm\bench-runs\theme-fleet-2026-12'
# The worktree the tools run from (scripts/theme-fleet-bench.mjs, the page reducers). If it is gone:
#   git worktree add .claude/worktrees/fleet-1203 perf/fleet-baseline-2026-12  (junction node_modules)

# Conditions: Performance mode (or Balanced for that run), AC, the lid OPEN (record §2: with the lid
# closed Chromium presents at about 178 fps, not the panel's 240), one display, dGPU only.
nvidia-smi -q -d POWER | Select-String 'Current Power Limit'      # 175 W in Performance

# Loggers. Pass nvidia-smi's query as ONE argument string: PowerShell splits a comma list into separate
# arguments and nvidia-smi exits at once (it did on day 2). -f overwrites, so give each day a new file.
$q = 'timestamp,pstate,temperature.gpu,power.draw,enforced.power.limit,clocks.gr,clocks.sm,clocks.mem,utilization.gpu,clocks_event_reasons.active,clocks_event_reasons.sw_power_cap,clocks_event_reasons.hw_slowdown,clocks_event_reasons.hw_thermal_slowdown,clocks_event_reasons.sw_thermal_slowdown,clocks_event_reasons.hw_power_brake_slowdown,temperature.gpu.tlimit'
Start-Process nvidia-smi -WindowStyle Hidden -ArgumentList "--query-gpu=$q --format=csv,noheader -l 1 -f `"$RAW\logs\nvidia-smi-1s-day3.csv`""
Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$RAW\tools\gpu-proc-log.ps1",'-Out',"$RAW\logs\gpu-proc.jsonl"

# Serve the builds (static). Check the ports first: Get-NetTCPConnection -State Listen -LocalPort 4361,4363
Set-Location C:\Users\olovm\repos\serenity-blocks\.claude\worktrees\fleet-1203
Start-Process node -WindowStyle Hidden -ArgumentList "node_modules/vite/bin/vite.js preview --outDir $RAW\builds\main-0f789ca3d --port 4361 --strictPort --host 127.0.0.1"
Start-Process node -WindowStyle Hidden -ArgumentList "node_modules/vite/bin/vite.js preview --outDir $RAW\builds\main-0f789ca3d-unmin --port 4363 --strictPort --host 127.0.0.1"

# Display check (expect ~240 fps off-screen with the lid open), then plans one theme per bench call.
Set-Location $RAW\tools
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
& C:\Users\olovm\repos\serenity-blocks\node_modules\electron\dist\electron.exe "$RAW\tools\vsync-probe.cjs"
node mkplan.mjs vsync <tag> <theme,theme,...>      # cadence cells; mkplan.mjs fleet-uncapped / tiers / ab
node mkplan-step6.mjs <prefix> scene=... effect=... hitch=... loads=... synth=<rounds>
node drive.mjs $RAW/plans/<plan>.json              # quiet guard, one retry, skips good cells
```

## 4. Lid open or closed

With the lid closed the bench (and Chromium generally on this laptop) presents at about 178 fps whatever
the panel's 240 Hz; with the lid open it presents at 240.0 (record §2). Uncapped frame rates do not
depend on it. **Measure anything at the panel's cadence with the lid open.** Day 1's cadence section
(record §7) is kept for the comparison; day 2's (§7b) is the one to work from.

## 5. Starter prompt for the optimization session

Paste as is, when the owner says to start (it follows the plan at the top of this page):

```text
Optimize the theme fleet: every theme at least 400 fps on High, and every theme at least as visually
stunning as today, or more.

Read first: the plan at the top of docs/THEME_FLEET_240_HANDOVER_2026-12.md and its queue (§2), the
record docs/THEME_FLEET_240_2026-12.md (§5 for the fleet, §7b for 240 Hz, §11 for where the time goes)
and ADR-0016. Raw data and bench tools: C:\Users\olovm\bench-runs\theme-fleet-2026-12\.

Both of 12-05's branches are in main: fix/settings-aa-toggle (PR #412: every Display and Visual
setting in all 63 themes the same way, proven live in all 63; FXAA for the 12 shader-drawn themes,
edge-only in the ten star skies; render quality capped at 125 %) and perf/fleet-baseline-2026-12
(PR #413: these docs and reports). Start every theme branch from origin/main.

Conditions: Performance mode, on AC, the lid open (the panel at 240 Hz), quiet machine. The machine
was left in Balanced mode with the lid closed on 12-05, so check before any measurement: nvidia-smi's
power limit 175 W (95 W = Balanced) and the display probe at about 240 fps; if not, ask me to switch.
Start the loggers as handover §3 shows, and stop your own servers and loggers by PID when you are done.

Step 0, the freeze check (queue item 8): about 100 loads of Shifting Sands and Verdant Hills at
--vsync=1. If any load freezes, stop and tell me. If none does, add the count to the record's §13.

Then the twelve themes under 400, in the plan's order: Thermal Bloom, Grainfields, Fluid Dreams; then
Verdant Hills, Kaleidosonic, Summer, Sunbraid, Moonlit Greenhouse, Sunfall, Spring; then Murmuration
(profile it first) and High Coast. Start each theme from what the record measured; main has moved
since the baseline's 0f789ca3d, so measure each theme's before on today's main.

The look: a theme may change, but it must stay itself (the same place, the same character) and be at
least as visually stunning; use the work to make it more beautiful where you can. Be smart: what
changes no pixel first, then what looks the same, then what looks different and at least as good;
never a plain trim that leaves a theme poorer. MSAA, pixel ratio, how grass and land are drawn,
distance detail, half-size passes and an effect's shape are all levers, judged by the result.

Done for a theme: the uncapped worst window at 400 or more on High, under 0.5 % late frames at 240 Hz
(--vsync=1 --target-fps=240), its tiers still in order, proven by an interleaved A/B against main
(three rounds for CPU-bound themes), and before/after screenshots at the same moments (at rest and in
an effect) beside the shots in
C:\Users\olovm\bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\. Keep the
Anti-aliasing switch working in every theme you change (on: the tier's smoothing; off: no MSAA and no
FXAA; src/themes/shared/scene-antialias.js), and every other Display and Visual setting with it
(tests/unit/theme-settings-contract.test.js and theme-post-look-antialias.test.js must stay green).
Show me every change of look. One theme per branch from origin/main; record the before and after in
the record. New text must not spell one theme's id, which the IP-string gate holds (the record calls
that theme Gold Helix, §4): run npm run check:ip-strings before each push. Push, but don't merge until
I say so.
```
