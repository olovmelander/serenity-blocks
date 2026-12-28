# Multiplayer responsiveness · 28 December 2026

New session from 09:24 CET (Europe/Stockholm). The earlier overnight
windows are complete. No new deadline specified. Keep this session's
fixes local. See [the previous report](LOBBY_NIGHT_REPORT.md) for prior
evidence and limits.

- Clean start on `codex/serenity-overnight-2026-12-27` at
  `bc0189503bf13ad12042a4823ab095e441b7caa9`. No staged, unstaged or
  untracked work. Read AGENTS.md, architecture index and ADRs. Prior
  tested source `e41901b`, test checkpoint `7a73b2a`.
- At 09:25 verified the requested 102-commit fast-forward of this branch
  alone from 2980240 to bc01895 with git ls-remote. Local and remote main
  remain 07adf67062f663e7f3c50d79a8511f5ea3a1430a.
- Recheck branch, recent commits, both diffs and untracked files on
  resume. Scratch tools and profiles in /workspace/scratch/sb-response-28.
  Chromium software GPU, mock transport and simulated networks here.
  Live Steam, native GPU and controller checks need target hardware.

## Session result

GitHub has the requested 102 commits through bc01895 on the task branch.
Main stayed at 07adf67. The subsequent work is local. The Git log and the
recovery kit's FINAL-GIT.txt identify the exact tip.

| Player impact | Verification |
| --- | --- |
| The host can send board changes while waiting for a frame. Locks and rotations at matching coordinates now count as changes. | In the repeated board-only browser comparison the clean-link p95 fell from 746 to 178 ms. The impaired p95 fell from 1,352 to 757 ms. Sending during stalls costs additional packets. |
| Host changes and delayed updates no longer strand controls in the reproduced cases. Departed players cannot win from stale clear callbacks. | All 20 partitions, 84 migrations, 240 clock and handoff scenarios and 16 long input streams passed. All 410 result views agreed in each 86-game run. |
| A direct invitation respects the saved theme, waits for setup and consent and avoids duplicate starts. | Covered with mocked Steam and renderer lifecycle tests. Real Steam remains unverified. |
| Less CPU time spent copying opponent state. | 19.76 to 7.06 ms over a 19.2-second seven-opponent interpolation trace sampled at 144 Hz. GPU performance remains unmeasured. |

**Release status.** Production build passed. Full suite passed 33,413 tests
with three conditional skips. The main risks are long graphics stalls on
the software renderer and waits over a second during some Wi-Fi repairs.
No graphics settings, art, gameplay speeds or validation rules were relaxed.
The final section lists the remaining hardware and network work.

## Initial coverage and next action

1. Reproduce late opponent locks with two players and a spectator.
   Separate command receipt, simulation, snapshot, application and draw.
2. Check broadcast cadence and idle traffic. Exercise host loss,
   repeated rounds, stalled rendering, input bursts and teardown.
3. Verify with current multiplayer tests, network simulations and a
   production build. Preserve rules, visual quality and wire compatibility.

## 09:36 CET · First reproductions

Initial log 4ccb4de. No pending working tree edits. The partial checkout
tried to fetch data for git archive. Stopped that export and copied the
verified source and config from bc01895 to the scratch baseline instead.
The first browser setup hit a Vite dependency reload (HTTP 504). Stopped
the invalid run and reused the warmed dependency cache for both arms.

- **P1, c6ed568.** The host skipped an in-place rotation, a piece change
  at matching coordinates, a repeat pose after a lock and a waiting-seat
  transition. All four failed with only one send. snapshot-codec.js now
  retains scalars from the actual outgoing snapshot, reusing a record
  per seat. No wire fields changed. 87 tests passed in eight files.
