# Serenity Blocks · preflight · 28–29 December 2026

Started 2026-12-28 19:34 CET. Finish by **2026-12-29 08:00:00 +01:00**
in Europe/Stockholm (07:00 UTC), earlier if complete. This is a new
session. Earlier overnight logs and their deadlines remain historical.

- Clean working tree and index on codex/serenity-overnight-2026-12-27
  at 82b3f9c4, same tree as the merged main. No user edits or untracked
  files. Read AGENTS.md, architecture index and prior reports.
- Fresh local branch codex/serenity-preflight-2026-12-28 from origin/main
  6cf8def240cc2ccb824608b3122109063509dbfd. Leave the published site and
  main alone. Commit only scoped, reviewed changes here.
- Start with MULTIPLAYER_STABILITY.md and the matching QA kit. Node
  24.22.3, four CPU equivalents, Chromium software graphics. Use disposable
  profiles. Live Steam, native GPU and controller tests need hardware.
- On interruption, inspect log, branch, status and both diffs. The latest
  verified commits are in Git. Scratch work in /workspace/scratch/sb-flight-28.

## Coverage plan

1. Reproduce the long input holds, trace delivery and safe capture.
   Recheck partitions, migrations, rematches, CPU and remote latency.
2. Run long stability, placement, mode and theme lifecycle exercises.
   Check timing, seeded replays, game rules, bot decisions and cost.
3. Investigate touch startup and layouts, dependency and lint debt.
4. Prepare a repeatable native performance run and validate its reports.
5. Verify the integrated diff, suite, gates, web build and recovery copy.

Initial evidence from the merged release includes 29 long active input
holds, 33,431 passing tests, three conditional skips, 261 lint errors
and nine development dependency advisories. Next isolate the baseline
and start the endurance workloads. No fixes claimed yet.

## First checkpoints · 19:48 CET

Initial log e25a26fd. Each code commit below verified with git log and
status. Commands use the repo root, with d as the scratch directory above.
All timings are shared-host observations or explicitly simulated clocks.

- P1 startup 8efd4c76. Touch began a dismissal before the browser decided
  to scroll, generating a passive event error and letting the tap reach
  the title under reduced motion. src/ui/photosensitivity-warning.js now
  consumes the click and allows native scrolling. Two regression tests
  failed before. 161 passed across photosensitivity-warning, reduce-flashing,
  intro-begin-input-guard, startup-shell-clock and startup-first-light.
  node "$d/touch/warning.cjs" went from 0/8 to 8/8 (Chromium, DPR 2).
- P2 bots 67b5d1a3. src/core/ai/gravity-search.js now bounds future
  attacks by the sparsest column when rewards are monotone. The preview
  observer and custom weights retain the required simulations. Three new
  assertions failed before, 247 related tests now pass. Paired 1,488
  searches and 7,804 placements in 16 rooms matched. Regenerated the
  missing reference JSON on the starting revision in scratch. With CPU 2,
  Node --single-threaded, 48 boards × 3 searches per sample, 42 pairs,
  trigger settles 13,518 → 6,292 per 48 boards. Median thread CPU
  688.245 → 589.948 ms/sample (−98.297 ms, −14.28%). 36/42 pairs faster,
  overlapping ranges. See bot/bot-repro.tar.gz. This measures planning.
- Hardware preparation 70484bbf. node scripts/native-bench.mjs --plan
  lists six default trials. See docs/NATIVE_BENCH.md. 36 tests passed
  across native-bench and theme-fleet-bench*. The probe recognized
  SwiftShader in actual Single Player and correctly withheld GPU figures.
- Build 6cd1f393. Nine development audit findings → zero. Both npm audit
  and npm audit --omit=dev passed. Kept production dependencies unchanged.
  An isolated tar 8 override alone broke streaming through node-gyp 12.
  Paired tar 8.2.3 with node-gyp 13.2.0, updated minimatch and semver,
  aligned README and engines with the native tool requirements (CI Node
  24, minimum 24.15 or 22.22.2 on Node 22). Isolated npm ci --ignore-scripts,
  npm ls --all, actual header download and checksum, compilation and loading
  of a test addon via @electron/rebuild, tar and 69,286 filter comparisons
  passed. See pack-compat.cjs and native-compat.cjs. 1,043 tests passed
  across electron-*, *packag*, release-* and *steam* in tests/unit.
  npm run check:boundaries passed. Native packaging remains separate.

### Baseline and next action

- bash "$d/compare.sh" before control reproduced all five release seeds,
  four profiles each, 60 games and 210 views. All 60 timing, wire and
  report JSON files identical to the last release. 538 repair requests,
  519 holds, 266.992 s active time held, 29 active holds above 1 s, worst
  1.840 s. A scratch trial balancing small transfers into fewer chunks
  reduced chunk count but increased aggregate active holds to 285.792 s
  and requests to 587. Excluded it.
- bash "$d/cadence/replay.sh" base 52 then python3 "$d/cadence/check.py" base
  on the baseline. 1,646,088 placements replayed at 30/60/120/144/240/400
  FPS. All fixed tick solo, Infinity and four-player local tapes matched
  the 60 FPS reference. A diagnostic forcing asynchronous cascades into
  local fixed ticks changed timings. The real local loop binds both flags
  together. Recheck supported paths on the integrated tree.
- P1 open. bash "$d/hour.sh" traceHour control 281229 1217. Simulated
  eight-seat Wi-Fi with variable frame rates, 3 × 20 min. 24/24 agreed,
  no remaining timers, strict error check failed twice. At 1,026,328 ms
  P2 rejected input fence 6215. The repeated PREPARE invalidated the
  first READY until the next idle update 3 ms after the snapshot arrived.
  A replacement finished 784 ms later. Add regression tests, preserve
  readiness across retries and repeat the failing run unchanged.
