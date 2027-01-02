# Four-player recovery between pings · 1 January 2027

Local branch `codex/cloud-reliability-2027-01-01` started this comparison at `9f716d09885ae11faf5b0f553fefcb0fa08c192a`. The fix is `c51af49a`.

## What changed for players

The host now makes room for two recovery replies when all three guests have fallen behind. In the targeted replay, player 3 regained control after **544 ms instead of 1,568 ms**. When the original two retransmissions were deliberately preserved, control returned after **1,200 ms**. The second experiment isolates the benefit of reducing the upload queue. Neither number predicts live Steam performance.

The host needs the update. A new host with old guests reproduced the faster result. An old host with new guests reproduced the original stall. No packet fields, compatibility number, input acceptance rules, gameplay timing or graphics settings changed.

## Why this happened

- Desktop packet rules, protocol v1, four players, 768,000 bits/s, link `1799761903`, third match. The input fence for P3 was 536 on piece count 124. Request `rib_7nvc_17` stopped input at 358,120 ms on the virtual match clock.
- At 357,144–357,176 ms, all three guests reported boards that were 845–973 ms old. The host started two repairs at 357,304 and 357,528 ms. The four-player pressure check ran when reports arrived. The next report arrived at 358,104 ms, by which point many intermediate boards were already queued.
- In `src/core/multiplayer/ffa/snapshot-pressure.js`, `shouldHoldDelta` now also checks the next optional send. The host must be awaiting READY from two connected guests in the current round. Both requests must be newer than their reports, and all three guests must have reported at least 750 ms of delay in the last 500 ms. The guest who will receive no repair must have seen a board at least as recent as both recipients.
- The host can hold optional updates for one ping interval (1,000 ms). It preserves scheduled full boards and forced refreshes. The same reports expire before the pause can renew. The normal pressure rules handle later feedback.

## The same two submissions

The first different scheduling decision occurred at 357,531 ms. Through P3's first reply the host omitted 45 optional sends totaling 40,233 bytes. The remaining submissions matched in order, timing and size. Both recovery replies matched in send time, recipient, sequence, length and checksum. P3's original reply was 10,673 bytes at 358,312 ms.

| P3, milliseconds unless stated | Starting version | Fixed, same link seed | Fixed, original reply losses |
| --- | ---: | ---: | ---: |
| Active wait before host submission | 192 | 192 | 192 |
| Waiting in host upload queue | 438.188 | 59.615 | 59.615 |
| Upload including the reply itself, rounded | 550 | 171 | 171 |
| Network travel including retries | 822 | 181 | 822 |
| Retransmissions | 2 | 0 | 2 |
| Time blocked behind an earlier reliable delivery | 0 | 0 | 0 |
| **Input interruption at 16 ms steps** | **1,568** | **544** | **1,200** |

Sending fewer packets changes which packets encounter loss in a seeded simulator. In the controlled run only the network draws for the two matching recovery submissions were replayed. The simulator still calculated transfer service and reliable ordering. The game used its normal input and piece streams. The host saved 378.573 ms of queue wait. The measured improvement in control with both retries was 368 ms after rounding to the simulation step.

Between 357,528 and 359,800 ms, the longest observed board gaps for P1, P2 and P3 changed from 400/496/944 to 368/384/448 ms. The same-seed series had one extra later recovery. Total active interruption across its three games fell from 26,384 to 25,584 ms. The forced-loss variant subsequently diverged and reached 27,488 ms across the series. Only use that variant to isolate the matching incident.

## Four-player regression results

We replayed both versions on 47 profiles with 148 games each. The 148 games included 101 rematches and produced 592 agreeing player results per version. Profiles include the original scenario, prior network tests, ten consecutive rounds and eight additional link seeds at three upload rates. Standard and desktop packet rules use the same simulator. Desktop rules model promotion to reliable delivery above 1,200 bytes. The three-game profiles use two-minute matches. The ten-game series uses one-minute matches.

| Across four-player profiles | Before | After |
| --- | ---: | ---: |
| Active interruptions over one second | 81 | 78 |
| Total active interruption (seconds) | 1,097.248 | 1,083.472 |
| Median / p95 / p99 hold (ms) | 480 / 944 / 1,216 | 480 / 944 / 1,216 |
| Longest hold (ms) | 1,776 | 1,776 |
| Board gaps over one second | 81 | 77 |
| Rejected stale commands | 52 | 52 |
| Total host upload (bytes) | 1,006,134,457 | 1,006,571,693 |

