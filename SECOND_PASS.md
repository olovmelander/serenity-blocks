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

**13:10** Verified `e23d994`, `2bd0637`, `f2d0bc9`, `649050b` and
`98bba6c`. Index and worktree clean. All comparisons below are local.

- P2 `2bd0637` in Electron `steam-integration`, `p2p-packet-codec` and
  `steam-networking`. One round trip per packet plus an empty read was
  expensive and a permanently busy transport kept a drain alive. Batch up
  to eight messages with a stop at 32 KiB and at most 16 calls per tick.
  Keep the existing single read API, both codecs, order, pump, admission
  and lobby/session guards. Stopped the initial unbounded mock manually
  (exit 143), bounded the fixture and reproduced eight failures. New
  `steam-networking-poll-lifecycle` and `steam-p2p-packet-codec` tests.
  12:56 suite on CPU 3 passed 555. Typecheck and boundaries passed.
  Scoped ESLint still fails on legacy Electron and Steam source, one
  fewer error in each. Tests and packet helper clean.
- `CPUS=1,4 bash ipc/abba.sh comp2 poll ipc2`, repeat with comp3/4/5,
  `node ipc/pool.cjs comp2 comp3 comp4 comp5`. Eight processes per build,
  70 warm and 320 measured drains per case per process, Xvfb, hidden
  isolated Linux Electron, same 13 payloads. Pooled median/p95/p99 in ms
  for 4 × 315 B JSON 0.3/0.6/1.5 → 0.1/0.2/0.5. Mean 0.383 → 0.092
  (−75.9%). 32 × 4 KiB raw 2.9/5.1/16.2 → 0.9/2.6/7.9, mean
  3.414 → 1.372 (−59.8%), ≥2.5 ms 1,755 → 143 of 2,560.
  Empty median 0.1 both. 8 × 16 KiB raw p95 increased in comp2 but
  fell 2.8 → 2.5 pooled with overlapping times. 0.1 ms clock resolution.
  Transport work only. DBus unavailable. Separately
  `RUNNER=loop bash ipc/run.sh poll check-poll` and repeat on `ipc2`.
  Each 3,072 actual snapshots per protocol in 360 bursts, boards, scores
  and acknowledgments exact. Reads 3,432 → 624 (−81.8%). Main handler and
  isolated bridge with synthetic relay, no native Steam connection.
- P2 `f2d0bc9`. Architecture fitness found an extra direct board write
  introduced by this pass on the temporary garbage trial. Switched to
  `restoreBoardState`. `node scripts/architecture-fitness-check.mjs` now
  passes, 18 → 17, no limit changed. 12:22 suite 85/85 and scoped lint
  passed. `race11` on `trial` repeated all 17+20+84+17 checks successfully.
- P2 `649050b` uses shared `byte-base64` for Steam snapshots and compressed
  records. Native typed arrays when available, chunk fallback otherwise.
  New native-path test failed before. 756/756 via
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{steam-networking-*,steam-base64-*,steam-p2p-*,steam-*cloud*,*cloud-record*,steam-record-*,online-session-*migration*,online-session-*recovery*,match-compatibility,binary-encoding*}.test.js`.
  After fixing a test lint error 15/15 focused, helper and test lint,
  typecheck passed. `CPU_PROFILE=large.js bash ipc/abba.sh enc3 trial bytes`
  and `node ipc/pool.cjs enc3`, following two shorter sweeps. Four warm,
  24 measured batches of ~8 MB, two processes/build. At 1 KiB median
  µs per conversion 4.63 → 0.17 encode, 3.65 → 1.01 decode. Large decode
  times noisy, 4 KiB median 9.93 → 3.94. Equal checksums, 10,000 seeded
  decoder comparisons including invalid data matched, both protocol
  loopbacks still exact. Microbenchmark only.
- Endurance on `e60db2a`: `bash linkwire.sh de retire 0` and
  `BRIEF=1 node pairs.cjs da dd de` 144 games agreed, total frozen 942,896
  player-ms (−24.5% vs starting tree), active 879,040, p95 1,056, peak
  1,760, 54 ≥1 s matches and 5,785 stale commands. Eight receipts pending.
  `bash fixture.sh long9 retire; cd long9/soak; QA_CPU=2 bash extended.sh`
  one simulated hour, all 24 agreed, no remaining timers, resync starts
  574 → 522, frozen 402,368 → 364,640 (−9.4%), peak 1,968 → 1,952 ms,
  longest live gap 2,096 → 1,888 ms. Inputs 162,928 → 166,257, stale
  rejections increased 2,846 → 2,926. Two aborted transfers plus one on
  shutdown. Still significant stalls in this high-loss test.
- P1 `98bba6c`. Rail and Tab re-ranked official results by live metrics
  in timed ties, equal stats, last connection and survivor cases.
  Reproduced all four in `online-session-final-boards` and a shuffled
  placement case in `online-scoreboard`. Both surfaces use
  `scoreboard-metrics` for complete valid placement lists and keep live
  sorting otherwise. 187/187 via
  `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-session-final-boards,online-scoreboard,core-menu-lifecycle,online-session-*result*,online-session-*rematch*,online-session-*round*,online-match*,*frag-tracker*,*versus-hud*,*match-result*,online-session-*departures*,online-session-*survivor*}.test.js`,
  all five files lint clean, four independent fixture cases passed.

Next correct two confirmed match record errors (draw counted as win and
local line cap overwritten), check final garbage meters, then resume
encoder profiling. `bash codec/capture.sh capture12 bytes 3` recorded six
one-minute games, 30 agreed. Initial `RUNS=A1 MODES='enc dec' bash codec/cpu.sh cpustart bytes`
holds a full minute of states in RAM. GC pauses there exaggerate normal
play. Use smaller windows and identical-byte comparisons before decisions.

**13:21** Verified journal `0ff1c24` and four more local fixes. No failed
checkpoints or pending index entries. Same Linux VM and isolated fixtures.

- P1 `ddf9739` and `2390d3c` in `online-steam-stats`, `ffa-round-policy`
  and tests. The first seat in a draw received a win. Host lines also
  replaced the personal cap before recording. Require the local winner
  when supplied, keep legacy placement fallback, retain pre-result local
  lines by generation including zero and a delayed round-to-match upgrade.
  Old records untouched. Three red win cases and three red line cases.
  186/186 then 198/198 via
  `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-steam-stats,online-departure-win,online-peer-input-limits,online-session-*result*,online-session-*surviv*,online-session-*departures*,online-session-*round*,online-session-*final*,*frag-tracker*,*record-book*,*match-result*,*ffa-round*,online-session-*migration*,match-compatibility}.test.js`
  (first run omits migration and compatibility). In `rank-check/soak`
  and `lines-repro/soak`, `QA_CPU=1 bash run.sh --no-cache records.test.js`
  went 0/2 → 2/2. Draw gives no win, local 20 recorded versus official 22.
- P1 `9a6e85d` in `OnlineMultiplayerMode`, `online-match-endings`.
  Seed 1630, knock-out between time limit and majority confirmation.
  Opponent stayed marked dead. Missing or corrupt final boards could
  leave the owner's Out card and Survivor spectating. Reconcile only
  explicit live, spawned seats before painting. Both regression tests red
  first, then 309/309. In `ui-before/soak` and `ui-after/soak` using
  `final-board-review/soak` scripts, `QA_CPU=1 bash run.sh --no-cache overlay.test.js owner.test.js late.test.js end.test.js records.test.js`
  went 11/15 → 15/15. Post-confirmation delayed packet already ignored.
  Direct ESLint on changed files still reports 7+6 existing errors,
  5+1 warnings, unchanged. Typecheck, boundaries, fitness passed.
- P2 `595b947` in `ffa/result-boards`, `online-session-final-boards`.
  Held meters read live queues after the decision. Freeze visible rows
  and colors in existing packet fields, omit attack history. Two red
  cases then 343/343 including the prior 309 via
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-session-final-boards,online-scoreboard,core-menu-lifecycle,online-session-*result*,online-session-*rematch*,online-session-*round*,online-match*,*frag-tracker*,*binary-encod*,online-*-confirmation*,online-*-partition*,*opponent*,online-game-type*,online-*render-frame*,online*-death*,online-*-knockout*,online-*-effect*,online-*-garbage*,online-kill-feed*,online-*-life*,online-session-*migration*,*versus-hud*,*match-result*,online-session-*departures*,online-session-*survivor*}.test.js`.
  Scoped lint and typecheck clean. Eight full colored and blind boards
  with 160 queued rows fit the 32 KiB limit. In `ui-after/soak`,
  `ui-meter/soak`, `ui-meter2/soak` run `V2=$v CASES=4,10,7,13,6,0 LINK=14483 OUT=meter$v QA_CPU=1 bash run.sh --no-cache meter.test.js > ../meter$v.log 2>&1`
  with v=0,0,1. `python3 final-board-review/sum.py ui-{after,meter}/meter0.log ui-meter2/meter1.log`,
  `node compare-meter.cjs`. 18 matches per run, 90 client views, 540
  displayed wells. Wrong amounts 46 (10 local) → 0 on both protocols,
  2 cross-client discrepancies → 0. No winner, score, board, next piece
  or liveness errors. Base64 boards 13,376 → 13,712 bytes (+2.5% total,
  peak +224, only three results larger). Simulated wire and DOM stand-ins.

Next verify the Battle Log retains only official deaths while preserving
earlier rounds, then pursue measured snapshot allocations. Scratch profiling
now uses `WINDOWS=6 SIZE=16 WARM=35 REPEATS=200` with real keyframes.

**13:32** Verified `a7a5069`, `0b3078d`, `281718a` and `eec980b`.
All checkout edits committed before this update. No failed checkpoints.

- P2 `0b3078d` in `online-kill-feed`, `OnlineMultiplayerMode`,
  `online-session-final-boards` and `online-garbage-event-bridge`.
  Live combat can continue during confirmation. Index log rows by
  participant and cumulative count, retract only provably extra deaths
  and attacks in the last round. Preserve older history and unknown counts.
  `python3 feed.py ui-meter` or `ui-log`, then in the corresponding soak,
  `QA_CPU=0 bash run.sh --no-cache feed.test.js`, 0/7 → 7/7 and 22/22
  with the five earlier final display tests. Red integration case then
  351/351 using 13:21 meter command plus `online-battle-log*,*kill-feed*,*attack-router*`.
  `bash fixture.sh race20 logrows && QA_CPU=4 bash race.sh race20`
  then 12:22 partition, epoch and red commands, 17/20/84/17 all passed.
- P2 `281718a` and `eec980b` in `binary-encoding` and
  `binary-encoding-roundtrip`. At 30 Hz, even tiny deltas allocated up to
  65,600 bytes per call before trimming. Reuse a single bounded writer.
  Keep packets independent across errors, roster changes and reentry.
  Write UTF-8 directly with encodeInto, retain the exact 255-byte prefix
  fallback, reuse text codecs. Each optimization had a red allocation
  test first. 342/342 then 350/350 via
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*binary*,*wire*,*continuation*,*snapshot*,*resync*,*host-migration*,online-session-*migration*,online-session-final*,online-session-*round*,online-session-*rematch*,*match-compatibility*}.test.js`.
  Typecheck initially needed explicit codec property declarations, fixed.
  Typecheck and fitness passed, no new lint issues (direct source errors
  102 → 100 → 99 on codec, 16 inherited on tests). Two scratch mistakes
  (test import path and lint diff helper path) resolved and rerun.
- Real packets from six simulated minute-long host runs, 2/4/8 seats.
  `WARM=1 REPEATS=1 RUNS=B1 VERIFY=1 bash codec/cpu.sh verifyTexts bytes texts`
  and same for `verifyWriter bytes writer`. 10,606/10,606 byte-exact,
  3,027,197 output bytes. Instrumented ArrayBuffer constructor including
  output slices 438,259,533 → 3,273,341 bytes (−99.25%). Excludes native
  and other JS allocations. `node codec/strings.mjs bytes texts` seed
  20262012, all 10,000 matched including 4,174 at 255 bytes and 3,665
  expected overflow exceptions.
- `WINDOWS=6 SIZE=16 WARM=35 REPEATS=200 bash codec/cpu.sh writerAB bytes writer`,
  `node codec/summary.cjs writerAB`. Node single-threaded CPU per encode
  36.95 → 24.40 µs (−34.0%), mean run p99 229 → 136 µs. Single-core GC
  under artificial saturation is not a game frame-time estimate.
- Electron 44.9.3 isolated renderer on Xvfb, acceleration off, CPUs 1,4,
  bundled production flags. `node codec/export.mjs`, then
  `bash codec/electron.sh encwriter1 bytes writer` and encwriter2,
  `node codec/pool.cjs encwriter1 encwriter2`. ABBA twice, 96 snapshots
  per batch per case, 40 warm-ups and 180 measured batches. Average
  µs per packet in a batch 30.89 → 14.23 (−53.9%), median 17.71 → 12.50,
  p95 120.83 → 26.04, p99 190.63 → 63.54. All six case means improved.
- Text codecs incrementally, `bash codec/electron.sh enctexts1 writer texts`
  and `CPU_PROFILE=decode.js bash codec/electron.sh dectexts1 writer texts`,
  repeat through 5, pool by prefix. First two ABBA sets under load
  encode 20.06 → 18.77 µs, decode 21.70 → 29.29 (+35%). Next three with
  competing jobs finished, encode 15.74 → 12.89, decode 21.88 → 17.16.
  All five together encode 17.47 → 15.24 (−12.8%), decode 21.81 → 22.01
  (+0.9%, within variation). No reliable decode timing gain claimed.

Current `bash moves.sh moves21 texts 3 && node movestats.cjs moves21`
reproduces old recovery poses at high level. 229 stale at send, 516 became
stale in transit, one ahead. `node turn.cjs moves21 10 P1 22408 23304`,
sequence 79, local placement 23 → 22 at 22,760 ms while host at 23.
Next isolate causes and test conservative recovery. `bash why.sh why21 texts 3`
running in scratch. Transit review read-only in a separate scratch folder.

**13:45** Verified `d7313f6`, `387ed45` and `06b2dca` (last code). P1.
Multiple players can finish clears together. The original single-attack
check lost the next event or rejected a partial queue. `ffa/late-garbage`
now checks a bounded, contiguous run of notices for the same piece,
including a queued prefix. `online-session-attack-parity.test.js`
failed both valid cases before, passed after. Gaps, wrong colors and
wrong holes still trigger exact recovery.

- `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-session-attack-parity,ffa-garbage-recovery,ffa-peer-board-agreement,*peer-board*,*garbage*,online-session-*migration*,online-session-*round*,online-session-*rematch*,online-session-*placement*,match-compatibility}.test.js `
  passed 199/199 then 203/203. Scoped ESLint, fitness and typecheck
  passed on both. Broad multiplayer command above passed 2,276/2,276
  in 159 files on `387ed45`.
- Scratch `bash lift/run.sh liftA why22-src 3 && bash lift/run.sh liftC burstend 1 && bash lift/run.sh liftE priorDrop 1 && node lift/sum.cjs liftA liftC liftE`.
  Four seats seed 1630, 65/112/176 ms host and 65/144/224 ms peer delay,
  one to three attackers, nine offsets 96–400 ms. 243/243 passed across
  all three, same final cells and attacks, 18 pauses (4,896 player-ms)
  → 0 → 0. First failing example 65/65 ms, 240 ms, two attackers.
- `bash wire.sh wire21base texts 3 && bash wire.sh burstwire burstend 4 && node aggregate.cjs wire21base burstwire && node wires.cjs wire21base burstwire`
  42 simulated games, 186/186 final results on both. Freezes 331 → 320,
  total 163,232 → 158,896 player-ms (−2.66%), active 148,352 → 143,712,
  p95 1,056 → 1,008, max 1,504 both. Recovery chunk JSON bytes
  20,239,854 → 20,500,038 (+1.29%), repeats 2,010,658 → 2,900,923.
  Bots adapt, so these changes include differences in subsequent play.
- Initial diagnostic `why21` resolved linked test helpers outside the copy.
  Repeated as `bash why.sh why22 texts 2` with private helpers. In a Wi-Fi
  trace `node lift/history.cjs focus24 4 P3 110999 111697`, seed 517564
  attack 47 landed two drops behind. The intermediate frame had already
  emptied the queue when the host reached the owner's piece. Added
  `ffa-garbage-recovery.test.js` cases for this race. Reproduced 1 vs 0
  recovery. First candidate wrongly accepted a mismatched queued hole.
  A second missed the transition when the older preview was never seen.
  Now `ffa/peer-board-agreement` observes that precise one-placement gap
  before comparison. Require the exact departing queue plus notice,
  matching sequence and the same piece. Preserve exact recovery on
  ambiguity. Original and new negative controls pass unchanged.

Current `bash linkwire.sh df burstend 4`, `bash wire.sh lagwire priorDrop 0`
and `race26` running in scratch. No pending source changes. Next reproduce
avoidable command latency just before gravity locks with the real loop.

**13:57** Verified `9a613ad`, `a0c7a1b`, `be13d27` and `0861fe8`
(last code). Three P1 input and attack corrections. Index clean after
each verified commit. All new network results are independent production
loops with simulated transport in one process.

- `a0c7a1b` in `ffa-input-batching` and `ffa-p2p-game-state`. Waiting
  for the frame cost a move at seed 1 level 7, offset 128 ms, 96 ms P1
  delay. Host locked the O at 4 instead of 3, ACK 2. At 144 ms the
  commands are truly late. Queue one microtask per synchronous burst
  in an active variable-clock loop. Check the original producer, first
  command, transport, host, round, match, migration and recovery before
  sending. No retargeting. The scratch ungated version broke two synthetic
  recovery cases. Mirroring packets added ~4 MB and thousands of duplicates
  per nine games, discarded.
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-input-batching,online-session-placement,online-session-round-recovery,online-session-attack-parity,*resync*barrier*,*ffa*fixed*,*online*input*,match-compatibility}.test.js`
  216/216 including 20 new cases. Scoped lint only 12 existing warnings,
  fitness and typecheck clean. Broad 2,300/2,300.
- `bash edge/run.sh edgeA priorDrop 3 && bash edge/run.sh edgeC prompt 3 && node edge/report.cjs edgeA edgeC`
  198 paired runs near gravity lock. Offsets 112–144 ms step 1, delays
  84/92/96/100/108/112. One ordered batch in every case. Median simulated
  input to send 8 → 0 ms, range 1–16 → 0. Intended moves 31 → 66, zero
  reversals. ACK 2, no move or second drop on Z. Independent six-seed
  exploratory trial in `transit-review/README.md`, 54 games per version,
  drops stale in transit 694/32,447 → 610/32,721. Total stale commands
  4,038 → 4,046, freeze time 380,240 → 395,072 player-ms (+3.9%).
  Production candidate `bash moves.sh moves28 prompt 3 && node movestats.cjs moves21 moves28`
  stale 746 → 579, including 139 → 91 drops that were current at send.
