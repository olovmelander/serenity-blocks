# Late multiplayer inputs

## Result

The host can now receive a delayed move with its hard drop in time
to lock the intended column. The original packets still travel reliably.
Across 264 matched simulations per build, active recovery time fell
25.7% and freezes over a second fell from 61 to 31. The extra upload
averaged 402 bytes per remote player per second. The longest hold grew
from 1.536 to 1.872 seconds. The eight-seat case still needs attention.

All 33,702 executed tests passed, including 3,693 multiplayer tests.
Three rendering tests were conditionally skipped. No change to visual
quality, lock delay or game speed. Local commits only. The final section
lists the evidence, remaining risks and steps for resuming.

## Starting point

Started 29 December 2026 at 14:00:03, Europe/Stockholm (UTC+01:00).
Continuation of PERFORMANCE_SESSION.md on the same local branch.
The earlier overnight windows have ended. No deadline was extended.

- Branch codex/serenity-performance-2026-12-29
- Start 69f9199ed754e242dfcb21cf29d7e5bd5f54881f
- No staged, unstaged or untracked work. No changes to main or remote.
- Inspect the staged diff and check Git history and status at each save.
  Resume at the latest verified checkpoint with this file and git log.

## 14:01 CET. Reproduction and plan

Verified the original kit checksums. Replayed link 2704, case 10, two
players on simulated poor wifi at level 9. Two independent copies of
the starting game produced the saved command trace byte for byte.
Input 17 was retried. Drop 18 queued behind it. The host locked before
either arrived. Both commands were stale at 10,536 ms. The peer requested
the authoritative board at 10,680 ms and lost 336 ms of active play.

```bash
QA_CPU=1 bash "$kit/input-check.sh"
python3 "$kit/trace-stale.py"
```

1. Investigate getting a missing input to the host before the lock.
   Preserve reliable delivery, contiguous ordering, validation and host
   authority. No changes to gravity, lock delay or visual quality.
2. Check original and new peers, duplicates, reordering, loss, migration,
   rematches, stale inputs, fixed tick and the recovery handshake.
3. Compare seeded rooms and traffic, run regression and production checks
   and save a local handoff with limitations. No live Steam or gaming GPU.

Next action is an isolated transport experiment and protocol review.

## 14:09 CET. Isolated experiments

Verified 5c28630d with a clean index. Last verified game code is 69f9199e.
Kept both experimental copies outside the checkout. The transport already
has a no-delay send mode for the READY fence. Input 17 was unacknowledged
at drop 18, so the drop can carry a short copy on the same logical lane.

- Holding the original reliable deliveries fixed, a single copy with
  160 ms delay reached the host before lock. The host needed only 17
  and 18. The first mismatch moved from 10,680 to 23,896 ms. This single
  intervention increased active recovery time over all three matches
  from 11,792 to 14,560 ms. Dropping every copy preserved the entire
  original command trace. Later game decisions depend on delivery order.
- Compared a broad prototype against the saved starting build on six
  link seeds (2704, 1217, 6637, 35122, 27, 84003), cases 10, 4, 0 and
  3, three two-minute matches each. Active holds fell from 295,952 to
  226,224 ms with natural simulated loss and retries. Stale placements
  fell from 1,289 to 937. This also added 32.8% to input envelope
  bytes and 8,838 useless copies in clean rooms. Copies arriving second
  generated rejection noise. Discarded that prototype.
- An 80 ms outstanding-input gate avoided all clean-room copies in
  the first two links. Keep the reliable batch unchanged, skip any
  hint that would cross an input gap and measure a bounded version.
  Use the original join nonce, round, migration epoch, life and placement.
  Keep genuine stale rejections visible.

Next action is implementation with serialized-wire regressions. New
baseline runs are under way. No changes to the runtime yet.

## 14:14 CET. P1 delayed movement before hard drop

95563b2c recorded the prototypes. Runtime change and tests in this commit.
On the default clock the producer now checks for an outstanding command
at least 80 ms old on a hard drop. It sends one optional copy of up to
six unacknowledged commands for that placement. They have explicit
sequence numbers and the original timestamps. No changes to gravity,
lock timers, visuals or fixed scheduling. The reliable group is unchanged.

- The host binds a hint to the current producer, round, migration epoch,
  life and active placement. It never uses a hint to fill a gap by
  skipping commands. Regular validation, rate accounting and ACKs still
  apply. The original arriving second advances no state. Its diagnostic
  is input_drop_original. Recovery retransmits use only the reliable path.
- Old hosts find no inputs field on the extra packet. New hosts accept
  ordinary old batches. No rule, snapshot or compatibility revision.
  A promoted host without the join nonce safely ignores the hint.
