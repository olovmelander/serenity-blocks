/**
 * Neon District — post stack (TSL RenderPipeline, both WebGPURenderer backends).
 *
 * One scene pass (no MRT: the district is authored in scene-linear HDR, so a max-channel knee
 * selects what blooms), one bloom chain (Medium and up) and ONE full-screen pass:
 *
 *   lens fringe (a radial chromatic split that widens toward the corners and jumps on an impact)
 *   → calm zones (what shows through the translucent board card and HUD is soft-clipped and its
 *   bloom attenuated) → bloom → anamorphic streaks (the bloom dragged sideways: every tube sign
 *   throws a thin horizontal flare, as through a cinema lens in the rain) → canyon rays (the bloom
 *   dragged radially out of the vanishing point behind the board: the light of the far street
 *   streaming toward the viewer; a line clear floods them) → exposure and event flash →
 *   "neon filmic" tone map (hue preserving, hot cores roll to white) → grade (cold lifted shadows,
 *   a saturation lift) → vignette → sRGB → grain and triangular dither.
 *
 * Over the scene, before the bloom is added, the rain on the glass (neon-district-glass.js, Medium
 * and up): every drop shows the street through it upside down, its rim dark and a glint of the
 * neon on its shoulder; the mist between the drops softens the street (a quarter-resolution
 * Gaussian blur of the scene on High and up) and the runners' trails wipe it clear.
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
    dot,
    exp,
    float,
    floor,
    length,
    max,
    min,
    mix,
    normalize,
    pass,
    pow,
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
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { disposeBloomNodeDeep } from '../shared/bloom-dispose.js';
import { keepColour, thinGlow } from '../shared/keep-colour.js';
import { ndHash21, ndLuma, ndMax3 } from './neon-district-tsl.js';
import { ndGlass } from './neon-district-glass.js';
import { flashScale } from '../../utils/photosensitivity.js';

/**
 * Per-tier look. `bloom: false` builds no BloomNode (and so no streaks or rays). `streak` and
 * `rays` are tap counts (0 = off); `fringe` = the chromatic split (two more scene taps);
 * `msaa` = scene-pass samples; `glass` = layers of rain on the glass (0 = none);
 * `glassBlur` = the mist softens the street with a blurred copy (else only lifts it);
 * `glassDebug` (playground only) = draw the glass alone.
 */
export const POST_LOOK = Object.freeze({
    Extreme: {
        bloom: true, bloomStrength: 0.52, bloomResolution: 0.5, streak: 8, rays: 12, fringe: true, msaa: 4, glass: 2, glassBlur: true,
    },
    Ultra: {
        bloom: true, bloomStrength: 0.52, bloomResolution: 0.5, streak: 8, rays: 12, fringe: true, msaa: 4, glass: 2, glassBlur: true,
    },
    High: {
        bloom: true, bloomStrength: 0.5, bloomResolution: 0.45, streak: 6, rays: 10, fringe: true, msaa: 4, glass: 2, glassBlur: true,
    },
    Medium: {
        bloom: true, bloomStrength: 0.48, bloomResolution: 0.33, streak: 4, rays: 6, fringe: false, msaa: 0, glass: 1, glassBlur: false,
    },
    Low: {
        bloom: false, bloomStrength: 0, bloomResolution: 0.25, streak: 0, rays: 0, fringe: false, msaa: 0, glass: 0, glassBlur: false,
    },
    Minimal: {
        bloom: false, bloomStrength: 0, bloomResolution: 0.25, streak: 0, rays: 0, fringe: false, msaa: 0, glass: 0, glassBlur: false,
    },
});

export const BLOOM_THRESHOLD = 1.0;
export const BLOOM_KNEE = 0.5;
export const BLOOM_RADIUS = 0.5;
export const EXPOSURE = 1.0;

