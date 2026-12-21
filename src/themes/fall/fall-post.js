/**
 * Fall — the lens.
 *
 * Medium tiers and above grade the grove through a RenderPipeline: volumetric sun shafts
 * raymarched through the grove's real shadow map (three's GodraysNode), a restrained
 * hue-preserving bloom, a filmic curve with cool shadows, and smooth leaf edges: 4× MSAA in
 * the scene pass from High up (`samples`, shared/scene-antialias.js), FXAA on a single-sampled
 * pass. Low and Minimal draw the same scene directly with ACES tone mapping (the canvas's MSAA).
 *
 * As play heats the shafts stand in the air between the trees (never over the sky, which keeps
 * its resting veil), each event's lift of the lens shrinks, and the iris closes a little so the
 * late gold stays saturated and the darks stay dark. A perfect clear's sunburst is the one
 * frame-wide brightening, so it goes through flashScale() (Reduce flashing, ADR-0021).
 *
 * Three of the game's events have their form here (FallReactions' `frame.fx`). Four lines are the
 * sunburst: a fan of beams opens from the sun through the trees. It stands in the volumetric
 * shafts (it is the light already in the air, gathered into rays), so the canopy cuts it as it
 * cuts them, it is dimmed behind the board card, and it too goes through flashScale(). From two
 * lines the gust front opens the canopy as it crosses: a gap of brighter shafts travels with it.
 * And when a run ends the light sinks for a breath (`hush`) and comes back.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, acesFilmicToneMapping, atan, clamp, dot, exp, float, length, max, min, mix, pass, perspectiveDepthToViewZ, pow,
    renderOutput, saturate, screenUV, smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { disposeBloomNodeDeep } from '../shared/bloom-dispose.js';
import { flashScale } from '../../utils/photosensitivity.js';
import { fallTier } from './fall-quality.js';

/** How far the iris closes at a full ripening of the light (exposure). */
const POST_IRIS = 0.075;
/** The share of the ripened light that stands in the shafts. */
const POST_SHAFT_FLOOR = 0.55;
/** A perfect clear's sunburst at its height: a lift of the exposure and of the shafts' gain. */
const POST_CROWN = Object.freeze({ exposure: 0.05, shafts: 0.7 });
/** The sunburst's fan at full strength: its gain over the shafts, and how much of it shows behind the card. */
const POST_FAN = Object.freeze({ gain: 2.3, card: 0.3 });
/** How much brighter the shafts stand where a gust front has opened the canopy. */
const POST_GAP = 1.1;
/** How far the light sinks when a run ends (exposure). */
const POST_HUSH = 0.32;

