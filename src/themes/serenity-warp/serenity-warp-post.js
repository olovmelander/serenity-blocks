/**
 * Serenity Warp — post stack (TSL RenderPipeline, both WebGPURenderer backends).
 *
 * One scene pass (no MRT: the scene is authored in scene-linear HDR, so a max-channel knee
 * selects what blooms; MSAA on the tiers that can afford it, for the glass's silhouettes), one
 * bloom chain (Medium and up) and ONE full-screen pass:
 *
 *   the rush (the picture drawn in along the lines that run into the gate, more the harder the
 *   current pulls: a zoom's motion blur) → lens fringe (a radial chromatic split that widens
 *   toward the corners, in a chain and on a kick) → calm zones (what shows through the
 *   translucent board card and HUD is soft-clipped and its bloom attenuated) → bloom → the
 *   gate's shafts (the bloom dragged out of the throat, so its light falls between the pieces of
 *   glass and they cast shadows down it) → exposure and the event flash, in the colour of what
 *   made it → "starlight filmic" tone map (hue preserving, so stained glass keeps its colour and
 *   only the throat's heart burns clean) → grade → vignette → sRGB → grain and dither.
 *
 * Tone mapping happens exactly once: renderer.toneMapping = NoToneMapping and the pipeline's
 * outputColorTransform is off (the output node encodes sRGB itself).
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    clamp,
    exp,
    float,
    floor,
    length,
    max,
    min,
    mix,
    pass,
    renderOutput,
    screenCoordinate,
    screenUV,
    select,
    smoothstep,
    step,
    uniform,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { disposeBloomNodeDeep } from '../shared/bloom-dispose.js';
import { keepColour, thinGlow } from '../shared/keep-colour.js';
import { swHash21, swLuma, swMax3 } from './serenity-warp-tsl.js';
import { flashScale } from '../../utils/photosensitivity.js';

/**
 * Per-tier look. `bloom: false` builds no BloomNode (and so no shafts). `rays` and `rush` are
 * tap counts (0 = off); `fringe` = the chromatic split (two more scene taps); `msaa` = four
 * samples in the scene pass (the glass is the only thing in the scene with a hard edge).
 */
export const POST_LOOK = Object.freeze({
    Extreme: {
        msaa: true, bloom: true, bloomStrength: 0.6, bloomResolution: 0.5, rays: 14, rush: 10, fringe: true,
    },
    Ultra: {
        msaa: true, bloom: true, bloomStrength: 0.6, bloomResolution: 0.5, rays: 12, rush: 8, fringe: true,
    },
    High: {
        msaa: true, bloom: true, bloomStrength: 0.58, bloomResolution: 0.45, rays: 10, rush: 7, fringe: true,
    },
    Medium: {
        msaa: false, bloom: true, bloomStrength: 0.54, bloomResolution: 0.33, rays: 6, rush: 5, fringe: false,
    },
    Low: {
        msaa: false, bloom: false, bloomStrength: 0, bloomResolution: 0.25, rays: 0, rush: 4, fringe: false,
    },
    Minimal: {
        msaa: false, bloom: false, bloomStrength: 0, bloomResolution: 0.25, rays: 0, rush: 0, fringe: false,
    },
});

export const BLOOM_THRESHOLD = 1.0;
/** The brightest a tap of the rush's blur may be (scene-linear). */
export const RUSH_PEAK = 6;
export const BLOOM_KNEE = 0.5;
/** Tight: the wide mips of a broad bloom laid a grey veil over the whole gate in a chain. */
export const BLOOM_RADIUS = 0.29;
export const EXPOSURE = 1.0;

/** Calm rects (board cards + HUD) the output pass evaluates. */
export const CALM_RECTS_MAX = 5;

/** Rounded-box signed distance in pixels. rect = (x0, y0, x1, y1) in pixels (top-left origin). */
const roundBoxSdf = /* @__PURE__ */ Fn(([p, rect, radius]) => {
    const c = rect.xy.add(rect.zw).mul(0.5);
    const h = rect.zw.sub(rect.xy).mul(0.5);
    const q = abs(p.sub(c)).sub(h).add(radius);
    return length(max(q, vec2(0.0))).add(min(max(q.x, q.y), 0.0)).sub(radius);
}).setLayout({
    name: 'sw_roundBoxSdf',
    type: 'float',
    inputs: [{ name: 'p', type: 'vec2' }, { name: 'rect', type: 'vec4' }, { name: 'radius', type: 'float' }],
});