The change is narrow. 45 of 47 full summaries were identical. The second changed link, `1682664167` at 768 kbps, saw the peak fall from 1,232 to 1,056 ms. One of the first two recoveries there increased by 64 ms with two new retransmissions. Its partner fell by 352 ms. A later result check waited 264 ms in the upload queue versus a previous maximum of 6 ms on this link. All players agreed at the end of each round. Total upload rose by about 0.04%. The gain came from freeing capacity when repairs needed it.

An earlier candidate could withhold updates from the guest with the oldest board. The 720 kbps run on `1682664167` improved both immediate replies but later increased the peak from 1,504 to 1,824 ms. On `394277328` at 768 kbps, total active interruption rose from 22,064 to 28,768 ms. The final guard compares acknowledged snapshot sequences and restores the original summaries on both links. These samples informed development and do not provide an independent estimate of live performance.

## Verification

- Node 24.22.3 on a Linux cloud CPU. The simulated links used 80–240 ms one-way delay, 8% loss, 5% three-packet bursts, 2% duplication and 15% reordering. All 22 ordered messages and seven queue entries from the archived incident matched the fresh starting trace. The packaged runner repeated all three incident measurements and reproduced the extracted evidence byte for byte.
- Added 14 cases to `tests/unit/ffa-snapshot-recovery-cadence.test.js`. Three failed against the starting code. The revised tests also caught the earlier candidate with the third guest trailing. The final focused run passed 185 tests. A separate deterministic check exercised 27,648 permutations of feedback order, age, status and freshness. Only 504 eligible combinations paused intermediate updates.
- The full Vitest suite passed 34,504 tests across 1,775 files with zero failures and one existing skip. The source contract ran alone, three memory-intensive files ran serially and the rest used three workers. All 20 partition cases agreed on winners. Migration, board refresh and burst checks passed 229 cases per protocol. Standard, Infinity and cascade replays matched the starting build byte for byte.
- The final version completed 372 simulated games including 255 rematches. All 2,384 player results agreed within their games. The harness saw zero send or decode failures and no tracked timers, handlers, active pieces or queues at shutdown. All 70 eight-player profile summaries matched the archived reference. The original 204-game panel was unchanged, including 25 holds over one second. The target belongs to an additional panel.
- Type checking, architecture, import boundaries, theme lifecycle, Three.js API audit, release checks and the CI lint baseline passed. Lint reported 31 existing errors and 2,770 warnings across the repository. Neither changed file had an error. One pre-existing line-length warning remained in the test. The performance budget self-test passed. Hardware budget comparisons were skipped because the steady-state GPU baselines were absent.
- The production build finished in 2m 10s with mixed-import and large-chunk warnings. Boot closure (12 KB entry, 1,235 KB main), IP strings and local Pages artifact checks passed. Nothing was pushed or deployed.

Run from the checkout with dependencies installed.

```bash
npm test -- --no-cache --maxWorkers=2 tests/unit/ffa-snapshot-{cadence,recovery-cadence,digest}.test.js tests/unit/ffa-resync-{compression,coordinator,sidecar}.test.js tests/unit/steam-networking-raw-snapshot-v2.test.js
npm test -- --no-cache --maxWorkers=3
npm run typecheck
npm run lint:ci
npm run build
```

The companion `Serenity-Blocks-Paired-Recovery-2027-01-01.zip` contains the exact suite splits, evidence, Git bundle and replay tools. Use `python3 -B check.py` from the extracted directory. With both checkouts set up per its README, run `bash replay.sh incident` for the targeted before, after and controlled cases.

## Remaining risks and follow-up

1. On the slower 720 kbps desktop v1 link `394277328`, player 3 in the first match still waited 1,776 ms at 56,200 ms. There was only one pending recovery. Its first reply spent 1,027 ms in upload service, 198 ms on the link and 356 ms behind earlier traffic. See `data/next-1776.json`.
2. Earlier in the original third match at 332,424 ms, player 2 still waited 1,440 ms. A 1,696-byte intermediate update exceeded the desktop unreliable limit, became reliable and needed three retransmissions. The recovery reply waited 767 ms behind it. See `data/next-1440.json`. Check the impact of these promotions before changing transport ordering.
3. Validate on real Steam clients with a host capped at 768 kbps and then 720 kbps. Play four players for three rounds with simultaneous attacks. Confirm input resumes, third-guest boards stay current, results agree and rematches start cleanly. The cloud runs did not exercise Steam relays, a packaged client or physical GPU performance.