export class FallPost {
    constructor({
        renderer, scene, camera, quality = 'High', light = null, samples = 0, antialias = true,
    }) {
        this.renderer = renderer;
        this.scene = scene;
        this.camera = camera;
        this.quality = quality;
        this.tier = fallTier(quality);
        this.light = light;
        this.disabled = !this.tier.post;
        this.samples = this.disabled ? 0 : samples;
        this.useMRT = false;
        this.disposed = false;
        this.uAspect = uniform(16 / 9);
        this.uExposure = uniform(1.0);
        this.uShafts = uniform(1);
        this.uSunScreen = uniform(new THREE.Vector2(0.27, 0.45));
        this.uNear = uniform(camera?.near ?? 0.3);
        this.uFar = uniform(camera?.far ?? 600);
        // The show: the fan's strength and how far its beams have opened; the gap of shafts a gust
        // front carries (screen x, strength); the board card (x0, y0, x1, y1 in screen fractions).
        this.uFan = uniform(new THREE.Vector2(0, 0));
        this.uGap = uniform(new THREE.Vector2(0.5, 0));
        this.uCard = uniform(new THREE.Vector4(0.385, 0.09, 0.615, 0.93));
        this.hush = 0;
        this.sunPoint = new THREE.Vector3();
        if (this.disabled) return;
        this.pipeline = new THREE.RenderPipeline(renderer);
        this.scenePass = pass(scene, camera, { samples: this.samples });
        const sceneColor = this.scenePass.getTextureNode('output');
        const sceneDepth = this.scenePass.getTextureNode('depth');
        let lit = sceneColor.rgb;
        if (light && this.tier.godrays > 0) {
            if (!light.sun.shadow.map) this.buildShadowRig();
            this.godraysNode = godrays(sceneDepth, camera, light.sun);
            this.godraysNode.raymarchSteps.value = this.tier.godrays;
            this.godraysNode.density.value = 0.8;
            this.godraysNode.maxDensity.value = 0.8;
            this.godraysNode.distanceAttenuation.value = 0;
            this.godraysNode.resolutionScale = this.tier.godraysScale;
            // The blur ping-pongs its input texture, so hand it the pass texture itself.
            this.shaftsBlur = bilateralBlur(this.godraysNode.getTextureNode(), null, 3, 0.12);
            const centred = screenUV.sub(this.uSunScreen).mul(vec2(this.uAspect, 1));
            const toward = float(1).sub(saturate(length(centred).mul(0.62)));
            // The light sets the shafts' colour away from the sun and toward it (fall-moods.js).
            const shaftColour = mix(light.uShaftShade, light.uShaftSun, pow(toward, 1.4));
            // Toward the sky dome the march integrates hundreds of metres of lit air and veils the
            // whole sky a milky lavender. The dome already holds its own air, so beyond the last
            // ridge (about 250 m) the shafts keep only the glow round the sun.
            const distance = perspectiveDepthToViewZ(sceneDepth, this.uNear, this.uFar).negate();
            const skyward = smoothstep(280, 390, distance);
            const keep = mix(float(1), toward.pow2().pow2().mul(0.45).add(0.06), skyward);
            // The gain play adds stands in the air among the trees; the sky keeps its resting veil.
            const gain = mix(this.uShafts, float(1), skyward);
            // A gust front opens the canopy as it crosses: a gap of brighter shafts travels with it.
            const across = screenUV.x.sub(this.uGap.x).div(0.14);
            const gap = exp(min(across.mul(across), 30).negate()).mul(this.uGap.y).mul(POST_GAP).add(1);
            lit = lit.add(shaftColour.mul(this.shaftsBlur.r).mul(gain).mul(keep).mul(gap)
                .mul(smoothstep(6, 24, distance).mul(0.56).add(0.44)));
            lit = lit.add(this.fan(centred, skyward));
        }
        this.bloomNode = bloom(sceneColor, 0.22, 0.6, 1.05);
        // Soft knee on the brightest channel, so a saturated sun keeps its hue in the bloom.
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
            const luma = dot(toned, vec3(0.2126, 0.7152, 0.0722));
            // Split tone by scaling only: cool shade under the warm sun, a touch of gold in the
            // highlights (an added constant would lift every black into a veil).
            const shade = float(1).sub(smoothstep(0.02, 0.4, luma));
            const highlight = smoothstep(0.5, 0.95, luma);
            toned.mulAssign(mix(vec3(1), vec3(0.84, 1.02, 1.18), shade.mul(0.55)));
            toned.mulAssign(mix(vec3(1), vec3(1.03, 1.0, 0.94), highlight.mul(0.5)));
            toned.assign(mix(vec3(dot(toned, vec3(0.2126, 0.7152, 0.0722))), toned, 1.08));
            const radius = length(screenUV.sub(0.5).mul(vec2(this.uAspect.div(1.778), 1)).mul(2));
            toned.mulAssign(float(1).sub(smoothstep(0.7, 1.7, radius).mul(0.2)));
            return renderOutput(vec4(clamp(toned, 0, 1), 1), THREE.NoToneMapping);
        })();
        // A multisampled pass is already smooth; FXAA over it would only soften the edges.
        // FXAA where the scene pass is single-sampled (Medium), and none with the game's Anti-aliasing off.
        this.pipeline.outputNode = this.samples > 0 || !antialias ? graded : fxaa(graded);
    }

    /**
     * The sunburst's fan: rays about the sun's place on the screen (two layers of the shared noise
     * read round the circle, so they are uneven as real beams are, drifting slowly), reaching out as
     * the fan opens, standing in the shafts' own light, fainter with distance from the sun, over the
     * sky and behind the card.
     */
    fan(centred, skyward) {
        const { light } = this;
        const turn = atan(centred.y, centred.x).div(Math.PI * 2);
        const range = length(centred);
        const drift = light.uTime.mul(0.013);
        // (Read at the top mip: the angle jumps a whole turn across the line to the sun's left, and
        // the sampler would take that jump for a slope and blur a seam along it.)
        const rays = light.noise(vec2(turn.mul(3), drift)).level(0).g.mul(0.6)
            .add(light.noise(vec2(turn.mul(5).add(0.37), drift.mul(-1.6).add(0.5))).level(0).b.mul(0.4));
        const beams = smoothstep(0.46, 0.7, rays);
        // The beams reach out from the sun as the fan opens.
        const reach = this.uFan.y.mul(2.1).add(0.02);
        const opened = float(1).sub(smoothstep(reach.mul(0.55), reach, range));
        const fade = float(1).div(range.mul(1.5).add(1)).mul(smoothstep(0.015, 0.09, range));
        const card = this.uCard;
        // (Each edge of the card eased over a little more than a hundredth of the screen.)
        const inside = (low, high, at) => smoothstep(low.sub(0.012), low.add(0.012), at)
            .mul(float(1).sub(smoothstep(high.sub(0.012), high.add(0.012), at)));
        const behind = inside(card.x, card.z, screenUV.x).mul(inside(card.y, card.w, screenUV.y));
        // Slow, narrow fingers through the lower canopy. Use the same angular
        // samples and shadow march as the burst, with a separate quiet rhythm.
        const below = smoothstep(0.0, 0.18, centred.y);
        const dapple = smoothstep(0.43, 0.68, rays).mul(below).mul(fade)
            .mul(float(1).sub(smoothstep(0.3, 0.82, range)))
            .mul(mix(float(1), float(0.12), behind))
            .mul(light.uRain.mul(-0.74).add(1));
        const quiet = light.uShaftSun.mul(dapple).mul(this.shaftsBlur.r.mul(0.78).add(0.046));
        const strength = this.uFan.x.mul(POST_FAN.gain).mul(mix(float(1), float(POST_FAN.card), behind))
            .mul(mix(float(1), float(0.3), skyward));
        return light.uShaftSun.mul(this.shaftsBlur.r.mul(0.9).add(0.1)).mul(beams).mul(opened).mul(fade)
            .mul(strength)
            .add(quiet);
    }

    /**
     * GodraysNode reads the sun's shadow map while its graph is built, so the shadow rig
     * must exist first, and one render of the scene builds it. That render goes to a target
     * shaped like the scene pass's own, so the pipelines it compiles are the ones the pass
     * will use, not a second set for the canvas.
     */
    buildShadowRig() {
        const { renderer, scene, camera } = this;
        if (typeof renderer.setRenderTarget !== 'function') {
            renderer.render(scene, camera);
            return;
        }
        const target = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.samples });
        target.depthTexture = new THREE.DepthTexture(4, 4);
        const previous = renderer.getRenderTarget?.() ?? null;
        try {
            renderer.setRenderTarget(target);
            renderer.render(scene, camera);
        } finally {
            renderer.setRenderTarget(previous);
            target.dispose();
        }
    }

    update(frame = {}) {
        const unit = (value) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0);
        const warmth = unit(frame.warmth);
        const shafts = unit(frame.shafts);
        const level = unit(frame.surge?.level);
        const fever = unit(frame.surge?.fever);
        const ripen = unit(frame.ripen);
        const crown = (Number.isFinite(frame.crown) ? THREE.MathUtils.clamp(frame.crown, 0, 1.2) : 0) * flashScale();
        // Each event lifts the lens less the hotter play runs; the iris closes as the light ripens.
        // The light asks a little more or less of the iris (fall-moods.js), play adds to it.
        // (The air asks its own share of the lens and of the shafts: 1 in still gold.)
        const airLens = Number.isFinite(this.light?.airExposure) ? this.light.airExposure : 1;
        // (A cloud over the sun takes the shafts with it: FallLight.cloudSun.)
        const airShafts = (Number.isFinite(this.light?.airShafts) ? this.light.airShafts : 1)
            * (Number.isFinite(this.light?.cloudSun) ? this.light.cloudSun : 1);
        const rest = (Number.isFinite(this.light?.exposureScale) ? this.light.exposureScale : 1) * airLens;
        // A run's end: the light sinks for a breath (a dimming, so no flash to reduce).
        const fx = frame.fx && typeof frame.fx === 'object' ? frame.fx : {};
        this.hush = unit(fx.hush);
        this.uExposure.value = (rest + warmth * 0.05 * (1 - 0.5 * level) + crown * POST_CROWN.exposure
            - ripen * POST_IRIS) * (1 - POST_HUSH * this.hush);
        // The sunburst's fan (frame-wide: Reduce flashing keeps a trace of it); its beams are out
        // at full reach a little before it is at full strength, and stay out as it fades.
        const fan = (Number.isFinite(fx.fan) ? THREE.MathUtils.clamp(fx.fan, 0, 1.25) : 0) * flashScale();
        this.uFan.value.set(fan, Math.min(1, fan * 1.7));
        // The gap of shafts rides the strongest gust front (-1.4 .. 1.4 across the view).
        const front = frame.front && Number.isFinite(frame.front.position) ? frame.front : null;
        this.uGap.value.set(
            front ? 0.5 + 0.5 * front.position : 0.5,
            front ? unit(front.strength) * unit((unit(fx.canopy) - 0.12) / 0.3) : 0,
        );
        const card = frame.board;
        if (card && [card.x0, card.y0, card.x1, card.y1].every(Number.isFinite)) {
            this.uCard.value.set(card.x0, card.y0, card.x1, card.y1);
        }
        // The shafts hold while the action lasts: the ripened light is a floor under the events'.
        this.uShafts.value = (1 + Math.min(1, shafts + ripen * POST_SHAFT_FLOOR) * 1.4 + crown * POST_CROWN.shafts)
            * airShafts;
        if (this.bloomNode) {
            this.bloomNode.strength.value = 0.22 + warmth * 0.1 * (1 - 0.4 * level) + fever * 0.03;
        }
        if (this.camera?.isCamera) {
            this.uNear.value = this.camera.near;
            this.uFar.value = this.camera.far;
        }
        if (this.light && this.camera?.isCamera) {
            // Screen position of the sun (uv, y down) for the shaft tint.
            const point = this.sunPoint.copy(this.camera.position)
                .addScaledVector(this.light.uSunDir.value, 500).project(this.camera);
            if (Number.isFinite(point.x) && Number.isFinite(point.y) && point.z < 1) {
                this.uSunScreen.value.set(point.x * 0.5 + 0.5, 0.5 - point.y * 0.5);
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
        this.shaftsBlur?.dispose?.();
        disposeBloomNodeDeep(this.bloomNode);
        this.pipeline?.dispose();
        this.scenePass = null;
        this.godraysNode = null;
        this.shaftsBlur = null;
        this.bloomNode = null;
        this.pipeline = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.light = null;
    }
}
