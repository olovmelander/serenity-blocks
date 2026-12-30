# Autonomous optimization audit

- Session start 2026-12-29T23:52:20+01:00 Europe/Stockholm
- Fixed deadline 2026-12-30T09:00:00+01:00 Europe/Stockholm
- Current phase 3, implementation
- Current item Checkpoint 6 · all code verified
- Last verified code commit cf5142c3
- Next action Refresh handoff, confirm offline controls and count remaining rendering resources. Start final verification no later than 08:15.
- Remaining time 0h 55m 57s at 2026-12-30T08:04:03+01:00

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
