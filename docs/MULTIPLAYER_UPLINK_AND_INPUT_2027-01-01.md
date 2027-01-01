# Multiplayer upload, recovery and fast movement · 1 January 2027

This local comparison on `codex/cloud-reliability-2027-01-01` starts at `19d92bae8383d574a4cdec13acaaeced4d35a7b8`. The last verified code commit is `ed8599c7`. The replay times come from the offline simulator. A **pause** measures the time a live guest waits for input recovery. A **board gap** measures time between two applied remote snapshots. Neither measures rendering stalls. Live Steam performance is unverified.

## Result

The original four-player series peaked at 896 ms after the change, down from 1,776 ms. Keeping the original packet losses on the same recovery gave 1,088 ms. Across 414 matches per version, pauses longer than a second fell from 98 to 62 and late placement rejections fell 14%. Two 1,392 ms pauses remain. Eight-seat games had five more pauses over one second. All simulated match results agreed. The production build and offline checks passed after isolated reruns of timing-sensitive files.

## What happened to the 1,776 ms interruption

Four players used the desktop v1 transport at 720,000 bits/s on link `394277328`. P3 reached input 265 with 63 pieces placed. The host started repair `rib_16uw_5` at 55,544 ms. P3 stopped at 56,200 ms. The host submitted the 9,483-byte response at 56,392 ms. By then replaceable board traffic had filled the upload queue. Even when it clears the host's queue, a reliable message can still wait for an earlier reliable packet to arrive.

| Matched incident | Pause, ms | Waiting to upload, ms | Wait plus own upload, ms | Transit incl. retries, ms | Behind earlier delivery, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original, 720 kbps | 1,776 | 921.6 | 1,027 | 198 | 356 |
| Budget from repair start | 800 | 198.1 | 304 | 108 | 181 |
| Same original loss and delay draws on retained packets | 1,088 | 198.1 | 304 | 198 | 390 |
| Original, 768 kbps | 1,440 | 125.2 | 211 | 202 | 767 |
| Budget from repair start | 544 | 20.5 | 107 | 173 | 0 |
| Same original loss and delay draws on retained packets | 576 | 20.5 | 107 | 202 | 0 |

The second incident was P2 on `1799761903` in match three, request `rib_74bc_12`. Its 1,696-byte intermediate update became reliable and needed three retries. It was submitted at 332,607 ms, ahead of the actual repair at 332,680 ms. Removing it eliminated that ordering wait. The sums exclude time before submission and rounding at 16 ms ticks.

For these diagnostics only, the runner suppresses the new limit until the original request. It checks a hash of the preceding uploads, the guest, input fence, placement, submission time, byte count and repair checksum. The host omitted 42 optional sends (65,118 bytes) and 12 (18,855 bytes) respectively. The controlled comparison preserves impairment draws for 62 and 46 retained sends. Continuing the ordinary random stream after removing packets changes which packets encounter loss. This explains why one number cannot represent every replay.

With the change enabled from the start, the three-match peaks on those two links fell **1,776 → 896 ms** and **1,440 → 928 ms**. Total recovery time on the second link **increased** from 25,584 to 27,840 ms across its three matches even though the longest pause improved. Swapping build versions on the first link produced 896 ms with an updated host and 1,776 ms with an old host. This part of the improvement requires updating the host.

## Eight priorities and the safeguards

