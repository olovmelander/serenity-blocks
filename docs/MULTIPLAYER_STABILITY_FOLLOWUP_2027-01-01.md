# Multiplayer stability follow-up · 1 January 2027

Local work on `codex/cloud-reliability-2027-01-01`, compared with `7b0d4a44b5297ef2ed621e7f760584ee25057398`. Nothing was pushed or deployed.

## What players may notice

When several guests fall behind together, the host now makes room for recovery earlier. It can briefly omit intermediate board updates. Scheduled full boards, roster changes, input validation, graphics quality and simulation timing keep their original rules. The host needs the update for this change to take effect.

In the 752 kbps incident the affected player's interruption fell from **2,112 to 944 ms**. In the 768 kbps four-player incident it fell from **1,504 to 624 ms**. A separate pair of simultaneous recoveries improved by 864 and 688 ms. These cases are simulated. The game still has long interruptions on difficult links.

## The eight priorities

1. **Eight-player recovery.** On link `829900581`, v1 at 752 kbps, only three guests supplied new delayed reports before the next keyframe. That falls short of a majority. The host now checks the last optional update before the keyframe when at least six guests are delayed and three fresh reports show a further delay of at least one keyframe interval each. The first changed offer was at 8,123 ms. Player 6’s recovery still began at host time 8,648 ms. Queue time for the first reply went from 1,710.309 to 133.670 ms. The two paths diverged before the reply. The hold began on piece count 8 and input 31 before, versus count 7 and input 25 afterward. A different retry and gameplay history contributed to the result.
2. **Opponent boards.** At the start of moderate pacing, a delayed group of six with three worsening reports can trigger a brief drain. The host waits until a delta would actually be sent, so a seventh reply can complete the group. In v2 on the same link at 768 kbps, gaps over one second fell from 11 to 6 in each transport configuration. Maximum host queue time fell from 902 to 715 ms. Across the primary panel, 403 gaps remain, above the goal of fewer than 397. All 403 ended with a reliable board that retried or waited behind an earlier message. Of those, 307 involved retries, including 303 with multiple retries. Another contributing factor was ordering delay in 100 cases, including 76 behind line clears. Four cases involved both retries and ordering delays.
3. **Host upload.** For the 752 kbps case, the host omitted 245 optional packets totaling 173,810 bytes before other differences appeared in the traffic. At that rate their serialization would cost 1,849 ms. This measures serialized bytes. It cannot isolate how much input time was saved. Across both protocols at this rate the time-weighted average queue fell from 55.68 to 45.65 ms. The main panel's average changed from 38.41 to 38.33 ms. Total upload grew by 306,836 bytes across 204 games, about 0.02%. The measured benefit is concentrated in bursts.
4. **Four-player recovery.** With only three guests the older four-report escalation was unreachable. For one pending repair the host requires current severe delays from both other guests and a target that has not advanced since preparation. For two concurrent repairs the two delayed reports must come from the two waiting guests. On `1217446012` P3 in round 2, the host omitted 57 intermediate packets totaling 78,774 bytes. Reply timestamp 220,880 ms, input 539, piece count 130, 11,187 bytes and checksum matched. Queue wait fell from 579.604 to 0 ms. One original retransmission was also avoided. Both active timings exclude 192 ms of animation.
5. **Late inputs.** Stale placement rejections fell from 95 to 48 in the targeted three v1 games at 752 kbps. First-send traces show the host was already on a later placement for 44 of 95 before and 2 of 48 afterward. In the old trace P6's host advanced at 12,392 ms. After resuming at 12,600 ms, the guest sent commands 32–38 for the prior piece. They were rejected together at 13,128 ms. The new trace had no such burst. The remaining 46 rejections had matching placements at send time. No rejection rule was relaxed. In the primary panel, 2,127 of 5,495 rejections occurred within two seconds of the same guest completing recovery. This association warrants more investigation.
6. **Recovery size.** At 128–256 KiB a capture needs at least fourfold compression to fit the 32 KiB gzip limit. One level-2 pass now runs in this range. Smaller messages keep their existing search levels. The format, receiver bounds and checksum checks are unchanged. Of 351 captured recovery envelopes from nine two-minute and twelve four-minute exploratory games, none reached 128 KiB. In a separate synthetic stress fixture, a 228,444-byte envelope previously missed the limit at 33,611 compressed bytes and went out plain. It now takes 31,557 bytes, two default 16 KiB chunks instead of fourteen. A larger 242,049-byte case still fell back to plain. This is a protection against an outlier. It did not cause the incident improvements.
7. **Repeated rounds.** Three ten-game series at 768 kbps with desktop packet rules yielded 27 rematches and 200 agreeing player results per version. The host and wire handler counts stayed at 41 per actor after rounds. Pool size stayed 40 and 31,571 reuses matched releases. The harness found no tracked active pieces, timers, handlers, seats or queues at shutdown. These counters do not cover GPU resources or the entire browser heap.
8. **Host CPU and memory.** Snapshot capture visits the roster directly and streams the existing digest fields, avoiding the intermediate entries array, per-seat tuples and combined roster string. The sorted roster, positional acknowledgements and wire digest remain compatible. The benchmark checked 15 encoded frames and the accumulated digest result against the starting version on every run.

