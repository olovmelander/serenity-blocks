# Multiplayer recovery and late movements

Started 2026-12-29 21:35:40 +01:00 Europe/Stockholm. Continuing
codex/serenity-performance-2026-12-29 from
86efc5d5dfab53fce379705f3698e2f3daa8e46e with a clean index,
working tree and untracked list. Follow-up to MULTIPLAYER_DELIVERY.md.
The previous overnight deadlines remain closed. Keep changes local.

1. Reproduce the 1520 ms hold on capped link 437 and trace both
   directions of the ordered transport. Check real channel semantics.
2. Investigate stale movement on links 22038 and 849398. Compare
   lock time, command delivery and rejection at the same placement.
3. Test fixes with loss, delay, rematches, migration and older peers.
   Preserve input order, host authority, visuals and game timing.
4. Repeat the link comparisons, full regression suite and build.

Next verify the baseline replays and inspect the transport contract.

## 21:43 CET | P1 link 437

Verified c785a15c, 3765a14d and cad0f2dd. Recovered the prior local
test kit. Unmodified timing traces from 437, 22038 and 849398 matched
their archived controls byte for byte. The first runner incorrectly
returned failure even on an explicit exit 0. Corrected its status
check. A diagnostic hook also collided with a fixture variable.
Renamed the hook and repeated all three traces with identical results.

The Steam binding uses one physical channel. Logical channels track
sequence numbers. Moving a large board to another logical number would
leave it behind earlier reliable traffic. Preserve reliable ordering.

- At 369848 ms the host sent a 342-byte notification to P2 for its
  own clear. Two simulated transport retries held it for 861 ms.
  The peer's clear handler unconditionally ignores its own animation.
  This copy delayed the board, a keyframe, a heartbeat and a respawn.
  3765a14d excludes only the owner from that broadcast. The host still
  animates opponents locally. Other peers and spectators receive the
  same reliable cue. The addressed counter notification is unchanged.
- See ffa-p2p-game-state.js and steam-networking.js. The updated
  ffa-opponent-clean-canvas test and two new outbound role cases failed
  before the fix. All 515 checks across 22 related files passed after.
  Scoped lint reported 16 warnings and no errors. Architecture passed.
- A second stall occurred before capture. The first hard-drop copy was
  sent at 369016 ms and reached the host at 369208 ms after PREPARE.
  The host discarded it during setup, waiting until 369848 ms to apply
  command 505. cad0f2dd lets this existing copy follow normal input
  checks while the host prepares a desync repair. It cannot authorize
  capture. Only the first accepted READY can supply a shortcut once
  the fence closes. No new packets, deadlines, trust or gameplay rules.
- See drop-hint.js and ADR 0014. The regression initially saw input
  1 instead of 2. After the fix all 33 drop tests and 528 checks in
  25 related files passed, including incomplete, post-fence and
  unrelated repairs. Scoped lint and architecture passed.

| Same P2 incident | Handshake ms | Host wait ms | Board delivery ms | Active hold ms |
| --- | ---: | ---: | ---: | ---: |
| 86efc5d5 | 208 | 708 | 604 | 1520 |
| Skip owner echo only | 208 | 708 | 252 | 1168 |
| Both fixes | 208 | 68 | 220 | 496 |

The controlled replay enabled both changes at 369192 ms. The same
request, 554 comparison frames, 240 recovery sends, 311 packet choices,
35 earlier holds and 500 related events matched. Inputs 502–505
applied exactly once. P1 and P3 received the same three rows. The
board still queued briefly behind a keyframe. Subsequent packet
choices can change. Across 40 unrestricted capped four-player links
the echo fix alone changed holds over one second from 39 to 34,
total active time by −1.11% within variation, and stale rejections
from 58 to 68. Next measure both fixes together and trace each late
command against the owner's and host's actual gravity phases.

## 21:54 CET | P1 late input investigation

Verified cde64ebb. No production edits since cad0f2dd. Compared all
three changed source files byte for byte with the copy used to test
both fixes. The later unit test additions are in the real checkout.

- Replayed all 18 baseline capped four-player links with stale input.
  Timing matched the saved controls byte for byte. The 58 rejected
  commands covered 21 pieces. Peers sent 53 before the observed host
  lock and five after. The last host observation for each piece showed
  it resting on the stack. For the first missing command on each piece,
  13 fast drop copies would arrive at or near lock or later, four were
  lost and four did not include that command. Six sampled level 9
  links had 807 late commands across 250 pieces, 229 sent after lock.
- On 22038 P2 moved at 251568 ms. Host lock was visible at 251792.
  Two retries delayed the reliable move for 767 ms and the fast drop
  was lost. On 849398 P1 moved at 332104 with 64 ms until local
  gravity. Its 228 ms delay and lost drop copy missed host lock at
  332312. Movement 332 and commands 333–335 reached a new piece.
  Rejecting them protects that piece. The command numbers alone
  cannot establish that an earlier code change caused more rejects.
