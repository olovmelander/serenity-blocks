# Theme fleet against 240 fps: handover (2026-12-03)

The measurements are in [THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md). This page is the
queue for the optimization session that follows, and the plan for finishing the measurements first.

The target: **240 fps on High on this laptop, the other tiers aligned to it, without losing any theme's
look or effects.** No code was changed in the measuring session.

## 1. Where it stands

Measured on 2026-12-03 (record §1 has the table): main `0f789ca3d` at High, Performance mode 175 W, lid
closed, dGPU only.

- **Steps 0-3 done**: the fleet uncapped (twice, plus repeats), October's code on the same machine with
  an interleaved A/B on 27 themes, and the fleet at the panel's cadence with loads and shots.
- **All 63 themes average over 240 fps uncapped**; only **11/63** keep frames over 4.17 ms under 0.5 %
  in every window, so most would stutter now and then on a real 240 Hz panel. At the 178 fps cadence
  **61/63** stay under 0.5 % late frames. Loads: **26/63** meet October's
  medians and the 100 ms freeze limit (medians 0.79 s cold, 0.47 s warm).
- **November cost** twelve themes 14-31 % (A/B); the power mode gives 1.35× (same code, October's
  Balanced run against today's Performance).
- **Not done**: tiers (step 4), theme-own states (step 5, ready to run), profiles (step 6), the eval-hang
  probe. §3 says how to resume.

## 2. The queue, ranked by what a player would feel most

Each item: what a player would feel, the numbers (record section), the cause as far as it is known
(**measured** or **suspected**), and what to do first. Optimization must keep every theme's look and
effects (no-pixel-change fixes first); prove each change with an interleaved A/B against main.

1. **Check the hang first (cheap, could be the worst).** Five bench cells of about 370 stopped answering
   right after a complete load for a minute (record §13). If the page froze, a player switching to that
   theme would see a frozen game. Shifting Sands hung in 2 of its 6 attempts on main. Cause: **unknown**. Run
   the probe (§3 item 4) before anything else.

2. **Stutter at 240 Hz in the slowest themes.** All 63 average over 240 uncapped, but in their worst
   window these keep many frames over the 4.17 ms a 240 Hz panel allows (record §5): Fluid Dreams
   19.6 % (285 fps), Thermal Bloom 18.0 % (258), Grainfields 14.1 % (284), Summer 14.0 % (332), Spring
   4.6 % (351), Verdant Hills 4.0 % (307), Moonlit Greenhouse 3.2 % (339), Kaleidosonic 2.4 % (325),
   High Coast 2.5 % (387), Sunfall 2.1 % (346). Cause: **suspected GPU work per pixel**: all are 94-97 %
   GPU-bound at the 175 W cap with few draw calls (record §11). Two kinds: in Fluid Dreams (+2.07 ms),
   Thermal Bloom (+1.18), Kaleidosonic (+1.17) and Moonlit Greenhouse (+0.53) the storm's effects add
   most of it; in Grainfields, Verdant Hills, Summer, Sunbraid, Spring and Sunfall the scene costs it at
   rest. First: `pass-profile.js` / `pass-profile-storm.js` and the cost censuses on these ten.

3. **A hitch the first time an effect fires.** Storm 1's longest frame against storm 2's (record §5):
   Starlight 89 ms (2 frames over 33 ms), Chromatic Impasto 72 ms, Grainfields 57 ms (2 over 33 ms),
   Thermal Bloom 39 ms, Stillwater 37 ms, Painted Ages 35 ms. A player sees these the first time a combo
   or a perfect clear lands in a session. Cause: **suspected** first-use pipeline or material builds.
   First: `--profile=1` (CPU in storm 1) and `--trace-gpu=1` on the unminified build.

4. **Switching themes.** Median first visit 0.79 s against October's 0.75 s, revisit 0.47 s against 0.52 s; 35 themes over 0.75 s cold, 23 over 0.52 s warm, 0 with a switch frame over 100 ms. Slowest first visits: rainbark 2.05 s, spring 1.47 s, stellar-drift 1.36 s, moonlit-greenhouse 1.31 s, neon-district 1.30 s, summer 1.24 s, thermal-bloom 1.24 s, rainbow-terraces 1.20 s (record §8). Cause: not profiled yet; `--profile-load=1` on the unminified build splits a load into tasks.

5. **Late frames at the panel's cadence.** At the 178 fps cadence, 2 theme(s) reach 0.5 % late frames or more in a window: sunset 2.36 %, murmuration 0.56 % (record §7). At 240 Hz the budget is a quarter smaller.

6. **Synthwave Sunset's slow spell.** One run of four ran at a third of the speed (251 fps against
   752-765), the main thread 2-3 ms busy per frame against about 1, the GPU 20-30 %. If it happens in
   play it is a long stretch of stutter. Cause: **suspected** its own dynamic resolution re-choosing every
   0.5 s, or a CPU-heavy own state. First: repeated `--profile=1` runs with and without
   `synthwaveNoDRS=1` until a slow one is caught.

