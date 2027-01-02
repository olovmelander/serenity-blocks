# Overnight handoff

## 2 January 2027 · Multiplayer and whole-game stability

### TL;DR

- Across 414 simulated matches, pauses over one second **fell from 57 to 40**. Players spent 71.8 fewer seconds waiting in total. Four-player results varied. Hold a release decision for live playtests.
- Dense 1,000-row Infinity locks took **17.9% less time in the CPU benchmark** at the median. Matching simulation and draw-command hashes held. Hardware frame pacing is unverified.
- Local versus now waits for old boards to close. Breathwork resumes correctly and protects existing history. Controller discovery retries on focus. Music has a fallback when analysis fails.
- **34,753 tests passed, one existing skip.** An unchanged Rainbark timing test failed on one run and passed on repeat. No limits changed.
- Test physical audio first, then controller focus and four-player recovery. No committed reverts, pushes or deployment.

### Before versus after

Linux cloud worker, Node 24.22.3, four CPUs of quota, 16 GiB RAM. Started 1 Jan at 22:36:26 CET, deadline 2 Jan at 08:00 CET, Europe/Stockholm. Compared the incoming branch with the frozen source through `f9ffb76e`. All results below were measured in this session.

| Check | Start | Retained source | Meaning |
|---|---:|---:|---|
| Unique passing tests / skips | 34,611 / 1 | 34,753 / 1 | +142 passes. Four baseline files needed a quiet rerun. |
| Type-checked files / source lint errors / warnings | 265 / 31 / 2,770 | 266 / 31 / 2,770 | Lint is at the accepted project baseline. Three architecture limits tightened. |
| Dependency graph modules / edges | 2,695 / 10,244 | 2,696 / 10,246 | No boundary violations. |
| Vite build | 156 s under load, 54.13 s isolated | 59.26 s, 56.00 s repeat | Insufficient pairs for a speed claim. |
| Entry / main static closure | 12 / 1,235 KB | 12 / 1,237 KB | Main JS 1,241,928 → 1,244,128 B. Stillfall HUD 16,969 B. |
| 1,000 rows, 1,920 fragments, median / p99 | 137.00 / 378.56 µs | 112.52 / 232.72 µs | No-clear locks, 1,600 measured per run. GC events 49 → 35. |
| 1,000 rows, 960 fragments, median | 88.96 µs | 78.57 µs | 3,200 measured locks per run. |
| Standard, median / p99 tick | 1.031 / 3.735 µs | 1.021 / 3.616 µs | No material change. |
| Infinity, median / p99 tick | 1.402 / 62.353 µs | 1.412 / 54.531 µs | Only p99 cleared the noise rule. |
| 200 cascades, median / p99 | 519.99 / 1,605.51 µs | 516.54 / 1,118.62 µs | Ranges overlap. Allocation including the harness 34.52 → 32.57 MB. GC counts 4 → 7 at defaults, 8 → 7 at equal capacity. |

Each CPU comparison alternated two versions across five pairs of fresh processes on one CPU. Treat changes under 10% or with overlapping ranges as noise. Tripling samples confirmed dense Infinity median 138.81 → 116.37 µs (−16.2%). The 24-row p99 slowdown reversed. At 960 fragments the longer p99 moved the other way, 250.56 → 589.02 µs with overlapping ranges. With 4 and 8 MiB V8 semi-space controls the difference was under 3%. The 1,920-fragment median improved 11.5–15.5% in those controls. No runtime flags changed.

The initial two-seat p99.9 slowdown did not repeat over 72,000 frames per run. Four-seat p99.9 varied 73.5–227.5 vs 72.6–290.2 µs and the median count over the 240 Hz budget rose 0 → 2. On repeat both had one frame over budget at the median. Running the same incoming code on both sides also gave variable results. Check with hardware.

#### Online recovery under simulated loss, ordering and constrained uploads

| Matches per version | Pauses >1 s | Total paused seconds | Peak ms | What changed |
|---|---:|---:|---:|---|
| Primary 414 | 57 → 40 | 1,699.920 → 1,628.144 | 1,296 → 1,280 | p95 800 → 800, p99 1,072 → 1,024 ms. 14 profiles improved, 110 tied, 7 worse. |
| First unseen 96 | 9 → 13 | 468.144 → 468.016 | 1,312 → 1,312 | Four seats 6 → 10. Eight seats stayed at 3. |
| Additional four-seat 192 | 43 → 35 | 1,343.808 → 1,321.344 | 1,536 → 1,584 | Time with boards over a second old rose 3.64%. |
| Ten-round series, 80 | 2 → 2 | 105.392 → 108.192 | 1,104 → 1,136 | Two of eight profiles changed, both four-seat. Missed time and gap targets. |
| Fresh four-seat rematches, 320 | 32 → 35 | 1,054.848 → 1,024.240 | 1,584 → 1,392 | Above 1.1 s stayed at 16, above 1.25 s fell 5 → 1. Gaps 100 → 107, late inputs 76 → 87. |
| Adverse bandwidth neighbours, 42 | 3 → 7 | 290.448 → 273.712 | 1,168 → 1,344 | Selected after seeing poorer results, with bandwidth shifted by ±24 kbps. |

- Primary 131 profiles, 283 rematches and 2,534 agreeing views per version. Late placement rejections 7,549 → 7,496, upload +0.02%, board gaps over 1 s 531 → 538 (+1.32%). The primary aggregate met the planned limits. The four-seat slice alone had 85 → 93 gaps, 1,639 → 1,648 late actions and 35 → 19 long waits across 181 matches.
- Technical risk remains in `ffa/late-garbage.js`. On the 320-match panel, starting → heartbeat → steering → final produced 32 → 32 → 31 → 35 long waits. A change in message order changes which later packets the simulator loses. These comparisons cannot establish a single bad command.
- In the 1,584 ms example, player three lost the quick reply, then needed three retries. Seed 1748475270, desktop protocol 1, four seats, 768 kbps. 348 ms to send, 85 ms upload service, 1,147 ms in transit and the next tick. The starting build peaked at 944 ms on those three matches.
- All 384 fixed controls unchanged. In 384 pending-drop schedules, 44 improved, 340 tied, long waits 110 → 100, payload +78,272 B. Two sets of 168 lift controls halved requests while preserving confirmed outcomes. All 320 views agreed in 56 mixed-build games. All 24 ordinary games per version matched. The portable replay also reproduced the saved 1,344 ms and 1,584 ms examples. No live Steam run.

### Completed improvements

The highest-impact fixes (P1) cover online recovery, local setup, input, audio and practice history. CPU and lifecycle work is P2. Test tooling and fixture cleanup are P3. Tier A was verified by automation. Tier B also needs physical audio confirmation. Detailed source paths, failing cases and exclusions are in the dated audit.

| Commit | Tier | Improvement and evidence |
|---|---|---|
| `b740a976` | A | Permanent offline `npm run test:recovery`. Both protocol generations, 576 delivery schedules, 754 checks including supporting tests. |
| `6558bc2c` | A | Retry a hard drop only after repeated stalled acknowledgements. Saved pause 1,264 → 720 ms, 832 ms with matched correction loss. |
| `3eb9f977` | A | Leave upload space for overdue repairs. Eight-seat case 1,280 → 992 ms, 1,056 ms under matched loss. |
| `6da74f73` | A | Keep a heartbeat from delaying overlapping recoveries. 1,296 → 944 ms, 864 ms with matched loss. |
| `f8603aba` | A | Verify pending steering across incoming clears. Removed a 1,232 ms correction. 17 new cases. |
| `afd0f627` | A | Verify a multi-row lift across a hard drop. 168 avoidable requests removed in 336 matched controls. |
| `40a15106`, `82254438` | A | Fixed six fixture lint errors. Reuse acknowledged input history, 59,897 → 0 array replacements over 12 matches. 100,000 randomized comparisons preserved order and identity. |
| `4f544cff` | A | Repaired online benchmark roster setup. Both versions ran the same fixture. 60 rendering comparisons and 41,226,105 draw-command words matched. |
| `355e165b`, `2ab662ba` | A | Clip rows once per fragment and check the floor first. Dense shelf callbacks 5,760 → 0. Shallow 1,000-row reads 40,711 → 30,847. 20,000 randomized grids matched. |
| `6e00c783`, `04c14314` | A | Cancel retired board fades and join local setup teardown. Across 1,280 exits, late reveals and overwritten transitions each fell 640 → 0. 3,840 board owners released. |
| `fe860ecb`, `eb1d212d` | A | Resume hidden practice, ignore stale stage work. Across 768 switches, hidden stage starts 768 → 0 and peak guide timers 24 → 1. |
| `d2fb6dcb` | A | Keep unreadable practice logs untouched. Retry interrupted writes without double credit. 2,560 healthy operations identical, 1,712 interrupted eligible operations recovered. |
| `0416b91f` | A | Recover gamepads after an inactive start. Simulated hidden starts 0 → 64 successful, zero held-button drops. |
| `f9ffb76e` | B | Preserve music during analyser failure. Missing output 1,024 → 0, no duplicate paths. Chromium calibration RMS at 60% stayed near 0.106 instead of falling to zero. |

### Verification and reproduction

- The full single-worker run passed all 1,778 files in 2,247.63 s. The recovery kit repeated the suite in three groups, all passing in 836 seconds of test time. Another run missed the existing 400 ms Rainbark canopy limit at 658 ms. All five isolated reruns passed on the updated build. The original exceeded its 120 ms leaf limit once. Neither the test nor the theme changed. A build and concurrent tests previously exhausted memory. Both passed separately.
- Initial local input probes missed a movement under contention. In a separate browser test the original left local setup blank on the first re-entry during a fade. The updated version reopened eight times with one setup each time. Both human players then moved and dropped pieces. Clock warnings on software graphics reached 606.7 ms of requested simulation time against a 300 ms cap.
- Simulation seed 8088, 10,800 ticks and a 995-step cascade. Standard and Infinity replayed 14,873 placements per cadence at 60, 144, 240 Hz and irregular intervals. All checks matched. The board test used a stub at 1920 × 1080 High. The worker cannot validate desktop FPS.
- Production Chromium used disposable profiles, 740 × 462, High, the twin gold towers theme (`src/themes/theme-registry.js:318–320`), software WebGPU/WebGL and a 30 FPS cap. Tested startup, unavailable and delayed GPU, single player, Infinity, Stillfall retry and reload, Serenity, Breathwork, local versus with bots, controller, audio and DPR 2. The guide automatically selected Low. All 15 portable probes repeated successfully, including expected loss diagnostics. Neon Dusk recovered across three injected losses per path. Odyssey used 128 hybrid attempts with a mock display and 635 stale callbacks. Journey level switching was inspected, with no full chapter visual certification.
- All 400 focused checks, 20 winner partitions and 229 migration, refresh and burst tests per protocol passed. Typecheck, lint:ci, architecture, lifecycle, imports, Three.js r188, budgets, deterministic gates, Vite, boot closure, IP strings and Pages artifact passed. Existing large-chunk warnings, release AppID and privacy-contact warnings remain.
- Reproduce on Linux with installed locked dependencies. See the kit README for `BEFORE`, `AFTER` and `CPUS` setup. Use disposable checkouts.

```bash
npm test -- --no-cache --maxWorkers=1 --reporter=dot
npm run test:recovery -- --no-cache --reporter=dot
# From the extracted kit
bash checks.sh ci release full recovery
for panel in integration fixed mixed regular main holdout fourconfirm lifepanel rematches adjacent sample peak; do
    bash offline/replay.sh "$panel" || exit 1
done
taskset -c "${CPUS%%,*}" bash offline/paired.sh "$TMPDIR/locks"
MULTIPLE=12 taskset -c "${CPUS%%,*}" bash offline/paired.sh "$TMPDIR/longer"
taskset -c "${CPUS%%,*}" python3 -B offline/canopy-test.py
bash browser/run.sh "$AFTER" "$TMPDIR/reopen" reopen
```

### Morning checks on a gaming PC · 15 minutes

1. **0–3 min, audio, Tier B.** Start Single Player with the gold towers theme and music at 60%. Switch from speakers to headphones and back, pause, resume, set 30%, mute, restore. Expect continuous playback, no doubled sound, responsive volume. If playback regresses, test `git revert f9ffb76e` on a review branch.
2. **3–6 min, controls and local play.** Open in the background with a connected pad. Hold drop, focus, release and press again. Only the fresh press should drop. Reopen local setup during loading and start four seats with two bots. Confirm one setup, one countdown and independent controls.
3. **6–9 min, practice.** In Serenity start Breathwork, hide and restore, switch backgrounds, leave and return. Confirm one guide, continuous phases, a single saved practice and unchanged older entries.
4. **9–12 min, rendering.** Use the usual High settings. Move from Standard to Infinity and alternate between Neon Dusk and the gold towers theme. Resize, toggle fullscreen and inspect p99 frame time on the same board. Look for clock jumps, frame spikes and stale pieces.
5. **12–15 min, online if four devices are ready.** Play a short round and a rematch. Drop and rotate while opponents attack. Compare all winner screens, board freshness and final places. Save the match seed and transport trace for any pause. Otherwise run the kit’s peak replay locally.

### Remaining work and recommendations

