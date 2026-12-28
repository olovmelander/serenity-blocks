# Multiplayer stability · 28 December 2026

Started 15:36 CET in Europe/Stockholm. The earlier overnight deadlines
are complete and unchanged. This follow-up has no new deadline.

## What changed for players

The game now recognizes an already-correct garbage lift, acknowledges
blocked moves promptly and sends fewer updates when only the gravity
timer has advanced. It also avoids deep copies of empty attack queues.
Graphics, effects, simulation speed and match compatibility remain
unchanged.

| Priority | Change | Evidence | Commit |
| --- | --- | --- | --- |
| P1 | Avoid freezing a player for a repair when late garbage is already correct | No unnecessary requests in either delay case. Altered holes still trigger repair. | af91d46 |
| P2 | Combine quiet updates after two repeats and send fresh input acknowledgements | Eight-player default traffic fell 34.5% at rest and 22.4% with regular taps. Rapid input kept its cadence. | 7903126 |
| P2 | Give empty queues independent storage with less work | 3,787 fewer clone calls and 14.8% lower median receive time in the binary replay. | b722676 |
| QA | Record the new source fingerprint with compatibility 19 | 384 of 384 final views agreed across 96 mixed-version games. | 8c08b5d |

Across 60 simulated games per build the changes together saved 157
repair requests and 78.4 seconds of active input holds summed across
players. All 210 final views agreed on each build. Two concerns remain
before release. The number of active freezes longer than one second
stayed at 29 and the worst rose from 1.712 to 1.840 seconds. The
isolated software browser median for a hard drop reaching another
canvas rose from 106.7 to 116.2 ms. Check both on native hardware.

The comparisons below use different workloads. See **Combined comparison**
for the before-and-after network results and **Final checks and recovery**
for the test outcome and remaining work.

## Starting state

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

## 16:18 CET · longer tests and version compatibility

Last checkpoint ba24cce, code b722676. Compared both control trees
against Git, 2,959 source and helper files each, zero differences.
Remote readback confirmed the published branch is still bc01895 and
main is still 07adf67.

- **Published build.** Another 48 mixed games, including 32 rematches,
  against bc01895 on the same pair of seat assignments as X3. All 192
  results agreed with both host versions. No exhausted transfers,
  send or decode failures, missed rematches or residual timers. The
  20 partition cases and 84 migration cases passed again.
- **Matrix M3.** Standard FFA, blinds, full blinds, hot potato, full
  countering, survivor, spectators, 2–8 seats, both protocols. 86 games
  including 50 rematches, 410/410 final views, 238,129 applied inputs
  and 578/578 completed recovery transfers. 19 timers on teardown, zero
  after draining. Zero send/decode failures. On a replay of 42 of these
  games, all 996 displayed deciding boards matched the host. In 554
  checks the underlying simulation differed by the time the result
  arrived. Keep using the deciding frame for display.
- Of 2,776 aligned active samples on the 16-case matrix and 1,343 on
  six raw cases, 21 owner boards were one piece ahead, 14 defeated
  boards differed and four death counters reflected the live host
  instead of an 85 ms older sample. No other physical mismatches
  classified by the comparator. 224 and 81 local divergence warnings.
  The trials above share seeds and must not be added as independent
  observations.
- **Virtual hour.** Three level-five 20-minute Wi-Fi matches with eight
  clients, v2, frame intervals 33/7/16/32/17/4/10/20 ms. Seeds 271226,
  553883 and 548092, link 122709. Final statistics sum to 40,937
  placements and 13,756 lines. 158,127 inputs applied, 3,217 rejected
  (2,877 stale, 327 progression, 13 expired) and 245 attack claims
  rejected. The host retained its validation. 478/478 transfers completed,
  24/24 final views, zero send/decode failures, zero timers after drain.
  Worst hold 1,888 ms. Classify progression rejections before changing
  prediction. An hour of game time ran in 554 seconds on this server.
