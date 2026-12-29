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

## What changed for players

Recovering a board after a network interruption usually takes fewer
packets. Players see confirmed results sooner. Leaving the lobby or
retrying after a graphics failure no longer leaves the old controls
or background polling active. The scoreboard keeps its highlights,
and compact opponent boards skip drawing hidden previews. The game
still uses the same effects, controls, lock rules and visual settings.

| What we measured | Published build | New build |
| --- | ---: | ---: |
| Input holds over 1 s, 240 two- and four-player matches | 92 | 57 |
| Time blocked across remote players in those matches | 1,104.1 s | 955.4 s |
| Recovery chunk traffic in those matches | 153.9 MB | 32.3 MB |
| Time blocked in 24 eight-player matches | 84.2 s | 75.3 s |
| Eight-player p99 time blocked per incident | 1,152 ms | 1,232 ms |
| Median time until all nine screens show the result, 120 trials | 1,168 ms | 984 ms |
| CPU per move with ghost, 24 rows | 411 ns | 120 ns |
| CPU per garbage insertion on recorded stacks | 130 µs | 70 µs |

Networking used simulated conditions. The most important remaining risk
is a retried input arriving after the host locks the piece. Five links
had more long holds, and eight-player tail latency and rejection counts
rose. One strict live-frame diagnostic still fails at a gravity boundary.
All 404 corresponding simulation samples and 996 deciding boards agreed.
Lobby timing varied too much to claim an improvement on native hardware.

**Final verification** passed 33,693 tests in 1,749 files, including
3,684 multiplayer tests. Three conditional skips. Production and local
Pages checks passed. Nothing was pushed, merged or deployed.

## Coverage

- **Verified in simulation.** FFA, survivor and spectator scenarios, loss,
  ordering, partitions, migration, mixed versions, repeated rounds and
  independent final-board comparisons. The live-frame exception is below.
- **Verified with seeded comparisons.** Landings, garbage, cascade waves,
  bot moves and scores. Regression coverage includes single-board, Serenity,
  local teams, Infinity, Odyssey and other modes in the full Vitest suite.
- **Exercised in Chromium.** UI churn, compact board drawing, resize,
  menu and lobby entry, Forest High, key handling, respawns and recovery.
  Theme selection races also ran with a deferred backend in tests.
- **Exercised for stability.** Failed lobby retries, a simulated hour,
  1,000 short room lifetimes, timer cleanup and post-GC heap samples.
- **Pending on hardware.** Native GPU timings, desktop frame pacing,
  physical controls, packaging on target systems and live Steam sessions.

The dated notes preserve earlier trials, failures and next actions as
they occurred. Use the summary and final sections for current results.
The portable review kit contains the replay drivers and compact evidence.
Set the kit and checkout paths as shown in its README.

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

## 11:59 CET. Integration and the late result

After 1ffae2a8, the concurrent integration pass surfaced several issues.

- 6fbef561. An eight-player test assumed the transmitted body was always
  over 64 KiB. It was 6,752 bytes compressed. Preserved the four-chunk
  assertion for a legacy peer. Added an independent Node gzip decode that
  requires one packet, the original >64 KiB logical size, agreement on
  the resulting board and input sequence, and the same round trip for
  both paths. 90 tests passed. Two other theme tests exceeded their time
  budgets under concurrent load. Keep the limits and rerun independently.
- b57ca6e7. The type coverage check caught the old byte helper path.
  Moved the entry and locked in the new compressor. 253 checked files,
  up from 252. TypeScript, dependency boundaries, theme lifecycle and
  architecture passed. Local production and Pages checks passed again.
  The historical GPU budget gate passed with one committed JSON report
  restored in a disposable copy. The first symlinked script did not
  enter main, so the gate was rerun from real files and the PASS checked.
