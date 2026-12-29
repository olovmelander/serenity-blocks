# Multiplayer recovery during unrelated cascades

Started 2026-12-29 18:46:32 +01:00 Europe/Stockholm on
codex/serenity-performance-2026-12-29 at
b8ee10c75f2db593a8f5c7a2e842dce8d589d041. Index, tracked and
untracked files clean. The overnight deadlines remain unchanged.
This is a new local follow-up to MULTIPLAYER_TRANSFER.md.

- Reproduce the 1,808 ms pause on 2 Mbps link 840341 and 1,680 ms
  on link 437. Compare the host, client and input fence at each step.
- Find a safe way for one player to recover while others cascade.
  Keep exact global transfers idle, preserve gameplay and visuals.
- Verify authority, garbage, input sequence, disconnects, migration,
  mixed versions, rematches, repeated links, build and test suite.
  Live Steam and gaming GPU testing remain unavailable here.

Next trace the two unmodified replays and review the recovery contract.

## 19:00 CET | P1 live recovery, d7d1c0f5

Started at d7701734 (log only). Replayed both hangs on b8ee10c7.
Node 24.22.3, Linux, simulated independent clients, seed 517564,
level 1, three two-minute games per link. Wi-Fi model uses 80–240 ms,
8% loss with bursts, 2% duplication and 15% reordering. Link 840341
adds a serialized 2 Mbps uplink per sender. Held time excludes the
player's own unavailable gameplay. No rendering, quality or rules changed.

A complete input prefix still waited behind unrelated physics in
join-syncpoint.js. A regression test on unchanged code still had P1
frozen after 128 ms with P2 clearing. The negotiated one-board repair
uses the existing reliable transfer and an exact isolated capture.
See ADR 0014 for scope and exclusions. Old clients still get the full
idle window, including the original adjacent-lock regression.

| P1, simulated ms | Held before / after | Host wait | Delivery |
| --- | ---: | ---: | ---: |
| 840341 at 347384 | 1808 / 304 | 1188 / 64 | 524 / 144 |
| 437 at 204112 | 1680 / 560 | 1044 / 212 | 492 / 204 |

These paired runs delayed the capability offer in a disposable copy
until just before the incident. Dispatch and READY times were identical.
Changing earlier recoveries changes later traffic. Compare unrestricted
runs separately. No Steam or GPU measurements.

- 683/683 targeted checks across 28 files passed, including 17 new
  board cases, full and scoped placement, transfers, rematches and
  migration. Run `npx vitest run tests/unit/online-session-board-recovery.test.js tests/unit/online-session-placement.test.js`.
- `npm run typecheck`, TS ratchet and architecture fitness passed.
  Scoped ESLint has zero errors and 12 existing line-length warnings.
  Earlier test iterations caught an extra argument passed on the full
  path and the need for distinct old/new capability cases. Both resolved.
- Next compare 40 original links and 8 capped links against b8ee10c7,
  inspect delayed packets and run compatibility, stress, full suite and build.

## 19:09 CET | P1 placement recovery and failure handling

Verified log 422743f1, fix 03bd336d and tests 5a93b4ab. The latter
only adds test coverage. No pending source edits.

The host can reject expired or excessively advanced placement batches
before the usual same-piece comparison. Both cases left controls frozen
after three rejected inputs in the new production-loop tests. They now
use the same isolated repair once the contiguous prefix is complete.
Link 831284 at 234832 ms showed 1008 → 864 ms of held time. Only one
such fully playable case occurred in the first 120-game pass. Later
traffic changed and the three games on that link had 1904 ms more
total held time than d7d1c0f5. No claim of an aggregate placement win.

- The two new tests failed before the change and passed afterwards,
  including the next move at sequence four. The related run passed
  685/685. A further 58/58 checks include three new tests for a changed
  life followed by full retry, receiver physics, and capture interrupted
  by owner physics. The expected failed apply is asserted.
