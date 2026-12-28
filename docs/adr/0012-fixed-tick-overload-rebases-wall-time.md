# 0012 — Fixed-tick overload rebases wall time, not tick IDs

- **Status:** accepted
- **Date:** 2026-07-12
- **Plan hook:** ARCHITECTURAL_REMEDIATION_PLAN.md § 5.3 (explicit catch-up/warp policy)

## Context

The fixed FFA runner executes at most five canonical ticks per timer callback. Its initial migration
policy also capped newly elapsed time at 250 ms and retained only one owed tick. A 250 ms callback
therefore simulated roughly 100 ms and silently discarded the rest, below the plan's stated 300 ms
overload boundary.

The plan's phrase “warp forward” is ambiguous. Jumping only `simTick` or `GameState.simFrame` would
create state that the simulation never produced. A real skipped-tick operation would also have to age
every integer timer, advance every jitter cursor, assign dispositions and ACKs to skipped input,
update peer projections, and serialize the discontinuity in match artifacts and resync snapshots.
Those semantics do not exist yet.

## Decision

Canonical simulation tick IDs remain contiguous. The runner may retain at most 300 ms of total
wall-time debt, execute at most five ticks per callback, and carry all retained debt across later
callbacks. Debt beyond 300 ms is discarded as a wall-time rebase and emits `sim_clock_warp` with the
requested, retained, and discarded durations. Merely having a catch-up backlog does not emit a warp
and does not discard time.

Pause/resume is a separate case: the timeout owner reanchors its monotonic origin, so paused time is
never submitted as simulation debt. Packaged Electron keeps the timer active in occluded windows via
`backgroundThrottling: false`; ordinary browsers are not claimed to provide that guarantee.

The default-off normal single-player adapter uses the same five-step/300 ms policy. Its existing
`FrameRateController` remains the sole timer owner, while a session generation plus exact `GameState`
identity fences stale logic/render callbacks across stop, restart, and mode replacement. Player-0
keyboard/gamepad edges drain inside `advanceTick`; fixed input-initiated drops carry the explicit
`{ fixedTick: true, inputPhase: true }` token and gravity carries `{ fixedTick: true }`. Pause clears
held canonical input before the timer origin is reanchored.

Normal single-player also latches its simulation-clock identity independently of the runtime flag, because
game-over teardown retires that flag before persistence runs. The unversioned local high-score table and
Steam leaderboards/aggregate stats accept only `legacy-variable-v1` sessions. Experimental fixed sessions
still finalize and auto-save their versioned demo and show an explicitly unranked session modal, but do
not query, present, or contaminate legacy result stores; unknown future clocks fail closed until §5.8
versions those sinks. Stop captures one immutable generation-stamped bundle containing the exact
`GameState`, simulation clock, demo, and demo ID. Restart waits for that teardown, deactivation waits before
clearing state, persistence consumes only the bundle, and stale generations cannot present result UI.

Infinity is the third default-off consumer of the same runner and overload policy. `FrameRateController`
remains the sole timer owner; the mode latches deterministic board-anchor spawning, per-player input
handling, reduced-motion hit-stop policy, and `fixed60-v1` into one generation-stamped session. Fixed
keyboard/gamepad commands drain inside `advanceTick`, and input-initiated drops carry the same explicit
timing token as normal single-player. Render is observer-only. The runner's `afterTick` seam computes
Infinity top-row truth, bounded expansion, row-reach stats, and the one-shot roof transition only while
async physics is stable, then hands `rowsAdded` to presentation-only camera compensation.

Infinity stop captures exactly `{ generation, gameState, simulationClock }`, synchronously retires the
timer and input owners, drains captured physics, and fences restart, deactivation, exploration, delayed
camera work, spawn, game-over, modal, and event continuations by generation. Flag-off starts still latch
`legacy-variable-v1`, so existing ranked behavior is unchanged; fixed or unknown clocks are unranked and
cannot write any local or Steam legacy sink until §5.8 versions those stores.
The remaining legacy BoardJuice global-input decoration is owned by a UI-layer identity adapter, not the
core mode, and disposal restores globals only while that exact adapter is still installed.

