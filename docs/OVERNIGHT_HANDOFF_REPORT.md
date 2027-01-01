# Overnight handoff

## 1 January 2027 · Three.js r188 across the game

### TL;DR

- Three.js 0.188.0 is installed, pinned and running on `codex/three-r188`. All 63 backgrounds reached play on both software backends at one or more quality levels.
- High passed for 63/63 on WebGL2 and 62/63 on WebGPU. **Sunbraid High WebGPU needs a gaming PC.** Both r187 and r188 exceeded the software test budget.
- Six formerly stuck recovery cases now work. Wolfhour sent zero pipeline requests to retired devices in five matched trials, down from 85.
- Two full passes of 34,392 tests, one existing skip each. The production renderer is 89,336 bytes smaller than r187. Rules, presets, shader formulas and artwork were preserved.
- Check Wolfhour returns, recovery, Sunbraid and Electron first. Real frame pacing, GPU memory and driver compatibility remain open. No reverts, push or deployment.

### Before versus after

The overnight window was 2027-01-01T00:58:31+01:00 to 2027-01-01T08:00:00+01:00, Europe/Stockholm. The r187 comparison starts at `7662f6f35586e85da4a6c938457610614717220e`. Overnight work continued from `b873ea5229e261c4a20898cee2145adaa961730f`. Last verified code is `9fb6efcd8126956326b66f7aa1e572d8931b2d04`. Use `git log -1 --oneline` for the final documentation commit.

| Check | Baseline | Completed |
| --- | --- | --- |
| Upgrade tests | 38 focused failures and seven unhandled errors on a plain package swap | 432 focused passes after migration |
| Full suite | 34,334 passed at the initial r188 switch | 34,392 passed, zero failures, one existing Crystal Cave skip on each run across 1,773 files |
| Renderer file | r187 1,677,383 bytes, r188 initially 1,758,370 | 1,588,047 bytes, 438.25 kB gzip. Down 5.3% from r187 |
| Production | r187 build 78 s, entry/main 12/1,250 KiB | Final build 47 s, 2,495 modules, entry/main 12/1,250 KiB. Individual build times under varying load |
| Simulation | Standard and Infinity at seed 8088, 10,800 ticks each, plus a deep cascade | All three digests unchanged. No gameplay or simulation speed changes |
| Native work counts | 128 queue writes for 32 adjacent sparkles, 20,000 distinct integer views in 10,000 paired updates | Four writes at the same byte count, two distinct views, identical values |
| Shader checks | 401 WGSL modules and eight GLSL pairs rejected in the old device-free tests | Zero rejected across 3,276 unique WGSL modules and 1,719 linked GLSL pairs, including extended cases |
| CI lint | 31 errors and 2,772 warnings | At baseline with 31 errors, 2,770 warnings, zero fatal |
| Nightly trend · 2027-01-01 | Three.js r187 → r188 | 63/63 themes at some tier on each backend, 18/18 repeated recoveries, real GPU results pending |

Linux, four cores of CPU quota, Node 24.22.3, npm 11.19.1, Chromium 156.0.8078.79, SwiftShader and Mesa llvmpipe. Each High entry ran in an isolated profile at 512×320 and a 30 FPS cap with movement and drop. The sweeps span the r188 development snapshots. Later fixes received separate tests. The production entry sweep also covered 62 selected Extreme WebGPU and 63 portrait Minimal WebGL2 entries. Sunbraid Extreme was held out. No desktop FPS claim.

### Completed improvements

