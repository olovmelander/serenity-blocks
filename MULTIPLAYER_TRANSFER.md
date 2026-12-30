# Multiplayer recovery transfer review

The reported 1,792 ms interruption no longer occurs on its replay.
The longest pause across those three games is now 1,072 ms. Recovery
traffic fell 36.8% over 120 four-player games. Overall frozen time
changed little there and fell 20.9% in a separate 2 Mbps test. Long
pauses remain on some links. See [final results](#final-verification-and-handoff)
and [paired data](#four-seats-40-paired-links-and-120-matches-per-build).

Started 2026-12-29 16:26:27 +01:00 Europe/Stockholm.
Continuing codex/serenity-performance-2026-12-29 at
420f00583bd2f04026bdda468e33c784e1b7d458. Clean index, working
tree and untracked list. No new overnight window. The deadlines in
OVERNIGHT_AUDIT.md are unchanged. Keep commits local.

## Coverage and first action

- Reproduce the 1,792 ms hold on four-player link 251227 and the
  long READY wait on duel link 770383. Compare event and packet times
  with MULTIPLAYER_CASCADE.md. Separate network waits from physics.
- Check whether a client can avoid an unnecessary freeze or get a safe
  recovery sooner. Keep host authority, contiguous input handling,
  reliable recovery, round fences and ADR-0014 capture rules.
- Pending paired simulations, negative cases, migration, rematches,
  regression suite, production checks and handoff. No live Steam or
  gaming hardware available in this session.

First run the unmodified build in independent simulated rooms. Resume
from the latest verified commit and this log.

## 16:33 CET. Reproduction and rejected first attempt

Verified 5599e109. Node 24.22.3 on Linux x64, four CPU quota, fake
clocks with real multiplayer loops and serialized mock transports.
Fresh runs of links 251227 and 770383 matched the previous timing,
board report, transfer, queue and input logs byte for byte.

- 251227 case 4. At 62,824 ms the host acknowledged all 387 inputs
  and showed one extra row from attack 31. P1 still had the Z from
  placement 92. A mismatch led to a freeze at 63,096 ms. The host
  accepted READY after 528 ms, waited 416 ms for a safe world and
  spent 848 ms on delivery. A 10,413-byte packet retried twice and
  the game retry waited behind it. The freeze lasted 1,792 ms.
- 770383 case 10. P1 froze at 282,952 ms. READY took 1,104 ms and
  delivery 272 ms. The host captured immediately after READY.
- In an isolated copy I tested a second snapshot confirming the same
  reliable notice after the host had been one lock behind. On 251227
  it avoided that freeze. Across 60 poor Wi-Fi games the total went
  from 429,072 to 434,096 ms and holds over a second from 26 to 29.
  Rejected this version. No change to the working game.

Next inspect disagreements on an older piece while the last drop is
in flight. Also measure actual encoded recovery sizes. Keep real Steam
delivery separate from simulated packet and CPU costs.

## 16:38 CET. Smaller exact recovery packets

Verified 4860ed62. The host skipped gzip below the 16 KiB chunk
boundary. A new real-session duel test reproduced a plain 8,419-byte
envelope with an accepted offer. The new threshold is 4 KiB with level
3 up to 64 KiB. Preserve the existing offer, size limits, fast setting
on large captures, CRC, exact envelope and uncompressed fallback.

- New test failed before the change. Now 250 tests across 13 files
  pass, including old and new peers, migrations and rematches. ESLint
  on the changed files, typecheck, ratchet and architecture checks pass.
- In the QA kit compare body and gb on 251227, 1217, 53 and 35122
  for cases 4 and 10. Across 24 games all 246 serialized captures,
  game reports, link schedules and input hold spans matched. Sent
  recovery payloads including retries and controls fell from 1,484,061
  to 540,414 bytes in duels and 2,182,565 to 2,000,417 with four seats.
  Excludes transport framing. On 251227 the 10,413-byte chunk became
  9,273 bytes. This simulator assigns delays independently of size.
- On 198 larger bodies the level 1 to 3 comparison raised median
  synchronous encoding from 417 to 465 microseconds and p95 from 648
  to 740. The 48 smaller bodies have a new encode cost. Remeasure
  on the target machine. These figures do not establish Steam latency.

Next tackle the missed row in case 4. A separate experimental delay
for older snapshots reduced total frozen time 7.2% on 20 links but
worsened seven links. Check natural resolution before adopting any wait.

## 16:46 CET. P1 respawn blocked by a stale prediction request

Verified d4078cd8. A 62,777-byte passive download in a four-seat
experiment came from a live mismatch reported just before elimination.
The handoff to passive recovery held the next life behind a transfer
of the eliminated board. The new session test reproduced
`resync_on_the_way` after the one-second respawn delay.

Ignore that specific prediction request only for a confirmed knockout
during free-for-all play. A partition repair still transfers the world.
The test delays a serialized request, verifies both paths and checks
the next life can still enter the live recovery barrier. All 285 tests
in 16 files passed, as did scoped lint, typecheck and both ratchets.
Reproduce with `node_modules/.bin/vitest run tests/unit/ffa-respawn.test.js`.

Next finish paired tests of the caught-up hard drop and bound any
wait for a settled comparison. A skipped-queue repair in isolation
cleared the exact 1,792 ms incident at 62,824 ms but increased total
holds to 445,232 ms on 20 links. No such change in the game yet.

## 16:57 CET. Preserve the final board before respawn

d814dd42 stopped the obsolete transfer, but the six-seat full-fall
test caught a regression. The previous passive recovery had also
masked a stale local knockout. With the O at column 3 the peer retained
eight placements while the host had ten. Live prediction ownership
was incorrectly extending into the eliminated life.

The local player now adopts a settled knockout from ordinary host
snapshots through the existing board and piece stream boundaries.
Do not interrupt either clear or override an active board. The
respawn fence still filters earlier frames. A new session test checks
the grid stays local during physics, matches the host afterward, then
starts empty with the correct piece. The existing column 3 and 4
cases passed unchanged. The expanded run passed 571 tests in 23 files,
typecheck, architecture and type ratchets and scoped lint (12 existing
length warnings). This run includes the pending skipped-queue repair.

Do not use d814dd42 alone. Next checkpoint the independently tested
garbage change, then rerun the paired simulations on the corrected build.

## 16:58 CET. P1 recovery when two locks cross a burst

Verified 0abd9aac. The original host advanced the attack counter
between broadcasts without ever showing a nonempty queue. Preserve
evidence of that lift only on a same-life reliable announcement, one
placement behind, with an unacknowledged hard drop, the same preview
and all holes and colors exposed. A newer frame must acknowledge that
drop. The normal detached replay still verifies the complete board,
piece connectivity, counters, generator cursor and falling path before
making any change. Never enqueue the notice or change the ack.

The new matching-wire case failed on the old code. All seven cases
now pass including a wrong hole, color, soft drop, piece, ack and
preview. Included in the 571-test run. No extra waiting or packets.
The generalized wait and extra READY copy pilots are discarded.
Original 770383 lost both optional READY copies. Its first reliable
READY took 1,095 ms in transport. Do not infer a live network delay
from encoding size. Next repeat all pairs on this checkpoint.

## 17:10 CET. P1 preserving the next attack during a repair

Verified ae4d7519. On its 120 four-seat games, recovery payloads fell
from 26,765,560 to 17,472,898 bytes. The old 1,792 ms hold was gone.
Aggregate active time increased 2.0% (866,976 to 884,256 ms).
The largest remaining pause was 1,728 ms on link 27. In round three
the host had already inserted attack 184 and queued 186. At 354,680 ms
the player discarded evidence of the first attack because the host
queue was nonempty. Capture later waited 1,324 ms for the world to
settle. A controlled pilot verified the lift at 354,680 ms and kept
186 pending. With the final, more complete fix this match also changes
earlier. Check both isolated and unrestricted replays.

Only accept complete bursts with disjoint increasing attack sequences
in this round. Replay the old rows alone on a copy. Keep the new rows
even if the attacks have identical colors and holes. The new session
test saw one unexpected PREPARE before the fix. Nine new cases and
580 tests in 23 files passed, including rotation, drop, migration,
respawn and rematch coverage. Type and architecture gates and scoped
lint passed. The first 2 Mbps harness setup failed on a nonunique
instrumentation point. Fixed before use. Repeat the candidate on the
committed code along with the full regression and production checks.

## 17:22 CET. Paired results on the verified game commit

Verified 64fd81a4fc39fa0dfa3864de51475b782ed307de against 420f0058.
Linux x64 on an AMD EPYC 9V45, Node 24.22.3, 16 ms fake clock,
serialized simulated Wi-Fi, no renderer or warm-up. Each run has three
120-second rounds with the same seeds, network profile, player count,
level and bot policy. Commands and loss draws can diverge after a fix.
Active ms count only live, controllable time with commands frozen,
summed over players. Recovery bytes cover application sends including
controls and retries, excluding transport headers.

- **Link 251227** at level 1, seed 517564. Same initial gap on both
  builds. The new comparison agreed at 62,824 ms, the next drop was
  sent at 62,936 ms, and there was no freeze during 63,096–64,888 ms.
  Across all three games, 39 to 38 holds, 21,456 to 18,464 ms total
  (down 13.9%), 1,792 to 1,072 ms maximum (down 40.2%).
- **Link 27** with earlier history held identical through the mismatch
  in an isolated test. Applied 184 exactly once, left 186 pending
  and avoided the 1,728 ms hold on ae4d7519. Unrestricted link 27
  changed much earlier and got worse against 420f0058. Total active
  ms rose from 19,296 to 28,464 and maximum from 1,152 to 1,344.
- **Duel 770383** at level 9, seed 63581. Total 8,400 to 7,392 ms,
  maximum 1,376 to 976. The new run took a different path. Loss of
  both optional READY copies can still delay the handshake.

### Four seats, 40 paired links and 120 matches per build

| Metric | Starting game | Latest game |
| --- | ---: | ---: |
| Recovery bytes | 26,765,560 | 16,926,894 |
| Active holds | 1,721 | 1,717 |
| Active ms | 866,976 | 864,528 |
| Holds over 1 s | 71 | 67 |
| Median / p95 / p99 / max ms | 432 / 960 / 1,232 / 1,792 | 432 / 960 / 1,264 / 1,680 |
| Inputs / stale / expired | 324,323 / 62 / 13 | 324,189 / 32 / 21 |
| Passive transfers in this run | 47 | 0 |

Bytes fell 36.8%. Time fell 0.28%, within variation. 18 links improved,
21 worsened and one tied. A 10,000-draw paired bootstrap (seed 517564)
gave a mean change of −61 ms per three games, 95% interval −1,444 to
+1,257 ms. Holds over a second rose from 26 to 40 in the first 20
pairs and fell from 45 to 27 on the other 20. Simulated delays in this
test are independent of size. Watch expired placements as well as stale
ones. All 480 final views per build agreed. No send, decode, teardown
or rematch errors. The peer still corrects transient differences.

### Separate 2 Mbps simulation

Add one serialized FIFO per sender, charge all outgoing envelopes before
loss including copies to other players. Exclude lower-level headers and
network retries. Eight paired links per case, 24 matches each way.
All final views agreed. These small samples do not predict Steam latency.

| Metric | Four players | Duel |
| --- | ---: | ---: |
| Recovery bytes | 6,313,491 → 3,565,221 | 3,298,386 → 892,047 |
| Active ms | 221,968 → 175,680 (−20.9%) | 77,072 → 67,440 (−12.5%) |
| Links with less frozen time | 7 of 8 | 5 of 8 |
| Holds over 1 s | 31 → 17 | 3 → 1 |
| p95 ms | 1,056 → 1,008 | 832 → 816 |
| Maximum ms | 1,536 → 1,808 | 1,168 → 1,264 |

**P1 remains.** Both maxima increased under the bandwidth limit.
On four-player link 840341, P1 paused at 347,384 ms. Of 2,064 ms
wall time, 256 overlapped local physics. READY reached the host after
352 ms. All inputs through 400 were applied. Capture waited 1,188 ms,
then delivery took 524 ms. On ordinary link 437, capture waited
1,044 ms of a 1,760 ms pause including 80 ms of physics. Across the
67 long pauses on ordinary links, 1,486 of 1,953 pending host samples
had caught up on input with only other players processing physics.
Samples approximate time spent waiting. Preserve the global
capture fence. Investigate preventing the mismatch before freezing.

The portable QA kit reproduced both remaining pauses from a clean
copy with `bash replay.sh tails`. The two earlier incident checks
use `bash replay.sh incident` and `bash pin27.sh`. The full paired
runs use `bash replay.sh wifi`, `bash replay.sh limited` and
`bash replay.sh codec`. The README gives the setup and all seeds
are in the scripts. A direct file comparison found generated storage
record IDs vary. Timing, packet and game results on 251227 matched
the original measurements after accounting for the storage key.

Passed all 20 partitions, 84 elections, both sets of 17 lifecycle
checks and 48 mixed-version matches with 32 rematches. Both host
directions agreed on all 192 results. Source and release gates passed.
Next finish the build, broad matrix, eight-player soak and full suite.

## 17:35 CET. P1 preserve physical pieces on a confirmed knockout

The first full run started at 20cd64c8. Two unchanged placement tests
failed at 0 and 160 ms delay on 64fd81a4. Both passed on 420f0058.
The score was correct but the packed snapshot in 0abd9aac replaced
11 locked tetrominoes with 44 individual display cells. A new check
also reproduced 198 fragments for one connected garbage slab.

Reuse the promotion path to reconstruct the local pieces after restoring
blind times. The test checks the grouped body after a second snapshot.
All 625 tests in 24 files passed including online-session-placement.
The first edit exceeded the file length limit by one line. Shortened
the comments, kept the baseline unchanged and repeated
the three failing cases, ESLint and architecture. All passed with
12 existing length warnings. Next repeat the simulations, release
gates, production build and full suite. Disregard the initial suite
for final verification because this correction landed during it.

## Final verification and handoff

The last game change is 9c60a0de51b346bc981de498f97ee37268346718.
The final commit updates only this report. Use `git log -1 --oneline`
or LOCAL_HEAD.txt in the QA kit to locate it. No pending edits to game
code. Keep all fixes together. The incremental bundle contains the
branch history from 4153bd41dd366a29ddff1ed5e44b38a60b727ab0.

### Test runs

- The initial full run found two placement failures. It finished with
  33,755 passes and three skips. See the 17:35 correction above.
- The next run on 9c60a0de passed all 3,748 multiplayer checks and
  33,756 tests overall but exited with a worker error. The only test
  missing from the results was high-coast-prepared-session.test.js.
  The memory controller reported one OOM kill. The missing test passed
  alone in 51 seconds with a sampled worker peak of 3,195,212 KiB.
  Removed temporary builds and retried with two workers on the same
  commit. No test, assertion, rule or timeout changed.
- **Full suite passed at 18:28:07 CET on 2026-12-29.** All 1,752 files
  passed in 1,185.18 seconds. 33,757 passing tests, 21 more than the
  starting game. Three existing skips covering two Three.js r186
  fallback cases and Crystal Cave at Minimal. Zero failures or errors.
  Includes all 3,748 checks across 240 multiplayer files with no skips.
  High Coast passed. Both recorded SHAs match the game commit.

### Results on 9c60a0de

- **Four-player freezes and transfers.** Repeated all 120 poor Wi-Fi
  games, the 48 bandwidth-limited games, the controlled link 27 test
  and duel 770383. The 17:22 numbers held. Compared the earlier and
  corrected builds' simulation records. Generated storage IDs and
  session and handshake nonces differed as expected. Input holds,
  recovery sends, final results and sampled boards matched.
- **Compatibility.** Repeated the 20 partitions, 84 elections, two
  sets of 17 timing and lifecycle cases and 48 mixed-version matches.
  All passed. No conflicting winners in either partition direction.
- **Network and modes.** 86 matches across Standard, Blind, Full
  Blind, Hot Potato, cancellation and Survivor. All 410 final results
  agreed, including 28 spectator views. All 50 rematches ran.
  Of 508 transfers, 506 completed on the host. Two stopped at
  shutdown after the client reported completion. No retry exhaustion,
  send or decode failures or timers after cleanup.
- **Board checks.** Across 3,791 comparable boards, 15 local boards
  had advanced one piece. Two of those had spent a pending attack.
  Another 526 samples differed only by zero versus a missing value
  on an unused field, either ticks for a line or holes for Blind.
  There were also 16 stream samples without a current comparison.
  A previous session's counter comparison expected four observations
  at 70,816 ms and failed on the new run. The test condition for that
  extra six-second sample no longer fired there. No difference in
  death counts appeared in the new samples. This does not establish
  a fix for the earlier observation.
- **Presentation.** The 42-game sweep included in the 86 checked 996
  final boards against the deciding frame. All matched. In 566 cases
  a view's internal simulation grid differed after confirmation.
  Continue using the deciding frame for results. During play on poor
  Wi-Fi, 1,645 of 1,279,333 timestamped opponent samples exceeded
  one second of age. None exceeded two. No GPU rendering was measured.
- **Eight seats.** Three 20-minute Wi-Fi games on link 1217, level 5,
  seed 281229 and per-seat frame intervals 33/7/16/32/17/4/10/20 ms.
  39,918 drop commands, 251 respawns, all 321 recovery barriers
  completed, 24 agreed results, zero timers after cleanup. Still 2,069
  stale placements. The longest full barrier including animation was
  1,840 ms. The previous run saw 1,743 stale placements and a 1,632 ms
  maximum. Rematch seeds differed, so these are separate stress runs.
- **Build.** Production Vite build, boot closure, Pages artifact,
  IP strings, typecheck, boundaries, architecture, theme lifecycle,
  TypeScript and release gates passed. ESLint CI remains at the
  existing baseline of 56 errors and 2,773 warnings. Zero new errors.
  Vite still warns about chunks over 1,700 kB. Against c133b402
  (same production inputs as 420f0058), online-fixed-input grew from
  565,486 to 567,880 bytes, or 163,513 to 164,104 gzipped. Main stayed
  at 1,413,401 bytes. No change to visual quality settings.

### Reproduce

Run from the candidate checkout. The QA kit README includes control
checkout setup, complete simulation commands and evidence files.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache --reporter=verbose tests/unit/{ffa-garbage-recovery,ffa-peer-board-agreement,ffa-gravity-lock,online-session-gravity-recovery,online-session-attack-parity,ffa-respawn,ffa-resync*,online-session-round-recovery,ffa-input-batching,*rematch*,*host-migration*}.test.js tests/unit/{online-session-{departures,match-lifecycle,input-handoff,timeout-results},ffa-{promotion*,clock-warp-recovery}}.test.js tests/unit/online-session-placement.test.js
taskset -c 0,2,3 npm test -- --maxWorkers=2 --no-cache --reporter=verbose
npm run typecheck
npm run lint:ci
npm run check:boundaries
node scripts/architecture-fitness-check.mjs
node scripts/ts-ratchet-check.mjs
npm run audit:theme-lifecycle
npm run check:release-gates
GOMAXPROCS=2 NODE_OPTIONS=--max-old-space-size=4096 npm run build
install -Dm644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:pages-artifact
CI=true npm run check:ip-strings
```

### Next priorities

1. **P1.** Replay 437 and 840341, trace the first mismatched lock
   before PREPARE and test a narrowly verified local correction.
   Reject any solution that captures a half-finished cascade.
2. **P1.** Recheck input expiry on capped links, high-speed duels
   and eight-player runs. Replay the same rematch seeds explicitly.
   Check the transfer and input times on live Steam with two machines
   following docs/TWO_MACHINE_STEAM_VALIDATION.md.
3. **P2.** On target hardware measure the host frame during compression.
   The 48 smaller captures added a median 202 microseconds and p95
   1,078 microseconds, with a noisy 12,336 microsecond p99. Include
   CPU and GPU traces before attributing any frame stall to encoding.
   This cloud run cannot establish hardware FPS or live Steam latency.
