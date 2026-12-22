/**
 * Stellar Velocity — post stack (TSL RenderPipeline, both WebGPURenderer backends).
 *
 * One scene pass (no MRT: the scene is authored in scene-linear HDR, so a max-channel knee
 * selects what blooms; no MSAA: nothing in it has a hard edge), one bloom chain (Medium and up)
 * and ONE full-screen pass:
 *
 *   lens fringe (a radial chromatic split that widens toward the corners, at speed and on
 *   a kick) → the rush (zoom blur radiating from the sun, growing with speed)
 *   → calm zones (what shows through the translucent board
 *   card and HUD is soft-clipped and its bloom attenuated) → bloom → sun shafts (the bloom
 *   dragged out of the sun, so its light comes down the canyon between the clouds) → exposure
 *   and the event flash, in the colour of what made it → "starlight filmic" tone map (hue
 *   preserving, so a hoop keeps its colour and only the sun's heart burns clean) → grade →
 *   vignette → sRGB → grain and triangular dither.
 *
 * Tone mapping happens exactly once: renderer.toneMapping = NoToneMapping and the pipeline's
 * outputColorTransform is off (the output node encodes sRGB itself).
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    atan,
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
    sin,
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
import { keepColour, thinGlow } from '../shared/keep-colour.js';
import { svHash21, svLuma, svMax3 } from './stellar-velocity-tsl.js';
import { flashScale } from '../../utils/photosensitivity.js';

/**
 * Per-tier look. `bloom: false` builds no BloomNode (and so no shafts). `rays` and `rush` are
 * tap counts (0 = off); `fringe` = the chromatic split (two more scene taps); `glint` = the sun's
 * spikes and anamorphic streak (one more scene tap).
 */
export const POST_LOOK = Object.freeze({
    Extreme: {
        bloom: true, bloomStrength: 0.6, bloomResolution: 0.5, rays: 14, rush: 10, fringe: true, glint: true,
    },
    Ultra: {
        bloom: true, bloomStrength: 0.6, bloomResolution: 0.5, rays: 12, rush: 8, fringe: true, glint: true,
    },
    High: {
        bloom: true, bloomStrength: 0.58, bloomResolution: 0.45, rays: 10, rush: 7, fringe: true, glint: true,
    },
    Medium: {
        bloom: true, bloomStrength: 0.54, bloomResolution: 0.33, rays: 6, rush: 5, fringe: false, glint: true,
    },
    Low: {
        bloom: false, bloomStrength: 0, bloomResolution: 0.25, rays: 0, rush: 4, fringe: false, glint: false,
    },
    Minimal: {
        bloom: false, bloomStrength: 0, bloomResolution: 0.25, rays: 0, rush: 0, fringe: false, glint: false,
    },
});

export const BLOOM_THRESHOLD = 1.0;
export const BLOOM_KNEE = 0.5;
export const BLOOM_RADIUS = 0.62;
export const EXPOSURE = 1.0;

/** Calm rects (board cards + HUD) the output pass evaluates. */
export const CALM_RECTS_MAX = 5;

/** The starburst's rays round the sun, and the halo ring's radius (screen heights). */
const STARBURST_RAYS = 120;
const HALO_R = 0.163;
/** How far from the sun (screen heights) the burst and the ring are read: past it both are gone. */
const STARBURST_REACH = 0.45;
/**
 * The lens's ghosts: [where down the line from the middle of the frame to the sun (1 = the sun,
 * negative = past the middle), radius (screen heights), colour, how much of it is a ring].
 */
const GHOSTS = Object.freeze([
    [0.42, 0.016, 0.55, 0.85, 1.0, 0.1],
    [-0.3, 0.042, 0.35, 1.0, 0.7, 0.0],
    [-0.62, 0.026, 0.8, 0.45, 1.0, 0.15],
    [-1.02, 0.07, 1.0, 0.62, 0.3, 0.2],
    [-1.42, 0.09, 0.45, 0.8, 1.0, 0.25],
]);

/** x². */
const sq = (x) => x.mul(x);

