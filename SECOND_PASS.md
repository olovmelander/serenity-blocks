# Serenity Blocks second engineering pass

**Fixed window** 2026-12-27 12:01:28 to 22:01:28 +01:00 Europe/Stockholm
(11:01:28 to 21:01:28 UTC). The final hour starts at 21:01:28 local.
This is a new ten-hour pass. Preserve the original deadline and findings in
[OVERNIGHT_AUDIT.md](OVERNIGHT_AUDIT.md). Do not extend either deadline.

Starting point on `codex/serenity-overnight-2026-12-27` is
`9950a30a98336658de3b04cb523653919b2895e5`. The last verified code
change was `1939a1c`. Index, working tree and untracked file list clean.
Keep commits local. On resume read this log, check time, recent commits,
status and both diffs. The latest commit is authoritative. Record any
unfinished changes, tests and next step at least every 20 minutes during work.

## Coverage plan

- Multiplayer input freezes and prediction at round end — prior results
  inspected. Separate active play, death and respawn. Preserve the 20
  partition cases, host migration, match timing and rematches.
- Cross-rate gameplay — reproduce seed 8088 level 40 and asynchronous
  clear timing. Check lock, input, scoring and replay invariants.
- Save safety — reproduce the 12 failing combinations in the 120-case
  acknowledgment matrix, then exercise account, quota and device failures.
- Performance — measure draw work, input, packet costs, rendering and
  frame-time outliers at unchanged quality. Keep hardware gaps explicit.
- Endurance and UX — long impaired sessions, Infinity, mode and theme
  changes, resizing, input, audio, resource retention and teardown.
- Verification — freeze the final candidate for full tests, build, targeted
  suites, benchmark comparisons and Git review. Use disposable profiles.

## Journal, Stockholm time

**12:02** Read repo instructions and verified the starting point. Linux VM,
Node 24.22.3, Vitest 4.1.12, four CPU quota. Next freeze a baseline, reproduce
the clean and Wi-Fi four-seat pauses and start an extended eight-player run.
The existing QA kit is `../Serenity-Blocks-QA-2026-12-27.zip`. Scratch evidence
and commands live under `../scratch/sb-pass2/` outside the repository.

**12:08** Verified `3116d07`. Frozen source in `control` equals starting code.
Reproduced three independent baselines from clean QA kit extractions linked
with `bash link-game.sh /path/to/control`.

- `cd soak && QA_CPU=1 bash run.sh natural.test.js && node end-summary.cjs before && node summarize.mjs`
  passed 14 cases with 42 simulated two-minute matches, 28 rematches,
  186/186 results. 26 local grids and 17 acknowledgments differed at stop.
  20 matches reached 500 ms of consecutive input freeze, seven reached 1 s.
  Timed every 16 ms. Separate passive tracing in `probe0` produced an
  identical summary. Across 418 sampled freezes, 168,512 of 182,960 total
  player-ms were alive with a falling piece. Only one of 417 matched
  transfers exceeded four chunks. The clean four-seat rematch (seed 988906)
  froze P3 for 544 ms after input 358 was already acknowledged. Capture
  waited 531 ms. For the first clean case, 14 of 16 requests showed extra
  garbage rows under the same occupied cells. The 17-offset movement race
  still passes, but offset 176 buffers two moves through a 160 ms freeze each.
- `cd soak && QA_CPU=0 bash extended.sh` passed eight seats, protocol v2,
  three 20-minute games with different frame intervals and simulated poor
  Wi-Fi. 24/24 agreed, no cleanup timers, 574 resync starts, 402,368
  player-ms frozen in total, longest 1,968 ms. No live Steam.
- `bash storage/run.sh` failed as expected on 12/120 double-write cases.
  3,840 mapping cases and 8,000 five-device history steps passed.
- `taskset -c 0 bash physics.sh physics0 baseline` from scratch confirms
  63,475 locks per policy, 0/52 fixed and 52/52 async comparisons differed.
  Level 40 seed 8088 first rejects command 111 at 30 Hz, changes lock 24
  and ends after 51 vs 59 locks at 60 Hz.

Next prove when an inserted attack can be verified without a queue snapshot,
preserving the exact recovery path on ambiguity. No source changes yet.

**12:22** Verified `14988e5`, `34cca5b` and `301f283`. P1 responsive play.
A reliable attack can arrive after the owner deals but before the next
snapshot. The host can already have consumed the queue. In
`ffa-attack-router`, `ffa-p2p-game-state` and `ffa/late-garbage` send
bounded optional masks, retain a one-piece witness and verify the host
grid on a detached board before applying it. No delivery from a notice.
Keep full recovery for missing, stale or ambiguous evidence. Verify
contiguous unacknowledged taps and rotations with the engine on a copy
before accepting an otherwise identical lift. Preserve history and pose.
Updated the compatibility source pin, no wire requirement change.