| Commit and tier | What changed and how it was verified |
| --- | --- |
| `80c95946`, `82e32eed` · preparation | Warmed all three real PMREM passes and drained the shared GPU timer pool on exit. Both versions passed the targeted checks. |
| `b873ea52` · switch | Migrated to the native r188 compile queue, compute work and pass timing. Odyssey binding checks passed on both backends. Two simultaneous compute requests created one pipeline. All 4,096 results matched. |
| `e2428524` · A | Narrowed imports avoid 170,323 bytes of unused code compared with the first switch. One lazy Three.js chunk. 33,858 references checked in 1,217 files with no unresolved bindings. |
| `4456e480`, `a25924f6`, `085619c0` · A | Release spare devices once, avoid starting a renderer during teardown, retry unavailable devices and match r188 features. Four extra shutdown errors fell to zero. Real software-device loss and retry passed. |
| `50333e48`, `8f16aac0` · A | Disposed Infinity skies retained after collection fell from 12 to zero. The last Breathwork renderer was released after clearing the retired bloom material’s pipeline. All 12 worlds drew on both paths. |
| `e16e39c2`, `a2bc9550`, `3e30218c` · A | Late Odyssey icons released all 12 canvases and backends. Startup transitions released their resources and kept the shared intro alive. The optional classic portal now finishes both overlapping requests with no pending frame. |
| `7b202c80` · B | Nimbus Veil, Neon Dusk and Synthwave Sunset recovered on both backends. All six fixed-time images matched byte for byte. All 18 repeated losses recovered with input and state intact on the final build. |
| `b1e282c1`, `900f8e91` · A | Desktop checks now wait for the crossfade and can require a real draw on the exact revision and backend on both visits. Shader fixtures now use the correct coordinates, texture types and backend caches. Negative controls failed as expected. |
| `9fb6efcd` · B | Replaced Wolfhour’s detached compilation with owned warm-up. Five matched High switches through Forest per build. Median pipeline requests 322 → 255, invalid requests 85 → 0. Both builds recorded a draw in 8/10 short observations. Two screenshots matched exactly. |