- **Lift guards.** With seed 83791, the additional synthetic test generated
  1,024 histories with one to six lifted rows. All 3,072 matching
  comparisons agreed. All 20,480 negative cases still returned a
  difference, including changed scores, colours, holes and cleared
  history. The two remaining same-live-board requests in the 60-game
  comparison involved line and score changes outside the clean lift rule.

### Browser longevity

Chromium 156.0.8078.79 on SwiftShader, Vite development server, 800×480
DPR 1, clean mock link, host, peer and watcher in fresh contexts. Themes
suspended in the board fixture only. Each run checked 98 hard drops,
196/196 remote grid and canvas positions, 48 rounds in about 8.5 minutes.
No page, send or decode errors. The candidate rejected four old-round
pings, all with mismatched round identifiers.

- Forced collection at rounds 2, 4 and every fourth round thereafter.
  Aggregate JS heaps at rounds 2 → 48 measured 143.37 → 145.72 MiB
  before and 144.09 → 146.06 MiB after. Both ended at the same DOM
  node and listener counts as round 2 (2,144 listeners across pages).
  Peak browser PSS was 1,571 → 1,554 MiB. No persistent listener growth
  reproduced. These samples cannot rule out a slower leak.
- Drop to remote canvas call, median / p95 / max across 196 displays,
  111.3 / 260.2 / 358.3 → 156.7 / 375.5 / 1,150.1 ms. Four candidate
  samples exceeded 500 ms. Other CPU jobs differed, including the
  uncached suite starting during the final round. No causal inference
  from this pair. Repeat in isolation, reversing run order.

```bash
node --import="$d/review-admission/load-env.mjs" "$d/review-admission/lift-guards.mjs"
bash "$d/coverage-matrix.sh" candidate M3 4
node "$d/frame-check.cjs" M3
node "$d/cancellations.cjs" M3
bash "$d/cross-verify.sh" candidate X3 3
(cd "$d/qa" && bash fixture.sh hour3 "$d/candidate" && cd hour3/soak && QA_CPU=2 bash extended.sh)
CPUS=0,1 bash "$d/preheat.sh" candidate station
CPUS=0,1 STATION_DIAG=1 TRANSFER=1 bash "$d/station-block.sh" candidate longAfter 48 'netSeed=35122'
python3 "$d/board-latency.py" longAfter 48
```

For bc01895 configure a second tools copy using that control and run
cross-verify.sh candidate GH 4. In progress, the uncached full suite
in scratch/all. Next check its exit, run the isolated crossover, then
review the final diff, verify the release checks and rebuild the bundle.

## 16:33 CET · first full run and deciding-frame timings

- Checkpoint 1d8efa1. The first uncached run passed 33,430 tests,
  skipped three and failed one. The compatibility check hashes every
  statement in garbage-insert.js, including the new history bookkeeping.
  Its only differing field was the versus source digest. No changed rule
  fixture, message format, continuation or handshake. The 96 mixed games
  with two prior versions support retaining compatibility 19.
- Verified test checkpoint 8c08b5d updates that single digest as directed
  by match-compatibility.test.js. Same assertion and file list. Scratch
  retest initially lacked electron/steam-integration.js. Linked it and
  repeated with all inputs, then ran in the task tree. 149/149 passed
  twice and the modified test linted clean. Code and build remain b722676.
- Eight rounds per process in new/old/old/new order with other heavy
  jobs stopped. All 144 remote samples agreed. Median / p95 / max in ms
  were 103.2 / 203.3 / 344.4 before and 112.1 / 251.5 / 371.2 after.
  No sample exceeded 500 ms. Repeat with the opposite order before
  attributing this difference to code. Full rerun pending after timing.

```bash
node_modules/.bin/vitest run --maxWorkers=1 tests/unit/{match-compatibility,golden-rule-fixtures,ffa-join-handshake,online-session-attack-parity,online-session-match-lifecycle,steam-networking-binary-snapshot,ffa-peer-board-agreement}.test.js
CPUS=0,1 ROUNDS=8 bash "$d/crossover.sh" paired
CPUS=0,1 ROUNDS=8 REVERSE=1 bash "$d/crossover.sh" reverse
CPUS=0,1,2,3 WORKERS=4 bash "$d/full.sh" all2
```

