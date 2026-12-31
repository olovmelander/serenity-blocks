# WebGPU/TSL Playground

A standalone page for iterating on a single WebGPU/TSL effect in isolation — instant
HMR, deterministic time, a screenshot-ready signal, and a reference-image overlay. It is
**decoupled from the game**: it does not boot `BaseTheme`, the theme DOM containers, or
the eventBus theme pipeline. Iterate a shader here in seconds, then port the proven code
into a real theme.

## Run it

```bash
npm run dev:playground        # opens /playground.html
# or: npm run dev  then open  http://localhost:5173/playground.html
```

## URL parameters

| param | meaning |
| --- | --- |
| `effect=<id>` | which effect to mount (default: first registered) |
| `t=<seconds>` | **fixed** deterministic time — phase-locked, reproducible screenshots |
| `paused=1` | start paused |
| `orbit=0` | disable the default orbit camera (static framing) |
| `forceWebGL=1` | force the WebGL2 backend instead of WebGPU |
| `trackTimestamp=1` | opt into GPU timestamp queries for measured capture sessions (active with `profile=1`) |
| `profile=1` | collect a bounded 1,200-frame CPU/frame/GPU window through `window.__PLAYGROUND__.profile` |
| `antialias=0` | build the renderer without MSAA. A `pass()` scene node takes the renderer's sample count, so a surface that ships with `antialias: false` (the breathing stage) is only measured as it ships with this; the default is 4× |
| `maxFps=<n>` | draw at most n frames a second, skipping loop ticks as a frame cap does (e.g. GPU time and power at 60 Hz against the display's rate) |
| `ref=<url>` | reference image to overlay, e.g. `/playground-refs/target.png` |
| `refMode=overlay\|split\|side` | how the reference is shown |
| `refOpacity=<0..1>` | reference opacity in `overlay` mode |
| `inspector=1` | attach three.js's built-in `Inspector` (r185) — GPU-timestamp Performance/Memory/Console panel |
| `webgpuInspector=1` | load `webgpu_inspector` (GPU frame/buffer/shader capture) — inspect via `window.webgpuInspector` or the extension/plugin panel |

Example: `/playground.html?effect=nebula-dome&t=8&ref=/playground-refs/sky.png&refMode=split`

The breathing worlds have their own bench on this profiler, `scripts/breathing-gpu-bench.mjs`
(`effect=breathing&stage=1&antialias=0`: the stage's drawing-buffer size and renderer settings);
see docs/BREATHING_PERF_PASS_2026-10.md.

For a production-preview measurement, use `profile=1&trackTimestamp=1`, warm the effect,
then call `window.__PLAYGROUND__.profile.reset()`. After the measurement window, read
`window.__PLAYGROUND__.profile.snapshot()` for CPU, frame-interval, and available GPU
p50/p95/p99 values plus internal resolution and effect renderer counters. Unsupported or
zero GPU timestamps remain explicitly unavailable; they are never reported as a passing
zero-cost sample. On r188 the sampler arms render and compute timers every 30th drawn
frame when the previous sample has settled. The breathing benchmark requests the next
available frame through `onGpuPasses`. Each timer contributes once to a completed sample.

## Authoring an effect

Drop a file named `<id>.effect.js` into [`effects/`](effects/) — it auto-registers (no
wiring). It must export `meta` and `create`:

```js
import * as THREE from 'three/webgpu';          // WebGPURenderer + *NodeMaterial + core THREE
import { uniform, mix, sin /* ... */ } from 'three/tsl';   // TSL nodes

export const meta = {
  id: 'my-effect',            // unique, kebab-case; also the ?effect= value
  title: 'My Effect',
  description: 'one line shown in the dropdown',
};

// ctx = { THREE, scene, camera, renderer, sizes:{width,height}, params:URLSearchParams }
export function create({ scene }) {
  const uTime = uniform(0);
  // ...build geometry + a *NodeMaterial, set material.colorNode/emissiveNode/positionNode...
  // scene.add(mesh);
  return {
    cameraRadius: 6,                 // optional: default-orbit distance
    update(time, dt) { uTime.value = time; },   // optional: push time into uniforms
    camera(time, camera) { /* optional: drive the camera; deterministic in `time` */ },
    resize(w, h) { /* optional */ },
    dispose() { /* required: remove from scene + dispose geometry/material */ },
  };
}
```

Two starters to copy: [`nebula-dome.effect.js`](effects/nebula-dome.effect.js) (a
backdrop — BackSide sphere `colorNode`) and [`pulse-sphere.effect.js`](effects/pulse-sphere.effect.js)
(an object material — animated color + emissive fresnel + vertex displacement).

### TSL reminders
- Renderer + node materials come from `three/webgpu`; TSL nodes from `three/tsl`. A single
  `import * as THREE from 'three/webgpu'` also gives you core types (Scene, Color, geometries).
- TSL is method-chained: `a.mul(b).add(c)`, wrap literals with `float()/vec2()/vec3()`.
- Effects attach to node slots: `colorNode`, `emissiveNode`, `opacityNode`, `positionNode`
  (vertex displacement), `sizeNode` (points).
- The deep reference lives in the `webgpu-threejs-tsl` skill — your agent loads it automatically.

## Screenshot / agent contract

After the first frame compiles and renders, the page sets `window.__PLAYGROUND_READY__ = true`,
prefixes the tab title with `✓`, and dispatches a `playground-ready` event. Drive it from an
agent via `window.__PLAYGROUND__`: `setEffect(id)`, `setTime(s)`, `clearFixedTime()`,
`pause(bool)`, `setReference(url, opts)`, `backend()`, `listEffects()`.

For reproducible captures use a fixed `?t=` and wait on `window.__PLAYGROUND_READY__`.
While an effect mounts (`create()`, `reset()`), `Math.random` draws from a stream of the same
seed, so game code an effect mounts as it ships (the Odyssey's chapter builders use
`Math.random`) builds the same way every time. Work deferred past an `await` is not covered:
draw before awaiting, and await anything the first frame needs in `renderAsync()`.
⚠️ Keep sessions to a single small effect — full WebGPU journey captures have TDR-crashed the dev iGPU.