Odyssey is the fourth default-off consumer. It latches one clock for the whole mode activation and copies
that identity into each generation-fenced level-attempt bundle, so retry cannot mix clock rules or retarget
an old cascade continuation. Fixed attempts use FrameRateController as their sole timer, drain player-0
input inside the canonical tick, move time/victory/roof decisions to the stable `afterTick` boundary, and
keep render observer-only. Infinity-based authored levels use the board-derived spawn policy with a virtual
simulation window that includes their starting garbage rows and an explicit first-spawn bottom anchor;
later spawns return to occupied-board derivation. The same board policy applies to legacy Odyssey
Infinity/hybrid attempts: paused exploration and camera interpolation cannot cause a spawn inside
the stack. Their default virtual window uses the actual capped seeded-row count. Experimental/unknown clocks may
show run metrics and preview stars, but cannot mutate campaign progress/attempt/session saves, query or
write Steam boards, or emit the save-driven cloud sync until Phase 5.8 versions those sinks.

Odyssey's Beat the Bot orbs use the legacy clock for both boards as one attempt, including when the
experimental fixed clock was requested. A later solo orb keeps the activation's latched fixed policy.
The existing FrameRateController owns the duel loop; the headless match owns no driver. Round reset and
attempt retirement drain both boards, including rejected physics promises, and callbacks fence the exact
attempt and round generation. Frag attribution is captured when a death is first recorded, so a cascade
finishing later cannot receive credit for that death. This follows the same whole-match unsupported-bot
fallback as Local Multiplayer below.

Local Multiplayer is the fifth default-off consumer for standard all-human matches. One match-wide
runtime owns the accumulator and advances eligible boards in stable player-index order, so every render
callback completes zero or more whole player barriers. The match clock persists across round resets;
per-board clocks and a round-duration baseline restart. Fixed result-rate metrics use the captured match
and round simulation clock rather than countdown, pause, victory-animation, or teardown wall time.
Per-player keyboard/gamepad adapters claim exact GameState identities and drain the shared input engine
inside each board tick. Top-outs are collected through the exact round owner and resolved once after the
current barrier, with one batch win-condition check, so simultaneous deaths cannot award a lower-index
player by traversal order.

The Local adapter never displaces a foreign FrameRateController or input adapter. If either controller
cannot accept exact ownership, every board is atomically relatched to `legacy-variable-v1` and the
extracted legacy RAF path starts instead. The initial rollout also used that fallback for bots,
Hot Potato, time limits, and Infinity LMS. The November 18 amendment below records the seeded bot
and cascade migration. The remaining rule variants use wall-time policy or a renderer-derived
simulation camera. Always-seeded match artifacts and §5.8 result versions remain open.

The October 2026 local Infinity repair replaces that renderer-derived spawn camera with the existing
board-anchor policy. Infinity LMS still falls back as a whole match: this repair does not certify or
activate fixed-tick Infinity multiplayer rules, bots, or its asynchronous cascade continuations.

Supported fixed-clock starts now capture an immutable legacy RNG descriptor before the first piece bag.
Single Player does so independently of demo recording; fixed Infinity and Odyssey attempts own the same
descriptor in their lifecycle bundles; and Local Multiplayer shares one descriptor across every player
and fences in-place round resets by descriptor identity. This preserves the shipped LCG while making the
dark fixed paths reproducible. It does not activate `rngV2` or make the RNG algorithm negotiable; §5.8
still owns that rule change.

The timer-free single-board runner exposes an `afterTick` maintenance seam. It runs only while the
captured generation and exact `GameState` still own the session, after `advanceTick` completes and
before another catch-up tick begins. A stopped or replaced owner cannot receive the callback, and a
throwing callback consumes the completed tick's debt before the error propagates.

If a live online FFA **peer** discards wall-time debt, it requests an exact authoritative resync only
after all retained ticks in that callback finish and the captured round/run ownership still holds. The
request is suppressed while join/download/apply/input-barrier recovery is already active and is paced by
the transport and host cooldowns. The peer does not freeze input itself; the authenticated PREPARE token
continues to own freeze, retained-history flush, and release. A warped **host** remains the canonical state
owner and neither imports peer state nor proactively fans a large resync burst to every peer. Any replica
that actually diverges from a host rebase uses the existing confirmed-digest path to request its own exact
recovery.