## Matched network results

The baseline was rerun and matched the previous saved summaries. Each primary profile uses three two-minute games, a 16 ms virtual step, four or eight player instances, 80–240 ms one-way delay, 8% loss, 5% three-packet bursts, 2% duplication and 15% reordering. The desktop variant models the Electron 1,200-byte promotion rule. The harness runs real game and transport logic over simulated links. Some links are intentionally repeated across configurations.

| Profile | Games per version | Holds over 1 s | Longest hold (ms) | Total active hold (s) | Stale commands |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard, 768 kbps | 120 | 13 → 13 | 1,248 → 1,248 | 359.136 → 354.560 | 3,454 → 3,396 |
| Desktop rules, 768 kbps | 66 | 12 → 11 | 1,504 → 1,472 | 239.520 → 238.000 | 1,707 → 1,700 |
| Controls, 2 Mbps | 18 | 1 → 1 | 1,104 → 1,104 | 60.800 → 60.800 | 399 → 399 |
| **Primary total** | **204** | **26 → 25** | **1,504 → 1,472** | **659.456 → 653.360** | **5,560 → 5,495** |
| Additional 752 kbps | 6 | 1 → 0 | 2,112 → 992 | 23.536 → 19.696 | 216 → 169 |
| Additional 784 kbps | 6 | 0 → 0 | 896 → 896 | 17.184 → 17.184 | 131 → 131 |

- Both primary runs completed 136 rematches with 1,512 agreeing player results and zero send or decode failures. Of 68 primary profiles, 63 had identical summaries. Hold p95/p99 changed from 832/1,088 to 816/1,072 ms. These small differences are descriptive only.
- **Tradeoffs.** Gaps over one second fell from 413 to 403 across 1,167,090 and 1,166,887 accepted boards. Gaps over 500 ms rose from 21,704 to 21,786. Time-weighted mean board age stayed 352.4 ms. Gap p95 rose by one 16 ms step on standard v1 `1472541993` and desktop v1 `1217446012`. Late inputs in that four-player series went from three to four. Standard v1 `1472541993` and v2 `964481563` each had one additional long board gap.
- Twelve mixed-build games at 752 kbps reproduced the corresponding host's metrics. Guest-only updates left the old freeze intact. Host-only updates reproduced the improvement. The mixed harness counts only the host module's piece pool.
- The final four-player refinement was rerun on every four-player profile. The primary panel and soak summaries matched. The unchanged eight-player path was rechecked on both protocols for the original incident and every affected primary configuration.

## Extra links and discarded trials

Three new link seeds, both protocols and both room sizes added 36 desktop-rule games per version. Link `1793847420` exposed simultaneous four-player repairs in round 3. It became a development case. The two guests' replies retained submission times, checksums, byte counts, piece counts and input sequences. Omitting the same 72 intermediate packets for both guests saved 95,913 bytes, exactly 999.094 ms of serialization. P2's first reply waited 1,246.323 → 247.229 ms in the queue, P3's 1,056.927 → 57.833 ms. Their holds fell from 1,904 → 1,040 and 1,632 → 944 ms. Across the 18 four-player games in this group, peak hold fell from 1,904 to 1,568 ms, with 8 → 7 holds over one second. The other 18 full-room games were unchanged.

Three more links added 18 four-player games per version. A broader candidate had increased the peak on `112982094` from 1,072 to 1,440 ms. A similar problem appeared in the ten-round stress test. The culprit was treating a different guest's delay as evidence about a pending repair. The final rule requires both repair recipients to have supplied the recent reports. All 18 games then matched the original summaries, including the 1,104 ms peak. These links helped evaluate the rule and are not an independent estimate of live performance.

Other trials discarded included starting a drain after five slow replies, which increased one desktop profile from 992 to 1,408 ms, and deeper compression immediately above 64 KiB, which moved a v2 supplemental peak from 992 to 1,184 ms. Once packet ordering changes, later loss and retries can also change. The final compression adjustment starts at 128 KiB.

## Snapshot and compression benchmarks

Linux cloud host reporting AMD EPYC 9V45, four-CPU quota. Node 24.22.3 was pinned to logical CPU 4 using single-threaded mode. Seven paired runs alternated order on the same core. The reported medians below use the isolated series. An earlier loaded series is included in the archive. CPU and latency ranges overlap, so the timings are directional. They do not predict frame rates.

