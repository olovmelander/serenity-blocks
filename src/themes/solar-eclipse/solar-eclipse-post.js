/**
 * Solar Eclipse — post stack (TSL RenderPipeline, both WebGPURenderer backends).
 *
 * One scene pass (no MRT: totality is authored in scene-linear HDR, so a max-channel knee selects
 * what blooms — the inner corona, the prominences, the beads, the diamond; no MSAA, every edge
 * is anti-aliased in its own fragment), one bloom chain (Medium and up) and ONE full-screen pass:
 *
 *   lens breath (the diamond's light passes the lens as a slow ring that bends the picture) →
 *   lens fringe (a radial chromatic split, wider toward the corners, on an impact and along the
 *   ring) → calm zones (what shows through the translucent board card and HUD is soft-clipped
 *   and its bloom attenuated) → bloom → exposure (the iris closes on the diamond) → "night
 *   filmic" tone map (hue preserving, the corona's heart rolls to white) → grade (the shadow is
 *   a deep blue, never a flat black) → vignette → sRGB → grain and triangular dither.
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
import { edgeFxaa } from '../shared/edge-fxaa.js';
import { disposeBloomNodeDeep } from '../shared/bloom-dispose.js';
import { seHash21, seLuma, seMax3 } from './solar-eclipse-tsl.js';
import { flashScale } from '../../utils/photosensitivity.js';

/**
 * Per-tier look. `bloom: false` builds no BloomNode. `fringe` = the chromatic split (two more
 * scene taps); `ripple` = the lens breath; `msaa` = the scene pass's sample count.
 */
export const POST_LOOK = Object.freeze({
    Extreme: {
        bloom: true, bloomStrength: 0.44, bloomResolution: 0.5, fringe: true, ripple: true, msaa: 0,
    },
    Ultra: {
        bloom: true, bloomStrength: 0.44, bloomResolution: 0.5, fringe: true, ripple: true, msaa: 0,
    },
    High: {
        bloom: true, bloomStrength: 0.42, bloomResolution: 0.45, fringe: true, ripple: true, msaa: 0,
    },
    Medium: {
        bloom: true, bloomStrength: 0.4, bloomResolution: 0.33, fringe: false, ripple: true, msaa: 0,
    },
    Low: {
        bloom: false, bloomStrength: 0, bloomResolution: 0.25, fringe: false, ripple: false, msaa: 0,
    },
    Minimal: {
        bloom: false, bloomStrength: 0, bloomResolution: 0.25, fringe: false, ripple: false, msaa: 0,
    },
});

export const BLOOM_THRESHOLD = 0.9;
export const BLOOM_KNEE = 0.5;
export const BLOOM_RADIUS = 0.4;
export const EXPOSURE = 1.0;

/** The column a reflection is drawn out into on the water: (reach in screen heights, weight). */
const WATER_STREAK = Object.freeze([[0.012, 0.62], [0.026, 0.44], [0.045, 0.28], [0.07, 0.16]]);

/**
 * The lens's ghosts on the diamond: (how far along the line from the glare through the centre,
 * radius in screen heights, colour). Faint: scene-linear light added before the tone map.
 */
const GHOSTS = Object.freeze([
    [0.55, 0.018, 0.05, 0.11, 0.09],
    [1.25, 0.045, 0.06, 0.05, 0.1],
    [1.6, 0.028, 0.1, 0.07, 0.03],
    [2.15, 0.075, 0.03, 0.06, 0.07],
    [-0.35, 0.012, 0.1, 0.08, 0.05],
]);

/** Calm rects (board cards + HUD) the output pass evaluates. */
export const CALM_RECTS_MAX = 5;

/** Rounded-box signed distance in pixels. rect = (x0, y0, x1, y1) in pixels (top-left origin). */
const roundBoxSdf = /* @__PURE__ */ Fn(([p, rect, radius]) => {
    const c = rect.xy.add(rect.zw).mul(0.5);
    const h = rect.zw.sub(rect.xy).mul(0.5);
    const q = abs(p.sub(c)).sub(h).add(radius);
    return length(max(q, vec2(0.0))).add(min(max(q.x, q.y), 0.0)).sub(radius);
}).setLayout({
    name: 'se_roundBoxSdf',
    type: 'float',
    inputs: [{ name: 'p', type: 'vec2' }, { name: 'rect', type: 'vec4' }, { name: 'radius', type: 'float' }],
});

