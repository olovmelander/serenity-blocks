/* eslint-disable import/no-unresolved */
/**
 * Murmuration — Post Pipeline
 *
 * Modern TSL-based post stack. Uses the three.js WebGPU RenderPipeline class
 * (the r183+ name for the former PostProcessing).
 *
 * Stack (in order):
 *   1. Bloom — selective from the emissive target on WebGPU (only the swarm glows); on
 *      WebGL2, from the whole frame with the threshold lifted clear of the sky
 *   2. Chromatic aberration (radial, strength scales with distance from center)
 *   3. The board's halo (a rounded-rect glow in screen space)
 *   4. Vignette (smooth dark falloff at edges)
 *   5. Filmic tonemap on the brightest channel, so a bright hue keeps its hue
 *   6. Saturation + contrast grade
 *   7. Film grain + dither (anti-banding)
 *
 * The motes' streaks and focus blur are drawn per mote by the swarm renderer, not here.
 *
 * With a held sky (`params.sky`, rendering/nebula-volume.js) the scene pass holds the swarm alone
 * and step 2 adds the sky's texture to it, read through the same three offsets.
 *
 * Quality knobs are profile-driven; runtime updates flow through updateDynamic().
 */
import * as WEBGPU from 'three/webgpu';
import {
    abs,
    clamp,
    dot,
    emissive,
    float,
    fract,
    length,
    max,
    mix,
    mrt,
    output,
    pass,
    sin,
    smoothstep,
    texture,
    uniform,
    vec2,
    vec3,
    vec4,
    viewportUV,
} from 'three/tsl';
import * as THREE from 'three';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { disposeBloomNodeDeep } from '../../shared/bloom-dispose.js';
import { keepColour, thinGlow } from '../../shared/keep-colour.js';
import { withEmissiveMaterialBlending } from '../../shared/mrt-blend.js';

/** Bloom threshold floor when the bloom has to read the whole frame (no MRT). */
const NON_SELECTIVE_BLOOM_THRESHOLD = 0.55;

/** How much of the flock's own hue survives where its motes stack up (shared/keep-colour.js). */
const KEEP = Object.freeze({
    amount: 0.95, deepen: 1.6, pure: 0.12, body: 0.5,
});

export const SWARM_POST_PROFILES = Object.freeze({
    Minimal: Object.freeze({
        enabled: false,
        bloomStrength: 0,
        bloomRadius: 0.5,
        bloomThreshold: 0.25,
        exposure: 1.0,
        contrast: 1.02,
        saturation: 1.0,
        vignetteDarkness: 0.2,
        chromaticStrength: 0,
        grainStrength: 0,
        ditherStrength: 0.001,
    }),
    Low: Object.freeze({
        enabled: true,
        bloomStrength: 0.22,
        bloomRadius: 0.4,
        bloomThreshold: 0.20,
        exposure: 0.96,
        contrast: 1.12,
        saturation: 1.12,
        vignetteDarkness: 0.32,
        chromaticStrength: 0.0006,
        grainStrength: 0.0014,
        ditherStrength: 0.0014,
    }),
    Medium: Object.freeze({
        enabled: true,
        bloomStrength: 0.28,
        bloomRadius: 0.42,
        bloomThreshold: 0.18,
        exposure: 0.94,
        contrast: 1.17,
        saturation: 1.16,
        vignetteDarkness: 0.46,
        chromaticStrength: 0.0009,
        grainStrength: 0.0022,
        ditherStrength: 0.0017,
    }),
    High: Object.freeze({
        enabled: true,
        bloomStrength: 0.34,
        bloomRadius: 0.45,
        bloomThreshold: 0.16,
        exposure: 0.93,
        contrast: 1.19,
        saturation: 1.18,
        vignetteDarkness: 0.56,
        chromaticStrength: 0.0012,
        grainStrength: 0.0028,
        ditherStrength: 0.0019,
    }),
    Ultra: Object.freeze({
        enabled: true,
        bloomStrength: 0.38,
        bloomRadius: 0.48,
        bloomThreshold: 0.14,
        exposure: 0.92,
        contrast: 1.21,
        saturation: 1.20,
        vignetteDarkness: 0.62,
        chromaticStrength: 0.0015,
        grainStrength: 0.0034,
        ditherStrength: 0.0021,
    }),
    Extreme: Object.freeze({
        enabled: true,
        bloomStrength: 0.42,
        bloomRadius: 0.5,
        bloomThreshold: 0.12,
        exposure: 0.92,
        contrast: 1.22,
        saturation: 1.22,
        vignetteDarkness: 0.7,
        chromaticStrength: 0.0019,
        grainStrength: 0.0038,
        ditherStrength: 0.0024,
    }),
});

