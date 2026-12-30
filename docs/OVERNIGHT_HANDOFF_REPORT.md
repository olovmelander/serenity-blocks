# Overnight handoff

## 30 December 2026 · Post-merge performance and stability

### TL;DR

- Rapidly reselecting Standard, Infinity or Stillfall no longer lets an old session close the new board. Reconnecting an identical controller no longer repeats an old press or steals a seat.
- On a dense synthetic 1,000-row board, matching falling pieces to their previous cells took 2.122 → 0.426 ms, down 80%. This measures one CPU task. Desktop FPS remains unverified.
- The main script is 49.22 kB smaller than the first local build. Verify the first Stillfall opening on hardware.
- Packet output matched after removing 3,543,565 redundant piece copies in the network replay. Long recovery waits remain.
- All 33,958 executed tests passed, with three existing skips. No changes reverted. Local branch `codex/serenity-smoothness-2026-12-30` from `a99af958`. The live site and main are unchanged.

### Before versus after

The first local gate included the two new A1 tests. The release before this work had passed 33,920 with three skips in its own CI. See the [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for all commands, controls and earlier results.

| Measure | First local gate | Final |
| --- | ---: | ---: |
| Vitest passes / failures / skips | 33,922 / 0 / 3 | 33,958 / 0 / 3 |
| Typechecked files with pragmas / import boundary violations | 255 / 0 | 257 / 0 |
| ESLint errors / warnings / fatal | 56 / 2,773 / 0 | 31 / 2,773 / 0 |
| Vite seconds / transformed modules | 69 / 2,486 | 69 / 2,489 |
| Entry / main static closure, KB | 12 / 1,298 | 12 / 1,249 |
| Main JS / gzip, kB | 1,305.95 / 388.33 | 1,256.73 / 376.34 |
| Mixed import warnings / chunks over 1,700 kB | 11 / 2 | 11 / 2 |
| Stale focus timers after 500 openings then close | 500 | 0 |
| Failed sound starts still retained after 2,000 tries | 2,000 | 0 |

The main script shrank 3.8% overall, saving 11.99 kB compressed. The separate puzzle chunk is 57.64 kB, 14.77 kB gzip. This shifts work to Stillfall. A repeat build took 70 s and listed identical output files and sizes. Build durations are individual observations. Shifting Sands and the Odyssey reveal remain large at 1,971.19 and 2,295.30 kB. The budget checker validated its own rules and skipped comparison because no idle baseline is committed.

| Workload | Median µs | p99 µs | GC events |
| --- | ---: | ---: | ---: |
| Landing, 24 rows, 32 pieces | 22.81 → 5.34 | 141.76 → 59.23 | 65 → 13 |
| Landing, 1,000 rows, 32 pieces | 48.06 → 16.28 | 221.95 → 108.73 | 66 → 10 |
| Landing, 1,000 rows, 1,920 pieces | 2,122.40 → 425.54 | 5,655.08 → 1,639.96 | 22 → 18 |
| Standard, 10,800 ticks | 1.132 → 1.122 | 9.454 → 5.688 | 4 → 4 |
| Infinity, 10,800 ticks at 1,000 rows | 6.870 → 6.810 | 98.156 → 88.742 | 5 → 5 |
| Cascade, 200 runs | 662.245 → 626.201 | 2,645.983 → 1,960.644 | 4 → 4 |

Final paired run against a99af958, Node 24.22.3 on Linux x64, AMD EPYC 9V45, four-CPU quota. Seven alternating pairs pinned to CPU 1, full warm-up, single-threaded Node, explicit GC. The three landing medians fell 76.6%, 66.1% and 80.0%. Simulation median changes were below 10% and within noise. Cloud tail timings varied widely. No claim about desktop FPS or GPU time.

**Trend since the merged overnight release.** 38 more passing tests, the same three skips, 25 fewer lint errors and two more files under TypeScript checks.

### Completed improvements

| Commit | Tier | Verified change |
| --- | --- | --- |
| e7c8b7f7 | A | Phaser landing lookup avoids transient strings and coordinate arrays. 38,796 distances and 11,000 effect observations matched. |
| 9df5020c | A | Joined outstanding local board teardown. Three reproducible selection failures fixed. 1,503 starts, 1,002 restarts and 500 switches completed. |
| 0af0b360 | A | Menu focus callbacks went from 500 to one to zero at close. Released the Settings cooldown on destruction. |
| 005a9822 | A | Partial Web Audio setup now releases only failed voices. Fault injection recorded 4,000 disconnects and no retained failed voices. |
| 18eee027 | B | Split Stillfall metadata from playable definitions. Matched 138 puzzle IDs, 12 tiers and Records at 139 solve prefixes. Independent rollback passed typecheck and 88 tests. |
| 73cbb0c8 | A | Binary broadcasts skip a redundant board copy. 85,346 encoded bodies matched byte for byte. Forced JSON fallback retains full boards. |
| fcf01b50 | A | Removed unused browser caches and three eager utility instances after a reference check. Preserved the used throttle and monitoring implementation. |
| 60b1b3ae | A | Controller replacement now releases repeats and latches held controls. Three reproduced failures fixed. 500 player-two reconnects kept the right seat. |
| 2ac8bd92 | A | Retired consumed Phaser frame handles, including zero. Six existing motion digests unchanged. |
| cea45660 | A | Cursor callback identities dropped from 241 to one for 240 samples. Prevented a duplicate frame on wrapped IDs. |
| 5421e829 | A | Repeat tests protect setup and teardown. Each tracked resource released 1,000 times for 1,000 starts with real Three objects and a stub renderer. |
| 28d37092 | A | WebGL helpers share pending loads, reject stale completion and free failed handles. Five failure cases fixed and six fake-GL tests passed. |
| 3c781b72 | A | Made navigation, number conversion and expression order explicit. CPU outputs matched. Lowered the lint ceiling by 25 across this branch. |

### What remains slow

- All 20 partition cases agreed on winners. Both protocols passed 84 migration checks each. All 96 views agreed over 24 simulated impaired matches, including 16 rematches. The change reduces packet creation work. Transfer time and rejection counts were unchanged.
- Under 2 Mbps, 80–240 ms latency and loss, the default four-player 992 ms pause included 535 ms waiting for an earlier reliable keyframe. The 1,008 ms duel pause included two repair retries and zero queued time for that repair. Optional V2 reached 1,104 ms with eight players. No live Steam run.
- Of the 369 V1 rejections, the host had already left the requested placement at first reliable send for 121, and by the last send for 132. V2 recorded 104 and 107 respectively out of 370. Running a rejected command against another piece would break the rules. No timing, placement or authority changes.

### Morning verification on a gaming PC · 14 minutes

1. **4 min, Stillfall.** Use a disposable profile. Cold launch on High, visit Records, open Stillfall → First light and solve the opener. Return to Records, leave and reenter twice. Check for an empty board, first-load delay, progress loss or style changes. If this regresses, test `git revert 18eee027` on a separate local review branch.
2. **3 min, modes.** Choose High Coast. Quickly restart Standard, Infinity and Stillfall while exiting each. Trigger a multi-row clear, pause and resume. Expect one responsive board and unchanged landing effects.
3. **3 min, local versus.** Disconnect player two with a direction and drop held. Reconnect an identical device at the same index. Release and press once. Expect no unintended drop, stuck repeat or seat transfer. Open and dismiss Settings rapidly and check focus.
4. **2 min, audio.** In Serenity start Breathwork, switch away, resume, return to Standard. Check uninterrupted music, one cue per action and no ghost voices.
5. **2 min, frame delivery.** On High at native resolution record a fixed busy board and a theme change. Record GPU, resolution, refresh rate, frame cap, p95/p99 frame times and slow frames. A short run can flag a regression. Use matched repeated runs for performance claims.

### Recommendations and remaining work

1. **Recovery.** In `src/core/steam/steam-networking.js` and `src/core/multiplayer/ffa/`, trace real send, resend and delivery times on two PCs, then on four clients. Retest the same seeds after any change. Logical channel numbers alone cannot split a single Steam transport. Require stable delta baselines, rematches, migrations and winner agreement.
2. **Frame pacing, Tier C.** Profile `src/rendering/phaser/shared-effects.js` and the renderer on real High Coast cascades at 144 and 240 Hz. Compare identical inputs, five captures each and actual slow-frame counts before touching effects.
3. **Loading.** Compare five cold and warm starts for `src/core/game-modes/StillfallMode.js`. If a hitch is visible, consider prefetch on deliberate mode focus. Measure the extra startup work and ensure retry after an interrupted load.
4. **Resources, Tier C.** In `src/themes/base-theme.js` audit actual shared versus owned renderer lifetimes. Alternate High Coast and Painted Ages 20 times on hardware. Track texture counts and device loss. Never dispose a shared renderer from an individual theme.
5. **Build and lint.** Run the native Electron release and hardware budget capture on a prepared PC. The offline Electron executable is absent here. Review remaining errors in grouped utilities and rendering with mandatory visual checks before touching theme or Odyssey files.

No gameplay or display settings were changed. No physical GPU, sound output, Steam relay, controller hardware, native package or fresh deployment was verified. The simulated audio and renderer counts establish ownership only. For recovery use the local Git history, the [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) and the incremental bundle supplied with this session.

---

## 30 December 2026 · Single-player and local modes

### TL;DR

- 21 independent improvements are committed locally. The full suite passed with 88 more passing tests and the same three skips.
- Infinity’s simulated 1,000-row tick cost fell 56%. Cascades create fewer cells and trigger fewer collections. Desktop FPS remains unmeasured.
- Odyssey protects partially readable progress. Stillfall and Breathwork retry saves after temporary storage failures.
- Interrupted input, narration, desktop recovery and repeated restarts now release stale work.
- Check the first Odyssey launch and rapid pause/restart on a gaming PC first. Both Tier B rollbacks passed independent build and test checks. No changes reverted.

### Before versus after

Linux x64 cloud CPU, Node 24.22.3, Vitest 4.1.12, Vite 7.3.8. Source comparison from 5f7c1100 to 865e9ae8. Same software and CPU affinity on both sides. No graphics, display, controller or sound hardware measurements.

| Check | Start | Final |
| --- | ---: | ---: |
| Full suite, passed / failed / skipped | 33,832 / 0 / 3 | 33,920 / 0 / 3 |
| Test files / wall seconds | 1,753 / 1,029 | 1,759 / 1,023 |
| CI lint errors / warnings / fatal | 56 / 2,773 / 0 | 56 / 2,773 / 0 |
| TypeScript pragmas / boundary violations | 255 / 0 | 255 / 0 |
| Build seconds / modules | 62 / 2,485 | 62 / 2,486 |
| Static entry / main closure in KB | 12 / 1,402 | 12 / 1,297 |
| Main JS / gzip in kB | 1,413.40 / 406.64 | 1,305.85 / 388.30 |
| Odyssey gameplay reveal / Shifting Sands in kB | 2,274.09 / 1,971.19 | 2,295.31 / 1,971.19 |
| Mixed import warnings / chunks over 1,700 kB | 12 / 2 | 11 / 2 |
| Distribution bytes with Pages study | 614,888,646 | 614,891,982 |

Startup loads 107.55 kB less main JS, down 7.6%. Some work moved to the first Odyssey launch. The overall artifact grew by 3,336 bytes. The table uses the full gate runs. A repeat build took 81 seconds with identical emitted asset names and sizes. Build times are observations only. Typecheck, ratchets, fitness, theme lifecycle, boundaries, release checks, budget tool, production build, boot, IP strings and Pages validation all passed at the recorded thresholds. Hardware performance budgets have no committed steady-state baseline. Two older Three cases and one Crystal Cave shader case remain skipped.

| CPU workload | Median µs | p99 µs | GC events |
| --- | ---: | ---: | ---: |
| Standard, 10,800 ticks | 1.041 → 1.042 | 4.096 → 4.417 | 4 → 4 |
| Infinity, 10,800 ticks at 1,000 rows | 14.562 → 6.470 | 83.394 → 69.734 | 5 → 5 |
| Cascade, 200 solves with a 995-step fall | 666.561 → 530.218 | 1,810.891 → 1,389.355 | 53 → 4 |

Eleven alternating pairs, seed 8088, one warm workload, single Node thread with forced GC. Infinity median and p99 fell 55.6% and 16.4%. Standard timing is noise. Cascade timing ranges overlap, so the reliable gains are fewer allocations and GC events. See the [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for all ranges, retained heap and commands.

**Night-over-night trend**

| Night ending | Passed | Failures | Main closure KB | Infinity median µs | Cascade GC | Tier B |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-30 | 33,920 | 0 | 1,297 | 6.470 | 4 | 2 |

### Completed improvements

Each row passed targeted regressions, full tests and offline build gates. A means automated evidence. B also requires the local checks below. The audit uses matching IDs.

| ID | Commit | Tier | Player impact and evidence |
| --- | --- | --- | --- |
| N01 | a74614cc | A | Odyssey saves the original before partial recovery. Five failing cases fixed. Failed backup blocks autosave. |
| N02 | 1849e497 | A | Gamepads recover after denied reads, focus loss and retry. Four faults reproduced and fixed. |
| N03 | 150cb614 | A | Failed Breathwork chimes leave zero voices or subscriptions, down from 2,000 each. All 24,000 normal nodes explicitly disconnected in stubs. |
| N04 | 33203336 | A | Infinity reads the empty prefix once per tick instead of twice. Added a portable seeded benchmark. |
| N05 | cebd7c38 | A | Four falling blocks used 4 cell objects instead of 3,992. Matched 337,652 randomized gravity snapshots. |
| N06 | 369a6f7a | A | Stable solo and local Last Standing tower scans fell from 241 to 1. Four 1,000-row camera updates fell from 11.677 to 0.561 µs in nine pairs. |
| N07 | 0e3c25cb | A | Breathwork retries unsaved practice without duplicate credit. Five storage faults covered. |
| N08 | b8edcc18 | A | Stillfall retries a solve on transition or exit. Records can see the pending solve. Six failures fixed. |
| N09 | 3c5d27ba | A | Serenity Hub keeps hidden bookmarks and recent edits from other tabs. Six failure cases fixed. |
| N10 | 787d118d | B | Menu, Records and collections use metadata for 60 orbs without constructing playable levels at startup. All identities and eight chapters matched. |
| N11 | 42e5e96b | A | Late voice callbacks cannot stop resumed narration or erase a stall deadline. Four failures fixed. |
| N12 | a7f47e7b | A | Desktop recovery dialogs and scheduled reloads cannot affect a replacement window. Nine VM tests. |
| N13 | c09bc9a3 | A | Phaser retired all 96,000 legitimate emitters. Pending timers fell from 28,000 to zero across 2,000 burst cleanups. |
| N14 | 9a075803 | A | Offline board checks now digest actual Phaser commands. All 12 previously empty traces became meaningful. |
| N15 | 6dc0e1b1 | A | Four local seats over 180 s at 240 Hz reused one tick options object instead of 43,200. Median GC count 29 → 23. |
| N16 | 6080728b | A | Held keys and pads stop retaining retired boards. Forced GC retained 0 of 128 old keyboard-controlled grids versus 128 before. |
| N17 | f1a17dd8 | A | Keyboard focus stays inside Records and skips unavailable controls after Settings. Four failures fixed. |
| N18 | c4fa978d | A | 200 Phaser restarts left no stacked destroy listeners, down from 200. A failed renderer start can retry. |
| N19 | 56a39136 | A | Media preload errors no longer occupy queue slots. Eight cancelled requests settled despite failed resets. |
| N20 | cf5142c3 | B | Synchronous restarts leave one timer and one draw request. Across 12,000 normal frames at 240 Hz, distinct draw callbacks fell from 12,001 to 1. |
| N21 | 865e9ae8 | A | A zero frame handle now cancels correctly. Two layers queue one draw and external takeover leaves none. |

### Coverage

- Standard/Journey, Infinity and four-seat local play ran seeded inputs. Canonical playback matched across all 220 cadence comparisons and both revisions. A one-hour simulated Infinity session reached 216,000 ticks. Nine deep wells per revision reached 1,000 rows. Local team, bot, input, progression, camera and end-condition checks ran through Vitest.
- Odyssey data, fixed modes, accessibility, Stillfall, Serenity and Breathwork ran through fixtures and unit tests. Phaser command streams matched over 21,312 frames. Three r187 object disposal, 125 simulated WebGL recoveries and Phaser shutdown used real classes with stub devices. Native Electron behavior was simulated in a VM.
- Two shuffled offline passes each reported 7,638 tests across 515 files. One earlier full run lost a worker. That test passed alone, then four consecutive full runs succeeded. No new skips. Online code was outside scope. No change to gameplay rules, shaders, assets, quality settings, dependencies or lockfiles.

### Morning verification checklist · 14 minutes

Use a disposable profile on a high-refresh PC with High quality. Record the original frame cap before switching it for the loop test.

1. **3 minutes, 787d118d.** Cold boot Forest, highlight Odyssey, open Records and a locked world, then enter and leave the map twice. Check chapter names, stars and rewards against the board, and watch for a first-entry hitch. If this regresses, use `git revert 787d118d`.
2. **4 minutes, cf5142c3.** Play Standard with Forest, pause and resume ten times, then restart five times. Try an Odyssey rival duel at display refresh and above it. Watch for double drops, motion jumps or a stalled first frame. Restore the cap. If this regresses, use `git revert cf5142c3`.
3. **3 minutes.** Play Infinity and local Last Standing on Wolfhour. Clear lines, resize, toggle fullscreen and switch to Forest during effects. Check the tower, minimap, background motion, stable zoom and absence of late bursts.
4. **2 minutes.** Hold left, switch windows, release, reconnect a pad and return. Check one movement per press. In Records, use Tab and Shift+Tab around the active tab and Close. Return from Settings.
5. **2 minutes.** Pause and resume a spoken Breathwork line, mute and unmute, then exit. Music should recover. Reopen a Serenity favorite and check a Stillfall clear in Records after relaunch.

### Recommendations

- **Tier C.** Profile first-entry pipeline creation in `src/rendering/odyssey/OdysseyBoardController.js` and `src/rendering/async-render-pipelines.js`. Compare five matched cold and warm runs with identical hardware, saves and settings. Explore staging only measured blocking work during the loading mask. Verify screenshots and WebGPU console before any visual change. Risks include compile stalls, memory spikes and incorrect render-target bindings.
- **Tier C.** Profile `SharedEffects._armSettle` in `src/rendering/phaser/shared-effects.js` on a 1,000-row clear. Consider indexing only occupied cells if the scan dominates. Compare landing order and captured frames on overhangs and multi-wave cascades. Missing off-screen landings would change feedback.
- **UX proposals only.** Consider a pending-save indicator in `src/ui/stillfall/stillfall-hud.js` and a recoverable-save action in `src/ui/odyssey/odyssey-save-notice.js`. Test with quota denial, restoration and reload in a disposable profile. Avoid repeated alerts or overwriting newer saves.

### Remaining work in priority order

1. Smoke-test both Tier B changes. Their reverse patches applied cleanly in checks and each independently rolled-back source copy passed typecheck, 385 focused tests, replay hashes and a production build.
2. Establish real frame pacing, GPU timing and memory baselines. No 130–240 FPS claim. Keep the two large chunks under review. On a prepared PC use `npm run perf:odyssey:baseline -- --committed --tag gaming-pc --caches cold --scenario idle` and repeat with `--caches warm`.
3. Exercise real controller hotplug, audio device loss and browser focus. Persistent storage denial through exit can still lose in-memory retries. Simultaneous tab writes are not atomic.
4. Validate native packaged Electron recovery and quit. Electron and builder caches were absent. On a configured Windows PC run `npm run build:win` and `npm run validate:windows:menu` with a disposable profile. Release checks warn about the missing production AppID and privacy contact.
5. Keep fixed ticks paired with fixed clear processing. A deliberately mixed diagnostic diverged at different refresh rates on both versions. The game already pairs these clocks. The audit includes a standalone reproducer. No timing changes proposed for normal play.

### Repository and recovery

The session started 2026-12-29 at 23:52:20 CET with a fixed deadline of 2026-12-30 at 09:00 CET. Starting branch `codex/serenity-performance-2026-12-29` was clean. Starting SHA `5f7c11007facb2071fcbe716e098465e3f1e236d`. Last verified code `865e9ae8479b08c6222d7e0a5394c39eee28ad8a`. All work local. Use `git log -1 --oneline` for the final report commit and `git status --short --branch` before resuming. No WIP or code rollback is pending.