## 16:47 CET · isolated browser comparison

After fcc2b5d, reversed the previous order to old/new/new/old. Same
software renderer, CPU 0–1, clean mock link, seed 517564 incremented
per game, three pages, eight games per launch. No other heavy test
jobs. In this block the median rose 113.4 → 121.9 ms but p95 fell
230.8 → 202.1 ms. Across the two blocks all 288 remote grids and
canvas draws matched, zero samples over 500 ms. Five late pings were
correctly rejected by round ID (one before, four after). No page,
send or decoder errors.

| Drop to remote canvas call, ms | Before | After |
| --- | ---: | ---: |
| Median across 144 observations per version | 106.7 | 116.2 |
| p95 | 211.2 | 243.2 |
| p99 | 306.3 | 371.2 |
| Maximum | 344.4 | 413.8 |
| Range of four launch medians | 99.6–129.5 | 110.2–135.8 |

**Possible latency regression.** Median +9.5 ms (+8.9%), p95 +32 ms
(+15.2%). Both block medians were slower, the launch ranges overlap
and p95 changed direction. Each input has two correlated viewers.
These runs cannot establish the cause or predict native performance.
Across the 108 displays per version that required a host snapshot,
the mean rose 117.0 → 123.3 ms. About 4.1 ms of that difference came
before the host built the snapshot and 0.4 ms between build and
receipt. The other 36 peer-to-host samples went directly through the
host simulation. Their mean rose 141.1 → 149.9 ms.

```bash
python3 "$d/ab-stat.py" paired2,paired3,reverse1,reverse4 paired1,paired4,reverse2,reverse3
python3 "$d/display-stages.py" "$d/qa/game-headless/browser"
```

Next isolate lock, host build, delivery and display times with a sweep
of input offsets. Check the second uncached run in all2, review Git
and verify the recovery files. Last code b722676, test 8c08b5d.

## 16:51 CET · timing between frames and long freezes

After c6bb7f7, checked a hard drop by either the host or a peer, with
a third client receiving. A 96-offset pilot disproved my assumption
that arrival times would be identical. Some packets arrived earlier.
Added a separate measurement at the host before the send queue.
The game's queue enforces a minimum interval per peer. Fewer idle
updates can leave the queue free when the new board is ready.

Seed 517564, clean serialized mock link, 512 ms warm-up after start,
320 input offsets at 1 ms spacing. Frame intervals 7 ms, 16 ms and
the repeating eight-step sequence from the virtual hour. Both protocols
returned identical results across 1,920 pairs each. In every pair the
lock and first three post-lock builds occurred at the same times.
No observed delivery or interpolated board was later. The diagnostic
checks the four cells against the authoritative grid. It polls at 1 ms.

| From input, each protocol | Median before → after | Earlier / equal / later |
| --- | ---: | ---: |
| First build | 19 → 19 ms | 0 / 1,920 / 0 |
| First receipt | 24 → 20.5 ms | 934 / 986 / 0 |
| First interpolated board | 80 → 63 ms | 1,317 / 603 / 0 |
| Ignore the first sample | 80 → 67 ms | 1,192 / 728 / 0 |
| Ignore the first two samples | 91 → 90 ms | 383 / 1,537 / 0 |

Samples were withheld from the interpolator after decode. This checks
display gaps, with no wire loss or real canvas. The 90 ms interpolator
returns the next discrete grid once the playback clock reaches the
preceding sample. A more distant preceding sample can show a completed
lock earlier. This does not resolve the real browser timing concern.

### Remaining long holds on simulated links

Decomposed all 29 holds exceeding one second of active input time on
the combined build. Event timestamps span the whole freeze including
any busy time. The 29 complete intervals totalled 34,992 ms.

| Stage | Total ms | Median ms | Longest stage in |
| --- | ---: | ---: | ---: |
| Peer prepares input confirmation | 350 | 0 | 0 |
| Confirmation sent to host requirement recorded | 13,138 | 464 | 10 |
| Host waits for capture and first chunk send | 7,871 | 256 | 5 |
| First chunk send to peer completion | 13,633 | 480 | 14 |