- `be13d27` and `0861fe8` in `ffa/attack-request` and
  `ffa/resync-input-barrier-adapter`. Level 7 seed 1630, four O drops
  208 ms apart. A stale move at the side gap reported two lines without
  a host clear (96/164/260 ms, three failed before). After the next spawn
  require the host's recorded clear at that stamp. In the reverse direction
  260/344 ms missed the host's perfect double. Two failures reproduced
  with the attack pending through t=13,560 ms even after successful repair.
  Associate the host's pending records with the fenced transfer. Only a
  successful final ACK on the original barrier may spend remaining records,
  reusing migration's attack reconstruction. Skip ambiguous legacy reports.
  Verify holes, ordering, duplicates, live claims, identity, death and
  retirement. No change to wire data or the attack authority flag.
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa*attack*,*attack*request*,*attack*parity*,*garbage*recovery*,online-session-*migration*,online-session-*rematch*,online-session-*round*,online-session-*placement*,*ffa*respawn*,match-compatibility}.test.js`
  243/243, broad 2,308/2,308 for the first fix. The new polling loop
  initially failed lint. Replaced with exact observed times 1,344 and
  1,504 ms. Both focused files 45/45 then 57/57 including final ACK
  replay, expanded suite adding `tests/unit/{ffa*resync*,*clock-warp*,*barrier*,*host-migration*,*succession*}.test.js`
  435/435, scoped lint, fitness and typecheck passed.
- Scratch `race26`, `race27` (before two additional early flush guards)
  and `race29` passed 17 shifts, 20 partition cases, 84 v2 elections and
  17 other regressions each. `BRIEF=1 node pairs.cjs da de df` 144 games
  per build, all 720 views agree. Total freezes 1,248,496 → 942,896 →
  958,176 player-ms. `df` is `387ed45`, +1.62% vs `de`, −23.25% vs start.
- Run `node aggregate.cjs NAME` once per directory (only its first name
  is read), `node wires.cjs burstwire lagwire fastwire`. After
  `bash wire.sh fastwire prompt 1`, 42 games and 186/186 results each.
  Burst → two drops → early dispatch freeze counts 320 → 327 → 295,
  times 158,896 → 162,848 → 149,408 player-ms, p95 1,008 → 992 → 1,120,
  max 1,504 → 1,504 → 1,840. Chunk bytes 20,500,038 → 21,148,858 →
  18,942,979. The tail got worse despite lower total time.
- `bash edge/receipts.sh receiptsA prompt 4 && bash edge/receipts.sh receiptsB settled 3 && node edge/receipts.cjs receiptsA receiptsB`.
  Passive matching by round, seat, life and placement. Both 42 games
  agree on 186/186 results. After-spawn reports accepted without a matching
  clear 70 → 0 (21 affecting 36 calculated rows before cuts). Freeze
  149,408 → 139,184 player-ms (−6.84%). Still 10 reports unmatched on
  the current placement, three with different calculated garbage during
  physics. Adaptive play diverges. No general latency or tail claim.

Running `race30`, broad suite on `reverseAck`, `bash linkwire.sh dg settled 1`
and `bash edge/proof.sh proofC reverseAck 3`. Next check the remaining
overlap cases against actual resolution. No pending source work.

**14:14** Verified `40020eb` and fixes through `1fa3b1a`. `race30` passed
17 offsets × 3, 20 partitions, 84 epoch and 17 additional checks. Broad
multiplayer at `0861fe8` passed 2,320. Eight link seeds at `be13d27`
(`BRIEF=1 node pairs.cjs da de df dg`) agreed 720/720 in 144 matches,
1,012,320 frozen player-ms versus 1,248,496 at start (−236,176, −18.9%),
versus 958,176 in df (+54,144, +5.65%). 1,804 pauses, p95 1,136 ms,
peak 2,016 ms. Stale input rejects 5,626 versus 6,205 at start.

P1, FFA garbage parity in `ffa/attack-request.js` and real loop regression
`tests/unit/online-session-attack-parity.test.js`, seed 1630.

- `ecd8c3f`. Batch and clear in one drain could pay for a failed lock before
  its spawn microtask advanced the placement. `bash edge/spool.sh spoolA reverseAck 4`
  at 900/1300/1400 ms produced two garbage rows after zero cleared.
  Two red cases, two controls. Retire completed empty locks during this
  interval while preserving genuine early reports. Related 259/259.
- `ccbaaf6`. A predicted single retired a host chain. Twelve drops at
  level one in `bash edge/chain.sh chainA spool 0` and Vitest
  `-t 'credits the second cascade'`. Corrected new fixture's leftmost
  bit to 512, then one red, one green. Hold a pending single by combo
  identity and settle once, including any second wave. Related 261/261,
  focused attack, barrier and succession 117/117.
- `6cf795e`. Even a late report with a real matching clear could replace
  holes, wave depth or perfect clear credit. Case 4 round 2 P1 placement 22
  sent an extra row. Five new failing cases plus loss of a confirmed
  perfect after four incoming garbage rows. Use the settled record for
  line/bonus calculations. Added `ffa-attack-request.test.js` coverage.
  453/453 before final bonus test, 274/274 related with it. `raceF` all
  offsets/partitions/epochs/extras green, broad multiplayer 2,339/2,339.
- `1fa3b1a`. Invalid or far-future stamps could send attacks and silence
  later genuine reports. Five red, then five passing including next attack.
  Reject supplied invalid stamps. Keep older unstamped payloads working.
  Share the existing four-placement input limit across `ffa-input-batching.js`
  and `ffa/input-defer.js`. Replaced the latter's inherited nested ternary
  lint failure with explicit callback selection. Related input, attack and
  protocol 422/422, focused final rerun 171/171. Scoped lint, architecture
  fitness and typecheck passed.

Scratch `bash edge/proof.sh proofF authoritative 4` (also proofC reverseAck,
proofD spool and proofE singles), `node edge/outcomes.cjs proofC proofD proofE proofF`.
Each simulated run agreed 186/186 across 42 matches. Settled outcome
differences 3 → 4 → 2 → 0. Last run 6,775 equal, 2 without a claim and
3 without a settled clear (interruption and zero-line effects included).
Freeze totals 139,184 → 143,584 → 131,648 → 138,064 player-ms, p95
1,072 → 1,072 → 1,040 → 1,056 ms, peaks 1,840 → 1,440 → 1,488 → 1,488.
Adaptive inputs, no universal speedup. `node edge/check.cjs proofC` matched
4,790/4,790 active same-placement probes. Full extra resolution under CPU
contention cost median 110, p95 243, p99 746 and peak 5,928 µs. Avoid
that extra work in normal play. Running broader `raceG`, `multiG` and
link-seed probes for the remaining simultaneous and future reports. No WIP.

**14:28** Verified journal `be6a995`, then `cf855ef`, `95ed67e`,
`312bb36`. No pending edits. `raceG`, `raceH`, `raceJ` all passed
17 offsets × 3, 20 partitions, 84 epoch cases and 17 extra checks.
Broad multiplayer at `1fa3b1a` 2,344/2,344 and at `cf855ef` 2,351/2,351.

- P1 `cf855ef` in `ffa-p2p-game-state.js`, `ffa/interrupted-clear.js`,
  `ffa/attack-request.js`, unit and two-loop tests. Two red cases
  `-t 'checks a predicted double'` seed 1630. One missed lateral move on
  piece 10 or 11 made the next L clear either one or two lines on the
  host. Both peers predicted two. Send the existing theme-independent
  board digest for positive reports only. If the first wave contradicts
  the claim, wait for the host to finish and charge its actual amount.
  The optional hint can delay a report, never grant permission. Added
  five older-peer cases. Targeted 8/8, related 548/548, boundaries, lint,
  typecheck and architecture passed. Twelve inherited line-length warnings.
- `bash edge/proof.sh proofG wave1src 0` agreed on 186/186 results in 42
  repeated simulated matches, 6,858 matched outcomes, no differences,
  two each unmatched in either direction. 131,472 frozen player-ms versus
  proofF 138,064 (−6,592, −4.8%). p95 1,072 versus 1,056 ms, peak 1,488.
  `CASES=4,13,7 bash edge/pairs.sh ps sigA 3` versus `pg proofG 2`,
  eight link seeds each. `node edge/outcomes.cjs ps-* pg-*`, then
  `node edge/table.cjs ps pg`. Each agreed 384/384 across 72 matches.
  Matched outcomes 14,318 → 14,470, differing 12 → 0. Unmatched claims
  11 → 12, clears with no claim 13 → 8. Among 2,098 active positive
  reports 76 digests differed including all 12 errors and 64 ultimately
  equal (median 72, p95 324, peak 404 ms until host resolution for the 64).
  On the candidate 88/2,152 waited median 88, p95 348, peak 560 ms. This
  is a timing cost. Adaptive inputs, no live Steam or latency guarantee.
- P2 `95ed67e` in `ffa/attack-request.js` and its unit test. Repeated
  rate-limited retries spent the next attack's line allowance. Existing
  test extended to retry 24 times, failed after refill and now passes.
  Charge after both checks. Targeted 93/93 plus lint, fitness and types.
- P1 `312bb36` in attack handler, interrupted clear and both test files.
  `node ../edge/back-to-back.mjs` from wave1src found seed 6170.
  `bash edge/ahead.sh aheadA wave1src 4`, `-t 'keeps consecutive clears'`:
  eight real drops at 0,2,2,5,8,4,7,0. A single and a double drained
  together paid the second attack immediately in all three cases, even
  when a shifted Z left zero or one line. Keep bounded placement markers,
  no advance charge for future locks. Preserve a matching queued hard
  drop on an empty prior lock. Seven duplicate and lifetime controls.
  115/115 targeted. First related pass failed nine Hot Potato and counter
  tests since a direct summary can be independent of piece lock. Restricted
  the wait on the current falling piece to a named source piece. Fixed one
  formatting lint finding. Unchanged related checks then passed 558/558.
  Scoped lint, architecture fitness and typecheck passed.

Running broad `multiJ` and `proofI` on consecutive. `dh` and `proofH` use the
intermediate overlap snapshot, unsuitable for pass/counter claims. Next
check admission versus actual delivery, interrupted clears and tail timing.

**14:47 CET** Verified `312bb36` across 2,361 multiplayer tests. Latest
code `52596a6` covers the gap between completed physics and next spawn.
In `ffa/attack-request.js` checking only an empty result let the peer
override an already settled positive clear. The new
`ffa-attack-request.test.js -t 'before the next spawn increments'` saw
depth 4 / rows 3 in place of 2 / 1. Prefer any completed result.
180/180 passed across `tests/unit/{ffa-attack-request,online-session-attack-parity,online-session-succession,ffa-garbage-recovery}.test.js`,
scoped ESLint, fitness and typecheck clean. Running
`taskset -c 1,4 npm test -- --maxWorkers=2` on this revision (suite2A).

- `bash edge/proof.sh proofI consecutive 2`, `node edge/charged.cjs proofI`,
  `node aggregate.cjs proofI` on 312bb36 passed 186/186 views, 42 matches,
  6,850 compared outcomes with no discrepancy. Two missing reports (zero
  rows), two interrupted holds never charged. 129,840 frozen player-ms
  vs 182,960 control, down 53,120 (29.03%). 119,776 active, 274 pauses,
  median 416, p95 1,072, peak 1,488 ms. 19 matches exceeded 500 ms, 8
  exceeded 1 s. Intermediate overlap snapshot dh passed 720/720 views,
  1,012,192 vs dg 1,012,320 ms (−0.013%), 1,816 pauses, p95 1,088,
  peak 2,240 ms. Its independent Hot Potato/counter regressions rule it out.
- `CASES=4,13,7 bash edge/pairs.sh pi proofI 0`, then
  `node edge/charged.cjs pi-*/`, `node edge/measured.cjs pi-*/` and
  `node edge/table.cjs pi`. 384/384 views in 72 matches. All 14,493
  comparable outcomes agreed. 22 corrections among 2,167 active positive
  claims. 94/3,274 positives held, median 88, p95 348, peak 560 ms.
  10 holds without confirmation, 8 missing reports (2 positive), 3
  unconfirmed payments. `node edge/missed.cjs pi-*/`, then e.g.
  `CASES=4 LINK=101371 bash moves.sh inspect-101371 consecutive 1`.
  P2 topped out before reporting at 156,056 ms on 101371 and 201,792
  on 22671. Two payments hit the round timer. One real double attack.
- Rejected a scratch fast path predicting contested clears in a microtask.
  `node edge/measured.cjs fastProof pf-*/` covered 114 matches, 570/570
  views, 86 forecasts agreed. Typical saved delay 108 ms, p95 332, peak
  640, but median callback 597 µs, p95 5,548, peak 24,005 µs, 11 above
  budget. Scratch cold4 analysis glob caught a log file after 12 matches,
  corrected with `node edge/charged.cjs bench-*/`. In cold-src,
  `taskset -c 0 node --single-threaded --expose-gc ../edge/ns.mjs ../bench-*/`
  using thread CPU clock on 25 samples from 4 links had cold p95 4.08,
  5.96, 4.54 ms (3–6 above 2.5 ms). Warm 5,000 × 3 median 110–134 µs,
  p95 251–320, still 6/14/16 over 2.5 ms. Concurrent workloads, no GPU.
- P1 in isolated spillLab. On link 14483, case 4 round 3, P3 life 2
  placement 116, the host acknowledged a move it discarded (four buffered
  moves plus a drop). An accepted attack preceded a board correction that
  paid again. `bash edge/overflow.sh overflowA preRate 3` vs
  `bash edge/overflow.sh overflowB spillLab 0` reproduces on seed 1630
  with 96 and 448 ms backlogs. Before, ACK 19/19 and two attacks totaling
  three rows. Candidate holds ACK at 16/19 until spawn, then 19/19,
  one two-row double and no recovery. Two new red tests plus two controls.
  All 348 related checks, 2,366 multiplayer checks, 17 offset cases,
  20 partitions, 84 epoch and 17 regression checks passed on candidate.

No pending edits in branch source. Next isolate first changed input in
the long replay, complete proofK and dk, bring tested spillLab patch to the
branch once suite2A finishes. First portable kit smoke passed.

**14:59 CET** `suite2A` at 52596a6 finished with 32,715 passed and 3
skipped across 1,698 files (1,601.57 s). Latest code `3884d28` fixes
the compressed input case in `ffa-input-batching.js`, `ffa/input-defer.js`
and `ffa-p2p-game-state.js`. Keep excess accepted moves and their drop
in the existing bounded per-placement queue until there is capacity.
A peer skips numbering moves it cannot buffer. Four new tests in
`online-session-placement.test.js`. Rechecked on branch with
`taskset -c 4 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-input*,online-session-placement,online-session-round-recovery,online-session-attack-parity,*resync*barrier*,*ffa*fixed*,*online*input*,match-compatibility,*ffa*garbage*,online-session-succession}.test.js`
(348/348). Scoped ESLint 0 errors, 12 inherited line warnings. Fitness,
typecheck, dependency boundaries passed.

- Wi-Fi counterfactual, `bash edge/cut.sh cut consecutive spillLab 0`
  or see inspect-replay and gatedProof. First two scratch attempts used
  a symlink to the patched test helper, so the change took effect at
  96,968 ms. Reran with an independent test copy, enabling the fix at
  336,170 ms. First 10,444 board samples matched across both runs. At
  336,280 ms the ACK now stops at 457, then 458 and 459 execute at
  336,283. P3's placement 116 confirms once at 336,543. Previously
  awarded 116 immediately and 117 again on recovery at 337,640. All
  454 paired attacks matched. The independent resync still occurs.
- `bash edge/proof.sh proofK spillLab 2` and
  `CASES=4,13,7 bash edge/pairs.sh pk proofK 2`. Same receipt and
  measurement scripts as proofI. Across 114 matches 570/570 agreed,
  6,892 + 14,479 comparable clear reports matched including 4 + 29
  corrections. 116 of 5,077 positive claims held for confirmation,
  median 88, p95 420, max 480 ms. 12 holds unconfirmed. Of the 5 paid
  without final confirmation (6 rows), all five host clears were in
  progress at the timer. Of 11 missing reports 3 were positive. Replayed
  using `CASES=4 LINK=57361 bash moves.sh strayK-57361 spillLab 2` etc.
  P3 was locally topped out, then died on host before recovery. On 7883
  P2 died on spawn. The last report (42139) hit the timer. No retroactive
  awards after results or death.
- 42-match total 117,968 frozen player-ms vs 182,960 baseline (−64,992,
  −35.52%), 107,952 active. 259 pauses, median 416, p95 976, max 1,488.
  19 matches ≥500 ms, 6 ≥1 s. `bash linkwire.sh dk spillLab 0`,
  `BRIEF=1 node pairs.cjs da dg dh dk` passed 720/720 views in 144 matches.
  All eight links improved over da. Total 1,248,496 → 925,120 player-ms
  (−323,376, −25.90%), active 1,166,608 → 853,440. Pauses 2,258 → 1,699,
  median 480 → 464, p95 1,072 unchanged, p99 1,424 → 1,392, peak
  2,112 → 1,808 ms. 117 → 109 matches ≥500 ms and 61 → 49 ≥1 s.
  5,693 stale placement rejections. Recovery completed 1,762/1,772 by
  stop. Agents choose later moves based on play, so these are scenario
  totals across all changes. Live Steam remains unverified.

In flight `longK` on frozen spooled (3884d28) using `QA_CPU=0 bash extended.sh`.
Isolated cadence trials in rhythmLab and rhythm2 use 52596a6 engine files.
New post-clear clock tests originally 12/12 red. First candidate passed 12
but capped two normal frame fragments as a stall following a double (2 rows
and 10 ms left instead of 3 rows at 300 ms, both physics paths). Second
candidate 28/28 and new test file lint clean. Scratch gameplay-event-payloads
requires Git metadata. Repeat the related suite on branch. Next check
pause, recording and replay boundaries, review wider rate tapes and integrate.

**15:10 CET** Verified `545376f`, `89c376a`, then `0329d44` (current
code). No pending checkout changes. The longK 8-seat v2 stress passed
24/24 results, 435/435 recoveries, no timers after cleanup, no decode or
send failures. Three 20-minute games had 299,344 frozen player-ms vs
402,368 control (−103,024, −25.60%), peak 1,744 vs 1,968 ms. First
seed 271226 fell from 142,544 to 87,552 (−38.58%). Rematch seeds changed
with play to 926015 and 147059, so the aggregate is descriptive. 2,897
stale, 344 progression and 14 expired inputs rejected. 219 unconfirmed,
26 dead-attacker and 3 out-of-play attacks rejected. No live Steam.

### Cross-rate gameplay

- P1 `89c376a`, `game.js` and `physics.js`. Seed 8088 level 40.
  The display callback could deal an I before or after the simulation
  update. Counting pre-spawn time toward gravity moved it too low at
  30 Hz, rejecting command 111 and changing lock 24. 12,834 points
  and 51 locks at 30 Hz vs 16,882 at 60 and 16,884 at 144–400. Use the
  existing pacer's scheduled duration for the new piece's age and first
  gravity update. Limit ownership to that lock and piece. A short pause
  before the deal gave 220 vs 200 ms in two red tests, so fall back to
  actual deal time on clock rebase. `post-clear-clock.test.js` includes
  both callback orders, both resolvers, double, resume, large stall,
  immediate re-drop, fixed and online clocks. 162/162 targeted on branch,
  and 2,535/2,535 via `taskset -c 2,3 node_modules/.bin/vitest run --no-cache --maxWorkers=2 tests/unit/post-clear-clock.test.js tests/unit/{*cascade*,*physics*,*gameplay*,*input*,*demo*,*fixed-tick*,*rng*,*gravity*,*piece*,*timing*,*replay*,*infinity*,*single-player*,*local-multiplayer*,*lock*,*stillfall*,*ground*,odyssey-objective-fairness}.test.js`.
  Scratch-only missing Git index failure resolved on branch.
- P1 `0329d44`, `game.js`, `game-modes/local-multiplayer-loop.js`.
  Even after clear repair, the 30 ms hard-drop hit-stop consumed an
  entire extra frame fraction. At level 30 seed 14508, on command 11
  at 60 Hz the J passed over the T at y19 and locked at x0. At 400 Hz
  it hit the T at y20 and locked at x3. Only the time beyond the pause
  now advances gravity, independently by seat. Fixed duels and recorded
  playback keep whole ticks. No change to impact duration, DAS or the
  stall cap. In `demo-replay-hit-stop` and `local-multiplayer-frame-clamp`,
  `-t 'resumes|whole-frame'` reproduced 6 red and 2 controls. All 20 passed,
  then 411/411 via `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{demo-replay-hit-stop,post-clear-clock,local-multiplayer-frame-clamp,*fixed-hit*,*hit-stop*,*hitstop*,gameplay-frame-tail-hardening,local-multiplayer-loop-ownership,*odyssey*bot*match*,*fixed-tick-no-clear*,*duel*,demo-replay-clock,*single-player-fixed*,*das*,*lock-delay*,*gamepad*}.test.js`.
  Both commits passed typecheck, fitness and dependency checks. No new
  lint errors. Inherited 16 across game and physics plus five in the
  existing replay and frame-clamp tests. Follow up separately.

From preRate (52596a6), beat (89c376a source) or unpaused (0329d44
source), `node ../cadence-review/variable.mjs 600` and `reversed.mjs`
exercise 40 runs. Now all 59 locks, 16,884 points and `55c0dcdb` on
the 8088 level 40 tape. The expanded run records raw commands at 60 Hz,
then applies unchanged commands every 500 ms at 30/60/120/144/240/400 Hz.
Both callback orders and randomized order with uneven frame times.
Counts include one 60 Hz control per tape. From preRate run
`RECORD=1 node ../cadence-review/sweep.mjs 240 ../tapes1`, then
`RECORD=1 SEEDS=17,8088,2135,1630,517564,988906,1,22091,413,58,602,549111,14508,98555,21,422,1048575,305,3456,699 LEVELS=6,10,19,30,39,41,75,99 node ../cadence-review/sweep.mjs 300 ../wideTapes`.
Use new output directories. Repeat from candidate omitting RECORD, again
with V2=1. Save stdout and use `python3 ../cadence-review/count.py <logs>`.

| Tapes | Runs | Initial differing end states | Clear fix | Both fixes |
| --- | ---: | ---: | ---: | ---: |
| 32 seed and level pairs | 576 | 402 | 0 | 0 |
| 160 additional combinations | 2,880 | 2,067 | 33 | 0 |

Both fixes together yielded 445,914 locks, 2,219,346 commands per
resolver. Identical run logs across resolvers, including board, lock,
input acceptance, RNG, score and spawn timestamps. Initial counts
include runs that differed solely in score. Separate QA kit `bash physics.sh repriseB game`
matched all three fixed-clock long runs byte for byte with physics0,
including the known display dependence of the asynchronous fallback.
Initial comparison used an empty plain0/replays folder. Rechecked
against `physics0/replays/baseline-*.log`. Nine 1,997-lock deep-board
outcomes matched excluding measured costs. Treat the standard kit's
old variable parity assertion as a historical pin.

Archived `bash replays/replay.sh` passed on beat. On unpaused the
original verifier failed its exact seek-count pin, 1,588 vs 1,520.
`node cadence-review/count-check.cjs repriseA repriseB` isolates 3
changed games. Level 100 seed 8088 at 60 Hz ran 268 deals vs 136
and produced 65 additional seek probes. Other two games added 2 and
1. No changed assertions in the original kit. `QA_CPU=1 bash cadence-review/bridge.sh bridgeAB unpaused`
serialized 98 old and 98 new recordings and replayed each on both
versions. All four runs passed 696 views, eight validation cases, zero
refused inputs and zero missed seeks. Both readers passed the original
1,520 seeks from old games and the separately pinned 1,588 from new
games. The invalid-track diagnostics are expected from seven intentional
damage cases.

Next measure repeated board rebuilds on stable locks. CPU baseline
`bash engine/basic.sh first unpaused 4 3`. Recheck score, grid, shadow,
lock and callback timing under any optimization.

**15:18** Verified clean checkpoint `2762b39` and code `09f6c6e`. P1
Infinity CPU. The normal no-clear path rebuilt the grid twice more than
needed. The fixed-tick path also cloned every piece and simulated a
zero-wave cascade. The grid already built for detection is now final on
these locks. Both paths apply the same combo reset. Preserved the
variable promise vs fixed immediate spawn boundary, actual wave replay
and bare lock semantics. The first prototype missed the live grid when
resolved preparation failed. A forced serialization failure now checks
the grid at recovery spawn. Corrected the new test's initial version
assumption (unset until first mutation). With the corrected fixture,
`0329d44` failed the four live rebuild counts (3/2/3/3), passed the two
behavior controls. New code passed all six and 373/373 in 25 files
including physics, hard drop, Infinity, cascade, Odyssey, FFA input,
hit-stop, timing and rule fixtures. Typecheck, boundaries, fitness and
test lint passed. Two fewer source lint diagnostics, none new.

Node 24.22.3 single-threaded, CPU 4, thread CPU and wall clock around
drop through spawn and Infinity maintenance. Run twice with distinct tags
`bash engine/block.sh settle1 unpaused settledLock 4 3`, then
`python3 engine/pool.py settle1 settle2`. Each block ran control,
candidate, candidate, control. One warm-up, three measured boards per
process and path, manual GC between boards. First block predates the
recovery guard, no injected failures in timings. Seed 17, 1,997 O locks,
96 expansions, 1,000 rows, 2 lines, score 100400 and digest 16896105
matched throughout. At lock 1,996 the instrumented build made 23,952
legacy or 39,920 fixed cell objects versus 7,984 after, excluding clones
(`node --import ../engine/counts.mjs ../engine/work.mjs 1 legacy,fixed,canonical`).
Mean of four run quantiles in µs thread CPU at 800–1,000 rows, 5,664
non-clearing locks per version per path.

| path | median | change | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| legacy | 641.7 → 233.0 | −63.7% | 1134.0 → 639.4 | 1971.2 → 1312.8 |
| fixed | 996.5 → 226.8 | −77.2% | 1855.2 → 575.2 | 2693.2 → 1743.2 |
| canonical | 1012.6 → 227.2 | −77.6% | 1946.7 → 364.9 | 2913.5 → 852.9 |

The last double used 25.21 → 20.52, 10.33 → 8.71 and 19.36 → 21.31 ms
respectively. Only 12 clears per path per version. Investigate that
canonical increase and repeat with more samples. No rendering included.
Started `raceL`, `multiL` and `physics.sh repriseC game` on immutable
`stable` at 09f6c6e. Next measure removing the per-lock collision clone.

**15:23** Verified `a48ea28` and code `57dc45d`. On `09f6c6e` the online
subset passed 2,367/2,367 in 159 files. Race kit passed 17 offsets, 20
partitions (including both winner checks), 84 V2 migration checks and
17 other regressions. All three long fixed runs and the deep board
matched original baseline logs outside timing samples. At level 40 seed
8088 the new variable pass matched 16,884 across all five rates.

For the large double, isolated the last lock in `engine/heavy.mjs`,
copying the pre-lock state outside timing. Two blocks via
`SCRIPT=heavy bash engine/block.sh settleClear1 unpaused stable 4 120`
and `settleClear2`, 16 warm-ups, 480 samples per version per path.
Fixed 6.09 → 5.71 ms median CPU and canonical 11.09 → 10.17 ms.
Legacy 6.28 → 7.77 ms. Increased to 520 measured per process
(`SCRIPT=heavy MODES=legacy bash engine/block.sh settleClear3 unpaused stable 4 520`).
7.20 → 7.27 ms (+1.0%, within run variation), p95 18.90 → 16.09.
No clear conclusion on legacy. Corrected the scratch aggregator to
handle a run containing only clears and processed the same samples.

P2 collision. Only movement checks and the landing search consume the
private cache. It deep-copied colors, IDs and blind markers per cell.
`game.js` now snapshots ten occupied bits per row. The visual-field spy
failed on the original. A JSON round trip broke the first prototype's
floor check, so a cache that lost its typed-array identity is rebuilt.
`collision-snapshot.test.js` covers both plus 10,240 probes across all
row patterns, Infinity ghost invalidation and edges. Fixed import lint
on the new test. The scratch copy lacks .git so garbage-boundary's
git ls-files check failed there. On branch 782/782 passed, via
`taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{stable-lock,post-clear-clock,*physics*,*no-clear*,*cascade*,*movement*,*hard-drop*,infinity-roof-clears,*fixed-cascade*,golden-rule-fixtures,odyssey-modifiers,solid-rows,*confirmation*,*ffa-input*,*placement*,*hit-stop*}.test.js tests/unit/{collision-snapshot,restore*,board-render*,*ghost*,*rotation*,*infinity*,*garbage*,*blind*,pieces*,replay-*}.test.js src/core/__tests__/infinity-grid.test.js `. Typecheck, fitness
and test lint passed. No added game lint findings. Existing cadence
tapes (576 + 2,880, 445,914 locks combined) matched the full logs from
0329d44 byte for byte.

CPU vs 09f6c6e in µs. Repeat the two blocks as
`bash engine/block.sh mask3 stable occupancy2 1 4`, `mask4`, then
`python3 engine/pool.py mask3 mask4`. 7,552 tall ordinary locks per
path/version. Median legacy 263.5 → 177.5 (−32.6%), fixed 258.0 → 171.4
(−33.6%), canonical 242.0 → 154.0 (−36.4%). P95 438.3 → 359.8,
429.7 → 267.7 and 554.4 → 247.9. Under 200 rows all medians improved
but fixed p95 rose 50.0 → 71.1. Check again in the combined run.
`SCRIPT=compact bash engine/block.sh compact3 stable occupancy2 3 48`
and compact4 on a standard 24-row board, two warm-ups, 2,000 locks per
round including move and ghost, 800 lines, score 4572100. 307,200
ordinary locks per path/version improved 5.7 → 4.1, 4.8 → 4.1, 4.9 → 4.2.
76,800 clears each mixed at 27.2 → 23.2, 23.7 → 25.4 and 29.4 → 30.9.
No GPU claims. Portable replay kit check running. Next measure redundant
work during actual clears. There are no live calls of
`syncBoardGridForRender` in src, so leave that helper alone.

**15:32** Verified `c1bffa0` and two clean code commits. Cross-reading
the 57dc45d build with control using the new portable kit passed all 98
recordings each way, 696 views and eight validation cases per run. Both
readers passed 1,520 old seeks and 1,588 new. Long and deep gameplay logs
matched again. Further simulated network checks started from 24aeea4.

- P2 `8976b75` removes a gravity scan that only fed a debug message, two
  unused callbacks in main.js and both deep copies per actual clear in
  physics.js and cascade-resolver.js. `clear-board-snapshots.test.js`
  failed all six clone counts before, preserved all draw events and
  verified that observers still get a private copy. 810/810 tests in
  59 files including timing, both resolvers, main, local multiplayer,
  bots and single player. Typecheck, fitness and boundaries passed.
  Test lint clean. Two source diagnostics removed. Against 57dc45d,
  `SCRIPT=compact bash engine/block.sh clearTiny1 masks cleared 3 48`
  plus clearTiny2 yielded 76,800 clears per path per version. Median CPU
  in µs, legacy 25.9 → 23.2, fixed 22.2 → 20.3, canonical 26.8 → 26.4.
  Canonical p95 rose 48.8 → 60.5. At 1,000 rows, 800 clears each
  (`SCRIPT=heavy bash engine/block.sh clear1 masks cleared 4 200` plus
  clear2), medians changed −5.7%, +0.4%, −4.2%, legacy p95 +21.2%.
  Timings inconclusive on their own. Clone counts 2 → 0 consistently.
- P1 `24aeea4`. 16,603 profile samples, 10.8 s, including fixture setup,
  25.7% inclusive time in findConnectedComponents and 19.8% in GC.
  `node --cpu-prof --cpu-prof-interval=500 --expose-gc --single-threaded ../engine/heavy.mjs 400 legacy,canonical`.
  Replaced allocations per cell and shift with a bounded queue per
  split. Preserve neighbor order, geometry, blind times, colors and ID
  types. From candidate run
  `node ../engine/diff-components.mjs ../clearDone 8088 80000`.
  20,369,308 occupied cells, 15,147,015 fragments. Exact object matches
  including above-roof probes, no input mutation. Two earlier prototypes
  passed 20k and 50k iterations, first 20k overlap. 1,658/1,658 in 87
  files via the previous collision selection plus
  `tests/unit/{clear-board-snapshots,*odyssey*mastery*,*settle*,*puzzle-bot*,*connect*,*line-clear*,*stillfall*}.test.js`,
  including new cascade-fragments tests. Lint, fitness and typecheck clean
  for this change.
  `SCRIPT=components MODES=blocks,big,solid,lone,play bash engine/block.sh fill3 clearDone pieces2 4 300`
  plus fill4. Grouping median CPU improved 57–78% over 1,200 samples
  each on four tall layouts, 13.4 → 4.3 µs on 48,000 standard boards.
  Whole double clear (`SCRIPT=heavy bash engine/block.sh fill5 clearDone pieces2 3 200`
  plus fill6), 800 per version per path, ms CPU. Legacy 5.59 → 2.73
  (−51.2%), fixed 4.98 → 2.48 (−50.1%), canonical 10.20 → 5.15
  (−49.5%). P95 17.55 → 16.12, 12.93 → 9.83, 17.92 → 11.15.

`node ../engine/idle.mjs` confirms automatic-lock drift with no input,
level 40, eight O pieces. The delay path at 20 Hz deals 170 ms later and
scores 211 vs 215 at 400 Hz. At 60 Hz +70 ms and 213. Same grid e57dd765.
Keep the fixed clock, previous recording reader and versus rules intact.
Prioritize the confirmed save issue first. Against 8976b75 fresh
disposable profiles reproduced 12/120 failed acknowledgments, 6/20
mixed, 8/18 handovers (handover exits 1 on failure as designed).
Next isolate receipt handling across multiple writers and failed local
writes. Combined CPU jobs, raceM, multiM and longM in progress.

**15:42** Verified `18fbdb4`, `837aad7`, `3313ecc`. On 24aeea4 raceM
passed 17/20/84/17 cases across its four suites. Both winner disagreement
lists empty. 2,367/2,367 online tests. `QA_CPU=1 bash extended.sh` in
longM/soak passed three 20-minute V2 rounds at 8% simulated loss,
duration 1,200,012 ms each, 24/24 clients agreed. Timers zero at teardown,
summary byte-identical with longK including 3,255 rejected inputs and
the previously recorded attack rejections. Mock networks only.

`bash engine/combined.sh batch1 unpaused pieces2 4` compares 0329d44 with
24aeea4 using two blocks each, same fixtures as above. Mean of four
run quantiles in µs thread CPU. Counts per path per version. Under 200
rows fixed p95 improved 231.7 → 33.5 in the combined run. The data cover
the complete drop through next deal, plus movement and ghost on compact
boards and expansion checks in Infinity. No drawing or animation waits.

| case | n | legacy median | fixed median | canonical median | canonical p95 | canonical p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 24 rows | 384,000 | 9.3 → 4.0 | 12.6 → 3.8 | 12.5 → 4.3 | 19.6 → 6.2 | 51.2 → 16.0 |
| 24 double | 96,000 | 24.8 → 17.9 | 24.4 → 18.7 | 29.1 → 24.6 | 61.1 → 45.7 | 192.9 → 113.7 |
| 800–1,000 rows | 11,328 | 597 → 158 | 925 → 148 | 965 → 145 | 1904 → 251 | 3087 → 669 |
| 1,000 double | 1,200 | 7698 → 2852 | 7758 → 2638 | 11147 → 5710 | 18471 → 12813 | 50668 → 21033 |

Median reductions across paths were 57–70%, 15–28%, 73–85% and
49–66% respectively. Large clears still have multi-frame outliers.

P1 cloud preferences. `837aad7` persists per-field and per-action edit
IDs with the durable profile. Retains the first shared batch ID as the
profile writer. Ignored for gameplay and UI values. No additional device
or Steam identifier. The three revision tests and 548/548 settings checks
passed. The 12/120 double failure cases remained at this local-only step.

`3313ecc` attaches a receipt to each actual settings or bindings payload
before hashing. Startup and retries consume matching revisions before
the merge, leaving unpublished choices, later reversals and independent
bindings pending. Unknown formats are quarantined. Limit 16 recent
profiles per document, 128 edits per profile. No recovery guarantee if
an old client rewrites the file without receipts, the document is lost,
or this profile has been evicted. Four new tests failed on 837aad7, two
controls passed. All six pass now. Corrected one new lint length warning.
Typecheck, architecture fitness, dependency boundaries and test lint
passed, no source lint increase. 1,150/1,150 via
`taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*steam-cloud*,*settings*,*preference*,*binding*,*controller-layout*,*profiles*,*reduce-flashing*,*cursor*,*debounc*}.test.js tests/unit/{steam-*,*guest*,*record*,*offline*,*storage*}.test.js`.

In the QA fixture, `bash storage/run.sh` twice, 120/120, 2,560 action
checks, 1,280 legacy checks and 8,000 randomized steps passed per run.
`node save-review/mixed.mjs "$PWD/saveSync"` and handover.mjs gave
20/20 and 18/18 with no wrong value or stale pending flag. Includes
unconfirmed writes, 96 subsequent remote edits and failed uploads.
These use in-memory disks and Steam stubs. Next review ongoing-session
failures. `QA_CPU=4 bash save-review/stress.sh storageXL saveSync`
and `taskset -c 1,3 npm test -- --maxWorkers=2` running. Isolate further
experiments from the suite on 3313ecc.

**15:52 CET** Verified 5ec12a8 and all four checkpoints below. Still on
the task branch, no other pending changes. Use `node save-review/<name>.mjs
"$PWD/<tree>"` in the scratch kit with a disposable profile. Run unit cases
with `node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/steam-cloud-preference-receipts.test.js`.
All Cloud tests here use a local stub. The larger five-seed run at 3313ecc
passed 100,000 steps on 2, 6, 8, 16 and 20 profiles with 300,470 edits,
60,125 injected failures, 50,209 expected warnings and no mismatches.

- P1, 5bf2844, src/ui/settings.js. Both local confirmation writes could
  fail while Steam accepted a choice. The uploader forgot it, but a live
  settings manager still preferred the old theme and song in a subsequent
  save. Retire confirmed changes in memory. same-session.mjs went from 3/8
  failing to all passing. 555 related tests and 72 on the branch passed.
- P1, 6c199cc, src/core/steam/steam-cloud-sync.js. An exception while
  hashing the merged copy left the old upload paired with the newer
  baseline. Drop that candidate before the refresh. retry-hash.mjs
  previously replaced 0.8 with 0.4 or 0.2 on all three failures.
  Six cases and 556 related tests passed.
- P1, ebeb8da, src/core/cloud-preferences.js. Found a regression in
  5bf2844. With overlapping edits and no disk writes, the second receipt
  could displace the first before restart. Keep the last ID for each field
  and action, giving current keys priority within 128 entries per writer.
  overlap.mjs and overlap-action.mjs went from 4/12 failing to 12/12
  passing. races.mjs 1,536/1,536, multi.mjs 2,646/2,646, 559 related
  tests and 76 on the branch passed. New tests and helper lint clean.
- P2, a8eb56f, steam-cloud-sync.js. A periodic refresh can settle uploads
  without sending anything, leaving a permanent warning. Clear just that
  warning when both active and queued uploads are empty. issue.mjs went
  from 2/9 stale to 0/9, 298 related tests passed. Original storage/run.sh
  passed on each of 5bf2844, 6c199cc and a8eb56f including 120/120,
  2,560 action, 1,280 legacy and 8,000 randomized checks per run.

Suite 2B is still running across these saves, so repeat later at a stable
commit. Independent overlap sweeps running. Next P1, legacy.mjs failed
4/12 after upgrading a profile with old unacknowledged edits in the
upload list alone. Reproduce in Vitest and protect unpublished changes.
P3, manifest.mjs confirmed stale index hashes after delivery without
response in three of nine cases. Retried command without truncating
stdout after a pipe closed. Document values remain correct.

**16:02 CET** Verified aebcf43, f1f908f, 3fa82c8, 016d19d and clean
status. The separate simulated profile scripts now run together as
`taskset -c 4 python3 save-review/verify.py /path/to/checkout` in the
portable QA kit. Compare a snapshot of 6c199cc against ebeb8da or later.
Keyboard and pad sweeps each had 24 failures in 648 on 6c199cc, then
648/648 passed per input. The history test stopped on the old version
with just 20 paths of an expected 128. It passed 5,000 batches at 16
writers capped at 128 edits each on the candidate.

- P1, f1f908f, src/ui/settings.js and src/core/steam/steam-cloud-sync.js.
  A legacy list could reclaim a whole layout or a volume edited on another
  device. Persist an independent ID for each legacy batch before first
  upload. Only the matching receipt closes that claim, and a later
  per-action save retains its own identity. A read-only upgrade keeps its
  list intact for retry. legacy.mjs 4/12 failing to 12/12 passing, 1,161
  tests in 70 files, no new lint diagnostics. Architecture script needed
  a Git index and passed on branch along with 82 targeted tests. Original
  storage suite passed three times during iteration. Repeated the
  100,000-step storage run, same counts as at 15:52, 0 failures.
- P2, 3fa82c8, steam-cloud-sync.js. A delayed index write could roll
  back a newer hash. Check affected files again on retry or changed
  entries, then check whether the index changed during verification.
  index-switch.mjs 3/9 failures to 9/9 passing, 1,037 related tests.
  Reproduced the mid-check loss of an unrelated stats entry in the first
  prototype. Added a check for both that and temporarily unreadable files.
- P3, 016d19d, same module. Confirm the local and remote index from the
  exact attempted bytes when a write response goes missing and the payload
  is still in memory. manifest.mjs 3/9 stale to 9/9 current, no repeat
  file uploads, 1,039 related tests. Added regression cases for all three
  fixes to steam-cloud-preference-receipts.test.js. Both index fixes also
  passed storage/run.sh. Steam has no cross-device atomic compare and
  swap here. A simultaneous remote change after the final check remains
  possible. Actual Steam, account handoff and concurrent hardware need QA.

At 016d19d typecheck passed. Checking dependencies, fitness, portable
save scripts, raceP migration and partitions. Full suite 2B continues.
Next investigate automatic lock and scoring across display rates with
`cd current && node ../engine/idle.mjs`, preserving fixed ticks and replays.

**16:19 CET** Work in progress. Verified f1d0ed9. Last integrated code
016d19d passed typecheck, boundaries, fitness, portable save-review/verify.py,
five-seed 100,000-step storage run again and raceP (17 offsets, all 20
partitions, 84 epoch cases and 17 more regressions). Suite 2B across live
edits failed 7 tests in one file with 32,794 passing, 3 skipped. Reproduced
the identical seven failures pairing new tests with the old a8eb56f
implementation in mixedB. A fresh process on f1d0ed9 passed all 83
receipt and coalescing tests. Started full suite 2C at 16:04:36 on this
fixed source with `taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache`.
Check suite2C.log, .exit and `sha256sum --quiet -c ../scratch/sb-pass2/suite2C.files`
from the repo. Keep src, scripts, tests and electron unchanged for the run.

Variable clock experiments are outside the tree while those checks run.
P1. An eight-square stack at level 40, seed 8088, took 170 ms extra at
20 Hz and scored 211, vs 215 at 400 Hz. Contact discarded a fraction
of a frame and each next deal lost another. Fall and lock in the same
display update could also omit the fall from a replay. See engine/idle.mjs
and engine/gravity.mjs 48 from the control or candidate directory. The
first prototype passed idle but failed two same-frame and manual drop
tests, now fixed. Broad fall2 run 2,559 passed, six old 60 Hz recording
expectations failed and a Git index test could not run outside the repo.
Pinned the actual earlier recording from 016d19d without checkpoints
for playback at all five rates. It still scores 123. A fresh run now
locks at 890 ms (30 impact, 360 gravity, 500 delay), earning 122 on
a drop at 900 or 123 on an exactly coincident command. No change to
the bonus formula. 40 focused checks and 153,600 automatic locks passed.
Fall4 also caught and fixed gravity timing for local versus players.
The fall4All suite with the Git index available is running.

Remaining work is unintegrated. In ../scratch/sb-pass2, fall4.patch
contains the tested lock and recording changes. fall5.patch includes
those plus the natural-clear follow-up. Both passed git apply --check
against f1d0ed9. SHA256 for the cumulative fall5.patch is
`dc703c398108ebf079ea3f256c72e6d6250a5858a00ffac43b758c0a006bb44b`.
After suite2C, check fall5QA and bridgeAF5, apply fall4.patch and
run the focused tests on branch. Then apply the two-file difference
from fall4 to fall5 (src/core/game.js and tests/unit/post-clear-clock.test.js).
Each needs diff review, commit and verification. The clear follow-up
keeps the stall check relative to when the animation actually began.
From the tree run `node ../engine/auto-clear.mjs`, repeat with V2=1.
Before either change 2,456/2,600 timed outcomes differed. 93 still
differed after the lock fix at 20 to 25 Hz. Both resolvers now have
zero differences, including both callback orders. 237 tests passed.
Check stall and reset behavior before calling the work complete.

**16:31 CET** Verified 734a4ea and five local code commits, last 223f57f.
On the unchanged source at f1d0ed9, suite 2C finished in 1,497 seconds.
1,705 files, 32,801 passed, 3 skipped, 0 failures. File checksums and
Git comparison passed. The seven mixed-version failures are resolved.
This result precedes the following clock changes.

- P1 8fc1171, variable automatic locks. game.js, motion-track.js and
  local-multiplayer-loop.js. Within-frame timing is opt-in. Keep the
  previous contracts for fixed simulation, online, seeking and old demos.
  Record lock and fall order and bound by the last successful pose input.
  Before, 4,763 of 4,800 delay and 2,764 of 4,800 gravity cases drifted
  against the known schedule. Respectively 4,304 and 2,359 scored wrong.
  3,177 gravity recordings lost rows. Now zero errors in 12,000 cases of
  each style, 192,000 locks. `node ../engine/gravity.mjs 120` includes
  the original 48 trials per level. 2,568/2,568 broad tests with Git
  metadata in fall4. 242 focused on branch plus typecheck, boundaries
  and fitness. See variable-lock-clock, demo-motion and local-multiplayer-
  frame-clamp tests and the preserved demo-frame-end-lock.json.
- P1 3db246f distinguishes an actual stall from fractional frames around
  animation in game.js. 246 focused passed, post-clear-clock tests pin
  ordinary and stalled 20 Hz deals. Repeated all 2,600 auto-clear cases
  per resolver with no remaining drift.
- P1 df9935b. Level 30 seed 2135. After sliding right off a ledge,
  slower displays owed no gravity step, faster displays owed one. This
  made a later soft drop succeed on only some displays. Retain the same
  one-step limit used while resting. One-frame case red, two and four
  frames green before. 214/214 passed after.
- P2 830a5f3. A one-second stall on a gravity lock recorded zero instead
  of two fallen rows before locking. Report the steps even when stall
  clamping bypasses fractional timing. Both ledge and stalled replay
  cases in variable-lock-clock, 235/235 passed.
- P1 223f57f. After a perfect clear the same command could be accepted
  at 60 Hz and rejected at 144. Counting a full display frame before
  or after settlement left 45 or 75 ms of the same 110 ms freeze with
  60 due. All four new post-clear-clock tests failed before. Anchor
  that impact to its deal, leave later impacts alone. 254/254 on branch.
  All five patches passed staged review and status verification. Final
  tree matches the tested fall8 file checksums. Focused command was
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/variable-lock-clock.test.js tests/unit/{lock-delay-timing,post-clear-clock,*fixed*lock*,*hit-stop*,*gravity*,demo-replay-clock,gameplay-frame-tail-hardening}.test.js tests/unit/demo-motion.test.js tests/unit/local-multiplayer-frame-clamp.test.js tests/unit/gameplay-event-payloads.test.js`
  with subsets as above. Scratch runs require a Git index for the
  event-payload check. One fall7 test failed solely for lack of that
  index, then all 250 passed with it. No lint regressions.