- **P1, 979dcc3.** A peer hard drop reached the host at 45.407 s in
  preA. Its changed grid appeared at 46.034 s while the host remained
  on simulation tick 58 and frame 341. A one-second gap in fake frames
  advanced zero game time on the original. The online loop now uses
  its existing timeout driver when frames stop for 50 ms, without
  producing extra draws. The simulation tracks elapsed time separately
  from liveness checks. Blocked threads keep the 300 ms cap. The
  ordinary 4, 7, 16 and 33 ms paths, fixed clock and offline clock are
  covered. An initial handoff counted 232 ms in 130 ms. Corrected and
  retested. 173 tests passed in eight files including migration.
- **acb474d.** Four real game instances with fake time and serialized
  loopback. The original host remained at sequence 50 despite applying
  the lock. With the fix, the new board reached the other peer and
  spectator within the 112 ms check without a host render. 129 cases
  passed across placement, attack parity, final boards and recovery.
- Node 24.22.3. Reproduce in the checkout with the following commands.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{ffa-snapshot-cadence,snapshot-codec-cascade-signal,ffa-download-join,online-session-spectator-migration,ffa-respawn,ffa-round-restart-reset,online-session-match-lifecycle,ffa-p2p-game-state-input-hooks}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-loop-stall,unified-loop-*,ffa-p2p-game-state-input-hooks,online-session-departures,online-session-match-clock,online-session-host-loss,online-session-round-delivery}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-session-{placement,attack-parity,round-recovery,final-boards}.test.js
```

Next compare the repeat runs with and without Wi-Fi impairment and
check eight-player CPU costs. The first 8+8 clean rounds matched all
72 remote canvas observations. The worst peer input to host snapshot
went from 668.8 to 66.1 ms. These are small, software-rendered samples.

## 09:48 CET · Clock and input ownership

Previous log c302d92. Last verified fix 090d026. Local only, branch clean
after each commit. Repeat commands below. Counts overlap across checks.

- **P1, 56fb7f8.** An animation timestamp before promotion counted
  64 ms instead of 16 ms. The online loop now initializes the last
  simulation step at the clock transition. 79 tests passed.
- **P1, 339beb0.** At seed 1630 a double left the actor stuck on
  placement 5 for over two seconds with no next piece. Online physics
  waits now race a timer just past the animation deadline against the
  browser frame and cancel the loser. Host and peer, legacy and V2,
  all four red cases reached placement 6 with one attack even on thaw.
  146 related tests passed. Eight additional mock-network combinations
  with incoming garbage passed. Three inherited physics lint errors remain.
- **P0, 090d026.** Isolate H0 until P1 takes over. A P2 move acknowledged
  only by P1 left P2 unable to move for at least 21.2 seconds when H0
  returned. The inverse happened when P1 missed H0's last snapshot before
  a permanent crash. Both waited for commands the peer had discarded.
  The input batcher retains a round-local ring capped at 4096 commands,
  restores it on authority change and drops it on producer reset. An
  optional appliedSequence hint on PREPARE avoids uploading a known
  prefix. READY and authoritative validation are unchanged. A returning
  fixed-clock host resumes the original command stream. Variable-clock
  predictions during that split yield to the fixed host's exact state.
  Four failing loopback cases now accept further input and agree with
  their host by the 1.6 s check. 380 passed in 20 files, touched-file
  ESLint zero errors and 12 existing line-length warnings on the game class.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-loop-stall,unified-loop-*,online-session-{succession,host-loss,spectator-migration}}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{physics-callback-schedule,cascade-resolver-differential,ffa-cascade-hold,online-session-attack-parity,online-session-placement,online-session-final-boards,match-compatibility}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{ffa-input-batching,ffa-round-fence-and-reconcile,ffa-p2p-game-state-input-hooks,ffa-migration-epoch,ffa-resync-*,ffa-round-restart-reset,steam-networking-host-migration-transport,online-session-{input-handoff,host-loss,round-recovery,succession,round-delivery,spectator-migration}}.test.js
```

Next retire outstanding line clears after a confirmed departure, host
demotion or repaired round start. Repeat the browser runs with warmed
dependencies. Vite reloaded preB, wireB and preC during startup, so those
runs cannot establish latency or match correctness.

## 10:00 CET · Recovery, entry and CPU

