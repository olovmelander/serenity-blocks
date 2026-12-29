# Serenity Blocks performance session

Started 29 December 2026 at 11:12:58 CET (UTC+01:00, Europe/Stockholm).
The recommended ten hours are a planning budget. The earlier overnight
windows are complete. This session starts from published main and stays local.

- Base 4153bd41dd366a29ddff1ed5e44b38a60b727ab0, verified against origin/main.
  Empty index, no unstaged changes or untracked files. Prior benchmark
  results in MULTIPLAYER_LATENCY.md describe this baseline.
- Branch codex/serenity-performance-2026-12-29. Use git log -1 --oneline,
  git status --short and git diff --cached to recover the latest checkpoint.
  Inspect staged files and verify each commit. Keep logs and profiles out of Git.
- Preserve gameplay, authority, input fences, every visual setting and effect.
  No physical gaming GPU or live multi-account Steam available on this host.

## Coverage plan

- [ ] Multiplayer. Reproduce the long input hold on link 2704, trace host
  and peer timing, validate ordering, loss, migration and repeated matches.
- [ ] CPU. Profile simulation, garbage collection, movement, UI and bot work.
- [ ] Rendering. Measure repeated board and effect work, lifetime and reuse.
- [ ] Loading. Trace startup, online lobby entry and theme transitions.
- [ ] Stability. Check repeated rooms, restarts, leaks and long sessions.
- [ ] Tooling. Make comparisons reproducible, run the regression suite,
  release checks and production build. Document hardware-only gaps.

Next action is to replay the slow case and establish repeatable baselines.

## 11:22 CET. First two corrections

Checkpoints 1506fbea (plan), 8729019e (landing), a3f2573b (startup).
Node 24.22.3 on Debian 13, EPYC 9V45, four cores of shared CPU quota.
These are CPU costs and controlled tests. No GPU or Steam measurements.

- P2. In src/core/game.js the ghost and hard drop checked the full shape
  again at every row. Each occupied shape row now scans the cached board
  using a mask and stops at the closest obstruction. 2,688 seeded cases
  in tests/unit/landing-search.test.js, roof and overhang checks and
  100,000 extra old/new comparisons agreed. 85 tests passed in 12 files.
  Node, CPU 1, seed 0x5ba771, 112 states, three warm-ups and ten alternating
  trials. Median ns per move and ghost, 50,176 per trial on a 24-row board,
  626.6 to 180.4 (−71%). Dirty board and ghost 987.3 to 590.5 (−40%).
  Synthetic 1,000-row open shaft move and ghost 28,176 to 2,045 (−93%).
- P1. src/main.js read the world before waiting for graphics readiness.
  With a deferred backend, switching Forest to Ocean initialized Forest
  twice and parked it instead of Ocean. Now two initializations replace
  three and Ocean is parked once. A mode card selected before or during
  that wait owns entry. Redundant menu work dropped from one call to zero
  in both races. All three new tests failed on the release, then 241
  tests passed in nine files. Real managers with stubbed scenes and mode.
- Reproduced the released link 2704 case 4 timing byte for byte. Match 3,
  P1 at 352856 ms. Of 2176 ms of blocked active play, READY took 224 ms,
  88 consecutive 16 ms host samples had other boards in physics, and
  delivery took 544 ms. Input sequence 411 was already acknowledged.
  A prototype reduced recovery bytes. Next verify bounded compression,
  mixed versions, host migration, exact recovery and replicated room runs.
  Controls are running. Scoreboard and bot investigations continue.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{landing-search,collision-snapshot,demo-checkpoint-structure,restore-ghost-cache,infinity-fixed-tick-determinism,local-multiplayer-fixed-tick-determinism,ffa-demo-replay-determinism,lock-delay-timing,fixed-tick-lock-delay,infinity-spawn-policy,lock-bonus-policy,lock-origin}.test.js
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{main-mode-selection,hub-entry,startup-warm-switch,startup-warm-odyssey,theme-prewarm-async,theme-render-verification,theme-manager-startup-policy,startup-animation-reliability,startup-ident-hold}.test.js
QA_CPU=0 CASES=4 LINK=2704 EXTRA=controlled bash "$qa/observe.sh" released2704 control
```

Local test kit root is /workspace/scratch/sb-perf-29/lab and qa points
to its qa-tools folder. Use a fresh tag for each observer invocation.
No errors in targeted lint. Existing line-length warnings remain.