Additional comparison in `cadence-review/release.mjs`, every third plan
leaves gravity in charge. Same commands every 500 ms, 20/24/30/60/120/
144/240/400 Hz, both callback orders and randomized order with uneven
frames from 30 Hz. Reference is that revision at 60 Hz. From 016d19d
run `RECORD=1 node ../cadence-review/release.mjs 240 ../releaseTapes`.
Then use unchanged tapes without RECORD with and without AFTER_FRAME=1,
summary via count.py. By df9935b, end state
differences 231 → 0 across 1,152 cases with simulated event delivery
after microtasks. Synchronous commands injected inside the very same
JS task still produce six differing boards at level 20 seed 1 at 20/24 Hz
on both control and candidate. At 79,000 ms the zero-clear promise is
still busy during a burst of eight commands, exceeding the documented
buffer for four moves or rotations. Preserve that input contract. Trace
with `node ../cadence-review/release-trace.mjs 240 ../releaseTapes 20 1 79000`.
No physical browser timing claim.

For a new sample use `RECORD=1 AFTER_FRAME=1 node ../cadence-review/release.mjs 420 ../release6Tapes`
from df9935b, and
`RECORD=1 AFTER_FRAME=1 SEEDS=17,8088,2135,1630,517564,988906,1,22091,413,58,602,549111,14508,98555,21,422,1048575,305,3456,699 LEVELS=6,10,19,30,39,41,75,99 node ../cadence-review/release.mjs 300 ../release7Tapes`
from 830a5f3. Repeat without RECORD against 016d19d and the candidate.
End differences 357 → 0 and 844 → 0. Of those 844, 38 persisted until
223f57f, including seed 22091 level 6 at 38,000 ms and 3456 level 10 at
113,000 ms. Wide pass on 223f57f matches with and without V2=1 byte
for byte. Each ran 2,417,904 commands and 457,128 locks. Earlier timing
can change which piece receives a command versus old releases and when
a game ends. Compare rates within each version, not absolute run lengths.
Frozen 223f57f (precise) passed typecheck, boundaries, fitness, raceQ
and all four recording and playback runs of bridgeAF8 (98 recordings
each, 696 views, eight validations, 1,520 old and 1,588 new seeks).
clockAll and mixFinal8 pending. Next profile per-step work on tall
gravity sequences without changing per-wave commits or callback order.