export function getSwarmPostProfile(qualityName) {
    return { ...(SWARM_POST_PROFILES[qualityName] || SWARM_POST_PROFILES.High) };
}

export class SwarmPostPipeline {
    constructor(renderer, scene, camera, params = {}) {
        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.lastRenderCostMs = 0;
        this.mrtEnabled = params.useMRT !== false && renderer?.backend?.isWebGPUBackend === true;
        this.postProcessing = null;
        this.scenePass = null;
        this._lastFrameStart = 0;

        // Node post runs on both WebGPURenderer backends; selective MRT bloom
        // remains a native-WebGPU capability.
        if (renderer?.isWebGPURenderer !== true) {
            console.warn('[Murmuration] Post pipeline requires a node renderer; skipping');
            return;
        }
        this._setupWebGPU(params);
    }

    _setupWebGPU(params) {
        this.postProcessing = new WEBGPU.RenderPipeline(this.renderer);
        const scenePass = pass(this.scene, this.camera);
        this.scenePass = scenePass;

        // MRT: split scene rendering into color + emissive targets so bloom
        // operates ONLY on the emissive channel. Non-emissive surfaces don't bloom.
        // If the GPU rejects MRT (rare), fall back to single-target and bloom everything.
        let bloomSource;
        try {
            if (this.mrtEnabled) {
                scenePass.setMRT(withEmissiveMaterialBlending(mrt({ output, emissive })));
                bloomSource = scenePass.getTextureNode('emissive');
            } else {
                bloomSource = scenePass.getTextureNode('output');
            }
        } catch (err) {
            console.warn('[Murmuration] MRT init failed; falling back to non-selective bloom:', err.message);
            this.mrtEnabled = false;
            bloomSource = scenePass.getTextureNode('output');
        }
        const sceneColor = scenePass.getTextureNode('output');

        this.bloomNode = bloom(
            bloomSource,
            params.bloomStrength ?? 0.34,
            params.bloomRadius ?? 0.45,
            this._bloomThreshold(params.bloomThreshold ?? 0.16),
        );

        // Uniforms — runtime-mutable via updateDynamic().
        this.uExposure = uniform(params.exposure ?? 0.93);
        this.uContrast = uniform(params.contrast ?? 1.19);
        this.uSaturation = uniform(params.saturation ?? 1.18);
        this.uVignetteDarkness = uniform(params.vignetteDarkness ?? 0.5);
        this.uChromaticStrength = uniform(params.chromaticStrength ?? 0.003);
        this.uGrainStrength = uniform(params.grainStrength ?? 0.003);
        this.uDitherStrength = uniform(params.ditherStrength ?? 0.002);
        this.uTime = uniform(0);

        // ─── Board-halo overlay uniforms ───
        // Subtle screen-space rounded-rect glow around the game board area.
        // Lives in UV space (0..1). Strength 0 = disabled.
        // The halo is added BEFORE tonemap so ACES handles its highlights naturally.
        this.uBoardHaloCenter = uniform(new THREE.Vector2(0.5, 0.5)); // board rect center in UV
        this.uBoardHaloHalfSize = uniform(new THREE.Vector2(0.1, 0.32)); // board rect half-extents in UV
        this.uBoardHaloRadius = uniform(0.02); // corner radius in UV (rounded rect)
        this.uBoardHaloGlow = uniform(0.08); // glow falloff distance in UV
        this.uBoardHaloStrength = uniform(params.boardHaloStrength ?? 0);
        this.uBoardHaloColor = uniform(new THREE.Color(0xa86bff)); // soft purple/cyan accent
        this.uThin = uniform(0); // how much of the bloom's faint veil the heat clears (thinGlow)

        // Build the post graph from the scene + bloom outputs.
        const uvNode = viewportUV;
        const centered = uvNode.sub(vec2(0.5, 0.5));
        const dist = length(centered);

        // Chromatic aberration: stronger toward edges (where eye focus is loose).
        // A subpixel fringe leaves individual stars and fine strands intact at the rim.
        const edgeBoost = float(0.18).add(dist.mul(0.2));
        const chromaOffset = centered.mul(this.uChromaticStrength).mul(edgeBoost);
        // A held sky is not in the scene pass (the swarm is drawn additively over nothing there):
        // it is added here, read where the scene is read, so the sum is the scene with its sky.
        const sky = params.sky ? texture(params.sky) : null;
        const lit = (at) => (sky ? sceneColor.sample(at).add(vec4(sky.sample(at).rgb, 0.0)) : sceneColor.sample(at));
        const sampleR = lit(uvNode.add(chromaOffset));
        const sampleG = lit(uvNode);
        const sampleB = lit(uvNode.sub(chromaOffset));
        const chroma = vec4(sampleR.r, sampleG.g, sampleB.b, sampleG.a);

        const withBloom = vec4(chroma.rgb.add(thinGlow(vec3(this.bloomNode.rgb), this.uThin)), chroma.a);

        // ─── Board-halo: rounded-rect screen-space SDF + soft outer glow ───
        // SDF to a rounded rectangle in UV space:
        //   d = length(max(|uv-center| - halfSize + radius, 0)) - radius
        // d <= 0  → inside the rect
        // d > 0   → outside, value = distance to nearest rect edge
        // We want the halo to live ONLY outside the rect (so it doesn't paint
        // over the game board), with falloff over `uBoardHaloGlow` distance.
        const boardLocal = uvNode.sub(this.uBoardHaloCenter);
        const boardAbs = vec2(abs(boardLocal.x), abs(boardLocal.y));
        const rectInner = vec2(
            max(boardAbs.x.sub(this.uBoardHaloHalfSize.x).add(this.uBoardHaloRadius), float(0.0)),
            max(boardAbs.y.sub(this.uBoardHaloHalfSize.y).add(this.uBoardHaloRadius), float(0.0)),
        );
        const boardSDF = length(rectInner).sub(this.uBoardHaloRadius);
        // A halo at the edge, with a quiet centre. The board may be absent in Serenity.
        const haloT = max(boardSDF, float(0.0)).div(this.uBoardHaloGlow);
        const outside = smoothstep(-0.016, 0.008, boardSDF);
        const haloMask = float(1.0).sub(smoothstep(0.0, 1.0, haloT)).mul(outside);
        const well = float(1.0).sub(smoothstep(-0.01, 0.035, boardSDF))
            .mul(smoothstep(0.0, 0.05, this.uBoardHaloStrength));
        const halo = vec3(
            this.uBoardHaloColor.r,
            this.uBoardHaloColor.g,
            this.uBoardHaloColor.b,
        ).mul(haloMask).mul(this.uBoardHaloStrength);
        const withHalo = vec4(withBloom.rgb.mul(float(1.0).sub(well.mul(0.84))).add(halo), withBloom.a);

        // Vignette: smooth dark falloff (smoothstep from 0.4 to 0.9 of radial dist).
        const vignetteFactor = float(1.0).sub(smoothstep(0.3, 0.82, dist));
        const vignetted = mix(
            withHalo.rgb.mul(float(1.0).sub(this.uVignetteDarkness)),
            withHalo.rgb,
            vignetteFactor,
        );

        // Filmic tonemap (the ACES fit), applied to the BRIGHTEST channel and carried to the
        // other two by ratio. Run per channel, the curve bleaches any saturated light to
        // white long before it is bright: a dense swarm of violet motes came out as a white
        // blob. This way a hue keeps its hue up the whole shoulder, and only light several
        // stops over white is allowed to burn out.
        const exposed = vignetted.mul(this.uExposure);
        const peak = max(max(exposed.r, exposed.g), max(exposed.b, float(0.0001)));
        const mappedPeak = peak.mul(peak.mul(2.51).add(0.03))
            .div(peak.mul(peak.mul(2.43).add(0.59)).add(0.14));
        // (What burns white here is brought back to the flock's own hue: a figure in a long chain
        // is thousands of motes deep, and its colour is what the chain has earned.)
        const burn = smoothstep(1.5, 9.0, peak).mul(0.5);
        const toned = clamp(
            mix(exposed.mul(mappedPeak.div(peak)), vec3(mappedPeak), burn),
            0.0,
            1.0,
        );
        let graded = keepColour(
            toned,
            exposed,
            float(KEEP.amount),
            float(KEEP.deepen),
            float(KEEP.pure),
            float(KEEP.body),
        );

        // Scale the toe by peak. A midpoint contrast offset clipped the colour out
        // of the dust and left hard black borders round the faintest currents.
        const luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
        const chromaGain = mix(float(1.0), this.uSaturation, smoothstep(0.04, 0.6, mappedPeak).mul(0.62));
        const toe = max(this.uContrast.sub(1.0), float(0.0)).mul(0.44);
        const slope = mappedPeak.add(0.009).div(mappedPeak.add(toe).add(0.009));
        graded = mix(vec3(luma), graded, chromaGain).mul(slope)
            .mul(mix(vec3(0.65, 0.67, 1.03), vec3(1), smoothstep(0.025, 0.32, mappedPeak)));

        // Film grain (anim) + dither (static). Adds anti-banding + cinematic texture.
        const grainSeed = uvNode.mul(132.0).add(vec2(this.uTime.mul(0.73), this.uTime.mul(1.17)));
        const grain = fract(
            sin(dot(grainSeed, vec2(12.9898, 78.233))).mul(43758.5453),
        ).sub(0.5).mul(this.uGrainStrength);
        const ditherSeed = uvNode.mul(317.0).add(vec2(0.17, 0.31));
        const dither = fract(
            sin(dot(ditherSeed, vec2(127.1, 269.5))).mul(43758.5453),
        ).sub(0.5).mul(this.uDitherStrength);

        const textureWeight = smoothstep(0.0, 0.15, mappedPeak).mul(0.7).add(0.3);
        const finalColor = clamp(graded.add(vec3(grain.add(dither)).mul(textureWeight)), 0.0, 1.0);
        this.postProcessing.outputNode = vec4(finalColor, 1.0);
        this.postProcessing.needsUpdate = true;
    }

