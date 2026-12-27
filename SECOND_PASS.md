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