| Eight-player snapshot metric | Before | After |
| --- | ---: | ---: |
| GC events in 15,000 operations after 3,000 warm-ups | 36 every run | 20 every run |
| Median retained heap delta after forced GC | 219,440 B | 189,344 B |
| Median CPU time (range) | 89.60 ms (82.24–104.18) | 70.62 ms (62.77–299.36) |
| Median per operation | 3.114 μs | 2.804 μs |
| Median run p99 | 19.949 μs | 5.489 μs |

The heap delta includes samples and retained benchmark output. It does not measure a long-session leak. The final version had a slow outlier with a 92.5 μs p99. The clearest repeatable improvement was 44% fewer observed GC events. No frames, physics steps or graphics settings changed.

Each synthetic compression run used 24 warm-ups and 100 measured compressions. With the 228,444-byte case, median synchronous cost rose from 1.819 to 1.994 ms, with median run p99 rising from 2.782 to 3.758 ms. The slowest run reached 34.707 ms at p99. With the 242,049-byte case the median rose from 1.894 to 2.139 ms without a wire saving. Real client frame pacing on unusually dense repairs still needs checking.

## Verification and local commits

| Change | Files | Local commit |
| --- | --- | --- |
| Snapshot construction and digest compatibility | `src/core/multiplayer/ffa/snapshot-codec.js`, `tests/unit/ffa-snapshot-digest.test.js` | `63e70c0a` |
| Large recovery encoding | `src/core/multiplayer/ffa/resync-compression.js`, `tests/unit/ffa-resync-compression.test.js`, ADR-0014 | `1575fe71` |
| Host pacing for four and eight players | `src/core/multiplayer/ffa/snapshot-pressure.js`, `tests/unit/ffa-snapshot-recovery-cadence.test.js` | `b291accb` |

- 171 focused tests passed. New coverage includes a reference digest on shuffled Unicode rosters, a dense UTF-8 envelope checked against Node gzip, delayed and missing reports, stale barrier contexts, unrelated guests, concurrent repairs, and recovery after pauses.
- Vitest passed 34,490 tests across 1,775 files with zero failures and one existing skip. The isolated protocol scan passed one test, the three memory-intensive files passed 77 and the remaining 1,771 files passed 34,412 with one skip.
- All 20 partition cases agreed on winners. The migration, refresh and burst checks passed 229 per protocol, 458 total. The offline Standard, Infinity and cascade outputs matched the baseline byte for byte.
- TypeScript, coverage ratchet, architecture, import boundaries, theme lifecycle, Three.js API audit and release checks passed. CI lint accepted 31 existing errors and 2,770 warnings. Changed JS files have zero errors and one unchanged line-length warning in a test.
- The production build completed in 1m 37s with mixed-import and chunk warnings. Boot closure passed with a 12 KB entry and 1,235 KB main closure. IP and Pages artifact checks passed. The performance budget self-test passed. Hardware comparisons were skipped because the steady-state GPU baselines are absent.

Run from the repository with installed dependencies.

```bash
npm test -- --no-cache --maxWorkers=2 tests/unit/ffa-snapshot-{cadence,recovery-cadence,digest}.test.js tests/unit/ffa-resync-{compression,coordinator,sidecar}.test.js tests/unit/steam-networking-raw-snapshot-v2.test.js
npm test -- --no-cache --maxWorkers=3
npm run typecheck
npm run lint:ci
npm run build
```

The companion `Serenity-Blocks-Multiplayer-Followup-2027-01-01.zip` contains the exact suite splits, Git bundle, evidence, raw benchmark samples, verification commands and replay tools. From the extracted folder run `python3 -B check-evidence.py`. With both checkouts set up as described in its README, use `bash replay-panel.sh 752000`, `bash replay-panel.sh desktop` and `bash replay-panel.sh holdoutJan` to reproduce the three main incidents.

## Remaining work

1. Investigate round 3 on desktop v1 link `1799761903` first. The unchanged P3 hold at 358,120 ms lasted 1,568 ms. Its first reply took 550 ms for upload service and 822 ms on the link with two retries. The archive includes `data/next-1568.json`.
2. On `1217446012` round 1, P2 still had a 1,472 ms active interruption at 116,200 ms. READY waited 404 ms behind a movement batch. The reply waited 321 ms behind a line clear. Each blocking message needed a retry. See `data/next-1472.json`. Evaluate independent delivery ordering in a compatibility experiment before changing production channels.
3. Investigate commands that become stale in flight. Preserve host authority and never apply an old rotation to a new piece. Follow the remaining v1 placement bursts with `bash replay-panel.sh late`.
4. Run live Steam checks with four players and then eight, including three rematches, a host departure and simultaneous attacks on a limited uplink. Confirm no late placement leaks, agreed results and timely board refresh. Check dense recovery frame times on physical hardware. No live Steam, packaged client, GPU or final desktop responsiveness measurement was available here.