- **f4920055, P1.** A seeded impairment replay after compression put a
  result confirmation behind reliable retransmissions. In the initial
  matrix the eight-player final-board check showed 8/9 views at 1,760 ms.
  Reproduced on its own. Release had 9/9. In the trial, P1 had the
  proposed result at 528 ms. The host committed at 704 ms. P1 showed
  it at 1,792 ms. src/core/multiplayer/frag-tracker.js now sends a
  second tiny release on the no-delay lane after the reliable one, only
  once both quorums have succeeded. Same authority, generation, epoch,
  record ID, ordered delivery, proposal and fallback retry. P1 finished
  at 896 ms. All nine views were correct at the original cutoff.
  Both new ordering tests failed before the change. Added coverage for
  a failed optional send too. After fixing argument wrapping, 309 tests
  passed and targeted lint left one existing line-length warning.
  The 20 partition cases, 84 elections and both groups of 17 passed.
- 6c74350a tightened both file size limits after the startup fixes.
  The architecture checker passed at the new limits. Latest gameplay
  commit f4920055. No interrupted Git saves.

On b57ca6e7 or earlier, both mixed-version directions passed again.
1,000 disposable rooms completed 2,000 rounds, 6,000 views, 1,000 host
promotions and 2,000 disconnects without a retained timer or frame.
Heap sampled after forced GC was 14.97 MB at 50 rooms and 15.95 MB at
1,000. The post-settling replay of wifi link 2704 matched the earlier
candidate's timing, traffic and state report byte for byte. Of 7,528
rejected envelopes in 38,644 validations, 7,492 were old full snapshots,
32 were pings or replies, and four were old READYs.

In the first 20-link comparison, 840/840 views agreed per build.
Recovery chunk bytes fell from 153,877,052 to 34,422,439. Active waits
over one second fell from 92 to 67. The new result notice can change
subsequent simulated losses. Repeat with the final code before drawing
conclusions. Next complete those runs, the mode matrix, clean full
suite, visual checks, quiet CPU trials and production verification.

```bash
taskset -c 4 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{online-session-placement,online-session-round-recovery,ffa-resync-compression}.test.js
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{online-session-{round-delivery,lost-majority,timeout-results,round-recovery,final-boards},*host-migration*,frag-tracker*,*result-*}.test.js
QA_CPU=4 CASES=4 LINK=2704 EXTRA=reasons bash "$qa/observe.sh" final2704 candidate
bash "$qa/cross-verify.sh" candidate Release 4
ad="$qa/review-admission"
taskset -c 4 node --expose-gc --import="$ad/load-env.mjs" "$ad/endurance.mjs" 1000
bash "$qa/coverage-matrix.sh" candidate Finish 4
```

## 12:17 CET. Verification checkpoint

Latest checkpoint a4f198c4 after ad0de473. No runtime edits after f4920055.
The source pin covers frag-tracker.js as well as gameplay rules. The
first suite saw the new second delivery and correctly failed against
the earlier pin. Kept compatibility 19 and refreshed the source digest
after checking the exact results, unchanged format and both send orders.
The five related files passed 169 tests. The concurrent suite has also
hit limits in the protocol scan, an Odyssey replay and session geometry.
A separate, clean run with the original limits is pending.

Production on ad0de473 passed, with 3 entry chunks at 12 KB and 4 main
chunks at 1,402 KB. The local Pages artifact check, IP string scan
(including the build and available tracked files in the sparse clone),
release gate and TypeScript coverage gate passed. Vite still warns about
large chunks and mixed static and dynamic imports. No deployment.
Source lint CI passed with existing debt, 56 errors, 2,773 warnings,
zero fatal. The 32 changed JS files have zero errors and the same 40
warnings before and after. The initial comparison looked up the old
byte helper in the candidate checkout. Reran resolving imports in each
file's own tree. The later edit updated only a test fingerprint.

### Result delivery on 120 new links

8 players and 1 watcher, start level 5, seed 1630, wifi, 16 ms steps.
Force the finish at the start of play. Match the complete result and
host decision time, then allow another 2.4 s for late copies. The first
pilot compared unrelated session IDs. Repeated with a fixed mock session
ID per pair, links 610019 + 997 × i for i from 0 to 119.