Last journal 77b2dec. Last verified code 05a0ed7. Started the full
uncached four-worker suite at 10:00:11. No uncommitted code. Pending
full run, network matrix, production build and final gates.

| Severity and commit | Evidence, cause and correction | Regression |
| --- | --- | --- |
| P0, 1686c57 | A P1 departure at 800 points could still win at 3,550 after the second clear animation. A P2 that missed the result and next start reported placement 5 of round 1 under round 2. A demoted temporary host could still clear the new board. presence.js, ffa-p2p-game-state.js and lobby-events.js retire the lock before relinquishing ownership. | 8 red to green with legacy and V2, then 331 passed in 14 files. Confirmed no new-round attack. |
| P1, d94b759 | Two overlapping resumes built Forest twice. Reopen during import built it zero times. A canceled or stale fallback could replace a new pick. theme-manager.js shares equivalent starts and guards completion against suspension and selection changes. The first patch failed two older re-selection checks. Corrected both without changing those tests. | 7 new tests, 141 passed in 8 files. |
| P1, 32cc392 | A simulated Steam invite before setup could vanish, run ahead of consent or re-open the browser after joining. GameModeManager.js exposes outstanding activation. steam-invite-manager.js waits and rechecks ownership, cancellation and match status. | 5 failing cases now pass, 127 passed in 11 files. Mocked platform calls only. |
| P1, 90ee396 | Direct invites could start Forest before saved Specific, Level or Random selection. main.js supplies the existing safe-mode-aware initial picker to GameModeManager.js. Stopping while it loads cancels resume and join. | 4 failures fixed, 131 passed in 11 files. Unchanged 24 existing lint errors in main.js. |
| P2, 0ca786e | The timeout fix added a browser global read. One intermediate change exceeded the frame driver gate. Use the same captured frame source for scheduling and cancellation. Simplified three original nested ternary violations. | physics.js clean, 184 passed. Lowered two architecture limits after passing, no raised limits. |
| P2, 05a0ed7 | snapshot-interpolation.js copied every display field even during holds, clears and discrete transitions. Borrow the read-only sample in those cases. Keep motion in scratch storage. | Frozen source test, 148 passed in 10 files. Both files lint clean. |

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-session-{placement,input-handoff,final-boards,attack-parity,round-delivery,succession,departures,round-recovery,host-loss,match-lifecycle},ffa-{respawn,round-restart-reset},frag-tracker*,match-compatibility}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{theme-entry-failure,theme-manager-*,base-theme-resume-reveal,theme-resume-rebuild-contract,theme-prewarm-*,theme-transition-manager,online-*theme*,*lobby*theme*}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{steam-invite-manager-lifecycle,main-mode-selection,game-mode-manager-*,online-lobby-*,online-mode-*,online-play-notice,online-session-match-lifecycle}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{physics-*,cascade-resolver-differential,ffa-cascade-hold,online-session-attack-parity,online-session-placement,online-session-final-boards,match-compatibility,replay-*}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{snapshot-interpolation*,online-*opponent*,*watch*,ffa-snapshot-cadence,online-session-spectator-migration,online-session-placement}.test.js
```

**Mixed version.** X1 used the GitHub checkpoint and candidate in
both seat assignments, two resolver configurations. All 17 attack
cases, 20 partitions, 84 migrations and 17 archived cases passed.
All 192 result views in 48 games including 32 rematches agreed.

**CPU replay.** One P1 view, seven opponents, 541 accepted snapshots,
19.2 s, mild link (15–60 ms, 1% loss), seeds 517564 and 35122. Six warmups
then 16 alternating runs per arm on CPU 1. Node 24, 90 ms interpolation
delay. No drawing or network transport in timed sections. The two
repetitions compared 81,179 render samples each at 60/144/400 Hz.
All grids, previews, blind masks and visible piece fields matched.

| Sampling | Total median CPU wall time for the trace, baseline → candidate | Reduction | Copies |
| --- | --- | --- | --- |
| 60 Hz | 9.51 → 4.16 ms | 56% | 7,973 → 2,134 |
| 144 Hz | 19.76 → 7.06 ms | 64% | 19,110 → 5,113 |
| 400 Hz | 46.58 → 16.85 ms | 64% | 53,095 → 14,238 |

First repetition medians in ms were 9.35 → 4.06, 20.39 → 7.89 and
47.61 → 17.89. At 60 Hz outliers overlapped, including one 50.82 ms
candidate run under concurrent load. No desktop FPS inference.

## 10:13 CET · Fixed-clock disconnects and remote board timings

Journal ff0678a. Last code de3af78. The first full run started before
this fix. Rerun the affected suites on de3af78 even if that pass is
green. Further checks in progress. No uncommitted gameplay work.

**P0, de3af78.** Synthetic fixed inputs hid a real clock mismatch.
Using the production adapter in each client, 24 of 96 handoffs lost the
seat. With local simulation updates withheld, 22 of 72 timed cases lost
controls. Two mechanisms produced valid host rejections. An ordinal from
the local board advanced differently from the network projection,
and a hard reset behind the last sent tick could send 110 after 112.
The fixed input adapter now numbers commands on the projected clock.
The tick runner uses the last produced fixed tick as a floor when the
projection restarts. The host enforces the same sequencing checks.
The first change alone left 6 failures, all with the host behind.

- Four new red tests now pass. 315 passed in 18 files, touched-file
  ESLint clean. Full reproduction below and in the handoff kit.
- 96 handoffs with both clocks, both cascade paths, watcher, 4 input
  patterns and 3 delays. Another 72 render stalls and 72 simulation
  gaps. All 240 accepted input, converged and released their timers.
- Two scratch harness errors were excluded. Direct substitution of
  Math.random exposed the seeded generator's metadata to the game.
  A fabricated ordinal also failed the host's valid continuity checks.
  The final probes wrap the seed and use the real fixed input callback.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-session-{input-handoff,host-loss,succession,round-recovery,round-delivery,spectator-migration},ffa-fixed-*,ffa-input-batching,ffa-p2p-game-state-input-hooks,ffa-clock-warp-recovery,ffa-resync-apply,ffa-resync-input-barrier*,ffa-round-restart-reset,ffa-migration-epoch,ffa-adaptive-input-jitter}.test.js
QA_CPU=4 bash "$d/check-recovery.sh"
```

