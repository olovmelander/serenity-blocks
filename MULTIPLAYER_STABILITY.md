# Multiplayer stability · 28 December 2026

Started 15:36 CET in Europe/Stockholm. The earlier overnight deadlines
are complete and unchanged. This follow-up has no new deadline.

- On codex/serenity-overnight-2026-12-27 at
  ac4f8ddac61712cb6c7827ea5c153c5d51a16819. No pre-existing staged,
  unstaged or untracked changes. Already 22 local commits past bc01895.
  Keep new commits local and leave main untouched.
- Read AGENTS.md, the architecture index, relevant decisions and prior
  journals. See [the preceding report](MULTIPLAYER_RESPONSE.md).
- Scratch replay fixtures in /workspace/scratch/sb-repair-28. The base
  copy contains the starting sources. Profiles and traces stay outside Git.
  Node 24.22.3, four CPU equivalents and 16 GiB. Mock links and software
  rendering here. Live Steam, native GPUs and controllers remain untested.

## Initial checklist

1. Reproduce resyncs and measure time with controls blocked. Identify
   the cause before changing prediction or recovery.
2. Count host bytes on matched workloads. Preserve the cadence of
   visible changes, acknowledgements, keyframes and late-join recovery.
3. Stress rematches with a watcher. Check retained heaps, listeners,
   timers and board history.
4. Repeat multiplayer, mixed-build and full regression checks and build.
   Check the branch, diff and local recovery bundle before handoff.

Next start the long-session control and trace impaired games at the
same seeds as the preceding audit. No fixes claimed yet.

## 15:52 CET · P1 late garbage and unnecessary recovery

Initial checkpoint b805fa3. Last verified code af91d46. A host that
lifted a board one lock before its owner could send three snapshots of
that older position after the peer had already caught up. The comparison
against the original history froze controls for an exact repair. On
seed 1630, 320 ms upstream and either 96 or 160 ms downstream, two
tests observed one unnecessary request apiece before the fix. Both now
see zero. Moving the holes on the peer still triggers exactly one repair
and restores the host board.

- In ffa/garbage-insert.js and ffa/peer-board-agreement.js, remember only
  the placement and row count of a clean local lift. Check the original
  well shifted by that count, matching holes, new garbage colours and
  four added cells of the expected type. No changed thresholds, timers,
  simulation writes, attack routing or protocol. The usual comparison
  runs on the next placement. New coverage in online-session-attack-parity.
- The targeted selection below passed 286 tests across 13 files. Types
  passed and ESLint found only an existing long line in garbage-insert.js.
- In the first 12 matches requests fell 136 → 107, total input holds
  71,616 → 57,824 ms. Holds over a second rose 7 → 8. Repeated on four
  additional link seeds before assessing duration.

### Five link seeds, 60 games and 210 final views per arm

| Profile | Requests before → after | Sum of peer holds in ms | Holds over 1 s |
| --- | ---: | ---: | ---: |
| 4-seat clean, level 1 | 10 → 10 | 640 → 640 | 0 → 0 |
| 4-seat lossy, level 1 | 138 → 115 | 51,216 → 44,928 | 1 → 0 |
| 4-seat Wi-Fi, level 1 | 378 → 284 | 235,264 → 182,944 | 35 → 32 |
| 2-seat Wi-Fi, level 9 | 169 → 147 | 84,480 → 77,776 | 5 → 6 |
| All | 695 → 556 (−20%) | 371,600 → 306,288 (−17.6%) | 41 → 38 |

All final views agreed. Requests fell on all five seeds. Recorded holds
fell 670 → 537. Duration of the remaining holds was mixed, p95 1,024 →
1,040 ms and max 1,712 → 1,760 ms. Requests when owner and live host
agreed on placement, score, lines and occupancy fell 64 → 2. That
diagnostic cannot alone prove a request is false. Snapshot bytes rose
375,607,930 → 378,410,329 (+0.75%). Both runs recorded 143,062 inputs
applied. Each simulated link used independent production loops, mock
transport, three timed two-minute games per case. Starting seeds 517564
(4 seats) and 7938 (2 seats). The bots react to the game, so subsequent
inputs and impairment draws can diverge after a changed recovery.