The two transit stages include queueing and processing. The simulated
Wi-Fi link orders reliable traffic and adds 320 ms per resend. Check
per-target queue stalls and retries first. Keep the sequence fence
and snapshot safety checks. Before the changes, 28 of 29 long holds
completed during play. The remaining one ended at results for the
host, 80 ms before the peer reported completion. Excluded that interval
from the baseline stage totals only.

```bash
QA_CPU=4 PHASES=320 bash "$d/phase-build.sh" build320
python3 "$d/verify-build-phases.py" build320 320
python3 "$d/hold-stages.py" control35122,control27,control1217,control84003,control192331 candidate35122,candidate27,candidate1217,candidate84003,candidate192331
```

In progress, checking rejected input batches against accepted commands
and the full rerun. No code change since b722676 or test since 8c08b5d.

## Input sequence review

After 86a4352, replayed the same 60 candidate games with an observer
around host input processing. Matched each rejected command against
the accepted history by round, player, sequence, action and action
data. The host accepted 101,708 groups. All 336 groups rejected for
legacy input progression were repeats. Of the 1,134 repeated commands,
1,125 were at or below the host's last applied sequence and nine were
already accepted but ahead of that sequence. No unseen or conflicting
commands in this set. Retain the validation. These are replay checks
of the five-seed comparison. They do not classify the separate hour
of eight-player play or the stale-placement rejections.

The first scratch check for identical files caught newly generated
match record IDs. Verified that all six IDs per paired three-game run
were distinct. Required all other result fields to match and compared
wire, recovery and hold logs byte for byte. All 20 pairs of fixtures
passed. No changes to the game or its test suite for this check.

```bash
QA_CPU=4 bash "$d/recheck-groups.sh" groups candidate
```

## Final checks and recovery

The uncached rerun ended at 16:56 CET. All 1,730 test files passed,
33,431 tests passed, zero failures, 914.09 seconds. Both full runs
skipped the same three conditional tests. Two check a Three.js version
without the compile hooks and one checks a lit composite disabled on
Minimal. The 199 multiplayer files accounted for 3,170 passing tests
with no skips. This session added 18 regression cases.

```bash
npm test -- --maxWorkers=4 --no-cache --reporter=verbose
npm run typecheck
npm run check:boundaries
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run lint:ci
npm run build
npm run check:pages-artifact
npm run check:ip-strings
git diff --check ac4f8dd HEAD
git diff --exit-code 8c08b5d HEAD -- src tests scripts electron public
```

The production build and source checks above passed. See the 16:07
entry for inherited warnings and lint debt. Reviewed the cumulative
diff against ac4f8dd. The last production change was b722676 and the
last test change was 8c08b5d. Only the journal changed during the
rerun. Verified the archived traffic comparisons and generated
histories from a fresh copy of the QA tools.

**Next priorities**

1. P1. Trace reliable resend and queue times for the slowest repairs
   on link 1217. Reproduce on Steam, including disconnects during
   simultaneous clears, a host exit and several rematches.
2. P1. Repeat the browser crossover on a gaming GPU with High effects.
   Record input, host build, receipt, grid, draw and frame presentation
   separately. Compare the same themes, seeds, resolution and frame cap.
   The cloud data cannot establish native GPU frame rates.
3. P2. Extend the rematch heap run on native drivers, check controller
   reconnects and classify the remaining eight-player stale placements.
   Keep the inherited lint and bundle work separate.

**Local branch.** Stay on codex/serenity-overnight-2026-12-27. No
push or merge in this session. At readback GitHub was at bc01895 and
main at 07adf67. No failed Git checkpoint or unfinished implementation.
For the exact report commit see `git log -1 --oneline` or FINAL-GIT.txt
in the QA kit. Inspect status and both diffs before resuming. In another
clone, verify the incremental bundle against bc01895 and follow the kit's
README to fetch it onto an unused local branch. The bundle includes
the preceding 22 local commits as well as this session.
