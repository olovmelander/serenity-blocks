# Autonomous optimization audit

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