**Browser comparison.** GitHub baseline bc01895 and the broadcast / clock
changes through 979dcc3. Chromium 156 software Vulkan, Vite development,
three browser contexts, CPU IDs 0–3, 800×480 each, DPR 1. Two eight-round
trials per arm and link, seeds 517564–517571, netSeed 35122. The
instrumented board fixture holds background themes suspended across
both arms. It matches occupancy masks from the actual host snapshot to
each grid and each visible canvas draw call. It does not measure monitor
presentation. First round includes two placements per seat, later
rounds one. All 288 target displays matched across 64 rounds.

| Milliseconds | Median before → after | p95 before → after | Samples over 500 ms |
| --- | --- | --- | --- |
| Peer drop to host snapshot, clean | 357.7 → 23.8 (−93%) | 726.0 → 66.1 | 9 → 0 of 18 |
| Peer drop to host snapshot, bad Wi-Fi | 545.4 → 216.5 (−60%) | 1,103.7 → 520.5 | 9 → 1 of 18 |
| Drop to remote draw, clean | 153.4 → 98.9 (−36%) | 745.5 → 177.5 | 19 → 0 of 72 |
| Drop to remote draw, bad Wi-Fi | 536.8 → 400.0 (−25%) | 1,351.6 → 756.8 | 41 → 23 of 72 |

Clean trial medians for peer input to build ranged from 128.8 to
586.6 ms before and 18.4 to 27.9 ms after. For 18 samples nearest-rank
p95 is the maximum. With Wi-Fi impairment the command itself reached the
host at median 187.1 → 195.3 ms, within the noise, and the worst draw
still took 1,322.3 ms. No claim of lower network transit latency.
The pass with active High graphics is separate.