- A separate trial also scoped eligible repairs when all boards were
  idle. In 24 capped four-player games that reduced recovery traffic but
  increased aggregate held time from 160976 to 171456 ms relative to
  d7d1c0f5. Discarded that trial. Normal idle transfers stay unchanged.
- Replayed both original incidents from the portable scripts on the final
  source. Every recorded pre-incident comparison frame, recovery packet,
  impairment decision for those packets, event and freeze span matched
  the controls. Both paired timing results were identical to the first run.

Next validate unrestricted replays on 03bd336d, final boards, mixed
versions, partitions, long sessions, source gates, production and suite.

## 19:17 CET | Unrestricted comparison and build

Verified 924af37d. Production source 03bd336d and tests 5a93b4ab.
Reused the previous session's b8ee10c7 link traces. Fresh control
runs on 437 and 840341 matched the two incident measurements.
The same scripted players use the same seeds and link model on each
build. Traffic, subsequent decisions and input counts can diverge
after a timing change. These are aggregate simulated results.

| Scenario | Active ms, total | p50 / p95 / p99 before | After | Worst | Over 1 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| 120 four-player Wi-Fi games | 864528 → 785552 | 432 / 960 / 1264 | 384 / 848 / 1088 | 1680 → 1440 | 67 → 32 |
| 24 four-player 2 Mbps games | 175680 → 162656 | 464 / 1008 / 1280 | 416 / 848 / 1184 | 1808 → 1424 | 17 → 7 |
| 24 level-nine duels at 2 Mbps | 67440 → 69328 | 400 / 816 / 992 | 400 / 784 / 1056 | 1264 → 1072 | 1 → 3 |

- Four-player holds dropped 78976 ms (9.1%) and 13024 ms (7.4%).
  Total host wait fell 57.4% and 49.4%. JSON recovery traffic fell
  14.8% and 17.4%. At 2 Mbps the framed recovery chunks went from
  3492933 to 2860488 bytes. Total traffic fell 1.7%. Aggregate hold
  time improved on 27/40 and 6/8 links respectively.
- **Duels were mixed.** Total holds rose 1888 ms (2.8%) across
  eight links, four better and four worse. There were 161 active
  interruptions versus 153. Host wait fell 49.7%, but handshakes
  and delivery took longer. Extend the duel sample before tuning.
- All 624 final player views agreed. Of 2296 recovery starts, all
  655 scoped client completions acknowledged the exact input fence.
  The host received 649 final ACKs and stopped six transfers at the
  match boundary. Three of the six clients applied before the host
  stopped and three afterwards. No leftover frozen clients or timers.
- For active holds without a top-out, 16 ms samples with contiguous
  inputs waiting solely on other boards fell from 6553, 1143 and 124
  respectively to zero. Spans including a local top-out still showed
  some waits. Keep life and round fences in place.
- Largest remaining capped hold was a different incident on 840341
  at 220528 ms. Ordered delivery held the initial chunk for 1180 ms
  and a resend 600 ms later for 580 ms. Both reached the same frame.
  Link 810's 1440 ms hold included waiting on the player's own input
  and physics plus delivery. Further work should target transport delay.

The production build passed (2485 modules), as did the Pages artifact,
boot closure, third-party notice check for fflate and IP checks in a
disposable build directory. Main JS stayed 1413.40 kB, 406.64 kB gzip.
Vite still reports mixed dynamic/static imports and large chunks.
Typecheck, boundaries, architecture, theme lifecycle, TS and release
gates passed. Lint CI reports the existing 56 errors and 2773 warnings.

The isolated multiplayer checks passed 20/20 partitions, 84/84
elections and both 17-case groups. Both host combinations with the
prior version agreed on 192/192 views over 48 matches and 32 rematches.
Next finish the regression suite, endurance run and broad matrix.

## 19:26 CET | P0 regression found by extending duel coverage