**16:44 CET** Verified e76ec38 then four local commits. Latest code
5e2e12e. The 223f57f tree passed clockAll, 4,441 tests in 283 files
(combined gameplay and multiplayer selections), raceQ 17/20/84/17
and mixFinal8, both additional 1,152-run logs identical to df9935b.
No pending branch changes or failed commits.

### Gravity cost and garbage masks

- P1 a90bccb. Long falls revisited every cell of every fragment even
  after finding a collision. A profile at 1,000 rows showed 75.0%
  inclusive samples in settleGravity, 12.5% GC including fixture setup.
  `HEIGHTS=1000 node --single-threaded --expose-gc --cpu-prof --cpu-prof-interval=500 ../engine/shaft.mjs 28 simulate`.
  Shared the row step through cascade-helpers.js, physics.js and
  cascade-resolver.js. Preserve one stable bottom-first sort, callbacks,
  moved cells and incremental grid updates. A malformed empty body would
  also fall forever in the standalone gravity helper. Reproduced with a
  guard at six steps on a four-row board. Valid play did not generate
  this input. 120 targeted and 1,573 related tests passed.
- P1 fcd5379. After three rows on tall boards only, skip fragments
  proven stationary through an unbroken support path to the floor.
  Floor masks are local to the wave. A temporarily blocked piece and
  another with the same ID remain eligible. The 128-row inspection
  counter failed at 128 reads before. All 122 targeted and 1,575 related
  passed, including cascade-gravity-step.test.js. Both commits passed
  typecheck and architecture checks and introduced no lint errors.
  `taskset -c 1,3 node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*cascade*,*physics*,*gravity*,*stillfall*,*ground*,gameplay-frame-tail-hardening,stable-lock,solid-rows,*infinity*,*odyssey*mastery*,*settle*,*puzzle-bot*,*connect*,*line-clear*,*hit-stop*,*garbage*,*blind*,golden-rule-fixtures,odyssey-modifiers}.test.js src/core/__tests__/infinity-grid.test.js`
  and `node ../engine/diff-gravity.mjs ../precise 8088 80000` from
  footed, against precise (223f57f). Exact positions, moved masks,
  board, callbacks and full resolver output on 9,979,108 occupied cells,
  7,441,463 fragments, 981,383 moving steps and 123,104 waves. Includes
  the first 20k boards checked before the support optimization.

Single CPU, Node, thread CPU milliseconds, eight runs (two ABBA blocks).
An eight-column tower with one unsupported cell after a clear. No GPU,
draws or wait time. Even with animation waits omitted the same 125 or 997
step callbacks fire. Simulate is the synchronous resolver only. Resolved
adds full wave playback. From scratch root, with precise=223f57f and
footed=fcd5379, repeat
`HEIGHTS=128,1000 SCRIPT=shaft MODES=legacy,simulate,resolved bash engine/block.sh shaft6 precise footed 4 40`
as shaft7. `python3 engine/pool.py shaft6 shaft7` gives µs, means of four
run quantiles on each version. Isolated from other benchmark jobs.

| Rows / path | n per version | median ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: | ---: |
| 128 legacy | 3,200 | 1.421 → 0.217 | 3.520 → 1.534 | 9.927 → 5.639 |
| 128 simulate | 3,200 | 1.183 → 0.181 | 1.847 → 0.278 | 3.678 → 0.578 |
| 128 resolved | 3,200 | 3.396 → 0.917 | 5.330 → 3.119 | 7.886 → 6.611 |
| 1,000 legacy | 160 | 80.111 → 1.724 | 162.965 → 8.866 | 188.876 → 9.073 |
| 1,000 simulate | 160 | 83.886 → 1.644 | 143.399 → 4.489 | 162.455 → 8.607 |
| 1,000 resolved | 160 | 166.293 → 11.538 | 222.093 → 15.939 | 283.788 → 18.686 |

Median drops of 73–85% and 93–98%. First ABBA attempt used the wrong
mode names and stopped before timing. Earlier full comparison shaft4/5
with competing jobs, same command but HEIGHTS=24,128,1000 and 32 repeats,
showed similar long falls (100.9 → 1.93 ms simulate), with noisy tails.
At 128 rows, legacy p99 7.91 → 9.06 and simulation 3.91 → 4.89 ms under
load. At 1,000 resolved p99 457.7 → 132.3 ms. At 24 rows legacy median
59.4 → 42.9 µs, simulate 44.8 → 43.0 and resolved 217.1 → 203.3. Small
differences are inconclusive. Extreme towers are stress fixtures.

- P2 97d61f8. Restoring ID 0 in board.js turned it into a shape key,
  so it could remove or fuse another body. Three of five new tests
  failed before. Preserve IDs accepted by resync data during rebuild,
  addition, removal and movement. First-party ordinary lock IDs start at
  one. 59 focused and 469 related passed, two conditional skips. See
  board-piece-identity.test.js and
  `taskset -c 0 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/board-piece-identity.test.js tests/unit/{board-render-sync,cascade*,ffa-resync*,*snapshot*,*demo*state*,*restore*,*pieces*,*binary*,*blind*,*garbage*,solid-rows,*promotion*}.test.js`.
  raceR passed 17/20/84/17, typecheck, fitness, boundaries and scoped
  lint green. The above differential intentionally pins fcd5379, before
  this change to zero IDs.
- P2 5e2e12e. Diagnostic arguments in physics.js were built even with
  debug off. Removed three uncalled private helpers and excessive string
  formatting. `node ../engine/mask-counts.mjs` shows 13 → 0 joins on
  a four-line clear, eight → four sampled reads. cascade-hole-masks tests
  also mutate display and attack callbacks to verify isolation. 247 on
  branch and 553 related passed. Typecheck and fitness passed. First test
  lint found five issues, fixed and reran clean. Source errors 12 → 4.
  `SCRIPT=compact MODES=legacy,fixed bash engine/block.sh labels1 fragmentId silentClear 4 32`,
  repeat as labels2, pool as above. 51,200 doubles per path and version,
  median CPU µs legacy 18.5 → 16.3 (−11.6%), fixed 19.7 → 17.3 (−12.1%).
  p95 45.8 → 35.2, 45.6 → 31.0. Ordinary locks within 1.1%.

Next verify the ongoing eight-client longS run on silentClear. Investigate
duplicated hole capture and remaining core lint. Isolated more detailed
inspection of render costs and impaired network pauses in parallel.

**16:55** Verified 0fbd84d and the following two local commits. Tree clean.
The longS V2 run on 5e2e12e (`QA_CPU=0 bash extended.sh` in the
linked soak kit) passed three 1,200,012 ms matches, 8 simulated endpoints,
8% loss, seeds 271226 / 926015 / 147059. All 24 views agreed and
finished, loops stopped, no transport failures, timers returned to zero.
The initial comparison looked for the wrong filename. A recursive diff of
longM and longS `extended-7.json` found only three generated record IDs.

- P1 b1ac3c7. The local mode checked goals every tenth *rendered*
  frame number. Rendering only odd simulation ticks at 30 Hz skipped
  every decision for 10 s. With real drops at ticks 3 and 7 the
  scores went from 960/980 to 1008/1026, allowing a later player to take
  the match at tick 10. Legacy 30/60 Hz and 120/400 Hz disagreed as
  well. local-multiplayer-loop.js now decides after all seats, leaving
  simultaneous deaths to the existing batch. Removed winner logic from
  LocalMultiplayerMode.js presentation. In the linked app run
  `taskset -c 1 node ../renderer-review/drops.mjs` and repeat with
  hud.mjs. 11 real-drop and 14 injected cases, all now player 1 in 50–100 ms.
  Headless loops and fake clocks. Test harness initially failed to
  bind fixed inputs, corrected the controller doubles, then confirmed
  seven red tests including the 1008/1026 score. On branch
  `taskset -c 1,2 node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*local-multiplayer*,local-*match*,local-ffa-*,*hot-potato*,*local*versus*,*fixed*top*,*versus*clock*}.test.js`
  passed 222 including team draw, interrupted outcome and catch-up.
  Test lint corrected, loop and tests clean, existing mode debt unchanged.
  Typecheck and architecture fitness passed.
- P1 f5af84c. InfinityMinimap.js previously ignored cell blindness and
  its version. Real full_blind in Infinity Last Standing exposed all four
  cells of an O on cached and fresh builds. After, the recording context
  measures 4 → 0 → 0 on forced rebuild → 4 on reveal. No changes to
  collision, total height or climb. Two red tests now pass including
  partial and unchanged frames. From the linked app run
  `taskset -c 4 node ../renderer-review/infinity.mjs` and on branch
  `taskset -c 4 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{*infinity*,*blind*,*local-multiplayer*,local-*match*,local-ffa-*,*hot-potato*,*local*versus*}.test.js`
  (415 passed, one pre-existing test lint warning).

Next address minimap dimensions and empty roof distance, HUD cadence,
the opponent interpolation cases and the isolated hole-mask experiment.
The latter passed two differentials. One scratch run of the garbage
boundary tripwire lacked Git metadata, rerunning with the real index
read-only. No branch WIP. Impaired-link review continues in scratch.

**17:07 CET** Verified 90ed2b0 and five local commits through 66afe3c.
Index and tree clean. Same branch, fixed deadline unchanged. Checks
below use the same local Linux VM. No direct Steam or hardware GPU data.

- P2 721bea5. InfinityMinimap.js cached the viewport size while hidden.
  The canvas stayed at 96×420 and the backing store was wrong even on
  show. Only cache valid dimensions, refit on show, observe changes
  through pause, disconnect on hide and destruction. In Chromium with
  the two real stylesheets, hidden start, five layouts and a re-show,
  solo and read-only hosts, 1200×800 DPR 1/1.5/2, sizes correct 0/36
  before, 36/36 after. No page errors, canvases detached. Repeat
  `taskset -c 0,4 node ../renderer-review/panels.cjs` from the linked app.
  This measures the panels in isolation. Two new red tests, then 417
  green on the same Infinity filter. Changed the extra test class to a
  function after lint, corrected the old wrapping warning, scoped lint
  and fitness clean.
- P3 3036ccf. LocalMultiplayerMode.js used the gameplay bottom-row
  convention for an empty board. Reuse its existing occupied height for
  display. With a 150-row ceiling, bare and one-row stacks previously
  both showed 149. Now 150 and 149. No camera or roof logic changes.
  local-multiplayer-infinity.test.js, same Infinity filter 418 passed,
  no new lint issues. infinity.mjs now measures [100,100] then [98,100].
- P1 c177075. An online client stays frozen waiting for all reliable
  recovery chunks. The fifth packet waits behind a full round trip.
  resync-coordinator.js fits default live transfers over 64 through
  88 KiB into four balanced chunks (at most 22 KiB decoded). Join,
  customized settings and larger transfers unchanged. The protocol,
  slot count, receipts, CRC and retry limits stay the same. Three new
  failures before, all eight new cases green. UTF-8 bytes, size limits,
  reassembly, queue occupancy and eight simulated endpoints. Run
  `taskset -c 1,4 node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*resync*,*join*,online-session-placement*,*migration*,*host-loss*,*succession*,*rematch*,online-session-attack-parity,*p2p-packet*}.test.js`
  (41 files, 513 passed). Lint, fitness and typecheck clean.
  raceW passed 17 late attack offsets, 20 partitions, 84 V2 migration
  cases and all 17 mixed timing/recovery regressions.
  From the second-pass kit, `QA_CPU=1 bash edge/window.sh winRoof roof`
  then `CHECK_WINDOW=1 QA_CPU=1 bash edge/window.sh winNew window22`,
  using 3036ccf and c177075. 24/24 headless V1/V2 sessions with 8
  production loops, level 1, seed 1630, 224 ms between legal drops.
  At 20 and 28 drops (70,637–87,254 bytes) 5 or 6 chunks → 4,
  frozen 512 → 256 ms at fixed 128 ms each way, 1024 → 512 at
  256 ms each way (both −50%). 16 drops unchanged at 256/512 ms.
  Largest measured envelope 29,509 bytes. Host and peer grids and
  input counts matched, no hung transfers or orphan timers. This
  isolates one round trip. General jitter/loss results still pending.
- P2 77ef143. Replaced duplicate whole-board movement matrices and
  delta copies with a shared two-byte row mask per history in
  cascade-helpers.js, cascade-resolver.js and physics.js. Keep public
  boolean arrays and copies at observable boundaries. Legacy and
  resolved four-line clear row copies 20 → 12 / 24 → 16. All 1024
  ten-column patterns, ordered fallbacks, malformed columns and
  callback mutation covered. After fixing the scratch Git context, 556
  passed. Removed unused ROWS and corrected test and source formatting.
  Typecheck passed. On branch 324 focused after restoring debug warning,
  1,872 across 101 files including Stillfall, replay and Infinity.
  Fitness and boundaries clean, 4 existing lint errors. Reproduce
  `taskset -c 1 node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/cascade-gravity-step.test.js tests/unit/{cascade-resolver-differential,gameplay-frame-tail-hardening,stable-lock,solid-rows,*cascade*shadow*,*fixed-cascade*,physics-callback-schedule,infinity-roof-clears,cascade-cell-conservation,clear-board-snapshots,cascade-fragments}.test.js tests/unit/cascade-hole-masks.test.js tests/unit/{*garbage*,online-session-attack-parity,*ffa*attack*,*attack*request*,*hole*,*blind*,*line-clear*}.test.js tests/unit/{*physics*,*single-player*,*local-multiplayer*,*lock-delay*,*cascade*,*infinity*,*replay*,*stillfall*}.test.js`.
  Candidate vs 5e2e12e (silentClear) from the linked app, run
  `taskset -c 2 node ../engine/diff-gravity.mjs ../silentClear 341184 100000`
  and seed 517564 with 70000. Identical fall paths and resolver
  results across 170k boards, 263,242 waves. The first run preceded
  hardening malformed manual columns. Test inputs use legal columns.
- P2 66afe3c. Local standings shared the tick divisibility problem.
  In two seconds the 30 Hz odd render sequence never refreshed and
  400 Hz refreshed 80 times. Wall-clock slots now refresh 12 times
  at 30/60/120/400 Hz, forcing an update on setup and pause changes.
  Minimap updates still run on each render. Four new tests red before.
  Local filter above plus tests/unit/versus-attack-modes.test.js, 259
  passed, all 11 drop replays unchanged. Fitness green, fixed test
  operator grouping and removed a redundant shadowed player count.

### Mask timing on 77ef143

Node CPU time on one pinned core, mean of run quantiles (network
simulations on other cores). See the same scripts and workloads as
above. `SCRIPT=compact MODES=legacy,fixed,canonical,resolved bash engine/block.sh packedH3 silentClear holeTwo 2 28`
then packedH4 and `python3 engine/pool.py packedH3 packedH4`. 44,800
double clears per version and path. Median and p95 in µs.

| Mode | Median | Change | p95 |
| --- | ---: | ---: | ---: |
| legacy | 18.5 → 15.0 | −18.8% | 49.9 → 29.9 |
| fixed inputs | 17.6 → 15.6 | −11.3% | 38.3 → 31.9 |
| canonical fixed cascades | 22.9 → 19.0 | −16.9% | 56.4 → 42.2 |
| resolved | 43.2 → 41.3 | −4.3% | 97.4 → 82.2 |

Resolved p99 161.1 → 170.5 µs (+5.8%). Ordinary fixed locks looked
7.0% slower, isolated repeat (`MODES=fixed`, 70 repeats, four ABBA
blocks) 896k per version, median both 3.6 µs (+1.4% before rounding),
p95 4.9 → 5.4 µs. No clear win for non-clears. `SCRIPT=heavy`, 200
repeats on CPU 4, two ABBA blocks, same four modes in order,
1000 rows and 7984 filled cells before the final drop. Median ms
3.09 → 2.59, 2.60 → 2.81, 6.22 → 5.11, 12.24 → 12.38. Isolated
fixed on maskFinal, 4 ABBA blocks × 320 repeats, 2560 samples per
version, median 2.48 → 2.61 (+5.2%), p95 11.97 → 11.67 (−2.5%),
p99 17.48 → 20.40 (+16.7%). Further profile this adverse case before
claiming a broad improvement. All projections matched.

Next review gaps between safe resync captures and snapshot publication,
finish `bash linkwire.sh dm roof 0` / `bash linkwire.sh dn window22 2`,
then resolve redundant local plate work, interpolation and rendering.
Only scratch trials pending.

**17:19** Verified local commits through `3852de3`, clean index and
working tree before logging. All networking below uses the game's real
sessions on simulated links. No Steam service or desktop GPU measurement.

- P1 `1668ce4` in `ffa/join-syncpoint.js`. Expiring an unrelated input
  fence can replace the pending queue during a scan. The stale index
  skipped P2 or dispatched P2's requirement to a spectator after an earlier
  transfer stalled. Reproduced both in the host integration fixture.
  Scan by peer ID, validate pending membership and retire by ID after
  dispatch. Added four cases including synchronous dispatch cleanup in
  `ffa-resync-input-barrier-integration.test.js`. 516 broader cases then
  all 16 in that file passed, scoped lint clean and typecheck passed.
- P1 `3852de3` in `ffa-p2p-game-state.js` and `ffa/join-syncpoint.js`.
  Broadcasts and the periodic retry missed idle gaps between players'
  locks. On a playing host with a running legacy loop check queued live
  fenced requests synchronously after spawn and deferred hard drops.
  Preserve the entire-room idle check, input barrier, transfer guards,
  fixed-tick capture boundaries and separate late join flow.
  Six new checks reproduced missed service. In `online-session-placement`
  and a separate event trace (3 clients, level 1 seed 1630, P2 locking,
  P1 waiting, host about to clear two rows), measured PREPARE to COMPLETE
  240 → 16 ms. For each of queueIds (`1668ce4`) and liveQueue (`3852de3`)
  use `bash fixture.sh idlerNAME NAME`, copy `edge/idle-fence.test.js` into
  that kit's soak, run `QA_CPU=3 bash run.sh idle-fence.test.js` there.
  No pending transfers or barriers afterward. Additional guards in
  `ffa-join-syncpoint.test.js`. `taskset -c 1,3 node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*resync*,*join*,online-session-placement*,*migration*,*host-loss*,*succession*,*rematch*,online-session-attack-parity,*p2p-packet*}.test.js`
  passed 529. Typecheck and architecture fitness passed. Scoped lint
  unchanged at 12 findings. raceLQ passed all 17 attack offsets, 20
  partitions, 84 V2 migrated outcomes and 17 mixed regressions.

Default network comparison `BRIEF=1 node pairs.cjs dm dn` (`3036ccf`
and `c177075`, commands above), 8 link seeds × 6 profiles × 3 rounds,
720/720 results agreed on both. No timer leaks, missed rematches, codec
errors, send failures or retry exhaustion. Larger packets help specific
payloads but this mix was close. Frozen ms 925120 → 934304 (+1.0%),
active ms frozen 853440 → 865088 (+1.36%), median 464 both, p95
1072 → 1056, p99 1392 → 1328 (−4.6%), max 1808 → 1680 (−7.1%).
49/144 matches per version had at least a second of continuous pause.
1762/1772 → 1776/1785 recoveries completed (results can cancel in-flight
work). Predicted local row / ack differences at cutoff 219/91 → 218/94.
Inputs adapt after the first changed pause. Never read cutoff predictions
as the final displayed boards or infer a population effect from one mix.

`QA_CPU=1 bash edge/live.sh idleA queueIds` and similarly idleB liveQueue,
`node edge/live-stats.cjs idleA idleB`. Link 22671, cases 4 and 7,
six simulated matches each. Wire and timing traces byte-identical to
unprobed dn and do respectively. All 36 views agreed per version. Node
thread CPU including probe overhead, whole successful drains median/p95
1011/1464 → 976/1296 µs (102 → 89), 2 over 2.5 ms each including a 61 ms
baseline outlier. New lock checks without send 5/15 µs (81), with send
997/2313 µs (44), max 2762 µs. Wall p95 all sends 2494 → 2887 µs with
other tests running. Small samples and scheduler noise, no speedup claim.

Next verify opponent rotation kicks and successive same-type pieces.
The full do and two additional V2 link sweeps are still running in scratch.

**17:27** Clean after `394ee42`. Three verified code checkpoints since
`1c14e56`. Started suite2D at `394ee42` with
`taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache`, before/after
SHA-256 checks and Git diff on src, tests, scripts, electron. Keep code
fixed in the checkout until it ends, use scratch copies for experiments.

- P2 `08b7e81` in `src/core/network/snapshot-interpolation.js`.
  Switching shape and grid while still blending coordinates from a
  previous orientation or piece put active cells through the floor, wall
  and freshly locked pieces. Require equal rotation, lock sequence and
  placement count as well as type and short displacement. Four new
  regressions red, then 198 passed. From each game root run
  `node ../renderer-review/kicks.mjs` and `node ../renderer-review/consecutive.mjs`
  for liveQueue → legalKicks. All 234 displaced legal turns on empty boards
  (30 Hz snapshots / 120 Hz display, 90 ms lag) had a bad frame. Invalid
  samples 256/702 → 0. Real O lock and respawn through binary encode,
  decode and hydration at lock 17 → 18, overlaps 2/5 → 0/5.