**Network M1.** At 1686c57, 86 games including 50 rematches, 238,688
applied inputs, 57,218 drops, 18,461 duplicates and 53,815 reorders.
All 410 views agreed, including 28 watcher views. 611 of 613 transfers
finished and two were aborted with sync_stopped in Wi-Fi cases 4 and 10.
No exhaustion, send failure, decoder error or outstanding timer after
drain. All 996 displayed deciding boards matched. 530 underlying actor
grids had advanced before confirmation, as in the previous session.
In the 42-game sweep 273 holds measured p50/p95/max 432/928/1,680 ms.
Four games had a hold of at least one second.

## 10:24 CET · Snapshot rate, adverse links and renderer limits

Previous log 5e97d78. Code de3af78. The first uncached Vitest process
started on 05a0ed7. It read the four new regression cases for the
input clock during development. All four failed, 33,409 passed and three
skipped. Affected cases passed separately after repair. Started a clean
rerun at 10:17:43 on 5e97d78. Check git diff from that SHA for source
drift. Pending the rest of the matrix, mixed-version and build checks.

- **Rate.** New controlled test from the recovery kit. Independent game
  loops, seed 517564, two and eight seats, 12.8 s with no inputs. With
  frames every 16 ms, each build sent exactly 384 snapshots. Holding all
  animation callbacks for 800 of every 1,280 ms on the variable clock
  raised snapshots from 160 to 371. Maximum gap fell from 816 to 86 ms
  (−89%). Each new packet advanced the active piece or its gravity
  clock. Gravity covered 10 → 17 rows, matching the healthy 17 rows.
  Fixed mode stayed at 384 sends and 17 rows with or without holds.
  This measures the production loop and serialized simulation, without
  browser rendering. First probe used simFrame for variable mode. It is
  fixed-only, so the final probe compares dropCounter and y directly.
- **Tradeoff.** Under severe software-renderer stalls, eight-round
  browser trials began sending closer to the ordinary 30 Hz cadence.
  In the two impaired trials per arm the total snapshots sent rose
  from 491 to 1,744. The aggregate impaired packet plan for all types
  and seats rose from 1,567 to 2,754 (+76%). All 401 validation drops
  on the changed build were repeated/older sequences or previous-round
  pings, including 381 old snapshots. The baseline had 65 drops with
  one unclassified. No send or decode failures. Live Steam byte
  totals remain unmeasured.
- **High.** Trial room, two Chromium processes, Forest High, full scale,
  1280×720 DPR 1, Vite, 30 s bots, seed 517564, badwifi 35122. Lobby
  list visible after 21.00 and 24.61 s. The online Phaser WebGL context
  blocked for up to 4.56 s. Both peers stayed connected and handled
  16/16 movements in their key events. One 475 ms resync. Eight sampled
  frame intervals per seat, worst gap 12.72 s. GPU queue completion up
  to 12.97 s. Of 208 validation drops the live capture classified 197
  old snapshots and one old pong. Ten were outside classification. No
  decode failures or page exceptions. Chromium reported shared image
  errors at teardown. These results still leave a severe software
  rendering problem. Hardware FPS and GPU time remain unknown.
- **M2.** All 17 attacks, 20 partitions, 84 migrations and 17 archived
  regressions passed. The second 42-game sweep reproduced M1's hold
  distribution exactly. Checked both sync_stopped records. For seeds
  517564 and 962465 they coincide with the host's round end, 0 and
  13 ms before observation. Both barriers canceled and both seats were
  unfrozen with matching results in the round and its rematch. All
  186 end views agreed, with no frozen inputs at results.
- The extracted recovery kit independently passed the 240 controls
  scenarios, regenerated all 288 board draw samples and verified
  81,179 interpolation results. In the following commands d is the
  configured tools directory in that kit.

```bash
QA_CPU=4 bash "$d/compare-cadence.sh"
bash "$d/coverage-matrix.sh" candidate Sim 4
node "$d/cancellations.cjs" Sim
bash "$d/cross-verify.sh" candidate Mixed 4
CPUS=0,1,2,3 PROBE=timeline CASES=pair1 bash "$d/lobbycompare.sh" Live candidate
python3 "$d/summary-browser.py" Live
```

