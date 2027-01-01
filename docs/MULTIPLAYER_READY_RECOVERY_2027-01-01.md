# Recovering lost multiplayer READY replies · 1 January 2027

Local branch `codex/cloud-reliability-2027-01-01` started at `2f195b66b50e9012242e6761d1b5ba1c03910a6b`. The implementation and 29 regression cases are in `405e2a03`.

## What changed for a player

Both saved freezes shortened. On each link the host started sending the correction **272 ms earlier**. How much sooner the player regained control also depended on packet loss during the return trip.

| Simulated FFA incident | Original pause | Updated, same seed | Updated with original correction delay and retry | Host started correction |
| --- | ---: | ---: | ---: | ---: |
| Four seats, full drop acknowledged | 1,328 ms | 720 ms | 1,040 ms | 752 → 480 ms |
| Eight seats, expired rotation and three moves | 1,312 ms | 736 ms | 1,008 ms | 704 → 432 ms |

These are active input pauses measured by the simulated game clock while the local board could otherwise be played. The ordinary network test draws the next impairment per sender. Sending one more packet can change later deliveries even with the same seed. The control restores the original first correction’s network draw, including its single retransmission, and leaves submission time, size, upload queue and reliable ordering live. It still saves 288 and 304 ms respectively. The traces agree up to the extra send, including 19,513 and 22,964 host submissions and 2,588 and 7,277 ordered messages respectively.

## Why these replies matter

A host asks a guest to finish pending commands before sending a correction. While input is frozen, the guest replies with READY, naming its last input. A fast copy can be lost, while the reliable original has to wait for earlier packets. The reliable path remains intact.

- **Four seats.** Desktop v1, case 4, link `1880558077`, 768 kbps, match two (seed 525483), P1 at 231,056 ms, request `rib_4y5s_m`. The guest replayed inputs 661–666 including a hard drop. The reliable READY waited 534 ms behind a retried batch. Both initial and repeated fast replies were lost. Snapshots confirmed input 666 at +32, +80 and +192 ms. For a full, single-placement replay with no input hint, confirmation in the first two quarters of the existing retry interval now permits one 368-byte READY at +192 ms. It carries no commands and spends one of the two allowed extra copies. Upload including queueing went from 92 to 86 ms and the natural return flight from 471 to 151 ms.
- **Eight seats.** Desktop v2, case 7, link `1793847420`, 768 kbps, match two (seed 19872), P5 at 232,832 ms, request `rib_4zk0_7`. A burst lost the first fast READY. The reliable one waited 171 ms behind a retried input and needed its own retransmission. The first snapshot arrived at +736 ms. After half a retry interval with no snapshot, the guest sent one 617-byte copy at +251 ms, reusing only the original consecutive steering commands. At +368 ms the host rejected rotation 460 because its piece had locked. When the copy arrived at +432 ms, the host recognized that same rejection and rejected moves 461–463 once each. No stale command moved the next piece. Upload took 58 → 36 ms and the natural flight 538 → 264 ms.

Under `src/core/multiplayer/`, the changed files are `ffa/resync-input-barrier-adapter.js`, `ffa/drop-hint.js` and `ffa-input-batching.js`. The host alone records an expired steering command during the exact open request. The first accepted READY must match the session, life, placement, command prefix and fence. The normal command validator still runs. Any snapshot cancels the silence retry. Round changes, host changes, busy boards, fixed-tick sessions and incoming repairs are covered by guards. There are no new timers, message types, gameplay or rendering changes.

Two earlier four-seat approaches sent the copy immediately or after a short delay. They produced later peaks of 1,472 and 1,504 ms on this series and were discarded. A resend alone left the eight-seat pause at 1,312 ms. Recognizing the host’s existing rejection was essential.

## Controlled comparison

The offline fixture used real sessions and a scripted transport. Each revision ran 192 schedules on each protocol. Each schedule combined one of the two starting conditions, 80/160/240 ms flight times, 0/320/640/960 ms of prior backlog, loss of the first 0–3 fast replies and 0/320 ms additional delay on the first correction.

| Paired schedules | Faster | Same | Slower | Pauses over 1 s | Median | Worst |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Four seats, 192 | 68 | 124 | 0 | 36 → 22 | 712 → 632 ms | 1,440 → 1,344 ms |
| Eight seats, 192 | 46 | 146 | 0 | 88 → 58 | 944 → 752 ms | 1,744 → 1,744 ms |
| Both, 384 | 114 | 270 | 0 | 124 → 80 | 792 → 704 ms | 1,744 → 1,744 ms |

All paired final board signatures, stale command sequences and input acknowledgements matched. Each correction applied exactly once. Of the 216 schedules with both backlog and first-reply loss, 102 improved. All 96 schedules without backlog were unchanged. Fast replies across all schedules increased from 716 to 944 (366,984 → 496,584 serialized bytes). This deliberately stressed matrix fixes delivery times and does not model bandwidth contention. Its frequency of retries cannot be generalized to normal play.