/** Rounded-box signed distance in pixels. rect = (x0, y0, x1, y1) in pixels (top-left origin). */
const roundBoxSdf = /* @__PURE__ */ Fn(([p, rect, radius]) => {
    const c = rect.xy.add(rect.zw).mul(0.5);
    const h = rect.zw.sub(rect.xy).mul(0.5);
    const q = abs(p.sub(c)).sub(h).add(radius);
    return length(max(q, vec2(0.0))).add(min(max(q.x, q.y), 0.0)).sub(radius);
}).setLayout({
    name: 'sv_roundBoxSdf',
    type: 'float',
    inputs: [{ name: 'p', type: 'vec2' }, { name: 'rect', type: 'vec4' }, { name: 'radius', type: 'float' }],
});

/**
 * Starlight filmic: a hue-preserving shoulder on the max channel (identity below `k`), then a
 * path to white for the brightest values only, so a hoop stays its colour, the starbow keeps its
 * bands, and just the sun's heart burns clean.
 */
const starlightFilmic = /* @__PURE__ */ Fn(([cIn]) => {
    const c = max(cIn, vec3(0.0));
    const peak = max(svMax3(c), 1e-5);
    const k = float(0.42);
    const shoulder = k.add(float(1.0).sub(k).mul(float(1.0).sub(exp(peak.sub(k).div(float(1.0).sub(k)).negate()))));
    const mapped = select(peak.greaterThan(k), shoulder, peak);
    const toned = c.mul(mapped.div(peak));
    return mix(toned, vec3(mapped, mapped, mapped), smoothstep(1.8, 9.0, peak).mul(0.78));
}).setLayout({ name: 'sv_starlightFilmic', type: 'vec3', inputs: [{ name: 'cIn', type: 'vec3' }] });

/** How much of the starbow's and the hoops' own hue survives the curve at speed (shared/keep-colour.js). */
const KEEP = Object.freeze({
    amount: 0.95, deepen: 1.3, pure: 0.15, body: 0.55,
});

export class StellarVelocityPost {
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
        this.scenePass = pass(scene, camera, { samples: 0 });
        const sceneColor = this.scenePass.getTextureNode('output');

