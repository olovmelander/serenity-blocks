# Serenity Blocks cloud reliability report

1 January 2027 · `codex/cloud-reliability-2027-01-01` · local changes only

The branch starts at main `4bc62a7db4e40279456a06d90a22791142801df6`. The previous r188 branch had the same tree. The last tested code commit is `ee8bfced7f0fede2e20b29cdfc17581439990a24`. The following commit contains this report. Nothing was pushed, merged or deployed.

## What players should notice

- Eight-player rooms on a congested host should see fewer long interruptions during recovery. The tradeoff is less frequent intermediate opponent updates during sustained pressure. Four-player behavior stayed unchanged in the measured runs.
- Infinity spends less CPU time finding the top of a tall board. The game uses the same fixed ticks and simulation rules.
- Slow graphics initialization can no longer turn off startup recovery before the title accepts input. A browser that denies GPU access can reach the menu via WebGL.
- Stillfall loads its controls on entry. Progress remains available to menus and survives a full reload. Odyssey protects more damaged records before repairing them.
- No new dependencies, rendering settings, themes, shader changes, assets, scoring rules or input timings. The browser probes used temporary profiles.

## Implementation and evidence

| Area | Local commit | Change and regression evidence |
| --- | --- | --- |
| Multiplayer recovery | `9e94d72f` | `ffa/snapshot-pressure.js` keeps one intermediate board per keyframe in a pressured full room until a majority catches up. Seven cadence cases cover four, seven and eight seats, stale receipts, rematch, migration and stronger pressure. 637 related tests passed. |
| CPU and allocation | `11740c80` | `steam-networking.js` evicts individual byte samples without a temporary list. After 2,400 warm-up packets, 10,000 synthetic packets produced 30,000 then zero splice results. Sort calls per metrics read fell from 10 to 8. Telemetry matched exactly. |
| Long sessions | `9393f62e`, `5ccfc6f8` | The sound manager removes device listeners from their original targets, even after a target change. In 100 simulated failures disposing the intro's post-processing, remaining owned resources each received all 100 cleanup calls. |
| Save safety | `a265d25f` | `OdysseyStateManager` now recognizes damaged optional clear fields, stats, onboarding and charm containers before a write. Keeps the original in the existing backup path or blocks replacement on backup failure. Sparse reloads start with fresh stats. 421 related checks passed. |
| Startup and loading | `d3113b9b`, `ee8bfced` | Split `stillfall-saves.js` from the puzzle HUD, prepare the HUD alongside the mode import and allow retry. `main.js` now waits for both title input listeners and the end of the interaction lock before treating startup as interactive. |
| Three.js r188 | `5ccfc6f8`, `3442f30f`, `377c5c17`, `0a125c48` | Retire a timed-out intro before it can build a second world. Recheck device ownership after waiting. In a race for one spare, 100 pending deadline timers fell to zero, with one handout. Shared guarded GPU access covers startup, warm-up, Breathwork, Infinity Ascent and Odyssey charm icons. |
| Simulation | `d5d48dd1` | `infinity-simulation-maintenance.js` reuses a settled top only for a matching clean grid, mask identity and board version. Dirty, incomplete and in-physics grids take the existing scan. A probe of row 512 across 240 clean ticks fell from 240 cell reads to one. |
| Audio and input | `9393f62e`, `4f82955c` | A denied media device getter no longer blocks focus recovery. Gamepad polling survives a failed action while preserving the original exception, stop and restart behavior. 349 related controller, keyboard and audio tests passed. |
| Architecture | `d911349f` | Type-checked Stillfall storage and GPU warm-up. Tracked TS-check coverage rose from 261 to 265 files, including one previously unrecorded opt-in that the ratchet now protects. Tightened the main file limit from 5,070 to 5,059. |
| Regression testing | All 13 code commits | Added focused failure, ownership, replay and lifecycle checks inside the existing unit suite. The companion archive contains the additional simulation and browser harnesses. |

## Online measurements

One build on each side played the same 204 simulated two-minute matches across 68 link and protocol configurations, with 136 rematches. The tests use the real match logic and a simulated FIFO upload queue, v1/v2 protocols, 16 ms frames, 80–240 ms one-way delay, 8% loss, 5% three-packet bursts, 2% duplicates and 15% reordering. The Electron variant uses its 1,200-byte packet promotion rule. These are scripted tests, with some reused link seeds. A hold counts an interruption to a player's input during resynchronization. Multiple holds can happen in one match.