Typecheck, boundaries (2,674 modules), architecture, theme lifecycle
and lint:ci passed. b0cf2e3 lowered the repository ceiling from 266
to the observed 261 inherited source errors. Two checks reported the
same count, 2,783 warnings and no fatal errors. Rules unchanged.

```bash
npm run typecheck
npm run check:boundaries
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run lint:ci
node scripts/lint-ratchet-check.mjs --update
```

## 10:36 CET · Full regressions and mixed versions

Previous journal a3c9d26. Last gameplay de3af78, checks b0cf2e3.
No changes to src, tests, scripts, electron or public between the
start and finish of the rerun. No edits to test expectations or skips.

- **Clean rerun.** 1,730 files, 33,413 passed, 0 failed, three conditional
  skips, 1,051.92 s. Includes all 3,153 tests across the 199-file
  multiplayer selection. Also confirmed all 192 tests across the nine
  modified suites. The groups overlap. Three.js r187 has the hooks, so two
  r186 absence tests skip. Crystal Cave runs its lit composite test on
  High only and skips it on Minimal. All four original handoff failures
  passed. The full log includes caught mock storage errors in Node.
- **Runner note.** Vitest wrote status 0. The asynchronous outer shell
  reported 1 on explicit exit, independently reproduced with a wrapper
  running only a successful command and exit 0. Read back the saved
  result, repeated the multiplayer checks against verbose output and
  checked both source diffs independently. All postconditions passed.
- **Long input streams.** Seed 517564 for cadence. Separate host change
  trial at seed 1630. One peer issued 4,100 commands per room in the
  four-case check, then 4,608 per room in the 16-case test. Each trial
  exceeded the 4,096 history capacity before disconnect. Temporary
  split and permanent host loss, legacy and fixed clocks, both cascade
  paths, moves and drops. All 16 long cases rejoined or migrated,
  acknowledged further movement, matched grids, kept controls available
  and drained all timers. The quick check was repeated successfully
  in the foreground after the same wrapper status discrepancy.
- **Mixed X2.** GitHub bc01895 and the final source, swapping H0/P2
  and P1/P3 between builds. 48 simulated games including 32 rematches,
  192/192 matching results, 62,058 applied inputs, 316/316 completed
  transfers. No send/decode failures, exhausted retries or retained
  timers after drain. Separate attack/partition/migration/archive
  checks repeated with 17/20/84/17 passes respectively.

```bash
CPUS=0,1,2,3 WORKERS=4 bash "$d/full.sh" Final
python3 "$d/verify-results.py" "$d/Final"
taskset -c 4 node --import="$d/review-admission/load-env.mjs" "$d/review-admission/wrapped.mjs"
```

Production Vite 7.3.8 transformed 2,475 modules and built in 1m 23s.
The entry and main static closures were 12 and 1,396 KB. Boot closure,
Pages artifact and IP checks passed. Vite still warns about mixed
static/dynamic imports and chunks over 1,700 kB. No deployment.

```bash
npm run build
npm run check:pages-artifact
npm run check:ip-strings
```

Pending final 86-game and 996-board summaries plus the final clean,
impaired and active-theme browser runs. Next archive only the local
increment from bc01895 and recheck the task branch and main.

## Final validation and handoff

Previous checkpoint 8166506. The 16 changed production files in the
comparison checkout matched GitHub bc01895 byte for byte. The candidate runs
below used gameplay through de3af78 and the four-CPU-equivalent cloud
container with 16 GiB RAM. Browser figures use fresh disposable profiles.
No live Steam connections.