- All 1,080 views per arm agreed, including after late copies. The
  slowest view improved on 78 links and tied on 42. The median time
  to finish everywhere fell from 1,168 to 984 ms (−15.8%), p95 from
  1,504 to 1,440 ms, p99 from 1,728 to 1,520 ms and maximum from 1,840
  to 1,568 ms. Rooms taking over 1 s fell from 95 to 55.
- Cost per room rose from 2,856 to 5,111 mean delivered JSON bytes
  for commit notices. That extra 2.3 KB occurs once per confirmed
  finish. Counts exclude datagrams dropped by the simulated network.
- In the separate 42-match presentation replay, 186 views and 28
  rematches, all 996 final board presentations matched the deciding
  frame. In 525 cases the internal simulation grid differed from the
  presentation. This test checks the result a player sees. Simulation
  can continue while the host confirms the outcome. On wifi, live
  opponent sample age had p50/p95/p99 of 240/528/752 ms, with 1,513
  of 1,280,676 samples over one second. No samples exceeded two seconds.

### Eight players after the result change

Replayed the four links above. All 192 views agreed in each build.
The final candidate supersedes the earlier candidate for comparison.

| Metric | Release | Final gameplay |
| --- | ---: | ---: |
| Hard drops | 31,583 | 31,619 |
| Recovery chunk JSON bytes | 16,282,844 | 4,233,877 |
| Ordinary snapshot bytes | 229,487,349 | 229,047,940 |
| Active waits / over 1 s | 168 / 5 | 166 / 4 |
| Total active wait (ms) | 84,240 | 75,328 |
| p50 / p95 / p99 / max (ms) | 432 / 944 / 1152 / 1680 | 400 / 912 / 1232 / 1312 |
| Rejected inputs | 981 | 1,062 |

Recovery bytes fell 74.0%. Total active wait fell 10.6%. Three links
improved and 282901 took one more 16 ms step. Keep investigating the
p99, the 81 additional rejected inputs and the longest waits. 925 were
stale placements, 124 legacy input progression and 13 expired. Three
of the four longest waits spent most time after dispatch by the host.
The changed traffic shifts later loss draws even with fixed seeds.

```bash
taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{match-compatibility,golden-rule-fixtures,online-session-round-delivery,online-session-lost-majority,online-session-timeout-results}.test.js
bash "$kit/finish-latency.sh"
node "$kit/lint-diff.cjs" "$control"
python3 "$kit/long-holds.py" pairedcontrol pairedcandidate
```

A fresh extraction can regenerate the 67 mock payloads for the CPU
comparisons. The second capture matched the first byte for byte. Next
finish the 20-link rerun, modes and mixed versions. Then run the suite
on a quiet machine, sample CPU and check Chromium visually.

## 12:28 CET. Final game code under network load

Checkpoint cea15c72 after 258c722f. Runtime remains f4920055.

### Two and four players

Fixed 20 links listed in room-pairs.sh, cases 10, 4, 0 and 3. Each link
has two players on wifi at level 9 and four on wifi, clean or loss at
level 1. Seeds 7938 and 517564. Three 120 s rounds per case. The same
READY hint and reliable send checks apply to both builds. Per build,
**840/840 views agreed across 240 matches, including 160 rematches**.
No active waits on clean links. Same definition as the eight-seat test.

| Metric | Release | Final gameplay |
| --- | ---: | ---: |
| Hard drops | 136,368 | 136,490 |
| Recovery chunk JSON bytes | 153,877,052 | 32,314,530 |
| Ordinary snapshot bytes | 1,453,120,177 | 1,454,466,888 |
| Active waits / over 1 s | 2,229 / 92 | 2,127 / 57 |
| Total active wait (ms) | 1,104,096 | 955,408 |
| p50 / p95 / p99 / max (ms) | 432 / 944 / 1328 / 2176 | 400 / 896 / 1136 / 1536 |
| Rejected inputs | 5,805 | 5,741 |

