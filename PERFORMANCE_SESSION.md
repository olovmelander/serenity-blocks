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

## 11:31 CET. Rendering, simulation and online recovery

After 7afc45ff, each code checkpoint was inspected and verified locally.
The latest code is 5c503c48. The worktree was clean before production build.

- 4a27900d, P2, src/ui/online-scoreboard.js. Full HTML replacement for
  one changing number also discarded kill highlights. Reuse escaped rows
  by player ID and change only visible cells, order and status. 49 tests.
  In Chromium 156 with GPU disabled, eight players × 240 score updates
  created 1,920 rows and 13,680 elements before and zero of either after.
  Hidden scores made zero writes, 240 swaps moved 240 rows. A combined
  replay hit an 8 s harness timeout under load. Repeated with a 90 s
  harness limit, no changed assertions. All 24,000 row comparisons matched.
- eabb9497, P2, src/core/ai/gravity-search.js. Track open columns from the
  top, including hidden rows. Skip impossible straight drops. 126 tests.
  5,000 randomized trigger scores, 250 bot placements (56,280 points, 98
  lines), search routes and generator checkpoints agreed with 8729019e.
  Seed 0x5ba771, tier 10, sampled every fourth of 80 boards, three
  warm-ups, 12 paired passes. A 24-row trigger probe took 5.57 vs 5.32 µs
  (−4.6%, within noise). A synthetic buried 48-row gap probe fell from
  101.70 to 0.11 µs. Full searches had overlapping ranges. Exploratory
  160-row towers were stopped in favor of bounded trials.
- ed3f2b49, P1, src/core/multiplayer/ffa/resync-*.js and ADR 0014.
  A multi-chunk recovery risks losing one of several packets while input
  is frozen. A peer can opt into bounded gzip on the first accepted READY.
  fflate 0.8.4 is pinned. All existing state, checksums and ACK fences
  remain. The first prototype also compressed custom 2 KiB chunks and
  broke two multi-window tests. Kept custom framing unchanged. A new
  negotiation fixture needed eight players to exceed one default packet.
  178 tests pass, including old and unknown capabilities, duplicates,
  understated lengths, damaged payloads, stale tokens and delayed ACKs.
  On the first 11 four-seat wifi links, three 120 s rounds per link,
  prototype recovery chunk bytes fell from 54,454,490 to 9,641,719 (−82%).
  Active holds over 1 s fell from 41 to 33. A separate larger-chunk
  experiment used 52,215,052 bytes with 34 long holds. It was left out.
- f48a3897, P1, OnlineMultiplayerMode.js. Failed activation lost the mode
  without releasing its poll interval, two subscriptions and three sheets.
  Normal exit left Create in charge of keyboard and controller focus.
  83 tests. 100 failure, retry and exit cycles on one cached mode with
  mocked IPC, simplified DOM and fake time. Across 100 × 1.6 s after
  failure, 10,000 stray drain calls became zero. All 1,000 active calls
  still occurred. Stale focus after exit dropped from 100/100 to 0/100.
- ef32a982, P2, opponent-watch-manager.js and online-versus-layout.js.
  Use the existing field size class to skip hidden canvases. 138 tests.
  In Chromium with production CSS, 8 stations × 60 queue changes cut
  layout reads and clears from 1,440 to 480 each at 12 and 21 px (−67%).
  At 22 px all 1,440 remained. 2,936 visible samples, 13,413,504 RGBA
  bytes, matched across resizes and empty queues. An earlier tile hash
  experiment hurt sparse and changing boards and was left out.
- 5c503c48, P2. Moved the existing byte conversion helper into core/network
  and used it for browser recovery and results as well as Steam packets
  and Cloud records. The old browser path appended one character per
  byte. 885 tests. Browser slices and padding matched on native and
  fallback paths. The local staging helper initially counted the rename
  as one path. Verified both paths explicitly and the commit succeeded.

```bash
v=node_modules/.bin/vitest
"$v" run --maxWorkers=1 --no-cache tests/unit/{online-scoreboard,online-peer-markup-escaping,online-session-final-boards,online-versus-hud}.test.js
"$v" run --maxWorkers=1 --no-cache tests/unit/{preflight-bot-trigger,versus-evaluation,local-multiplayer-fixed-mode}.test.js src/core/ai/{gravity-bot,gravity-support,bot-sliced-planning,bot-infinity}.test.js
"$v" run --maxWorkers=1 --no-cache tests/unit/{online-session-round-recovery,ffa-resync*,match-compatibility}.test.js
"$v" run --maxWorkers=1 --no-cache tests/unit/{online-lobby-lifecycle,online-networking-init,online-board-renderer,online-lobby-entry,online-match-stage-sessions,online-room-lifetime,core-menu-lifecycle}.test.js
"$v" run --maxWorkers=1 --no-cache tests/unit/{opponent-watch*,online-versus-layout,online-versus-hud,online-opponent-board-writer}.test.js
"$v" run --maxWorkers=1 --no-cache tests/unit/{steam-base64-chunked,steam-record*,steam-cloud*,steam-network*,ffa-resync*,*result-boards*,online-session-round-recovery}.test.js
```