- A disposable early sideways copy for moving off a ledge reached
  the host at 332216 on 849398. All four commands applied once.
  The same 500 frames, 206 sends, 269 packet decisions and 427 events
  matched before intervention. With normal play on 40 links this
  trial raised capped stale rejections from 59 to 66 and pauses over
  one second from 25 to 27. Duels rose from 5356 to 5442 rejections
  and total active time by 6.83%. Discarded it. A narrower scratch
  version also had an inconsistent packet observation in one new test
  (136/137 passed, isolated rerun passed). Neither version is shipped.
- The two committed fixes together yielded 25 long capped holds
  compared with 39, and 59 late commands compared with 58. Duel
  rejections fell 5744 to 5356, but six long holds replaced four.
  Link 855436 had a separate 1520 ms active pause. Both fast READY
  copies were lost. A reliable replay of 379–380 delayed READY 861 ms
  even though both originals reached the host first. An essential
  keyframe then delayed the repair by 740 ms. The raw phases include
  96 ms eliminated. The largest capped four-player pause on 843360
  waited behind an attack request, then the repair itself retried.

Next measure these queue effects across all three panels. Finish Wi-Fi,
cross-version, migration, board, endurance, build and complete tests.

## 22:03 CET | Main comparison and round boundary

Verified eceffdc7 and d657aabf. The latter adds a rematch regression.
Last runtime commit cad0f2dd. Repeated the 437 check in a clean kit
against the actual checkout. The command history, timings, recipient
lists and earlier packets matched the recorded 496 ms result.

Linux x64 on AMD EPYC 9V45 virtual CPUs with four CPUs of quota,
Node 24.22.3 and Vitest 4.1.12. Local sessions send serialized messages
through an impaired mock transport. No renderer or live Steam. Compared
86efc5d5 with both fixes using the 40 saved connection seeds, three
successive two-minute games per seed and scenario. Four seats start
at level 1 with seed 517564. Duels start at level 9 with seed 7938.
Same seeded controls and game clocks from the first move. Wi-Fi has
80–240 ms delay, 8% loss, 5% bursts of three, 2% duplication and 15%
reordering. Capped scenarios add a 2 Mbps queue per sender. Active holds
exclude the owner's elimination and physics. The fixture samples
every 16 ms. Later commands, boards and loss draws may differ.

| Scenario | Active ms | Over 1 s | Median ms | p95 ms | p99 ms | Worst ms | Late commands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Four capped | 820448 → 788624 | 39 → 25 | 416 → 400 | 800 → 768 | 1088 → 1056 | 1520 → 1344 | 58 → 59 |
| Four Wi-Fi | 723936 → 735424 | 19 → 18 | 384 → 384 | 768 → 752 | 1024 → 1008 | 1376 → 1344 | 37 → 50 |
| Duel capped | 345760 → 319632 | 4 → 6 | 384 → 368 | 752 → 736 | 928 → 944 | 1152 → 1520 | 5744 → 5356 |

- All 1200 result views per build agreed. Total active time fell
  46464 ms (2.46%) and holds over one second fell 62 to 49. Stale
  rejections fell 5839 to 5465 across 816562 vs 816841 commands.
  These differences vary with the link sample. The middle 95% of
  10000 paired resamples of entire connections included zero for all
  three. Total time waiting between accepted READY and the first chunk
  fell 103437 to 62799 ms (39.29%). This improved on 36/40 connections
  and the resampled change was −52866 to −26473 ms.
- The first reliable READY queued behind input on 692 capped four-seat
  repairs, but only 15 of those handshakes took 500 ms or more. Fast
  copies can arrive first. Of 1806 transfers, 207 first chunks waited
  behind keyframes and 72 behind clears, including other players' cues.
  Queue counts include short waits. Delivery fell 0.72% overall.
- Strict board completion failed on uncapped Wi-Fi, 567/569. Capped
  passed 546/546 and duels 89/89. On 1061 and 861474 repairs began
  16 and 0 ms before round end. Their earliest deliveries were 208
  and 501 ms after end. Two full transfers on 867512 also ended in
  transit. Independent receipts and boundary checks found all 4351
  starts accounted for. Clients applied 4347 and canceled those four.
  Hosts confirmed 4328 and stopped 23 at round end. No affected player
  remained frozen or received a pending transfer in the next match.
  The strict diagnostic remains unchanged and returns failure.
- Added a test in online-session-drop-hint.test.js that holds a
  real serialized board, ends the match and replays the board and
  drop into a new repair. Initial setup checked before physics finished.
  Advancing the simulated clock 32 ms let the first transfer start.
  All 151 tests in online-session-{drop-hint,board-recovery,round-recovery,
  match-lifecycle,round-delivery} and scoped ESLint passed.
- Both partition directions passed all 20 cases, with 84 election,
  17 race and 17 additional checks passing. Mixed builds exchanged host
  and peer roles across 48 games including 32 rematches. All 192
  results agreed.

Next finish the independent 40-link sample, final-board presentation,
long session and source checks. Run the production and full suite gates.

## 22:13 CET | Extra connections and release checks

