# Multiplayer upload recovery · 1 January 2027

Local branch `codex/cloud-reliability-2027-01-01` started this investigation at `dc78d624d657dae7bc31d1401606261a43a44c70`. The fix and its regression tests are in `364cf7fd760b`.

## What changed for players

The reported 2,592 ms input interruption lasted **976 ms** in the fixed replay, a reduction of 1,616 ms (62.3%). This was an eight-player room on a simulated 768 kbps upload. Both the standard transport simulation and the simulation with Electron packet rules reproduced the incident. Live Steam results remain unverified.

When a full room falls behind, the host now makes space for a pending recovery sooner. For one guest ping interval it can skip optional intermediate boards. A player may briefly see less frequent opponent updates. Reliable full boards, roster changes, forced repairs and normal game timing keep their existing rules. The host can run the change with guests on the previous build.

## Why this incident stalled

1. On link seed `829900581`, v1, the host started P6's recovery at 8,600 ms. Three guests had advanced their reports on the second pulse. That fell short of the regular pacing rule. Five guests' latest valid reports still showed significant delay.
2. The original host held its first optional update at 9,467 ms. The fixed host did so at 8,619 ms, 848 ms earlier. Both offered the same 133 board sequences at the same times through the first reply.
3. P6's input hold started at 10,312 ms in both versions, on piece count 7, input sequence 31 and request `rib_6mw_1`. The first 2,836-byte reply had the same timestamp (10,664 ms), sequence and checksum. Both holds exclude 80 ms of game animation. Their elapsed spans were 2,672 and 1,056 ms.
4. Removing just 22 optional broadcasts to seven guests reproduces the changed submission list by time, destination, type, channel and size. All 119 reliable board sends remained. The 154 omitted packets saved 109,466 bytes. At 768,000 bits/s this accounts for **1,140.27 ms** of queue time. The measured first-reply wait fell from 1,630.073 to 489.802 ms. Peak queue delay through that reply fell from 2,218.104 to 1,496.927 ms.
5. The original reply also waited behind a reliable board from 9,755 ms that needed three retries. Loss and ordering can change after removing packets. The queue calculation isolates the upload saving. It does not explain the entire change in hold duration.

## Implementation and limits

`src/core/multiplayer/ffa/snapshot-pressure.js` uses existing receipts and the live preparation barrier. In an eight-seat room without active pressure or burst pacing, at least five distinct connected guests must have reported 500 ms or more of delay in the last 1.5 seconds. Three must show at least 750 ms in the last second. This extra check only scans receipts during recovery. It uses host time, needs no new message, and adds one timestamp per pressure window.

One reservation lasts one second. Reusing the same receipts cannot renew it. The encoder in `src/core/steam/steam-networking.js` still decides whether a delta is dispensable. Round, authority epoch, session and seat-count changes reset the window. Smaller rooms and fixed-tick sessions retain their previous behavior.

## Matched network simulations

Each version ran 68 configurations, three two-minute games per configuration and two rematches. The harness uses the game's match code, scripted players, a 16 ms virtual frame, sender upload queues, 80–240 ms one-way delay, 8% loss, 5% three-packet bursts, 2% duplication and 15% reordering. The Electron variant uses the 1,200-byte promotion rule. Some links recur across configurations. These are deterministic stress cases, with no live failure-rate estimate.

| Scenario | Games per version | Holds over 1 s | Longest hold (ms) | Total held (s) | Late inputs rejected |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard, 768 kbps | 120 | 18 → 13 | 2,592 → 1,248 | 378.144 → 359.136 | 3,547 → 3,454 |
| Electron packet rules, 768 kbps | 66 | 16 → 12 | 2,592 → 1,504 | 250.176 → 239.520 | 1,763 → 1,707 |
| Controls, 2 Mbps | 18 | 1 → 1 | 1,104 → 1,104 | 60.800 → 60.800 | 399 → 399 |
| **All** | **204** | **35 → 26** | **2,592 → 1,504** | **689.120 → 659.456** | **5,709 → 5,560** |