All 20 partitions, 84 election trials and both sets of 17 targeted tests
passed. Controls, mixed-version and eight-seat simulations are running.
Next verify the production artifact, complete the suite and longer runs,
and improve the benchmark workflow.

## 11:47 CET. Garbage settling, performance tools and endurance

- ac539644. Added scripts/native-bench-compare.mjs, usage in
  docs/NATIVE_BENCH.md. Compare raw samples from repeated runs on the
  same machine. Flag overlapping ranges and refuse mismatched scenes,
  hardware or settings. Fixed two mixed-operator lint errors in the new
  script. All 50 tests passed and the Forest and Black Hole High plan
  generated successfully. Real-device captures remain outstanding.
- 49f99456, P2, src/core/garbage.js. Kept the shared occupancy for each
  simultaneous step. Reused the private height-check grid for settling,
  fragments and final scan. Record only moving pieces. No per-step sort.
  The two-wave 1,000-row fixture used 15 distinct grids on release and
  one now, in both piece orders. 357 tests passed. Updated the versus
  source pin after verifying rule parity. Same fixtures and match compatibility 19.
  The first scratch test tree lacked Git metadata and the old pin failed
  until updated. Fixed a lint closure warning, rechecked the source pin
  and reran all checks in the checkout. Two existing long-line warnings.
  Seed 0x5ba771, 10,336 exact old/new board and return comparisons,
  7,017 cascade waves, 612,183 steps, 11,498 lines and 330 failed rises.
  Medians under concurrent load for 12 alternating pairs after three
  warm-ups, measured by process.cpuUsage. 256 room stacks from link 2704
  × 5 per trial, 147.6 to 72.1 µs per insertion. 80 synthetic 1,000-row
  stacks × 2, 1,195.9 to 326.1 µs. Results varied under contention.

### Eight players on mock transports

Protocol v2, level 5, frame intervals 33/7/16/32/17/4/10/20 ms, 120 s
per round, seeds 11953, 183337, 431730. Loss and wifi profiles on links
6637, 100452, 731921 and 282901. **Both builds agreed on 192/192 views**
across 24 matches and 16 rematches each, with 31,583 and 31,624 hard
drops. Measured active waits in 16 ms steps while a live player had a
piece and was outside physics. Percentiles use nearest rank.

| Metric | Release | Candidate |
| --- | ---: | ---: |
| Recovery chunk JSON bytes | 16,282,844 | 4,464,976 |
| Ordinary snapshot bytes | 229,487,349 | 228,060,740 |
| Active waits | 168 | 150 |
| Total active wait across players (ms) | 84,240 | 67,696 |
| p50 / p95 / p99 / max (ms) | 432 / 944 / 1152 / 1680 | 400 / 944 / 1232 / 1312 |
| Over one second | 5 | 6 |

Recovery traffic fell by 72.6% and active wait fell by 19.6% across
these four links, with less total wait on each. **Rare delays persist.**
The slowest P5 wait on 282901 took 112 ms for READY, 384 ms at the host
and 816 ms delivering one packet. Of 155 frozen inputs, 153 completed
and two retired on sync shutdown at round boundaries. On a separate
simulated hour of play, link 1217, three 20-minute rounds, all 24 views
agreed. 166,442 inputs applied, 3,017 stale, legacy or expired inputs
rejected. All 424 input barriers and 465 transfers completed. No pending
timers. The mixed release/candidate run on 5c503c48 had 192/192 agreed
views across 48 matches with 32 rematches. The production build and
local Pages artifact check passed on that checkpoint.

```bash
taskset -c 2 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{native-bench*,theme-fleet-bench*}.test.js
node scripts/native-bench.mjs --themes=forest,black-hole --quality=High --repeat=3 --seconds=18 --backend=webgpu --plan
taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{*garbage*,versus-rules,online-session-attack-parity,*cascade*,*blind*,match-compatibility,online-session-round-recovery,ffa-demo-replay-determinism,infinity-fixed-tick-determinism,local-multiplayer-fixed-tick-determinism}.test.js
taskset -c 4 node "$kit/garbage/replay.mjs" src/core/garbage.js "$payload" 10000
QA_CPU=4 bash "$kit/eight-seats.sh" fixed
python3 "$kit/matched-metrics.py" paired
QA_CPU=1 bash "$kit/hour.sh" hourAfter candidate 281229 1217
```

All game changes committed through 49f99456. Next finish the paired
20-link runs, replay the mixed-version and mode matrices after settling
changes, exercise Chromium and run the complete verification again.