/**
 * Night filmic: a hue-preserving shoulder on the max channel (identity below `k`), then a path
 * to white for the hottest values, so the corona's heart and the diamond are white inside their
 * hue.
 */
const nightFilmic = /* @__PURE__ */ Fn(([cIn]) => {
    const c = max(cIn, vec3(0.0));
    const peak = max(seMax3(c), 1e-5);
    const k = float(0.4);
    const shoulder = k.add(float(1.0).sub(k).mul(float(1.0).sub(exp(peak.sub(k).div(float(1.0).sub(k)).negate()))));
    const mapped = select(peak.greaterThan(k), shoulder, peak);
    const toned = c.mul(mapped.div(peak));
    return mix(toned, vec3(mapped, mapped, mapped), smoothstep(1.4, 7.0, peak).mul(0.85));
}).setLayout({ name: 'se_nightFilmic', type: 'vec3', inputs: [{ name: 'cIn', type: 'vec3' }] });

export class SolarEclipsePost {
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
        // The game's Anti-aliasing switch: FXAA on the finished picture (sceneFxaa() in the theme).
        const smooth = params.fxaa === true;
        this.look = look;
        this.pipeline = new THREE.RenderPipeline(renderer);
        this.scenePass = pass(scene, camera, { samples: params.samples ?? look.msaa ?? 0 });
        const sceneColor = this.scenePass.getTextureNode('output');

