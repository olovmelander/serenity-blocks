# Two-Machine Steam Validation Checklist

*Remediation plan Phase 1.7. This defines what "validated on real Steam" means — the
plan's most-cited release precondition. A release-candidate claim requires one full
recorded run of this checklist (see the Run Log at the bottom).*

## Method (solo-feasible)

- **Machines:** laptop + desktop on the same Steam account family (two accounts with the
  app, or Steam Family; Spacewar 480 works for pre-AppID drills but a real-AppID run is
  required before release).
- **Tier 0 first — mock transport:** every scenario below is first exercised cheaply with
  the in-process mock/BroadcastChannel transport (`?localMpTest=1` / `serenity.localMpTest`)
  so two-machine time is spent *confirming*, not exploring.
- **Flag matrix, not one-session-per-flag:** one two-machine session validates a named
  flag combination (see § Flag matrix). Record which combination each run used.
- **Instrumentation:** keep `netDiag` on (default). Before and after each scenario,
  snapshot the `netDiag` counters on both machines (screenshot or console copy).

## Preconditions (every run)

| # | Check | Pass |
|---|---|---|
| P1 | Identical build hash on both machines (`git rev-parse HEAD`; packaged: build id in support/startup log) | hashes equal |
| P2 | `npm run check:release-gates` green on the build's commit | exit 0 |
| P3 | `localStorage['serenity.netImpair']` unset on BOTH machines (unless scenario E) | unset |
| P4 | Graphics tier + refresh rate recorded per machine | recorded |

## Scenarios

### A — 10-minute 2-peer soak (DAS + cascade storms)
Host on machine 1 a **Free-for-all with the win condition Endless**, join from machine 2. (The
default match, first to 10 frags, is over in minutes.) Play 10 minutes with sustained DAS-held
movement (hold left/right through spawns) and deliberate cascade storms (stack for multi-wave
clears) on both boards. Each player is knocked out at least twice and comes back at a key
press. Then the host ends the match. Repeat once as **Survivor** with a 10-minute time goal.
**Pass:** `desyncsDetected == 0` and `resyncRequestsSent == 0` (desync-triggered) on both
machines; `deltaDecodeFailures == 0`; final board digests match on both ends for both
players; no console errors; no visible opponent-board stutter > 1 s; a knocked-out player
returns on an empty well with score, lines and frags kept, and the other machine never
shows them out again.

### B — Forced divergence → exactly one clean resync *(pairs with Phase 1.2)*
Mid-match, on the peer machine force a divergence from DevTools:
`window.__getFfa().players.get(<ownId>).score += 1000` (or mutate a grid row), then
keep playing ≥ 10 s.
**Pass:** exactly **one** `forceLocal` resync fires (netDiag `desyncRecoveries` +1, not
more); the board visibly self-corrects within ~1 s; play continues clean for 2 min after
(`desyncsDetected` does not climb — no oscillation).

### C — Host migration mid-match *(three participants)*
With **three** players in the match, kill the host process (Task Manager, not graceful
quit) during active play with garbage in flight. With two machines only, killing the host
leaves one player, so the match is over and that player wins it: that proves a departure,
not a migration.
**Pass:** election completes ≤ 10 s; both survivors read "<name> is now hosting this
match."; match continues; a player who was knocked out when the host died still comes
back at a key press;
`migrationEpoch` adopted when the flag is on (no stale-epoch packets applied); **no
duplicate garbage** lands after migration (compare pending-garbage counts before/after);
no double-application of buffered inputs.

### D — Disconnect → rejoin inside the held seat *(three participants)*
With three players, one peer's game is killed and started again, rejoining the same lobby
while its seat is held: the host calls a player gone after 5 s of silence and holds the
seat 10 s more (requires `downloadJoin` in the matrix). With two machines the kill ends
the match instead.
**Pass:** rejoin lands as the same player (attribution/frags preserved), board adopted
from the idle-window snapshot, `deltaDecodeFailures == 0`. In a free-for-all the returner
is out and plays at a key press: `awaitingSpawn` until that key is the correct state, not
a stuck one. In Survivor they wait for the next round. A rejoin after the hold has
expired is a new drop-in with zero frags.

### E — Impairment matrix (dev-gated harness)
Use a fresh profile with no stored impairment settings. Restart the joining client with
`?netImpair=lossy` (5% loss) for the first pass and `?netImpair=1&netDelay=50-200`
for the second. Play 5 min per pass. The explicit opt-in enables the delay range.
Leave the host unimpaired. In a developer build, check both consoles after joining.