- `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-session-attack-parity,ffa-garbage-recovery,ffa-peer-board-agreement,online-garbage-event-bridge,match-compatibility}.test.js`
  reproduced the misses before each fix, then 72/72 and 78/78.
  Scoped ESLint no errors, `npm run typecheck` passed. Broad
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-*,ffa*,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes,*peer-liveness*,*round*,*versus*,*multiplayer*,network*,host-migration*,*result-*}.test.js`
  2,211/2,211 and 2,217/2,217 respectively.
- Scratch `bash fixture.sh race3 taps && QA_CPU=2 bash race.sh race3`
  passed 17 shifts, 51/51 moves as before, two during recovery → zero.
  From its soak directory with `export QA_CPU=2`, `bash partition.sh game`,
  `V2=1 bash run.sh epoch.test.js`, `bash red.sh` all passed (20, 84, 17).
- Repeated the 42-match baseline against both commits with
  `python3 instrument.py timed3 && (cd timed3/soak && QA_CPU=0 bash run.sh instrument.test.js && node end-summary.cjs timed3 && node summarize.mjs) && node aggregate.cjs timed3`.
  Freeze time 182,960 → 174,624 → 149,024 player-ms (−18.5% overall),
  falling-piece time 168,512 → 160,992 → 138,240 ms.
  Counts 418 → 377 → 324, p95 976 → 1,040 → 944 ms.
  Longest 1,616 → 1,984 ms overall. Seven → eight matches at ≥1 s.
  All 186 result views agree. Local predicted grids/acks at cutoff differ
  in 41/22 cases vs 26/17 originally. Distinguish from the host frames used
  for display. Identical seeds and schedules, bots adapt to board changes.
  These observations alone cannot establish tail improvements.

Next compare eight additional link seeds in parallel and isolate the
remaining recovery and placement causes. No outstanding checkout edits.

**12:36** Verified `ccf0401`, `7026d38`, `d75fc9e`. Rechecked the
original and `301f283` builds with production render callbacks, independent
simulated sessions. The older five-case display probe initially failed 5/5
on **both** builds. The host can keep moving after it seals the winning tick
during confirmation. Updated the scratch probe to take a deep copy at that
tick and check the pending Survivor result before its confirmed delivery.
`bash eyes.sh eyes0 control probe0 1` and `bash eyes.sh eyes3 taps timed3 0`
passed 5/5 each. For each build all 42 matches deep-matched the earlier
runs (excluding generated ID and display metadata), 186/186 agreed.
996/996 displayed final boards matched occupancy and pose on each.
During play peer frame age p50/95/99 stayed 144/336/560 ms. In simulated
poor Wi-Fi 1,023 of 1,278,141 → 1,403 of 1,281,906 opponent samples
were older than one second. Renderer inputs only, no pixel or Steam test.

- `bash links.sh da control 4`, `bash links.sh db taps 3`, `node pairs.cjs da db`
  compared link seeds 14483, 690101, 101371, 22671, 783961, 57361,
  42139 and 7883. Cases 0/4/7/10/13/6, three two-minute matches each.
  One control case timed out at 220 s sharing an oversubscribed pinned core.
  Kept the failed log and reran `LINKS="42139 7883" bash links.sh da control 4`
  with a dedicated core, unchanged timeout. 720/720 results per build,
  144 matches each. Total freezes 1,248,496 → 1,059,920 player-ms (−15.1%,
  lower all eight seeds), falling-piece time 1,166,608 → 969,248 (−16.9%,
  lower on seven), pending receipts at shutdown 10 → 5, stale placement
  commands 6,205 → 5,659. p95 1,072 → 1,088 ms, maximum 2,112 → 2,688 ms,
  61 matches ≥1 s on both. No claim of reduced tail latency.
- P2 `7026d38` in `ffa/resync-coordinator` and `ffa/resync-input-barrier-adapter`.
  Live retries often outran reliable ACKs. Use the same host's actual
  handshake time and shift one wait interval earlier on slow links.
  No change in retry count or total loss deadline. Three failing cases in
  `ffa-resync-transfer.test.js` plus a fast control now pass.
  `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-*resync*,ffa-*join*,online-session-*recovery*,*resync*,match-compatibility}.test.js`
  226/226, scoped ESLint clean, typecheck passed. Scratch
  `bash wire.sh wire3 taps 2 && bash wire.sh wire5 retry 1 && node wires.cjs wire3 wire5`
  measured recovery chunk JSON bytes before framing for 42 matches.
  Total 27,829,698 → 21,484,318 (−22.8%), repeats 9,411,095 → 2,971,870
  (−68.4%). 346/346 receipts, 186 agreed. Total frozen 149,024 → 152,064 ms,
  active 138,240 → 133,936 ms, maximum 1,984 → 1,744 ms. History traces
  `bash moves.sh moves3 taps 2 && node movestats.cjs moves3` show 254 of
  656 rejected placements already behind at send, 397 caught during transit,
  five ahead at send. No retargeting commands across spawns.
- P1 `d75fc9e` in `ffa/late-garbage` and `ffa-garbage-recovery.test.js`.
  Reproduced a clean-link attack arriving one command before a hard drop.
  Require the exact acknowledged drop, next ordinal, original preview and
  unchanged lines, then the existing full board proof. New positive
  test failed before, and four unsafe history controls still reject.
  Same five-file command as 12:22 pinned to CPU 1, 83/83 plus scoped
  ESLint and typecheck passed. `CASES=0,4,1 bash wire.sh wire6 beforeLock 4`
  reduced case 0 from four sampled freezes / 976 ms to one / 144 ms.

No unsaved code. Next finish the extended seed and broad regression runs,
isolate stalls waiting for unrelated players' cascades and verify any
changes against the original input barrier and migration guarantees.

**12:49** Verified `63b4b79`, `50ae9b3`, `9daa57e`. All code changes saved.
Local sessions below exercise the actual game and mock transport.

- Broad multiplayer coverage on `d75fc9e` passed 2,226 tests in 159 files.
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-*,ffa*,steam-networking*,frag-tracker*,match-compatibility,relay-network-unreachable,p2p-session-gate,protocol-catalog-default-deny,repository-review-fixes,*peer-liveness*,*round*,*versus*,*multiplayer*,network*,host-migration*,*result-*}.test.js`.
  Scratch `CASES=7,10,13,6,9,11,2,3,5,8,12 bash wire.sh wire6rest beforeLock 3`,
  `bash merge.sh all6 wire6 wire6rest && node aggregate.cjs all6` gave 186
  agreements, 151,232 ms frozen, 133,104 active, p95 976, max 1,744 ms.
  Rejected a scratch-only experiment waiting for unrelated players'
  physics to finish before PREPARE. `python3 defer.py waiter` then
  `bash wire.sh deferA waiter 1 && node recovery.cjs all6 deferA` increased
  frozen time 8.2% to 163,632 ms and mean recovery from 793 to 891 ms.