        this.uAspect = uniform(16 / 9);
        this.uSrcTexel = uniform(new THREE.Vector2(1 / 1920, 1 / 1080));
        this.uViewport = uniform(new THREE.Vector2(1920, 1080));
        this.uTime = uniform(0);
        this.uExposure = uniform(EXPOSURE);
        this.uFlash = uniform(0); // the diamond's light at the lens, 0..1.5
        this.uKick = uniform(0); // impact, 0..1: widens the fringe
        this.uBloomBoost = uniform(0);
        /** The lens breath: (centre x, centre y in UV, radius in screen heights, strength 0..1). */
        this.uRipple = uniform(new THREE.Vector4(0.5, 0.5, 0, 0));
        /**
         * The moon: (centre x, centre y in UV, radius in buffer pixels, how much of the bloom is
         * held off its disc). The black disc is the eclipse's signature: the inner corona's glare
         * must not grey it.
         */
        this.uMoon = uniform(new THREE.Vector4(0.2, 0.36, 0, 0));
        /** The moon's reflection in the mirror, the same four numbers. */
        this.uEcho = uniform(new THREE.Vector4(0.2, 0.84, 0, 0));
        /** The water: (where the horizon stands, y down in UV; how far the film is stirred, 0..1). */
        this.uWater = uniform(new THREE.Vector2(0.6, 1));
        /** The lens's ghosts: (the glare's centre x, y in UV, its strength 0..1, −). */
        this.uGhost = uniform(new THREE.Vector4(0.2, 0.3, 0, 0));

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
                // Hue-preserving clamp on the max channel: a per-channel clamp would turn an
                // amber star yellow.
                const tap = (dx, dy) => {
                    const c = max(vec3(input.sample(st.add(vec2(o.x.mul(dx), o.y.mul(dy)))).rgb), vec3(0.0));
                    return c.mul(min(float(1.0), float(4.0).div(max(seMax3(c), 1e-4))));
                };
                const c = tap(1, 1).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1))
                    .mul(0.25);
                const br = seMax3(c);
                const soft = clamp(br.sub(threshold).add(smoothWidth), 0.0, smoothWidth.mul(2.0));
                const w = max(soft.mul(soft).div(smoothWidth.mul(4.0).add(1e-4)), br.sub(threshold)).div(max(br, 1e-4));
                return vec4(c.mul(w), 1.0);
            });
        }

        const falseColor = params.falseColor === true;

        const outputFn = Fn(() => {
            const px = screenUV.mul(this.uViewport);
            const aspect = vec2(this.uAspect, 1.0);

            // ── Calm zones (board cards + HUD) ──
            const hScale = this.uViewport.y.div(1080.0);
            const calm = float(0.0).toVar();
            for (let i = 0; i < CALM_RECTS_MAX; i += 1) {
                const r = this.uCalm[i];
                const sdf = roundBoxSdf(px, r.mul(vec4(this.uViewport, this.uViewport)), hScale.mul(16.0));
                const inside = float(1.0).sub(smoothstep(-20.0, 6.0, sdf)).mul(step(0.001, r.z.sub(r.x)));
                calm.assign(max(calm, inside));
            }
            calm.mulAssign(this.uCalmStrength);

            // ── Lens breath: the picture bends as the diamond's light passes ──
            const st = vec2(screenUV).toVar();
            const bend = float(0.0).toVar();
            if (look.ripple) {
                If(this.uRipple.w.greaterThan(0.002), () => {
                    const away = screenUV.sub(this.uRipple.xy).mul(aspect).toVar();
                    const dist = max(length(away), 1e-4).toVar();
                    const k = dist.sub(this.uRipple.z).div(0.09).toVar();
                    // Pushed out ahead of the ring, pulled in behind it.
                    const profile = k.mul(exp(k.mul(k).mul(-1.6))).toVar();
                    const push = profile.mul(this.uRipple.w).mul(0.011).mul(float(1.0).sub(calm.mul(0.8)));
                    st.subAssign(away.div(dist).mul(push).div(aspect));
                    bend.assign(abs(profile).mul(this.uRipple.w));
                });
            }
            const fromCentre = st.sub(0.5);

            // ── Lens fringe: wider toward the corners, on an impact, along the ring ──
            const S = vec3(sceneColor.sample(st).rgb).toVar();
            if (look.fringe) {
                const r2 = fromCentre.dot(fromCentre);
                const fringe = r2.mul(0.0012).add(this.uKick.mul(0.0007)).add(bend.mul(0.003))
                    .mul(float(1.0).sub(calm));
                If(fringe.greaterThan(2e-4), () => {
                    const spread = fromCentre.mul(fringe);
                    S.assign(vec3(
                        sceneColor.sample(st.sub(spread)).level(0).r,
                        S.g,
                        sceneColor.sample(st.add(spread)).level(0).b,
                    ));
                });
            }

            // What shows through the card is soft-clipped (hue-preserving).
            const m = max(seMax3(S), 1e-5);
            const clipped = S.mul(min(m, min(float(0.094).add(m.mul(0.056)), 0.28)).div(m));
            S.assign(mix(S, clipped, calm.mul(0.9)));

            // ── Bloom ──
            const glare = vec3(0.0).toVar();
            if (this.bloomNode) {
                const bloomTex = this.bloomNode.getTextureNode();
                const B = vec3(bloomTex.sample(st).rgb).toVar();
                // Below the horizon the film of water is never quite still: whatever burns in
                // the mirror is drawn out into a soft column up and down the water. A chain
                // stills it.
                const below = smoothstep(this.uWater.x.add(0.004), this.uWater.x.add(0.05), st.y)
                    .mul(this.uWater.y).toVar();
                If(below.greaterThan(0.01), () => {
                    const column = vec3(0.0).toVar();
                    WATER_STREAK.forEach(([reach, weight]) => {
                        const dy = vec2(0.0, reach);
                        const pair = vec3(bloomTex.sample(st.add(dy)).rgb).add(vec3(bloomTex.sample(st.sub(dy)).rgb));
                        column.addAssign(pair.mul(weight));
                    });
                    B.addAssign(column.mul(below));
                });
                glare.assign(B.mul(float(1.0).add(this.uBloomBoost.mul(0.6))));
                glare.mulAssign(float(1.0).sub(calm.mul(0.86)));
                const held = (disc) => {
                    const from = length(px.sub(disc.xy.mul(this.uViewport)));
                    return float(1.0).sub(smoothstep(disc.z.mul(0.985), disc.z.add(0.75), from)).mul(disc.w);
                };
                glare.mulAssign(float(1.0).sub(max(held(this.uMoon), held(this.uEcho))));
            }
            const H = S.add(glare).toVar();

            // ── The lens's ghosts: when the diamond burns, faint coloured discs strung along the
            // line from it through the frame's centre (the photograph's own, never the sky's) ──
            if (look.ripple) {
                If(this.uGhost.z.greaterThan(0.01), () => {
                    const g = this.uGhost.xy;
                    const axis = vec2(0.5, 0.5).sub(g);
                    const ghosts = vec3(0.0).toVar();
                    GHOSTS.forEach(([along, size, r, gg, b]) => {
                        const centre = g.add(axis.mul(along));
                        const off = screenUV.sub(centre).mul(aspect);
                        const dist = length(off);
                        // A soft disc with a brighter rim, as an aperture's ghost has.
                        const disc = float(1.0).sub(smoothstep(size * 0.82, size, dist));
                        const k = dist.sub(size * 0.9).div(size * 0.08);
                        const rim = exp(k.mul(k).negate());
                        ghosts.addAssign(vec3(r, gg, b).mul(disc.mul(0.55).add(rim.mul(0.45))));
                    });
                    const from = length(px.sub(this.uMoon.xy.mul(this.uViewport)));
                    const outside = smoothstep(this.uMoon.z.mul(0.83), this.uMoon.z, from);
                    H.addAssign(ghosts.mul(this.uGhost.z).mul(outside).mul(float(1.0).sub(calm.mul(0.9))));
                });
            }

            // ── Exposure, the flash's veil, tone map, grade ──
            const veil = vec3(0.62, 0.8, 1.0).mul(this.uFlash.mul(0.004)).mul(float(1.0).sub(calm.mul(0.85)));
            const X = H.mul(this.uExposure).add(veil);
            const T = nightFilmic(X).toVar();
            const L = seLuma(T);
            // The shadow's dark leans to a deep blue, by scaling alone: a constant added here would
            // lift every black to a veil once encoded.
            const lo = float(1.0).sub(smoothstep(0.0, 0.22, L));
            T.assign(mix(T, T.mul(vec3(0.92, 0.98, 1.14)), lo.mul(0.6)));
            const hi = smoothstep(0.5, 0.95, L);
            T.assign(mix(T, T.mul(vec3(1.03, 1.0, 0.96)), hi.mul(0.5)));
            T.assign(mix(vec3(seLuma(T)), T, 1.14));
            // Vignette, measured from the frame, a touch heavier in the corners.
            const cv = screenUV.sub(0.5).mul(vec2(this.uAspect.div(1.778), 1.0));
            const vig = smoothstep(0.42, 1.12, length(cv.mul(1.5)));
            T.mulAssign(float(1.0).sub(vig.mul(0.46)));

            // ── Encode, then finish in display space ──
            const D = vec3(renderOutput(vec4(clamp(T, 0.0, 1.0), 1.0), THREE.NoToneMapping).rgb).toVar();
            const pxi = floor(screenCoordinate);
            const frame = floor(this.uTime.mul(24.0));
            const grain = seHash21(pxi.add(vec2(frame.mul(1.7), frame.mul(-2.3)))).sub(0.5);
            D.addAssign(grain.mul(0.009).mul(float(1.0).sub(calm.mul(0.7))));
            const dth = seHash21(pxi).add(seHash21(pxi.add(vec2(17.17, 17.17)))).sub(1.0);
            D.addAssign(dth.div(255.0));

            let out = vec4(clamp(D, 0.0, 1.0), 1.0);
            if (falseColor) {
                const mx = seMax3(H);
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
        this.pipeline.outputNode = smooth && !falseColor ? edgeFxaa(outputFn()) : outputFn();
        this.pipeline.needsUpdate = true;
    }

    /** Per-frame values (all optional). */
    update({
        flash, kick, bloomBoost, exposure, ripple, moon, echo, water, ghost, time,
    } = {}) {
        if (water) this.uWater.value.set(water.horizon, water.stir);
        // (The world has already scaled the ghosts under Reduce flashing.)
        if (ghost) this.uGhost.value.set(ghost.x, ghost.y, ghost.strength, 0);
        if (moon) this.uMoon.value.set(moon.x, moon.y, moon.radius, moon.matte);
        if (echo) this.uEcho.value.set(echo.x, echo.y, echo.radius, echo.matte);
        if (flash !== undefined) this.uFlash.value = flash * flashScale();
        if (kick !== undefined) this.uKick.value = kick;
        if (bloomBoost !== undefined) this.uBloomBoost.value = bloomBoost;
        if (exposure !== undefined) this.uExposure.value = exposure;
        if (ripple) this.uRipple.value.set(ripple.x, ripple.y, ripple.radius, ripple.strength);
        if (time !== undefined) this.uTime.value = time;
    }

    /**
     * Calm rects in screen fractions (x0, y0, x1, y1; y down), at most CALM_RECTS_MAX, and the
     * eased strength (0 = off).
     */
    setCalmRects(rects, strength) {
        for (let i = 0; i < CALM_RECTS_MAX; i += 1) {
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