1. **Reproduce and shorten the 1,776 ms pause.** The two controlled comparisons above use the packet policy from `8eee24a3`. Reliable inputs and board repairs retain their existing ordering.
2. **Protect repairs under sustained delay.** The changes to `snapshot-pressure.js` and `snapshot-codec.js` in `8eee24a3` use the guest's existing receipt and the host's clock. In four-player predicted play two connected guests must report a delay at least one full-board interval (250 ms in the tests), with two newer broadcasts already offered. The budget expires after 3.1 seconds without another qualifying report. Round, migration, session and roster changes invalidate the pressure window.
3. **Reduce eight-player upload contention.** `ed8599c7` reserves one ping interval for required traffic in an already paced v1 room with seven guests. Two guests must be waiting for repairs while a third guest has a transfer in flight. A matching request must have reached READY within the last second. Late retries and joins cannot renew the pause. The raw protocol keeps its previous cadence. The additional pause applies only to optional boards.
4. **Avoid oversized packets.** In `8eee24a3`, `SteamNetworking.broadcastSnapshot` skips only a wrapped binary delta above 480 packed bytes under that four-player budget. The maximum retained body uses 640 base64 characters, leaving 560 bytes for the v1 envelope and ACKs within the 1,200-byte desktop limit. Longer identifiers may still exceed the limit. The decision precedes base64 and fan-out. A skipped delta cancels older pending work. Required full boards, roster changes, JSON fallback and v2 raw frames keep their delivery rules.
5. **Reduce rejected late movements.** In the 752 kbps v1 probe of link `829900581`, 46 of 48 stale commands still matched the host placement at first send. `6a5846c4` in `drop-hint.js` allows one extra unreliable copy of three consecutive moves or rotations per piece. All three must already be queued for reliable delivery. Both peers must be playing at 120 ms per row or faster. The optional `moveRun` marker distinguishes this from a hard drop. The original reliable batch remains in use. Host checks include round, life, migration, join nonce, piece, command validity and sequence. A copy cannot finish a recovery fence. Older hosts ignore this suffix. An extra guest packet can cost bandwidth. The simulator models a shared host upload queue and does not model a saturated guest uplink.
6. **Keep opponent boards current.** Every intermediate update is relative to the last full board. Skipping one cannot move that baseline. Tests cover forced refreshes and delayed sends. A 256-broadcast test in `383c45ba` includes dense multicolored boards, lost updates, ACKs and application on a receiving peer. The time-weighted age calculation integrates how old the last applied board becomes while waiting for the next one.
7. **Reduce CPU and memory work.** `383c45ba` in `steam-networking.js` constructs only the negotiated ACK representation, avoids the empty skip set and shares send metadata for an encoded packet. Each peer still owns its queue, timer and sequence. The benchmark compares actual sends and counts collections.
8. **Expand regression coverage.** The committed tests include budget boundaries, long Steam IDs, rematches, migration, expiry, overlap, failed sends, reordering, invalid commands and deduplication. The separate replay kit includes the simulator, fixtures, packet matching, occupancy and age calculations, per-profile results and a validator. No engine timing, difficulty, assets, graphics settings or dependencies changed.

## Network comparisons

The simulator runs the real multiplayer game and local peers on a 16 ms virtual clock. Ordinary series use three two-minute matches. Soaks use ten one-minute matches in one room. Seeds and packet conditions are paired across builds. The demanding wireless profile has 80–240 ms delay, 8% loss, 5% burst loss of length three, 2% duplication and 15% reordering. Desktop runs apply the packet-size promotion rule. Standard simulated transport omits promotion. Upload caps range from 720 kbps to 2 Mbps. Fast-gravity tests include clean links and a separate lossy four-player profile. Results count scenarios across upload rates and protocols, not independent samples of real player experience.

All three panels ran on the final code. The eight-seat baseline uses the paired results saved with the starting version. A fresh v1 series on link `829900581` at 752 kbps reproduced the saved reference. The other baselines ran in this session. The table excludes mixed versions, diagnostics and superseded candidates. The fast-gravity group has two- and four-player rooms. The four-player column starts at level 1, eight players at level 5 and fast gravity at level 9. Each cell shows the starting and final values when different.

| Measure | Four players | Eight players | Fast gravity | Combined |
| --- | ---: | ---: | ---: | ---: |
| matches | 148 | 224 | 42 | 414 |
| views | 592 | 1,792 | 150 | 2,534 |
| rematches | 101 | 154 | 28 | 283 |
| Pause count | 2,062 → 2,167 | 1,174 → 1,075 | 425 → 423 | 3,661 → 3,665 |
| Pauses over one second | 78 → 37 | 20 → 25 | 0 | 98 → 62 |
| Total paused, s | 1,083.47 → 1,039.89 | 565.78 → 522.78 | 129.78 → 126.08 | 1,779.02 → 1,688.75 |
| p95 pause, ms | 944 → 800 | 864 → 880 | 512 → 480 | 896 → 800 |
| p99 pause, ms | 1,216 → 1,088 | 1,072 → 1,120 | 704 → 672 | 1,136 → 1,072 |
| Worst pause, ms | 1,776 → 1,392 | 1,248 → 1,392 | 976 → 848 | 1,776 → 1,392 |
| Late placement rejections | 52 → 60 | 6,562 → 5,666 | 2,203 → 1,860 | 8,817 → 7,586 |
| Host upload, decimal MB | 1,006.57 → 933.49 | 1,773.86 → 1,770.98 | 208.00 → 206.01 | 2,988.43 → 2,910.47 |
| Mean upload backlog, ms | 26.13 → 9.01 | 42.77 → 42.78 | 6.09 → 5.32 | 32.98 → 26.79 |
| Worst upload backlog, ms | 1,267.58 → 250.84 | 2,007.13 → 1,991.35 | 346.54 → 205.66 | 2,007.13 → 1,991.35 |
| Optional board sends promoted to reliable | 40,800 → 183 | 1,631 → 1,715 | 1,212 → 456 | 43,643 → 2,354 |
| Time-weighted board age, ms | 284.84 → 267.67 | 360.22 → 360.33 | 149.92 → 149.17 | 333.23 → 329.67 |
| Time with boards over 1 s old, s | 198.92 → 67.14 | 1,416.61 → 1,470.03 | 1.57 → 1.29 | 1,617.10 → 1,538.45 |
| Board gaps over one second | 77 → 85 | 489 → 446 | 2 | 568 → 533 |
| Late attack reports | 112 → 113 | 646 → 560 | 151 → 145 | 909 → 818 |