        this.uAspect = uniform(16 / 9);
        this.uSrcTexel = uniform(new THREE.Vector2(1 / 1920, 1 / 1080));
        this.uViewport = uniform(new THREE.Vector2(1920, 1080));
        /** The sun on screen, UV (y down). */
        this.uHeart = uniform(new THREE.Vector2(0.23, 0.45));
        this.uTime = uniform(0);
        this.uExposure = uniform(EXPOSURE);
        this.uFlash = uniform(0); // event flash (a lift), 0..1
        this.uFlashTint = uniform(new THREE.Vector3(1, 1, 1));
        this.uKick = uniform(0); // impact, 0..1: widens the fringe
        this.uRays = uniform(0.12); // sun shafts, 0..1
        this.uRush = uniform(0); // the zoom's blur, 0..1
        this.uBloomBoost = uniform(0);
        this.uThin = uniform(0); // how much of the bloom's faint veil the heat clears (thinGlow)
        this.uGlint = uniform(1); // the sun's spikes and streak, 0..
        this.uGlintTint = uniform(new THREE.Vector3(0.7, 0.85, 1));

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
                // saturated hoop toward white.
                const tap = (dx, dy) => {
                    const c = max(vec3(input.sample(st.add(vec2(o.x.mul(dx), o.y.mul(dy)))).rgb), vec3(0.0));
                    return c.mul(min(float(1.0), float(7.0).div(max(svMax3(c), 1e-4))));
                };
                const c = tap(1, 1).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1))
                    .mul(0.25);
                const br = svMax3(c);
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
                const inside = float(1.0).sub(smoothstep(-20.0, 6.0, sdf)).mul(step(0.001, r.z.sub(r.x)));
                calm.assign(max(calm, inside));
            }
            calm.mulAssign(this.uCalmStrength);

            const st = screenUV;
            const toHeart = this.uHeart.sub(st).toVar();
            const dist = length(toHeart.mul(aspect)).toVar();
            const jitter = svHash21(floor(screenCoordinate).add(vec2(3.0, 71.0))).toVar();
            const fromCentre = st.sub(0.5);

            // ── The rush: the picture drawn out along the lines from the sun ──
            const S = vec3(sceneColor.sample(st).rgb).toVar();
            // Split the central sample before accumulating the zoom blur. Replacing
            // two channels afterwards cuts a hard ellipse into curved jump lanes.
            // ── Lens fringe: wider toward the corners, at speed, on a kick ──
            if (look.fringe) {
                const r2 = fromCentre.dot(fromCentre);
                const fringe = r2.mul(float(0.0013).add(this.uRush.mul(0.0024))).add(this.uKick.mul(0.0015))
                    .mul(float(1.0).sub(calm));
                If(fringe.greaterThan(2e-4), () => {
                    const spread = fromCentre.mul(fringe);
                    const split = vec3(
                        sceneColor.sample(st.sub(spread)).level(0).r,
                        S.g,
                        sceneColor.sample(st.add(spread)).level(0).b,
                    );
                    S.assign(mix(S, split, smoothstep(0.0002, 0.001, fringe).mul(0.48)));
                });
            }
            if (rushTaps > 0) {
                const rush = this.uRush.mul(float(1.0).sub(calm.mul(0.85))).toVar();
                If(rush.greaterThan(0.004), () => {
                    // Nothing moves at the sun itself; out at the edge a point covers about 7%
                    // of its way to it in a shutter's time.
                    const reach = rush.mul(0.067).mul(smoothstep(0.0, 0.5, dist));
                    const sum = vec3(S).toVar();
                    let total = 1;
                    for (let i = 0; i < rushTaps; i++) {
                        const w = 1 - (i / rushTaps) * 0.6;
                        total += w;
                        const f = jitter.add(i).div(rushTaps).mul(reach);
                        sum.addAssign(sceneColor.sample(st.add(toHeart.mul(f))).level(0).rgb.mul(w));
                    }
                    S.assign(sum.mul(1 / total));
                });
            }

            // Keep the board backing dark even when a jump fills the frame.
            const m = max(svMax3(S), 1e-5);
            const clipped = S.mul(min(m.mul(0.58), float(0.085)).div(m));
            S.assign(mix(S, clipped, calm));

            // ── Bloom and the sun's shafts ──
            const glare = vec3(0.0).toVar();
            if (this.bloomNode) {
                const bt = this.bloomNode.getTextureNode();
                const B = thinGlow(vec3(bt.sample(st).rgb), this.uThin).toVar();
                glare.assign(B.mul(float(1.0).add(this.uBloomBoost.mul(0.5))));
                if (rayTaps > 0) {
                    // The bloom dragged out of the sun: where a cloud stands in its way there is
                    // a shadow down the canyon, and light between.
                    const rays = vec3(0.0).toVar();
                    let total = 0;
                    for (let i = 0; i < rayTaps; i++) {
                        const w = 1 - (i / rayTaps) * 0.75;
                        total += w;
                        const f = jitter.add(i).div(rayTaps).mul(0.72);
                        rays.addAssign(bt.sample(st.add(toHeart.mul(f))).rgb.mul(w));
                    }
                    const reach = float(1.0).sub(smoothstep(0.0, 1.25, dist));
                    glare.addAssign(rays.mul(1 / total).mul(this.uRays).mul(reach).mul(1.6));
                }
                glare.mulAssign(float(1.0).sub(calm.mul(0.96)));
            }
            if (look.glint) {
                // ── The sun through the lens: four thin spikes and an anamorphic streak ──
                // As bright as the sun's heart is in the frame: read where it stands, so a cloud
                // in front of it puts them out, and they are gone when it leaves the frame.
                const heart = this.uHeart;
                const inFrame = step(0.0, heart.x).mul(step(heart.x, 1.0)).mul(step(0.0, heart.y)).mul(step(heart.y, 1.0));
                const core = svMax3(vec3(sceneColor.sample(heart).level(0).rgb));
                const shown = smoothstep(1.5, 40.0, core).mul(inFrame).mul(this.uGlint).toVar();
                If(shown.greaterThan(0.002), () => {
                    // Screen heights from the sun's heart.
                    const d = st.sub(heart).mul(aspect).toVar();
                    const spikes = float(0.0).toVar();
                    for (let k = 0; k < 2; k++) {
                        // Two crossed bars make four spikes, tilted off the frame's axes.
                        const a = 0.42 + k * (Math.PI / 2);
                        const along = abs(d.x.mul(Math.cos(a)).add(d.y.mul(Math.sin(a))));
                        const across = abs(d.y.mul(Math.cos(a)).sub(d.x.mul(Math.sin(a))));
                        const width = along.mul(0.006).add(0.0011);
                        spikes.addAssign(exp(across.div(width).negate()).mul(exp(along.mul(-9.0))).div(along.mul(60.0).add(1.0)));
                    }
                    const ax = abs(d.x);
                    const streak = exp(abs(d.y).mul(-620.0)).mul(exp(ax.mul(-2.6))).div(ax.mul(5.5).add(1.0));
                    // A broad, faint second streak: the lens's anamorphic bloom.
                    const veilStreak = exp(abs(d.y).mul(-81.0)).mul(exp(ax.mul(-3.2))).mul(0.135);
                    const glints = exp(abs(d.y).mul(-230.0)).mul(
                        exp(sq(ax.sub(0.27).mul(12.0)).negate()).mul(0.22)
                            .add(exp(sq(ax.sub(0.46).mul(24.0)).negate()).mul(0.08)),
                    );
                    const r = length(d).toVar();
                    const near = vec3(0.0).toVar();
                    // Read only within reach of the sun: past it the burst and the ring are gone.
                    If(r.lessThan(STARBURST_REACH), () => {
                        // The starburst: a crown of fine rays of every length round the heart,
                        // turning slowly (the lens's iris, not the star).
                        const turn = atan(d.y, d.x).div(Math.PI * 2).add(0.5).add(this.uTime.mul(0.004));
                        const bin = turn.mul(STARBURST_RAYS);
                        const i0 = floor(bin);
                        const fr = bin.sub(i0);
                        const h0 = svHash21(vec2(i0.mod(STARBURST_RAYS), 3.7));
                        const h1 = svHash21(vec2(i0.add(1.0).mod(STARBURST_RAYS), 3.7));
                        const rayLen = mix(h0, h1, smoothstep(0.0, 1.0, fr));
                        const sharp = float(1.0).sub(fr.sub(0.5).abs().mul(2.0)).mul(0.6).add(0.4);
                        const burst = rayLen.mul(rayLen).mul(rayLen).mul(rayLen).mul(sharp)
                            .mul(exp(r.div(rayLen.mul(0.075).add(0.008)).negate()))
                            .mul(0.3);
                        // A narrow refracted edge with a diffuse skirt. It expands
                        // under thrust, brightens in arcs and falls inside a narrow frame.
                        const radius = min(this.uAspect.mul(0.23), float(HALO_R))
                            .mul(this.uRush.mul(0.22).add(1.0).add(sin(this.uTime.mul(0.26)).mul(0.05)));
                        const offset = r.sub(radius);
                        const arc = sin(turn.mul(4 * Math.PI).add(this.uTime.mul(0.16))).mul(0.39).add(0.61);
                        const ring = vec3(
                            exp(sq(offset.sub(0.0038).mul(185)).negate()),
                            exp(sq(offset.mul(295)).negate()),
                            exp(sq(offset.add(0.0026).mul(240)).negate()),
                        ).mul(0.087);
                        const skirt = exp(abs(offset).mul(-83.0)).mul(0.082);
                        const line = exp(abs(offset.add(0.009)).mul(-890.0)).mul(0.054);
                        near.assign(this.uGlintTint.mul(burst.mul(1.4)).add(ring
                            .add(this.uGlintTint.mul(skirt.add(line))).mul(arc)));
                    });
                    const glint = vec3(spikes.mul(2.6))
                        .add(this.uGlintTint.mul(streak.mul(1.9).add(veilStreak).add(glints)))
                        .add(near);
                    // Ghosts of the aperture down the line from the sun through the middle of the
                    // frame: a few soft discs and rings in the lens's coatings' colours.
                    const ghosts = vec3(0.0).toVar();
                    const axis = heart.sub(0.5);
                    for (let k = 0; k < GHOSTS.length; k++) {
                        const [f, radius, cr, cg, cb, ringy] = GHOSTS[k];
                        const at = vec2(0.5, 0.5).add(axis.mul(f));
                        const gd = length(st.sub(at).mul(aspect));
                        const disc = float(1.0).sub(smoothstep(radius * 0.72, radius, gd));
                        const edge = exp(sq(gd.sub(radius * 0.94).div(radius * 0.1)).negate());
                        ghosts.addAssign(vec3(cr, cg, cb).mul(disc.mul(1 - ringy).add(edge.mul(ringy * 1.6))));
                    }
                    // The ghosts are as bright as the sun in the frame, and fade as it nears the
                    // middle (they fold into it).
                    const spread = smoothstep(0.04, 0.22, length(axis.mul(aspect)));
                    glare.addAssign(glint.mul(shown).add(ghosts.mul(shown.mul(spread).mul(0.008)))
                        .mul(float(1.0).sub(calm.mul(0.98))));
                });
            }
            // The lean tiers keep the optical signature without the multi-tap lens.
            if (!look.glint) {
                const d = toHeart.mul(aspect);
                const radius = min(this.uAspect.mul(0.23), float(HALO_R));
                const ring = exp(abs(dist.sub(radius)).mul(-170.0)).mul(0.11);
                const streak = exp(abs(d.y).mul(-440.0)).mul(exp(abs(d.x).mul(-6.0)));
                glare.addAssign(this.uGlintTint.mul(streak.add(ring)).mul(this.uGlint).mul(float(1.0).sub(calm)));
            }
            const H = S.add(glare);

            // ── Tone map + grade ──
            const lift = this.uFlashTint.mul(this.uFlash.mul(0.16)).mul(float(1.0).sub(calm.mul(0.7)));
            // A flash brightens what is there and lays a little of its colour on the edges, where
            // a hoop has just gone past. (A larger lift added in linear light is a grey veil.)
            const edge = smoothstep(0.15, 0.75, length(fromCentre.mul(aspect).mul(vec2(0.62, 1.0))));
            const X = H.mul(this.uExposure).mul(float(1.0).add(this.uFlash.mul(0.65)))
                .add(lift.mul(edge.mul(0.5).add(0.02)));
            const T = keepColour(
                starlightFilmic(X),
                X,
                float(KEEP.amount),
                float(KEEP.deepen),
                float(KEEP.pure),
                float(KEEP.body),
            ).toVar();
            const L = svLuma(T);
            // Cool shadows; the lights keep their hues. Scaled, never lifted: a linear lift of a
            // few thousandths is a veil over every black once encoded.
            const lo = float(1.0).sub(smoothstep(0.0, 0.24, L));
            T.assign(mix(T, T.mul(vec3(0.94, 0.97, 1.1)), lo.mul(0.5)));
            T.assign(mix(vec3(svLuma(T)), T, 1.18));
            // Vignette, measured from the frame, a touch heavier in the corners.
            const cv = fromCentre.mul(vec2(this.uAspect.div(1.778), 1.0));
            const vig = smoothstep(0.45, 1.08, length(cv.mul(1.5)));
            T.mulAssign(float(1.0).sub(vig.mul(0.36)));

            // ── Encode, then finish in display space ──
            const D = vec3(renderOutput(vec4(clamp(T, 0.0, 1.0), 1.0), THREE.NoToneMapping).rgb).toVar();
            const pxi = floor(screenCoordinate);
            const frame = floor(this.uTime.mul(24.0));
            const grain = svHash21(pxi.add(vec2(frame.mul(1.7), frame.mul(-2.3)))).sub(0.5);
            D.addAssign(grain.mul(0.014).mul(float(1.0).sub(calm.mul(0.7))));
            const dth = svHash21(pxi).add(svHash21(pxi.add(vec2(17.17, 17.17)))).sub(1.0);
            D.addAssign(dth.div(255.0));

            let out = vec4(clamp(D, 0.0, 1.0), 1.0);
            if (falseColor) {
                const mx = svMax3(H);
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
        heart, flash, flashTint, kick, bloomBoost, thin, exposure, rays, blur, time, glint, glintTint,
    } = {}) {
        if (glint !== undefined) this.uGlint.value = glint;
        if (glintTint) this.uGlintTint.value.set(glintTint[0], glintTint[1], glintTint[2]);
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
