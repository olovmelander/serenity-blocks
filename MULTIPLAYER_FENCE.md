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
