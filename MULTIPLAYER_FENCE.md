# Multiplayer input replay and full snapshots

Started 2026-12-29 22:33:41 +01:00 Europe/Stockholm.
Branch codex/serenity-performance-2026-12-29 at
1a1f410c6f97ffcf4e87a225c5c1fc81a661d1b6 with a clean index,
working tree and untracked list. Continuing MULTIPLAYER_QUEUES.md
after the earlier fixed windows. Keep changes local.

## Outcome

Four local code changes reduce traffic during multiplayer recovery.
On 600 matches per build, slow movement batches waiting behind
repair receipts fell 52%. One reproducible 1,520 ms freeze fell
to 800 ms. Overall frozen time changed little. Long stalls still
occur and the four-player late command count rose slightly.
Production build and all 3,823 multiplayer tests passed. Read
the paired comparison and final checks for limitations and
reproduction instructions.

## Initial checklist

1. Reproduce the 1520 ms duel freeze on 855436 and separate the
   repeated input delay from the wait for a full snapshot.
2. Investigate stale commands near gravity lock at higher levels.
3. Test snapshot delivery changes without breaking deltas, old
   clients, handoffs or rematches. Keep gameplay and visuals intact.
4. Verify with paired links, migration, rematches, endurance, the
   complete suite and production build. Preserve failures and seeds.

Next compare fresh traces with the prior recorded controls.

## First checks and two fixes

Initial checkpoint b9512a80. Fresh fixed-seed runs on 855436, 861474 and 437
matched the archived input and timing traces at 1a1f410c. These tests run
actual game instances on a simulated network. No Steam or GPU measurements.

* P1, high-speed moves. Of 5,356 stale inputs on 120 capped duels,
  1,617 were the first rejection for a placement. Of those, 393 were
  already stale when sent and 1,210 were sent on the matching piece.
  A fast copy beat the lock by more than a frame in only 21 cases.
  On link 858455 round 3 the host ignored commands 90–95 while waiting
  for a repair receipt. All six expired before reliable delivery at 283336 ms.
  bd2eea01 allows a fresh hard drop through that specific wait only after
  every chunk has gone out and only beyond the captured input sequence.
  Replaying the same lead-in, all six applied at 282952 ms exactly once.
  No changes to gravity or authority. See ffa/drop-hint.js and
  online-session-drop-hint.test.js. Red case applied zero of two, then
  40/40 targeted and 535/535 related passed. Across 120 duels this step
  alone gave 5,342 stale and 5 vs 6 pauses over a second. Total pause
  time rose 1.61% within run variation. Most late moves remain.
* P2, redundant full snapshots. 45192e18 in ffa/resync-coordinator.js
  preserves the host's roster baseline after an acknowledged one-board
  repair. The peer never replaces its roster baseline with that board.
  The three-seat online-session-board-recovery.test.js case first found
  a discarded baseline, then verified deltas on both peers and the next
  periodic keyframe. 569/569 related checks passed. Both commits passed
  scoped ESLint and architecture checks and update ADR 0014.
* P1, 855436. The first quick confirmation covered only one of two
  pieces and was lost. The reliable reply waited behind replayed inputs.
  A snapshot confirmed both moves just 320 ms into the freeze. A trial
  replying to every such acknowledgment added 172 quick replies in 120
  duels, 162 after acceptance, and increased long holds from 6 to 9.
  Rejected this version. Limiting the pilot to two or more placements
  cut the extra replies to 21 and reduced this specific hold from 1,520
  to 800 ms. Next verify that behavior in the shipped path and compare
  full-snapshot counts, lateness and stalls on independent profiles.

Checks use node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/online-session-{drop-hint,board-recovery}.test.js
and node scripts/architecture-fitness-check.mjs. Last verified code 45192e18.

## 22:55 CET | Confirmation and independent runs

After 8ae6fff9, code checkpoint 82ea47d8 changed
ffa/resync-input-barrier-adapter.js, ffa-p2p-game-state.js and ADR 0014.
A fast reply containing commands for one piece can miss earlier
commands from another. If a later snapshot first confirms the exact
fence while the peer is still waiting, repeat the bare fence once
halfway to the usual retry. No command payload, new timer, protocol
version or removed reliable replay. A stale round, new host, inbound
repair, retry or prompt receipt suppresses it. The two-piece case saw
zero replies before the fix. 49/49 online-session-drop-hint tests
and 545/545 related checks passed with the change, including the
fallback after a send exception. Architecture passed. Scoped lint
reported 12 existing line-length warnings in ffa-p2p-game-state.js.