Recovery bytes fell 79.0% on aggregate, lower on every link. These are
serialized chunks before transport overhead. Ordinary snapshot traffic
rose 0.09%. Blocked active time fell 13.5% and improved on 18/20 links.
Waits over 1 s fell 38.0% (14 better, one tie, five worse). The largest
component was delivery for 27, host wait for 23 and READY for seven.
The longest, wifi link 22038, spent 1,140 of 1,536 ms at the host
waiting for a safe board snapshot. On 2704, long waits fell from 8 to 3.
All 20 partitions, 84 elections and both sets of 17 passed again.
Pairing the release as host and as peer with this code gave 192/192
agreed views in 48 matches with 32 rematches.

### Stability and one failed diagnostic

- One simulated hour at eight seats on wifi link 1217, seeds 281229,
  165204 and 264617. 24/24 agreed views. 163,855 inputs applied.
  3,129 stale, legacy or expired. All 415 frozen input sequences
  completed, 450 transfers completed and one retired on sync shutdown.
  No timers after cleanup. In the separate 1,000-room loop, 2,000 rounds,
  6,000 views, 1,000 promotions, 2,000 disconnects. Post-GC heap
  14,986,768 bytes at room 50 and 15,970,096 at 1,000. No live timers
  or frames at exit. No claim about native GPU or Steam memory.
- 86 mode matches, 50 rematches. All 382 player and 28 spectator views
  agreed. The separate strict wall-clock frame assertion failed once.
  In case 4, wifi link 1001, seed 1630, t=64,816 ms, P2 had ACK 365
  but was on piece 94 with 21,705 points. The host was on piece 95
  with 21,755. The released build did not fail this wall-time sample.
  Captured a step trace. P2 received the recovery at 59,052 ms for a
  board sent at 58,812 ms. The local gravity clock resumed 240 ms
  behind. P2 reached the same placement 32 ms after the sample, with
  no new input or forced correction. All 404 live samples from recovery
  to top-out matched an ordered host state at that offset within one
  16 ms sample. Host top-out at 65,328 ms, peer at 65,504 ms.
- The owner keeps local physics during ordinary snapshots. Equal input
  ACKs do not imply simultaneous gravity locks. Preserved that policy.
  New tests cover an out-of-phase lock and catch a different board at the
  same placement. 115 passed. The external frame assertion and its
  nonzero exit remain in the kit. Use frame-detail.cjs to see both
  groups and lag-evidence.py to check the timing explanation.
- First concurrent suite, started at ac539644 before later fixes,
  33,672 passed, eight failed, eight skipped and a hook timeout.
  Besides the packet-size and source pin changes, there were six time
  limits including the hook and a Rainbark timing check (584 ms against
  400). On the final code with one worker all nine files passed 119/119.
  Run the entire suite independently with the original constraints.

```bash
bash "$kit/verify-rooms.sh"
taskset -c 4 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{ffa-peer-board-agreement,ffa-peer-local-sim,online-session-placement,online-session-round-recovery,match-compatibility}.test.js
taskset -c 0 node_modules/.bin/vitest run --maxWorkers=1 --no-cache --reporter=verbose tests/unit/{odyssey-forest-wire,match-compatibility,nimbus-veil-albatross,odyssey-benchmark-chain-policy,online-session-placement,painted-ages-prepared-session,protocol-wire-source-contract,rainbark-bake,session-geometry}.test.js
CPUS=0,2,3 WORKERS=3 bash "$qa/full.sh" final
```

Next complete full regression, quiet CPU trials, Chromium entry and
repeated recovery, visual inspection and delivery of the review kit.

## 12:52 CET. Full regression and quiet comparison

On aab60a71 from start to finish, the complete suite passed in 1,277.89 s.
**33,692 passed, zero failures, three conditional skips in 1,748 files.**
Two checks target Three r186 without the r187 hooks. The High-only lit
composite skips on Minimal. All 3,683 tests in the 236-file multiplayer
selection ran and passed. No changes to test time limits. TypeScript,
import boundaries, architecture, lifecycle and the lint gate passed on
the final changes. Compared all 33 changed JS files again, zero errors,
40 warnings on both sides. Repository-wide lint remains at its existing
56 errors and 2,773 warnings. Release checks also flagged the missing
privacy policy contact for a store build.