**M2 completed.** The 36-scenario network summary and all 996 deciding
board checks matched M1 exactly. 86 games including 50 rematches, 410
of 410 views agreed, 238,688 commands applied. Eleven timers at cleanup
and zero after the drain. The repeated cases share seeds and must not
be counted as independent samples. During active play the matrix had
2,589 aligned seat samples. Ten owners were one piece ahead, two dead
boards differed and two death counters reflected the current host
instead of an 81 or 157 ms older snapshot. Six raw-protocol runs added
1,256 aligned samples with two owners ahead, one dead board difference
and the same two death counters. No remaining physical mismatches by
the fixture's comparison. There were 242 and 77 local divergence
warnings respectively. Resync remains frequent.

**Final browser check.** Eight rounds per link, two players and one
spectator. All 72 expected remote draws matched. Clean median/p95/max
101.9/170.0/187.9 ms. Wi-Fi 317.2/710.3/765.7 ms with 8 of 36 over
500 ms. No send, decode or page errors. The Wi-Fi run dropped 157,
duplicated 26 and reordered 132 planned packets. All 211 validation
drops were old sequences or stale-round pings and pongs. Browser peak
PSS was 1,601 and 1,579 MiB. After forced collections, the three heaps
grew a combined 3.02 MiB on each link from round 2 to round 8. Listener
counts changed by at most one per seat. This short run cannot exclude
slower growth.

```bash
node "$d/frame-check.cjs" Sim
bash "$d/preheat.sh" candidate station
bash "$d/run-response.sh" candidate finalClean 8 'netSeed=35122'
bash "$d/run-response.sh" candidate finalWifi 8 'netImpair=badwifi&netSeed=35122'
python3 "$d/response-summary.py" finalClean finalWifi
```

**High comparison.** After the other suites finished, ran bc01895 and
the local source sequentially. Warm Vite dependencies, independent
Chromium processes, Forest High as in trial room, seed 517564 with
badwifi 35122. One pair, high variability. Both handled 32 of 32 presses.
Median list time across the two seats was 21.54 → 14.40 s (−33%).
One peer resync took 782 → 496 ms. The longest frame gap was 9.18 →
9.08 s and the longest graphics queue wait rose 9.20 → 10.69 s.
Only 14–17 frame intervals per seat. With 22.81 s median list entry
in the earlier local run, the paired listing difference is inconclusive.

The bots played for 30 seconds. The host log held 66 → 342 applied
commands and local board changes across the two seats rose 11 → 72.
Remote views showed nine → ten of those distinct changes. The candidate
skipped 62 intermediate states under this software GPU load. The host
sent 55 → 1,041 snapshots. The changed clients rejected 263 messages,
254 observed as old sequences and nine unclassified. No send or decode
failures. More active gameplay means different traffic. Treat this as a
stress case. Workloads differ and the 400 FPS target remains untested.

```bash
bash "$d/preheat.sh" control high
bash "$d/preheat.sh" candidate high
CPUS=0,1,2,3 PROBE=timeline CASES=pair1 bash "$d/lobbycompare.sh" pair control candidate
python3 "$d/summary-browser.py" pair
```

### Priority follow-up

1. **P1.** Measure frame pacing, graphics queue waits and context
   creation on native GPU hardware. Compare Forest and Neon District on
   WebGPU and WebGL with full effects. Use the same seed and record
   input-to-draw latency alongside actual frame intervals. Run two
   Steam accounts through invites, recovery, results and rematches.
2. **P1.** Reduce unnecessary corrections on the bad Wi-Fi profile.
   Investigate why local prediction diverged before changing the input
   barrier. Preserve final boards, host validation and the snapshot
   cadence for movement and clears. Check host outbound bytes per seat.
3. **P2.** Extend the rematch heap run to an hour with native drivers,
   check controller reconnects and address inherited lint and bundle
   warnings independently.

**Recovery.** All session changes including this journal are local
commits on codex/serenity-overnight-2026-12-27. No failed Git checkpoint,
pending WIP or outstanding code changes. Use git log -1 for the latest
report commit, de3af78 for gameplay and b0cf2e3 for the stricter gate.
Check status and both diffs first. For another clone, verify the supplied
incremental bundle against bc01895 and fetch it into an unused local
review branch. The bundled README includes commands and checksums.