* Repeated both incidents on the checkout. The pins harness preserves
  old behavior up to the episode, then enables all changes. The first
  3,819 duel trace entries and 11,699 drop trace entries matched their
  controls along with earlier packet and timing records. On 855436 a
  366-byte reply at 87176 ms moved host acceptance from 87720 to
  87464. Handshake 864 → 608 ms, board delivery 752 → 192 ms.
  Active freeze 1,520 → 800 ms (−47.4%). Input 380 had already been
  acknowledged. On 858455 confirmed 90–95 once each, 384 ms sooner.
  Subsequent packet loss draws change. No assumed global speedup.
* Ungated 120 capped duels at 82ea47d8 vs 1a1f410c gave 6 → 5 pauses
  over 1 s and worst 1,520 → 1,296 ms but **more** frozen time
  (319,632 → 338,816 ms, +6.0%, paired interval +0.44 to +12.24%)
  and 5,356 → 5,544 stale commands. Four-player capped holds over
  1 s fell 25 → 19, late inputs 59 → 41 and the worst rose from
  1,344 to 1,472 ms. Investigate this tradeoff before finalizing.
* Next compare another 40 independent duel links and isolate keeping
  the post-repair refresh where there is only one recipient. Then
  complete the matrix, mixed-version and endurance checks, build
  and suite. No in-progress edits to game files.

## 23:10 CET | Keep the movement queue clear

After 3fe58632, verified code commit 8f013616 changed
ffa/resync-coordinator.js and ffa/resync-context.js. On 51 of the first
late placements with over 80 ms of lead the command waited behind a
pair of same-frame receipts. Final receipt alone suffices when a
single binary chunk for this live request is applied as soon as the
network handler returns. Busy receivers still send progress and
a later final receipt. No new timers. Repeated completed chunks
get another final receipt without applying twice. Downloads and
multi-chunk transfers keep the prior flow. See ADR 0014.

* Two red cases saw two ACKs for one chunk. New coverage in
  online-session-board-recovery.test.js exercises both snapshot scopes,
  dropped final receipt, repeated chunk, busy and idle application.
  27/27 targeted and 676/676 across 38 related files passed. Scoped
  ESLint and architecture passed. Early test setup replaying an
  identical transport envelope hit the network duplicate filter.
  Repeating the chunk through the real sender tests a genuine resend.
* First compared an additional 40 duel links at 82ea47d8. Total
  active time fell 1.12% on that set. Across the two groups the
  change in time at 82ea47d8 was +15,520 ms, interval −9,008 to
  +41,408. Restoring a forced keyframe only in duels gave −0.38%
  on the first group alone. No basis to introduce a separate rule.
  Restricting the receipt saving to one-board captures alone missed
  most transfers and gave 19 long holds in 240 duels. Rejected.
* With 8f013616, the two 120-duel groups together had 747 → 365
  movement batches over 240 ms queued behind actual receipts
  (−51.1%). Active time 646,832 → 637,680 ms (−1.4%), over 1 s
  16 → 9 and stale inputs 10,816 → 10,330. Those three changes
  include zero within the paired 95% resampling intervals. The
  separate four-player set had 23 → 17 long holds but 38 → 59 late
  commands. All three groups used an isolated copy verified identical
  across src to 8f013616. The other panels run on the task checkout.
* The replay kit in a fresh directory passed all three incident
  checks. 1217 is a negative example. At 78504 ms the second receipt
  disappeared, but the next loss hit the input batch instead. Commands
  343–348 were still stale. Do not infer universal gains.
* All 20 partition cases, 84 epoch cases and 17 accompanying checks
  passed. Remaining steps are four-player panels, interoperability,
  the hour of simulated play, release checks, build and complete suite.

## 23:22 CET | Paired comparison on 8f013616