- `bash linkwire.sh dc retry 0 && node pairs.cjs da db dc` on `7026d38`,
  144 matches per version. All 720 results agreed in each run. Total frozen
  1,248,496 → 1,059,920 → 978,288 player-ms (−21.6% vs start), active
  1,166,608 → 969,248 → 905,984. p95 1,072 → 1,088 → 1,056 ms, peak
  2,112 → 2,688 → 1,760, ≥1 s matches 61 → 61 → 48, stale commands
  6,205 → 5,659 → 5,907. Same starting seeds, adaptive moves and network
  draws diverge when a pause changes. Results apply to these scenarios.
- P1 `50ae9b3` in `ffa-attack-router`. Allocating a number before checking
  for rows or targets left a gap in genuine attack notices and triggered
  a false recovery. Reproduced in `ffa-garbage-recovery.test.js`. Added
  cancellation and no-survivor controls in `ffa-attack-scaling.test.js`.
  Updated the source digest in match compatibility, preserved rules,
  version 19 and existing wire format. 143/143 via
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-*attack*,ffa-*garbage*,online-session-*attack*,online-session-*succession*,online-session-*garbage*,online-session-*migration*,online-session-*potato*,ffa-*potato*,ffa-*migrat*,ffa-*interrupt*,match-compatibility}.test.js`,
  typecheck passed, scoped lint had one old warning. QA fixture `race7`
  passed 17 offsets, 20 partitions, 84 migration checks, 17 regressions.
  `bash wire.sh wire7 numbered 3` 42 games agreed, 157,856 player-ms,
  140,816 active, p95 1,088 ms, max 1,504, eight ≥1 s, 908 stale commands,
  20,060,801 recovery bytes. More stalls than all6 despite lower peak.
  `bash cross.sh cross7new1 numbered P1,P3 1` and
  `bash cross.sh cross7old numbered H0,P2 2` mixed two original and two
  current clients, both host directions and protocols. 48 games including
  32 rematches, 192/192 agreed, 414/418 receipts before teardown, no
  illegal packets, decoder errors or surviving timers. Corrected scratch
  fixture extension and summary filename prefix during setup.
- `bash mtu.sh mtu71 routed 1 0 1` and `bash mtu.sh mtu72 routed 2 1 1`,
  `node mtu.cjs mtu71 mtu72` modeled reliable promotion above 1,200 bytes.
  120/120 agreed per version. Four seats clean v1 23.2 vs v2 10.3 kB/s per
  peer nominal snapshot payload, 1,626 vs 27 oversized deltas. Short IDs,
  no Steam overhead. V2 stays opt-in pending two-machine validation.
- P1 `9daa57e` in `steam-networking` cancels a throttled delta overtaken by
  a reliable keyframe or skipped for a recovery download. Three new
  regressions in `steam-networking-raw-snapshot-v2` failed before, both
  protocols and separate spectator control now pass. 499/499 via
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{steam-networking-*,steam-transport*,network-impair*,snapshot*,binary-encoding*,online-session-*delta*,online-session-*recovery*}.test.js`.
  `npm run typecheck` passed. ESLint on these files still reports three
  errors and two warnings, identical to the frozen starting source.