### What the player waits for

Divide blocked active time by total time in each remote seat, including
respawn. Units below are milliseconds per remote player-minute. Use
within-row comparisons. Levels, update rates and player counts differ.
The last columns count links where total active wait changed.

| Room | Release | Candidate | Less | More |
| --- | ---: | ---: | ---: | ---: |
| 4 clean | 0 | 0 | 0 | 0 |
| 4 lossy | 451 | 355 | 13 | 7 |
| 4 wifi | 1,862 | 1,576 | 19 | 1 |
| 2 wifi | 2,263 | 2,167 | 12 | 8 |
| 8 lossy | 91 | 76 | 2 | 2 |
| 8 wifi | 411 | 372 | 3 | 1 |

**P1 follow-up.** In two-player wifi, 278 of 645 board requests on the
candidate had the same live placement count and ACK on both boards
while both were alive and outside physics. Of those, 276 had different
occupied cells. Release showed 277 of 280. Exact recovery remains necessary.
Requests and blocked periods are counted separately.

Traced all commands on link 2704, case 10, both builds. Wire, request
and timing records matched their respective original runs byte
for byte. The first incident was identical. Through command 16 settled
boards agreed. One retry delayed move 17 by 530 ms. Hard drop 18 waited
498 ms behind it. The peer moved the T from x=2 to x=1 and locked it.
The host had advanced before both arrived at 10,536 ms and rejected
them as stale. At 10,680 both had ACK 18, seven pieces and 300 points
but different cells. Active hold 336 ms. Preserve the stale input
guard. Investigate getting a missing input prefix to the host before
lock, under the same validation, round and ordering rules.

### Quiet CPU trials

Same workloads as earlier, one core (CPU 2), no competing tests.
100,000 landings, 5,000 trigger scores, 250 bot moves including ten
warm-ups, and 10,336 garbage replays matched. No change in bot moves,
lines or score. Full bot search timing ranges overlapped.

| Median per operation | Before | After | Change |
| --- | ---: | ---: | ---: |
| Move and ghost, 24 rows | 411.1 ns | 120.3 ns | −70.7% |
| Move and ghost, 1,000-row open shaft | 20,963.5 ns | 1,707.8 ns | −91.9% |
| Garbage, recorded room stacks | 129.85 µs | 70.26 µs | −45.9% |
| Garbage, synthetic 1,000-row stacks | 948.80 µs | 282.66 µs | −70.2% |

Room garbage ranges overlapped at the edges. Three quiet Chromium
156 trials, 64 active captured recoveries per pass, 3 warm-ups and 12
measured passes alternating order. All decoded exactly. 218 to 64 chunks
per pass, mean JSON bytes 64,184 to 8,991. Medians of trial means for
send 1.158 to 0.952 ms and receive 0.547 to 0.606 ms. Receive p99 rose
from 2.8 to 4.4 ms. One hundred lobby cycles, 24,000 row comparisons
and queue redraw probes passed in the portable kit.

```bash
bash "$qa/verify-source.sh" stable
node "$kit/lint-diff.cjs" "$control"
python3 "$kit/peer-time.py"
python3 "$kit/request-fields.py"
bash "$kit/input-check.sh"
python3 "$kit/trace-stale.py"
QA_CPU=2 bash "$kit/verify-cpu.sh"
```

The room driver runs the input trace too. Use fresh tags or a fresh
kit for repeats. Next check lobby entry, visible play and repeated
recoveries on separate Chromium processes with the effects enabled.

## 13:00 CET. First online visit on a fresh development server