## Wider comparison

I reran the two original incidents and all updated groups. The original matrix uses the verified `2f195b66` reference summaries in `Serenity-Blocks-Multiplayer-Crossed-Inputs-2027-01-01.zip` (SHA-256 `c9f86d169b6c7f70414bfd53b32c370be8039eecd24c13cbb1f9061c254b5f7b`).

Linux, Node 24.22.3 and Vitest 4.1.12. Independent game instances use simulated time in 16 ms steps. The 131 profiles include both protocols, standard and desktop packet handling, 720–816 kbps upload limits and 2 Mbps controls. The main Wi-Fi profile uses 80–240 ms delay, 8% loss, 5% burst loss of length three, 2% duplication and 15% reordering. Ordinary series run three two-minute matches. Extended series run ten one-minute matches in one room. Fast gravity is reported separately. The table counts a recovery window even when the guest lost no playable time.

| Measure | Four players | Eight players | Fast gravity | Combined |
| --- | ---: | ---: | ---: | ---: |
| matches | 148 | 224 | 42 | 414 |
| views | 592 | 1,792 | 150 | 2,534 |
| rematches | 101 | 154 | 28 | 283 |
| Recovery windows | 2,147 → 2,179 | 1,084 → 1,073 | 423 | 3,654 → 3,675 |
| Nonzero pauses | 2,092 → 2,124 | 1,031 → 1,023 | 412 | 3,535 → 3,559 |
| Pauses over one second | 38 → 35 | 24 → 22 | 0 | 62 → 57 |
| Total paused, s | 1,032.58 → 1,054.16 | 526.86 → 519.68 | 126.08 | 1,685.52 → 1,699.92 |
| p95 per window, ms | 816 | 864 | 480 | 816 → 800 |
| p99 per window, ms | 1,088 → 1,072 | 1,104 → 1,088 | 672 | 1,072 |
| Worst pause, ms | 1,328 → 1,296 | 1,312 → 1,280 | 848 | 1,328 → 1,296 |
| Late placement rejections | 53 → 50 | 5,684 → 5,639 | 1,860 | 7,597 → 7,549 |
| Host upload, decimal MB | 934.13 → 934.36 | 1,771.36 → 1,771.08 | 206.01 | 2,911.50 → 2,911.45 |
| Mean upload backlog, ms | 9.00 → 9.04 | 42.88 → 42.87 | 5.32 | 26.83 → 26.84 |
| Worst upload backlog, ms | 250.84 | 1,991.35 | 205.66 | 1,991.35 |
| Optional board sends promoted to reliable | 222 → 267 | 1,743 → 1,750 | 456 | 2,421 → 2,473 |
| Time-weighted board age, ms | 267.53 → 267.94 | 360.48 → 360.49 | 149.17 | 329.74 → 329.84 |
| Time with boards over 1 s old, s | 66.52 → 64.96 | 1,476.85 → 1,482.28 | 1.29 | 1,544.66 → 1,548.53 |
| Board gaps over one second | 81 → 85 | 443 → 444 | 2 | 526 → 531 |
| Late attack reports | 107 → 122 | 561 | 145 | 813 → 828 |

All 2,534 player views agreed on results across 414 matches, including 283 rematches. The harness saw no send or decode errors, retained active pieces, handlers, seats or queues at teardown, or timers left after 20 seconds. The 14 fast-gravity profiles matched the original measurements exactly.

The 62 → 57 change in long pauses is encouraging. The combined 99th percentile stayed at 1,072 ms and total time paused increased by 14.4 seconds (0.85%). Four-seat totals rose 2.09% while eight-seat totals fell 1.36%. There were 15 more late attack reports and five more board gaps over a second. Of 131 profiles, 106 were identical. Eleven had a lower peak and three a higher one. These small, mixed differences across seeded runs do not establish an overall speedup.

Of the original 20 long pauses with both a lost fast reply and a blocked reliable READY, 17 retained the same measured fields. The two targeted pauses improved. One request no longer matched after the traffic pattern changed, so it remains unclassified. Across all nonzero pauses, the combination occurred 285 → 299 times. The change addresses how long a player waits in two situations. It does not prevent packet loss.

The updated traces show 22 early copies matching the new conditions, 11 of each type, out of 3,688 requests with a fast reply. They used 10,882 bytes in total. Eight followed a lost first reply, six were lost themselves, and 12 went out after the host had already received a READY. The guest cannot see the host’s live queue. This is a cost of sending early and a reason to keep retries narrow.

## Individual series and compatibility

| Three-match series | Sum of all active pauses | Maximum | Pauses over 1 s | Late rejections |
| --- | ---: | ---: | ---: | ---: |
| Four seats, link 1880558077 | 18,688 → 20,176 ms | 1,328 → 736 ms | 1 → 0 | 3 → 6 |
| Eight seats, link 1793847420 | 5,552 → 4,528 ms | 1,312 → 864 ms | 1 → 0 | 90 → 99 |