- P2 `9b2b76b` in the same file. Two legal poses can also span a ledge.
  Check the whole-cell path of a short diagonal on the target grid,
  including ties in the left/down case. Keep smooth paths and use the
  target for blocked paths. `node ../renderer-review/corners.mjs` over
  12,821 sequences of real moves and drops beside ledges, 17 samples
  each, 545 sequences with overlaps → 0, invalid frames 2328/217957 → 0,
  no reversals. `node ../renderer-review/sweep.mjs`, 64,568 synthetic
  single obstacles with both endpoints legal, 6066 collisions caught
  and all clear paths retained. Rejected a bounding-box version that
  suppressed 6886 extra paths and a version that missed 230 between ties.
  Three more cases red then the whole related suite green with 201
  checks (both commits add to `tests/unit/snapshot-interpolation.test.js`).
  `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*interpol*,*opponent*,*snapshot*,*watch*,*spotlight*,*lock-event*,*binary*,*rematch*}.test.js`
  and typecheck passed twice, scoped lint unchanged at two findings.
- P2 `394ee42` in LocalMultiplayerMode.js and local-versus-hud.js.
  The holding team glow persisted on elimination/remount. Each frame
  also rebuilt a holder index list and repeated DOM writes. Delegate to
  the HUD, cache progress by seat, check liveness directly and clear
  on mount/teardown. In legalKicks → plates run
  `taskset -c 1 node --single-threaded ../renderer-review/standings.mjs`,
  four seats, ten simulated seconds after initial refresh, stub DOM,
  4 warmups then 13 repeats. At 400 Hz ordinary card reads/write calls
  16000/32000 → 0/0, hot team match 16000/32000 → 16/32. 59 timed
  standings updates each. CPU timings below 1 µs on the frag fixture
  and no browser FPS claim. Three red integration tests in
  local-multiplayer-match-rules.test.js, extended the HUD DOM double.
  `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*local-multiplayer*,local-*match*,local-ffa-*,*hot-potato*,*local*versus*,*fixed*top*,*versus*clock*}.test.js tests/unit/versus-attack-modes.test.js src/core/__tests__/multi-player-handicap.test.js`
  passed 270, typecheck and architecture fitness passed, scoped lint
  unchanged at 35 findings.

Additional network mix, `export LINKS="51973 20955 347779 711374 28017 98406 550889 475682" V2=1 CASES=0,4,7,10,13,6` then
`bash linkwire.sh vga queueIds 0`, `bash linkwire.sh vgb liveQueue 2`,
`BRIEF=1 node pairs.cjs vga vgb`. Each 144 matches and 720 agreed results,
1688/1695 → 1698/1710 completed transfers, no leaked timer, missing
rematch or exhausted retry. Frozen player-ms 879312 → 888912 (+1.1%),
active 806032 → 821552 (+1.9%), median 464 both, p95 1056 → 1088,
p99 1376 → 1424, peak 2064 → 1984, matches with ≥1 s hold 48 → 52.
Predicted row / ack differences at cutoff 223/90 → 213/85. The earlier
trigger closes a specific gap, with no consistent overall win. A "do"
scratch probe of the same trigger before `1668ce4` on default seeds
measured 896592 vs dn 934304 ms, peak 2016 vs 1680. Wait for dp on
`3852de3` and longU (`QA_CPU=2 bash extended.sh` on straight).

Repeated the unusual tall fixed-input case against silentClear on CPU 0.
`SCRIPT=heavy MODES=fixed bash engine/block.sh retryD1 silentClear maskFinal 0 450`,
repeat through retryD4, `python3 engine/pool.py retryD{1,2,3,4}`. All 16
projections matched. 3600 samples per version, mean of run medians
2.623 → 2.133 ms thread CPU (−18.7%), p95 11.77 → 9.46, p99 19.72 → 14.81.
This reverses the earlier result. A profiled ABBA with `node --cpu-prof --cpu-prof-interval=500 --expose-gc --single-threaded ../engine/heavy.mjs 450 fixed`
had medians 2.36/2.41/2.33/2.43 ms, at least two runs spent 23–25%
of samples in GC including reload and fixture creation. Treat the
difference on tall boards as unstable. Next test actual canvas parity
and opponent redraw work. No working tree WIP.

**17:43** Recovery checkpoint. `c8ca7d4` verified, last code `394ee42`.
No source changes in the checkout. suite2D still running. In scratch
`../scratch/sb-pass2/`, plates is the frozen reference. Two successive
renderer trials are ready for integration once suite2D completes. Do
not edit the hard-linked references. Check the latest log and Git first.

- Copy just `src/ui/opponent-watch-manager.js` and the new
  `tests/unit/opponent-watch-layers.test.js` from layersFinal (SHA-256
  prefixes f48845df1b2c69 / 8d5f898909de55) after confirming the old
  source still matches plates and test path is free. Recheck and commit.
  Then compare layersFinal → pulseField (624c7fc66f1555 / 59fb5924022122)
  on the same pair. Recheck and commit independently if verified. Run
  `taskset -c 2 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*interpol*,*opponent*,*snapshot*,*watch*,*spotlight*,*lock-event*,*binary*,*rematch*}.test.js tests/unit/{*board-frame*,*opponent*,*canvas-board*,*online-versus*,*online-multiplayer*,*tetromino-style*}.test.js`,
  typecheck, scoped lint and fitness. The initial isolated shell command
  had a heredoc typo, then lint found a long line. Fixed both. On
  layersFinal four new tests were red on plates and 276 cases passed
  including six new. Existing lint 9 → 8, new file clean, typecheck OK.
  Pulse retained the per-draw clock but still recomputed geometry. Added
  a red opacity and grouping test, 277 green on pulseField before fixing
  a curly lint violation. Recheck pulseValid2 and pulseBenchB in progress.
- `bash linkwire.sh dp liveQueue 4`, `BRIEF=1 node pairs.cjs da dn dp`.
  Default dp matched do, 720/720 result views. 1691/1699 transfers
  complete by cutoff. 896592 frozen player-ms vs 1248496 at pass start
  (−28.2%) and 934304 immediately before the queue fixes (−4.0%).
  Peak 2016, p99 1376, 49/144 matches ≥1 s. Mixed effects across seeds.
  longU completed 39,632 placements in three simulated 20-minute
  8-seat V2 games with 8% loss. 24/24 agreed, no timer or transfer leak.
  Seeds 271226 / 782188 / 527627, 492/492 recoveries, 312272 frozen ms
  vs 402368 initial (−22.4%) and 299344 in longS (+4.3%). Longest
  1712 ms. Rejected 2903 stale, 378 progression and 23 expired inputs,
  241 unconfirmed attacks, 23 unknown/dead and one out of play.
  Rematch seeds changed as the games diverged. No live Steam.

Scratch results for the settled canvas trial. `node ../renderer-review/tile-redraw.mjs`
from plates and layersFinal, eight seats, High at 1920×1080, 0x5EED23,
1 s warm / 5 s simulated play. 455/490 client settled draws at 60 Hz
had identical operations to the previous draw on that board. With the
cache, 35 required, zero duplicates. Same reduction to 35 from 420 host
at 60 Hz and 525 client at 240 Hz. Preserved piece and effect updates.

- In scratch `bash renderer-review/loop.sh gridBenchA plates layersFinal 0 --cases online4,online8 --hz 60,120,240,400 --warm 5 --seconds 12 --repeats 4 `,
  repeat as gridBenchB, then separately gridHostA with `--host` and
  gridSyncA with `--sync`. `python3 renderer-review/loop-stats.py gridBenchA gridBenchB`.
  Default palette, same seed/layout as above, 30 Hz scripted inputs.
  Discard rep 0. Median of 12 per client case, six for host/sync.
  Command buffers in Node. Times in µs per scheduled board update.

| Scenario | Thread CPU | Change | Wall p95 | Wall p99 |
| --- | ---: | ---: | ---: | ---: |
| 4 seats FX 60 | 104.45 → 47.20 | −54.8% | 204 → 108 | 339 → 185 |
| 8 seats idle 60 | 27.8 → 27.8 | 0% | 32 → 44 | 68 → 111 |
| 8 seats play 60 | 174.90 → 55.55 | −68.2% | 380 → 128 | 553 → 228 |
| 8 seats FX 60 | 213.25 → 94.35 | −55.8% | 404 → 186 | 666 → 291 |
| 8 seats play 400 | 59.25 → 35.90 | −39.4% | 239 → 66 | 417 → 175 |
| 8 seats FX 400 | 97.00 → 79.40 | −18.1% | 276 → 137 | 479 → 272 |
| Host 8 FX 400 | 79.70 → 65.15 | −18.3% | 277 → 114 | 442 → 284 |
| Aligned 8 FX 400 | 96.65 → 72.45 | −25.0% | 272 → 140 | 1005 → 458 |

The first 400 Hz FX block alone showed +2.6% CPU. In both blocks
combined 39 → 57 wall samples exceeded 2.5 ms, aligned 43 → 76, host
22 → 16. `REPS=7 SECS=30 bash renderer-review/tail.sh tailAB plates layersFinal 0`,
repeat tailAB2, `python3 renderer-review/tail-stats.py tailAB tailAB2`.
Linux thread clock per sample, 144k observations per side per block.
Over-budget wall counts 269 → 138 and 232 → 166. CPU counts 196 → 118
and 107 → 145, over half even without a tile paint. First instrumentation
attempt used coarse process counters, replaced by clock_gettime.
Outlier counts vary under concurrent VM load. No desktop FPS claim.

- From layersFinal and pulseField `SHOTS=../capture node ../renderer-review/tiles.cjs ../plates . parity`
  with unique screenshot prefixes. Headless Chromium 156 software canvas,
  DPR 1/1.5/2, 144 comparisons per scale including spotlight, field
  resizes, in-place changes, blind reveals, glow overrides, gradients and
  palette changes. Zero differing RGBA bytes over 101,755,188 pixels per
  pair. Inspected side by side. From plates and layersFinal on CPU 2,
  `node ../renderer-review/tile-life.cjs` completed 254 8-seat watcher
  lifecycles per version. After forced GC each sample had 1 document,
  14 nodes, 14 listeners, zero live weak references to watchers or
  canvases. Layers at most 3,859,200 raw RGBA bytes in this fixture.
  JS heap 1.95 → 2.40 MB with instrumentation retaining weak references.
- `CPUS=2,4 SWEEP=1 WATCH=1 SHOT=1 bash game-browser/run.sh ../layersFinal station staticB 5192`
  (Xvfb tools on PATH). Dev Vite, 3 Chromium pages in a disposable
  context, SwiftShader, lobby theme held, BroadcastChannel mock Steam.
  First staticA failed to enter play. Vite optimized new dependencies
  and reloaded the pages after the test had installed identities. Forest
  WebGPU init also hit its 5500 ms timeout and fell back to WebGL2.
  Same setup with warm dependencies passed both matches and all 54
  layout checks, 1 watcher loop, no page/validation/decode/send errors.
  Inspected 320×568, 568×320 and 640×360. Peak browser PSS 1543 MiB.

Next finish pulse profiling, browser timing and the stable full suite.
Scratch commands and reports are outside Git. Only this journal staged.

**17:53** Checkpoint `9ca0f50` verified. Stable `394ee42` (suite2D)
passed `taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache`, 32,896
passed, 3 skipped, 1,709 files, 1,428.11 s. Source and test inputs
unchanged by SHA-256 and Git diff. Integrated and verified both
`opponent-watch-manager.js` improvements locally.

- P2 `70e0129` caches one settled surface per nonempty visible tile and
  spotlight. `f5f1838` retains only shapes/styles on pulsing palettes.
  Confirmed new coverage for opacity, locks, reveals, resize, palettes
  and context loss. Reran the scoped command above with CPU 1, 276
  then 277 passed in 23 files. Both passed typecheck and architecture
  fitness. Lint 9 → 8 → 8 inherited issues, new file clean.
- `NODE_OPTIONS="--import=$PWD/renderer-review/pulse.mjs" bash renderer-review/loop.sh pulseBenchA layersFinal pulseField 0 --cases online4,online8 --hz 60,120,400 --scenarios play,fx --warm 5 --seconds 12 --repeats 4`,
  repeat pulseBenchB and `python3 renderer-review/loop-stats.py pulseBenchA pulseBenchB`.
  Forest palette, command-counting canvas. Eight seats at 60 Hz play
  median thread CPU 160.60 → 96.70 µs/frame (−39.8%), p95 358 → 192,
  p99 569 → 335. FX 216.65 → 200.75 (−7.3%), p95 429 → 336,
  p99 625 → 694. 400 Hz FX 95.35 → 82.55 (−13.4%), p95 249 → 174,
  p99 454 → 369. With same preload and cases, `node --single-threaded scripts/bench-board-frames.mjs`
  with `--warm 2 --seconds 6 --repeats 1 --digest`, identical draw
  digests and 5,328 grid draws in 13,920 frames on all three revisions.
  `MODE=mix BLOCKS=6 BATCH=60 node ../renderer-review/tile-life.cjs`
  passed 364 cycles after correcting test instrumentation to accept
  canvas-free caches. 1 document, 14 nodes, 14 listeners, zero retained
  objects under test, 3,859,200 maximum raw bytes, JS heap 1.95 → 2.50 MB.
- `WARM=120 FRAMES=900 ORDER=Trial,Ref,Ref,Trial SCENE=burst taskset -c 4 node ../renderer-review/tiles.cjs ../plates . measure`
  from pulseField, also play/idle and play with SPOT=1 MODE=glow or
  pulse. `node renderer-review/tile-stats.cjs abbaPulseFieldB.log`.
  Chromium 156 software, 1920×1080 DPR 1, seven 14px fields, High,
  1,800 measured frames per side. Solid play JS mean 1.521 → 0.868 ms
  (−43%), p95 4.4 → 1.7, burst 3.645 → 0.996 (−73%), p95 7.6 → 1.7,
  p99 22.3 → 8.2, >2.5 ms 932 → 52. Idle 0.072 → 0.083 and pulse
  1.080 → 1.089 within noise. Burst rAF 57.27 → 57.33, lows 11.37/5.71
  → 11.25/5.00, intervals median 16.7 both, p95 16.8 both, p99 50 → 33.4.
  Concurrent test load and software rasterization. No sustained FPS claim.
  Preliminary forward run abbaStaticFieldA (earlier static trial) also
  reduced solid burst JS 4.112 → 0.721 ms. Do not pool the variants.

Next check startup audio fixes in progress (manifest files unstaged),
recheck simulated Wi-Fi pages, then fixed-clock clears and focus handling.
In scratch, plates reproduces four missed clear/stop cases and divergent
replays with `node ../cadence-review/clock-activation.mjs 271226 1200 1 solo,local,inf`;
fixedClear matches across five rates, awaiting lifecycle checks. Audio
and controls reviewers own scratch patches only. No pending commits by
other owners.

**18:04** Verified checkpoint `592aecf`, then these local commits.
At each integration reran scoped Vitest with `node_modules/.bin/vitest run --maxWorkers=1 --no-cache`,
fitness and a before/after ESLint message comparison. No new lint issues.
Typecheck passed for catalog, Web Audio bootstrap, Hub, focus, fixed timing
and pad timing. Last verified code `ac6db9d`, checkout clean before this update.

- P0 `3f4c6a9` and `00fe0b2`. Two independent startup blockers. A
  never-resolving catalog fetch or body read held manager readiness past
  60 s. Missing or throwing Web Audio prevented play, even muted.
  `music-loader.js` bounds one shared request at 5 s with cancellation,
  starter fallback and retry. `sound-manager.js` closes a partial graph
  and allows another gesture to retry. New unit tests include two waiters,
  late completions and device failure. Manager integration checks in
  scratch used the real main method bodies with disposable services.
- P2 `b0ab052` wires the Infinity filter before dropping the direct output,
  resumes interrupted contexts and releases music collection on cleanup.
  `58bde53` restores gain after timeout (35% preference, previously zero
  on Play), reloads failed media, and handles Odyssey A→B→A during a fade
  (0.0074 instead of 0.6). `d187eb6` keeps a queued pause event in
  MusicTab from starting a new track without the player's consent.
  `4eefe20` silences existing one-shots on Mute or zero, skips silent
  launch/file work and retires workers and cached launch data. No changes
  to recordings. No physical listening test.
- Audio reviewer isolated results `cd audio-verify && bash combine.sh`,
  19 of 112 plus 4 of 9 red on plates, all 121 passed on trial.
  Integration `taskset -c 0 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*sound-manager*,*music-*,*audio*,*song*,*media-session*,*serenity-hub*,*track*,*autoplay*,*unlock*}.test.js`
  372 → 385 → 389 passed across the integrations, plus intermediate
  subsets 126, 130, 135 passed. Browser stress just exercised the 5 s
  fallback on spectator startup. Investigate slower devices and recovery.
- P1 `e358f2d` closes a missed-blur gap in gamepad polling and lets go of
  keyboard/pad repeats on an Electron-only minimize even when the game
  stays live. `1bc8c41` fixes concurrent Back presses dropping P2's piece
  when Settings closes and prevents late results from taking gamepad
  or keyboard focus from a higher sheet. `ac6db9d` uses each loop's
  actual keyboard delta for controller repeats in game.js, local loop
  and online legacy input. Before, a separate 100 ms cap let the pad
  repeat more than the keyboard in solo/local and less online.
- Run `taskset -c 1 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*gamepad*,*game-play-input*,*input-focus*,*keyboard*,*input-controller*,*sheet-input*,*focus-pause*,*blur*,*pause-sheet*,*fixed*input*,*main-settings*,*menu-navigation*,*game-over*,*modal-manager*}.test.js tests/unit/{*local-multiplayer*,*online-fixed*,*das*,*arr-*,*online*input*,*input-hook*,*game-loop*}.test.js`
  474 passed in 40 files, earlier focus subsets 281 and 285 passed.
  From controls-verify `taskset -c 0 node --single-threaded stall.mjs /path/to/checkout`
  9 hold ages × 12 frame times, keyboard/pad pose mismatches solo 54,
  local 54, online hook 34 of 108 each → zero in all three. No wire in
  this fixture. `taskset -c 1 node --single-threaded cycle.mjs /path/to/checkout fixed 2048`
  and variable. Four pads, two keyboard seats, real adapters and modals,
  disposable devices/DOM. 28,672 checks per clock after both focus fixes,
  no pending edges or held inputs, zero blur/visibility listeners after
  cleanup. Earlier plates run leaked five actions every cycle (640 each).
- P1 restricted to opt-in `fixedTick=1`, `cea394c` moves line clears
  from wall-clock continuations to the same per-wave steps already used
  for bots. Applies to single-board and supported all-human local clocks.
  Retires the attempt before draining Odyssey, cancels an abandoned
  board on direct replacement. Four red tests initially, two exit-race
  tests caught stale spawns in the first trial. No change to flag-off
  clocks, rankings or online simulation. `taskset -c 1 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*fixed*tick*,*fixed*mode*,*fixed*clock*,*fixed*input*,*odyssey*session*,*local-multiplayer*,*infinity*,*single-player*,*cascade*,*physics*}.test.js`
  690 passed, 58 files.
- From the checkout, `node ../cadence-review/clock-activation.mjs 271226 1200 1 solo,local,inf`
  uses an identical tick-command tape per mode, actual fixed runners,
  local policy latch and controlled animation clock, independent boards
  without opponent attacks. Absolute script path also works. At 144 Hz
  previous solo ended at 1,856 placements vs 5,729 at 30 Hz, Infinity
  reached 3,160 vs 5,742. Local P1 scores 749572 vs 749559. After,
  all five rates identical per mode. Added a 0–298 ms burst schedule.
  `BURSTS=1 VERIFY=1` on fixedClear, repeat with arguments
  `8088 1200 40`, `0 300 1`, `17 3600 8`, `1006 3600 4`, `1630 1200 12`.
  All 108 executions matched, including every spawn tick, RNG, board
  digest, input disposition, score and conservation check. 33,014 solo,
  52,772 Infinity and 21,482 local placements per schedule over six seeds.

Next trace a round-seven opponent display timeout with per-page frame
counters, rerun browser checks on production, review menu shortcut input
and follow up the stalled catalog fallback. No WIP in the checkout.

**18:08** Verified log `60f7765`. P1 `cb814f4` consumes a successful
Start/View menu toggle before gameplay and latches controls across
focus or reconnect. Before, a simultaneous B issued a hard drop through
both online input hooks in addition to opening Settings/Hub. Held shortcut
buttons could select, close or open the Hub on return. 17 new red tests.
From controls-verify `taskset -c 3 node --single-threaded simul.mjs /path/to/checkout`,
repeat view.mjs with earlyPad/current. No more drop on either clock.
541 passed in 44 suites (previous input command plus
`tests/unit/{*serenity*session*,*serenity*control*,*serenity*pad*,*serenity*input*,*stillfall*pad*,*serenity*hub*}.test.js`).
Typecheck, fitness, scoped lint delta clean. Full immutable-input suite2E
on `cb814f4` started 18:06:15. Do not mix in new code while it runs.

- Repeat the earlier three-page station command with
  `WATCH=1 TRACE_REJECTS=1 MATCHES=8` and final argument `netImpair=badwifi`,
  no layout sweep. staticC on pulseFinal/5192 cold gave 504s and a
  dependency reload followed by 150 s timeout. The snapshot omitted
  playground.html, one of Vite's two optimizer entries. With both entries
  the optimizer found all five missing addons at startup, and a cold run
  did not reload. No Vite change needed. staticD warm missed round 2
  movement. Peer had the host's playing phase while its local loop was
  stopped. Keydown 62.088 s, peer activation 62.261 s. Wait for both
  loops and input bindings in addition to all existing checks from
  staticF. Preserve countdown input policy.
- staticE warmGl/5193 (cold, both entries, through `d187eb6`), CPU 2,4,
  passed eight matches, 18/18 peer locks displayed. Of 752 packets
  58 dropped, 45 reordered, 3 duplicated, 38 reliable resends.
  `cd game-browser/browser && python3 inspect-packets.py staticE staticH`
  classifies all 15 rejects on E as old/reordered/repeated. staticF
  missed one opponent display in match 7. Host lock 136.58 s, peer
  first post-lock full snapshot 141.379. At 143.72 peer replica and
  spectator display had all four cells but peer paint and watcher grid
  still zero. Keep this failure open. Instrumented RAF, presentation,
  paint and long tasks in G/H. Keep the 7 s failure even if it recovers.