In all 414 matches per version, the participants agreed on the result. The table counts one view per player per match. The harness found no send or decode failures and no tracked timers, pieces, handlers, seats or queues left active on shutdown. This measures the simulated resources only.

- **Overall**, pauses over a second fell 36.7% and late placement rejections fell 14.0%. The number of pauses was nearly unchanged. The gains were concentrated in the worst four-seat links. Per-profile changes can be much larger than the aggregate.
- **Four seats.** No final packet waited 500 ms or more in the simulated upload queue, compared with 7,770 sends previously. The time spent looking at a board more than one second old fell 66.2%. However, gaps over a second increased from 77 to 85 and late placements from 52 to 60. All 85 gaps were associated with a retransmission or ordered delivery. A gap measures silence between updates. Board age also includes how old an update already was when applied.
- **Eight seats.** In 54 desktop matches, total paused time went from 161.06 to 129.31 seconds and the peak from 1,248 to 1,152 ms. In the complete eight-seat panel, pauses over a second increased from 20 to 25 and the maximum rose to 1,392 ms. Host upload barely changed here. The queue still reached 1,991 ms. In the 752 kbps v1 probe, rejections rose from 48 to 56. The host was already ahead on 14 of those commands versus two originally. The aggregate benefit does not cover every link.
- **Fast gravity.** The 42 extra matches recorded 1,391 → 1,167 rejected moves, 317 → 259 rejected rotations and 495 → 434 rejected drops. A discarded always-on board limit raised total recovery time from 320 to 1,584 ms on a clean four-seat profile and introduced six late inputs. The guest-delay condition restored the original 320 ms and zero late inputs. Both clean controls retained zero late inputs.

The overlap rule was also isolated against the preceding candidate with the movement changes already enabled. In 36 eight-player v1 matches where overlap was possible, pauses over one second fell from 13 to six and late placements from 1,166 to 1,017. The desktop subset's slowest pause fell from 1,696 to 1,152 ms. In the other subset the peak stayed at 1,280 ms. The raw protocol results were identical with and without this rule across both panels.

## Two remaining 1,392 ms pauses

1. **Four players.** Desktop v1 at 768 kbps, link `1915314262`, P2, request `rib_4cw0_k`, 203,520 ms, input 320. The 8,301-byte response had zero queued bytes ahead. Its own upload needed 87 ms and delivery needed another 1,187 ms with three retries. A second submission after 900 ms waited behind the first one. Investigate loss recovery for the reply itself before restricting more board traffic.
2. **Eight players.** Ten-match desktop v1 soak at 768 kbps, link `829900581`, P5, request `rib_43wb_4`, 191,912 ms. The guest stopped at input 295 while the host had processed 292. At 192,168 ms the host recorded a busy synchronization point including P4 physics. Input 295 was rejected as expired at 192,651 ms. The repair left at 192,664 ms and took 633 ms including one retry. Trace the pending input fence separately from other players' physics before changing the capture conditions. Preserve authority and prevent duplicate commands or attacks.

Both cases were reproduced separately on the final code. Run `bash remaining.sh four` or `bash remaining.sh eight` from the kit. Each command checks the exact recorded pause. The captured timing and queue excerpts are in `data/remaining-C.json` and `data/remaining-D.json`.

## Host allocation and timing check

Node 24.22.3 on Linux x86-64, a shared AMD EPYC 9V45 host with four CPU equivalents and a 16 GiB memory limit. The benchmark was pinned to one core. Seed 11953, eight seats, seven recipients, one broadcast per 34 ms of virtual time, a 250 ms full-board interval. A separate 1,200-broadcast run compared 8,400 actual outbound payloads plus delivery metadata by SHA-256 per protocol. Both hashes matched. The test stops at the transport boundary.