    isEnabled() {
        return this.postProcessing !== null;
    }

    /**
     * Selective bloom reads the emissive target, where only the swarm is. Without MRT
     * (WebGL2) the bloom reads the whole frame, so the threshold is lifted clear of the
     * sky: the nebula must not be blurred into a veil over everything.
     */
    _bloomThreshold(threshold) {
        return this.mrtEnabled ? threshold : Math.max(threshold, NON_SELECTIVE_BLOOM_THRESHOLD);
    }

    /**
     * Configure the board-halo overlay (screen-space).
     * Coords are UV: 0..1 across the framebuffer.
     *   center, halfSize: vec2
     *   strength: 0..2 (typical 0.18-0.45)
     *   radius:  corner rounding in UV (0.01-0.04 typical)
     *   glow:    falloff distance in UV (0.04-0.14 typical)
     *   color:   THREE.Color
     */
    setBoardHalo({
        center, halfSize, strength, radius, glow, color,
    } = {}) {
        if (!this.uBoardHaloCenter) return;
        if (center) this.uBoardHaloCenter.value.copy(center);
        if (halfSize) this.uBoardHaloHalfSize.value.copy(halfSize);
        if (Number.isFinite(strength)) this.uBoardHaloStrength.value = strength;
        if (Number.isFinite(radius)) this.uBoardHaloRadius.value = radius;
        if (Number.isFinite(glow)) this.uBoardHaloGlow.value = glow;
        if (color) this.uBoardHaloColor.value.copy(color);
    }

