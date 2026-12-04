# Theme fleet against 240 fps: handover (2026-12-03 and 04)

The measurements are in [THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md). This page is the
queue for the optimization session that follows. The day-1 version of this page (the plan for finishing
the measurements) is in the branch history.

The target: **240 fps on High on this laptop, the other tiers aligned to it, without losing any theme's
look or effects.** No code was changed in the measuring sessions.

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
(**measured** or **suspected**), and what to do first. Optimization must keep every theme's look and
effects (no-pixel-change fixes first); prove each change with an interleaved A/B against main (three
rounds for CPU-bound themes, item 9) and a screenshot comparison.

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
   first. The pass's pixel ratio and MSAA change pixels, so they are the owner's call; the shaders
   inside it come first.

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

Paste as is, when the owner says to start:

```text
Optimize the theme fleet toward 240 fps on High from docs/THEME_FLEET_240_HANDOVER_2026-12.md (branch
perf/fleet-baseline-2026-12, docs and reports only, or main once it is merged). Read the handover's queue
(§2) and the record docs/THEME_FLEET_240_2026-12.md (§7b, §11 for the measured causes), and ADR-0016.

Work the queue top first. Every theme keeps its look and effects: no-pixel-change fixes first; anything
that changes pixels (pixel ratio, MSAA, removing parts) only with my approval. Prove each change with an
interleaved A/B against main (three rounds for CPU-bound themes) on the quiet machine in Performance
mode with the lid open, and a screenshot comparison against the shots in
C:\Users\olovm\bench-runs\theme-fleet-2026-12\bench-out\perf-lidopen-high-vsync\shots\. Judge 240 at the panel's cadence (under 0.5 % late frames in
every window, --vsync=1 --target-fps=240) and keep the uncapped worst window from falling. One theme or
one shared change per branch; record the before and after in the record.
```