- earlyPad (`1bc8c41`), port 5194, staticG at CPU 2,4 displayed all
  18/18 peer locks in eight matches but failed due to one spectator
  songs.json timeout. staticH CPU 1,2,4 passed eight with 18/18,
  820 packets, 81 dropped, 7 duplicated, 54 reordered, 46 reliable
  resends, 37 rejections explained by nonce or sequence. Zero page
  errors, peak PSS 1,597 MiB. `python3 timing-summary.py staticE staticG staticH`.
  Poll-observed median lock-to-peer-view seconds 0.71, 0.68, 0.93.
  Slowest H 2.37 s with only six receiver RAF callbacks. These times
  include SwiftShader and automation overhead.
- Production earlyPad first scratch build missed CREDITS.md. Added the
  four root legal sources to the fixture and rebuilt. `npm run build && npm run check:pages-artifact && npm run check:ip-strings`
  passed (tracked walk fallback outside Git, large chunk warnings,
  main closure 1,385 KB, entry 12 KB). With Xvfb on PATH
  `CPUS=0,3 BUILT=1 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=460 bash game-browser/run.sh ../earlyPad modes actualPadA 5180`
  passed single, Infinity, Serenity breathing, local vs bot, single again.
  Actual keys, resume after hit-stop, five returns, no page errors, peak
  PSS 950 MiB. Inspected board and Infinity minimap screenshots.

Next check DPR 1.5 displayPadA, slow startup, UI delivery timing and
build the before/after comparison. Source and index clean at checkpoint.
Use `../scratch/sb-pass2/controlsA` for current isolated experiments.

**18:20 CET** — 55b20be verified. Last code cb814f4. suite2E on the
unaltered tree still running. All candidates below are isolated under
`../scratch/sb-pass2`, not applied to Git yet.

- **P0** Injecting no Web Audio context at startup in production earlyPad
  now lets you enter Single Player but Space throws on a null
  `sfxPlayer.playDrop` before lock. Waiting for the first lock timed out
  at 60 s and gravity also failed. Reproduce in the QA directory with
  `CPUS=2,4 BUILT=1 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=195 CASE=missing bash game-browser/run.sh ../earlyPad audio-boot absentPadA 5178`.
  stableSfx puts the sound player behind the existing device gate before
  any gesture. 4 red → all 7 green in sound-manager-context-resume, 390
  audio tests passed, fitness and lint delta clean. In the dev build
  (`BUILT=0`, ../stableSfx), missing and denied both passed the actual
  lock, Hub and catalog with zero page errors, no audio context.
- **P1** Held songs.json on first boot (same command CASE=slow).
  slowPadA showed just Forest after the connection returned and Music
  opened, one request instead of two. A selected owned track playing via
  the bundled URL also failed the audible identity check, leading to
  needless replay attempts. Isolated partialSong reproduced 1/5 failing.
  First broader run lacked two fixture inputs. Restored generate-songs.js
  and old-songs link, 390/390 passed and no lint delta. retrySong has a
  separate on-demand retry for the failed manifest. 5 red → 18 passing
  in music-tab-lifecycle + sound-manager-track-initialization, wider checks pending.
- **P1** SessionWire on cb814f4 reproduced a premature render before GO
  and a stale opponent tile after a reliable repair without a following
  live frame. The board contained four cells, the tile zero for both
  player and spectator. Reviewing the isolated liveTile acceptance event
  patch, plus a separate case where a live delta overtakes a repair.
- `npm run build && npm run check:pages-artifact && npm run check:ip-strings`
  passed in launchRef (9950a30 code) and controlsA. 2468 → 2469 modules,
  12 KB entry closure both, main closure 1,381 → 1,386 KB. Outside Git
  the IP check uses its file walk. Production
  `CPUS=0,4 BUILT=1 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=460 DPR=1.5 bash game-browser/run.sh ../earlyPad display displayPadA 5180`
  passed four fullscreen changes, Infinity minimap backing store checks
  (800×480 → 430×780 → 960×540 → 800×480), pause, drag, release, input
  and exit. 129.66 s, peak browser PSS 979 MiB, zero page errors.
  Screenshots nonetheless revealed clipped Height and progress in portrait.
  **P2** hud.cjs reproduced at 320×568, 430×780 and other sizes, with an
  additional score overflow for eight digits. The board itself ran below
  the viewport at 568×320 and 640×360. Testing compact styles in memory.

Next finish isolated browser and multiplayer gates, keep source unchanged
until suite2E ends, then integrate stableSfx, liveTile, partialSong,
retrySong and the verified HUD changes as individual commits.

**18:32 CET** — 38ef6af verified, last code cb814f4. Stable source
and empty index at check. suite2E, wireView/Back and the isolated
preloadMix production build are in progress. No code copied to Git yet.

- Against controlsA the first accepted-snapshot patch in liveTile passed
  2,414 tests in 159 files. Added two tests for a smaller accepted repair
  sequence after a host or epoch change. Both initially showed 100 rather
  than the new score 200. Scoped comparisons in liveTile2 fixed both,
  then corrected four ESLint formatting findings in liveTile3. 2,416
  tests passed, architecture fitness and lint delta clean.
  `bash fixture.sh raceTile2 liveTile2 && export QA_CPU=0 && bash race.sh raceTile2 && cd raceTile2/soak && bash partition.sh game && V2=1 bash run.sh epoch.test.js && bash red.sh`
  passed 17 attack offsets, 20 partition cases, 84 migration checks and
  17 regressions. Independent simulated endpoints, no live Steam.
- The inverse packet order is also **P1**. A real lock on H0 reached
  both clients, then an earlier transfer rewound four cells to zero.
  liveBack on top of liveTile3 retains one accepted live state and
  reapplies a later playing snapshot only in the same round and tenure
  after exact restoration. Five extra tests including authority changes.
  2,421 passed, fitness and lint delta clean. `npm run typecheck && npm run check:boundaries`
  passed (2,734 modules). Separately watchRecover reproduced a stopped
  RAF after a transient throw and lost pixels on restored stationary
  canvases. 178 related tests passed on the isolated patch. This does
  not establish the cause of the earlier staticF 7 s timeout.
- retrySong passed 396 checks and no new lint. In dev slowPadB and
  offlinePadB each went from one entry to 63 (one owned) after opening
  Music. Two requests each, one expected timeout error in slow and
  two expected resource/fetch errors in offline, no other errors.
  A different failure occurs under CPU pressure. With
  `CPUS=2 BUILT=1 W=800 H=480 Q=Minimal SCALE=0.5 THEME=forest DRIVER_STALL=5400 bash game-browser/run.sh ../earlyPad catalog driverPadA 5178`
  Chromium finished the local download in 26.2 ms, then the JS handler
  ran 9,108 ms after fetch and the timeout fired 5 ms later during the
  body read. Single-track fallback. PRELOAD=1 injection brought the
  same 63 entries through a 9,318 ms startup long task with just one
  request and no errors. Verify actual relative preload in preloadMix.
- portraitTrialC fit all 17 sizes but failed the page-error assertion
  on the catalog timeout. portraitTrialD passed 18 sizes including
  895×432, 160 px of stats scrolling at 568×320, 129 s on SwiftShader
  CPUs 0,4 with no errors. Inspected new screenshots. Trial E tightened
  vertical gaps for Blocks and Lines, extended assertions, and already
  logged the catalog error at one CPU. Check the final build in isolation.
- Rebuilt 237-file standalone kit4, SHA256 checks and shell syntax OK.
  Linked to liveBack. From controls-verify `node --single-threaded cycle.mjs ../current fixed 160`
  and variable each passed with zero remaining listeners. stall.mjs
  reported 0/108 keyboard vs pad mismatches each solo, local and online.

Next integrate after suite2E. Order stableSfx, liveTile3, liveBack,
watchRecover, partialSong (apply its delta only), retrySong, preload
and compact HUD once their production and focused checks pass. Keep
each fix separate. Check wire totals, rerun paired frame comparisons
when idle CPUs are available and continue opponent timing work.

**18:41 CET** — d1495cd and all checkpoints below verified. Clean at
599cf99, last verified code. suite2E on cb814f4 completed 18:34:25.
`taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache` passed 32,957
with 3 skipped, 1,712 files, 1,687.80 s. Source hashes and Git comparison
unchanged during the run. The fixes below came after this suite.

| Commit | Severity and result | Integration checks with Vitest --no-cache --maxWorkers=1 |
| --- | --- | --- |
| e47af9d | P0 Keep the gated SFX player before the device exists. Drops now lock, spawn and resume audio on recovery. | 390 audio, typecheck |
| 1b55eab | P1 Apply the same authority, round and GO decisions to the UI and game. Paint reliable recoveries. | 467 online/session/respawn, typecheck |
| acc9654 | P1 Reapply a later accepted playing frame after exact recovery within that stream. | 353 recovery, migration and sidecar checks |
| ace6e05 | P1 Re-arm the opponent RAF before drawing, cache a successful paint only, invalidate on context restoration. | 184 opponent and spectator checks |
| 5dbb9f4 | P2 Removed the uncalled legacy host refresh and broadcast helpers. Only a test name and a comment referenced them. | 70 render loop and session checks |
| 677adf3 | P1 Put the watcher callback after its existing driver on each start. The four successive samples across a restart had painted 1,1,2,3 as player and blank,1,2,3 as spectator. Both now paint 1,2,3,4 with two RAF handles and none after stop. | 214 render/field, typecheck |
| 82878ce | P1 Spectator retained four cells on a waiting restart despite an empty reset board. Refresh from the reset roster while waiting. | 215 render/field |
| c7cdf69 | P1 Recognize a selected bundled URL outside an incomplete catalog. | 391 audio |
| f459e56 | P1 Retry an offline catalog when opening Music without replaying, replacing controls or changing grants. | 396 audio |
| ba7374c | P1 Arm the shared 5 s manifest timeout on the next turn. | 397 audio |
| 599cf99 | P2 Fit Infinity labels, bar and long numbers to the strip. Keep the floor, primary counters and lower records accessible in short landscape windows. | 368 Infinity, Keystone, single-player, sizing and wheel |

Fitness passed after each, no added ESLint findings on the JS scopes.
The first retrySong patch preflight detected two earlier sound manager
fixes already present and left Git intact. Verified files against c7cdf69
and transferred the combined source, reviewing only the new delta.

- `bash wire.sh wireView controlsA 0 && bash wire.sh wireBack liveBack 0 && node wires.cjs wireView wireBack`.
  Each 42 simulated games with 28 rematches, 186/186 result views agreed,
  1,528 attacks, 373 deaths, 17,280,153 recovery bytes. Both had
  127,168 summed player-ms of recovery pauses, 3/42 games over one
  second. No improvement or regression in that aggregate.
- The preload experiment in preloadMix passed a synthetic driver stall
  but failed on another genuine synchronous startup in portraitMix.
  All 18 geometries passed, page-error gate failed. Discarded the preload
  approach. activeWait first harness pointed lint at a CPU ID as a
  directory. Corrected and reran, 397 pass, zero lint on both files.
  activeReady production (`npm run build && npm run check:pages-artifact && npm run check:ip-strings`
  using scratch walk) has all audio and compact HUD changes, online
  through ace6e05. No preload. Same catalog command as driverPadA gave
  driverPadD/E/F 63 entries with one request each and zero errors through
  8,198 / 7,531 / 7,900 ms main thread stalls. Four production audio-boot
  runs on CPUs 2,3 passed slow, offline, denied and missing. Timeout and
  offline still logged the intentional error and recovered on opening Music.
- Single-core portraitTrialE reached 8 sizes then timed out at 340 s.
  `CPUS=0,4 BUILT=1 W=800 H=480 Q=Minimal SCALE=0.5 SHOTS=1 TO=340 bash game-browser/run.sh ../activeReady hud portraitReady 5180`
  passed all 18 sizes including long labels and a 138 px wheel scroll
  without pausing. 163.82 s, peak PSS 854 MiB, zero page errors. Inspected
  the new 480×375 and 568×320 screenshots.

Next compare paired production trials on CPU 0,4, check the fresh
orderedHUD snapshot in three real pages with impaired mock links and
rerun adversarial network and device scenarios. Local rounds review
is scratch only. Keep the 21:01:28 final verification reservation.

**18:50 CET** — 7fc66b1 verified. Two local P1 fixes on the same
branch. Verified each commit and short status, clean at 777bf1c.

- e077f7b. On 599cf99, all seven new or expanded result cases failed.
  A line had already scored 325 when P1 reached 1,000. P2's deferred
  perfect clear raised that to 1,700 after P1 had won. Replay, legacy
  and fixed physics are covered. Quitting while a wave ran could also
  send effects, remove a replacement bot, show old results or clear the
  next victory banner. LocalMultiplayerMode.js and local-multiplayer-loop.js
  now freeze the deciding scores and clock before the animation, revoke
  pending lock callbacks on exit, capture promises before draining and
  retire bots before yielding. The result and banner check the match
  generation again. Ordinary between-round cascades still settle. Infinity
  keeps its existing wait for simultaneous top-outs before deciding.
  `taskset -c 1 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{local-multiplayer-match-rules,local-multiplayer-loop-ownership,local-ffa-respawn,local-multiplayer-fixed-mode,local-multiplayer-infinity}.test.js`
  passed 143/143. Typecheck and architecture fitness passed. First trial
  had one new max-len diagnostic in a test. Shortened the title and
  rechecked, same 22 lint messages as before across the four files.
- 777bf1c. In the new 3-player test, tick 12 blocked P1's spawn before
  P2's clear settled. The attack still targeted P1 because isAlive was
  updated at the end of the tick. Frags [0,1,0] became [0,0,0].
  multi-player-state.js also checks isGameOver. P3 still receives garbage.
  `taskset -c 1 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{local-multiplayer-fixed-mode,local-attack-scaling,odyssey-bot-round-attribution,odyssey-bot-match,versus-rules,versus-attack-modes}.test.js`
  passed 137/137. Fitness passed, lint unchanged (six messages).
- Scratch only. The first production pair set prodOne (8 s warm-up)
  saw 72/72 keys. The first arrow in A2 hit J instead of I before an
  automatic lock. The comparison correctly rejected it. Kept raw timings
  separate. Repeating in reverse order with 10 s warm-up. CPU affinity
  0,4. The container lacks a reaping init, so new QA subprocesses now
  use a private Linux child subreaper to collect orphaned helper exits.

Next validate seatGroup, raceSeats on frozen localTotals (777bf1c),
repeat the production comparison, then run the ordinary score panel
geometry sweep and three-client observer timing. Input after respawn is
under separate scratch review. No work in progress in Git.

**19:02 CET** — 1415374 and the four local commits below verified.
Clean after a10ce08. Three real pages passed all 18 local mock
observations in staticI (8 matches) with 62 drops, 11 duplicates and
37 reordered packets. Page errors 0. On 777bf1c, `python3 observe-delays.py staticI`
shows 9 host / 9 peer / 18 observer samples with receipt-to-paint
console medians 4 / 2 / 1 ms, maxima 12 / 26 / 20 ms. End-to-end view
check median 0.8 s. Additional runs pending. This uses BroadcastChannel
and impaired mock Steam, not a live session. raceSeats passed 17 shifts,
20 partitions, 84 V2 migrated outcomes and 17 regressions. seatGroup
1,498/1,498 passed in 87 files.

- 84aed69 P1. A fixed FFA knockout kept the keyboard's exclusive claim
  across respawn. A gamepad could revive the seat but could not move it.
  Clear the old holds, latches' effects and claim for just that seat in
  local-ffa-respawn, local-multiplayer-fixed-tick, local-multiplayer-loop
  and controls. Four shared-key cases and one two-direction handoff went
  red then green. 499/499 passed, real controllers simulated at the input
  boundary. `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*fixed-input*,*local-multiplayer*,local-*,*keyboard*,*gamepad*,*game-input*,*input-controller*,*controls*}.test.js tests/unit/*showcase-input*.test.js`
- LocalMultiplayerMode.js P1. 6bdfc6a scopes setup failure, rollback and
  cover dismissal to their original start. All three new tests failed
  before, 210/210 green including normal rollback. 6ddba0e fixes boards
  stuck paused after a pause on the draw screen followed by Play Again
  (1 red, 218 green). a10ce08 recovers if the new loop fails to start,
  by reusing the guarded rollback without rebuilding boards on success.
  Injected a throwing second loop. Previously still running with no loop,
  now returns to setup with a reason. 219/219 passed. Commands in order,
  from `taskset -c 0 node_modules/.bin/vitest run --no-cache --maxWorkers=1`,
  use `tests/unit/{local-multiplayer-*,local-ffa-respawn,local-match-end-overlay,*cinematic-loading*}.test.js` then
  `tests/unit/{local-multiplayer-*,local-ffa-respawn,local-match-end-overlay,phaser-core-presentation}.test.js` (last run CPU 3).
  Fitness and scoped ESLint comparisons passed on all four commits.
  Typecheck passed after 84aed69 and 6bdfc6a.

### Production frame comparison

Disposable Chromium 156.0.8078.79 on Xvfb, ANGLE Vulkan SwiftShader.
Vite preview of launchRef (9950a30) and activeReady (18:41 notes).
High, 640×360 DPR 1 scale 1, 400×800 board, 60 FPS cap, isolated Phaser
with background suspended. Same keyboard schedule and seed 20261227.
`WARM=10 REVERSE=1 CPUS=0,4 bash game-browser/pairs.sh prodTwo launchRef activeReady`
then `WARM=10 CPUS=0,4 bash game-browser/pairs.sh prodThree launchRef activeReady`.
`cd game-browser/browser && python3 compare.py prodTwo prodThree`.
Four runs each, 48 s measured per run. All 144 inputs observed, same
piece and action sequence throughout, wall-clock gravity timing varied.
All reported ranges overlap. No meaningful speed change established.

| Median of runs | Before | After | Change |
| --- | ---: | ---: | ---: |
| FPS | 57.089 | 57.492 | +0.71% |
| Slowest 1% / 0.1% mean interval as FPS | 11.779 / 5.588 | 12.583 / 6.126 | +6.83% / +9.62% |
| Frame ms p50 / p95 / p99 | 16.7 / 20.05 / 43.95 | 16.7 / 19.30 / 44.75 | 0 / −3.74% / +1.82% |
| Frames above 33.34 / 50 / 100 ms | 38 / 23.5 / 6.5 | 32.5 / 23 / 8 | −14.47% / −2.13% / +23.08% |
| Key to rendered update p50 / p95 ms | 11.075 / 56.25 | 9.575 / 55.35 | −13.54% / −1.60% |
| Board JS p50 / p95 ms | 0.3 / 1.4 | 0.3 / 1.5 | 0 / +7.14% |
| CDP task duration ms | 6599 | 6731 | +2.01% |
| Draw calls / frame | 1.123 | 1.124 | +0.08% |
| Heap delta / end process PSS MiB | 2.013 / 576 | 1.942 / 582 | −3.54% / +1.04% |
| Menu / selection to active ms | 6522 / 8597 | 6209 / 8792 | −4.78% / +2.26% |

No GPU timer. Background work pinned to other CPUs on a shared VM.
Worst individual frame 369 ms. No desktop FPS inference.

Next P0 Odyssey. Reproduced a cached level 1 overwriting level 2 and
43,750 points if deactivated before load. Disposable localStorage in
odyssey-mode-level-entry, three red checks. A separate real visit writes
twice. Scratch fixes and regressions in progress. Cursor cleanup three
red then green in isolation. Ledger baseline clips at eight of 18 sizes
including long scores. One production trace and compact CSS trial queued.
Keep 21:01:28 for the final hour.

**19:18 CET** — Verified ac2e6df and all eight local changes below.
Integration checks use `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1`
plus the paths below, architecture fitness and an ESLint comparison on
changed files. No new diagnostics. No rule or assertion relaxations.

- P0 dd460a3 scopes Odyssey map callbacks and writes to the visit that
  loaded the save. An exit during audio setup no longer rolls the disposable
  level 2 / 43,750 save back to level 1. Old success or error callbacks
  cannot replace the next map. Three failing cases to 139 passes.
  P2 61bb7eb removes the second normal write on departure and preserves
  a retry on failure. One red case plus a retry control, 141 passes.
  `tests/unit/{odyssey-mode-level-entry,odyssey-fixed-tick-mode,odyssey-return-cancellation,odyssey-state*,*odyssey*save*,*odyssey*persistence*}.test.js`. Typecheck passed.
- P1 3614497 stops Serenity cursor timers/listeners on stop and keeps
  settings and the Hub usable after 3s of inactivity. Three failures, 66
  targeted passes and 927 in the isolated `tests/unit/{serenity-*,*game-mode-manager*,*drift*,*breathing*}.test.js`.
  P2 22a9fc5 defers an automatic guide while paused during load and
  preserves resume intent on duplicate pauses. Two failures, then 68 passes
  on CPU 1. `tests/unit/{serenity-breathing-session-input,serenity-mode-keys,serenity-mode-drift,*serenity-mode*}.test.js`.
- P1 48c0624 stops Local time limits from expiring during theme setup
  and paused countdowns. A 61s pause ended a 1min match. Pausing an
  animation with 1s left showed Last round and 60,500 ms instead of
  59,000 ms on team and versus HUDs. Three clock and two HUD regressions
  red then green. 239 passes and typecheck.
  `tests/unit/{local-multiplayer-*,local-ffa-respawn,local-match-end-overlay,phaser-core-presentation}.test.js tests/unit/local-versus-hud.test.js`.
- P1 5f15804 scopes GameModeManager lazy imports to the latest selection
  and shares teardown of a departing board. Five red tests then 46 passes,
  typecheck, `tests/unit/{game-mode-manager*,odyssey-board-dispose-lifecycle,main*mode*,*mode-transition*,*mode-switc*}.test.js`. Kept the original
  undefined return value after a boolean trial broke that contract.
- P1 1d25029 prevents closing or replacing a replay choice from launching
  the wrong game. Three red then 21 passes. `tests/unit/{demo-browser*,demo*playback*,*replay*view*,main-legacy-loop-retirement}.test.js`.
  P1 2a44670 reserves the menu selection before asynchronous preparation.
  A late activation, load error or startup completion cannot start a
  replacement or dismiss its loading screen. Only the original DOM cover
  is retired on cancellation. Four reproduced races plus theme wait and
  current-error controls. 191 passes and typecheck. New test file clean.
  `tests/unit/{main*,game-mode-manager*,startup-animation-reliability,cinematic-loading-*,theme-collection-integration,display-settings-apply,play-rail,odyssey-reveal-latency}.test.js`.