Verified 1267a380 and f4ac5cfa. The initial matrix passed 410/410
result views across 86 matches, including 28 spectator views, 50
rematches and 996/996 deciding-frame presentations. The eight-seat
hour passed, including 311/311 input barriers. Then the additional
duel sample caught a case those gates missed.

- Link 843360, level 9, seed 7938, capped Wi-Fi. On 1267a380 a
  knockout at snapshot 478 overtook live repair 476 for input 74.
  Rejecting that repair left the old input fence active. The host,
  now seeing a dead seat, sent two full retries without a new input
  barrier. Both failed. The host dropped the peer, the first game
  ended at 17536 ms, and one frozen client missed the rematch.
  The external summary also failed on the resulting missing seat.
  The original control finished all three games. This was introduced
  during this session.
- The production session test failed before the fix with controls
  still frozen. The peer now consumes the validated input acknowledgement
  without restoring the older piece when this same host has already
  confirmed a KO in a newer frame of this life. Equal or unconfirmed
  frames fail closed. An old duplicate after rematch cannot affect play.
- The isolated reproduction then finished all three games with 6/6
  results in agreement. All 691 related checks passed on the working
  code, as did typecheck, scoped lint and architecture fitness. Use
  `npx vitest run tests/unit/online-session-board-recovery.test.js`
  or the kit's `bash duels.sh` for serialized links.
- The first full suite crossed this fix. Treat it as diagnostic only.
  Next rerun duel comparison, compatibility, targeted replays, release
  checks, build and the complete suite at the new code revision.

## 19:42 CET | Verification after the knockout fix

The last code commit is f4ac5cfa. Verified 2ccf201b (journal) and
checked the worktree. No open code edits. No failed Git checkpoints.

- Rebuilt 2ccf201b in a disposable directory. Build, Pages artifact,
  boot closure, IP and source checks passed again. Same bundle sizes,
  existing warnings and lint baseline. No push or deployment.
- 23/23 recovery tests passed in each of three fresh processes.
  Partitions, elections, lifecycle and the 48 mixed-version matches
  passed again. The two incident replays produced identical records.
  The second simulated eight-player hour matched the first apart from
  match record IDs. 39559 drop commands, 250 respawns, 311/311
  recoveries, 24 agreed results, zero residual timers and no transport
  failures. Stale placements still caused 2018 rejected commands.
- The additional 32 capped links passed all 96 duels with 192 agreed
  results. The 62 scoped completions include the superseded repair at
  843360. One host stopped on the final tick of a different match,
  link 888645. Its abort and cancellation had the same timestamp,
  13 ms before the harness observed the end in its next 16 ms sample.
  The verifier checks the exact transfer ID, reason, timestamp and
  round boundary.
- The first full run loaded the new regression while code was changing.
  It failed at the original frozen-input assertion. It also lost one
  worker during high-coast-prepared-session.test.js, with one additional
  OOM kill recorded by the container. That test passed alone in 50 s.
  Do not count this mixed run as a passing suite.

Next finish the repeat matrix and uncontrolled traffic comparison,
remove temporary build data and run the complete suite in isolation
without changing source or tests while it runs.

## 19:52 CET | Final comparison on 40 links per scenario

Verified 71bbecdd and clean index. Last code change f4ac5cfa.
Repeated the original 56 link and mode combinations. Every timing
record matched the previous run byte for byte. Extended the 2 Mbps
tests with 32 more links for both versions. The following three rows
replace the earlier small samples. Each row covers 120 two-minute
games per build. Results are simulated, sampled every 16 ms. Active
pauses count only time when the player could otherwise have played.

| Scenario | Active ms, total | Over 1 s | p95 ms | Worst ms | Links better / worse |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four, Wi-Fi | 864528 → 785552 | 67 → 32 | 960 → 848 | 1680 → 1440 | 27 / 13 |
| Four, Wi-Fi at 2 Mbps | 943968 → 838256 | 86 → 42 | 992 → 832 | 2176 → 1472 | 31 / 9 |
| Duel, Wi-Fi at 2 Mbps | 345008 → 339776 | 15 → 9 | 816 → 768 | 1264 → 1328 | 20 / 18 |

