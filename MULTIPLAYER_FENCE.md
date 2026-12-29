# Multiplayer input replay and full snapshots

Started 2026-12-29 22:33:41 +01:00 Europe/Stockholm.
Branch codex/serenity-performance-2026-12-29 at
1a1f410c6f97ffcf4e87a225c5c1fc81a661d1b6 with a clean index,
working tree and untracked list. Continuing MULTIPLAYER_QUEUES.md
after the earlier fixed windows. Keep changes local.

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