- After bf181bfa the first two-browser run exposed a P1 regression.
  Vite 7.3.8 discovered fflate at lobby entry, rebuilt its dependency
  cache and reloaded the page. That destroyed the running session.
  The probe then failed with "window.__getMode is not a function".
  The Vite log named the new dependency. Production uses a prebuilt
  bundle. The regression required a fresh development cache.
- 3eff1a44 explicitly includes fflate in vite.config.js. The new
  tests/unit/online-vite-deps.test.js loads the real serve configuration.
  It failed without the include. All 36 tests passed with it. A fresh
  disposable server had the codec among 24 optimized dependencies before
  joining. No HMR reload. Both clients reached play, 32/32 keys were
  handled synchronously and the guest unfroze in 336 ms. Inspected
  the list, ready room, opening and playing screenshots. Both boards,
  previews, standings, Forest lighting and particle effects were visible.
  The harness switches the limit to 99 frags after the lobby capture.
- Explicit lint on the root config, outside the project's src lint
  scope, found 267 existing errors and a warning. A first multiline
  change added two indent findings. Kept the dependency list on its
  original lines. Rechecked the effective include and test lint. Verify
  the exact before and after counts and repeat the suite and build
  at this checkpoint. The gameplay and shipped source are unchanged.

```bash
taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-vite-deps,boot-static-import-graph,online-lobby-lifecycle,main-mode-selection,ffa-resync-compression}.test.js
CPUS=0,1,2,3 bash "$kit/verify-chromium.sh"
```

Remaining work is paired entry, repeated browser recovery, the isolated
retry experiment and verification against 3eff1a44. All Git saves verified.

## Final browser measurements and retry boundary

Checkpoint 9662391a. Game changes through f4920055 and development
server change 3eff1a44. All branch changes since then are documentation.

### Real browser processes, simulated transport

Two independent headless Chromium 156 processes per trial, Vite 7.3.8
development server on localhost, 1280 × 720, DPR 1, Forest on High,
SwiftShader, CPUs 0 to 3. Fresh browser profiles, prepared Vite cache.
Menu entry in sequence, simulated bad wifi link 35122, seed 517564.
Each session included 16 alternating key probes per client, a guest
recovery and 30 s of bot play. Same effects and settings throughout.
Order was release, candidate, candidate, release. Screenshot and
repeated recovery runs were separate. These checks cover menu, lobby,
start, respawns and live boards. No live Steam or native graphics.

| Median (ms) | Release | Candidate |
| --- | ---: | ---: |
| Startup to menu, 4 clients per arm | 3,280 | 3,536 |
| Request online mode to lobby list, 4 clients | 5,927 | 5,558 |
| First pipeline wait, 4 clients | 779 | 763 |
| Host request to first playing observation, 2 trials | 28,472 | 26,346 |
| Host prepare to play, 2 trials | 5,418 | 5,303 |
| Approximate startup to play, 2 host trials | 60,041 | 58,329 |

The list time fell 369.5 ms (6.2%), but ranges overlapped substantially.
The first pair favored the candidate for both seats. The second release
host entered 1,280 ms faster. No general lobby speedup established.
Both arms changed the piece during 64/64 keydown events. Separate polling
missed two movements on release and none on the candidate. The polls
measure observation timing only. They do not measure display latency.

- All eight clients kept playing. No uncaught page exceptions or pending
  transfers. The median sampled draw counters were 142 on hosts and 122
  on guests in both arms. Both guest repairs finished in each arm.
- The software adapter stalled heavily. Each timed client yielded only
  8 to 12 animation intervals. Median of client medians was 258 vs
  175 ms. Median of client worst intervals was 10,983 vs 11,066 ms.
  p95 and p99 landed on those same maxima. Median counts of intervals
  above 50 ms were eight and 7.5. Raw callback rates, long-task counts
  and key polling are in evidence/browsers/frames.ndjson. No usable
  1% or 0.1% low, GPU timings, desktop FPS or 400 FPS conclusion.
- The additional screenshot and repeated recovery probes passed another
  64/64 keys. Twelve requests completed, 12 immediate duplicates were
  suppressed. No lingering input barrier. Median freeze 319 ms,
  maximum 504 ms. Inspected play after those recoveries. Score, visible
  previews, lights, particles, both fields and the battle log rendered.