## Consequences

- Short stalls below 300 ms are time-conserving and drain over bounded callbacks instead of being
  silently dropped.
- Overload cannot create a catch-up death spiral or impossible gaps in replay/input tick IDs.
- Normal single-player, Infinity, Odyssey, and standard all-human Local Multiplayer can exercise the
  canonical clock behind `fixedTick` without changing DemoPlayer or any flag-off legacy loop.
- Fixed-clock demo recordings use rules version 2.1 and are stamped `fixed60-v1`; legacy recordings
  remain version 2.0. The legacy DemoPlayer accepts explicit or
  missing `legacy-variable-v1` only and rejects fixed artifacts until a fixed replay adapter exists,
  so experimental recordings cannot be silently replayed under different clock semantics.
- A unilateral peer warp automatically enters the existing exact recovery transaction without inventing
  skipped simulation state. Host rebase recovery remains replica-initiated and digest-targeted, avoiding
  an unpaced N-peer reliable burst before §6A.8.
- Any future true tick-skipping design must replace this ADR with complete timer, input, artifact,
  and resync semantics rather than incrementing counters in isolation.

## Enforcement

`tests/unit/fixed-tick-clock.test.js` pins the 299/300/301 ms boundary, accumulated debt, overload
telemetry inputs, and lossless bounded drainage. `tests/unit/ffa-p2p-game-state-input-hooks.test.js`
pins contiguous FFA tick IDs and the `sim_clock_warp` payload. `ffa-clock-warp-recovery.test.js` pins the
peer/host ownership split, post-tick ordering, active-recovery guards, stale-round suppression, and the
request-to-PREPARE composition; `steam-networking-resync-request.test.js` pins transport cooldown and
telemetry. The Electron entrypoint source tripwire
in `tests/unit/electron-background-throttling.test.js` pins the packaged-window timer policy.
`single-player-fixed-tick.test.js` and `single-player-fixed-tick-mode.test.js` pin 30/60/144 cadence,
the same overload boundary, pause/stale-owner fences, player-0 adapter identity, legacy callback
shape, fixed drop tokens, and DemoPlayer exclusion. `demo-replay-clock.test.js` pins clock-stamp
compatibility and the fixed-artifact rejection gate. `single-player-result-compatibility.test.js` pins
the teardown-order clock latch, immutable bundle ownership, deferred physics/demo/save restart and
deactivation races, legacy persistence, and fixed/unknown fail-closed behavior. The focused game-over
modal suite (`game-over-modal-result-compatibility.test.js`) pins unranked markup, zero legacy
rank/stat/leaderboard access, and stale async presentation cancellation.
`infinity-result-lifecycle.test.js` pins exact frozen stop bundles, synchronous invalidation, deferred
physics/restart/deactivation races, generation-fenced callbacks, exploration pause ownership, delayed
camera/listener/input-wrapper cleanup, stale result suppression, legacy parity, and fixed/unknown
fail-closed results. `infinity-fixed-tick-mode.test.js` pins sole timer/input ownership, fixed drop tokens,
observer-only render, stable-only maintenance, expansion compensation, roof transition, legacy callback
parity, and hit-stop independence from live settings/theme tiers.
`infinity-fixed-tick-determinism.test.js` composes the real runner, seeded board-anchor spawn policy,
zero-wave fixed lock/spawn, and Infinity maintenance to an equal canonical projection at 30/60/144 Hz.
`legacy-board-juice-input-wrapper.test.js` pins active-session decoration and replacement-safe disposal.
`odyssey-fixed-tick-mode.test.js` pins activation-clock latching, FRC/input ownership, fixed command timing,
observer-only render, stable victory/roof maintenance, authored starting-row spawn parity, legacy loop
shape, and fail-closed campaign/Steam/deactivation behavior. `odyssey-level-session-lifecycle.test.js`
pins exact attempt retirement and cascade draining; the focused Odyssey results/failure modal compatibility
suites pin explicit unranked presentation and zero Steam leaderboard reads.
`odyssey-infinity-camera-spawn.test.js` pins real paused camera navigation followed immediately by
hard-drop/physics, authored seeded first spawns and post-cascade anchors under the legacy clock.
`odyssey-minimap-controls.test.js` pins finite, centered navigation, exploration pause ownership and
retired-map listener fencing.
`local-multiplayer-fixed-tick.test.js` pins the shared player barrier, 30/60/144 cadence, overload and
pause-debt policy, match-versus-round clocks, exact per-player input routing, and stale-owner disposal.
`local-multiplayer-fixed-tick-determinism.test.js` composes four real seeded boards, canonical commands,
fixed spawn callbacks, board digests, and PRNG projections at 30/60/144 Hz; the production-controller
input-routing suite pins keyboard P1 plus gamepad P2-P4 ownership and same-player device rejection.
`session-rng.test.js` pins strict seed-zero handling, descriptor immutability, legacy sequence/bag/cursor
parity, controlled generation, and descriptor/generator reset as one lifecycle boundary.
`local-multiplayer-fixed-mode.test.js` pins sole FRC/render ownership, fixed command/callback policy,
unsupported whole-match fallback, foreign/refused-owner preservation, legacy RAF parity, batched top-out
resolution, and fixed simulation-time result metrics. `local-multiplayer-loop-ownership.test.js` pins
configuration, loop, round-reset, and delayed continuation generations across stop/replacement.
`single-player-fixed-tick.test.js` additionally pins `afterTick`
ordering, stale/stop/replacement fencing, and throw/debt semantics;
`infinity-simulation-maintenance.test.js` pins the renderer-free Infinity truth seam.

