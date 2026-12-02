/**
 * Abyme post: bloom on the seams' glow and the keystone's light, a filmic shoulder that keeps
 * the stone black, the calm boxes round the boards, and the event light (a landing's thud,
 * a clear's white heat, the dive's rush toward the keystone).
 *
 * The trace is linear HDR. Tone mapping happens once, here: renderer.toneMapping is
 * NoToneMapping and outputColorTransform is off, so the output node encodes sRGB itself.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, clamp, dot, exp, float, floor, fract, length, max, min, mix, pass, renderOutput, screenCoordinate,
    screenUV, sin, smoothstep, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { disposeBloomNodeDeep } from '../shared/bloom-dispose.js';
import { flashScale } from '../../utils/photosensitivity.js';

/** Boxes the post calms (the boards and the HUD): screen fractions, y down. */
export const CALM_SLOTS = 5;

const BLOOM_THRESHOLD = 0.85;
/** Linear value the tone curve maps to white. */
const WHITE = 5;
const BLOOM_RADIUS = 0.55;
/** Bloom input ceiling on the brightest channel: a white-hot seam never floods the frame. */
const BLOOM_PEAK = 8;

const bounded = (value, high = 1) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, high) : 0);

export class AbymePost {
    /**
     * @param {object} options
     * @param {object} options.preset the tier: { post, bloom, bloomScale, bloomStrength }
     */
    constructor({
        renderer, scene, camera, preset,
    }) {
        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.preset = preset;
        this.disabled = preset.post !== true;
        this.disposed = false;
        this.pipeline = null;
        this.scenePass = null;
        this.bloomNode = null;
        this.uExposure = uniform(1);
        this.uAspect = uniform(16 / 9);
        this.uFlash = uniform(0);
        this.uFlashColor = uniform(new THREE.Color(1, 0.8, 0.6));
        /** The dive's rush toward the keystone: strength and where the keystone is on screen. */
        this.uRush = uniform(0);
        this.uRushAt = uniform(new THREE.Vector2(0.3, 0.6));
        this.uCalmStrength = uniform(0);
        this.uViewH = uniform(1080);
        this.calmData = Array.from({ length: CALM_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0));
        this.uCalm = uniformArray(this.calmData, 'vec4');
        this.uGrainFrame = uniform(0);
        /** A meditation tap's ring: centre (uv, y down), radius (screen heights), strength. */
        this.uPulse = uniform(new THREE.Vector4(0.5, 0.5, 0, 0));
        /** The heat of play (0..1) and a perfect clear's glory (0..1): both widen the bloom. */
        this.uHeat = uniform(0);
        this.baseBloom = preset.bloomStrength ?? 0.5;

        if (this.disabled) return;

        this.pipeline = new THREE.RenderPipeline(renderer);
        this.scenePass = pass(scene, camera, { samples: 0 });
        const sceneColor = this.scenePass.getTextureNode('output');
        if (preset.bloom) {
            this.bloomNode = bloom(sceneColor, preset.bloomStrength ?? 0.5, BLOOM_RADIUS, BLOOM_THRESHOLD);
            // Hue-preserving soft knee on the brightest channel: a violet seam blooms violet.
            this.bloomNode.highPassFn = Fn(({ input, threshold, smoothWidth }) => {
                const texel = max(input.rgb, vec3(0));
                const peak = max(max(texel.r, texel.g), texel.b);
                const knee = smoothstep(threshold, threshold.add(smoothWidth).add(0.8), peak);
                const limit = float(BLOOM_PEAK).div(max(peak, BLOOM_PEAK));
                return vec4(texel.mul(knee).mul(limit), 1);
            });
            this.bloomNode.setResolutionScale(preset.bloomScale ?? 0.4);
        }

        this.pipeline.outputColorTransform = false;
        this.pipeline.outputNode = Fn(() => {
            // The rush: the picture streams toward the keystone while the camera falls in.
            const toward = screenUV.sub(this.uRushAt).toVar();
            const picture = sceneColor.sample(screenUV).rgb.toVar();
            if (preset.rush) {
                // Taps spread toward the keystone, each pixel's set offset by its own fraction
                // of a tap, so the streaks are smooth rather than stepped copies.
                const taps = preset.rushTaps ?? 16;
                const jitter = fract(sin(dot(floor(screenCoordinate.xy), vec2(12.9898, 78.233))).mul(43758.5453));
                // The stream is a prism: its near taps weigh on the blue, its far ones on the red,
                // so every light drawn into the keystone trails its own spectrum (the weights sum
                // to one a channel: a grey stays grey).
                const sum = vec3(0).toVar();
                for (let k = 0; k < taps; k += 1) {
                    const reach = this.uRush.mul(jitter.mul(0.5).add(k).mul(0.24 / taps));
                    const along = (k + 0.5) / taps;
                    const weight = vec3(along * 2, 1, (1 - along) * 2);
                    sum.addAssign(sceneColor.sample(screenUV.sub(toward.mul(reach))).rgb.mul(weight));
                }
                picture.assign(mix(picture, sum.div(taps), clamp(this.uRush, 0, 1).mul(0.8)));
            }
            const glow = this.bloomNode ? this.bloomNode.rgb : vec3(0);
            // The tap's ring: a soft band of the light's colour spreading over the wells.
            const fromTap = length(screenUV.sub(this.uPulse.xy).mul(vec2(this.uAspect, 1)));
            const band = fromTap.sub(this.uPulse.z).div(this.uPulse.z.mul(0.035).add(0.004));
            const ring = exp(band.mul(band).negate()).mul(this.uPulse.w);
            // It rides on the stone it crosses: brightest where the picture already has light.
            const lit = clamp(max(max(picture.r, picture.g), picture.b).mul(6), 0.25, 1);
            picture.addAssign(this.uFlashColor.mul(ring.mul(lit).mul(0.6)));
            // An event's flash lifts the exposure: it multiplies, so the blacks stay black (an
            // added flash is a veil over the whole frame).
            const lift = float(1).add(this.uFlash.mul(0.16));
            const hdr = picture.add(glow).mul(this.uExposure).mul(lift).max(0)
                .toVar();

            // Calm: soft-dim and soft-clip what shows through the boards and the HUD.
            const pixel = screenUV.mul(vec2(this.uAspect, 1));
            const calm = float(0).toVar();
            for (let slot = 0; slot < CALM_SLOTS; slot += 1) {
                const box = this.uCalm.element(slot);
                const centre = box.xy.add(box.zw).mul(0.5).mul(vec2(this.uAspect, 1));
                const half = box.zw.sub(box.xy).mul(0.5).mul(vec2(this.uAspect, 1));
                const radius = float(16).div(this.uViewH);
                const q = pixel.sub(centre).abs().sub(half).add(radius);
                const sdf = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(radius).mul(this.uViewH);
                const inside = float(1).sub(smoothstep(-20, 6, sdf));
                calm.assign(max(calm, inside.mul(select01(half.x))));
            }
            const peak = max(max(hdr.r, hdr.g), max(hdr.b, 1e-4));
            const clipped = hdr.mul(min(peak, float(0.18).add(peak.mul(0.12))).div(peak));
            hdr.assign(mix(hdr, clipped, calm.mul(this.uCalmStrength).mul(0.9)));

            // An extended Reinhard on the brightest channel (hue kept): near identity in the
            // dark, where the stone lives, a long shoulder up to WHITE; whitening only the hottest.
            const top = max(max(hdr.r, hdr.g), max(hdr.b, 1e-5));
            const mapped = top.mul(top.div(WHITE * WHITE).add(1)).div(top.add(1));
            const toned = hdr.mul(mapped.div(top)).toVar();
            const white = smoothstep(2.2, 9, top).mul(0.7);
            const luma = dot(toned, vec3(0.2126, 0.7152, 0.0722)).toVar();
            toned.assign(mix(toned, vec3(luma).mul(1.05), white.mul(0.35)));
            // The grade: a little more colour in the lights (more as play heats up), and a toe
            // that lets the stone fall to true black.
            toned.assign(mix(vec3(luma), toned, this.uHeat.mul(0.12).add(1.1)).max(0));
            toned.mulAssign(smoothstep(0, 0.045, luma).mul(0.22).add(0.78));
            // Vignette: the frame's corners fall into the dark of the wells.
            const radial = length(screenUV.sub(0.5).mul(vec2(this.uAspect.div(1.778), 1)).mul(2));
            toned.mulAssign(float(1).sub(smoothstep(0.65, 1.7, radial).mul(0.42)));

            const display = renderOutput(vec4(clamp(toned, 0, 1), 1), THREE.NoToneMapping).rgb.toVar();
            const at = floor(screenCoordinate.xy);
            const grain = fract(sin(dot(at.add(this.uGrainFrame.mul(17.13)), vec2(12.9898, 78.233))).mul(43758.5453));
            display.addAssign(grain.sub(0.5).mul(float(0.012).mul(float(1).sub(calm.mul(0.6)))));
            const dither = fract(sin(dot(at, vec2(41.31, 289.17))).mul(17891.7));
            display.addAssign(dither.sub(0.5).div(255));
            return vec4(clamp(display, 0, 1), 1);
        })();
    }

