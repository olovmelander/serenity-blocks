# Multiplayer recovery across hard drops · 1 January 2027

Local work on `codex/cloud-reliability-2027-01-01` from `4a31f9317ea94b615d89dd3aba6eb12a1d2342b2`. This follows [the upload and input comparison](MULTIPLAYER_UPLINK_AND_INPUT_2027-01-01.md). Pause times measure a live guest's wait for input recovery in a network simulation. These runs give no desktop frame-rate or live Steam measurements.

In both cases the guest had already hard-dropped a piece. The first fix lets a guest verify the result locally. The second lets the host send a correction sooner. During recovery the guest sends a READY message naming its last command. The host must account for every command through that number before sending a replacement board.

## Two reproduced pauses

| Scenario | Original | Updated | Change |
| --- | ---: | ---: | ---: |
| Four players, P2, match 2, one incoming row | 1,392 ms | 0 ms | −1,392 ms |
| Eight players, P5, match 3, expired steering | 1,392 ms | 784 ms | −608 ms (43.7%) |
| Eight players with the original delay and one retransmission on the repair | 1,392 ms | 1,120 ms | −272 ms (19.5%) |

Both original episodes reproduced at their recorded times. The ordered send history, host upload records, earlier pauses and seat command traces matched through the decision points. The kit checks these prefixes using 16,617 host sends in the four-seat case and 15,597 in the eight-seat case. Normal runs draw new packet delays and losses as the order of sends changes. The controlled eight-seat replay fixes only the first repair packet's simulated delay and retry. Its actual submission time, bytes, upload backlog and reliable ordering remain live.

### Four players · guest change `56b99f73`

- Desktop v1, link `1915314262`, case 4, round seed 525483. P2 missed a host snapshot for placement 79 between clearing a line and dropping an L. The report of one incoming row arrived before the drop. The host then echoed P2's own attack. The queue still held attack 100 even though the global count was 101.
- At 202,832 ms the guest saw the host's lifted well. With no prior placement to compare, it lost the queued row. Three mismatches led to a download at 203,520 ms, request `rib_4cw0_k`. The first reply needed three retransmissions. Its duplicate waited behind it on the ordered connection.
- `ffa/peer-board-agreement.js` saves a compact sample of an otherwise unseen local placement when the reliable notice arrives. The sample stays outside normal desync counting. `ffa/late-garbage.js` uses it only with a matching owner echo, complete row and hard drop. The existing replay verifies the cells, piece grouping, garbage colour and hole, taps, score, landing, preview, RNG, round and life before updating the well. Any conflict keeps the ordinary recovery path.
- The guest applied the row once, matching the host on the next snapshot at 202,896 ms. The host had processed input 313 on both builds at 202,496 ms. The next drop, input 320, was accepted exactly once on both. No repair was requested in the original window. The tests in `online-session-crossed-garbage.test.js` include the missing placement and eleven contradictory cases.

### Eight players · host change `e2b432dd`

- Desktop v1, link `829900581`, case 7, round seed 27791. A move reached the host after the falling O passed the opening. The guest reached placement 70 while the host remained on 67. P5 froze at 191,912 ms, request `rib_43wb_4`. At 192,168 ms the host accepted READY through command 295, with only 292 acknowledged.
- Commands 293 and 294 for placement 69 expired at 192,251 and 192,315 ms. The hard drop for that same piece had arrived later and kept waiting, even after the tap that put it in position was lost. The original host rejected it at 192,651 ms.
- `ffa-input-batching.js` pairs only a final, consecutive hard drop with an expired move or rotation on the same distant piece, at least two placements ahead. This requires an active placement-expiry recovery and the exact READY fence. The host records the rejection through the ordinary contiguous acknowledgement path. It never advances over an absent command. This is a deliberate change to abnormal recovery. A near spawn, ordinary input, stale or replaced handshake, and other placements keep their own deadlines.
- An early prototype sent a grounded O. Its next input arrived after the natural lock and was rejected. The retained version waits for a playable board within the original timeout. The host rejected the stranded drop at 192,411 ms after the Z spawned. In both updated runs it applied the next rotation, both moves and hard drop (296–299). The new tests in `ffa-input-batching.test.js` and `online-session-placement.test.js` exercise the deadline, cancellation, replacement, respawn, sequence gaps and ordinary delivery.
- First repair submission moved from 192,664 to 192,411 ms. Upload including queueing took 73 → 60 ms. The original flight took 560 ms with one retry. It took 221 ms with no retry naturally, and 560 ms in the controlled run. Frame boundaries account for the remainder.

The game files are under `src/core/multiplayer/` and tests are under `tests/unit/`. There are no wire-format, rendering, gravity, scoring, randomizer or input-repeat changes.

## How far does this generalize?

The larger comparison uses the verified `4a31f931` reference summaries in `Serenity-Blocks-Multiplayer-Recovery-2027-01-01.zip` (SHA-256 `6b37be6cf03f569dad74fcb995aaee9b322f896764708cbc379c4b3a5813e1f5`). I reran both original links here, including a second original run to check repeatability. I ran the full 414 matches on the updated version. The table counts the original and updated groups once each. It excludes the separate mixed-version, aligned and forced-loss experiments.

