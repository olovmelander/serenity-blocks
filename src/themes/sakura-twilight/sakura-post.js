/**
 * Sakura Twilight — the lens.
 *
 * Medium tiers and above grade the garden through a RenderPipeline: moonbeams raymarched
 * through the garden's real shadow map (three's GodraysNode), a hue-preserving bloom for
 * the lanterns, the moon and lit blossom, a filmic curve that keeps the shadows violet,
 * and smooth petal and branch edges: 4× MSAA in the scene pass from High up (`samples`,
 * shared/scene-antialias.js; the lake's mirror matches it), FXAA on a single-sampled pass. Low
 * and Minimal draw the same scene directly with ACES (the canvas's MSAA).
 *
 * As play heats (`level`, `fever`) the iris closes a little and the colour deepens, so the
 * garden's added light — the lanterns, the lit blossom, the foxfire — reads as richer colour
 * rather than a pale veil; the moonbeams thicken through a fever and bloom at a perfect clear's
 * crown. Every momentary lift (exposure, bloom, the moon's beams) is held back under Reduce
 * flashing (flashScale(), ADR-0021).
 */
import * as THREE from 'three/webgpu';
import {
    Fn, acesFilmicToneMapping, clamp, dot, float, length, max, mix, pass, pow, renderOutput, saturate, screenUV,
    smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { flashScale } from '../../utils/photosensitivity.js';
import { disposeBloomNodeDeep } from '../shared/bloom-dispose.js';
import { sakuraTier } from './sakura-quality.js';

const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** What the bloom picks out at rest (hot play raises it: update()). */
const SAKURA_BLOOM_THRESHOLD = 0.9;

export class SakuraPost {
    constructor({
        renderer, scene, camera, quality = 'High', light = null, samples = 0, antialias = true, prime = null,
    }) {
        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.quality = quality;
        this.tier = sakuraTier(quality);
        this.light = light;
        this.disabled = !this.tier.post;
        this.samples = this.disabled ? 0 : samples;
        this.useMRT = false;
        this.disposed = false;
        this.uAspect = uniform(16 / 9);
        this.uExposure = uniform(1.0);
        this.uBeams = uniform(1);
        this.uSpirit = uniform(0);
        this.uMoonScreen = uniform(new THREE.Vector2(0.8, 0.2));
        this.moonPoint = new THREE.Vector3();
        if (this.disabled) return;
        this.pipeline = new THREE.RenderPipeline(renderer);
        this.scenePass = pass(scene, camera, { samples: this.samples });
        const sceneColor = this.scenePass.getTextureNode('output');
        const sceneDepth = this.scenePass.getTextureNode('depth');
        let lit = sceneColor.rgb;
        if (light && this.tier.godrays > 0) {
            // GodraysNode reads the moon's shadow map while its graph is built, so the
            // shadow rig must exist first: one direct render builds it. `prime` lets the
            // owner do that with a single object instead of compiling the whole garden a
            // second time for the canvas.
            if (!light.moon.shadow.map) {
                if (prime) prime();
                else renderer.render(scene, camera);
            }
            this.godraysNode = godrays(sceneDepth, camera, light.moon);
            this.godraysNode.raymarchSteps.value = this.tier.godrays;
            this.godraysNode.density.value = 0.7;
            this.godraysNode.maxDensity.value = 0.7;
            this.godraysNode.distanceAttenuation.value = 0;
            this.godraysNode.resolutionScale = this.tier.godraysScale;
            // The blur ping-pongs its input texture, so hand it the pass texture itself.
            this.beamsBlur = bilateralBlur(this.godraysNode.getTextureNode(), null, 3, 0.12);
            const centred = screenUV.sub(this.uMoonScreen).mul(vec2(this.uAspect, 1));
            const toward = float(1).sub(saturate(length(centred).mul(0.7)));
            const beamColour = mix(vec3(0.008, 0.01, 0.024), vec3(0.11, 0.15, 0.26), pow(toward, 1.6));
            lit = lit.add(beamColour.mul(this.beamsBlur.r).mul(this.uBeams));
        }
        this.bloomNode = bloom(sceneColor, 0.3, 0.7, SAKURA_BLOOM_THRESHOLD);
        // Soft knee on the brightest channel, so a lantern keeps its amber in the bloom.
        this.bloomNode.highPassFn = Fn(({ input, threshold, smoothWidth }) => {
            const texel = max(input.rgb, vec3(0));
            const peak = max(max(texel.r, texel.g), texel.b);
            const knee = smoothstep(threshold, threshold.add(smoothWidth).add(0.6), peak);
            const limit = float(6).div(max(peak, 6));
            return vec4(texel.mul(knee).mul(limit), 1);
        });
        this.bloomNode.setResolutionScale(this.tier.bloomScale);
        this.pipeline.outputColorTransform = false;
        const graded = Fn(() => {
            const toned = acesFilmicToneMapping(lit.add(this.bloomNode.rgb).max(0), this.uExposure).toVar();
            const luma = dot(toned, LUMA);
            // Night is violet, not grey: lift the deep shadows toward indigo and let the
            // lit pinks and ambers keep their saturation.
            const shade = float(1).sub(smoothstep(0.0, 0.32, luma));
            toned.addAssign(vec3(0.005, 0.005, 0.018).mul(shade));
            toned.mulAssign(mix(vec3(1), vec3(0.84, 0.96, 1.16), shade.mul(0.5)));
            toned.assign(mix(vec3(dot(toned, LUMA)), toned, this.uSpirit.mul(0.12).add(1.15)));
            const radius = length(screenUV.sub(0.5).mul(vec2(this.uAspect.div(1.778), 1)).mul(2));
            toned.mulAssign(float(1).sub(smoothstep(0.75, 1.75, radius).mul(0.36)));
            // Leave the moon and the water bright outside the glass of a measured board.
            if (light?.uBoard) {
                const card = light.uBoard;
                const margin = max(card.x.sub(screenUV.x), screenUV.x.sub(card.y));
                const shadeWell = smoothstep(-0.018, 0.047, margin).oneMinus().mul(card.z);
                const shadePanel = smoothstep(-0.012, 0.04, light.hudDistance(screenUV.x, screenUV.y)).oneMinus();
                toned.mulAssign(max(shadeWell.mul(0.52), shadePanel.mul(0.43)).oneMinus());
            }
            return renderOutput(vec4(clamp(toned, 0, 1), 1), THREE.NoToneMapping);
        })();
        // A multisampled pass is already smooth; FXAA over it would only soften the edges.
        // FXAA where the scene pass is single-sampled (Medium), and none with the game's Anti-aliasing off.
        this.pipeline.outputNode = this.samples > 0 || !antialias ? graded : fxaa(graded);
    }

    update(frame = {}) {
        const clamp01 = (value) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0);
        const flash = flashScale();
        const glow = clamp01(frame.glow) * flash;
        const level = clamp01(frame.level);
        const fever = clamp01(frame.fever);
        const crown = clamp01(frame.crown) * flash;
        // The iris closes as play heats, so the garden's added light stays colour; the hour of the
        // night (sakura-hours.js) sets where it rests.
        const hour = Number.isFinite(this.light?.hourExposure) ? this.light.hourExposure : 1;
        // (When the game ends the garden dims with its lanterns: a slow fall, not a flash.)
        this.uExposure.value = (1.0 + glow * 0.06 * (1 - 0.4 * level) - 0.09 * Math.max(0, level - 0.15)
            - 0.03 * fever) * hour * (1 - 0.14 * clamp01(frame.hush));
        // The beams are a veil over the whole garden, the dark grass and water included: each
        // event's flare is held lower as play heats (the fever brightens the moon's own halo in
        // the sky instead of pinning the whole frame pale), and the perfect clear's crown opens them.
        // At rest their density is the hour's and the air's (the moonlit night and a mist stand
        // full of shafts; the lantern night has few).
        const shafts = Number.isFinite(this.light?.shafts) ? this.light.shafts : 1;
        this.uBeams.value = shafts + clamp01(frame.moon) * 1.5 * flash * (1 - 0.5 * level) + 0.5 * crown;
        this.uSpirit.value = Math.max(clamp01(frame.spirit), 0.5 * level + 0.5 * fever);
        if (this.bloomNode) {
            // Less haze as the air fills with lit petals: the bloom eases back as play heats and
            // only the brightest lights — the lanterns, the foxfire, the moon — still bloom (the
            // petals and the lit blossom keep their colour instead of veiling the garden pink).
            this.bloomNode.strength.value = (0.3 + glow * 0.16 * (1 - 0.45 * level)) * (1 - 0.15 * level)
                + 0.08 * crown;
            this.bloomNode.threshold.value = SAKURA_BLOOM_THRESHOLD + 0.5 * level + 0.15 * fever;
        }
        if (this.light && this.camera?.isCamera) {
            // Screen position of the moon (uv, y down) for the beam tint.
            const point = this.moonPoint.copy(this.camera.position)
                .addScaledVector(this.light.uMoonDir.value, 500).project(this.camera);
            if (Number.isFinite(point.x) && Number.isFinite(point.y) && point.z < 1) {
                this.uMoonScreen.value.set(point.x * 0.5 + 0.5, 0.5 - point.y * 0.5);
            }
        }
    }

    render() {
        if (this.disposed) return;
        if (this.pipeline) this.pipeline.render();
        else {
            const previousTone = this.renderer.toneMapping;
            const previousExposure = this.renderer.toneMappingExposure;
            try {
                this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
                this.renderer.toneMappingExposure = this.uExposure.value;
                this.renderer.render(this.scene, this.camera);
            } finally {
                this.renderer.toneMapping = previousTone;
                this.renderer.toneMappingExposure = previousExposure;
            }
        }
    }

    setSize(width, height) {
        if (!Number.isFinite(width) || !Number.isFinite(height) || !(width > 0 && height > 0)) return;
        this.uAspect.value = width / height;
        this.scenePass?.setSize(width, height);
    }

    getDiagnostics() {
        return {
            quality: this.quality, disabled: this.disabled, useMRT: false, godrays: Boolean(this.godraysNode),
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.scenePass?.dispose();
        this.godraysNode?.dispose();
        this.beamsBlur?.dispose?.();
        disposeBloomNodeDeep(this.bloomNode);
        this.pipeline?.dispose();
        this.scenePass = null;
        this.godraysNode = null;
        this.beamsBlur = null;
        this.bloomNode = null;
        this.pipeline = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.light = null;
    }
}