1. **Four-player loss.** Pair loss by logical message in the harness. Compare the holdout, ten-round and adverse bandwidth scenarios with traces from live Steam. Inspect `src/core/multiplayer/ffa/late-garbage.js` and `resync-input-barrier-adapter.js`. Require once-only commands, correct winners and no sustained rise in late moves before rollout.
2. **Gold towers theme, Tier C.** The original and updated builds reset motion on all three injected losses. The loss handler on line 321 of the module listed at `src/themes/theme-registry.js:320` calls `createScene` without preserving elapsed time on one path. Evaluate capturing time from the active owner only. Verify in the required playground and Chrome, paused and running, against Neon Dusk. Guard against duplicate restart and incorrect phase. No theme edits.
3. **Frame pacing, Tier C.** Profile `scripts/bench-board-frames.mjs` alongside hardware traces of four-seat effects and medium and deep Infinity shelves at 144/240 Hz. Separate CPU scheduling, GC and GPU passes before considering batching. Keep draw order and pixels unchanged.
4. **Player data and UX proposals only.** In `src/ui/serenity-hub/SessionsTab.js`, consider a discreet unsaved indicator and a retry action. Persistent denial through exit loses pending entries. On disposable storage, deny, restore, then reopen. Check one entry per eligible session and no overwrites or distracting prompts.
5. **Platform and CI.** Verify packaged Electron paths, physical gamepad hotplug, audio device changes and real Steam on supported hardware. Investigate Rainbark timing variation before changing its workload. The Electron binary was unavailable offline. Gameplay rules, visual settings, shaders, dependencies and lockfile stayed unchanged. Uncommitted pilots N05, N07 and N09 were discarded after adverse or inconclusive results.

### Recovery

Branch `codex/cloud-reliability-2027-01-01` from `6dfdff2c4dd5fb2810e55e03d2942dcb12bc8311`. There are 49 local session commits, including 18 for code, fixtures and tests. Last verified runtime commit `f9ffb76e95523c5f3a52c5aa5a865f84a04d9db6`. See `git log -1 --oneline` or the kit's `REVISION.txt` for the final documentation commit. The local kit contains a Git bundle based on `4bc62a7d`, an overnight-only patch, checksums and reproduction scripts. Restore into a new review branch using its README. Main stayed untouched. No incomplete edits or failed Git checkpoints remain.

| Night ending | Tests passed / skipped | Entry / main KB | Long pauses, primary | Dense Infinity median |
|---|---:|---:|---:|---:|
| 2 Jan 2027 | 34,753 / 1 | 12 / 1,237 | 57 → 40 | 137.00 → 112.52 µs |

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

## 31 December 2026 · Host upload pressure in eight-player rooms

### TL;DR

- Average time to drain the host upload queue fell **14%** on poor simulated connections. Boards spent less time stale.
- All 2112 simulated seat results agreed across 264 updated games. Pauses over a second went from 115 to 104. The evidence for fewer freezes remains inconclusive.
- The change only paces intermediate boards when eight players share a congested link. Reliable refreshes, controls, effects, rules and the network format are unchanged.
- Start by comparing an eight-player Steam match and a normal small room. Real Steam delivery, visuals and input feel remain unverified.

### Before versus after

Same 44 link seeds, both wire formats and three two-minute games per setting. Eight-player timed FFA, 768 kbps upload per sender, 80–240 ms latency, 8% packet loss plus bursts, duplication and reordering. Active waits exclude physics. Changed timing can change later loss draws. This offline stress test does not estimate normal player experience.

| Measured outcome | Starting branch | Updated |
|---|---:|---:|
| Average upload backlog | 101.26 ms | 87.31 ms |
| Total time with more than 250 ms queued | 4618 s | 3661 s |
| Time with the latest accepted board over 500 ms old | 23.75% | 21.23% |
| Time with boards over a second old | 1.90% | 1.58% |
| Board traffic ahead of first repairs during long pauses | 40.93 s | 34.19 s |
| Recovery intervals with active input wait | 1525 | 1520 |
| Pauses over a second / games affected | 115 / 80 | 104 / 67 |
| Pauses over a second on independent profiles | 95 | 93 |
| Total active waiting across all players | 904.90 s | 882.48 s |
| Worst pause, all links / independent links | 1936 / 1648 ms | 1680 / 1680 ms |
| Rejected late inputs | 9339 | 9381 |
| Over one second between board receipts | 465 | 503 |
| Receipt gap, median / p95 / p99 | 96 / 352 / 560 ms | 96 / 352 / 560 ms |

Of the 44 links, 36 were held back from tuning. **All 36 had lower average upload backlog** when combining both formats. The small differences in total waiting, long pauses, late inputs and receipt gaps are within observed variation. Some players waited longer. In two V1 cases, several repairs reached the host together after the send rate rose, producing waits up to 1680 ms. See N38 for seeds, confidence intervals and reproduction.


### Completed improvement

`db41433b` · Tier B · Multiplayer host pacing in `src/core/multiplayer/ffa/snapshot-pressure.js` with 14 regression cases in `tests/unit/ffa-snapshot-recovery-cadence.test.js`. When the room recovers after widespread delay, the host now takes longer to return to full board speed. This leaves more upload capacity for repairs. A new round, host or room, lost feedback or renewed pressure retires or overrides the temporary limit.

- All 34318 executed tests passed (three existing skips). All 20 partition cases, 168 migration cases and two refresh tests passed. Standard, Infinity and cascade digests matched. Typecheck, architecture, dependency boundaries, theme lifecycle and release gates passed. CI lint passed at 31 existing errors and 2772 warnings. The edited files passed direct lint.
- Production built in 105 seconds. Startup closure was four chunks, 1250 KB. Boot, IP and Pages artifact gates passed. Vite still warns about mixed imports and large chunks. The budget script has no steady-state baseline. No performance claim about real GPUs.
- All profile metrics matched in 72 constrained four-player games and 72 games at 2 Mbps. In 24 consecutive games split across both formats on a poor eight-player link, pauses over one second went from 26 to 14. Total waiting was similar and late inputs rose from 918 to 985.
- All 24 eight-player mixed-version games followed the host revision. Four-player mixed games passed in both directions. Replaying the saved pilot again matched both versions.
- **Desktop delivery risk.** The simulator used the Electron code that switches large packets to reliable delivery. Over 60 games per build, average backlog fell from 117 to 101 ms and pauses over one second were unchanged at 22. One of 20 profiles (V1 link 1991351833) needed extra result checks after the change. A check queued for 1401 ms behind boards and repairs. All players agreed. Check the end of rounds on Steam.

### Morning verification · 12 minutes once set up

1. **Three minutes.** Use two PCs with Steam running, different accounts, identical builds and default networking. Open Online FFA, hold direction through spawns, hard-drop and start a rematch. Check both players can move, see fresh boards and agree on the result. A web build with local mock networking cannot validate this.
2. **Six minutes.** With eight separate seats, run two two-minute timed FFA games at level 5. On a disposable test connection only, limit host upload to 768 kbps for the first game and remove the limit before the rematch. Keep the same graphics settings. Send simultaneous garbage and compare host and guest network diagnostics. Check for acceptance of movement, frozen boards, recovery during cascades and result delays. If eight seats are unavailable, leave full-room behavior unverified.
3. **Three minutes.** Leave as host mid-game in a small room and verify one successor, usable controls and a clean result. If a repeatable regression tracks the new pacing, revert `db41433b` with `git revert db41433b`. No wire or save migration is needed. Use [the complete Steam checklist](TWO_MACHINE_STEAM_VALIDATION.md) before release.

### Recommendations and remaining work

1. Test the jump from one to three intermediate updates. Reproduce V1 links 631878768 and 2081995395 near 78–82 s in round one, then check different game seeds. Both can refill a drained queue within eight keyframes.
2. Investigate larger V1 updates and queueing ahead of results with `electron/p2p-packet-codec.js`. Preserve the 1200-byte limit and reliable repair ordering.
3. Compare true Steam delivery with the simulator, including repeated sessions and host departure. Confirm the age of displayed opponents and input feel on real machines.
4. Evaluate Three.js r188 separately under ADR-0018. A 32-sparkle Nimbus Veil test counted 128 buffer writes via r187's WebGPU code with a fake queue. Four contiguous spans could require just four writes with r188. This prediction needs a GPU comparison. Check Odyssey lighting and transition stutters. No graphics upgrade or FPS claim in this patch.