| Panel | Games per version | Holds over 1 s | Cumulative held time | p95 hold | Rejected late movements |
| --- | ---: | ---: | ---: | ---: | ---: |
| 768 kbps | 120 | 76 → 18 | 509.488 → 378.144 s | 1,120 → 864 ms | 4,055 → 3,547 |
| 768 kbps with Electron packet rules | 66 | 19 → 16 | 275.712 → 250.176 s | 944 → 880 ms | 1,923 → 1,763 |
| 2 Mbps control | 18 | 1 → 1 | 60.800 → 60.800 s | 752 → 752 ms | 399 → 399 |
| Combined | 204 | 96 → 35 | 846.000 → 689.120 s | 1,056 → 864 ms | 6,377 → 5,709 |

- In 174 eight-player games the over-one-second count fell from 86 to 25. All metrics in the 30 four-player games matched, including 10 such holds and the 1,504 ms maximum. Each version had 1,512/1,512 result views in agreement. No simulated send or decode failures or active resources at shutdown. All 20 winner partition cases passed, plus 229 migration, refresh and burst tests per protocol.
- For the 120-game panel, mean queue wait fell from 82.1 to 42.62 ms. Opponent boards were fresher on average (391.4 to 362.2 ms), but the average per-profile p95 update gap grew from 339.6 to 372 ms. Gaps over half a second increased from 11,959 to 13,952. Test opponent motion before release.
- The first 72 games helped choose the change. On the other 48 games, holds over one second fell from 29 to 15. Two earlier pacing strategies were discarded after increasing waiting or late inputs. The first 18 Electron-rule matches regressed from zero to four long holds. The other 48 improved from 19 to 12. The combined figures do not predict a live Steam failure rate.
- Both versions reached **2,592 ms** on eight-seat seed `829900581`, v1, round 1, P6, starting at 10,312 ms. The host queued the recovery packet for 1,630 ms, including 721 ms of reliable boards and 677 ms of fast boards, before the new recovery pacing could help. Next investigate the initial upload burst and ordered delivery. Keep keyframes and attack ordering intact.
- Separately, on eight seats with link 1187433563, six old-host/new-guest and six new-host/old-guest matches exactly matched their respective host version’s uniform results. All 96 views agreed. These 12 mixed-version matches are outside the 204 per side.

## Engine and loading measurements

Node 24.22.3 on Linux, AMD EPYC 9V45 host, four CPUs of quota, 16 GiB memory limit. Five alternating pairs on CPU 4 with the same seed 8088, 10,800 fixed ticks per mode and the existing cascade benchmark. Values are medians across the five runs. These are CPU timings in microseconds per operation. They do not predict rendered FPS.

| Workload | Median before → after | p99 before → after | GC events before → after |
| --- | ---: | ---: | ---: |
| Infinity, 1,000 rows | 6.480 → 1.432 | 71.978 → 65.588 | 5 → 5 |
| Standard | 1.061 → 1.031 | 4.707 → 4.266 | 4 → 4 |
| Cascade, 995 gravity steps | 570.300 → 552.995 | 1,548.500 → 1,730.271 | 4 → 4 |

Infinity median CPU time fell by 77.9%. Its run ranges were 6.369–6.650 and 1.402–1.453 µs. Infinity retained heap was 258,856 and 257,872 bytes. Other timing and heap differences were small or within variation. One post-change cascade p99 reached 16,328.595 µs. No tail latency or memory improvement claimed.

The full-state hashes for Standard, Infinity and the cascade matched the original at 60, 144, 240 Hz and irregular rendering intervals where applicable. A second comparison varied the bag seed 32 times on 1,000-row Infinity boards. All digest comparisons matched over 1,382,400 ticks and 11,648 locks per version across the four schedules.

The Vite production entry closure stayed at 12 KB. The main static closure shrank from 1,250 to 1,235 KB. The main file fell from 1,257,747 to 1,241,928 bytes. The separately loaded HUD is 16,969 bytes. The shared Three.js file retained the same hash. Build times were 55.11 s and 89 s with different concurrent workloads. These single runs are unsuitable for speed comparisons. Vite still warns about mixed imports and large chunks, especially Shifting Sands and the Odyssey reveal.