Repeated the three-client browser scenario on 3614497. staticJ and staticK
each passed 18 checks over eight matches. No page errors, browser peak
1,593 / 1,651 MiB PSS. 122.56 / 106.58s, median view 0.60 / 0.66s.
`python3 observe-delays.py staticE staticF staticG staticH staticI staticJ staticK`
in game-browser/browser. Host, peer, watcher delay medians 4/2/1 and
5/2/1 ms, maxima 14/7/15 and 18/156/10. Peer over 100ms once in the last
27 observations vs 16/34 previously. These are local mock links.

`bash linkwire.sh seatsWire localTotals 1` then `BRIEF=1 node pairs.cjs da dp seatsWire`.
144 simulated matches, 720/720 final seats agreed. Summed barriers 905,408 ms
vs 1,248,496 (−27.48%) and dp 896,592 (+0.98%). Active 830,176 ms,
p95 1,056, p99 1,376, max 2,016 ms, 50/144 matches reached 1s. Prediction
differences 211 row / 107 ack vs 212/108, 5,764 stale, 1,711 recoveries.
`node phase-cost.cjs seatsWire-[0-9]*` matched 1,645/1,652 spans, with
3/38/13/46% of time in readiness, transport to host, host idle and return
through application. 111/111 spans ≥1s at 5/30/27/39% rounded. More work
on late garbage and tail latency. No guessed corrections.

Next check Steam invite teardown. ledgerLongD measured 36/52 sizes failing
before vs 0/52 with a trial solo layout, including transient expanded controls.
Building isolated soloD for a high-DPI run. Production trace analysis and a
stable full suite follow. Last verified code 2a44670, Git clean before log.

**19:28 CET** — 23dc64f verified. Latest verified code 596aed1.
Two clean checkpoints and no uncommitted source. Vitest running unchanged.

- P1 429a466 in steam-invite-manager.js and its lifecycle tests. Three
  failing cases on overlapping join and match-end callbacks, double
  accept and choosing another game before online imports. Guard the
  active mode and keep later invitations queued during a join. Includes
  failed-join recovery. `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*invite*,*steam*,*game-mode-manager*,main-mode-selection,online-multiplayer-*}.test.js`
  passed 905. Fitness passed, four old lint findings. Mock events only.
- P2 596aed1 fixes the solo ledger, play rail and preview overlap without
  changing Infinity, Odyssey or Stillfall rules. In keystone-solo.css the
  minimum well height clipped short windows and the portrait strip kept
  the narrow well width. Production soloD with this stylesheet passed
  build, artifact, IP gate (source-root fallback), 52/52 DPR 2 sizes
  including scores of 12,345,678 and PPM 123,456. Reviewed screenshots.
  Also passed all 18 sizes with the background running at DPR 1 and
  normal pace, 103.09s, peak browser PSS 896 MiB. No page errors.
  `EDGES=1 CPUS=2,4 BUILT=1 W=800 H=480 Q=Minimal THEME=forest SCALE=0.5 SHOTS=1 TO=345 DPR=2 bash game-browser/run.sh ../soloD ledger ledgerAtScale 5180`
  or omit EDGES, DPR=1 and use ledgerFull. Earlier trial 36 failed to
  zero at DPR 1 with the same edge sweep. `taskset -c 3 node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{*infinity*,*keystone*,*single-player*,board-fill-layout,*wheel-routing*}.test.js`
  passed 368. Fitness passed.
- suite2F started 19:20:19 on 596aed1, source, tests, scripts, Electron
  and styles checksummed. `taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache`.
  Preserve this tree through completion. Frozen steadyPeak, CPU 0,
  racePeak 17/17 offsets, 20/20 partitions, 84/84 migration outcomes,
  17/17 regressions with the same fixture commands as raceTile2.
- `python3 trace-gaps.py framePressures --full` in game-browser/browser.
  Instrumented 40s, High, 640×360, seed 20261227, cap 60, theme suspended,
  2,255 board frames, 56.36 FPS, p99 57.5 ms, 28 gaps >50ms, nine >100ms.
  20/28 overlapped a Chromium GPU process task over 50ms, 11/28 a long
  renderer task, 1/28 memory sampling. Nine long renderer tasks took
  596.5 ms wall / 188.4 thread CPU, 22 GPU process tasks 1,671.1 / 118.8.
  SwiftShader, no GPU timer. Correlation only. No 1.6–2.7s app timer fired
  during measurement. Do not equate GPU process elapsed time with GPU load.

In scratch, restCursor stops an indefinite 120ms idle timer. Three failures
then 209 passes, no lint. Browser test queued after the 48-round peakWatch.
overtook tests a reliable attack overtaken by a delta. A first experiment
delayed a reliable packet past a reliable keyframe and was rightly rejected
by transport sequence checks. Within the actual 250ms keyframe interval
the new seven-case regression failed once before, passed seven afterward.
Three extra negative controls pass. Broad test 214 green, three new line
length warnings fixed in scratch. Wider checks underway. aheadPairs runs
eight link seeds on the fixed candidate. Keep changes isolated until the
suite finishes. Next assess retained memory, rejected attack cases, package
the offline tools and continue load testing.

**19:43** Verified 8de99e0, code 596aed1, clean. suite2F still running
against a frozen source tree. Separate trials outside Git. Two confirmed
regressions in the suite so far, each reproduced alone. Odyssey map settings
disposal moved past a source contract in dd460a3. earlyCut moves input
and settings removal forward and tests the listener state while shutdown
is pending. 233 passes, same 27 lint findings. Hub activation without a
sound manager threw on the retry path added in f459e56. safeTab guards
that call. 571 passes with hub-scenes included, same four lint findings.
First isolated rerun lacked generate-songs.js. Copied the existing helper
to the trial and reran all 35 files. Keep the existing assertions.

P0 startup. Chromium 156 production with Permissions-Policy gamepad=()
exposed getGamepads but threw SecurityError from checkConnectedGamepads.
noPadBefore hit three console errors and no menu within 65s. Five new test
failures. padPolicy guards access at initialization, polling, intro and
binding capture and releases held inputs. gpLarge2 passed 486 plus fitness,
type and lint comparison. Built with artifact and IP checks in scratch.
padGateBlocked and padGateAllowed reached menu in 22.10 and 12.88 seconds
and moved x4 to x3 using keyboard with zero errors. 800×480 Minimal forest
software graphics under load. No physical device. Resting cursor probe
pointerWarm still saw 2/1/1 callbacks after fixed wall delays in game, hidden
and after drag, including a sample taken before the fade. Compare production
builds after actual fade, motion and particles finish. Keep zero callbacks
and wake assertions. Portable kit6 storage, controls and 17 offset checks
passed. New tools pending packaging.

peakWatch dev Chrome localhost badwifi, host/peer/spectator, seed 517564
incrementing, heavy theme paused, SwiftShader, two cores. 48 rounds in
745.09s, 98/98 remote updates observed. 5,035 scheduled, 451 dropped, 26
duplicates, 279 reordered, 238 reliable retries. 128 rejections explained
by round nonce or late/repeat sequence. No codec or send failures. Driver
observed median 1.17s, max 4.38s at round 13 with only one animation frame
at each endpoint. Instrument exact input, snapshot and paint times next.
Peak PSS 1568 MiB. Collected PSS rounds 2→48 1485→1396 MiB, listeners
734/720/695 stable, three documents per page, nodes 9104→9104, 9176→9138,
9176→9219. Collected JS heap MiB 48.405→50.369, 47.532→48.849, 46.450→46.360.
See game-browser/browser retained.py, timing-summary.py and inspect-packets.py.

overtook passed 217 related checks and type/fitness, scoped lint 1→0.
bash edge/overtake.sh ctrlPass steadyPeak 0 and EXACT=1 bash edge/overtake.sh
liftPass overtook 0, protocols 1 and 2, four seeds, 155/190ms delay. Correct
final wells in both. Barriers 64→32. All 32 matching notices avoided a pause.
All 32 missing or wrong masks still invoked recovery. Broader aheadPairs
pending. Next checksum suite2F, integrate the isolated fixes individually,
rerun multiplayer and the full suite, then continue performance trials.

**19:55** Verified 2edb025 and the following checkpoints. suite2F on
596aed1 ended 19:47:13, same test command as suite2E. 1,711 green files,
two failed. 33,029 passes, three skips, two failures in 1,612.68 s.
Checksums and source diff verified unchanged. Both failures were the ones
above. Neither test was relaxed. Scoped Vitest runs below used one worker,
no cache. Each fitness and lint comparison passed, no new findings.

| Commit | Outcome on branch |
| --- | --- |
| b7dda62 | P1 retire map callbacks before board teardown, 233 checks including delayed stop |
| 7bdcf0c | P1 Hub music activation guard, 571 audio/Hub checks |
| b5606b3 | P0 browser gamepad access, 486 controller/settings, type check and new helper lint |
| 3da2b0f | P2 cursor fade, 212 tests. Production cursor-sleep after real effect drain observed 6/1/1/0→0/0/0/0 idle callbacks across menu, game, disabled and post-drag. All wake checks passed. |
| a2d0b4c | P2 8–40ms frame clamp made click effects expire early at high refresh or survive for seconds at low refresh. Use actual age per effect. Five failing cases then 217 passes, 2.5/5/20/100ms frames and 3s pause. Four new test formatting errors fixed. |
| 7fb8448 | P1 verify delayed attack against both authoritative boards and a detached simulation. Extra injected agreement caught the first candidate reusing an old notice after consensus. Clear pending evidence on agreement or exact repair. 11 focused, 218 related and 2,450 multiplayer checks, type check, all 64 overtake cases passed. |
| 86fca16 | P0 blocked WebGL startup could disconnect both players or award a false win. One bounded 2s allowance during a locally stalled countdown. Heartbeats still go out. Explicit departures immediate, truly lost link timed out by 3s after resume. Two reproductions then 425 passes including a 37s fake stall and explicit leave. Type check passed. |

raceAfterLift and raceLoad (QA_CPU=1) each passed the 17 offsets, all
20 partitions, 84 v2 host migration and 17 former failures. aheadPairs
on the first notice candidate vs seatsWire over 144 games, 720 result
views agreed for each. Summed pause ms 905,408→886,448, active ms
830,176→818,304, median 464→496 and p95 1,056→1,072. Different adaptive
inputs, mixed changes. Repeat dualPairs on the committed fix still running.

TRANSFER=1 MATCHES=8 station, 18 drops per run. phaseViews badwifi H→P
median key to visible canvas draw 1,467.4 ms, receive to view 684.6 ms,
view to paint 7.2 ms. phaseDirect2 local unmodified link 661.2, 284.0,
8.2 ms but one 7,579.8 ms key to paint. Software graphics stalls remain.
First clean attempt phaseDirect had a 37.2/37.6s task in the two windows
entering Phaser. Host removed P before its queued ready arrived. Reproduced
by blocking sync loopback XHR on the first WebGL context of each player
(LOAD_STALL_MS=17500, MATCHES=2). hbReplayRed removed P and falsely won.
hbReplayGuard passed both rounds, 6/6 boards and 12 remote draws including
spectator, zero page or validation errors. 37s real-time repeat underway.
No inference about one slow remote PC or live Steam.

Stillfall in scratch. Two failures when a restart republished the puzzle
synchronously and when access to a pad was denied. 256 restarts took
66,048 pad reads and left 256 callbacks after exit. stillPad4 used 512
and left none. 10,000 restarts 20,000 reads, one loop, zero after exit.
Next finish Stillfall checks and transfer. Then freeze for full tests,
production verification, load and impaired-link follow-ups and QA packaging.

**20:12** Verified c907752 and code 908a8ee. Stillfall restart had
a second poll queued after the puzzle changed under the first callback.
Two regressions, 91 related tests, typecheck, fitness and lint comparison
(13 unchanged). 828 in the earlier trial exposed one new long line in
lint, corrected. Reproduce in QA with
`node controls-verify/puzzle.mjs ../current fixed 10000`. Confirmed one
poll at peak and none after leaving. Clean index and working tree before
this update. Production scratch build and artifact and IP checks passed
on 908a8ee, using file traversal in the scratch tree. The idle pointer
test again ended without any particles, trail or redraw work.

- hbReplayLong, LOAD_STALL_MS=37000, three games on the same connection,
  8/8 boards and 16 remote paints including watcher, no validation errors.
  `BRIEF=1 node pairs.cjs da seatsWire newGuard` on 7fb8448, eight seeds
  and 144 matches, all 720 results agree. Active frozen player ms 1,166,608
  to 818,304, 2,396 to 1,664 repairs. 1,869 late lifts vs 1,764 in
  seatsWire. Adaptive bot paths differ, full board parity remains open.
- suite2G on frozen 908a8ee from 19:57:16 still running. Rainbow Terraces
  512² bake missed 300 ms under load (415 ms whole test). Three fresh
  single-worker repeats of that file in loadStable passed all 33 each,
  bake tests 58/69/83 ms. Leave threshold intact. prodFour/Five
  comparison rejected, first key landed on J in two runs and I in six.
  Retrying both orders with 12s warm-up.
- Isolated branches of the experiment only, not yet in Git. Signed one-hour
  corrections during play reproduced snapshot starvation, false departures,
  no elections and early and late respawns. timingFrames 6 failures now pass
  (25 focused, 488 related), liveTiming 4 fixed (887 related), lateRevive
  2 fixed (423 related). `bash edge/clock-stream.sh shifted current 2`,
  seeds 517564 and 8088, two wire versions, 600 updates per case. Control
  lost freshness in 8/12 cases, 4,112 stale of 14,400 observations. liveTiming
  all current. First harness counted the initial spawn as a drop, corrected
  to check 7 pieces, 24 settled cells and exact grids. raceElapsed passed
  17 offsets, 20 partitions, 84 v2 and 17 regressions. wireElapsed 42 games
  with 28 rematches, 186/186 outcomes, 41 row and 21 ack differences.
- clockGoal fixed six timed victory and snapshot failures. 816 related
  passes, then 9 focused with the added delayed repair and promoted-host
  rematch tests, typecheck, fitness and lint. Race, wire and extended
  checks queued. Kit7 failed assembly because puzzle.mjs already accepts
  current. Retrying as kit8. Next finish full run, verify hashes then
  transfer and recheck timingFrames, liveTiming, lateRevive and clockGoal
  in that order. Investigating board fallback and hot potato clocks.

**20:24** Confirmed db82e2d and 908a8ee, working tree still clean and
source frozen for suite2G. hashSuiteG queued to verify the original file
manifest even if one failure remains. kit8Checks passed package checksums,
setup, 10,000 Stillfall restarts, exact lift ordering and all 12 clock runs.

- clockGoal passed raceGoal (17/20/84/17 as above) and wireGoal (42
  matches, 186 agreed results, same row and ack differences). longV in
  progress. For all following candidates the base is the preceding one,
  including the earlier four candidates identified at 20:12.
- frameClock, fallback sends with RAF stopped and legacy local lock holds.
  Four ±1h failures reproduced. First fixture tried to lower a predicted
  score, corrected to use a higher host value so the test isolates the
  250 ms hold. All 175 checks passed.
- potatoTick, five failures. The host could give a player the potato
  immediately or stall. A tick could also charge the next turn for time
  before the previous pass. Monotonic timer, keep fractional remainder
  out of the packet, same 2s wait. Fixed and variable timing, 296 passed.
- hudClock, peer painted the older grid after receiving both snapshots.
  The two standings writers also stopped refreshing or ran too often
  and network stats reported an impossible arrival rate. Five cases
  reproduced. 161 passed. Two test formatting findings corrected and
  22 focused passes. localClock, a 45s match read 0 or 3,645s and a
  knocked-out seat could miss the 1s boundary. Four failures then 229
  passes, no new lint issues. shiftPrior control with negative host
  jump passed both rounds and 6/6 boards in a browser. This scenario
  alone does not establish a fix. Independent standings check queued.
- loadClock. P0 shared loading cover could hold input for an hour when
  wall time moved back 1h. Also affected Local Versus and Odyssey
  pre-reveal waits. Reproduced 4 failures, 2 controls, then all six
  passed with page elapsed time including zero. Initial test needed the
  standard board-juice mock for the @utils alias. Related checks running.

Production compare for 9950a30 vs 908a8ee, same conditions as 19:02 but
12s warm-up, ABBA prodSix then BAAB prodSeven, CPUs 0,4 concurrent with
full suite. All 144 input observations and signatures agree. Every range
overlapped. FPS 53.629 → 53.801 (+0.32%), lows 6.952/3.536 → 7.685/3.687
(+10.55/+4.26%). Frame ms p50/95/99 16.7/25.85/63.1 → 16.7/27.55/67.2
(0/+6.58/+6.50%). Over 50 ms 29.5 → 36.5 (+23.73%). Key-to-draw p95
64.55 → 72.7 ms (+12.63%). CPU task time 9,320 → 8,204 ms (−11.98%).
End PSS 580 → 578.5 MiB. No reliable speedup. Repeat with
`WARM=12 CPUS=0,4 bash game-browser/pairs.sh prodSix control current`
and `WARM=12 CPUS=0,4 REVERSE=1 bash game-browser/pairs.sh prodSeven control current`
then `cd game-browser/browser && python3 compare.py prodSix prodSeven`.

Next integrate the nine isolated changes in order, one local checkpoint
per passing set. Recheck all multiplayer and build checks on the final tree.
Regenerate the QA implementation index and kit after the last code commit.

**20:34** 57c05d7 and the following code checkpoints verified on the
task branch with targeted tests, architecture fitness and no added lint
findings. Clean at be58c8a before this update. No pending WIP.

| Commit | Scope | Passing on branch |
| --- | --- | ---: |
| 232a939 | Snapshot, keyframe and intake clocks | 488 |
| e4924d8 | Disconnects and elections, typecheck | 887 |
| 6f07f04 | KO and respawn | 423 |
| 8afd959 | Timed results, age in resync header and rematch, typecheck | 818 |
| 2676089 | Fallback and prediction clocks | 175 |
| 1de234f | Hot Potato wait | 296 |
| aaaac37 | Opponent interpolation, stats and standings, typecheck | 161 |
| 63b9b24 | Local timers, pause and respawn | 229 |
| 2d36d8f | Cover dismissal and pre-reveal, typecheck. One long test name corrected | 287 |
| dd2b533 | Online local time cap. Two minutes could record as 1 or 62, two failures. Typecheck | 122 |
| ecc76d9 | Chat cooldown. Could stay empty or refill at once, two failures. Keep message dates | 96 |
| be58c8a | A 65ms ping displayed as −3,599,935 or 3,600,065 ms. Fixed-origin timestamp, no layout change. Test wrapping corrected, 27 rerun, typecheck | 464 |

- suite2G finished at 20:25:51 on 908a8ee. Source manifest and Git diff
  verified unchanged. 33,060 passed, 3 skipped, 1 timing failure in
  1,713 files. First bake 388.518 ms >300. All three isolated reruns
  passed as above. Keep the final full-suite run free of graphics contention.
- longV (clockGoal) seeds 271226, 782188, 194302, 20:00.012 per match.
  24/24 agreed, unfrozen and stopped. 477/477 transfers completed,
  296 respawns, 158,854 applied inputs and no timers after cleanup.
  Also 3,193 rejected inputs, 268 rejected attack requests and 200
  respawn refusals across deliberate impairments. See extended.sh.
- Browser with CLOCK_STATS=1 CLOCK_JUMP_MS=3600000, two players + watcher.
  shiftPriorHUD on 908a8ee declared a connected peer dead by timeout,
  38.01s into the run and only 0.16s after the host's GO. Both scores
  stopped. shiftPlus on potatoTick had 8/8 boards, three games and a
  correctly discarded old-round ping. shiftWarmHUD on hudClock with
  reversed shifts passed four games, both score timers, 10/10 boards,
  no validation failures or errors. Positive shifts repeating in shiftFullHUD.
- Two attempts in slim test trees, shiftTest and shiftTestHUD, missed
  gameplay and lobby respectively before any shifts. The scratch copies
  lacked playground.html used by Vite's dependency scan. Both reloaded
  during initialization after discovering 5 Three.js addons, and showed
  expensive software rendering stalls. Corrected the scratch copy script.
  Cold optimizer check with both HTML files present had all five up front.
  No Vite configuration change. Next repeat eight network seeds and run
  further stability and verification checks. Final hour 21:01:28 CET.

**20:42** Verified 57801c1, 7e2f98f and bc7b262. No WIP. Tests in
isolated copies use complete HTML files and separate public/styles copies.

- shiftFullHUD passed four more mock browser games with opposing ±1h clock
  changes, 10/10 views, 20 remote draws including spectator, both score
  timers, zero validation failures or page errors. Reproduce in QA with
  WATCH=1 TRACE_REJECTS=1 TRANSFER=1 CLOCK_STATS=1 CLOCK_JUMP_MS=3600000
  MATCHES=4 STATION_DEADLINE_MS=292000 STATION_TO=307
  bash game-browser/run.sh ../current station shiftedBoard 5195.
- Electron loopback (44.9.3) initially stopped after two of five states in
  the smoke case. The test advanced only Date.now. Updated the QA simulator
  to advance both clocks. RUNNER=loop CPUS=0,4 bash ipc/run.sh steadyClock
  check-chrono-fixed verified 3,072/3,072 snapshots, 624 IPC reads per
  protocol. With QUICK=1 REALTIME=1 and real clocks, 256/256 per protocol
  and 52 reads each. Zero drops or errors, mock main relay only.
- Timing repair payload with a JSON object in sentAt could throw before
  validation. Reproduced in online-session-match-clock, moved the check
  ahead of subtraction (7e2f98f). 208 passing, lint destructuring fixed,
  focused 16 and lint rerun passed. safeClock at 7e2f98f passed production
  build, artifact and IP checks (file traversal), raceChrono 17 offsets,
  20/20 partition, 84 v2 elections and 17 regression checks.
- wireChrono on be58c8a, 42 games, 28 rematches, 186/186 results. Frozen
  player-ms 182,960→125,104 (−31.6%), active 168,512→116,576 (−30.8%).
  418→274 pauses, median 416, p95 912, peak 1,648 ms on this candidate.
  20 games ≥500 ms, three ≥1s. Predicted rows and acks at stop differ
  in 41/21 cases. Checking the actual presentation in eyesClock.
- Combined the shifted clocks with netImpair=badwifi on safeClock.
  heldSweep timed out after the peer dropped once in game 1. Pings
  continued. The optional reliable impairment queue kept the old epoch
  deadline for the next send after the clock moved back. Red test missed
  the second pong at 100 ms. bc7b262 uses the session clock for ordering
  and timer delays. 526 tests, typecheck, fitness and lint comparison
  passed (8 inherited). No wire or loss model change. Replaying in
  heldRepair on reviewClock with MEMORY=1 COLLECT=1, MATCHES=12,
  STATION_DEADLINE_MS=516000 STATION_TO=531, plus the options above.
  reviewBuild and eight-seed clockPairs also in progress. Next check
  results and repeat the production comparison before the final hour.