The four-seat series added 1,488 ms in total. In match two, 24.432 seconds separated the start of the target pause from the same player’s next pause. Other players also had additional pauses. Restoring each sender’s original transport RNG state and burst counter only at rematch votes gave 18,640 ms total at four seats and 4,800 ms at eight. Third-match events still differed. The eight-seat control included a later 1,152 ms pause. A shorter target freeze does not guarantee improvement in every subsequent match.

Both directions of a mixed-version rollout completed all 12 additional matches with agreement across 72 views. Four seats followed the guest build. At eight seats an older guest or older host still produced 1,312 ms. The older host with updated guests accumulated 6,400 ms and 110 late rejections. Update both sides for the full benefit.

## Remaining risk

1. **Delayed drops.** Fourteen of the 17 long pauses still combining loss and blocking ended with a pending drop. The longest was P2 on four-seat desktop v1, case 4, link `747441442`, 816 kbps, request `rib_4dyo_p`. It lasted 1,264 ms. Ten snapshots still showed input 332 through +544 ms, with a rotation, two taps and drop 336 outstanding. The fast reply was lost. The reliable READY waited 720 ms behind a batch requiring two retries. The next fast reply reached the host at +720 ms. A line-clear message delayed the correction a further 266 ms. Next, test a single paced copy of the exact pending run when acknowledgements stop advancing. Require proof that a drop cannot apply twice or move the next piece.
2. **Host uploads.** Across the 57 long pauses, board updates represented 4,033 of 5,116 ms (79%) of observed queueing before the first correction. Requests can overlap. At eight seats, standard v1, link `525598308`, P7 froze for 1,280 ms. Of 770 ms spent waiting for upload and sending the correction, 606 ms was already queued, including 487 ms of board updates. Examine coalescing replaceable updates before they enter the queue, preserving reliable baselines and opponent freshness.
3. **Ordered delivery.** The four-seat peak of 1,296 ms was on the same link as item 1 at 720 kbps, request `rib_49ow_n`. Both fast replies arrived. A heartbeat with two retries delayed the correction by 440 ms. Heartbeats blocked three long corrections. Board messages blocked 13 for a combined 4,981 ms. Preserve disconnect detection and host migration in any follow-up.

## Verification

- Two failing tests reproduced the missing copies on the starting code. `tests/unit/online-session-drop-hint.test.js` now has 29 additional cases. The focused set passed 832 tests across 19 files and is included in the repository suite.
- The full Vitest suite ran in three disjoint groups across 1,775 files. It recorded 34,611 passes, one existing skip and zero failures. The wire-source check ran alone, four resource-heavy files ran serially and the rest used three workers.
- Separate integration tests passed all 20 partition cases without conflicting winners and 229 host migration, refresh and burst checks on each protocol, 478 total.
- Seed 8088 in Standard and Infinity, each 10,800 ticks, and the cascade fixture produced byte-identical verification output. Type checking, TS ratchet, architecture, dependency boundaries, theme lifecycle, Three.js audit, performance budgets and release gates passed. CI lint matched the existing 31 errors with 2,770 warnings. ESLint reported no issues in the four changed files.
- The production build passed, with ten mixed static/dynamic import notices and the existing large-chunk warning. Vite reported 2 min 45 s during concurrent checks. Boot closure was 12 KB at entry and 1,235 KB for main. Boot, shipped string and Pages artifact checks passed using the existing review fixture. This is a local check. No publishing or live Steam test was performed.

## Reproduce

From the repository with dependencies installed, run the focused tests and deterministic checks below.

```bash
npm test -- --maxWorkers=1 --no-cache tests/unit/{online-session-{drop-hint,round-recovery,board-recovery,placement,gravity-recovery,crossed-garbage},ffa-{input-batching,resync-*,snapshot-recovery-cadence},steam-networking-resync-*}.test.js
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
```

The companion archive `Serenity-Blocks-Multiplayer-Ready-Recovery-2027-01-01.zip` includes the Git bundle, patch, evidence and runner. From its extracted directory, run `python3 -B check.py`, `python3 -B fixed.py` and `python3 -B impact.py`. Follow its README to set BEFORE and AFTER. Use `bash replay.sh cases`, `bash replay.sh fixed`, `bash replay.sh aligned` and `bash replay.sh mixed` to recreate the comparisons. Use `bash remaining.sh four` or `bash remaining.sh eight` to reproduce a remaining peak in each primary group. Use `bash remaining.sh lost` for the pending drop.

On separate Steam clients, play four-seat FFA through two rematches. Rotate, tap sideways four times and hard-drop just before a correction. In an eight-seat round, rotate and move near a natural lock under packet loss. Confirm input returns after one repair, the new piece does not jump, host and guest agree on the result, and a delayed reply cannot affect the next round. Repeat across a host change. Simulated latency cannot establish live Steam timing.