- The 2 Mbps four-player total fell 105712 ms (11.2%). Host wait
  fell from 169222 to 75095 ms (55.6%). Recovery messages went from
  17977307 to 14535348 JSON bytes (19.1% less). Counts of pauses
  of any length went from 1750 to 1745. Maxima across these matches
  can belong to different players and different links.
- Resampled 10000 sets of 40 complete link pairs. The middle 95%
  of total changes spanned −14.39% to −3.77% for four-player Wi-Fi
  and −15.93% to −6.09% with the cap. The duel change of −5232 ms
  (−1.52%) is mixed, with a range of −9.99% to +7.55% and two ties.
  These ranges measure sensitivity to the links in this sample.
- Across 360 games per build, all 1200 result views per build agreed.
  The candidate started 4355 recoveries. All 1196 single-board
  repairs completed at the exact input sequence. The host received
  1189 final acknowledgements before stopping. The other seven ended
  at verified round boundaries. No timers or frozen seats remained.
  For active pauses without a top-out, samples waiting on unrelated
  cascades after all required inputs fell from 6553, 6828 and 790
  respectively to zero. Cases involving elimination still need care.
- The largest new capped pause, link 870531 at 179776 ms, included
  a 240 ms handshake, 624 ms waiting for command 209 after 208, and
  608 ms delivery. A second copy left 8 ms before the first ACK.
  Investigate that final input and ordered sends next. Keep the
  requirement that the host has processed every declared command.

The final 86-match run repeated 410/410 agreed results and 996/996
correct deciding-frame views. Internal player grids differed in
560 cases after confirmation. The comparison found 3812 same-frame
and 614 same-ack samples, with 16 unavailable current comparisons.
Of 472 starts, 471 reached a final host ACK. One host stopped on
the last tick, 13 ms before the recorded end. No exhausted retries,
send failures, decode failures or residual timers.

Next run the full suite on this fixed snapshot with two workers in
isolation. Reproduction scripts and summarized evidence are in the
local review kit. Use its README for setup and exact commands.

## 20:13 CET | Final verification and recovery

Verified 27dfa70f8dd56aa225f029408d8a7ebf4bdc6829 before and after the
isolated suite. Its game and tests match the last code commit
f4ac5cfa0c82d06c1c4f8941f707abd8de03cf69. The final update is
documentation only. Read the tip with `git log -1 --oneline` or
LOCAL_HEAD.txt in the verified bundle kit.

- `taskset -c 0,2,3 npm test -- --maxWorkers=2 --no-cache --reporter=verbose`
  passed in 1198.23 s. All 1753 files passed. 33783 passed, zero
  failed. Three existing skips covered two Three.js hook cases and
  one Crystal Cave shader case. All 3774 checks in the 241 selected
  multiplayer files passed without skips. The knockout test and High
  Coast passed. The memory controller recorded no new worker kills.
- No additional source changes since the repeated production build,
  cross-version and endurance runs. The 56 existing repository lint
  errors remain. No quality, renderer, rules or save changes.
- Reviewed the diff from b8ee10c7 and checked whitespace. No open
  WIP, failed commits or pending local tests. Everything stays on
  codex/serenity-performance-2026-12-29. No push, merge or deployment.
  The local main reference remains 4153bd41.

For the next session, use the review kit's README to verify and
fetch the Git bundle into a clone containing the main base. After
configuration, run `bash "$kit/replay.sh" pins` to check the original
two incidents. Use its capped, wifi, duels and fours commands for
unrestricted comparisons. Preserve the final input and knockout
checks while investigating link 870531. Test with two real Steam
machines and representative graphics hardware before release.
Rendered FPS and real Steam latency remain unmeasured.
