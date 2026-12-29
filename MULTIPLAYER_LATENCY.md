# Multiplayer latency and publication

Started on 28 December 2026 at 23:28:59 CET (UTC+01:00, Europe/Stockholm).
This follow-up keeps the historical overnight and preflight reports intact.
The 08:00 CET upper bound from the preceding session is 29 December 2026,
07:00 UTC. No need to wait until then once verification finishes.

## What changed

The first release put 86 commits on main and Pages. The four follow-up
fixes in this report get recovery confirmations to the host sooner,
restore missing incoming rows when the host locks first, keep the menu
warm-up from being skipped and release a ready lobby sooner on slow displays.

The final fixed-seed comparison found 239 → 183 active freezes over one
second across 480 simulated matches per build. Warm lobby entry on High
fell from 12.2 s to 5.0 s in a small software-rendered sample. Long stalls
remain. See the [fixed rematch comparison](#fixed-rematch-comparison)
and [handoff](#handoff) for limitations and reproduction steps.

## Publication boundary

- Clean checkout at 70563da5d070e56aaa69071b38a088bf66749ef3 on
  codex/serenity-preflight-2026-12-28. No staged, unstaged or untracked work.
- Pushed that tip. The GitHub branch matched locally, exactly 86 commits
  beyond 6cf8def240cc2ccb824608b3122109063509dbfd.
- [Pull request #579](https://github.com/olovmelander/serenity-blocks/pull/579)
  merged as 06a1d343a060efa267a73326f80055907c9bf269. Verified the two parents in order and an unchanged
  tree relative to 70563da. Fast-forwarded local main.
- [PR checks](https://github.com/olovmelander/serenity-blocks/actions/runs/52399396685)
  passed. 33,630 tests passed, three skipped across 1,743 files in 1,088.17 s.
  Both npm audits reported zero vulnerabilities. Production build and
  Pages artifact checks passed. Before publishing, the public page served
  assets/app-BD7EKYQx.js (28 December 17:05:13 UTC).
- The follow-up branch codex/serenity-latency-2026-12-28 started at
  06a1d343a060efa267a73326f80055907c9bf269. In the benchmark tables,
  “Public” and “Published” refer to that baseline. “Local” refers to
  the candidate containing the four fixes.
  Use git log -1 --oneline, git status --short and git diff --cached
  to confirm the newest checkpoint. Before committing, inspect the staged
  patch. Check the log and status again afterwards.

## Initial checklist

- [x] Reproduce high latency during exact recovery. At 70563da, ten simulated
  link seeds, 120 matches, 420 agreeing views. 60 active input holds over
  one second. A reliable READY can wait behind input retransmissions.
- [x] Trace online entry on High with two independent Chromium processes.
  Both prewarmed guests spent the full nine-second pipeline wait on a
  session with no pipeline creation, deferral or pending work.
- [x] Validate an optional early READY copy, reordered input, lost copies,
  rematches, mixed builds, partitions and long sessions. Preserve host
  authority, all reliable messages and all input and physics checks.
- [x] Verify a shorter wait only for a settled online lobby. Keep streamed
  content, complete pipelines, real frames and the existing post-reveal
  protection. Repeat comparisons and check input through active play.
- [x] Verify the main workflows, public site, production build, source
  checks and full local suite. Live Steam and gaming GPU testing remain open.

The entries below are chronological. Use the final entry for current status.
The initial pre-merge experiments used disposable trees and test profiles
outside Git. No source was changed on the publishing branch.

## Local fixes and evidence · 23:58 CET

Initial checkpoint d7252c4d. Latest verified code e81d5401. GitHub built
both Windows and Linux packages in [run 52403168525](https://github.com/olovmelander/serenity-blocks/actions/runs/52403168525).
[Pages run 52403168522](https://github.com/olovmelander/serenity-blocks/actions/runs/52403168522)
was still testing main at this checkpoint.

### P1 · Input held behind the reliable queue · efe4b376

In src/core/multiplayer/ffa/resync-input-barrier-adapter.js, keep every
reliable READY. Also send its small authenticated fence once via the
existing no-delay transport when available. Repeat only when the protocol
already asks for a retry. The host still needs every input through that
sequence and an idle simulation. A delayed or missing copy cannot authorize
a second capture. No change to the wire format, tap buffer, or physics.
See docs/adr/0014-versioned-reliable-resync-sidecar.md.

Four new cases failed against 70563da in the first red run. Added a fifth
case with a 1,200 ms reliable backlog. Within 128 simulated milliseconds
a current board accepts a move. Its host applies that move once. Previous
slow-link tests now delay both paths for the same interval. The lost READY
test loses both copies. Preserved the pending-input, tap age, PREPARE retry,
timeout and final ACK assertions. The extra packet exposed three old
fixtures that only delayed reliable traffic. Fixing those scenarios and
formatting four destructurings left 39/39 round-recovery tests passing.
1,290/1,290 in 70 files. ESLint passed on both JS files. Reproduce with

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{*resync*,*join*,online-session*,*migration*,*host-loss*,*succession*,*rematch*,match-compatibility*,*p2p-packet*,*net-impair*,*network-impair*,ffa-input*,*input-batch*,*steam-network*,*network-protocol*}.test.js
```

Repeated the preflight mock transport scenarios with four profiles per
link seed, three matches each. Four players at level 1 with seed 517564
on clean, lossy and wifi. Two at level 9 on wifi with seed 7938.
All 840 views agreed across 240 matches per arm. The first ten link seeds
had 60 → 30 active holds over 1 s. Restricting the optional copy to the
first reply left 49, so that variant was rejected. An independent ten
seeds had 66 → 44. First 10 on the experimental tree, then a repeat of
the same policy with fresh seeds. The committed adapter also catches an
optional send exception, covered with an injected failure.

| Combined simulated results | 70563da | Two delivery paths | Change |
| --- | ---: | ---: | ---: |
| Active holds over 1 s | 126 | 74 | −41.3% |
| Active hold median, ms | 464 | 432 | −6.9% |
| Active p95, ms | 1024 | 928 | −9.4% |
| Active p99, ms | 1312 | 1168 | −11.0% |
| Active maximum, ms | 1856 | 1872 | +0.9% |
| Cumulative active hold, ms | 1118752 | 1031952 | −7.8% |
| All holds over 1 s | 154 | 102 | −33.8% |
| All holds maximum, ms | 1856 | 2208 | +19.0% |
| Recovery requests | 2217 | 2240 | +1.0% |
| Host snapshot bytes | 1462030773 | 1458073019 | −0.3% |

Active time counts the interval with a live piece outside physics. There
were 2,105 and 2,107 such holds. Seeds 1061, 100452 and 2557 regressed
on the count over a second. 1217 tied. Same starting seeds and input
driver, but new packets change impairment draws and later play. The host
also drew different seeds for some rematches. See the controlled replay
below. Treat the small snapshot difference as variation. This counter
excludes the extra READY packet, which costs bandwidth.
No claim of a live Steam improvement or elimination of long waits.
The eight-player simulated hour with unequal update rates, seed 281229,
link 1217 and protocol v2 completed all three 20-minute matches.
24/24 agreed, no stuck input, 163,823 commands applied and no retained
timers. The harness also recorded 3,392 stale or invalidated inputs,
268 rejected attack requests and one cooldown rejection.

### P1 · Waiting on an already built lobby · e81d5401

src/main.js opts in after the online theme and streamed content are ready.
src/themes/theme-manager.js forwards the interval to
src/rendering/async-render-pipelines.js. Keep the existing six-frame
condition. Also accept at least three real quiet frames with 500 ms of
inactivity, no compilation in flight and no intervening build or deferral.
A timeout callback cannot count as a frame. Keep the normal fade, the
post-reveal protection and other modes' original condition.

Two red tests in the original build. Added cases in main-mode-selection
and async-render-pipelines for online and single-player readiness, slow
frames, deferred builds and pending compilation. 838 passed across 61
files. The first scoped lint found argument formatting errors, corrected.
The five files now have zero errors and 35 existing length warnings.
Reproduce with

```bash
node_modules/.bin/vitest run --maxWorkers=2 --no-cache tests/unit/{*render-pipelines*,theme-*manager*,*theme-prewarm*,*warmup*,*boot-warp*,*intro*,*loading*,main-*,*startup*,game-mode-manager*,*online-board*,*lobby*,*menu-lifecycle*,*theme-switch*,*theme-resume*,*theme-render-verification*,*wait-for-theme-content-loaded*,*phaser-game*}.test.js
```

Next action is integrated verification, especially controlled real-browser
entry, the wider network matrix and the production workflow.

## Published build confirmed · 29 December 00:19 CET

The latest local code checkpoint is 883745d9. It tightens the line limit
for src/main.js after the ready-lobby change. Confirmed remote branch
70563da5 and remote main 06a1d343 again with git ls-remote. The main
[Pages run](https://github.com/olovmelander/serenity-blocks/actions/runs/52403168522)
completed successfully at 00:18 CET. 33,630 tests passed with three skips
across 1,743 files in 1,020.17 s. The performance budget self-test checks
two intentionally failing comparisons before checking the real budgets.
Both boot closure and the Pages artifact passed.

- [Public game](https://olovmelander.github.io/serenity-blocks/) returned
  HTTP 200 on the ordinary URL and with a release query. Both loaded the
  new build entry assets/app-h_0mlg5O.js from the workflow log. The entry
  fetched from both URLs had SHA-256
  4efabb41be5b10a0c70a10199b98bbffbc8970ec6d6be7a5afafd63d90f12456.
- manifest.json, entry-desktop-BFLqv6uq.js and its two static imports
  returned 200 with their expected types. The opponent movement playtest
  page also returned 200. This is a deployment smoke check.
- At this checkpoint, GitHub and Pages still served the first release.

### P1 · Missing incoming rows under clock skew

At 883745d9 all 410 end views agreed, including 28 spectators and 50
rematches, yet the independent live-frame check failed. Link seed 1001,
game seed 1630, case 4 wifi sampled two frozen streams. P2 was three rows
short after placement 133. Case 8 with full cancellation showed P1 three
rows short at placement 145 even with all 564 commands acknowledged.
The host locks first, consumes the incoming queue, then a snapshot drops
the peer's matching queue before its own lock. The peer needs exact
recovery to get those rows back. Two isolated reproductions fail on the
existing behavior. A trial verifies a proposed repair on fresh host state.
It falls back to exact recovery under changed holes, colour or migration.

Next action is to finish the in-progress local suite and integrate the
tested trial. Compare the full matrix again with unchanged stream and
frame assertions. All trial files so far are outside the checkout.

## Committed repairs · 00:31 CET

The publication checkpoint is 73be705a. The latest verified local code
is 5ce40b78. The working tree and index were clean after each code change
was saved, except for the three in-progress row repair files visible at
7d7be65d. No changes were made to the protocol version, visuals or effects.

- 7d7be65d. The suite started at 883745d9 reported 33,639 passed, three
  skipped and one failure. The protocol source check rejected both uses
  of a local alias at READY send sites. Replaced both with the declared
  MessageTypes constant. No rule change. The first targeted retry timed
  out scanning sources in 40.7 s while sharing a heavily loaded core.
  With a separate CPU and the same 30 s limit, 240 tests in 14 files and
  ESLint passed. The first suite finished after this edit was staged.
  A new complete run is required at the clean code checkpoint.
- 5ce40b78. In src/core/multiplayer/ffa/peer-board-agreement.js observe the
  queue before adopting the host snapshot when either player is one lock
  ahead. In late-garbage.js retain at most one displaced burst per seat.
  Never requeue the rows. Require a later snapshot at the same spawn, host,
  round, migration, life, attack, input and piece cursor. With full counters
  the new path additionally requires an observed non-clearing lock. Try
  only the previously queued rows on a detached board and require the whole
  well, colours, piece grouping, stats, preview and reachable pose to match.
  A mismatch still gets exact recovery. No blind or Hot Potato shortcut.
  The two previously failing cases pass. The three negative cases still
  get exactly one full recovery each. All 1,272 tests in 80 files plus
  scoped ESLint passed. Corrected seven object-property formatting errors
  found on an earlier trial before integration.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{protocol-*,online-session-round-recovery,*resync*}.test.js
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{online-session*,*garbage*,*attack*,*agreement*,*resync*,*migration*,*snapshot*,*hot-potato*,*versus*,*blind*,match-compatibility*}.test.js
node_modules/.bin/eslint src/core/multiplayer/ffa/resync-input-barrier-adapter.js src/core/multiplayer/ffa/late-garbage.js src/core/multiplayer/ffa/peer-board-agreement.js tests/unit/online-session-attack-parity.test.js
```

A separate experiment tried consuming an old burst when the same snapshot
already had a new one pending. Link 27 wifi, game 517564 at 52,280 ms
avoided a resync, but the first ten wifi links (30 matches per variant)
had 541 → 580 repair requests, 294,752 → 317,840 ms cumulative active holds,
26 → 30 over one second and a 1,472 → 2,224 ms maximum. The later matches
can diverge after different packets are sent. Left that change out.

Next action is integrated verification on the local branch, including a
new full run, mixed-version play, the long session, the held-out link
seeds, deployment artifact checks and repeated two-browser entry tests.

## Integrated multiplayer verification · 29 December

The last audit checkpoint was 84506d86. Latest code 5ce40b78. The new
suite started on the clean audit checkpoint. Network experiments used
isolated copies of the gameplay files to run in parallel. The 20-link
sweep and wide matrix started on the candidate tree before the alias
correction. The 5ce40b78 checkout then repeated the two failing scenarios
and the five long-hold replays. The replays matched timing, wire reports
and request logs byte for byte. All networking in this section is simulated.

### Host-first lock comparisons

During the case 4 replay P2's 8 occupied rows reached the
host's 11 at 101,684 ms. In case 8 P1 reached 9 occupied rows from 6
at 108,900 ms. The two samples previously frozen in case 4 now passed.
The original control was the build with just the READY and lobby changes.

The separate controlled test used the published tree against the repaired
checkout. Force identical locks on a host and peer without player input.
Vary the gap (160, 192, 240, 336 and 448 ms), cancellation (disabled or
full), piece seeds (1630 + i × 7919, i from 0 to 9) and one to three rows.
Observe board equality every 16 ms. Send one left move exactly 320 ms
after the later lock. Verify eventual placement, grid, pose and empty queue.

| Link, 100 trials each way | Median to equal grid | p95 | Immediate moves | Full repairs |
| --- | ---: | ---: | ---: | ---: |
| No delay | 128 → 48 ms | 208 → 64 ms | 100 → 100 | 100 → 0 |
| 64 ms each way | 416 → 48 ms | 464 → 64 ms | 20 → 100 | 100 → 0 |
| 15–60 ms, 1% loss, 1% duplicates, 2% reorder | 320 → 32 ms | 400 → 80 ms | 54 → 100 | 100 → 0 |

All 300 pairs converged faster. Median time fell 88.5% at 64 ms each
way. All 600 final boards matched. These deliberately force the bug.
They don't estimate its frequency or overall input latency.

### Impairment, mixed releases and stability

- All 840 end views agreed per arm across the 240-match comparison.
  The combined changes reproduced the same aggregate READY table above.
  The new repair covers the gravity case exercised in the separate matrix.
  It gave no further reduction in that fast-input comparison. Of 20 link
  seeds, 16 improved, one tied and three got worse on active holds over
  one second. On the 74 remaining long holds, confirmation transit accounted
  for 17.8% of total elapsed recovery time, host processing 39.8%, delivery 38.8% and
  dispatch 3.5%. This includes queueing, application and any overlapping physics.
- Replayed wifi case 4 on 251227 and 6637 plus the three regressing seeds.
  The worst 2,208 ms hold included 736 ms of local physics. During its
  50 sampled host waits, the host had all commanded input and overlapping
  physics in every sample. The worst active hold was 1,872 ms, with 1,352 ms
  waiting on the host. Input was caught up and physics in progress on 85/85
  sampled host waits. Keep the idle capture requirement.
- Passed 17 recovery cases, 20 partition cases, 84 elections and 17 more
  protocol cases. Both host combinations passed all 48 mixed-version
  matches including 32 rematches, 192/192 matching views.
- Passed 42 natural rounds plus 16 scenarios and six alternate encoding
  repeats. 410/410 matching views in 86 matches, 50 rematches, 28 spectator
  views. 4,042 same-frame comparisons, zero frozen streams or unexplained
  mismatches. Recorded 21 owner predictions one lock ahead, nine defeated
  boards and four counters already matching live state ahead of the older
  snapshot. All 996 displayed deciding boards matched. 560 underlying
  simulation grids differed after confirmation, so retain the authoritative
  presentation. One in-flight repair cancelled on match end, with the
  affected seat unfrozen, agreed and able to rematch.
- 500 rooms, 1,000 rounds, 3,000 matching results, 1,000 disconnects,
  500 promotions, 500 repairs and 500 rematches. After 31 s of virtual
  drain each room had zero scheduled frames and timers. Retained Node
  heap after explicit collection rose from 14,613,960 bytes after 50 rooms
  to 15,397,792 after 500 (+0.75 MiB). This is a finite-run observation.
- Repeated the simulated eight-player hour with update intervals of
  33, 7, 16, 32, 17, 4, 10 and 20 ms. Link 1217, seeds 281229, 753240,
  40187. All 24 views agreed. 438/438 input holds completed. 464 complete
  transfers, no send or decode failures, zero retained timers. The same
  applied and rejected event totals as the earlier hour are recorded above.

The local Node 24.22.3 build passed including its boot closure and the
Pages artifact and content checks. Passed type checking, TypeScript pragma
count (252), import boundaries, architecture, theme lifecycle and 11
release checks. Lint held its existing allowance (56 errors, 2,773 warnings,
no fatal errors). Changed JS files have zero errors. The sparse checkout
omits the historical GPU report. Rechecked five files against their Git
blobs before running the budget check on that copy. The recorded p95 of
7 ms passed its 15 ms budget. Both absent GPU memory metrics were skipped.
No current hardware measurement is implied.

Repeat with the accompanying verification kit. It includes the three
revision setup, exact seeds, simulated clocks and checked summaries.
The local game tests above need only the project checkout and dependencies.
Next action is to finish the full rerun, inspect the browser captures and
repeat the High lobby entry comparison with both menu warmups complete.

## Menu warm-up race · 00:59 CET

At fc0b5ae1, the first two screenshot trials stopped at the harness's
65 s warm-up precondition. First a guest missed the warm, then the host
alone. A third instrumented run let the menu proceed. While Forest was
loading on the host, prewarmTheme started at 22,131 ms, returned false
immediately and the switch finished at 22,567 ms. This was the only idle
request. The guest began warming at 19,541 ms, 38 ms after its switch,
and succeeded. The two lobbies opened. The screenshot then timed out
at 45 s. These diagnostics ran on two CPUs during Vitest and are
excluded from the controlled comparisons.

P1 a57a09fc. src/utils/startup-warm.js now waits on the outstanding
theme switch in the background task. The menu and gameplay do not wait
on that task. Before warming, check for teardown, scene ownership,
manager replacement or cancellation, then apply the normal Hub checks.
No retry timers. tests/unit/startup-warm-switch.test.js reproduced all
eight cases on the old helper and passed after the change. The trial
initially appended these to hub-entry.test.js, which has five existing
lint errors and showed two formatting errors in the new block. The
committed standalone tests and helper both lint cleanly.

```bash
node_modules/.bin/vitest run --maxWorkers=1 --no-cache tests/unit/{startup*,*warmup*,*theme-prewarm*,*theme*manager*,*theme-switch*,*mode-selection*,*hub*,*browser-idle*,*boot*,*loading*,*intro*,*lobby*,*menu-lifecycle*,*theme-resume*,*render-pipelines*,*wait-for-theme-content-loaded*,*game-mode-manager*}.test.js
```

825/825 passed across 60 files. Both High Forest clients prewarmed,
entered and passed 32/32 key probes in the loaded diagnostic. One rendered
only two frames during the pipeline check and used the full 9 s. The
other reached three quiet frames and settled in 2.51 s. Only four and
three frames were sampled during active play respectively. Those runs
cannot measure real FPS or prove smooth visual presentation.

The suite started at 84506d86 completed with 33,645 passes, three skips
and zero failures, including all 3,659 tests across 233 multiplayer files.
a57a09fc landed during that run, so it did not include the new test file.
The new build passed boot closure, IP strings and Pages artifact checks.
The source checks, release and historical performance gates passed again.
ESLint on all changed JS files reported 0 errors and 35 existing warnings.

Latest verified code a57a09fc. Next action is the isolated browser
comparison and a full pass with the new file included.

## Full suite and browser results · 01:24 CET

At bd4881b70a293499b76ba81a503e83f8550b1ca6, clean before and after the
run. Last code a57a09fcf305d825b926d3844a12f25cc5a40807. All 1,744 files
passed in 875.95 s. 33,653 tests passed, zero failed. Skipped two
three-precompile-live-restore checks for the older Three.js API and one
Minimal crystal-cave-shaders case. Verified 3,659 passes and no skips in
the 233 multiplayer files. The earlier protocol source failure passed.
[Desktop packaging](https://github.com/olovmelander/serenity-blocks/actions/runs/52403168525)
also passed on published main for Linux and Windows.

```bash
npm test -- --maxWorkers=3 --no-cache --reporter=verbose
npm run build
CPUS=0,2,3 WORKERS=3 bash "$qa/full.sh" completeWarm
```

### Time to the online lobby

Debian 13, Linux 6.18.64 x86_64, AMD EPYC 9V45, four CPU quota, 16 GiB,
Node 24.22.3. Two independent Chromium 156.0.8078.79 processes on
ANGLE/SwiftShader with WebGPU, 1280×720 DPR 1, High Forest. Vite dev
server preheated, fresh profiles, peer relay with mock Steam, badwifi
35122, game seed 517564. Four lobbies per experiment in ABBA order,
two clients per lobby, 16 key probes per client and 30 s of bot play.
The controlled warm trials ran separately from the full suite.

- Immediate entry before the menu warm-up fix mixed cold and warm starts.
  Median list time 15,918 → 15,845.5 ms, a negligible change. First
  host menu request to GO 46,148 → 41,965 ms. Both control guests
  timed out waiting for quiet pipelines. One new guest settled in
  738 ms and one cold guest still used the full 9 s. 128/128 key checks
  succeeded. These timings do not establish a cold-start improvement.
- In the separate warm comparison both menus completed their real
  background warm-up first. Four client entries per build and two hosts
  per build. 128/128 key presses moved the piece during keydown and
  all four requested peer recoveries completed. No uncaught page errors.

| Warm lobby metric, median | Published | Local | Change |
| --- | ---: | ---: | ---: |
| Request to list, ms | 12,203.5 | 4,967 | −59.3% |
| Pipeline wait, ms | 8,319.5 | 657 | −92.1% |
| Host menu request to GO, ms | 37,809.5 | 23,945 | −36.7% |
| Longest frame gap per client, ms | 7,599.8 | 7,966.4 | +4.8% |
| Peak queue wait per client, ms | 10,862 | 9,835 | −9.5% |

Both control guests reached the nine-second timeout. All four new clients
settled at three real quiet frames. Small sample and heavily throttled
software graphics. No claim for GPU FPS, physical input-to-display time
or Steam. Quality, shaders, effects and post-reveal protection remain intact.

A separate image run showed the online list, guest waiting room with
both seats and the live match with Forest, local and opponent boards and
the HUD visible. A long mock lobby ID wrapped its final digit. The test
changes the target from 5 to 99 after the waiting room capture to keep
the session alive. The subsequent attempt to force a resync returned
false. Excluded that diagnostic from timings. The browser probe needs
to capture the state at refusal to distinguish an existing repair from
a new problem.

### Rematch comparison correction

The extra eight-seat run exposed different host-selected rematch seeds
across builds, even with the same initial link and piece seeds. All 384
views agreed in 48 games including 32 rematches. Only 10 of 24 seeds
matched across arms. The launcher failed on an unbound variable after
its last output because the script changed on disk during execution.
An independent check of all 16 output files verified each result, loop
shutdown and timer drain. Exclude these games from paired timing.

Rechecked the earlier 240-match comparison. All 80 opening seeds match
and 20 of 80 seeds match in each subsequent game. Among opening games
alone, 280/280 agreeing views each, active holds over 1 s fell 33 → 26,
median 464 → 432 ms and p95 1,008 → 928 ms. The active p99 rose from
1,152 to 1,264 ms. The full-series table describes natural play under
common starting conditions. Next action is to finish a fixed-seed
comparison for every round and repeat the instrumented image run.

## Fixed rematch comparison

Previous checkpoint 62191c7c. The following comparison is the primary
estimate for the new code. It supersedes the natural rematch timings
above. The published merge is the control. Every guest must agree with
the host at the result, be unfrozen and have a stopped loop. The check
rejects any send or decoder failure, lost seat or timer after teardown.

Use the same real rematch voting path, preset the next host seed and
reset the simulated drivers each match. Each room plays three 120 s
matches. Four players at level 1 on clean, lossy and wifi start at
517564. Two at level 9 on wifi start at 7938. Add 7919 to the piece
seed on each rematch. The 16 ms sampler and per-seat drivers are
identical. Drivers react to their boards. Actual moves and individual
packet losses can differ after the game or network diverges.

| Active holds over one second | Public | Local | Difference |
| --- | ---: | ---: | ---: |
| 20 original link seeds, 240 matches per arm | 118 | 92 | −22.0% |
| 20 new link seeds, 240 matches per arm | 121 | 91 | −24.8% |
| Combined, 480 matches per arm | 239 | 183 | −23.4% |

Of 40 links, 23 improved, two tied and 15 regressed. The first 20
alone had a paired resampling interval from 57 fewer to three more
long holds. An independent set drawn with seed 20261229 also improved.
Resampling 40 paired link groups 20,000 times with seed 517564
gave a middle 95% range of 15 to 98 fewer across the combined set.
This describes variability in these simulations only.

| Combined, active portion of each freeze | Public | Local |
| --- | ---: | ---: |
| Sampled holds with a live piece outside physics | 4,338 | 4,426 |
| Median | 464 ms | 432 ms |
| p95 | 1,024 ms | 960 ms |
| p99 | 1,312 ms | 1,264 ms |
| Maximum | 2,928 ms | 2,176 ms |
| Total active hold time | 2,304.288 s | 2,193.200 s |

Holds are shorter on average but slightly more frequent. Including
physics and other inactive time, holds over one second fell 312 → 235.
Worst total hold in the new build was 2,320 ms. In the first 20 links
alone active p99 rose 1,264 → 1,328 ms, and the maximum rose from 1,968
to 2,176 ms. On the second 20, p99 fell 1,344 → 1,248 ms.

- All 1,680 player results agreed per build, including 320 rematches.
  Peer event logs on the new build show 4,583 completed recoveries and
  12 cancelled at shutdown out of 4,595. Every completed input fence
  was acknowledged, with no pending holds. The sampled count is lower
  because it excludes time between observations and after the result.
- 5,508 optional READY envelopes plus 5,508 reliable replies. The
  additional copies used 1,847,223 bytes as serialized JSON before loss
  and network framing. Under deliberately duplicated, lost and reordered
  traffic the validation counter rose from 711,038 to 712,817. Input
  rejections rose 11,209 → 11,495. They include stale placements,
  expired moves and legacy sequence checks. No decode or send failures.
- Worst active hold on the new build occurred on wifi link 2704 in
  case 4, third match, P1 at 352,856 ms. READY transit 224 ms, host
  wait 1,408 ms and delivery 544 ms. Host had the required input at
  all 88 samples, but another board was processing physics at every
  sample. Keep the idle capture guard. The independent set's worst
  case also had physics in progress for 96 of 96 host wait samples.

### Eight players

Separate protocol v2 run with update intervals 33, 7, 16, 32, 17,
4, 10 and 20 ms. Level 5, piece seeds 11953, 183337, 431730. Lossy
and wifi on links 6637, 100452, 731921 and 282901. Driver seed reset
on each rematch. 24 matches per build, including 16 rematches each.
192/192 matching results per build. Active holds over a second fell
15 → 5. All were on wifi. Median 528 → 440 ms, p95 1,088 → 944 ms,
p99 1,312 → 1,152 ms. Maximum rose 1,664 → 1,680 ms. All 174 peer
recoveries completed in the new build. Three host transfers retired at
shutdown before the final ACK. No stranded inputs or timers. This
small test complements the two and four-player trials.

### Recovery during browser play

The new state probe kept the screenshot test's original assertions.
It saw an eligible live guest, one successful request and a 354 ms
freeze. All 32 key checks passed. The previous declined request did
not recur. The cause of that single refusal is unknown.

Repeated the two-browser check with 12 real recovery requests to the
mock host, each immediately followed by a duplicate. All 12 duplicates
were suppressed by the normal cooldown. All 12 accepted recoveries
unfroze the guest, median 326 ms, maximum 643 ms. The two clients
passed 32/32 key probes. No uncaught exceptions or unfinished transfers.
Inspected the list, lobby, start and both guest play captures. The
Forest light and particle effects, next pieces, boards and HUD rendered.
One capture showed a dim opponent and an alive badge after top-outs.
The still cannot establish how long the two visuals differed.
List times in this stress diagnostic were 9,027 and 12,636 ms with
one guest pipeline timeout. This reinforces the high variability of
software graphics. Keep the diagnostic separate from the ABBA pairs.

## Handoff

The [verification checkpoint](https://github.com/olovmelander/serenity-blocks/commit/a95809e59347edd5941c7c3e09b8b160bc6c8f39)
contains the 14 follow-up commits on codex/serenity-latency-2026-12-28.
On 29 December 2026 at 08:50 CET, the fetched origin/main still pointed
to 06a1d343. It was an ancestor of the checkpoint, with no conflicts.
Last verified game code a57a09fcf305d825b926d3844a12f25cc5a40807.
All later commits through this handoff are reports only. Use
`git log -1 --oneline` for the newest checkpoint, `git status --short --branch`
and `git diff --cached` for pending edits. The verification kit includes the final
SHA, a Git bundle based on the published merge, evidence and runnable
scripts. There are no pending edits to game code or failed Git saves.

Use the kit README for setup, working directories and the exact browser
and regression commands. With the candidate and control linked under
both fresh kit copies, run

```bash
QA_CPU=4 bash "$kit/room-pairs.sh"
python3 "$kit/room-report.py"
QA_CPU=4 bash "$kit/eight-seats.sh" fixed
python3 "$kit/eight-report.py"
TEST_CPU_LIST="0 1 2 3" bash "$other/repeat.sh"
python3 "$kit/combined.py" "$other"
```

1. **P1** Verify native Steam with two separate accounts and devices.
   Compare READY send and receipt, host wait and input unlock when
   both sides clear simultaneously. Steamworks.js accepts the send
   type but ignores the logical channel in electron/steam-integration.js.
   Preserve input and idle checks. Investigate long waits on link 2704.
2. **P1** Recheck cold and warm lobby entry on native graphics with
   the same resolution and effects. See [the benchmark guide](docs/NATIVE_BENCH.md)
   and run `node scripts/native-bench.mjs --themes=forest --quality=High --width=1280 --height=720`.
   Inspect the slow frames, one refused request and respawn presentation.
3. **P2** Isolate the existing lint debt separately. No new lint errors,
   no disabled rules and no changes to game speed or visual settings.
