# Three.js r188 in Serenity Blocks

The exact pin is `three@0.188.0` under ADR-0018. See `docs/THREE_UPGRADE_R187_TO_R188.md`
for package, generated shader, SwiftShader and build checks. The real GPU matrix remains
a separate release check. Older measurements below describe their original releases.

- The shared node library is now `build/three.nodes.js`. Check the package source and the
  actual bundles whenever a private contract changes. The production noise filter must
  process this file.
- Layout functions closing over uniforms now use a per-builder cache. The test
  `tests/unit/odyssey-tsl-fn-binding-guard.test.js` compiles two materials on one backend.
- WebGPU merges touching and overlapping attribute ranges. Continue submitting only the
  modified spans. Do not upload a whole particle pool to reduce queue calls.
- `GPUTimer` replaces renderer timestamp flags. Use `docs/performance.md` for sampling.
- The cube rendering portion of PMREM now lives on the cube map generator. Keep
  `src/themes/shared/pmrem-warm.js` aligned with all three passes.
- Dithering can request a framebuffer. Keep the existing output settings, including
  dithering, when deferring hidden builds.

## Contents

- [Where the builder writes a value: no more zero in the other branch](#where-the-builder-writes-a-value)
- [Compiling pipelines ahead of time](#compiling-pipelines-ahead-of-time)
- [Builds that span frames, and static shadow maps](#builds-that-span-frames-and-static-shadow-maps)
- [Looks that shifted](#looks-that-shifted)
- [Generated shader text](#generated-shader-text)
- [Kept from r186](#kept-from-r186)
- [Kept from r185](#kept-from-r185)
- [Checking an API against the installed package](#checking-an-api-against-the-installed-package)

## Where the builder writes a value

The change with the widest reach, and one no migration note mentions. Up to r186 a value shared
by several branches was assigned only where it was first built, so every other branch read the
zero it was declared with: the cause of six rows in `gotchas/tsl-emission.md` (#68, #171, #205,
#209, #212, #239) and of the `unassignedReads` gate in the themes' shader tests.

**r187 writes the value again in every scope that reads it.** Built with `WGSLNodeBuilder` on
0.187.0 (2026-11-12), none of those rows' shapes left a branch reading zero. What r187 kept:

- a value is still computed where it is first USED, so a read after an `.assign()` sees the new
  value (#200);
- an unpinned value is now PAID FOR in every branch, loop body and call site that reads it (#215,
  #228): the fault became a cost;
- a `Loop` built outside any `Fn` is still dropped silently (#230), and an `If` there throws.

So the rule did not change: pin shared values with `.toVar()` at the top of the `Fn` and read the
pinned variable. `tests/unit/agent-skill-emission-contract.test.js` builds each of these shapes
and fails when a three bump changes what the builder does with them.

## Compiling pipelines ahead of time

- **`compileAsync(objectToCompile, camera, targetScene)`** is the argument order. Passing
  `(scene, camera, group)` projects the whole scene and takes lights and background from a `Group`
  (gotcha #82).
- r188 restores the live target, mip, cube face, MRT and parent compilation in a
  synchronous `finally` before each yield. No prototype binding repair is needed. Odyssey
  keeps calling `takeCompileTurn` in `src/rendering/odyssey/warmup/post-target-compile.js`
  to coordinate its scene-pass overrides. The observer in
  `src/rendering/three-precompile-live-restore.js` releases a turn when the last queued
  draw has requested its pipelines, or the call settles if it ends in compute work.
- Concurrent native compute compiles of one node version share a promise. Continue
  guarding live dispatch while pending. A rejected GPU creation can leave a failed slot.
- `compileAsync` keeps the material side of each queued pass itself, and node builds are shared
  across call depths.
- **Mipmap pipelines are created synchronously.** three makes its `mipmap-<format>-2d-array`
  pipelines with `createRenderPipeline` the first time a texture of that format needs mips, once
  per `GPUDevice`: on the GPU process's main thread, a visible stall (up to ~80 ms at a theme
  switch). Renderers started through `BaseTheme` or the Odyssey board warm them with
  `warmMipmapPipelines` (`src/rendering/mipmap-pipeline-warm.js`); a new renderer elsewhere that
  uploads mipmapped textures calls it right after `init()`.
- **An ordinary theme does none of this itself.** The theme manager's async pipeline session
  covers it (ADR-0020): a theme must not define `buildsPipelinesAsync` and must not call
  `createRenderPipeline*` or `compileComputeAsync`. Its job is to have its whole world in the scene
  when `createScene` resolves.

## Builds that span frames, and static shadow maps

- r188 builds each render object's shader graph synchronously. The in-play switch still
  queues hidden work between frames and yields between objects (`sliceBuilds` in
  `src/rendering/async-render-pipelines.js`). One large object can exceed the task budget.
- Its first frames then draw nothing, and three draws a shadow map only in a frame that draws a
  receiver. A static map (`shadow.autoUpdate = false`) redrawn "on the first N frames" misses its
  casters. Count the first redraws as draws: `redrawStaticShadow` in
  `src/themes/shared/static-shadow-draws.js`.
- An override pass (`scene.overrideMaterial`, the shadow pass) files its render objects under
  five keys, the source material fifth (`renderer._currentSourceMaterial`). Code that looks render
  objects up must add it (`chainKeysOf` in `src/rendering/async-render-pipelines.js`).

## Looks that shifted

- PMREMs are cube render targets; `CubeUVReflectionMapping` is gone. Reflections and environment
  lighting look slightly different from r186. A theme that samples `scene.environment` warms the
  PMREM pipelines first (`src/themes/shared/pmrem-warm.js`).
- ACES Filmic's fit denominator was fixed: ACES-toned themes shift slightly.
- The PCF radius of non-square shadow maps was fixed. Themes whose look was set with the old
  filter keep it through `src/themes/shared/width-pcf-shadow-filter.js`; themes drawn without a
  temporal filter use the noise-free `src/themes/shared/grid-shadow-filter.js` (gotcha #201).
- TSL promotes mixed operand types in operators and math functions.

## Generated shader text

- Cached values are locals named `nodeConstN` (`let nodeConstN = …` in WGSL,
  `float nodeConstN = …` in GLSL), and a uniform array is read as `nodeUniformN.value[i]` (WGSL) /
  `nodeUniformN[i]` (GLSL), not `NodeBuffer_N`. A shader-text test must not pin one version's names.
- A device-less renderer used to build shaders in a test needs
  `renderer._bindings = { getSharedBindGroup: (group) => group }` (shared bind groups are read from
  the renderer's Bindings, which `init()` makes). The shared test helper
  `tests/unit/helpers/tsl-node-build.js` (`stubRenderer`, `build`, `unassignedReads`) is the
  harness to start from.
- `build/three.webgpu.js` imports the node system, `QuadMesh` and `CubeRenderTarget` from
  `build/three.tsl.js`; a source contract test reads both.
- A laid-out `Fn` given the short layout form (`Fn(fn, { p: 'vec2', return: 'float' })`) is
  emitted under a generated name, `fnNN`. three's own MaterialX noises are written that way, so
  **a test that searches the generated shader for `mx_` finds nothing on r187**, whatever the
  shader holds: 41 shader gates were blind this way until 2026-11-12. A gate now asks
  `hasMaterialXNoise(text)` or `materialXNoiseFunctions(text)` from
  `tests/unit/helpers/materialx-noise.js`, which is calibrated against the installed three each
  run (it builds every MaterialX noise and notes the functions only those shaders define), and
  `tests/unit/materialx-noise-gate.test.js` proves it fires on every family on both backends.
  The ban on the SOURCE text (`/\bmx_\w+\s*[(,]/` in a theme's own test) is separate and stands.
- A laid-out function's code is cached per backend and reused by every later material
  (`TSLCore.js`: "Layout functions are cached across shaders of the same backend. Their bodies
  must depend only on explicit inputs and constants"). That is the mechanism behind gotcha #93
  and #95.

## Kept from r186

- Use `compileComputeAsync` from `src/rendering/webgpu-compute-pipeline-async.js` on loading
  surfaces. It delegates to native compilation, checks actual GPU readiness, and blocks dispatch
  while nodes build or pipelines fail. A resolved native compile promise alone does not prove
  success.
- `await renderer.dispose()` before destroying or nulling a device or releasing a shared device
  owner. Canvas removal and reference clearing may remain immediate. Observe a disposal rejection
  even in fire-and-forget cleanup (`src/ui/boot-warp-transition.js`).
- `PCFSoftShadowMap` is gone from `WebGPURenderer`: asking for it warns ("has been removed.
  Using PCFShadowMap instead") and falls back. Ask for `PCFShadowMap`.
- `THREE.PostProcessing` is a deprecated alias of `RenderPipeline` that warns once per pipeline.
  The repo constructs `RenderPipeline` everywhere, so that warning means a stray site (gotcha #63).
- `THREE.Clock` is deprecated (since r183) and warns on construction. Take the frame delta from
  the rAF timestamp and the theme's own `lastFrameMs`.
- An interleaved attribute cannot be uploaded again after its geometry was disposed: geometry a
  theme keeps for the session is re-wrapped with `freshGeometry`
  (`src/themes/shared/fresh-geometry.js`).

## Kept from r185

- **`positionNode` order is inverted from r181**: instance, batch and skin matrices are applied
  FIRST, so inside a `positionNode` `positionLocal` is already post-instance and the node's output
  is final. Compute from `positionGeometry`, return `positionLocal.add(offset)` (gotcha #65).
- MRT secondary attachments default to `NoBlending`: selective bloom needs
  `withEmissiveMaterialBlending` from `src/themes/shared/mrt-blend.js` (gotcha #76).
- `BloomNode.dispose()` leaves references behind: dispose bloom with `disposeBloomNodeDeep`
  (`src/themes/shared/bloom-dispose.js`).
- TSL has no `atan2` and no `.equals`: `atan(y, x)` and `.equal()`.
- A `pass()` left without `samples` takes the RENDERER's count (4 on an `antialias: true`
  renderer). Themes build the renderer with `antialias: false` and give the scene pass its count
  through `sceneSamples()`.

## Checking an API against the installed package

```bash
# Is a name exported? (TSL functions, then renderer and material classes.) A post node such as
# godrays or bloom is an ADDON file, so it is false here: list the display folder for those.
node -e "import('three/tsl').then(m => console.log(['instancedArray', 'atan2', 'godrays'].map(n => n + ':' + (n in m)).join(' ')))"
node -e "import('three/webgpu').then(m => console.log(['RenderPipeline', 'PostProcessing', 'PCFSoftShadowMap'].map(n => n + ':' + (n in m)).join(' ')))"

# Which post nodes ship, and what a factory takes
ls node_modules/three/examples/jsm/tsl/display/
grep -n "^export const" node_modules/three/examples/jsm/tsl/display/BloomNode.js
```

To settle what a graph really emits (emission order, a helper inlined or not, a name), build it:
`build(THREE.WGSLNodeBuilder, mesh)` and `build(THREE.GLSLNodeBuilder, mesh)` from
`tests/unit/helpers/tsl-node-build.js` return the vertex and fragment text with no GPU. Reading
`setupPosition` or a wiki page has been wrong here before; the generated shader has not.