7. **What November added, where there is headroom.** Twelve themes lost 14-31 % in their worst window
   (record §6), most of them far above 240: Luminous Tides 640 → 456, Waves 676 → 523, Sunset 919 → 733,
   Void Ember 784 → 637, Supernova 898 → 744, Nimbus Veil 641 → 534, Nebula Flow 684 → 573, Geode 1039 →
   878, Shifting Sands 1098 → 897, Galaxy 778 → 672 fps; Sunbraid (437 → 337) and Fluid Dreams (410 →
   285) are in item 2. Not felt in Performance mode today; in Balanced (about 1.35× slower, record §5)
   they are what pushes a theme toward 240. Cause: **measured** that it is the November code (A/B);
   **suspected** where (record §11: scene in Sunbraid, Sunset, Luminous Tides, Nimbus Veil, Waves,
   Nebula Flow; effects in Fluid Dreams, Supernova, Void Ember, Shifting Sands).

8. **The tiers.** Not measured yet (§3 item 2). By reading the code (record §9): seven themes (Aurora
   and the forest family) draw 4× samples at Minimal and Low but 1 at Medium, so the cheaper tiers may
   cost more; Wolfhour has no antialiasing at Medium; 22 themes force 4× MSAA from High up whatever the
   antialiasing toggle says; Neon Dusk's, Nimbus Veil's and Synthwave Sunset's dynamic resolution never
   acts at a 240 target. Measure first, then align.

9. **Themes that vary run to run.** Ice Temple (573 against 752-770 fps), and on October's build
   Parhelion, Black Hole and Solar Eclipse (755-871 against 1202-1323). A player might feel it as a theme
   that is sometimes slower; the cause is **unknown**. Any A/B on these needs three rounds or more.

## 3. Finishing the measurements (next session, before any optimization)

The 2026-12-03 session stopped after the cadence fleet (steps 0-3 complete) because the machine had to
be shut down that evening. Left, in this order:

1. **Tiers (step 4)**: the whole fleet at Minimal, Low, Medium, Ultra and Extreme against a High run of
   the same session. The plan is written: every tier of a theme back to back, High first, 378 cells,
   about 3.6 h.
2. **Theme-own states (step 5)**: written and ready, not run. `plans/perf-lidclosed-own-full.json` holds
   127 cells, about 80 min: for each theme a plain cell, then the same theme forced into its heaviest
   own state from `tools/own/<theme>.js` (Neon Quarter has two). The order puts the themes whose docs
   measured a heavier state first (Cosmic Noir, Sunbraid, Spring, Painted Ages, Fall), then the
   slowest at High. Themes with their own dynamic resolution run both cells at a fixed scale. The
   research behind each state (what it is, how to force it, what the docs measured) is in
   `tools/step5-{A,B,C}.md`; record §10 lists the states that cannot be forced.
3. **Where the time goes (step 6)** for every theme that misses a target (§2 lists them with what is
   known): `pass-profile.js` (GPU per pass at a 60 fps cap) or the session's storm variant, `cost-census.js` /
   `cost-census-storm.js`, `--profile=1` (CPU in storm 1) and `--profile-load=1` on the unminified
   build. Write each cause as measured or suspected.