Run from the root with d pointing to the configured QA tools. Use
control for ac4f8dd and lift for af91d46, with unique output names.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,online-session-attack-parity,online-session-placement,online-session-input-handoff,online-session-round-recovery,online-session-final-boards,ffa-peer-local-sim,*garbage*}.test.js
for arm in control lift; do
  for link in 35122 27 1217 84003 192331; do
    CASES=10,4,0,3 QA_CPU=2 LINK=$link bash "$d/observe.sh" "$arm$link" "$arm"
  done
  python3 "$d/summary.py" "${arm}35122,${arm}27,${arm}1217,${arm}84003,${arm}192331"
done
```

The Chrome control completed 48 rounds with no validation errors.
Next check traffic between moves and CPU allocation on receive. Then
repeat the browser, compatibility, full-suite, matrix and build gates.

## 15:59 CET · P2 snapshot traffic and receive cost

Verified checkpoints d5f56cf (first comparison), 7903126 (wire timing)
and b722676 (last code, receive cost).

- In ffa/snapshot-codec.js, the gravity clock alone used to trigger 30
  broadcasts per second. Conversely a blocked input with a stationary
  clock could remain unacknowledged. Both cases failed first. Send ACKs
  next slot, retain two repeats for loss, then combine quiet clock updates.
  Preserve the 30 Hz opportunities for visible movement, clears, pending
  recovery, fixed ticks and reliable keyframes. Maximum gap in the still
  fixture rose from 48 to 80 ms. The delay buffer here is 90 ms. No
  changes to tick rate, graphics or protocol. 980 tests across 47 files
  passed, including 14 new cases in ffa-snapshot-cadence. Types and
  ESLint passed on the changed pair.
- In network/snapshot-contract.js, use a fresh array for an empty queue.
  Keep deep copies of nested attack metadata. A new snapshot-contract test
  failed before and passed after. The test originally had two inherited
  ESLint errors and the source one warning. Wrapped those lines without
  changing rules. Both files now lint clean. 130 tests across seven files
  and types passed. The first paired CPU runs saved 3,787 deep clones on
  541 snapshots. Repeat timing with the final source and report spread.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{online-session-*,*snapshot*,ffa-download-join,ffa-round-restart-reset,ffa-respawn,ffa-p2p-game-state-input-hooks,steam-networking-*}.test.js
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{snapshot-contract,*binary*encoding*,*binary*snapshot*,snapshot-frame*,*network*wire*,online-session-attack-parity,online-session-spectator-migration}.test.js
npm run typecheck
```

Next run the full multiplayer matrix, identical-seed comparisons,
48 browser rounds, production build, source gates and full tests.

## Combined comparison · ac4f8dd to b722676

Checkpoint f2532e8 kept production code unchanged for the remaining gates.
With all three changes, all 210 final views agreed across the 60 games.
All five link seeds improved in requests, active hold time and host
snapshot bytes. The two-minute matches use virtual clocks. The bots made
143,062 → 143,728 applied inputs (+0.47%). A hold is sampled every 16 ms
on each peer. Active means alive, current piece present and no cascade.

| Metric across the five seeds | Before | Combined | Change |
| --- | ---: | ---: | ---: |
| Accepted recovery requests | 695 | 538 | −22.6% |
| Input holds | 670 | 519 | −22.5% |
| Total hold time | 371.600 s | 286.704 s | −22.8% |
| Active hold time | 345.392 s | 266.992 s | −22.7% |
| Active holds over 1 s | 29 | 29 | unchanged |
| Active p95 / max | 992 / 1,712 ms | 1,024 / 1,840 ms | +32 / +128 ms |
| All holds over 1 s | 41 | 37 | −4 |
| All p95 / max | 1,024 / 1,712 ms | 1,072 / 1,840 ms | +48 / +128 ms |
| Snapshot packets | 499,670 | 477,359 | −4.5% |
| Snapshot envelope bytes | 375,607,930 | 363,120,082 | −3.3% |
| Resync data chunk sends | 2,507 | 1,909 | −23.9% |
| Resync chunk body bytes | 45,420,855 | 34,009,843 | −25.1% |

Snapshot envelope bytes are recorded per destination after simulated
impairment. Chunk bodies are measured separately as JSON at the call to
send, before impairment. Neither counts actual Steam traffic or headers.
The clearest impact was on four-seat Wi-Fi, 378 → 267 requests and
219.888 → 154.704 seconds of active holds. Clean four-seat recovery was
unchanged. Wi-Fi uses 80–240 ms delays, 8% loss, 2% duplication, 15%
reordering and 5% burst loss of length three. Loss is applied according
to delivery lane. The lossy case uses 50–150 ms, 5%, 5%, 10% respectively.