Each measurement warmed up for 5,000 broadcasts and sampled 20,000. Six before/after pairs alternated order on each protocol. The broadcaster now constructs one delivery options object per packet in place of seven, avoids another option copy on each immediate or delayed delta send, removes the default empty skip set and builds one ACK container instead of two. Those are source-level counts. The measured collection counts below were identical across all six runs for each version.

| Protocol | GC events | Median CPU time per 20k broadcasts, ms | Median broadcast, µs | Median of p99, µs |
| --- | ---: | ---: | ---: | ---: |
| Wrapped v1 | 41 → 36 | 506 → 479 | 10.89 → 11.42 | 118.62 → 98.39 |
| Raw v2 | 42 → 37 | 591 → 705 | 19.16 → 13.61 | 112.44 → 213.37 |

Timings were noisy, including a higher v2 p99. CPU ranges overlapped substantially (v1 430–703 vs 429–1,107 ms, v2 529–1,122 vs 457–1,007 ms). Treat the speed comparisons as inconclusive. The repeatable result was five fewer garbage collections per 20,000 broadcasts. Post-GC heap deltas were small and negative in both versions. These runs cannot establish a frame-rate or retained-memory improvement.

## Regression checks

- The four modified test files passed all 253 cases. The final source tree passed 34,552 tests across 1,775 files after reruns, with one pre-existing skip. The change adds 48 cases. The source contract ran alone, three large scenery files ran serially and the other 1,771 files ran with three workers. The last group passed 34,474 tests and skipped one.
- Earlier high-contention runs hit two hook timeouts, four test timeouts and two Rainbark timing assertions on an intermediate candidate. The final tree hit the 120-second High Coast timeout during concurrent network tests. All 245 tests across those eight files passed on one core with the original limits and assertions. Reruns are excluded from the unique count.
- An additional 478 multiplayer checks passed. All 20 partitions ended without conflicting winners. The migration, refresh and burst suite passed 229 checks per protocol. These are simulated clients. Mixed-version tests used separate source trees. No live Steam connection or display was used.
- TypeScript, the type ratchet (265 files), architecture checks, dependency boundaries, theme lifecycle, Three.js audit, performance budgets and release checks all passed. CI lint passed at its existing baseline of 31 errors with 2,770 warnings and no fatal errors. The seeded Standard and Infinity runs (10,800 ticks each, seed 8088) and cascade replay matched the starting checkout byte for byte.
- Production build passed in 1m 21s, with 10 mixed static/dynamic import warnings and a warning about chunks over 1,700 kB. Entry closure 12 KB, main closure 1,235 KB. The boot, IP string and local Pages artifact checks passed. No deployment was performed.

## How to verify

Run in a checkout with the installed dependencies. Use a disposable build directory. The offline archive's `README.md` lists the exact runner commands, the split of the full suite, the special Pages fixture and Git recovery instructions.

```bash
npm test -- --maxWorkers=1 tests/unit/{ffa-snapshot-cadence,ffa-snapshot-recovery-cadence,online-session-drop-hint,steam-networking-raw-snapshot-v2}.test.js
npm run typecheck
npm run lint:ci
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
node .claude/skills/webgpu-threejs-tsl/scripts/audit.mjs
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run perf:budgets:gate
npm run check:release-gates
npm run build
npm run check:boot-closure
npm run check:ip-strings
mkdir -p dist/playtests
git show HEAD:reports/gravity-bot-rebuild/blind-review.html > dist/playtests/opponent-movement.html
npm run check:pages-artifact
```

With the extracted replay archive and `BEFORE` and `AFTER` set to the two checkouts, run `python3 -B check.py`, `python3 -B metrics.py`, then `bash replay.sh incident` for the targeted cases. Use `natural`, `mixed`, `integration`, `bench`, `gravity`, `four` and `eight` as additional replay arguments. Run `bash placements.sh` for the placement comparison. These tests are CPU-intensive. Run the game suite separately from the simulator.

On real hardware, update the host and all peers. Play three timed rounds with four Steam accounts on the default protocol. Constrain host upload to 720–768 kbps using a test network. Compare immediate moves, large incoming garbage, opponent board refresh, score and round winners before and after each rematch. Repeat with eight seats at fast gravity. Then restore the normal link, disconnect the host mid-round and check control, one agreed result and the successor's rematch controls. Check the optional raw protocol separately. Collect actual network queue, packet sizes, retries and guest input stalls before making release claims.