4. **The eval hang probe** (12 cells, retries off): Shifting Sands with the twist shim, with no eval and
   with a trivial `1` eval, four rounds. It tells whether the five exec-timeouts of 2026-12-03 were the
   page freezing (a player would feel it) or the bench's eval call (record §13).

Plans and tools are in `C:\Users\olovm\bench-runs\theme-fleet-2026-12\` (plans\, tools\); the record's
§14 lists what is where. The runner skips cells that already have a good result in the same tag, so a
plan can be restarted.

### Resume, step by step

```powershell
# 0. The worktree the tools run from (scripts/theme-fleet-bench.mjs, the page reducers). Keep it until
#    the measurements are done; if it is gone, re-create it at the branch:
#    git worktree add .claude/worktrees/fleet-1203 perf/fleet-baseline-2026-12
#    and junction node_modules to the main checkout's.
$RAW = 'C:\Users\olovm\bench-runs\theme-fleet-2026-12'

# 1. Conditions (stop if one fails): Performance mode, AC, lid closed + "Do nothing", one display, dGPU only.
nvidia-smi -q -d POWER | Select-String 'Current Power Limit'      # expect 175 W
Get-CimInstance Win32_Battery | Select-Object BatteryStatus, EstimatedChargeRemaining   # 2 = AC
powercfg /q SCHEME_CURRENT SUB_BUTTONS LIDACTION                  # AC index 0 = Do nothing

# 2. Loggers (append to the same files; the analysis reads them by time).
Start-Process nvidia-smi -WindowStyle Hidden -ArgumentList '--query-gpu=timestamp,pstate,temperature.gpu,power.draw,enforced.power.limit,clocks.gr,clocks.sm,clocks.mem,utilization.gpu,clocks_event_reasons.active,clocks_event_reasons.sw_power_cap,clocks_event_reasons.hw_slowdown,clocks_event_reasons.hw_thermal_slowdown,clocks_event_reasons.sw_thermal_slowdown,clocks_event_reasons.hw_power_brake_slowdown,temperature.gpu.tlimit','--format=csv,noheader','-l','1','-f',"$RAW\logs\nvidia-smi-1s-day2.csv"
Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$RAW\tools\gpu-proc-log.ps1",'-Out',"$RAW\logs\gpu-proc.jsonl"
#    nvidia-smi -f overwrites its file, hence a new name; tools\analyze.mjs reads every logs\nvidia-smi-1s*.csv.

# 3. Serve the builds (static; no rebuild). The October reference (port 4362) is not needed again: the
#    November cost is settled. Check the ports are free first: Get-NetTCPConnection -State Listen -LocalPort 4361,4363
Set-Location C:\Users\olovm\repos\serenity-blocks\.claude\worktrees\fleet-1203
Start-Process node -WindowStyle Hidden -ArgumentList "node_modules/vite/bin/vite.js preview --outDir $RAW\builds\main-0f789ca3d --port 4361 --strictPort --host 127.0.0.1"
Start-Process node -WindowStyle Hidden -ArgumentList "node_modules/vite/bin/vite.js preview --outDir $RAW\builds\main-0f789ca3d-unmin --port 4363 --strictPort --host 127.0.0.1"

