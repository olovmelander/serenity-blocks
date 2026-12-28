# Multiplayer responsiveness · 28 December 2026

New session from 09:24 CET (Europe/Stockholm). The earlier overnight
windows are complete. No new deadline specified. Keep this session's
fixes local. See [the previous report](LOBBY_NIGHT_REPORT.md) for prior
evidence and limits.

- Clean start on `codex/serenity-overnight-2026-12-27` at
  `bc0189503bf13ad12042a4823ab095e441b7caa9`. No staged, unstaged or
  untracked work. Read AGENTS.md, architecture index and ADRs. Prior
  tested source `e41901b`, test checkpoint `7a73b2a`.
- At 09:25 verified the requested 102-commit fast-forward of this branch
  alone from 2980240 to bc01895 with git ls-remote. Local and remote main
  remain 07adf67062f663e7f3c50d79a8511f5ea3a1430a.
- Recheck branch, recent commits, both diffs and untracked files on
  resume. Scratch tools and profiles in /workspace/scratch/sb-response-28.
  Chromium software GPU, mock transport and simulated networks here.
  Live Steam, native GPU and controller checks need target hardware.

## Coverage and next action

1. Reproduce late opponent locks with two players and a spectator.
   Separate command receipt, simulation, snapshot, application and draw.
2. Check broadcast cadence and idle traffic. Exercise host loss,
   repeated rounds, stalled rendering, input bursts and teardown.
3. Verify with current multiplayer tests, network simulations and a
   production build. Preserve rules, visual quality and wire compatibility.

## 09:36 CET · First reproductions

Initial log 4ccb4de. No pending working tree edits. The partial checkout
tried to fetch data for git archive. Stopped that export and copied the
verified source and config from bc01895 to the scratch baseline instead.
The first browser setup hit a Vite dependency reload (HTTP 504). Stopped
the invalid run and reused the warmed dependency cache for both arms.

- **P1, c6ed568.** The host skipped an in-place rotation, a piece change
  at matching coordinates, a repeat pose after a lock and a waiting-seat
  transition. All four failed with only one send. snapshot-codec.js now
  retains scalars from the actual outgoing snapshot, reusing a record
  per seat. No wire fields changed. 87 tests passed in eight files.
- **P1, 979dcc3.** A peer hard drop reached the host at 45.407 s in
  preA. Its changed grid appeared at 46.034 s while the host remained
  on simulation tick 58 and frame 341. A one-second gap in fake frames
  advanced zero game time on the original. The online loop now uses
  its existing timeout driver when frames stop for 50 ms, without
  producing extra draws. The simulation tracks elapsed time separately
  from liveness checks. Blocked threads keep the 300 ms cap. The
  ordinary 4, 7, 16 and 33 ms paths, fixed clock and offline clock are
  covered. An initial handoff counted 232 ms in 130 ms. Corrected and
  retested. 173 tests passed in eight files including migration.
- **acb474d.** Four real game instances with fake time and serialized
  loopback. The original host remained at sequence 50 despite applying
  the lock. With the fix, the new board reached the other peer and
  spectator within the 112 ms check without a host render. 129 cases
  passed across placement, attack parity, final boards and recovery.
- Node 24.22.3. Reproduce in the checkout with the following commands.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{ffa-snapshot-cadence,snapshot-codec-cascade-signal,ffa-download-join,online-session-spectator-migration,ffa-respawn,ffa-round-restart-reset,online-session-match-lifecycle,ffa-p2p-game-state-input-hooks}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-loop-stall,unified-loop-*,ffa-p2p-game-state-input-hooks,online-session-departures,online-session-match-clock,online-session-host-loss,online-session-round-delivery}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/online-session-{placement,attack-parity,round-recovery,final-boards}.test.js
```

Next compare the repeat runs with and without Wi-Fi impairment and
check eight-player CPU costs. The first 8+8 clean rounds matched all
72 remote canvas observations. The worst peer input to host snapshot
went from 668.8 to 66.1 ms. These are small, software-rendered samples.

## 09:48 CET · Clock and input ownership

Previous log c302d92. Last verified fix 090d026. Local only, branch clean
after each commit. Repeat commands below. Counts overlap across checks.

- **P1, 56fb7f8.** An animation timestamp before promotion counted
  64 ms instead of 16 ms. The online loop now initializes the last
  simulation step at the clock transition. 79 tests passed.
- **P1, 339beb0.** At seed 1630 a double left the actor stuck on
  placement 5 for over two seconds with no next piece. Online physics
  waits now race a timer just past the animation deadline against the
  browser frame and cancel the loser. Host and peer, legacy and V2,
  all four red cases reached placement 6 with one attack even on thaw.
  146 related tests passed. Eight additional mock-network combinations
  with incoming garbage passed. Three inherited physics lint errors remain.
- **P0, 090d026.** Isolate H0 until P1 takes over. A P2 move acknowledged
  only by P1 left P2 unable to move for at least 21.2 seconds when H0
  returned. The inverse happened when P1 missed H0's last snapshot before
  a permanent crash. Both waited for commands the peer had discarded.
  The input batcher retains a round-local ring capped at 4096 commands,
  restores it on authority change and drops it on producer reset. An
  optional appliedSequence hint on PREPARE avoids uploading a known
  prefix. READY and authoritative validation are unchanged. A returning
  fixed-clock host resumes the original command stream. Variable-clock
  predictions during that split yield to the fixed host's exact state.
  Four failing loopback cases now accept further input and agree with
  their host by the 1.6 s check. 380 passed in 20 files, touched-file
  ESLint zero errors and 12 existing line-length warnings on the game class.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-loop-stall,unified-loop-*,online-session-{succession,host-loss,spectator-migration}}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{physics-callback-schedule,cascade-resolver-differential,ffa-cascade-hold,online-session-attack-parity,online-session-placement,online-session-final-boards,match-compatibility}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{ffa-input-batching,ffa-round-fence-and-reconcile,ffa-p2p-game-state-input-hooks,ffa-migration-epoch,ffa-resync-*,ffa-round-restart-reset,steam-networking-host-migration-transport,online-session-{input-handoff,host-loss,round-recovery,succession,round-delivery,spectator-migration}}.test.js
```

Next retire outstanding line clears after a confirmed departure, host
demotion or repaired round start. Repeat the browser runs with warmed
dependencies. Vite reloaded preB, wireB and preC during startup, so those
runs cannot establish latency or match correctness.