    /** @param {{ exposure?: number, flash?: number, flashColor?: number[], rush?: number, rushAt?: number[], time?: number }} frame */
    update(frame = {}) {
        if (this.disposed) return;
        if (Number.isFinite(frame.exposure)) this.uExposure.value = frame.exposure;
        // The player's photosensitivity setting scales every flash.
        if (Number.isFinite(frame.flash)) this.uFlash.value = bounded(frame.flash, 2) * flashScale();
        if (Array.isArray(frame.flashColor)) this.uFlashColor.value.setRGB(...frame.flashColor);
        if (Number.isFinite(frame.rush)) this.uRush.value = bounded(frame.rush, 1.5);
        if (Array.isArray(frame.rushAt)) this.uRushAt.value.set(frame.rushAt[0], frame.rushAt[1]);
        if (Number.isFinite(frame.time)) this.uGrainFrame.value = Math.floor(frame.time * 24) % 4096;
        if (Number.isFinite(frame.heat)) this.uHeat.value = bounded(frame.heat);
        if (this.bloomNode) {
            // A perfect clear's glory and the heat of play widen the bloom (scaled like a flash:
            // the glory is one).
            const lift = bounded(frame.heat) * 0.08 + bounded(frame.glory) * 0.3 * flashScale();
            this.bloomNode.strength.value = (Number.isFinite(frame.bloom) ? frame.bloom : this.baseBloom) + lift;
        }
        if (Array.isArray(frame.pulse)) this.uPulse.value.set(frame.pulse[0], frame.pulse[1], frame.pulse[2], frame.pulse[3]);
    }

