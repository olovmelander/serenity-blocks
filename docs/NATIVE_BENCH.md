# Measure Serenity Blocks on a gaming PC

Use a normal desktop session on AC power. Close other GPU workloads and record the driver version,
monitor refresh rate, power profile and any driver frame cap. In a checkout with Node 24 LTS (24.15+) and
dependencies installed by `npm ci`, run this from the repository root on Windows, macOS or Linux.

```sh
node scripts/native-bench.mjs
```

Electron may download its pinned binary on first use. The runner builds once in a temporary directory
with `VITE_DEV_HARNESS=1`. It serves the production bundle on a random loopback port and uses the
[existing fleet worker](../scripts/theme-fleet-bench-worker.mjs) in a fresh Electron process and
profile per trial. It leaves the normal `dist` directory and player saves alone. Each trial opens
a focused, frameless Single Player window at the top left of the primary display's work area.
Keep the window visible and leave the controls untouched. Some compositors suspend animation
frames outside the visible desktop. The runner rejects measurements if the OS resizes the
requested viewport. Use `--width` and `--height` for a smaller display. To stop the sweep,
return to the terminal and press Ctrl+C. This exercises the browser build inside Electron.
The packaged desktop shell, Steam and display scanout need separate checks.

## Workload and variations

The default runs Forest, Neon District and Black Hole twice at High, 1920 × 1080, device scale and
render scale 1, anti-aliasing enabled, target FPS 0 (unlimited) and Chromium's frame limit and VSync
disabled. Each pass starts on Nimbus Veil (Astral Weave for Nimbus Veil itself), waits 12 seconds,
switches themes, waits for full visibility and 1.5 seconds of quiet pipeline creation, applies game
frame settings and warms up for 3 seconds. It records 18 seconds at rest, then two 18-second windows
of scripted gameplay effects every 350 ms, and switches away and back to measure a revisit.
Six trials require at least seven minutes plus build, startup and switch times.

```sh
# Inspect a full sweep with no build, output files or Electron startup
node scripts/native-bench.mjs --themes=all --quality=all --repeat=1 --plan

# One quick trial
node scripts/native-bench.mjs --themes=forest --repeat=1 --seconds=5

# Check a specific backend at the normal frame cap
node scripts/native-bench.mjs --backend=webgpu --target-fps=144 --vsync
node scripts/native-bench.mjs --backend=webgl2 --target-fps=144 --vsync

# Compare individual trials across tiers and a different viewport
node scripts/native-bench.mjs --themes=forest,black-hole --quality=Medium,High,Ultra --width=2560 --height=1440
```

Remove `--plan` to run the full catalog. All six tiers over the full catalog can take many hours
and retain substantial raw data. `--repeat` accepts 1–5, `--seconds` 5–25 per window and
`--target-fps` 0, 30, 60, 120, 144 or 240. A target changes the game frame controller.
The page animation callback rate may differ. The default `--backend=auto` reports the observed
backend. `webgpu` requires WebGPU and `webgl2` requests the game's WebGL fallback and verifies it.

## Read the results

An unexpected GPU process exit invalidates the trial even when Electron recovers and
the game keeps drawing. Keep the report with the exit reason, code and phase. Check
driver and system logs before repeating the run.

The command prints the new path under `artifacts/native-bench/`. Read `report.md` for a quick
table and `report.json` for conditions, revision and dirty flag, CPU, OS, user agent, observed GPU,
backend, phase details and errors. Each trial also has a raw JSON file if its worker reached the
write step. Results update after each trial. An invalid trial makes the command exit nonzero.
Look for worker errors, inactive gameplay, switch timeouts, missing events, wrong settings,
unsupported or software adapters, page errors and truncated timing data before using any numbers.
Review warnings in the raw console output. A failed trial produces no summary FPS.

- FPS is page `requestAnimationFrame` intervals divided by elapsed time. Lows invert the mean of
  the slowest 1% and 0.1% of intervals, rounding the sample count up. They are absent below 100
  and 1,000 intervals respectively. p50, p95, p99 and max are milliseconds. `over50` counts gaps
  above 50 ms. The fleet budget counters use the selected FPS or 400 when uncapped, with 5% tolerance.
- `themePresentsPerSec` counts WebGPU texture acquisitions once per theme canvas per animation frame
  when observable. Look at this alongside the page cadence, actual canvas size and pixel ratio.
  Themes may adapt their internal resolution or quality. `load1` and `load2` include switch milestones
  and freeze durations. The first switch precedes explicit application of the frame controller.
- `busyMs` sums main-thread animation callbacks. `procCpu` is Electron process CPU usage. Draw and
  triangle statistics come from renderer instrumentation. Heap samples are estimates. `gpuUtil`,
  when available from `nvidia-smi`, aggregates device-wide readings across GPUs. It cannot attribute
  costs to the game. Per-frame GPU time, input latency and monitor presentation are unmeasured.

This is a screening workload. The event sequence repeats, but pieces, scene motion, scheduling and
caches can vary. Repeat the same command under matched conditions. Inspect the spread and actual
rendered content before interpreting differences. Follow [ADR-0016](adr/0016-perf-claims-require-a-verified-instrument.md)
for controlled comparisons. A capped run or a high callback rate alone cannot substantiate 400 FPS.

## Complementary multiplayer check

With Playwright and its Chromium installed, run `npm run dev` and use another terminal after the
native run finishes. Keep the same seeds and choose a new output directory for each run.

```sh
node scripts/mp-soak.mjs --base=http://127.0.0.1:5173 --out=artifacts/mp-soak/native-1 --players=2 --seconds=90 --seed=517564 --menu --probeResync --impair="netImpair=badwifi&netSeed=35122"
node scripts/mp-soak.mjs --report=artifacts/mp-soak/native-1
```

This uses two browser pages with simulated traffic. Check lobby startup, opponent freshness,
input response and recovery. The mock transport and different renderer workload preclude direct
FPS comparisons to the Electron trials or conclusions about live Steam.