/**
 * How far the mist on the glass softens the street behind it (0 = a clean pane between the
 * drops, 1 = the blurred copy wherever the mist is thickest). It was 0.7 until 2026-11-17, when
 * the owner asked for a sharper window: the drops and the runners keep their lenses, the pane
 * between them shows the street nearly as it is.
 */
export const GLASS_MIST_SOFTEN = 0.34;

/** How far the grade bends the picture toward an S-curve (0 = none). */
export const GRADE_CONTRAST = 0.27;

/** Calm rects (board cards + HUD) the output pass evaluates. */
export const CALM_RECTS_MAX = 5;

/** Rounded-box signed distance in pixels. rect = (x0, y0, x1, y1) in pixels (top-left origin). */
const roundBoxSdf = /* @__PURE__ */ Fn(([p, rect, radius]) => {
    const c = rect.xy.add(rect.zw).mul(0.5);
    const h = rect.zw.sub(rect.xy).mul(0.5);
    const q = abs(p.sub(c)).sub(h).add(radius);
    return length(max(q, vec2(0.0))).add(min(max(q.x, q.y), 0.0)).sub(radius);
}).setLayout({
    name: 'nd_roundBoxSdf',
    type: 'float',
    inputs: [{ name: 'p', type: 'vec2' }, { name: 'rect', type: 'vec4' }, { name: 'radius', type: 'float' }],
});

/**
 * Neon filmic: a hue-preserving shoulder on the max channel (identity below `k`), then a path to
 * white for the hottest values, so a rose tube stays rose and only its core burns clean.
 */
const neonFilmic = /* @__PURE__ */ Fn(([cIn]) => {
    const c = max(cIn, vec3(0.0));
    const peak = max(ndMax3(c), 1e-5);
    const k = float(0.5);
    const shoulder = k.add(float(1.0).sub(k).mul(float(1.0).sub(exp(peak.sub(k).div(float(1.0).sub(k)).negate()))));
    const mapped = select(peak.greaterThan(k), shoulder, peak);
    const toned = c.mul(mapped.div(peak));
    return mix(toned, vec3(mapped, mapped, mapped), smoothstep(1.6, 7.0, peak).mul(0.8));
}).setLayout({ name: 'nd_neonFilmic', type: 'vec3', inputs: [{ name: 'cIn', type: 'vec3' }] });

/** How much of the neon's own hue survives the curve when the district flares (shared/keep-colour.js). */
const KEEP = Object.freeze({
    amount: 0.95, deepen: 1.2, pure: 0.15, body: 0.6,
});

export class NeonDistrictPost {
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
        this.scenePass = pass(scene, camera, { samples: params.samples ?? look.msaa ?? 0 });
        const sceneColor = this.scenePass.getTextureNode('output');

        this.uAspect = uniform(16 / 9);
        this.uSrcTexel = uniform(new THREE.Vector2(1 / 1920, 1 / 1080));
        this.uViewport = uniform(new THREE.Vector2(1920, 1080));
        /** The street's vanishing point, screen UV (y down): where the rays come from. */
        this.uHeart = uniform(new THREE.Vector2(0.5, 0.6));
        this.uTime = uniform(0);
        this.uExposure = uniform(EXPOSURE);
        this.uFlash = uniform(0); // event flash (a lift), 0..1
        this.uKick = uniform(0); // impact, 0..1: widens the fringe
        this.uRays = uniform(0.3); // canyon rays, 0..1.5
        this.uStreak = uniform(1.0);
        this.uBloomBoost = uniform(0);
        this.uThin = uniform(0); // how much of the bloom's faint veil the heat clears (thinGlow)

