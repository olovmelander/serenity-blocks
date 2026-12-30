# Multiplayer command delivery during recovery

The original freeze fell from 1472 to 384 ms in a controlled replay.
Across 360 simulated matches per build, pauses over one second fell
from 83 to 62 and repeated recovery chunks from 856 to 141. The
remaining worst pause was 1520 ms on a different connection. Late
inputs on capped links still need investigation. No change to visual
settings, gameplay rules or saves.

See the [comparison](#2101-cet--full-link-comparison), [risks](#outstanding-p1-risks)
and [verification](#final-verification).

Started 2026-12-29 20:15:04 +01:00 Europe/Stockholm.
Branch codex/serenity-performance-2026-12-29, starting commit
cb72780fd07af0b960531da71837786d92bc82c9. Index, tracked and
untracked files clean. The previous overnight windows are closed.
This local follow-up continues MULTIPLAYER_RELIEF.md.

1. Reproduce the 1472 ms hold on link 870531 at 179776 ms. Trace
   command 209, the 624 ms wait for inputs and the 608 ms delivery.
2. Check exact input order, game authority and recovery retry cost.
   Preserve delivery guarantees, gameplay rules and visual settings.
3. Compare impaired links, partitions, migration and rematches. Run
   regression tests, release checks and an isolated production build.

Next verify the original replay and inspect the transport timeline.

## 20:27 CET | P1 delayed hard drops

Verified a20694d1 and 200f3784. Recovered the previous simulation
kit and used a clean copy of the checked out files for the baseline.
Git archive could not read one missing object in the partial clone.
The copy matched the starting revision. All 40 unchanged four-seat
timing traces matched the saved 2 Mbps runs byte for byte.

- P2's move 208 arrived after 216 ms. Drop 209 needed two transport
  retries. Its 867 ms delay also held up the reliable history replay
  and reliable READY for 851 ms. The faster reply arrived after 240 ms
  while placement 52 was live and the host had processed only 208.
- The fast READY now includes up to six same-piece inputs ending in
  a hard drop no more than 80 ms old. Only the first accepted reply
  for a predicting FFA board mismatch can use it. It goes through
  drop-hint.js and ffa-input-batching.js with the active host barrier.
  The original reliable messages and authority checks stay in place.
  See ADR 0014 and resync-input-barrier-adapter.js.
- The session test initially stopped at command 1 instead of 2. The
  drop suite passed 21/21 after the fix, including 12 added cases.
  Related checks passed 513/513 in 25 files. Scoped lint passed after
  fixing line breaks. Run `npx vitest run tests/unit/online-session-drop-hint.test.js`.
- Holding the change back until the exact incident preserved 311
  comparison frames, 124 sends, 160 packet decisions, 18 pauses,
  251 related events and 111 detail records. Compared fresh join
  nonces by seat, uniqueness and length. Identical request, inputs
  and delivery delays through the original 209. The hold fell from
  1472 to 384 ms (−73.9%). Host wait fell from 624 to 0 ms. Delivery
  changed from 608 to 144 ms due to later traffic and packet choices.
  The faster reply grew from 368 to 546 bytes. The retry still fired.
- Two unrestricted pilots carrying every final drop or its whole
  same-piece suffix increased total holds by 2.43% or 3.33% over 12
  links. The 80 ms limit reduced offers from 389 to 61 and host wait
  from 23375 to 17504 ms against the original. Total holds changed
  by −0.33%, within variation. Early trial copies with helpers linked
  back to the control were discarded and rerun with independent sources.

Next verify the remaining retransmission cost. Of 383 resends in
the original capped runs, 341 went out at or after client completion.
Test a longer initial wait with unchanged failure and retry limits,
then compare both changes together and verify compatibility.

## 20:35 CET | P2 acknowledgement timing and outstanding checks

Verified a43fd510 and 312eea78. In resync-coordinator.js the slow
handshake path for a single compressed chunk gives the first ACK
900 ms instead of 600 ms. It takes the extra 300 ms from the fourth
wait. The five sends and 3600 ms abort time remain intact. Faster
connections and multi-chunk transfers retain their previous timing.

- On the old source two new tests observed a duplicate at 600 ms.
  All 144 related checks in six files then passed. Reproduce with
  `npx vitest run tests/unit/ffa-resync-transfer.test.js`. The same
  command 209 replay now sent one 7748-byte chunk message instead
  of two 8069-byte messages. The 384 ms recovery time persisted.
- At 312eea78 the 120 capped four-player matches sent 60 repeats
  instead of 383. Pauses over one second fell 42 → 36. Total active
  ms rose 838256 → 840544 (+0.27%, within variation). Stale placement
  rejections rose 25 → 45. Duels sent 28 repeats instead of 140,
  with 9 → 12 pauses over a second. Treat this as a bandwidth and
  specific input-path improvement. Broad latency results are mixed.
- On 861474 the largest new four-player pause was 1568 ms. A second
  PREPARE sent 28 ms before READY retried three times, holding the
  actual recovery behind it. A disposable trial waited until 750 ms
  for the first retry. On that exact trace the impairment model moved
  all three losses to the next packet. The hold grew to 1616 ms.
  Compare more links before deciding whether to keep that experiment.
- Typecheck, boundaries, theme lifecycle and lint ratchet passed.
  Architecture fitness failed at 139 core clock or random calls,
  baseline 138. Two tests in an isolated copy reproduced a recent
  drop becoming ineligible when the wall clock moved a minute either
  way. Both passed using the local session clock. Next integrate the
  clock fix, repeat the gates and run the complete verification.

## 20:49 CET | P1 in-flight moves and rotations

Verified fbfae787, 0c202290 and fd6c2d01. The 750 ms PREPARE trial
raised the capped total to 869072 ms over 40 links with the same 36
pauses over one second. Discarded it. The original 500 ms stays.

Three new session tests reproduced delayed movement, rotation and a
clear delaying the fast reply. A first experiment also advanced an
unsent command in the existing board recovery test. Two other
failures in that scratch copy belonged to the discarded PREPARE
experiment. Repeated the checks independently on the actual source.

- In ffa-input-batching.js and ffa/drop-hint.js a weak map now tracks
  successful reliable sends. Compare the last command's local send
  time to the start of the freeze on the same monotonic clock. Carry
  only a contiguous suffix already sent before the freeze. This keeps
  a local clear from expiring the 80 ms opportunity. A regular input
  hint still has to end in a hard drop. The reliable path is unchanged.
- See resync-input-barrier-adapter.js, ADR 0014 and the five new tests
  in online-session-drop-hint.test.js. All 523 tests in 25 related
  files passed, including online-session-board-recovery.test.js.
  Scoped lint and architecture passed. No rules or assertions changed.
- Replayed command 209 against the original again with both changes.
  The result stayed at 384 ms with a single chunk. Two more controlled
  comparisons started from the hard-drop and retry fixes at 312eea78.
  Enabled the added behavior at the selected freeze. On capped duel
  846379 at 150464 ms, 1520 → 320 ms with 816 → 0 ms of host wait.
  On uncapped 22038 at 152448 ms, 1552 → 640 ms with 928 → 240 ms
  of host wait. The late board delivery in each case also changed as
  subsequent packets took different paths. These selected incidents
  explain the mechanism. Use the independent runs below for prevalence.

Next run all three 40-link sets on fd6c2d01 with the optimization
enabled from the start. Check older hosts and peers, partitions, final
boards, rematches, the long session, build and complete suite.

## 21:01 CET | Full link comparison

Verified 0abf2871. Source fd6c2d01bf41a1c034f8bf37cd5b075fb7324c8c.
Linux x64, AMD EPYC 9V45 virtual CPUs, four CPUs of quota, Node 24.22.3,
Vitest 4.1.12. Local independent sessions with serialized messages and
simulated clocks. No renderer, GPU measurements or live Steam.

- Per build, 40 link seeds × three successive two-minute matches in
  each of three scenarios. Start seed 517564 at level 1 with four
  players, 7938 at level 9 in duels. Production loops and the same
  seeded playing policy from the first move. No warm-up exclusion.
  Wi-Fi uses 80–240 ms delays, 8% loss with 5% bursts of length 3,
  2% duplication and 15% reordering. The capped cases add a 2 Mbps
  send queue per player. Sample every 16 ms. Count active holds only
  outside the affected player's own physics and elimination.
- Compared against cb72780f. Used the saved control traces from the
  previous comparison for uncapped play and duels. All 40 repeated
  capped four-player timing traces matched those controls exactly.
  Inputs, later boards and packet draws can change after a repair.
  The unrestricted runs include those effects.

| Scenario | Total active ms | Over 1 s | Median ms | p95 ms | p99 ms | Worst ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Four, Wi-Fi | 785552 → 723936 | 32 → 19 | 384 → 384 | 848 → 768 | 1088 → 1024 | 1440 → 1376 |
| Four, capped | 838256 → 820448 | 42 → 39 | 432 → 416 | 832 → 800 | 1104 → 1088 | 1472 → 1520 |
| Duel, capped | 339776 → 345760 | 9 → 4 | 384 → 384 | 768 → 752 | 1056 → 928 | 1328 → 1152 |

- For total active time, 10000 resamples of the 40 paired links gave
  middle 95% ranges of −14.10% to −1.11% for four-player Wi-Fi
  (−7.84%), −6.69% to +2.63% with the cap (−2.12%) and −4.17% to
  +7.95% in duels (+1.76%). Both capped totals are within variation.
  The slowest samples involve different links. Median and tail times
  describe recovery holds with positive active time.
- Overall active time fell 1963584 → 1890144 ms (−3.74%) and holds
  over one second fell 83 → 62 (−25.3%). Host wait after accepting
  READY fell 164814 → 103437 ms (−37.24%). Delivery time changed by
  only −0.55%. These phase totals also include zero-active spans.
- Repeated chunks fell 856 → 141 (−83.53%). Of those, 757 → 129
  were sent at or after the client's completion. Repeated JSON bytes
  fell 5161460 → 805092. Across both capped tests total framed bytes
  fell just 0.31%, measured before packet loss. Largest fast reply
  carrying commands was 724 bytes, below the 1200-byte limit.
- All 1200 result views per build agreed. No frozen final player,
  decode or send failure, or remaining simulation timer. All 1182
  targeted board repairs completed at their exact input fence.
  Of 4344 starts the host confirmed 4319. Each of the other 25
  transfer IDs matched a cancellation at round end. One full-state
  transfer on 35122 started 48 ms before the end and was canceled
  on both ends. The other 24 clients completed before or during
  teardown. See receipts.py and audit-captures.py.

### Outstanding P1 risks

- Link 437 at 369192 ms in the capped four-player run produced the
  1520 ms hold. Handshake 208 ms. P2's last drop 505 was already
  176 ms old. Commands 502–505 needed another 448 ms at the host
  followed by 260 ms of that player's clear. The board then took
  604 ms, queued behind a reliable line-clear event. See trace-437.py.
  Investigate that queue, preserving event order and delivery.
- Stale placement rejections went 25 → 58 on capped four-player
  links, 51 → 37 uncapped and 5600 → 5744 in duels. The capped
  four-player increase merits follow-up. Of its 58 rejections, only
  two matched a command already offered in a fast reply for that
  seat and round. On the only same-tick match the host had already
  acknowledged that sequence. This does not rule out an indirect
  timing effect. Keep the guard against moving the next piece.
  Replay 22038 and 849398 with host and peer lock timing.

Reproduce with `bash "$kit/replay.sh" matrix` after the setup in the
review kit. All nine analysis outputs and the three selected replays
matched on independent reanalysis of the captures. Next finish the
long session, deciding frames, build and complete suite.

## 21:07 CET | Multiplayer and production checks

Verified 692f0f1d. No source changes since fd6c2d01. Ran the bundled
replay in a separate clean fixture and reproduced the exact 1472 → 384 ms
result again. The following are separate sets and can overlap.

- `bash "$qa/cross-verify.sh" candidate Final 2` passed 17 input
  races, 20 partition cases without conflicting winners, 84 election
  cases and 17 other regressions. Mixed cb72780f and fd6c2d01 as both
  hosts and peers in 48 games including 32 rematches. 192/192 agreed.
- `bash "$qa/coverage-matrix.sh" candidate Final 0` passed 86 matches
  including 50 rematches. All 410 results agreed, 28 from spectators.
  All 996 displayed board and piece comparisons at the deciding frame
  matched. Raw actor grids differed in 539 comparisons after confirmation.
  In play, 3814 same-frame and 616 same-ack comparisons, 16 unavailable
  stream samples, 17 predictions one piece ahead and 526 differences in
  unused queue fields. Do not infer frame-by-frame agreement. Of 502
  starts 499 reached a final ACK, three stopped exactly at match end
  (cases 4 and 13). No exhausted retries or remaining timers.
- `QA_CPU=4 bash "$kit/hour.sh" hour candidate 281229 1217` ran three
  20-minute Wi-Fi games at level 5 with eight players. 167136 commands,
  40222 drops, 242 respawns, 294/294 recoveries, 24/24 agreed results.
  Longest wall-clock freeze in simulated time 1184 ms. Recorded 2063
  stale placements and 11 expired placements. No send or decode failures,
  abandoned input barriers or timers after cleanup.
- Typecheck, boundaries, architecture, theme lifecycle, scoped ESLint,
  TypeScript and repository lint budgets passed. Lint still reports 56
  existing errors and 2773 warnings. Release gates passed with warnings
  about the absent release Steam AppID and privacy contact.
- Built a disposable copy of the materialized source at 692f0f1d using
  `npm run build` with two cores and a 4096 MiB Node heap. 2485 modules,
  75 s, 589 MiB output. Boot closure passed. Existing large chunk and
  mixed import warnings remain. Used the cached review HTML verified
  against its Git blob for the page absent in this partial checkout.
  `npm run check:pages-artifact` and `CI=true npm run check:ip-strings`
  passed. Left the existing build directory and deployments untouched.

Next run the full suite separately, then verify the branch and bundle.

## Final verification

2026-12-29 21:26 CET. Verified 677564bc before and after the full
suite, with the same code as fd6c2d01. Ran
`taskset -c 0,2,3 npm test -- --maxWorkers=2 --no-cache --reporter=verbose`.
In 1084.53 seconds, 1753 files passed, 33805 tests passed and none
failed. The same three skips cover two Three.js hook cases and one
Crystal Cave shader. All 3796 tests in the 241 selected multiplayer
files passed without skips, including 22 new regression cases. No
new memory-controller kills.

Reviewed the eight changed files against cb72780f and checked whitespace.
No WIP, failed checkpoints or uncommitted source. This last update only
changes the report. The task branch is local. Main and the local
origin/main reference remain at 4153bd41. No push, merge or deployment.

Use `git log -1 --oneline` or the kit's LOCAL_HEAD.txt for the tip.
The kit includes a Git bundle since 4153bd41, exact commands in README.md,
test helpers, paired measurements and a two-machine Steam checklist.
After setup use `bash "$kit/replay.sh" pins` for the targeted replay,
then `bash "$kit/replay.sh" matrix` for unmodified comparisons.
Start by tracing reliable line-clear delivery on link 437.
Also compare late movements at host lock on 22038 and 849398. Live Steam,
controller behavior and GPU frame times still require real hardware.