- Each version had 1,512 agreeing player results and 136 successful rematches. The harness reported zero send or decode failures and no remaining tracked timers, pieces, handlers, seats or queues at shutdown.
- The 174 eight-player games went from 25 to 16 holds over a second. Their peak fell from 2,592 to 1,248 ms. All 30 four-player games retained identical summaries.
- Of 68 profiles, 63 matched exactly on the saved measurements. The five that changed had lower peak holds, cumulative holds and late-input counts. Overall p95/p99 hold durations moved from 864/1,104 to 832/1,088 ms. Small aggregate differences are descriptive only.
- **Tradeoff** — Gaps over one second between received boards rose from 397 to 413. The p95 gap was unchanged in every profile, and time-weighted average age moved from 352.9 to 352.4 ms. In v2 on `829900581`, the maximum upload wait rose from 808 to 902 ms and long gaps rose from 2 to 11 in each transport configuration. Across the five affected profiles, two long gaps ended within five seconds of the first changed decision before the fix and zero afterward. Later loss patterns differed. A visible stutter risk remains.
- Twelve extra mixed-version games on the incident link reproduced the host's corresponding results against guests on the other version. Upgrading just the guests left the 2,592 ms hold intact.
- Supplemental checks on the same link, six games per version at each rate, showed a 2,480 → 896 ms peak at 784 kbps. At 752 kbps the peak remained 2,112 ms. Long holds fell from two to one there, but cumulative waiting rose from 21.264 to 23.536 s. These extra runs are separate from the table.

## Choices tested and discarded

Earlier pacing without a recovery in progress helped this incident but increased cumulative waiting across 120 games from 378.144 to 390.400 s and late inputs from 3,547 to 3,669. Checking only at the instant a request was created reduced the 752 kbps v1 peak to 1,088 ms. It increased late inputs from 95 to 129 there. Across three 768 kbps profiles it recorded 319 late inputs compared with 251 for the retained check. Neither alternative is in the local commits.

## Regression checks

- `tests/unit/ffa-snapshot-recovery-cadence.test.js` adds 16 cases covering the delayed receipts, required keyframes, stale or absent requests, duplicate feedback, disconnections, resets and opt-outs. Seven checks failed before the fix. All 100 focused cadence and transport checks passed.
- Full Vitest suite on the exact committed source, **34,462 passed, zero failed, one existing skip across 1,774 files**. The protocol source test ran alone, three memory-intensive files ran serially, and the remaining 1,770 files ran with three workers. The three groups passed 1, 77 and 34,384 tests respectively.
- An additional 20 partition cases produced no conflicting winners. All 229 host migration, refresh and burst checks passed on each protocol (458 total).
- TypeScript, coverage ratchet, architecture, import boundaries, theme lifecycle, Three.js API audit and release gates passed. The Standard, Infinity and cascade replay outputs matched the starting commit byte for byte. CI lint accepted its existing 31-error baseline with 2,770 warnings. The two changed JS files have zero errors and one unchanged line-length warning in a test.
- The production build passed with chunk-size and mixed-import warnings. Boot closure, IP string and Pages artifact checks passed. The performance budget self-test passed. Hardware budget comparisons were skipped because the steady-state GPU baselines are absent. No live Steam, packaged client or physical performance test was run.

## Reproduction and follow-up

With installed dependencies, run the focused tests and then the full suite from the repository root.

```bash
npm test -- --no-cache --maxWorkers=2 tests/unit/ffa-snapshot-{cadence,recovery-cadence}.test.js tests/unit/steam-networking-raw-snapshot-v2.test.js
npm test -- --no-cache --maxWorkers=3
```

The companion `Serenity-Blocks-Upload-Recovery-2027-01-01.zip` contains both incident traces, the matched summaries, a Git bundle, the exact split test commands and the offline replay harness. Its README covers the required checkouts. Run `python3 -B check-evidence.py` from the extracted archive to verify the recorded comparisons or `bash replay-panel.sh worst` with `BEFORE` and `AFTER` set to run the incident again.

1. Recheck the 752 kbps v1 P6 case on `829900581` (round one, 10,488 ms). Feedback aged out between preparation and the next board. The reply waited 1,710 ms in the upload queue. Seek an earlier signal that also protects late movements.
2. Inspect the remaining four-player Electron-rule peak on `1217446012`, v1, round two, P3 at 220,320 ms. Its 11,187-byte reply waited 580 ms and needed one retry. The eight-player peak on `1954324984`, v1, round two, P5 at 230,896 ms waited behind a reliable board.
3. On real Steam, compare an eight-seat host with constrained upload against a normal connection. Check keyframe continuity, opponent motion, simultaneous attacks, a rematch and a host exit. Record visible board gaps separately from input interruptions.