The final game build also passed 10/10 independent mode entries with the [theme with twin gold towers](../src/themes/theme-registry.js#L318). Both backends handled a Stillfall miss and retry through the next puzzle, two and four local seats, Serenity through Heart Glow and back, and Infinity movement and drop. No missing assets or application errors. All six recovery images matched again. The later lifetime probes released all tracked canvases and backends in twelve cancelled icon starts and collected all twelve retired Infinity skies and Breathwork stages per backend.

### Morning verification checklist

For [PR #583](https://github.com/olovmelander/serenity-blocks/pull/583), use the release commit IDs below. The earlier measurements and timeline refer to the original local checkout.

Allow 15 minutes after installing dependencies. Use a disposable profile, High, native display scale and normal hardware acceleration. Run `npm run dev` and open the printed URL. Use a second tab with `?forceWebGL=1` for fallback checks.

1. **0–3 min · Wolfhour.** Start Single Player with `?wolfhourBaseline=1&wolfhourSeed=11953`. Use the hub to switch Wolfhour → Forest → Wolfhour twice. Try once with immediate departure during loading. Move, rotate and drop. Check for an animated background on return and no requests on a destroyed device. For a new regression, revert `9f4ff1e1` alone.
2. **3–7 min · Recovery.** Visit Nimbus Veil, Neon Dusk and Synthwave Sunset. Resize and return from another app. In the forced WebGL tab, with a disposable round, run the snippet below once per theme if the extension is available. Expect one loss notice, a restored animated scene, the same round and working movement and drop. For a new regression, revert `4c01a588` alone.
3. **7–10 min · Sunbraid.** Start a fresh High game on ordinary WebGPU. Verify the backend with `window.serenityBlocks.themeManager.activeTheme.renderer.backend.isWebGPUBackend`. Expect the road, towers and sky, and a working drop. Repeat on WebGL2. Stop on any device reset. Save console text, resolution, driver and time to first playable frame.
4. **10–13 min · Shared renderers.** Start Infinity and drop a piece, then visit Serenity → Breathwork → Heart Glow → Serenity twice. Check the intro, sky and bloom after going back. In Odyssey try a single map reveal and charm panel, then return. Avoid a full-journey GPU capture.
5. **13–15 min · Controls.** Compare the twin gold towers, Blood Moon and Parhelion on both paths. Check reflections, post effects and moving pieces. Start Black Hole, leave while loading, return and check for errors. Record any stalled background separately from stalled input.

```js
const r = window.serenityBlocks.themeManager.activeTheme.renderer;
const ext = r.backend.gl.getExtension('WEBGL_lose_context');
if (ext) {
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 800);
}
```

### Recommendations and remaining work

1. **Physical GPU coverage.** Run `npm run capture:themes -- --all --backend webgpu --out ../r188-gpu`, then repeat with `--backend webgl2 --out ../r188-gl` in a clean Electron checkout. Verify both visits for all 63 entries. Investigate `src/themes/sunbraid/` on High first. Check one surface at a time. Full Electron and physical device-loss behavior remain unverified.
2. **Wolfhour return and diagnostics.** In `src/themes/wolfhour/wolfhour-theme.js`, the opt-in timer counter depends on consecutive accepted animation callbacks. Both versions missed samples during throttling. Test a cadence based on accepted draws separately from wall-time sampling, reset on true suspension and verify 60/144/240 Hz and capped runs. Keep gameplay scheduling unchanged.
3. **Frame pacing on hardware.** Profile individual compile stalls in `src/rendering/async-render-pipelines.js` with Neon Quarter, Murmuration, Verdant Hills and Thermal Bloom. Follow ADR-0016 with at least five matched runs per version. Compare p95/p99 and visible stalls at the same seed, display, quality, cap and cache state. Consider splitting heavy preparation only if it preserves the first frame and image match.
4. **Long-session ownership.** Trace native memory while alternating the intro, Odyssey icons and Breathwork. JavaScript weak references show emptied renderer shells can live until shared device loss. Verify GPU resources with platform tools before proposing a change. Shared devices must survive the exit of a borrower.
5. **Build hygiene.** The production dependency audit was clean. Both lockfiles produced one high development advisory in `js-yaml@4.3.2`, GHSA-2xrw-5p2q-h55j. Handle separately. Keep the 11 mixed import warnings, oversized chunks and absent Odyssey steady-state baseline visible.

No code reverted. Both independent Tier B reverse patches apply cleanly. For a full r187 comparison use a separate checkout at `a99af958` with its corresponding lockfile. Do not mix the old package with r188 callers. No artwork, quality or gameplay changes are proposed without evidence.

See [the upgrade record](THREE_UPGRADE_R187_TO_R188.md) for exact commands, build inputs, tests and rollback. See [the audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for per-case evidence, controls, failed attempts, browser restart and remaining limits. Evidence includes a local Git bundle and optional external scripts. The cloud restart removed many early temporary images. The counts, logs and rerun comparisons are retained.

### Progress during verification

- 00:58 CET · The renderer switch passed 34,334 tests with one existing skip. The smaller build is undergoing a second full run and fresh-profile gameplay checks.
- 01:08 CET · The smaller renderer at `e2428524` passed 34,335 tests and all 11 initial production entries. Three.js is now 170,323 bytes smaller than the initial switch and 89,336 bytes smaller than r187. No frame-rate claim. Testing all 63 registered themes on both software backends and investigating spare-device retirement.
- 01:29 CET · `4456e480` makes GPU spare retirement safe on failure or repeat shutdown. All 24 outgoing renderers detached in eight browser runs. 12 WebGPU devices released, including seven spares. 34,338 tests passed, one existing skip. The active renderer import check found no missing names. Next up is handling the loop setter on a failed or unused renderer.
- 01:50 CET · `a25924f6` prevents cold or failed renderer shutdown from starting a backend or emitting an extra error. Four browser errors became zero. 34,341 tests passed, one skipped. Verdant Hills passed in isolation. Sunbraid encountered memory pressure in software rendering. A matched r187 check is next.
- 02:31 CET · `085619c0` lets Odyssey and Infinity recover from an unavailable adapter and keeps a lost device out of both caches. Browser feature requests matched r188. 34,346 tests passed, one skip. High passed for 62/63 software WebGPU entries and the first 14 WebGL2 entries. Both releases hit the container limit on Sunbraid. The next fix targets 12 retained Infinity sky controllers after 12 visits.
- 02:48 CET · `50333e48` freed all 12 retired Infinity sky controllers and kept the active fallback and first WebGPU image intact. Sunbraid High passed on Mesa WebGL2 on both releases. All 12 Breathwork worlds drew on both paths. A heap snapshot identified a retained renderer in the shared bloom cleanup.
- 03:06 CET · `8f16aac0` clears the last bloom reference to a retired renderer. Both software backends collected every tracked stage, renderer and canvas after eight visits and a full Breathwork tour. All seven materials were disposed once. 34,350 tests passed with one skip. Next is the Odyssey icon startup race.
- 03:24 CET · `e16e39c2` releases 12/12 late Odyssey icon canvases and backends while retaining the borrowed device. Four screenshots unchanged, 34,352 tests passed with one skip. Six interruptions during play found missing context recovery for Nimbus Veil, Neon Dusk and Synthwave Sunset.
- 03:44 CET · Tier B `7b202c80` restores Nimbus Veil, Neon Dusk and Synthwave Sunset after device or context loss. All six failed cases now recover and accept controls. All six fixed-time images matched byte for byte. Verify on a real device and revert this commit alone for a recovery regression.
- 04:00 CET · Second checkpoint. The startup cleanup has passed 340 focused tests and a live shared-device check. Remaining checks are running. The last verified code commit is `7b202c80`.
- 04:14 CET · `a2bc9550` releases the startup transition's five retired canvases and backends in a five-pass stress check. The intro retained its device and returned successfully in portrait. 34,369 full passes with one skip. Summer's earlier preload timeout passed in isolation.
- 04:32 CET · `3e30218c` resolves overlapping calls in the legacy WebGL portal and frees its meshes. The High production sweep reached play with 63/63 WebGL2 themes and 62/63 WebGPU themes. Sunbraid High WebGPU remains a hardware check. 34,374 tests passed with one skip.
- 04:49 CET · 10/10 mode checks passed across both backends, including Stillfall, Infinity, local controls and Serenity. The new optional capture checks caught both stale builds and a missing draw. The desktop tool now checks cleanup when the transition finishes. Its full verification is running. Last verified game code remains `3e30218c`.
- 05:02 CET · `b1e282c1` adds strict renderer and revision checks to desktop captures. 34,382 tests passed with one skip. All eight additional forced API-unavailability cases played through WebGL2 without an explicit renderer override. Extreme WebGPU and portrait WebGL2 checks are underway.
- 06:02 CET · All 63 themes now have evidence of play on both software paths. Sunbraid passed Minimal on both, High on WebGL2 only. The offline shader fixtures produced 401 invalid WGSL modules and eight invalid GLSL programs despite passing their tests. The corrections are in verification. No change to shader formulas or graphics settings.
- 06:18 CET · `900f8e91` fixes the device-free shader builds. All 3,276 WebGPU modules and 1,719 linked WebGL2 programs passed in Chromium, including Sunbraid shader cases at six tiers. The full suite passed 34,385 tests with one skip. A concurrent build hit the memory limit. The isolated build and artifact checks passed.
- 06:38 CET · Five visits per theme and backend, 54 clean shutdowns and 18 recoveries. A strict hub switch found Wolfhour issuing requests on a destroyed GPU device on r187 and r188. Both isolated images were clean. Investigating the extra scene compiler. Last verified code `900f8e91`.
- 06:58 CET · The temporary machine restarted. Work and logs survived, temporary browser images and shader traces were partly lost. Production rebuilt successfully. The new Wolfhour candidate has no invalid requests in five WebGPU runs. Two of the five return observations missed a draw. Comparing controls before sign-off.
- 07:14 CET · `9fb6efcd` stopped all 85 invalid Wolfhour pipeline requests across five matched switches. Median total requests fell 322 → 255. Both versions showed draws in 8/10 short observations. Two playground images matched exactly. Pre-commit results were 34,392 passes and one skip. Final verification started at 07:13 CET.
- 07:30 CET · A second 34,392 passes and one skip. Build 47 s and post-build checks passed. The shader counts reproduced exactly on the rebuilt fixtures. Both the core-only WebGPU device and Mesa WebGL2 accepted the whole expanded set. The production follow-up is checking the real warm-up, GPU timing and repeated-loss cases.
- 07:57 CET · Final code `9fb6efcd` passed all ten mode entries again with one renderer request per case, zero missing assets and no application errors. The last 18 device/context recoveries and six fixed-image pairs passed. Wolfhour’s optional timer misses samples on throttled draws on both versions. Real hardware sign-off is outstanding. No local work remains beyond packaging and Git verification.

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