Verified 16799df7, same application and tests as d657aabf. All changes
remain local. No changes to gravity, lock timing, rendering or audio.

- The original capped sample had 25 stale commands on 12 pieces at
  cb72780f, 58 on 21 at 86efc5d5 and 59 on 21 here. Matched all 11
  affected earlier links to saved timing files. The corresponding move,
  rotation and drop counts were 17/0/8, 39/0/19 and 41/1/17. Of the 59
  here, 57 were sent before observed lock. The 25 to 58 increase on
  these links is real. It did not repeat on a new set of 40 links.
- With the same four-player conditions and 40 new seeds selected
  before testing, the three builds respectively rejected 39, 34 and 38
  late commands in 120 games each. The 34 to 38 change ranged from
  −27 to +41 in paired resampling. The earlier 25 to 58 result alone
  cannot establish a general regression. Late movement remains open.
- In this independent sample the two fixes cut host wait from 44011
  to 26577 ms (−39.61%). Active time fell 813872 to 786048 ms
  (−3.42%, range −9.52 to +3.00%). Median 416 to 400, p95 784 to 768,
  p99 1024 to 1040 ms. Long holds rose 22 to 23, maximum unchanged
  at 1504 ms. On 4563431 three retries on the first repair packet
  accounted for most of that delay. All 567 scoped repairs applied.
  One full transfer on 6084127 stopped at match end. All results agreed.
- The wider mode and transport matrix passed 86 matches including 50
  rematches. 410/410 results agreed, 28 from spectators. Confirmed
  450/450 transfers. Zero abandoned timers, exhausted retries, send
  or decode errors. The 42-game comparison matched 996/996 displayed
  boards and pieces on the deciding frame. Raw internal boards differed
  547 times after confirmation. The live sample recorded 3711 same-frame
  and 594 same-ack comparisons, 16 unavailable streams, 8 local pieces
  one placement ahead and 479 differences in unused queue fields.
- Three 20-minute eight-player Wi-Fi rounds at level 5 with progression
  ran 165375 commands, 39782 drops, 260 respawns and 316/316 repairs.
  24/24 agreed, no send or decode failures or timers left. Simulated
  freeze time including inactive periods was 136297 ms vs 136096
  previously. Worst 1184 ms both times. Stale placements 2063 to 2116,
  expired 11 to 21. This single endurance run shows no latency gain.
- Typecheck, boundaries, architecture, theme lifecycle, lint and TS
  ratchets and release checks passed. Changed files had 0 lint errors
  and 16 warnings. Repository lint remains at 56 pre-existing errors
  and 2773 warnings. Store release still needs a Steam AppID and
  privacy contact. Built an isolated copy of the materialized files
  at 16799df7 with npm run build. 2485 modules, 63 s, 1402 KB main
  static closure. Mixed import and large chunk warnings remain.
  The Pages artifact and IP checks passed locally using the omitted
  review page verified against its tracked Git blob. No deployment.

Next run the full suite alone with two workers. See README.md in
the replay kit for the commands including pins, matrix, late, fresh,
earlier, cross-verify, coverage-matrix and hour. The archived temporary
simulation logs were compared against the originals before cleanup.

## 22:31 CET | Verification and handoff

The full run began and ended at 55315eddf723e68530566b333bb1aac9ee7b2c74.
The application is at cad0f2dd with the last added test in d657aabf.
Reviewed all eight changed files against 86efc5d5. Git whitespace
checks passed. This final journal update changes no code.

- Ran `taskset -c 0,2,3 npm test -- --maxWorkers=2 --no-cache --reporter=verbose`.
  1753 files passed in 1073.80 seconds. 33813 tests passed and none
  failed. The three prior skips cover two Three.js hook cases and
  one Crystal Cave shader. All 3804 checks in the 241 selected
  multiplayer files passed, including eight new cases.
- Replay the code checks with
  `npx vitest run tests/unit/{steam-networking-outbound-role-policy,ffa-opponent-clean-canvas,online-session-drop-hint,online-session-board-recovery}.test.js`.
  The kit includes the local Git bundle since 4153bd41, source and
  build commands, a Steam checklist, preserved link lists and evidence.
  After configuration run `bash "$kit/replay.sh" pins` for the
  1520 → 496 ms case. Use `matrix` for unrestricted runs. The separate
  strict diagnostic flags the two cancellations described above.
  The independent boundary check passed. Run `late` after matrix.
- First follow-up for P1 is the repeated input batch ahead of READY
  on duel 855436. Test a way to avoid redundant uploads while still
  replaying missing commands on loss or handoff. Preserve the receipt
  and rematch checks. Then investigate fast gravity and late sends
  across more level 9 games. Keep essential keyframes until later
  deltas can be decoded independently. Validate actual Steam queues,
  controller latency and GPU frame times when hardware is available.
- Local task branch only. Main and the local origin/main ref remain at
  4153bd41. No push, merge, publishing or deployment. No WIP, failed
  Git checkpoints or unrelated changes. For the last journal hash
  see `git log -1 --oneline` or LOCAL_HEAD.txt in the verified kit.