    /**
     * Update static profile params (called on quality change).
     */
    setProfile(profile) {
        if (!this.postProcessing) return;
        if (this.bloomNode?.strength) this.bloomNode.strength.value = profile.bloomStrength;
        if (this.bloomNode?.radius) this.bloomNode.radius.value = profile.bloomRadius;
        if (this.bloomNode?.threshold) this.bloomNode.threshold.value = this._bloomThreshold(profile.bloomThreshold);
        this.uExposure.value = profile.exposure;
        this.uContrast.value = profile.contrast;
        this.uSaturation.value = profile.saturation;
        this.uVignetteDarkness.value = profile.vignetteDarkness;
        this.uChromaticStrength.value = profile.chromaticStrength;
        this.uGrainStrength.value = profile.grainStrength;
        this.uDitherStrength.value = profile.ditherStrength;
    }

    /**
     * Update runtime params (called every frame).
     * Pass a CACHED object — do not allocate new objects per frame.
     */
    updateDynamic(params) {
        if (!this.postProcessing) return;
        if (params.time !== undefined) this.uTime.value = params.time;
        if (params.bloomBoost !== undefined && this.bloomNode?.strength) {
            this.bloomNode.strength.value = (params.baseBloom || 0.5) + params.bloomBoost;
        }
        if (params.chromaticBoost !== undefined) {
            this.uChromaticStrength.value = (params.baseChromatic || 0.003) + params.chromaticBoost;
        }
        if (params.vignetteBoost !== undefined) {
            this.uVignetteDarkness.value = (params.baseVignette || 0.5) + params.vignetteBoost;
        }
        if (params.exposureDip !== undefined) {
            this.uExposure.value = (params.baseExposure || 0.93) - params.exposureDip;
        }
        if (params.thin !== undefined) this.uThin.value = params.thin;
    }

    render() {
        const start = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        this.postProcessing.render();
        this.lastRenderCostMs = ((typeof performance !== 'undefined') ? performance.now() : Date.now()) - start;
    }

    dispose() {
        this.scenePass?.dispose();
        disposeBloomNodeDeep(this.bloomNode);
        this.postProcessing?.dispose();
        this.scenePass = null;
        this.postProcessing = null;
        this.bloomNode = null;
    }
}