    /** @param {Array<{x0:number,y0:number,x1:number,y1:number}>|null} rects @param {number} strength */
    setCalmRects(rects, strength) {
        for (let slot = 0; slot < CALM_SLOTS; slot += 1) {
            const rect = rects?.[slot];
            if (rect) this.calmData[slot].set(rect.x0, rect.y0, rect.x1, rect.y1);
            else this.calmData[slot].set(0, 0, 0, 0);
        }
        this.uCalmStrength.value = bounded(strength);
    }

    render() {
        if (this.disposed) return;
        if (this.pipeline) {
            this.pipeline.render();
            return;
        }
        const { renderer } = this;
        const previous = renderer.toneMapping;
        const previousExposure = renderer.toneMappingExposure;
        try {
            renderer.toneMapping = THREE.AgXToneMapping;
            renderer.toneMappingExposure = this.uExposure.value * 1.1;
            renderer.render(this.scene, this.camera);
        } finally {
            renderer.toneMapping = previous;
            renderer.toneMappingExposure = previousExposure;
        }
    }

    setSize(width, height) {
        if (this.disposed || !(width > 0) || !(height > 0)) return;
        this.uAspect.value = width / height;
        this.uViewH.value = height;
        this.scenePass?.setSize(width, height);
    }

    getDiagnostics() {
        return {
            disabled: this.disabled,
            bloom: Boolean(this.bloomNode),
            bloomStrength: this.bloomNode?.strength.value ?? 0,
            exposure: this.uExposure.value,
            calm: this.uCalmStrength.value,
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.scenePass?.dispose();
        disposeBloomNodeDeep(this.bloomNode);
        this.pipeline?.dispose();
        this.scenePass = null;
        this.bloomNode = null;
        this.pipeline = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
    }
}

/** 1 for a calm box that exists (a positive half width), else 0. */
function select01(halfWidth) {
    return smoothstep(0, 0.0005, halfWidth);
}
