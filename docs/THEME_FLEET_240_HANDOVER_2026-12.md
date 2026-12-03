# Theme fleet against 240 fps: handover (2026-12-03)

The measurements are in [THEME_FLEET_240_2026-12.md](THEME_FLEET_240_2026-12.md). This page is the
queue for the optimization session that follows, and the plan for finishing the measurements first.

The target: **240 fps on High on this laptop, the other tiers aligned to it, without losing any theme's
look or effects.** No code was changed in the measuring session.

## 1. Where it stands

<!-- STANDS -->

## 2. The queue, ranked by what a player would feel most

<!-- QUEUE -->

## 3. Finishing the measurements (next session, before any optimization)

The 2026-12-03 session stopped at 18:50 because the machine had to be shut down. Left:

1. **Tiers (step 4)**: the whole fleet at Minimal, Low, Medium, Ultra and Extreme against a High run of
   the same session. The plan is written: every tier of a theme back to back, High first, 378 cells,
   about 3.6 h.
2. **Theme-own states (step 5), the rest of the pairs**: <!-- OWN-LEFT -->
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
node drive.mjs $RAW/plans/perf-lidclosed-own.json          # resumes; skips the pairs already done
#    Tier table: $env:BENCH_OUT="$RAW/bench-out"; node <worktree>/scripts/lib/theme-bench-tools/tier-matrix.mjs High=perf-lidclosed-tier-High Minimal=perf-lidclosed-tier-Minimal ...
```

A new day is a new session for ADR-0016: compare tiers only with the High run made in the same plan,
and the own-state forced cells only with their plain partner. Today's fleet and A/B numbers are not
re-used as the High baseline for tiers.

## 4. Results that need a lid-open run

With the lid closed Chromium presents at about 178 fps whatever the panel's 240 Hz (record §2), so
these were judged by uncapped headroom or at 178 fps and need confirming with the lid open on the
panel at 240 Hz:

<!-- LIDOPEN -->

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
  3. the rest of the theme-own pairs (plans/perf-lidclosed-own.json resumes where it stopped),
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