- Linux, Node 24.22.3, Vitest 4.1.12. The production session logic runs in independent host and guest instances under a simulated clock at 16 ms steps. Inputs come from automated players. These are measurements of scenario outcomes. There is no wall-clock speed comparison.
- 131 link configurations across v1 and v2, including standard and desktop packet handling, upload caps from 720 to 816 kbps and 2 Mbps controls. Main groups use 80–240 ms delay, 8% loss, 5% burst loss of length three, 2% duplication and 15% reordering. See `four.txt`, `eight.txt` and the kit's `soak/lab.js` and `soak/observe.test.js` for the precise per-link settings.
- Ordinary groups used three two-minute matches. Extended groups used ten one-minute matches in one room. Fast gravity used two or four players at level nine. Percentiles include each recovery window, even when it cost zero active input time. Paused time sums across all guests. Board age measures freshness of remote updates and can change independently of local input.

| Measure | Four players | Eight players | Fast gravity | Combined |
| --- | ---: | ---: | ---: | ---: |
| matches | 148 | 224 | 42 | 414 |
| views | 592 | 1,792 | 150 | 2,534 |
| rematches | 101 | 154 | 28 | 283 |
| Recovery windows | 2,167 → 2,147 | 1,075 → 1,084 | 423 | 3,665 → 3,654 |
| Nonzero pauses | 2,110 → 2,092 | 1,024 → 1,031 | 412 | 3,546 → 3,535 |
| Pauses over one second | 37 → 38 | 25 → 24 | 0 | 62 |
| Total paused, s | 1,039.89 → 1,032.58 | 522.78 → 526.86 | 126.08 | 1,688.75 → 1,685.52 |
| p95 per window, ms | 800 → 816 | 880 → 864 | 480 | 800 → 816 |
| p99 per window, ms | 1,088 | 1,120 → 1,104 | 672 | 1,072 |
| Worst pause, ms | 1,392 → 1,328 | 1,392 → 1,312 | 848 | 1,392 → 1,328 |
| Late placement rejections | 60 → 53 | 5,666 → 5,684 | 1,860 | 7,586 → 7,597 |
| Host upload, decimal MB | 933.49 → 934.13 | 1,770.98 → 1,771.36 | 206.01 | 2,910.47 → 2,911.50 |
| Mean upload backlog, ms | 9.01 → 9.00 | 42.78 → 42.88 | 5.32 | 26.79 → 26.83 |
| Worst upload backlog, ms | 250.84 | 1,991.35 | 205.66 | 1,991.35 |
| Optional board sends promoted to reliable | 183 → 222 | 1,715 → 1,743 | 456 | 2,354 → 2,421 |
| Time-weighted board age, ms | 267.67 → 267.53 | 360.33 → 360.48 | 149.17 | 329.67 → 329.74 |
| Time with boards over 1 s old, s | 67.14 → 66.52 | 1,470.03 → 1,476.85 | 1.29 | 1,538.45 → 1,544.66 |
| Board gaps over one second | 85 → 81 | 446 → 443 | 2 | 533 → 526 |
| Late attack reports | 113 → 107 | 560 → 561 | 145 | 818 → 813 |

All 2,534 player views agreed on the results of 414 matches including 283 rematches. The harness observed no send or decode failures and no retained active pieces, handlers, seats or queues at teardown. No timers remained 20 seconds later. It checks simulated session resources only.

Only four link configurations changed. Three four-seat runs saved 2,208, 2,560 and 2,544 ms. One eight-seat run added 4,080 ms. Across all matches the difference was 3,232 ms less paused time (0.19%). The number over one second stayed at 62. The 95th percentile grew by one 16 ms step, the 99th stayed at 1,072 ms and late placement rejections grew by 11. Treat the two specific replay results as the evidence for these fixes. The broad results do not establish a general reduction in freeze frequency.

### Check the full series, including rematches

| Series | Sum of all pauses | Over 1 s | Maximum | Late placement rejections |
| --- | ---: | ---: | ---: | ---: |
| Four seats, 3 matches, link 1915314262 | 23,328 → 20,768 ms | 1 → 2 | 1,392 → 1,200 ms | 7 → 0 |
| Eight seats, 10 matches, link 829900581 | 11,072 → 15,152 ms | 3 → 2 | 1,392 → 1,152 ms | 45 → 63 |

In the affected matches alone the totals fell from 10,704 to 8,368 ms and from 3,104 to 1,280 ms. The adverse eight-seat result comes mainly from match eight, where pauses grew from 2,048 to 7,376 ms. Neither version recorded a later pause triggered by placement expiry. Earlier completion can shift transport draws and the phase of the rematch clock. Restoring each sender's random state and burst counter at the rematch votes gave 1,488 ms in match eight and 11,184 ms overall, with 83 late rejections. This diagnostic leaves timers and queues running. It helps explain sensitivity to loss but cannot rule out a rematch regression. The ordinary results above remain the comparison.

