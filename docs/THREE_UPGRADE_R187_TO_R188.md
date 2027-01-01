# Three.js r187 to r188

See the [owner checklist](OVERNIGHT_HANDOFF_REPORT.md) for the latest results and [audit log](AUTONOMOUS_OPTIMIZATION_AUDIT.md) for individual reproductions. The following plan and first build results describe the original switch. The overnight follow-up tested recovery, resource ownership and additional surfaces.

## Release on main

[PR #583](https://github.com/olovmelander/serenity-blocks/pull/583) applies the 38 renderer changes to `a99af958` separately from 91 earlier local commits. Its release candidate `eb36f6d9` passed 33,994 tests with one existing skip, all three replay checks and 18 simulated graphics recoveries. The build contained the same 1,588,047-byte renderer. Historical commit IDs and counts below refer to the original engineering checkout. Use the [release rollback instructions](#recovery) for this PR.

## Upgrade plan

The local branch `codex/three-r188` starts at `7662f6f3`. The user requested the switch to exactly `three@0.188.0` and improvements enabled by it. Follow ADR-0007, ADR-0016 and ADR-0018 through ADR-0020. Keep the Vite chunk boundary, gameplay, quality tiers and fallbacks intact. No deployment.

1. Inspect the npm tarball, installed source and shipped bundles. Record a focused baseline on r187, repeat on an isolated r188 tree and build the same shader graphs on both backends.
2. Check async render and compute creation, binding restoration, shader warm-up, GPU timing and cleanup. Land shared compatibility fixes on r187 first, retaining coverage for failed, timed-out, hidden and overlapping work.
3. Switch the manifest, lock, version-specific contracts, notices and both copies of the renderer guidance together. Verify the exact installed dependency and keep the switch reversible in one commit.
4. Quantify relevant native improvements with the game's own code. Prefer removal of redundant work where the new library guarantees equivalent behavior. Avoid speculative changes to materials or effects.
5. Check shader builds, visual samples where available, the full suite, static gates and production assets. Recheck the real GPU theme matrix, WebGL fallback, Odyssey and frame pacing on hardware before release.

## Baseline

- Linux, Node 24.22.3, npm 11.19.1. The source and built distribution in the npm pack archive have revision 188. Its SHA-512 matched registry integrity. No physical GPU device is exposed to this environment.
- On the r187 checkout, 24 targeted files passed (423 tests, two existing skips). With the same application code and the r188 package in a disposable tree, 38 tests across nine files failed. The old contracts and fixtures pin private implementation details of the renderer. Shader and game-level validation are separate from these checks.

## What changed

The local build runs exactly `three@0.188.0`. The real GPU release check in ADR-0018 is still open. No gameplay, shader formula, artwork, graphics preset, frame cap, render scale, device flag or network code was changed.

| Commit | Reason and result |
| --- | --- |
| `80c95946` | PMREM now follows the cube-map generator used by r188. It warms the equirectangular, GGX and integration passes, with a matching render target. Five checks passed on each release. |
| `82e32eed` | Renderer retirement waits for the shared r188 timestamp pool as well as the older per-kind pools. Nineteen lifecycle checks passed on each release. |
| `b873ea52` | Exact dependency switch, private API contracts, frame sampling, warm-up, production noise filter, notices and mirrored three.js guidance. |
| `e2428524` | Trim unused renderer exports. Keep one lazy chunk and prove the same renderer classes are used across warm-up and theme entry. |

### Renderer compatibility

- The r188 renderer saves and restores its own bindings before yielding. The old global repair and per-object snapshots are gone. Odyssey now observes only the end of the current renderer's queue, which lets the next job start while the GPU finishes compiling. Its old override exposed the post-processing target to callers waiting between builds. A failing integration test drove the native queue across two objects and a live target switch. The fix preserves the live target, cube face, mip level and multiple render targets.
- The new node builder builds a whole object synchronously. Hidden builds still start outside the frame that found them. They yield after a 6 ms task budget, with one unavoidable risk that a single heavy object can overrun it. A synthetic batch of 128 cheap objects went from 128 microtask turns to one. The first-draw allowance stays at four. The compute path retains its pending-dispatch and rejection guards while the native renderer shares compilation of a single node version.
- GPU timing in r188 is opt-in. The old timestamp flag and resolver no longer measure the work. Black Hole, Wolfhour, Odyssey, the playground and diagnostic scripts now sample through the timer API and preserve render/compute attribution. WebGPU snapshots a timer at pass begin. Closing it there prevents nested passes from being counted twice. WebGL2 measures the outer commands. Unsupported, incomplete and stale results are discarded.
- r188 moved the node library to `build/three.nodes.js`. The production filter again removes the unused third-party noise implementation before bundling. A generated two-material WGSL check covers the upstream fix to uniform-dependent layout functions and includes a broken-shader control.

### Measured work

| Matched workload | r187 | r188 | Interpretation |
| --- | ---: | ---: | --- |
| Nimbus Veil, 1 / 8 / 16 / 32 consecutive sparkles | 4 / 32 / 64 / 128 | 4 / 4 / 4 / 4 | Calls to a recorded WebGPU queue using the installed upload implementation. Both versions wrote 64 / 512 / 1,024 / 2,048 bytes. |
| Two changing integer uniforms over 10,000 updates | 20,000 | 2 | Distinct typed array views. Every signed and unsigned value matched. |
| Starter and Nimbus shader text, Minimal / Extreme WGSL | 16,902 / 17,334 | 15,214 / 15,646 | Sum of generated source lengths. |
| Same GLSL builds | 17,393 / 17,826 | 16,040 / 16,453 | All 32 generated shader stages changed. Shorter source alone establishes no GPU speedup. |

These are operation counts or static sizes. They give no estimate of frame rate, frame-time percentiles or memory use on a gaming PC. The two reductions in upload work come from r188 itself. The application still submits only modified ranges. A regression test covers gaps, overlap and out-of-order writes.

## Production assets

The desktop and Pages build keeps a single lazy Three.js chunk. The boot warm-up and the pipeline manager load a two-export entry in that same chunk. Breathwork and Infinity Ascent use it too. Blood Moon and Parhelion already import the classes they use. Passing the full library into either effect forced Rollup to retain unused exports.

| Production build | Three.js bytes | Vite gzip kB | Entry / main static closures |
| --- | ---: | ---: | --- |
| r187 at `7662f6f3` | 1,677,383 | 459.92 | 12 / 1,250 KiB |
| r188 at `b873ea52` | 1,758,370 | 487.58 | 12 / 1,249 KiB |
| r188 with narrower imports at `e2428524` | 1,588,047 | 438.25 | 12 / 1,249 KiB |

The initial r188 bump added 80,987 bytes. Narrowing the imports removes 170,323 bytes (9.7%) relative to the bump and 89,336 bytes (5.3%) relative to r187. File sizes are static build results. Network time depends on compression, caching and the connection. The build still reports 11 mixed static/dynamic import warnings and large Shifting Sands and Odyssey reveal chunks.

- Reintroducing either theme's whole-library argument in isolation grew the renderer chunk to 1,758,502 bytes. The new Parhelion test verifies the actual scene, camera and renderer identities and rejects the old library argument. Its seed, replay, quality and URL sanitization assertions still run. The public playground still supplies its complete context.
- A more invasive experiment reached 1,570,907 bytes. It would also require maintaining hand-picked dependencies for the lunar texture and material helpers, with additional edits across other themes. Keeping the smaller patch costs 17,140 uncompressed bytes.

## Overnight coverage

On `codex/three-r188`, the last verified code commit is `9fb6efcd`. The current lazy renderer is 1,588,047 bytes. The entry and main static closures are 12 and 1,250 KiB. No further runtime dependencies changed. A tracked-source check resolved 33,858 references to 23 Three.js entry points in 1,217 files. The check covers named bindings, literal members and destructuring. The two renderer entry points both report revision 188.

| Surface | Evidence and limits |
| --- | --- |
| Registered themes | On the r188 High sweep, 63/63 WebGL2 and 62/63 WebGPU reached play. All received movement and hard-drop input. Sunbraid High WebGPU reached the memory guard on the software adapter on both library versions. On a subsequent production build all 63 ran on both paths at one or more requested tiers, including Sunbraid Minimal. |
| More quality tiers | Extreme WebGPU 62/62 selected, Minimal WebGL2 portrait 63/63. Sunbraid Extreme held out. The full sweeps preceded the final Wolfhour change, which was checked independently. |
| Actual modes | Single Player, Infinity, Stillfall, two and four local seats and Serenity ran with software rendering. Twelve Breathwork worlds plus return visits, the intro, Infinity sky, Odyssey icons and isolated Odyssey compile helpers were exercised separately. No end-to-end Odyssey journey, Steam session or platform driver claim. |
| Cleanup | `4456e480`, `a25924f6` and `085619c0` fix device and renderer retirement and retry. `50333e48`, `8f16aac0`, `e16e39c2` and `a2bc9550` remove retention in the sky, shared bloom, icons and intro. Weak references after forced collection cover JavaScript reachability. Some emptied renderer objects remain reachable through upstream device-loss handlers. |
| Loss recovery | `7b202c80` reconnects Nimbus Veil, Neon Dusk and Synthwave Sunset to the recovery coordinator. Six of six previously stuck cases recovered. A separate resize and repeated-loss check recovered 18 times. All six matched fixed-time images were unchanged. |
| Transitions | `3e30218c` settles the superseded caller of the opt-in legacy WebGL portal. `9fb6efcd` eliminates 85 invalid requests in five paired Wolfhour trials. The strict draw observation caught 8/10 visits on each version. Keep return pacing on the hardware checklist. |
| Offline shader validation | `900f8e91` fixes renderer coordinates, backend caches and texture declarations in the test fixtures. Chromium accepted 3,276 generated WGSL modules and compiled and linked 1,719 GLSL pairs, including the expanded Sunbraid cases. This cannot prove every live pipeline or artwork. |

The final code passed 34,392 tests with one existing skip over 1,773 files, twice. The final build took 47 s. CI lint passed at 31 existing errors, 2,770 warnings and no fatal errors. The two additional shader checks also passed. All GLSL pairs linked under Mesa llvmpipe as well as SwiftShader. All WGSL modules compiled on a second device exposing only core features. The original fixture comparison independently reproduced 401 rejected WGSL modules and eight GLSL pairs before the fixture repairs. These were invalid test programs. A count of failures in live gameplay cannot be inferred from them.

### Require a specific backend

`b1e282c1` adds an opt-in backend check to the existing desktop worker. It records both visits and requires the expected engine revision, backend and an actual draw. The data-engine suffix `webgpu` names Three's node renderer even on WebGL2. Use the backend flags as well. A valid fallback can keep the game working while failing a strict WebGPU validation. On a machine with Electron installed, run the two commands separately in a quiet environment.

```bash
npm run capture:themes -- --all --backend webgpu --out ../r188-gpu
npm run capture:themes -- --all --backend webgl2 --out ../r188-gl
```

Append `--list` for a dry enumeration. The recording scripts and raw summaries in the evidence archive are separate from the shipped app. The game has no new runtime test dependencies.

## Original switch verification

- Linux cloud host with four CPU cores of quota, Node 24.22.3, npm 11.19.1, Vite 7.3.8, Chromium 156.0.8078.79 and SwiftShader. The only lockfile changes were the root pin and Three.js package record. `npm ls three --all` found one version. A separate offline `npm ci --ignore-scripts --dry-run` validated the lockfile. Production assets were built in a temporary game copy to leave the existing local dist directory intact.
- The unmodified r188 probe had 38 failures and seven unhandled errors in the focused set. After migration, 432 focused tests passed. The former skipped compatibility checks now exercise unsupported hooks directly. Both releases of the application code on r188 were checked with the full suite. The switch passed 34,334 tests and the narrowed build passed 34,335, across 1,768 files. The one skip is the existing High-only Crystal Cave composite test at Minimal.
- The initial suite during development caught two failures in new regressions for scheduling and read-only timer hooks. Both were fixed before the switch commit. Subsequent targeted tests caught the live Odyssey binding and the explicit Parhelion namespace contract. The 746 focused loading and theme tests and 46 related Ascent and Breathwork tests passed after the final changes. These groups overlap the suite.
- Standard and Infinity replay digests matched at seed 8088 over 10,800 ticks each, as did the deep cascade. Type checking, architecture fitness, boundaries, theme lifecycle, release checks, production build, boot closure, IP strings and Pages artifact verification passed. The skill audit checked 416 API names, 528 entries and 962 paths. CI lint matched its original 31 errors and 2,772 warnings. The type coverage check flags an existing, unrecorded opt-in file, `src/core/validation/input-arrival-window.js`.
- The performance budget self-tests and shape checks passed. There is no committed steady-state Odyssey baseline to compare. Linux build wall times were 78 s before, 71 s at the switch and 72 s after optimization. These individual runs under changing CPU load are diagnostic only.
- The production dependency audit found no advisories. The full audit returned one high-severity development dependency advisory, `js-yaml@4.3.2` ([GHSA-2xrw-5p2q-h55j](https://github.com/advisories/GHSA-2xrw-5p2q-h55j)). Repeating it on the original lockfile gave the same result. This is a warning in the Pages workflow. The dependency remains unchanged.

### Runtime scope

- The [theme with twin gold towers](../src/themes/theme-registry.js#L318) produced byte-identical paired screenshots with `t=8&maxFps=30&seed=11953`. WebGPU and forced WebGL2 each ran High at 640×360 and Minimal at 320×180. WebGL2 also ran at 390×844. The playback probe confirmed all three PMREM passes and the original binding on both library versions. The opt-in profiler reported fresh samples on both backends.
- A separate isolated scene drove Odyssey's live compile helper three times per backend. Both backends restored the bindings and produced identical PNGs. Two simultaneous compute compile requests in software WebGPU created one pipeline. A real dispatch returned all 4,096 expected integers. Three samples separated render and compute work.
- The first synthetic test on the app's boot page captured a blank frame. A parallel capture also hit the cloud memory limit. The successful isolation runs used a dedicated test page with a drawing loop, Vulkan SwiftShader for WebGPU, one renderer at a time and no concurrent bundle build. Only the test browser used these flags.
- Single Player started in the production builds at 800×500 on WebGPU and WebGL2 for the theme with twin gold towers. For the optimized build, fresh Chromium profiles ran High with a 30 FPS cap at 560×350. All 11 starts reached play and moved one column on ArrowLeft with one Three.js request and no application errors. The theme with twin gold towers, Blood Moon and Parhelion covered both backends. Spring, Black Hole, Aether Tides and Forest used WebGPU. Wolfhour used WebGL2. The two backends produced visible scenes in each sample. Black Hole returned valid GPU timing. The fallback runs logged up to four graphics driver performance warnings.
- Real Electron, physical GPU and high-refresh input tests remain open. No release, push or live site verification was performed.

### Repeat from a clean checkout

```bash
npm ci --ignore-scripts
npm ls three --all
npm run typecheck
npm run lint:ci
node scripts/ts-ratchet-check.mjs
node scripts/architecture-fitness-check.mjs
npm run check:boundaries
npm run audit:theme-lifecycle
npm run check:release-gates
node .claude/skills/webgpu-threejs-tsl/scripts/audit.mjs
node --single-threaded scripts/bench-offline-simulation.mjs --verify-only
npm run perf:budgets:gate
heavy=(tests/unit/{high-coast-prepared-session,painted-ages-prepared-session,rainbow-terraces-theme}.test.js)
npm test -- --no-cache --reporter=dot --maxWorkers=1 "${heavy[@]}"
npm test -- --no-cache --reporter=dot --maxWorkers=3 --exclude="${heavy[0]}" --exclude="${heavy[1]}" --exclude="${heavy[2]}"
NODE_OPTIONS=--max-old-space-size=3800 npm run build
install -D -m 644 reports/gravity-bot-rebuild/blind-review.html dist/playtests/opponent-movement.html
npm run check:boot-closure
npm run check:ip-strings
npm run check:pages-artifact
npm audit --omit=dev --audit-level=high
npm audit --audit-level=high
```

## On the gaming PC

1. Use a disposable profile. Run `npm ci` in a clean checkout, then `npm run dev`. Start Single Player on High. Move, rotate and drop pieces while switching from the twin gold towers to Blood Moon, Parhelion, Forest and back to the towers. Check the original reflections, moon surface, post effects, first visible frame and return visit. Repeat with `?forceWebGL=1` and include Wolfhour.
2. Start a Black Hole game and switch away during a load. Repeat with Spring. Look for validation errors, missing effects, frozen input, device loss and late callbacks. Try Breathwork and Infinity Ascent from a cold start, then repeat. In Odyssey, test a single chapter reveal and a covered return to the map. Avoid uncapped whole-journey captures on integrated GPUs.
3. For an isolated comparison run `npm run dev:playground` and open `/playground.html?effect=<id>&t=8&maxFps=30&seed=11953&quality=High`. Replace `<id>` with the [registry ID for the twin gold towers](../src/themes/theme-registry.js#L318), between Cosmic Noir and Nimbus Veil. Repeat with `&forceWebGL=1`. For timing, remove `t=8` and add `&profile=1&trackTimestamp=1`. Check for fresh samples and no validation errors.
4. Before release, run the two strict capture commands above. Check all 63 entries returned by this checkout's `--list`, each in its own Electron process. Capture matching r187 controls. Follow ADR-0016 for five or more matched runs per version. Use the same hardware, resolution, scale, High settings, frame cap, seeds, content and cache state. Compare frame time p95/p99, long frames and load pauses. Check Neon Quarter, Murmuration, Verdant Hills and Thermal Bloom for oversized individual shader builds. The `scripts/theme-fleet-bench.mjs` header documents the harness build. Set `--vsync=1 --target-fps=144` for a capped run on a 144 Hz display. No budget or preset changes were made here.

## Recovery

For a recovery regression on the release branch use `git revert 4c01a588`. For a Wolfhour warm-up regression use `git revert 9f4ff1e1`. Both reverse patches passed `git apply --reverse --check` against the final code. A full fallback requires a matching application and lockfile. Start a separate control checkout with `git worktree add --detach ../serenity-r187 a99af958` and run `npm ci` there. For the r187 version with the two compatible preparatory fixes use `e187651f`. Keep the r188 branch intact for comparison. The release switch itself is `e08e75ec`. Subsequent commits assume r188, so reverting only the package version would leave incompatible consumers.