### 18 November 2026 amendment for seeded bot matches

Standard local matches with a bot default to the shared fixed clock. Their seeded
slot controllers enqueue the same input commands as other seats at each board's
turn in the barrier. The match seed determines each round and each slot's
judgment and movement timing. The explicit variable-clock setting, unavailable
clock ownership, Hot Potato, time limits and Infinity LMS select the whole-match fallback.

When a local update arrives before the next logical tick, an active gravity search
may evaluate up to that next tick's batches on its existing public snapshot.
Each seat still consumes its own batches on the board clock. Only a board tick
can select a move, draw a mistake, adopt a route or emit an input. A change in
incoming rows invalidates the old plan at the next observation.
The seeded two-seat test in `local-multiplayer-fixed-mode.test.js` exercises
normal mode startup, both bot schedulers and a catch-up frame at 60 and 165 Hz.

Live Odyssey rival matches keep the existing duel owner and gameplay callbacks.
It advances both wells together in 60 Hz steps and passes that exact elapsed time
to gravity and lock scoring. The display timestamp continues to sample gamepads.
The historical campaign
instrument uses its pinned duel implementation and original rival tiers.

In these matches the board clock also advances each clear hold, gravity row and
settle delay. The generator in `physics.js` is shared with resolved animation
replay. It commits scores, level changes and callbacks at the existing wave
boundaries. Round retirement drains both boards before reset. The replay test
compares input dispositions, ordered waves, routed garbage, board connectivity
and score across cadences, including a catch-up during play.
[Rebuild measurements and replay coverage](../BOT_AI_REBUILD_HANDOVER_2026-11.md)

## Recording variable-clock solo games — 2026-12-27

The normal solo clock stays `legacy-variable-v1` with v2.0 rules.
A recorded command's 60 Hz frame can straddle a lock or a hit-stop
boundary. The recorder now keeps the live command time and an optional
`sim.motion` version 1 track. The track stores a spawn time per piece
for the lock bonus and a gravity event only when a piece falls or locks.

- A number is the exact simulation time of a one-row fall before any
  command at that time. A triple gives the preceding command count,
  exact time in milliseconds and row count. Zero rows means an automatic
  lock on a grounded piece. A triple disambiguates ties with input polling.
- The player merges the two ordered streams. Collision, deal, scoring
  and cascades still use game code. Recorded timing already includes
  any animation waits. Checkpoints store both cursors. An inconsistent
  checkpoint can be skipped, and an invalid track fails loading.
- Original v1 and older v2 files retain their frame-based interpretation.
  Their exact order inside a frame cannot be recovered. The separate
  v2.1 experimental fixed clock remains excluded from this player.

See `tests/unit/demo-motion.test.js` and `tests/unit/demo-replay-clock.test.js`.