After checkpoint c200aa4b, compared 600 matches per build to 1a1f410c.
Three timed two-minute rounds per link, 40 links per panel. Two
separate groups of 40 link seeds, shared within each group. Same
seeded player policy, game seed and start level. The players adapt to
their boards so later inputs and packet loss draws can diverge.
Local serialized transports, 16 ms simulation steps, 80–240 ms link
delay, 8% loss, 2% duplication, 15% reordering, 5% burst loss in
groups of three. All but the Wi-Fi-only panel cap upload at 2 Mbps.
Active freezes exclude death and the player's own physics. Times in ms.

| Players, level, seed, panel | Active total before → after | Over 1 s | p95 | p99 | Worst | Stale commands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4, 1, 517564, capped | 788624 → 788000 | 25 → 23 | 768 → 752 | 1056 → 1024 | 1344 → 1424 | 59 → 51 |
| 4, 1, 517564, Wi-Fi only | 735424 → 708784 | 18 → 13 | 752 → 752 | 1008 → 976 | 1344 → 1360 | 50 → 45 |
| 2, 9, 7938, capped | 319632 → 324496 | 6 → 4 | 736 → 736 | 944 → 976 | 1520 → 1168 | 5356 → 5139 |
| 4, 1, 517564, second group | 786048 → 792240 | 23 → 17 | 768 → 768 | 1040 → 992 | 1504 → 1504 | 38 → 59 |
| 2, 9, 7938, second group | 327200 → 313184 | 10 → 5 | 736 → 720 | 1024 → 928 | 1792 → 1328 | 5460 → 5191 |

* 3,364 → 1,606 movement batches taking over 240 ms while queued
  behind repair receipts (−52.3%, paired 95% range −2,004 to −1,514).
  Trips of at least 500 ms in this subset fell 759 → 397. This is
  the clearest effect. All slow movement batches fell just 1.5%.
  Total keyframes fell 602,951 → 600,694. First and repeat chunks
  queued behind keyframes fell 911 → 857. Snapshot bytes fell 0.04%.
  Extra bare confirmations used 34,929 bytes for 95 replies. In these
  ungated runs 87 followed host acceptance and none clearly arrived
  first. The 800 ms result is from the isolated replay only.
* 82 → 62 active holds over one second (−24.4%). Active time fell
  2,956,928 → 2,926,704 ms (−1.0%). Stale commands fell 10,963 →
  10,485 (−4.4%) on 1,308,646 vs 1,308,611 commands. Resampling paired
  links 10,000 times gave intervals of −43 to +4 long holds, −110,736
  to +49,680 ms and −1,157 to +201 stale commands. All include zero.
* Four-player rejections combined rose 147 → 155. Replayed 7434684,
  the largest increase, with identical packet, timing and queue data.
  Its 11 rejects came from three locks. The first moves had 352, 144
  and 176 ms left and took 497, 225 and 200 ms respectively. One
  retransmitted. One fast copy was lost and two were late. Across both
  duel groups, 697 of 3,090 first rejections already trailed the host
  at send time. For another 1,020 the input batch itself retried.
* Strict diagnostic audit-captures.py **failed** on 8389662 round 2.
  Of 1,816 board repairs, 1,815 applied (control 1,864 of 1,866).
  The remaining peer stopped at 255824 ms, earliest delivery 255832,
  rematch 268120. The host had stopped at 255600. Independent receipt
  and boundary checks passed for all 6,793 starts. All four unapplied
  transfers including three full captures ended at the round boundary,
  down from five. Another 35 host transfers stopped at the boundary
  after peer apply. All 1,920 player views per version agreed with
  their final result. No frozen finishes or send or decode failures.

Next finish the mode and board matrix, production build and full suite.
Last verified code 8f013616. The kit includes scripts, seeds, the
strict failure output and all comparison summaries.

## 23:26 CET | Regression and release checks

After 87827649, verified no changes to game or test files since
8f013616. Linux x64 cloud CPU AMD EPYC 9V45, Node 24.22.3,
Vitest 4.1.12. All networking results are from independent local
game instances on simulated transports. No real Steam, dedicated
GPU, controller latency or rendered frame-rate evidence.

