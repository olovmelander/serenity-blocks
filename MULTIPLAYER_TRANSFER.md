# Multiplayer recovery transfer review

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