Next check retirement and rejoin with queued packets. Compare the longer-ID
transport runs and remaining eight-seed data, then profile snapshot overhead.

**12:56** Verified `58db4c6`, `e60db2a`, `2cc33fb`. No pending edits.

- `bash linkwire.sh dd routed 3 && BRIEF=1 node pairs.cjs da db dc dd`
  completed the same 144 matches through `50ae9b3`, all 720 agreed.
  938,768 ms frozen (−309,728 or 24.8% from start), 873,408 active,
  p95 1,040 ms, peak 1,760, 50 ≥1 s matches, 5,792 stale commands.
  Nine pending receipts. Different one-seed and multi-seed results
  reinforce the need for repeat runs.
- Long synthetic IDs and modeled reliable promotion. From scratch,
  `bash mtu8.sh mtu80 routed 0 0 1`, `bash mtu8.sh mtu81 fresh 1 0 1`,
  `bash mtu8.sh mtu84 routed 4 1 1`, `bash mtu8.sh mtu82 fresh 2 1 1`,
  `node stale.cjs mtu80 mtu81 mtu84 mtu82 && node mtu.cjs mtu81 mtu82`.
  Count deltas whose binary baseline tick is older than the last keyframe
  already sent to that peer. With `9daa57e`, 833/296,714 → 0/298,309 v1
  and 846/294,307 → 0/297,302 v2. Each 24 games, 120/120 agreed.
  Clean four/eight seats 26.1/32.0 kB/s v1 vs 10.7/13.5 v2 per peer.
  No total byte savings attributed to this fix.
- P1 `e60db2a` in `steam-networking`. Permanent release kept departed
  watchers and timers, which could send after reaccepting the same ID.
  Clear the peer's queue, membership, baseline and recovery state.
  Preserve temporary holds, unrelated peers and lobby replay checks.
  `steam-networking-session-cleanup` and `online-session-departures`
  went from five failures to 29/29. Fixed four existing formatting errors
  in those tests, scoped test lint and typecheck clean. 710/710 via
  `taskset -c 1 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{steam-networking-*,steam-transport*,network-impair*,online-session-*depart*,online-session-*relaunch*,online-session-*migrat*,ffa-*join*,ffa-*resync*,online-session-*spectator*,online-session-*rejoin*,online-session-*rematch*,snapshot*,binary-encoding*,online-session-*delta*,online-session-*recovery*}.test.js`.
  Broad command at 12:49 pinned to CPU 0 passed 2,235 tests. Separately
  `bash fixture.sh race9 retire; export QA_CPU=2; bash race.sh race9; cd race9/soak; bash partition.sh game; V2=1 bash run.sh epoch.test.js; bash red.sh`
  passed 17 offsets, 20 partitions, 84 host changes, 17 regressions.
- P1 `2cc33fb` in `steam-networking` invalidates in-flight poll responses
  across lobby changes even when the screen, poller and lobby ID persist.
  Reproduced delayed replies and handler-triggered leave in
  `steam-networking-poll-lifecycle`. Isolated read IPC from unrelated
  calls in the fixture, confirmed both failed before. Now 548/548 via
  `taskset -c 1 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{steam-networking-*,steam-p2p-*,steam-relay-*,online-session-*depart*,online-session-*relaunch*,online-session-*migrat*,ffa-*join*,*relay-session*,p2p-session-gate,online-session-*spectator*,online-session-*rematch*}.test.js`.
  Test lint and typecheck passed.

Next compare bounded reads to one IPC round trip per packet plus one
empty read. `bash ipc/run.sh priorIPC A0` on Linux Electron 44.9.3,
preload.cjs, simulated relay measured 0.3 ms median for four 315-byte
packets, 4.1 ms for 32 × 4 KiB. No game parsing, GPU or physical link.
Esbuild supplies Vite's DEV/PROD values for the isolated poller. Initial
raw import failed without them. Eight-seed and hour-long simulated
match runs on `e60db2a` in progress.