## Verification

- **34,446 passed, zero failed, one existing skip in 1,774 files.** The previous release reported 34,392 passes. The final run on `ee8bfced` used three non-overlapping groups of 1, 77 and 34,368 passes. The initial concurrent run timed out on the 30-second source-contract scan. With the original limit and no competing work, that test finished in 7.22 seconds. The existing skip is Crystal Cave’s High-only lighting check at Minimal. It passed at High. No test limits or rules were relaxed.
- TypeScript, coverage ratchet, CI lint, architecture, import boundaries, theme lifecycle, release checks, replay, production build, boot closure, IP string and Pages artifact checks passed. CI lint accepted the same 31 errors and 2,770 warnings as the release baseline. The r188 audit checked 416 API names. The performance budget self-tests passed. Odyssey's hardware budget comparison skipped because it has no committed steady-state captures.
- The build wrapper returned a nonzero shell status after printing success. Each post-build command was rerun on the same files with an explicit exit check. All three returned zero. The artifact includes the same opponent-movement page copied by CI.
- Chromium 156 software rendering, 740 × 462, disposable profiles and local production files. The game probes used the twin gold towers theme (`src/themes/theme-registry.js:318–320`) on High at a test cap of 30. The intro uses First Light. The early test reported interactive with zero attached canvases. The same test now finds one canvas, releases the late device exactly once and reaches the menu on Enter. Denying GPU access also reached the menu through WebGL2.
- Stillfall requested zero HUD chunks before play and one on entry. After movement, a failed drop, retry, rotation, solve and advance, a full page reload restored `second-wave` with `first-fall` saved. The offline upload warning is expected. An initial test assumed all Stillfall UI files could be deferred. The menu uses the shared shape outlines, so the final graph check explicitly keeps those and excludes puzzle controls. The initial QA counter counted two page loads together. Per-page checks confirmed one identical renderer request on each page.
- Standard, Infinity, Serenity with Breathwork and four-player local versus also passed. The first local run under heavy CPU load had three failed checks. Both human pieces naturally locked between probes. The identical run in isolation passed movement, input separation, both hard drops and two active bots. One simulated clock rebase remained. The WebGL driver reported queue pressure in Infinity. These runs exercise behavior and cannot measure desktop smoothness.

Run the following from the repository root with its existing dependencies. The archive README provides the full pressure matrices, mixed-version and Playwright commands, screenshots and saved measurements.

```bash
npm run typecheck
npm run lint:ci
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
node .claude/skills/webgpu-threejs-tsl/scripts/audit.mjs
npm run perf:budgets:gate
npm run check:release-gates
slow=(tests/unit/{high-coast-prepared-session,painted-ages-prepared-session,rainbow-terraces-theme}.test.js)
scan=tests/unit/protocol-wire-source-contract.test.js
npm test -- --no-cache --maxWorkers=1 "$scan"
npm test -- --no-cache --maxWorkers=1 "${slow[@]}"
npm test -- --no-cache --maxWorkers=3 --exclude="$scan" --exclude="${slow[0]}" --exclude="${slow[1]}" --exclude="${slow[2]}"
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
taskset -c 4 node --single-threaded --expose-gc scripts/bench-offline-simulation.mjs
npm run build
mkdir -p dist/playtests
git show HEAD:reports/gravity-bot-rebuild/blind-review.html >dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
```

## Next checks on real hardware

1. **Three minutes.** Launch normally and with `?forceWebGL=1`. Wait for the title, press Enter, select the theme with twin gold towers over black water on High, return to the menu and repeat. Check for blank frames, duplicate audio and missing input.
2. **Four minutes.** Use Stillfall, then Infinity, then Serenity. Try one theme switch while playing, switch audio output, unplug and reconnect a controller, refocus and return to the menu. Check the saved puzzle and controls.
3. **Eight minutes with peers ready.** Use a real Steam host and guests, ideally eight seats. Test poor upload, simultaneous attacks, a rematch and a host exit. Compare board motion, hold times and winners. If intermediate updates look worse, isolate `9e94d72f` in a review branch before release.
4. Separately capture GPU timing, frame pacing, memory across many theme switches and a packaged Electron run on a gaming PC. Live Steam, physical devices, real GPU disposal and high-refresh performance remain unverified.