```js
window.serenityBlocks.gameModeManager.getCurrentMode().ffaGameState.network.getNetworkImpairmentStats()
```

Confirm `enabled` is true on the peer only. For the second pass check
`config.minDelayMs` is 50, `config.maxDelayMs` is 200 and `config.lossPct` is 0.

**Pass:** gameplay remains playable; `resyncRequestsSent ≤ 1` per 5-min pass;
`deltaDecodeFailures == 0`; recovery always converges (no permanent drift). Confirm the
harness reports **inert** on the unimpaired machine (Phase 1.4 gate).

#### Additional hard-drop check

On the default simulation clock, give the joining client
`?netImpair=1&netDelay=160&netReliableDelay=370`. This adds 530 ms to reliable sends
and 160 ms to the optional copy, before actual network transit. Move a piece sideways
near the floor, then hard-drop about 100 ms later. Compare both wells before and
after the reliable messages arrive. Repeat after a rematch. On the host, inspect
the recent gameplay events while the match is still active. The filter excludes
the initial lobby download. The first column identifies the round.

```js
window.serenityBlocks.gameModeManager.getCurrentMode().ffaGameState.getNetEventLogSnapshot()
    .filter(({ phase, type }) => phase === 'playing'
        && ['input_drop_original', 'input_rejected', 'resync_started'].includes(type))
    .map(({ gen, type, data }) => [gen, type, data.count, data.reason])
```

An `input_drop_original` entry confirms that the host had already received those
commands. Verify one lock, one score change and no repeated move on the new piece.
A copy that misses the lock must leave the new piece untouched. Record any
`stale_placement` or recovery alongside the video. The log holds 512 events, so an
empty sample is inconclusive. Repeat with impairment off on both machines to
separate native Steam delivery from artificial delays.

#### Check a gravity lock on the joining computer

Keep the same impairment. Let a piece rest on the edge of a stack.
Just before gravity locks it, tap sideways off the edge and hard-drop
immediately. A late move can leave the host's last piece one column
over and a row or more higher. Repeat while another board is clearing
lines and again after a rematch. In the joining client's developer
console, run this while the match is active.

```js
window.serenityBlocks.gameModeManager.getCurrentMode().ffaGameState.getNetEventLogSnapshot()
    .filter(({ phase, type }) => phase === 'playing'
        && (type.startsWith('late_') || type.startsWith('resync_input_')))
    .map(({ gen, at, type, data }) => [gen, at, type, data])
```

For `late_lock_applied`, check that the previous lock matches the host
and that the next falling piece responds immediately. Confirm one score
change and no second drop when the delayed input arrives. A late
garbage repair has a separate `late_garbage_applied` entry. If the
evidence is incomplete, expect normal recovery. Pair `resync_input_frozen`
with `resync_input_completed` or `resync_input_barrier_cancelled` by
`gen` and `data.requestId`. Subtract the two `at` timestamps on that
computer to estimate the hold in milliseconds. An attempt where the
move reached the host before lock does not test this correction.

### F — Spectator + drop-in join during an active cascade
Third participant (or the rejoining machine) joins as watch-only spectator during a
cascade storm; then a drop-in join (flag on) also during a cascade.
**Pass:** join is deferred to the next idle window (no mid-cascade snapshot adoption);
spectator sees frozen-piece-free boards (RAF fix holds); the drop-in plays at a key
press in a free-for-all and from the next round in Survivor; host `pendingResyncs`
drains to 0.

## Flag matrix

One session validates a combination. Suggested ladder (record actual):

| Matrix id | Flags on top of defaults |
|---|---|
| M0 | defaults only (peerLocalSim/localBoardHold/holdStats/garbage* = on, rest off) |
| M1 | M0 + `migrationEpoch=1&readyBarrier=1` |
| M2 | M1 + `downloadJoin=1` (enables scenario D/F drop-in) |
| M3 | M2 + `simTickNetcode=1&adaptiveInputJitter=1&adaptiveInterp=1` |

## Pass/fail counter reference (netDiag deltas per scenario)

- `deltaDecodeFailures`: **0** in every scenario.
- Desync-triggered resyncs: **0** (A, C, D, F); **exactly 1** (B); **≤ 1 per 5-min pass** (E).
- Snapshot bytes p95: within `perf-budgets.json` once baselined (record the number now).
- Reliable-message rate: record; no sustained growth over the soak.

## Run log

| Date | Build hash | Machines | Matrix | Scenarios passed | Notes |
|---|---|---|---|---|---|
| — | — | — | — | — | *no full run recorded yet* |