**Remaining P1.** Repeat with CASES=4 LINK=1217, starting seed 517564.
At simulated 288,392 ms P3 froze. The host received the input fence
848 ms later. The host and P3 were processing clears, later the host
and P1. The first safe capture followed after 604 ms. The payload
arrived 388 ms after capture. Investigate long reliable queues and
opportunities for safe capture during unrelated clears. Preserve input
ordering and the requirement that a snapshot can resume every board.

### Controlled snapshot traffic

12.8 s after a 512 ms warm-up following the start helper. Host moves
alternate left and right, seed 517564, 16 ms steps, one test process with
independent endpoints. Default clock, sum of host bytes to all peers.

| Protocol, seats | Gravity only | Move every 256 ms | Move every 32 ms |
| --- | ---: | ---: | ---: |
| JSON v1, 2 | 163,031 → 100,327 (−38.5%) | 164,055 → 123,128 (−24.9%) | 164,159 → 164,133 |
| JSON v1, 8 | 1,540,205 → 1,008,359 (−34.5%) | 1,547,373 → 1,200,201 (−22.4%) | 1,548,101 → 1,547,919 |
| Raw v2, 2 | 33,348 → 22,294 (−33.1%) | 33,988 → 26,668 (−21.5%) | 34,053 → 34,053 |
| Raw v2, 8 | 510,384 → 372,274 (−27.1%) | 514,864 → 423,934 (−17.7%) | 515,319 → 515,319 |

Host broadcasts 384 → 230, 384 → 284 and 384 → 384 respectively.
Rapid input changes in v1 size are negligible. No keyframe timing,
movement receipt, gravity, or final clock differences. All 24 paired
runs, including the fixed clock, matched the sequence of rounded
positions sampled from the 90 ms interpolator. Some positions appeared
one 16 ms sample earlier, none later. Fixed ticks retained 384 broadcasts
and identical bytes. This check is upstream of the canvas.

### CPU replay

The same 541 seven-opponent snapshots hydrated identically. Deep-copy
calls fell 4,031 → 244. Median wall time for that function across one
trace fell 36.71 → 31.29 ms (−14.8%). All 18 paired batches were faster,
with overlapping ranges 24.45–44.46 and 19.53–36.77 ms. Node 24, CPU 3,
eight warm-up replays per build, two start orders, nine alternating
pairs each, 12 replays per batch, GC before each batch. Shared host
under test load. This measures one receive function. It cannot establish desktop FPS
or a change in retained memory.

```bash
for arm in control candidate; do
  QA_CPU=2 bash "$d/traffic.sh" "$arm" "$arm"
  QA_CPU=2 V2=1 bash "$d/traffic.sh" "$arm" "$arm-v2"
done
python3 "$d/verify-traffic.py" control candidate
python3 "$d/verify-traffic.py" control-v2 candidate-v2
for order in 'control candidate' 'candidate control'; do
  taskset -c 3 node --expose-gc "$d/hydrate.mjs" $order > "$d/hydrate-${order%% *}.log"
done
python3 "$d/hydrate-summary.py"
```

## 16:07 CET · compatibility and build

- The partition set passed all 20 cases, including bidirectional and
  outbound-only partitions. Also 84 migration cases, 17 attack races and
  17 earlier regressions passed on two independent runs.
- 48 mixed-build games including 32 rematches on two protocols. All
  192 views agreed, zero send/decode failures, exhausted transfers or
  residual timers. Used ac4f8dd as host and P2 for one batch, then as
  P1 and P3 for the other. The scripts choose protocol per session.
- TypeScript, boundary, architecture, theme lifecycle and lint gates
  passed. The source lint check permits existing debt, 261 errors at
  the inherited ceiling, 2,782 warnings. No lint rules disabled.
- Production Vite build passed in 130 s on CPU 2 (2,475 transformed
  modules). Boot closure, Pages artifact and IP checks passed. Mixed
  static and dynamic import warnings and bundles over 1,700 kB remain.
  These gates cover the web distribution. No Steam or Electron release.
- One trial driver using an unwrapped seeded RNG observed a finished
  match. It passed with the original cadence fixture RNG wrapper at both
  1,024 and 512 ms warm-up. The reported comparisons use 512 ms. An
  early raw run checked for the number 2 instead of the protocol constant
  2.0.0. Corrected both drivers and reran both arms. No game assertions
  weakened.

Next finish the browser and matrix, extended 8-player hour, uncached
test suite and final Git checks. Latest code b722676.