- The grounded piece test failed on 69f9199e with zero commands received
  after the no-delay delivery window. The new build received both.
  The original link 2704 replay with one copy at 160 ms matches the pilot.
  Suppressing all copies still reproduced the old command trace exactly.
- All 320 checks in 15 files passed. Typecheck, TypeScript coverage gate
  and targeted ESLint passed. No rules disabled.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{online-session-drop-hint,online-session-placement,online-session-input-handoff,online-session-round-*,ffa-input-*,ffa-fixed-*,ffa-join-handshake,ffa-resync-input-barrier*,match-compatibility,*host-migration*,*rematch*}.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node_modules/.bin/eslint src/core/multiplayer/ffa-input-batching.js src/core/multiplayer/ffa/drop-hint.js tests/unit/online-session-drop-hint.test.js
```

Next compare the same 264 matches, partition, host migration, mixed builds
and longer rounds, then verify the full suite and build.

## 14:24 CET. P2 Steam validation was skipping jitter

Verified 28e879e7, the latest game change. The old second URL in
docs/TWO_MACHINE_STEAM_VALIDATION.md set a delay range but left the
harness disabled even on a clean dev profile. In production the
range was also zero. The first loss preset worked. Corrected the
opt-in and added a separate hard-drop scenario with a read-only
host event query. Live Steam remains unverified.

- The kit's check-steam-examples.mjs reads the actual URLs. It failed
  on the old instructions and passed on both development and production
  configuration with the new ones. The added example schedules 160 ms
  for the copy and 530 ms for reliable delivery before native transit.
- Ran all 16 network impairment tests and both console expressions
  against serialized game sessions via bash "$kit/steam-examples.sh".
  The first fixture needed a window stub. The next exposed the initial
  lobby transfer in the results. Filtering for active play produced
  exactly the two expected input receipts. All checks passed.

Next investigate the tail on links 731921 and 251227 and finish
the larger regression matrix. The working game stays on 28e879e7.

## 14:28 CET. Paired results and the long freezes

Verified 5562001d and a clean checkout. Last game change 28e879e7.
Control 69f9199e and candidate use the same test kit, Node 24.22.3
on Linux x64, AMD EPYC 9V45, four CPU quota. These are isolated game
states with production multiplayer loops and serialized mock transports
under a fake clock. No rendering, GPU, physical controller or live Steam.

Each build played 264 seeded, two-minute matches, including 176 rematches.
All 1,032 views per build agreed on the result. No stuck holds at exit,
send or decode errors, or remaining simulation timers after cleanup.
The control reproduced every per-link count from the previous review.
Two- and four-player runs use a 16 ms driver and 20 link seeds. Eight
players use v2, four link seeds and intervals of 33, 7, 16, 32, 17, 4,
10 and 20 ms. The piece streams and driver seeds are paired. The same
player policy can choose different moves after a delay or a changed board.

A hold counts only sampled time when recovery blocked a living player
with a piece and no active cascade on their board. Rates divide this
time by total remote seat time, including respawns. A sample is 16 ms.
Timings below are aggregated per build. A small percentile change of
one sample is inconclusive.

| Metric | Start | 28e879e7 | Change |
| --- | ---: | ---: | ---: |
| Active hold time across remote seats | 1,030.736 s | 765.664 s | −25.7% |
| Active hold time per remote minute | 671 ms | 498 ms | −173 ms |
| Holds affecting active play | 2,293 | 1,762 | −23.2% |
| Holds above one second | 61 | 31 | −49.2% |
| Median / p95 / p99 | 400 / 896 / 1,152 ms | 384 / 848 / 1,136 ms | −16 / −48 / −16 ms |
| Longest hold | 1,536 ms | 1,872 ms | +336 ms |
| Stale placement rejections | 5,126 | 3,606 | −29.7% |
| Input rejections, all causes | 6,803 | 4,834 | −28.9% |
| Hard drops | 168,109 | 168,402 | +0.17% |
| Input envelopes | 288.00 MB | 325.30 MB | +13.0% |
| Reliable recovery payloads | 37.72 MB | 27.51 MB | −27.1% |
| Snapshot bytes | 1,683.51 MB | 1,678.67 MB | −0.3% |
| Sum of those three measurements | 2,009.24 MB | 2,031.49 MB | +1.11% |

Decimal MB. The sum is a traffic proxy. It excludes other messages,
transport headers and real retransmissions. 70,641 copies added 37.07 MB
(402 bytes per remote second). Maximum 598 bytes in the mock envelope.
36,741 copies supplied 84,876 previously unseen commands. No extra
packets in any of the 60 clean games. No visual or simulation tuning.

| Players, level, impairment | Games | Active ms per remote minute before → after | Better / worse links | p99 ms before → after |
| --- | ---: | ---: | ---: | ---: |
| 2, 9, poor Wi-Fi | 60 | 2,167 → 1,562 | 19 / 1 | 1,024 → 944 |
| 4, 1, poor Wi-Fi | 60 | 1,576 → 1,192 | 18 / 2 | 1,216 → 1,264 |
| 4, 1, lossy | 60 | 355 → 301 | 13 / 7 | 800 → 800 |
| 4, 1, clean | 60 | 0 → 0 | 0 / 0 | no holds |
| 8, 5, poor Wi-Fi | 12 | 372 → 159 | 4 / 0 | 1,232 → 1,872 |
| 8, 5, lossy | 12 | 76 → 83 | 3 / 1 | 912 → 816 |

Lossy uses 50–150 ms delay, 5% loss, 5% duplicates and 10% reordering.
Poor Wi-Fi uses 80–240 ms, 8% loss, 2% duplicates, 15% reordering and
bursts of three. Combining the four smaller-room profiles, total active
time fell on all 20 seeds. The eight-seat sample has only four seeds.
Its p99 is sensitive to individual outliers. More links are running.

### Causal checks

1. On link 2704, case 10, replayed the same reliable packets, including
   the 530 and 498 ms delays. One copy at 160 ms delivered the missing
   pair at 10,184 ms. At 336 ms it still worked at 10,360 ms. At 337 ms
   the host had locked. Only the original stream recorded two stale
   inputs, as intended. No copy changed the next piece. Dropping every
   copy reproduced the entire original trace. With ordinary impairment
   on all sends, three matches on this link improved from 11,792 to
   5,664 ms. Changing one packet alone did not predict the overall gain.
2. Each extra packet normally consumes a draw from the impairment
   generator. Repeated 54 matches on six links using a separate generator
   for copies with the same profile. Active holds fell from 297,744 to
   231,328 ms (−22.3%), stale rejections from 1,296 to 743. p99 rose
   from 1,184 to 1,248 ms. Four of six lossy comparisons worsened.
3. Repeated the slowest eight-seat case, link 731921. Timing, transfer
   and mismatch logs were byte-identical. In round two at 178,464 ms
   P5 waited 176 ms for READY, 1,444 ms for host capture and 252 ms for
   delivery. The host already had every input in all 91 samples before
   capture. At least one other board was resolving physics in every
   sample. The 1,392 ms hold for P7 in round three showed the same
   pattern in 63 samples. Preserve the whole-world consistency check.
4. Four-player link 251227, round one, P1 at 63,096 ms spent 528 ms on
   READY, 416 ms on host physics and 848 ms on delivery with two retries.
   Of 29 long holds in the smaller rooms, delivery dominated 13, host
   wait 13 and READY three. Different fixes are needed for these tails.

All 20 winner partitions passed with no conflicting results. The 84
election checks and both sets of 17 timing and lifecycle tests passed.
Alternating old and new builds as host gave 192/192 agreed results in
48 mixed matches with 32 rematches on both snapshot protocols.
The source checks passed, including typecheck, boundaries, architecture,
theme lifecycle, release gate and the existing lint threshold of 56
errors, 2,773 warnings and no fatal errors. The affected JS files were
clean under direct ESLint.

Next verify the added eight-seat seeds, packet rejections, one-hour
session, coverage matrix, production artifact and complete Vitest run.

## 14:35 CET. Follow-up and release checks

Verified 2809870e. Game code unchanged since 28e879e7.

- **Fresh eight-seat runs.** Four additional link seeds (23, 4096,
  7049, 121229), 24 matches per build, 16 rematches and 192/192 agreed
  views on each. Active holds fell from 74,480 to 38,432 ms (−48.4%).
  Poor Wi-Fi accounted for 62,912 → 28,400 ms and lossy for 11,568 →
  10,032 ms. The latter still had more stale inputs (158 → 190).
  Both builds recorded three holds over a second. The longest rose
  from 1,248 to 1,408 ms. Keep investigating tail latency.
- **Every freeze accounted for.** In the main 264 matches, 1,827 of
  1,838 freezes completed via recovery and eleven ended on sync stop.
  Every one of the 99 in the fresh runs completed. No leftover holds.
- **One simulated hour.** Three twenty-minute rounds with eight seats
  on link 1217, seeds 281229, 956267 and 307137. 24/24 agreed views,
  156,289 inputs applied, 377 transfers started and completed. 355
  freezes completed via recovery. The last was cancelled on both
  sides when sync stopped in round three. No decode or send errors.
  Zero remaining timers. The 2,318 rejected inputs included 2,042
  stale, 242 repeated and 34 expired. 185 attack requests were
  rejected. See hour.out for the breakdown. This was an endurance
  run. Its rematch seeds differ from the earlier session.
- **Packet ordering.** The main comparison counted 507,554 → 507,787
  envelope validation failures under loss and duplication. Replayed
  2704/10, 251227/4 and 731921/7 with identical reports, timing and
  reliable recovery traffic. Of 148,383 validations, 29,761 rejected
  envelopes included 29,578 late snapshots, 68 late optional input
  packets, three late READY copies and 112 pings or pongs. Ten ping
  rejections were unrelated to sequence. No reliable input batch
  failed validation in those three probes. Do not extrapolate their
  breakdown to all runs.
- **Deciding frames.** 42 matches, 186 views and 28 rematches.
  All 996 displayed boards matched the host at the decision. In 557
  cases the internal simulation grid differed after confirmation.
  Simulation can continue while the result travels. Poor Wi-Fi live
  opponent age remained 240 / 528 / 752 ms at p50 / p95 / p99.
  1,513 of 1,279,706 samples exceeded one second, none exceeded two.
- **Build.** Isolated production build at 5562001d passed, 2,484
  modules. The startup checks, Pages artifact and IP checks passed.
  Existing Vite warnings include chunks above 1,700 kB. Compared with
  the saved build 9662391a, identical to the control in source and
  build inputs, online-fixed-input grew from 560,946 to 563,593 bytes
  (161,978 → 162,850 at gzip level 6). Main stayed at 1,413,401 bytes.
  No upload, deployment or store packaging.

Next complete the mixed mode matrix and run the full suite without
other CPU-heavy jobs. A fresh copy of the kit is rechecking the
one-packet proof and the instructions for real Steam.

## 14:56 CET. Final checks and handoff

The full suite started and ended on clean ad64e15b82ad0c8293b1e2b810d264f427cbbd34.
No changes to the runtime or tests after 28e879e7.

- **Full Vitest.** 1,750 files, 33,702 passed, three conditional skips,
  no failures, 1,147.58 seconds. All 238 files in the multiplayer
  selection passed, 3,693 checks, no skips. Two Three.js r187 checks
  and the Crystal Cave Minimal shader check also skipped on the control.
- **Mode matrix.** 86 matches, 50 rematches, 410/410 agreed results
  including 28 spectator views. Standard, Blind, Full Blind, Hot Potato,
  cancellation and Survivor cases. Zero physical board differences
  after the harness accounts for gravity and inactive grids.
  Four death counters differed from snapshot 1818 at 70,816 ms on the
  fixed 65 ms link. All four showed the live host count of two. The
  85 ms old snapshot still showed one. The same four differences were
  present before the fix. No assertion was relaxed.
- **Repeatability.** The clean review kit reproduced the single-packet
  proof byte for byte and verified all three Steam examples in the mock
  fixture. Real Steam, GPU frame time, physical input and display
  latency remain unmeasured.

### Reproduce

Use the kit README for worktrees, configuration, core selection, build
and additional seeds. Run from a checkout with installed dependencies.
The kit lives outside both checkouts. Use a fresh extraction per run.

```bash
qa="$kit/qa-tools"
export QA_CPU=1
bash "$kit/replay-drop.sh"
bash "$kit/steam-examples.sh"
bash "$qa/cross-verify.sh" candidate Release "$QA_CPU"
bash "$qa/coverage-matrix.sh" candidate Verified "$QA_CPU"
bash "$kit/room-pairs.sh"
bash "$kit/eight-seats.sh" fixed
python3 "$kit/report-input.py"
bash "$kit/track-host.sh"
python3 "$kit/inspect-waits.py"
CPUS=0,2,3 WORKERS=3 bash "$qa/full.sh" final
npm run build
```

### Resume and review

Use git log -1 --oneline for the latest checkpoint. The bundle and
LOCAL_HEAD.txt identify the exact tip following this report. Compare
against 69f9199e for this session. The bundle includes the earlier
performance work back to the published merge 4153bd41. No pending WIP
or failed checkpoints. No push, merge or deployment.

- **28e879e7** changes ffa-input-batching.js and ffa/drop-hint.js,
  adds nine regressions in online-session-drop-hint.test.js and includes
  the new type-checked module in ts-ratchet.json.
- **5562001d** fixes docs/TWO_MACHINE_STEAM_VALIDATION.md.
- **5c28630d, 95563b2c, 2809870e, ad64e15b** preserve the reproduction,
  discarded prototype, paired evidence and endurance results.

1. **P1.** Confirm the timing and traffic with two licensed Steam
   clients. The binding selects a send type but shares a physical
   channel. Test the hard drop, rematch and return after a host change.
2. **P1.** Investigate getting a safe recovery point sooner during
   overlapping cascades on link 731921. Keep the input fence, ordered
   events and complete board state. Measure p99 and the longest holds
   separately from total time. Repeat 251227 for transfer retries.
3. **P2.** On the gaming PC repeat the native benchmark with identical
   settings on both commits. Measure CPU and GPU separately. Monitor the
   added input traffic on real links before tuning the 80 ms threshold.