# 4. Display check, then the plans (each one theme per bench call, quiet guard, one retry).
Set-Location $RAW\tools
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
& C:\Users\olovm\repos\serenity-blocks\node_modules\electron\dist\electron.exe "$RAW\tools\vsync-probe.cjs" | Add-Content "$RAW\logs\display-checks.jsonl"   # expect ~177 fps
node drive.mjs $RAW/plans/perf-lidclosed-ss-hang.json      # 12 cells, ~8 min
node mkplan.mjs tiers perf-lidclosed-tier                  # writes plans/perf-lidclosed-tier.json
node drive.mjs $RAW/plans/perf-lidclosed-tier.json         # ~3.6 h
node drive.mjs $RAW/plans/perf-lidclosed-own-full.json     # 127 cells, ~80 min
#    Plain against forced: node analyze.mjs compare perf-lidclosed-own-forced perf-lidclosed-own-plain
#    (Neon Quarter's fog cell is in perf-lidclosed-own-forced2).
#    Tier table: $env:BENCH_OUT="$RAW/bench-out"; node <worktree>/scripts/lib/theme-bench-tools/tier-matrix.mjs High=perf-lidclosed-tier-High Minimal=perf-lidclosed-tier-Minimal ...
```

A new day is a new session for ADR-0016: compare tiers only with the High run made in the same plan,
and the own-state forced cells only with their plain partner. Today's fleet and A/B numbers are not
re-used as the High baseline for tiers.

## 4. Results that need a lid-open run

With the lid closed Chromium presents at about 178 fps whatever the panel's 240 Hz (record §2), so
these were judged by uncapped headroom or at 178 fps and need confirming with the lid open on the
panel at 240 Hz:

- **240 frame by frame.** The share of frames over 4.17 ms (record §5) comes from uncapped cells, where
  the loop's own jitter is in the tail. On the panel at 240 Hz, run the cadence fleet
  (`node mkplan.mjs vsync <tag>`) for the 22 themes with 1 % or more and a handful under 0.5 % as
  controls. Expect the late-frame percentages of §7 to rise: at 178 fps each frame has 5.6 ms, at
  240 only 4.17.
- **Late frames and loads at 240 Hz.** Steps 2 and 3 ran at the 178 fps cadence; a switch paced at
  240 Hz gives each frame less time, so the longest switch frames and the late-frame counts may change.
- **The bare-page probe first** (`vsync-probe.cjs`): with the lid open it should read about 240 on the
  panel. If it reads about 178 the ceiling of October's §6 is back and a lid-open run says nothing new.

Two optional runs that would close the record's blind spots (record §5, and the "solid picture" check of
2026-12-03), about 30 minutes each:

- **Long play**: the five slowest themes with `--rest-ms=60000 --storm-ms=600000` (the storm's level
  climbs every 3 s in one long window, so it reaches the high levels the 4-8 s windows never see),
  looking for a slow drift in frame time or heap.
- **Balanced mode**: the ten slowest themes uncapped with the laptop in Balanced (80-95 W). In October's
  Balanced run they were 193-278 fps; this is what a player who does not switch to Performance gets.

## 5. Starter prompt for the optimization session

For the next session (finish the measurements, then start the queue). Paste as is:

```text
Continue the 240 fps theme-fleet work from docs/THEME_FLEET_240_HANDOVER_2026-12.md on branch
perf/fleet-baseline-2026-12 (docs and reports only; it is not merged). Read the handover and the record
docs/THEME_FLEET_240_2026-12.md first, and ADR-0016.

Part 1, measure (change nothing under src/): follow the handover's §3 "Resume, step by step": check the
conditions (Performance mode 175 W, AC, lid closed with lid action "Do nothing", one display, dGPU only;
stop if one fails), start the loggers and the servers, run a display check, then
  1. the eval hang probe (plans/perf-lidclosed-ss-hang.json, 12 cells, retries off),
  2. the tier matrix (node mkplan.mjs tiers perf-lidclosed-tier, ~3.6 h) and tier-matrix.mjs against its
     own High; judge it by the record's targets and check the code audit's §9 items against the numbers,
  3. the theme-own pairs (plans/perf-lidclosed-own-full.json, ~80 min),
  4. step 6 for every theme in the handover's queue that misses a target: pass-profile.js (or
     tools/pass-profile-storm.js for the effect kind), cost-census.js / cost-census-storm.js,
     --profile=1 and --profile-load=1 on the unminified build (port 4363). Write each cause as measured
     or suspected.
Keep the machine quiet (no vitest, lint, builds or other GPU work during a run); repeat anything out of
line, interleaved, until two runs agree. Add the results to the record (§9-§11) and the handover (§2),
keep raw data in C:\Users\olovm\bench-runs\theme-fleet-2026-12, commit docs and reports on the branch,
push, and do not merge until I say so.

Part 2, only when I say so: optimize from the queue, top first, toward 240 fps on High frame by frame
(under 0.5 % of frames over 4.17 ms in every window) with the other tiers aligned, without losing any
theme's look or effects. Prove each change with an interleaved A/B against main and a screenshot
comparison.
```