/**
 * Starlight filmic: a hue-preserving shoulder on the max channel (identity below `k`), then a
 * path to white for the brightest values only, so the glass stays its colour and just the
 * throat's heart burns clean.
 */
const starlightFilmic = /* @__PURE__ */ Fn(([cIn]) => {
    const c = max(cIn, vec3(0.0));
    const peak = max(swMax3(c), 1e-5);
    const k = float(0.42);
    const shoulder = k.add(float(1.0).sub(k).mul(float(1.0).sub(exp(peak.sub(k).div(float(1.0).sub(k)).negate()))));
    const mapped = select(peak.greaterThan(k), shoulder, peak);
    const toned = c.mul(mapped.div(peak));
    return mix(toned, vec3(mapped, mapped, mapped), smoothstep(1.8, 9.0, peak).mul(0.62));
}).setLayout({ name: 'sw_starlightFilmic', type: 'vec3', inputs: [{ name: 'cIn', type: 'vec3' }] });

/** How much of the nebula's and the gate's own hue survives the curve in a chain (shared/keep-colour.js). */
const KEEP = Object.freeze({
    amount: 0.95, deepen: 1.4, pure: 0.15, body: 0.6,
});

export class SerenityWarpPost {
    /**
     * @param {THREE.WebGPURenderer} renderer
     * @param {THREE.Scene} scene
     * @param {THREE.Camera} camera
     * @param {object} params
     * @param {object} params.look        POST_LOOK entry
     * @param {boolean} [params.falseColor=false]
     */
    constructor(renderer, scene, camera, params = {}) {
        const look = params.look || POST_LOOK.High;
        this.look = look;
        this.pipeline = new THREE.RenderPipeline(renderer);
        this.scenePass = pass(scene, camera, { samples: look.msaa ? 4 : 0 });
        const sceneColor = this.scenePass.getTextureNode('output');

        this.uAspect = uniform(16 / 9);
        this.uSrcTexel = uniform(new THREE.Vector2(1 / 1920, 1 / 1080));
        this.uViewport = uniform(new THREE.Vector2(1920, 1080));
        /** The gate on screen, UV (y down). */
        this.uHeart = uniform(new THREE.Vector2(0.23, 0.45));
        this.uTime = uniform(0);
        this.uExposure = uniform(EXPOSURE);
        this.uFlash = uniform(0); // event flash (a lift), 0..1
        this.uFlashTint = uniform(new THREE.Vector3(1, 1, 1));
        this.uKick = uniform(0); // impact, 0..1: widens the fringe
        this.uRays = uniform(0.12); // the gate's shafts, 0..1
        this.uRush = uniform(0); // the zoom's blur, 0..1
        this.uBloomBoost = uniform(0);
        this.uThin = uniform(0); // how much of the bloom's faint veil the heat clears (thinGlow)

        this.calmRects = Array.from({ length: CALM_RECTS_MAX }, () => new THREE.Vector4(0, 0, 0, 0));
        this.uCalm = this.calmRects.map((v) => uniform(v));
        this.uCalmStrength = uniform(0);

        // ── Bloom: max-channel soft knee over a 4-tap box ──
        this.bloomNode = null;
        if (look.bloom) {
            this.bloomNode = bloom(sceneColor, look.bloomStrength, BLOOM_RADIUS, BLOOM_THRESHOLD);
            this.bloomNode.threshold.value = BLOOM_THRESHOLD;
            this.bloomNode.smoothWidth.value = BLOOM_KNEE;
            this.bloomNode.setResolutionScale(look.bloomResolution);
            const { uSrcTexel } = this;
            // BloomNode's documented hook, read once at setup. Inline (no setLayout): `input`
            // must stay the raw scene TextureNode for .sample().
            this.bloomNode.highPassFn = Fn(({ input, threshold, smoothWidth }) => {
                const st = uv();
                const o = uSrcTexel.mul(1.25);
                // Hue-preserving clamp on the max channel: a per-channel clamp would turn a
                // saturated pane of glass toward white.
                const tap = (dx, dy) => {
                    const c = max(vec3(input.sample(st.add(vec2(o.x.mul(dx), o.y.mul(dy)))).rgb), vec3(0.0));
                    return c.mul(min(float(1.0), float(7.0).div(max(swMax3(c), 1e-4))));
                };
                const c = tap(1, 1).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1))
                    .mul(0.25);
                const br = swMax3(c);
                const soft = clamp(br.sub(threshold).add(smoothWidth), 0.0, smoothWidth.mul(2.0));
                const w = max(soft.mul(soft).div(smoothWidth.mul(4.0).add(1e-4)), br.sub(threshold)).div(max(br, 1e-4));
                return vec4(c.mul(w), 1.0);
            });
        }

        const falseColor = params.falseColor === true;
        const rayTaps = this.bloomNode ? look.rays : 0;
        const rushTaps = look.rush;

        const outputFn = Fn(() => {
            const px = screenUV.mul(this.uViewport);
            const aspect = vec2(this.uAspect, 1.0);

            // ── Calm zones (board cards + HUD) ──
            const hScale = this.uViewport.y.div(1080.0);
            const calm = float(0.0).toVar();
            for (let i = 0; i < CALM_RECTS_MAX; i++) {
                const r = this.uCalm[i];
                const sdf = roundBoxSdf(px, r.mul(vec4(this.uViewport, this.uViewport)), hScale.mul(16.0));
                const inside = float(1.0).sub(smoothstep(-6.0, 8.0, sdf)).mul(step(0.001, r.z.sub(r.x)));
                calm.assign(max(calm, inside));
            }
            calm.mulAssign(this.uCalmStrength);

            const st = screenUV;
            const toHeart = this.uHeart.sub(st).toVar();
            const dist = length(toHeart.mul(aspect)).toVar();
            // White noise, not interleaved gradient noise: with six taps IGN's lattice shows as a
            // regular grid over the whole shaft region on Medium.
            const jitter = swHash21(floor(screenCoordinate).add(vec2(3.0, 71.0))).toVar();
            const fromCentre = st.sub(0.5);

            // ── The rush: the picture drawn in along the lines into the gate ──
            const S0 = vec3(sceneColor.sample(st).rgb).toVar();
            const S = vec3(S0).toVar();
            if (rushTaps > 0) {
                const rush = this.uRush.mul(float(1.0).sub(calm.mul(0.85))).toVar();
                If(rush.greaterThan(0.004), () => {
                    // Nothing moves at the gate itself; out at the edge a point covers a tenth
                    // of its way to it in a shutter's time.
                    const reach = rush.mul(0.068).mul(smoothstep(0.0, 0.5, dist));
                    const sum = vec3(S).toVar();
                    let total = 1;
                    for (let i = 0; i < rushTaps; i++) {
                        const w = 1 - (i / rushTaps) * 0.6;
                        total += w;
                        const f = jitter.add(i).div(rushTaps).mul(reach);
                        // Each tap held to RUSH_PEAK (hue kept): one blazing sample dragged along
                        // the rush is a dot, not a streak.
                        const tap = sceneColor.sample(st.add(toHeart.mul(f))).level(0).rgb;
                        sum.addAssign(tap.mul(min(float(1.0), float(RUSH_PEAK).div(max(swMax3(tap), 1e-4)))).mul(w));
                    }
                    S.assign(sum.mul(1 / total));
                });
            }

            // ── Lens fringe: wider toward the corners, at speed, on a kick ──
            if (look.fringe) {
                const r2 = fromCentre.dot(fromCentre);
                const fringe = r2.mul(float(0.0018).add(this.uRush.mul(0.0045))).add(this.uKick.mul(0.0025))
                    .mul(float(1.0).sub(calm));
                If(fringe.greaterThan(2e-4), () => {
                    // Only the split itself is added (the shifted taps less the sharp centre), so
                    // over a rushed picture red and blue stay blurred with green: taking them
                    // whole from the sharp scene broke the rush into green and magenta.
                    const spread = fromCentre.mul(fringe);
                    const r = sceneColor.sample(st.sub(spread)).level(0).r.sub(S0.r);
                    const b = sceneColor.sample(st.add(spread)).level(0).b.sub(S0.b);
                    S.assign(max(S.add(vec3(r, 0.0, b)), vec3(0.0)));
                });
            }

            // A bright echo of the piece just locked should never read as another
            // falling piece. Cap even the hottest speculars beneath the live well.
            const m = max(swMax3(S), 1e-5);
            const clipped = S.mul(float(0.048).div(m.add(0.048)));
            S.assign(mix(S, clipped, calm));

            // ── Bloom and the gate's shafts ──
            const glare = vec3(0.0).toVar();
            if (this.bloomNode) {
                const bt = this.bloomNode.getTextureNode();
                const B = thinGlow(vec3(bt.sample(st).rgb), this.uThin).toVar();
                // Keep the concentrated bloom, but roll off the broad, faint veil it casts over dark gas.
                const glow = smoothstep(0.002, 0.24, swMax3(B));
                glare.assign(B.mul(glow.mul(0.47).add(0.28).add(this.uBloomBoost.mul(0.36))));
                if (rayTaps > 0) {
                    // The bloom dragged out of the throat: where a piece of glass stands in its
                    // way there is a shadow down the shaft, and light between.
                    const rays = vec3(0.0).toVar();
                    let total = 0;
                    for (let i = 0; i < rayTaps; i++) {
                        const w = 1 - (i / rayTaps) * 0.75;
                        total += w;
                        const f = jitter.add(i).div(rayTaps).mul(0.72);
                        rays.addAssign(bt.sample(st.add(toHeart.mul(f))).rgb.mul(w));
                    }
                    const reach = float(1.0).sub(smoothstep(0.0, 1.25, dist));
                    glare.addAssign(rays.mul(1 / total).mul(this.uRays).mul(reach).mul(0.68));
                }
                glare.mulAssign(float(1.0).sub(calm.mul(0.975)));
            }
            const H = S.add(glare);

            // ── Tone map + grade ──
            const lift = this.uFlashTint.mul(this.uFlash.mul(0.5)).mul(float(1.0).sub(calm.mul(0.7)));
            // A flash lifts the whole frame a little and lays its colour on the edges, where a
            // wave has just gone past.
            const edge = smoothstep(0.15, 0.75, length(fromCentre.mul(aspect).mul(vec2(0.62, 1.0))));
            const X = H.mul(this.uExposure).mul(float(1.0).add(this.uFlash.mul(0.3)))
                .add(lift.mul(edge.mul(0.5).add(0.04)));
            const T = keepColour(
                starlightFilmic(X),
                X,
                float(KEEP.amount),
                float(KEEP.deepen),
                float(KEEP.pure),
                float(KEEP.body),
            ).toVar();
            const L = swLuma(T);
            // Cool, slightly lifted shadows (space is never a flat black); the lights keep their hues.
            const lo = float(1.0).sub(smoothstep(0.0, 0.24, L));
            T.assign(mix(T, T.mul(vec3(0.82, 0.81, 0.94)), lo));
            T.assign(mix(vec3(swLuma(T)), T, 1.08));
            // Vignette, measured from the frame, a touch heavier in the corners.
            const cv = fromCentre.mul(vec2(this.uAspect.div(1.778), 1.0));
            const vig = smoothstep(0.45, 1.08, length(cv.mul(1.5)));
            T.mulAssign(float(1.0).sub(vig.mul(0.36)));

            // ── Encode, then finish in display space ──
            const D = vec3(renderOutput(vec4(clamp(T, 0.0, 1.0), 1.0), THREE.NoToneMapping).rgb).toVar();
            const pxi = floor(screenCoordinate);
            const frame = floor(this.uTime.mul(24.0));
            const grain = swHash21(pxi.add(vec2(frame.mul(1.7), frame.mul(-2.3)))).sub(0.5);
            D.addAssign(grain.mul(0.008).mul(float(1.0).sub(calm.mul(0.7))));
            const dth = swHash21(pxi).add(swHash21(pxi.add(vec2(17.17, 17.17)))).sub(1.0);
            D.addAssign(dth.div(255.0));

            let out = vec4(clamp(D, 0.0, 1.0), 1.0);
            if (falseColor) {
                const mx = swMax3(H);
                const fc = select(
                    mx.lessThan(0.1),
                    vec3(0.05, 0.1, 0.6),
                    select(mx.lessThan(0.6), vec3(0.1, 0.55, 0.15), select(
                        mx.lessThan(1.0),
                        vec3(0.85, 0.8, 0.1),
                        select(mx.lessThan(2.5), vec3(1.0, 0.45, 0.05), vec3(0.95, 0.05, 0.05)),
                    )),
                );
                out = vec4(fc, 1.0);
            }
            return out;
        });

        this.pipeline.outputColorTransform = false;
        this.pipeline.outputNode = outputFn();
        this.pipeline.needsUpdate = true;
    }

    /** Per-frame values (all optional). */
    update({
        heart, flash, flashTint, kick, bloomBoost, bloomEase, thin, exposure, rays, blur, time,
    } = {}) {
        // While the scene itself burns brighter (a chain, an arrival) the bloom gives way, or its
        // wide glow lays a grey veil over the gate.
        if (bloomEase !== undefined && this.bloomNode) {
            this.bloomNode.strength.value = this.look.bloomStrength * (1 - Math.max(0, Math.min(0.7, bloomEase)));
        }
        if (heart) this.uHeart.value.set(heart.x, heart.y);
        if (flash !== undefined) this.uFlash.value = flash * flashScale();
        if (flashTint) this.uFlashTint.value.set(flashTint[0], flashTint[1], flashTint[2]);
        if (kick !== undefined) this.uKick.value = kick;
        if (bloomBoost !== undefined) this.uBloomBoost.value = bloomBoost;
        if (thin !== undefined) this.uThin.value = thin;
        if (exposure !== undefined) {
            this.uExposure.value = exposure;
            // The bloom's knee follows the iris: at speed the sky must not bloom into a veil.
            if (this.bloomNode) this.bloomNode.threshold.value = BLOOM_THRESHOLD / Math.max(0.2, exposure);
        }
        if (rays !== undefined) this.uRays.value = rays;
        if (blur !== undefined) this.uRush.value = blur;
        if (time !== undefined) this.uTime.value = time;
    }

    /**
     * Calm rects in screen fractions (x0, y0, x1, y1; y down), at most CALM_RECTS_MAX, and the
     * eased strength (0 = off).
     */
    setCalmRects(rects, strength) {
        for (let i = 0; i < CALM_RECTS_MAX; i++) {
            const r = rects?.[i];
            if (r) this.calmRects[i].set(r.x0, r.y0, r.x1, r.y1);
            else this.calmRects[i].set(0, 0, 0, 0);
        }
        this.uCalmStrength.value = strength;
    }

    setSize(width, height, bufferWidth = width, bufferHeight = height) {
        if (width > 0 && height > 0) this.uAspect.value = width / height;
        if (bufferWidth > 0 && bufferHeight > 0) {
            this.uSrcTexel.value.set(1 / bufferWidth, 1 / bufferHeight);
            this.uViewport.value.set(bufferWidth, bufferHeight);
        }
    }

    render() {
        this.pipeline.render();
    }

    dispose() {
        this.scenePass?.dispose();
        if (this.bloomNode) disposeBloomNodeDeep(this.bloomNode);
        this.pipeline?.dispose();
        this.scenePass = null;
        this.bloomNode = null;
        this.pipeline = null;
    }
}

/** A render pipeline that only encodes the scene (the fallback path if the post fails to build). */
export function createPassThroughPipeline(renderer, scene, camera) {
    const pipeline = new THREE.RenderPipeline(renderer);
    const scenePass = pass(scene, camera, { samples: 0 });
    pipeline.outputNode = scenePass;
    return {
        render: () => pipeline.render(),
        update() {},
        setCalmRects() {},
        setSize() {},
        dispose() {
            scenePass.dispose();
            pipeline.dispose();
        },
    };
}