**21:09 CET** Recovered the same machine and local branch. Shell and
desktop access failed around 20:45:25, including 502s and failed session
reconnections. The provider reported a running machine. Retried during
the interruption, reviewed timings and prepared report text. Shell
restored at 21:07:59. No reset, branch change or deadline extension.
No checkout edits over the interval. Confirmed e14960b, the initial
deadlines, clean index, working tree and untracked list, unchanged code
since bc7b262 and the complete reviewClock snapshot. The scratch report
overview survived. No uncommitted code or unresolved Git failures.

- Git diff checks from both 07adf67 and 9950a30 passed. reviewBuild at
  bc7b262 completed build, artifact and IP checks before the interruption.
- Interrupted heldRepair reached the 12th countdown after 11 games. The
  Vite connection was lost at 185.86 s. No final result. eyesClock and
  clockPairs stopped after 12 profiles and seven link seeds respectively.
  The queued kit9Sweep and prodEight/Nine never ran. Preserve those
  incomplete runs separately. Rerunning from fresh names.
- Frozen tree for verification. Full suite suite2H from 21:08 CET on
  bc7b262, taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache, SHA256
  manifest for 5,128 files. Verify it and the Git diff after completion.
  raceFinal passed 17 attack offsets, 20 partition cases, 84 protocol-v2
  migration tests and 17 regressions again. CPU 0 gatesH, buildH and
  finalLinks. CPU 2 finalKitSweep then multiVerified and finalStore.
  Next resume browser rounds and paired production runs after the suite.
  Deadline remains 22:01:28 CET.

**21:22** Verified df7b8f4 and new code 32c683b. Git clean before this
entry. Scratch-only bundle progress-df7b8f4.bundle verified, unpacked,
pack checked and fetched into a disposable local repository with base
objects available. No remote. Check release gates again on the final tree.

- gatesH passed typecheck, architecture fitness, dependency boundaries,
  source lint ceiling (286 errors vs 304, 2,796 warnings, no fatal), IP
  scan and 64 palettes. Perf gate passed self-test and budget shape but
  skipped measured Odyssey budgets for lack of committed idle baselines.
  Earlier winner scope passes unchanged, zero errors and 13 warnings with
  --no-inline-config --report-unused-disable-directives. Two conditional
  r186 tests on r187 plus High-only shader under Minimal explain 3 skips
  in an isolated 23-test rerun. No assertion removed or gate relaxed.
- At bc7b262 buildH passed production build (1m49), closure, pages
  and IP checks with chunk size and mixed import warnings. 1,214 files
  identical to reviewClock. The remaining Vite manifest matched after
  normalizing dependency paths. Verified 5,135 source, test, script,
  Electron, styles and config files against Git. Launch comparison CSS
  in dist matches 9950a30. control links live Electron and public, so
  compare Electron using launchRef. Its two changed files 69→68 ESLint
  errors, no introduced messages, 14 warnings both.
- From the QA kit, 10,000 puzzle restarts, 64 overtake, 12 shifted-clock
  cases and 42 games matched the pre-interruption numbers. Ran
  bash eyes.sh deciding current sweep 2 after bash wire.sh sweep current 2.
  All 42 matches deep-matched, 186 agreed results and 996/996 renderer
  inputs matched visible occupancy and pose on the deciding frame. 530
  internal boards differed by the later confirmation, including 15/42
  host boards, vs 561 internal differences on 9950a30. Poor Wi-Fi frames
  over 1 s old 1,023/1,278,141 → 1,192/1,280,303, p50/95/99 overall peer
  age 144/336/560 ms both. Kit count and mismatch checks reject a removed
  board and an altered pose. No pixel or live Steam inference.
- multiVerified on reviewClock 2,505 passed, two failed in 160 files.
  Rules source pin after timer work and cascade hold in the first
  250 ms of a fresh runtime. Started the replacement run after deliberately
  stopping superseded suite2H (143 at 21:20, manifest and Git diff still
  exact) and three queued browser scripts before they started. No pass
  claimed for 2H. Results above remain valid on the named revision.
- P2 32c683b sets the respawn and three fixture no-lock markers to
  -Infinity like the constructor. Time zero is a valid recent lock. A
  late-join assertion failed with zero, cascade adoption was sensitive
  to runner uptime. Explicit 249/250 ms boundary test. Two formatting
  issues corrected. 67 passed, fitness and no lint increase (44 inherited
  diagnostics). Under ADR-0026 only the time source, hold bookkeeping
  and rounding changed in the pinned rules since 50ae9b3. No new required
  wire field or rules. Updated digest, compatibility stays 19. From scratch
  bash cross.sh compatFinalNew liveGuard P1,P3 1 and compatFinalOld
  liveGuard H0,P2 3 paired two starting clients with two current, v1/v2
  and both host directions. 48 matches, 32 rematches, 192/192 agreement.
  No decode/send failure or leftover timers. Predicted rows differed
  20+20 and acknowledgments 8+4 at cutoff.
- Current suite2I on 32c683b from 21:21:13 CET, taskset -c 1,3,4 npm test
  -- --maxWorkers=3 --no-cache with before/after checksums and Git checks.
  finalLinks, finalStore and finalMatrix remain on bc7b262. Queued rebuild,
  raceI, multiI, heldI and production pairs on corrected code. Next review
  results, lower lint ceiling if independently confirmed and finish handoff.

**21:55 CET.** Reconnected to the original checkout at 21:54:53, after
a second outage starting near 21:25. Both HEAD and clean status retained
at df6d7a8. No live jobs survived. The clock kept running. No extension.
No code edits after 32c683b. No pending index or untracked work on recovery.

- suite2I lost its connection before finishing. No result, no claim of
  a final full-suite pass. Normal run time of 21–28 minutes exceeded the
  remaining six. Before interruption finalStore passed 120 acknowledgments,
  3,840 mapping checks and 8,000 multi-device steps. At 8088 level 40,
  1,200 simulated seconds per schedule, identical hashes per mode across
  30/60/144/240/400 Hz and bursts. 5,713 solo, 2,195 local and 5,717
  Infinity locks per schedule. Only two of the three extended matches
  finished before disconnect, earlier completed runs above.
- Restarted targeted tests, lint, production build and gates at 21:55 on
  32c683b. multiJ reused a scratch label, which released a dependent
  command early and found an existing raceJ directory. Reran separately
  in fresh raceClosingZ and checking actual process exit codes. New
  six-round combined browser run follows. Replaying missing eighth
  network seed. Follow up full tests after recovery.
- Verified fresh QA archive, 266 entries including checksums. Extracted
  without errors, 10,000 restart check passed on latest code. The optional
  lint ceiling change was interrupted before it ran. No limits changed.
  Next save report, reconcile final results, verify bundle and handoff.

**21:59 CET · Final verification.** Verified a82719d, 40d9a7a and
81f64e4. Report in SECOND_PASS_REPORT.md. Latest game and tests
32c683b1a10e83094909aaad11f36d5962342b19. Local branch
codex/serenity-overnight-2026-12-27. No unsaved changes before this
entry. Git history and the offline handoff identify the closing commit.

- Compared both cumulative diffs, 163 files since 9950a30, 335 since
  07adf67. Reviewed individual staged patches, removed assertions and
  replacements, source boundaries and compatibility, checked whitespace,
  tracked IP scan, hashes and recovery. Main stays at 07adf67. No Git
  failures, remaining WIP, pushes, deployments or new rule exceptions.
- On 32c683b the final 160-file multiplayer command in the report passed
  2,508/2,508 in 168.25 s. Confirmed the real process result at 21:57:53.
  raceClosingZ 17/17 offsets, 20/20 partitions, 84/84 migrations and
  17/17 regressions. Confirmed 5,135 files against Git plus suite2I
  manifest, zero differences. No full-game pass on this final revision.
- Final production build 2m14, boot closure, artifact, IP, typecheck,
  architecture, boundaries, CI lint and budget self-test passed. No
  measured Odyssey baseline. Winner scope zero errors, 13 warnings.
  Whole source 286 errors, 2,796 warnings. Left the 304 ceiling intact
  after the interrupted diagnostic comparison. Standard release gate 11
  passed. Strict release gate failed for AppID and privacy contact.
- For bc7b262 ran the missing eighth link seed 7883 in completedLink
  and used seven complete runs on that same frozen revision. In 144
  games all 720 agreed, 1,657/1,664 repairs complete by cutoff. Active
  frozen ms 1,166,608→818,304, 61→49 games ≥1s, 215 predicted grid
  and 108 acknowledgment differences at cutoff. No live Steam.
- closeClockZ, final six games in 151.16 s. WATCH=1 TRACE_REJECTS=1
  TRANSFER=1 CLOCK_STATS=1 CLOCK_JUMP_MS=3600000 MEMORY=1 COLLECT=1
  MATCHES=6 STATION_DEADLINE_MS=348000 STATION_TO=363 CPUS=1,4
  bash game-browser/run.sh ../current station closeClockZ 5195 netImpair=badwifi.
  All 14 views, six standings checks and 28 remote draws including
  watcher. 33 old nonce or sequence rejections accounted for, no page
  errors. Listeners 735/721/696 stable. Software rendering only.
- Fresh extraction of Serenity-Blocks-Second-Pass-2026-12-27.zip on the
  final code repeated 48 mixed-version games, 192/192 agreement, 64
  overtake and 12 clock-stream checks, 120/120 receipts, 3,840 mapping
  checks, 8,000 device steps and 10,000 puzzle restarts. CHANGES.md
  maps 132 implementation checkpoints. See report for commands.
- Outstanding first step after this window is a complete uninterrupted
  game suite, then real Steam, release identity and hardware validation.
  Keep both fixed deadlines. Use git log -1 --oneline, git status --short,
  git diff and git diff --cached on recovery. No tests left running.

### GitHub checkpoint and follow-up verification

**27 December 2026, 22:24 CET.** The owner authorized pushing the existing
task branch before continuing. Started clean at 8293d8b4b9fe784fcaa4f3cefd1ec94f074c8b52
on codex/serenity-overnight-2026-12-27. Pushed that single branch to origin
with no tags. Verified its full SHA with git ls-remote. Remote main was
07adf67062f663e7f3c50d79a8511f5ea3a1430a both before and after the push.
Added just this branch to the single-branch clone's fetch list and checked
the upstream. Both earlier fixed deadlines stand. Later fixes stay local.

- The last verified game commit is 32c683b. Full suite in progress on the
  pushed revision since 22:08:09. Run `taskset -c 1,3 npm test -- --maxWorkers=2 --no-cache`.
  Preserve source and tests through completion. The first wrapper tried
  /usr/bin/time, absent here. Bash time started the actual suite.
- A fresh second-pass QA kit passed checksums, 17 attack offsets, 20
  partitions, 84 migrations, 17 regressions, 42 games and 28 rematches.
  186/186 results agreed, 290/290 transfers, no leftover timers, decode
  failures or failed sends. All 996 displayed board inputs matched the
  deciding frame. 274 freezes, 125,104 player-ms, nine at least 1 s,
  max 1,648 ms. Use the report's smoke, wire, phase-cost and eyes commands.
- Rebuilt with 11 release tests, boot and artifact checks, then packaged
  unsigned Linux x64 using the desktop-package workflow and the verified
  Electron 44.9.3 archive. A broad copy glob also selected absent sparse
  reports. Checked all 5,839 source, test, public, script, desktop and
  build inputs against the checkout. Generated files matched the previous
  build except for dependency paths in the manifest. Builder warned about
  eventemitter3 and @types/node paths. All 1,253 packaged files passed the
  name check. The copied native modules resolved 44 client and 11 relay
  symbols. Xvfb steam:qa-renderer passed four disposable profile checks.
  Strict release still needs an AppID and privacy contact. No live Steam
  client, signing identity, controller or GPU device.
- Ongoing trials in /workspace/scratch/sb-postpush-8293d8b/desktop only.
  Four Ready failures reproduced in online-session-round-delivery.test.js.
  Candidate changes to ffa/lobby-events, presence and join-handshake plus
  the two-peer serialized trace passed 337 checks, then all 28 delivery
  checks including undo and retry. Typecheck and scoped lint passed.
  Wider multiplayer check in mp.log. Next verify the candidate and copy
  those five files after the uninterrupted run. Keep scratch trace.mjs,
  builds and raw logs outside Git.
- The previous scripts/mp-soak.mjs attempted localMpHost before startup
  and accepted an incomplete report. Seven failing fixtures. Cold software
  rendering then blocked the host past the ten-second join timeout. The
  peer left before the host received HELLO. The host later released the
  seat. Testing script-only readiness waits, validation, seeds and peer
  resync timing. Finish the browser and test checks before integration.

**27 December 2026, 22:45 CET.** Follow-up on the same local task branch.
The GitHub backup remains 8293d8b. Each checkpoint was inspected before the
commit and verified with git log -1 --oneline and git status --short.

- d5261ca saved the push verification and pending trials. The 22:08:09 run
  ended at 22:29:53 with exit 0. Uninterrupted on the pushed game sources
  and tests, 1,714 files, 33,124 passed, three skipped, 1,302.04 s.
- 4ba5ac6 (P1) fixes four observed lobby failures. A Ready pressed before
  WELCOME was discarded, a stale roster could undo the last press in a
  duel, and a joining player or spectator saw already-ready seats as idle.
  Hold a single intent for that handshake, echo accepted changes in duels,
  and honor readiness on the first roster. Undo, duplicate acceptance and
  retry covered. Six new tests. The changed two-peer trace now expects the
  extra reliable acknowledgment. No wire format change. Candidate and
  integrated files byte-matched. 339/339 focused, 2,514/2,514 in the
  report's 160-file multiplayer command. No warnings or errors across
  the five changed files with inline ESLint configuration disabled.
- 5f3204a (P2) replaces the fixed wait in scripts/mp-soak.mjs with real
  lobby and play conditions. Validates the seed, client count, render
  progress, board traces and uncaught exceptions. Reports durations for
  completed, cancelled and outstanding input freezes separately. Replayed
  two real recordings with --report. Incomplete fixture now exits 1.
  12/12 Vitest checks and strict scoped ESLint passed. See the report
  for the browser commands and the software graphics limitation.
- 48 mixed-version matches against the pushed sources, 32 rematches,
  both host directions and protocols. 192/192 player results, 312/312
  transfers, zero remaining timers, send or decoder errors. For each
  host direction, 18 row and 14 acknowledgment differences at cutoff.
  In the QA extraction against 32c683b run bash cross.sh lobbyNew current
  P1,P3 0 and bash cross.sh lobbyOld current H0,P2 0.
- QA_CPU=0 bash smoke.sh localChecks again passed 17/20/84/17 cases
  across the four groups. bash wire.sh localSweep current 0 and
  node phase-cost.cjs localSweep matched the pushed run, 186/186 results,
  290/290 transfers, same 274 pauses, 41 row and 21 acknowledgment
  differences. bash eyes.sh localDeciding current localSweep 0 in progress.
- a551954 uses the repository --update scripts for ts-ratchet-check and
  architecture-fitness-check. All 2,943 tracked src paths present. 247
  checked files (was 218), eight lower limits. Both checks passed again.
  Typecheck, boundary scan of 2,670 modules, IP and release gates passed.
  b871d39 reduced the allowed ESLint count using lint-ratchet-check.mjs
  --update. npm run lint:ci confirmed 286 errors, 2,796 warnings, no
  fatal errors. The isolated desktop copy with linked dependencies gave
  289 errors. Used the repeated checkout result. No ESLint rule changes.
- The 22:33:03 run on the game and tests at 5f3204a uses CPU 1,3,4
  with npm test -- --maxWorkers=3 --no-cache --reporter=verbose. One
  intermittent failure so far, missing requestAnimationFrame in r187
  compute compilation. A forced 16 ms node build reproduces it. A timer
  substitute interfered with the timeout test. The browser scheduler
  substitute passed all 16 tests eight times, plus 30 passed and two
  conditional skips in the related set. Tests only, in scratch desktop.
- The unsigned Linux executable reproduced a missing WebGL context,
  a misleading viewport null error and an ineffective generic Restart
  suggestion. GL=none reproduced with --disable-webgl. Software ANGLE
  reached both drops with a frozen paused board after a Forest timeout.
  First runs had Xvfb temporary directory cleanup errors. Isolated the
  Xauthority path. Two failing startup tests now pass in scratch, 374/374
  focused tests after removing unmatched shell globs, typecheck clean,
  no new scoped lint diagnostics. Rebuilding the candidate in desktop.
- Next keep game and test files unchanged through completion of final.log.
  Verify both candidate patches, integrate separately, repeat all tests,
  review the deciding frames and the packaged startup with and without
  WebGL. Scratch at /workspace/scratch/sb-postpush-8293d8b, including
  packaged-smoke.cjs and packed-run.sh. Keep follow-ups local.

**27 December 2026, 23:00 CET.** Last verified gameplay change 102d9b8.
Follow-up verification after checkpoint 79381d7.

- Local deciding-frame run verified 996/996 with all 42 matches reproduced
  and 530 later internal differences. No visible stale, missing or wrong
  piece inputs relative to the frame that decided each result.
- The 5f3204a suite ended at 22:52:32. 33,141 passed, three skipped, one
  failed. 1,167.61 s. The failing async compute test invoked yieldToMain,
  which fell through to requestAnimationFrame in Node. a1555ee provides
  self.scheduler.yield only in this test file. The forced yield and native
  dispatch guard now pass. Run the webgpu-compute-pipeline-async,
  three-r187-compute-pipeline-contract and three-precompile-live-restore
  test files together. 30 passed, two conditional skips. Strict lint clean
  on the changed test. No production scheduler or timing changes.
- 102d9b8 addresses the WebGL startup failure. In Bash run
  `node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{startup*,phaser-*,keystone-ui-guards,boot-*,gpu-*,electron-gpu-*}.test.js`.
  374/374 passed in 24 files. Inline-config-free comparison on the four
  changed files found no new errors or warnings. Existing diagnostics in
  main.js (24 errors and 27 warnings) and renderer.js (4 and 2) remain.
  Strict scan clean on the startup error box and test. 6ef9170 lowered
  the main.js line ceiling to 5,097. Typecheck, architecture checks and
  dependency checks passed on the checkout.
- Rebuilt the candidate, 3 m 14 s with concurrent tests. Source, tests,
  scripts, public and Electron directories matched the integrated branch.
  Boot, artifact, unsigned Linux package and packaged native checks passed.
  Chromium confirmed both failure panels and reloads. Two desktop probes
  attempted Restart under the photosensitivity warning and timed out.
  After waiting for the warning to clear, two probes verified the entry,
  actual reload and focused Restart with WebGL unavailable. ANGLE software
  check passed with the full theme, two drops, pause and resume. Earlier
  single-core timeouts were absent in this two-core run. No FPS claim.
  Removed the generated scratch unpacked executable after testing.
- Additional delayed browser control and candidate, with
  `CHROME=/usr/bin/chromium taskset -c 2 bash early-run.sh /path/to/checkout`
  from the follow-up kit. Same two pages and link seed, 900 ms reliable
  delay. The control recorded the outbound rejection, then both rosters
  false. The candidate recorded one pre-acceptance call and one after
  negotiation, then both true. No page errors in either trial.
- Resolved the three extra scratch ESLint diagnostics. The isolated copy
  omitted three tracked .mjs fixtures in reports/bot-ai-audit-2026-11
  and reports/gravity-bot-rebuild. Replayed both importing test files
  before and after restoring just those files in scratch. Three unresolved
  imports became zero. No checkout fixture or lint configuration changes.
- Current verification began 22:53:08 on 102d9b8. Full command from
  SECOND_PASS_REPORT.md, log complete.log, no cache, same three-worker
  settings. Root build, lint and standard checks in progress. One more
  cold browser probe with themes enabled in sw-cold.log. The strict gate
  again reports the same two store prerequisites. Next collect exits,
  reconcile the report with all failures, verify Git and prepare the
  incremental recovery bundle. No further push.

**27 December 2026, 23:14 CET.** Follow-up verification complete after
cf91c2e. The last game commit is 102d9b89dc814ce170b8f317424bb370dedf30e7.
6ef9170 changed the architecture limit only. Source and tests stayed fixed
for the entire run. The GitHub checkpoint is 8293d8b. Later commits are local.

- `taskset -c 1,3,4 npm test -- --maxWorkers=3 --no-cache --reporter=verbose`
  ran 22:53:08–23:12:49 CET. Exit 0, 1,715/1,715 files, 33,145 passed,
  none failed, three conditional skips, 1,180.16 s. Two skipped checks
  require r186 and the third requires a higher Crystal Cave quality setting.
  All 16 async compute tests passed. In the scratch directory,
  `python3 verify-results.py . --assert` confirmed 2,514 passes in all 160
  multiplayer files from complete.log. The report lists the standalone
  command and matched-seed simulation results.
- `npm run build` passed during the suite in 7 m 17 s. Matched 1,215
  files to the package build after normalizing dependency paths in the
  manifest. Boot closure, Pages artifact, IP, typecheck, architecture,
  boundaries (2,670 modules) and lint ceiling passed. The source scan
  still counts 286 errors and 2,796 warnings. All 11 standard gate tests
  and 64 palettes passed. The performance gate skipped Odyssey measurements
  without idle baselines. Strict release failed for the missing Steam AppID
  and privacy contact. See SECOND_PASS_REPORT.md for commands.
- Running the dev server on port 5198, reproduce the constrained lobby
  case with `node scripts/mp-soak.mjs --base=http://127.0.0.1:5198 --chrome=/usr/bin/chromium --players=2 --seconds=30 --seed=517564 --probeResync --impair="netImpair=badwifi&netSeed=35122" --out="$(mktemp -d)"`.
  Software Chromium with the theme enabled timed out before play.
  The traced repeat saw both players ready, then lost the peer along
  with graphics context errors. Forcing Forest to WebGL still stalled.
  With one CPU and `--extra=noThemeWarm=1` the roster timed out. Adding
  `--suspendTheme` for diagnosis passed with a 388 ms resync. Keep normal
  graphics defaults. Next trace cold lobby admission with native GPUs on
  separate machines and verify real Steam accounts, then repeat strict
  release checks once the store details are available.
- No pending code edits, unresolved Git checkpoint failure or remaining
  WIP. The final documentation commit follows this entry. Use
  `git log -1 --oneline` for its ID and `git status --short --branch` for
  any later work. The incremental bundle uses the GitHub backup as its
  prerequisite. Its companion archive includes the recovery commands,
  tested revisions and QA tools. No merge or additional push.