I also ran 26 additional matches with a previous host and updated guests, then the opposite pairing. All 184 views agreed. The four-seat measurements followed the guest build. The eight-seat measurements followed the host build. The kit checks all four combinations against the corresponding full-series measurements, including pause samples, late inputs, board freshness, uploads and queueing.

## Remaining recovery delays

Of the 62 pauses over a second, 29 lost the guest’s first fast READY reply and 42 had an ordered READY waiting behind earlier traffic. Twenty met both conditions, including three where the guest saw every command acknowledged within 250 ms. The host’s first correction needed retransmission in 30 cases. These counts overlap. A delayed ordered copy can be harmless if the other copy arrived.

- **Four players, 1,328 ms.** Desktop v1, case 4, link `1880558077`, match 2, P1 at 231,056 ms, `rib_4y5s_m`. The host had processed all 666 inputs but the guest had seen only 660. The batch replaying six inputs needed two retries. The ordered READY waited 534 ms behind it. The first two fast copies were lost. The guest saw the host acknowledge input 666 just 32 ms into the pause.
- **Eight players, 1,312 ms.** Desktop v2, case 7, link `1793847420`, match 2, P5 at 232,832 ms, `rib_4zk0_7`. The host had reached 459 of 463 commands. The first fast READY met burst loss. The reliable copy needed a retry and waited a further 171 ms behind a batch with two retries. The subsequent board repair needed a retry too.

Both reproduced in isolation. Next, test whether the existing repeat logic can send one earlier copy of READY metadata after independent acknowledgement of the last command, limited to the six-command resend with no initial input hint. See `src/core/multiplayer/ffa/resync-input-barrier-adapter.js` and `confirmFfaResyncInputs`. The second case still needs real commands. Keep contiguous input validation and compare against an unchanged loss schedule as well as a wider set of rematches. Reject any approach that adds blanket traffic or changes the outcome under migration.

## Regression evidence

- Full suite of 1,775 files, including 30 new tests. The first run had 34,580 passes, two timing failures in `tests/unit/rainbark-bake.test.js` and one existing skip. Under parallel load, gap mask and leaf lace took 394.7 and 162.5 ms against 250 and 120 ms limits. All 33 in the file passed in isolation with `taskset -c 1 npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js`. This yields 34,582 distinct passes after rerun. No limits changed. The four focused files passed all 365 tests.
- Additional network tests passed 20 partition cases without contradictory winners and 229 migration, refresh and burst tests under each protocol. Neither protocol changed.
- Standard and Infinity each replayed 10,800 ticks with seed 8088. Their state digests and the cascade fixture matched the starting version byte for byte.
- Type checking, TypeScript ratchet, architecture fitness, boundaries, theme lifecycle, Three.js audit, performance budgets and release gates passed. CI lint passed at the existing 31-error baseline with 2,770 warnings. The changed files passed lint without errors or warnings.
- The production build finished in 3 min 2 s under load. Boot closures were 12 KB for the entry and 1,235 KB for main. Mixed static/dynamic imports and chunks over 1,700 kB still produce warnings. Boot closure, IP strings and local Pages artifact checks passed using the existing review fixture. Nothing was deployed.
- In development I corrected a type declaration for the queued sequence and discarded the early grounded-piece prototype. A temporary runner edit caused an extra shell command after the eight-seat captures. Reprocessing the saved captures with the fixed runner succeeded with identical summaries.

## Reproduction and live checks

From the checkout with installed dependencies, run the focused checks below. See `qa/run-full`, `qa/run-ci`, `qa/run-release` and `qa/run-integration` in the companion `Serenity-Blocks-Multiplayer-Crossed-Inputs-2027-01-01.zip` for the complete commands. The archive has the patch from the starting commit, a local Git bundle and small replay summaries.

```bash
npm test -- --maxWorkers=1 --no-cache tests/unit/{ffa-peer-board-agreement,online-session-crossed-garbage,ffa-input-batching,online-session-placement}.test.js
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
```

From the extracted archive run `python3 -B check.py`, `python3 -B rounds.py` and `python3 -B delivery.py`. With BEFORE and AFTER set as described in its README, run `bash replay.sh cases` for the two original pauses, `bash replay.sh aligned` for the rematch control and `bash remaining.sh four` or `bash remaining.sh eight` for the unresolved cases.

On separate Steam clients, try four-seat FFA with garbage cancellation disabled. Clear a line while another player sends a row, tap sideways and hard-drop immediately. Confirm one row with the same hole and colour on host and guest. With eight seats and a delayed guest, test a rotation, movement and hard drop while gravity locks the host piece. After any correction, confirm the first tap moves the new piece and a drop locks exactly once. Rematch, change host and compare winner and board. Capture both sides if input remains frozen. Live Steam delivery, visual smoothness and physical input latency remain unverified.