No retained experiments beyond the pacing change, no wire changes and no deployment. The accompanying `Serenity-Blocks-Host-Pacing-2026-12-31.zip` contains the offline replay driver, the two local commits and the raw summaries. See the [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for adverse cases and checks.

## 31 December 2026 · Recovery after a delayed attack

### TL;DR

- On the reported eight-player link, the 1824 ms input pause fell to **1552 ms** in the ordinary simulation. Repeating the original loss and retry pattern yielded **1440 ms**.
- A guest can send one more small reply when the host confirms the previous piece. The host still waits for all commands. The extra reply contains no attacks, movements or drops.
- Four of five additional loss variations improved. When the second reply was lost too, both versions took 1952 ms. Some later rounds in the diagnostic runs waited longer.
- All 34,304 executed tests passed. All simulated winners agreed. Live Steam and input feel still need a PC test.

### Before versus after

Same seed and inputs with 16 ms steps. V1 link 1187433563, player P2, first round, eight-player timed FFA with 768 kbps upload per sender. The network models 80–240 ms delay, 8% loss with bursts, duplication and reordering.

| Simulated ms | Original | Updated | Updated with matched draws |
|---|---:|---:|---:|
| Reliable copy behind the attack | 931 | 931 | 931 |
| First reply sent to first host receipt | 957 | 301 | 253 |
| Host transfer service including upload queue | 443 | 708 | 753 |
| First repair link time with one retry | 420 | 529 | 420 |
| Active input wait excluding 96 ms of physics | 1824 | 1552 | 1440 |
| Sum of waits, all players and all three games | 8112 | 7808 | 10976 |

The matching experiment preserves the attack’s three retransmissions, first loss and random choices for the next fast copy and repair. It changes later packet timing. Use the paired numbers for this incident only. The three-game total rose in that experiment, and the ordinary total changed by less than 4%.

| Eight-player stress results, 44 links × 2 protocols | Before | After |
|---|---:|---:|
| Games / rematches per build | 264 / 176 | 264 / 176 |
| Agreeing player results | 2112 / 2112 | 2112 / 2112 |
| Pauses over one second | 115 | 115 |
| Median / p95 / p99, ms | 528 / 1072 / 1312 | 528 / 1072 / 1296 |
| Worst in the previous 192 games, ms | 1824 | 1744 |
| Worst including the 72 independent games, ms | 1936 | 1936 |
| Active wait summed across players, ms | 905200 | 904896 |
| Late inputs | 9376 | 9339 |

87 of 88 profiles were identical. The decrease in total waiting was 0.034%, within noise. The original host worked with updated guests. Updating only the host left the incident unchanged.

### Completed improvement

- **b4321462**, Tier B, requires a live connection check. `ffa-p2p-game-state.js` marks attacks sent during a freeze. `ffa/resync-input-barrier-adapter.js` lets the guest repeat one bare READY on a specific confirmation, 50–249 ms after the original reply. The host’s confirmation of the earlier drop triggers the send. The full sequence number is unchanged. The host still waits for the remaining commands and an idle board.
- Ten new tests in `tests/unit/online-session-drop-hint.test.js` cover ordered delivery, duplicated snapshots, failure of the fast send and suppression conditions. ADR-0014 records the bounds. No gameplay, visuals, timers, dependencies, message formats or host code changed.

### Checks

- **34,304 passed, three existing skips, zero failures** across 1765 files. The focused run passed 242 tests. Standard, Infinity and cascade digests were unchanged.
- 20 winner partitions, 168 host migrations and two refresh cases passed. The Electron packet selector on the original seed followed a different path, identical across versions. Its peak was 1536 ms in round two.
- Type checks, lint gate, architecture, import boundaries, theme lifecycle and release gates passed. Lint is at 31 existing errors and 2772 warnings. Targeted files had zero errors and 12 existing warnings. The performance budget command has no committed measurements to compare.
- Production build passed in 127 s. Entry closure 12 KB and main closure 1250 KB. Mixed import and large chunk warnings remain. Boot closure, IP string and Pages checks passed after reading the sparse playtest file from Git. All work is local.
- Both protocols and both host directions passed 24 mixed eight-player games and 12 mixed four-player games. Four-player metrics and endpoints matched in another 39 games per build.
- The 72 four-player games, 72 higher-bandwidth games, six desktop selection controls and two 12-game series matched the archived metrics. No disagreements at shutdown.

### Gaming PC check · 12 minutes with the clients ready

1. **Three minutes.** Use two Steam clients in timed FFA with your usual quality and a high refresh rate. Send repeated hard drops and clear lines in quick succession. Check for duplicate attacks, lost movement or delayed controls after the clear.
2. **Six minutes.** If available, fill eight seats and shape host upload to 768 kbps on a private test connection. Introduce loss and latency, play two two-minute rounds with a rematch, and compare the affected guest against the host. Record a trace on both sides. Expect one applied repair per request, no missing commands at capture and matching results. The exact simulated loss is easier to reproduce with the archive.
3. **Three minutes.** Remove shaping. Rematch, switch host by leaving and confirm inputs, board freshness and final results recover. Compare with `c1880460` on a separate build. If the new retry introduces a regression, the independent rollback is `git revert b4321462`.

### Remaining risks and recommended next checks

1. **Host upload under congestion.** In the original 264 games, 85 of the 115 long pauses included at least 250 ms of queued upload. Boards accounted for 78% of all queued time seen by those repairs. Test reducing redundant intermediate board traffic in `src/core/multiplayer/ffa/snapshot-pressure.js` and `snapshot-codec.js`. Keep full boards and verify smooth opponent movement. Compare all 88 profiles under both protocols.
2. **Two losses in a row.** V1 link 1315681894, P7 in round two, lost both fast replies. The reliable reply waited 534 ms behind movement, and the repair waited another 280 ms for an earlier board. Both versions took 1936 ms. Run `bash driver.sh Blind`. Investigate whether a full acknowledgement can safely pace a retry without flooding busy links.
3. **Desktop behavior.** Use `bash driver.sh codec` for the separate 1536 ms P5 pause. Check the same path on Steam before making any claim about real-world frequency or responsiveness.

No changes reverted. The constant-delay and broad partial-confirmation trials stayed in disposable copies. See the audit for commands, failed alternatives and the replay package.

| Follow-up | Eight-player profiles | Original incident | Wider result |
|---|---:|---|---|
| 31 Dec 2026 · b4321462 | 88 | 1824 → 1552 ms, 1440 ms with matched draws | 115 long waits on both builds |

## 31 December 2026 · Eight-player recovery queue

### TL;DR

- The 1952 ms input pause fell to **1520 ms** with the same packet losses, across five variations. Waiting for upload fell from 798 to 347 ms.
- The ordinary replay reached 1008 ms. Its earlier board update escaped both losses. The controlled result is the better estimate of this fix.
- Only one of 64 network profiles changed. All 1536 player results agreed, including rematches. Opponent boards may update less often for a second.
- The new worst case was 1824 ms on a separate link. The first fast reply was lost and a reliable copy was behind a delayed attack.
- All changes are local. Real Steam delivery, input feel and board smoothness still need a desktop check.

### Before versus after

Linux, Node 24, two-minute timed FFA at level 5, eight simulated players, 16 ms steps, seeded inputs and a 768 kbps upload cap per sender. The network models 80–240 ms delay, 8% loss, bursts, reordering and duplication. Active time counts only when the player has a piece and physics is idle.

| V2 link 576490285, round one | Original | Same two earlier losses | Ordinary replay |
|---|---:|---:|---:|
| Bytes of intermediate updates before the reply, over 672 ms | 49098 | 5859 | 5859 |
| Required full board updates for P7 | 3 | 3 | 3 |
| Waiting behind earlier traffic on upload, ms | 798 | 347 | 347 |
| Waiting for reliable order, ms | 584 | 600 | 0 |
| Active input pause, ms | 1952 | 1520 | 1008 |
| Waiting summed over four affected players, ms | 5424 | 3712 | 3312 |

The earlier board still took two retransmissions in the controlled test. The repair itself took none. In the five paired variations, the median age of the latest board, averaged over seven guests during the five seconds after congestion was detected, fell from 738 to 479 ms. Two runs had larger gaps at the 95th percentile. In the ordinary three-game replay the age of arriving boards at the 95th percentile rose from 621 to 685 ms. The interval between arriving boards at that percentile stayed at 304 ms.

| 192 simulated games per version, 32 links × 2 protocols | Before | After |
|---|---:|---:|
| Rematches / agreeing player results | 128 / 1536 | 128 / 1536 |
| Pauses over one second | 98 | 95 |
| Median / p95 / p99 hold, ms | 528 / 1104 / 1344 | 528 / 1088 / 1344 |
| Longest pause, ms | 1952 | 1824 |
| Time waiting summed over players, ms | 675824 | 668992 |
| Late movement rejections | 6946 | 6885 |

The 120-game starting figures use the previous verified archive, with six original profiles replayed here. The other 72 games ran on both versions. Overall waiting improved by only 1%. All 24 previously untested profiles were unchanged. There is no evidence of a general speedup.

| Trend | Previous peak reproduced | Current controlled result |
|---|---:|---:|
| 31 December · V2 link 576490285, P7 | 1952 ms | 1520 ms, down 22.1% |

### Completed improvement

**142af09f · Tier B · Multiplayer recovery.** In an eight-player room, the host now briefly spaces intermediate board updates when four guests are far behind and at least three repairs are being prepared. This frees upload capacity 928 ms earlier in the replay. The full updates still go out. Existing stronger pacing takes priority. No change to gameplay rules, graphics, authority, input validation, packet format or the order of reliable delivery.

### Verification

- Added 12 cadence tests. All 1765 test files passed with 34294 tests passing and three existing skips. All 386 targeted checks, 20 winner partitions, 168 host succession cases and both refresh checks passed.
- All 24 mixed-version eight-player games matched the host's version. Applying the Electron send-type selector to the original scenario gave the same results. These were local simulations.
- Type, architecture, lifecycle, boundary, release and CI lint checks passed. Lint remains at 31 existing errors and 2772 warnings. No new diagnostics on the changed files. Standard, Infinity and cascade replay digests matched.
- Production build passed in 124 s. Main JS 1256.88 kB, gzip 376.39 kB. Entry and main closures were 12 and 1250 KB. Boot, IP and Pages artifact checks passed. Eleven import advisories and two large chunks remain. The performance budget check lacks steady-state captures. Steam AppID and privacy contact release warnings remain.
- All 174 control games matched previous metrics, including 72 four-player games, 72 faster-link games, six desktop packet controls and 24 endurance games. All 960 results agreed. No tracked timers, active pieces, handlers, seats or queues remained after shutdown.
- A separate 39-game comparison per version matched all recorded metrics and traces. Twelve mixed four-player games passed. The replay driver reproduced both incidents and all five variations.

### Gaming PC check · 12 minutes with the clients ready

1. **3 minutes.** Start a private eight-player online FFA, timed two minutes, level 5, with a normal link. Keep graphics and themes unchanged. Rotate and drop during simultaneous clears. Check that boards advance, controls respond and everyone sees the same winner.
2. **5 minutes.** Limit host upload to 768 kbps on a test network. Play two rounds including one rematch. Have several players clear lines together. Watch for a stuck opponent board, jumps after recovery or a pause over one second. Record times from both host and affected guest. Verify scores, winner, fresh boards and the first input after the rematch. Remove the limit.
3. **4 minutes.** In a four-player room, disconnect the host during play and finish the round. Check one successor, agreement and a clean rematch. If the eight-player change causes a regression, retain the traces and use `git revert 142af09f` on a review branch.

### Remaining work and recommendations

1. **Reproduce the 1824 ms case first.** Run `bash driver.sh next` from the attached replay kit. On V1 link 1187433563, player P2's first fast reply was lost. The reliable copy waited 931 ms behind an attack with three retransmissions. A second fast copy arrived first. Investigate an earlier repeat in `src/core/multiplayer/ffa/resync-input-barrier-adapter.js`. Require the same valid input sequence and check for added congestion, duplicate attacks and late movement rejections.
2. **Check the 600 ms wait behind the earlier board.** Use `bash driver.sh target` and `bash driver.sh vary`. Verify reliable delivery with real Steam before considering transport changes. Preserve keyframes and stale-state rejection.
3. **Verify board freshness.** Capture guest boards and input timestamps in the desktop checks above. Review `src/core/multiplayer/ffa/snapshot-pressure.js` if larger gaps are noticeable. No hardware FPS, packaged build or live Steam verification here.

The quarter-interval and longer cooldown experiments were rejected before commit. No reversions. Work stayed on `codex/serenity-smoothness-2026-12-30` from `9e54c1f0`. Last verified code `142af09f`. The first entry in `docs/AUTONOMOUS_OPTIMIZATION_AUDIT.md` includes the controls, exact commands and limitations.

## 31 December 2026 · Simultaneous multiplayer repairs

### TL;DR

- In 120 simulated eight-player games per version, pauses over one second fell from 76 to 58. Most of the gain came from one V1 connection.
- In a separate 12-round V1 run, the longest pause fell from 2080 to 1696 ms. The original player waited 1424 ms in the same round.
- V2 still reached 1952 ms. Two of 40 profiles had more total waiting. All tested players agreed on results.
- Real Steam delivery still needs testing. True loss of a large repair during congestion can now delay its first application retry by up to 600 ms.
- Local commits only. No gameplay, visuals, settings, packet format or winner rules changed.

### Before versus after

Linux x64, Node 24.22.3, deterministic game inputs, 16 ms steps, two-minute games, 80–240 ms simulated delay and seeded loss, bursts, duplication and reordering. The main comparison uses a 768 kbps upload cap per sender, level 5, 20 link seeds, both protocols and three games per profile. Times are simulated. The same seeds can lose different packets when the send order changes.

| 120 eight-player games per revision | Starting code | Revised |
|---|---:|---:|
| Rematches / agreeing player results | 80 / 960 | 80 / 960 |
| Pauses over one second, V1 / V2 | 52 / 24 | 34 / 24 |
| Pauses over one second, all | 76 | 58 |
| Median / p95 / p99 hold, ms | 512 / 1120 / 1344 | 512 / 1072 / 1248 |
| Longest pause, ms | 1952 | 1952 |
| Time waiting, summed over players, ms | 447632 | 431424 |
| Stale commands rejected | 4434 | 4360 |
| Extra application sends / sent before receipt | 132 / 50 | 109 / 30 |
| Duplicate bytes sent before receipt | 351820 | 221378 |

There were 23.7% fewer pauses over a second in this set. Only five of the 40 profiles changed. One V1 profile accounted for 13 of the 18 fewer long pauses. Two profiles had more total waiting, including one V2 case with an extra long pause. Overall waiting fell just 3.6%. This does not establish a general speedup.

| Trend | Previous finding reproduced | Current result |
|---|---|---|
| 31 December · V1 link 7434684, 12 rounds | 2080 ms maximum, 24 repeats before first receipt | 1696 ms maximum, 10 early repeats |

### Completed improvement

**50da448d · Tier B · Multiplayer recovery.** The host was sending duplicate copies of game state while the original replies were still in transit. In a full eight-player room, the host now gives a large compressed reply more time to arrive when two other players are also waiting for repairs. It still makes up to five sends with the same nominal 3600 ms limit. Solo repairs, smaller rooms, one-board corrections, passive joins and custom retry settings keep their old schedules. The technical details are in ADR-0014 and the audit.

The first five replies in the original two-second burst consumed 138252 bytes. They now use 69126 bytes. Across the two 12-round series, all 192 results agreed, 22 rematches completed and all 16 actors released the tracked resources. V2 kept its 1792 ms maximum in that series. The worst V1 queue before checking the winner grew from 693 to 1070 ms, so this still merits testing near the end of a round.

### Verification

- Added 13 regression tests. All 355 tests across 16 related files passed, including 52 transfer tests. All 20 partition cases, 84 host migration cases per protocol and both refresh cases passed.
- At 768 kbps, 24 eight-player games mixing old and new builds matched the host's own version in both directions. All 192 results agreed. Another 12 four-player games with eight rematches passed in mixed rooms. All 13 separate compatibility profiles matched exactly.
- All 24 four-player profiles at 768 kbps, 24 profiles at 2 Mbps and both desktop packet-size simulations matched the archived controls exactly. That covers 150 new games. No deferred retries in these controls.
- All 1765 test files passed in three groups with 34282 tests passing and three existing skips. One initial Rainbow Terraces clock failure reproduced on both revisions when layout was held. Its 75 tests passed three times alone. The theme and its tests are unchanged.
- Type checks, lint ratchet, architecture, lifecycle, boundaries and release checks passed. No lint diagnostics on either changed JS file. Repository lint remains at 31 allowed errors and 2772 warnings. The performance budget self-test passed. No steady-state captures were available.
- Production build passed in 97 s. Main JS 1256.88 kB, gzip 376.38 kB. Entry closure 12 KB, main closure 1250 KB. Eleven import advisories and two large chunks remain. Boot closure, IP strings and the Pages artifact passed.
- Standard, Infinity and cascade replay digests matched. No live Steam, packaged game, physical input or GPU measurements. Release checks still warn about the missing production Steam AppID and privacy contact.

### Gaming PC checks · 12 minutes with the clients ready

1. **3 minutes.** Use a private eight-player online FFA, normal connection, timed two minutes, level 5. Rotate and move during garbage and cascades. Check that controls resume, opponent boards advance and all clients show the same winner.
2. **5 minutes.** In a test network capped at 768 kbps on the host upload, repeat twice with a rematch. Have multiple guests play quickly together. Record any input pause over a second, especially near the timer. Check scores, winner, fresh round state and first input on every guest. Remove the cap.
3. **4 minutes.** In a four-player room, disconnect the host during active play. Verify that one successor takes over, survivors agree on the result, and a rematch starts under the new host. If this change causes a regression, save the timing and host logs and use `git revert 50da448d` on a review branch.

### Remaining work and recommendations

1. Investigate V2 link 576490285, round one, P7 at 80584 ms. The first repair waited 798 ms in the sender queue and 584 ms behind a keyframe that needed two transport retries. Check for a rising backlog before testing earlier pacing in `src/core/multiplayer/ffa/snapshot-pressure.js` during measured upload overload. Three simultaneous repairs also appeared with only 25 ms queued. Track board age and spacing and preserve keyframes and ordering.
2. Investigate the 1070 ms wait to check a winner in the long V1 series. Repeat the migration and partition checks after any scheduling change.
3. Recheck V1 link 2037570476 and V2 link 23999399 with independent loss schedules. Separate additional waiting from changes to the loss sequence.
4. Test true reply loss during simultaneous repairs on a real link. Compare input holds, ACK arrival and total duplicate bytes on both builds.
5. Check native Steam packet behavior and high-refresh input feel on the gaming PC before a release. No committed reverts. Two experimental schedules were rejected before committing.

Local branch `codex/serenity-smoothness-2026-12-30` from `87c5a8b3`. Use `Serenity-Blocks-Overlap-2026-12-31.zip` for the local Git bundle, replay commands and captured measurements. The audit contains the exact gates and the rejected trial results.

## 31 December 2026 · Shared host upload follow-up

### TL;DR

- The eight-player host now finishes both previously failing network simulations. All 480 player results agreed across 60 constrained games.
- On four-player connections capped at 768 kbps, pauses over a second fell from 72 to 39. The worst pause fell from 2112 to 1488 ms.
- The host can space out opponent boards when several guests fall behind. All 24 faster profiles matched their original measurements.
- The longest 12-round test still reached 2080 ms. Real Steam delivery, input feel and board motion need gaming PC checks.
- Local changes only. No protocol switch, gameplay adjustment, visual downgrade or change to winner confirmation.

### Before versus after

Starting revision `32fbf439548b9b12c54ae366653b54d91d4b5569`. Local branch `codex/serenity-smoothness-2026-12-30`. See [the audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for reproduction, test conditions and the limitations of these simulated connections.

| Matched workload | Before | After |
|---|---:|---:|
| Eight players, 7434684 V1 | test timed out | 3 wins confirmed, 2 rematches |
| V1 host upload submitted in the first minute | 11.53 MB | 4.74 MB |
| Eight players, 7434684 V2 | no result, no rematch | 3 wins confirmed, 2 rematches |
| V2 longest queue before checking the winner | 4047 ms | 164 ms |
| Four players, 72 games at 768 kbps, holds over 1 s | 72 | 39 |
| Same sample, p95 / p99 hold | 1056 / 1488 ms | 928 / 1168 ms |
| Same sample, worst hold | 2112 ms | 1488 ms |
| Same sample, stale commands | 54 | 34 |
| Same sample, V1 median link p95 board gap | 192 ms | 208 ms |
| 72 games at 2 Mbps, summed waiting / worst | 259600 / 1200 ms | identical |
| Standard, Infinity and cascade replays | archived digests | identical |

The default V1 protocol accounts for most of the benefit. The constrained four-player V2 sample had nine pauses over 1 s compared with eight before. Across both protocols 12 individual link peaks increased. Total waiting fell 7.6% across those games, too small to claim a general speedup. The packet stream can diverge after any change in traffic. The desktop packet-size simulation also passed all six games and 48 result checks.

**Trend · 31 December upload follow-up.** The previous report left both eight-player overload scenarios open. Both failures reproduced on the starting revision. The same scenarios now finish, including both rematches. The 12-round stress test passed 22 rematches and 192 player results with zero tracked timers, live pieces or network subscriptions left at shutdown. A round-eight interruption remains reproducible.

### Completed improvement

**e76914c1 · Tier B · Multiplayer upload pacing.** Guests return the last applied board number in the existing ping. The host can skip intermediate boards after corroborating delays across multiple guests. A single slow player cannot activate it. Complete boards, repairs, inputs, round starts and result messages keep their existing delivery rules. Newer guests are needed to supply this feedback. Players can spend less time waiting for the host, with fewer intermediate opponent updates during congestion.

### Verification

- 51 snapshot tests including 13 new regressions, plus 115 recovery and succession tests. All 20 winner partitions, 168 host migrations and both refresh cases passed.
- 36 mixed-version games passed with 24 rematches, including 24 games at 768 kbps. With all guests on the old version, the updated host kept the original behavior. The slowest of those pauses still took 2112 ms.
- The full suite passed across 1765 files. 34269 passed and three existing tests were skipped. After the first attempt revealed three regressions and a worker exit, I fixed false congestion on quiet boards and ran the two memory-heavy files separately.
- Type and architecture checks, lifecycle audit, boundaries, CI lint ratchet, release checks, production build and boot, IP and Pages checks passed. Lint still reports 31 pre-existing errors and 2772 warnings. The budget check skipped steady-state comparisons without committed captures.
- Vite transformed 2491 modules. Build command 192 s with concurrent tests. Entry closure 12 KB and main closure 1250 KB. Large chunk and mixed import warnings remain. No live Steam, hardware FPS or packaged client result is implied.

### Gaming PC checklist · 12–15 minutes

1. **Three minutes.** Use two or more PCs and enough Steam accounts for at least four players. Keep the usual resolution, effects and quality. On a normal connection play one two-minute timed V1 match, rotate and hard drop during cascades. Verify that opponent boards stay current and everyone sees the same final scores.
2. **Six minutes.** With eight accounts if available, start at level 5 and use a test router to shape only the host upload to 768 kbps. Play two two-minute rounds with a rematch. Expect sparser opponent updates under load, current garbage and controls, one agreed result and a working rematch. Record any pause over one second with the player, round and elapsed time.
3. **Three minutes.** Restore normal upload during active play. Watch opponent motion return to normal as the queue drains. In the next round close the host client. Verify one successor, recovered input, shared scores and no old board appearing on restart.
4. **Two minutes.** Compare against an unshaped run on the original build if normal board spacing or connection stability regresses. The isolated revert target is `git revert e76914c1`. Keep the old and new builds separate while testing.

### Remaining work in priority order

1. Investigate overlapping board repairs in round eight on V1, link 7434684. 24 repeats went out before first receipt. A blanket delay caused large regressions elsewhere and was discarded. Test overlap-aware retries on new connections.
2. Recheck the V2 guest READY delayed 833 ms behind a movement batch that needed three retries. Preserve ordering of accepted inputs.
3. Measure board freshness, player input and actual queue depth on Steam with real host upload shaping. The simulated queue cannot establish the Steam result.
4. Test eight-player rooms with some older guests and spectators under constrained upload. The mixed tests so far used four players and a single guest version at a time.
5. Check packet-loss variation on additional schedules before changing the pacing thresholds again. Track stale commands as well as cumulative freezes.

## 31 December 2026 · Multiplayer recovery follow-up

### TL;DR

- Fixed one disagreement about singles and doubles and two unnecessary pauses when incoming rows crossed a drop.
- Across 624 simulated four-player games on the default protocol, the worst interruption fell from **1696 to 1376 ms**. Total time waiting changed only 0.1%.
- A separate Counter replay went from **1296 to 944 ms**. The guest now preserves the host’s piece order.
- Removed 7488 JSON conversions from two recorded traces with identical packet bytes. Desktop FPS still needs hardware testing.
- Eight players at 768 kbps remain a release risk. V1 saturated the upload. On V2 the host could not confirm a winner. Both problems reproduced on both revisions.

### Before versus after

Local branch `codex/serenity-smoothness-2026-12-30`. Started at `0994a9b29748903611ab29b920b9d04658d39e52`. See [the audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for reproduction, hardware limits and records of failed attempts.

| Matched scenario | Before | After |
|---|---:|---:|
| Guest singles / doubles at placement 103 on 1333584848 | 39 / 8 | 37 / 9, matches host |
| V1 1302596354 peak / total across three games | 1696 / 17536 ms | 912 / 17824 ms |
| V1 3334106 peak / total | 848 / 15296 ms | 720 / 11840 ms |
| V1 208 links, total active waiting | 3137.968 s | 3134.800 s |
| V1 holds / over 1 s / affected links | 7263 / 75 / 59 | 7255 / 73 / 58 |
| V1 median / p95 / p99 | 400 / 768 / 1008 ms | unchanged |
| V1 stale commands / expired | 226 / 162 | 220 / 162 |
| Reserved V2, 144 games, peak | 1440 ms | unchanged |
| Eight original Counter profiles, 24 games, active waiting | 357.872 s | 353.488 s |
| Same Counter sample, holds over 1 s | 9 | 6 |
| 12-round endurance, agreed / total views | 720 / 720 | 720 / 720 |
| Isolated queue comparisons, CPU median | 20.56 ms | 1.48 ms |
| Suite including three existing skips | 34199 passing | 34256 passing |
| Extra Counter links, 24 games, peak | 1520 ms | unchanged |
| Vite build / modules | 56 s / 2490 | 73 s / 2490 |
| Main static closure / entry | 1250 / 12 KB | 1250 / 12 KB |

**Trend · 31 December follow-up.** Worst four-player V1 interruption in the 208-link panel fell from 1696 to 1376 ms. These simulations do not show a general latency improvement. The changed connections can follow different inputs and packet loss after a correction. The comparison uses the previous archived branch results and fresh reruns of the affected connections. The earlier test and build counts come from the overnight report. Durations reflect different machine loads.

### Completed improvements

| Commit | Tier | Change and verification |
|---|---|---|
| `145838d1` | A | Correct the clear grouping only after a detached replay and next deal agree. Fourteen regression tests cover both matching and conflicting evidence. |
| `274e77c5` | A | Verify the moves, drop and row color before restoring a surviving row. Eleven tests plus 256 strict four-player profiles. |
| `6e8afb2d` | A | Compare ordered binary queue fields directly. Fifteen tests, 6689 nonempty captured pairs and 20000 generated pairs. |
| `039dd485` | A | Reconcile an entire predicted cancellation only when the host confirms zero cancellation and proves both boards around the drop. Seventeen tests cover piece order, continued play and conflicting evidence. |

All 1765 test files passed, including 57 new tests. Type checking, architecture, lifecycle, build and post-build gates passed. CI lint matched its 31-error baseline. The seven changed files had zero lint issues. Odyssey's steady-state budget still lacks recorded measurements. The Steam AppID and privacy contact remain open release tasks.

All 20 partitions, 168 host migrations and two refresh tests passed. The 12 original mixed-version games and 12 Counter games agreed on 96 outcomes, across both host directions and protocols. A separate 144-game endurance run completed 132 rematches. At the final cleanup check the 60 clients had no active pieces, owned handlers, seats, queues or timers left. The extreme upload trials are separate from these passing checks.

The 208-link panel used the first two fixes. The final source reproduced all three affected V1 traces. Running the updated code on eight fresh Counter links reproduced the same 1520 ms maximum as the control. For scripts, measurements and the incremental Git bundle see `Serenity-Blocks-Phone-2026-12-31.zip`.

### Local verification · 12 minutes with four clients

1. **4 min.** In a private four-player online timed match use Standard attacks, cancellation disabled and High graphics. Have two players send rows to one player during rapid rotations, sideways moves and drops. Check the surviving garbage row matches the attacker's color. Compare singles and doubles at equal line totals after a double and the next piece.
2. **4 min.** Play a rematch with full garbage cancellation. Build a cascade, receive two attacks during the flash and immediately move and drop the following piece. Compare the host and guest after the next piece spawns. Expect the same stack, colors and preview, without duplicated lines or an extra drop.
3. **4 min.** Have the host exit during a clear, finish the match and rematch with the successor. Compare winner, newly dealt pieces and control response. Record the negotiated protocol, upload rate, packet-size distribution and a timestamp for any stall. Repeat the affected replay from the audit for an exact comparison.

### Remaining work and recommendations

1. Measure the host queue and result confirmation on an eight-seat, upload-limited host. On V2, link 7434684 missed every deadline. An isolated trial withholding intermediate updates during the check completed six games on two links. A 6544 ms pause remained. Test host migration and healthy peers before considering this policy. Preserve the winner checks.
2. Confirm real Steam send-type promotion and queue times on two machines. The same 768 kbps scenario reached 2112 ms in the ordinary simulation and 1152 ms in the desktop-policy model. Do not switch protocols on that evidence.
3. Check fast copies of inputs arriving just after the host locks at high levels. Keep rejecting moves that belong to an earlier piece.
4. Follow up on two remaining unmatched statistical samples on 1333584848. The specific strict failure is fixed.
5. Trace Counter cases that lack the complete host reply or span more than one intervening drop. Preserve exact recovery whenever the evidence is ambiguous.

Hardware performance, packaged Electron, Steam delivery and controller feel remain unverified.

All four changes are committed locally. No reversions, changes to gameplay timing or graphics, protocol switch, push or deployment. The prior nightly record follows unchanged.

## 31 December 2026 · Overnight multiplayer responsiveness

### TL;DR

- Across 624 simulated four-player games per build, players lost **15.9% less time** to recovery. The original 1376 ms interruption disappeared in its replay.
- All players agreed on the winner in the matched games. A separate strict check caught one difference in how a guest counted singles and doubles. Keep that issue open.
- Rare stalls remain. New worst cases reached 1696 ms on a stressed link and 2112 ms at 768 kbps. Stale moves increased from 201 to 226.
- 34199 tests passed, three existing skips. All 20 partitions, 168 migrations, two refresh cases and 12 mixed-version games passed. No committed changes reverted.
- Keep V1 as default. Check input, rematches and the grouped-clear replay first. Real Steam, packaged Electron and high-refresh graphics still need hardware validation.

### Before versus after

Start `0e960b9c4844ebebc71c47fcb5db4026014fcfb1`, verified source `1db94b4ec8b7d8b245a5ea77d98a626a00367b70` on `codex/serenity-smoothness-2026-12-30`. All changes are local. Use `git log -1 --oneline` for the final documentation commit. The [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) contains the evidence and reproduction commands.

| Scenario | Start | Final | Interpretation |
|---|---:|---:|---|
| 160 original links, 480 games | 2853.088 s waiting | 2395.344 s | −16.0% |
| 48 reserved links, 144 games | 879.408 s | 742.624 s | −15.6%, independent confirmation |
| Mean suspended input per player per game | 1495 ms | 1257 ms | 238 ms less on average, 2496 player results per build |
| Connections with any pause over 1 s | 74 of 208 | 59 of 208 | Across all three games on each connection |
| Combined V1 holds / over 1 s | 8563 / 98 | 7263 / 75 | 161 links improved, 47 worsened |
| Combined p50 / p95 / p99 / maximum | 400 / 768 / 1024 / 1408 ms | 400 / 768 / 1008 / 1696 ms | Less total waiting, higher peak |
| Combined stale / expired commands | 201 / 172 | 226 / 162 | Stale change uncertain, paired 95% interval −43 to +93 |
| 48 reserved V2 links | 822.432 s | 725.088 s | −11.8%, peak rose from 1264 to 1440 ms |
| 70 other links, 210 games | 138.832 s | 136.736 s | Within noise. Both peaked at 912 ms |
| 12 rounds per link, 144 games | 378.640 s | 340.000 s | 720 agreed views per build, 132 rematches each |
| 768 kbps, 32 new seeds × two protocols | 1649.232 s | 1482.496 s | −10.1%, peak 2032 → 2112 ms |
| Board-history trace, eight pairs | 23.691 ms | 14.053 ms | −40.7% per trace, identical decisions |
| Suite across 1765 files | 34076 passed, 3 skipped | 34199 passed, 3 skipped | 123 additional passing cases |
| Vite build / transformed modules | 81 s / 2489 | 56 s / 2490 | Single builds at different loads, no speed claim |
| Entry / main static closure | 12 / 1249 KB | 12 / 1250 KB | Main chunk gzip 376.33 → 376.37 kB |

**Trend · 31 Dec 2026** — The primary V1 group went from 69 to 50 interruptions over one second. The fresh group went from 29 to 25. These are within-session comparisons against the starting branch.

Node 24.22.3 on Linux, four CPU quota. The main comparison used three two-minute games per network seed, four players, 16 ms steps, 80–240 ms delay, 8% loss, burst loss, duplication, reordering and a 2 Mbps sender limit. Waiting counts only suspended input while the player has a usable piece. Simulated time is summed across players. Different recoveries can change subsequent inputs. Reported intervals resample whole links.

### Completed improvements

All are Tier A with automated verification. Players can keep moving when the client can prove that incoming rows and a concurrent drop or clear produce the same board. Uncertain cases still wait for a host correction. The six board corrections are in `src/core/multiplayer/ffa/late-garbage.js` and use the host as authority. Regression cases are in `tests/unit/online-session-crossed-garbage.test.js`. Intermediate comparisons isolate each change where possible.

| Commit | Severity | Correction or measurement |
|---|---|---|
| `1cb4571d` | P1 | Recognize split incoming attacks across a pending drop. Original 1376 ms wait disappeared. Final peak on that link 800 ms, total wait rose 15792 → 16288 ms |
| `a4ddeaa0` | P1 | Retain a proved lift through a single-line flash. Matched 512 completed host locks in the trial |
| `9b896f5b` | P1 | Handle a matching attack echo one snapshot later. Removed the intermediate 1584 ms regression |
| `564dc5bf` | P1 | Check an ordinary lift before a pending hard drop. Verified 381 locks in the trial |
| `742efc2a` | P1 | Preserve the surviving row and its color when two attacks share a hole. Verified both rare events |
| `b902aae2` | P1 | Reconcile only matching multi-wave cascades. Verified 74 completed multi-wave cases on the primary panel |
| `993d96d5` | P2 | `peer-board-agreement.js` reduces row encodings from 571992 to 42803 and array slices from 24121 to zero in the trace |
| `dd04f932` | P1 | `drop-hint.js` measures elapsed time locally so clock corrections cannot trigger or suppress the fast input copy |
| `39f92ec0` | P1 | `validation/input-validator.js` and `input-arrival-window.js` bound arrival accounting. 200000 decisions matched. At 30 inputs/s per player, CPU 35.98 → 6.82 ms per 100800 validations |
| `8511b856` | P2 | `network/snapshot-contract.js` avoids redundant copies of fresh data, including 156783 occupied cells. 9380 decoded snapshots matched |
| `1db94b4e` | P2 | `core/blind.js` speeds up ordinary opponent restores. 47060 captured and 32000 generated restores matched. CPU reduction 18–26% in isolated runs. Compatibility stays at 19 |
| `ab5ab976` | P2 | `odyssey-chapter-build-slicing.test.js` awaits shared sky initialization before comparing builds. No chapter or theme change |

### Verification and limitations

- Typecheck, CI lint, TS ratchet, architecture, boundaries, theme lifecycle, release gates, build, boot, IP and Pages artifacts passed. CI lint permits 31 existing errors and reports 2773 warnings. Modified files lint clean. Twelve build warnings remain. The performance gate lacks a committed Odyssey idle baseline.
- Offline simulation retained the same hashes for 10800 ticks of Standard and 1000-row Infinity at 60/144/240 Hz and irregular intervals, and the cascade fixture. Median tick times changed within noise. No GPU or desktop FPS claim.
- All 60 simulated actors in endurance runs released active pieces, timers, seats, owned handlers and queued recoveries. Ten-minute matches, spectators, Counter, Hot Potato and both Blind variants were exercised separately. Single-player, local modes, rendering, input, audio and UI received shared-suite coverage. Physical controls, sound, visuals and desktop mode transitions were not exercised here.
- All 48 fresh V2 profiles and 207 of 208 V1 profiles passed the strict observer. On 1333584848, P1 counted two singles where the host counted one double, 22 placements before the observed correction. Score, board, next piece and winner agreed. Starting code followed a different path. Swapping in the original recovery functions for that five-second window reproduced all 7031 observations. Absolute group counts remain a release risk.
- Offline verification used `npm test -- --no-cache --reporter=verbose` with disjoint file groups and checked the union against Git. One full run with all files together confirmed the same 34199 passes and three existing skips in 1031.28 seconds. Every original passing case remained. The 123 additions include 105 tests of incoming attacks during drops and clears. The companion ZIP includes the exact seeds, before/after observations, a Git bundle, `reproduce.sh` and offline result checkers. Use `incident`, `trigger`, `strict-counts`, `matched-path`, `recovery` and `mixed` first. The strict reproduction intentionally exits nonzero. For the new 1696 ms trigger, use `bash reproduce.sh "$BEFORE" "$AFTER" trigger` from the extracted kit.

### Morning verification · 15 minutes

Use disposable profiles, the same resolution, High, and the same refresh cap on both builds. Keep the frame graph visible.

1. **3 min.** Launch Standard on High Coast. Hold a direction, rotate and hard-drop repeatedly through clears. Switch focus and return. Check for stuck input, timing spikes and missing flashes.
2. **4 min.** Local versus on High Coast. Trigger back-to-back attacks, a chain and an immediate rematch. Test Blind and Full Blind, confirm hidden cells expire and no markers carry into the next round.
3. **5 min.** With two PCs, start a V1 four-player free-for-all with two bots or two additional players. Hard-drop through incoming attacks and rematch twice. Check colors, control recovery and winner agreement. If only one PC is available, use four local seats to check frame pacing and leave Steam acceptance open.
4. **3 min.** Change theme, enter Infinity, watch the minimap while pausing and resuming, then exit and re-enter. Check frame-time spikes and stale sound or HUD. Record GPU, driver, resolution, Hz, round and timestamp for any issue.

### Recommendations and remaining work

1. **P1** · Reproduce 1302596354 at 120840 ms. A rotation and move preceded a hard drop between two same-hole attacks. Verify the surviving green row using the complete input path before extending `observeSharedHole`. Keep the fallback for uncertain identities.
2. **P1** · Compare grouped clears at each settled placement in `physics.js` and `ffa/resync-sidecar.js`. Test whether existing authoritative checkpoints can repair counters without changing scoring or the wire format. Do not display unverified counts.
3. **P1** · Trace ordered repair delays and stale moves. The 1696 ms interruption included 939 ms behind an attack notice that needed three retries. Of 75 long holds, 72 included retransmission or earlier traffic. Test a bounded delivery strategy in the simulator, including disconnects, rematches and reordered duplicates. Preserve authority and sequence checks.
4. **Tier C** · Run the full [two-machine Steam procedure](TWO_MACHINE_STEAM_VALIDATION.md) before considering protocol changes. Repeat with the host opting into `?wireV2=1` in a fresh session, then return to V1. Compare upload and control recovery. V2 cut bytes by 51.9% on the new seeds, with no clear latency improvement at 2 Mbps.
5. **Tier C** · Capture matched High Coast frame traces on the gaming PC in Standard and four-player play. Separate CPU, GPU and loading times before changing rendering. Electron packaging is blocked offline by the missing runtime. No visual or gameplay tuning was attempted.

Counter mode also needs review. Guest P2 canceled three rows the host inserted on seed 1007042787. Use `bash reproduce.sh "$BEFORE" "$AFTER" cancellations` and compare the attack IDs in `ffa/garbage-insert.js` before changing prediction. Counter lost 357.872 s versus Standard’s 87.920 s across 24 matched games each on the final build. The cancellation alone does not explain this difference.

Rejected scratch trials included late attack prediction, partial collapse, delayed drops and reordered movement copies. They either lacked reliable proof or worsened the tail. All work is committed locally. No branch rollback, push, merge or deployment.

---

## 30 December 2026 · Incoming rows during a hard drop

### Summary

- The saved four-player **1664 ms pause disappeared**, even when the rotation still took 1180 ms to arrive. The guest kept control and reached the host's board.
- On that connection P1's longest wait fell from 1664 to 656 ms across three games. The other 159 four-player profiles were unchanged on the measured counters. Overall p99 stayed at 1008 ms.
- The next reproducible pause is 1376 ms for P3 on 5397347. It involves attacks spent across different placements.
- All published outcomes agreed. Mixed versions, partitions, rematches, host migration, the full test suite and the production build passed. Steam and physical controls still need a live check.

### What changed

**Tier A, `51c86215`.** While the guest was showing a double clear, the host had already inserted four incoming rows and credited a line. The guest discarded those rows, then started a recovery that waited 631 ms behind an earlier rotation. Both fast copies of the readiness message were lost. The guest now checks both orders on a copy, including the outgoing attack. If they agree it applies the missing credit once at the next spawn. Ambiguous cases still use full recovery. No change to gameplay rules, visuals or network protocol.

### Before and after

| Simulated measure | Starting build | Updated build |
|---|---:|---:|
| P1 input held during the exact incident | 1664 ms | 0 ms |
| P1 total active wait, three games | 8784 ms | 6384 ms |
| All guests on that link, total active wait | 16048 ms | 13904 ms |
| All 160 four-player V1 profiles, maximum | 1664 ms | 1376 ms |
| Holds over a second | 70 | 69 |
| p95 / p99 | 752 / 1008 ms | 752 / 1008 ms |
| Commands rejected for a stale placement | 148 | 148 |
| Total board transfer wait behind prior traffic | 244334 ms | 244849 ms |

The broader change in lost input time was −0.08%, within noise. P3's peak on the specific link rose from 560 to 656 ms. Later traffic changes when P1 keeps playing. A separate controlled replay confirmed that commands 400–404 arrived at the same instant in both builds. Only the original guest froze.

- **Trend, 30 December.** Across 172 profiles per build, all 2064 published views agreed in each version over 516 games and 344 rematches. Predicted final rows differing from the host went from 629 to 627 before publication. Separate mixed-version runs passed 12 games. All 20 partitions, 168 migrations and two refresh tests passed.
- **Tests.** Added 19 cases. 376 targeted tests passed. The full suite passed 34076 with three existing skips and zero failures. Deterministic Standard, Infinity and cascade results matched. CI lint stayed at its 31-error baseline. Changed files had no lint errors.
- **Build.** 70 s, 2489 modules. Entry and main closures were 12 KB and 1249 KB. Boot, IP and Pages artifact checks passed. Mixed-import and large-chunk warnings remain. Odyssey has no committed steady-state baseline. No live hardware results.

### Quick live check, about 12 minutes

1. On Steam, start a private four-player timed FFA, two minutes, standard attacks, fixed level 1, cancellation disabled. Keep the usual theme and High quality. On a guest, prepare a double and hard-drop just as two other seats send garbage. Keep moving and rotating through the next spawn.
2. Repeat twice, swapping the guest who receives the attacks. Expect uninterrupted line flashes, one set of incoming rows, matching score and board after settlement, and responsive next-piece input. Compare all results screens and confirm only the host can start the rematches.
3. On a disposable match, have the host leave during a clear. Verify the successor can finish, the next round starts without old rows, and everyone sees the same winner. Save the seat, round, time and both players' logs for any stall. A local rollback is `git revert 51c86215` on a clean review branch.

### Remaining priorities

1. Replay `bash run.sh "$BEFORE" "$AFTER" follow 5397347 156688 P3` from the kit. Confirm the ordering of attacks 63, 64 and 66. The 1376 ms hold includes three retries on a 1215 ms reply. Equal scores hid different boards.
2. Replay `bash run.sh "$BEFORE" "$AFTER" follow 888754938 78920 P2`. Of the 1312 ms pause, 832 ms preceded the reply and 313 ms were spent behind a full snapshot.
3. Review the 372 ms of waiting behind a line-clear event on 525138935 at 303816 ms. Preserve ordered delivery, host authority and the exact recovery fallback.

Local branch `codex/serenity-smoothness-2026-12-30`, starting commit `283a4eb9`. No pushes, deployment or reversions. See the latest Git log for the report commit. The audit has reproduction commands and detailed counters. The replay kit is `Serenity-Blocks-Crossed-Clear-2026-12-30.zip`.

---

## 30 December 2026 · A rotation in flight when an incoming row clears

### Summary

- The reported **1328 ms pause disappeared**. P1 kept the rotated J and received the correct line and points once. Their worst wait across the three games fell to 768 ms.
- In the first 1.5 seconds after each affected connection’s first correction, all 29 guests kept control. Later waits varied. The 0.44% drop in total waiting across 144 profiles is within noise.
- All 1860 published results per version agreed with the host. Both mixed-version directions, rematches, host migration and partition checks passed.
- A new profile exposed a **1664 ms pause in both versions**. A delayed batch of inputs held up the guest's ready message. Live Steam and controller feel remain unverified.
- 34,057 tests passed with three existing skips. One initial Rainbow Terraces timing failure reproduced on both versions in a controlled probe. The unmodified file passed separately. The production build passed.
- Local code commit `58580460` on `codex/serenity-smoothness-2026-12-30` from `992b768d`. No reversions, push or deployment.

### Before versus after

The simulation ran three two-minute games and two rematches per link. Four simulated players, 2 Mbps upload, 80–240 ms one-way delay, 8% loss plus bursts, 2% duplication and 15% reordering. Held input time excludes physics, death and absence of a playable piece.

| Measure | Before | After |
|---|---:|---:|
| P1 on 374521680, total / worst time without control | 10016 / 1328 ms | 8368 / 768 ms |
| P1 holds on that link | 18 | 19 |
| Entire link, total / worst time without control | 20928 / 1328 ms | 18576 / 784 ms |
| Entire link, holds / over one second | 44 / 2 | 42 / 0 |
| First affected seat per changed profile, holds beginning within 1500 ms | 29 | 0 |
| 144 links, cumulative time without control | 2573984 ms | 2562688 ms |
| Holds / over one second | 5910 / 65 | 5890 / 63 |
| 95th / 99th percentile | 752 / 1024 ms | 752 / 1008 ms |
| Worst hold on 128 saved links / 16 new links | 1328 / 1664 ms | 1376 / 1664 ms |
| Rejected movements on a previous piece | 145 | 140 |
| Predicted final boards differing from host before publication | 543 | 534 |
| Published outcomes agreed, including extra checks | 1860 of 1860 | 1860 of 1860 |

**Trend.** On the same 128 saved profiles, time with input held went from 2290464 to 2279040 ms. On the 16 fresh profiles it went from 283520 to 283648 ms. Cumulative time improved on 15 links, was unchanged on 115 and worsened on 14. The mix of later events changes once a player keeps control. Both waits over one second disappeared on the reported link. A different seed, 5397347, had a longer worst wait later in the game.

### Completed improvement

**Tier A, guest board recovery, `58580460`.** The guest used to forget the incoming row when an unconfirmed turn prevented the board check. By the next drop the score could match even though the boards differed. Recovery then cost three retries. In `src/core/multiplayer/ffa/late-garbage.js` the guest can now reproduce a single known row and one pending left or right turn on a copy. The well, score, placement and piece must agree. The guest keeps its piece and awaits a real acknowledgement. A missing command, wall kick, buffered drop or contradictory state leaves normal recovery in charge. The fix changes no gameplay rules, graphics, network protocol or retry policy.

### Verification

- Two new rotation tests failed against the original code. Both pass now along with 13 rejection cases. All 357 targeted tests passed. Standard, Infinity and cascade replay output matched the original byte for byte.
- 31 observed corrections matched the exact outgoing host board and counters. The host applied all 31 rotations. The next spawn matched immediately 28 times. In three cases another attack crossed the drop and the boards matched 416–656 ms after the first correction without losing control.
- Each version completed 465 games with 310 rematches across 155 profiles. Zero stuck seats, failed rematches, send or decode failures. No pending timers remained 20 simulated seconds after disposal. The extra 12 mixed games matched the version used by the guests, with all 48 results in agreement.
- All 20 winner partition cases, 168 host migration cases and two refresh tests passed. Type checking, architecture, lifecycle and CI lint gates passed. Both edited files lint cleanly. The existing project baseline remains 31 errors and 2773 warnings. The Odyssey performance check still lacks committed steady-state measurements.
- Production build passed in 78 seconds. Startup, IP string and Pages artifact checks passed. Static dependencies total 12 KB for entry and 1249 KB for main. Eleven mixed-import warnings remain. Shifting Sands and Odyssey gameplay reveal exceed the 1700 kB warning threshold.

### First checks on a gaming PC · 12 minutes

1. **2 minutes.** Start timed four-player free-for-all on separate Steam clients at fixed level 1, normal attacks and cancellation off. Keep the usual theme and effects. Record the host and a guest.
2. **6 minutes.** Play three two-minute games with two rematches. Have one player attack with a single row as the guest drops a piece. Rotate the next piece left or right immediately. When the incoming row completes a line, check that the turn stays visible, the line scores once and the next lock has the same board, holes, colors and points on both machines. Use the offline kit for exact packet timing.
3. **4 minutes.** Repeat near a wall where the turn needs a kick, then transfer host and start a fresh round. Check authority, winner and queue reset. Allow normal recovery for ambiguous turns. Save the seat, round and recording for any repeatable regression. On a clean test branch, `git revert 58580460` isolates the change.

### Remaining priorities

1. **1664 ms on 946123191, P1 at 195184 ms.** Trace the preceding attack and the ready message's 631 ms wait behind a batch of inputs. Keep the host's sequence and physics requirements intact.
2. **1376 ms on 5397347, P3 at 156688 ms.** Two missing rows from separate attacks and three delivery retries. Investigate individual attack IDs across the next drop.
3. **1312 ms on 888754938, P2 at 78920 ms.** Separate 832 ms before the reply from 313 ms behind a full board update.
4. Study the stale movements in level-9 duel simulations. The 11 additional profiles still reported 720 in both versions.
5. Verify the real Steam session on separate computers, particularly mixed versions and a host departure. These tests cannot measure relay behavior, hardware input latency or GPU performance.

The audit contains the exact commands and limitations. The companion `Serenity-Blocks-Rotation-Recovery-2026-12-30.zip` contains a local Git bundle, the replay tools and evidence.

---

## 30 December 2026 · Correcting two incoming rows when the player already cleared one

### Summary

- The reported **1,376 ms loss of control disappeared** in the saved four-player replay. P3's longest pause across those three games fell from 1,376 to 880 ms.
- The player kept the J piece and all three inputs. Their board and 3,270 points matched the host before the next drop. The next three placements also matched.
- Two other pauses of 1,216 and 432 ms disappeared at the same decision. One link had more waiting later. Across 128 network profiles, the total difference was within noise.
- All 1,656 published player results agreed per version. Live Steam, physical controls and GPU performance still need a real PC.
- 34,042 tests passed, with three existing skips and no failures. The production build and post-build checks passed.
- Local code commit `a4fdd9c1` on `codex/serenity-smoothness-2026-12-30` from `eada58c0`. No push or deployment.

### Before versus after

The four-player comparison used three two-minute games per link, two rematches, the same starting seeds and a common player policy that reacts to the board. Simulated upload was 2 Mbps, one-way delay 80–240 ms, loss 8% plus bursts, duplication 2% and reordering 15%. Input holds exclude time occupied by physics, death or a missing piece.

| Measure | Before | After |
|---|---:|---:|
| P3 on 6243204, total / worst time without control | 6,736 / 1,376 ms | 5,072 / 880 ms |
| All four players on 6243204, total / worst | 19,360 / 1,376 ms | 19,072 / 1,248 ms |
| P2 on 93367344, total / worst | 6,928 / 1,216 ms | 5,984 / 640 ms |
| P3 on 9443919, total / worst | 5,808 / 656 ms | 5,024 / 656 ms |
| All four players on 9443919, total / worst | 14,768 / 672 ms | 16,032 / 976 ms |
| 128 profiles, cumulative time without control | 2,291,456 ms | 2,290,464 ms |
| Holds / over one second | 5,271 / 58 | 5,264 / 57 |
| 95th / 99th percentile | 752 / 1,024 ms | 752 / 1,024 ms |
| Longest hold | 1,376 ms | 1,328 ms |
| Commands rejected on an old placement | 133 | 133 |
| Local final boards different from host before results | 490 | 490 |
| Published outcomes agreed, including extra checks | 1,656 of 1,656 | 1,656 of 1,656 |

The first 206 observations matched in the saved case. At the correction, the host had two incoming rows in an earlier snapshot. P3 had already cleared the first. Resolving both together on the host awarded a different chain. Correcting just the missing row on top of the live board could award the wrong points.

### Completed improvement

**Tier A, multiplayer prediction, `a4fdd9c1`.** For one eligible spawn, the game keeps the well and score from before insertion. It replays the single row and both rows separately. It requires the host's queue, previous clear, counterattack and matching inputs before correcting the well and credit. It preserves current movement and normal host recovery if proof is incomplete. No changes to the rules, visual settings or network protocol.

- All three observed corrections matched the host's board, connected pieces, garbage colors and score. There were 125 unchanged profiles, including all 16 new ones. The total difference of −992 ms (−0.04%) fell within the estimated range of variation. Once controls return, the next moves and network losses can differ.
- An initial full run flagged the changed source fingerprint in the compatibility test. The original host and three updated guests, then the reverse, completed 24 mixed-version matches with 96 agreeing views across both protocols. The metrics matched each guest version exactly. Updated the fingerprint for the prediction hook and retained compatibility version 19. Existing guests can still play but need the updated client for the fix.
- 23 regression cases added. The new positive test failed on the original code. All 44 tests in the file and 246 targeted tests passed. Twenty winner partition cases passed, plus 84 migrations and one refresh per protocol. All ten extra two-, four- and eight-player profiles had unchanged metrics.
- Across 414 matches and 276 rematches per revision, no stuck players, failed rematches, send failures or decode failures. No callbacks remained 20 simulated seconds after teardown. All 133 additional packet validation rejections were older or equal sequence numbers. No increase in stale placement rejections.
- On six profiles, 126 temporary board captures and two combined replays in 18 games. A capture held at most 29 locked pieces. No general speedup or desktop FPS claim.
- Type checking, release checks, architecture and lifecycle checks passed. Lint stayed at 31 existing errors and 2,773 warnings. The four touched files had zero errors and one existing warning. Standard, Infinity and cascade replay output matched the original byte for byte. The Odyssey performance check still lacks steady-state baselines.
- Production build passed in 70 seconds, followed by startup, IP string and Pages artifact checks. Static entry dependencies total 12 KB and main dependencies 1,249 KB. Eleven mixed-import warnings remain. Shifting Sands and Odyssey gameplay reveal exceed the 1,700 kB warning threshold.

### First checks on a gaming PC · 12 minutes

1. **2 minutes.** Use four Steam clients in timed free-for-all with standard attacks, starting level 1, fixed level and cancellation disabled. Leave the normal theme and effects enabled. Record the host and one guest.
2. **6 minutes.** Play three two-minute rounds with two rematches. Have two players send one row each close together while the guest clears a double or triple. Rotate and move the guest's next piece immediately. Look for uninterrupted controls, one insertion per row, the correct holes and colors, matching scores at the next lock and no second credit. Exact packet timing is reproducible with the offline kit.
3. **4 minutes.** Repeat with a host departure and a fresh round. Check authority, winner and queue reset on all screens. A missing or contradictory notice should allow normal recovery. If a repeatable regression appears, save the link conditions, round, seat and video, then revert only the code with `git revert a4fdd9c1` on a clean test branch.

### Remaining priorities

1. **1,328 ms on link 374521680, P1 at 188800 ms.** The player rotated once before the host's single-row credit arrived. In `late-garbage.js`, investigate replaying one demonstrably safe rotation on a copy. Require exact board and score agreement and reject wall kicks. The original reply needed three retries.
2. **1,312 ms on 888754938, P2 at 78920 ms.** Separate 832 ms before the send from 313 ms behind a full board update. Replay the pre-send decision and count unavailable frames.
3. **1,248 ms on 6243204, P1 at 235872 ms.** A reply waited 651 ms behind a full board update while two players needed recovery. Preserve the shared baseline and the input safeguards in `resync-input-barrier.js`.
4. The extra profiles still had 720 stale placement rejections. Compare the host and player at the first send in the level-9 duel cases before considering delivery changes. Never replay a command on the following piece.
5. Check the real Steam session on separate computers. The local fixture cannot measure relay behavior, controller latency or the GPU.

No reversions or incomplete changes. The audit contains the exact commands, test conditions and validation limits. The accompanying local QA kit contains the paired observations, repeatable scenarios and a Git bundle.

---

## 30 December 2026 · Keeping control when incoming rows cross a drop or a cascade

### TL;DR

- Both reported 1,408 ms pauses disappeared when replaying the same lead-up. In each isolated test the affected player's worst remaining pause was 752 ms across three matches.
- With all changes enabled from the start, those players' longest pauses were 752 and 800 ms. The second player spent 480 ms more waiting overall.
- Across 112 four-player links, holds over one second fell from 51 to 48. Total time without control was effectively flat. Late placement rejections rose from 98 to 110.
- All 49 observed corrections matched the host. Published results agreed in 1,452 of 1,452 player views per version. Real Steam relay testing is still needed.
- 34,019 tests passed with three existing skips. Production build and artifact checks passed.
- Local change `52d1a7db` on `codex/serenity-smoothness-2026-12-30` from `681e976c`. No push or deployment.

### Before versus after

The simulation ran three two-minute games with two rematches per connection. It used the same starting seeds and player policy, 2 Mbps upload, 80–240 ms one-way delay, loss, bursts, duplicates and reordering. With both fixes enabled the second replay changes earlier. An additional isolated run delayed activation until just before each incident to compare the same lead-up.

| Measure | Before | After |
|---|---:|---:|
| P3 on 3800087, total / worst time without control | 7,456 / 1,408 ms | 3,552 / 752 ms |
| P1 on 8353876, total / worst time without control | 8,576 / 1,408 ms | 9,056 / 800 ms |
| Original 96 links, pauses over one second | 36 | 35 |
| Fresh 16 links, pauses over one second | 15 | 13 |
| Combined 112, total time without control | 1,999.824 s | 2,004.016 s |
| Combined 112, p95 / p99 / maximum pause | 752 / 1,024 / 1,408 ms | 752 / 1,008 / 1,376 ms |
| Combined 112, predicted final boards with different rows | 421 | 429 |
| Late commands rejected on those links | 98 | 110 |
| New regression file | 3 failed, 18 passed | 21 passed |

Trend for the same 96 connections, 30 December. Peak pause 1,408 → 1,376 ms, p99 unchanged at 992 ms, total time without control 1,713.488 → 1,717.792 s (+0.25%). The wider results are too variable to claim a general speedup. The targeted benefit is avoiding an unnecessary stop for a board download at two verified points in play.

### Completed improvement

Both changes are in `52d1a7db`, Tier A, four-player recovery. No game rules, network packet formats, input timing, visual effects, dependencies or stored settings changed.

- **Hard drop.** The host used two consecutive attack numbers for one incoming row and the player's own outgoing attack. The peer now recognizes the outgoing confirmation and restores only the verified incoming row. The next piece matched on both sides at 23 lines and 9,730 points.
- **Cascade.** The player had already spawned the next piece when the client learned of six incoming rows. The client can now check the settled well, replay the insertion and outstanding controls on a copy, then apply those rows once before the next drop. Both sides reached 82 lines and 36,940 points. Ambiguous cases still request a board.
- **Checks.** All 223 focused tests, 20 partition cases, 168 migration cases and two refresh tests passed. The wider comparison covered 363 games per revision. Eight of nine extra player-count and protocol comparisons had identical metrics. One four-player V2 test added 1,440 ms of total interruption across three games. No send or decode failures. Validation rejections remain under simulated impairment.
- **Engineering.** Type checking, CI lint and architecture gates passed. The repository retains its 31 existing lint errors. Standard, Infinity and cascade verification matched the original byte for byte. Vite built in 71 seconds. Entry and main startup dependencies were 12 KB and 1,249 KB respectively. Existing mixed-import and large-chunk warnings remain.

### First 15 minutes on a gaming PC

- **0–3 min.** Set up four machines on the same revision with Steam relay networking, FFA, two-minute timer, level 1 and garbage cancellation off. Keep the existing theme and graphics settings. Start recording each player's screen.
- **3–8 min.** Trade attacks as a player finishes a clear and immediately hard drops. Repeat with two opponents sending successive bursts during a multi-wave clear. Rotate and move before dropping. Check that the rows, colors and holes appear once, the new piece keeps its position and input continues. Compare line totals and the next settled board with the host.
- **8–12 min.** Play two rematches. Leave as host during a clear on the last one. Check that nobody inherits a previous burst, all peers agree on results, controls unlock and only the new host can restart.
- **12–15 min.** Compare recordings and note which player, attack, piece and input preceded any pause. If a new duplicate row or an incorrect board appears, isolate with `git revert 52d1a7db` on a test branch and repeat the same sequence.

### Remaining work in priority order

1. Reproduce the separate 1,376 ms pause on link 6243204, P3 in round 2. The peer had spent attack 57 but the host still showed both 57 and 58. Test whether both can be replayed safely from an earlier board in `src/core/multiplayer/ffa/late-garbage.js`. Replaying already counted damage would corrupt the score.
2. Trace the 100 of 110 late commands sent on the intended piece before the host advanced. Compare input send and receive times with gravity locks in `src/core/multiplayer/ffa/input-defer.js`. Keep rejection of commands for old pieces.
3. Investigate three retries on each of links 374521680 and 7101887. Compare delivery time and bandwidth in `src/core/steam/steam-networking.js` before changing retry behavior.
4. Compare the last predicted grids with published results in `src/core/multiplayer/ffa/result-boards.js`. The two can still differ before the final board arrives.
5. Check on real relays under effects load. CPU simulations cannot measure desktop frame pacing, independent machines or Steam routing. No code change was reverted. No gameplay or visual tuning was attempted.

See `docs/AUTONOMOUS_OPTIMIZATION_AUDIT.md` for evidence. The local archive `Serenity-Blocks-Crossed-Rows-2026-12-30.zip` contains both reports, a Git bundle, the fixture, exact reproduction commands and compact results.

---

## 30 December 2026 · Keeping control when late garbage clears a line

### TL;DR

- The reported 1,536 ms freeze disappeared in the matched four-player replay. The affected player's worst interruption fell to 704 ms over three games.
- Only the host had counted a line cleared by late garbage. The peer can now prove and apply exactly one missed clear without stopping to download a board.
- On 16 fresh connections, 15 players paused within 1.5 seconds of the first matching situation before the fix. None paused in that window after it. All 77 corrections matched the host and preserved the piece and gravity clock.
- Across all 96 four-player scenarios the longest hold fell to 1,408 ms, but the count over a second rose from 34 to 36. Long freezes remain a release risk.
- All 33,998 executed tests passed, with three existing skips. All 1,260 published results per version agreed. Verify on real Steam relays.
- Local code `bf664ff2` on `codex/serenity-smoothness-2026-12-30`. Started at `6c277fe8`. No push or deployment.

### Before versus after

The replay counts milliseconds without control when the player was alive and had a playable piece. The four-player tests used the same seeds, two rematches and three two-minute games per connection. Each sender had 2 Mbps upload with 80–240 ms one-way delay, loss, bursts, duplicates and reordering. These are simulated sessions. The results cannot measure desktop FPS or predict a particular relay.

| Measure | Before | After |
|---|---:|---:|
| Reported P2 incident | 1,536 ms | No hold |
| Total P2 time without control on this link | 2,816 ms | 2,160 ms |
| All seats on this same link | 17,248 ms | 19,696 ms |
| All 96 links, holds | 4,162 | 3,982 |
| All 96, active time | 1,810.304 s | 1,713.488 s |
| All 96, p95 / p99 | 752 / 992 ms | 736 / 992 ms |
| All 96, holds over one second | 34 | 36 |
| All 96, stale placement rejections | 88 | 77 |
| All 96, predicted final boards with different rows | 373 | 358 |
| Fresh 16, active time | 305.520 s | 268.304 s |

Total time without control fell by 4.0% on the original 80 scenarios and by 12.2% on the fresh 16. The overall 5.35% difference is small. A changed input can affect every subsequent attack and simulated packet loss. Results varied across connections. Final board predictions can differ despite agreement on published results.

### Completed improvement

**Multiplayer recovery · `bf664ff2` · Tier B.** `src/core/multiplayer/ffa/late-garbage.js` replays one known incoming attack on a copy of the peer's board. It keeps the result only when the score, lines, progress, cells, piece connections, garbage colours, input sequence and piece state match the host. Ambiguous cases still request full recovery. No extra packets, changes to game rules or reductions in visual quality.

In the original incident the host had to finish the player's cascade, then retransmit the board twice. Correcting four late rows 496 ms before the pause avoided that transfer. The host and peer agreed at four consecutive placements when compared after the same inputs. Fifteen new tests cover valid and rejected corrections in `tests/unit/online-session-attack-parity.test.js`.

### Verification

- All 202 focused tests, 20 partition cases, 84 migration and recovery cases per protocol and both snapshot refresh checks passed.
- The two-, four- and eight-player tests covered 315 rounds and 210 rematches per version. No stuck finish, failed send, decode failure or outstanding callback after 20 simulated seconds. I reran the cross-protocol checks after editing a running QA wrapper caused a shell error. All 18 scenario summaries matched exactly.
- Type, architecture, lifecycle, boundary, release and CI lint checks passed. Both changed files are clean. The repository lint count remains at its existing 31-error baseline with 2773 warnings. Standard and Infinity results over 10,800 ticks each and the deep cascade matched the original code byte for byte.
- Vite built in 75 seconds. The main script was 1,256.73 kB (376.33 kB gzip). Entry and main static closures were 12 and 1,249 KB. Boot, IP and local Pages artifact checks passed. Eleven mixed-import warnings remain, and Shifting Sands and Odyssey reveal exceed 1,700 kB.

### First checks on a gaming PC · 12 minutes with the clients ready

1. **Five minutes.** Use four Steam players in timed FFA, level 1, two minutes, cancellation off. Play on the usual High settings. Hard-drop while two opponents clear lines. Move the next piece immediately. Compare the host and recipient after each lock for a single score award and matching rows. Watch for a stuck piece, a garbage meter rebound or extra attack.
2. **Four minutes.** Rematch twice, including one game with cancellation on. Confirm no prior-round rows return. On a poor connection let the host leave during a cascade. Check that the successor publishes one result and clients regain control.
3. **Three minutes.** Try a level 9 duel with level progression. Send quick rotations and drops near the floor. Check for late moves reaching the wrong piece. Capture both views and logs with timestamps if an input stalls or a score diverges.

If a regression is confirmed, isolate this one change with `git revert bf664ff2` on a local review branch.

### Remaining work in priority order

1. Trace the two remaining 1,408 ms holds. Link 3800087 missed a single row across successive attacks. Link 8353876 missed two three-row bursts while the peer entered another cascade. The accompanying archive includes a reproduction command and traces for both.
2. Reproduce the improvement and remaining delays over actual Steam relays. Keep reliable board delivery and migration rules intact.
3. Investigate stale movement at high speed. In the protocol 1 level 9 duel on 1217, rejections rose from 89 to 103. None targeted a corrected placement. Verify the input and host clocks before changing the rejection rule.
4. Align predicted end boards by command and placement, and account for validation failures by reason.
5. Check packaged Electron on a release machine. The binary was unavailable offline. Release configuration still needs a Steam AppID and privacy contact. No hardware frame-rate or rendering claims.

Detailed evidence and commands are in `docs/AUTONOMOUS_OPTIMIZATION_AUDIT.md`. The archive contains the local Git bundle and replay tools. No game change was reverted. Use `git log -1 --oneline` for the latest report checkpoint.

---

## 30 December 2026 · Recovering during a burst of lost replies

### TL;DR

- The reported four-player pause fell from 1440 to 1200 ms with identical board delivery time. The ordinary simulation measured 1184 ms.
- The player can now repeat a small acknowledgement during a long recovery after replaying at least six inputs. It never repeats the moves themselves.
- Overall interruption time was essentially flat. Across 80 four-player connections the number of pauses over one second went from 29 to 30. The longest on the 16 additional links was 1536 ms in both versions.
- All 1068 player views agreed on the published results across 267 rounds per version. All 33983 executed tests passed. Three existing skips remain.
- Verify on real Steam relays before release. Local change `999e02fc` on `codex/serenity-smoothness-2026-12-30`. No push or deployment.

### Before versus after

The clock below measures time without control while the player was alive and had a playable piece. The four-player tests used three two-minute games per connection with two rematches. Same game and network seeds, 2 Mbps upload, 80–240 ms one-way delays, loss bursts, duplication and reordering. These are simulated sessions running in one process.

| Measure | Starting commit 7110c66a | After |
|---|---:|---:|
| Reported pause, same repair delay | 1440 ms | 1200 ms |
| Reported pause in ordinary simulation | 1440 ms | 1184 ms |
| Original 64 links, p95 / p99 / maximum | 752 / 976 / 1440 ms | 752 / 976 / 1392 ms |
| Original 64 links, total active hold time | 1212320 ms | 1218960 ms |
| Original 64 links, holds over one second | 19 | 21 |
| Additional 16 links, p95 / p99 / maximum | 768 / 1088 / 1536 ms | 768 / 1088 / 1536 ms |
| Additional 16 links, holds over one second | 10 | 9 |
| All 80 links, stale placements rejected | 81 | 70 |
| All 80 links, predictions with different final rows | 315 | 308 |
| All 80 links, published result views agreed | 960 / 960 | 960 / 960 |
| Nine other player-count and protocol checks | 108 / 108 | 108 / 108 |

Changed traffic can alter which later packets the simulator loses. With the new replies using a separate copy of the loss pattern, only the reported connection changed. The 16.7% gain is specific to the matched incident. The aggregate change in interruption time across all 80 links was +0.44%, within variation. No general improvement in latency or stale inputs has been established.

### Completed improvement

- **Multiplayer recovery** · `999e02fc` · Tier B. In round two on link 9443919 the first two fast replies disappeared and the ordered reply took three retransmissions. The host received the answer 240 ms sooner. The original delivery path remains available.
- The broader prototype added 56 packets and produced 28 pauses over a second on the 64 links. It was discarded. The final version added five packets totaling 1838 bytes. No change to movement timing, board rules, graphics, Steam settings or packet formats.
- Ten new regression cases. All 131 focused checks passed. In 288 paired fixed-loss cases across both protocols, 12 pauses shortened by 208–304 ms, 276 stayed equal and none lengthened. All 20 partition cases, 168 election and migration checks and two snapshot refresh checks passed.

The full offline suite passed in three groups, covering every tracked test file once. An earlier parallel run exceeded three time limits. Rainbark, Spring geometry and the protocol source check all passed in isolation without changing their limits. Type, import, architecture, lifecycle and release gates passed. CI lint matched the existing 31-error baseline. Changed JavaScript files were clean. Deterministic Standard, Infinity and cascade outputs matched. Production Vite build 76 s. Main script 1256.73 kB, gzip 376.33 kB. Entry and main static closures 12 and 1249 KB. Eleven mixed-import warnings and two chunks above 1700 kB remain (Shifting Sands and Odyssey reveal). Boot closure, IP scan and local Pages artifact checks passed. The budget gate had no idle baseline. The release checker still warns about the Steam AppID and privacy contact.

| Trend | Passed / failed / skipped | Matched incident | Original 64 links, p99 / maximum |
|---|---|---|---|
| 30 December, burst recovery | 33983 / 0 / 3 | 1440 → 1200 ms | 976 / 1392 ms |

### Morning verification checklist

1. **3 minutes.** Use four Steam clients on the same build. Start online FFA at level 1, two-minute timer, default theme and unchanged High settings. Capture host and one guest's network events.
2. **7 minutes.** Play three rounds with two rematches. On the guest, move, rotate and hard drop through successive line clears. If a link simulator is available, reproduce 80–240 ms one-way delay and bursts of three losses on the guest. Compare winner, scores and boards after each round. Verify that controls resume and a late reply never applies a repair twice.
3. **4 minutes.** Compare request IDs in the traces. After six or more replayed commands, only the first repeated request can enable up to two extra bare replies at least 50 ms apart. A shorter replay should add none. A clean connection may never need recovery. If control sticks or repairs repeat, save both traces and test `git revert 999e02fc` on a separate local branch.

### Remaining work and recommendations

1. Inspect returning board transfers in `src/core/multiplayer/ffa/resync-coordinator.js` and `resync-payload.js`. Links 77681761 and 6388077 each needed two retransmissions. Measure the effect of loss on small repairs while preserving a single authoritative application.
2. Confirm actual relay delays, packet sizes and upload contention before changing transport policy. The 1536 ms case also waited 460 ms between host acceptance and sending the board while the recovering player's own physics finished.
3. Trace rejection reasons in `src/core/steam/steam-networking.js`. Send and decode failures were zero, but the simulated validator continued rejecting traffic.
4. Compare predicted and authoritative boards at matching simulation ticks. Keep the guard that prevents late commands from moving the next piece.
5. Test controller response and high-refresh frame pacing on a gaming PC. Live Steam, GPU behavior and packaged Electron were unavailable. No committed reverts or remaining implementation work in this change.

---

## 30 December 2026 · Giving a slow recovery reply time to arrive

### TL;DR

- At the same simulated network delay, the reported four-player pause fell from 1520 to 992 ms. A redundant request no longer held up the repair for 531 ms.
- The first retry and five-second timeout are unchanged. Only the second retry can move by 100 ms. The host still needs the player's reply.
- Across 64 connections the total time without control was essentially unchanged. The longest remaining pause was 1440 ms. Two fast replies were lost and the reliable reply needed three retransmissions.
- All 33973 executed tests passed, with three existing skips. The next local check is a four-player match over real Steam relays.
- Code commit `a0b263a0` on `codex/serenity-smoothness-2026-12-30`. No reversions, pushes or deployment.

### Before versus after

| Four players, three rounds per link | Starting commit 79b88dd4 | Revised |
|---|---:|---:|
| Original player's pause with the same repair delay | 1520 ms | 992 ms |
| Original player's pause in ordinary simulation | 1520 ms | 896 ms |
| Maximum in that three-round run | 1520 ms | 1024 ms |
| Total active hold time in that run | 15264 ms | 16256 ms |
| All 64 connections, total loss of active control | 1214064 ms | 1212320 ms |
| Pauses longer than a second | 22 | 19 |
| p95 / p99 / maximum hold | 752 / 992 / 1520 ms | 752 / 976 / 1440 ms |
| Repairs waiting behind PREPARE | 69 | 59 |
| Published match results agreed, 192 rounds | 768 / 768 | 768 / 768 |
| Stale inputs rejected | 62 | 63 |
| Predicted end boards with different rows from host capture | 246 | 251 |

The controlled incident improved by 34.7%. Across all connections the 0.14% difference in total interruption was noise. Pauses above one second decreased in this run, with too few observations to establish a general effect. The 16 new links recorded five additional stale inputs. All stale placement rejections were for a piece that had already locked. Local predictions can differ at round end even when the published results agree.

Vite completed in 73 s. Main script 1256.73 kB, 376.33 kB gzip. Static entry and main totaled 12 KB and 1249 KB respectively. Eleven mixed-import warnings and two large chunks remain. Boot closure, IP and local Pages artifact checks passed. Type checking, architecture, lifecycle and import checks passed. CI lint matched the existing 31-error baseline. Changed JavaScript files had zero findings.

| Trend | Passed / failed / skipped | Matched incident | First changed pauses with matched network draws |
|---|---|---|---|
| 30 December, recovery reply | 33973 / 0 / 3 | 1520 → 992 ms | 6 shorter, 14 equal, 0 longer |

### Completed improvement

- H1, Tier B, `a0b263a0`. The host gives the first retry's response more time only after new input arrived and the transport accepted the retry. This leaves space for a repair on the same connection. It takes the extra 100 ms from the following wait. A lost reply can delay the second retry, but every retry still fits in the original window.
- Seven new tests. The 207 targeted tests, 20 partition cases, 84 election and recovery checks per protocol and both refresh cases passed. Eight additional network comparisons covering two, four and eight players matched the control metrics exactly. Single-player and Infinity replays and a deep cascade matched the control byte for byte.
- Twenty connections showed a changed retry. In ordinary simulation the first affected hold was shorter seven times, unchanged three times and longer ten times. Changing packet order also changes later random delays. After matching the original retry draws, the same 20 holds totaled 10576 → 9872 ms. Treat that sample as a check of the mechanism.
- The companion archive `Serenity-Blocks-Handshake-2026-12-30.zip` includes scripts, summaries and a Git bundle. Command details and the full comparison are in `docs/AUTONOMOUS_OPTIMIZATION_AUDIT.md`.

### Morning verification on a prepared PC

Allow 12 minutes with four clients already set up. Leave graphics and frame caps as they are.

1. In two minutes, create a private timed free-for-all with the default protocol, level 1 and two-minute rounds. Keep the same theme on all clients. Enable existing network diagnostics. Confirm all four seats agree on the roster.
2. Play three rounds with two rematches. Have one player move, rotate and hard-drop repeatedly while another clears lines. If available, use a test connection with 2 Mbps upload and loss. Check the first and last pieces of each round, other players' boards, the final stats and the winner.
3. In the last four minutes, compare the affected peer's input hold with the host's PREPARE, READY and repair timestamps. Expect the first retry near 500 ms, a possible second at 1100 ms, and no new request for that token after READY. Verify that a missing reply still times out and control returns after a repair. If the change causes a regression, save both traces and run `git revert a0b263a0` on a test branch.

### Recommendations and remaining work

1. Reproduce the 1440 ms hold on 9443919. Test one bounded extra fast reply in `ffa/resync-input-barrier-adapter.js` with duplicate, wrong-round and lost packets. Measure bytes, queue delay and the full panel before considering it. Extra traffic can make other holds worse.
2. Trace the full update on 94828 in `ffa/snapshot-codec.js`. It held up P3's repair by 599 ms. Check that other boards keep receiving full updates if prioritizing a repair.
3. Align local and host snapshots at the same simulation tick before classifying remaining row differences. Compare placement, round, life and sequence on 1688759 and 9443919.
4. Inspect the cases already behind at first send in `ffa/input-defer.js`. Preserve the guard that stops old inputs from moving the next piece.
5. Check native relay timing and high-refresh responsiveness on hardware. The cloud run used simulated clients and did not verify real rendering, Steam or packaged Electron. The Electron binary and an idle performance baseline were unavailable offline. No graphics, gameplay, dependency or save changes.

---

## 30 December 2026 · Four-player recovery follow-up

### TL;DR

- Under matched simulated network delays the reported 992 ms pause fell to 464 ms. The repair waited 0 instead of 535 ms behind an earlier reliable board update. The ordinary rerun measured 432 ms.
- The other boards still receive updates. The host keeps normal full refreshes during overlapping recoveries and when the affected player is clearing.
- Across 80 four-player connections the total change was within variation. Pauses above one second rose from 28 to 30. A separate 1520 ms case remains. Live Steam relay testing is the first local check.
- All 33,966 executed tests passed, three existing skips. Production and Pages artifact checks passed. Code commit `dda263c9` on `codex/serenity-smoothness-2026-12-30`. No reversions, pushes or deployment.

### Before versus after

| Four-player default protocol | Starting branch at 2aac7c06 | Revised |
|---|---:|---:|
| Original player's pause, same independent delays | 992 ms | 464 ms |
| Original native replay, maximum over three rounds | 992 ms | 896 ms |
| Live updates applied by that player in the original 992 ms | 5 | 16 |
| Published match results agreed, 240 rounds | 960 / 960 | 960 / 960 |
| Cumulative active interruption across 80 links | 1510384 ms | 1503744 ms |
| Cumulative repair wait behind full boards | 57640 ms | 53146 ms |
| p95 / p99 / maximum active pause | 752 / 992 / 1520 ms | 752 / 976 / 1520 ms |
| Repair retransmissions in the simulator | 266 | 289 |
| Late movement rejections | 104 | 88 |

All 80 comparisons use three two-minute rounds, four players, identical input scripts and seeds, 2 Mbps upload, 80–240 ms delays and simulated loss, duplication and reordering. The new schedule changes later random draws. On the first affected hold in 36 runs the repair's total queue wait fell 1798 → 536 ms. Across all players the total interruption changed by −0.44%. The variation between connections was larger. See the [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for all panels, confidence intervals, adverse results, device limitations and commands.

### Verification

The full suite ran in two groups, 173.27 s for the two large asset tests and 1300.50 s for the rest. The extra eight tests account for the difference from the previous 33958 passes. Type, import, architecture, lifecycle and CI lint checks passed at the existing limits. The CI lint count stayed at 31 errors and 2773 warnings. Changed JS files have zero lint errors and two existing warnings. Standard, Infinity and cascade simulation digests matched the starting source exactly.

Vite took 80 s. Main script 1256.73 kB, 376.32 kB gzip. Static entry and main closures were 12 and 1249 KB. Eleven mixed-import warnings and two large chunks remain. Boot closure, IP strings and local Pages artifact validation passed. A hardware budget comparison is unavailable because there is no committed idle baseline. The offline Electron executable is absent. Store AppID and privacy contact warnings remain.

| Session trend | Passed / failed / skipped | Active hold on the original peer, matched draws | Published result agreement on 80 default four-player links |
|---|---|---|---|
| 30 December, recovery follow-up | 33966 / 0 / 3 | 992 → 464 ms | 960 / 960 on both versions |

### Completed improvement

- R1, Tier B, commit dda263c9. After recognizing an input replay, the host can briefly send only the changes since its last full board update. That leaves room for the incoming repair. This applies for less than 100 ms when a single player is recovering and their board has an active piece and no clear in progress. The first full update, forced refreshes and roster changes still take priority. A missing reply cannot prolong the delay. No gameplay, security, codec or graphics changes.
- Eight new permanent tests cover scheduling, duplicate inputs, loss, fresh rounds, active clears, simultaneous recoveries and live updates to all three peers. All 107 focused tests passed. The supplemental kit passed 20 partition cases, 84 election and host migration cases per protocol and both sender deadline checks.
- The two-player and eight-player comparisons completed. Eight-player maxima stayed 752 ms on V1 and 1104 ms on V2. In the 16 extra duels per protocol the p99 held at 928 ms on both. The worst V2 duel grew from 1072 to 1264 ms. Do not infer a general latency improvement.
- In the four-player group, every published result matched. Predicted boards at local round end and the host's final capture still sometimes differed. The most useful check is to compare both at the same tick before changing gameplay.

### Morning verification on a prepared PC

Allow 12 minutes with four clients already set up for Steam relay play. Keep graphics, resolution and frame cap unchanged.

1. In two minutes, open a private four-seat free-for-all with the default protocol, level 1, two-minute timer. Confirm that all clients see the same roster. Keep the usual theme and enable the existing network diagnostics.
2. Play three timed rounds and use two rematches. On a controlled test link, use 2 Mbps upload and delayed or lossy traffic if available. While one peer repeatedly moves, rotates and hard-drops, have a different player clear lines. Expect all opponent boards to keep moving, no repeated move after a recovery and the same winner and standings on every screen.
3. In the last four minutes, compare the affected client's input hold with the host's PREPARE, READY, full frame and repair timestamps. Check the first piece after each rematch. Save a trace if a baseline is lost, a winner differs or recovery stays frozen. For a confirmed regression the independent rollback is `git revert dda263c9` on a test branch.

### Recommendations and remaining work

1. Reproduce link 6054883 with `bash run.sh "$BEFORE" "$AFTER" panel`. Its worst 1520 ms hold involved a lost fast reply and a repeated PREPARE blocking the repair by 531 ms. Examine `scheduleHostPrepareRetry` in `src/core/multiplayer/ffa/resync-input-barrier.js`. Preserve the case where the initial message is lost.
2. Trace the late inputs and full frame on 94828. A 1216 ms hold included 599 ms of waiting with no qualifying replay beforehand. Confirm actual relay ordering before changing transport priorities.
3. On 7434684 with optional V2 the separate 992 ms hold involved two retries of the repair itself. Measure packet retries and local display gaps on real hardware.
4. Inspect predicted end boards in `ffa-p2p-game-state.js` at equivalent simulation points. Verify that final counters remain authoritative.
5. Increase the independent high-speed duel sample. V2 link 855436 had 117 → 171 rejected late placements while the larger sample went from 2074 to 2024. Preserve rejection of expired input.


### Recovery and replay files

Started from `2aac7c06348e40f5ad51c716313941df881113d1`. The branch and all work remain local. The incremental bundle in `Serenity-Blocks-Repair-2026-12-30.zip` requires `a99af958` and includes the prior smoothness work. See the included README and [audit](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for reproduction commands and full results. Use `git log -2 --oneline` for the report and code checkpoints.

---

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