* Compatibility in both directions against 1a1f410c gave 192/192
  results in agreement in 48 games including 32 rematches. The wider
  matrix gave 410/410 in 86 games including 50 rematches and 28
  spectator views. All 996 presentations of the deciding boards
  passed. The underlying simulations still differed from the
  confirmed board in 558 observations (previous 547). 24 live stream
  samples were stale (previous 16). No transfer exhaustion, decoder
  failure, send failure or timer remaining after cleanup.
* The original round-stops.py check failed on case 10. A direct
  replay of cases 10 and 7 confirmed both transfers stopped exactly
  when the host synchronizer closed in the finished phase. Case 10
  stopped at 253795 ms. The outer loop sampled 253808. Case 7 both
  clocks read 386088. Wire and timing traces matched byte for byte.
  An extra whole-file check failed on new result record IDs. A field
  comparison found only those six random IDs differed. clock-stamp.sh
  checks their format and uniqueness and requires every other field
  to match. Kept the original strict checks and their failure logs.
* Eight players, raw v2, simulated Wi-Fi, seeds 281229, 772676,
  196536 on 1217. Three 20-minute rounds gave 170,429 inputs and
  41,053 hard drops, 24/24 agreed, 310/310 recoveries and no retained
  timers. Against the previous matched run, stale rejections fell
  2,116 → 1,964 but unconfirmed clear rejections rose 155 → 171.
  Total raw hold time rose 136,297 → 139,712 ms and worst rose
  1,184 → 1,328 ms. One run, no latency improvement established.
* Type check, type and lint ratchets, boundaries, architecture,
  theme lifecycle, release checks, production build and local Pages,
  boot and IP checks passed. Changed files had 0 lint errors and 12
  existing warnings. The repository lint baseline still has 56
  errors and 2,773 warnings. Store configuration lacks a Steam AppID
  and a privacy contact. Built with Vite 7.3.8 on an isolated copy
  of materialized sources. Added the review page for the local Pages
  check after verifying its Git blob. Mixed imports and large chunks
  still warn. No publish, merge, or push.

Next run the full suite alone and verify the review kit and branch.

## Final check and recovery

At 23:44 CET the full suite on 16c4b448 passed 33,832 tests in
1,753 files with no failures. Three existing skips involved the older
Three.js precompile behavior and the Crystal Cave minimal shader.
The multiplayer selection covered 3,823 passed tests in 241 files.
Nineteen regression cases were added in this follow-up. No rule,
timing or visual quality settings changed. The separate diagnostics
and their failures are documented above.

```bash
git log -1 --oneline
git status --short --branch
git diff --check 1a1f410c HEAD
git diff --exit-code 8f013616 HEAD -- src tests scripts public
npx vitest run --maxWorkers=1 --no-cache tests/unit/online-session-{board-recovery,drop-hint}.test.js
npm test -- --maxWorkers=2 --no-cache --reporter=verbose
npm run typecheck
npm run lint:ci
npm run check:release-gates
GOMAXPROCS=2 NODE_OPTIONS=--max-old-space-size=4096 npm run build
```

The accompanying kit includes the incremental Git bundle since
4153bd41, replay scripts, evidence and a two-machine checklist.
Configure the two checkouts as in README.md. Run
`bash "$kit/replay.sh" pins` for the controlled incidents and
`bash "$kit/replay.sh" matrix` for the five panels. The latter
exits nonzero on the strict board check. Also run
`bash "$kit/late-example.sh"` after matrix. Run
`bash "$kit/clock-stamp.sh"` after coverage-matrix.sh.
The latest code is 8f013616. The last commits are documentation.
Use git log or LOCAL_HEAD.txt for the tip. The branch is local.
Main and the local origin/main ref remain at 4153bd41. No failed
Git checkpoint, work in progress or unrelated changes.

### Next priorities

1. P1. Investigate high-speed commands that missed gravity despite
   starting with a live piece. Separate time spent waiting on the
   batch's own retransmission from moves made after the host advanced.
   Start with 1217 and 7434684. Keep rejection of obsolete commands.
2. P1. Repeat eight-player and four-player runs with independent loss
   schedules. Track unconfirmed clears and the remaining stalls behind
   keyframes. Verify actual Steam relay and direct play before release.
3. P2. Trace the 24 stale live samples and differences between the
   local simulation and the final board. Preserve the authoritative
   deciding frame. Measure real input-to-display latency on hardware.