        this.calmRects = Array.from({ length: CALM_RECTS_MAX }, () => new THREE.Vector4(0, 0, 0, 0));
        this.uCalm = this.calmRects.map((v) => uniform(v));
        this.uCalmStrength = uniform(0);
        /** The rain on the glass: its own clock (held still under reduced motion) and how misted. */
        this.uRainTime = uniform(0);
        this.uGlassMist = uniform(1);
        /** How much rain beads on the glass (0 in a clear spell: the drops dry off). */
        this.uGlassWet = uniform(1);
        /** The weather's grade: what the shadows are multiplied by, and the saturation. */
        this.uTint = uniform(new THREE.Vector3(0.86, 0.97, 1.16));
        this.uSat = uniform(1.24);
        this.blurNode = look.glass > 0 && look.glassBlur
            ? gaussianBlur(sceneColor, null, 3, { resolutionScale: 0.25 })
            : null;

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
                // Hue-preserving clamp on the max channel: a per-channel clamp would turn a rose
                // tube orange and a cyan one white.
                const tap = (dx, dy) => {
                    const c = max(vec3(input.sample(st.add(vec2(o.x.mul(dx), o.y.mul(dy)))).rgb), vec3(0.0));
                    return c.mul(min(float(1.0), float(7.0).div(max(ndMax3(c), 1e-4))));
                };
                const c = tap(1, 1).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1))
                    .mul(0.25);
                const br = ndMax3(c);
                const soft = clamp(br.sub(threshold).add(smoothWidth), 0.0, smoothWidth.mul(2.0));
                const w = max(soft.mul(soft).div(smoothWidth.mul(4.0).add(1e-4)), br.sub(threshold)).div(max(br, 1e-4));
                return vec4(c.mul(w), 1.0);
            });
        }

        const falseColor = params.falseColor === true;
        const streakTaps = this.bloomNode ? look.streak : 0;
        const rayTaps = this.bloomNode ? look.rays : 0;

        const outputFn = Fn(() => {
            const st = screenUV;
            const px = st.mul(this.uViewport);
            const fromCentre = st.sub(0.5);

            // ── Calm zones (board cards + HUD) ──
            const hScale = this.uViewport.y.div(1080.0);
            const calm = float(0.0).toVar();
            for (let i = 0; i < CALM_RECTS_MAX; i++) {
                const r = this.uCalm[i];
                const sdf = roundBoxSdf(px, r.mul(vec4(this.uViewport, this.uViewport)), hScale.mul(16.0));
                const inside = float(1.0).sub(smoothstep(-20.0, 6.0, sdf)).mul(step(0.001, r.z.sub(r.x)));
                calm.assign(max(calm, inside));
            }
            calm.mulAssign(this.uCalmStrength);

            // ── Lens fringe: wider toward the corners, and on an impact ──
            const S = vec3(sceneColor.sample(st).rgb).toVar();
            if (look.fringe) {
                const r2 = fromCentre.dot(fromCentre);
                const fringe = r2.mul(0.006).add(this.uKick.mul(0.006)).mul(float(1.0).sub(calm));
                If(fringe.greaterThan(2e-4), () => {
                    const spread = fromCentre.mul(fringe);
                    S.assign(vec3(
                        sceneColor.sample(st.sub(spread)).level(0).r,
                        S.g,
                        sceneColor.sample(st.add(spread)).level(0).b,
                    ));
                });
            }

            // ── Rain on the glass: drops as lenses, mist between them, wiped trails ──
            if (look.glass > 0) {
                const pane = ndGlass(st, this.uAspect, this.uRainTime, look.glass);
                const clearOfCard = float(1.0).sub(calm);
                const cover = pane.cover.mul(clearOfCard).mul(this.uGlassWet).mul(0.83);
                const mist = pane.mist.mul(clearOfCard).mul(this.uGlassMist);
                const through = vec3(sceneColor.sample(st.add(pane.offset.mul(clearOfCard).mul(this.uGlassWet))).level(0).rgb);
                const soft = this.blurNode ? vec3(this.blurNode.getTextureNode().sample(st).rgb) : S;
                // The drop: the street through the lens, the rim dark where the light turns away, a
                // glint of the neon behind it on the shoulder that faces the lights overhead.
                const r = length(pane.q);
                const rim = smoothstep(0.74, 1.0, r);
                const n3 = normalize(vec3(pane.q.x, pane.q.y, pane.z.mul(0.85)));
                const glint = pow(max(dot(n3, normalize(vec3(-0.35, -0.75, 0.55))), 0.0), 38.0);
                const foot = smoothstep(0.55, 0.95, pane.q.y).mul(float(1.0).sub(smoothstep(0.95, 1.0, r)));
                const lamp = soft.mul(1.4).add(vec3(0.12, 0.13, 0.16));
                // A drop gathers light: its inside is a touch brighter than the street around it.
                const drop = through.mul(float(1.15).sub(rim.mul(0.55))).add(lamp.mul(glint).mul(2.5))
                    .add(soft.mul(foot).mul(0.35));
                // The mist: the street softened and its darks lifted by the light it scatters.
                const misted = mix(S, soft.mul(0.95).add(vec3(0.004, 0.005, 0.008)), mist.mul(GLASS_MIST_SOFTEN));
                S.assign(mix(misted, drop, cover));
                // Playground diagnostic: the glass alone (drops pale, the mist and its wiped
                // trails in violet), to judge the water's shapes and motion.
                if (look.glassDebug) {
                    const pale = cover.mul(0.85);
                    S.assign(vec3(pale.add(mist.mul(0.12)), pale, mist.mul(0.3).add(cover.mul(0.6))));
                }
            }

            // What shows through the card is soft-clipped (hue-preserving).
            const m = max(ndMax3(S), 1e-5);
            const clipped = S.mul(min(m, float(0.22).add(m.mul(0.2))).div(m));
            S.assign(mix(S, clipped, calm.mul(0.9)));

            // ── Bloom, streaks, rays ──
            const glare = vec3(0.0).toVar();
            if (this.bloomNode) {
                const bt = this.bloomNode.getTextureNode();
                const B = thinGlow(vec3(bt.sample(st).rgb), this.uThin).toVar();
                glare.assign(B.mul(float(1.0).add(this.uBloomBoost.mul(0.5))));
                if (streakTaps > 0) {
                    // The bloom dragged sideways: a thin horizontal flare through every hot light.
                    const streak = vec3(0.0).toVar();
                    let total = 0;
                    for (let i = 1; i <= streakTaps; i++) {
                        const o = (i / streakTaps) ** 1.5 * 0.2;
                        const w = Math.exp(-3.2 * (i / streakTaps));
                        total += 2 * w;
                        streak.addAssign(bt.sample(st.add(vec2(o, 0.0))).rgb.mul(w));
                        streak.addAssign(bt.sample(st.sub(vec2(o, 0.0))).rgb.mul(w));
                    }
                    // Cold-tinted, as an anamorphic lens gives.
                    glare.addAssign(streak.mul(1 / total).mul(vec3(0.55, 0.8, 1.25)).mul(this.uStreak).mul(0.56));
                }
                if (rayTaps > 0) {
                    // The bloom dragged out of the vanishing point: the canyon's light, streaming.
                    const toHeart = this.uHeart.sub(st);
                    const jitter = ndHash21(floor(screenCoordinate).add(vec2(3.0, 71.0)));
                    const rays = vec3(0.0).toVar();
                    let total = 0;
                    for (let i = 0; i < rayTaps; i++) {
                        const w = 1 - (i / rayTaps) * 0.75;
                        total += w;
                        const f = jitter.add(i).div(rayTaps).mul(0.82);
                        rays.addAssign(bt.sample(st.add(toHeart.mul(f))).rgb.mul(w));
                    }
                    const reach = float(1.0).sub(smoothstep(0.0, 0.95, length(toHeart.mul(vec2(this.uAspect, 1.0)))));
                    glare.addAssign(rays.mul(1 / total).mul(this.uRays).mul(reach.mul(0.7).add(0.3)));
                }
                glare.mulAssign(float(1.0).sub(calm.mul(0.86)));
            }
            // Keep the near black of wet metal between lights. The broad, grey
            // component of the glare otherwise fills the unlit bays with fog.
            const veilLight = min(glare.x, min(glare.y, glare.z));
            const H = S.add(glare.sub(veilLight.mul(0.38)));

            // ── Tone map + grade ──
            const X = H.mul(this.uExposure).mul(float(1.0).add(this.uFlash.mul(0.35)));
            const T = keepColour(
                neonFilmic(X),
                X,
                float(KEEP.amount),
                float(KEEP.deepen),
                float(KEEP.pure),
                float(KEEP.body),
            ).toVar();
            const L = ndLuma(T);
            // Cold, slightly lifted shadows (rain haze in the lens); the lights keep their hues.
            const lo = float(1.0).sub(smoothstep(0.0, 0.32, L));
            // (the tint and the saturation turn with the weather: steel in a downpour, indigo
            // and vivid when it clears, warm and soft in fog)
            T.assign(mix(T, T.mul(this.uTint).add(vec3(0.0006, 0.0012, 0.003)), lo.mul(0.5)));
            T.assign(max(mix(vec3(ndLuma(T)), T, this.uSat), vec3(0.0)));
            // A little more contrast: the darks a shade deeper, so the colour has something to
            // burn against (the lights are already on the curve's shoulder and barely move).
            const C = clamp(T, 0.0, 1.0);
            T.assign(mix(T, C.mul(C).mul(vec3(3.0).sub(C.mul(2.0))), GRADE_CONTRAST));
            // Vignette, measured from the frame, a touch heavier in the corners.
            const cv = fromCentre.mul(vec2(this.uAspect.div(1.778), 1.0));
            const vig = smoothstep(0.42, 1.05, length(cv.mul(1.5)));
            T.mulAssign(float(1.0).sub(vig.mul(0.4)));

            // ── Encode, then finish in display space ──
            const D = vec3(renderOutput(vec4(clamp(T, 0.0, 1.0), 1.0), THREE.NoToneMapping).rgb).toVar();
            const pxi = floor(screenCoordinate);
            const frame = floor(this.uTime.mul(24.0));
            const grain = ndHash21(pxi.add(vec2(frame.mul(1.7), frame.mul(-2.3)))).sub(0.5);
            D.addAssign(grain.mul(0.013).mul(float(1.0).sub(calm.mul(0.7))));
            const dth = ndHash21(pxi).add(ndHash21(pxi.add(vec2(17.17, 17.17)))).sub(1.0);
            D.addAssign(dth.div(255.0));

            let out = vec4(clamp(D, 0.0, 1.0), 1.0);
            if (falseColor) {
                const mx = ndMax3(H);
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
        heart, flash, kick, bloomBoost, thin, exposure, rays, streak, time, rainTime, glassMist, glassWet, tint, sat,
    } = {}) {
        if (rainTime !== undefined) this.uRainTime.value = rainTime;
        if (glassMist !== undefined) this.uGlassMist.value = glassMist;
        if (glassWet !== undefined) this.uGlassWet.value = glassWet;
        if (tint) this.uTint.value.set(tint[0], tint[1], tint[2]);
        if (sat !== undefined) this.uSat.value = sat;
        if (heart) this.uHeart.value.set(heart.x, heart.y);
        if (flash !== undefined) this.uFlash.value = flash * flashScale();
        if (kick !== undefined) this.uKick.value = kick;
        if (bloomBoost !== undefined) this.uBloomBoost.value = bloomBoost;
        if (thin !== undefined) this.uThin.value = thin;
        if (exposure !== undefined) this.uExposure.value = exposure;
        if (rays !== undefined) this.uRays.value = rays;
        if (streak !== undefined) this.uStreak.value = streak;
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
        this.blurNode?.dispose();
        this.blurNode = null;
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