### How a late move forces exact recovery

In 14 separate two-player replays, changed only the planned delay on
the retried move. Preserved the channel's random draws, queue ordering
and delivery of subsequent commands through the normal simulation.
The peer's first 18 actions and host's first 16, including their
pre/post board states, were identical in every replay. All 28 final
views agreed. The first analyzer selected the last event across both
clocks instead of peer drop 18. Fixed the selection and rechecked the
actual masks against the original trace.

At 368 ms the host applied the move and drop at 10,360 ms and matched
the peer. At 369 ms the pair reached the next 16 ms update at 10,376 ms.
Both commands were stale. The first board request came at 10,680 ms
in the late cases and 23,896 ms in the timely ones. This is a boundary
in this replay only. Never change lock delay or accept stale commands
based on this number.

```bash
bash "$kit/sweep-delay.sh" 530 210 275 340 405 470
bash "$kit/sweep-delay.sh" 352 353 368 369 384 385 400 401
python3 "$kit/deadline.py"
```

Use the original input-check.sh evidence as the prefix for these tests.
The replay tools instrument disposable fixtures outside the checkout.

## 13:34 CET. Final checks and handoff

The last code and test commit is 3eff1a44066d075230115f369800b81951742c60.
Both the production build and the full suite used the same tree at
9662391aefed7291fe929f50f7274176af496f5a. The last report commit updates
only this file. The branch started clean, no prior work was changed
and no local saves failed. Use Git history or LOCAL_HEAD.txt in the
review kit for the final report hash.

- **Full regression.** 33,693 passed, three conditional skips, no
  failures, 1,749 files, 1,272.14 s. 237/237 files in the multiplayer
  selection, 3,684 passes with no skips. This includes the new Vite
  check. All 36 focused tests passed too. The earlier failed run and
  the diagnostic outside Vitest remain documented above.
- **Production.** 2,483 modules. All 1,217 local production files
  matched the earlier production tree byte for byte after the Vite edit.
  The Pages and IP checks passed. Initial closure and large-chunk warnings
  remain as recorded. This was a build in an isolated output directory.
- **Lint.** Zero added diagnostics. 34 changed tests, scripts and game
  files have zero errors and 40 existing warnings. The 35th JS file is
  the root Vite config with its own 267 existing errors and one warning.
  Compared each of its diagnostics by line, rule, severity and message.
  The project's lint:ci covers src. Its 56 existing errors remain.
- **Repository.** Reviewed the changes against 4153bd41 and checked
  whitespace. No game files remain in progress. The kit is outside
  the repository. It includes a local Git bundle, checksums, simulation
  tools, timings and screenshots. No live credentials or player saves.

```bash
CPUS=0,2,3 WORKERS=3 bash "$qa/full.sh" postvite
npm run build
install -Dm644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:pages-artifact
npm run check:ip-strings
git log -1 --oneline
git diff --check 4153bd41..HEAD
git status --short --branch
```

### Next priorities

1. **P1.** Measure real Steam delivery and retries on two licensed
   machines using docs/TWO_MACHINE_STEAM_VALIDATION.md. The Electron
   binding accepts a no-delay send type but ignores logical channel
   selection. Check the first missing input in the link 2704 replay,
   long recovery holds on 22038, the eight-seat p99, and late gravity
   locks. Require the existing host authority and duplicate protections.
2. **P1.** Compare lobby entry, CPU, GPU time and input-to-display
   latency on the gaming PC. Follow docs/NATIVE_BENCH.md on both
   revisions and retain raw samples. Use the same drivers and settings.
3. **P2.** Investigate idle-snapshot waits during simultaneous cascades
   and the decode tail on slower hardware. Ordinary snapshots dominate
   traffic. Measure those separately before changing the protocol.
4. **P2.** Isolate existing lint and chunking debt. Resolve the store
   privacy contact before distributing a store build.
