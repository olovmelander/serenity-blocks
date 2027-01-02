# Autonomous optimization audit

## 2 January 2027 · Multiplayer and whole-game stability

- Session start  2027-01-01T22:36:26+01:00, Europe/Stockholm
- Fixed deadline  2027-01-02T08:00:00+01:00 (07:00 UTC). Begin final verification by 06:00 CET.
- Current phase  verification complete, local handoff
- Current item  reviewed 41 changed paths, all implementation committed
- Last verified code commit  `f9ffb76e`. Starting HEAD `6dfdff2c4dd5fb2810e55e03d2942dcb12bc8311`.
- Next action  use the morning checklist, beginning with physical audio, controller focus and four-seat loss
- Remaining at 07:54 CET  0 h 06 min

### Recovery and decision log

Branch `codex/cloud-reliability-2027-01-01`, 32 local commits ahead of main at entry, no staged, unstaged or untracked changes. Stay local. Resume from the latest verified Git history and this dated section. Preserve the fixed deadline even if it has passed. Scratch root `/dev/shm/sb-night-0102` holds disposable baselines and checkouts. The main filesystem initially had only 62 MB available. Keep raw runs off that disk. The previous replay kit is `/workspace/Serenity-Blocks-Multiplayer-Ready-Recovery-2027-01-01.zip` (SHA-256 `a89be16e768f5c8ed2152ba7c3825f679d6ca937f87cf72f7d5184bff4e1639f`).

### Ranked backlog and verification

1. Reproduce hard-drop stalls and prove bounded, once-only delivery under loss, jitter and reordering. Preserve protocol v1/v2 and all validation.
2. Investigate host upload, ordering behind heartbeats and snapshots, unnecessary synchronization, late movement and board freshness. Verify migration, mixed builds, partitions, rematches and teardown. Add an offline repository replay suite and optional stress command.
3. At 02:30 switch to simulation, 1,000-row Infinity, CPU frame work and local modes. Compare deterministic outputs, work counts and five matched timing runs per version. Exercise all modes and at least 50 lifecycle cycles.
4. Address confirmed input, audio, save, loading and cleanup defects. Preserve visual fidelity, gameplay timing, saves and dependency versions. Leave hardware-only claims for local checks.
5. Freeze changes by 06:00. Repeat the full suite, offline CI, build and post-build checks, simulation, independent network and matched controls. Publish nothing. Produce the report and verified local recovery archive.

Use the 414-match panel plus 32 previously unused profiles (96 games) and 384 fixed schedules per version. Accept network changes only with fewer long pauses and independent or controlled confirmation, at most 1% more paused time and at most 2% degradation in freshness, late-input rates and traffic. No correctness regressions. Time-box unsuccessful experiments to three attempts or 45 minutes.

### Session history

- 22:36 CET · Read repository rules and checked Git, disk and clock. Node 24.22.3, 4 CPU quota, 16 GiB memory, 8.8 GiB scratch. Verified the prior archive and signatures. Archived results include 57 pauses over 1 s, 1,699.92 s paused, p95 800 ms, p99 1,072 ms and peak 1,296 ms. Prior suite 34,611 passed, one skipped.
- 22:37 CET · Fresh `node --single-threaded scripts/bench-offline-simulation.mjs --verify-only` exactly matched prior Standard, Infinity and cascade output. Started the 414-match baseline, three disjoint Vitest groups and CI gates. Reserved the holdout using Python random seed 20270102, four new link seeds per combination of 4/8 seats, v1/v2 and desktop/standard.
- 22:53 CET · Checkpoint `3f750cdf` verified. Baseline on `6dfdff2c` passed types (30 s), lint:ci (268 s, pre-existing 31 errors / 2,770 warnings / 0 fatal), TS ratchet 265, architecture, lifecycle, Three.js, budgets, release, boundaries 2,695 modules / 10,244 edges, deterministic checks. Vite build 156 s under concurrent load. Entry 12 KB / main 1,235 KB static closure, main chunk 1,241,928 B, Stillfall HUD 16,969 B. Boot, IP and Pages artifact passed. Existing >1,700 kB warning. Full Vitest and fresh 414-match run in progress. Original 384 fixed deliveries matched the prior kit byte-for-byte. The new 96-match holdout is running separately with sealed seeds.
- N01 | automated recovery | `tests/unit/online-session-recovery-replay.test.js`, package.json, README | previously relied on external replay scripts | repeatable offline verification | A | test only | SessionWire with mock transport, real v1 and v2 codecs, two default schedules per scenario and protocol | 12 quick + ESLint passed, `npm run test:recovery -- --no-cache --reporter=dot` 738/738 including 576 deliveries in 258.73 s | committed `b740a976`, clean status verified.
- N02 | recovery | `resync-input-barrier-adapter.js` | GHigh game4x747441442 rib_4dyo_p repeated at 204944, ACK stayed 332, commands 333–336 delayed, first 633-byte READY lost, host received the second at +720, 1,264 ms pause | A | duplicate traffic, stale placements | first scratch experiment required 250 ms of identical ACKs on receipt. Target 720 ms. Reject this version. In 27 affected matches, >1 s 10→8, total 210.160→201.776 s, but peak 1,296→1,664 ms and time with boards over 1 s old 12.049→12.921 s. Next also require evidence over host time to filter queued old frames. No runtime edits yet.
- 23:12 CET · N02 | A | `6558bc2c`, clean status verified. Rejected a timestamp approach because both binary decoders use the receiving clock (binary-decoder.js lines 315 and 437). One additional copy now needs ≥3 steering commands then a hard drop, the same ACK for 250 ms, and two confirmations ≥50 ms apart in the second half of a 500 ms interval. One WeakMap entry per actual barrier. No new timers or protocol fields. Existing host validation and reliable path are unchanged.
- Replay GHigh P2, desktop v1 816 kbps. First hint lost, original READY behind two retries. A 633 B reply at +336 advanced submission +720→+496. Control returned 1,264→720 ms, or 832 ms retaining the original correction loss/delay draw. Same request, start, player and input fence. Correction size changed from 3,021 to 8,205 B because the capture point changed. Earlier ordering also avoided waiting behind a clear. Mixed host/guest `6dfdff2c`/`6558bc2c` reproduced 720 ms and the reverse 1,264 ms (3 games, all 12 player views agreed per direction). An initial offline queue calculation used 768 kbps on the 816 kbps trace. Corrected CAP and reran the original assertion against the saved data.
- Pending-drop schedule pairs (3 delays × 4 backlogs × 4 loss counts × 2 correction delays × 2 seat setups × 2 protocols) 384, faster 44, same 340, slower 0. Total 296.576→289.664 s, >1 s 110→100, median 800→736 ms, peak 1,536 both. 120 additional fast replies (+78,272 B across the forced conditions). 8-seat already-expired fixture unchanged in time. Board signatures, ACKs and stale sequences matched. Two new red regressions and guards now pass. Fixture corrections allowed the drop to settle before PREPARE and set a receiving marker only during the simulated packet callback. `online-session-drop-hint` 129/129, focused suite 848/848 in 19 files, offline CI incl lint and deterministic replay at baseline, build 184 s under load and post-build gates passed. Baseline 258 games repeated unchanged at this checkpoint, 15/17 lost-and-blocked events reproduced. First 60 new games show 15→14 long pauses and 453.376→456.384 s total. Full matrices and full suites in progress.
- N03 | host upload | `ffa/snapshot-pressure.js`, `resync-coordinator.js` | BHStandard checkgamep07x525598308 rib_297s_4, P7 at 105928 waited 1,280 ms. Before the first 15,644 B correction, 486.85 of 606.062 ms queued behind boards. A P5 whole-world final ACK forced a second required keyframe 64 ms after the previous one | A hypothesis | stale boards, timing shifts | test only optional intermediate boards with fresh majority evidence | test pilot, schedule controls and matched replay | in progress.
- 23:27 CET · N03 | pilot and control | P7's second request overlapped P5's full repair. Five recent reporters were ≥600 ms behind, four ≥750 ms. At 768 kbps the three omitted optional sends (21 copies, 21,931 B) account for 228.447 ms saved, queue 606.062→377.615 ms. All 28 required full updates in the measured interval survived. Delivery through the 15,644 B correction at 106184 had identical retained submissions, digest and checksum, input 656 and request. The control matched the original host loss, burst and latency draws for retained submissions through this send, keeping ordering live. Pause 1,280→1,056 ms, natural seed 992 ms. Across this 3-game pilot, >1 s 2→0, total 14.784→6.944 s, late 135→90. Treat later outcomes as seed-sensitive. 1 targeted red, now 207/207 tests across three files. ESLint one pre-existing max-len at test line 479. Await CI and wider panels.
- QA under load | initial three disjoint Vitest groups finished 23:26. Source scan 1 pass, isolated heavy group 110 pass, remaining 34,492 pass, 3 failed, 6 skipped incl one failed hook. Initial failures at 6dfdff2c are odyssey-forest-wire hook (10 s), parhelion-shaders (30 s), session-geometry (60 s) and the 2,404.2 ms odyssey-cosmic-backdrop bake (2,000 ms threshold). Parallel candidate scan (30 s) and high-coast-prepared-session (120 s) timed out. Repeat when resource competition drops with unchanged limits. Recheck all failures, including incomplete files, and isolate heavy cases for clean final runs. No OOM kills.
- 23:34 CET · N03 | committed `3eb9f977` after 207/207 targeted tests, separate typecheck, lint:ci at 31/2,770, lifecycle, architecture, TS ratchet, Three.js and dependency/budget gates. Code and 12 regressions only, verified clean. A guest may briefly receive fewer optional intermediate boards on an already congested v1 link. Retain all full boards and deadlines. N02 partial 150 matches, 37→36 over 1 s, total 856.864→857.552 s. Confirmed all 17 archived cases in the fresh baseline by request, commands, arrival and ACK history. `ebc47a02` saved the previous audit checkpoint.
- N04 | keepalive ordering | `ffa/presence.js` pulseFfaSession | BGTight 720 kbps P2, t199440, rib_49ow_n, freeze 1,296 ms (1,408 elapsed, 112 busy). A heartbeat at +560 needed two retries, holding a reliable correction at +684 by another 440 ms | A hypothesis | must preserve crash detection and host migration | inspect the evidence available to the host before rescheduling anything | pending.
- 23:50 CET · QA | 414-match baseline completed 23:44. All 131 profiles matched the previous record, 2,534 views agreed, 283 rematches, 3,675 windows, 57 >1 s, total 1,699.920 s, p95/99 800/1,072 ms and peak 1,296 ms. Late placements 7,549, late attack reports 828, average board age 329.843 ms, over 1 s old for 1,548.528 s, 531 gaps, 2,911.449 MB sent. The 96-match confirmation panel is sealed, excluded from development. Baseline 191/191 in the four affected files on rerun in 93.47 s with original test limits (34,611 unique passes and one skip overall). The scan and high-coast candidate timeouts also passed on rerun.
- N04 | keepalive ordering | clearingPeer and SteamNetworking.broadcastToAll | reliable PREPARE heard in the previous 1,000 ms, late READY at +608, still clearing and caught up. Keep delivering the original pulse, using the existing ping lane for this guest only. If unavailable, fall back to reliable. A send outside the broadcast disturbed the fan-out. In the retained-order pilot, 1,296→944 ms and 864 ms when retaining the original draw on the following repair. Candidate changes still under test. 1 targeted red, now 12/12 including host exit, 397/397 related before the host-exit test, 20/20 partitions, 229/229 migration, refresh and burst per protocol. No changes to ping cadence or timeouts.
- 00:02 CET · N04 | Tier A | verified commit 6da74f73, clean status. The broad pilot had one additional long pause on GHigh vs the drop fix, offsetting the GTight gain. Limit to simultaneous host recoveries. Isolated requests stay on the original reliable lane. 21 overlapping games / 84 views, 12→11 pauses >1 s, total 173.104→164.800 s, p95 896 both, p99 1,136→1,104, peak 1,296→1,280, late placements 9→8, attack reports 22→17. Age 271.925→271.226 ms, time over 1 s 7.502→8.599 s and gaps 7→9. Watch the aggregate freshness limit. Matched P2 event 1,296→944 ms (864 ms retaining the next host draws, 717→277 ms from send to scheduled delivery). Test the actual packet decoder, lost beat, host departure and fallback. Advancing 16 ms after draining the simulated wire allowed a nonzero silence measurement. 14 new, 400/400 across 10 files, 20/20 partitions, 458/458 migration, refresh, burst. Lint targeted only two existing warnings, CI including typecheck and deterministic replay at baseline, build underway. Docs checkpoint 5c3a5e5b verified.
- N02 regression | full suite on 6558bc2c, 34,522 pass, 1 timeout, 6 skipped in main group including the failed hook. 109 passes and two timeouts across other groups. Original limits, 19/19 in four files on rerun including the two earlier timeouts (34,639 unique passes, one skip). Move all previously affected files to the single-worker group on subsequent runs.
- N05 | board freshness | ffa/resync-input-barrier.js preferDeltaDuringReplay | BGFresh game4x498054721 v1 P2 rib_4q9s_v 1,264 ms. At 221635, the host had processed all 408 commands but was clearing 595 ms after READY. A periodic keyframe 41 ms before the correction took one retry. Ordered delay 275 ms, including the earlier clear. 13/57 baseline long pauses waited behind a board (4,981 ms total). | A hypothesis | age, late inputs | see whether an existing bounded delta window can safely move just the periodic keyframe | uncommitted scratch pilot 1,056 ms, still behind the clear, two extra late placements over three games. Inspect all overlaps.
- 00:07 CET · N04 | 94-match broad alternative K ended with unchanged 24 pauses >1 s vs starting code, including an extra >1 s pause in GSoak. Narrow version kept. Vite 107 s with competing panels, 1,241,928 B main / 16,969 B Stillfall HUD, boot, IP strings and Pages artifact passed. The first 294 matches of the N02 isolation show 48→47 pauses >1 s at total 1,290.016→1,290.704 s.
- N05 | rejected uncommitted pilot. In 3,559 active pauses, only 11 first responses waited >500 ms from READY. Two also overlapped a periodic keyframe after that threshold. In one, 1,264→1,056 ms, still behind a line clear sent at 221376 (service 95→85 ms and ordered delivery 355→148 ms using identical 8,117-byte correction, draw 2954184379). Three games 24.144→22.688 s total, over 1 s stayed 1. p95 720→816 ms, late 0→2, late attacks 0→3. Second link unchanged. A fixture selector initially ran eight-seat v2 instead of v1, corrected and rechecked with exact v1 identity. No production change. Next inspect why these recoveries started.
- N06 | peer history and late input | ffa/peer-board-agreement.js, ffa/late-garbage.js | BGExtra P2 rib_657c_r and P1 rib_4ps0_y waited 777 and 870 ms behind reliable board updates. Hypothesis only, a local comparison may request avoidable recovery | A investigation | never ignore divergence or relax a fence | inspect live histories before the mismatch, including delayed garbage, overlapping inputs and successive placements.
- 00:30 CET · Checkpoint 0d40e6f9 verified. N02 hard drop alone completed 414 matches, 57→56 pauses >1 s, 1,699.920→1,703.216 s (+0.19%), p99 1,072→1,056 ms, unchanged p95, peak and late placements. Board age +0.001 ms, gaps 531→529. Overall acceptance also depends on the combined results and holdout.
- N06 | Tier A | verified commit f8603aba, clean tree. 22 matches of additional instrumentation reproduced the original traces. In game4x557816407, the P1 J on placement 142 rotated right and moved twice after attack 113 was announced at ACK 560. Snapshot 5821 at 219520 confirmed both previously queued hole masks (8, 2), one clear and a score of 29,940. The existing logic only handled an outstanding rotation on a single row. The detached board and three commands matched every cell, body, credit and final pose, so replay can avoid a hard stop when cancellation is disabled. Preserve the active piece and its timing, RNG, host authority and all outstanding commands. No acceptance on a kick, missing notice, changed life or conflicting frame. No changes to the earlier pre-drop case rib_657c_r whose notice arrived on the third differing snapshot.
- Replaced two red comparisons with a passing implementation, 17 new cases total in online-session-attack-parity.test.js. The first state assertion counted a previous already-acknowledged drop as outstanding. Corrected to prove only that entry is pruned. Targeted set 959/959 in 20 files, including all previous negative cases. Fixed formatting errors in new tests, ESLint on both files clean. Typecheck, CI lint 31/2,770, ratchets, boundaries, replay, build (183 s) and artifact checks passed. Repeat full suite started on f8603aba source at 00:29.
- Earlier 18,348 host submissions identical through the turn. P1 never requested the subsequent 1,232 ms repair on the same link (4 seats, desktop v1, 768 kbps seed 557816407). Three matches 28.384→24.016 s, peak 960 ms, late 0 both. Rewinding only the simulated network draws at each vote, three matches 28.384→26.608 s and still 960 ms. A downside appeared on link 394277328 at 720 kbps. A 512 ms stop vanished in the first match, two long pauses appeared in later matches (1,104 and 1,056 ms). Matching network draws at votes retained one 1,024 ms later stop. Three controls combined 4→3 pauses >1 s. 96 matches vs 6da74f73, 28→26 stops, 723.28→711.52 s total, p95 832→816, p99 1,088→1,072, peak 1,280 both. Gaps 57→54, late placements 23→28, attacks 79→76. Await full aggregate.
- 00:43 CET · N07 | late inputs | drop-hint.js onReliableInputBatch, gamep07x1152877669 P2 at 378632 | Among 514 late commands in six eight-seat desktop profiles, 182 were behind at submission and 38 had ≥200 ms slack with no backup. Of these 21 were in 64 ms sequences. | A | congested links | trial in a disposable copy for a tight three-action run finishing with a drop on fast gravity | R vs F on those 18 games, 514→492 late, 4→3 >1 s, total 49.984→44.752 s. Guest bytes 70,770,436→71,623,142. Gaps 33→41 and time over 1 s old 172.726→192.359 s. Hold for more links, no repository edits.
- N08 | recovery | resync-input-barrier-adapter.js, GSoak game4x1217446012 rib_e9gw_2e at 665616 | 168 four-seat and long-round games B→F, long pauses 38→36, total 1,081.888→1,051.568 s, but peak 1,296→1,376 ms. In round ten two fast replies were lost. ACK advanced 147→151 by +336. Reliable reply reached host +720, correction needed one retry. | A | extra traffic | examine bounded confirmation after the host has the drop | pending.
- 00:56 CET · Checkpoint 3d71afd5 verified. N07 rejected. On all 18 desktop profiles F→R/J, 54 matches, 7→3 pauses over 1 s, but 128.512→130.240 s paused (+1.34%), late placements 1,354→1,471 (+8.64%), late attacks 132→150 (+13.64%), board gaps 111→118. All 84 trial matches including three other link groups versus session entry B, 195.792→209.040 s, 9→8 long pauses, peak 1,248→1,296. No repository changes. Recheck against F after all its links finish.
- N08 | late-garbage.js replayLiftBeforeDrop | simulated burst length 3, so an extra bare unreliable READY is lost too. In F and the identical instrumented replay, at 665264 P2 placed the T before seeing the notification of attack 340, two masks of 8. The host had already inserted both rows. Frames 16174, 16177 and 16178 still showed placement 36 and ACK 141 vs local 37 and 147. The earlier guard could only replay queued rows, excluded T locks and never saw the queue. Hypothesis verified by enabling the broader scratch replay at frame 16174 alone. First 85 stops identical. The 1,376 ms stop disappeared, peak 976, total 44.480→41.936 s, board gaps 3 both, 40/40 views agreed.
- A | Only accept a fully witnessed rigid lift, successful steering, equal score and deal and full detached board replay. Initial experiment did not recognize the shorter notification form. Restoring the verified attack metadata in a scratch copy worked, but 12 existing single-row echo tests failed (325 passed). Stopped that pilot after one other link group. Restrict to multi-row bursts and retain the single-row echo contract. No production edits pending this validation.
- 01:04 CET · N08 | The narrower implementation in late-garbage.js requires a single multi-row attack recorded after the lock and exposed by this exact snapshot. It validates metadata, sequence, life, earlier board, every row and body, replayed landing, credit, deal and RNG. Require a successful horizontal tap last for T (move clears lastMoveWasRotation in game.js). Do not alter hard-drop physics. The 12 existing single-row controls now pass. tests/unit/online-session-crossed-garbage.test.js adds one positive plus 15 negative controls. Original code requested recovery in that positive case. Narrow trial passed 337/337 in two files then 975/975 in 20. Matched ten-round replay equal to the prior trial (90→65 recovery stops, total 44.480→31.856 s, peak 1,376→976 ms, two added board gaps). First 82 matches vs f8603aba late 15→26, >1 s 20→7, p99 1,088→976 ms. Results provisional pending broader measures. No changes to network formats.
- N04 | Checkpoint after heartbeat / 6da74f73. Completed 414 matches, 2,534 views agreed, 283 rematches, 57→54 over one second, total 1,699.920→1,687.328 s, worst 1,296→1,280, p99 1,072→1,056. Late 7,549→7,486, attacks 828→822, gaps 531→530 and average board age 329.843→329.711 ms. CI build scratch for that revision removed after source checks.
- 01:14 CET · Checkpoint 1124744c then N08 afd0f627 verified clean. 336 matched schedules vs f8603aba with two protocols, four and eight players, all seven shapes, clockwise and counterclockwise, left and right, two to four rows. Blocked actual recovery requests in both control harnesses to compare eligibility. 168/168 four-seat requests avoided with full board, live inputs, piece, clock, lines, twist, RNG and score checks. All 168 eight-seat requests unchanged. Every host outcome matched. No timer leaks. 168-match interim panel vs entry 38→22 long pauses, 1,081.888→1,017.696 s paused, p99 1,072→1,008 ms. Late 168→177, gaps 105→113, late attacks 139→140. Still measure the full panel.
- Typecheck, lint:ci (31/2,770), TS ratchet, architecture, lifecycle, Three.js, budgets, release gates, replay and boundaries passed. CI overlaps stressed the 16 GiB cgroup. Two OOM kills during the production build and f8603aba rest group (first 302 passed). Deleted only the completed throwaway build and dead worker cache. Rerunning separately. Same build passed at 01:09 with two cores, Vite 120 s, main 1,241,928 B, Stillfall HUD 16,969 B. Boot, IP and Pages passed. Started fresh combined suite with one worker on afd0f627.
- N09 | larger matches | late-garbage.js replayLiftBeforeDrop and versus-rules.js stepCrowdStamps | Eight-seat instrumented trial failed only the crowdStamps guard. The game accumulates stamps on each placement above four living players. They reduce later attacks. | A | must never predict an attack or an elimination | evaluate rigid no-clear lifts only with identical live rosters and a verified stamp step. First 168 controlled cases (84 at eight seats) 84→0 requests in a disposable copy. Recheck all real link conditions before adoption.
- 01:20 CET · N03 | 3eb9f977 completed 414. Versus 6558bc2c, 56→55 pauses >1 s, total 1,703.216→1,695.632 s, 7,549→7,487 late, 529→528 gaps, 825→827 late attacks. N04 vs N03, 55→54 pauses, total 1,695.632→1,687.328 s, 528→530 gaps, 827→822 late attacks. Cleared intermediate checkout after verifying the tracked sources.
- N08 completed 168 matches including all 4-seat links and ten-round sessions. 752/752 views and 119 rematches, 38→22 pauses over one second vs entry, 1,081.888→1,017.696 s, 168→177 late, 105→113 gaps, mean age 283.175→282.366 ms, 139→140 late attacks. Compared with f8603aba alone, 36→22, 1,051.568→1,017.696 s. N09 had no effect on any of the first 54 eight-player desktop matches. Continue on standard links.
- N10 | ordered updates | FHSoak checkgamep17x829900581 round 4 P5 rib_5flc_2 | 1,280 ms. PREPARE 253488, first full 253603, second full 253859 delayed 1,383 ms by three retries. Peer frozen 253968, READY processed 254144, correction waited behind that full frame for much of its 1,098 ms trip. | A investigation | moving a periodic keyframe could increase late commands | first inspect the existing replay window and gap counts. The current preferDeltaDuringReplay requires a replay. Here the second full was 109 ms before the peer even knew it should stop. Postponing it up to 125 ms could still leave a keyframe earlier than READY. Avoid changing cadence without evidence.
- 01:36 CET · Checkpoint 8d7e66f6 verified. N08 400 departure / migration guards, 20/20 partitions and 229 per protocol for epoch, refresh and burst tests passed. N10 | P2 checkgamep07x829900581 at 9496 | The 1,152 ms stop in round one repeats on three profiles. A movement and hard drop at 6728 and 6760 arrived 7256 after gravity locked the first L. The fast drop copy was lost. Three differing snapshots had P2 ahead a placement. PREPARE sent 8200 arrived 9496. Correction sent 9720 behind the 9499 keyframe with one retry. Idle keyframe changes cannot prevent the underlying placement mismatch. Preserve current pacing, hold for a more specific approach.
- N11 | input hot path | ffa-p2p-game-state.js _reconcileLocalPlayer / ffa-input-batching.js | inputHistory.filter produced a fresh array on every snapshot. Pending batches, the producer ring and the migration copy use separate arrays. | A | order and ownership after handoff | stable in-place compaction of the producer history only | 2 new cases red for identity on the original. The 23 existing local ownership tests passed with the six pre-existing object-curly-newline fixture diagnostics fixed separately in 40a15106. CI lint checks src only. 140 cases in 4 files and 975 in 20 passed on the optimization. Twelve matches, GHigh seeds 747441442 v1 and 557816407 v2 at 816 kbps, HDesktop 829900581 both protocols at 768 kbps. 59,897 callbacks (11,120 empty, 31,472 non-empty with no removal), 40,522 commands removed, 143,348 retained. Every call checked against original filter for order and object identity. Array replacements 59,897→0. All views, upload traces, recovery details, lifecycle and metrics compared equal. No FPS inference. Typecheck, lint:ci (31/2,770), TS and architecture ratchets, budgets, replay, boundaries, Three.js and lifecycle passed. Vite 105 s, main 1,241,928 B, Stillfall HUD 16,969 B. Boot, IP and Pages passed. Verified 82254438 clean.
- 01:32 interruption. Confirmed clock, original deadline, task branch, 40a15106, staged diff and disposable tree contents on resume. The inner bounded jobs survived. Restored reporting and remaining groups by checking their original manifests. Full one-worker suite for afd0f627 in progress. Repeat on final HEAD.
- 01:45 CET · N06 | 414 matches, f8603aba after 6da74f73. Same 54 stops over 1 s, total 1,687.328→1,662.016 s, late 7,486→7,489, p99 unchanged, gaps 530→525, peak 1,280→1,376 ms (addressed in N08). N07 84-match comparison also confirmed vs f8603aba, paused time +6.77%, late +4.81%, reject. N09 discarded, 54 eight-player profiles vs afd0f627, none changed. 162 games, 803 recovery windows, 11 >1 s, 384.544 s paused, 4,284 late in both. The fixed eight-seat stub improvement alone does not justify expanding the replay.
- N12 | teardown and ordering | SessionWire, 82254438 | A | regression only | kit/check-ten, ten one-minute matches per link at 768 kbps on the simulated desktop transport, 2 four-seat and 6 eight-seat links. 80 matches, 72 rematches, 560/560 views agreed. 41 post-round handlers on each actor, 40/40 pooled, 88,588 reused releases, all 56 shut down without active timers, pieces, handlers, seats or queues after 20 simulated seconds. 221 stops, 2 >1 s, 1,136 ms peak. Repeated 400/400 guards, 20/20 partitions, 458/458 epoch, refresh and burst checks. 384 original fixed deliveries unchanged. Of 384 pending drops, 44 faster and none slower. >1 s 110→100, total 296.576→289.664 s with 120 extra copies and 78,272 B across the test set. Host boards, rejected sequences and ACKs identical.
- 01:52 CET · Checkpoint 20b55849 verified. N13 | paired network outcomes | 6dfdff2c→afd0f627, before the allocation-only change, test:recovery passed 754/754 on 82254438 (156.59 s). 414 simulated matches, 2,534 views, 283 rematches, 131 profiles, no send, decode or teardown failures. >1 s 57→40 (−29.82%), total 1,699.920→1,628.144 s (−4.22%), p95 800→800 ms, p99 1,072→1,024 ms, peak 1,296→1,280 ms. Seven fast READY losses with ordered delivery blocked vs 17. Affected profiles 38→36, 14 better and seven worse on >1 s events. Leaving out each of 45 link seeds across all rates and transports still saves 9–19 long interruptions and 54.080–77.392 s. Simulated stress, no estimate of real player frequency.
- Host upload 2,911.449→2,912.039 decimal MB (all host bytes, +0.02%). Mean backlog 26.841→26.736 ms, mean observed board age 329.843→329.530 ms. Observations 2,133,440→2,136,258, >500 ms gaps 29,804→29,746, >1 s gaps 531→538 (+1.32%), over 1,500 ms 0→0. All 538 end with an update retried (394), behind earlier work (129) or both (15). Time with boards >1 s old 1,548.528→1,542.620 s. Unconfirmed attack reports 828→831. Stale placements per 10,000 issued inputs 45.317→44.978, 7,549→7,496. On four-seat G separately, >1 s pauses 35→19 and time 1,054.160→989.968 s. G stale placements 50→59 on 387,062→387,660 inputs (35→36 moves, 14→22 drops, 1→1 turns), long board gaps 85→93. H >1 s 22→21, late 5,639→5,577. W unchanged. Preserve subgroup costs. Check the seven worse profiles at ±24 kbps, without tuning to them. Original holdout stays sealed.
- Source lint inventory confirmed 31 errors, 2,770 warnings, 0 fatal. 28 in themes or Odyssey, one playground symbol, a live export in constants and a multi-class pool module. Avoid unvalidated visual changes and avoid broad churn for a numeric goal.
- 02:01 CET · N14 | rolling compatibility and full checks | 82254438/6dfdff2c as host and as guests on both protocols (desktop and standard simulated transport). Per direction 7 links, 28 matches, 21 rematches and 160/160 views agreed. 6 stops >1 s with older guests, 3 with updated guests. No send, decode or teardown failures. Full suite on afd0f627 completed 01:58 on one worker, disjoint groups 1+301+34,396 passed, 1 existing skip, 1,776 files. This rerun covers the earlier interrupted group. Second suite on 82254438 under way.
- N15 | stress risk | adjacent.txt varies only upload by ±24 kbps for the seven worse links selected after inspecting the 414-match comparison. Diagnostic sample, biased toward affected connections. 42 matches per version, 192 views agreed, no send or decode failures. 3→7 pauses >1 s, total 290.448→273.712 s, 1,168→1,344 ms worst, 976→1,056 ms p99. Late placements 181→187 on 129,979→130,170 inputs, gaps 30→32. Preserve this failure set separately from the acceptance test. game4x112982094 v1 desktop at 744 kbps P1 rib_3tww_j ordered 178736, frozen at 178880. First fast READY lost. Reliable reply delivered behind a retried batch at 179360. Host replied then, after a periodic update sent at 179059 that retried three times, costing another 584 ms in order.
- In the 414-match comparison, 11/12 severe stalls behind a board were blocked by an update already in flight before the host received the input fence (4,012 of 4,287 ms). Same for 4/4 in adjacent.txt (2,281 ms). Updating a timer after READY cannot address these. Preserve the shared reliable baseline and document these links for the next experiment. Do not select connection-specific timing.
- 02:19 CET · Checkpoint 70a7a178 verified. N15 attribution at ±24 kbps, 42 additional matches per revision. B→6da74f73→f8603aba→82254438, >1 s 3→2→5→7, paused 290.448→281.072→272.400→273.712 s, late 181→181→177→187. At 744 kbps P1's 1,344 ms stop also occurs before N08. Comparing the baseline to f8603aba, the first 12,571 host submissions match, then P3 no longer needs a 704 ms repair at 153488. This changes subsequent loss draws. P1 freezes at 178880. An intervening simulated delay is not proof of a missed command or a failed repair. The cost in this selected stress subset remains an open risk. No further changes based on these seeds.
- N16 | offline replay kit | portable runner in recovery archive | A | outside game | from fresh output folders, sample reproduced both new long pauses at 744 kbps on the affected link. 20 partition and 2×229 integration checks passed. Fixed schedule repeats 768 (44 faster, 724 unchanged), lift controls 336 (168 fewer requests across both orders, 168 unchanged with eight seats). Independent summary check passed. Fixed-delay 65 ms and mild 15–60 ms, 1% loss / 1% duplicate / 2% reorder, 8 Mbps desktop, both protocols, 4 and 8 seats. 24 matches each, all 144 views agreed, 31 recovery windows, 3.888 s total, 160 ms peak and 29 late placements each. All eight paired detail, view and upload traces equal. First 258 allocation reruns also identical. Continue the larger run while preparing CPU work.
- 02:28 CET · Checkpoint c602db91 confirmed. 82254438 full suite 1+301+34,398 = 34,700 passed, 1 skipped, 1,776 files. All 131 profiles in the 414-match comparison equal to afd0f627 in the checked metrics. Instrumented late command classification found 2,425 of 7,496 sent after host advancement. Among 2,018 sent at least 200 ms before the observed host transition, 1,036 had no successful fast copy, 500 no copy, 441 copies too late and 41 early. This heuristic does not model every transport. The early cases need investigation. No validation changes. A separate 100,000-case randomized comparison of both real reconciliation functions (seed 5767696, 1,144,957 commands, 502,385 retained) confirmed command identity and order, 100,000→0 replacements.
- N17 | benchmark failure | scripts/lib/board-frame-fixture.mjs install | both starting and updated games threw TypeError before online frames. d048907c removed _buildAutoSignature. a3ffb2ed removed lastNextPieceIds. | A | test only | use autoSelectOpponents on the already prepared roster and remove the obsolete field. tests/unit/offline-board-frame-digest.test.js failed as expected, then 3/3 including new online4 and online8 repeated idle, play and fx. Direct lint clean. 60 paired synchronized/staggered 60, 144 and 240 Hz cases, one warm and three measured seconds. Same repaired script loaded both checkouts. 26,640 frames, 41,226,105 offline Phaser command words and 5,214 opponent paints. Drawing hashes and work counts matched. Typecheck, lint:ci (31/2,770), replay, architecture, lifecycle and gates passed. Reused the complete 82254438 suite for unchanged files and reran the only affected test file. Vite 65 s, main 1,241,928 B, Stillfall HUD 16,969 B, boot, IP, Pages passed. Verified 4f544cff clean. No runtime change.
- 02:51 CET · Checkpoint 88511d27 verified. Quiet CPU 2, Node 24.22.3 single threaded with explicit GC. Baseline 6dfdff2c, 5 processes per workload, median of within-run medians/p99 in µs. Standard 10,800 ticks 1.032/3.986, Infinity 1,000 rows 1.423/62.814, 995-step cascade 200 resolves 525.614/1,547.438. A high cascade p99 outlier limits conclusions. Command comparison uses 4f544cff fixture on both targets and discards rep 0. No GPU measurements.
- N18 | board.js rebuildBoardGridFromPieces | on deep shelves 5,760 existing piece and row callbacks and repeated coordinate rounding per reconstruction. | A | clipping and identity | indexed traversal, floor and clip Y per row. Retained zero IDs, blind times, fallback tags and overlap order. New collision-snapshot test red (two reads of clipped rows) then green. 20,000 randomized grids, 199,597 pieces, 5,229,630 cells (seed 2164990 with sparse, fractional and overhanging inputs) compared exactly. replay-long.mjs uses 8088 + 7919×i. 256 standard runs (5,881 locks) and 12 deep runs (8,992 locks). At each of 60/144/240 Hz and 4/29/60/7 ms jitter, 177,888 ticks, 73,610 inputs applied, 15 waves, one chain, identical full checkpoints, commands, RNG and event hashes, zero active pool owners after each. Standalone replay, 60 drawing traces and 897 tests in 38 files passed. Fixed the new assertion formatting before lint. All CI/architecture, type and post-build checks passed. Vite 70 s, main 1,242,026 B (+98), Stillfall HUD 16,969 B. Full 34,702 passed, 1 skipped. Verified 355e165b clean.
- No-clear drop measurements include real spawn and maintenance. A stacked O shelf leaves two columns open. Reset and ghost refresh outside timer. Short pilot with 400 measured dense drops had overlapping p99 ranges. Alternating five process pairs at 4× workload, same seed 8088 and matching digests. 1,000 rows with 1,920 pieces, 1,600 timed drops per run, median 135.543→115.102 µs (−15.08%, ranges 134.691–138.196 vs 113.640–118.196), collections 49→35. p99 528.067→447.347 µs, ranges overlap. 960 pieces median 91.987→81.903 µs (−10.96%), collections 83→36. 24 pieces on 1,000 rows median 46.629→46.058 µs, on 24 rows 2.744→2.534 µs. Both small changes are noise. Synthetic lock costs, no frame-rate inference.
- 03:11 CET · N19 | engine | `src/core/game.js` hasLockedCells | A | low | Verified `2ab662ba` after checkpoint `c4908616`. One instrumented row in a 1,000-row well was read twice before the fix, once after. Search for a populated grid from the floor, retaining a full scan for floating fragments or a missing grid. Rejected fusing the check into mask construction for one more saved read. Relative to 355e165b, per no-clear lock at 24/24 and 1,000/{24,960,1920} rows/fragments, reads 461→357, 40,711→30,847, 30,415→25,231 and 19,855→19,471. Same writes and outputs. Five alternating pairs, shallow Infinity median 45.558→42.343 µs, all median changes below 10%, treated as noise. New tests in collision-snapshot, 899 focused checks, 14,873 placements per timing tape, CI including exact replay, 63 s build and boot/IP/Pages gates passed. Full suite 34,704 unique passed, one existing skip, after Rainbark took 642.58 ms against its 400 ms assertion under contention and passed 33/33 separately. Keep the heavy group clear of Chromium.
- Production Chromium, disposable profiles, SwiftShader, 740×462, High, the twin gold towers theme (`src/themes/theme-registry.js:318–320`). Eight clean JSON reports with zero page errors or missing resources in the first run. Reviewed screenshots of the menu, four local seats (P1 and P2 keyboard plus two bots), Infinity WebGL2, Stillfall first solve and Heart Glow. Checked left/right/drop, breath guide toggle, Stillfall miss, retry, solve, persisted second puzzle after reload, intro with unavailable and delayed WebGPU. Warnings include simulated time rebasing, WebGL queue pressure, deferred cloud save and the expected intro fallback. The parent shell returned 1 even for explicit exit 0, reproduced independently. A repeat flagged P2 drop because that seat had already locked by gravity (1→2) while P1 dropped, then Shift advanced it once more (2→3). The unmodified isolated test passed, 1→2. Keep both records. No desktop FPS inference.
- N20 | local versus | LocalMultiplayerMode countdown reveal | A | low | pilot | A late frame exposes a hidden rematch and a timeout clears a replacement fade. Five failures in six cases. In a separate 64-cycle pressure test with controlled render owners, 32 stale reveals and 32 overwritten transitions, despite all 192 board hosts and 128 seat hooks being released. Cancel and fence both callbacks, retain original fade duration and handle either callback order.
- N21 | local versus | GameModeManager.activateMode | A | low | pilot | A new setup can be destroyed by the closing match while the cover is fading. Two failures with real mode activation and a deferred cover. Join the existing exit just as for other modes that own the board while inactive. Recheck latest selection and startup rollback.
- 03:31 CET · N20 | verified | `6e00c783` after docs `2ddd927d`. An inline version failed the 2,151-line architecture limit at 2,184. Stopped the obsolete suite, extracted the owned fade into `src/ui/local-board-countdown.js`, kept the original 260 ms fade, and tightened the guards to 2,139 mode lines, 287 core DOM references, 19 RAF drivers and 266 type-checked files. Six new tests. Passed 394 local/related assertions, 14,873 placements per cadence, static gates, 63 s build, boot/IP/Pages and the complete 34,710 plus one existing skip, no retries.
- 1,280 local starts with real player state objects, fake renderer owners and controlled time per version (`SOAK_BATCHES=20 bash offline/local-life.sh`). Late frames, fade timers, reveals and transition overwrites each 640→0. All 3,840 hosts, board effects and pieces released, 1,280 bot managers retired and 2,560 seat hooks removed. After yielding between batches and forcing GC, V8 found 0 MultiPlayerState, GameState or GarbageQueue instances at 64/640/1,280 exits. Before/after retained heap at 640→1,280 differed by +16,400/+18,232 bytes. No leak conclusion from heap sizes alone. An initial probe kept the last bot manager in scope until the sample and one before it omitted the event-loop turn. Removed those harness references. No GPU measurement.
- Odyssey probe with a seeded standard level fixture and mock display built 128 fresh hybrid sessions. All 128 outcome handlers, frames and pieces released and 635 expired callbacks had no effect on a new level on either revision. The first probe omitted the production queue fill, corrected before comparison. The existing 500-switch / 1,002-restart solo, Stillfall and Infinity test passed.
- N22 | breathing guide start | breathing-guide.js | A | low | three failing hidden starts | An inactive frame has no visibility timestamp. Set it at start for standalone practice and preserve the independent session clock. N23 | same guide, stage lifecycle | A | low | six failures | Fence expired preparations and rejected resumes, keep one cover or idle timer and leave the hidden stage stopped. Both fixes passed a pilot with 64 practices, 768 toggles. N24 | guided practice persistence | SessionsTab and breathwork-practice-log.js | A | medium | hypothesis | incomplete history can be normalized over the original and a denied write has no retry. Exercise disposable current and legacy fixtures.
- 03:49 CET · N21 | verified | `04c14314` after docs `5f880a50`. Both reproduction cases in local-multiplayer-departure.test.js passed after joining the current exit in GameModeManager. Passed 396 focused checks, four long timing tapes, static gates and 34,712 unique tests, one existing skip. 62 s build with 1,242,049 B main (+20 B), boot/IP/Pages passed. Under simultaneous full-suite load both first pieces settled before the P2 movement sample, invalidating P2 and the initial drop-count assumptions. Retained the failed JSON. The original 740×462 test of the gold towers theme on High on its own passed, zero warnings, locks [1,1,1,1]→[2,2,4,3], screenshot showed all four boards.
- N24 | confirmed | 19 failures for malformed histories, withheld writes, retry order and early exit. Prototype extends the existing policy of leaving damaged storage untouched, captures eligible notes and times for retry, preserves later entries and avoids double credit. 2,560 healthy operations byte-identical across four fixtures, 1,712 interrupted eligible operations recovered in a separate run. A prototype assumed a recorder on a partial test instance during cancellation. Made that teardown safe and 120/120 related tests passed. Rerun on the retained revision.
- N25 | gamepad input | gamepad-controller.js initialize | A | low | pilot | A denied first read in a hidden document leaves no way for a connected pad to recover on focus. Four failures across window, document, runtime and delayed enable. Arm focus recovery only for an inactive boot, preserve the policy gate and wait for button release. 143 checks passed in the prototype. Physical controllers remain a local check.
- 04:06 CET · N22 | verified | `fe860ecb` after docs `98db364a`. Hidden standalone practice now holds its initial phase and guided journeys retain their separate clock. Baseline failed three tests. Passed 800 focused, four cadence replays, static gates, 61 s build, boot/IP/Pages and all 34,715 tests with one existing skip. Chromium production High app, software WebGPU selected Low automatically for the guide. Synthetic hidden start in a disposable profile, real visibility handler and rendering, frame null → 619 → 689 → null on stop, no console warnings, screenshot inspected. Reproduce with the archive browser/run.sh hidden case.
- N26 | audio | SoundManager.ensureAudioAnalysisReady and AudioAnalyzer | B | medium | pilot | A failed device rebuild leaves a bound element playing without a speaker path. Five failures covering active, paused, both connections and retry. A scoped fallback through the existing media source passed 149 targeted checks in isolation. Check actual sample levels on the production graph before retaining it.
- 04:26 CET · N23 | verified | `eb1d212d` after docs `2457258f`. Six new regressions after N22. One timer owns backdrop cover or idle expiry. Reject late code and stale resume errors. Across 64 sessions and 768 switches, peak timers 24 → 1, hidden starts 768 → 0, visible recoveries 0 → 32/32, 64 of 64 stages disposed, no leaked listeners or frames (stand-ins). Production Chromium stage case kept one renderer, 24 → 1 extra timers, 12 → 0 hidden restarts. Passed 806 targeted, full 34,721 passed plus one skip, all replays, CI, 66 s build and artifact checks. Probe and JSON in the kit. N26 real production Chromium signal level 0.10585 RMS → 0 despite active playback during a synthetic unavailable analyser, volume edit remained silent.
- N27 | recovery after device loss | BaseTheme restart and the gold towers theme | C pending verification | medium | investigating | Existing three-cycle loss probe on software graphics preserved board identity, level, score, settings, canvas detachment and a drop per cycle. It flagged clock resets on all three recoveries (0.817 → 0.267, 2.000 → 0.367, 2.383 → 0.350 s) and logged deliberate loss diagnostics. Inspect shared restart rules and eligibility. No graphics modifications so far.
- 04:43 CET · N24 | verified | `d2fb6dcb` after docs `a7de684b`. Tier A. In breathwork-practice-log.js validate known totals, notes, holds and metadata before extending current or legacy history. Retain the original bytes on read trouble. SessionsTab keeps eligible sessions with original timestamps until a confirmed write, refreshes the latest history on retry and flushes on tab entry, visibility, page exit and teardown. This cannot persist a queue if storage stays blocked through exit. Fresh tests failed 19 cases on the original. 21 added, 827 focused green. `node --single-threaded offline/practice.mjs "$BEFORE" "$AFTER"` matched 2,560 healthy requests, including 2,440 writes and 120 short incomplete sessions. Under failures, 732 read and 1,100 write errors, all 1,712 outstanding saves recovered, newest 200 entries retained. Passed all four cadence hashes, CI, full suite 34,742 passed plus one skip, production build 58.52 s and artifact checks.
- 05:02 CET · N25 | verified | `0416b91f` after docs `b22bc660`. Five new cases including four failures on the original. Enable focus recovery for a denied first read in a background page. Never probe a policy-blocked device. In production Chromium with the original build and then this change, synthetic hidden boots with a held button, 0 → 64/64 recovered, no held-button drops, 0 → 64 intentional presses accepted, 64 clean frame cancellations and no reads after destroy. The single warning matches the intentional denial. 464 focused tests passed plus all 34,747 tests with one existing skip. Replays matched. CI, 60 s build and artifact checks passed. Check physical hotplug and minimize on desktop.
- N27 | confirmed prior issue, deferred | A fresh production build of 6dfdff2c reset the clock of the gold towers theme three times (0.617 → 0.317, 1.850 → 0.317, 2.300 → 0.383 s). Same three losses in Neon Dusk continued its clock. In the module listed at `src/themes/theme-registry.js:320`, the device loss handler on line 321 calls `createScene` directly, which reads takeRestartTime(0) at line 270 without a captured run. BaseTheme.watchNodeRendererLoss records the run on the other path. Keep the one-shot fallback, preserve restart data for this live owner only and test pausing during loss. No theme changes here. Needs the AGENTS.md playground and Chrome validation path. See browser/run.sh loss, records/surface-life.
- 05:19 CET · N26 | verified on software | Tier B | `f9ffb76e` after docs `1a66b204`. Disconnect partial graphs and temporarily route only the already bound source on failure. Six new tests including five previously failing. 365 focused and 34,753 full passed with one existing skip, four cadence matches, static gates and 56.8 s build plus artifact checks. Synthetic graphs, 64 sessions, 1,024 rebuild outages, missing output 1,024 → 0, duplicates 0, 64 bindings, 64 contexts closed and 0 leaked source edges. Chromium production calibration at 60% volume RMS 0.10589 → 0.10594 during outage (previously zero), 30% 0.05298 → 0.05304 on reconnect, mute zero. The intentional analyser error was the only warning. Real audio devices still need a quiet listening check. Temporarily unavailable analysis also means its filter and audio reactivity may wait for a retry. If necessary revert `f9ffb76e` independently.
- Freeze | Start final checks early, allowing separate browser, CPU, multiplayer and suite runs. All implementation committed. No dependency, gameplay timing, shader, theme, quality, asset or deployment changes. No Electron binary in node_modules or local Electron cache. No live Steam, representative GPU, physical controller or listening claims.
- 05:33 CET · Frozen checkout `96a58b5f` | `git diff --check` clean from start. Reviewed source, staged tests, removed lines and configuration. 18 runtime files. Tightened three architecture caps, one more checked JS file (266). Clean CI and release passed. 416 Three.js API names, boundaries, theme lifecycle, perf budget shape, typecheck and lint ratchet at existing 31 errors and 2,770 warnings. 59.26 s build, 2,499 modules, 11 warnings same as baseline. Main 1,241,928 → 1,244,128 B, initial closure still 3 chunks 12 KB. No release AppID or privacy contact, no new warning gates.
- Final CPU | Matched five separate processes on CPU 2. 20,000 grid rebuilds, 100,000 histories, 60 render comparisons (26,640 frames and 41,226,105 command words), all hashes and 14,873 placements per cadence matched. Scratch output name collisions were fixed before rerunning the affected checks. At 1,000 rows and 1,920 pieces, 136.995 → 112.518 µs median, p99 378.555 → 232.717 µs. First Standard p99 3.986 → 5.368 µs did not repeat in alternate order (3.735 → 3.616). Infinity 62.353 → 54.531 µs p99. For 200 cascades, trace-gc-nvp median allocated bytes 34,518,720 → 32,570,304, default young-space capacity 8 → 4 MiB, collections 4 → 7. With 4 MiB both sides 8 → 7. Pauses overlap. Six initial board timing outliers did not repeat across fresh alternating processes. One new outlier, two local seats p99.9 at 240 Hz, 32 → 51.4 µs. Follow up before making performance claims.
- Final browser | 13 normal or targeted cases and both three-loss controls passed in Chromium. Deliberate denial, timeout, analyser and device diagnostics. One local 568.5 ms clock debt warning, a Stillfall upload deferral on unavailable test data and software GL driver warnings in Infinity. No unanticipated page errors. Inspected desktop-scale, compact high-DPI and recovered frames. All six Neon Dusk rebuilds preserved state, clocks advanced, old canvases detached. Lifecycle probes repeated, 1,280 matches, 3,840 boards, 128 Odyssey closes with 635 late callbacks, 768 breathing backdrop switches and 1,024 interrupted audio rebuilds. Results and replay commands in the kit.
- 05:41 CET · Final network | holdout seal checked | 96 matches at 32 profiles, 64 rematches, all 576 views agreed. 9 → 13 pauses over 1 s, 2 profiles improved, 25 unchanged, 5 worse (all four-player). Total 468.144 → 468.016 s, p99 992 → 1,024 ms and peak unchanged 1,312 ms. Late moves 1,425 → 1,414, board gaps 130 → 129, host bytes +0.12%. The increase survives leaving out any one seed. Do not claim universal improvement. Controlled delivery is more favorable. 384 original schedules identical, 384 stalled-drop schedules 44 faster, 340 tied and zero slower, 110 → 100 above 1 s, aggregate 296.576 → 289.664 s. Both sets verified final boards and command sequences. In the queue and swap controls each 168 → 84. Passed 400 guards, 20 partitions, 229 migration and burst checks per protocol, and 754 extended tests.
- Diagnosis only | Replaying the 48 four-player holdout games at 6558bc2c, 6da74f73, f8603aba and afd0f627, with original source and test helpers (added missing test fixture to the temporary copy after a setup failure). Also froze a separate follow-up panel at 05:40. 64 previously unused four-player profiles, 16 per protocol and transport combination, three games each at 768 kbps. LCG from 20270102, lists and checksum saved in offline/qa/confirm-seal. No retuning or replacements for the original holdout.
- 05:57 CET · Milestone replay | 48 four-seat holdout matches per snapshot. Starting, pending-drop, heartbeat, steering and lift versions gave 6, 6, 6, 8 and 10 long pauses, 338.128, 336.576, 336.576, 323.792 and 338.000 total paused seconds, and 25, 21, 21, 17 and 14 late actions. All 16 profiles matched the final code exactly from afd0f627 onward. In protocol 2, seed 753522475, round index 2, steering removed a P1 correction (288 ms). A P3 repair still opened at 286136 ms, but its prepare arrived 48 ms later at another placement. The reply waited 167 ms behind a retried board and active time rose 896 → 1,008 ms. No added long pause had an identical start, input sequence and placement to the original. These are whole-match trade-offs on a shared random stream. The original panel gave 54 → 54 → 40 long pauses from heartbeat to steering to lift. Keep both findings visible. Kit records include four-early-difference.json and the per-revision comparisons.
- 06:13 CET · Final primary repeat | 414 matches, 283 rematches and 2,534 views per version. Every profile matched Hx. 57 → 40 pauses above 1 s (−29.82%), total 1,699.920 → 1,628.144 s (−4.22%), peak 1,296 → 1,280 ms. 7,549 → 7,496 late placements, 45.317 → 44.978 per 10,000. Host bytes +0.02%, board gaps 531 → 538 (+1.32%), normalized per million 248.894 → 251.842. Primary aggregate meets the pre-set limits. Four-seat subset worsens on gaps 85 → 93 and late inputs 50 → 59. 56 mixed games agreed, 24 ordinary games per version unchanged. The separate ten-round exercise 80 games, 560 views each, 72 rematches, 56/56 actors released. It missed the time and gap targets (105.392 → 108.192 s, +2.66%, gaps 93 → 95). No broad guarantee.
- Additional four-seat data | 192 matches per version, 768 views, 128 rematches. 43 → 35 long pauses, 9 profiles improved, 52 tied, 3 worse. Leave any one seed out and 4–10 fewer remain. Total 1,343.808 → 1,321.344 s (−1.67%), late placements 83 → 77, board gaps 97 → 94. However seconds with boards older than 1 s rose 71.092 → 73.679 (+3.64%) and peak 1,536 → 1,584 ms. `offline/replay.sh peak` reproduced this alone with seed 1748475270, protocol 1 desktop, four players, 768 kbps. First isolated report tried an inapplicable leave-one-out calculation, fixed in kit. Rerun passed. Round index 1, P3 input 484 vs host 479 at placement 117, burst lost fast READY. 348 ms to send, 85 ms upload service, 1,147 ms in transit with three retries, no ordering block, rounded to the next tick. Separate data support aggregate benefit and warrant additional physical testing. No change selected with these seeds.
- 06:27 CET · Checkpoint b136652c. Grouping by actual result views per match rather than the label changes the four-seat denominator. The 50 → 59 late actions at 06:13 cover only group G (148 games). W includes 33 additional four-seat gravity games and nine two-seat games. All 181 four-seat games combined had 35 → 19 waits above 1 s, 1,639 → 1,648 late actions, 85 → 93 gaps, stale seconds 64.964 → 68.469 and paused seconds 1,166.160 → 1,101.968. All 224 eight-seat games had 22 → 21 long waits and 444 → 443 gaps. Two seats unchanged. Reproduce with offline/by-seats.py from each panel directory.
- Ten-round seed 1187433563, v1, round index 6, P2, rib_9s08_1h. Two retries of an earlier movement batch added 557 ms behind it on the first READY, 741 ms in all. Second READY arrived at the same time. 11 ms to respond, 381 ms return and 3 ms to tick, 1,136 ms total. Six eight-seat profiles unchanged. The two four-seat profiles differed by +4.976 s v1 and −2.176 s v2. Both versions recorded 23 immediate fake timers after disposal and zero at 20 simulated seconds. New rematches verification sealed before starting at 06:19, Python Random(202701020618), 16 independent paired four-seat links per protocol, ten one-minute games each. No tuning on this set.
- Recovery rehearsal. First minimal prerequisite omitted unchanged file objects needed by git write-tree. Supplying main trees and the base blobs in touched folders, an isolated repository with no alternates imported 595/595 objects and 75 commits above main. The overnight patch built the same tree. Extracted 457 files, all checksums and fixed-schedule comparisons passed. Portable kit will be rebuilt for final HEAD.
- 06:44 CET · Verified 38e59962. The extracted archive reproduced peak 944 → 1,584 ms on 1748475270 and matched the JSON exactly. Additional sealed four-seat rematches at 768 kbps passed agreement, cleanup and transfer checks. Each version had 320 games, 288 rematches, 1,280 views and 128 actors shut down. Total active waits 1,054.848 → 1,024.240 s, worst 1,584 → 1,392 ms, p99 1,072 → 1,088 ms. Above one second 32 → 35, v1 18 → 21, v2 14 → 14. Removing any one paired seed leaves 1–5 extra long pauses. Across games 1–5 the count rose 11 → 14, games 6–10 unchanged at 21. Descriptive thresholds from offline/wait-bands.py, above 1.1 s 16 → 16, above 1.25 s 5 → 1. Late actions 1.733 → 1.984 per 10,000, gaps 100 → 107, stale seconds 63.456 → 64.377. These controls miss the secondary targets despite less waiting. No residual timers after simulated drain.
- Same 320 games at each intermediate revision, starting → 6da74f73 → f8603aba → final. Long waits 32 → 32 → 31 → 35. Gaps 100 → 100 → 107 → 107. Late placements 76 → 75 → 79 → 87. Temporary projections restored touched source and test helpers by object ID because git archive tried to load an unavailable, unrelated artwork-audit object. The primary panel meets limits and controlled delivery tests confirm the targeted benefits. Keep the four-player results separate and require further testing before any release decision. A change to this shared random stream shifts later placements and loss draws.
- 07:05 CET · Checkpoint 4681e563, working tree clean. Fresh single-worker suite on the frozen source, npm test -- --no-cache --maxWorkers=1 --reporter=dot, 1,778/1,778 files, 34,753 passed / one skipped in 2,247.63 s. A second check from the extracted archive passed typecheck, lint:ci, architecture, lifecycle, budgets, r188 audit, boundaries, release gates, replay, build (56.00 s), boot, IP strings and Pages artifact. Retained closure and main file sizes unchanged since 05:20. The separate group of eight CPU-heavy files passed 300/301. Rainbark at tests/unit/rainbark-bake.test.js:557 took 658.42 ms for the 400 ms crown assertion. This file and all theme code are byte-identical across the session. Preserve this failure and compare five paired runs on one CPU. Remaining suite tests are in progress.
- 07:25 CET · Checkpoint 5a79e9bc. First archive run completed 34,752 passed, one existing skip and one wall-clock failure, no other failures. Ran the unmodified Rainbark test five times per version on CPU 2 in alternating order. First measurement script matched two titles and was refined to capture the leaf lace test. In the paired group the original failed once on leaf lace (129.50 ms >120 ms at line 553). Retained version passed all 165 checks. Whole test, including both bakes and assertions, median 156.42 → 138.42 ms. Ranges overlap, no speed claim. Both time limits retained. Full archive rerun with bash checks.sh recovery full, no other workloads. Extended 754/754 in 47.38 s. Full 1 + 301 + 34,451 passed, 1 existing skip, all 1,778 files, 9.66 + 141.14 + 685.10 s. No suppression or rule changes. All code committed.
- 07:38 CET · Verified 045fbde0. A separate 54.13 s build of 6dfdff2c passed boot, IP strings and artifact checks for the production re-entry control. Gold towers theme on High, 740 × 462, real Chromium form submission. During the exit fade the probe called GameModeManager.activateMode while the old mode was inactive but still closing. The original build left no local setup or submit button on attempt one. New version passed all 8 returns with exactly one fresh form, no stale cover, no prior player state. Afterward P1/P2 drops advanced separately from [1,1] to [2,1] to [2,2], with two bots. Observed one fixed clock warning for 443.5 ms requested, 300 retained. Reviewed screenshots of the blank and recovered form. See browser/run.sh reopen and records/reentry.
- Five matched pairs on CPU 2. First requested workload exceeded the probe’s 100,000-sample ceiling and stopped before timing. Retained the ceiling and used MULTIPLE=12. Standard 96,000-lock p99 7.612 → 4.266 µs reversed the earlier 6.059 → 16.304. Infinity 4,800 locks with 1,920 pieces, median 138.807 → 116.374 µs (−16.16%), p99 ranges overlap. At 960 pieces median 89.103 → 77.626 µs but p99 250.564 → 589.019 µs with overlapping ranges. Original against itself 243.944 → 275.922 µs. Matched 4 and 8 MiB V8 semi-space controls for 960 gave 239.047 → 232.116 and 220.609 → 220.970 µs p99. Dense median fell 15.53% and 11.46%. Treat variable tails as unresolved. No game flags changed.
- Four-seat 240 Hz stub play, 72,000 measured updates per process, five alternating pairs. First p99.9 96.9 → 126.9 µs, median over budget 0 → 2. Same original build on both sides 138.1 → 106.1 µs, 2 → 2. Repeating before vs after 107.4 → 133.4 µs, 1 → 1, CPU time both 7.4 µs per update. No GPU or responsiveness inference. From the extracted kit, integration repeated 20/20 partitions, no conflicting winners and 229/229 migration, refresh and burst tests on each protocol.
- 07:54 CET · Checkpoint 43c5f369 verified. On the second archive rehearsal, an isolated repo without shared objects restored all 620 objects and 80 commits above main. The independent index built the identical tree from the patch. A missing parent output directory was created before launching the last browser run. The extracted kit repeated all 15 production checks by 07:46, including eight more valid returns during actual fades, two additional clock-debt warnings (444.5 and 606.7 ms, 300 retained), DPR 2, physical-device simulations and the expected three losses per Neon Dusk path. No unexpected errors or missing resources. Deliberate failure diagnostics remain in records/kit-browser. Actual speaker output, controller hardware, GPU frame time, packaged Electron and Steam remain open.
- Final portable replay on both revisions. The 1,104 paired fixed, pending-drop and lift schedules matched every stored data file byte for byte. The adverse sample peaked at 944 → 1,344 ms and ordinary links stayed at 3.888 s total, 160 ms peak and 29 late placements, 24 matches per build. Both JSON summaries matched the previous records. Scripts and records in Serenity-Blocks-Overnight-2027-01-02.zip, SHA-256 manifest inside, external .sha256 for the ZIP and standalone morning report. Restore only from a local bundle into a fresh review branch, following its README.
- No changes to main, remote, lockfile, dependencies, assets, quality, shaders, game rules or test limits. No uncommitted pilots or failed Git checkpoints. Verified a clean tree after each implementation commit. The 18 non-documentation commits end at f9ffb76e. Only dated reports changed afterward. Prior report history verified unchanged. Removed the two clean disposable worktrees and preserved the original checkout. Final local documentation commit is identifiable by git log -1 --oneline and REVISION.txt inside the final bundle. Keep the four-player loss cases open pending live confirmation.

## 1 January 2027 · Three.js r188 across the game

- Session start  2027-01-01T00:58:31+01:00, Europe/Stockholm
- Fixed deadline  2027-01-01T08:00:00+01:00, final verification by 2027-01-01T07:15:00+01:00
- Current phase  final verification complete
- Current item  local handoff and review bundle
- Last verified code commit  `9fb6efcd`
- Next action  run the 15-minute gaming PC checklist and the fresh-process Electron matrix before release
- Remaining at 07:57 CET  0 h 02 min

### Scope and recovery

The r188 switch is already installed on `codex/three-r188`. Branch base `7662f6f35586e85da4a6c938457610614717220e`, overnight starting HEAD `b873ea5229e261c4a20898cee2145adaa961730f`. Ten staged files are the ongoing import optimization from this same task. No other changes. Retain the fixed deadline and the starting branch on recovery. Use the actual Git history. Do not push. See [the upgrade record](THREE_UPGRADE_R187_TO_R188.md) for reproduction and the hardware gate. The cloud has SwiftShader and no physical GPU or installed Electron binary.

### Ranked work

1. Verify correctness of live rendering, compute, timing, resource lifetime and recovery with r188. Resolve confirmed regressions before expanding performance work.
2. Exercise the registry on software WebGPU and fallback in isolated browser processes, one surface at a time. Compare suspect results to r187 before attributing them to the upgrade. Preserve game rules and visual targets.
3. Exercise alternate renderer owners, loading, switching, return visits, input under load and device loss. Check the versioned contracts against actual source and generated shaders.
4. Keep startup and production checks, documentation and evidence current. The physical GPU matrix and high-refresh performance remain release gates.

### Timeline

- 00:58 CET · Prior verified commits `142e3a0a` (plan), `80c95946` (reflection warm-up), `82e32eed` (timestamp disposal) and `b873ea52` (switch). 34,334 tests passed, one existing skip at the switch. New import candidate built at 1,588,047 bytes against 1,758,370 immediately after the switch. Focused loading checks passed 746/746. Full suite and 11 production entries in progress.
- 01:08 CET · R188-01 | loading | `e2428524` | 1,758,370 → 1,588,047 bytes in the lazy renderer, 89,336 fewer than r187. 11/11 fresh-profile production entries, one renderer request each, active controls. No visual or gameplay changes. 746 focused tests and 46 related tests passed. 34,335 passed across 1,768 files and one existing skip, plus the production build and static gates. [Detailed measurements](THREE_UPGRADE_R187_TO_R188.md). Four early input probes showed why a piece identity check is insufficient. The game pools pieces and advances `piecesPlaced` on spawn. The full matrix re-runs all four with a counter check.
- R188-02 | device lifetime | `theme-device-spare.js#injectSpareThemeDevice` | Fault injection reproduced a second unhandled rejection even with a caller catch, zero releases after a sync throw and two releases on duplicate disposal. Tier A, low risk. Keep a single result and release the injected device on all outcomes. Verify with unit cases, Node rejection tracking and browser transitions.
- 01:29 CET · R188-02 | device lifetime | `4456e480` | `src/rendering/theme-device-spare.js` now returns the cleanup chain to the caller, releases on a synchronous exception and shares one teardown across repeated requests. All three new failure tests initially failed. 96 related tests passed. Four Node fault probes now record one destruction each and zero detached rejections. Full suite 34,338 passes / one skip, 75 s build and all applicable gates passed. No change to device selection or feature list.
- R188-02 production | Four isolated targets, each twice on both backends, High, 448×280 and a 30 FPS cap. Nimbus Veil, the [theme with twin gold towers](../src/themes/theme-registry.js#L318), Parhelion and Black Hole. Suspend, resume, switch via the anchor, return, hard drop and switch away. All 24 outgoing renderers completed disposal once and detached. All 12 WebGPU devices reported deliberate destruction, including seven spares. Zero mode changes and no application or validation errors. The driver emitted performance notices on three WebGL runs. A pilot sampled during the intentional 2,500 ms fade and used `info.frame`, which also ticks when parked. The check now awaits retirement and uses `info.render.calls`. All 17 early High entries also showed increasing draw counts in their recordings.
- R188-03 | initialization | `BaseTheme.cancelAnimationFrames` and `disposeRenderer` | Calling the installed loop setter with null on a cold renderer starts its backend. After a rejected init, it repeats that rejection outside the caller's catch. Reproduced on all four cold and failed routes with the installed WebGPURenderer, forced WebGL and a rejecting backend. Tier A, low risk. Use the public initialized flag, keep the existing legacy path and handle async stop errors.
- Static check | 2,870 tracked source and script files considered. 1,216 reference Three.js in imports. Directly checked 33,857 named, namespace member and destructuring occurrences across 23 resolved module paths using the TypeScript parser and installed exports. No unresolved names in that scope. This does not resolve indirect property access through parameters, generated strings or runtime GPU capabilities.
- 01:50 CET · R188-03 | initialization | `a25924f6` | `src/themes/base-theme.js` checks the public initialized flag before clearing a user loop and observes asynchronous stop failures. All three added tests failed first, then 143 focused tests passed. Four Node probes with the installed renderer and four production browser probes with an injected backend failure each dropped from four detached rejections to zero. The two cold paths went from one backend init each to zero. The two explicit failures still reached the caller. The game accepted controls on both software backends. 34,341 tests passed and one existing test skipped across 1,768 files. Type, lint, playback, architecture, lifecycle and artifact checks passed. Build 78 s, unchanged 1,588,047-byte renderer.
- R188-04 | High browser checks | Initial 12 on this build ran alongside the unit suite. Verdant Hills hit 165 s after the hard drop, then passed alone in 74.7 s. Sunbraid crashed during loading, then reported WebGPU and WebGL device loss on its own. The host counted two additional memory kills in each batch. Do not attribute this to r188 before an isolated r187 control. No game settings, assets or device flags changed.
- 02:31 CET · R188-05 | device warm-up | `085619c0` | `webgpu-device-warm.js`, `theme-device-spare.js` and `webgpu-device-features.js`. An unavailable adapter was cached indefinitely. An immediately lost device was stored on either warm path. The shared warm-up asked for every advertised feature instead of the r188 selection. Tier A, low risk. In four failing tests and a separate Node probe, missing or already lost devices now return null, the next caller retries, a healthy device is still shared, and both paths use the same list. 194 targeted tests and all 34,346 suite tests passed with one existing skip, build 75 s, three post-build gates passed. Static checks green at 31 baseline lint errors and 2,771 warnings, with the new shared module under type checking. The browser test induced one unavailable adapter, checked concurrent callers, release and replacement on deliberate device destruction, then observed identical feature lists for all four successful requests including a native r188 control.
- R188-04 checkpoint | Isolated High WebGPU entries on `a25924f6` passed for 62 of 63 including the Verdant Hills repeat. 14 fallback entries passed with zero application errors. Eight produced graphics driver performance notices. The build remains in the temporary `active` snapshot. For the r187 control the shallow checkout could not archive all trees, so 3,441 files in the selected build inputs were checked individually against the Git tree. Both releases reached the same 14,750 MiB container guard with Sunbraid High in SwiftShader, on WebGPU and WebGL2. An initial guard missed a separate Chromium process group, so three immediate follow-ups had no usable sample. After isolating browser teardown all four bounded comparisons completed without more host kills. The budget covers the whole container, including the shared filesystem, and is not game memory.
- R188-06 | Infinity | `AscentSkyStage._init` | Each sky registers a permanent closure on the shared device's loss promise. A Chromium run with a real r188 renderer on SwiftShader still retained 12/12 disposed stage objects after three forced collections. Destroying the device released all 12. Worlds and canvas elements already reached zero. Tier A, low risk. Share a reaction per device, detach retired stages, retain active CSS fallback and verify the rendering and weak references on both backends. Hardware memory remains unmeasured.
- 02:48 CET · R188-06 | Infinity | `50333e48` | `src/ui/infinity/ascent/ascent-sky-stage.js` now uses one detachable group per device. Under Chromium and SwiftShader, 12 disposed sky controllers retained after three collections fell to zero. Both backends released all 12 stages, worlds and canvases. Active device loss still switched to the CSS veil and the WebGPU first frames were byte-identical. Tests cover two live owners, 50 retirements, an already lost device and an old canvas. 103 targeted passes and 34,349 full passes, one existing skip. Type, lint, playback, architecture, lifecycle and artifact checks passed, build 73 s.
- R188-04 follow-up | Sunbraid High started, drew and took movement and hard-drop input on real WebGL2 via Mesa llvmpipe for r187 and r188. Inspected both screenshots. Keep WebGPU hardware validation open.
- R188-07 | post-processing cleanup | `src/themes/shared/bloom-dispose.js#disposeBloomNodeDeep` | All 12 Breathwork worlds plus a return visit drew on both backends including portrait, stop and restart. Zero application errors, two WebGL performance notices. Eight separate visits retained the last disposed stage, renderer, canvas and scene on each backend. A Chromium heap snapshot points to the shared bloom quad → material.contextNode → renderPipeline → renderer. An isolated r188 setup confirmed all seven disposed materials still held that pipeline. Tier A, low risk. Clear only the retired material’s context along with its other nodes. Verify real disposal events, weak references, live rendering and switches.
- 03:06 CET · R188-07 | shared bloom | `8f16aac0` | `src/themes/shared/bloom-dispose.js` clears the last material reference to its pipeline after upstream disposal. All 70 source files importing the addon already use the helper. The new real BloomNode check first failed on the retained context. All seven materials now release their context and each emits exactly one dispose event. Three forced collections after eight visits on each backend left zero stages, renderers, canvases, scenes, backends and devices reachable from the test's weak references. A second full run of the 12 worlds and the return on each backend also dropped all four tracked objects, with no application errors and two GL driver notices. Inspected sample images from four worlds on each run. They are animated and randomized. 300 targeted passes and 34,350 full passes, one existing skip, build 68 s, validation gates passed. No change to a live pass.
- R188-08 | Odyssey charm icons | `src/ui/odyssey/odyssey-charm-icon-stage.js#_init` | Normal shutdown releases the renderer's device references. An exit during startup skipped that step. Twelve exits while initializing on the same real WebGPU device retained 12/12 canvases and backends until device destruction. A first diagnostic wrapped dispose and also held the stages. Repeated without the wrapper, 12 canvases and backends remained, zero stages. WebGL2 control retained zero in eight visits. The normal animated and reduced-motion paths drew all four icons at 1× and 2× and released all canvases on both backends. Tier A, low risk. Reuse the normal release routine on late arrival and make it safe on synchronous retirement errors.
- 03:24 CET · R188-08 | Odyssey charm icons | `e16e39c2` | `OdysseyCharmIconStage._init` now sends a late renderer through the usual awaited retirement, including on failure. All three red cases now pass, 166 targeted tests passed. Twelve real cancelled starts on the shared device retained zero of 12 canvases or renderer backends. Three's device-loss promise still holds 12 cleared renderer objects until loss. The queue worked afterward. The eight WebGL2 controls still retained zero. Three normal startup, state, motion, release and teardown cycles per backend worked. All four before/after screenshots at 1× and 2× were byte-identical. 34,352 full passes, one existing skip, build 77 s and checks green.
- R188-09 | live background recovery | `BaseTheme` and Nimbus Veil, Neon Dusk and Synthwave Sunset | Six production failures across both backends. No fresh renderer after 94 s following loss. The active renderer remained lost. Nimbus Veil also failed on both r187 controls. All three have the same explicit backend ladder but do not monitor for loss. Tier B, medium risk. Opt in to the existing coordinator and the WebGL restart with the current run. Verify parked, retired, replaced and active surfaces on both paths. No shader or effect changes. The Chrome DevTools MCP was unavailable. Direct Chrome DevTools Protocol captures after the playground ready flag were clean for all six at t=8, seed 11953, High, 640×360. The normal image still needs a physical GPU comparison.
- Controls | `WEBGL_lose_context` and its real restore event, or deliberate WebGPU destruction with the reason mapped to unknown in the test browser. The theme with twin gold towers, Parhelion and Black Hole all recovered on both paths, detached the old canvas, kept the same game state and took both directions and a hard drop. Three reports the requested loss as an error. On Black Hole the pending timestamp read also logged the upstream mapAsync cancellation on destruction. No claim that this forced cancellation is silent.
- 03:44 CET · R188-09 | `7b202c80` | `BaseTheme.watchNodeRendererLoss` joins the existing loss coordinator, remembers the run for a context restart, defers parked recovery to the manager and moves the affected instance to WebGL2 if its device is gone. Nimbus Veil, Neon Dusk and Synthwave Sunset opt in when they accept a renderer and unsubscribe before shutdown. Tier B, independently reversible with `git revert 7b202c80`. No shader or effect changes. The twelve new tests failed before and passed after, including cancellation before restore, active and parked loss and a deliberate shutdown. The related set passed 377/377. 34,364 full passes and one skip across 1,769 files. Build 70 s, static and output gates passed.
- R188-09 browser proof | Six of six production cases failed to replace a lost renderer within 94 seconds before this fix. Afterward all six drew new frames, detached the old canvas, preserved the same state object, level, score and High setting, advanced each theme clock and accepted left, right and hard drop. 448×280, 30 cap. Each reported exactly the injected Three.js loss error and no additional error. The initial six isolated playground images showed the expected scenes. Repeated with `?hud=0`, each of the six fixed-frame screenshots matched its before image byte for byte. Inspected the six recovered game images too. Room remains for platform-specific adapter behavior. On hardware use the WebGL extension steps in the handoff, never force a driver reset.
- 04:00 CET · R188-10 in progress | `src/ui/boot-warp-transition.js` and `tests/unit/boot-warp-handoff.test.js` are the only staged code files. Five startup regressions reproduced then passed. 340 focused tests, types, CI lint, architecture, lifecycle and deterministic playback passed. The First Light test now drops all five retired canvases and backends while the intro still renders. The production build and full suite are running. Recover by checking the staged diff and rerunning the outstanding production and full verification from [the migration record](THREE_UPGRADE_R187_TO_R188.md).
- Registry | 43 of 63 WebGL2 High entries passed in SwiftShader, including Summer on a second run. One more passed with Mesa. 62 of 63 WebGPU High entries passed on SwiftShader. Sunbraid High WebGPU remains a hardware check. Continuing remaining fallbacks, then other quality tiers and modes.
- 04:14 CET · R188-10 | startup | `a2bc9550` | `BootWarpTransition.dispose` in `src/ui/boot-warp-transition.js` releases the renderer's references after disposal drains. Cancelled or failed initialization shares the same teardown. Tier A, low risk. Five new tests failed first, including double disposal on late success and failure. 340 focused tests passed. In a Chromium First Light session, one 1,100 ms warp played to completion and four more primed on its device. Before the intro closed, five unused backends and canvases retained after collection fell to zero. Five cleared renderer objects remained in Three's loss handlers. A single such object remained after exit. The shared queue kept working. On both paths parking held the renderer at 70 calls and returning in portrait reached 127. Screenshots of the moving intro and menu inspected, not frame-locked. No errors or warnings. 34,369 full passes, one skip, build 71 s and gates passed.
- R188-04 checkpoint | Summer reached the hard drop, with a timed-out speculative Tornado module load under concurrent suite load. The isolated repeat on the same build passed including preload. The earlier guard capped the whole browser session at 230 s. No application timeout or quality changes.
- R188-11 | classic WebGL portal | `src/rendering/transitions/WarpTransitionRenderer.js` | Calling playProfile during play left two callbacks and an unresolved first promise even after stop and disposal. A retained instance still held its scene and geometry. Confirmed in a standalone r188 WebGLRenderer. This legacy portal is opt-in. OdysseyMode._resolveWarpPreinitMode defaults off and the current chapter route does not use this animation. Tier A, low player impact. Retire a superseded run and detach a disposed scene, preserving the existing completion contract. Keep that setting off.
- 04:32 CET · R188-11 | classic WebGL portal | `3e30218c` | `WarpTransitionRenderer` finishes the previous call on replacement. It cancels even frame 0, ignores a late compile during play or after replacement, and drops the disposed meshes. All five regressions failed first and then passed, with 96 targeted passes. A second real WebGL run on r188 recorded one pending frame during overlap and zero on stop, both callers complete, and zero of four tracked objects left reachable with the portal owner still live. The first run had two, then one, one caller still waiting and two retained objects. The driver reports KHR_parallel_shader_compile is unavailable in both runs. No change to default-off preinit or to the current Odyssey route. 34,374 full passes, one skip, build 64 s, all static and artifact checks passed.
- R188-04 High sweep complete | `a25924f6` production snapshot. 62/63 software WebGPU and 63/63 software WebGL2. For each success a new profile loaded one renderer chunk, the selected theme drew frames, and movement left and right plus one observed hard drop worked. All runs used 512×320, requested High, 30 cap. Of the successes, 49 GL starts had a total of 97 graphics driver performance notices. Zero other warnings or errors on the counted successes. GL includes Mesa llvmpipe for Sunbraid and isolated repeats for Summer and Grainfields. Grainfields reached the hard drop before a 257 s harness cutoff in the first test. WebGPU includes the Verdant Hills repeat. Keep Sunbraid High WebGPU open. No Mesa Vulkan ICD installed. All of these are software checks, not FPS benchmarks.
- 04:49 CET · R188-12 | modes | `3e30218c` | Tier A verification. Production build with the twin gold towers, High, 740×462, 30 cap, software WebGPU and WebGL2, one disposable page per mode and backend. 10/10 cases made further draw calls, each with a single renderer chunk request, no missing assets or application errors. Infinity movement and drop, Stillfall's First fall miss, Enter to retry, rotate the I and align x=4, Space to solve and Enter to Second wave, two local human seats, two humans and two bots, and Serenity → Heart Glow breathing → Serenity. Left, right and drop for the first seat, A and Shift for the second. Both bots placed pieces. Inspected solve, four-seat and breathing screens. Ten driver performance notices, six fixed-clock rebases under the four-seat software load and two expected deferred cloud uploads on puzzle completion. Early tests had treated the default bot as a human and expected a second spawn after exhausting a puzzle's one-piece supply.
- R188-04 follow-up | Limiting Chromium to two cores still hit the 14,400 MiB whole-container guard on Sunbraid High WebGPU. Keep the hardware check. Do not retry under the same conditions.
- R188-13 | desktop verification | `scripts/validate-all-themes.mjs`, `scripts/capture-theme-screenshots.mjs` | Tier A, low risk. No option to require the active backend or revision. The original worker also stopped to check cleanup only 250 ms into a 2.5 s crossfade. 14 false failures from 107 lifecycle checks on the theme with twin gold towers, reproduced on both releases using the worker page functions on software WebGPU. Now wait for cleanup with a bound before revisiting. An opt-in backend check uses the real backend flags and cumulative render calls. Both canvases carry the identical webgpu suffix.
- R188-13 in progress | Three CLI checks failed before implementation, then 126 focused tests passed. Strict checks rejected both visits to old r187 on both backends and every opposite-backend control. The worker's original 107 checks passed on r187 and r188 on both backends after waiting for retirement. A deliberately retained canvas and withheld cleanup flag still failed both checks. One r188 WebGPU return produced a heartbeat without a draw in the observation period. The new check rejected it. Three further fresh profiles passed all six visits. No increase to the render observation budget. The browser tests ran the serialized page functions in Chromium. Electron itself remains unavailable. Working files are the two capture scripts, the backend helper and two capture unit tests. Verify the suite, build and gates before committing.
- 05:02 CET · R188-13 | `b1e282c1` | `npm run capture:themes -- --all --backend webgpu --out ../r188-gpu` and the same command with `--backend webgl2 --out ../r188-gl` for the desktop. Each list operation returned 63 entries. 126 focused tests passed. 34,382 full passes and one skip over 1,771 files, 68 s production build, unchanged renderer size, deterministic playback, lifecycle, build artifacts and CI checks passed. Lint at 31 baseline errors and 2,770 warnings. Zero issues from targeted lint. The paired browser case used 560×350 with 30 cap and High, Forest as the switching anchor, real hub selection and the worker's own lifecycle logic. Observed frame count and time in each probe are now part of the evidence.
- R188-14 | unavailable WebGPU | `3e30218c` game code. All eight production entries used the Three r188 node renderer with a WebGL2 backend. High, 448×280, 30 cap. Four with navigator.gpu hidden, four with requestAdapter returning null. The theme with twin gold towers, Nimbus Veil, Neon Dusk and Synthwave Sunset. No forceWebGL query. All four input checkpoints in every case kept the expected revision. No missing assets or errors. There were 13 driver notices and 7 Three.js fallback notices. These tests simulated unavailable APIs. Hardware recovery is still open.
- 06:02 CET · R188-15 | registry | `b1e282c1` | 62/62 selected WebGPU Extreme at 512×320 passed. Sunbraid Extreme held out after the High memory guard. 63/63 WebGL2 Minimal at 320×480 passed, including Mesa for Sunbraid. One more WebGPU production run of Sunbraid Minimal at 320×480 passed. All 504 observations after readiness, left, right and drop recorded Three.js r188, the requested backend, settings tier and 30 cap. No asset, application or shader errors. 92 driver notices in 50 portrait GL runs. Murmuration's local quality field uses a different name. The initial Extreme probe recorded only its requested tier. Reviewed images including Spring, Wolfhour, Koi Pond, Summer, Verdant Hills, Grainfields, Black Hole, Aether Tides, Murmuration, Shifting Sands, Moonlit Greenhouse and all three recovery targets. Sunbraid's Minimal screenshots show the towers, wet road and suns in both. All 63 have now drawn in a real game on both software backends at one or more tiers. No performance inference.
- R188-16 | shader tests | `tests/unit/helpers/tsl-node-build.js` and offline fixtures | Tier A, mechanical test migration. A diagnostic pass recorded 16,345 successful builder outputs from 130 test files, including a disposable expansion of the existing Sunbraid cases to all six tiers. 2,218 passed, one existing skip. After hashing exact module text for deduplication, Chromium rejected 401 of 3,033 WGSL modules and eight of 1,627 GLSL pairs. 385 wrong arctangent overloads, 11 invalid test group names, five test cubes declared 2D, three WGSL bodies emitted in GL from a shared backend cache, five depth sampler mismatches. Reproduced each category in the device-free setup. The live game uses the renderer's real coordinate system, backend caches and texture types. No game rendering changes.
- R188-16 in progress | Three new regressions first failed, then passed. The first corrected build exposed a Kaleidosonic test interpreter that only understood the old arctangent spelling. It now evaluates both WGSL operations. Treating Halcyon Apex's shadows as PCF alone left five GLSL failures. Using the WebGL comparison sampler and testing both WebGPU cases made all 93 WGSL modules and 46 linked GL programs from the theme with twin gold towers and Halcyon Apex pass. The expanded run is underway. Working set is 67 test files including the helper, 63 direct constructor call-site files and the new tests. The three source-adjacent changes are *.test.js only. No theme, chapter or shader edits. Two existing camelcase errors in spring-air.test.js verified against HEAD.
- 06:18 CET · R188-16 | `900f8e91` | `createTestBuilder` sets the coordinate system and separates backend cache keys across WGSL and GLSL. The 63 call-site files were mechanical, substituting 65 direct constructor calls and adding the helper to imports. The shared build helper also uses it. No change to a shipped module. This preserves reuse between builds of the same backend. The Kaleidosonic test interpreter evaluates native atan2 separately. The gold tower tests check real cube sampler declarations. The range fixture uses legal group identifiers. Halcyon Apex retains coverage of both WebGPU shadow comparison paths and uses the real WebGL2 capability.
- R188-16 verification | Matched original files, 3,038 distinct WGSL modules and 1,627 GLSL pairs, zero rejected. The extra five WGSL modules come from more coverage including Halcyon Apex's two WebGPU paths. Expanded, 148 files including one temporary extra tier fixture. 2,463 successful tests plus one skip. 17,182 builder results. Chromium accepted all 3,276 unique WGSL shader modules via createShaderModule and getCompilationInfo, compiled and linked all 1,719 GLSL vertex/fragment pairs via WebGL2 and rejected both deliberate invalid controls. No compilation messages on the positive cases. Sunbraid included 245 distinct WGSL modules and 27 GLSL pairs across all six tiers. This covers generated test programs and front-end validation, not live render pipelines for every combination. The capture scripts in the evidence archive keep hashes and test names. No expected output was regenerated.
- R188-16 integration | 145 focused passes after the interpreter fix, then 38/38 paired shadow and cube checks with the final capabilities. Full suite 34,385 passes, one existing skip over 1,772 files. Static and release checks, playback and production artifact checks passed. Lint matched 31 existing errors and 2,770 warnings. The first production build was killed by the container during concurrent testing (exit 137). Retried alone once the tests finished. Production build 48 s, renderer 1,588,047 bytes. Keep final full suite and build serial. Only the private copy of the output was deduplicated against 64 byte-identical public assets after post-build verification.
- 06:38 CET · R188-17 | stability on `900f8e91` | High, 30 cap. Five visits including the first to each of Nimbus Veil, Neon Dusk and Synthwave Sunset on WebGPU and WebGL2 in six fresh profiles. All 30 parks returned to play. All 54 outgoing renderers disconnected and disposed exactly once. All 27 WebGPU devices reported deliberate destruction, including 19 injected devices. The game state survived every switch. With DPR 2, resized from 448×280 to 286×446 to 482×302, every profile then survived three deliberate losses, held the same game state and took further controls. Three synthetic WebGPU losses and 15 real WebGL2 extension losses across six runs resulted in 18 recoveries, with exactly the 18 expected loss errors. An earlier diagnostic used the wrong screenshot counter name. Inspected recovered frames. Sunbraid High WebGPU reached the memory guard again in a separate portrait run. Keep that case on physical hardware.
- R188-17 | The new final fixed-frame captures again matched all five r187 images of the twin gold towers exactly. All six isolated Odyssey compilation binding checks and both readbacks passed. Both concurrent requests for a compute pipeline shared a single creation, 4,096/4,096 results correct. Real timer samples present. The final tracked-source check verified 33,858 references in 1,217 files importing 23 Three.js modules, zero missing exports or dynamic namespace property names. Both guidance copies matched. The reference audit passed 416 names and 962 paths.
- R188-18 | Wolfhour scene precompile | `src/themes/wolfhour/wolfhour-theme.js#runReactivePrewarm` | High WebGPU, 560×350, strict hub activation and return through Forest. Six of eight selected themes passed, Golden Forest showed no draw in the first observation and Wolfhour logged 19 distinct depthStencil errors despite two draws. Two r187 repeats issued 24 invalid requests each, two r188 repeats 23 each. A trace placed all 23 after the first device's destruction. The detached compileAsync sweep runs beyond teardown. Disabling prewarm for diagnosis stopped the errors, disabling post effects did not. The 3 s race gives no cancellation. Tier B, medium risk. Remove the bare sweep if the owned warm render and normal activation still work, compare sync and async calls, real switches and screenshots. Before images at t=8 with seed 11953 and both consoles clean in the isolated playground.
- 06:58 CET · R188-18 in progress | First candidate removed the entire detached scene sweep. High fell from 76 to 52 requests (two synchronous in either case) and Minimal stayed at 24. Three real visits worked on both backends. Both isolated pictures matched exactly. No invalid requests remained but three of five strict WebGPU return visits missed the draw observation. The second candidate also prepares the configured scene pass on hidden WebGPU loads and joins it to the existing compute work. The old 3 s race only stopped waiting. Two initial red regressions and two more red hidden-pass tests now pass. 372 focused passes total. No new lint issues.
- R188-18 diagnostics | Golden Forest repeated separately on the first candidate. One WebGPU initialization timeout after 5,500 ms used the configured WebGL2 fallback. Two other trials passed on WebGPU. Keep both that fallback and the earlier missed draw in the report. No timeout or driver setting changed.
- Recovery | The environment went offline at about 06:50 and came back at 06:54. The branch, work in progress, durable baseline logs, shader summaries, registry measurements and initial screenshots survived. The temporary builds and detailed browser and compiler traces in shared memory did not. The 46 s pre-interruption build and its first clean Wolfhour case are documented in the saved logs. Rebuilt in 42 s, post-build checks passed. Five new strict Wolfhour runs had zero errors. Three passed both visits. Two return observations each spanned a single animation frame and missed the strict draw requirement. A matched pre-fix control is running. No change to the deadline or observation criteria. Working files pending commit are Wolfhour's startup logic and its new lifetime tests.
- 07:14 CET · R188-18 | Wolfhour | `9fb6efcd` | Tier B, medium risk. Unowned bare scene precompilation was racing disposal. Normal startup uses the existing parked-effect warm and normal renderer. Hidden WebGPU warm-up now uses the configured pass's own compileAsync concurrently with compute preparation. Scene creation waits for both. Rejection leaves normal drawing available. Retain the manager's enclosing lifecycle limit. This does not add a cancellation API to Three. No shader changes. Reversible alone with `git revert 9fb6efcd`.
- Matched after recovery | Rebuilt both versions in isolation. Five fresh profiles per version, same launch and renderer probes, 560×350 High, 30 cap, seed 11953, Wolfhour through Forest and back. Pre-fix `900f8e91` sent 85 invalid requests after device destruction (23/8/23/23/8), all five runs affected. `9fb6efcd` sent zero, zero errors or warnings. Median GPU render-pipeline requests across the complete sequence fell 322 → 255 (67 fewer, 20.8%). This is a work count, not a timing gain. Both versions passed the original lifecycle checks in all five runs and both had 8/10 strict draws. Two returns each had no draw within the observation. The updated misses got one animation frame spanning 1,441 and 1,263 ms. The two control misses got one and two. No changes to the check. True frame pacing remains unknown. Handheld and physical GPU testing still required.
- The first attempt at the control build used the candidate root. A path assertion stopped the run. The separate control was rebuilt from the `900f8e91` game source, with its own Vite root. Each isolated Wolfhour image at t=8 matched its pre-fix peer byte for byte with no console messages. Reviewed the live image from the last missed observation and both fixed-time scenes. Seven new unit tests, 372 related passes, 34,392 full passes across 1,773 files, one existing skip. Type checking, architecture, lifecycle, boundaries, CI lint, replay digests and production artifacts passed. Two pre-existing max-line warnings in this source. Starting the final independent run without changing the observation thresholds.
- 07:30 CET · R188-19 | `9fb6efcd` | Rebuilt all shader evidence lost in the restart. A separate copy of the `b1e282c1` fixtures passed 2,218 unit tests with one skip but produced the same 401 rejected WGSL modules and eight invalid GLSL pairs. All counts in the original matched and expanded JSON were reproduced exactly. The final 148-file run passed 2,463 tests with one skip, generating 17,182 builder results. The 3,276 unique WGSL modules passed on SwiftShader with the supported r188 feature list and with only core-features-and-limits. The same 1,719 GLSL pairs compiled and linked on SwiftShader and ANGLE over Mesa llvmpipe LLVM 19.1.7. Hash sets matched across the driver variants. Four invalid shader controls were rejected, no warnings or compilation messages in the positive set.
- Final check | 34,392 passes, zero failures, one existing Crystal Cave skip over 1,773 files again. The three heavy files passed 77 tests in 85.68 s. The remaining 1,770 files passed 34,315 in 808.24 s with one skip while the shader checks also ran. The same suite split passed before commit. Type checking, CI lint (31 existing errors, 2,770 warnings), TS ratchet, architecture, boundaries, theme lifecycle, static release gates and seed 8088 replay checks passed. Performance self-tests passed. Still no committed steady-state baseline. The guide audit resolved 416 API names and 962 paths. Both skill copies matched. Both desktop backend lists matched the 63-theme registry.
- Production | Node 24.22.3, npm 11.19.1, Chromium 156.0.8078.79 on Linux, four CPU cores of quota. Fresh build 47 s, 2,495 modules, entry 12 KiB, main 1,250 KiB, one renderer chunk at 1,588,047 bytes (438.25 kB gzip). 11 mixed import warnings and the oversized-chunk warning remain. IP, boot closure and Pages artifact passed. The build contained the workflow's playtest copy. npm ls, installed lock, root lock, both modules and package agree on 188. Outside Three.js the original dependency records are unchanged. Electron executable absent. The two Tier B reverse patches apply cleanly in a read-only check.
- 07:52 CET · R188-20 | final production timing | `src/themes/wolfhour/wolfhour-theme.js#startAnimation`, `resolveBaselineGpuTimestamps` | Tier A investigation, low player impact, leave cadence unchanged in final verification. High, 30 cap, 448×280, Wolfhour seed 11953. Black Hole returned six fresh WebGPU times in each of two runs. The inactive and WebGL2 controls returned none. The first test script expected null, but the game correctly uses −Infinity with valid=false. Repeated with explicit sentinel assertions. Wolfhour returned two fresh WebGL2 samples. On software WebGPU it did not reach two samples. Across 360 callbacks it skipped 215 and advanced the baseline counter from 2 to 5. At 320×180 the counter stayed at 2. An isolated diagnostic moved only the test instance’s counter to just before a request and got one result. These are sample counts, not frame-rate evidence.
- R188-20 cause | A declined animation frame clears the previous wall-clock timestamp. The next accepted draw cannot contribute to the 60-sample interval. The external `node "$N/clock-path.mjs"` probe runs the actual methods from `7662f6f3` and `9fb6efcd` with a simulated timer. For both, 360 consecutive draws produced 359 qualifying intervals and five requests. Alternating accepted and rejected frames produced 180 draws and zero requests. Every third frame produced 120 and zero. The gap predates r188 and concerns the opt-in benchmark. Proposal for a separate change with regression tests and hardware checks in the handoff. No change to render eligibility.
- R188-21 | production and visual verification | Tier A, tests only. All five fixed images of the twin gold towers matched again. Odyssey preserved all three isolated compilations on both paths. The compute probe compiled one pipeline and matched all 4,096 results. Wolfhour High and Minimal WebGPU entries and the strict WebGL2 switch passed. Three visits through Nimbus Veil on both backends passed including pause, resume and further play. Repeating the six loss sequences at DPR 2 produced three synthetic WebGPU losses and 15 WebGL2 extension losses. All 18 resumed with the same game state, a detached old canvas and an additional lock. All six isolated recovery pictures at the same time and seed matched the pre-fix version again after the environment restart. No console warnings or errors in those 12 playground captures. The chrome-devtools MCP was unavailable. The browser probes used Chromium DevTools Protocol directly.
- R188-21 exception | Sunbraid High WebGPU had more available memory after restart. An isolated 512×320 production retry made 31 calls, missed the 85 s readiness bound and reached the 13,200 MiB guard at 13,210 MiB of whole-container memory. No operating-system kill. WebGPU Minimal 320×480 and Mesa WebGL2 High 512×320 both passed on the same release with zero errors and warnings. Inspected both images. Avoid further heavy retries on this software adapter.
- R188-22 | final lifetime checks | Tier A verification. Device feature and retry probe passed including a null first request, eviction, replacement and spare retirement. Twelve skies, twelve Deep Relaxation visits and twelve cancelled charm icon starts per backend released their tracked stages and canvases. No retained icon backends. The twelve cleared WebGPU renderer shells disappeared on device destruction. The live sky still switched to the CSS veil. Twelve intro transition passes on WebGPU retained no canvases or backends and the owner drew again. WebGL2 intro returned too. The opt-in classic portal settled both calls with no pending frame. A stale external icon diagnostic invoked the r188 domElement getter after _canvasTarget was cleared. The corrected probe checks the released fields directly. It and the uninstrumented weak-reference probe both passed, with three more active icon cycles per backend.
- R188-22 portability | Ran the packaged scanner, timer-cadence reproduction, cancelled icon and strict Golden Forest probes in a separate scratch directory. Same source scan and clock results. Golden Forest → Forest → Golden Forest passed 107 lifecycle checks per backend, both draw observations, opposite-backend and old-revision controls. One WebGL2 driver notice. This clean repeat leaves the earlier sporadic initialization timeout on record.
- 07:57 CET · R188-23 | `9fb6efcd` | Tier A, production rerun. Used a separate copy of the packaged harness against the final 1,588,047-byte renderer with the theme with twin gold towers, High, 740×462 and a 30 FPS cap. All ten mode entries passed again. Stillfall miss, retry, solve and next puzzle, local versus with two humans and with two humans plus two bots, Serenity to Heart Glow and back, and Infinity controls. Each ran once on WebGPU and once on WebGL2. Zero missing assets or application errors and one renderer request per case. 10 driver notices, 8 fixed-clock notices under local software load, 2 deferred test uploads on puzzle completion. The last WebGL2 local entry was run separately with the same settings after the first batch hit its launch cutoff. Inspected imagery including Stillfall, local play, Golden Forest and the four Odyssey icons.
- Final state | Checked the package record and lockfile against `7662f6f3` again, with no dependency changes outside Three. Both module revisions are 188. The registry name sets match on WebGL2 and WebGPU across the tested tiers. The Tier B reverse patches apply separately. No retained WIP, reversions or changes to visual quality, rules, Steam or network behavior. The final docs commit follows `38503563`. Find its hash with `git log -1 --oneline`. This remains a local branch. Outstanding release evidence, remaining risks and reproductions are in [the handoff](OVERNIGHT_HANDOFF_REPORT.md) and [the upgrade record](THREE_UPGRADE_R187_TO_R188.md).

## 31 December 2026 · Host upload pressure in eight-player rooms

- Session start 2026-12-31T22:10:02+01:00, Europe/Stockholm. Targeted multiplayer follow-up to N38. No overnight window. Clean local branch `codex/serenity-smoothness-2026-12-30` from `8d4f08ef04e9709ff3e765d18d2d9261408bb7cd`. Previous code `b4321462`.
- 23:10 CET · Verification complete. Last verified code db41433b. Both offline suites, paired network panels, mixed builds, partitions, migration, production and post-build checks passed. CI lint is at the existing baseline and the GPU budget has no baseline. The reporting commit follows the code checkpoint in Git history. No remote action. Next validate eight-seat Steam play, especially the end of round one on constrained V1 and the increase from one to three intermediate updates.

### N38 · P1 · Board traffic ahead of repairs

**Reproduction.** Verified SHA-256, Git bundle and recalculated the December 31 Ready archive. For the 115 previous active input waits over one second, reliable boards accounted for 44.27% and fast boards 34.00% of the aggregate host upload queue ahead of first repairs. This counts the unsent part of each packet, including the oldest partially uploaded one. Concurrent repairs can see the same backlog. It measures exposure to waiting. It does not imply that 78% of all packets could be removed.

**Environment.** Linux x64, Node 24.22.3, existing dependencies, offline simulator with separate host and guest instances. Timed FFA, level 5, seed 11953 and 7919 more each rematch, two-minute games, 16 ms ticks. Upload limited to 768000 bits/s per sender unless stated. 80–240 ms delays, 8% packet loss, 5% chance of three-packet bursts, 2% duplication and 15% reordering. No real Steam network or rendering. Discarded a fixture setup run missing a link to the theme registry. All eight starting pilot records then reproduced the earlier archive exactly. Pilot links 1187433563, 1315681894, 7434684 and 576490285, both protocols.

### Measurement and decision criteria

The new test observer saves per-recipient accepted board times and the host's queue at submission. It changes no clocks or game random draws. For consecutive accepted boards in the same round, integrate the previous board's age at receipt plus elapsed time until replacement. Gaps without a first or final bounding receipt are excluded. This avoids making a slower sender look artificially good by sampling only at arrivals. It measures the age of the applied authoritative state, not the age of locally predicted pieces or displayed pixels. At 768 kbps the test FIFO drains 96 bytes/ms. For each packet costing c ms with w ms already queued, add c × (w + c/2) to the backlog integral. Divide by the interval from first send through final drain. Reconstruct the finish time independently and assert agreement with every recorded queue sample to within 0.001 ms. Also check time above 250 and 500 ms, late inputs, recovery count, active wait excluding physics, receipt gaps, errors, shutdown and winner agreement. Reordering packets can shift later simulated loss draws. Compare across independent links, both protocols and rematches. Do not treat changes below 10% or within observed variance as speedups.

**Diagnosis.** `src/core/multiplayer/ffa/snapshot-pressure.js` paces the whole room using fresh reports from a majority of guests. A representative V1 run on link 1187433563 went from one intermediate board in 41 consecutive keyframe intervals (peak end queue 31 ms) to three for the next 11 intervals (734 ms). In another stretch the queue reached 793 ms. The full room sends each board to seven guests. The smaller V2 packets more often filled the link after the jump from three updates back to full cadence. Healthy links, small rooms, reliable keyframes, host commands, score, replay and the negotiated wire contract must be protected.

### Disposable experiments

- The eight baseline profiles included 24 games, 13 active pauses over one second, 80320 ms of total waiting, 805 late inputs, 102.77 ms average host backlog and 1.87% of observed time with boards over a second old.
- Fixed thirds during moderate pressure reduced the long pauses to five. But the maximum queue rose from 1260 to 2390 ms and stale time over one second rose to 4.04%. A room could now escape pacing entirely before immediately saturating the link again. Rejected.
- Adding a five-second two-update step when leaving strong pacing improved overall queue time but V1 cumulative recovery rose 37696 → 55568 ms on the four starting links. Moving the two sends earlier in that interval also failed to protect V1.
- Reserving more capacity for up to one second on every PREPARE during existing pressure brought long pauses to eight, but increased late inputs to 970, cumulative waiting to 86896 ms and the number of holds to 170. Rejected.
- A second independent set of eight profiles tested stepwise pacing at two and five intermediate updates. Total waiting was 78624 ms versus 71760 before, and late inputs 947 versus 842. Dropped the two-update step.
- Instead of reopening in larger jumps after severe pressure, temporarily keep one intermediate update for a second settling period. Across the original four V1 profiles, average backlog went from 127.08 to 108.83 ms and late inputs 429 → 374. The maximum pause improved but cumulative waiting was close (37696 → 38272 ms). On four more V1 profiles the additional settling time brought long waits from six to one, cumulative waiting from 41504 to 33712 ms and late inputs from 460 to 419. Compare across the held-out links before relying on these small samples.

### Candidate and coverage

- The policy applies only to full, actively predicted rooms that have already met the unchanged shared delay thresholds. After a majority reports at least a second of delay, the existing recovery back to one intermediate update now gets a second settling period (20 seconds in total, subject to fresh feedback and re-evaluation). On the final return from moderate pressure, distribute up to five intermediate boards for five seconds before restoring unrestricted cadence. At 30 Hz a fixed 42 ms minimum gap would round up to two ticks and still give only three sends. Six slots beginning with the actual keyframe avoid this rounding. Missed slots do not accumulate. The existing expiry, renewed pressure and session boundaries take precedence. No new timers, protocol flags, changed wire fields, gameplay or rendering settings.
- Host pacing only, in `src/core/multiplayer/ffa/snapshot-pressure.js`. The encoder still enforces forced refreshes, the delta baseline and the reliable roster. No changes to the protocol-1 envelope, protocol-2 opt-in, compatibility version, host-authority model or Steam transport. See ADR-0004, ADR-0013, ADR-0014, ADR-0016 and ADR-0026.
- 22:23 CET. Two new fake-clock tests failed on the starting revision. After pressure it immediately offered seven intermediate boards, or three while recovering from severe delay. The new implementation passed those cases and the existing cadence and representation suite. Added tests for missed slots, fractional boundaries, keyframe replacement, renewed pressure, healthy or smaller rooms, expiry and reset after round, migration, session, mode and roster changes.
- 22:25 CET. The 12-file focused suite passed 403 tests including the 14 new cases, compatibility, the protocol-2 encoding, resync, recovery, attack order, the golden fixtures and the physics callback schedule. Direct ESLint on both edited files passed. The older cadence file has seven existing lint errors. It remains unchanged.
- 22:29–22:33 CET. The deterministic simulation produced byte-identical verification lines against the starting records. Typecheck, architecture, boundaries, release gates, theme lifecycle and CI lint passed. The TypeScript ratchet reports 259 files against 258 tracked, with the extra pragma in the pre-existing input-arrival-window.js. CI lint found 31 errors at its baseline and 2772 warnings, no fatal findings. The performance budget self-test passed, the actual steady-state check skipped for missing baselines.
- The 24-game pilot gave 87.64 ms mean upload backlog, down from 102.77. Time above 250 ms was 327.5 rather than 429.8 seconds and board time older than 500 ms fell from 24.23% to 21.23%. Eight active pauses exceeded a second, down from 13. Late inputs rose from 805 to 863. On the original link the three-game worst V1 pause fell from 1552 to 1200 ms but the number of long waits increased from two to five. Treat as a small exploratory sample. Thirty-six separate links with two protocols are reserved for evaluation.
- 22:37 CET. The three largest renderer test files passed all 77 tests in 137.62 s. Production build in an isolated copy with identical src completed in 105 s. Vite still warns about large chunks. The main entry is 1256.88 kB, Three.js 1677.38 kB and Phaser 1387.05 kB. Startup closure is four chunks and 1250 KB as reported by the boot gate. IP gate and Pages artifact passed with the tracked playtest from Git inserted as CI does. No deployment.
- 22:38 CET. Re-ran the previous 88 profile baselines, including all 264 games. Matched all archived per-profile metrics, including ordered samples and worst delays. Partition recovery passed 20/20, host migration 84/84 per protocol and both refresh probes passed.
- 22:39 CET. For link 7434684 with the Electron transport's send-type selection, six games yielded 41 → 31 holds, 8 → 2 over one second, 27168 → 17008 ms waiting and 203 → 201 late inputs. The V2 maximum backlog grew 915 → 1186 ms. Additional independent profiles below check the effect of this size-dependent delivery path.

### N38 evaluation · Simulated eight-player links

44 links × 2 protocol settings × 3 games, using the same inputs and link seeds before and after. Eight links informed selection, 36 remained separate for evaluation. All 264 games per version had results from all 2112 seats, 176 rematches, zero agreements missing and zero active tracked timers, handlers, seats, queues or pieces on shutdown. No send or decode failures on this panel. Every game finished within the harness allowance.

| Metric across all links | Original | Updated |
|---|---:|---:|
| Time-weighted upload backlog, ms | 101.26 | 87.31 |
| Mean backlog, V1 / V2, ms | 128.20 / 74.28 | 109.89 / 64.71 |
| Seconds above 250 / 500 ms of backlog | 4618.1 / 1502.2 | 3660.8 / 1237.9 |
| Peak queue, ms | 2077.49 | 2077.49 |
| Host bytes including non-board traffic | 2355636639 | 2325768176 |
| Reliable board bytes | 1076140686 | 1075411102 |
| Intermediate board bytes | 920682369 | 891095858 |
| Time-weighted applied board age, ms | 407.3 | 393.6 |
| Time with board age over 500 / 1000 ms | 23.75% / 1.90% | 21.23% / 1.58% |
| Gaps between accepted boards, p50 / p95 / p99 / p99.9, ms | 96 / 352 / 560 / 848 | 96 / 352 / 560 / 848 |
| Gaps over one second / maximum ms | 465 / 1376 | 503 / 1520 |
| Fraction of observed time without a receipt for over one second | 0.02027% | 0.02330% |
| Stale placement rejections / unconfirmed clears | 9339 / 842 | 9381 / 884 |
| Recovery intervals including those masked by physics | 1603 | 1595 |
| Intervals with active wait / total active ms | 1525 / 904896 | 1520 / 882480 |
| Active wait p50 / p95 / p99 / maximum ms across all intervals | 528 / 1072 / 1296 / 1936 | 512 / 1056 / 1344 / 1680 |
| Pauses over one second / games affected | 115 / 80 | 104 / 67 |
| Pauses over one second, V1 / V2 | 77 / 38 | 72 / 32 |
| Long pauses with at least 500 ms already queued | 62 | 47 |
| Total queue ahead of first repairs during long pauses, ms | 52290.68 | 43871.20 |
| Of which reliable / intermediate boards, ms | 23150.36 / 17776.89 | 21523.35 / 12665.34 |

**Primary result.** Mean host backlog fell 13.8%. Time above 250 ms fell 20.7%, and time with authoritative boards more than 500 ms old fell 10.6%. Board traffic in front of repairs during long pauses totaled 40927 → 34189 ms (−16.5%). It still represented 77.93% of the smaller queue. This is a sum across different numbers of long pauses and overlapping queues. The mean queued per such repair fell only 454.7 → 421.8 ms. Do not equate the sum with time saved by players.

**Independent check.** In the 216 games excluded from tuning, mean backlog fell 101.22 → 87.21 ms, and time above 250 ms fell 3766.3 → 2993.3 s. Averaging the two protocol runs for each link, all 36 had lower mean backlog and less time above 250 ms. The median of those link means fell 101.85 → 88.07 ms. Time with stale boards above 500 ms fell 23.68% → 21.22%. The frequency of long pauses was inconclusive (95 → 93 across 65 → 59 games). The worst independent wait increased 1648 → 1680 ms. Active waiting and late inputs each improved on 18 links and worsened on 18.

**Uncertainty.** Resample the 36 independent links in pairs with replacement 10000 times using Python seed 11953, retaining both protocol settings per link. The mean change per three-game profile in simulated host backlog was −14.00 ms (95% percentile interval −15.94 to −12.05), and stale time above 500 ms changed by −2.46 percentage points (−2.76 to −2.16). Intervals for late inputs, one-second gaps, number of pauses, total active waiting and games affected all included zero. These describe variation over the sampled links for fixed game seeds. They do not model variation in player choices, hardware, Steam routing or sessions. The board spacing has a tradeoff. Some receipt gaps are longer, even while stale board time is lower. The data support lower backlog, not a guarantee of fewer freezes.

### Adverse cases and next focus

- V1 links 631878768 and 2081995395 went from one long pause each to eight and seven, respectively. Worst waits rose 1024 → 1680 ms and 1184 → 1600 ms. In both, the first round returned to three intermediate updates at 78027 ms. From an empty queue, eight keyframe periods later the backlog reached 1083 and 839 ms. The earlier pacing happened to be at one update in this stretch, having already encountered other backlogs. The jump from one to three still needs study.
- The longest updated wait occurred on 631878768, P6, round one, at 81304 ms. The first receipt took 496 ms. Host service took 785 ms with 684.635 ms in the queue, then the reply took 213 ms plus 174 ms behind a PREPARE and 12 ms to apply. The 685 ms queue included about 395 ms of reliable boards and 199 ms of repairs for other players. No intermediate boards were left in front of that repair. The additional 1616 ms wait on P5 at 81720 ms included 709 ms already queued and a retransmission.
- Inspect bytes per keyframe over the previous second before reopening. Replay the two links above as adverse sentinels. Validate a policy on new game seeds and new link draws with both versions of the transport. Avoid removing reliable keyframes or adding a new authority or negotiation path. The current evidence does not establish a safe fixed bytes-per-second ceiling.
- 22:51 CET. On the 2 Mbps cross-check, 13 profiles (39 games per build with 156 views, two, four and eight seats) agreed exactly on recorded metrics, endpoints and trace summaries. The separate four-player mixed builds passed 12 games, eight rematches and 48 views across both host directions and protocols.
- 22:53–22:59 CET. The constrained four-player simulation matched the archived starting revision on every recorded profile (24 settings, 72 games, 288 views). The 2 Mbps set with four and eight players also matched (24 settings, 72 games, 432 views). No claim that these controls are free of existing delays. They had 39 and 7 waits over one second, unchanged.
- 23:00 CET. All 1763 other test files passed, 34241 executed tests with three existing skips, 1123.67 s. Combined with the large files this is 1766 files and 34318 passing tests, 14 more than the recorded starting suite. The focused checks and recovery probes overlap with the suite and are not added to this count. Vite reported 11 mixed import warnings and its existing large chunk notice.
- 23:01 CET. Reviewed the staged diff and compared it byte for byte with the tested patch. Local commit `db41433b` saved the source and 14 cases. Verified HEAD, clean index, only the two reports remaining, and an identical committed patch. No dependency, renderer or gameplay changes.
- 23:01 CET. Twelve consecutive games per protocol on 7434684 completed with all 192 views in agreement and no counted resources after shutdown. Across 22 rematches and both first games, pauses over a second fell 26 → 14 and the worst fell 1792 → 1520 ms. Total active waiting went 101280 → 102160 ms, late inputs rose 918 → 985 and total intervals rose 168 → 178. No single link settles the overall effect.
- 23:04 CET. Eight-seat mixed builds matched the host revision in all four profiles per direction. Each direction covered 12 games and 96 views. This is expected for a host-only change. The original host never needs a new field from updated guests.
- With Electron's 1200-byte unreliable threshold on four other links (both formats, 24 games per build), average backlog fell 101.63 → 91.24 ms, time with old boards over 500 ms fell 23.41% → 21.37%, waiting fell 85120 → 78768 ms and late inputs fell 917 → 883. However, pauses over one second rose 10 → 14 and the largest queue ahead of a result check rose 552.479 → 1401.479 ms on the panel. The simulation recorded 392 → 665 board sends selected for reliable delivery on size. Investigated a further 12 V1 profiles, including two links used earlier in selection, to check that tradeoff.
- 23:09 CET. The additional desktop checks produced 16 V1 and 4 V2 profiles in total, 60 games per version. Mean simulated backlog was 116.85 → 100.97 ms, time over 250 ms was 1218.4 → 966.3 s, time with old boards above 500 ms was 27.63% → 24.58% and both versions had 22 pauses over one second. There were 480 agreed results per version. V1 had 2065 → 2464 size-based promotions and 20 → 17 long pauses. V2 had none of the promotions, matched the corresponding ordinary traces on the reported metrics and had 2 → 5 long pauses. The desktop sample overlaps with the main links. Do not combine the counts as independent trials.
- **Residual result delay.** V1 link 1991351833, first round, simulated time 124651, P7. The result check queued for 1401.479 ms, including 752.865 ms of reliable boards and 543.094 ms of repairs. This was the only desktop profile to require extra host submissions (21 → 39 in three games). Across all 20 desktop profiles the number with a peak over 500 ms rose 2 → 3. Across the primary 88 it held at 12 and every profile had 21 result check submissions. No incorrect result or timeout. The queue is a risk for real end-of-round responsiveness. Time queued alone does not measure when a winner was displayed.
- **Decision.** Retain the pacing change as Tier B. The consistent benefits are lower upload backlog and less time viewing old authoritative state. The independent panel gave no conclusive improvement in input waits and sparse adverse cases remain, including the result check above. Do not treat this as a general fix for freezing. Preserve protocol selection and delivery semantics. The next measurement should separate final result messages from the last board burst and test the byte cost of the first increase after pressure.
- Reran the archive pilot from the starting and committed sources, matching all saved game, lifecycle, age, backlog and gap records. The verifier checks the complete stored measurement set. A first gap-summary check ran before the corresponding age file was complete. After the age derivation finished, the full gap histograms verified against the receipt times. No records were excluded. No changes to the earlier releases, remote branches or the previous archive.

### Owner question · Three.js r188

No renderer or dependency edits. The manifest, lock, installed package and imported revision all identified r187 (0.187.0). The [npm latest tag](https://registry.npmjs.org/three/latest) returned 0.188.0. The [r188 notes](https://github.com/mrdoob/three.js/releases/tag/r188) describe merged WebGPU attribute ranges, shader compilation changes, fixes for resource disposal, and improved timing tools. These do not resolve host upload delays.

- CPU example using the installed `WebGPUAttributeUtils` and `NimbusFx` from `src/themes/nimbus-veil/nimbus-veil-fx.js`, with a stub queue. Spawn 1, 8, 16 or 32 sparkles in adjacent slots before one update. Four data buffers recorded 4, 32, 64 or 128 writes on r187, respectively. All four were contiguous in each case. The [r188 updater](https://raw.githubusercontent.com/mrdoob/three.js/r188/src/renderers/webgpu/utils/WebGPUAttributeUtils.js) should combine them into four writes for the same byte count (2048 bytes for 32 sparkles). This is an estimate from source. No r188 runtime measurements or visual checks. Repeat with `node --input-type=module < /path/to/nimbus-study.mjs` from this checkout. Other effects such as Synthwave Sunset already join neighboring ranges themselves.
- The [r188 renderer](https://raw.githubusercontent.com/mrdoob/three.js/r188/src/renderers/common/Renderer.js) now splits the public compileComputeAsync and internal _compileComputeAsync work. The method body assertions in `tests/unit/three-r187-compute-pipeline-contract.test.js` pin the old arrangement. On a separate branch follow ADR-0018, audit the target package against `src/rendering/webgpu-compute-pipeline-async.js` and verify emitted shaders. Compare cold Odyssey starts, Nimbus Veil bursts and repeated theme switches on a real WebGPU PC and the fallback. Inspect [lighting changes](https://github.com/mrdoob/three.js/wiki/Migration-Guide#187--188) across the full theme matrix before adopting.

### Reproduction

The commands below use the repository's existing dependencies. The build was run on an isolated source copy so the normal output directory was left alone. In this sparse environment the tracked playtest was read from Git. Initial and final replay verification lines match. Vite build performance and hardware graphics performance are separate measurements.

```bash
export npm_config_offline=true TZ=Europe/Stockholm
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
npm run lint:ci
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node_modules/.bin/eslint src/core/multiplayer/ffa/snapshot-pressure.js tests/unit/ffa-snapshot-recovery-cadence.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 --reporter=dot tests/unit/ffa-snapshot-{cadence,recovery-cadence}.test.js tests/unit/steam-networking-{raw-snapshot-v2,resync-request}.test.js tests/unit/online-session-{board-recovery,drop-hint,attack-parity}.test.js tests/unit/{golden-rule-fixtures,physics-callback-schedule,ffa-resync-transfer,ffa-clock-warp-recovery,match-compatibility}.test.js
large=(tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js tests/unit/rainbow-terraces-theme.test.js)
npm test -- --no-cache --maxWorkers=1 --reporter=dot "${large[@]}"
npm test -- --no-cache --maxWorkers=3 --reporter=dot --exclude="${large[0]}" --exclude="${large[1]}" --exclude="${large[2]}"
NODE_OPTIONS=--max-old-space-size=4096 npm run build
mkdir -p dist/playtests
git show HEAD:reports/gravity-bot-rebuild/blind-review.html > dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

The accompanying `Serenity-Blocks-Host-Pacing-2026-12-31.zip` contains the evidence, driver and local bundle. In the extracted directory use two separate source trees and follow README.md. The driver uses the existing harness and disposable profiles.

```bash
sha256sum --check --quiet SHA256SUMS
python3 -B checks.py | diff -u data/summary.txt -
python3 -B spread.py | diff -u data/spread.txt -
export BEFORE=/path/to/8d4f08ef AFTER=/path/to/db41433b
for group in pilot rest Four High Desktop size large Long peers mixed recovery; do
    bash driver.sh "$group"
done
```

The first section of the handoff describes real-PC checks. Web builds without Steam integration use the local testing path in `src/core/steam/steam-networking.js`. Real internet play needs separate Steam clients. No live Steam, remote deployment, GPU observation or renderer upgrade in this follow-up.

## 31 December 2026 · Recovery after a delayed attack

- Session start 2026-12-31T21:11:24+01:00, Europe/Stockholm. Focused multiplayer follow-up to N37. No overnight window. Clean branch `codex/serenity-smoothness-2026-12-30` from `c18804604db6a95e13e8e88df51b7694a1d12da5`, previous verified code `142af09f`. Local work only.
- Verification complete at 22:04 CET. Last verified code b4321462. Local documentation checkpoint follows it. See git log for its ID. No active overnight deadline. Next measure how to shorten the host upload queue and validate on real Steam clients.

### N37 · P1 · The first recovery reply can be lost behind an attack

**Reproduction.** At 21:11 CET verified the previous ZIP, its checksums, aggregates and Git bundle. Replayed V1 link 1187433563 on the starting revision. All three games matched the archived metrics and the packet schedule exactly. The new observer reproduced them too. On Linux x64 with Node 24.22.3, the fixture uses separate game and network instances in one process. It simulates eight players, timed FFA, level 5, seed 11953 and 7919 more each rematch, two-minute games and 16 ms steps. The sender queues are capped at 768 kbps. Seeded link delays are 80–240 ms, with 8% loss, 5% chance of three-packet bursts, 2% duplication and 15% reordering. All recovery times are simulated milliseconds.

| Round one, player P2 | Event |
|---|---|
| 45816 | Host started preparing a repair after a board mismatch. |
| 46760 | Guest stopped producing input at sequence 219. Its clear was still being processed. |
| 46856 | Guest sent a 620-byte attack for placement 53. Three retransmissions delayed it until 47912. |
| 46859 | Guest sent READY twice. The 365-byte fast copy was lost. The reliable copy took 8 ms of sender time, 114 ms of link delay and 931 ms behind the attack. |
| 46920 | The guest saw the host acknowledge 215, up from 209. Six commands on placement 52 had left the pending history. Four on 53 remained. |
| 47624 | A host retry prompted another pair of READY messages after 765 ms with no fast retry. |
| 47688 | The first board confirming 219 arrived at the guest. The host had already applied 219 on the snapshot sent at 46827. |
| 47816 | The second fast READY reached the host first. The host queued the repair immediately with acknowledgement 219. |
| 47912 | The reliable attack and both ordered READY copies arrived. The host rejected the unconfirmed clear. |
| 48680 | The guest installed the repair after 443 ms of sender service including 408 ms queueing, 420 ms on the link with a retransmission and one step boundary. Of the 1920 ms frozen, 96 ms overlapped physics and 1824 ms were active input time. |

**Cause and limits.** In `src/core/multiplayer/ffa/resync-input-barrier-adapter.js` normal recovery sends the reliable reply and a fast copy. The scheduled host retry is itself subject to upload congestion. The existing extra copies address different conditions. This READY had no command hint. The first snapshot confirming all of sequence 219 arrived later than the repeated host request. Neither the split input path nor the path for a repeated request could bridge the gap. A scheduling change may resend an identical bare reply. It must leave the attack, input fence, capture, acknowledgement, timeouts and reliable order intact.

**Decision, 21:28.** Tier B, peer only. The first unhinted READY for board repair can race once more after a successful attack send during a freeze. Require two outstanding hard drops on distinct placements, the final drop at the original fence, at least one full hint window (six commands) still pending through the previous drop, and the first exact acknowledgement of that previous drop 50–249 ms after READY. The acknowledgement paces a bare copy. It changes no host authority. Suppress on host or generation change, incoming repair, retry or ineligible player. No packet format change, timer, replayed attack or input. All state belongs to the current barrier. ADR-0014 records the bounds. A single additional 365-byte datagram in the incident was offset by one fewer later fast copy.

**Alternatives rejected.** In disposable versions, 125 and 250 ms gated retries yielded respective ordinary three-game peaks of 1552 and 1264 ms, but cumulative active waits of 5440 and 13104 ms. Under matched packet draws these became 13504 and 12288 ms. A more general partial acknowledgement trigger changed the V2 run on this link from 7952 to 8960 ms cumulative and 88 to 121 late inputs. Progress on the earlier placement gives us a signal available to a real guest. The full window rule excludes short histories such as V1 link 2104249570 P5, whose host already received READY within 229 ms. Loss and queue observations are test-only.

**Regression.** The test uses the game’s peer implementation to send ten commands ending in two hard drops, then an attack and a READY. The test removes the first fast READY, delays the ordered lane and delivers an acknowledgement of six. On the starting code there was no fast copy (expected one). With the change, there is exactly one even across repeated snapshots. The host cannot capture at six, eventually receives all ten, and both boards agree with only two locks. The new negative cases exercise missing attack, short history, both timing limits, wrong prefix, host replacement, incoming transfer, PREPARE retry and a throwing fast transport. All 242 tests in the five targeted suites passed at 21:26. Standard, Infinity and cascade replay digests matched at 21:27.

### Controlled replay

The comparison follows P2 in round one, starting at 46760 in every run. The ordinary network uses its own seeded stream. A change to packet order also changes which later messages draw each loss and delay. The second test records and verifies the 620-byte attack, 366-byte ordered READY and first 365-byte fast READY at the same times with the same losses. It restores only the test link's random state for the next fast READY and the first repair. Real traffic, serialization sizes, order and queue position are unconstrained. Both new runs had the original 931 ms ordered wait and three attack retries. Neither replay changed game randomness.

| Simulated event or cost | Starting code | Updated, ordinary | Updated, matched draws |
|---|---:|---:|---:|
| Second fast send | 47624 | 46920 | 46920 |
| First host receipt, full 219 accepted | 47816 | 47160 | 47112 |
| First READY to that receipt | 957 | 301 | 253 |
| Host sender service for first repair | 443 | 708 | 753 |
| First repair link time, one retransmission | 420 | 529 | 420 |
| Installed, fence 219 | 48680 | 48408 | 48296 |
| Active wait excluding 96 ms clear | 1824 | 1552 | 1440 |
| Round one, all active waits summed | 2928 | 2032 | 2496 |
| Three rounds, all active waits summed | 8112 | 7808 | 10976 |
| Late inputs across three rounds | 122 | 85 | 138 |

The original draw restored on the starting code exactly reproduced the free run. Same-incident reductions were 272 ms (14.9%) ordinarily and 384 ms (21.1%) under matched draws. The host started 704 ms earlier in the latter run. Increased sender service took back 310 ms of that gain. The matched run's later rounds were worse. Changing the link stream does not keep subsequent outcomes paired. The ordinary three-game improvement is too small to separate from variation.

Preselected five more link RNG states for the second fast copy with Python Random(1824).getrandbits(32), keeping the attack, original loss and first repair draw fixed. P2 active ms in order, two games per run including a rematch.

| Second fast draw | Before | After | Combined wait across two games, before / after |
|---|---:|---:|---:|
| 981844018 | 1824 | 1440 | 8704 / 3600 |
| 4148142346 | 1808 | 1344 | 7728 / 6992 |
| 130251412 | 1824 | 1440 | 3968 / 7104 |
| 1762381207 | 1952 | 1952 | 10720 / 5440 |
| 3744962537 | 1824 | 1440 | 5024 / 6016 |

Median 1824 → 1440 ms. Four improvements and one tie. Draw 1762381207 lost the second fast copy at the start of a burst. Both builds waited for the reliable copy at 47912. These deliberately conditioned runs cover the specific loss. They cannot estimate the incidence on Steam. Two of five cumulative waits rose.

### N38 · P1 · Residual upload delays across independent games

The 64 prior eight-player profiles reproduced their starting metrics exactly, 192 games. Added 12 new link seeds with random.Random(202612312111).sample(range(1, 2**31), 12) before looking at outcomes. Each new link ran in both protocols, three games with two rematches. The fixture records serialization queue depth at every send. To attribute the observed time still queued at the first repair, walk backward over earlier host packets at 96 bytes/ms until accounting for the depth. Count just the unsent tail of the oldest packet. Verify continuity at every boundary and reconcile the sum with the measured depth to within 0.002 ms. Reconstruct per event, so two simultaneous repairs can see some of the same traffic. These numbers measure waiting exposure, not physically distinct bytes or attainable savings.

- On the starting code, 1525 holds had nonzero active time. The observer recorded 1524 complete first-reply paths, including all 115 holds over one second. In those 115, the first fast READY was lost 37 times. Two or more fast copies were lost before host receipt nine times. Ten ordered replies waited behind an attack. Of the 115, 85 spent at least 250 ms in the host sender queue and 60 spent at least 500 ms there.
- The 115 long holds saw 51887.877 ms of pending host service in total. Reliable boards accounted for 43.79%, fast boards 34.42%, earlier repairs 10.59%, PREPARE 1.65% and other traffic 9.56% (rounded). All messages to the recovering player accounted for just 13.21%. Delivery order then imposed additional waiting behind 21 full boards, 15 line clears, four preparations and four heartbeats.
- The hypothesis for a separate experiment in `src/core/multiplayer/ffa/snapshot-pressure.js`, `snapshot-codec.js` and `src/core/steam/steam-networking.js` is that less traffic during PREPARE would shorten waits. Characterize encoding cost and redundant intermediate states under congestion. Preserve required full boards, protocol compatibility, command acknowledgements and the existing healthy cadence. Compare **all** long holds and per-player board freshness, p95/p99 gaps, late inputs and matching winners. No room-wide cadence changes in this fix.

### Verification and code checkpoint

- 21:30. Typecheck and type coverage passed. Existing 259 checked files versus 258 pinned, including the unpinned `src/core/validation/input-arrival-window.js`. Architecture fitness at baseline, boundaries clean (2689 modules, 10221 dependencies), theme lifecycle and 11 release checks passed. Performance budgets skipped measurements because there are no committed steady-state baselines. Lint passed at 31 existing errors, 2772 warnings and zero fatal issues. Direct lint on both source files and the two recovery suites before and after showed zero errors and the same 12 warnings. A new test brace error found during development was corrected.
- 21:31. Winner partitions 20/20, migration epochs 84/84 per protocol, refresh 1/1 per protocol. 77 tests passed in 3 isolated files with one worker in 126.39 s.
- 21:33. Production build in an isolated copy using the working source, existing public assets and dependencies passed in 127 s. Confirmed source equality. 2491 modules. Entry 3 chunks / 12 KB and main 4 / 1250 KB. 11 mixed import warnings and large chunks, largest 2295.30 kB. The Pages playtest file was sparse in this checkout. The initial install failed. Extracted the tracked file from HEAD directly into the disposable build and verified its blob ID. Boot closure, IP strings and Pages artifact passed. Existing dist untouched.
- 21:46. Re-ran the packaged target and matched drivers in fresh directories. Both verified the saved timing, loss, summary and cleanup records.
- 21:49. The original 192 games per build had 95 pauses over a second in each version. Only V1 link 1187433563 changed out of 64 profiles. Active waits totaled 668992 → 668688 ms, median and p95 stayed 528 and 1088 ms, p99 moved 1344 → 1312 ms, and the maximum fell from 1824 to 1744 ms. Late inputs 6885 → 6848. The original worst case now ranks below an unrelated wait on V2 link 7434684. 1536/1536 player results agreed per version.
- 21:52. The remaining 1762 files passed 34227 tests in 1118.20 s with three existing skips. Total 34304 passed, three skipped, zero failures, 1765 files. Verified commit b4321462 with git log, status and byte comparison of the committed diff with the tested patch. Only these two reports remained uncommitted.
- 21:54. Mixed eight-player versions, four profiles per direction. All metrics matched the guest revision in each case. Old host plus updated guests reproduced the 1552 ms target, new host with old guests reproduced 1824 ms. Combined 24 games, 16 rematches and 192 matching player outcomes. The old host accepts the bare repeat with its existing protocol.
- 21:58. The 24 independently seeded profiles were unchanged in 72 games. Across all **88 eight-player profiles** (44 links × 2 protocols), 87 matched exactly. For each build all 2112 views agreed across 264 games with 176 rematches. Both had 115 pauses over a second. The fixture counts all spans including fully overlapped waits (1602 → 1603), with median / p95 / p99 at 528 / 1072 / 1312 → 528 / 1072 / 1296 ms. Summed active waiting 905200 → 904896 ms (−0.034%). Late inputs 9376 → 9339 (−0.39%). Uploaded bytes 2355729103 → 2355636639. Room-wide changes are within noise. All V2 profiles were unchanged. All simulations cleared the measured active timers, pieces, handlers, seats and queues at shutdown. These counters do not establish GPU or Steam resource behavior.
- **New worst case in both builds.** V1 link 1315681894, round two, P7 at 212704. Single placement, five commands. Both fast copies at 212704 and 213248 were lost in a burst. The ordered reply waited 534 ms behind a movement batch sent at 212528 with three retries. It took one retry of its own. First repair at 213728 had 521 ms sender service (487.479 ms waiting), 103 ms link time and 280 ms waiting for an earlier board that took two retries. Applied at 214640 for 1936 ms total. Reproduce with `bash driver.sh Blind`. Compare `data/blind-old.txt` and `data/blind-new.txt`. A full acknowledgement reached the guest at 213328, 400 ms before host receipt. A paced retry after a confirmed drop is a candidate to evaluate across all links. It can still be lost in a correlated burst.
- **Electron selector.** At V1 link 1187433563, repeating the scenario with `resolveP2PSendType` from `electron/p2p-packet-codec.js` promoted 161 oversized board messages. Neither version encountered the affected attack sequence. Both had 10944 ms summed over three games. The 1536 ms maximum occurred in round two on P5 at 176208. Fast READY lost, ordered READY behind a batch for 355 ms, first repair behind a board for 218 ms in addition to 619 ms sender and 195 ms link. See `bash driver.sh codec` and `data/codec-trace.txt`. This still uses the simulated link.
- **Remaining queue on the reported link.** The updated ordinary repair was queued for 673.063 ms before its own upload. 421.042 ms of that was reliable boards and 161.656 ms was fast boards. Across the 115 affected waits the updated code measured 52290.68 ms of queue exposure, up from 51887.877. The number with at least 250 ms queued stayed 85, and the number with 500 ms or more increased from 60 to 62. The 1936 ms trace was identical before and after. Faster initial contact can encounter a busier host. This change cannot resolve upload saturation.
- 21:59. The four-player comparisons matched every recorded metric, endpoint and trace summary for 13 profiles (39 games, 156 player outcomes per version). Both host directions and both protocols passed 12 additional mixed four-player games including eight rematches and 48 agreeing results.
- 22:04. All 52 additional updated profiles matched the archived starting revision metrics and passed the result and shutdown invariants. 72 four-player games at 768 kbps peaked at 1488 ms. Another 72 four/eight-player games at 2 Mbps peaked at 1200 ms. Six games on the desktop selector control peaked at 1744 ms. Two 12-game series with 22 rematches peaked at 1792 ms. The package checks reproduced the paired medians and validated all 88 main and 52 additional profiles. No failed Git checkpoints, code reversions, outstanding edits to source or dependency changes. No push or deployment.

### Reproduction

Use the repository's existing dependencies, Node 24 and offline npm. The following commands show the checks in the checkout. The long tools were run with GNU timeout, Linux CPU affinity, a temporary compile cache and a Python child-process reaper. The three large or clock-sensitive files and the remaining tests form a disjoint suite. Run the build lines in a separate clean copy to protect any existing output.

```bash
export npm_config_offline=true TZ=Europe/Stockholm
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
npm run lint:ci
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node_modules/.bin/eslint src/core/multiplayer/ffa-p2p-game-state.js src/core/multiplayer/ffa/resync-input-barrier-adapter.js tests/unit/online-session-{board-recovery,drop-hint}.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/online-session-{attack-parity,drop-hint,board-recovery}.test.js tests/unit/{golden-rule-fixtures,physics-callback-schedule}.test.js
large=(tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js tests/unit/rainbow-terraces-theme.test.js)
npm test -- --no-cache --maxWorkers=1 --reporter=dot "${large[@]}"
npm test -- --no-cache --maxWorkers=3 --reporter=dot --exclude="${large[0]}" --exclude="${large[1]}" --exclude="${large[2]}"
NODE_OPTIONS=--max-old-space-size=4096 npm run build
mkdir -p dist/playtests
git show HEAD:reports/gravity-bot-rebuild/blind-review.html > dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

From the accompanying `Serenity-Blocks-Ready-2026-12-31.zip`, set BEFORE to the starting checkout and AFTER to the revised checkout. Use separate source trees. These simulations do not need Steam.

```bash
sha256sum --check --quiet SHA256SUMS
python3 -B checks.py | diff -u data/summary.txt -
for group in target matched vary codec Holdout Eight Fresh Blind Four High Desktop Long peers recovery mixed; do
    bash driver.sh "$group"
done
```

## 31 December 2026 · Eight-player recovery queue

- Session start 2026-12-31T19:23:58+01:00, Europe/Stockholm. Focused multiplayer follow-up, no overnight deadline. Local branch `codex/serenity-smoothness-2026-12-30` from `9e54c1f0d5b4e9903614c0504d3dc5d2ebc86806`. Clean index and working tree at entry. Earlier verified code `50da448d`.
- Completed the focused investigation and verification at 20:13 CET. Last verified code commit `142af09f`. Next investigate the distinct 1824 ms attack and READY sequence in N37. No outstanding code edits or deployment.

### N36 · P1 · A fourth late report during simultaneous repairs

Follow-up to N34. In `src/core/multiplayer/ffa/snapshot-pressure.js`, the first ping of a sampling window considers reports from the last 1500 ms. Later pings in the same window use only the last 500 ms, so one group of replies cannot count twice as sustained congestion. In a full room the normal response to moderate delay needs a fifth slow guest. The strongest response requires four guests each at least 1000 ms behind.

**Reproduction.** At 19:24 I verified the previous replay archive and its aggregates. The first temporary checkout was missing `src/utils`, so the test could not load. Rebuilt it with the original dependencies and verified the sources. The three-game starting run on V2 link 576490285 matched the saved metrics and queue extract exactly, including all 24 player results. In round one the host began preparing repairs for P6, P7 and P1 at 79672, 79928 and 79960 ms. At 80312 ms four distinct, fresh guest reports showed delays of 1181, 1165, 1085 and 877 ms. At that moment only three guests were at least a second behind, and the host lacked a fifth fresh report. The host continued to send intermediate boards into the same queue as the repairs.

P7 had placed 118 pieces, with input sequence 487. A recovery began at 80584 ms. After 80 ms of physics the player was ready at 80664, and the host sent the first reply at 80984. Its 9100 bytes cost 94.792 ms to upload, behind 797.833 ms of other traffic. The simulator rounds the combined cost up to 893 ms. The link took 155 ms. The 1053-byte reliable keyframe at 80923 had two transport retransmissions. Reliable ordering added 584 ms to the repair. The reply itself needed zero retransmissions. Total active hold was 320 + 893 + 155 + 584 = 1952 ms. Including physics, the player spent 2032 ms in recovery.

**Decision.** Tier B, medium risk. Only the host's scheduling of intermediate snapshots changes. In active eight-player peer simulation, require three connected players in the PREPARE phase of the current round plus four distinct guest reports from the last 500 ms at least 750 ms behind, three at least 1000 ms behind. Use only a later reply in the current sampling window, when the normal controller has no pacing active or requested. Earlier signals based only on three repairs and five board ages of 500 ms also occurred on links with very short queues. The P7 case was the reason to examine fresh rising delays.

For one second the host can use the existing half-keyframe spacing between intermediate boards. A stronger ordinary response always takes priority. The temporary deadline lives in the existing pressure state, scoped to the roster size, round, migration epoch and match nonce. No extra timer, wire fields, new packet type or receiver change. The existing transport still sends required full frames including roster changes and forced baselines. No change to authoritative simulation, reliable ordering, input handling, recovery retries, winner rules or visuals. A guest may see fewer intermediate boards during that second, so examine age and spacing together.

### Experiments and controls

Linux x64 with a four-CPU quota and Node 24.22.3. Game and networking code ran in separate local actor instances. Two-minute timed matches with 16 ms simulation steps, seeded greedy player inputs and successive seeds 7919 apart. Eight seats at level 5 use seed 11953. The four-seat control uses level 1 and seed 517564. Each sender has a FIFO upload limit of 768000 bit/s unless stated. The impairment profile uses 80–240 ms delays, 8% loss, 5% chance of three-packet bursts, 2% duplication and 15% reordering. Times below measure the simulated queue and input wait. They do not measure real Steam throughput, wall-clock frame time or hardware FPS.

- **19:25–19:27 CET.** Confirmed the ping ages, phases and first delivery timing. Tested spacing at a quarter and half of a 250 ms keyframe interval in isolated source copies. Both improved the original peak. Changing the number of submitted packets changes which packets draw losses. The two lost keyframe deliveries disappeared in the ordinary runs, so a separate loss-matched test was essential.
- **19:27–19:30.** Captured the original host impairment generator state at the P7 keyframe and repair. Rechecked the entire three-game result unchanged under observation. For the separate sensitivity tests only, restored the draw state immediately before those two packets. Checked the destination, channel, time, type, byte count, outgoing generator state and number of retransmissions. All other traffic follows the simulator, including the original reliable order. No game generator, core source or production flag was modified by the observer.
- **19:29–19:33.** Three new assertions failed on the original code. The first clock fixture models the timing pattern with four fresh reports and older replies outside the 500 ms cut. Confirmed the release boundary and transitions after the change. A longer alternative applied the ordinary second level of pacing with its full normal cooldown. It matched the shorter response's initial benefit but could carry sparse updates across ten seconds. Selected the one-second cap.
- **19:32–19:35.** A temporary observer edit initially matched the wrong declaration when two diagnostics were combined. Corrected the marker. The single-game runner expected a rematch field that is absent with just one game. Used two games per variation, retaining all checks. The first scoped lint check found six added line-break errors and seven existing ones in the cadence test. Corrected the new lines. Verified the remaining diagnostics against the starting file byte for byte. The changed runtime file was clean.

### What reduced the delay

At 80.312 s the new host had enough evidence to space the next intermediate update. Its first hold on an intermediate broadcast was at 80.331 s, compared to 81.259 s previously. The following measurements concern the same P7 placement and input sequence. The two right columns use the revised code. “Matched” restores the original losses of the earlier update and the original delay on the first repair. “Ordinary” lets the seeded network assign loss to the new sequence of traffic.

| V2 link 576490285, round one | Original | Matched | Ordinary |
|---|---:|---:|---:|
| Host bytes from 80312 ms until just before 80984 ms | 88206 | 44967 | 44967 |
| Intermediate board send times / bytes in that window | 17 / 49098 | 2 / 5859 | 2 / 5859 |
| P7 full updates in that window | 3 | 3 | 3 |
| Queue ahead of the earlier full update, ms | 801.594 | 367.958 | 367.958 |
| Queue ahead of the repair, ms | 797.833 | 347.427 | 347.427 |
| Ready to host reply, ms | 320 | 320 | 320 |
| Sender delay including repair bytes, ms | 893 | 443 | 443 |
| Repair link / wait for reliable delivery, ms | 155 / 584 | 155 / 600 | 234 / 0 |
| P7 active wait after simulation steps, ms | 1952 | 1520 | 1008 |
| Sum of waits for P1, P5, P6 and P7 during this incident, ms | 5424 | 3712 | 3312 |
| Mean latest board age during the next 5 s, ms | 694.760 | 456.746 | 445.127 |

- The host submitted 43239 fewer bytes in the selected window, all intermediate updates. At 96 bytes/ms that removes 450.406 ms of service work, matching the queue difference. Full board sends to P7 were still at 80395, 80667 and 80923 ms. The queue ahead of the repair fell by 56.5%.
- The earlier reliable update still sets the delivery time with two retransmissions. Its total delay fell from 1693 to 1259 ms. The faster repair spent 16 ms longer waiting for it. The resulting active hold fell 432 ms (22.1%) at 16 ms resolution. The ordinary replay showed a larger reduction of 944 ms (48.4%) because the earlier packet escaped loss. The matched result is the useful estimate for this incident.
- Over all three games, waits above a second fell from 4 to 1 both ways. Sum of active waits went from 16368 to 14128 ms matched and 9536 ms ordinary. Rejected late movements went from 140 to 134 and 79. There is a tradeoff. In ordinary play here, p95/p99 of accepted board age rose from 621/861 to 685/877 ms and the peak result-check queue rose from 206.594 to 254.906 ms. Matched values were 621/829 and 150.052 ms. Gaps between accepted updates stayed at 304/512 ms p95/p99 in all three series.
- Rejected lighter spacing at a quarter of the interval. Its peak was 1152 ms ordinary and 1680 ms matched. Under the original losses, total waiting increased to 28128 ms and late movements to 173. The longer half-interval response also reached 1520 ms matched but had a 405.792 ms peak result-check queue. Both trials stayed outside Git. The short half-interval pilot reproduced the selected implementation's measured profile in both runs.

**Five paired variations.** For each version, changed the simulation's host impairment stream on the first send at or after 80312 ms to 193, 3817, 84431, 215787 or 904623. Each pair kept the two P7 submissions and losses above. Ran a two-minute match and a rematch for each. These vary the surrounding traffic for a single incident. They share the same starting conditions.

- P7 improved from 1952 to 1520 ms in all five pairs. The median sum of the four players' waits fell from 5440 to 3728 ms. Across the ten games per version, pauses above one second fell from 21 to 7, total waiting from 71472 to 53920 ms and late movements from 533 to 532. Three pairs had more late movements.
- For each of the seven guests, integrated how old the last accepted board was over [80312, 85312) ms, starting with each guest’s most recent board at the beginning of that window. Averaged over the guests, the median across the five pairs fell from 737.812 to 478.520 ms (35.1%). The median p95 gap was unchanged at 368 ms. Two runs had larger p95 gaps and one a larger maximum gap. This checks simulated receipt, with no rendering or physical input measurement.

### Scope of the effect

The original 40 profiles are 20 links on V1 and V2 at 768 kbps. Added 12 new link seeds on both protocols without changing the trigger. All games were eight-player FFA with three games per profile. Compared each complete profile, including holds, late inputs, board age, gaps, traffic, winner agreement and counters. The starting results for the original panels come from the verified local archive at `9e54c1f0` (`Serenity-Blocks-Overlap-2026-12-31.zip`, SHA-256 `c4f54a16fc7c8a25ac54076ce3b810a55b66e386d3739d9831bab886bebe490d`). Reran six of those 40 profiles and two fast controls on the original code, with matching summary records. The additional 24 profiles ran on both versions in this session. Every revised profile ran here.

| Eight players | Active wait sum, ms | Pauses > 1 s | Peak, ms | Rejected late movements | Unchanged profiles |
|---|---:|---:|---:|---:|---:|
| Original 120 games | 431424 → 424592 | 58 → 55 | 1952 → 1744 | 4360 → 4299 | 39/40 |
| New 72 games | 244400 → 244400 | 40 → 40 | 1824 → 1824 | 2586 → 2586 | 24/24 |
| Combined 192 games | 675824 → 668992 | 98 → 95 | 1952 → 1824 | 6946 → 6885 | 63/64 |

Across the combined set the median/p95/p99 wait went from 528/1104/1344 to 528/1088/1344 ms. V1 had 67 long holds both times. V2 went from 31 to 28. Total upload increased by 158052 bytes over 1710410602 bytes. The local reduction in a busy window does not guarantee fewer bytes over a whole game. All gains came from link 576490285. The combined changes in overall waiting (1.0%) and long holds (3.1%) are too small to claim a general performance gain.

- **19:42–19:44 CET.** Played four mixed-version profiles each way, including the target. All 24 games, 16 rematches and 192 player results agreed. The older host reproduced the old profile measurements, the revised host the new ones. The sender determines the behavior.
- **19:48–20:01.** Completed the three eight-seat panels. All 1536 player results agreed through 128 rematches. The lifecycle observer found zero remaining tracked timers, active pieces, handlers, seats and queues at shutdown. These checks cover measured ownership only.
- **19:57–19:58.** Modeled the Electron send-type selection from `electron/p2p-packet-codec.js` on the target. No packets required promotion. Both versions matched their respective ordinary replay metrics exactly.

### Next incident · N37 · P1 · Diagnostic only

V1 link 1187433563, round one, P2, 53 placements, sequence 219. The newly tested 1824 ms case was present in both versions. Reproduced with and without the extra delivery observer. Added a temporary diagnostic to follow READY on both channels and verified the profile still matched. The first attempt to summarize the data assumed all event records carried a payload. Corrected the offline reader to handle unrelated entries without data and checked the same raw results.

- At 46760 ms P2 froze, including 96 ms of physics. P2 sent READY at 46859. A reliable attack request 3 ms earlier took three retransmissions. The reliable READY waited 931 ms behind it, due at 47912. Its original fast copy was lost.
- The second fast READY, sent at 47624 ms after another PREPARE, reached the host at 47816 before either reliable reply. The host had already applied sequence 219 and sent 3320 bytes at 47816. The repair took 443 ms of sender time including a 408.198 ms queue, then 420 ms on the link with one transport retry. It applied at 48680. The peer verified acknowledgement 219. The whole hold was 1920 ms with 1824 ms active. The 931 ms ordered wait is only part of the explanation because the fast copy won.
- Next investigate whether one earlier repeat of an already authenticated fast READY could help when the first copy is lost and the reliable copy is behind an attack. Inspect `src/core/multiplayer/ffa/resync-input-barrier-adapter.js` and `resync-input-barrier.js`. Require the existing identity, generation, input fence, capture and attack checks. Compare with the same losses, require fewer long pauses across more seeds and measure extra packets, stale inputs, duplicate attacks and result agreement. No change to this path in this task.

### Verification and checkpoint

- **19:29–19:40 CET.** Added 12 cases in `tests/unit/ffa-snapshot-cadence.test.js`. Three assertions failed against the earlier code, with 38 tests passing. All 41 passed on the revised source. The tests cover the first qualifying sample, the 125 ms spacing and the 250 ms full update, expiry at exactly one second, stronger congestion, missing or completed repairs, different rounds, duplicate and stale reports, moderate delay, disconnects, smaller rooms, rematch and migration. Cadence and raw snapshot checks passed 63/63. The broader 17-file recovery group passed 386/386. Counts overlap the full suite. Separate simulations passed 20/20 winner partitions, 84/84 host succession cases on each protocol and one refresh per protocol.
- **19:35–19:44.** Typecheck passed in 29 s. TS ratchet passed with 259 files against 258 pinned, including the existing `input-arrival-window.js` outside the pinned list. Standard and Infinity verification (seed 8088, 10800 ticks each) and cascade digests matched the archived starting revision. Architecture fitness, boundaries, theme lifecycle and release gates passed. CI lint passed at 31 existing errors and 2772 warnings. The performance budget self-test passed, with no committed steady-state captures to compare.
- Production build passed in 124 s in an isolated copy using the working source and existing dependencies. Confirmed source equality. The existing checkout output was left untouched. Vite transformed 2491 modules. Main JS 1256.88 kB, gzip 376.39 kB. Entry closure 12 KB in three chunks, main closure 1250 KB in four. Boot closure, IP strings and Pages validation passed after adding the tracked playtest artifact as in CI. Eleven import advisories, two JS chunks above 1700 kB and release warnings for a missing Steam AppID and privacy contact remain.
- **19:40–20:03.** The complete suite ran in two disjoint groups, using one worker for the memory-heavy and clock-sensitive tests. Three files passed 77 tests in 118.45 s. The other 1762 files passed 34217 tests with three existing skips in 1119.51 s. Total 34294 passing, zero failures, three skipped. No baseline, assertion or gate change. Compared file hashes and staged patch with the tested source before committing. Verified `142af09f` with Git history, status and byte comparison of the committed patch. Only the two report edits remained.
- **20:06–20:11.** All 52 additional revised profiles matched their archived starting metrics. The four-player set at 768 kbps covered 72 games (1488 ms peak), the 2 Mbps set covered 72 games with four and eight players (1200 ms), the Electron send-type control covered six games (1744 ms), and 12 consecutive rounds per protocol on 7434684 covered 24 games (1792 ms). All 960 player results agreed across these 174 control games and 122 rematches. The main and control panels shut down 512 and 272 actor instances respectively. Their observers counted 486695 and 295297 piece reuse and release pairs, with zero measured resources left active at shutdown. These are simulated game resources, with no GPU or process memory claim.
- **20:07–20:13.** Additional compatibility checks matched all recorded metrics, endpoints and trace summaries for 13 profiles (39 games per build). Both host directions and both protocols passed 12 mixed four-player games with eight rematches and 48 agreeing results. The packaged driver reproduced the original and revised target, matched losses, the five paired variations and the separate P2 incident. No changes to the game after `142af09f`. No reversions, changes to dependencies, remote operations, live Steam or hardware measurements.

### Reproduction

In a disposable copy with the repository's installed dependencies, run the following. Build outputs belong only in the disposable copy. The two test groups cover the entire suite once.

```bash
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/*resync*.test.js tests/unit/ffa-{download-join,join-syncpoint,garbage-recovery,snapshot-cadence}.test.js tests/unit/online-session-succession.test.js tests/unit/steam-networking-raw-snapshot-v2.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
npm run lint:ci
large=(tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js tests/unit/rainbow-terraces-theme.test.js)
npm test -- --no-cache --maxWorkers=1 --reporter=dot "${large[@]}"
npm test -- --no-cache --maxWorkers=3 --reporter=dot --exclude="${large[0]}" --exclude="${large[1]}" --exclude="${large[2]}"
NODE_OPTIONS=--max-old-space-size=4096 npm run build
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

The companion `Serenity-Blocks-Recovery-Queue-2026-12-31.zip` contains the incremental Git bundle, replay driver, input lists, measurements, integrity checks and the recorded loss pattern for the two reference packets. Run these commands from its extracted directory with absolute paths to separate trees. The driver uses private temporary test fixtures. It does not modify either tree.

```bash
export BEFORE=/path/to/9e54c1f0 AFTER=/path/to/142af09f
sha256sum --check --quiet SHA256SUMS
python3 -B checks.py | diff -u data/summary.txt -
python3 -B cohort.py saved | diff -u data/cohort.txt -
bash driver.sh target
bash driver.sh vary
bash driver.sh codec
bash driver.sh next
for set in Eight Fresh Holdout Four High Long Desktop oldHost newHost; do bash driver.sh "$set"; done
bash additional.sh "$BEFORE" "$AFTER" recovery
JOBS=3 bash additional.sh "$BEFORE" "$AFTER" mixed
```

## 31 December 2026 · Simultaneous multiplayer repairs

- Started 2026-12-31T17:09:42+01:00, Europe/Stockholm. No new overnight window. Clean local branch `codex/serenity-smoothness-2026-12-30` at `87c5a8b3beb42af8a24c1f784f50e737cfcd3a19`, previous verified code `e76914c1`.
- Complete · 18:44 CET. Last verified code commit `50da448d`. N33 implemented and tested locally. N34 is the next multiplayer investigation. N35 records the unrelated test race and a reproducible check. No pending runtime edits or deadline.

### N33 · P1 · Multiple large replies on a constrained host

In `src/core/multiplayer/ffa/resync-coordinator.js`, `tickResyncTransfer` retried each unacknowledged live board independently. A reliable delivery can still be queued when the application sends another copy. With several guests correcting their boards, the repeats lengthened the same upload queue that held the first copies. No loss of a reliable message is required to reproduce this.

- **17:10–17:12 CET.** Verified the previous archive's checksums and replayed the two 12-round profiles on the starting revision. All recorded metrics and the V1 transfer extract matched. On V1 link 7434684, round eight, P5's simulated input hold began at 948272 ms and lasted 2080 ms. Its first repair was sent at 948480 and arrived at 950352. Two more copies went out before that arrival, then another before the ACK at 950800.
- **17:12–17:16.** Matched sends, first arrivals and ACKs by transfer and chunk. For the ten transfers beginning from 944000 through 950999 ms, every first retry went out before receipt. Each had two or more other unacknowledged repairs already at least 300 ms old. ACKs came 1216–2320 ms after first send. A trial delaying the first retry to 1200 ms only during overlap increased total V1 waiting from 69232 to 82464 ms and long holds from 22 to 27. Rejected it. Waiting 1500 ms instead covered the first four ACKs of that burst. The later loss draws and number of repairs can change after the first different send.
- **17:14–17:19.** Two new tests failed on the original code. The host sent five copies for three deliveries and retried all three before the revised first deadline. Rechecked 49 transfer tests and 352 tests in 16 related files, all passing after the fix. The first batch of ten new cases covers exact deadlines, late receipt, total loss, loss of a first copy, staggered repairs, busy peers, non-participants and custom limits.
- **17:23–17:25.** Static gates passed. The original 20 eight-seat results reproduced exactly on the starting revision. With the new schedule all 480 player results again agreed. Only V1 link 1029005187 changed its recorded metrics. Its maximum fell from 1472 to 1312 ms, long holds from 17 to four, stale commands from 205 to 185. V1 link 1665846024 retained its 656 ms maximum and 101 stale commands. That link had regressed during the previous session's broad timing experiment.
- **17:26–17:40.** The broad trial still affected small rooms and one-board sends. At four seats, 23 of 24 profiles had identical metrics, but link 1680491227 rose from six to eight holds over 1000 ms, 25648 to 32768 ms summed waiting and two to three stale commands. On the separate desktop-size variant V1 went from five long holds to six. These were reasons to narrow the change even though the trial passed the suite.
- **17:30–17:34.** The trial also moved V1 link 1426413281's peak from 1072 to 1520 ms. To identify why, I logged every host impairment draw in two separate replays of the original and trial. Both exactly reproduced their respective metrics. The first 7268 scheduled messages matched. At 81628 ms the trial omitted a 3284-byte P4 one-board repeat. All 99443 random values in the common prefix matched, but the same three losses starting after draw index 45663 fell on a P7 repair at 182336 ms instead of a P2 heartbeat at 179000 ms. This was an ordinary 900 ms retry in a later round. See the archived draw comparison. Packet scheduling can change simulated loss assignments without any change to the game's random generator.
- **17:35–17:43.** An extra analysis script failed after all four-player games passed. It assumed the size of every wire envelope was constant for repeat sends. The initial observation was 7335 versus 7336 bytes on V1 link 1723758509. The updated observer compares the complete serialized chunk, the CRC and length, tracks sequence and timestamp widths, and totals each send using its measured envelope bytes.
- **17:41–17:53.** Limited the longer wait to full-state transfers with all eight player seats filled. A smaller board-only repair can contribute to the evidence of upload pressure but keeps its original retry schedule. Three additional tests failed on the broad trial, covering four and seven seats and one-board repair. They passed on the narrower version. The 12-round profile on an isolated source copy produced the same measurements as the broad trial. The tested coordinator matched the checkout byte for byte. The first report command looked in the wrong results directory. Copied the measured JSON and lifecycle counters from the actual output directory, reran the comparison and fixed the output path.

**Change and risk.** Tier B, medium risk. The new schedule is available only in an eight-player room at default retry settings. The repair must have a slow handshake and an active input barrier, and the compressed full state must fit in one chunk. Two other distinct peers must each have an unacknowledged repair with a slow handshake and one compressed chunk whose most recent send was at least one 300 ms timeout ago. An individual progress ACK removes the chunk from consideration even if final apply is pending. The existing per-peer admission rule prevents counting a player twice. The transfer retains the choice if other players finish first.

The host chooses the retry schedule once when the first retry falls due. It changes the waits after each send from 900/600/600/600/900 to 1500/500/500/500/600 ms. Both schedules permit five sends and abort after 3600 ms on a punctual timer. Late timer callbacks can delay either schedule. If the original is genuinely lost while the host is under shared pressure, an application retry can now take 600 ms longer. Reliable transport loss recovery continues. No additional timer, change to input ordering, ACK authority, snapshot format, gameplay, visuals, settings, dependencies or version negotiation. Updated [ADR-0014](adr/0014-versioned-reliable-resync-sidecar.md) and `tests/unit/ffa-resync-transfer.test.js`.

### Final evidence

The simulations ran separate local instances of the game and transport for each player. Linux x64, Node 24.22.3, AMD EPYC 9V45 container, four CPU quota. Each run used 16 ms steps, two-minute games, seeded greedy inputs, seed increment 7919, four-player seed 517564 at level 1 or eight-player seed 11953 at level 5. Per-sender FIFO upload at 768000 bit/s unless noted. The Wi-Fi profile uses 80–240 ms delay, 8% loss, 5% chance of three-packet bursts, 2% duplication and 15% reordering. The simulator preserves reliable order and models retransmission. All durations in the comparison below are simulated time. These counts and outcomes are specific to the tested schedules. Live Steam performance is unmeasured.

**Twelve consecutive rounds on each protocol, link 7434684.** Both versions completed 24 games and 22 rematches with 192 matching views. On the final source, all 16 actors shut down without active tracked timers, pieces, message handlers, seats, input queues or recovery work. The piece reuse and release counters balanced at 62228. This does not measure retained heap or GPU memory.

| V1, repeated rounds | Starting version | Revised |
|---|---:|---:|
| Longest active input hold | 2080 ms | 1696 ms |
| Holds over 1000 ms | 22 | 19 |
| Sum across players | 69232 ms | 58144 ms |
| Peak sender backlog | 2048.312 ms | 1522.646 ms |
| Maximum queue ahead of a result check | 693.104 ms | 1069.604 ms |
| Rejected stale commands | 603 | 509 |
| Distinct chunks / application sends | 100 / 137 | 89 / 110 |
| Repeats before first receipt | 24 | 10 |
| Bytes in those early repeats | 227330 | 103263 |

V1 peak hold fell 18.5% and summed waiting fell 16%. V2 matched every original measurement including a 1792 ms peak. Across both, the total difference of 9.9% is below the project's threshold for claiming a general speed improvement. Winner checks could still queue for over a second. No deadline or voting rule changed.

In round eight, all eight deferrals happened while the first copy was still in transit. Seven ACKs arrived in the extra wait. One original ACK took 1540 ms. Between 944000 and 945999 ms the same first five transfers consumed 69126 bytes instead of 138252. Total submitted bytes went from 306848 to 237722, still above the 192000 bytes of capacity. Across ten repairs starting in the seven-second interval at 944000 ms, repeats before receipt fell from 15 to two (148698 to 20493 bytes). The P5 pause in this episode went from 2080 to 1424 ms. Its start time changed from 948272 to 947616 ms. P7 now has the 1696 ms peak, with 1241 ms of sender service including its own bytes. These later events are not identical packet replays.

**Separate three-game series at eight seats.** Ten prior and ten fresh link seeds on both protocols. Each version had 120 games, 80 rematches and 960 matching player views. All results came from new runs. The 12-round series, mixed tests, diagnostic repeats, desktop and faster controls are excluded from this table.

| Eight-player measurement | Original | Revised |
|---|---:|---:|
| Over 1000 ms, ten prior seeds on both protocols | 33 | 20 |
| Over 1000 ms, ten fresh seeds on both protocols | 43 | 38 |
| Over 1000 ms, V1 / V2 | 52 / 24 | 34 / 24 |
| All holds / holds over 1000 ms | 780 / 76 | 768 / 58 |
| Median / p95 / p99 / max in ms | 512 / 1120 / 1344 / 1952 | 512 / 1072 / 1248 / 1952 |
| Summed waiting in ms / stale commands | 447632 / 4434 | 431424 / 4360 |
| Application repeats / bytes | 132 / 900306 | 109 / 725546 |
| Before first receipt / bytes | 50 / 351820 | 30 / 221378 |
| All host bytes submitted | 1065031885 | 1065019676 |

Long holds fell 23.7% in this set. Link 1029005187 alone contributed 13 of the net 18 fewer. Total wait fell 3.6% and overall upload volume barely changed. The gain was specific to duplicate traffic during bursts. All nine deferred transfers in these 120 games received ACKs in the extra wait, avoiding a second send. Total V2 waiting went from 199712 to 200880 ms, well inside the noise threshold. Two final-round repairs reached the guest without a recorded return ACK on each revision, the same players and times on 1680491227 and 1849124131. Their results agreed and no tracked transfer remained active after teardown.

35 of 40 profiles matched exactly. No individual peak rose. On V1 link 2037570476 cumulative waiting increased from 16544 to 19552 ms with 13 more stale commands. On V2 link 23999399 it rose from 17648 to 19584 ms with one more long hold and nine fewer stale commands. On V1 of that seed, waiting fell from 19920 to 13072 ms and p95 spacing between accepted boards rose from 384 to 400 ms. The reduction in waiting on that link came with wider gaps between some board updates. The broad trial's slower V1 peak on 1426413281 disappeared when one-board repairs returned to their original retry schedule.

**Controls.** At 2 Mbps all 24 four- and eight-player profiles matched the archived starting revision exactly, 72 games with 432 agreeing views, seven holds over one second and a 1200 ms maximum. The 24 four-player profiles at 768 kbps and both desktop packet-size profiles matched every measurement archived for the starting code. Those controls cover 72 four-player games and six desktop simulations with 288 and 48 agreeing views. The sequence number changed from 989 to 1005 in the one-byte envelope observation. Both sends contained the identical 7113-byte serialized chunk. The final version retained the same 1488 ms worst hold and 39 long holds at four seats. No retry was deferred in any of these 50 control profiles.

**Mixed versions.** At 768 kbps with eight players, both directions of four representative profiles gave 24 games, 16 rematches and 192 of 192 matching views. Each matched the metrics of its host version running with guests of that same version. Only the updated host deferred retries. No change to the capability exchange was required. By 18:24 CET all 13 normal compatibility profiles matched on metrics, endpoints and trace summaries for 39 games and 156 views per version. A separate four-player mixed run passed on both protocols with either version as host, adding 12 games, eight rematches and 48 agreeing views. All 20 winner partitions, 84 succession cases per protocol and both refresh cases passed.

### N34 · P1 · The first repair can still sit behind an older board

Link 576490285, V2, eight players, round one, P7 at 80584 ms. The 1952 ms hold is unchanged. The reliable keyframe at 80923 ms was 1053 bytes and needed two transport retransmissions. The 9100-byte repair at 80984 ms had 797.833 ms of queued work before its own 94.792 ms of service. Link delay was 155 ms. Reliable order added a further 584 ms behind the keyframe. The repair itself needed no transport resend. It was never selected for the new delay.

Between 80000 and 80984 ms inclusive, the host submitted 140553 bytes against capacity of 94560, including 75194 bytes of intermediate updates. The next experiment should test whether fresh upload evidence during simultaneous preparations can thin intermediate updates earlier, using the existing `snapshot-pressure.js` controller. Measure board age and spacing, stale commands and holds on both protocols. Keep all required keyframes, reliable order, input fences, rematch state and host authority. Tier C proposal only, medium risk of older opponent boards. Repeat the Focus panel on both builds, then the full Eight and Fresh panels and check the age and gap distributions. No additional change to cadence is included.

**18:31–18:38 CET · Signal check.** The host started PREPARE for P6, P7 and P1 at 79672, 79928 and 79960 ms. At the third send, 414.094 ms was already queued. Five distinct guest pings in the last 1500 ms had reported boards sent 525, 573, 669, 669 and 685 ms before each ping reached the host. This includes the return path. These reports do not establish upload congestion on their own.

I reconstructed the service times of all 56116 host submissions on this profile to within 0.5 microseconds. Holding every other send time and size fixed, omitting alternating intermediate broadcasts from 79960 to 80984 would leave 383–394 ms ahead of the P7 repair depending on which half was omitted. This is queue arithmetic only. It cannot predict how actual gameplay, the loss sequence or the input pause would change.

I repeated six selected constrained profiles and two faster profiles with direct observation of the host's active preparations and received pings. All eight matched their earlier metrics, another 24 games and 192 agreeing views. Three near-simultaneous preparations with five board ages of at least 500 ms also occurred on V1 link 1571215516 with just 25.448 ms queued. Six such ages coincided with three preparations on a 2 Mbps link with 166.736 ms queued. Using this alone would risk unnecessary opponent update gaps. For the next experiment corroborate with the **trend** in board delay and bytes sent, and use both counterexamples as controls. See `data/backlog.txt`, `data/pulses.txt` and the read-only commands in the replay archive.

### N35 · P2 · Independent Rainbow Terraces test race

The first parallel run on the final multiplayer files had one failure at `tests/unit/rainbow-terraces-theme.test.js:1164`. All 75 tests in that file passed in three isolated runs. At 18:30 CET I used disposable copies of both the starting and revised sources to hold layout at the start of `resizeBreathing` until the test observed the new director. Both reproduced the exact empty seek list instead of the expected single clock value of 1.5000000000000027. Both passed without the hold. Both passed with the hold when a temporary extra wait for `theme.built` preceded the unchanged clock assertion.

The scene creates its director before awaiting the layout at `src/themes/rainbow-terraces/rainbow-terraces-theme.js:353`. Only later does it seek at line 367 and set `built` at line 372. The test can observe that intermediate state. This is a Tier A test-only follow-up with low risk. Wait for the new quality as well as a completed build in the affected tests, preserving every assertion. I left the unrelated test and theme unchanged. The archive's `bash check-rebuild.sh "$BEFORE"` and `bash check-rebuild.sh "$AFTER"` exercise normal, held and completed layouts independently of the suite.

### Verification and reproduction

Use the extracted `Serenity-Blocks-Overlap-2026-12-31.zip` beside source trees at the starting revision and `50da448d` with the pinned dependencies available. The archive includes summaries, the replay fixture, the observer, a Git bundle, both rejected variants and their separate diagnostics. No wall-clock speed claim or real Steam test. In the extracted directory run

```sh
sha256sum --check --quiet SHA256SUMS
python3 -B combined.py | diff -u data/summary.txt -
export BEFORE=/path/to/87c5a8b3 AFTER=/path/to/revision JOBS=2
for panel in Long Eight Fresh Four Desktop High; do
    bash final-match.sh "$panel" before
    bash final-match.sh "$panel" after
done
bash final-match.sh Focus
bash final-match.sh PriorHost
bash final-match.sh NewHost
bash additional.sh "$BEFORE" "$AFTER" recovery
bash additional.sh "$BEFORE" "$AFTER" mixed
```

Local checks ran with offline npm and the existing dependencies. Two memory-heavy files ran first on one worker. After a clock test failed in the first parallel run, I isolated its file and reran the other 1762. The three groups in the commands below are disjoint. The production build used an isolated copy with the same source, linked dependencies and assets. The tracked study was verified against its Git blob. Existing checkout output stayed untouched.

```sh
node_modules/.bin/vitest run --no-cache --maxWorkers=2 tests/unit/*resync*.test.js tests/unit/ffa-{download-join,join-syncpoint,garbage-recovery,snapshot-cadence}.test.js tests/unit/online-session-succession.test.js
node_modules/.bin/eslint src/core/multiplayer/ffa/resync-coordinator.js tests/unit/ffa-resync-transfer.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
npm run lint:ci
npm test -- --no-cache --maxWorkers=1 --reporter=dot tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --no-cache --maxWorkers=1 --reporter=dot tests/unit/rainbow-terraces-theme.test.js
npm test -- --no-cache --maxWorkers=3 --reporter=dot --exclude=tests/unit/rainbow-terraces-theme.test.js --exclude=tests/unit/high-coast-prepared-session.test.js --exclude=tests/unit/painted-ages-prepared-session.test.js
NODE_OPTIONS=--max-old-space-size=4096 npm run build
mkdir -p dist/playtests
git show HEAD:reports/gravity-bot-rebuild/blind-review.html > dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

- Targeted tests passed, with 52 transfer tests including 13 additions and 355 passing across 16 related files. Both edited JS files had no lint diagnostics. The project lint gate stayed at 31 errors with 2772 warnings and no fatal errors. Type checking and the ratchet passed, 259 checked files, 258 pinned, with the same existing unpinned `input-arrival-window.js`.
- Standard and Infinity at seed 8088 with 10800 ticks each and the cascade fixture matched all three previous replay records byte for byte. Architecture, lifecycle, boundaries (2689 modules and 10220 edges) and release gates passed. The performance budget self-test passed. Its steady-state comparison skipped because it has no committed captures. The offline checks do not cover a registry audit, physical input, GPU frame time or a packaged Steam game.
- **18:17–18:19 CET.** Independently ran the packaged Focus command on the final source, another nine games. The metrics, decisions, transfer records and ordered timing matched the original run byte for byte. The three profiles also matched the corresponding main comparison.
- **18:28–18:30 CET.** The clean production build completed in 97 s with 2491 transformed modules. Main JS 1256.88 kB, gzip 376.38 kB. Entry closure 3 chunks / 12 KB, main closure 4 chunks / 1250 KB. Eleven mixed-import advisories and a size warning for Shifting Sands at 1971.19 kB and Odyssey gameplay reveal at 2295.30 kB. Boot closure, IP strings and Pages validation all passed. Release checks warned of the missing production Steam AppID and privacy contact. No deployment.
- **18:44 CET.** The final three test groups passed all 1765 files. The two large prepared-session files passed two tests in 109.69 s. Rainbow Terraces passed 75 tests in isolation in 3.38 s on its third run. The remaining 1762 files passed 34205 tests in 821.23 s with three existing skips. Total 34282 passed and zero failures in the final groups. The earlier parallel run's failure is retained in N35 and the archive. The wider pilot had 34279 passes and the same three skips before the three additional boundary tests.
- **18:44:33 CET.** Committed and verified `50da448d` on the starting branch. The committed patch matched the reviewed three-file change byte for byte. The two report files were the only outstanding changes at that checkpoint. No push, merge or deployment. For rollback use `git revert 50da448d` on the branch under test.

## 31 December 2026 · Shared host upload follow-up

- Started 2026-12-31T12:05:46+01:00, Europe/Stockholm. No new deadline. Clean branch `codex/serenity-smoothness-2026-12-30` at `32fbf439548b9b12c54ae366653b54d91d4b5569`. Last verified code before this work `039dd485`.
- Finished locally at 13:51 CET. Verified code `e76914c1`. No open implementation or deadline. Next, isolate overlapping board repairs on the eight-player V1 trace and test real Steam delivery. No push or deployment.

### N32 · P1 · Missing round results and stalls with a saturated host

**Baseline.** Reproduced on the starting revision. A timed eight-player match uses game seed 11953, level 5, link 7434684, three two-minute games requested and a 768000 bit/s service limit. One sender queue charges each copy before impairment. Its first minute can serve 5760000 bytes. The local harness runs real game and transport logic on a simulated network. No physical Steam clients were involved.

- V1 submitted 11527782 bytes, including 10956585 board bytes, during the first minute. The queue just before its last submission that minute represented 60109.812 ms of work. The series hit the 220 s test limit. This timeout is wall time.
- V2 submitted 5744374 bytes that minute, but later all 105 result checks waited 2705.104–4046.885 ms before transmission. The host left without a confirmed winner. The next game did not start. Every check was already outside the 2000 ms window before delivery.
- `src/core/steam/steam-networking.js` measured local queue replacements. Once packets were accepted, the queue outside that process could continue to grow unseen. `src/core/multiplayer/ffa/result-confirmation.js` correctly requires timely confirmation. Changing who can publish a result or extending its timeout would leave the underlying delivery problem.
- Tier B, medium risk. Pace expendable intermediate board updates only in active rooms of at least four using local prediction. Every delta refers to a reliable keyframe. The encoder and transport now share the ordered seat check, so a change of seats, forced recovery or due full board still goes through. No new message, timer, negotiation bit, gameplay clock or change to authority.

### Decision log

- 12:06–12:19 CET. Ran the failing cases against an isolated copy. A first experiment also reduced board cadence on faster connections. Required stronger evidence across separate seats. Two seeds on each protocol then completed twelve games. These were preliminary trials.
- 12:21–12:25. Seven new tests failed on the starting version. Corrected a test instrument that counted queued deltas as delivered. Verified actual sends, queue cancellation and no change to the reliable baseline. A follow-up spy showed two discarded encodes on each protocol. Moved the decision before encoding. The two targeted files passed 46 tests including the JSON path.
- 12:26. Standard, deep Infinity and cascade verification matched the starting replay records. Architecture, type check, boundaries, theme lifecycle and release gates passed. Started stress comparisons.
- 12:37–12:44. The escalation trial completed another 60 constrained eight-player games with 480 agreeing results. Four faster controls needed attention. On 1846619011 the longest pause had increased from 848 to 1360 ms at 2 Mbps. Despite the queue staying below 50 ms, the Wi-Fi profile could produce three receipts of 509, 621 and 541 ms, sufficient to slow intermediate boards. A similar sequence had two slow endpoints and a third at 541 ms.
- 12:45–12:46. Required the extra guest to report at least 600 ms of delay for a moderate response. Preserved the severe response and the 500 ms release threshold. A separate fake-clock test failed with staggered reports at 810, 810 and 540 ms against the previous candidate. After the change 49 of 49 focused tests passed. Rechecked the four affected controls, now all measures matched with no pacing. Staged eight code, test and type coverage files. Queued full test, release and simulation checks.
- 12:46–12:54. The four-seat panel finished on the staged version. The initial lint ratchet and build passed. Boot closure, the Pages artifact with its additional study, and IP checks passed. Rechecked partitions, migrations and refresh. Started full Vitest with three workers.
- 12:54–13:00. Finished the constrained eight-seat panel, desktop-size sensitivity run and both 12-round sessions. Replayed the longest cases in the three-game panels with extra ordering diagnostics. Both recorded outcomes were identical. The full 2 Mbps panel matched the baseline. Continued mixed-version checks and full tests.

- 13:01–13:15. Traced repair deliveries and tried a delayed first retry in an isolated copy. Discarded the first trace because 1455 observer errors included request-only ACKs without a transfer ID. Filtered to transfer messages, checked every ID and repeated the run. Rejected the timing experiment after the wider comparison described under N33.
- 13:15–13:20. The first full run took 1268.83 s with three assertion failures and one worker exit. The cgroup OOM kill count rose by one. All 115 tests in the two failing files passed on the starting revision. In the candidate, a single quiet broadcast crossing a ping made an up-to-date guest appear 1000 ms behind. This held the first attack in a counter and two simultaneous clears during succession. Reproduced at the first broadcast after a quiet second. Two new tests failed before the correction. Count age as zero with fewer than two newer broadcast sequences. Repeated all 115 successfully and started the split full suite with the largest files run one at a time.
- 13:23. Rechecked 51 transport and cadence tests and 115 recovery and succession tests on the staged files. All passed. Scoped ESLint matched every original diagnostic.
- 13:28–13:36. Repeated all constrained four- and eight-player profiles on the quiet-host fix. All 44 matched the preceding candidate's metrics exactly. Both 12-round profiles and both desktop-packet profiles matched as well. The long V1 queue and per-transfer extracts were byte-identical.
- 13:41. The second part of the full suite finished. No new worker exits, failures or skipped tests in the complete split run.

- 13:42–13:51. Rechecked partitions, migrations, legacy clients and the complete 2 Mbps panel. The fixed version matched all earlier candidate records and lifecycle summaries on 72 network profiles across all five final panels. Static gates, replay digests and production checks passed. Verified code checkpoint `e76914c1` with only these two reports left to commit.

### N32 · Implementation and safeguards

- `src/core/multiplayer/ffa/presence.js` adds two optional values to the existing guest ping, the highest applied board sequence and migration epoch. Older guests supply no evidence. Spectators, small games, non-playing phases and the fixed-tick clock do not send these values. The host uses its own monotonic clock for both the broadcast time and receipt time. The measured age includes both network directions and any gap between a board arriving and the next ping.
- `src/core/multiplayer/ffa/snapshot-pressure.js` keeps 256 sequence and time pairs in a bounded 4096-byte typed array per active host. The state belongs to a weak map keyed by the game. A different round, epoch, session nonce or seat count gets a fresh window. Votes follow player objects. Ignore disconnected, missing or replaced seats and repeated, evicted or unknown sequences. The host assigns zero delay when fewer than two newer sequences exist, so a quiet board does not look congested. Guest clock values do not enter the calculation.
- A majority of remote seats must report recent delay. At 1 s the host can temporarily pause intermediate updates and keep the usual keyframe schedule. Moderate delay requires one extra seat at or above 600 ms plus either a majority at 750 ms or an earlier elevated sample. Escalating within one pulse requires four or more distinct reports under 500 ms old. Release in steps, with a 3100 ms expiry without fresh majority evidence. The policy cannot protect a room with too few updated guests or a link too slow even for the reliable traffic.
- `src/core/multiplayer/ffa/snapshot-codec.js` passes the hint on broadcasts only. `src/core/steam/steam-networking.js` respects the hint only in the intermediate binary path. It clears older queued updates there. `src/core/network/binary-encoding.js` owns the shared membership and order predicate. No skipped updates are used as bases. Full boards, forced refreshes, JSON broadcasts, commands, results and reliable repairs retain their existing handling.
- Added 13 tests in `tests/unit/ffa-snapshot-cadence.test.js` and `tests/unit/steam-networking-raw-snapshot-v2.test.js`. Added the new checked source to `ts-ratchet.json`. The held board still gets captured and digested. The avoided work is encoding, delivery and queueing. In a matched preliminary comparison moving the check ahead of the encoder avoided 25377 encodes and 6987773 encoded bytes, with the same delivered results. This measures local encoding work. No change to assets, shaders, quality settings, physics, RNG, saved data, packet authority or protocol selection.

### Final simulation evidence

Cloud Linux x64, AMD EPYC 9V45, four CPU quota, Node 24.22.3. Local actors with separate game and networking state, deterministic greedy input, 16 ms steps, two-minute time limit, successive game seeds spaced by 7919. Profile 4 uses four seats, initial level 1 and game seed 517564. Profile 7 uses eight seats, initial level 5 and game seed 11953. The Wi-Fi profile adds 80–240 ms latency, 8% loss, 5% bursts of three, 2% duplication and 15% reordering. The packet model includes simulated reliable retransmission. It does not model real Steam congestion control.

**Eight seats, 768 kbps.** Link 7434684, three games on each protocol. Each run ended with 24 matching results and two rematches. Both previously failed series are excluded from before/after freeze statistics.

| Measurement | Original | Revised |
|---|---:|---:|
| V1 host bytes submitted in first minute | 11527782 | 4735480 (−58.9%) |
| V1 board bytes that minute | 10956585 | 4090855 |
| V1 queued ms just before the last submission that minute | 60109.812 | 0 |
| V2 host bytes submitted in first minute | 5744374 | 4214452 (−26.6%) |
| V2 queued ms just before the last submission that minute | 1353.125 | 0 |
| V2 maximum queue time before a winner check | 4046.885 ms | 163.927 ms |
| V2 winner checks | 105 without a result | 21 across three finished games |

Ten links run on both protocols gave 60 games, 40 rematches, 480 out of 480 matching result views. Worst queue in front of a result check 743.094 ms. 372 waits with 33 over 1 s, median 496 ms, p95 1136 ms and p99 1440 ms. Worst V1 1472 ms and V2 1744 ms. The host requested pacing on 123506 broadcasts. Guests still logged 2107 stale-placement rejections. Median across links of p95 accepted update gaps was 400 ms for V1 and 304 ms for V2. The desktop packet-size sensitivity test reran 7434684, promoted 112 V1 board packets to reliable and zero V2 packets. All 48 views matched across six games. Maximum waits 1424 and 1744 ms respectively. This is a mock with the Electron size rule.

**Four seats, 768 kbps.** Matched 12 links per protocol, three games per link. Both builds completed 72 games with 48 rematches and all 288 results matching. Active waits exclude periods in which the player could not have moved anyway. All times below are simulated milliseconds.

| Measure | Starting version | Revised version |
|---|---:|---:|
| Active holds / over 1000 ms | 1065 / 72 | 1054 / 39 |
| Median / p95 / p99 | 496 / 1056 / 1488 | 480 / 928 / 1168 |
| Largest hold / maximum sender queue | 2112 / 1671.51 | 1488 / 1247.396 |
| Active wait summed across players | 590336 | 545680 |
| V1 over 1000 ms / total wait | 64 / 350640 | 30 / 306336 |
| V2 over 1000 ms / total wait | 8 / 239696 | 9 / 239344 |
| V1 median link peak / p95 board gap | 1376 / 192 | 1192 / 208 |
| V1 median of p95 board age | 509 | 477 |
| V2 median link peak / p95 board gap | 904 / 192 | 1024 / 192 |
| Stale-placement commands | 54 | 34 |

Across the sample, holds over one second fell 45.8%, the maximum fell 29.5% and p99 fell 21.5%. The 7.6% aggregate wait difference is too small to treat as a general speed improvement. For the default V1, total wait fell 12.6% and the median link peak fell 13.4%. On V1 link 1653663374 the maximum fell from 2112 to 1120 ms and the p95 board gap rose from 192 to 224 ms. The results are mixed. Across both protocols 11 link peaks fell, one was unchanged and 12 rose. V2 link 1765369633 rose from 768 to 1312 ms despite zero paced broadcasts. Guest ping size can shift delivery timestamps and changed packet counts can change later loss draws. A matched seed does not guarantee identical late-game inputs. Per-link maxima are noisy.

**Faster controls.** 2 Mbps, 24 matched profiles across both protocols and player counts, 72 games, 48 rematches and 432 matching views on each version. The final program requested zero holds on intermediate boards. Every stored baseline metric matched, including host uploads, observed board gaps, age, 633 waits, seven over 1 s, 259600 ms total, 1200 ms maximum and 1086 stale-placement rejections. This comparison does not imply byte-identical guest pings.

**Long session.** Link 7434684, 12 rounds per protocol at 768 kbps. 24 games, 22 rematches and 192 of 192 matching views. 179 holds, 29 over a second, p99 1920 ms, maximum 2080 ms on V1 and 1792 ms on V2. All 16 actors shut down with zero active timers, pieces, handlers, seats, input queues and recovery work in the tracked counters. Post-round subscription counts stayed at 41 per actor. Pooled pieces were returned and 62071 reuse and release pairs matched. Disposed objects still referenced up to six input history entries. Heap and GPU lifetimes require separate checks.

**Compatibility.** All 20 winner partitions, 84 host migrations on each protocol and two refresh tests passed. In a separate comparison of two-, four- and eight-player games, 13 profiles matched every recorded metric, endpoint and event summary (39 games and 156 result views per revision). Both directions of a mixed-version four-player session on 946123191 passed with both protocols, 12 games, eight rematches and 48 agreeing views.

At 768 kbps, mixed four-player sessions on 1653663374 and 77852434 completed another 24 games with 16 rematches and 96 matching views. With the new host and all old guests every recorded measure matched the old build, including a 2112 ms maximum pause. With the older host and new guests the maximum was 1664 ms. Neither group activated pacing. Enough guests and the host must update for the eight-player upload protection to work. Spectators and a room with only some updated guests need further coverage at this limit.

### N33 · P1 · Remaining recovery delays

1. V1, 7434684, round 8, P5 at 948272 ms. The 2080 ms hold included a repair sent at 948480 ms with 1396 ms sender service including its own bytes and 470 ms of link delay including a retry. The upload had already stopped sending intermediate boards. From 944000 through 945999 ms the host submitted 306848 bytes for 192000 bytes of capacity. Of those bytes, 141400 were reliable full boards and 138252 were repair chunks. At 946176 ms the queue reached about two seconds. Multiple guests required recovery together.
2. V2, 7434684, round 3, P4 at 352440 ms. A 1744 ms pause included 833 ms of ordering delay on the first READY behind an input batch at 352296 ms with three retries. A second READY met the same ordering constraint. The repair took 704 ms including 87 ms behind a line clear. Preserve the input fence even if a future design changes delivery.
3. V1, 77852434, four seats, round 1, P1 at 61256 ms. The 1488 ms pause included 926 ms of sender service for the repair and 113 ms behind an earlier line clear. No loss on that first repair.
4. Confirmed repeats in `tickResyncTransfer` in `src/core/multiplayer/ffa/resync-coordinator.js`. Matched transfer IDs, indices, first receipt and returning ACK. In the V1 long session 100 distinct chunks accounted for 137 sends. The 37 repeats cost 331403 bytes. Of those, 24 repeats (227330 bytes) were already sent before the first copy arrived. Ten transfers starting between 944000 and 950999 ms generated 27 sends, with 15 repeats (148698 bytes) before first receipt. P5's sends occurred at 948480, 949380, 949980 and 950580 ms. The first arrived at 950352, the acknowledgement returned at 950800. The two early retries were added to an already congested queue.

**Rejected timing experiment.** In a disposable copy of the pacing candidate before the quiet-host correction, I moved one 300 ms interval from the last retry wait to the first on slow handshakes for single compressed chunks. Kept the expiry, retry count and input barrier. V1 link 7434684 over 12 rounds improved from a 2080 to a 1552 ms peak and from 22 to 11 pauses over one second. Repeats before first receipt went from 24 (227330 bytes) to six (45223 bytes). Across the 20 constrained eight-player profiles pauses over one second went from 33 to 19. One seed, 1029005187, explained 13 of the net 14. Total waiting fell only 5.1% (205616 to 195072 ms), stale commands rose from 2107 to 2153. On V1 link 1665846024 peak delay went from 656 to 1472 ms, total wait from 4640 to 10224 ms and stale commands from 101 to 187. No retry change was retained. The next experiment should use measured overlap of repairs and verify isolated packet loss separately. Preserve the cutoff, retry cap and input order. Confirm the real Steam queue behavior on hardware.

### Verification and reproduction

The archived simulation driver uses the previous phone kit and adds an observer for applied sequence ages and gaps. With the two source trees and installed dependencies available, extract `Serenity-Blocks-Upload-2026-12-31.zip`. In that directory set BEFORE to the base checkout and AFTER to the revised checkout. Use `JOBS=1` on a slow CPU. A per-case timeout is an incomplete run.

```sh
export BEFORE=/path/to/original AFTER=/path/to/revised JOBS=2
bash panel.sh "$BEFORE" "$BEFORE" failure-v1 768000
bash panel.sh "$BEFORE" "$BEFORE" failure-v2 768000
bash panel.sh "$BEFORE" "$AFTER" critical 768000
for tree in "$BEFORE" "$AFTER"; do
    bash panel.sh "$BEFORE" "$tree" limited-four 768000
    bash panel.sh "$BEFORE" "$tree" control 2000000
done
DESKTOP=yes bash panel.sh "$BEFORE" "$AFTER" pair 768000
SERIES=12 TRANSFERS=yes bash panel.sh "$BEFORE" "$AFTER" pair 768000
ORDERS=yes bash panel.sh "$BEFORE" "$AFTER" details 768000
bash additional.sh "$BEFORE" "$AFTER" recovery
bash additional.sh "$BEFORE" "$AFTER" mixed
bash panel.sh "$BEFORE" "$BEFORE" mixed-limited 768000 "$AFTER"
bash panel.sh "$BEFORE" "$AFTER" mixed-limited 768000 "$BEFORE"
python3 -B summary.py
```

The first two commands reproduce the old failures and are expected to return nonzero. Use `inspect-overload.py` on their result directories. For complete results use `table.py` and `explain.py`. Use `burst.py` on the long series and `transfers.py` on the transfer observer. See the archive README for arguments. The baseline comparisons combined smaller case lists with the same profiles as the final panel. Earlier partial trials and diagnostic repetitions are excluded from final counts.

Local project checks used the following commands. The suite ran in the checkout. The build used isolated copies of the checked source and the pinned dependencies to leave existing output intact.

```sh
node_modules/.bin/vitest run --no-cache --maxWorkers=2 tests/unit/ffa-snapshot-cadence.test.js tests/unit/steam-networking-raw-snapshot-v2.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/ffa-garbage-recovery.test.js tests/unit/online-session-succession.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
npm run lint:ci
npm test -- --no-cache --maxWorkers=1 --reporter=dot tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --no-cache --maxWorkers=3 --reporter=dot --exclude=tests/unit/high-coast-prepared-session.test.js --exclude=tests/unit/painted-ages-prepared-session.test.js
NODE_OPTIONS=--max-old-space-size=4096 npm run build
mkdir -p dist/playtests
git show HEAD:reports/gravity-bot-rebuild/blind-review.html > dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

- Type, architecture, lifecycle and release gates passed. No dependency violations in 2689 modules and 10219 dependencies. TS coverage 259 checked files, pinned 258. The existing `input-arrival-window.js` remains unpinned. Lint matched its existing allowance of 31 errors with 2772 warnings and no fatal errors. A separate ESLint comparison of every changed JS file matched each previous diagnostic by message, rule and severity, including seven formatting errors in the pre-existing cadence tests and two line-length warnings in the transport.
- Standard and Infinity at seed 8088 for 10800 ticks each and the cascade fixture matched all three archived replay records byte for byte. Budget self-tests passed. Steady-state performance comparisons were skipped by the gate because no committed captures were available.
- All 1765 test files passed on the revised source. The two high-memory tests passed in 139.53 s. The remaining 1763 files passed in 1299.36 s with 34267 passing and three existing skips. Combined total 34269 passing, 13 more than the starting version's recorded suite. The first run's three assertion failures and one worker exit are accounted for in the decision log above.
- Vite transformed 2491 modules. Final build command 192 s during concurrent simulations. Entry static closure 12 KB and main closure 1250 KB. Main chunk 1256.88 kB, 376.38 kB gzip. Eleven mixed-import warnings and the large-chunk warning remain. IP, boot closure and Pages artifact checks passed including the tracked opponent study. The first staging attempt lacked the study in the sparse working tree. Took it from the exact tracked Git blob and verified its hash in the isolated build. No downloads or modifications to the existing build output. No registry audit, live Steam, packaged client, GPU or physical input verification. No change to network dependencies.
- For manual validation and revert details see the newest section of [the handoff](OVERNIGHT_HANDOFF_REPORT.md).

## 31 December 2026 · Multiplayer recovery follow-up

- Started 2026-12-31T09:12:14+01:00, Europe/Stockholm, on the clean branch `codex/serenity-smoothness-2026-12-30` at `0994a9b29748903611ab29b920b9d04658d39e52`. The overnight session had ended. No publication or changes to protocol selection, timing, visuals, dependencies or saved data.
- Phase complete at 11:30 CET. Last verified code commit `039dd485`. Local verification complete. No new deadline. Next priority is host upload saturation and result publication in extreme eight-player games. Verify Steam delivery before changing traffic policy.

### Session history

- 09:12–09:18. Reproduced N30 on the starting revision and reduced it to a real guest session in `tests/unit/online-session-crossed-garbage.test.js`. Added one positive case and thirteen altered-evidence cases. Verified the new counter correction on the same connection. Started full checks.
- 09:18–09:23. Reproduced N31, including the new attack in the first of two snapshots received in the same step. Eleven new tests. The original guest requested recovery. The trial verified the pending taps and retained the green row. Baseline and candidate source copies were isolated for comparison.
- 09:23–09:31. Strict reserved V1 replay completed 48 of 48 connections. The first production build was killed under memory pressure when a type check and full test suite were concurrent. Retried with only light concurrent work. Reproduced N27 and N28 independently. Observed the desktop unreliable size threshold on the recorded queue.
- 09:47. Verified N30 commit `145838d1` after 34213 tests, the three existing skips and all static and build checks. Production build retry passed. Staged diff and source hashes matched. Integrated the matching N31 trial.
- 09:48–10:03. Measured the binary comparator and tested the Counter case in separate source copies. Added sixteen negative cases and a second-drop assertion to a positive regression that originally requested recovery. The first prototype missed the host's internal piece order. Both the strict host observer and a separate unit test caught that. Stored the authoritative order and passed both unchanged checks.
- 10:03–10:17. Rechecked 20 partitions, 168 migrations, two refresh cases. The first mixed comparison failed during V2 setup. A symlinked test helper imported a second instance of the transport, so the protocol spy never applied. Rebuilt the control with private helpers. Verified 243 source and helper blobs including package metadata against `0994a9b2` via `git ls-tree`. Git archive was unavailable offline. The original strict counter failure and both changed connections reproduced again, and the fresh four- and eight-player packet and queue traces matched exactly. Repeated the full mixed comparison with the isolated helpers. All 12 mixed games and eight rematches passed in both host directions.
- 10:15. Verified N31 commit `274e77c5` after the 160 main and 96 reserved profiles, 34224 tests and the build. Selected redundant JSON work for the next comparison. Launched the 12-round profile series against the combined source.
- 10:17–10:38. One of the four Vitest workers was lost under memory pressure at 1764 of 1765 files. Reran the whole suite on three workers. The endurance run finished all 12 profiles after resuming the interrupted batch. Rechecked the Counter cases on a second set of eight profiles.
- 10:38–10:53. Finished clean run and production build. Verified CPU commit `6e8afb2d` at 10:52. Reviewed and staged N28. Matched all six source and test file hashes to the combined comparison build. Began full N28 checks. Ran the saturated V1 comparison to its original timeout on both versions.
- 10:53–11:03. Static checks passed. Rechecked the queue, compatibility and the three affected V1 links against the actual working tree. All 270 tests in the two edited test files passed together. Reproduced the V2 result failure in the extreme 8-seat case on both builds. Compared two adapter experiments. No production transport changes.
- 11:03–11:11. Checked another independently chosen eight-player seed. The first combined run had 34255 passing, three skips and one failure at the match compatibility source pin. Reviewed the exact input file and the pin's update policy.
- 11:11–11:30. Recorded the reviewed source digest and kept match version 19. All five focused compatibility tests passed. Repeated the full suite and the build, including mixed Counter replays with each host version. Committed N28 as `039dd485`. All commits local.

### Evidence

| ID | Subsystem and files | Evidence and impact | Tier and risk | Action and result |
|---|---|---|---|---|
| N30 | P1 statistics, `src/core/multiplayer/ffa/late-garbage.js` and `interrupted-clear.js` | On V1 link 1333584848 P1 in game 2 consumed attacks 95 and 96 on opposite sides of the lock. At placement 81 both scored 21325 with 51 lines. The guest had 33 singles and 7 doubles. The host had 31 and 8. | A, moderate | Record the counts at the single-line lock. Prove the host double with an independent resolve and next spawn before regrouping two singles. At 184672 ms snapshot 4853 supplied proof. Strict placement 103 at 196896 ms changed from 39/8 to 37/9, matching the host. |
| N31 | P1 row survival, `src/core/multiplayer/ffa/late-garbage.js` | On link 1302596354 P3, attack 61 (green) and 62 (red) shared a hole. Ack 559 still had a left rotation, a right move and a hard drop outstanding. Ack 562 followed in the same step. The guest needed the green row after the red one cleared. | A, moderate | Recreate the pending actions without kicks on a detached board, prove the first settle, then require the exact acknowledged well and next piece. P3 retains 61 on placement 138 at 120840 ms. The previous wait at 121560 ms included 939 ms behind a separate reliable message. |

### Default and opt-in transport replays

Simulated four-seat timed games with deterministic greedy input, 16 ms steps, 80–240 ms delay, 8% loss, bursts, duplication, reordering and 2 Mbps sender service. Three two-minute games per link. The primary panel used 160 seeds on V1. Reserved used the same 48 other seeds on V1 and V2. Simulated input unavailable to an otherwise playable seat is summed across players. This excludes time with no usable piece. All 256 updated profiles ran here with the strict observer. Before values come from the retained `0994a9b2` observations. Both changed connections and the previously failing strict case were separately rerun on the verified control. The protocol experiment uses a separate model.

| Profile | Total wait in ms | Holds over 1000 ms | Peak in ms | Stale commands |
|---|---:|---:|---:|---:|
| Main V1 | 2395344 → 2391888 | 50 → 50 | 1312 → 1312 | 170 → 163 |
| Reserved V1 | 742624 → 742912 | 25 → 23 | 1696 → 1376 | 56 → 57 |
| V1 combined | 3137968 → 3134800 | 75 → 73 | 1696 → 1376 | 226 → 220 |
| Reserved V2 | 725088 → 725088 | 25 → 25 | 1440 → 1440 | 76 → 76 |

- V1 624 games, 2496 agreeing player results. Holds 7263 → 7255. Median, p95 and p99 were unchanged at 400, 768 and 1008 ms. Total waiting decreased by 3168 ms or 0.10%, within variation. 58 of the updated V1 links had at least one interruption over a second. V2 144 games, 576 agreeing results. No remaining timers after the 20-second check in either panel. One flash in the primary panel ended without a completed comparison. All 758 completed V1 flash comparisons and 473 V1 lift comparisons matched. The independent piece-order witness matched all four V1 same-hole repairs. V2 completed 162 and 110 flash and lift checks respectively.
- V1 link 3334106 also exercised the new shared-hole path. P1, game 1, life 2, placement 141. Active wait 15296 → 11840, peak 848 → 720 ms and late inputs 7 → 0. On 1302596354, 17536 → 17824 ms, peak 1696 → 912 ms and late 0 → 1. Both pauses over a second disappeared there but more short waits were observed. One correction can alter subsequent input and packet draws. No general reduction in latency is inferred.
- Across V1, 143 of the 220 stale commands were moves, 75 drops and two rotations. At send time 207 still aimed at the host's current placement and 13 were already behind. In 180 cases the trace showed a change in host placement before rejection. Also observed 162 expired commands. Preserve admission. Compare the last grounded frame with the first actual arrival before changing fast copies.
- N30 on 1333584848. At matching player, round, life, placement, lines and score, 68 of 2191 sampled records differed in the line buckets before and two afterward. Those other samples are still open. Same 17472 total active ms, 880 ms peak and 26285446 uploaded bytes in each run. The guard corrects a verified grouping without changing line count, score, board identity, RNG cursor or controls. Equal totals alone do not authorize a change.

### Counter and bandwidth

| ID | Subsystem and files | Evidence and impact | Tier and risk | Action and result |
|---|---|---|---|---|
| N28 | P1 Counter, `src/core/multiplayer/ffa/garbage-insert.js`, `late-garbage.js` | On V2 link 1007042787 P2 in round one, the guest canceled P3's two yellow rows 15 and H0's red row 16 at 48800 ms. At 48992 ms the host inserted them. The real clear report reached the host after insertion. By 49176 ms the guest had already dropped O. | A, moderate | Keep a whole known cancellation only when the guest has excess lines to send. Prove the host's uncancelled reply, lock 54, masks, colors and both sides of the subsequent drop. Store the proven host order. Require a second complete board with the actual drop ACK. |
| N27 | P1 sender backlog, `electron/p2p-packet-codec.js`, `src/core/network/network-impairment.js` | V1 link 1653663374 at 768 kbps. First reply queued 1303.917 ms, 10069 bytes to send. The earlier simulator missed desktop send-type promotion. | C for any policy change | Used the production send-type selector in a separate replay. Queue observations below. No transport change. |
| N3 | P1 late moves, `src/core/multiplayer/ffa-input-batching.js` | In the changed connection P2 sent move 380 in game 2 at 214624 ms, still on J 96. The host advanced to L 97 at 214736. It rejected the move at 214768. | C for timing or admission changes | The move would have affected the next piece. Preserve rejection. Measure the opportunity before lock separately from moves already sent too late. |
| F04 | P2 CPU, `src/core/network/binary-encoding.js` | Same-length queues were fully serialized to JSON twice per comparison. Non-wire metadata inflated the work. | A, low | Compare the fields written by the binary codec in row order. All 14 single-field changes were visible on decode. |

#### Host insertion during a counter

Before the repair, the host and guest agreed on placement 56, 14245 points, 29 lines, next deal and the top seven occupied row masks. The three extra rows all had the same hole. The guest had already placed O with inputs 233–235. The host confirmed the original clear as attack 17 with four masks and zero cancellations. Snapshot 1269 showed O after move 233, including all three inserted rows. Snapshot 1272 at 49272 ms confirmed 235 and the following J. The prior game asked for recovery at 49816 ms. The candidate had a fully verified board before that request.

A trial initially matched occupied cells, scores and future deal but put O before the garbage rows in the locked-piece list. A stricter observer comparing ordered piece identities, positions, types, shapes and colors rejected it. A regression test reproduced the different order. Keeping the replayed host order passed the unchanged observer on P2's placement 56. This check compares complete boards and the reported clear, never the number of matching hole masks alone. Unknown or partial cancellations, duplicate replies, changed actions, lives, mismatched previews and unacknowledged drops still use normal host recovery.

The matched Counter sample ran eight profiles on each revision, 24 games and 84 views each. One profile changed. On it, active wait fell 63216 → 58832 ms and peak 1296 → 944 ms. Over one second 3 → 0. Across the eight, 357872 → 353488 ms (−1.2%, noise), 9 → 6 over one second, 922 → 920 stale commands. Nine aligned cancellation cases with host insertion remained in the new trajectories, five with a subsequent zero-cancel notice. A notice alone is insufficient to apply rows. The updated simulation also checked the host’s piece order.

#### Transfer time and the desktop size threshold

At 768000 bits/s the default V1 connection 1653663374 reproduced 2112 ms, with 35664 active ms summed over three games. Between the last empty host queue at 236371 ms and the first repair at 242240 ms, 663 packets accounted for 688600 bytes. At 96 bytes/ms this leaves 1303.917 ms outstanding. The 10069-byte repair adds 104.89 ms in service. Raw bodies of 456 deltas totaled 228117 bytes, base64 expansion 76623 and envelope fields 171387 for 476127 in all. The 69 full snapshots added 127998. Of those 456 deltas, 162 exceeded 1200 bytes.

The default impairment model charges packet size but does not call the desktop send-type selector. For the separate experiment `wire-study.py` copied the actual `resolveP2PSendType` function's module into the test fixture. It modeled promoted packets as ordered and reliable while keeping the sender budget. On the V1 link 993 snapshots were promoted over three games. Peak fell to 1152 ms. The corresponding V2 replay promoted 15 and peaked at 736 ms. Across the four links on both protocols (24 games) the ordinary model had 212736 active ms, 33 pauses over one second and a 2112 ms peak. With promotion the simulation had 187840 active ms, 17 such pauses and a 1632 ms peak. Changed loss draws and input paths make this a sensitivity study. It does not show a real-world latency saving. Preserve the protocol default, reliable repairs, acknowledgements and admission gates.

#### Queue encoding

The matched four-seat 768 kbps and eight-seat 2 Mbps traces contained 35444 and 75608 player deltas. Of 6689 pairs with a nonempty queue on either side, 3744 had the same nonzero length. The previous encoder made 7488 JSON serializations producing 7771222 characters. The replacement made zero. In isolated re-encoding of the queue comparisons, holding the other player fields constant, all emitted bytes matched, including the original recorded queue flag. Another 20000 seeded comparisons (1592602881) matched 3295819 bytes across changed order, deletions, additions, replacements, missing fields and null entries.

Node, single thread, forced GC before each sample, three warm-ups then eight alternating pairs of nine repetitions on CPU 4. Median process CPU per 6689 nonempty pairs 20.56 → 1.48 ms (−92.8%). Ranges 16.94–43.41 and 0.85–1.86 ms. Median elapsed 24.30 → 1.50 ms. Shared CPU load varied. The measurements cover isolated comparisons over entire traces. Frame cost was not measured. The queue change alone does not reduce bytes sent for valid identical state.

### Additional stress and release limits

**N28 · Fresh cases.** Four additional link seeds chosen before the comparison (1751460457, 1567864775, 1600022921, 1812779260) each ran with both protocols. Each revision produced 96 agreeing views from 24 games. All eight profiles had identical metrics, including 517200 ms total, 1148 holds, 20 over one second, four stale inputs and no remaining timers. The longest pause was **1520 ms on both**. V2, 1812779260, P2, game 3, placement 47, sequence 193 at 306120 ms. The first ready message took 873 ms with two retries. The next spent 410 ms waiting for it. The repair sent at 307000 took 638 ms, including one retry and 193 ms of ordering delay. P2 acknowledged at 307640. See `data/extra-peak.json`. Follow up by measuring the earliest authenticated ready signal at the host. A duplicate cannot be allowed to release a different input barrier.

**N32 · P1 · Eight players, severely constrained upload.** This remains a release risk. Wi-Fi profile 7, link 7434684, seed 11953, level 5, time goal two minutes, three games requested, 768000 bits/s. The impairment harness charges each copy to a sender queue before loss. This test assumes all outgoing copies enter that queue. It cannot determine the Steam client's native backlog, loss of obsolete updates or actual retry policy.

- V1. Both versions hit the fixture's 220-second wall limit. No complete game series. Host packets matched exactly for the first 60 simulated seconds, starting at 6219 ms. 14471 submissions totaling 11527782 bytes, service capacity 5760000 bytes. State updates alone were 10956585 bytes (95.0%), of which 8410177 were intermediate deltas. Backlog immediately before the final packet in that interval was 60109.812 ms. This queue estimate does not measure a player freeze. `src/core/steam/steam-networking.js` wraps each V1 binary state with base64, ACKs, generation and digest. Preserve these guarantees. Reducing the CPU spent comparing the garbage queue cannot resolve this bandwidth deficit.
- V2. Same seed and limit. Both revisions failed to start game two. Their entire 32282-entry host traces matched. In the first minute 5744374 bytes were submitted, with 1353 ms of queued work before the last submission. When the game reached its result, all 105 result checks waited 2705–4047 ms before transmission. The host submitted 1411815 bytes during confirmation, including 634032 bytes on channel 1. No match end was sent. At 140000 ms the host sent seven removal messages.
- `src/core/multiplayer/ffa/result-confirmation.js` requires fresh replies before either phase of result publication. `src/core/network/host-migration.js` sets 2000 ms per exchange and 15000 ms overall. In this replay even the shortest queue exceeded the per-exchange limit. `src/core/multiplayer/ffa/presence.js` retires the host after confirmation expires. This is a failure to publish a result, distinct from a disputed winner. Protect the two checks and the roster. All standard partition cases passed.
- Tier C experiment, separate from the source. In the harness only, after two seconds of waiting for result verification, withhold only unreliable intermediate deltas. Keep full keyframes, inputs, voting, retries and every original assertion. 1484 sends were withheld. The first check was still at 124651, the match end went out at 134040 and a result commit at 134768 ms. The scripted first vote was at 134608. The round index still failed. Starting at the first check in the test adapter held 3603 intermediate sends. The host committed at 133096 ms. All 24 results agreed over three games and two rematches, but 51 of 62 holds exceeded one second with a 6544 ms peak.
- On a new V2 seed 1029005187 from `random.Random(311220261104).randrange(1000000000,1900000000)`, the current game sent 35 match-end messages but no result commit. It also missed game two. With the immediate experiment the first commit was at 129000 ms. 1778 withheld, all 24 views agreed, 35 of 48 holds over one second with a 4608 ms peak. On both seeds the measured submission prefix matched through the first check. Use `LINK_SEED=1029005187` with `overload-v2` and `result-early` for this additional pair. No tests were relaxed. The trial withholds deltas even from healthy peers, risks older views during a handover and still leaves severe interruptions during play. Keep it out of the game pending targeted checks. Next compare sender queue age and pending snapshot replacements on live hardware. A trial should preserve every reliable keyframe and must pass the original result, rematch, partition and migration checks.

**Endurance and compatibility.** The 12-round series used six scenarios per protocol at 2 Mbps, including eight seats on 7434684. The outer command limit interrupted the batch after nine profiles. Kept only complete records and reran the other three. All 144 games completed with 132 rematches. All 720 observer results matched the host. Against the prior archive, 340000 active ms, 1001 holds, 1104 ms peak and 3675 stale commands were unchanged. Across 60 clients, post-round handler counts held at 41. The piece pool retained 40 entries and 228684 pieces were reused and released. Three timers remained immediately after cleanup and zero after the 20-second check. No active pieces, seats, owned handlers, queues or active timers survived shutdown. These counters do not measure retained GPU memory.

- 20 winner partitions, 168 host migrations and two refresh cases passed. Both protocols with both old and new hosts passed 12 mixed games, eight rematches and 48 result comparisons. Inputs and payload format are unchanged.
- The portable compatibility check compared 200000 board-history decisions over 20 seeds, 16000 generated blind boards and 9382 received snapshots (4651 four-seat and 4731 eight-seat). All 47060 opponent restorations matched. Its first operation-count run mistakenly used the starting revision as the historical positive control for an optimization already present. Both ordinary runs measured zero. Reran the unmodified counter against the file from the parent of `1db94b4e`, verifying the control file by Git blob ID. The historical control made 951892 and 775968 checks per marker. Both this session's versions made zero. This confirms preservation of a prior improvement.

### Verification record

Linux x64, AMD EPYC 9V45, four CPU quota, 16 GiB, Node 24.22.3, npm 11.19.1, offline. The starting suite and entry size in the handoff use the previous verified report at `0994a9b2`. New results below are local runs. Production builds used disposable source copies with the checkout's dependencies and assets. The source trees were compared after the build. No live Steam, packaged Electron, hardware rendering, audio or controller test.

| Code | Full suite passing | Suite duration | Vite build |
|---|---:|---:|---:|
| `145838d1` | 34213 | 1648.71 s | 75 s |
| `274e77c5` | 34224 | 1584.62 s | 76 s |
| `6e8afb2d` | 34239 | 1008.69 s | 75 s |
| `039dd485` | 34256 | 1039.53 s | 73 s |

All four successful runs covered 1765 files. Three existing skips in each. Durations reflect different worker counts and concurrent probes. Do not compare them as performance measurements. The full 208 V1 and 48 V2 panel used the source for `274e77c5`. The two later changes had separate byte and cancellation tests. Replaying all three affected V1 links against the final source reproduced the panel's metrics, endpoints and trace summaries exactly. Console results from the combined candidate use the same hashes as the committed code. The independent Counter and endurance checks used this combined source. Only the source pin and its comment changed after these tests.

**Compatibility decision.** The source digest in `tests/unit/match-compatibility.test.js` covers the entire `garbage-insert.js`, including local bookkeeping and a diagnostic log line. The first N28 run failed just this assertion after 1094.12 s. The only modified file on its rules list was `garbage-insert.js`. Its `predictLocalCounter` returns immediately for hosts. It still calls the same cancellation function once with the same arguments. A guest may now retain a copy after that call to compare with later host boards. Old guests continue through normal recovery. Host rules, serialized fields, body and protocol versions, sidecar fields, and the hand-calculated rules fixtures are unchanged. Following the compatibility test's policy, updated only the source pin from `0cb630de4c67aa0c` to `e493c3ad63f03c43` with that justification. Version 19 and every assertion stay in place.

The additional `counter-mixed` replay ran 1007042787 in each host direction on each protocol. All 12 games, eight rematches and 48 views passed. Every metric, endpoint count and trace summary matched the appropriate guest-only replay. On V1 both directions peaked at 1216 ms. On V2 the original host with updated guests peaked at 944 ms and the updated host with original guests at 1296 ms.

- Standard and Infinity, seed 8088, 10800 ticks each, plus cascade. All three SHA-256 digests matched the unchanged source. Exact results in `data/replays.jsonl`. Final Vite 2490 modules, 1250 / 12 KB main and entry closures. Main asset 1,256.88 kB, 376.37 kB gzip. Mixed import and chunk warnings remain.
- Type checks and CI gates passed. Scoped ESLint zero errors and warnings. Overall lint 31 pre-existing errors against baseline 31, 2772 warnings, zero fatal. Type coverage 258 files against 257 recorded, `src/core/validation/input-arrival-window.js` still unpinned. No baseline edits. The Odyssey budget check skipped steady-state performance due to absent committed measurements. Steam release AppID and privacy contact remain unset. Architecture checks, dependency boundaries, theme lifecycle scan, boot closure, IP strings and Pages artifact passed. The lifecycle check is static.
- Recovery. Use `git log -1 --oneline` for the latest checkpoint and `git log -1 --oneline -- src tests` for the last source change. No changes reverted. The incremental bundle and standalone runner in `Serenity-Blocks-Phone-2026-12-31.zip` use the starting SHA above. Verify the archive with `sha256sum --check --quiet SHA256SUMS` and `python3 check.py | diff -u data/summary.txt -`.

#### Local commands

Run the following from the game checkout with dependencies already installed. An isolated build directory protects any pre-existing output.

```sh
npm run typecheck
npm run lint:ci
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node_modules/.bin/vitest run --maxWorkers=1 --no-cache --reporter=dot tests/unit/online-session-crossed-garbage.test.js tests/unit/binary-encoding-roundtrip.test.js
node_modules/.bin/eslint --max-warnings=0 $(git diff --name-only 0994a9b2 039dd485 -- src tests)
npm test -- --no-cache --maxWorkers=3 --reporter=dot
npm run build
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

From the extracted archive set `BEFORE` and `AFTER` to separate prepared checkouts of `0994a9b2` and `039dd485`. Run `JOBS=1 bash phone.sh "$BEFORE" "$AFTER" incidents`. Substitute `primary`, `reserved`, `counter-case`, `counter`, `extra-counter`, `counter-trace`, `bandwidth`, `promotions`, `queue`, `counter-mixed`, `correctness`, `recovery`, `mixed` or `endurance`. The two extreme tests `overload` and `overload-v2` are known failures. Run each with the second path set to each revision in turn. Use `python3 inspect-overload.py RESULT_FOLDER` for partial statistics. `result-probe` and `result-early` run only the isolated traffic experiments. The archive README has details.

## 30–31 December 2026 · Overnight multiplayer responsiveness

- Start 2026-12-30T23:21:39+01:00, Europe/Stockholm. Fixed deadline **2026-12-31T08:00:00+01:00**, 07:00 UTC. Final verification by 06:30 CET.
- Phase 4 complete, 07:56 CET. Fixed cutoff 08:00 CET. Last verified source `1db94b4e`. No code in progress. Remaining minutes reserved for the final archive and handoff. Next action is the 15-minute hardware checklist. The strict cumulative clear-count mismatch remains open.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `0e960b9c4844ebebc71c47fcb5db4026014fcfb1`. No staged, unstaged or untracked work. Last verified code before this session `51c86215`. Keep commits local.
- Recovery. Use `git log -1 --oneline` for the last documentation checkpoint and `git log -1 --oneline -- src tests` for the tested code. The companion ZIP includes an incremental bundle from 0e960b9c, portable replays, both reports and measured data. Paths under `$N` below describe temporary working files. Use the archive README for independent replays.

### Evidence and scope

- Linux x64, Node 24.22.3, four CPU quota, 16 GiB memory, 212 MiB free on checkout filesystem at start. Use bounded captures and disposable build output. Preserve prior reports and user files. No live Steam, GPU or physical controls available for verification here.
- Archived primary panel to recheck, 160 four-player V1 profiles, three two-minute games each. 69 holds over 1000 ms, 2853088 ms active time lost, p95/p99 752/1008 ms. Analyzing the stored records identified 36 with retries and 28 queued behind earlier traffic, one overlapping. 25 took at least 500 ms before the reply. Triggers and added latency need separate controls.
- Reserved 48 unseen links before implementation, Python `random.Random(301220262321).sample(range(1100000000,1500000000),48)`, newline-delimited SHA-256 `9a9a4e0b2cea8729bdfc2a3c006199973344f16d543a8be239cccfc857f02f27`. Report these separately. Preserve two protocols, mixed hosts, partition and migration checks. Use tests and deterministic comparisons before accepting changes.

### Priorities

| ID | Subsystem and file | Evidence and impact | Tier and risk | Proposed action and verification | Status |
|---|---|---|---|---|---|
| N1 | Guest prediction, ffa/late-garbage.js | P3 on 5397347, 156688 ms. 1376 ms of suspended input despite matching score | A, high for speculative repair | Verify placement order, exact state and adversarial counterexamples before changing behavior | Verified in 1cb4571d |
| N2 | Single-line flash, ffa/late-garbage.js | A rigid lift during a single-line flash can force an avoidable pause. Red test on N1 | A, high | Require both event orders to agree and check the next input | Verified in a4ddeaa0 |
| N6 | Self echo, ffa/late-garbage.js | New N2 tail of 1584 ms, 727 ms queued behind a full state | A, moderate | Test both snapshot orders and a contradictory queue | Verified in 9b896f5b |
| N5 | Recovery, ffa/resync-input-barrier-adapter.js and transfer path | 63 of 69 long holds involved retries or earlier traffic | A, moderate | Test delivery and readiness separately under loss, never relax the fence | Traced, 72 of 75 long holds with retries or delay. See N31 |
| N3 | Late input, ffa input batching | Previous 868 stale placements across configurations | A, high | Compare send and consumption on equivalent pieces, include duels and eight players | Measured and still open. See N22 and final stale analysis |
| N4 | CPU, ffa/peer-board-agreement.js | 12168 record writes for 13634 calls on a live trace | A, low | Reuse unchanged masks and skip redundant writes. Verify all cells, short grids, recency and round changes | Verified in 993d96d5 |
| N7 | Ordinary hard drop, ffa/late-garbage.js | P1 on 449434957 at 46840 ms held for 1120 ms when a row crossed the previous lock | A, high | Require both event orders, known queue, full board, counters, preview and landing | Verified in 564dc5bf |
| N8 | Split attack with one settle, ffa/late-garbage.js | P2 on 888754938 at 78920 ms held for 1312 ms. Only 36 spent locally, both 36 and 37 spent remotely | A, high | Check the surviving garbage colour and verify a single settle on both orders | Verified in 742efc2a |
| N9 | Multi-stage cascade, ffa/late-garbage.js | P3 at 62328 on 1794885. Same three clear waves, 1360 ms of waiting after three retries | A, high | Compare all waves, host echo, score, cells and next piece. Require every real credit | Verified in b902aae2 |
| N10 | Self echo during a hard drop, ffa/late-garbage.js | Follow-up 656 ms wait when attack 30 was followed by the guest’s attack 31 | A, high | Require the echoed action, exact previous drop and the real pending row. No inference from sequence alone | Rejected after comparison |
| N11 | Input age, ffa/drop-hint.js | Two cases of eliminating or requesting a redundant copy under a clock change and a lost deadline in the session harness | A, low | Use elapsed time at input creation, retain all wire fields | Verified in dd04f932 |
| N12 | Chapter 7 build parity, odyssey-chapter-build-slicing.test.js | Same mismatch on N6 and N20. Cache creation consumed eight extra random draws | A for test only, low | Wait for first sky bake before seeding either build | Verified in ab5ab976 |
| N13 | Partial collapse, ffa/late-garbage.js | P2 at 347624 on 1007042787 held 1312 ms. Four rows arrived before a J, a fifth after | A, high | Only a complete first-wave reconstruction could justify early correction | Defer, no speculative fix |
| N14 | Late attack notice, ffa/late-garbage.js | P1 at 101352 on 136553939 held 1232 ms. Notice arrived 352 ms after the first difference | A, high | Only use a new, complete and independently verified notice | Rejected, two failed observations |
| N15 | Partial line collapse, ffa/late-garbage.js | P1 at 194528 on 5937219 held 1232 ms. The line was already removed | A, high | Remember shapes for one pending hard drop, verify the cut or completed fall exactly | Rejected after comparison |
| N16 | Garbage settling below a flash, ffa/late-garbage.js | P1 at 194944 on 2605611 held 1248 ms. A cell fell without disturbing the old stack | A, moderate | Prove both event orders and preserve shifted groups | Rejected, no measured benefit |
| N17 | Longer rematches, session harness | Control P3 at 451232 on 5397347 held 1968 ms | A, moderate | Check rematches, timers, new rounds and message delays | 144 games each way plus 24 ten-minute games. Cleanup verified |
| N18 | Host admission, validation/input-validator.js | Three failing cases on host clock changes and stale counts. 4096 same-time arrivals led to 8386560 array visits | A, moderate | Use elapsed time and bound storage by time buckets. Match all usual decisions against original | Verified in 39f92ec0 |
| N19 | Peer clear statistics, ffa/late-garbage.js, resync-sidecar.js, respawn.js | Already present on 0e960b9c. Two singles on guest and one double on host at equal score and lines | C, high | Compare at verified life boundaries, use host counts on full sync. No reliable grouping in ordinary snapshots | Reproduced, defer wire changes |
| N20 | Snapshot receiver, network/snapshot-contract.js | Fresh decoded deltas copied 3428 second boards, 1213 queues and 7896 preview arrays | A, moderate | Only transfer ownership of fields decoded in full. Keep retained keyframes and rotation tables independent | Verified in 8511b856 |
| N21 | Delayed hard drop, ffa/late-garbage.js | On 136506698, another recovery after a single that already agreed on the next deal | A, high | Replay only the final unacknowledged hard drop, require independent equality of both turns | Rejected, no measured benefit |
| N22 | Input sequence, ffa-input-batching.js | Duel 1754145962. Hint 61–66 arrived 11 ms before 60, all six stale on reliable arrival | A, high | Investigate preserving one eligible hint only while its predecessor remains in flight, with fresh validation | Rejected on 96 + 192 games |
| N23 | Ordered retry, resync-input-barrier.js | In duel 1981491992 PREPARE delayed the repair after three retries | C for policy changes | Measure under both protocols and isolate queue time. Preserve approved bounds and reliable delivery | 921 ms behind retry in both versions. Preserve timing |
| N24 | Blind effect restoration, core/blind.js | 3455720 own-property lookups in 47060 ordinary opponent restorations | A, low | Fast absence check with exact own-marker cleanup, direct row traversal | Verified in 1db94b4e, ADR-0026 decision below |
| N25 | Host upload, steam-networking.js framing | V1 768 kbps trial reached 2080 ms, up from 1904. Transfer service time dominated | C for changing protocol default | Repeat with 32 more paired seeds per protocol and compare sender backlog | 192 more games each way. 2112 ms peak, see N27 |
| N26 | Input and snapshot telemetry, SteamNetworking._validateEnvelope | 7405 validation failures logged on 21943597 V1 | A for instrumentation in test fixture only | Compare incoming and accepted sequences. Preserve every validation rule | Classified 119784 rejections, see N26 below |
| N27 | V1 transfer service, simulated host queue | 1304 ms of backlog ahead of the 2112 ms pause on 1653663374 | C for protocol or pacing changes | Record queue buildup by type. Verify both builds and preserve raw-frame opt-in | Queue traced, exact replays matched. Hardware check outstanding |
| N28 | Counter, ffa/garbage-insert.js predictLocalCounter, ffa/late-garbage.js | 357872 ms lost in Counter against 87920 in Standard on eight matched profiles. One client canceled three host-inserted rows | C for changing cancellation, high | Track the attack and line identities through the host's result. Test stale notices, partial cancels and repeated holes | Diagnosis only, keep full recovery |
| N29 | Spectator teardown and rematches, test fixture | Six simulated four-player profiles and a fifth spectator, both protocols | A for tests | Confirm spectator never plays, votes or occupies a result slot | Agreed on all 90 views per version |
| N30 | Grouped clear stats, physics.js, ffa/late-garbage.js | 1333584848 P1 round 2. Strict lift observer rejected different cumulative counts at placement 103. Already present at placement 81 in this match | C for changing prediction or sidecar, high | Capture host counts on a shared input history. Keep absolute checks and separate published outcome comparisons | One strict failure. Measured on both revisions with independent observations below |
| N31 | Ordered delivery, simulated transport | 1696 ms pause on 1302596354. Repair blocked 939 ms behind a garbage notice with three retries | C, high | Evaluate priorities or proof of redundant delivery, while protecting ordered gameplay | Reproduced. No transport change |

### Session history

- 23:21–23:23. Checked instructions, history, status, dependency availability, available disk, architecture decisions and CI. Verified the prior archive manifest and source hashes. From the extracted kit ran `bash run.sh "$ROOT" "$ROOT" follow 5397347 156688 P3`. Both incident JSON and three-game counters matched byte for byte. 160 ms to first reply, transfer 1215 ms with three retries and no earlier packet blocking it.
- 23:23. Verified the first local log commit `43cd75ed`. Isolated a read-only copy of the baseline core. To limit disk use, collect counters from each disposable three-game simulation before deleting its raw capture. Fixed a file prefix in the temporary summary driver and resumed from the three completed tests. No rerolled links.
- 23:25–23:27. Matched the saved 1312 ms and 1296 ms cases and their three-game counters. First reply after 832 and 688 ms, transfers of 472 and 608 ms including 313 and 372 ms of prior traffic respectively.
- 23:27–23:35. Fixed a temporary observer name collision. The first broad repair eliminated the target by changing a different seat's earlier action and increased cumulative interruption on the link from 15792 to 17824 ms. A smaller regression fixture exposed different garbage identities. Discarded that draft. The narrower proof below reproduces the original host order and preserves both the incident history and identifiers.
- 23:36–23:39. Corrected new object layout lint errors and line lengths. All 397 focused checks passed. Static checks and simulation replays passed. The two touched files have no lint findings. CI lint remained at the pre-existing 31 errors, 2773 warnings. Started the two builds. Working patch backup `N1.patch`, hashes `N1.sha`, replay and CI scripts under `/workspace/night-1231`. Recheck Git status and hashes before continuing. Full suite and wider comparison pending.

- 23:39–23:47. Verified checkpoint `66d5706a`. Control and N1 production builds each took 81 s by the harness clock, with 2489 modules, then passed boot closure, IP and Pages artifact checks. Held the existing build directory intact. Both heavy test groups passed. Stopped the first remainder run when its temporary cache left little free disk. Moved only that cache into memory and reran the entire group with `TMPDIR=/dev/shm/sb-night-1231-tests`.
- 23:45–23:58. Replaying all primary links against N1. Verified the SHA-256 of both modified files against the tested patch. No code checkpoint until the full suite completes. Inspect `N1-ci/time`, run `python3 "$N/checksuite.py" N1` and `python3 "$N/stats.py" all baseline n1` before committing.
- 23:48–23:58. Separate prototype in `$N/proto` for N2. Single-line test forced a resync without the change. The pilot observer caught a missing counterpart on 4652596 round 3. P3 sent drop 678 at 385848, the round ended at 385912 with acknowledgment 674 and the guest finished flashing at 386068. Even minimum latency was 80 ms. Record unprocessed drops separately from matched or mismatched host locks. Continue checking all published results.

- 23:59–00:10. Verified working log `b52234cf`. N1 reproduced all three incidents on the original code. The revised 160-link primary panel changed exactly one link. Separately ran the original 48 reserved links, saving their results for final comparison. All 208 controls passed. Primary control counters matched the archive.
- 00:10–00:15. Full N1 gates complete. 34097 passed, three existing skips, 1765 distinct tracked files. No failures. Verified the staged patch against the checksummed source, committed `1cb4571d` and confirmed clean status. The simulation also passed all 20 partition cases, 84 migration scenarios per protocol and two refresh tests.
- 00:14. Re-ran the original cross checks on 12 additional configurations. 720 stale commands in 36 games, including 440 across level-9 duels and 274 in level-5 eight-player games. Of those 714, 152 were in a group already late when the first rejected command was sent and 159 were in groups where the optional drop copy was lost. Keep the protocol and validation unchanged while testing mitigations.

- 00:16–00:25. Verified `9fb2c404`. Reproduced the 1584 ms N2 tail on the same connection. N2 passed 414 focused tests, including 17 new ones. Clean scoped lint, unchanged CI lint, type, deterministic, static and budget checks. Production build 56.81 s Vite time, 2489 modules and unchanged boot sizes. Artifact, boot and IP checks passed. Started the full suite at 00:25:51.
- 00:26–00:31. A second trial, N6, initially missed an intervening queue. Stopped the prototype comparison, preserved the negative fixture and added explicit invalidation. Corrected a test that changed a cell already empty. All 14 new cases passed in isolation and the corrected 160-link comparison is running. No changes to the checkout from this trial. Completed N2 measurements below.

- 00:32–00:35. Verified log `5cdfcdeb`. One isolated N6 worker encountered an incomplete fixture directory left by the abandoned draft. Moved that partial directory aside and restarted its remaining inputs from 3032405 in a fresh directory. Reconcile the full union with `python3 "$N/merge.py" pass6 n6 n6e`. No lost, substituted or rerolled links.
- 00:34–00:44. The first history capture shadowed a local variable, then the decision check exposed missing initial spawns. Moved capture ahead of setup. The corrected trace matched the original link counters and every recorded verdict. N7 is isolated in `$N/ordinary`. The prototype passes 135 focused cases. A malformed preview was correctly classified as incomparable. Added separate tests for this and a mismatched preview tail on a comparable piece. The earlier red fixture requested a full resync.
- 00:49–00:50. Checked the current N2 patch and both source hashes. The entire suite and N6 panel are still running. The N4 write-count test saw 16 calls instead of one on unchanged code. All 21 history tests passed in the prototype. Next verify the N2 suite, time N4 on a quiet machine and review N6 before any further changes to the checkout.

- 00:51–00:54. Verified checkpoint `2d28033c`. The full N2 suite passed, 34114 tests plus three existing skips across 1765 distinct files (106.36, 46.65 and 1361.01 s). Verified staged patch and committed `a4ddeaa0`. Ran two alternating CPU trials while the machine was otherwise quiet. Confirmed the N6 union has all 160 original links, including the initial failure to create the test directory.
- 00:54–01:01. N6 passed 428 focused checks, scoped lint, type, replay, TS, architecture, boundaries, lifecycle, release gates and budgets. Workspace control restarted during CI lint. Verified the exact checkout patch and hashes, found the lint report complete with lost exit status and repeated it with a file-backed log. Repeated lint passed at the same 31 errors and 2773 warnings. Build and full suite follow in `resume6.sh`. N7 isolated in `$N/ordinary`. A diagnostic failed on 5937219 because the observer omitted a 192 ms heartbeat that delayed a recovery chunk. Included the actual short predecessor in the observer. Re-ran that lane from 5937219, matching the original metrics, endpoints, first trace summary and lift records byte for byte. No changed game code, seeds or assertions.

- 01:01–01:05. Verified checkpoint `2aeeb3f6`. N6 build (Vite 1 m 6 s) passed with boot closure, IP and Pages checks. Assets passed. Rainbark leaf bake (`tests/unit/rainbark-bake.test.js:557`) took 404.18 ms against a 400 ms limit while simulations were active. Preserved the failure in `N6-ci/rainbark-contended.log.gz`. Repeat the four timing files after the other tests finish with no simultaneous simulations. No baseline or threshold changes.
- 01:05–01:19. Verified the joined N7 primary panel using `merge.py pass7 n7 n7b`, `verify-lifts.py pass7`, `verify-flashes.py pass7`, `stats.py all pass6 pass7` and `dropdelays.py pass7`. Both N6 source files in Git still match the checksummed patch. Corrected a new N8 test to advance the wire through the subsequent input flush before comparing the next host lock. All 17 new checks pass in the trial, including 16 contrary cases.

- 01:19–01:27. Verified `470c2750`. The N6 remainder (1759 files) had one failure in the unmodified `odyssey-chapter-build-slicing.test.js:118`, chapter 7 hash 1ccb7e07 versus 70c260de. Kept the full output and all assertions. All 114 timing tests then passed without other workloads. Five independent runs of the complete chapter slicing file passed all 15 tests, 10.97/11.12/10.75/10.17/9.94 s. Cause unknown. See `n6confirm.py`, which checks file coverage, the original two failures and the isolated passes. Overall 34126 first-pass successes plus both recovered cases = 34128 passing, three existing skips, all 1765 files. No theme code, timing limits or expected hashes changed. Committed `9b896f5b` after rechecking hashes and staged diff. Confirmed clean status.
- 01:27–01:29. Applied N4 after the saved comparison. Clean scoped lint, 432 focused tests, type check, identical offline replay and static gates. Run timing-sensitive tests and chapter slicing in the single-worker group ahead of other work from now on. Fixed line wrapping in the N7 and N8 scratch copies, added N4 and verified isolated lint. 36 cross-configuration games against N7 agreed on all 144 published views. 14 more hard-drop proofs and 15 more complete flashes matched, active time 155760 → 146160 ms (within 10%), stale 720 → 725. Both directions of both protocols matched guest behaviour in the 12 mixed games, including eight rematches.

- 01:29–01:47. Verified checkpoint `92e0adce`. N4 passed type and lint ratchets, deterministic replays, static gates, build (Vite 51.26 s), boot (12 / 1249 KB), IP and Pages checks. Timing group with Odyssey and both heavy assets passed, rest in progress. Verified the N4 source hashes and patch. N8 comparison against N7 is running with 115 links completed at 01:47. Both changed links so far had a verified shared-hole correction. The extra observer reads back the guest and actual host piece identities, shapes, colours and positions, scores, previews, placement and ACK.
- 01:33–01:40. Reproduced the N9 tail and the separate N10 follow-up. Single new test requested recovery before N9, then passed on the trial. Corrected scratch lint issues. 168 tests in the crossed-garbage file passed including 16 new ones. No change to the checkout. Hardware, Steam and real input timing remain unverified.

- 01:47–01:54. Verified checkpoint `ed55f3a9`. N4 completed all 1765 files on first pass, 34132 passed and three existing skips, groups 92.16, 63.66 and 1224.22 s. Re-ran `node "$N/history-fuzz.mjs" "$N/lift" "$PWD"` with 200000 matched decisions. Verified staged patch and committed `993d96d5`, checked clean status. N8 results below.
- 01:54–01:58. N7 now in checkout, 452 focused checks passed and static gates through CI lint passed. Fixed an observer install-order conflict outside the game. For N9 install the traffic observer before the board witness, then assert both outputs. Link 1794885 matched the N9 diagnostic metrics and all five completed flashes matched the host. N10 remains isolated. The two added positive cases reproduced a resync without the patch. Fixed isolated line wrapping and optional test argument ordering. Two positive cases and 12 new negative cases passed.

- 01:58–02:20. Verified checkpoint `3c4bd98b`. N7 full suite completed first pass with 34152 passing and three existing skips across 1765 files (92.10, 58.23 and 1186.24 s). Vite 50.28 s. Verified staged diff and hashes, committed `564dc5bf` and confirmed clean status. N4 and N7 therefore complete. N8 next, limited to the two affected files and actual earlier queue proof.
- 02:12–02:14. In the N9 panel 4652596 P1 round 2 ended during a three-wave flash. The observer covered only single unfinished waves. Preserved its failure and added an independent multi-stage resolution from the host first-wave lock. Repeated from that profile in the second directory, checking the same three observations, end state and ACKs. The host had earned 275 points. Resolution of the next two waves added 495 and 1155. All fields matched. Exclude unfinished turns from completed host samples. No game changes.
- 02:20–02:24. Isolated disposable earlier trial copies and counters moved under /dev/shm and verified before linking back. Board and chapter inputs untouched. N8 static gates, production build and artifact checks passed. N11 confirmed in actual delayed peer sessions. Reserved extra stress profiles for both protocols, level-5 eight-player and level-9 duels, Python Random seed 202612310223, 32 configurations, SHA-256 53343aedbcb2bf33975e386f452941c0a39c4c903ee73c31c75f8b87a3cf34b2. Additional 16 from seed 202612310224, SHA-256 b9cbe21b0ea6f93bdcc292cf01dcc8cecd58fa217c90ddcdd51b1f1470b476a0.

- 02:24–02:32. Documentation checkpoint `d718cd0f`. N8 timing group and large asset tests passed. Verified the patch and SHA manifest while the remaining full suite runs. `python3 "$N/merge.py" checked9 pass9 pass9b` joined all 160 links, `bash "$N/evaluate" checked9 pass8` verified them. The repeat retained the originally unfinished three-wave case. N10 is running with the same observers in pass10.
- 02:27–02:34. Clock-change trial passed in isolation. Checking the import from the scratch copy through the original checkout resolved the old module, so ESLint reported the missing new export. Running against both changed modules with the same lint config passed. The initial long-match observer lacked its Vitest timer import. Added that to the disposable harness and restarted from round one. All twelve rounds then passed. No test or timeout change in the game.
- 02:33–02:39. Verified N8 patch and SHA again. Recorded four exact trials with `QA_CPU=1 bash "$N/probe9-save" "$N/chain" LINK TIME SEAT NAME`. All four three-match metrics matched checked9 byte for byte. Inspect `base12` (N13), `base14`, `base15` and `base16` with `python3 "$N/keycase.py" base12 9173 base14 2755 base15 5132 base16 5140`. Prioritize N16, where both event orders are independently provable.

- 02:39–02:48. Verified checkpoint `c6074a86`. N8 CI passed with 469 targeted and all 34169 suite tests, three existing skips across 1765 files. Production build 53.35 s, entry 12 KB, main 1249 KB. No change in lint count. Committed N8, verified `742efc2a` and clean status before starting N9.
- 02:48–02:52. N9 in full checks. Running N10 in the disposable folder pass10. The alternative N15 and N14 branches of the experiment start at the same N9 files. The first 16 N16 links changed one result, the original trigger. 240800 → 249024 ms of combined waiting, 30 → 34 stale inputs. 49 completed flashes and 40 hard drops matched. Require wider evidence.

- 02:52–03:11. Verified checkpoint `c6797d38`. N9 static checks, build (57.24 s), all three artifact checks, timing and large asset groups passed. Remainder in progress. Compared N10 and rejected that isolated experiment. For N14, 189 focused tests passed. First 52 links in pass14 checked including 176 complete host flashes and 180 ordinary lifts. Full pass15 and first 16 matched links for allocation counting under overhead15 in progress. The optional count is outside the checkout. Check `cut-assess.py overhead15 pass15` against unaffected records.

- 03:11–03:18. Verified `7da373b7`. N9 passed all 485 targeted and 34185 full tests with three existing skips across 1765 files. All gates and production build passed against baseline. Verified `b902aae2` and clean status before N11. N15 completed and rejected. Resumed pass14 with the original as-tested hashes for the last 108 links.
- 03:18–03:24. N11 target, static checks, build (61 s Vite), artifact checks and timing tests passed. New N18 baseline in clockfix is byte-identical for input-validator.js. Fixed initial scoped lint findings in the disposable code by separating the arrival counter and simplifying the test workload. Validation11x and validation18x compare both protocols. Follow with validation18 and pass11a for 16 four-player links.

- 03:24–03:39. Verified checkpoint `e8854ee6`, N11 patch and manifest. Assets passed, 1758 files in the remaining group underway. Rejected N14 after preserving two failed observations. Checked all 158 complete links and reran both unverified links as diagnostics only. Checked N18 against N11, 28 connections. N16 broader comparison running from verified scratch source inside.

- 03:39–03:46. Verified `a4a5f799`. N11 first pass across all 1765 files. Assets 93.24 s, timing 58.65 s, remainder 1308.47 s. 34192 tests passed, three existing skips. Vite 61 s. Compared the patch, hashes and staged changes before `dd04f932`. Started N18 from verified scratch source with `bash "$N/apply-rate" N18 rate N11`.
- 03:46–03:53. N18 passed scoped lint and 698 targeted tests. All static checks and replays passed, CI lint 31 errors and 2773 warnings as at start, dependency boundaries clear with 2688 modules, 10215 dependencies. Vite 2490 modules in 55.33 s, boot 12 and 1249 KB. Artifact checks passed. Timing and assets passed. Remaining group started at 03:52:28. Compared N18 patch and SHA manifest. Evaluated N20 outside the checkout.

- 03:53–04:11. Verified checkpoint `9ab72ad2`, N18 checksum and patch. `bash "$N/pairs20"` matched all 312 comparison files in 84 games, 336 views, 228355 inputs in validation20x and validation20. Verified N16 final comparison and kept it out of production. New 32-link higher speed panel. A profile analysis requested the more verbose diagnostic trace that was not in checked9. Used the saved first-difference and hold samples instead, then reproduced three selected links with the more detailed probe.

- 04:11–04:26. Checked `71b2d1c0` and committed N18 in `39f92ec0` at 04:14. 1765 files, 34196 passed and three existing skips, 87.35 / 54.74 / 1289.52 s. N20 passed 736 focused checks, static checks and production build. The existing Odyssey race resurfaced. Saved the log as N20-ci/timing1-failed.log.gz. Repeated the static checks, build, and timing group intact. 129 timing and both asset tests passed. Remainder started 04:25. N20 files still match the saved patch and manifest.

- 04:26–04:44. Verified `1d182ffe` and N20 saved hashes and patch, remaining tests still running. Ch7fix passed scoped ESLint. Independent high-speed control complete with 657238 commands and 960 views across 192 games. Candidate still running. N24 trials in isolated copies.

- 04:44–04:57. Verified `777347ad`. N20 committed in `8511b856` at 04:47, 1765 files, 34198 passed, three skipped, 90.72 / 57.67 / 1320.93 s for the successful groups. Reproduced the N12 test issue in a separate harness and verified its correction without chapter edits. N12 targeted, build, static and first two suite groups passed. Saved patch N12.patch matches the sole changed test file. The portable incident runner reproduced peaks 1376 → 800 ms, but total waiting on that exact three-game link rose 15792 → 16288 ms. Keep both measures.

- 04:57–05:14. Checked `8b11888f` and saved N12 patch. Two longer match variants, marker visibility tests and portable harness checks. Portable correctness matched 200000 history decisions, 32000 generated marker restores, all recorded markers and delta hydration. Portable recovery passed all 20 partition cases, 84 host changes per protocol and one refresh each. Mixed-version trial running. Adjusted only the output folder name for full_blind after the scratch label check rejected its underscore.

- 05:14–05:32. Verified checkpoint `802700fc`. N12 committed in `ab5ab976` at 05:19. 34198 passed and three existing skips in 1765 files, no retries. Successful groups 85.11 / 53.53 / 1388.44 s. The first portable mixed runner missed the mixed.py helper. Included it and resumed the mixed portion with the same counters. Both host directions and protocols passed, 12 games, 8 rematches, 48 views. All N24 trial src files match the live checkout. Initial N24 focused result 765 passed plus one compatibility fingerprint difference. Justification below. Repeated 766/766 and passed static checks, build, timing and asset groups. No code commit before the remaining 1758 files pass.

- 05:32–05:48. Verified 3b341944. Captured N26–N29. N24 passed all 766 focused checks, typecheck, scoped lint, architecture, lifecycle, replay, build and artifacts, 34199 tests across 1765 files, three existing skips. Verified `1db94b4e`. Keep cancellation and protocol defaults unchanged. Start final comparisons early to allow both complete suites and the reserved seeds.

- 05:48–06:18. Verified checkpoint 5753fe41 and recovered all 7190 available tracked baseline files in a disposable tree, matching Git object hashes. Clean original run finished 06:10 with 34076 passed and three skipped. The last observer stopped on a new seed, preserved the failure, then completed the other 12 outstanding links. Primary and cross checks passed. Started FINAL at 06:15. Compare the 48 new links independently. Recheck stale commands and cumulative counts. Keep the fixed deadline.

- 06:18–06:44. Verified 63804689. All 48 reserved outcome pairs completed. Endurance matched the trial on all 74 captures and released all observed active resources. Full suite and gates finished at 06:41. Recovery and mixed versions ended 06:42. Reproduced N31 on both versions. Continue with final diagnostics and artifact validation.

- 06:44–06:56. Verified 9915c411. Driver rerun after copying a script during a kit test caused a shell parse failure. Matched path, trigger, cancellation and mixed comparisons passed with the complete driver. Strict counts reproduced its expected diagnostic failure. Matched lower latency checks and quiet timing runs finished. Final primary repeat with diagnostic sampling started at 06:54.

- 06:56–07:22. Checkpoint 5222782a. Recovered the running foreground checks at 07:02. Verified source hashes and clean Git state. Both existing jobs completed without duplicating their 62 finished profiles each. Matched all 1120 original and 1440 final comparable primary outputs under additional count instrumentation. Compared original and final on protocol 2. Started complementary strict V2 checks. Verified a preliminary incremental bundle against the starting SHA.

- 07:22–07:42. Verified checkpoint 96a57a7a. No new source changes. Checked all V2 reserved fixtures against both versions with placement observers. One-pass full suite started at 07:27. Recounted all performance and replay evidence and verified a preliminary ZIP by importing the bundle into a disposable bare repository. Reviewed all 19 changed paths against 0e960b9c and checked both document histories for complete preservation.

- 07:42–07:56. Verified 04a8d7a1. The full suite in one invocation finished at 07:44:19. Compared all test names and tracked files under `src`. Reproduced the original and new worst pauses and the known failing observation. Tested bundle recovery in a disposable repository and compared both reports with the original history. See the last verification pass for details.

### N1 · The guest already dropped when the host inserted two bursts

At −912 ms relative to the 1376 ms interruption, the guest had spent the four rows of attack 63 after dropping the L. The host had spent 63 and 64 together before receiving that drop. Both credited the same two lines. Attack 65 was the host's notice of that player's outgoing row. At snapshot 3993 the guest was on piece 30 at sequence 122, the host still on 29 at 118. Three differences triggered full recovery. Another incoming row, 66, crossed the next lock. Equal scores hid two missing rows.

- Before changing the code, the new split-burst test observed one unnecessary call to `_requestResync`. The normal path remains required in all 20 negative tests.
- `src/core/multiplayer/ffa/late-garbage.js` saves a detached pre-insertion board only for an eligible incoming notice, possible settle and pending hard drop. Requires the host's queued row, reliable counter, original board, exact score and line counts, both orders of settlement, matching body groups and colours, a legal tap and landing replay, the next piece, preview and RNG. No host, rules, wire, quality, clock or acknowledgment changes.
- The narrower replay preserved all 40 recorded observations before 3993 and the same inputs through that snapshot. The guest now reaches the host's board at placements 30 and 31, including all body identities, counters, attack state and preview. No active hold occurred at 156688 ms. Three games on this link had 35 → 31 holds and 15792 → 14304 ms active wait, peak 1376 → 752 ms. Stale commands increased 2 → 3 and host uploads 25181353 → 25609109 bytes. No broad performance claim from one connection.

- Across 160 simulated V1 four-player links, three 120 s rounds each, all 1920 published views agreed per version. Active waits 6547 → 6543, time lost 2853088 → 2851600 ms (−0.052%, noise), p95/p99 752/1008 ms both, peak 1376 → 1312 ms, over 1000 ms 69 → 68. Stale 148 → 149. Host upload 4131070826 → 4131498582 bytes. Queued behind earlier traffic 244849 → 245896 ms. Predicted final rows differing before publication 585 → 584. No decode or send failures. No delayed work left at the 20 s probe.
- Checks with `N=/workspace/night-1231`. Ran `bash "$N/target.sh" N1c`, `bash "$N/static.sh" N1`, `bash "$N/built.sh" N1 game`, the three partitions of `npm test -- --no-cache --reporter=verbose` in `suite.sh` (117.00, 47.06 and 1600.64 s) and `python3 "$N/checksuite.py" N1`. Standard and Infinity 10800 ticks per seed plus the 995-step cascade matched the untouched output. CI lint 31 pre-existing errors and 2773 warnings. Type ratchet 257, boundaries 2687 modules. No production changes outside FFA guest prediction.

### N2 · Incoming rows while the guest flashes a line

The guest was dropping before the host received its commands. The host had already inserted a known attack. A previous repair required that insertion to complete a row, plus a multi-line lock. The new path also checks the case where the stack moved vertically with no settling or line credit. It compares both complete resolutions before correcting the well after the flash. Single-line confirmation is local only. No added wire data, no changed animation, replay thresholds or score.

- Instrumented pre-spawn state after every correction and paired by round, player, life and placement. Checked cells including colours and body grouping, lines, score, level and countdown, drop interval, clear counts, preview, RNG, outgoing masks, back-to-back, depth and twist. On the primary panel 512 completed host locks matched exactly, including 426 singles. Two drops had only 64 ms to reach the host before expiry on a link with an 80 ms minimum. Four more were flashing at the host timer. Verified those four using the deterministic resolver on the actual pending host lock. They are distinct from the 512 completed matches. The observer initially expected every guest flash to have a completed host spawn and needed separate terminal accounting. The resolver preserves twist on the live combo, so the observer retains that field too.
- Against the start across 160 paired profiles, 6547 → 5875 active holds and 6778 → 6054 repair packets. 2853088 → 2568672 ms aggregate wait (−9.97%, treat this time delta as noise under the 10% convention). p95 752 → 768 ms, p99 1008 → 992 ms. Peak 1376 → 1584 ms, holds over one second 69 → 57. 10000 paired bootstrap resamples of links, seed 301220262321, gave intervals of −373136 to −198336 ms total and −33 to +9 over one second. Stale 148 → 144, expired 115 → 151. 609 vs 585 predicted final row differences before publication, all 1920 published views agreed in each build.
- Extra event instrumentation on 123 links found no late or expired commands within three seconds after a correction on that same guest in the same round. This does not rule out downstream effects. 12 cross profiles had 360 → 330 holds, 155760 → 137936 ms active, 720 stale both versions. All 17 additional completed flashes matched. 12 mixed games, eight rematches, 48 views across both protocols matched their guest versions on all recorded counters. See `stats.py`, `verify-flashes.py`, `breakdown.py` and `delays.py` under the working directory.
- N6 lead. Link 1764256, third round P3 at 340856 ms. Of 1872 ms elapsed, 1584 ms were active. The first reply left after 924 ms, then took 934 ms including 727 ms behind a full state. The earlier lift was visible at snapshot 8976, sequence 163. A later host echo for the same player's attack advanced it to 164. The strict sequence equality lost the two existing rows. A controlled trial restored the same grouped cells, colour, score, pose, preview, counts and RNG at 8979 with all 42 previous samples unchanged. Internal garbage body labels can differ across insertions. Verify grouping, attack and hole patterns separately.

### N6 · The next snapshot carries the guest’s own attack

- Require consecutive snapshots with the original fully verified lift and a matching later self-attack. A visible queue, different life or missing proof leaves recovery to the host. The saved 1584 ms pause on 1764256 disappeared, 19232 → 18656 ms total on this connection, maximum 1584 → 1024 ms. Three stale inputs in both. 14 new cases include contradiction by an intervening queue.
- Relative to N2, 11 of 160 links changed. 5875 → 5864 holds, 2568672 → 2563200 ms (−0.21%, paired interval −23296 to +10336 ms, noise). Maximum 1584 → 1376 ms. 57 → 56 over 1000 ms. Unchanged p95 and p99, 768 and 992 ms. Small adverse shifts in stale 144 → 148 and expired 151 → 161. The rolling input stream changes after a correction. Do not infer that later packets saw the same loss. Primary views agreed 1920/1920, pre-publication row differences 609 → 615. All 513 completed host locks checked, four still flashing resolved independently and two too late to arrive. No stale or expired event observed on the same guest in the first three seconds after a correction.

### N4 and N7 · Original trial evidence

- N4. `history-capture.sh "$N/control" 5397347 baseline` captured 27473 calls with three actual guest histories. SHA-256 of the decompressed trace `4af88674e03e702ed6baf364cce09ff8c4344b8c3d777e9e78de81cf5cade00a`. `history-bench.mjs` reproduced 11306 agreements, 520 differences and 1808 unknowns. Across those games, map writes 12168 → 1675, deletes 12638 → 644, encoded rows 571992 → 42803 and preview slices 24121 → 0. No grid identity shortcut. `history-fuzz.mjs "$N/control" "$N/hot"` checked 200000 generated cases with 20 seeds against the original class, including direct grid mutations and record order. Two series of eight alternating process pairs on CPU 2 with single-threaded Node, exposed GC. Eight warm-up and 20 measured traces gave 19.905 → 15.705 ms per trace with overlapping ranges. `WARM=12 REPS=80 QA_CPU=2 bash "$N/timing.sh" C2 "$N/lift" "$N/hot"` gave median 26.711 → 14.878 ms (−44.3%), ranges 24.640–29.915 and 12.922–17.220 ms. GC events per 80 traces 55 → 13. Retained heap delta 2760 → 2820 bytes, noise. Subsystem CPU work only.
- N7. On P1's original trace at 1166 the guest played a rotation, tap and drop on 65, then dealt 66 before the host received them. It lost exposure to attack 16. The trial retained all 43 previous observations. At 46104 the guest reached the host's eventual board, score and deal at input 272. 1120 → 0 ms at 46840. Across three games active wait was 19216 → 14448 ms and maximum 1120 → 800 ms. Wider validation pending.

### N7 · Compare the previous hard drop with an ordinary lift

- On 160 matched links against N6 the trial changed 140. 5864 → 5651 holds, 6043 → 5789 recovery packets. Wait 2563200 → 2421920 ms (−5.51%, under 10% in isolation). Over one second 56 → 49, peak 1376 → 1360 ms. p95 768 → 752, p99 992 ms. Versus the session start, wait fell 431168 ms (15.11%, link bootstrap interval −518272 to −345280 ms). Over a second 69 → 49. Transfer queue time 244849 → 208885 ms. All 1920 published views matched. Predicted final row differences 585 → 629 before publication.
- Checked all 381 corrected spawns against the real host before further incoming rows and after the deal. In 31 cases the host also had more incoming garbage. The first preview piece matched all 381, including two already processing a subsequent command by the end of spawn. 525 complete line flashes matched, one was still flashing at expiry and one was too late to arrive. Historical comparison of guest corrections uses grouped coloured cells, exact counters, preview and RNG.
- Stale 148 → 175 (paired interval −33 to +87 against start), expired 161 → 128 against N6. Two stale commands within 3 s of a correction. Round 2 on 772676, P2 at 200768. Guest and host matched at spawn, ACK 318. Commands 323 and 324 left at 201440 and 201472. The reliable move took 524 ms, the fast drop copy 169 ms. Gravity had already locked the piece at 201584. These two legitimate rejections led to a 560 ms wait. Preserve this counterexample for delivery work. Do not change gravity or accept a late input.

### N8 · Shared hole

- P2 on 888754938. At snapshot 2103 both sides had 46 lines, 21435 points, the same piece and the same 380 commands. The guest had spent 36 only. The host had also spent 37. A loose cell fell through the same hole and removed the lower row of the two. The previous approach tried to insert the yellow row from 37. The host actually kept the red row from 36. Found 31 earlier N1 disagreements with equal scores and a pair of consecutive attacks visible in the preceding samples. Eleven had the same hole, nine of those had no outstanding inputs.
- Isolated experiment. Require the known pair on the prior matching placement, acknowledgment of that same hard drop, exactly one spent and one queued row, complete matching score, level, pose, preview, RNG, grouped cells and colour after a lift with no extra credit. Try the existing replay first. Normal play performs no extra board copy. Original unit case requested recovery. Trial restored the correct row with all 26 piece shapes, identities, positions and colours identical to the host, differing only in metadata on the survivor. The first 46 samples were unchanged. Pilot wait 19536 → 11424 ms, maximum 1312 → 656 ms. Rechecked the final guards with the original control and with N7, same first 46 samples. On top of N7 wait 16544 → 10368 ms and maximum 1312 → 592 ms. The shared-hole observer compares the actual host after insertion, including the raw piece IDs and colours.

- N8 against N7. 160 profiles, 480 games. Exactly two changed links. The guest and host matched for both corrections including raw piece identities and colours. P1 on 861474 kept 50, P2 on 888754938 kept 36. For 861474 total active wait increased 11616 → 12432 ms and maximum 752 → 1024 ms on another player in the following round. Overall 2421920 → 2416560 ms (−0.22%, noise), 5651 → 5640 holds, over a second 49 → 49 and stale 175 → 175. All published results and 380 hard-drop, 526 completed flash and one terminal flash comparisons passed, one too late to reach the host.

### N9 · Several clear waves from a single lock

- `QA_CPU=2 bash "$N/probe9-save" "$N/splits-clean" 1794885 62328 P3 base9`, then same arguments with `"$N/chain"` and `trial9`. At snapshot 1598 the host had already spent attack 28. The guest received its own attack 29 during the following flash. The host began sending after 144 ms. The returning packet took 1215 ms after three retries. The earlier proof accepted a single wave only and required the incoming queue to end at the latest global sequence.
- `node "$N/chain-inspect.mjs" base9 1598` replayed both orders at 1925 points each, including 275, 495 and 1155 points per wave, identical outgoing hole masks and final grids. The isolated proof waits for all three credits. First 52 observations identical before the correction, no change to animation or input. Original 1360 ms pause disappeared. Total on this link 18256 → 14176 ms and maximum 1360 → 1040 ms, zero stale commands both versions. A later incoming row still caused a separate 656 ms stall at 63112. Do not conflate this one connection with broader results.

- 160 connections, 480 games on N9 vs N8. Matched 591 completed host flashes including 74 completed multi-stage clears (62 two, ten three, two four), two more host flashes in progress at the timer and one command that could not arrive before the round ended. Verified all 369 ordinary hard drops and both retained rows. All 1920 published results agreed. 51 changed links, time 2416560 → 2395344 ms (−0.88%, paired interval −64672 to +20304 ms, noise), holds 5640 → 5578, over one second 49 → 50, maximum 1360 → 1312 ms. Stale 175 → 170. Of 50 long holds, 38 were dominated by the return. 14 included a lost fast READY and a first READY delivery later than 420 ms. Previous blanket retries increased both bandwidth and long holds. Keep ADR-0014 limits.

### N10 · Additional counter after another piece

- On 1794885, in the N9 trial a different incoming row (30) crossed placement 69 while the next host message acknowledged attack 31 from the guest. Test whether the reliable notice, current queue, drop, self echo, host identity and replay all agree. A trial on top of N9 kept the first 69 samples unchanged up to snapshot 1631. All 33 lines, score 14895, preview, pose, cell grouping and RNG matched the host at input 283. No inferred ACK.
- This removed the 656 ms hold. Longest wait 1040 → 768 ms across the three games, total 14176 → 17216 ms. Evaluate the competing effects before committing. No widening of move or lock timing.

- **Decision. Do not retain N10.** All 480 games agreed at publication, 596 completed host flashes and 395 lifts matched. Only 18 links changed, and recovery packets stayed at 5722. Holds 5578 → 5574, time 2395344 → 2391872 ms (−0.145%, paired interval −30352 to +18736 ms), over a second 50 → 50, peak 1312 → 1360 ms, stale 170 → 166. The extra prediction rules do not justify the trade-off. No retry policy or timing changes were made. Scratch only, no revert required.

### N11 · Local drop eligibility

- `onReliableInputBatch` subtracted two wire timestamps from Date.now(). During a backward clock correction a 96 ms old move missed its hard-drop copy. With 160 ms simulated latency plus 370 ms reliable delay the host had processed zero instead of both commands after another 176 ms. Moving the clock forward by one minute caused an extra hint at 79 ms. A backward step suppressed it at 80 ms. Both ordinary boundary cases passed on the original. Keep the wire data unchanged and measure input age at issue, regardless of network flushing.

- N11. The original three failures passed after storing the elapsed input time with the command in a WeakMap. The transport send time remains separate. Both delayed flush cases passed, as did 54 other cases. `python3 "$N/clock-check.py" checked9 pass11a` checked 192 files after decompression on 16 links selected for past failures or many stale inputs. 48 normal games, 130235 inputs, all counters and observed records identical. The suite and production build are pending.

### N13–N17 · Remaining delayed replies

- N13. At snapshot 9173 the local J had already flashed and the stack was mid-collapse. The host had applied attacks 166 and 167 together, then 168 after locking the J. The guest requested recovery at 9185. The settled comparison at 9194 could not prevent it. The apparently missing five rows do not belong to the same spawn. Preserve exact recovery. N14 and N15 are separate. Without a reliable notice or the original first wave the comparison is inconclusive.
- N16. `node "$N/chain-inspect.mjs" base16 5140` measured one settling step and no line credit either way. Both orders scored 550 for the double, sent the same two hole masks and produced identical complete grouped boards. Two tests first requested recovery. The new fixture initially expected one dealt piece after spawning the next. Corrected it to two, as in the existing single-line test. Both new tests passed when the original stack remained intact in both orders. On this link the first 43 observations were identical. Maximum 1248 → 896 ms but waiting 14944 → 23168 ms, holds 35 → 54, stale 0 → 4. Check a larger sample before accepting.
- N17. `SERIES=12 LENGTH=2 bash "$N/longrun" marathon0 "$N/control" "$N/long-first" 1`. Three of the twelve two-minute games on 5397347 included a hold over one second. Total active waiting 85232 ms. The 1968 ms maximum involved a 1090 ms reliable READY with three retries, a 1104 ms wait before the host replied and an 852 ms return including 692 ms behind a full state. All 48 published views agreed. 7–13 simulated timers per round at the results screen, zero at disposal and after another 20 seconds. This is evidence about simulated timers only.

### N14 and N15 · Two different opportunities

- `python3 "$N/opps.py" checked9` classified the first differences leading to recoveries. 179 cases on 106 links with an incoming event observed on a newly dealt piece, a nominal 84704 ms at stake before any checks. This is a screening count. Of 42 with no notice at first difference, keep exact recovery, including 136553939. For 957437557, P3 at 242688, snapshot 6492, the event was available. 50 samples matched beforehand. The trial required the same notice, no cancellation, complete target list, full comparison of both stacks, the preceding input suffix, the preview and RNG. Peak 1104 → 928 ms, total waiting 15232 → 13936 ms and no stale command. Two red cases passed. Same three-match probe invocation as N13, names `seen14` and `trial14`.
- The N15 pilot kept only shape references for the single-line cut when a hard drop was still pending with known incoming rows. A new fixture at 170 ms failed twice before the change. Checking only the instant after removal left the actual 1232 ms pause unchanged. At snapshot 5132 the player had finished falling. Requiring an exact match with the deterministic final grid at this stage also reproduced both in-game outcomes. Trial `trial15b` had 38 identical samples until the spawn, 18240 → 14432 ms, longest 1232 → 736 ms and stale commands 0 → 2. Added round, host, epoch, command identity, life, queue, exact cut and completed fall checks. All 182 focused tests passed. Compare the cost with the actual number of successful corrections.
- The N14 pilot (52 connections, including three known notice cases) reduced active waiting 782704 → 774400 ms, within noise. 1829 → 1774 holds and 69 → 51 stale inputs. Over one second 20 → 17, maximum 1248 → 1312 ms. N14 still needs full comparison. Neither the late-notice experiment nor the cut experiment changes online authority or input timing.

- **N15 decision. Leave out the later cut.** Across 160 links, 638 completed flashes matched including 70 with multiple stages. One unfinished at the timer, one could never arrive. Waiting changed by −10112 ms (−0.42%, interval −61264 to +38048 ms). Over a second 50 → 61 (interval −1 to +23), peak 1312 → 1440 ms, p95 752 → 768 ms, p99 992 → 1008 ms and stale inputs 170 → 186. The isolated counter matched all 192 records across 48 games and measured 616 saved shape arrays, 8749 references, 13 reconstructed locks and nine successful corrections. The additional work and risk are unjustified on this evidence. No production edit or revert.

### N18 · Count arriving inputs without repeatedly copying a rolling array

- The host kept millisecond arrival times in an array and filtered it on every command. Moving the host clock back by 60 seconds made a legal command fail one second later. Moving it forward allowed a 301st input in the same second. A separate check after an idle second still reported two inputs. These tests failed before implementation. Preserve the rate limit, all rejected attempts until expiry, exemptions, client timestamps and the exact rejection reason. One bucket per distinct elapsed millisecond, expired at age 1000 ms, bounds storage at 16000 bytes of typed array data per active remote player.
- All nine tests in `ffa-fixed-input-rate-limit.test.js` passed in the scratch version including 4096 arrivals with wraparound, idle gaps and bursts. `taskset -c 2 timeout 190 node --single-threaded --expose-gc "$N/ratebench.mjs"` compared 200000 seeded admissions with seven players, including reset, timing jitter and exemptions. All matched (65658 accepted, 134342 refused). All outcomes for another 4096 inputs at once matched. Previously 8386560 prior entries were traversed. The candidate counted the same burst using one occupied bucket.
- CPU-only Node harness, synthetic time for both devices, same seven players, 100800 validated arrivals per run. Four warmups, ten alternating matched pairs per workload, CPU medians with observed ranges in ms. 30 inputs/s per player over 480 s, 37.807 (36.835–66.002) → 7.315 (6.915–12.207). 240/s over 60 s, 330.026 (303.849–405.135) → 6.997 (6.806–7.382). Wall medians 37.790 → 7.306 and 331.398 → 6.989 ms. This is a validator microbenchmark only. At the higher synthetic load it saves about 5.4 CPU ms per simulated second across the seven peers. No claim about player-visible frame rates.

- N18. `python3 "$N/clock-check.py" validation11x validation18x` and `python3 "$N/clock-check.py" pass11a validation18`. All 312 files identical after decompression across 84 games, 336 player views, 228355 inputs, both protocols, two, four and eight players. Clock jumps tested separately. Ready for integrated validation after N11.

### N14 decision and N19 · Why the verification stopped

- Compare with `python3 "$N/table.py" checked9 pass14` and `python3 "$N/diffobs.py" pass14`. Of 160 trials, only 158 passed the full observer. On these 158, 580 completed host flashes and 556 lifts verified. 5495 → 5344 holds, 2360048 → 2320928 ms (−1.66%, noise), peak 1312 → 1376 ms, over a second 50 → 51, stale 170 → 171. No reason to accept the extra risk. No production edit. Both failures remain recorded. Diagnostic reruns are excluded from this comparison.
- On 909392447 P3 sent drop 671 at 385016 ms. The measured 550 ms delivery lag put arrival at 385566, 102 ms beyond the timer. The host ended at 670. The original minimum-latency test could not certify that outcome. Retained the assertion. On 1051421542 round 2 P3 at 209248 ms, the observer caught the same 64 lines and score 27790, equal cells and placement 110 but different grouping (40 singles, 8 doubles on guest, 38 and 9 on host). The earlier split at placement 100 was already present at 203376/203584 ms after the peers inserted attack 129 on opposite sides of the drop. The three-game counters on this seed were byte-identical in N9 and N14.
- Repeat `QA_CPU=0 bash "$N/count-save" "$N/control" 1051421542 209248 P3 watch0` and substitute chain/watch9 and notice/watch14, then `WHEN=157280 RADIUS=1450 python3 "$N/count-compare.py" watch0`. Starting code, same seed, round 2 P3 placement 32, 16 lines and 6390 points at 157152/157600. The guest processed attacks 79 and 80 separately. Guest 14 singles and one double, host 12 and two. Full repair restored the counts. The longer discrepancy on N9 needs tracking. Neither counts nor per-wave grouping are delivered by the ordinary board snapshot. Full sidecar and respawn already carry these counts. Published results agreed in both diagnostic games. No evidence of a different winner or score here. Do not infer counts from line totals. Before exposing these statistics, verify a versioned host summary through respawn, migration and mixed builds.

### N3 · Separate late issue, delivery and command order

- `python3 "$N/expire.py" checked9 validation18x` considers each rejected command individually. Compare the first reliable send, all copies and the first sample showing the next host placement. The trace is sampled in 16 ms steps. In the 170 primary stale commands, 13 were already past the lock on send and 24 had at most the 80 ms minimum travel time. 69 first arrivals were late, 33 fast copies were lost, 17 had no such copy and 14 fell within the same sampled tick. No evidence of an earlier usable command rejected while the matching piece was still on the host.
- Additional links, both versions. Of the 440 duel, 274 eight-player and eight other four-player stale commands, 196 were sent after the placement advanced and 103 had at most 80 ms. 25 arrived with an earlier command still missing. `DUMP=gap python3 "$N/expire.py" validation18x` shows six distinct events including mirrored protocol runs. At five the earlier command itself would arrive after the lock. 18 rejections had a six-command hint preceded by a seventh command. Seven straddled pieces. Preserve the limit, contiguity, reliable originals and the placement fence.

### N20 · Avoid copying freshly decoded interrupted clears

- P1 accepted traffic from 5397347 (four players, V1) and 7434684 (eight players, V2), three games each. The first observer had a variable collision. Its successor incorrectly asserted that only periodic frames replace the baseline and interfered with a decode. Kept that failure. Captured the out-of-band replacements as separate records, one per trace. `bash "$N/capturepair"` matched the complete counters for both links before using the data.
- The ordinary grid can be shared even when a clear is active. `readClear` always constructs its own complete grid, blind data, actions and footprint. In `_decodePlayerDelta` an updated preview and garbage queue similarly come entirely from that packet. Test these fields independently. The first test fixture lacked a completed row and the decoder rejected it. With a complete row both variants failed on the original extra copy, then all eight contract tests passed. The tests mutate nested fields, re-decode the same packet, check the retained keyframe and verify that the next settled frame has no lingering clear.
- `node --single-threaded "$N/recept.mjs" receive4 "$N/hydrate" check "$N/rate"` and receive8. All 4650 and 4730 returned snapshots deeply equal, excluding the two baseline markers. Counts via ops mode. New interrupted turns copied 1204 → 0 and 2224 → 0. This avoids copies of 92203 and 64580 occupied cells. Retained clears still copied 484 and 906 times. New preview list copies avoided 2601 and 5295. New queues 1213 and zero. Calls to structuredClone on the receiver fell from 2886 to 2213 and stayed at 774 in the second trace.
- `bash "$N/measure-recv"` replays decode and hydration, four warmups, ten alternating pairs, CPU 2. Median CPU ms 198.900 → 188.943 and 244.451 → 237.334. Wall ms 207.911 → 197.120 and 288.491 → 298.188, ranges overlapped (187–293 vs 177–238 and 228–603 vs 263–1079). Median retained heap after forced GC, bytes 75764 → 71912 and 71400 → 82452. All noisy under concurrent load. Retain only for confirmed work eliminated, no speed or memory claim.

### N16 decision and N21–N23 · Other costs of the input fence

- N16. 160 paired connections, 480 matches. All published views matched. 591 completed flashes and 367 lifts verified, two unfinished flashes and one command that could not reach the host in time. Only four links changed. Waiting 2395344 → 2405344 ms (paired interval −1696 to +28896 ms), over one second 50 → 49, peak unchanged at 1312 ms, stale 170 → 176. The four links do not justify extra prediction logic.
- `python3 "$N/crossing.py" checked9`. Of 5387 observed divergence holds, 462 had equal sampled occupancy, score, lines, placement, pending rows and flags at PREPARE, including 308 with an aligned acknowledgement. A screen for follow-up, insufficient to infer equality at the earlier request. `python3 "$N/candidates21.py"` found 38 candidates on 35 links for the single with only the drop outstanding. Repeated cases 136506698 P3 at 368328, 539659623 P1 at 94472 and 1016282914 P2 at 92072. Core and counters matched checked9 exactly.
- 136506698. Local single, then a clean lift. Snapshot 9741 was one piece behind. At 9742 the host acknowledged 580 and needed only drop 581. Host and player agreed at 9753, but the request had gone out. The regression test with a real four-seat fixture failed. A detached trial initially omitted the rebuilt grid. Providing it made the test pass and left live inputs and the board intact. The first nine pilot links verified six such turns against the actual host. Active time 138944 → 143888 ms. Test remaining candidates before a decision.
- N22 and N23 use `$N/speed`, 32 duel and eight-player high-gravity profiles (SHA-256 53343aedbcb2bf33975e386f452941c0a39c4c903ee73c31c75f8b87a3cf34b2). `DUMP=review python3 "$N/expire.py" speedBase` showed 61–66 in round 2 on 1754145962 V1. Predicted arrival 147714 ms, reliable 60 due 147725, applied 147728. Host lock sampled 148176, original 61–66 rejected 148192. Separate duel seed 1981491992, P1 at 309208 on both protocols. The host sent another PREPARE at 309468, 60 ms before sending the repair, then that request took 1131 ms with three retries. Player waited 1392 ms.

- N21 decision. The larger pilot on all 35 candidate links (105 games) had 1257 → 1241 holds but 528752 → 529520 active ms (paired interval −20560 to +21728), 11 → 12 over 1 s, 1184 ms maximum and 33 stale both times. Matched 91 lifts including the experimental singles. No benefit demonstrated.
- N22. The 96-game control and N18 had identical metrics. 328517 commands, 3709 stale. An isolated trial kept a single untrusted six-command suffix for at most the existing 500 ms placement window. Rechecked the whole envelope only after an exact missing predecessor. No new sends. A red test advanced only to 2 instead of 8. After correcting two test setups involving gravity and round membership, all 70 hint tests passed including 14 new checks. The trial changed 26 of 32 profiles. Waiting 212768 → 221152 ms (interval −11440 to +28032), stale 3709 → 3757, maximum 1392 both. No evidence to ship. Recheck 64 new profiles from `random.Random(202612310416).sample(range(1550000000,2000000000),16)` on both profiles and protocols.
- N23. `python3 "$N/blocked23.py" checked9 speedNow endure0`. For the duel above, reliable READY took 543 ms, 377 queued. The first transfer shared the retry’s arrival time with 921 ms blocked and 150 ms other delay. Both protocols. Of 5401 active holds in checked9, only 72 first transfers shared their arrival time with a previous retransmitted PREPARE that was not itself blocked. Three of those holds exceeded 1 s. Coincident delivery alone does not prove that removing the retry would save that time. Keep the approved 500 ms first retry.

### N12 and N17 · Repeatability and cleanup

- N12. Same difference twice during unrelated suites, 1ccb7e07 instead of 70c260de. Traced calls with ch7probe. In 39 sliced turns the first step draws 24 before the sky is cached, then 16. 8004 → 7996 draws overall. The extra calls were Three.js UUID draws for the DataTexture and its Source in makeBackdropTexture. The first build starts an asynchronous bake. Awaiting its completion between comparisons twice reproduced the exact failure. Awaiting it **before** the first seed and requiring a DataTexture passed twice under that forced schedule and five times under the ordinary schedule. Repeated the whole 15-test file five more times successfully. No expected outputs, production files or visual parameters changed in this trial.
- N17. `SERIES=12 LENGTH=2 taskset -c 0,1 timeout 2900 python3 "$N/bounded.py" bash "$N/run-life" endure0 "$N/control" "$N/longcases" 2` then `python3 "$N/life-summary.py" endure0`. Control ran 144 games, 132 rematches, 720/720 views agreed. 60 actors with 41 registered handlers each after each round. At cleanup after 20 simulated seconds, no actor handlers, seats, queued inputs, active pieces or timers. 228601 checkouts matched returns, all 40 pooled pieces per run accounted for. Up to 24 known boards and seven inputs still reachable when the probe retains the disposed actor. Does not prove browser memory reclamation. 378640 active ms and five over 1 s. On 5397347, round four P3 at 451232, READY took 1090 ms after three retries and the repair another 852 ms, including 692 ms queued.

### N24 · Blind times on ordinary opponent boards

- `bash "$N/measure24" cpu24before "$N/hydrate"`, then `python3 "$N/prof24.py" cpu24before`. Node inspector over four simulated links and 12 games, four and eight players in both protocols. 75334 samples with 27303 attributed to game source. Harness timer lookup alone accounts for 24897. restoreBlindSnapshot was one of the largest game functions (690 self samples). Packet byte counting included mock delivery and cannot be assumed to represent native Steam. Treat the profile as a lead.
- `node --single-threaded "$N/blind24.mjs" receive4 "$N/hydrate" count blindExact`, also receive8. Measured 951892 + 775968 own-property checks on locked pieces and the same number on cells. No hidden cells in these two traces. The trial uses presence checks first, keeps own-property verification for possible stale markers and avoids allocating one callback per row. No own-property calls for these fields on either trace. Every row is still visited, including cells outside the current pieces.
- `bash "$N/check24" blindExact`. All 13950 and 33110 restored states deeply identical. Seed 250129331, 16000 constructed boards up to 1000 rows with 32000 restores, including 8460 with nonempty cell lists, all identical. All 15 focused tests passed including sparse rows, a stale accessor, zero and undefined times, and another blind application. `python3 "$N/clock-check.py" freshNow pilot24` matched 112 comparison files across 48 high-gravity games on the first 16 fresh profiles. Includes 164338 inputs, all 240 views agreed.
- `bash "$N/bench24" blindExact`, 4 passes per sample through decoded opponent records, 4 warm-up and 10 measured pairs in alternating order with explicit GC between samples. Shared CPU pilot showed lower CPU time on 10/10 pairs for each trace. Simple loops alone and sharing the callback alone were inconsistent or slower. Repeat this before quoting performance.

- N24 repeat `timeout 1120 bash "$N/quiet24"`. Two independent trials, CPU 2 isolated from other active jobs, fixed inputs and version zero before each sample, checksum verified. Median CPU ms per four passes, four players 221.52 → 164.93 and 217.87 → 171.03. Eight players 326.37 → 257.06 and 317.62 → 250.90. Candidate faster in 39 of 40 pairs. First four-player trial had one slow 282.50 ms sample. Median savings in this helper about 21–26%. No frame-rate or whole-game speed claim.
- N22 decision. All 960 views agreed across 192 games each way on the 64 reserved high-speed profiles. Waiting 459408 → 460016 ms (interval −22688 to +23760), stale 6852 → 6952, maximum 1312 → 1360 and six → seven above a second. Exclude the early-copy queue. No changes to gameplay, retry cadence or input order for this trial.
- N17 repeat `python3 "$N/life-summary.py" endure0 endure24` then `python3 "$N/stats-custom.py" pilot endure0 endure24`. All 720 views agreed per version. Trial N20 plus N24 measured 228684 checkouts matching returns. Same cleanup counts as control. Active waiting 378640 → 340000 ms (paired interval −102688 to 0), over 1 s 5 → 2, maximum 1968 → 1104 ms, stale 3679 → 3675. Only the two 5397347 profiles changed. On that link both protocols stayed at or below 992 ms in the trial. Do not extrapolate across networks. Follow with `timeout 4520 bash "$N/ten"`, two ten-minute games per profile.

### N17 and N24 · Visibility effects and longer games

- `bash "$N/trialstyle2" blind full_blind` on fresh names. Compared N20 against N24 on the same game builds, 24 games and 84 views per effect per build. Sampled every eighth step, including times, players, incoming markers, versions and cell coordinates and durations. Opponent hidden-cell observations 498115 and 1485834. All 120 recorded files including visibility digests matched across 119630 inputs. These are state observations. Pixel rendering requires a real display.
- `python3 "$N/pairspans.py" ten0 ten24`. Two ten-minute rounds per profile across 12 profiles, 104/104 views agreed in each build. 497696 → 463040 active ms, 12 → 11 over 1 s, p99 992 → 976, maximum unchanged at 1376. Aggregate change below the 10% threshold. Some tails worsened, including 1007042787 V2 from 1040 to 1376 ms despite lower total time. No lingering timers, seats or owned handlers.

### N25 and N26 · Simulated sender saturation

- `bash "$N/low"`, 768000 bits/s FIFO per sender, 80–240 ms, identical drop and jitter profiles. Four prior seeds and four from `random.Random(311220260503).sample(range(11000000,90000000),4)` each way on both protocols. All 192 views agreed per version. Total wait 403536 → 394784 ms. Over 1 s 42 → 52 and stale 20 → 43. Paired intervals all span zero. Worst case P2 on 21943597 V1 at 220624, 2080 ms. First reply sent 224 ms later, service including backlog 1612 ms plus 229 ms propagation, zero retries, zero ordered blocking. The retry at +1124 was already queued before it arrived.
- `python3 "$N/rate-cut.py" low0 low24`. Candidate V1 208013443 host upload bytes and 47 waits over 1 s. V2 100178793 and five waits over 1 s. Independent 32-seed comparison under way. Default V1 and opt-in V2 remain as prescribed. No real network throughput or desktop claim.

- Independent N25 panel. 32 links from `random.Random(311220260511).sample(range(1550000000,1920000000),32)` at both protocol versions. `python3 "$N/rate-cut.py" thin0 thin24`. All 768 views agreed per build. Waiting 1649232 → 1482496 ms (−10.1%). V1 paired difference −96640 ms (interval −190880 to −1936) and V2 −70096 ms (−115456 to −24048). Over one second 145 → 142, stale 81 → 79, p95 992 → 1008 ms, p99 unchanged at 1328. The first small panel’s rise in stale movements did not repeat. Still a serious tail under saturation. V1 maximum 2032 → 2112 ms, V2 1744 → 1440. V1 trial upload 826069447 bytes and 118 holds over one second. V2 397558808 and 24 holds. Distinct simulated timelines. The raw snapshot default requires real two-machine evidence.
- N27. `python3 "$N/peaks.py" thin0 thin24` and `python3 "$N/reports27.py" u27now u27base`. The new peak occurred in round two, P3 on 1653663374 V1 at 241760 ms, placement 159. Reply after 480 ms. In the 5869 ms since the host queue was last empty it had accepted 688600 bytes. Deltas accounted for 476127, keyframes 127998, recovery 41185 and other messages 43290. First repair cost 1303.92 ms already queued plus 104.89 ms to send 10069 bytes, 80 ms propagation, 134 ms ordered waiting, no retransmission on the first repair itself. Do not treat every millisecond as reclaimable.

### N24 · Compatibility decision

- ADR-0026 and `tests/unit/match-compatibility.test.js` require review of the versus-rule module digest even for equivalent refactors. Only `src/core/blind.js` in that list changed. This is a presence check before removing stale markers. It changes neither the marker values nor any game rule, time step, wire field, owner or restore order. Keep version 19. Re-pin the source digest from 2bd6fc953f4b4c61 to 0cb630de4c67aa0c. Preserve all wire and gameplay fixture pins. The 32000 generated, 47060 captured and 48 effect-specific comparisons plus 12 mixed games support interoperability. Initial failure preserved in N24-ci/before-pin.log.

### N26–N29 · Reject counters, cancel decisions and spectators

- N26. `python3 "$N/reasons.py" r25base r25now` counted 619109 → 620921 packets, 119007 → 119784 rejected. Older plus repeated guest snapshots explain 113739 + 4498 → 114557 + 4438. On the candidate, 272 equal and eight older input hints were rejected. No sampled ordered gameplay input envelope was rejected. Twenty-seven host pings classified as other. These counters are distinct from late moves at the placement boundary. The observer preserved all 112 prior output files per side on 16 profiles. Leave validation intact.
- N27. `python3 "$N/reports27.py" u27now u27base` reconciled packet counts, bytes and the time since the queue was last empty. All 16 queue captures across both builds matched their uninstrumented outputs. On 1653663374 V2 the largest hold was 880 ms with zero sender backlog on its first repair. This one paired observation does not justify changing protocol negotiation.
- N28. `bash "$N/variants" counter hot_potato standard`, two versions, two protocols, four link seeds 5397347, 1007042787, 772676 and 1981491992. Profiles 4, 4, 13 and 10. Each style had 24 games and 84 views per version. Counter 58341 inputs and Hot Potato 59713 inputs, 60 identical result files each compared to start. Counter 901 holds, 357872 ms active. Hot Potato 198 and 83216. Standard 97792 → 87920 ms, 6 → 4 holds over one second. Level, style and player counts vary across profiles. Compare within each pair.
- N28. `python3 "$N/shapes28.py"` saw extra nine-cell rows with the same pieces placed, score, cleared lines and preceding masks at the first positive mismatch in 507/899 active holds in Counter against 24/222 in Standard. Of those, 95 versus seven also had aligned input, no active local physics and empty visible queues, accounting for 40336 and 5040 ms. These observations are upper bounds on an investigation set, not predicted savings.
- N28. `python3 "$N/compare-cancel.py" cancel1` tracked actual queue removals by seat, round, attack ID, index, hole, attacker and color. The observer matched 60 control outputs. Of the 95 aligned Counter samples, 91 had no corresponding guest insertion in a five-second lookback. Nine canceled exactly what the host inserted. Five also had a subsequent zero-cancel self notice. In 80 there was no matching local cancellation. Only six of those 80 had evidence of one whole newest attack, no spent keys and a single placement between insert and sample. A matching shape by itself cannot establish the cause.
- Reproduce P2 on 1007042787 V2 round 1. At placement 54 the guest canceled r1-a15 rows 0 and 1 from P3 and r1-a16 row 0 from H0 at 48800 ms. The host inserted the same rows at 48992 ms. Attack 17 credited four with zero canceled. At 49272 ms snapshot 1272 and input 235 agreed on 56 pieces, score 14245 and 29 lines. The same seven occupied masks were followed by 511,511,511 on the host. Recovery began at 49816 ms and lasted 1296 ms. `late-garbage.js` guards full cancellation for good reason. Before any repair, require independently verifiable exact rows, predicted piece, score and placement order including intervening locks. Existing full-cancel fallback tests must keep passing.
- N29. `QA_CPU=2 bash "$N/do-watch" viewers3` after fixing a missing test import and end-of-round observation in the disposable harness. Six profiles × three games yielded 90 agreeing views including 18 spectator views per build. All 12 rematches proceeded with player votes. No spectator in the four-player results or simulation. Simulated cleanup checks passed. No claim about live spectator rendering.

### Final checks · 160 primary profiles, cross-checks and N30

- `python3 "$N/clock-check.py" final checked9` matched all 1920 recorded outputs across 480 games, 1920 views and 1303028 inputs. `python3 "$N/stats.py" all baseline final` yielded 2853088 → 2395344 active ms (−16.04%, paired 95% bootstrap interval for the difference −551248 to −364544 ms). Over 1 s 69 → 50, interval −41 to +3. Stale moves 148 → 170, interval −38 to +83. Peak 1376 → 1312, p95 unchanged 752, p99 1008 → 992. No claim of reliable improvement for p99, extremes or stale commands. Twelve cross-profiles with both protocols on 2/8 players and V2 on four matched 144 views per build. Total active 155760 → 138672, stale 720 → 722, peak 1312 → 1104.
- `bash "$N/evaluate" final baseline combo` analyzed the 207 completed strict runs. 753 matched flashes, 467 host locks, 103 completed multi-wave matches, two shared-hole cases. Two flashes resolved at the clock boundary, one drop unable to arrive by timeout and one unfinished multi-wave at timeout. The 208th was **not a strict pass**. Preserve `incident30.log` and `incident30-lifts.json`. No acceptance condition was removed.
- N30. The three published game results for 1333584848 agreed, yet a strict snapshot observer failed at 196896 ms. `QA_CPU=3 bash "$N/count-save" "$PWD" 1333584848 196896 P1 final30` and `WHEN=184580 RADIUS=1390 SEAT=P1 python3 "$N/count-compare.py" final30`. P1 had already split incoming attacks 95 and 96 in round two after the first 79 pieces. Host applied them together. At placement 81 both had 51 lines and 21325 points. P1 accumulated 33 singles, seven doubles, one quad, host 31, eight, one. Placement 103 had 39/8 against 37/9 at 62 lines and 26165. All other lift comparisons passed including cells, score, level, active piece and next deal. Pre-repair counts were already 39/8. The discrepancy lasted through this drop. After respawn counts agreed. The original revision followed a different path and did not reproduce on this seed. The same failure class exists on the original revision in N19.
- Intervention. `QA_CPU=3 bash "$N/save30" "$PWD" 1333584848 184560 P1 alt30` used the original five game-dependent late-garbage functions for P1 on the same path during 181000–186000 ms. 54 calls including two repair attempts. All 3341 records through 186000 ms, and the entire 7031-record run plus repair observations, remained equal. No late correction on P1 between 175520 and 187392. This isolates the original mechanics at the first difference. It cannot rule out changed network schedules exposing the issue more often.
- N31. In the held-out runs P3 on 1302596354 at 121560 ms in round one waited 1696 active ms plus 112 busy. At 122184 the host sent a repair with no retry. It spent 43 ms in sender service, 196 in transit and 939 waiting on `game:garbage:sent` from the same millisecond with three retries. Validate any change against identity, cancellation, cursor and elimination invariants. A shorter ordered queue is not a guarantee of faster end-to-end recovery.

### Final checks · Reserved and operational results

- Independent outcome run. `bash "$N/paired30"`, `python3 "$N/match30.py"`. Repeated all 48 links per side. Matched 336 start captures and 423 comparable final outputs on the 47 passing strict links. On 1333584848 the independent diagnostic matched the full timing and byte budgets from the failed check and the separate replay's metrics. This provides complete published outcome coverage without dropping or relaxing the failed assertion. 144 games, 576 agreeing views per side. Active wait 879408 → 742624 ms (−15.55%, paired interval −178896 to −93408). 2016 → 1685 holds, over one second 29 → 25 (−18 to +10), stale 53 → 56 (−25 to +32), p95 784 both, p99 1040 → 1056, peak 1408 → 1696.
- N30. `python3 "$N/pair-counts.py" control30 replay30` used the first non-busy observation at matching seat, round, life, placement, total lines and score on each side. It checks counters 1 to 4. Across 69438 → 69637 aligned keys, 150 → 163 differed and 85 → 68 combinations of player and round showed a difference. Requiring equal weighted totals in these four buckets left 70 → 100 records across 11 → 12 combinations. These can span many subsequent placements. There may also be in-flight corrections or larger clears. No first successful correction in the candidate changed the counts and produced a difference at otherwise equal host totals among 7341 sampled updates with repairs. The auxiliary comparison is stronger than the published result contract. Treat this as an open correctness risk.
- Across both four-player panels, `python3 check-pauses.py` in the companion kit matched 98 → 75 long holds. 43 of 75 had retries on the first reply, 35 had queue delay, six had both. Of 16525 blocked ms in these first replies, 5174 followed a board message, 3728 an attack notice, 3668 a line-clear, 2384 a heartbeat and 1571 a prepare message. Only three avoided both retry and delay. These overlap other causes and are not all recoverable.
- N31. `QA_CPU=3 bash "$N/count-save" "$PWD" 1302596354 120840 P3 final31`, repeat on control as original31, `python3 "$N/inspect31.py"`. Same outcomes as the panel. For these three games 15440 → 17536 active ms and 704 → 1696 peak. At 120840 ms the guest has consumed P2's green row 61. Frame 3291 has 61 and H0's red row 62, same hole, acknowledgement 559. Pending inputs are left rotation 560, right move 561 and hard drop 562. Snapshot 3299 follows in the same step and acknowledges 562. Both have 138 placements, score 25510, 54 lines and Z at y=2. The guest has only 62 pending, but the host has the guest's entire stack plus the **green** row. `observeSharedHole` currently requires the position just before the drop. A future experiment must verify the rotation, motion, exact drop, row survival, lock and both poses. Do not relax the acknowledgement test alone. This is a candidate trigger separate from the queue delay.
- Final checks on `1db94b4e`. `bash "$N/verify-final"`, checksuite.py verified 1765 unique files. 766 focused tests, all 34199 full-suite checks and three existing skips, one pass without reruns. 20 partition tests, 84 migration cases per protocol, one refresh per protocol. Both directions in mixed-version games, 12 matches and eight rematches, 48 agreed views. The 12 cross profiles matched 13 completed flashes, 15 lifts and one multi-wave. `bash "$N/final-endurance"` on 12 longer profiles matched all 74 previous captures. 144 games, 132 rematches, 720 views and 499297 inputs. All 60 actors released active pieces, timers, seats, owned and wire handlers and queued recoveries. Pool reuse matched releases, 228601 → 228684. No GPU evidence.
- Static checks passed including deterministic simulation, architecture and type safety. 258 files with type-checking pragmas, one above the 257-file minimum. The new input-arrival-window file is eligible for inclusion in the minimum. Shared lint policy permits 31 existing errors and reports 2773 warnings. No output on the 17 changed code and test files. No actual Odyssey idle baseline, so perf gate validates the self-tests and shape only. Production build 2489 → 2490 transformed modules, 81 → 56 seconds wall clock in single runs with different load. Entry closure 12 KB both, main 1249 → 1250 KB. Main chunk 1256.73 → 1256.88 kB (376.33 → 376.37 gzip). Phaser 1387.05 kB and Three 1677.38 kB unchanged. 12 warnings in each build including mixed imports and the >1700 kB threshold. Boot, IP and Pages artifact checks passed.

### Final timing and less severe links

- `bash "$N/ordinary-test"`. 70 pairs across clean, fixed 65 ms, mild (15–60 ms, 1% loss) and lossy (50–150 ms, 5%) profiles with 2/4/8 players on both protocols. The five random profiles each used six seeds from `random.Random(311220260604).sample(range(2027000000,2098000000),6)`. Deterministic entries used one. 210 games and 924 views each. 64 paired links unchanged, 729 → 717 holds, 138832 → 136736 active ms (−1.51%, interval −5952 to +1024). p50/p95/p99/max identical at 176/352/512/912, stale commands 1989 → 1995. No clear benefit in this range.
- `bash "$N/silent-test" bench offline` with the other workloads finished. CPU 2, single-threaded Node 24.22.3 with exposed GC. The eight paired history runs used the same 5198 frames, 27473 calls, 12 warmup and 80 timed traces. Same digests. Median wall time per trace **23.691 → 14.053 ms** (−40.68%, ranges 22.212–26.213 and 13.065–16.183). Across the measured repetitions, median GC events 55 → 13. The 200000-check decision comparison, all 9380 decoded snapshots, 47060 restores and 32000 constructed restores matched. History row encodings 571992 → 42803, array slices 24121 → 0.
- Host input admission on 100800 calls, ten paired runs on seven simulated clients. Median CPU at 30 arrivals per second each 35.979 → 6.816 ms, at 240/s 315.947 → 6.858 ms. 200000 randomized decisions unchanged. Marker removal for visible boards only, four passes of 13950 or 33110 captured player states, two batches of ten pairs. Median CPU on four-player trace 221.00 → 163.99 and 222.19 → 163.40 ms. Eight-player trace 341.69 → 268.32 and 332.77 → 271.56. These are isolated functions and synthetic rates.
- Eight alternating pairs of the existing offline simulation script. 10800 ticks per mode, 200 cascade repetitions. Seed 8088, Standard, 1000-row Infinity, 60/144/240 and uneven frame intervals. The three digests were identical on all 16 runs. Median of median/p99 µs before → after, Standard 1.072/4.002 → 1.087/4.302, Infinity 6.585/69.799 → 6.625/74.657, cascade 541.906/1407.262 → 547.394/1451.617. No meaningful timing change. Median GC events stayed 4, 5 and 4. Retained heap deltas after GC were −108472 → −108504, 259128 → 258992 and −91368 → −91320 bytes. Signed deltas reflect the measurement boundary. No desktop performance or GPU memory inference.

### Final diagnostic repetitions · N3, N30 and protocol selection

- `python3 check-pairs.py` and `python3 check-pauses.py` in the kit. Across 208 V1 four-player links, 624 games and 2496 views per build, active interruption time 3732496 → 3137968 ms, down 594528 ms (15.93%). 161 links improved and 47 worsened. 8563 → 7263 holds and 779 → 602 retries on host repair messages. p50 and p95 unchanged 400/768 ms, p99 1024 → 1008 ms. Pooling the previously explored and fresh groups is descriptive. The reserved links provide the independent comparison.
- N3. `python3 "$N/late.py" main30control main30end control30 replay30 priorV2 currentV2`. V1 1692567 → 1693903 commands. Late rejections 201 → 226 (paired interval for the change −43 to +93). Expired 172 → 162. Stale commands associated with a fast copy that arrived at or after the observed placement change 105 → 129. Lost copies 46 both, stalled contacts overlapping recovery 64 → 53. These labels describe the placement of a rejected command. They do not establish why the player sent it or which intervention would have prevented it. Leave timing, rate rules and sequence admission unchanged.
- N30. `python3 check-clear-counts.py`. Over both V1 groups, 462 of 301335 → 579 of 302010 aligned observations differed in the four counters. Paired interval for the change −100 to +377 records. Affected player-rounds 332 → 324 out of 1872, interval −50 to +34. Equal-weight disagreements 149 → 279 across 46 → 52 player-rounds. Last recorded comparable non-busy states differed 8/1073 → 2/1043. The rest lack a matching final observation. These are independent samples of internal stats, not disputes over the published winner. For 1052868720 round 2 P3 at 184400 ms both sides gained one single. Guest had 27 singles and two doubles, host 25 and three at placement 72 before the difference was observed at 73. No evidence to justify changing statistics on the basis of a matching total.
- V2. 48 held links on both versions, 144 games and 576 agreeing views per version. 822432 → 725088 active ms (−11.84%, paired interval −145328 to −49056). Peak 1264 → 1440. Over a second 20 → 25. Default V1 versus opt-in V2 on the same final revision and seeds, uploads 1238849517 → 595817964 bytes (−51.91%). Active 742624 → 725088 ms (−2.36%, within noise), 25 over one second on each, stale 56 → 76. Protocol changes can change network draws and ensuing inputs. Do not infer latency savings from byte savings. The flag stays off as required by ADR-0013.
- Electron packaging unavailable offline. The package wrappers are present, the executable, path file and cached Electron distribution are absent. No downloads. No live networking, gamepad, visual, audio, physical display or GPU evidence.

### Last verification pass

- Additional strict V2 checks. `bash "$N/strict-v2" strictV2start` and `bash "$N/strict-v2" strictV2end` matched 336 output files per side under independent observers, 48 links and 144 games each. The original code had no newly instrumented lift or flash events. Candidate matched 110 placements and 161 line flashes including 20 completed multi-stage observations. One resolved at timeout. No strict V2 comparison failed.
- `Serenity-Blocks-Overnight-2026-12-31.zip` is a separate local artifact. Verify its SHA256SUMS after extraction. `python3 check-results.py`, `python3 check-pairs.py`, `python3 check-pauses.py`, `python3 check-clear-counts.py` and `python3 check-bench.py` recompute the tables. Run `bash reproduce.sh "$BEFORE" "$AFTER" trigger` on two prepared checkouts for the new worst four-player case. The README describes the strict failure, full runner arguments and exact revisions. The replay data uses simulated players. The bundle is incremental and needs a clone containing the starting commit.
- Branch policy. All 12 implementation and regression commits are Tier A. No Tier B change needs a hardware rollback. No merge, push, publication or deploy. No theme, hardware setting, transport default, gameplay timing, scoring, balance, dependency or lockfile edits. The sole source pin change is the reviewed N24 compatibility digest.
- `npm test -- --no-cache --maxWorkers=2 --reporter=verbose` passed 34199 cases across all 1765 files, three existing skips, zero failures, 1031.28 seconds. Compared the full test names with multiplicity across both final runs and the baseline. All 34076 original passes and all three skip identities were present. Additions by area were 105 crossed-garbage, seven drop-hint, four board-history, four input-rate, two snapshot and one Blind case. See `data/test-coverage.txt` for titles and digests.
- Checked the exact Git blob ID of all 2959 starting and 2960 final tracked files under `src` against the two replay trees. The 17 changed source and test hashes match the archive manifest. The portable correctness run repeated 200000 decisions, 32000 constructed restores, 47060 player restores and 9380 snapshot comparisons. The 9382 trace records include two external baseline markers, one per trace.
- Replayed the extracted kit's `incident`, `trigger`, `matched-path`, `recovery` and `strict-counts` cases. The 1376 ms incident and 1696 ms trigger matched their captures. The strict count check still fails. Its observation file matched the original failure byte for byte. Reconstructed all ten changed paths under `src` from the incremental bundle on a fresh baseline copy and verified the three offline digests and the 1696 ms trigger.
- The reconstructed sources also passed the 20 partition, 168 migration and two refresh checks. They reproduced the identical strict count failure without using the installed game source for the changed modules.
- The extracted ZIP repeated `heldV2` on all 48 pairs. All 480 outputs per side, including the strict observations, matched their previous captures after decompression. Across those sessions the fake clock counted 58 → 75 timers just after disposal, all gone after 20 simulated seconds. On the 208 V1 links it counted 353 → 327, also zero after 20 seconds. These counts cover the whole test process. The ownership checks are separate. No unresolved checkpoint failures or source work in progress.
- `python3 check-pauses.py` independently matched each >1000 ms duration against the saved first-reply records. The 208 connections each produced 12 player results. Mean suspended time per player per game was 1495.391 → 1257.199 ms. Connections with at least one interruption over one second fell from 53 → 42 on the original 160 and 21 → 17 on the reserved 48. This is a per-game total across pauses, distinct from the latency of an individual command.

## 30 December 2026 · Incoming rows during a hard-drop clear

- Phone follow-up on the 1664 ms pause, started 2026-12-30T22:04:57+01:00 in Europe/Stockholm. No new overnight window.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `283a4eb9b61a9a1ecf330ffa97533855214586c9`. Local main and origin/main both `a99af958`.
- Last verified code commit `51c86215`, 22:54:46 Stockholm. Offline verification complete. Next investigate the 1376 ms wait on 5397347.

### Finding

| ID | Subsystem and ownership | Evidence and impact | Tier and risk | Correction and verification | Status |
|---|---|---|---|---|---|
| G5 | Four-player FFA. `src/core/multiplayer/ffa/late-garbage.js` and `garbage-insert.js`, peer prediction | The host spent four incoming rows just before a hard drop. The client was already flashing its double, missed the host's line, discarded the spent queue and requested recovery. The input barrier stalled for 1664 ms. | A, moderate. Replacing live physics could duplicate points or change attacks. Old rows must never cross a respawn or migration. | Replay both orders on detached wells. Confirm the full result and wait for the same lock to finish before applying the missing rows and credit. | Reproduced on the original, corrected in the targeted replay |

### Reproduction and root cause

The archived follow-up record for link 946123191, round 2, P1 at 195184 ms and its three-game metrics reproduced byte for byte on the starting revision. Times below are simulated and relative to the original input hold. Both versions matched through 185 observations in the incident capture.

1. P1 dropped J number 96 for a triple, then spawned L number 97 at −1040 ms with 45 lines and 18280 points. Attack 98 came from P2 with mask 6. Attack 99 came from H0 with three masks of 1. The host inserted all four rows after the triple and credited one line. The peer already had an L and sent four moves left and a hard drop, sequences 395–399. Its L completed a double at −784 ms. Snapshot 5093 at −720 ms finally showed both incoming attacks.
2. At −704 ms snapshot 5097 acknowledged 394. The host still had the L at x=4, y=2, with 46 lines, 18555 points and rows `32,104,1016,1022,127,511,511`. P1 was animating the double with 47 lines, 18880 points and rows `32,104,1023,1023`. Both piece cursors were 222182. The old repair required a falling piece. Snapshot adoption replaced the four pending rows with an empty queue. Snapshots 5097, 5098 and 5099 counted as three disagreements. By spawn 98 P1 had `32,104` instead of `32,104,127,511,511`.
3. The host began recovery at −192 ms. The guest froze at time zero with sequence 404, while the host had 399. The first ordered READY took 876 ms, including 631 ms waiting for rotation 400, sent at −304 ms. The rotation took 1180 ms to arrive, including three retries. Both fast copies at 0 and +528 ms were lost in a burst. The host applied 400–404 at +880 ms. The hard drop started another cascade. The first board reply left at +1320 ms and took 343 ms, including 156 behind a frag notification. No board retransmission was needed. P1 regained control at the +1664 ms step.
4. After the change, only the disagreement count differed immediately after 5097. The live animation, pending commands and regular snapshot queue adoption stayed intact. The correction ran once at 194640 ms (−544 ms), after the clear and before the next spawn. The guest still had input 399 with only 396 confirmed. An independently instrumented replay compared the guest here with the host at 194880 ms. The cell types, body groupings, garbage colors, outgoing hole masks, back-to-back status, preview, cursor, level, speed, remaining lines, counts, 48 lines and 19155 points all agreed. No recovery crossed the original pause. The fix avoids the unnecessary request. Delivery time for an actual blocked movement can still be high.

### Scope and controls

- Applies only to a known queue on a live peer during the first wave of a multi-line clear. Requires the same life, round, host, migration epoch, deal and fixed-level rules. The recorded board must explain the pre-drop position. Replaying the incoming rows must reproduce the host's exact settled well and one line of credit. Pending horizontal commands have to reproduce the pose and the same translated landing.
- The pure cascade solver checks both orders. The attack holes, cells and scoring must agree without extra waves or a perfect clear. A weak map ties the single-use result to the combo for this lock. The next local insertion checks the actual settled grid and credit again before applying it. No change to authority, sequencing, retries, command timestamps, game rules, RNG, animation, quality settings or visuals.
- `tests/unit/online-session-crossed-garbage.test.js` adds 19 cases. Before the fix the positive scenario called `_requestResync` once. Now it verifies the flash, duplicate delivery, pending inputs, score, generator, attack masks, next spawn and subsequent drop. Twelve invalid proofs still trigger recovery. Five invalidations between snapshot and spawn discard the correction. In a separate x=9 control, identical final cells would conceal a second attack wave. The host reaches five lines and 1645 points, so recovery remains necessary.
- The first targeted run passed 375 of 376 after the production change. The compatibility test detected the changed source of `insertLocalGarbagePrediction`. The change in `garbage-insert.js` calls `finishCrossedClear` only for local prediction. Per `tests/unit/match-compatibility.test.js`, updated only the source digest from `3c9ab29584f7d9f1` to `2bd6fc953f4b4c61`. Version 19, protocol fields, rule fixtures and host behavior are unchanged. The rerun passed all 376.

### Controls and measurements

Node 24.22.3, Vitest 4.1.12, Linux x64 cloud. Independent simulated endpoints on a 16 ms clock. No live Steam, relay, GPU or physical input tests. Compared a separate copy of the clean starting revision against the changed tree. Verified the previous rotation kit's checksums and reused the harness. Checked hashes of the modified files throughout.

- **Controlled delay test.** On the corrected well the simulated player naturally preferred a different move for piece 98. To rule that out as the explanation, a separate run replayed the original flip, three right taps and hard drop for P1 and restored the starting link's generator state at the first send. The old run reproduced the original metrics byte for byte. Both versions recorded three retries on rotation 400. The five sends took 1180, 1148, 1116, 1084 and 1052 ms respectively. The fast copy carrying all five inputs was lost. The host applied each command once, in order, at 196064 ms in both versions. During the original incident the input hold went from 1664 ms to none. P1 reached J 99 with 50 lines, 19975 points and `32,104,511`, matching the original host. This diagnostic is outside the main panel.
- **Unrestricted replay.** P1's peak across three games fell from 1664 to 656 ms (−1008 ms, −60.6%). P1 had 18 → 15 holds and 8784 → 6384 ms active time lost (−27.3%). P2's peak remained 656 ms. P3's rose from 560 to 656 ms. The combined total went from 16048 to 13904 ms (−13.4%), 37 → 35 holds and one → zero over a second. Neither run rejected a stale placement on this connection. The number of drops rose from 1932 to 1951. Subsequent play and which messages suffer loss can change once control is retained.
- **Four-player panel.** V1, level 1, default attacks, three two-minute timed FFA games per link, two rematches. Seeds 517564, 525483 and 533402, link offset 541 per endpoint. Per-sender upload 2 Mbps, 80–240 ms one-way, 8% loss, 5% three-packet bursts, 2% duplication and 15% reordering. Active holds count suspended input with a live piece outside physics. Counts include barriers with no active time. The 144 previous control profiles matched the previous kit's timing, endpoint and traffic files byte for byte. Chose 16 fresh links before comparison using Python `random.Random(301220262205).sample(range(1000000000,1100000000),16)`. The list in `fresh` has SHA-256 `a79009c0744c17708c6bc25c140ff97e845b50e687e499c0048653c3f8fd0097`.

| Four-player V1 | Holds | Active ms | p95 / p99 ms | Maximum ms | Over 1000 ms | Stale commands | Predicted final boards differing from host |
|---|---:|---:|---:|---:|---:|---:|---:|
| Previous 144 before | 5890 | 2562688 | 752 / 1008 | 1664 | 63 | 140 | 534 |
| Previous 144 after | 5888 | 2560544 | 752 / 1008 | 1376 | 62 | 140 | 532 |
| Fresh 16, either version | 659 | 292544 | 784 / 1008 | 1168 | 7 | 8 | 53 |
| All 160 before | 6549 | 2855232 | 752 / 1008 | 1664 | 70 | 148 | 587 |
| All 160 after | 6547 | 2853088 | 752 / 1008 | 1376 | 69 | 148 | 585 |

- Only link 946123191 changed on the measured counters. In particular all 16 fresh links were unchanged. The aggregate −2144 ms (−0.08%) is noise. A 10000-draw paired bootstrap grouping all seats and rounds per link gave a 95% change interval of −6432 to 0 ms. No evidence of faster multiplayer generally.
- The panel recorded 6780 → 6778 recovery chunks, 609 → 607 retries, 4131194946 → 4131070826 bytes uploaded by hosts. Waiting behind earlier messages for board transfers rose from 244334 to 244849 ms, including 107549 → 108018 ms behind full snapshots. On the changed link validation rejections rose from 7268 to 7360, comprising older sequences 6948 → 7002, equal sequences 316 → 352 and other checks on pings 4 → 6. These are separate from stale gameplay commands. In each version 134 of 148 stale commands were on the correct piece at send, 14 were already one behind, zero were rejected during a hold.
- **Compatibility.** Twelve additional pairs had identical metrics, timing and transport counters. V1 and V2 each include one eight-player level-5 link and two level-9 duel links. Six more four-player links use V2. The same seed under V2 had a different worst pause of 1152 ms in both versions. New hosts with old guests and old hosts with new guests each matched the corresponding guest version's metrics, endpoint counters and timing summaries on both protocols (12 games, eight rematches, 48 views).
- **Combined.** 172 profiles per revision, 516 games, 344 rematches, all 2064 published views agreed per revision. No failed rematch, stuck seat, decode or send failure. Immediate pending timers 273 → 271, zero after 20 simulated seconds. Locally predicted end rows still differed in 629 → 627 observations, distinct from published results. Validation failures 1278176 → 1278268. Stale placements remained 868 across all player counts. All 20 partition cases agreed on winners, ten each under two-way and outbound-only interruption. Both protocols passed 84 migration cases and one refresh test apiece.

### Next investigations

1. **1376 ms on 5397347, P3 at 156688 ms, round 2.** Repeated against this revision and verified the earlier capture byte for byte. At spawn 30 the guest had spent attack 63's four rows. The host also spent 64. By snapshot 4015 both had applied sequence 129 and showed placement 31, 15 lines and 5625 points. Attack 66 had also crossed a lock. Occupancy still differed. The reply started after 160 ms, took 1215 ms with three retries and no earlier packet blocking it. Prove the order across those placements before attempting any correction.
2. **1312 ms on 888754938, P2 at 78920 ms, round 1.** Also reproduced byte for byte. The first reply started after 832 ms and took 472 ms including 313 ms behind a full snapshot. Separate the readiness delay from the transfer.
3. **1296 ms on 525138935, P2 at 303816 ms.** The reply waited 372 ms behind a line-clear message. Check the original event sequence before changing transport policy.

### Verification and saved work

- Type checking, TypeScript ratchet (257 files), architecture fitness, dependency boundaries (2687 modules, 10213 dependencies), theme lifecycle, release checks and CI lint passed. CI lint counted its existing baseline of 31 errors with 2773 warnings and zero fatal errors. The four changed files have no errors. One existing long-line warning remains in `garbage-insert.js`.
- Standard and Infinity seed 8088 each ran 10800 ticks. Their replay digests and the 995-step cascade matched the original byte for byte. The budget gate passed its self-tests and reported the missing Odyssey steady-state baselines. No hardware throughput claim.
- Full suite in three non-overlapping groups, 1765 of 1765 tracked test files verified by path. 34076 passed, zero failed, three existing skips in Three.js precompile and Crystal Cave shader tests. Groups of two, four and 1759 files took 132.76, 50.72 and 1012.04 seconds. The groups isolate heavy asset and timing tests with unchanged assertions.
- Vite 7.3.8 transformed 2489 modules in a 70 s build. Entry and main static closures were 12 KB and 1249 KB. Eleven mixed-import warnings. Shifting Sands 1971.19 kB and Odyssey gameplay reveal 2295.30 kB exceeded the 1700 kB warning threshold. Boot closure, IP string and Pages artifact checks passed. Built in a temporary copy of the materialized tracked files with the same dependencies and source hashes because the checkout had 213 MB free. Used a Git-blob-verified local copy of the sparse checkout's missing playtest HTML for the Pages step. No remote audit, live Steam, Electron packaging or publication.
- 22:05–22:09 Stockholm. Verified the previous kit and reproduced the original event. Started the independent controls.
- 22:12–22:18. Reproduced the smaller failure, verified the local solution, added negative cases and checked the compatibility pin. A test setup initially pushed into a null input queue. It now supplies the intended array.
- 22:20–22:36. Static checks, mixed peers, winners, migrations, independent host observations and controlled delay replay. Corrected a name collision in the temporary observer, reran it and checked byte equality. Two result-collection aliases collided with script names after the underlying tests passed. Read their original outputs directly, added the V2 replay of 946123191 and validated all expected counts.
- 22:45–22:54. Completed the broad comparison and full suite. Reviewed the patch against the frozen hashes, built the production artifact and verified code commit `51c86215`. The report commit follows it.

### Repeat from the repository and kit

Use the extracted `Serenity-Blocks-Crossed-Clear-2026-12-30.zip` README to prepare the original and updated directories. From the kit, the first two runs reproduce the same incident under the normal player policy and then with the original five commands and their delivery delays held constant.

```bash
bash run.sh "$BEFORE" "$AFTER" incident
bash run.sh "$BEFORE" "$AFTER" delay
bash run.sh "$BEFORE" "$AFTER" verify 946123191
bash run.sh "$BEFORE" "$AFTER" follow 5397347 156688 P3
bash run.sh "$BEFORE" "$AFTER" follow 888754938 78920 P2
bash evidence.sh
```

Repository checks from the game root used the following commands. Keep the two single-worker groups separate on a constrained runner.

```bash
node_modules/.bin/eslint src/core/multiplayer/ffa/{late-garbage,garbage-insert}.js tests/unit/{online-session-crossed-garbage,match-compatibility}.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,ffa-garbage-recovery,ffa-net-event-log,online-session-attack-parity,online-session-gravity-recovery,online-session-board-recovery,online-session-crossed-garbage,garbage-settle-clears,garbage-settle-grid,versus-rules,match-compatibility,ffa-resync-input-barrier-integration}.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run lint:ci
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js tests/unit/protocol-wire-source-contract.test.js tests/unit/session-geometry.test.js tests/unit/rainbow-terraces-theme.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js' --exclude='tests/unit/rainbow-terraces-theme.test.js'
GOMAXPROCS=2 NODE_OPTIONS=--max-old-space-size=4096 npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

---

## 30 December 2026 · Keeping a rotation pending across a late garbage clear

- Targeted phone follow-up, started 2026-12-30T20:41:16+01:00 in Europe/Stockholm. No new overnight window.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `992b768d7c06953d30ec111c4e92ec7757707feb`. Local main and origin/main both `a99af958`.
- Last verified code commit `58580460`. Verified offline at 2026-12-30T21:57:52+01:00. Use Git history for the latest report commit. Next investigate the 1664 ms pause on 946123191.

### Finding

| ID | Subsystem and ownership | Evidence and impact | Tier and risk | Correction and verification | Status |
|---|---|---|---|---|---|
| G4 | Four-player FFA. `src/core/multiplayer/ffa/late-garbage.js`, `tryPeerBoardRepair` | Snapshot 4938 confirmed the incoming clear. An outstanding rotation prevented local verification, then queue adoption lost the known row. The next lock left a different board and triggered 1328 ms of lost control. | A, moderate. Trusting an unconfirmed turn can move the piece, duplicate credit or hide a real disagreement. | Replay the one tap on a detached, verified well. Compare against host insertion, the next lock, repeated delivery, rejection paths, rematches and migration. | Verified in simulation, 58580460 |

### Exact reproduction

The archived follow-up record for link 374521680, P1, round 2 at 188800 ms and its three-game metrics reproduced byte for byte on the starting revision. Times below are simulated, relative to the original input hold. Both runs matched through 263 observations of this seat in the capture window.

1. P1 dropped O number 87, then spawned J number 88. P2's attack 78 arrived one spawn late on P1, one row with hole mask 512. The host actually inserted it at 188160 ms and credited one extra line. P1 rotated the J left before hearing that result.
2. At −480 ms snapshot 4938 acknowledged command 358. P1 still had 359, a left turn at placement 88. Both pieces were at x=4, y=2 with generator state 193769 and interval 720. The client had rotation 3, 35 lines, 14365 points, 14 lines remaining and rows `3,3,3,599,767`. The host showed rotation 0, 36 lines, 14640 points, 13 remaining and `3,3,3,599,766`.
3. Originally, the pending command prevented a repair before normal snapshot adoption cleared the queue. At spawn 89 both sides showed 36 lines and 14690 points, yet P1 had `3,3,771,855` against the host's `3,3,771,855,1022`. Comparing just points or lines would miss the problem. A full recovery began at 188800 ms. The host sent the first reply 112 ms later. Its simulated delivery took 1204 ms, including 33 ms service and three retries, with no delay behind earlier traffic. The next simulation step accounts for the remaining 12 ms. All 1328 ms were playable time lost.
4. With the change, the first different observation was the result of that same snapshot. The player received the missing row and 275 points exactly once. Sequence 359 remained pending, the J stayed rotated and the host applied 359 at 188432 ms. The correction matched the actual host's connected cells, types, garbage colors and scoring counters. At spawns 89, 90 and 91 both sides had 36 lines, scores 14690, 14740 and 14790, and rows `3,3,771,855,1022`, `3,387,899,983,1022` and `3,451,995,1015,1022`. No hold began for P1 within 1500 ms before or after the original incident.

### Scope and tests

Only the guest's prediction changes. The exception to the acknowledged-input requirement is one left or right turn at unchanged height with an actual change in orientation. Require a complete, known single row with the matching attack and attacker color, no pending host garbage, spent burst, deferred drop, buffered input or existing mismatch. Keep the existing round, life, authority, mode, spawn, next pieces, generator and scoring checks.

The ordinary solver must reproduce exactly one line and the host's credit. The existing `sameWell` compares occupied and empty cells, connected body identity in both directions and garbage colors. `matchesPredictedPose` checks the contiguous input sequence, placement, direction, clearance including one step below, no kick and exact shape and pose on the reconstructed well. Ambiguous cases retain exact recovery. No change to host decisions, packet format, retry policy, timing, scoring rules, RNG or visuals.

- Added 15 cases to `tests/unit/online-session-attack-parity.test.js`. Seed 102 opens O then J. Both turn directions failed at board equality against the unmodified implementation, with the other 80 cases passing. The updated file passed all 82. The tests keep the current piece, drop counter, generator and pending tap, repeat the snapshot, wait for the real host acknowledgement, drop again and check for duplicate credit, outgoing attacks and resync.
- Negative cases cover a missing or wrong tap, sequence, placement, direction, command type, extra input, deferred drop, changed pose, color, spent row, wrong score, wrong cells and an actual wall kick. The twelve mutated cases retain their state through three disagreements and request recovery exactly once.

### Controlled comparisons

Linux cloud, Node 24.22.3, Vitest 4.1.12 with a simulated clock. No live Steam, GPU, audio, physical input or relay measurements. I verified the checksums in `Serenity-Blocks-Partial-Settle-2026-12-30.zip` and reused its simulation fixture. The original source was isolated from the working copy. I checked the source and test hashes during and after the comparisons.

The main V1 panel uses four simulated endpoints, host plus three guests. Each network seed runs three two-minute timed free-for-all games with two rematches. Fixed level 1, default attacks, game seeds 517564, 525483 and 533402, 16 ms steps, per-endpoint link seed offset 541. Upload 2 Mbps, 80–240 ms one-way delay, 8% loss, 5% three-packet bursts, 2% duplication and 15% reordering. Active holds count suspended input while a live player has a piece and no physics work. Matched initial conditions and player policy. Later inputs and losses can diverge once a player keeps control.

I reran all 128 prior profiles on the starting revision. Metrics, transport counters and timing summaries matched the previous archive byte for byte. Sixteen fresh links were chosen before comparison with Python `random.Random(301220262041).sample(range(900000000,1000000000),16)`. Their list in `fresh` has SHA-256 `2e3c039c824b95cbf453f0b48102b4ab38beac93d9b0a5587e50efe240614909`.

| Four-player V1 | Holds | Active ms | p95 / p99 ms | Maximum ms | Over 1000 ms | Stale commands | Predicted final boards differing from host |
|---|---:|---:|---:|---:|---:|---:|---:|
| Previous 128 before | 5264 | 2290464 | 752 / 1024 | 1328 | 57 | 133 | 490 |
| Previous 128 after | 5248 | 2279040 | 752 / 1008 | 1376 | 56 | 132 | 479 |
| New 16 before | 646 | 283520 | 768 / 1040 | 1664 | 8 | 12 | 53 |
| New 16 after | 642 | 283648 | 768 / 1008 | 1664 | 7 | 8 | 55 |
| All 144 before | 5910 | 2573984 | 752 / 1024 | 1664 | 65 | 145 | 543 |
| All 144 after | 5890 | 2562688 | 752 / 1008 | 1664 | 63 | 140 | 534 |

- **Reported case.** P1's peak across three games fell from 1328 to 768 ms (−560 ms, −42.2%), total from 10016 to 8368 ms (−1648 ms, −16.5%). P1 had 19 holds versus 18. P2's peak stayed 784 ms. P3's rose from 704 to 736 ms. Link total 20928 → 18576 ms, 44 → 42 holds, peak 1328 → 784 ms, over one second 2 → 0, stale commands 1 → 0. I repeated the exact incident with the standalone kit. Both metrics files and the incident record matched byte for byte.
- **All links.** Fifteen improved in total, 115 were identical and 14 worsened. Peak decreased on eight, held on 129 and increased on seven. The largest total increase was 5616 ms on 477945840 with a 640 → 1104 ms peak, even though its immediate 416 ms hold disappeared. On 5397347, P1 lost a 368 ms hold but P3 later hit 1376 ms. Treat −11296 ms (−0.44%) across the panel as noise. A paired bootstrap of 10000 samples, grouping all players and rounds by link in sorted order, gave a 95% change interval of −38432 to +15056 ms. The interval for the 20 fewer holds was −77 to +37. Holds of at least 750 ms rose from 326 to 333. These results establish a local fix only.
- **Recovery traffic.** Host upload 3721752992 → 3720048522 bytes (−0.05%). Recovery chunks 6109 → 6098, retries 545 on both runs. Waiting for preceding reliable traffic 221147 → 221059 ms, of which full snapshots accounted for 98329 → 97726 ms. There is no evidence that retries are generally faster.
- **Input protection.** The 145 → 140 stale commands covered 56 → 53 placement groups. The host was still on the intended piece at first send for 132 → 128, already one ahead for 13 → 12 and one ahead at rejection for every command. None was rejected during a hold. On the changed links no rejected movement was sent by the repaired seat later in the same round. The nearest across any seat was 18464 ms after a correction. No movement was forwarded to a later piece.

### Independent checks and observer corrections

For every changed profile I replayed both versions with test-only observers. The first corrections had identical prior holds and identical recorded action and delivery histories up to the correction (29407 trace entries, 3557 recovery traffic entries and 57343 link records). All 29 affected guests in the original runs had one active hold starting in the next 1500 ms, totaling 13824 ms. No such hold began for those guests after the change. The two later corrections on already changed timelines are excluded from that paired count.

All 31 observed corrections matched the host's actual outgoing well, connected cells, colors, level, lines, score, counters and drop interval. Every input was applied on the host (15 left, 16 right). The piece, fall clock, preview, generator and outstanding tap survived. The next spawn matched immediately in 28 cases. On the other three, later incoming rows crossed the next lock. Host and guest agreed on rows, piece, lines and points after 416 ms on 564935414, 656 ms on 5937219 and 608 ms on 774138, with no hold in the observed 2200 ms. The kit includes all three traces.

One early observer assumed the host always inserted on the repaired placement. On 703350521, P3's row 134 had arrived one lock earlier at the host, on 152. I tracked the exact attack key and compared the live host counters and bodies at the matching outgoing snapshot on all 29 changed profiles. Thirty matched at insertion as well. For 703350521, snapshot 6356 at placement 153 matched at 98 lines and 44130 points after another lock. Placements 154 and 155 also matched. No implementation change or exception for a particular link.

The full comparison adds 11 paired profiles. V1 and V2 each include an eight-player level-5 link and two level-9 duel links. Five more four-player links use V2, including 374521680. All 11 pairs had identical timing, endpoint and traffic summaries, including 720 stale placement rejections per build. The 155 pairs covered 465 games and 310 rematches per version. All 1860 published results in each version agreed with that game’s host, with zero failed rematches, stuck seats, send failures or decode failures. Local predicted final rows differed from the host 583 → 574 times before results publication. Transient callbacks at disposal 223 → 249, zero remained after 20 simulated seconds. Mixed builds on 374521680 in both directions and both protocols matched the guest version byte for byte on all three summaries. Twelve games, eight rematches and 48 agreeing results. All 20 partition cases, 84 migration cases per protocol and both snapshot refresh tests passed.

The aggregate envelope rejection count across the 155 pairs fell from 1152833 to 1152669. On the 29 changed profiles, older sequence 205267 → 205020, equal sequence 9467 → 9538 and other 56 → 68 (ping / pong 51 / 5 → 62 / 6). No other link's counters changed. The first comparison of mixed sessions needed the corresponding reference summaries generated first. A separate observer initially included one duplicate pong during teardown on 141108254. I reran it at the production counter sampling boundary immediately before cleanup. The 7607 rejections matched, with the original 7608 still reproducible after cleanup. Offline checks compare the complete counts without changing the validator.

### Next investigations

1. **1664 ms, 946123191, P1 at 195184 ms, round 2.** Both versions have this hold. The first changed action was later, at 234816 ms. P1 showed J 99 with 47 lines against the host's L 98 with 48 lines. The host needed sequence 404 and had 399. First ready message took 876 ms, including 631 ms behind an input batch from 194880 ms. The host recorded the requirement at 196064 ms and still needed to finish P1's own physics. The first reply at 196504 ms took 343 ms, including 156 ms behind a frag event. Inspect why the earlier board diverged and how much of the outstanding input transfer is avoidable in `ffa/resync-input-barrier.js`. Require the actual final input and a safe settled board before release.
2. **1376 ms, 5397347, P3 at 156688 ms, round 2.** Different seat and attacks from the P1 correction at 153344 ms. P3 applied attack 63's four rows while the host also had 64. By placement 31 another attack, 66, had crossed the drop. Same score but two extra rows on the host. First reply after 160 ms, 1215 ms delivery including three retries and no prior blocking. Verify full row provenance before considering any additional prediction.
3. **1312 ms, 888754938, P2 at 78920 ms, round 1.** The reply waited 832 ms before send and 313 ms behind a full snapshot in a 472 ms transfer. Separate input readiness from publication.
4. Study the level-9 duel rejections first at original send, then receipt. Preserve stale-input protection and host authority.
5. On separate gaming PCs, verify rotation feel, garbage colors and score, mixed versions, a host change and rematches. The automated fixtures cannot establish real network or frame latency.

### Verification and reproduction

- Typecheck, TypeScript ratchet (257), architecture checks, theme lifecycle and boundaries (2687 modules) passed. Two edited files clean under ESLint. CI lint passed at 31 existing errors, 2773 warnings and zero fatal errors. Release gates passed with missing Steam AppID and privacy contact warnings. The performance budget shape passed. The Odyssey steady-state check skipped for lack of baselines.
- The twelve targeted test files passed all 357 tests. The original and patched verification output for Standard and Infinity at seed 8088 over 10800 ticks plus the cascade fixture matched byte for byte. No golden fixtures, compatibility manifests or baselines changed.
- All 1765 tracked test files verified by path, 34057 passed, 3 existing skips, zero failures in the final groups. The first run had 34056 passes and one failure in Rainbow Terraces. I kept the successful five resource-heavy and timing files (41 tests), ran Rainbow Terraces separately (75 passes) and reran all 1759 other files with four workers (33941 passes, three skips). The skips are two existing Three.js checks and a Crystal Cave shader check.
- The original code and the updated version each passed all 75 Rainbow Terraces tests in isolation. I reproduced the same failure on both by holding the layout step until the director existed in temporary copies. The test at `tests/unit/rainbow-terraces-theme.test.js:1234` can read base 0 instead of 5 at line 1252. The director exists before `resizeBreathing` and `world.seek` finish. An additional wait for `theme.built` in the test helper passed on both copies. The kit includes a disposable probe. I left unrelated theme code and tests unchanged.
- Production build passed in 78 s, 2489 modules. Entry static closure 12 KB, main 1249 KB. Boot closure, IP string and Pages artifact checks passed. Eleven mixed-import warnings. Shifting Sands 1971.19 kB and Odyssey gameplay reveal 2295.30 kB exceed 1700 kB. No Electron packaging or other hardware-dependent validation claimed.

- 20:41 Stockholm. Checked branch, status, history, instructions, prior report, runner checksums and the original incident.
- 20:45. Captured the red and green rotation cases and froze the two changed files for comparison.
- 20:53–21:04. Passed the static gates, targeted tests, replay repeat, recovery and mixed-version sessions.
- 21:17–21:23. Finished the full network panel, checked every changed link against live host broadcasts and reconciled the observer sampling points.
- 21:42–21:45. The production build passed. After a session interruption I rechecked the patch and file hashes, then verified the local code commit `58580460` while the final test group continued.
- 2026-12-30T21:57:52+01:00. Confirmed all 1765 test files and the final handoff. No reversions, changes to main, push or deployment.

Use `Serenity-Blocks-Rotation-Recovery-2026-12-30.zip` and its README with the existing dependencies. The archive includes the replay inputs, evidence, Git bundle and checksums. Run `bash evidence.sh` after extraction. For the incident run `bash run.sh "$BEFORE" "$AFTER" incident`. For the next case use `bash run.sh "$BEFORE" "$AFTER" follow 946123191 195184 P1`. The two trees refer to `992b768d` and `58580460`.

Repository checks used a bounded foreground command per group. The first two test groups ran separately to limit contention. After the initial three-worker run I isolated Rainbow Terraces and reran the other 1759 files. The audit checks the union of file paths against all tracked tests. The sparse cloud checkout had limited write space. I used a disposable build copy with the same code and existing dependencies. The playtest artifact restored there matched the tracked Git blob.

```bash
node_modules/.bin/eslint src/core/multiplayer/ffa/late-garbage.js tests/unit/online-session-attack-parity.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,ffa-garbage-recovery,ffa-net-event-log,online-session-attack-parity,online-session-gravity-recovery,online-session-board-recovery,online-session-crossed-garbage,garbage-settle-clears,garbage-settle-grid,versus-rules,match-compatibility,ffa-resync-input-barrier-integration}.test.js
npm run typecheck
npm run lint:ci
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js tests/unit/protocol-wire-source-contract.test.js tests/unit/session-geometry.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js'
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbow-terraces-theme.test.js
npm test -- --maxWorkers=4 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js' --exclude='tests/unit/rainbow-terraces-theme.test.js'
GOMAXPROCS=2 NODE_OPTIONS=--max-old-space-size=4096 npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

---

## 30 December 2026 · One incoming row already cleared when the host still showed both

- Targeted phone follow-up, started 2026-12-30T19:20:39+01:00 in Europe/Stockholm. No new overnight window.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `eada58c0057d8ded3c3f0c4c0394270b7af92333`. Local main and origin/main both `a99af958`.
- Last verified code commit `a4fdd9c1`. Verified offline at 2026-12-30T20:36:27+01:00. No pending implementation. Use the latest Git entry for the report. Next investigate a rotation in flight on link 374521680.

### Finding and decision

| ID | Subsystem and ownership | Evidence and impact | Tier and risk | Correction and verification | Status |
|---|---|---|---|---|---|
| G3 | Four-player FFA. `src/core/multiplayer/ffa/garbage-insert.js`, `insertLocalGarbagePrediction` and `late-garbage.js`, `rememberSpawnRow`, `rememberLateAttack`, `predictAfterCascade` | P3 had already cleared the first row. The second row changed the settle and its points. By the time the later host frame arrived the next drop was underway. Exact recovery removed control for 1376 ms. | A, moderate. Reapplying damage or credit to the live board could change the next clear. | Check both possible clears on copies of the pre-insertion board. Require the host's queue, previous clear, matching counterattack and reproducible inputs. Compare credit, body connectivity, colors and the next lock with the actual host. | Verified in simulation, a4fdd9c1 |

### Reproduction and correction

I verified the prior archive's checksums and used its unchanged network fixture. The original follow-up record and metrics reproduced byte for byte on the starting revision. Four simulated endpoints, link 6243204, player P3 in round 2, at 149616 ms. Of 1440 ms elapsed, 64 ms were occupied by physics and 1376 ms were playable time lost. The first board send took 892 ms to start and 533 ms to deliver with one retry. It had zero wait behind earlier traffic.

- P3 locked I number 17 and cleared three lines, reaching 5 lines and 2500 points. At spawn 18, the player spent P2's attack 57, mask 112. Settling the row cleared one more line and gave 275 points. The host spent 57 and H0's 58, mask 1, together. Two clears in sequence gave the host 7 lines and 3270 points. Adding the missing row on top of the player's already credited single would lose the chain.
- At −832 ms the client received the reliable notice of their own one-row response, attack 59 with mask 112. At −816 ms delayed snapshot 3764 still showed the prior I clear with the settled well `120,126,255,767`, both attacks pending and last input 64. The captured first-wave digests both read `8841fc30`. The client had already rotated right and moved twice, commands 65 to 67. Its J was at x=6, y=2, rotation 1 with generator state 170239. By −704 ms the J had dropped and the next clear was busy. The original client requested recovery at −672 ms.
- The first 206 recorded observations of this seat matched through the pre-snapshot sample in the original window. The first differing post-snapshot at −816 ms corrected `112,78,255,767` to `112,78,255,255`, 6 lines to 7, 2775 points to 3270 and the remaining level counter from 9 to 8. Snapshot 3765 on the same step caused no second credit. Exactly one insertion event reported one additional row. Pose, active piece, clock, input history, preview and generator were preserved.
- At equivalent placements 19, 20 and 21 both endpoints respectively showed 8 lines / 3595 points / `112,590,767`, 9 / 3920 / `240,974` and 9 / 3970 / `768,1008,974`. No hold began for P3 within 1500 ms on either side of the original incident.

### Scope and fallback

A weak map keyed by the per-lock combo keeps a copy of the settled pieces and scoring counters for an eligible single incoming row following a multiple clear. The standard fixed-level rules, default attack minimum, disabled cancellation, ordinary rows, live player and existing queue protections are required. No extra packet, handshake, timer or game setting. No host routing, gravity, RNG, scoring formula or rendering changes.

The reliable host response is evidence only. A conflicting response invalidates the saved case. Check the same host, epoch, round, life, turn, pre-insertion board and counters. Match the already spent row and pending row to the two consecutive complete bursts on the host. Replay the first alone against live credit and connected cells. Replay both from the same earlier well with the normal solver and reject overflow, top-out, a perfect-clear bonus, a wrong line count or a different counterattack mask. Prove the preview, random cursor, free path and each pending move or rotation on a detached spawn. Only then replace the locked well and credit, consume the missing key and leave the falling piece alone. Without proof, the usual host comparison and exact recovery remain active.

- Added 23 cases to `tests/unit/online-session-crossed-garbage.test.js`. An actual host and peer start with an O double, different incoming holes and delayed delivery. The host produces the counter itself. The test checks repeated notices and snapshots, conservation of credit and inputs, the next real drop and no sync request. The 22 rejection cases check stale, conflicting and missing evidence, unsupported rules, buffered actions and changed boards, ownership, counters and queue state. On the old source the new positive test failed at board equality, with the other 43 passing. All 44 passed on the patch. All 246 tests in the ten related files passed.
- A private counted copy on links 6243204, 9443919, 7434684, 6054883, 3800087 and 8353876 produced identical per-link metrics to the uninstrumented patch. Across these 18 games the new capture ran 126 times, copying 1527 locked pieces and 2331 shape rows at capture, at most 29 pieces in one copy. The game tried the first row alone twice and both rows together twice, producing two repairs. Counts exclude the detached trial copies. No wall-clock speed, retained-memory or FPS inference.

### Simulation conditions

V1 timed level 1 FFA with 16 ms steps. Each of 128 connections carried three two-minute games with seeds 517564, 525483 and 533402, two rematches and four independent simulated players. Same decision policy. Each endpoint's random link starts at the link seed plus the endpoint index times 541. Upload budget 2 Mbps per sender, 80–240 ms one-way delay, 8% loss, 5% chance of a three-packet burst, 2% duplication and 15% reordering. Linux x86-64, Node 24.22.3. Single CPU affinity per replay. Durations for input interruptions are simulated playable milliseconds, excluding physics, death and intervals without a piece. These runs measure loss of control in this network model. Desktop frame stalls require hardware testing.

All 112 saved control metrics matched the previous archive byte for byte. Sixteen additional seeds were selected before the trial with Python `random.Random(301220261920).sample(range(610000000,900000000),16)`. The new seed file's SHA-256 is `704010f6da74706335d5e7f7dc9982d962e2d54b0013d54b7d9007cb97b5fe5e`. Descriptive 95% intervals resample paired links 10000 times, keeping peers and matches together.

### Paired results and attribution

I rechecked all three changed V1 profiles with an observer installed only in the temporary fixture. Each correction matched the independent host insertion including the one-to-one mapping between connected bodies, garbage colors, level, speed, line progress, clear counters and points. Each reported one missing row and left both spent keys, an empty incoming queue and the original controls. No extra correction was necessary in these runs.

For a separate causal check I started the trace 8500 ms before each correction, centering the sampling window on the correction instead of the original freeze. This accounts for the different sample count on 6243204. Every pre-change observation matched through the relevant snapshot. In each pair the next real placement matched between the host and peer. All three original holds started within 1500 ms of this decision and none did in that window on the patch. Instrumented and unrestricted per-link metrics matched byte for byte.

| Link, seat, round | Correction at ms | Matching samples | Original hold removed | Affected player's total / worst ms before → after | All seats' total / worst ms before → after |
|---|---:|---:|---:|---|---|
| 6243204 P3 R2 | 148800 | 226 | 1376 | 6736 / 1376 → 5072 / 880 | 19360 / 1376 → 19072 / 1248 |
| 93367344 P2 R3 | 362440 | 218 | 1216 | 6928 / 1216 → 5984 / 640 | 20256 / 1216 → 18288 / 688 |
| 9443919 P3 R2 | 149136 | 205 | 432 | 5808 / 656 → 5024 / 656 | 14768 / 672 → 16032 / 976 |

On the reported player's link their cumulative time without control fell by 1664 ms (24.7%) and their peak by 496 ms (36.0%). On 9443919 P3 spent 784 ms less waiting, while the link as a whole spent 1264 ms more. Earlier input changes later moves, attack timing and which packets encounter loss. Only the matching lead-up supports attributing a particular avoided pause to this decision.

| Primary four-player group | Holds | Active ms | p95 / p99 ms | Maximum ms | Over 1000 ms | Stale placement | Different predicted final rows |
|---|---:|---:|---:|---:|---:|---:|---:|
| Saved 112 before | 4628 | 2004016 | 752 / 1008 | 1376 | 48 | 110 | 429 |
| Saved 112 after | 4621 | 2003024 | 752 / 1008 | 1328 | 47 | 110 | 429 |
| Fresh 16, both | 643 | 287440 | 784 / 1072 | 1312 | 10 | 23 | 61 |
| Combined 128 before | 5271 | 2291456 | 752 / 1024 | 1376 | 58 | 133 | 490 |
| Combined 128 after | 5264 | 2290464 | 752 / 1024 | 1328 | 57 | 133 | 490 |

- 125 of 128 links had identical metrics, including all new ones. The total difference of −992 ms (−0.04%, paired interval −6192 to +3504 ms) is noise. Two profiles improved, one worsened. Holds fell by 7 (−0.13%, interval −17 to 0). Holds at least 750 ms rose from 284 to 285. No evidence of generally faster delivery.
- V1 primary profiles sent 3308432950 → 3308568103 host bytes, a change of +135153 (interval −496456 to +1142055). Recovery chunks waited 196093 → 196801 ms for earlier reliable traffic. Time waiting for full snapshots went from 86029 to 87672 ms. Of 57 remaining long holds, the reply's own delivery was the largest component for 26, time until send for 19 and waiting behind traffic for 12.
- Stale placement rejections stayed at 133 in 53 groups. In 120 cases the intended placement was current at first send and in 13 it was already one behind. All were one behind when rejected. No rejections during an active hold. None of the three changed profiles had stale placement rejections. Placement expiry went from 104 to 100. Legacy progression rejections went from 3843 to 3837. The patched primary runs recorded 1041350 inputs and 248138 drops.
- Another ten pairs had identical metrics. Both V1 and V2 ran two level-9 duels (1217 and 855436) and an eight-player level-5 link (7434684). V2 also ran four level-1 four-player links (7434684, 6054883, 9443919 and 6243204). Three games and two rematches per link. The additional cases still rejected 720 stale placements per version. The 1120 ms peak on 6243204 under V2 stayed unchanged.
- In total per version, 414 matches, 276 rematches and 1656 of 1656 published player views in agreement. No stuck players, failed rematches, send or decode failures. In 524 views each version the final pre-result predicted rows differed from the host, including 34 in the extra pairs. Result agreement covers the published outcome. It does not prove perfect prediction during play. At disposal the transient callback count was 198 → 202 with zero remaining after 20 simulated seconds.

**Packet validation.** Across both sets the aggregate rejection counter rose from 1027324 to 1027457. All per-link endpoint and timing summaries stayed byte-identical outside the three changed profiles. For those three I observed the sequence check inside the original envelope validator, preserving its return value. The observer matched the original endpoint counters and per-link metrics exactly. Rejections after an already newer sequence rose from 21307 to 21424. Equal sequence rejections went from 967 to 983. That accounts for the complete increase of 133. Other rejections were four pings and one pong per revision. The check does not classify the unchanged profiles.

### Match compatibility decision

The first full run had 34041 passes, three existing skips and one failure in `tests/unit/match-compatibility.test.js`. It hashes the source of `garbage-insert.js`, including prediction bookkeeping. Its instruction requires a conscious mixed-build decision whenever a listed file changes. The only changes in that file are an import and the peer's capture before insertion. The host returns before the call. The capture leaves the live queue and insertion algorithm unchanged and sends no data. The existing peer can still use exact recovery.

I used both actual source trees in the temporary session harness, with the old host and three updated guests, then the updated host and three old guests. Each endpoint used the corresponding game implementation, loop and transport. The fixture asserted the class origins. Both directions exercised links 6243204, 93367344 and 9443919 on V1 plus 6243204 on V2. All eight groups completed three games each. Across 24 additional mixed-version matches, 16 rematches and 96 published views there were no disagreements. The metrics, endpoint counters and timing summaries matched the guest revision byte for byte in all eight groups. As expected, the old guest still took the 1376 ms hold with the new host. The new guest avoided it with the old host.

**Version 19 remains compatible.** As directed by the pin test, I changed only its source fingerprint for the watched versus files from `f45e076ed11be157` to `3c9ab29584f7d9f1` and recorded the reason. No rule fixture, compatibility number, wire field, watched file list, digest implementation, assertion or error allowance changed. The 84 compatibility, golden fixture and crossing tests passed together. From the extracted offline kit, reproduce the mixed runs with `bash mixed.sh "$BEFORE" "$AFTER" "$KIT/results"`.

### Remaining cases saved for follow-up

1. **1328 ms, link 374521680, P1 at 188800 ms.** Attack 78 arrived in the queue 16 ms after P1 spawned J number 88. At −480 ms the host had 36 lines and 14640 points. The peer had 35 lines and 14365 points, the queued row (mask 512) and one unacknowledged rotation, 359 versus 358. The single-row credit path in `tryPeerBoardRepair` requires all taps acknowledged. At −384 ms the queue was gone. The first board send took 112 ms to start and 1204 ms to deliver with three retries. Next test a detached replay of one unobstructed rotation with identical authoritative credit and board. Reject a kick, obstruction, missing input, changed queue or second action. This is a hypothesis.
2. **1312 ms, link 888754938, P2 at 78920 ms.** 832 ms until first send. Of 472 ms to deliver, 313 ms were behind a full snapshot. Other preserved peaks include 1296 ms on link 525138935 P2 at 303816 ms (688 until send, 372 behind a line-clear message) and 1296 ms on 762255663 P3 at 218944 ms (128 until send, three retries).
3. **1248 ms, link 6243204, P1 at 235872 ms after the patch.** 416 ms to first send, 832 ms delivery including 651 ms behind a full snapshot sent at 236259 ms. At that send both P1 and P3 were preparing recovery. `preferDeltaDuringReplay` in `resync-input-barrier.js` explicitly protects the shared baseline during concurrent recoveries. The first full snapshot for P3 and P1's existing retry limit must be respected. Measure alternatives before any protocol changes.

### Verification and limitations

- Simulated partitions agreed on a single winner in all 20 cases. Migration checks passed 84 cases and refresh passed one case on each of V1 and V2. These checks ran on the patch. The paired outcomes include only the primary profiles and the ten extra pairs. Observer runs, tests, repeated controls and isolated checks do not inflate those counts.
- Standard and Infinity at seed 8088 over 10800 ticks plus the cascade fixture produced byte-identical verification output. Typecheck, TypeScript ratchet (257), architecture fitness, theme lifecycle, import boundaries (2687 modules and 10212 dependencies), release gates and CI lint passed. Lint reported 31 errors at its existing baseline, 2773 warnings and no fatal errors. The four touched files had zero errors and the pre-existing line-length warning in `garbage-insert.js`. The performance gate passed self-checks but skipped the Odyssey idle comparison for missing steady-state captures.
- The clean full rerun had 34042 passes, three existing skips and zero failures. The three disjoint groups had 2, 3 and 1760 test files, with 2, 39 and 34001 passes in 136.42, 60.50 and 1006.22 s respectively. The union matched all 1765 tracked test files exactly. The skips cover two optional precompile cases and one shader case. No test threshold changed.
- Vite 7.3.8 transformed 2489 modules in 70 s. Static entry dependencies were 3 chunks / 12 KB and main dependencies were 4 chunks / 1249 KB. Eleven mixed-import warnings remained. Shifting Sands (1971.19 kB) and Odyssey gameplay reveal (2295.30 kB) exceed the 1700 kB warning threshold. Startup, IP string and Pages artifact checks passed. To stay within the sparse checkout's disk space I built a disposable copy of available tracked files with the existing dependencies. The four changed file hashes matched. The playtest artifact matched Git blob `65d6422da2e49408ee776355b5fb0f13dbcf2b76`.
- Research tooling only. Editing a temporary runner while two shells were reading it caused a follow-up run and the first extra-profiles wrapper to exit with shell errors after writing their results. Reran both with the runner frozen and checked its hash. The selected incident record and all 20 extra-profile metrics matched byte for byte. The original freeze comparison also reproduced a second time. An initial prefix comparison lacked a link to the timing data. A local variable in the first rejection observer shadowed the counters, serializing an empty set. Both harness issues were fixed and those checks rerun in full. Only successful runs are counted. No game code was changed to accommodate any of these checks.
- No GPU, display, controller, packaged Electron or live Steam verification. This local work left the host simulation, authorization checks, visuals, assets, dependencies, lockfile, saves and settings alone. No reversions, remote updates, merges or deployments.

### Timeline and reproduction

- 19:20 CET. Started on clean `eada58c0`. Verified prior evidence and reran the original case.
- 19:30. Froze the implementation for the controlled comparisons. Captured the original test failure, then verified the correction and rejection cases.
- 19:39–19:53. Checked winner partitions, migrations, rematches, the three independent host comparisons, packet traces and extra seat counts. All 128 matched comparisons finished.
- 19:53. Started the full suite, counted envelope rejections and checked the evidence kit.
- 20:10–20:14. Diagnosed the pin failure. Verified mixed clients, updated the source pin and began a clean rerun.
- 20:36 CET. Verified the full rerun and production artifact. Recorded the code in `a4fdd9c1`. The report commit follows it.

The companion `Serenity-Blocks-Partial-Settle-2026-12-30.zip` contains an offline runner, observations and a Git bundle based on `a99af958`. Follow its README to create detached worktrees with existing dependencies. From the extracted kit use `bash evidence.sh` to recheck the measurements. Use `bash run.sh "$BEFORE" "$AFTER" incident` to compare the original freeze, and `bash run.sh "$BEFORE" "$AFTER" follow 374521680 188800 P1` for the longest remaining case. The runner also supports `verify`, `count`, `panel`, `cross` and `recovery`. Its scripts retain the starting seeds and network conditions. The archive excludes binary packet recordings and build output.

Commands from the repository root, using the existing installation. The sparse cloud build ran in a disposable copy. The normal Pages playtest file was restored there from a copy with the matching Git blob.

```bash
node_modules/.bin/eslint src/core/multiplayer/ffa/{late-garbage,garbage-insert}.js tests/unit/{match-compatibility,online-session-crossed-garbage}.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{match-compatibility,golden-rule-fixtures,online-session-crossed-garbage}.test.js
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,ffa-net-event-log,online-session-attack-parity,online-session-gravity-recovery,online-session-board-recovery,online-session-crossed-garbage,garbage-settle-clears,garbage-settle-grid,versus-rules,ffa-resync-input-barrier-integration}.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run lint:ci
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js tests/unit/protocol-wire-source-contract.test.js tests/unit/session-geometry.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js'
GOMAXPROCS=2 NODE_OPTIONS=--max-old-space-size=4096 npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

---

## 30 December 2026 · Incoming rows crossing a drop or a cascade

- Targeted phone follow-up, started 2026-12-30T18:15:56+01:00 in Europe/Stockholm. No new deadline.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `681e976c45d0ca1b993276d9c00e6e0bc9ae46c2`. Local main and origin/main both `a99af958`.
- Last verified code commit `52d1a7db`. Verified offline at 2026-12-30T19:08:23+01:00. No pending implementation. Use the latest Git log entry for the report. Next check the remaining interruptions over Steam.

### Findings and decisions

| ID | Subsystem and ownership | Evidence and impact | Tier and risk | Correction and verification | Status |
|---|---|---|---|---|---|
| G1 | Four-player FFA, `src/core/multiplayer/ffa/late-garbage.js`, `rememberLateAttack`, `observeSkippedQueue`, `announcedRows` | An outgoing attack immediately followed a spent incoming attack. An unexplained gap in the sequence led to a 1,408 ms pause. | A, low. Counting the outgoing rows as incoming would duplicate damage. | Require both reliable messages, an earlier exposed lift, an acknowledged hard drop and a complete replay against a later host frame. The outgoing notice explains one number only. | Verified in simulation, 52d1a7db |
| G2 | FFA spawn prediction in the same file, `predictAfterCascade` and `checkPeerBoardAgreement` in `peer-board-agreement.js` | Six queued rows missed a spawn. The next piece locked before the host's next spawn arrived. Different clears led to another 1,408 ms pause. | A, moderate. Predicting an incomplete queue could change the next clear. | Require the same first wave and settled well, repeat queue evidence and a successful trial spawn and input replay. Verify exact host insertion and idempotent adoption. | Verified in simulation, 52d1a7db |

### Incident evidence

At startup I verified the previous local QA archive's checksums, reran both saved incidents on the unchanged checkout and compared the regenerated `remaining.json` byte for byte with the saved observations. The active duration counts time without control while the seat was alive with a playable piece. The first reply was never queued behind another message in these two cases.

| Simulated link and incident | Time to first board send | Delivery with retries | Elapsed, busy, active | Correction relative to original freeze |
|---|---:|---:|---:|---:|
| 3800087, P3 in round 2 at 166016 ms | 912 ms | 492 ms, 1 retry | 1408, 0, 1408 ms | −752 ms |
| 8353876, P1 in round 3 at 380632 ms | 352 ms | 1191 ms, 3 retries | 1552, 144, 1408 ms | −864 ms |

**G1.** At −1056 ms P3 saw the notice for attack 75 from P1, mask 16. The host's global attack count moved from 74 to 76 on snapshot 4269. The host was still playing piece 44, had received input 176 and showed that exact row. P3 was playing piece 45 after hard drop 180. P3's own outgoing attack 76 arrived at −928 ms. The outgoing confirmation can arrive before or after that snapshot. The old code ignored the outgoing confirmation and required a one-step count. At −752 ms snapshot 4275 confirmed input 180 with occupancy masks `414,1007,1007,991`. The client could prove the missing row on a copy. Both sides then reached piece 46 with 23 lines, 9,730 points and `96,510,1007,1007,991`.

**G2.** P1 had already received piece 138 while the host was finishing the prior T cascade. Two three-row bursts, 190 and 191 from different players, were still queued on the host. Snapshot 10043 was the first to match the settled grid at −864 ms. It still showed the previous turn. The peer had rotated and moved the I, then dropped at −800 ms. The next host frame was too late to correct a board already clearing lines. The original prediction reached piece 139 with 81 lines and 35,785 points. Predicting the six rows before the drop let the existing simulation reach 82 lines, 36,940 points and `64,227,499,511,511,511,511,511` on both machines. No score was assigned by the new correction.

The combined patch changes the second game earlier. To isolate each cause, a private fixture copy holds the two new decisions off until 1500 ms before the incident and then enables them only for the affected peer. This leaves the original source and the unrestricted comparison runs untouched. The test compares every captured pre-frame, post-frame and attack observation in the lead-up until the first changed post-frame, 216 observations for G1 and 198 for G2. It also checks the next stable placement, score, line count and occupied cells. The early correction preserved the falling piece, preview cursor, speed, progress, score and input sequence. Neither seat started a hold within 1500 ms either side of the original incident in these isolated runs.

| Link and seat, three games | Original | Isolated correction | Unrestricted patched game |
|---|---:|---:|---:|
| 3800087 P3, total / worst active ms | 7456 / 1408 | 3552 / 752 | 3552 / 752 |
| 3800087 all, total / worst active ms | 23360 / 1408 | 15632 / 1264 | 15632 / 1264 |
| 8353876 P1, total / worst active ms | 8576 / 1408 | 7168 / 752 | 9056 / 800 |
| 8353876 all, total / worst active ms | 20816 / 1408 | 19424 / 1024 | 20848 / 800 |

The unrestricted P1 run spent 480 ms more without control overall. Once an input is admitted earlier, future attacks and which packets encounter a simulated loss can change. Only the matched prefix supports a direct attribution for the specific pause.

### Fallback and safety

- G1 keeps the original host, round, migration, life, placement, input, pending drop and cell evidence. It requires the companion notice to identify the local sender and other known targets. Nothing is enqueued on receipt. Missing, stale, contradictory or incomplete evidence keeps the original recovery path.
- G2 runs only while the host is finishing a multi-wave clear and the peer already has the next free, airborne piece. The first-wave digest is an additional check. The complete settled cells, garbage colors and mapping of connected bodies must agree. Two views of the queue must agree on contiguous, complete, ordinary rows down to every hole and index. No cancellation, blinds, deferred host drop, buffered actions, existing consumed keys or competing recovery.
- The trial uses the existing insertion, spawn, collision, rotation and move functions. Reject any overflow, settle, clear, blocked spawn, kick, missing action, wrong preview or cursor. The isolated RNG starts at the host cursor. Only its JSDoc type changed in `src/utils/helpers.js`. Release the temporary pooled piece even on rejection. Adopt the verified well only and record each row in the existing deduplication set. The host remains authoritative.
- No changes to network payloads or priority, retry timing, host authority, input admission, physics, RNG sequence, visuals, settings, dependencies or saved data.

### Regression tests and protocol checks

New file `tests/unit/online-session-crossed-garbage.test.js`. All three positive cases failed on the original code with the new tests copied into a separate checkout. The other 18 passed there. All 21 passed after the correction. The tests exercise real local and remote game loops with controlled wire delivery, a two-wave cascade, both orders of the outgoing notice, repeated snapshots, unchanged clocks and piece ownership, queue deduplication, cursor and input fences, an actual next lock and the existing exact recovery path. During test development an instantaneous mock wire delivered both freeze and release in one drain. The fallback tests stop at the ready message to check the freeze, then drain the rest and check release. The cascade test delivers the next inputs with the regular frame pump.

- 223 tests in ten targeted files passed. All 20 winner partition cases agreed. Both protocol variants passed 84 migration cases and one refresh case each. These separate recovery checks ran on the updated code.
- Three games per connection, two rematches and four independent simulated players, timed FFA, level 1, 16 ms steps, seeds 517564, 525483 and 533402. Same decision policy and starting seeds. Each endpoint uses the link seed plus its index times 541. Upload budget 2 Mbps per sender, 80–240 ms one-way delay, 8% loss, 5% chance of a three-packet burst, 2% duplication and 15% reordering. V1 for the primary comparison. Simulated Node sessions on Linux x86-64, Node 24.22.3. Single CPU affinity per replay. This checks playability under a defined loss model. No real Steam relay, independent computers, display, GPU or frame-rate measurement.
- Reran 96 saved profiles on both revisions. The additional 16 seeds were drawn without replacement from [300000000,600000000) using Python Random(301220261816), saved before the fresh runs. The archive separates those results. Descriptive 95% intervals resample paired links 10,000 times keeping players and rounds together. The game timings below are simulated, independent of how fast the cloud CPU runs the test.

### Wider comparison

All 96 historical control metric files matched the preceding archive exactly. On 76 of those links all recorded metrics stayed identical after the patch. Of the 20 changed links, eight had less total active hold time and twelve had more. On the additional 16 links, 13 were unchanged, two improved and one worsened. Link 77681761 from the prior fix retained identical metrics.

| Cohort | Holds | Active ms | p95 / p99 ms | Maximum ms | Over 1000 ms | Stale placement | Different predicted final rows |
|---|---:|---:|---:|---:|---:|---:|---:|
| Saved 96 before | 3982 | 1713488 | 736 / 992 | 1408 | 36 | 77 | 358 |
| Saved 96 after | 3980 | 1717792 | 736 / 992 | 1376 | 35 | 85 | 366 |
| Fresh 16 before | 647 | 286336 | 784 / 1104 | 1328 | 15 | 21 | 63 |
| Fresh 16 after | 648 | 286224 | 768 / 1104 | 1328 | 13 | 25 | 63 |
| Combined 112 before | 4629 | 1999824 | 752 / 1024 | 1408 | 51 | 98 | 421 |
| Combined 112 after | 4628 | 2004016 | 752 / 1008 | 1376 | 48 | 110 | 429 |

The evidence supports two specific correctness fixes. Overall interruption time was effectively flat, +4,192 ms (+0.21%, paired interval −19,056 to +25,152 ms). The count over one second changed by −3 (interval −10 to +4). Holds of at least 750 ms rose from 237 to 241. Host uploads rose by 7,114,220 bytes (+0.25% on 2,887,434,463 bytes). These small differences do not establish an overall performance improvement.

**Independent checks of the patches.** Repeated all 20 changed historical links with a fixture observer. Each repeated its unrestricted metric file byte for byte. All 24 observed outgoing confirmations and 14 delayed cascade insertions matched the authoritative board including colors, body relationships and score. On each link's first such observation, all earlier completed holds matched. For that player, 16 of 20 original runs had a pause begin in the next 1500 ms, against one patched run. This subset was selected for changed outcomes. The fresh runs yielded nine further checks, two outgoing confirmations and seven cascade insertions, all correct. The additional changed protocol case yielded one of each. The 49 checks preserved active piece identity and pose, gravity counter, queue preview, cursor, progress and input sequence. This comparison checks the correction itself. Future inputs can still diverge.

**Rejected commands.** With 911119 → 911276 input observations, stale placements rose from 98 to 110 (+12.24%, paired interval −11 to +35). Other input classifications included 3378 → 3356 legacy progression and 69 → 71 expired placement rejections. For 100 of the 110 stale commands (84 of 98 before), the host still had the intended placement at first send and advanced before receipt. None were rejected during a hold. Of the 33 rejections on the 20 changed historical links and all 25 on fresh links, none followed an observed correction to the same seat earlier in that round. That rules out an immediate same-seat sequence error in these observations. Indirect effects remain possible. Keep the existing stale-input checks.

**Other counts and protocols.** Tested V1 and V2 at two players, level 9 on links 1217 and 855436, and eight players, level 5 on 7434684. Also tested V2 at four players on 7434684, 6054883 and 9443919. All nine pairs used two rematches. Eight pairs retained identical metrics. On four-player V2 link 9443919 cumulative interruption increased from 17872 to 19312 ms with 40 holds, one over one second and a peak of 1312 ms on both versions. All nine together had 227 holds and 718 stale placements per version. Different predicted final rows went from 32 to 29 across these checks.

**Result integrity.** Per revision, 363 matches, 242 rematches, all 1452 published player views agreed. No stuck players, failed rematches, send failures or decode failures. Transient callbacks at disposal totaled 165 → 170 with none remaining after 20 simulated seconds. The transport's aggregate validation counter remained high, 900485 → 901224 including all nine additional links. It combines protocol and envelope rejections, including out-of-order traffic. The fixture injects loss, duplication and reordering. The counter does not attribute every rejection to a cause. The tests for published results do not guarantee that each last predicted grid matched before results arrived.

### Remaining reproductions

- P3, link 6243204, round 2 at 149616 ms. Byte-identical timing records on both builds. A 1440 ms recovery included 64 ms of physics and 1376 ms without control. At −816 ms the host's queue still showed attacks 57 and 58. The peer had already taken 57 and was holding only 58. At −704 ms the peer was clearing, while the host had spent both and held a different well. The first board send took 892 ms to start and 533 ms to deliver with one retry. Next test replaying both bursts from the exact earlier state, with proof of every settle clear and point. Never replay a spent row on the live board.
- P1, fresh link 374521680, round 2 at 188800 ms. The 1328 ms pause included 112 ms to begin the reply and 1204 ms of delivery with three retries.
- P1, link 7101887, round 3 at 375368 ms. The 1280 ms pause included 160 ms to begin the reply and 1110 ms of delivery with three retries.
- All three were rerun with additional tracing and matched their original patched metric files byte for byte. The archive retains the exact inputs to the fixture and selected observations, including the first response and request timeline.

### Verification and limitations

- The full Vitest suite passed with 34019 tests and three existing skips across disjoint groups of 2, 3 and 1760 files (106.30, 47.24 and 990.71 s). The skips are two optional precompile hooks and a shader case. All 1765 tracked test files ran once. The existing skips remain. No test threshold, expected result or exception list was changed.
- Typecheck, TypeScript ratchet (257), architecture fitness, theme lifecycle, import boundaries (2687 modules, 10211 dependencies), release checks and CI lint passed. The repository lint gate reports its previous 31 errors, 2773 warnings and zero fatal errors. The four changed source/test files had zero errors and the existing unnamed function warning in `src/utils/helpers.js`.
- Matched the original Standard and Infinity results over 10800 ticks at seed 8088 and the cascade fixture. All three lines of verification output were byte-identical to the baseline. The performance budget gate passed its self-checks while skipping the Odyssey idle comparison because the repository lacks its steady-state captures.
- Vite built 2489 modules in 71 s. Static entry dependencies were 3 chunks / 12 KB and main dependencies were 4 chunks / 1249 KB. Eleven mixed-import warnings remained. Shifting Sands (1971.19 kB) and Odyssey gameplay reveal (2295.30 kB) exceeded the 1700 kB warning threshold. Boot closure, IP string scan and Pages artifact checks passed. The checkout is sparse and the writable disk was nearly full. The build used a disposable copy of available tracked files with the existing dependencies and the Pages playtest file verified against Git blob `65d6422da2e49408ee776355b5fb0f13dbcf2b76`. No bundle-size improvement is claimed.
- A temporary tracing experiment tried to inspect a pose after it was gone. Its run was discarded. A first packaging run reached the expected incident results but exited with a shell error because the local runner was edited while it was executing. I reran the complete incident runner from a fixed copy, verified its checksum and compared the scenario summaries byte for byte. Neither research harness touched the live code paths in the unmodified comparisons.
- No changes were reverted. No GitHub push, merge, distribution or deployment. Desktop GPU behavior, packaged Electron and live Steam were outside this targeted offline investigation.

### Timeline and reproduction

- 18:15 CET. Clean start. Reproduced both incidents, then traced the packets, input numbers and settled grids.
- 18:24–18:30. Replayed the corrections individually and together. Compared the new tests with the original code.
- 18:30–18:47. Ran the CI gates, partition and migration checks, 96 paired profiles, 16 additional profiles, player count and protocol comparisons. Rechecked changed links and saved the remaining cases.
- 18:47 CET onward. Ran the complete suite in three disjoint groups, then the production build and artifact checks. Code checkpoint `52d1a7db`. Find the report commit using `git log -1 --oneline`.

The local archive `Serenity-Blocks-Crossed-Rows-2026-12-30.zip` contains both reports, a Git bundle, the Linux fixture and the summarized evidence. See its README for restoring both revisions and reading results without rerunning the matches. Run the following in the game repository.

```bash
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,ffa-net-event-log,online-session-attack-parity,online-session-gravity-recovery,online-session-board-recovery,online-session-crossed-garbage,garbage-settle-clears,garbage-settle-grid,versus-rules,ffa-resync-input-barrier-integration}.test.js
node_modules/.bin/eslint src/core/multiplayer/ffa/{late-garbage,peer-board-agreement}.js src/utils/helpers.js tests/unit/online-session-crossed-garbage.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run lint:ci
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js tests/unit/protocol-wire-source-contract.test.js tests/unit/session-geometry.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js'
npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

From the extracted QA kit, set BEFORE and AFTER to clean checkouts with installed dependencies. Set PANEL to the output directory printed by the panel run before using matched.sh.

```bash
bash run.sh "$BEFORE" "$AFTER" incident
bash run.sh "$BEFORE" "$AFTER" recovery
bash run.sh "$BEFORE" "$AFTER" cross
bash run.sh "$BEFORE" "$AFTER" prospective
bash run.sh "$BEFORE" "$AFTER" panel
bash matched.sh "$PANEL"
bash run.sh "$BEFORE" "$AFTER" follow 6243204 149616 P3
bash run.sh "$BEFORE" "$AFTER" follow 374521680 188800 P1
bash run.sh "$BEFORE" "$AFTER" follow 7101887 375368 P1
```

---

## 30 December 2026 · Late garbage completing a line in four-player FFA

- Targeted phone follow-up, started 2026-12-30T17:09:51+01:00 in Europe/Stockholm. No new deadline.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `6c277fe853a6070c9512a03e16308d50acda8465`. Local main and origin/main both `a99af958`.
- Last verified code commit `bf664ff2`. Verified offline at 2026-12-30T17:56:49+01:00. No pending implementation. Use the newest Git log entry for the report checkpoint. Next compare the longest remaining holds with real relays.

### Finding and decision

| ID | Subsystem and file | Evidence and impact | Tier and risk | Decision, verification and status |
|---|---|---|---|---|
| S1 | FFA peer board repair, `src/core/multiplayer/ffa/late-garbage.js` | On link 77681761 P2 missed a clear and 275 points when the host inserted four rows at lock. Full recovery blocked a playable piece for 1536 ms. | B, an incorrect local correction could affect the next lock | Replay on a copy and accept only one proven line. Exact recovery remains for ambiguity. The incident no longer requested a transfer. See the counts, controls and tests below. Live Steam unverified. |

### Why control stopped

Four independent game sessions run in one process over a simulated network. Each link has three two-minute level 1 FFA rounds with game seeds 517564, 525483 and 533402, two rematches and 16 ms steps. The test uses production loops and binary snapshots. Every sender has a 2 Mbps upload queue charged before simulated loss. The one-way delay range is 80–240 ms, with 8% loss, 2% duplication, 15% reordering and a 5% chance of three consecutive unreliable losses. Control and updated games start with identical policies, game seeds and link seeds. All quoted hold durations are simulated. Active time excludes physics, dead players and missing pieces.

On 77681761 in round two P2 froze at 164192 ms, request `rib_3ij4_f`. Negative times below precede the pause.

| Offset | Observed event on unmodified code |
|---|---|
| −992 ms | P2 has locked T and dealt I, placement 34, 15 lines, 6215 points. |
| −976 to −800 | P3 sends attack `r2-a69`. P2 learns all four masks (4, 7, 16, 1) after local lock. |
| −752 | The host finishes the same lock, raises the rows, clears one and reaches 6490 points and 16 lines. |
| −496 | Both have processed input 134. The new host snapshot has an empty queue. The original code requires equal scores and forbids replaying a lift that completes a row. A detached replay reproduced the full host well, piece pose and credit. |
| −336 | The third mismatch requests full recovery. P2 is already moving I. |
| 0 to +240 | P2 freezes and the host confirms input 141. |
| +512 to +700 | P2's own physics is still active at +512. The host starts a 5126-byte repair at +700. |
| +1616 | Delivery took 36 ms of upload and 866 ms including two retransmissions. Zero wait behind an earlier packet. Control resumes after 1616 ms, 80 ms of which overlapped physics. |

### Scope of the correction

Only the live peer can accept this case. Require a single complete normal attack already in the queue, indexed from zero, matching the latest attack, same round, sender and colour, no outstanding commands or replacement queue, exactly one extra line, same level and fall speed. Cancellation, blind state, overflow, interrupted physics and the existing lifecycle exclusions still fall back. The shared `applyGarbage` routine computes points, line count, progress and the single-clear tally from a copy of the local state. The resulting progress, credit, cell types, body connectivity, garbage colours, preview, generator and pose must agree before the board changes. The peer sends no attack and keeps the falling piece, input history and fall clock. No wire format, priorities, retry interval, gameplay or graphics changes.

The first revised correction happened at −496 ms, with no request for a board. For P2 there was no overlapping hold through +2200 ms. Input 142 already rotated the next piece locally before the host spawned it. Compare equal command numbers, including this rotation. In addition to the complete well check during correction, the trace matched these occupied rows, falling poses, scores and line counts.

| Placement | Input | Peer / host time relative to original freeze | Lines | Points |
|---|---|---|---|---|
| 34 | 134 | −496 / −496 ms | 16 | 6490 |
| 35 | 143 | +512 / +704 ms | 19 | 8465 |
| 36 | 147 | +832 / +832 ms | 19 | 8515 |
| 37 | 154 | +1488 / +1616 ms | 19 | 8565 |

Over all three games, P2 had five interruptions per version. Its maximum fell from 1536 to 704 ms and total from 2816 to 2160 ms. All players combined on this link had 36 → 40 holds, 17248 → 19696 active ms and one → two holds over one second. The new peak was P1 at 1280 ms. Subsequent play and the shared stream of simulated packet losses change after a correction. The specific interruption is reproducible. It cannot establish a typical speedup.

### Regression coverage

`tests/unit/online-session-attack-parity.test.js` adds 15 cases. Against the starting implementation the first failed with zero local lines and one on the host. A four-player session with 96 ms host and 320 ms client delay now accepts immediate movement, agrees on the next position and credits a single clear once. A four-row test wraps the line counter at a fixed level and delivers the same snapshot twice. Thirteen negative controls check fallback after three disagreements, including forged credit, stale frames, changed authority, incomplete rows, bad cells, unacknowledged movement and cancellation. The test fixture preserves points already earned by the peer and lets the simulated wire deliver all four rows. Duplicating three rows during fixture construction correctly failed the eligibility check. All 202 focused tests passed.

### Replay comparisons

Each entry is a matched seed pair. The 16 fresh links were selected before running the new comparison, using Python `Random(15361230).sample(range(100000000,180000000),16)`. They had no overlap with the original 80. For each of these fresh runs, the test wrapper checked every new late clear against the received snapshot. Its initial incident trial matched the uninstrumented metrics. It recorded identical candidate observations up to and including the first accepted correction on each link, except for the decision itself. At that first opportunity, 15/16 original seats started a hold within 1500 ms (5856 active ms total) against 0/16 revised seats. This is a local time window. Later actions and loss patterns can still differ.

All 77 fresh corrections passed. Queues of one, two, three and four rows accounted for 53, 16, 6 and 2. Assertions checked generator position, piece identity, drop counter, last acknowledged input, full body connectivity and garbage colour, score, level, line counter and credit, emptied queue and zero divergence immediately after adoption. Negative cases and a repeat of the incident test still require an exact match.

| Metric | Original 80, before → after | Fresh 16, before → after |
|---|---|---|
| Active holds | 3452 → 3339 | 710 → 643 |
| Total active ms | 1504784 → 1445184 | 305520 → 268304 |
| Active p95 / p99, ms | 752 / 992 → 752 / 1008 | 736 / 928 → 720 / 896 |
| Maximum ms | 1536 → 1408 | 1248 → 1120 |
| Holds ≥750 ms | 191 → 169 | 33 → 23 |
| Holds >1000 ms | 30 → 34 | 4 → 2 |
| Board chunks / retransmissions | 3545 / 318 → 3446 / 309 | 729 / 62 → 659 / 53 |
| Ordered traffic blocking a chunk, ms | 120436 → 125251 | 24684 → 18088 |
| Authoritative upload bytes | 2069120156 → 2063063748 | 415459987 → 413634458 |
| Stale placement rejections | 70 → 60 | 18 → 17 |
| Input commands / drops after | 650682 / 155178 | 130337 / 31060 |
| Validation failure counter | 592120 → 592150 | 118212 → 118061 |
| Final predictions with different rows | 308 → 301 | 65 → 57 |

10,000 paired resamples kept each link's players and rounds together. The original links recorded −59600 active ms (−3.96%, 95% resampled change −120704 to −432), with 41 lower, 37 higher and two ties. The change in holds above a second was +4 (−11 to +19). The fresh group recorded −37216 ms (−12.18%, −58752 to −16784) with 12 lower and four higher. No universal improvement in tail latency. These are counts of simulated events, measured on a simulated clock. There is no new graphics or frame-rate claim.

Validation failures include rejected traffic. The totals do not identify individual rejection reasons. All 77 stale placement rejections in the revised four-player runs were one placement late on arrival. Twelve already trailed at first send. None occurred during a control hold. End-of-round prediction differences are separate from agreement on published results.

### Next two traces

Both revised cases reproduced with independent instrumentation and identical full-run metrics. Neither board waited behind another packet.

1. Link 3800087, round two, P3 at 166016 ms. P3 had already spent attack 74 and advanced. Attack 75 targeted P3 at −1184 ms. Sixteen ms later the host consumed the rows and sequence 76 targeted other players. At placement 45 the host had an extra bottom row with occupancy mask 991. The host needed 912 ms before sending the board, then 492 ms including one retransmission. Investigate how `rememberLateAttack` and `announcedRows` handle an intervening non-targeted attack. Prove the entire chain and placement before considering local recovery.
2. Link 8353876, round three, P1 at 380632 ms. Attacks 190 and 191 each added three rows. The peer learned both after spawning piece 138. The host had six additional rows of mask 511 at the same placement. By the time the updated snapshot arrived, the peer was clearing again. The pause was 1552 ms including 144 ms busy, with 352 ms before transfer and 1191 ms of delivery including three retransmissions. Trace `observeConsumedBurst` and `checkPeerBoardAgreement` through the next stable placement. Do not write to a board during a cascade or weaken the recovery conditions.

### Verification and limits

- Across all 96 matched four-player scenarios the total fell from 1810304 to 1713488 active ms, a difference of 96816 ms (5.35%). Active p95 was 752 → 736 ms, p99 was 992 ms in both, and 34 → 36 holds exceeded a second. Treat the aggregate reduction as small. The strongest evidence is the first shared event in each fresh run. The test clock measures time without control during simulated play.
- Nine separate scenario pairs exercised two players at level 9, eight at level 5 and protocol 2 with four players. These recorded 264 → 227 holds, 115072 → 98736 active ms and 747 → 718 stale placement rejections. An exception was the protocol 1 duel on 1217 with 89 → 103 stale placements despite a lower peak of 848 → 688 ms. Its five corrections were independently checked. No rejected command targeted a corrected placement. The earliest following rejection was 2704 ms later, two placements ahead. Investigate high-speed input timing without loosening placement checks.
- In the first run I edited the temporary Bash wrapper while it was executing. All games produced results, then the wrapper failed after the analysis step. Rerunning the entire set from a frozen copy succeeded. All 18 metrics files and all 18 transfer summaries matched the original outputs byte for byte. The standalone incident check also reproduced its complete JSON exactly.
- The combined 105 scenario pairs completed 315 rounds and 210 rematches per version. All 1260 published results per version agreed, with no stuck finishes, send errors, decode errors or remaining callbacks after 20 simulated seconds. Final predictions with different rows numbered 403 → 390. Inspect these at equal input numbers and placements before concluding a desync. The revised game also passed all 20 winner partitions, 84 migration and recovery cases per protocol and both snapshot refresh cases.
- Linux, Node 24.22.3, Vitest 4.1.12. All test profiles were disposable. Comparing the starting source and tests with the working tree showed changes only to the recovery module and the regression file. Both were checked against Git and against the hashes used in verification. No live Steam relay, packaged Electron, physical controller or graphics testing. The Electron binary was unavailable offline.
- Type checking, TypeScript coverage (257), architecture fitness, theme lifecycle, import boundaries (2687 modules), release checks and CI lint passed. Both changed files were lint-clean. The repository has an existing allowance of 31 lint errors and reported 31 errors, 2773 warnings and no fatal errors. Steam AppID and privacy contact remain release warnings. The performance budget gate passed with its idle baseline comparison skipped because it has no committed measurements. The original and revised offline simulation outputs were identical for seed 8088, 10800 ticks each of Standard and Infinity, and cascade [995, 0].
- Full Vitest run in three non-overlapping groups of two, three and 1759 files (111.86, 48.29 and 893.28 seconds). The file union exactly matched all 1764 tracked unit files. 33998 passed, zero failed, three existing skips in Three precompile restoration and Crystal Cave shaders. No changes to skips or timeouts.
- Vite built in 75 seconds. The main script was 1,256.73 kB (376.33 kB gzip). Entry and main static closures were 12 and 1,249 KB. Boot, IP and local Pages artifact checks passed. Eleven mixed-import warnings remain, and Shifting Sands and Odyssey reveal exceed 1,700 kB. The workspace had only 217 MB free. Vite used a temporary copy of the tracked sparse tree in memory, excluding old songs and the local tooling config. Both edited files matched the staging hashes. The CI playtest page matched its Git blob. No deployment.

### Reproduction

The local archive `Serenity-Blocks-Settle-Recovery-2026-12-30.zip` contains both reports, a Git bundle, the Linux QA fixture, seed lists, selected event traces, checksums and paired summaries. From its directory use `bash run.sh "$BEFORE" "$AFTER" incident` with the original and revised checkouts. Replace the last word with `recovery`, `cross`, `duel`, `panel`, `extra` or `unseen` for the other checks. `bash remaining.sh "$BEFORE" "$AFTER"` reproduces the two revised 1408 ms cases. See README.md for setup. `python3 all.py results` reads the saved metrics without running the game.

```bash
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{ffa-peer-board-agreement,ffa-net-event-log,online-session-attack-parity,online-session-gravity-recovery,online-session-board-recovery,garbage-settle-clears,garbage-settle-grid,versus-rules,ffa-resync-input-barrier-integration}.test.js
node_modules/.bin/eslint src/core/multiplayer/ffa/late-garbage.js tests/unit/online-session-attack-parity.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run lint:ci
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js tests/unit/protocol-wire-source-contract.test.js tests/unit/session-geometry.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js'
npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

---

## 30 December 2026 · Burst loss during four-player recovery

- Targeted phone follow-up, started 2026-12-30T15:54:41+01:00 in Europe/Stockholm. No new deadline.
- Clean start on `codex/serenity-smoothness-2026-12-30` at `7110c66a805d3dcb9206810dddd10e2733c95269`. Both main refs were `a99af958`.
- Last verified code commit `999e02fc`. B1 verified offline. Verified at 2026-12-30T17:07:58+01:00. No timed work remaining. Next inspect retransmitted board transfers and confirm the behavior on Steam.

### Finding and decision

| ID | Subsystem and file | Evidence and impact | Tier and risk | Decision, verification and status |
|---|---|---|---|---|
| B1 | FFA board recovery, `src/core/multiplayer/ffa/resync-input-barrier-adapter.js` | On link 9443919, two fast replies fell into a burst. The ordered reply required three retransmissions. P1 could not control a playable piece for 1440 ms. | B, small traffic and timing change | Pace up to two additional copies on live host confirmations. The matched pause fell by 240 ms. Regression, fixed loss, simulated multiplayer and offline checks below. Live relays unverified. |
| B2 | Ordered host traffic, `src/core/multiplayer/ffa/presence.js` and `src/core/network/network-impairment.js` | A discarded prototype on 2749139 reached 1472 ms. A heartbeat blocked P2's repair for 867 ms. The final implementation matched all 38 original holds on this link. | C, loss of a heartbeat can affect host migration | Investigate preserving host contact without blocking a repair. Keep current delivery guarantees until partition, migration and live relay tests establish safety. No heartbeat changes. |

### How the reported case was reproduced

The game ran four independent in-process sessions on the existing test wire, with live gameplay, binary snapshots and simulated time in 16 ms steps. Each link played three two-minute level 1 FFA rounds with seeds 517564, 525483 and 533402, including two rematches. Protocol 1. Each actor has a 2 Mbps upload queue, with each packet charged before loss. Impairment uses 80–240 ms one-way delay, 8% loss, 2% duplication, 15% reordering and 5% chance of three consecutive unreliable losses. Control and updated code use identical policies. The resulting commands can differ once players see different boards. All durations in this replay are simulated. Active pauses exclude dead players, absent pieces and ongoing physics.

On 9443919 in round two, P1 froze at 204016 ms for request `rib_4d40_p`. The request named sequence 469. The peer replayed six commands in a 1162-byte batch. Host and player already had sequence 475 when control froze. The peer saw a live acknowledgement at +112 ms. That did not mean the host had received the peer's reply.

| Offset | Observed event |
|---|---|
| +43 ms | First ordered READY took 2 ms of upload and 1158 ms of independent delay with three retransmissions. Its fast copy started a loss burst. |
| +528 ms | The repeated request prompted another ordered READY. Its 675 ms delay included 558 ms behind the first. Its fast copy was lost too. |
| +656 ms | The first paced copy was the last packet lost in the burst. In the control, that loss affected a later ping. |
| +720 ms | The next paced copy took 247 ms. The host accepted the reply at +976 ms instead of +1216 ms. |
| Repair | The returning board did not wait behind another message. To separate the reply gain from its new random delay, a third run used the original impairment draw for this repair alone. |

| Link 9443919 | Active hold | Including 48 ms of physics | Repair upload + independent + ordered delay | All active holds on this link |
|---|---:|---:|---|---:|
| Unchanged | 1440 ms | 1488 ms | 31 + 230 + 0 ms | 22336 ms |
| Revised, native draws | 1184 ms | 1232 ms | 31 + 220 + 0 ms | 21456 ms |
| Revised, matched repair | 1200 ms | 1248 ms | 31 + 230 + 0 ms | 21712 ms |

The matched change is 240 ms (16.7%). The native change was 256 ms (17.8%). The matched draw also influences later traffic, so it only isolates the identified event. That run had two holds over one second compared with one in the original. The earlier cases on 6054883 (P1, 359960 ms), 7434684 (P2, 192816 ms) and 94828 (P3, 159232 ms) stayed at 896, 432 and 1216 ms respectively.

### Implementation and rejected alternatives

- The original PREPARE must stage a replay of at least one full command window. The threshold reuses the existing six-command bound from `ffa/drop-hint.js`. The first repeated PREPARE can then open one window only after a successful ordered reply on a live predicting board with the exact input already acknowledged. A fresh confirmation can trigger a bare copy at least 500 ms after the original and 125 to under 250 ms after the repeat. At most two, spaced by at least 50 ms. The state belongs to this barrier via a WeakMap. Another repeat retires the window.
- Host, round, active session, pending repair and prediction guards apply. No commands in the extra packets. The existing ordered path, host validation and input checks still determine the repair. No added timer, wire format, gameplay, graphics, save or dependency changes. See ADR-0014.
- In disposable trials one extra copy was lost and the 1440 ms freeze remained. Sending sooner reduced this case to 1072 ms but a previous incident reached 1568 ms. The retained window allows the normal reply to arrive first and limits traffic. No trial code entered Git.
- The regression initially failed on the unchanged code because no fast copy arrived on the first eligible snapshot. Ten new cases in `tests/unit/online-session-board-recovery.test.js` cover three lost fast copies, a shorter replay that must send nothing extra, late originals, exact sequence, migration, inbound repair, round change, expiry, fixed ticks, bounded repeats and send failure.
- The controlled sweep used one acknowledged move followed by zero or six unacknowledged moves, four players, 80/160/240 ms fixed one-way delay, 0/320/640/960 ms extra ordered delay and 0–5 successive fast losses. Each protocol had 6 shorter and 138 equal holds, none longer. No replay meant no differences. With a full replay and 960 ms of extra delay, two losses saved 272–304 ms and three losses saved 208–240 ms at all three one-way delays. Each run required a single repair, board equality and cleanup. An early scratch runner was edited while active, causing shell errors after the checks. The frozen runner reproduced the earlier prototype results byte for byte. The expanded final sweep passed all 576 runs.

### Why the retry is limited

The initial design allowed small or empty replays. The 64 original network seeds produced 56 additional fast packets costing 20586 bytes, including 51 sent after the host had already received a valid reply. Holds above one second worsened from 19 to 28. A paired bootstrap of 10000 samples by link gave a 95% change interval of +2 to +17. One prototype hold lasted 1472 ms behind a heartbeat. Repeating the 32 affected links with separate random draws for just the extra traffic reproduced all 38 baseline holds on that connection. A new small-replay regression failed on the prototype.

A full window must compete with READY on the same ordered connection. Restricting the extra copies to that backlog cut them from 56 to 5 (91% fewer), totaling 1838 bytes. The affected replays had six, six, six and seven commands. Three copies went out after host acceptance. The other two were the reported case. The first affected hold was shorter on one link and unchanged on three. Sixty of 64 links matched the original measurements exactly. The prototype was discarded before commit.

### Matched runs

| Protocol 1, three rounds per link | Original 64 | Final 64 | Original 16 additional | Final 16 additional |
|---|---:|---:|---:|---:|
| Cumulative active hold, ms | 1212320 | 1218960 | 285872 | 285824 |
| Holds / over 1000 ms | 2781 / 19 | 2802 / 21 | 649 / 10 | 650 / 9 |
| p95 / p99 / maximum, ms | 752 / 976 / 1440 | 752 / 976 / 1392 | 768 / 1088 / 1536 | 768 / 1088 / 1536 |
| Board chunks / queued chunks | 2843 / 743 | 2867 / 749 | 678 / 181 | 691 / 180 |
| Ordered wait, ms | 96088 | 96119 | 24013 | 24317 |
| Host bytes | 1654344633 | 1655423660 | 414230330 | 413696496 |
| Late placement rejections | 63 | 55 | 18 | 15 |
| Predicted boards differing from the final host row capture | 251 | 248 | 64 | 60 |
| Published result views agreed | 768 / 768 | 768 / 768 | 192 / 192 | 192 / 192 |

Total active interruption changed by +0.55% on the original links (95% paired interval −7152 to +26816 ms) and −0.02% on the 16 additional links. The former had two more holds above a second (interval 0 to +5), the latter one fewer. Across all 80 links that count was 29 → 30. The changes do not establish a general improvement. Use the matched event and fixed-loss sweep for the specific benefit. The 16 new links were drawn before validation using Python Random(14403012) and sample(range(10000000,99999999),16). They added one paced reply, after acceptance.

The impairment planner consumes a shared random stream per sender. Sending even one extra packet can change later packet losses and inputs. A diagnostic forked only the new copies' random and burst state at the first new packet per request. It preserved upload time and normal delivery. Four of five affected links then matched all original metrics. Only 9443919 changed, with a 1184 ms active hold and four fewer stale movement rejections. This sensitivity check cannot replace ordinary simulations.

All 240 rounds and 160 rematches per version completed. No stuck end state, send or decoding failures. After 20 simulated seconds no callbacks remained. On the 64-link set, the validation failure counter was 473596 → 473320. It includes rejected packets. The runs did not break it down by rejection reason. All 55 final stale placement rejections occurred one placement after the target, 13 already behind at first send. Do not relax that check. The independently predicted end boards are a separate measurement from agreement on published results.

Nine more scenarios including level 9 duels, level 5 eight-player games and protocol 2 four-player games matched all original metrics, with 108/108 published views agreed per version. The revised code passed 20 winner partition cases, 84 migration and recovery cases per protocol and both snapshot refresh checks on the simulated wire.

### Next investigations

1. On link 77681761 P2 in round two at 164192 ms, both versions reached 1536 ms of active hold (1616 ms including physics). The host accepted sequence 141 at +240 ms, observed the player's physics still running at +512 ms, and started the board at +700 ms. It spent 36 ms uploading and 866 ms in transit with two retransmissions. On 6388077 P3 at 328920 ms the 1392 ms hold included a 33 + 864 ms repair, also with two retransmissions. Neither waited behind another packet. Inspect `ffa/resync-coordinator.js` and `ffa/resync-payload.js` before considering a bounded retry for small board transfers. Check for duplicate application, extra bytes and older hosts. Keep authoritative capture and sequence checks.
2. Repeat the controlled losses over real Steam relays before changing transport policy. Confirm that duplicate no-delay packets do not crowd out inputs.
3. Align prediction and host state by round, piece and tick before treating end-board differences as gameplay divergence. Compare validation counters by rejection reason without adding production logging.

### Verification and reproduction

- Linux, Node 24.22.3 and Vitest 4.1.12 in the CPU-limited cloud environment. Control files were copied from the original checkout before edits. The revised game-only replay copy differed in the two intended source files. Both and the regression test were byte-checked against the working tree. Test profiles were disposable.
- All 131 tests in the focused files passed. `npm run typecheck`, `node scripts/ts-ratchet-check.mjs` (257), `node scripts/architecture-fitness-check.mjs`, `npm run audit:theme-lifecycle`, `npm run check:boundaries` (2687 modules), `npm run check:release-gates` and `npm run lint:ci` passed. Existing lint baseline 31 errors, 2773 warnings and no fatal errors. ESLint on all three changed JavaScript files was clean. `npm run perf:budgets:gate` passed with no committed idle baseline to compare. Release warnings remain for the Steam AppID and privacy contact.
- `node --single-threaded scripts/bench-offline-simulation.mjs --verify-only` matched the untouched checkout byte for byte for seed 8088, 10800 ticks each of Standard and Infinity and the deep cascade [995, 0]. No changes to deterministic gameplay or visuals.
- With simulations running in parallel, the first suite hit the 250 ms Rainbark timing guard and the timeouts for the protocol source scan and Spring geometry. The suite also overlapped the refinement, so a clean rerun covered every file again after the simulation runs. All three passed unchanged in a separate worker (88, 13155 and 32498 ms for those tests). The full final run passed 33983 tests with three existing skips and zero failures. The union of the three shards matched all 1764 tracked test files exactly. Shard durations 111.43 s, 52.21 s and 1012.59 s. No thresholds, skip lists or timeout settings changed.
- Production Vite build 76 s. Main script 1256.73 kB, gzip 376.33 kB. Entry and main static closures 12 and 1249 KB. Eleven mixed-import warnings and two chunks above 1700 kB remain (Shifting Sands and Odyssey reveal). Boot closure, IP scan and local Pages artifact checks passed. The isolated build used the tracked sparse checkout in temporary memory because the workspace disk was nearly full. The CI playtest page matched its Git blob. No deployment.

```bash
node_modules/.bin/vitest run --no-cache --maxWorkers=1 tests/unit/{online-session-board-recovery,online-session-drop-hint,ffa-resync-input-barrier,ffa-resync-input-barrier-integration}.test.js
node_modules/.bin/eslint src/core/multiplayer/ffa/{drop-hint,resync-input-barrier-adapter}.js tests/unit/online-session-board-recovery.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/rainbark-bake.test.js tests/unit/protocol-wire-source-contract.test.js tests/unit/session-geometry.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js' --exclude='tests/unit/rainbark-bake.test.js' --exclude='tests/unit/protocol-wire-source-contract.test.js' --exclude='tests/unit/session-geometry.test.js'
npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

The accompanying `Serenity-Blocks-Burst-Ready-2026-12-30.zip` contains the offline reproduction scripts, seeds, summaries, checksums and incremental Git bundle. From the extracted kit use `bash run.sh "$BEFORE" "$AFTER" incident` with the original and updated checkout paths, then replace `incident` with `matrix`, `recovery`, `cross`, `panel`, `extra` or `coupled`. The latter runs just the affected links by default. See the kit README for setup. No live Steam, packaged Electron, graphics or high-refresh measurements. The Electron binary was unavailable offline.

---

## 30 December 2026 · Slow four-player recovery replies

- Session start 2026-12-30T14:57:52+01:00, Europe/Stockholm. Targeted phone follow-up, no new deadline.
- Started clean on `codex/serenity-smoothness-2026-12-30` at `79b88dd4e2fb00ad28fafa47299f2463dc2d561a`. Both main refs were `a99af958`.
- Complete. Last verified code commit `a0b263a0`. H1 verified offline. No timed work remaining. Next investigate the double fast-reply loss on 9443919 and confirm behavior over real Steam relays.

### Findings and decision

| ID | Subsystem and file | Evidence and impact | Tier and risk | Decision, verification and status |
|---|---|---|---|---|
| H1 | FFA recovery, `src/core/multiplayer/ffa/resync-input-barrier.js` and `resync-request-handler.js` | On link 6054883 the host repeated PREPARE 56 ms before it received READY. The redundant request blocked the repair for 531 ms. | B, small timing change. The second retry may go out 100 ms later when replies are missing. | Give the first timed retry's reply 100 ms longer only after input progress and a successful send. Recover that time in the following wait. Unit, simulated network and offline checks below. Live relay timing still needs verification. |
| H2 | Loss and ordering, `src/core/network/network-impairment.js` and `src/core/steam/steam-networking.js` | The first reliable READY spent 660 ms behind movement commands, and its faster copy was lost. | C, protocol risk | Keep reliable ordering, validation and the first retry intact. Measure the same queue on real clients before considering a transport change. |

### Why the original player paused

The unchanged control reproduced the original observation. The simulated host H0 requested a board repair for P1 in round three at 359672 ms. It had processed input 467. By 359960 ms the host and player both had sequence 470. The peer froze new commands and flushed three retained commands. Its first reliable reply took 872 ms, including 660 ms behind the replay. The no-delay copy was lost in a burst.

At 360172 ms the host retried with applied sequence 470. The peer responded again at 360408 ms. Its fast response took 306 ms and the host processed it at 360728 ms. The control had already sent a second retry at 360672 ms. Two retransmissions made that packet take 798 ms. The repair itself took no retries. It sat behind the second PREPARE on the reliable stream.

The host still retries after 500 ms. Only a live predicted FFA board mismatch in the same round can get extra time. The first scheduled retry must have been accepted by the outbound API and the host must have applied additional inputs from that peer. The second retry then moves from 1000 to 1100 ms. The third stays at 1500 ms. Progress never authorizes a repair. READY must still arrive with the proper request, round and peer, and the host must apply inputs through the fence. No change to on-wire fields, input processing, gameplay or graphics. ADR-0014 records the scheduling rule.

| Link 6054883, round three | P1 active pause | Repair service + independent delay + ordered wait | Maximum over all three rounds | Cumulative active pause |
|---|---:|---|---:|---:|
| Unchanged control | 1520 ms | 39 + 172 + 531 ms | 1520 ms | 15264 ms |
| Revised, native draws | 896 ms | 39 + 86 + 0 ms | 1024 ms | 16256 ms |
| Revised, same repair draw | 992 ms | 39 + 172 + 0 ms | 1024 ms | 16736 ms |

Holding the repair draw fixed removed 531 ms from delivery and 528 ms (34.7%) from the pause on 16 ms steps. The faster native result also benefited from different random delay. Both alternatives had more cumulative interruption on this link. The matched diagnostic pins just one host repair draw and leaves ordered delivery and service in the live test. The lab checks the full queue and earlier holds before the second retry, the same request and input fence, the actual blocker and published results. It independently replans each repair on a shadow transport without older queued packets to isolate its waiting time.

### Test design and decision log

- 14:58–15:02 CET. Copied the starting source for the control. Reused the prior offline SessionWire runner. Simulated one host and three clients in process. Level 1, match seeds 517564, 525483 and 533402, three two-minute games with two rematches. The clocks advance by 16 ms. Active pauses exclude death, missing pieces and physics. The link model adds a 2 Mbps upload queue per sender, 80–240 ms delay, 8% loss, 2% duplication, 15% reordering and 5% burst loss of length three. Each actor uses the link seed plus 541 times its index. The scripted inputs follow the current board. Packet changes can change subsequent actions and loss draws.
- Explored two disposable variants before editing. Unconditionally adding 125 ms to the second wait produced a 1024 ms maximum on 6054883. Sending additional bare replies produced 1104 ms and 17216 ms cumulative holds. Neither broad change was kept. The retained approach uses the existing 100 ms grace interval and the host's knowledge of applied inputs. No extra packets or retries are introduced.
- 15:04 CET. Two new tests failed on the original code. They recorded a 500 ms second wait even with an in-flight reply taking 556 ms and a second retry at 1000 ms. Seven new tests in `tests/unit/ffa-resync-input-barrier.test.js` cover that reply, cancellation, all replies missing, timeout, a silent peer, local rejection, fixed ticks, non-predicting play and download join.
- 15:05–15:12 CET. Confirmed the matched incident and 207 passing focused tests across seven files. Twenty partition cases passed with no conflicting winners. The supplemental election, host migration and result suite passed 84 cases per protocol plus one refresh case per protocol. Standard and Infinity at 10800 ticks per mode and the [995, 0] cascade replay matched the starting files byte for byte. Digest prefixes aa8d69080427, 68cdfc30c4ec and 2dbb1be2a334.
- Type checking, TS ratchet (257 files), architecture, theme lifecycle, import boundaries (2687 modules and 10206 dependencies), release and CI lint passed. Lint matched 31 existing errors, 2773 warnings and no fatal errors. The three changed JavaScript files passed standalone ESLint with zero findings. The budget gate passed its shape check and skipped the missing idle baseline. Release warnings remain for the Steam AppID and privacy contact. The Electron binary was unavailable offline.

### Reproducing the checks

Linux x64, AMD EPYC 9V45, four-CPU quota and 16 GiB cgroup memory, Node v24.22.3 and Vitest 4.1.12. Confirmed 5133 tracked control files against the unchanged index. Disposable test profiles only. The companion archive `Serenity-Blocks-Handshake-2026-12-30.zip` contains the offline runner, summaries, seeds, instructions and local Git bundle. Use its folder for the first command group. BEFORE is a clean checkout of 79b88dd4 and AFTER is the revised checkout, with the same installed dependencies. The panel runs only the two ordinary variants. Matched draws are additional controls.

```bash
bash run.sh "$BEFORE" "$AFTER" incident
bash run.sh "$BEFORE" "$AFTER" recovery
bash run.sh "$BEFORE" "$AFTER" cross
bash run.sh "$BEFORE" "$AFTER" panel
bash run.sh "$BEFORE" "$AFTER" aligned "$PWD/results/episodes.json"
python3 stats.py results
w="$PWD/results" python3 episodes.py
w="$PWD/results" python3 aligned.py results/episodes.json
```

From the game checkout, run the two heaviest prepared-session files separately to limit peak memory. The two suite invocations are disjoint.

```bash
node_modules/.bin/eslint src/core/multiplayer/ffa/{resync-input-barrier,resync-request-handler}.js tests/unit/ffa-resync-input-barrier.test.js
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{ffa-resync-input-barrier,ffa-resync-input-barrier-integration,online-session-board-recovery,online-session-drop-hint,ffa-resync-transfer,ffa-join-handshake,ffa-respawn}.test.js
npm run typecheck
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run lint:ci
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js'
npm run build
npm run check:boot-closure
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

### Scope and outstanding evidence

- The earlier 7434684 pause for P2 at 192816 ms is 432 ms on both versions. All eight supplementary comparisons had identical metrics, including upload counts and holds. V1 and V2 each covered two level-9 duels (1217 and 855436) and an eight-player level-5 match (7434684). V2 also covered four seats with 7434684 and 6054883. Each connection ran three rounds. These controls agreed on 96 of 96 published views per version. They do not measure display latency or guarantee identical predicted boards.
- Link 9443919, P1 at 204016 ms. Both versions recorded 1440 ms of active interruption. The first two fast READY copies hit a burst. The reliable reply at +43 ms needed three retransmissions, with 2 ms service and 1158 ms independent delay. A second reliable reply at +528 ms waited 558 ms behind that reply. The board repair at +1216 ms took 31 ms service and 230 ms independent delay, with zero ordered delay. Preserve the reliable send. Next investigate a single bounded retry of an already authenticated fast reply in `ffa/resync-input-barrier-adapter.js`. Compare traffic, duplicate suppression, restarts and host changes, and require a real relay trace before altering transport policy.
- Link 94828, P3 at 159232 ms. Both versions recorded 1216 ms. H0 sent a full board at 159571 ms, one millisecond before the first retry. It had processed sequence 141 at the retry. READY required 142. At 159584 ms the repair waited 599 ms behind the full. That earlier queue needs separate evidence. Watch the response at the keyframe just before the first retry in `ffa/snapshot-codec.js` without postponing required refreshes.

### Four-player comparisons

All ordinary results below were regenerated this session on the starting and revised game. The 64 links comprise 48 earlier seeds from the locked, links and blind sets plus 16 new ones from Python `random.Random(30122029).sample(range(1, 10_000_000), 16)`. These 64 pairs include 192 rounds and 128 rematches per version. The 95% resampled change uses 10000 paired draws with replacement, keeping the three rounds and every player for a link together. Changes within variation or below 10% provide no evidence of a general speedup. Counts and durations are simulator results.

| Metric | Baseline | Revised | Change | 95% resampled change |
|---|---:|---:|---:|---:|
| Repairs behind PREPARE | 69 | 59 | −14.49% | −20 to −1 |
| Their ordered wait, ms | 7844 | 6847 | −12.71% | −2709 to +556 |
| All repair chunks | 2843 | 2843 | 0% | −52 to +50 |
| Repair retransmissions | 244 | 250 | +2.46% | −7 to +19 |
| All ordered repair waiting, ms | 98708 | 96088 | −2.65% | −7224 to +1815 |
| Number of input holds | 2776 | 2781 | +0.18% | −47 to +57 |
| Pauses over 1000 ms | 22 | 19 | −13.64% | −10 to +3 |
| Total active hold time, ms | 1214064 | 1212320 | −0.14% | −25184 to +20592 |
| Stale placement rejections | 62 | 63 | +1.61% | −8 to +10 |
| Host bytes uploaded | 1653641747 | 1654344633 | +0.04% | −3652688 to +4310374 |

- p95, p99 and peak active pauses in ms were 752 / 992 / 1520 before and 752 / 976 / 1440 after. Of the 19 remaining pauses over one second, nine spent the largest share in the repair's independent delivery, five waiting to send and five behind older packets. Counts categorize the longest measured component before subtracting player physics time.
- Published results and final stats agreed on 768 of 768 views per version. No failed rematches, send or decode failures or peers left frozen. Outstanding timers at teardown totaled 107 → 111. Both versions had zero after 20 simulated seconds. Local predicted rows sometimes differed from the host capture at round end, 246 → 251 comparisons. Acknowledgement discrepancies stayed at 129. These comparisons do not align simulation ticks. Verify at a shared tick before attributing a visual discrepancy to a state fault.
- The 16 new links alone had 298528 → 303136 ms of active holds (+1.54%), five → four holds over a second, 14 → 19 stale rejections and a 1440 ms worst case in both versions. The five additional stale inputs came from 1688759 (0 → 3) and 9443919 (2 → 4). The other 48 links recorded 48 → 44 stale inputs. No change to how the host decides command ownership.
- Matched the first reliable send of every stale command by round, player and sequence. Using the placement definition in `ffa/input-defer.js`, the host was already ahead on 10 → 17 first sends. All 62 → 63 rejections occurred exactly one placement behind the host and outside the affected player's freeze. This includes a drop at 359128 ms on 772676 during a lock, when the raw placement counter had yet to advance. On 1688759 the first altered handshake concerned P3 at 215848 ms, with P1's first stale input much later at 244368 ms. On 9443919 P2's first altered handshake at 244856 ms preceded the four stale inputs at 253008 ms. No justification to let stale commands move a new piece.
- The run counts were 2782 → 2787 requests and 3589 → 3561 PREPARE transmissions. Requests needing a second timed retry fell from 40 to 26. All first retries were sent at 500 ms. For each of 20 connections where the queue changed, the first difference was the second PREPARE retry. Fourteen were cancelled and six went out 100 ms later. With ordinary draws, seven of these first holds improved, three were unchanged and ten grew. Total active time for the twenty events was 10576 → 9648 ms. The timing of a packet also determines which random delay subsequent messages receive.
- To isolate scheduling, reserve the removed request's loss and jitter draws on a disposable planner at its former send time. If the retry actually goes out 100 ms later, reuse its draw, leaving the real queue, upload and recipient logic in place. All 20 first changes matched the original hold start, input sequence, repair send time, independent delay and retry count. Six were shorter and 14 equal, with none longer. Ordered waiting for those repairs was 1178 → 477 ms. The active holds totaled 10576 → 9872 ms (−6.66%). This diagnostic isolates the mechanism. It cannot predict average player latency. On 7674710, for instance, the ordinary hold rose from 368 to 432 ms after the repair waited for a garbage notification. The matched run returned to 368 ms.

### Verification and recovery

- 15:29–15:34 CET. The scratch replay launcher was edited while two comparisons were running. Both printed their measurements and then exited with a shell parsing error. Reran the incident and the affected comparisons from a fixed copy. The incident metrics matched the originals, all final commands exited successfully, and the archive was checked against the parsed source data. The shipped code does not invoke this lab.
- 15:34 CET. The two large prepared-session files passed in 127.30 s. The remaining 1762 files passed in 1575.10 s. Combined 33973 passed, zero failures, three existing skips (two in `three-precompile-live-restore.test.js`, one in `crystal-cave-shaders.test.js`). No new OOM kills. Local simulation only. This provides no hardware FPS or Steam latency estimate.
- 15:36 CET. Vite transformed 2489 modules in a clean temporary copy using the existing node_modules. Vite reported 73 s. Main script 1256.73 kB, 376.33 kB gzip. Static entry 12 KB and static main 1249 KB. Eleven mixed-import warnings. Shifting Sands 1971.19 kB and Odyssey gameplay reveal 2295.30 kB exceeded the 1700 kB warning threshold. The boot closure, IP string scan and Pages artifact check passed. The playtest HTML for the sparse checkout was verified against its tracked Git object before copying it into the temporary build.
- 15:36:15 CET. Verified code commit `a0b263a064c9b813249aeb9042cbaddc7ade89b0` with `git log -1 --oneline` and `git status --short`. Only the two reports remained to commit. No code reversions or failed Git checkpoints. The previous history remains below. To resume, check the latest branch log and status, then replay 9443919 with the included harness. Keep real relay and high-refresh verification separate from this simulation.

---

## 30 December 2026 · Four-player board recovery under loss

- Session start 2026-12-30T13:30:10+01:00, Europe/Stockholm. Targeted follow-up without a new deadline.
- Started clean on `codex/serenity-smoothness-2026-12-30` at `2aac7c06348e40f5ad51c716313941df881113d1`. Both main refs at `a99af958`.
- Complete. Last verified code commit `dda263c9`. R1 verified offline. No remaining timed work. Next verify real Steam relay behavior and investigate the repeated PREPARE on link 6054883.

### Findings and evidence

| ID | Subsystem and file | Evidence and impact | Tier and risk | Decision, verification and status |
|---|---|---|---|---|
| R1 | FFA host, `ffa-input-batching.js`, `ffa/resync-input-barrier.js`, `ffa/snapshot-codec.js`, `steam-networking.js` | On link 7434684, a periodic full board held up a repair by 535 ms while P2 could not play. | B, moderate. All players share one baseline. | Let live deltas use that baseline briefly on an applied input replay. Two new failures on the control, one on overlapping preparations, one on an in-progress clear. The revised focused suite passed 107 tests. Full gate passed. Verified offline in `dda263c9`. |
| R2 | Reliable transport, `src/core/network/network-impairment.js` | The repair can also wait for other events or its own retries. | C, high | No wire changes. Verify reliable ordering and retry costs with real clients before transport work. |

### How the stall happened

The control was the unchanged starting source. Reused the previous offline SessionWire lab with real game sessions, simulated clocks and independent player input streams in one process. Three two-minute matches, two rematches, 16 ms steps, four seats, starting level 1, game seed 517564 with round offsets of 7919, link 7434684 with per-link offsets of 541. Upload cap 2 Mbps, 80–240 ms delays, 8% loss, 2% duplication, 15% reordering, 5% burst loss of length three. Active interruption counts time with a live piece available to play during an input freeze. It excludes death, missing pieces and the player's own physics work. All reported delays are simulated, independent of CPU speed.

- The host began preparation at 192608 ms. It sent a full at 192691. P2 froze at 192816 and flushed retained inputs. The batch was due at 192943 and processed on the next step at 192944. The host saw a complete replay through sequence 288, already applied. It rejected the duplicate as usual.
- At 192963 the next periodic full entered the reliable stream 61 ms before READY arrived. Retries made that full take 841 ms. The heartbeat, line clear and repair all waited behind it. The repair at 193024 took 780 ms despite needing no retry. Service cost 19 ms, its own transmission 226 ms, ordered waiting 535 ms.
- The host now sends live deltas at 192963 and 192995. The next full goes at 193027, after queuing the repair. The first full in preparation, forced refreshes and missing or incompatible baselines keep priority. The hint is limited to one per preparation. It expires on READY, after 100 ms or at the first 500 ms retry, whichever comes first. Concurrent recoveries use normal cadence. The replay has to arrive while the affected board is idle with a current piece. Other players may still be clearing. Even with a continuous hint, the next broadcast with a baseline at least 375 ms old forces a refresh. No additional messages, timers, movement acceptance or changed game rules. See ADR-0014.
- The wider prototype deferred periodic fulls without requiring the duplicate. Across 16 initial links, active interruption rose from 294688 to 324944 ms (+10.3%) and pauses over one second from 4 to 8. Discarded before committing.
- The next prototype required a duplicate. On the 32 challenge links, total active time was 588464 → 580720 ms, but >1 s pauses rose from 11 to 15. On 9139115 P1's hint could defer P2's first full at 24155. A new test failed on that overlap. Pauses also shifted with the different draw for a line-clear retry. Restricted the optimization to one pending recovery at a time and restarted verification. No committed reversion.

- 14:10 CET. On the first 64 links, the single-recovery prototype reduced interruptions in total by 1.44% but raised the count over a second from 19 to 27. On 9599208 at 341128 ms, P3 had to finish a clear. Its flush preceded READY by 155 ms. The host yielded two broadcasts before P2 began recovery. Then a full at 341371 drew three retries and delayed the repair by 852 ms. The same active hold grew from 512 to 1280 ms. This revealed that a replay during physics is a poor predictor of an imminent READY even when it is a complete duplicate. The host now ignores replays when the affected board is clearing or has no active piece. A new failure on the prototype passed with the guard. On this link the interruption returned to 512 ms. The original improvement on 7434684 held. Restarted all comparisons with final source and unchanged controls.

### Causal check

For each reliable repair the lab also plans transmission on a disposable copy of the impairment state with the ordered queue cleared. This keeps independent loss and jitter identical and changes no live queue. In the matched run only, it also reuses the control's independent random states for the three surviving messages to P2, since replacing a full with a delta changes the order of subsequent random draws. No upload times, delivery order, outcomes or command timestamps are forced. All three runs have matching earlier event traces and 12/12 agreeing client results.

| Run | P2 pause, ms | Repair service + independent + queue, ms | Longest pause, ms | Total active, ms |
|---|---:|---|---:|---:|
| Starting code | 992 | 19 + 226 + 535 | 992 | 22160 |
| Revised, native simulation | 432 | 19 + 107 + 88 | 896 | 17280 |
| Revised, matched delivery draws | 464 | 19 + 226 + 0 | 816 | 23104 |

The matched pause fell 528 ms (53.2%) after rounding to 16 ms steps. The native run improved by 560 ms (56.5%), partly from changed random draws. The heartbeat used 2 instead of 5 ms of service because the smaller preceding packet finished sooner. Its independent delay stayed at 149 ms. The line clear stayed at 2 + 143 ms. The matched intervention isolates this episode only. Later gameplay and packets can diverge, including a higher total interruption time in the matched run.

### Test design and recovery log

- Matched four-player runs use the same match seeds, scripted player decisions, link seed, step size, loss profile and upload capacity on both versions. Sixteen initial links include the incident. Thirty-two challenge links were selected using Python `random.Random(30122026).sample(range(1, 10000000), 32)`. They exposed overlapping preparations. A further 16 stress links used seed 30122027. They exposed the busy-board case. Sixteen fresh links used seed 30122028 after that fix. The proof kit carries all seed lists.
- Report totals by paired connection. The kit resamples all three rounds and players on a connection together for 10000 paired bootstrap draws. Percentiles use nearest ranks on active times for all recorded holds, including zero active ms. Replacing a full changes the order of subsequent impairment draws. Overall conclusions must account for that and the uncertainty of infrequent long pauses. These are counts and simulated durations. No desktop FPS inference.
- 13:30–13:42 CET. Checked the clean branch and baseline, reproduced the stall, rejected broad deferral and wrote a four-client regression holding both READY copies in transit. Two tests failed on the unchanged source. The targeted checks passed after the narrower fix.
- 13:50–13:55. A concurrent preparation failed a new guard test. Stopped the partial suite for that earlier version and restarted with the overlapping-recovery guard. Corrected a test destructuring issue and a long import found by scoped lint.
- The first supplemental recovery script completed the partition and migration tests but failed to exit cleanly because the disposable runner changed during execution. The finished script passed 20 partition cases (ten each direction profile), both 84-case host migration, election and verdict suites, plus an extra sender check per codec at 249, 250, 374 and 375 ms and across roster changes. No change to a game assertion.

### Reproduction

The supplemental `Serenity-Blocks-Repair-2026-12-30.zip` contains the Linux replay harness and a local incremental Git bundle based on a99af958. Use the same Node 24 installation and dependencies in separate checkouts at `2aac7c06` and this branch tip. From its extracted directory, run the following. The last two commands read the saved results alone.

```bash
bash run.sh "$BEFORE" "$AFTER" incident
bash run.sh "$BEFORE" "$AFTER" recovery
bash run.sh "$BEFORE" "$AFTER" cross
bash run.sh "$BEFORE" "$AFTER" panel
python3 stats.py results
w="$PWD/results" python3 compare confirm finish
```

Local code checks use Linux x64, AMD EPYC 9V45, four CPU quota, 16 GiB cgroup memory, Node v24.22.3 and Vitest 4.1.12. All test profiles and transport actors are disposable.

```bash
npm run typecheck
npm run lint:ci
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run audit:theme-lifecycle
npm run check:boundaries
npm run check:release-gates
npm run perf:budgets:gate
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{online-session-board-recovery,ffa-resync-input-barrier,ffa-snapshot-cadence,steam-networking-raw-snapshot-v2,steam-networking-binary-snapshot}.test.js
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=3 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js'
npm run build
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:ip-strings
npm run check:pages-artifact
```

- Eight permanent tests in `ffa-resync-input-barrier.test.js` and `online-session-board-recovery.test.js`. They check the first full, cancellation, contiguous and malformed replays, simultaneous recoveries, an active clear or missing piece, fixed ticks and wrong rounds, applied input and live peer state, a delayed or lost READY, non-renewal and forced refreshes.
- 14:00 CET, before the final busy-board guard. Type checking, architecture fitness, theme lifecycle, import boundaries (2687 modules and 10206 dependencies), release checks and CI lint passed. 257 files at the TS baseline. CI lint matched the cap of 31 pre-existing errors and 2773 warnings. Direct ESLint on all changed JS returned zero errors and two existing line-length warnings at `steam-networking.js` lines 135 and 338. Budget gate passed its self-tests and skipped idle comparison for lack of a committed hardware baseline. No lint rules, limits or goldens changed.
- Standard and Infinity at 10800 ticks per mode and the [995, 0] cascade replay matched the control byte for byte. Digest prefixes aa8d69080427, 68cdfc30c4ec, 2dbb1be2a334. No gameplay, graphics, quality, asset or dependency edits.

### Additional controls and remaining risks

A second observer counted applications of live snapshot state in `_applySnapshotState` on all three remote clients. It excluded forced local replacements. The short rerun used the original and revised versions on 7434684, 9139115, 6054883 and the first fresh link. On 7434684, during the original fixed window [192816, 193808) P1 applied 8 → 8 updates, P2 applied 5 → 16 and P3 applied 15 → 14. The longest gap intersecting [192963, 193808) was 448 → 448, 736 → 112 and 240 → 160 ms respectively. The maximum over the entire three-round run remained 768, 880 and 1024 ms. This measures client state application. It cannot establish drawn frame timing or how smooth a board looked.

| Other simulated cases | Link | Max active pause (ms) | All active ms | Late placements |
|---|---:|---|---|---|
| V1 two seats, level 9 | 1217 | 1008 → 848 | 8992 → 7456 | 102 → 89 |
| V1 two seats, level 9 | 855436 | 720 → 720 | 6528 → 6912 | 133 → 84 |
| V1 eight seats, level 5 | 7434684 | 752 → 752 | 9728 → 9728 | 123 → 123 |
| V2 two seats, level 9 | 1217 | 1008 → 928 | 8992 → 7808 | 102 → 126 |
| V2 two seats, level 9 | 855436 | 736 → 768 | 10208 → 12576 | 117 → 171 |
| V2 four seats, level 1 | 7434684 | 992 → 992 | 20464 → 20464 | 0 → 0 |
| V2 eight seats, level 5 | 7434684 | 1104 → 1104 | 10176 → 10176 | 151 → 151 |

All 84 client results per revision agreed in these seven comparisons. V2 uses a lossless raw-frame adapter over the JSON test wire. The two-seat runs use game seed 7938 and the eight-seat runs use 11953. At the first change in these duels the active pause moved from 416 to 304 ms on 1217, and from 400 to 384 ms on 855436 with both codecs. Subsequent timings diverged. The V2 855436 total rose by 23.2% and late placements by 46.2%. Two links are too few to establish a trend. No stale placement is accepted to improve the numbers.

1. Four seats, V1, link 6054883 at 359960 ms. Both versions recorded a 1520 ms active hold, without any refresh deferral. P1's first reliable READY spent 660 ms behind the input batch and the fast copy was lost. A repeated PREPARE sent 712 ms into the hold needed two retries. The actual repair went out at +768 ms, with 39 ms service, 172 ms independent delay and 531 ms waiting for PREPARE. Investigate independently delayed duplicate handshakes in `scheduleHostPrepareRetry`, testing lost initial messages and preserving reliable recovery, authority and deadlines. Do not remove retries based on this single observation.
2. V1, 94828. P3 froze for 1216 ms on both versions. READY queued behind a previous batch. With no qualifying replay beforehand, a full at 159571 ms led the repair by 13 ms and held it up by 599 ms. Unconditional deferral made the initial panel worse. Test actual relay queue semantics before any priorities or channel changes.
3. V2, 7434684. A separate P1 interruption at 216496 ms also lasted 992 ms. The repair itself took two retries. Service 36 ms, independent delay 751 ms, zero ordered wait. Changing an earlier keyframe cannot remove those retries.

### Four-player comparison after both guards

80 paired link seeds, three rounds per link, two rematches per link. The independent panel was drawn after both guards. The harness exhibits deterministic *network* variation when the stream changes. Its simulated durations are distinct from the performance of Node on this host.

| Group | Active time across holds, ms | Repair queue wait, ms | Queued behind a full, ms | Pauses > 1 s | p99 / maximum, ms | Late placements |
|---|---:|---:|---:|---:|---:|---:|
| Initial 16 | 294688 → 299312 | 24998 → 23439 | 10962 → 10656 | 4 → 5 | 976 / 1360 → 976 / 1360 | 26 → 26 |
| Challenge 32 | 588464 → 588208 | 49278 → 47341 | 22461 → 18992 | 11 → 13 | 944 / 1376 → 976 / 1376 | 44 → 40 |
| Stress 16 | 313856 → 314240 | 26447 → 25591 | 11715 → 13009 | 4 → 6 | 912 / 1520 → 976 / 1520 | 14 → 12 |
| Fresh 16 | 313376 → 301984 | 27404 → 24282 | 12502 → 10489 | 9 → 6 | 1056 / 1392 → 992 / 1392 | 20 → 10 |
| All 80 | 1510384 → 1503744 | 128127 → 120653 | 57640 → 53146 | 28 → 30 | 992 / 1520 → 976 / 1520 | 104 → 88 |

- The scheduling change turned 88 due full broadcasts into deltas across 36 connections. The other 44 produced identical metrics. At the first affected hold on each of the 36, earlier completed holds matched. The first repair's combined ordered wait fell from 1798 to 536 ms (−70.2%). Combined active time for those holds fell 15360 → 14912 ms (−2.9%). Fourteen were shorter, eleven tied and eleven longer. None exceeded a second. Only the original incident had an additional run matching the individual network draws.
- Across all holds, count 3483 → 3453. p95 stayed 752 ms. Long holds of at least 750 ms rose 201 → 207. There were 417 → 393 repair chunks behind fulls, including 8 → 6 with at least 500 ms of queue wait. Of the 30 revised holds exceeding a second, the largest component was pre-send time in 12, the repair's independent delay in 15, and ordered waiting in three. No refresh was deferred during any of those 30 holds. This does not exclude indirect effects on later traffic.
- Total active downtime changed by −6640 ms (−0.44%, paired 95% resampled change −42672 to +29648 ms). Total repair queue wait changed by −7474 ms (−5.83%, −16636 to +974 ms). The number of pauses over one second changed by +2 (−6 to +12). Late placements changed by −16 (−35 to +2). No reliable overall speedup or general reduction in long pauses established.
- The planner drew 266 → 289 independent repair retries (+23, +8.65%, resampled change +1 to +46) for 3569 → 3538 chunks. This is an adverse measured count. Packet order affects subsequent loss draws. It is not evidence that the underlying loss rate changed. Host uploads totaled 2073934711 → 2068436927 bytes (−0.27%). Changes below 10% are noise for performance claims.
- Both revisions completed 240 rounds and 160 rematches each, with 960/960 views agreeing on the published result. No stuck end states, decode or send failures. Transient callbacks at disposal totaled 202 → 158, zero after 20 simulated seconds. Observed 591261 → 591115 packet validation rejections on impaired links. These counters include rejected traffic, separately from decoder errors. No validation checks changed.
- Agreement on results does not imply identical prediction. The final host capture and local board differed in row occupancy at equal piece counts on 304 → 317 views. Acknowledgement differences 150 → 164, respawn life differences 2 → 3 and local deaths differing from published stats 3 → 3. Compare both boards at the same tick before attributing these differences to simulation divergence. Compare authoritative ticks and idle markers before proposing reconciliation changes.
- 14:22 CET. The earlier guard passed 33965 tests, three skipped. Replaced that candidate before committing because of the stress result on 9599208. Verified all 5133 tracked files under src, scripts, tests and the package and Vitest configuration files in the new lab tree against the checkout byte for byte. The kit identifies the control revision, four seed groups, both sets of measured outcomes and the separate draw control.
- 14:29 CET. Reran the source gates after the final change. The same lint, type, architecture, lifecycle, deterministic and budget results held. The original three-trial proof, 20 partition cases, 168 election and host migration checks and two sender checks passed. The extra application observer reproduced all eight complete per-link metrics files on the short panel.

### Additional level 9 duels

The increase on V2 link 855436 triggered a second comparison. Reused the 16 fresh link seeds with duel seed 7938. Each group ran 48 rounds and 32 rematches per revision. All 96 views per group agreed on the results with no stuck completions, decoding errors, failed sends or surviving callbacks after the 20-second check. The original cases and these extra duels are reported separately.

| Protocol | Active ms | Ordered repair ms | p99 / worst pause, ms | Pauses > 1 s | Rejected late placements |
|---|---:|---:|---|---|---|
| Default V1 | 130224 → 126160 | 10209 → 8311 | 928 / 1200 → 928 / 1200 | 2 → 3 | 2164 → 2135 |
| Optional V2 | 132112 → 132848 | 6583 → 6447 | 928 / 1072 → 928 / 1264 | 2 → 3 | 2074 → 2024 |

Overall active time changed by −3.1% and +0.6% respectively. The earlier increase in late placements on both individual V2 links did not generalize to this sample. The slowest V2 hold still got longer. Do not treat this as a general duel improvement.

```bash
bash peers.sh "$BEFORE" "$AFTER"
bash duels.sh "$BEFORE" "$AFTER" 0
bash duels.sh "$BEFORE" "$AFTER" 1
```

- 14:40 CET. Confirmed 241 simulation summaries and their counters in a separate archive. Recomputed the paired report directly from those metrics. Counts include the single-incident draw controls and the seven cross-check scenarios, so they should not be added to the 80-link totals.

### Final verification and local checkpoint

- 14:47 CET. Final full suite passed on the code being committed. Two serial asset tests took 173.27 s. Another 33964 tests passed and three skipped in 1300.50 s with three workers. Total 33966 passed across 1764 test files, zero failed. Skips are the two existing Three.js precompile tests and one Crystal Cave shader test. No test assertions or expected data were relaxed.
- 14:49 CET. Production build passed in 1 min 20 s of Vite time. Boot checks passed twice, including the explicit print command. Static entry 12 KB in three chunks, main 1249 KB in four chunks. Main bundle 1256.73 kB, 376.32 kB gzip. Eleven mixed-import warnings. Shifting Sands 1971.19 kB and Odyssey gameplay reveal 2295.30 kB exceeded the 1700 kB chunk warning threshold. IP and Pages artifact checks passed. The sparse checkout was copied into fresh temporary space with the same installed dependencies. The playtest HTML was supplied from the local cache only after verifying its Git blob against HEAD (65d6422da2e49408ee776355b5fb0f13dbcf2b76).
- Offline limits remain. No Electron executable was available for packaging. Release checks warned about the missing store AppID and privacy contact. No live Steam relay, independent machines, GPU frame measurements or deployment. All transport latency evidence is from the simulated lab.
- 14:49 CET. Local commit `dda263c918c4bc6f2190e118f9be5115a109528e` verified against the staged diff and Git log. The two reports are the only follow-up change in the repository. Use `git log -2 --oneline` on this branch to find the newest documentation checkpoint. No history rewrites, hook bypasses, failed commits or published changes. No outstanding code WIP.

---

## 30 December 2026 · Post-merge performance and stability

- Session start 2026-12-30T11:40:30+01:00, Europe/Stockholm. The proposed ten-hour schedule is a planning estimate. No new fixed end time requested.
- Phase 4 complete. Last verified code commit 3c781b72. No remaining timed work. Next run the 14-minute hardware checklist in OVERNIGHT_HANDOFF_REPORT.md.
- Verified starting point a99af9580f805cb36baadeb42f4e5b5a525fda1c, both main and origin/main. Previous branch ca5ec677 had the identical tree and no staged, unstaged or untracked work.
- Local task branch `codex/serenity-smoothness-2026-12-30`. No changes to either published branch.
- The handoff includes each commit and evidence. Use the Git log to locate the latest documentation checkpoint.

### Priorities and controls

1. Trace frame work on both small and deep boards. Preserve every landing, timing boundary and drawing command.
2. Run long seeded replays, repeated restart and transition stress, input focus, saves and audio lifecycle tests. Check CPU work, callbacks and retained references.
3. Investigate deferred startup and stale deployment paths. Check the real production artifact offline.
4. Separately replay multiplayer recovery, including late commands, rematches, migration and the four-player outlier. No gameplay or authority changes.
5. Reduce proven lint errors without changing rules. Recheck all work before handoff.

The previous release verification for the base tree passed 33,920 tests with three existing skips, both package jobs and the full Pages workflow. The CI lint ceiling is 56. This is a reference result from the preceding deployment. Fresh local checks follow below. Local Node 24.22.3, Linux x64, four CPU quota, sparse checkout. Use disposable files in memory for builds because the workspace has only 222 MiB free. No claims about GPU, live Steam or physical devices.

### Checkpoints

- 11:41 CET. Read AGENTS.md, architecture index, ADRs 0011/0016, handoff and multiplayer fence results. Source reference copied before editing. Baseline replays in progress. Original deadlines and publishing instructions belonged to completed sessions.
- 11:58 CET. Verified 5a704adf. First ten-minute inspection and implementation pass. A1 staged for full verification. Typecheck, ratchet, architecture, lifecycle, boundaries, budget and release scripts, CI lint and Vite including boot closure, IP strings and Pages validation passed. Full Vitest running. Scratch candidates tested separately under /dev/shm/sb-20261230/dev, outside the release build. Next verify board ownership, gamepad focus, audio and Stillfall boot separately.
- 12:08 CET. Verified 130d37d7 and e7c8b7f7. First full check passed 33,922 with three skips in 1,222.84 s. Vite took 69 s. Main 1,305.95 kB, gzip 388.33 kB. A2, A3, A4 and B1 staged, integrated suite and build started. Separate, disposable multiplayer candidate under test.
- 12:11 CET. A1 commands were `npm run typecheck`, `node scripts/ts-ratchet-check.mjs`, `node scripts/architecture-fitness-check.mjs`, `npm run audit:theme-lifecycle`, `npm run check:boundaries`, `npm run check:release-gates`, `npm run perf:budgets:gate`, `node --single-threaded scripts/bench-offline-simulation.mjs --verify-only`, `npm run lint:ci`, `npm run build`, boot closure, IP strings and Pages validation plus `npm test -- --maxWorkers=2 --no-cache --reporter=verbose`. Vite runs on an isolated copy of the indexed paths with the local dependencies and the Git-verified playtest page. Omitted private MCP configuration and unshipped old music. Budget declaration check passed. The budget tool skips steady-state comparison without a committed idle capture.
- 12:25 CET. A2–A4 and B1 integrated build passed in 67 s. B1 deferred a 57.64 kB chunk (14.77 kB gzip). Main measured 1,255.47 kB (375.98 kB gzip), 50.48 kB smaller than A1. Closure 1,298 → 1,248 KB. TS coverage 255 → 256 files. CI lint unchanged. Full suite in progress. Disposable A5–A11 not committed yet. Stage each group from the scratch source only after the integrated pass. The second group has its own complete gate.
- Input and profile repeat pass included controller hotplug, corrupt and unreadable settings, Odyssey, Stillfall, local scores, replay writes, Steam preference coalescing and Breathwork. 264 passes across 21 files. No user profiles accessed. Rechecked stale Vite failure handling in src/utils/release-observability.js and importer retry in src/themes/theme-manager.js. Preserve the current live game when preload fails.
- 12:34 CET. Verified 5e90857a. A two-worker run passed 33,937 tests with three existing skips before reporting a killed High Coast worker. The cgroup recorded one new OOM kill. Repeated the single missing file with `npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js`. It passed in 55.35 s. Comparing counts per file confirmed all 33,922 A1 cases plus 16 additions. Committed and verified A2 9df5020c, A3 0af0b360, A4 005a9822, B1 18eee027. The reverse patch for B1 applies cleanly after the other changes.
- 12:35 CET. A5–A12 integrated verification. Run the High Coast and Painted Ages prepared-session files serially, then run all other files with two workers. Check the combined set against the first full pass. No changes to test configuration, timeouts or assertions. A 35-error disposable lint run preceded the final texture fix and is not an authoritative gate count. Keep the primary checkout's ratchet result.
- 12:40 CET. Both heavy tests passed in 124.56 s on one worker. The remaining files are running on two workers. All 85,346 packet bodies across the V1 and V2 comparisons matched. Queue analysis found 535 ms ordered waiting in the four-seat case. Simulation verification matched the merge for 124,835 placements and 12 drawing traces.
- 12:47 CET. Fresh lint passed at 31 after lowering the cap. Verified an independent B1 rollback with a reverse patch in a disposable copy. The first attempt lacked Git metadata for the ratchet. Running in a temporary Git repository passed typecheck, TS coverage at 256 and 88 tests in 10 files. No modifications to the actual checkout. The final check still needs the two-worker suite, extended network comparison of initial sends and resends, and isolated CPU runs.

### Measured findings

| ID | Subsystem and files | Evidence and impact | Class and risk | Action and evidence |
| --- | --- | --- | --- | --- |
| A1 | Phaser, shared-effects.js _armSettle and _fallenSince | Each clear allocated coordinate strings and per-piece arrays to match the original cells. | A, low | Save immutable IDs in rows, use direct cell lookups. Preserve nearest match, full-row exclusion, range and all effect calls. New settle snapshot tests passed against original and candidate. 193 related tests, 38,796 randomized distances and 11,000 landing observations matched. |
| A2 | GameModeManager.activateMode | Standard, Infinity and Stillfall each lost the active mode on immediate reselection during teardown. | A, medium | Join the shared board exit and recheck selection. Actual modes with simulated DOM and rendering. Five checks including 1,503 starts, 1,002 restarts and 500 switches. 299 focused tests passed. A first, broader command expired at 95 seconds in the slow puzzle group. |
| A3 | GamepadController.enableMenuNavigation, destroy | Four failures. Earlier sheets could take focus, even after teardown. 500 openings left 500 callbacks. | A, low | Retire the previous timer, preserve 100 ms delay and clear the Settings cooldown on destroy. 500 → 1 pending → 0 on close. 236 targeted passes. |
| A4 | SoundManager.startOneShotBuffer, createTone and createRichTone | A failed start retained the sound, and partial layered setups escaped cleanup. | A, low | Disconnect only failed voice nodes. 2,000 fault injections retained 2,000 → 0 voices. Disconnections 0 → 4,000. Four red tests fixed, 136 related passes after including index.html in the disposable fixture. |
| B1 | Stillfall, main menu and Records | Static import graph reached the full 92,439-byte puzzle source before selecting the mode. | B, medium | Separate tier and save IDs with parity guards. New static import assertion failed before the split. 39 focused tests passed after. Main 50.48 kB smaller on the isolated change. Reverting B1 independently passed type checks and 88 tests. Confirm first play on a PC. |
| A5 | FFA snapshot-codec, host broadcast and SteamNetworking | The default binary broadcast discarded 1,835,351 per-piece record copies across 42,573 broadcasts. | A, medium | Build the second representation only if needed. A v2-only prototype did not reduce work on v1. Full V1 and V2 replay and protocol-specific failure tests passed. |
| M1 | FFA host recovery, reliable queue | 992 ms active wait in the four-seat fixture. A reliable keyframe already in flight blocked the repair. | C, high | No wire changes. Protect the shared baseline and exact ACK. A physical transport priority change needs independent testing on live clients. |
| A6 | src/utils/cache and performance-utils | Cache module had no users. The only consumers of performance-utils imported throttle. | A, low | Remove unused caches and three eager batching or monitoring singletons with their classes. Preserve the active performance-monitor and throttle. Checked module, symbol, dynamic and glob references across 5,140 tracked source, test, tool and configuration files. |
| A7 | SpatialNavigation, formatTime, warp transition, playground vegetation setup | Existing lint debt includes coercion, switch defaults and ambiguous JS grouping. | A, low | Make each explicit. No TSL edits. Compare 18 timer inputs, 6,000 scores, 10,001 camera and iris states, 312 scene objects and 273 geometries. CPU output matched. No shader or GPU validation implied. |
| A8 | GamepadController poll, checkConnectedGamepads, onGamepadDisconnected | Same model on the same index triggered an unintended hard drop, or stopped polling after a late disconnect. Three failed cases. | A, medium | Reset the old input in its own seat and latch held buttons. Three fixed cases and 500 player-two reconnects with an open player-one seat. 202 focused tests. |
| A9 | BoardJuice frame ownership | A wrapped RAF ID of zero escaped destruction. Consumed IDs could be cancelled again. | A, low | Track pending handles only. Isolate unchanged spring math from the DOM driver. Six original motion hashes retained. |
| A10 | CustomCursor.scheduleAnimationFrame | Zero scheduled twice. 241 distinct callbacks for 240 pointer samples. | A, low | Reuse callbacks and check explicitly for null. One callback, same request count and final CSS. 300 focused tests including A9. |
| A11 | repeated-resource-lifecycle.test.js | Scratch stress lacked permanent repeat coverage. | A, low | Real Three objects with a simulated renderer, scene event emitter and audio graph. Two passing tests enforce balanced 1,000 scene starts and 2,000 failed sound starts. |
| A12 | WebGL TextureManager, BufferManager | Five failures using fake GL. Duplicate loads could overwrite a handle. Late images survived cleanup. Upload errors leaked untracked handles, outdated cache order evicted a reloaded texture, and bulk release counters were stale. | A, low | Share uploads by existing URL key. Reject stale completions with AbortError. Delete failed handles and track bulk releases. Buffer manager moved to a dedicated file with its existing export retained. All six cases including null allocations pass. These APIs are exposed by the renderer. Frequency in live themes unknown. |

### A1 initial measurement

Node 24.22.3, CPU 1, same harness on the merge and the working revision. Seven alternating pairs, one whole warm-up workload each. Run `taskset -c 1 node --single-threaded --expose-gc /path/to/bench-settle-landings.mjs` from each checkout. The script checks the six actual landing decisions every wave. The supplemental seed 23357 differential exercised mixed shapes, label types, stationary and moving pieces over 1,000 waves. No input, physics, frame cap, effect, shader or render API changes.

| Synthetic workload | Median µs (min–max) | p99 µs | GC events |
| --- | --- | --- | --- |
| 24 rows, 32 pieces, 2,000 clears | 21.40 (20.99–22.25) → 5.04 (4.93–5.25) | 120.79 → 39.65 | 65 → 13 |
| 1,000 rows, 32 pieces, 1,000 clears | 47.68 (44.85–65.20) → 15.23 (15.02–15.45) | 336.96 → 78.72 | 61 → 10 |
| 1,000 rows, 1,920 pieces, 200 clears | 1,996.47 (1,859.23–2,225.81) → 378.17 (363.14–424.58) | 4,472.57 → 1,474.90 | 22 → 18 |

These CPU costs cover snapshot capture and two observations only. Sparse p99 ranges overlap. The original source and the candidate have identical 10,800-tick simulation digests. The extra stress probe alternated two BaseTheme instances with the heavy GPU ownership profile over 1,000 starts, using real Three meshes and a stub renderer. Each category counted 1,000 releases for 1,000 starts across texture, geometry, material, renderer and unsubscribe callbacks. No pending timers or recorded listeners. A probe that assigned an owned renderer to the default light profile instead left its two final renderers and subscriptions outstanding. Check any real light theme's ownership before treating that as a product defect. No theme changes.

### Multiplayer trace controls

Used the existing offline session-wire lab from the preceding multiplayer work. Three 120-second rounds per case, round seeds offset by 7,919, 16 ms steps, per-link impairment seeds offset by 541, 2 Mbps, 80–240 ms, 8% loss, 2% duplication, 15% reordering, 5% burst loss of length three. All actors are simulated in one process. No Steam or LAN verification. On the default protocol observed result agreement on 48/48 player views, eight rematches, zero decoder and send failures and zero remaining timers after disposal.

| Players, level | First seed, link seed | Max active recovery ms | Late move / rotate / drop | Host past the placement at last reliable send |
| --- | --- | --- | --- | --- |
| 2, 9 | 7938, 1217 | 1,008 | 62 / 14 / 26 | 47 / 102 |
| 2, 9 | 7938, 855436 | 720 | 81 / 20 / 32 | 58 / 133 |
| 4, 1 | 517564, 7434684 | 992 | 8 / 0 / 3 | 1 / 11 |
| 8, 5 | 11953, 7434684 | 752 | 71 / 17 / 35 | 26 / 123 |

At rejection the host was already one to three placements beyond the requested one in every case. Replaying a late move on the next piece would change gameplay. Four-seat P2 started waiting at 192,816 ms. READY arrived 208 ms later. A keyframe sent at 192,963 ms took 841 ms including retries. The repair and line clear were blocked behind it. The keyframe predated READY. Skipping future snapshots cannot recall it, and independently suppressing a keyframe can invalidate every subsequent delta on that peer. The longest duel wait includes 144 ms more when counting its own cascade. This is separate from the CPU cost of creating packets.

### A5 packet comparison

V1 control and revised, 42,573 broadcasts across four cases. 1,835,351 per-piece copies → 0. All 42,682 framed bodies (9,356,113 payload bytes including repairs) identical. V2 control and revised, 42,551 broadcasts. 1,708,214 copies → 0. 42,664 bodies, 9,114,777 payload bytes identical. Full JSON, debug, first broadcasts and repairs retained. A forced v1 encoding error exercised the complete JSON fallback. No change in simulated stall times, packet sizes, input traces or late rejection totals. Only randomly assigned handshake and record IDs differed in diagnostic metadata. The first V2 fixture selected a fixed eight-player seed in a four-player test and failed the seed assertion before play. Generated the same controlled rounds as v1 before selecting the transport. Assertions intact. 204 focused tests, 20 partition cases without conflicting awards and 84 migration/election checks on each protocol passed.

### Final verification and residual risk

**Multiplayer timing.** Repeated all four link cases on the starting and revised code with both protocols. Each group played 12 games with eight rematches. The candidate had 96 agreeing views and 16 rematches in 24 games. All 85,346 framed bodies and 18,470,890 payload bytes were identical to the controls. These counts cover encoder output only. V1 and V2 combined removed 3,543,565 per-piece copies from the broadcast arguments. Normal garbage, grid, blind and repair paths remain covered. This is a work reduction. No improvement in transfer latency was observed.

A second scheduler used a private copy of the RNG state and the same send instant with an empty reliable queue. Each delivery preserved the actual draw count and loss result. Time attributed to ordering is the observed delay minus the independent packet's delay under these controls. It does not predict the behavior of a different transport.

| Replay | Total repair packets | Ordered behind others | Ordering ms / total packet ms | Resends of the repair itself |
| --- | ---: | ---: | ---: | ---: |
| V1 | 111 | 24 | 2,991 / 27,645 | 13 |
| V2 | 116 | 22 | 3,566 / 29,133 | 12 |

- Default V1 four-seat case, link 7434684. P2's 992 ms active interruption included a repair sent at 193,024 ms. Of its 780 ms, 19 ms were upload and service, 226 ms delivery and 535 ms ordered waiting. It needed no resend. The outstanding keyframe already held the queue.
- Default duel, link 1217. P1's 1,008 ms active interruption included a repair at 380,344 ms. Its 888 ms comprised 24 ms service and 864 ms delivery including two resends, zero ordered wait.
- Optional V2. The same worst four-seat duration arose on P1 and included two resends of the repair itself. Eight seats peaked at 1,104 ms for P3 at 251,232 ms. The READY delivery took 195 ms. The host sent the repair 656 ms after the start of the interruption. The repair took 446 ms including one retry. Investigate the interval before the repair separately.
- Of the 369 V1 rejections, the host had already left the requested placement at first reliable send for 121, and by the last send for 132. V2 recorded 104 and 107 respectively out of 370. The matched placement traces disambiguate first from last reliable transmission. All rejections targeted a placement the host had already left. No rejection, resend, scoring or physics policy changes.
- A later transport experiment needs an authenticated independent delivery path and strict epoch and placement checks. The current native Steam P2P path in `src/core/steam/steam-networking.js` exposes one transport channel. Simply changing an envelope number cannot promise different delivery order. Keep retries, keyframes and host authority intact.

### Reproduction

The supplemental offline kit `Serenity-Blocks-Smoothness-2026-12-30.zip` contains the Linux harness and an incremental Git bundle based on a99af958. The control matched all 3,433 tracked blobs under src, scripts, package.json and vitest.config.js. Use the same installed dependencies on both checkouts. Run the scripts from the extracted kit directory. The script prints the temporary run directory and preserves the generated results there.

```bash
QA_CPU=2 bash run.sh "$BEFORE" "$AFTER" sim
QA_CPU=2 bash run.sh "$BEFORE" "$AFTER" network
BENCH_CPU=1 bash run.sh "$BEFORE" "$AFTER" cpu
```

- Five seeds 17, 8088, 2135, 99137, 18013, 124,835 placements total across canonical workloads and 100 cross-cadence comparisons with no mismatches. Standard and local four-seat drawing streams at 60/144/240 Hz matched all 12 command digests with two repeats, 5 s warmup, 12 s measurement. Nine deep runs each ended at 1,000 rows, 1,997 locks, 96 expansions and digest 16896105.
- A separate artificial asynchronous-clear driver differed across cadences in 32 of 52 comparisons on both revisions. The output matched the original at each cadence. This finding does not establish a new game timing defect. Variable-driver records matched the control. Standard, Infinity and cascade verification JSON matched exactly.
- The in-repo check `node --single-threaded scripts/bench-offline-simulation.mjs --verify-only` uses seed 8088. The 10,800-tick digest prefixes are aa8d69080427 for Standard, 68cdfc30c4ec for Infinity and 2dbb1be2a334 for the separate cascade with steps [995, 0]. The supplemental replay uses disposable profiles and in-process network actors.
- Confirmed setup and cleanup with stub devices. No GPU capture, real controller replug, Steam relay or audio output test. Offline Electron lacks node_modules/electron/dist. Native packaging would need additional assets and was deferred. No changes inside a theme or Odyssey chapter. No quality, shader function, default, lockfile, golden, dependency or testing policy changes.

### Final matched CPU pass

| Workload | Median µs | p99 µs | GC events |
| --- | ---: | ---: | ---: |
| Landing, 24 rows, 32 pieces | 22.81 → 5.34 | 141.76 → 59.23 | 65 → 13 |
| Landing, 1,000 rows, 32 pieces | 48.06 → 16.28 | 221.95 → 108.73 | 66 → 10 |
| Landing, 1,000 rows, 1,920 pieces | 2,122.40 → 425.54 | 5,655.08 → 1,639.96 | 22 → 18 |
| Standard, 10,800 ticks | 1.132 → 1.122 | 9.454 → 5.688 | 4 → 4 |
| Infinity, 10,800 ticks at 1,000 rows | 6.870 → 6.810 | 98.156 → 88.742 | 5 → 5 |
| Cascade, 200 runs | 662.245 → 626.201 | 2,645.983 → 1,960.644 | 4 → 4 |

Final paired run against a99af958, Node 24.22.3 on Linux x64, AMD EPYC 9V45, four-CPU quota. Seven alternating pairs pinned to CPU 1, full warm-up, single-threaded Node, explicit GC. The three landing medians fell 76.6%, 66.1% and 80.0%. Simulation median changes were below 10% and within noise. Cloud tail timings varied widely. No claim about desktop FPS or GPU time.

Landing median ranges in µs were 21.35–23.90 → 5.14–5.71, 47.19–50.25 → 15.03–16.77 and 2,009.00–3,179.41 → 381.29–477.05. Dense p99 ranged from 3,853 to 139,616 µs on the control and 1,526 to 51,555 µs on the candidate. Treat that percentile as noisy. Net post-GC JS heap changes in bytes, median of seven, were −108,472 → −108,528 Standard, +258,856 → +258,808 Infinity and −91,336 → −90,784 cascade. Small negative deltas can occur when warm-up objects are collected. No claim of permanent memory savings. Per-run timings are included in the comparison kit.

### Verification commands and commits

Executed the earlier type, CI lint, architecture, lifecycle, boundary, release, budget and simulation commands on the final source. `npm run lint:ci -- --update` lowered the cap to 31, then `npm run lint:ci` independently passed with 31 errors, 2,773 warnings and zero fatals. No rule relaxation. TS pragma coverage 257. No boundary violations across 2,687 modules and 10,205 dependencies. The Vite build and boot, IP string and Pages checks passed. The post-build playtest page was matched by Git blob before copying. The final source built in 69 s. A second build with the reports staged took 70 s and matched the full emitted file and size listing. Both passed boot, IP strings and Pages validation. The final gate separates memory-heavy tests, retaining every file.

```bash
npm test -- --maxWorkers=1 --no-cache --reporter=verbose tests/unit/high-coast-prepared-session.test.js tests/unit/painted-ages-prepared-session.test.js
npm test -- --maxWorkers=2 --no-cache --reporter=verbose --exclude='tests/unit/high-coast-prepared-session.test.js' --exclude='tests/unit/painted-ages-prepared-session.test.js'
npm run build
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

The two serial tests passed in 124.56 s. Another 33,956 passed and three skipped in 1,264.61 s. Combined, 33,958 passed across 1,764 files with zero failures. A test name and file comparison found every A1 test, 36 additional passes and exactly the same two Three and one Crystal Cave skips. No new memory interruption. Direct ESLint on all 23 added or modified source files returned zero errors. The 31 remaining project errors match the untouched groups from the initial scan, 21 Wolfhour, seven Odyssey and one each in core/constants, utils/object-pool and the chapter six playground. Hold rendering work for the required visual checks. Avoid splitting other working APIs for lint alone.

B1 rollback was applied only to a disposable copy using `git diff 18eee027^ 18eee027` and `git apply --reverse`. The first run needed a temporary Git repository for the TS coverage file scan. With Git metadata, the reverse patch passed typecheck, 256-file coverage and 88 tests in 10 files. The actual checkout retains B1. Reproduce in a separate review checkout after reversing B1.

```bash
npm run typecheck
node scripts/ts-ratchet-check.mjs
npm test -- --maxWorkers=1 --no-cache tests/unit/{boot-static-import-graph,records-*,high-scores-modal-records,stillfall-atlas-model,stillfall-mode,stillfall-hud,stillfall-rename-migration,stillfall-save-retry,local-session-ownership}.test.js
```

- 12:50 CET. Extended network check passed including first and repeated reliable sends, validated separately on each protocol. No changes to the game after starting the final gate.
- 13:01 CET. Final suite passed. Verified 1,764 distinct test files and preserved all previous cases and skips. Repeated isolated timings after the test workers stopped.
- 13:03 CET. Verified A5 73cbb0c8, A6 fcf01b50, A8 60b1b3ae, A9 2ac8bd92, A10 cea45660, A11 5421e829, A12 28d37092 and A7 3c781b72. Each commit contains only its reviewed paths. The combined Git tree matches the tested index (d7aa80964f165be4fccde9bab4594da84f3275a0). No reverts or failed commits. See the latest Git log for the subsequent documentation commit.

**Follow-up order.** Capture first Stillfall opening and cold loading, verify native audio and a player-two hot swap, measure real frame delivery and renderer ownership, gather live repair transport timings, and resolve remaining lint debt under visual checks. See the [morning report](OVERNIGHT_HANDOFF_REPORT.md) for precise hardware steps.

---

- Session start 2026-12-29T23:52:20+01:00 Europe/Stockholm
- Fixed deadline 2026-12-30T09:00:00+01:00 Europe/Stockholm
- Current phase 4, complete
- Current item Morning handoff ready
- Last verified code commit 865e9ae8
- Next action Run the 14-minute PC checklist in OVERNIGHT_HANDOFF_REPORT.md. For a later session start with git status and the latest local history.
- Remaining time 0h 01m 49s at 2026-12-30T08:58:11+01:00

## Night of 29–30 December 2026

Started at 2026-12-29T23:52:20+01:00 on codex/serenity-performance-2026-12-29 at 5f7c11007facb2071fcbe716e098465e3f1e236d.
Stockholm local calendar deadline 2026-12-30T09:00:00+01:00. Final verification
begins by 08:15 on 30 December or earlier as measured gates require.
No staged, unstaged or untracked changes at entry. Work stays local on
this branch. Earlier multiplayer work is out of scope. Run shared tests unchanged.

### Scope and constraints

Standard and Journey, Odyssey, Infinity, Stillfall, Serenity, Breathwork,
local versus, input, data, audio, UI, core, rendering, startup and desktop.
Gameplay and visual fidelity are fixed. No direct theme or chapter edits
without the required visual checks. Use disposable profiles and no downloads.
No online, Steam networking or matchmaking investigation.

### History

- 2026-12-29T23:53:22+01:00 Read governance, architecture index and selected decisions,
  Pages workflow, package scripts, earlier audits and Git state. ADR 0016
  requires matched content and a verified instrument. Treat timing differences
  below 10% or within observed variance as noise. No GPU claims.
- The checkout has a pre-existing dist and limited disk space. Use an isolated
  materialized source copy for builds. The locally cached Pages study matches
  Git blob 65d6422da2e49408ee776355b5fb0f13dbcf2b76. Node dependencies
  are present. No Electron runtime or package caches. No online audit step.

### Findings

ID | Subsystem | File or symbol | Evidence | Impact | Tier | Risk | Proposed fix | Verification | Status
---|---|---|---|---|---|---|---|---|---
N21 | Renderer | WebGLRenderer.addLayer, start and stop | handle zero left two frame callbacks then one after stop | possible duplicate rendering after handle wrap | A | low | use explicit absence sentinel | shared-renderer-restore and stub GL counters | verified 865e9ae8
N20 | Frame pacing | FrameRateController hybrid loop | five red cases including two outstanding drivers | double scheduling or displaced first draw on rapid restart | B | medium | reuse one driver per active run and invalidate retired work | frame-rate-controller-loop-ownership and timing traces | verified cf5142c3
N19 | Breathwork | BreathworkAudioManager._loadAudio, _drainPreloads and destroy | three failed setup or cleanup cases | stuck shared promise, missed preloads and incomplete teardown | A | low | settle each failed load once and keep draining the queue | breathwork-audio-lifecycle | verified 56a39136
N18 | Phaser | BackgroundScene.create | 200 stacked callbacks and a stale driver after failure | repeated cleanup and broken scene after restart | A | low | per-activation shutdown and destroy cleanup | background-scene-lifecycle | verified c4fa978d
N17 | Accessibility | sheet-input.js installSheetInput | four red focus cases | Tab can escape Records or return to an unavailable control | A | low | filter browser tab stops separately from directional candidates | sheet-keyboard-focus and gamepad navigation | verified f1a17dd8
N16 | Input | InputController and GamepadController fixed holds | old boards live after adapter detach | deep boards pinned if keyup is lost | A | low | retain only live release targets, keep physical latches | keyboard and gamepad fixed input adapters, forced GC | verified 6080728b
N15 | Local versus | startFixedLoop and ownership checks | 259,201 option callback identities per 180 s at 240 Hz | avoidable GC in fixed matches | A | low | reuse callbacks within one round and iterate seat identities directly | fixed-mode, fixed replay and allocation probe | verified 6dc0e1b1
N14 | Diagnostics | scripts/lib/board-frame-fixture.mjs run | 12 empty digests despite draw metrics | missed offline board regressions | A | low | sample retained Phaser command buffers only in offline digest mode | CLI positive and negative control | verified 9a075803
N13 | Phaser | SharedEffects._trackTimer | 14 of 64 real TimerEvent objects still armed after cleanup | delayed effects can escape scene cleanup | A | low | own every outstanding callback until fire or cancel | shared-effects-radial-wave and retained graphics | verified c09bc9a3
N12 | Desktop | electron/main.js createWindow recovery listeners | six VM races before fix | unwanted reload, quit or blank window | A | medium | invalidate closed and recovered window work | electron-renderer-ownership and desktop guards | verified a7f47e7b
N11 | Breathwork | BreathworkAudioManager._startPlayback | 4 red buffering and failure cases | blocked or cut-off guidance, retained callbacks | A | low | scope stall and play signals to a single attempt | breathwork-audio-lifecycle | verified 42e5e96b
N10 | Startup | theme-collection adapter and breath-collection imports | graph reaches registry, campaign and manager before menu | eager construction of 60 playable configurations | B | medium | reuse chapter and orb metadata and isolate existing migration | boot graph, all identities and compiled size | verified 787d118d
N09 | Serenity Hub | world-favorites.toggleFavorite | 6 red cases including denied reads and stale panel | personal bookmarks silently overwritten | A | low | merge each edit into a fresh validated snapshot | keystone-favorites | verified 3c5d27ba
N08 | Stillfall | stillfall-hud.writeSolved and readSolvedStillfall | 6 red cases after quota failure | last solve lost if no later win | A | low | remerge unsaved IDs on transitions and page exit | stillfall-save-retry | verified b8edcc18
N07 | Breathwork | breath-practice.trackStandalonePractice | 4 failures during outages or exit | lost practice credit | A | low | retain eligible counts per world until confirmed persisted | breath-practice-recovery | verified 0e3c25cb
N06 | Infinity and local versus | LocalVersusCameras.home and InfinityMode._calculatePieceCameraPosition | 241 prefix reads on stable board | repeated board traversal per draw | A | low | reuse only stable versioned summit with weak ownership | camera traces and local-versus-cameras | verified 369a6f7a
N05 | Core | board.updatePiecePositionInGrid | 3,992 distinct objects for four falling cells | GC and frame pressure on deep cascades | A | moderate | move unchanged cells in overlap-safe order and construct newly visible or changed ones | board-piece-identity, randomized gravity, deterministic replays | verified cebd7c38
N04 | Infinity | maintainInfinitySimulation | empty prefix cell read twice on 1,000-row boards | linear duplicate scan per tick | A | low | reuse exact top after expansion with empty-board clamp | state replay, deep expansion and tick benchmark | verified 33203336
N03 | Breathwork | BreathworkChimes.bell, tone and _partial | 5 failing assertions including thrown bus lookup and retained voice after oscillator error | session interruption, retained gain graph and callback | A | low | own nodes before configuring them and release on failure or completion | breathwork-chimes injected Web Audio failures | verified 150cb614
N02 | Local controls | GamepadController.rescan, poll, setRuntimeFocused | 4 failures after transient SecurityError | controls remain dead after focus or manual rescan | A | low | reinitialize hotplug listener on manual retry, rescan stopped loop on focus | gamepad-controller-ux with injected faults | verified 1849e497
N01 | Odyssey | OdysseyStateManager.load and _keepUnreadableSave | 5 red cases including lost partial records and repeated backup writes | loss on autosave or re-entry | A | low | compare clear counts across migration including archives, guard backups and correct warning | odyssey-save-validation and migration tests | verified a74614cc

### Baseline on 5f7c1100 · 2026-12-30T00:14:57+01:00

Started 23:54:08. Finished 00:14:17. Node 24.22.3, Vitest 4.1.12,
Linux x64, 4 CPU quota, 16 GiB cgroup memory, offline. Existing node_modules.
Every command below returned zero. Elapsed wall seconds are for planning.
No comparison of build speed based on one run.

| Command | Seconds | Observations |
| --- | ---: | --- |
| npm run typecheck | 13 | Pass |
| node scripts/ts-ratchet-check.mjs | 1 | Pass |
| npm run lint:ci | 82 | 56 errors at baseline, 2,773 warnings, 0 fatal |
| node scripts/architecture-fitness-check.mjs | 1 | Pass |
| npm run audit:theme-lifecycle | 3 | Static checks passed |
| npm run check:boundaries | 7 | Pass |
| npm test -- --maxWorkers=2 --no-cache --reporter=verbose | 1029 | 1,753 files, 33,832 passed, 0 failed, 3 skipped |
| npm run perf:budgets:gate | <1 | Self-test and schema passed, no committed steady-state baseline |
| npm run check:release-gates | <1 | Missing release AppID and privacy contact warnings |
| npm run build | 62 | 2,485 modules, 614,888,646 bytes after CI asset copy |
| npm run check:boot-closure | <1 | Entry 3 chunks 12 KB, main 4 chunks 1,402 KB |
| CI=true npm run check:ip-strings | 5 | Pass |
| npm run check:pages-artifact | 1 | Pass |

Main JS 1,413.40 kB (gzip 406.64). Largest JS Odyssey gameplay reveal 2,274.09 kB
and Shifting Sands 1,971.19 kB. Twelve mixed import warnings and large chunks.
Two older Three.js binding cases and a Crystal Cave Minimal shader case skipped.
Runs use CPUs 0,2,3 for tests, 0,1 for builds and a 4 GiB Node build heap.
No install, package audit, deployment or native packaging. Electron 44 binary
and builder caches absent. Existing distribution is untouched.

### Ranked starting points

1. Reproduce storage, restore and interrupted-write failures in local progression.
2. Check keyboard, controller and focus cancellation, audio and Breathwork exits.
3. Establish deterministic high refresh and tall board workload evidence.
4. Check Phaser ownership, local versus churn, UI updates and hidden work.
5. Check menu, boot and desktop lifecycle, accessibility and maintenance gaps.

Use Tier A for proved logic fixes. Preserve normal timing. Tier B count 0.
Defer GPU and gameplay changes to proposals. Use the same offline gates on
each code change. Reuse those results for documentation-only checkpoints.

### 2026-12-30T00:17:41+01:00 · N01

Baseline checkpoint d4468901 verified clean. Five red cases in the focused set of 81. A valid document with unreadable clears bypassed the existing raw backup in the parse exception handler. Re-reading malformed text writes multiple backups and two different errors can collide in the same millisecond. Intact v3 retired clears must stay unflagged. No chapter or campaign edits.

- 2026-12-30T00:39:01+01:00 · a74614cc passed all offline gates (v01). 82/82 focused tests, including malformed archive, current, legacy, full quota, reload, frozen clock. Seven new cases. 33,839 passed, same three skips in 1,007 s, build 63 s. Lint unchanged. Main closure 1,403 KB. Transport interruption while waiting for Vitest, reattached to the foreground process and verified its successful completion. Read the report for scope.
- Valid saves retain the existing schema, intact v3 archives produce no warning. Damaged records are preserved verbatim under numbered `.unreadable-` keys. An unavailable backup blocks autosaving. The existing user-confirmed reset remains explicit.

### 2026-12-30T00:40:10+01:00 · N02

A temporarily inactive document can deny getGamepads. Polling correctly stops, but no fresh connection event is guaranteed on return. Manual rescan after boot denial also missed the original event subscriptions. Four failing tests across browser, visibility, Electron focus signals and hotplug.

- 2026-12-30T01:00:05+01:00 · 1849e497 passed all offline gates (v02). 134/134 focused tests, including a zero-valued frame handle and the normal release latch after reconnection. 33,843 passed, three existing skips in 975 s, build 70 s. No changes to DAS, ARR or frame timing. Synthetic EventTarget and navigator only.

### 2026-12-30T01:01:08+01:00 · N03

The bus was looked up outside the exception guard. Failure to start the second oscillator retained the failed voice, volume subscription and six nodes in the stub. An ended oscillator also had no explicit disconnect. Keep synthesis parameters and scheduling unchanged.

- 2026-12-30T01:22:57+01:00 · 150cb614 passed v03. 120/120 targeted including device loss and recovery. Chime probe with 1,000 pairs of bell and breath under Node stubs, alternating bell then tone. On normal end 14,000 of 24,000 explicit disconnects before, 24,000 after. Fail the second oscillator start of each strike and inspect before silence. 2,000 voices and volume callbacks retained before, zero after, 0 → 12,000 explicit disconnects of 12,000 allocated. Explicit disconnect counts do not measure browser leaks or prove device audio quality.

#### Checkpoint 1

All three full gates passed on their respective new changes. v03 at 01:22:36 had 33,848 passed, three existing skips, 1,049 s of tests and a 65 s build. Main closure 1,403 KB. Existing lint errors and warnings unchanged. Reattached after a tool connection interruption. No reversions. Tier B count zero. Next rank deep board scans, deterministic fixtures, local HUD work, scene lifecycle, data persistence and boot.

### 2026-12-30T01:24:46+01:00 · N04

Checkpoint 47ff0fd8 verified clean. Three red cases read a cell in the empty prefix twice per maintenance pass. findHighestOccupiedRow and calculateTopRow traversed the same unchanged board, separated only by possible row prepending and simulation camera synchronization. The display convention for a fully empty board is the last row. No cross-tick caching. Capture control before changing engine logic. Use the existing offline replay harness plus a narrow portable command for repeated 10,800-tick comparisons and a 995-step gravity fall.

- 2026-12-30T01:29:19+01:00 · Captured controls at 47ff0fd8 before engine edits. Prior local longplay and deep-well drivers reused from /workspace/scratch/qa35/replays with today’s game sources. All before/after hashes matched. For each of canonical and asynchronous-clear paths 63,475 locks. Canonical showed zero of 52 cross-cadence mismatches. Legacy asynchronous clear showed 32 of 52 both before and after. No timing edits. Standard variable clock matched across versions at levels 1 and 40, seeds 17 and 8088. Nine 1,997-lock deep runs reached 1,000 rows via 96 expansions, digest 16896105.
- First trial with a shared predicate for Array.some regressed the 1,000-row median from 14.361 to 37.175 µs. Discarded it before commit. The retained version shares an indexed scan. In three cases at 1,000 rows prefix reads fell from two to one. 377 tests passed across 32 files including golden fixtures and callback order.
- Run `taskset -c 1 node --single-threaded --expose-gc scripts/bench-offline-simulation.mjs` from each checkout using the same script. Node 24, 7 runs per version alternating order. Each run warms one full workload, measures 10,800 60 Hz ticks or 200 two-wave cascades with a 995-step fall. Hash all serializable GameState fields except wall-clock start times plus RNG every simulated second, outside the timing loop. Seed 8088, 60/144/240 Hz and 4/29/60/7 ms irregular frames agree, all 14 runs. Standard aa8d69080427, Infinity 68cdfc30c4ec, cascade 2dbb1be2a334.
- Medians of run medians and p99 in microseconds. Infinity 14.381 → 6.349 (−55.9%, ranges 14.301–14.832 and 6.279–6.730), p99 81.101 → 68.733 (−15.3%). Standard 1.032 → 1.011 and 3.585 → 3.465. Cascade 627.903 → 622.634 and 1,685.504 → 1,502.192. The latter two workloads are noise or overlapping. GC counts 5/4/53 respectively on both. Median heap deltas after forced GC in bytes 264,264 → 259,016, −115,456 → −111,240, −100,160 → −93,744. These include runtime and measurement noise. No heap savings or GPU performance claimed.

- 2026-12-30T01:49:26+01:00 · 33203336 passed v04 with 33,851 tests, three existing skips, 1,003 s, build 63 s and all static gates. No new lint issues. The first prototype of the input tape topped out before the measurement window. The committed tape alternates direction and spaces hard drops to complete all 10,800 ticks. The no-top-out assertion stays in the CLI.

### 2026-12-30T01:51:01+01:00 · N05

InfinityHUD already change-detects numbers and the minimap checks board identity, version, blindness and geometry. Shifted to the fall loop. updatePiecePositionInGrid allocated another object per moved cell per row and traversed each shape twice. One four-cell fragment retained for inspection over 997 rows exposed 3,992 distinct cells. Ten single cells over 995 steps exposed 9,915. The only production call site is createGravityStep. Use no pooling or sharing across coordinates.

- 2026-12-30T01:52:03+01:00 · 420 targeted tests across 36 files. Four-cell movement 3,992 → 4 distinct cells. Ten cells during 995 gravity steps 9,915 → 10. A seed-2135 differential run matched 56,762 projected positions, grids and movement masks across 1,500 boards plus 3,000 direct moves (zero IDs, blind changes, overhangs, horizontal clipping, reversal, replaced cells). Digest 0ec66dbb153b. Same canonical, asynchronous-clear and deep trajectories as N04 control.
- Same 7-run CLI protocol against 33203336. Cascade median 645.239 → 526.953 µs (−18.3%, ranges 620.372–672.760 and 509.598–533.794), p99 1,651.856 → 1,375.505 µs overlaps. GC events 53 → 4 (−92.5%) per measured 200-resolve window. Retained bytes −93,760 → −91,888 are noise. Standard 1.032 → 1.032, Infinity 6.350 → 6.470 µs are noise.

- 2026-12-30T02:12:04+01:00 · cebd7c38 passed v05 with 33,853 tests, three existing skips, 1,002 s. Build 61 s. Static gates passed at baseline.

### 2026-12-30T02:14:32+01:00 · N06

A frame loop probe at 240 Hz touched the same empty prefix cell 241 times in one inclusive second on an unchanged, versioned board. The camera target needs updated piece and landing state every frame, while the top occupied row depends only on the settled grid. Limit reuse to presentation, never spawn, clears, locks or expansion. Check replacement grids, version collisions and manual changes on dirty and unversioned states.

- 2026-12-30T02:15:16+01:00 · 341 focused tests, state hashes unchanged. Four isolated cameras on seed 17–20 game states, different heights, tower move every 72 frames and grid replacement every 360. Node single-threaded CPU 1, simulated 240 Hz, 2,400 warm-up and 7,200 measured frames, nine runs per version alternating order. 100-row fixture median 1.592 → 0.581 µs for all four cameras (−63.5%), 1,000-row stress fixture 12.148 → 0.581 µs (−95.2%). p99 7.411 → 7.240 and 55.442 → 52.608 µs overlap. 28,800 binary camera positions per fixture matched (0a78d58c98b0 and 3e6490c98091). The same sequence through solo InfinityMode matched for both sizes (cfb37aa5521b, 3c74615fef72). Reads per stable 241 draws went from 241 to 1. Frame rendering and GPU excluded.

- 2026-12-30T02:37:28+01:00 · 369a6f7a passed v06 with 33,857 tests, three existing skips, 1,117 s. Build 67 s. Static gates passed at baseline.

#### Checkpoint 2

Verified the six Tier A improvements and baseline comparison. No Tier B or reverts. The known cross-cadence difference remains confined to the forced legacy asynchronous path in this test. No gameplay or timing change proposed without a separate repro and decision. More work is needed on menu storage, Stillfall, startup, Electron ownership, scene shutdown, audio analysis and accessibility.

### 2026-12-30T02:39:07+01:00 · N07

Checkpoint c95482b1 verified. Stillfall already keeps solved IDs in memory when the storage read or merge fails. In contrast trackStandalonePractice discarded the entire stretch on a failed read/write. Four red tests cover both errors, a malformed document repaired during play and pagehide before visibilitychange. Storage can recover before the next change of world or exit. Keep all existing per-stretch thresholds, capping and rules for guided sessions.

- 2026-12-30T02:59:45+01:00 · 0e3c25cb passed v07 with 33,863 tests, three existing skips, 986 s, build 68 s, closure 1,404 KB. All 55 focused tests passed. Added a fifth failing case for partially unreadable values. Leave damaged data intact and retry once it is repaired. A permanent outage through app exit cannot persist pending practice.

### 2026-12-30T03:01:11+01:00 · N08

The Stillfall HUD kept solves in memory but only retried a failed write on another solve. The records panel and mode menu read disk alone. Six failing tests covered missing display, puzzle switch, deactivation, hidden page, pagehide and damaged save restoration. No puzzle content, unlock rules or changes to the storage format.

- 2026-12-30T03:22:46+01:00 · b8edcc18 passed v08. 808/808 Stillfall and records tests, plus 21/21 after removing the variadic spread for very large legacy lists. 33,869 tests passed, three existing skips, 984 s, build 62 s. Pending retry listeners removed on successful recovery. The in-memory fallback cannot survive closing with storage still denied.

### 2026-12-30T03:23:31+01:00 · N09

Six red cases. The Hub filtered bookmarks through the current catalog and then rewrote the whole visible set. A stale panel could resurrect another tab's removal, drop a hidden world or overwrite an unreadable document. Keep the existing visit-only warning and let unsaved edits follow only their own panel.

- 2026-12-30T03:42:40+01:00 · 3c5d27ba passed v09. 32 focused tests, no scoped lint findings. 33,876 passed, three existing skips, 960 s. Build 58 s. Main 1,414.91 kB. Stale panel merges are read-modify-write, without atomicity between simultaneous tabs.

#### Checkpoint 3

All nine Tier A fixes checked. No bypasses, reverts or new production dependencies. Next focus on synchronous menu initialization, native cleanup, inaccessible controls and device error recovery. Include theme manager and scene ownership stress before the final pass.

### 2026-12-30T03:48:20+01:00 · N10

Profiled a production Vite build with a local read-only generateBundle hook on 3b2fd4e4. The filtered main module list includes data/levels.js at 124,768 rendered characters before minification, LevelRegistry at 21,961, OdysseyStateManager at 30,539 and level-design-2026-11 at 37,285. The static boot regression failed with three paths through the collection adapter. Every chapter already enumerates the exact primary themes and level range in final campaign order, and orb-copy supplies names. Preserve the existing migration API, protect catalog parity with a direct comparison, keep idle stage art and Records on these same fields. No generated table, new fetch API, rendering, theme or chapter edits. The Stillfall bank also measured 92,300 characters but supplies synchronous tier access and HUD state. Defer that split.

Classify the change conservatively as Tier B for the first Odyssey launch, though all content and the import graph can be checked offline. No subsequent change may depend on the catalog split.

- 2026-12-30T04:10:56+01:00 · 787d118d passed v10 and v10a. The environment interrupted the driver after build and source checks, so boundaries, full suite and the remaining gates ran again on the same diff. 206 targeted, 33,881 full passed and three existing skips in 1,034 s. Build 63 s. Main 1,414.91 → 1,305.96 kB (−108.95 kB), gzip 407.29 → 388.20 kB. Static main 1,404 → 1,298 KB. 12 → 11 dynamic/static warnings. No claim about boot time. Migration function diff identical. Menu, Records and collection fields match all 60 registry orbs including levels and order, eight chapters, mastery stars and stale exclusions. On a PC cold start with Forest, hover Odyssey, open Records and a locked world, then enter Odyssey twice. Verify chapter, level, stars, reward and no visible stall on first launch. Revert with git revert 787d118d if these regress.

### 2026-12-30T04:11:48+01:00 · N11

Injected four red cases in breathwork-audio-lifecycle.test.js. A play fulfillment after playing then waiting erased the new four-second deadline, leaving a chain pending. A captured waiting handler from before pause could stop the resumed line. Synchronous play exceptions on a cue or resumed voice escaped the normal failure path. This is a fault-injection result, with no claims about frequency on actual devices.

- 2026-12-30T04:31:29+01:00 · 42e5e96b passed v11. 105 targeted, 33,885 full passed with 3 existing skips in 974 s. 62 s build and post-build passed, CI ratchet unchanged. Direct ESLint on the pre-existing lifecycle test has the same 21 errors and 3 warnings as before this change. Stubbed four-second stall completes once, stale handler cannot pause a new line or install a timer after destroy.

### 2026-12-30T04:33:17+01:00 · N12

Six failure cases reproduced by running the actual window listeners in a VM with fake Electron windows. Aborted dialogs can still deliver a response. Pending reload, crash and flush decisions use the mutable global window, allowing late responses to kill healthy work. The ten-second reload exception can mask a real failure after a successful load. Keep the intentional renderer-kill grace period, prompt escalation, crash logging, bounded quit and sender validation.

- 2026-12-30T04:52:30+01:00 · a7f47e7b passed v12 and node --check electron/main.js. 73 targeted checks with 9 new VM tests. 33,894 passed, 3 skipped in 926 s. Build 58 s. Direct lint on electron/main.js unchanged at 27 pre-existing errors and 4 warnings outside the CI ratchet. No packaged runtime or native prompt timing verified.

### 2026-12-30T04:54:11+01:00 · N13

Synthetic burst of 32 combo explosions before advancing the scene clock. Each schedules the current 900 ms particle release and 150 ms follow-up wave. Phaser TimerEvent confirmed 14 of 64 pending timers survived cleanup. Three completed timers still occupied the normal single-burst list before periodic sweep. The size cap forgot active owners rather than canceling events. Preserve the full running effect, retire each event on dispatch and guard late calls after cleanup. No change to render output, budgets, frame settings, or shader paths.

- 2026-12-30T05:14:28+01:00 · c09bc9a3 passed v13. 201 targeted, 33,896 full passed, three existing skips in 985 s. Build 58 s. Direct ESLint on the pre-existing radial-wave test unchanged at eight errors outside the ratchet. Real Phaser TimerEvent instances with stub emitters, 2,000 rounds × 32 combo-8 calls. Alternate 0 and 150 ms before cleanup and invoke still-live callbacks. Pending timers 28,000 → 0, duplicate destroys 21,000 → 0, post-cleanup waves 7,000 → 0. Final 96,000 legitimate emitters created and released. Live emission config/count SHA-256 280f6c5e1d70029d1b9157beb4b64c268c57614bccb84dc15375610b10824499 both versions. Synthetic overload, no GPU measurements.

#### Checkpoint 4

Twelve Tier A improvements and one Tier B. Latest build main 1,305.01 kB. No required check failures, no reverts. Remaining focus in order of impact is offline input, local and solo frame work, resource lifetimes and keyboard navigation. Reserve at least the last 45 minutes for verification. Hardware and packaging gaps persist.

### 2026-12-30T05:15:50+01:00 · N14

The existing board probe returned the untouched accumulator 2166136261 for all 12 offline samples on two source trees at 60/144/240 Hz with 1 or 4 boards. Do not claim parity from these results. The trace only read canvas method calls. Phaser retains commands and appends cached runs directly to layer buffers. The CLI control failed at the empty initial value, including different seat phasing. Limit instrumentation to solo and local trace requests.

- 2026-12-30T05:35:22+01:00 · 9a075803 passed v14. 43 targeted, 33,898 full passed, three existing skips in 954 s. Build 58 s. Run node --single-threaded scripts/bench-board-frames.mjs --digest --cases solo1,local4 --hz 60,144,240 --repeats 2 --warm 5 --seconds 12. On the N05 scratch control and current tree each 21,312 measured frames with 81,971,280 command words yielded six distinct, repeatable digests. A --sync negative control changed four-seat traces with no solo difference. Timing mode skips serialization. This verifies the fixture, with no claims about the screen.

### 2026-12-30T05:37:32+01:00 · N15

Two-seat high refresh test saw 240 distinct option objects in one simulated second. In a separate four-seat fixed harness (0x10ca1ca1 + seat, 180 s, gravity only, 240 Hz updates), 43,200 updates created 43,200 options and 259,201 distinct option functions. Instrumented Array.every call sites recorded 248,449 round and 496,850 runtime visits. No timings taken from this instrument. The move, pause, top-out and stale-round predicates must remain live. First scratch driver was missing the frame controller's isRunning flag, corrected before measurements.

- 2026-12-30T05:56:48+01:00 · 6dc0e1b1 passed v15. 304 targeted checks, 33,899 full passed with 3 skips in 925 s. 55 s build. Four-seat harness SHA-256 3b71505987a54d513373da947fd461217879176eefba6af83ca58799919f553c for all 10,800 ticks at 60/144/240 Hz before and after. 43,200 options → 1 at 240 Hz and option callbacks 259,201 → 7. Seven alternating pairs (taskset CPU 2, --single-threaded --expose-gc, 20 s 240 Hz warm-up, no trace instrumentation). Observed median GC events 20 → 16, 23 → 19, 29 → 23 respectively. At 240 Hz median update 0.180 → 0.160 µs, p99 8.413 → 8.272 µs. At 60 Hz p99 42.443 → 51.176 µs with overlapping 34.091–56.854 and 39.048–77.666 ranges. No overall speed claim. Retained for repeatable reduction in allocations and GC. Long replay sets matched original reference, including legacy cadence differences.

### 2026-12-30T05:58:11+01:00 · N16

Four red cases in keyboard and pad fixed adapters. A cleared key never sends a release to its old state, yet its latch retains the board until the physical up event. Denials and down-only keys also pin it. A disposable node --expose-gc control created 128 independent keyboard controllers with one accepted hold and one 1,000-row Infinity grid each, then detached their adapters. Three forced collections on separate turns retained all 128 weak grid references. This amplifies one retained board per controller without claiming unbounded growth during normal play.

- 2026-12-30T06:17:50+01:00 · 6080728b passed v16. 217 targeted and 33,903 full passed with 3 skips in 951 s. Build 66 s. Seven matched keyboard probes kept 128 physical latches while retained grid references dropped from 128 to zero in every run. Median extra Node heap fell from 17,972,024 to 203,968 bytes in this amplified case. Use node --expose-gc with 30 warm-up controllers, 128 fresh controllers and states, seed 17 + index, three turns of forced GC and WeakRef checks. Gamepad covered by direct reference and input routing tests.

### 2026-12-30T06:19:22+01:00 · N17

Four controller-level red tests. Records tabs in index.html 2286–2316 are buttons. syncRecordsTabs sets all but one to tabIndex −1 yet they still match the native button selector. On a populated page with no replay links, Tab from the selected tab could leave the dialog and Shift+Tab on Close selected another mode's tab. Disabled and inert controls could also win following a Settings return. Keep native navigation in the middle and all valid directional targets.

- 2026-12-30T06:39:16+01:00 · f1a17dd8 passed v17. Corrected the hidden Settings stub to keep the dialog mounted, then rechecked all four failures against the original listener. 83 targeted and 33,907 full passed with 3 existing skips, 986 s. Build 56 s. Keyboard and pad simulations passed. Real browser focus still needs a smoke check.

#### Checkpoint 5

Sixteen Tier A improvements and one Tier B. Headless checks green at baseline. Current main 1,305.15 kB. Ranked remaining investigations are theme and scene lifetime under failure, audio interruption, saved settings and high-DPI resizing. No low-confidence visual edits. Final verification starts by 08:15.

### 2026-12-30T06:40:50+01:00 · N18

Actual Phaser EventEmitter with a stub renderer. After 200 init/create/shutdown cycles 200 scene destroy listeners survived alongside one unrelated listener. All referenced the scene's mutable renderer, so invoking the retired callback stopped its replacement. A failing start left update calling the failed renderer. No change to a running scene's frequency, rendering or quality. The renderer remains owned by the application.

- 2026-12-30T07:19:53+01:00 · c4fa978d passed v18 source and build (55 s). First full suite lost one High Coast worker with 33,909 passed and 3 skips. The missing test passed alone with one worker in 45.41 s. Full v18b passed all 33,910 with 3 existing skips in 982 s. No assertion failures. 133 targeted passed. 200 shutdown cycles left zero owned listeners or late draws.

### 2026-12-30T07:20:40+01:00 · N19

Three failing injected media cases in breathwork-audio-lifecycle.test.js. A thrown media constructor left one unresolved entry in preloadLoads even after preloadSession returned. A thrown load() in a queued job propagated through the preceding clip's success handler. A failed reset aborted cancelPreloads and destroy before releasing the other elements. The session manager starts preloading without waiting. Preserve the existing four element cap and music, cue and phase timing.

- 2026-12-30T07:41:05+01:00 · 56a39136 passed v19. 120 targeted passed. Five queued start and reset failures no longer block a healthy sixth clip. Eight cancelled requests settle with zero timers or occupied slots. Retries work. 33,913 full passed with 3 existing skips in 982 s. Build 65 s. Scoped test lint unchanged at 21 existing errors and 3 warnings outside the CI scope.

### 2026-12-30T07:42:53+01:00 · N20

Four abnormal lifecycle transitions reproduced with the real FrameRateController and captured timers. Pausing and resuming inside one logic callback leaves two timers. Stopping and restarting inside timer or draw leaves two timers or two frame requests. Restarting inside a display-synced update calls the new game's renderer with an old timestamp. A fifth regression records per-frame closure churn. The controller schedules the tail of the old callback after a replacement already scheduled its own work. The trigger is injected synchronously at the public loop boundary. Its frequency in normal play is unknown.

Baseline traces cover both timer and display sync with 12,000 frames per case at 60, 144, 240 and irregular intervals, four pause/resume pairs each. Compare ordered timestamps, deltas, requested delays, interpolation and stats before changing anything else. Independent Tier B rollback. No adjustments to FPS settings, time sources, logic steps or render order.

- 2026-12-30T08:04:03+01:00 · cf5142c3 passed v20. 184 targeted, 33,918 full, 3 original skips in 1,030 s. Build 67 s. 96,000 normal draws across eight combinations matched every timing trace including delays and stats. At 240 Hz distinct frame callbacks dropped from 12,001 to 1 and timer callbacks from 11,949 to 5 across four pauses. One timer and one frame left live during 201 reentrant updates, zero after stop. Canonical and async replay results matched their own controls. On a PC enter Standard with Forest, pause/resume and restart repeatedly, then play an Odyssey duel at native refresh and with the cap above refresh. Check for double updates or first-frame jumps. Independent rollback with git revert cf5142c3.

#### Checkpoint 6

All twenty improvements are committed. N10 and N20 are independent Tier B changes. Priorities shift to full diff review, resource ownership checks, a matched run against the original simulation and final production checks. No remaining gate failures. Hardware and native packaging remain outstanding.

### 2026-12-30T08:07:31+01:00 · N21

Checkpoint a2ae7f6e verified. Shared renderer control with two layers, followed by external ownership and cleanup, produced pending callback counts of 1/0/0 for handle 1 but 2/1/1 for handle 0 on both 5f7c1100 and cf5142c3. Two Vitest checks failed including explicit restart. This is a handle bookkeeping issue. Tier A because the invariant is exactly one outstanding request or none and no render or update path is modified. Browser frequency of a zero request ID is unknown. Use null as the only absent value.

#### Additional lifecycle coverage

- Disposable Three r187 objects with stubbed rendering in BaseTheme. 512 heavy owners with three starts each and 128 additional failed starts. 1,664 each of geometries, textures, targets, composers, passes, renderer stubs, subscriptions, timers of each type, frames and resize handlers. 3,328 materials and 1,536 settings handlers. All released once. No shared renderer disposal.
- A synthetic light subclass that relies on BaseTheme alone left one renderer, composer, target and subscription per owner at terminal cleanup. The two actual light classes in the 63-entry registry override that path. Tested Tornado and Voltage Storm cleanup 512 times each with injected world, renderer, canvas, scene, subscription and surface stubs. Each retired once including 256 primary and 256 fallback post paths per class. No leak demonstrated in shipped light themes. Check ownership before adding a light subclass with custom resources.
- Real Phaser TweenManager and SharedEffects in 2,000 start/shutdown cycles with alternating effect-first and scene-first cleanup. 1,000 zoom tweens removed, 1,000 destroyed, 10,000 sibling tweens destroyed, correct resting zoom and no remaining manager entries or listeners.
- A stub WebGL context with real shared renderer cycled Wolfhour resource setup, a canvas quad and surface clearing 500 times with 125 loss/restoration events and 720p/1080p resizes. Seven draw calls recovered each time. Programs 252 created, 2 deleted and 250 invalidated on loss. Shaders 504/504/0, buffers 11,502/9,002/2,500 and textures 625/500/125. No live handles. These CPU counters say nothing about driver memory, shaders or pixels.

- 2026-12-30T08:08:04+01:00 · Phase 4 begins. No further implementation planned. At the current 19–21 minute duration for a full gate set, this leaves time for another full test run if needed. The 153 focused renderer, lifecycle and transition checks passed. Both handle cases now give 1/0/0. Stub context budgets, draw counts, deterministic hashes and direct ESLint checks matched their controls.

- 2026-12-30T08:28:18+01:00 · 865e9ae8 passed v21, the final gate run. 33,920 passed across 1,759 files with no failures and 3 original skips. Build and post-build passed. No new lint issues. The independent WebGL owner now retires handle zero and never schedules a second request when another layer is added.

### 2026-12-30T08:40:53+01:00 · Original versus final

The fresh source control is the same working source snapshot with every changed runtime module replaced by its exact 5f7c1100 blob. The new odyssey-catalog.js is absent there. Diff paths checked. The comparison uses the same Node installation and benchmark drivers on both sides. No device clocks or test profiles reused.

Eleven interleaved pairs on CPU 1 with scripts/bench-offline-simulation.mjs. Median of run medians and p99 in microseconds, ranges in parentheses. GC counts per measured window, heap delta in bytes after forced collections. All 22 runs reproduced the three original state digests.

Workload | Median before → after | p99 before → after | GC | Retained bytes
---|---|---|---|---
Standard | 1.041 (1.011–1.543) → 1.042 (1.001–1.152) | 4.096 (3.375–52.468) → 4.417 (3.304–32.779) | 4 → 4 | −115,456 → −109,112
1,000-row Infinity | 14.562 (14.292–15.082) → 6.470 (6.279–6.610) | 83.394 (80.149–111.295) → 69.734 (64.346–75.372) | 5 → 5 | 264,264 → 258,856
995-step cascade | 666.561 (624.288–715.093) → 530.218 (511.470–732.309) | 1,810.891 (1,401.042–2,333.778) → 1,389.355 (1,138.362–1,882.288) | 53 → 4 | −99,856 → −91,888

Infinity median −55.6%, p99 −16.4%. Standard timing is noise. Cascade median and p99 ranges overlap in the final series so rely on the cell and GC counts. Retained deltas include the timing instrument and GC variance. No memory or FPS claim from these.
Nine alternating camera pairs. Four 1,000-row cameras fell from 11.677 to 0.561 µs median. At 100 rows 1.523 to 0.561 µs. Binary traces matched. Seven uninstrumented four-player local pairs repeated the GC reductions at all three cadences. At 240 Hz median 0.181 to 0.170 and p99 8.813 to 8.432 µs are noise. Separate instrumentation again found 43,200 options to 1 and 259,201 callbacks to 7, identical 10,800-tick traces. Board and command digests from N14 matched original and final at all six configurations.

Long replays and deep states matched both the pre-optimization control and the original source. An extra raw log comparison initially included host execution times in the deep replay. Only three timing summaries differed. Verified every state field separately and retained the original assertions. A supplemental serial run of 515 offline files shuffled with seed 8088 reported 7,638 passed, 0 failed. The outer login shell returned 1 on explicit exit. Reproduced that wrapper issue with just set -e and exit 0. All 22 changed test files returned runner status 0 with 339 passes. Repeat the wider selection with explicit status logging.

### 2026-12-30T08:55:30+01:00 · Final verification at 865e9ae8

- Started phase 4 at 08:08:04. Source and build gates ran from 08:08:06 through 08:28:05. No changes to the verified code since. AMD EPYC 9V45 cloud CPU with four CPU quota, Linux x64 and Node v24.22.3. Identical offline command list to the baseline above. Total gate elapsed 1,199 s. Time observations serve scheduling only.
- Typecheck 12 s. TS ratchet below one second, 255 pragmas at baseline. Lint 81 s at 56 existing errors and 2,773 warnings, 0 fatal. Architecture 1 s, lifecycle 4 s without obvious static issues. Boundary checks 6 s, no violations, 2,685 modules and 10,201 dependencies compared with 2,684 and 10,199. No baseline changes.
- Full suite 1,023 s, 33,920 passed in 1,759 files. 88 additional passing tests and zero failures. Sorted skipped test names identical to the original three. Supplemental offline 515-file run shuffled with seed 2135 and two workers passed 7,638 tests, 299.43 s and explicit runner status 0. No suppression, removed assertions, new skip or regenerated goldens.
- Budget harness checks passed in under one second. Its intentional failing examples correctly exercise rejection. No committed steady-state baseline. Release gate 1 s, 64 palettes, 11 passing tests. Warnings for missing release AppID and privacy contact remain.
- Build 62 s. Boot and Pages each under a second, IP scan 6 s. Main 1,305.85 kB and 388.30 kB gzip. Static entry 3 chunks 12 KB. Static main 4 chunks 1,297 KB. JS boot code shrank 107.55 kB and gzip 18.34 kB. Eleven mixed-import warnings. Odyssey gameplay reveal 2,295.31 kB, up 21.22 kB. Shifting Sands 1,971.19 kB unchanged. These remain above the warning limit. Artifact 614,891,982 bytes. No startup latency inferred. Root dist untouched. No deployment.
- Node syntax check on electron/main.js passed. Offline electron/dist, Electron cache and electron-builder cache absent. No downloads or packaging. Browser images, WebGPU device behavior, real audio and controller tests remain unverified. Local test plan in [morning handoff](OVERNIGHT_HANDOFF_REPORT.md).
- 08:50–08:53. Independently verified both Tier B rollback paths. Checked each reverse patch with git apply --reverse --check. No later changes to either commit's file set. Created two isolated copies of the final source, each with only that candidate's files at its parent versions. Both passed typecheck, 385 applicable focused tests, the three simulation digests and a production build including boot closure. Without N10 main was 1,414.81 kB. Without N20 main was 1,305.45 kB. Removed both copies. No history changes. No subsequent code depends on either commit.
- Reviewed the cumulative diff from 5f7c1100. 32 runtime and tooling files plus 22 test files, with 2,240 insertions and 460 deletions excluding docs. Test deletions were two replaced import lines. No lockfile or manifest changes. No individual theme or chapter modifications, GPU flags, online code changes, new runtime requests or Electron permission changes. The two docs did not exist in the starting tree. Seven previous documentation checkpoints are in this branch's history.

#### Extended stress

The seven additional seed, maximum simulated seconds and level triples were (20261230, 3600, 1), (99991, 600, 5), (84123, 420, 10), (1, 180, 13), (4294967295, 60, 40), (18482, 60, 65), (7, 120, 18). Solo, Infinity and four human seats, stopping at game over or the duration limit. Each 60 Hz recorded tape replayed at 30, 60, 144, 240 and 400 Hz. Raw outcome logs matched the original source byte for byte. 300,300 more canonical locks and 297,090 in the diagnostic set per version. Combined with N04, 363,775 and 360,565 respectively. Seed 20261230 Infinity reached 216,000 ticks with 6,842 lines cleared and 220 secondary waves in the reference run. No claim of an hour of real-time rendering.

Six seed differential gravity checks across 9,000 randomized boards and 18,000 direct moves matched all projected states. Seed, snapshots and SHA-256 prefix follow.

| Seed | Snapshots | Prefix |
| --- | ---: | --- |
| 2135 | 56,762 | 0ec66dbb153b |
| 3735928559 | 56,452 | c627ef73350a |
| 8088 | 55,899 | 760166879ece |
| 0 | 55,574 | d42b4593e003 |
| 20261230 | 56,595 | ceec4a0b1ed1 |
| 4294967295 | 56,370 | 020cfb0a3358 |

#### Reproduction

The core commands are portable within a materialized checkout with the same dependencies. Use the same candidate script by absolute path in both checkouts. In a separate build directory after npm run build, follow the Pages workflow and copy reports/gravity-bot-rebuild/blind-review.html to dist/playtests/opponent-movement.html before the artifact checks. The checkout here used the identical verified blob from local storage.

```sh
npm test -- --maxWorkers=2 --no-cache --reporter=verbose
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
taskset -c 1 node --single-threaded --expose-gc scripts/bench-offline-simulation.mjs
node --single-threaded scripts/bench-board-frames.mjs --digest --cases solo1,local4 --hz 60,144,240 --repeats 2 --warm 5 --seconds 12
node --check electron/main.js
```

Additional probes are temporary session fixtures outside Git. Their cloud path may disappear when this environment expires. They depend on the precise checkout as the working directory. The core replay, Phaser digest and regression tests above remain in Git. From this workspace, run the following individual commands to inspect the probe results again.

```sh
D=/workspace/scratch/offline-20261230
node "$D/replay/longplay.mjs" 17 300 1
node "$D/replay/longplay.mjs" 20261230 3600 1
node "$D/replay/deep.mjs" 3 legacy,fixed,canonical
node "$D/replay/variable.mjs" 600
node "$D/bench/gravity.mjs"
node --expose-gc "$D/bench/holds.mjs"
node "$D/bench/loop.mjs"
node "$D/bench/camera.mjs"
node "$D/bench/camera-solo.mjs"
node --single-threaded --expose-gc "$D/bench/local.mjs" --trace
node "$D/bench/chimes.mjs" src/ui/effects/breathwork-chimes.js
node "$D/bench/fx.mjs"
node "$D/bench/tween-owners.mjs"
node "$D/bench/three-owners.mjs"
node "$D/bench/active-light.mjs"
node "$D/bench/shared-stress.mjs"
node_modules/.bin/vitest run --maxWorkers=2 --sequence.shuffle.files --sequence.seed=2135 --no-cache $(cat "$D/tests/qual-offline.paths")
```

#### Diagnostic only · two clock sources

The earlier “asynchronous clear” label describes the requested diagnostic flag. SinglePlayer fixed runtime sets useFixedCascade to true on start for both solo paths. Local fixed ticks in this diagnostic can deliberately leave it false. All 32 of 52 earlier differences and 112 of 168 additional differences were local seat comparisons in this unsupported combination. The normal canonical path had zero differences across all 220 comparisons. Both versions matched for each individual input tape and frame schedule.

In src/core/physics.js waitUntil completes on a display callback, so the tick when a new piece appears depends on which display update crosses that deadline. In src/core/game-modes/local-multiplayer-loop.js configureLocalMultiplayerSimulationClock already pairs fixed ticks with fixed cascades. Keep that pairing. If alternate clocks are proposed, compare lock, hold, clear, spawn and input disposition traces against the fixed control first. Changing visible delays or the first legal input frame would require an explicit gameplay decision. No gameplay fix made.

Runnable negative control from the repository root on Node 24, derived from tests/unit/fixed-tick-no-clear-spawn.test.js. Dropping on tick 1 gave a constant result in each configuration and did not reveal the difference. Dropping on tick 2 crossed the 30 Hz grouping boundary. On both revisions, the canonical spawn ticks were [14,14,14,14] and the intentionally mixed ticks were [12,13,13,13].

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { GameState, hardDrop, spawnPiece } from './src/core/game.js';
import { rebuildBoardGridFromPieces } from './src/core/board.js';
import * as loop from './src/core/game-modes/local-multiplayer-fixed-tick.js';

async function measure(hz, fixed) {
    let ms = 0;
    const queue = [];
    globalThis.performance = { now: () => ms };
    globalThis.window = { requestAnimationFrame: fn => queue.push(fn) };
    const state = new GameState();
    state.useFixedCascade = fixed;
    state.randomGenerator = () => 0.5;
    state.nextPieces = [...'OTISZJLOTI'];
    spawnPiece(state);
    state.lockedPieces = [{
        type: 'I', shapeKey: 'I', shape: [Array(9).fill(1)], color: '#fff',
        x: 0, y: state.boardGrid.length - 1, rotation: 0, pieceId: 100,
    }];
    Object.assign(state.currentPiece, { shape: [[1]], x: 9, y: 0 });
    rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
    const rt = loop.createLocalMultiplayerFixedTickRuntime();
    const ownership = loop.startLocalMultiplayerFixedTickRuntime(rt, { players: [state, new GameState()] });
    const spawns = [];
    const callbacks = { spawnPiece() { spawns.push(state.simFrame); return spawnPiece(state); } };
    const options = {
        ownership,
        shouldAdvancePlayer: i => i === 0,
        getPhysicsCallbacks: () => callbacks,
        advanceInput(i, { tick, emit }) { if (tick === 2) emit({ action: 'hardDrop' }); },
        applyInput: () => hardDrop(state, null, callbacks, { fixedTick: true, inputPhase: true }),
    };
    for (let frame = 1; frame <= hz; frame++) {
        ms = 1000 * frame / hz;
        for (const fn of queue.splice(0)) fn(ms);
        await new Promise(setImmediate);
        loop.runLocalMultiplayerFixedTicks(rt, 1000 / hz, options);
    }
    assert.equal(state.lines, 1);
    assert.equal(spawns.length, 1);
    return spawns[0];
}
for (const fixed of [true, false]) {
    const ticks = [];
    for (const hz of [30, 60, 144, 240]) ticks.push(await measure(hz, fixed));
    console.log({ fixed, ticks });
    if (fixed) assert.equal(new Set(ticks).size, 1);
    else assert.ok(new Set(ticks).size > 1);
}
JS
```

### 2026-12-30T08:58:11+01:00 · Closeout

A further production build with the reports included took 81 s. Boot, IP and Pages checks passed again. The sorted Vite asset listings were identical to the full gate run (SHA-256 db41e0e0406e588b5179b9b933258d21973d8ef87a4141333f45cef5e5be9460). Distribution byte counts matched. The test in the diagnostic section ran directly from this document and returned the recorded ticks. All 21 verified commit references and both Tier B tags agree with Git. There were 16 fix and 5 performance commits. No WIP, failed Git checkpoints or reversions. Only these two documents changed after 865e9ae8.

Removed isolated builds, control sources, generated logs and temporary profiles. Kept only the documented session probes and input manifest in cloud scratch space outside the checkout. No deployment, publication or remote updates. The final docs commit is identified by git log -1 --oneline. Next priorities are the two Tier B checks, hardware baselines, input and audio device recovery, packaged desktop verification, and guarding the cascade clock pairing. See the morning report for the precise steps.
