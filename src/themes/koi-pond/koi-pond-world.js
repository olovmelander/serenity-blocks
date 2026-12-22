/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Koi Pond — the world.
 *
 * Owns the shared light, the water's simulation, every scene part, the koi, the camera rig and
 * the choreography. Shared by the theme (koi-pond-theme.js) and the playground effect
 * (src/playground/effects/koi-pond.effect.js), so what is iterated there ships.
 *
 * The board floats over a moonlit pond and everything it does falls into the water:
 *
 *   lock     the piece drops through the card into the pond: a train of rings spreads from
 *            under its column, carrying a band of the piece's own colour across the bed and
 *            the backs of the fish; spray leaves the card's edge beside it and the koi there
 *            dart away. A hard drop throws a crown of water and scatters the whole reach.
 *   clear    koi leap: one for a line, a pair for two, three with a turn in the air for
 *            three. A lily opens for every line and burns at its heart, the fireflies rise,
 *            a gold ring crosses the pond.
 *   combo    one fish after another leaves its lane to circle the board, the same way round,
 *            faster with every step, alight from inside and pouring gold into the water behind
 *            it; the lilies open one by one, a gauge of the chain. A long chain wakes the
 *            dragon in the basin under the board.
 *   four     the pond holds its breath — then the whole school goes over the water at once,
 *            and the dragon rears out of it. The breath is as deep as play is cold: a quad in a
 *            fever is an inhale, never a blackout.
 *   perfect  (settled after the clear) a crown on the clear still playing, never a second
 *            hush: gold and rose rings cross the whole pond, every lily blazes, every koi takes
 *            fire, four more turn over in the air and the dragon rears again.
 *   cascade  each wave reaches further than the last: a wider, deeper-gold ring, a higher leap.
 *   b2b      the second difficult clear sends a PAIR over together, turning, under a rose ring,
 *            and the lantern flares.
 *   spin     a twist that clears nothing: one koi turns over at the surface, a rose swirl.
 *   heat     the shared surge (src/themes/shared/gameplay-surge.js) is the pond's memory of
 *            play. Warm: the koi quicken and warm from inside, the fireflies lift, the lantern
 *            burns brighter. Hot: the big koi rally to the ring round the board without a
 *            chain, the garden stirs, the lilies' hearts kindle. Fever: the whole school whirls
 *            round the board pouring gold into the water, every lily opens burning, the
 *            fireflies swarm off the banks and the dragon rises under the ring. When the hands
 *            rest the pond breathes back to its night over a few seconds.
 *   level    every lily opens, the lantern flares, and the night steps one on round its wheel
 *            of six (koi-pond-moods.js): another moon, another water, and the maple turns to
 *            that night's leaves one leaf at a time.
 *
 * The clock turns the same wheel by itself, one night every minute and a half, so the pond
 * changes its colours through a long calm game and in the modes that have no levels.
 *
 * What floats answers all of it (koi-pond-drift.js): every splash's front shoves the pads and
 * the fallen leaves outward and sets the leaves turning, and what lies where it struck is
 * pushed under, rocked and left wet; the koi part what floats over their backs, lift the pads
 * they pass under, and a koi coming up goes for a leaf or a pad's rim and mouths it; the chain's
 * ring and a fever draw the water round the board and the leaves with it; a gust blows them
 * downwind and the hush stills them. The lilies ride their pads.
 *
 * Time is a fixed-step simulation (sixty steps a second for the koi, what floats, the spray and
 * the waves), so seek(t) plus a replay reproduces any frame.
 */
import * as THREE from 'three/webgpu';
import { flashScale } from '../../utils/photosensitivity.js';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import {
    DEG, POND, TAU, approach, clamp, clamp01, groundHeight, hash2, pieceLight, shoreZ, smooth, waterDepth,
} from './koi-pond-core.js';
import { CHAIN_GOLD, PondLight, WAVE_SPEED } from './koi-pond-light.js';
import {
    KOI_POND_MOODS, MOOD_DRIFT, MOOD_TURN, moodAt, turnToward,
} from './koi-pond-moods.js';
import {
    PondSurface, SIM_STEP, WAKE_EXTRA, WAKE_STRIDE,
} from './koi-pond-surface.js';
import { createBed } from './koi-pond-bed.js';
import { createWater } from './koi-pond-water.js';
import { createKoi, writeKoiLook } from './koi-pond-koi.js';
import { CHAIN_RING, KoiSchool } from './koi-pond-school.js';
import {
    FLOATER_LIVE_STRIDE, PAD_LIVE_STRIDE, createFloaters, createLilies, createPads, planFloaters, planFlora,
} from './koi-pond-flora.js';
import { FloatDrift } from './koi-pond-drift.js';
import {
    createIris, createLanternGlow, createMaples, createStones, growMaples, planGarden,
} from './koi-pond-garden.js';
import { createFireflies, createLightPools, createMist } from './koi-pond-air.js';
import { DROP_DRAG, DROP_GRAVITY, Spray } from './koi-pond-fx.js';
import { PAPER_COUNT, PaperLanterns } from './koi-pond-lanterns.js';
import { PondTraces } from './koi-pond-traces.js';
import { Dragon } from './koi-pond-dragon.js';
import { tierFor } from './koi-pond-quality.js';
import {
    REST_RIG, boardFor, boardPoint, cardUnion, distanceForAspect, fallbackLayout, fovForAspect, restEye,
} from './koi-pond-composition.js';
import { drainSteps } from '../shared/build-steps.js';

export { REST_RIG, fovForAspect };

/** Seconds the pond holds its breath before a four-line clear answers. */
export const HUSH_HOLD = 0.34;
/** How far the light sinks in a hush from cold (play already hot sinks it far less). */
export const HUSH_LEAST = 0.14;
/** Chain length at which the pond is fully charged. */
export const FULL_CHAIN = 9;
/** Chain length that wakes the dragon. */
export const DRAGON_CHAIN = 7;
/** Seconds the dragon stays after a four-line clear, and how long it rears. */
export const DRAGON_VISIT = 8;
export const DRAGON_REAR = 3.6;
/** Seconds a lily stays open after a clear opened it. */
const LILY_HOLD = 7;
/** Flashes of light on the water (splashes), beyond one pool per lily. */
const FLASH_POOLS = 8;
const ROSE = Object.freeze([1.0, 0.5, 0.36]);
const MOONWHITE = Object.freeze([0.7, 0.86, 1.0]);
/** The deep end of a cascade: each wave's ring turns from gold toward the vermilion of the koi. */
const VERMILION = Object.freeze([1.0, 0.4, 0.13]);
const PEARL = Object.freeze([0.64, 1.05, 1.25]);
const LOTUS_PINK = Object.freeze([1.5, 0.30, 0.53]);
const AMBER = Object.freeze([1.55, 0.75, 0.19]);
/** The lantern's reach at rest (metres); a fever lets it burn further over the water. */
const LANTERN_REACH = 5.5;
/** Callbacks waiting on the clock: past this, the earliest runs at once (never dropped). */
const QUEUE_LIMIT = 96;
/** Seconds a leap that found no fish free waits before it asks again, and how often. */
const LEAP_RETRY = 0.3;
const LEAP_TRIES = 3;
/** The pond's swells, read once a frame (a fixed list: no allocation a frame). */
const SWELL_KEYS = Object.freeze(['glow', 'flashLight', 'kick', 'gust', 'stir']);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * What of the pond a screen of this aspect shows, and so where the koi keep their loops: the
 * picture's half-width at the pond's middle and how it widens up the frame, its bottom edge,
 * and the reaches of water either side of the card that lie inside it.
 */
export function reachForAspect(aspect) {
    const a = Math.max(0.2, Number.isFinite(aspect) ? aspect : 16 / 9);
    const fov = fovForAspect(a) * DEG;
    const distance = distanceForAspect(a);
    const pitch = REST_RIG.pitch * DEG;
    const tanH = Math.tan(fov / 2) * a;
    const eyeY = Math.sin(pitch) * distance;
    const eyeZ = Math.cos(pitch) * distance;
    const lower = pitch + fov / 2;
    const viewNear = lower >= 89 * DEG ? eyeZ : eyeZ - eyeY / Math.tan(lower);
    const viewHalf = tanH * distance;
    const outer = Math.min(6.5, viewHalf * 1.12 + 0.3);
    const inner = Math.min(1.95, outer * 0.32);
    return {
        inner,
        outer,
        far: -2.5,
        near: clamp(viewNear - 0.7, 2.6, POND.maxZ - 1.2),
        viewHalf,
        viewPerZ: tanH * Math.cos(pitch),
        viewNear: Math.min(viewNear, POND.maxZ - 0.6),
        card: Math.min(1.6, inner - 0.3),
    };
}

const PARTS = [
    'ground', 'stones', 'lantern', 'wood', 'leaves', 'iris', 'pads', 'lilies', 'floaters', 'koi', 'dragon', 'water', 'pools',
    'fireflyMirror', 'mist', 'fireflies', 'spray', 'traces', 'paper',
];

export class KoiPondWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]
     * @param {boolean} [params.capture=false]  deterministic captures: replay without limits
     * @param {number} [params.seed]
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, seed = 7411,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.seed = seed;
        this.root = new THREE.Group();
        this.root.name = 'KoiPond';
        this.parts = {};
        this.disposables = [];
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        this.light = null;
        this.surface = null;
        this.school = null;
        this.koi = null;
        this.pads = null;
        this.lilies = null;
        this.pools = null;
        this.spray = null;
        this.traces = null;
        this.paper = null;
        this.dragon = null;
        this.fireflies = null;
        this.mist = null;
        this.maples = null;
        this.floaters = null;
        this.iris = null;
        this.lantern = null;
        /** What floats, moved by the rings, the koi, the chain's current and the breeze. */
        this.drift = null;
        this._lilyAt = { x: 0, z: 0, turn: 0 };
        /** Rocks standing in the water: the waves and the koi go round them. */
        this.rocks = [];
        this.queue = [];
        this.lily = null;
        this.flash = null;
        this._camera = null;
        this._rest = new THREE.PerspectiveCamera(40, 16 / 9, REST_RIG.near, REST_RIG.far);
        this._look = new THREE.Vector3();
        this._ray = new THREE.Vector3();
        this._eye = { x: 0, y: 0, z: 0 };
        this._hit = { x: 0, z: 0 };
        this._hit2 = { x: 0, z: 0 };
        this._point = { x: 0.5, y: 0.5 };
        this._rgb = [1, 1, 1];
        this._p = [0, 0, 0];
        this._wakes = new Float32Array((this.tier.koi + WAKE_EXTRA) * WAKE_STRIDE);
        this._post = {
            flash: 0, bloomBoost: 0, thin: 0, exposure: 1, warm: 0, gradeMul: [1, 1, 1], gradeLift: [0, 0, 0],
        };
        /** The night the pond stands in (koi-pond-moods.js), and the level's eased place on the wheel. */
        this._mood = moodAt(0);
        this.moodPlace = 0;
        /**
         * The pond's reactions ACCUMULATE: each is a Swell (src/themes/shared/swell.js), so a weak
         * hit after a strong one can only add to the light, and the sixth quick clear lands on a
         * brighter pond than the first. `this.glow` etc. hold the reading as of the last frame.
         */
        this.swells = {
            glow: new Swell({ release: 1.6, ceiling: 1.2, knee: 0.7 }),
            flashLight: new Swell({ release: 0.25, ceiling: 0.4, knee: 0.25 }),
            kick: new Swell({ release: 0.18, ceiling: 1.0, knee: 0.6 }),
            gust: new Swell({ release: 1.4, ceiling: 1.0, knee: 0.65 }),
            stir: new Swell({ release: 2.6, ceiling: 1.6, knee: 1.1 }),
        };
        /** How hot play runs (src/themes/shared/gameplay-surge.js), sampled once a frame. */
        this.surge = new GameplaySurge();
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0,
        };
        this.resetState(0);
    }

    /** Everything the choreography remembers. */
    resetState(time) {
        this.time = time;
        this.cancelRunEnd();
        this.accumulator = 0;
        this.combo = 0;
        this.power = 0;
        this.glow = 0;
        this.haze = 0;
        this.flashLight = 0;
        this.kick = 0;
        this.breath = 1;
        this.gust = 0;
        this.stir = 0;
        Object.values(this.swells).forEach((swell) => swell.reset());
        this.surge.reset();
        this.heat.punch = 0;
        this.heat.level = 0;
        this.heat.fever = 0;
        this.heat.stage = 0;
        this.hushUntil = -1;
        this.hushDepth = 1;
        this.dragonUntil = -1;
        this.rearUntil = -1;
        this.rearHeight = 1;
        this.lastLockX = 0;
        this.lastLockZ = 0.6;
        this.level = 1;
        this.moodPlace = 0;
        this.queue.length = 0;
        this.counts = {
            locks: 0, clears: 0, quads: 0, crowns: 0, spins: 0, leaps: 0, steps: 0, splashes: 0, nibbles: 0,
        };
        this.school?.reset(time);
        this.drift?.reset(time);
        this.light?.resetRings();
        this.surface?.reset(this.renderer, time);
        this.spray?.reset();
        this.traces?.reset();
        if (this.paper) this.paper.levelAt = -Infinity;
        this.dragon?.reset();
        if (this.lily) {
            const { lily } = this;
            for (let i = 0; i < lily.count; i += 1) {
                lily.open[i] = lily.rest[i];
                lily.heart[i] = 0;
                lily.until[i] = -1;
            }
            lily.cursor = 0;
        }
        if (this.flash) {
            this.flash.strength.fill(0);
            this.flash.cursor = 0;
        }
    }

    build() {
        drainSteps(this.buildSteps());
        return this;
    }

    /**
     * The build as steps, the heavy parts a step each: run at once by build(), or with a breath
     * between steps while the theme comes in (shared/build-steps.js), so no single task holds the
     * page for the whole build. The same parts in the same order.
     */
    * buildSteps() {
        const { tier } = this;
        const light = new PondLight({ tier });
        this.light = light;
        light.addTo(this.root);
        this.composeMoon();
        yield 'light';

        const garden = planGarden();
        this.addPart('ground', createBed(light, tier, garden.rocks));
        yield 'bed';

        // ── The garden round the water ──
        this.garden = garden;
        this.rocks = garden.standing;
        this.addPart('stones', createStones(light, garden));
        yield 'stones';
        this.lantern = createLanternGlow(light, garden);
        this.addPart('lantern', this.lantern);
        const canopy = growMaples(tier.leaves);
        this.maples = createMaples(light, canopy);
        this.maples.frameForAspect(this.aspect);
        this.addPart('wood', this.maples.wood);
        this.addPart('leaves', this.maples.leaves);
        this.iris = createIris(light, garden);
        this.addPart('iris', this.iris);
        yield 'maples and iris';

        // ── What floats ──
        const flora = planFlora({ pads: tier.pads, lotus: tier.lotus, rocks: garden.standing });
        this.flora = flora;
        this.pads = createPads(light, flora);
        this.addPart('pads', this.pads);
        this.lilies = createLilies(light, flora);
        this.addPart('lilies', this.lilies);
        const leaves = planFloaters(tier.floaters, { pads: flora.pads, canopy, rocks: garden.standing });
        this.floaters = createFloaters(light, leaves);
        this.addPart('floaters', this.floaters);
        this.drift = new FloatDrift({
            pads: flora.pads, lilies: flora.lilies, leaves, rocks: garden.standing, waveSpeed: WAVE_SPEED,
        });
        this.drift.setMotion(this.reducedMotion ? 0 : 1);
        const lilyCount = flora.lilies.length;
        this.lily = {
            count: lilyCount,
            rest: Float32Array.from({ length: lilyCount }, (_, i) => 0.33 + hash2(i, 91) * 0.39),
            open: new Float32Array(lilyCount),
            heart: new Float32Array(lilyCount),
            until: new Float32Array(lilyCount).fill(-1),
            cursor: 0,
        };

        // ── The koi, and what a long chain wakes ──
        this.school = new KoiSchool({
            count: tier.koi, seed: this.seed, rocks: this.rocks, reach: reachForAspect(this.aspect),
        });
        // A koi coming up goes for what floats.
        this.school.setFood(this.drift);
        this.drift.env.school = this.school;
        this.koi = createKoi(light, tier.koi);
        for (let i = 0; i < tier.koi; i += 1) writeKoiLook(this.koi.look, i, this.school.fish[i]);
        this.koi.commitLook();
        this.addPart('koi', this.koi);
        yield 'koi';
        if (tier.dragon > 0) {
            this.dragon = new Dragon(light, tier.dragon);
            this.addPart('dragon', this.dragon);
        }

        this.addPart('water', createWater(light, tier));

        // ── Light on the water, and what hangs in the air ──
        this.pools = createLightPools(light, lilyCount + FLASH_POOLS + PAPER_COUNT + 1);
        this.addPart('pools', this.pools);
        this.flash = {
            x: new Float32Array(FLASH_POOLS),
            z: new Float32Array(FLASH_POOLS),
            radius: new Float32Array(FLASH_POOLS),
            strength: new Float32Array(FLASH_POOLS),
            rgb: new Float32Array(FLASH_POOLS * 3),
            cursor: 0,
        };
        if (tier.fireflies > 0) {
            this.fireflies = createFireflies(light, tier.fireflies);
            this.addPart('fireflyMirror', this.fireflies.mirror);
            this.addPart('fireflies', this.fireflies.air);
        }
        if (tier.mist > 0) {
            this.mist = createMist(light, tier.mist, garden.rocks);
            this.addPart('mist', this.mist);
        }
        this.spray = new Spray(light, tier.droplets);
        this.addPart('spray', this.spray);
        this.traces = new PondTraces(light, tier);
        this.addPart('traces', this.traces);
        this.paper = new PaperLanterns(light);
        this.addPart('paper', this.paper);

        yield 'water and air';
        if (this.renderer) {
            this.surface = new PondSurface({ light, tier, rocks: this.rocks });
            this.surface.reset(this.renderer, this.time);
            if (light.moon) {
                this.renderer.shadowMap.enabled = true;
                this.renderer.shadowMap.type = THREE.PCFShadowMap;
            }
        }
        this.frameLantern();
        this.resetState(this.time);
        this.school.writeLive(this.koi.live);
        this.koi.commit();
        this.writeLilies(0, true);
        this.writeFloating();
        this.scene.add(this.root);
    }

    addPart(name, part) {
        this.parts[name] = part;
        this.root.add(part.mesh);
        this.disposables.push(part);
    }

    /** Draw only the named parts (captures, bisecting a look). */
    showOnlyParts(names) {
        const keep = new Set(names);
        Object.keys(this.parts).forEach((name) => {
            this.parts[name].mesh.visible = keep.has(name);
        });
    }

    setViewport(bufferWidth, bufferHeight, aspect) {
        if (this.light && bufferWidth > 0 && bufferHeight > 0) this.light.u.viewport.value.set(bufferWidth, bufferHeight);
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) this.reframe(aspect);
        if (!this.layoutLive) this.layout = fallbackLayout(this.aspect * 1000, 1000);
    }

    /** The screen changed shape: the moon moves to where it can be seen, the koi to where they can. */
    reframe(aspect) {
        this.aspect = aspect;
        this.maples?.frameForAspect(aspect);
        this.frameLantern();
        this.composeMoon();
        this.school?.setReach(reachForAspect(aspect));
    }

    /** On a tall screen the camera sees the far bank above the queue. */
    frameLantern() {
        if (!this.lantern || !this.light) return;
        const { flame } = this.garden.lantern;
        const tall = this.aspect < 0.86;
        const x = tall ? Math.min(3.43, this.aspect * 7.46) : flame[0];
        const z = tall ? -7.52 : flame[2];
        const y = tall ? groundHeight(x, z) + 0.7 : flame[1];
        const lamp = this.light.u.lantern.value;
        lamp.set(x, y, z, lamp.w);
        this.lantern.mesh.position.set(x, y - 0.02, z);
        this.lantern.mesh.updateMatrix();
        this.lantern.mesh.updateMatrixWorld(true);
    }

    /**
     * The live board / card / HUD rects (screen fractions), or null when no board is on screen:
     * events then aim at where the solo board would be.
     */
    setLayout(rects, aspect) {
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) this.reframe(aspect);
        this.layoutLive = Boolean(rects);
        this.layout = rects || fallbackLayout(this.aspect * 1000, 1000);
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
        this.drift?.setMotion(this.reducedMotion ? 0 : 1);
        if (this.reducedMotion) {
            this.traces?.reset();
            if (this.paper) this.paper.levelAt = -Infinity;
        }
    }

    /** Jump the clock (captures): drops every event in flight and stills the water. */
    seek(time) {
        this.resetState(Math.max(0, time));
    }

    /**
     * A new run: the chain is gone and nothing is pending (the fish keep swimming where they are),
     * and the level is the first again: the night turns back to where the clock alone has it.
     */
    resetSession() {
        this.cancelRunEnd();
        this.traces?.reset();
        if (this.paper) this.paper.levelAt = -Infinity;
        this.level = 1;
        this.combo = 0;
        this.school?.setChain(0);
        this.queue.length = 0;
        this.hushUntil = -1;
        this.hushDepth = 1;
        this.dragonUntil = -1;
        this.rearUntil = -1;
    }

    cancelRunEnd() {
        if (this.runEndAt !== null) this.traces?.reset();
        this.runEndAt = null;
        this.runEndLily = -1;
        this.runEndWarmth = 0;
    }

    /** The last ring folds back into the flower nearest the stone lantern, as the school settles. */
    gameOver() {
        const flame = this.light?.u.lantern.value;
        if (!flame || !this.lily?.count) return;
        let nearest = Infinity;
        for (let i = 0; i < this.lily.count; i += 1) {
            const at = this.drift.lilyAt(i, this._lilyAt);
            const distance = Math.hypot(at.x - flame.x, at.z - flame.z);
            if (distance < nearest) {
                nearest = distance;
                this.runEndLily = i;
            }
        }
        this.surge.reset();
        this.runEndAt = this.time;
        const flower = this.drift.lilyAt(this.runEndLily, this._lilyAt);
        if (!this.reducedMotion) this.traces?.play('farewell', this.time, flower, 1);
        this.runEndWarmth = 0;
    }

    /** Sampled solely from pond time: pausing holds the ring and restarting cancels it immediately. */
    updateRunEnd() {
        if (this.runEndAt === null) return;
        const age = this.time - this.runEndAt;
        if (age >= 8) {
            this.cancelRunEnd();
            return;
        }
        this.runEndWarmth = smooth(0.55, 2.6, age) * (1 - smooth(4, 8, age));
        if (this.reducedMotion || age <= 0 || age >= 2.6) return;
        const flower = this.drift.lilyAt(this.runEndLily, this._lilyAt);
        const radius = lerp(2.12, 0.19, smooth(0, 2.6, age));
        const strength = 0.94 * smooth(0, 0.36, age) * (1 - smooth(2.05, 2.6, age));
        this.light.closingRipple(flower.x, flower.z, radius, strength);
    }

    bindCamera(camera) {
        this._camera = camera;
    }

    // ── Composition ─────────────────────────────────────────────────────────────────────────

    /** The rest camera for the current aspect (what the composition is measured in). */
    restCamera() {
        const cam = this._rest;
        cam.fov = fovForAspect(this.aspect);
        cam.aspect = this.aspect;
        cam.near = REST_RIG.near;
        cam.far = REST_RIG.far;
        cam.updateProjectionMatrix();
        const eye = restEye(this.aspect, this._eye);
        cam.position.set(eye.x, eye.y, eye.z);
        cam.up.set(0, 1, 0);
        cam.lookAt(0, 0, 0);
        cam.updateMatrixWorld();
        return cam;
    }

    /**
     * Hang the moon where its image in the water lands in the left reach (landscape) or above
     * the card (a tall screen): the direction that mirrors the rest camera's ray to that point.
     */
    composeMoon() {
        if (!this.light) return;
        // (On a tall screen the card leaves open water only at the foot of the picture.)
        const tall = clamp01((1.25 - this.aspect) / 0.6);
        const sx = 0.2 + (0.5 - 0.2) * tall;
        const sy = 0.5 + (0.985 - 0.5) * tall;
        const cam = this.restCamera();
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(cam).sub(cam.position).normalize();
        this._ray.y = -this._ray.y;
        this.light.setMoon(this._ray);
    }

    // ── Camera ──────────────────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        const t = sim.time;
        const calm = this.reducedMotion ? 0 : 1;
        const fov = fovForAspect(this.aspect) - this.kick * 0.5 * calm;
        if (camera.fov !== fov || camera.near !== REST_RIG.near || camera.far !== REST_RIG.far) {
            camera.fov = fov;
            camera.near = REST_RIG.near;
            camera.far = REST_RIG.far;
            camera.updateProjectionMatrix();
        }
        const eye = restEye(this.aspect, this._eye);
        // A slow drift, as of someone leaning over the water, plus the pointer leaning the view.
        const swayX = (Math.sin(t * 0.11) * 0.22 + Math.sin(t * 0.063 + 1.3) * 0.16) * calm;
        const swayZ = (Math.sin(t * 0.09 + 0.7) * 0.14 + Math.sin(t * 0.047) * 0.1) * calm;
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        camera.position.set(eye.x + swayX + px * 0.55, eye.y - this.kick * 0.06 * calm, eye.z + swayZ + py * 0.3);
        this._look.set(swayX * 0.4 + px * 0.16, 0, swayZ * 0.4 + py * 0.1);
        camera.up.set(Math.sin(t * 0.07) * 0.004 * calm, 1, 0);
        camera.lookAt(this._look);
        // The shared breath (shared/camera-breath.js) on top of the drift above: off under reduced motion.
        applyCameraBreath(camera, t, { distance: camera.position.distanceTo(this._look), scale: calm });
        camera.updateMatrixWorld();
        this._camera = camera;
    }

    /** Where a ray through a screen point (fractions, y down) meets the water. */
    screenToWater(sx, sy, out = this._hit) {
        const camera = this._camera || this.restCamera();
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position);
        const t = this._ray.y < -1e-4 ? -camera.position.y / this._ray.y : 12;
        out.x = clamp(camera.position.x + this._ray.x * t, POND.minX + 0.5, POND.maxX - 0.5);
        // High rows can project onto dry stone, particularly above a tall well. Let their
        // ripples enter the water at the near edge of that same bank.
        out.z = clamp(camera.position.z + this._ray.z * t, shoreZ(out.x) + 0.68, POND.maxZ - 0.6);
        return out;
    }

    // ── Gameplay ────────────────────────────────────────────────────────────────────────────

    /** Run `fn` when the simulation clock reaches `time`. */
    at(time, fn) {
        // (A frozen capture never drains the queue: it must not grow without end. Past the limit
        // the earliest waiting callback runs now: a pebble lands early rather than never.)
        let early = null;
        if (this.queue.length >= QUEUE_LIMIT) {
            let first = 0;
            for (let i = 1; i < this.queue.length; i += 1) if (this.queue[i].time < this.queue[first].time) first = i;
            [early] = this.queue.splice(first, 1);
        }
        this.queue.push({ time, fn });
        early?.fn();
    }

    /** Add `amount` to one of the pond's swells at `at` (default now) and refresh its reading. */
    swell(name, amount, at = this.time) {
        const swell = this.swells[name];
        swell.hit(amount, at);
        this[name] = swell.valueAt(this.time);
    }

    /** A flash of light on the water at (x, z): it takes the pool with the least light left. */
    flashAt(x, z, radius, strength, rgb) {
        const { flash } = this;
        if (!flash) return;
        let i = flash.cursor % FLASH_POOLS;
        let least = Infinity;
        for (let k = 0; k < FLASH_POOLS; k += 1) {
            const j = (flash.cursor + k) % FLASH_POOLS;
            if (flash.strength[j] < least) {
                least = flash.strength[j];
                i = j;
            }
        }
        flash.cursor = i + 1;
        flash.x[i] = x;
        flash.z[i] = z;
        flash.radius[i] = radius;
        flash.strength[i] = strength;
        flash.rgb.set(rgb, i * 3);
    }

    /**
     * Something meets the water at (x, z) (PondSurface.plunge's numbers): the waves take its
     * rings, and what floats feels its front pass and, where it struck, the blow itself.
     */
    plunge(x, z, options) {
        this.surface?.plunge(x, z, options);
        this.drift?.pulse(x, z, options);
    }

    /**
     * A piece locked. `u` = its column as a fraction of the board width, `rows` = the visible
     * rows it covers, `color` = the piece's colour; `screen` (fractions) replaces the board point.
     */
    onLock({
        u = 0.5, rows = null, hardDrop = false, distance = null, color = null, player = 0, screen = null,
    } = {}) {
        const { light, school } = this;
        if (!light) return;
        if (this.runEndAt !== null) this.cancelRunEnd();
        const rgb = pieceLight(color, this._rgb);
        const fall = hardDrop && Number.isFinite(distance) ? 0.72 + 0.36 * clamp01(distance / 18) : 1;
        let px = 0.5;
        let py = 0.6;
        let ex = 0.5;
        let side = u < 0.5 ? -1 : 1;
        if (Math.abs(u - 0.5) < 0.03) side = this.counts.locks % 2 ? 1 : -1;
        if (screen) {
            px = screen.x;
            py = screen.y;
            ex = screen.x;
            side = screen.x < 0.5 ? -1 : 1;
        } else {
            const board = boardFor(this.layout, player);
            const card = cardUnion(this.layout);
            if (board) {
                const row = Array.isArray(rows) && rows.length ? rows[Math.floor(rows.length / 2)] : 19;
                boardPoint(board, u, row, this._point);
                px = this._point.x;
                py = this._point.y;
                const edges = card || board;
                ex = side < 0 ? edges.x0 - 0.014 : edges.x1 + 0.014;
                // The stats bar stands beside the card: where it covers this row, the pebble
                // leaves from the bar's far edge instead, where it can be seen.
                const { hud } = this.layout;
                if (hud && py > hud.y0 - 0.02 && py < hud.y1 + 0.02) {
                    if (side > 0 && hud.x0 >= edges.x1 - 0.02 && hud.x0 < edges.x1 + 0.12) ex = hud.x1 + 0.012;
                    if (side < 0 && hud.x1 <= edges.x0 + 0.02 && hud.x1 > edges.x0 - 0.12) ex = hud.x0 - 0.012;
                }
            }
        }
        // ── The piece falls through the card into the pond under it ──
        const under = this.screenToWater(px, py, this._hit);
        this.lastLockX = under.x;
        this.lastLockZ = under.z;
        this.plunge(under.x, under.z, {
            amp: hardDrop ? 0.085 * fall : 0.045, radius: hardDrop ? 0.34 : 0.26, rate: hardDrop ? 8 : 9.5, foam: hardDrop ? 0.9 : 0.3,
        });
        const lit = [rgb[0] * 1.7, rgb[1] * 1.7, rgb[2] * 1.7];
        light.ring(under.x, under.z, this.time, hardDrop ? 0.6 : 0.4, lit, hardDrop ? 12 : 8);
        // ── ...and throws a pebble of its own light out of the card's edge beside it ──
        const edge = this.screenToWater(ex, py, this._hit2);
        const edgeX = edge.x;
        const edgeZ = edge.z;
        const tint = [0.45 + rgb[0] * 0.55, 0.5 + rgb[1] * 0.5, 0.6 + rgb[2] * 0.4];
        const share = this.spray ? this.spray.count / 640 : 0;
        this.spray?.emit({
            x: edgeX,
            z: edgeZ,
            n: Math.round((hardDrop ? 16 : 6) * share),
            out: [0.2, 0.9],
            up: [0.8, 2.0],
            dirX: side,
            dirZ: 0,
            lean: 0.7,
            size: 0.06,
            rgb: tint,
        });
        if (hardDrop && !this.reducedMotion) this.traces.rake(this.time, edgeX, edgeZ, side, lit, fall * 1.56);
        const pebbles = hardDrop ? 3 : 1;
        const lift = 0.22;
        for (let k = 0; k < pebbles; k += 1) {
            // A hard drop fans three of them; each flies a little further than the last.
            const swing = (k - (pebbles - 1) / 2) * 0.62 + (((this.counts.locks * 7 + k * 3) % 5) - 2) * 0.07;
            const dirX = side * Math.cos(swing);
            const dirZ = Math.sin(swing);
            const out = (hardDrop ? 1.75 * fall : 1.45) + k * 0.2;
            const up = (hardDrop ? 3.3 * fall : 2.7) + k * 0.15;
            const flight = this.reducedMotion ? 0.05 : (up + Math.sqrt(up * up + 2 * DROP_GRAVITY * lift)) / DROP_GRAVITY;
            let landX = edgeX + dirX * out * flight;
            let landZ = edgeZ + dirZ * out * flight;
            // It must come down in the water.
            for (let tries = 0; tries < 6 && waterDepth(landX, landZ) < 0.12; tries += 1) {
                landX = edgeX + (landX - edgeX) * 0.7;
                landZ = edgeZ + (landZ - edgeZ) * 0.7 + 0.25;
            }
            const travel = (Math.hypot(landX - edgeX, landZ - edgeZ) * DROP_DRAG) / -Math.expm1(-DROP_DRAG * flight);
            if (!this.reducedMotion) {
                this.spray?.emit({
                    x: edgeX,
                    z: edgeZ,
                    y: lift,
                    n: 1,
                    out: [travel, travel],
                    up: [up, up],
                    dirX: landX - edgeX,
                    dirZ: landZ - edgeZ,
                    lean: 1,
                    fan: 0,
                    size: 0.27,
                    radius: 0,
                    rgb: [lit[0] * 1.5, lit[1] * 1.5, lit[2] * 1.5],
                    life: [flight + 0.05, flight + 0.05],
                });
                // Its tail: a few sparks that fall short along the same arc.
                this.spray?.emit({
                    x: edgeX,
                    z: edgeZ,
                    y: lift,
                    n: Math.round(9 * share),
                    out: [travel * 0.5, travel * 0.95],
                    up: [up * 0.55, up * 0.95],
                    dirX: landX - edgeX,
                    dirZ: landZ - edgeZ,
                    lean: 1,
                    fan: 0.07,
                    size: 0.075,
                    radius: 0.02,
                    rgb: lit,
                    life: [0.35, flight],
                });
            }
            const strength = hardDrop ? 0.62 : 0.72;
            this.at(this.time + flight, () => {
                this.plunge(landX, landZ, {
                    amp: hardDrop ? 0.07 : 0.05, radius: hardDrop ? 0.22 : 0.19, rate: 10.5, foam: hardDrop ? 0.5 : 0.3,
                });
                light.ring(landX, landZ, this.time, strength, lit, hardDrop ? 14 : 10);
                this.flashAt(landX, landZ, hardDrop ? 0.9 : 0.75, hardDrop ? 0.5 : 0.45, lit);
                this.spray?.emit({
                    x: landX,
                    z: landZ,
                    n: Math.round((hardDrop ? 22 : 10) * share),
                    out: [0.3, hardDrop ? 1.9 : 1.2],
                    up: [1.2, hardDrop ? 3.6 : 2.4],
                    size: 0.075,
                    rgb: tint,
                });
                school?.startle(landX, landZ, hardDrop ? 1.25 : 0.75, hardDrop ? 3.4 : 2.2);
            });
        }
        this.swell('kick', hardDrop ? 0.45 : 0.08);
        this.swell('flashLight', hardDrop ? 0.08 : 0.015);
        if (hardDrop) this.swell('gust', 0.6);
        this.surge.lock({ hardDrop }, this.time);
        this.counts.locks += 1;
    }

    /** Open the next `n` lilies and set their hearts burning. */
    wakeLilies(n, burn = 1.3) {
        const { lily } = this;
        if (!lily || lily.count === 0) return;
        for (let k = 0; k < n; k += 1) {
            const i = lily.cursor % lily.count;
            lily.cursor += 1;
            lily.until[i] = this.time + LILY_HOLD;
            lily.heart[i] = Math.max(lily.heart[i], burn);
        }
    }

    /** Where a clear's rows (or a click) meet the water: the heart of what it answers. */
    clearHeart(rows, player, screen, out = this._hit) {
        const board = boardFor(this.layout, player);
        let hx = 0.5;
        let hy = 0.6;
        if (screen) {
            hx = screen.x;
            hy = screen.y;
        } else if (board) {
            const list = Array.isArray(rows) && rows.length ? rows : [19];
            boardPoint(board, 0.5, list[Math.floor(list.length / 2)], this._point);
            hx = this._point.x;
            hy = this._point.y;
        }
        return this.screenToWater(hx, hy, out);
    }

    /** Seat a splash in the open reach beside the card, or beyond its foot on a tall screen. */
    bankWater(side, sy) {
        const card = cardUnion(this.layout);
        let edge = side < 0 ? card?.x0 ?? 0.4 : card?.x1 ?? 0.6;
        const hud = this.layout?.hud;
        if (hud && sy > hud.y0 - 0.04 && sy < hud.y1 + 0.04) {
            if (side > 0 && hud.x0 >= edge - 0.04) edge = Math.max(edge, hud.x1);
            if (side < 0 && hud.x1 <= edge + 0.04) edge = Math.min(edge, hud.x0);
        }
        const room = side < 0 ? edge : 1 - edge;
        if (room < 0.08 && card) {
            const bottom = hud && hud.y0 >= card.y1 ? hud.y1 : card.y1;
            const above = card.y0 > 1 - bottom;
            const y = above ? Math.max(0.05, card.y0 - 0.05) : Math.min(0.97, bottom + 0.04);
            return this.screenToWater(0.5 + side * 0.19, y, this._hit2);
        }
        return this.screenToWater(clamp(edge + side * room * 0.52, 0.035, 0.965), sy, this._hit2);
    }

    /** In a narrow reach fit the whole stroke between the card and the edge.
     * On the ledger side let the largest waves start below the score. */
    trace(kind, side, at = this.time, depth = 0) {
        if (this.reducedMotion || !this.traces) return;
        const hud = this.layout?.hud;
        const ledger = hud && (side > 0 ? hud.x0 > 0.5 : hud.x1 < 0.5);
        const base = kind === 'quad' ? 0.64 : 0.56;
        const y = ledger ? Math.min(0.79, Math.max(base, hud.y1 + 0.17)) : base;
        const scale = clamp(this.aspect / 1.37, 0.44, 1) * (ledger ? 0.9 : 1);
        this.traces.play(kind, at, this.bankWater(side, y), side, scale, depth);
    }

    /** A crescent of spray catches the light above a brief disturbance in the water beneath it. */
    breakWater(point, shape) {
        const { x, z } = point;
        const lift = this.reducedMotion ? shape.lift * 0.42 : shape.lift;
        this.spray?.crest(x, z, { ...shape, lift });
        this.flashAt(x, z, shape.radius * 1.5, 0.16 + shape.lift * 0.07, shape.rgb);
        this.plunge(x, z, {
            amp: 0.012 + lift * 0.007, radius: shape.radius * 0.52, rate: 9, foam: 0.25,
        });
    }

    /** Silver sip, two opposing fins, then three skips running down one reach. */
    clearCrests(lines, side, twist, deeper) {
        const lat = 0.56 + (hash2(this.counts.clears, 57) - 0.5) * 0.14;
        if (twist) {
            this.breakWater(this.bankWater(side, lat), {
                radius: 0.55, bearing: side, sweep: side * TAU * 1.24, lift: 2.0, curl: side * 1.45, rgb: LOTUS_PINK,
            });
        } else if (lines === 1) {
            this.breakWater(this.bankWater(side, lat), {
                radius: 0.28, bearing: side - 1.2, sweep: 2.35, lift: 1.55, rgb: PEARL,
            });
        } else if (lines === 2) {
            [-1, 1].forEach((bank) => {
                this.breakWater(this.bankWater(bank, lat), {
                    radius: 0.43,
                    bearing: bank < 0 ? -1.35 : 1.8,
                    sweep: 2.65,
                    lift: 2.25,
                    rgb: bank === side ? PEARL : LOTUS_PINK,
                });
            });
        } else {
            for (let k = 0; k < 3; k += 1) {
                this.at(this.time + k * 0.19, () => this.breakWater(this.bankWater(side, lat - 0.13 + k * 0.14), {
                    radius: 0.27 + 0.095 * k,
                    bearing: -0.8 + k * 0.7,
                    sweep: Math.PI * 1.25,
                    lift: 1.7 + k * 0.45,
                    rgb: k === 2 ? AMBER : VERMILION,
                }));
            }
        }
        if (deeper > 0) {
            const wave = Math.min(deeper, 4);
            this.at(this.time + 0.24, () => this.breakWater(this.bankWater(-side, 0.70 - wave * 0.045), {
                radius: 0.25 + wave * 0.13, bearing: 0, sweep: TAU, lift: 1.7 + wave * 0.25, lobes: 3 + wave, rgb: AMBER,
            }));
        }
    }

    /** A perfect clear travels flower to flower. Each living blossom throws a five-pointed water crown. */
    crownLilies() {
        if (!this.lily?.count) return;
        const order = this.flora.lilies.map((at, i) => ({ i, angle: Math.atan2(at.z, at.x) }))
            .sort((a, b) => a.angle - b.angle);
        order.forEach(({ i }, k) => {
            this.at(this.time + 0.12 + k * 0.17, () => {
                const at = this.drift ? this.drift.lilyAt(i, this._lilyAt) : this.flora.lilies[i];
                this.breakWater(at, {
                    radius: 0.49, bearing: 0, sweep: TAU, lift: 2.85, lobes: 5, rgb: k % 2 ? LOTUS_PINK : AMBER,
                });
                this.lily.heart[i] = Math.max(2.2, this.lily.heart[i]);
            });
        });
    }

    /**
     * Lines cleared. `lines` 1..4; `twist`, `perfect`, `b2b`; `cascade` the wave (1 = the clear
     * itself); `combo` the true chain. Two clears carry no lines (koi-pond-director.js): `crown`
     * (a perfect clear settled after its clear) and a twist with `lines: 0`.
     */
    onClear({
        rows = null, lines = 1, twist = false, perfect = false, b2b = false, cascade = 1, combo = 1, crown = false,
        player = 0, screen = null,
    } = {}) {
        const { light, school } = this;
        if (!light) return;
        if (this.runEndAt !== null) this.cancelRunEnd();
        if (crown === true) {
            this.crownClear(rows, player, screen);
            return;
        }
        if (twist && Number(lines) === 0) {
            this.spinClear();
            return;
        }
        const n = Math.max(1, Math.min(4, Math.round(Number(lines) || 1)));
        const quad = n >= 4 || perfect;
        // Each wave of a cascade reaches further than the last: a stronger, wider ring turning
        // from gold toward the koi's vermilion, a higher leap, another lily.
        const deeper = Math.max(0, Math.min(9, Math.round(Number(cascade) || 1) - 1));
        const turn = Math.min(1, deeper / 4) * 0.7;
        const heart = this.clearHeart(rows, player, screen);
        const hx0 = heart.x;
        const hz0 = heart.z;
        // The hush is as deep as play is cold: from rest the pond holds its breath; in a fever a
        // quad is an inhale and the light barely dips.
        const hushDepth = 1 - 0.85 * clamp01(this.heat.level);
        const birth = quad ? this.time + HUSH_HOLD : this.time;
        // (A hot chain keeps several gold rings crossing the pond at once: each is a little
        // fainter so together they read as rings, not as a haze over the whole bed.)
        const strength = Math.min(2.2, 0.8 + 0.18 * n + (quad ? 0.35 : 0) + 0.15 * deeper)
            * (1 - 0.3 * clamp01(this.heat.level));
        const lift = 1.6 + 0.12 * deeper;
        const gold = [
            lerp(CHAIN_GOLD[0], VERMILION[0], turn) * lift,
            lerp(CHAIN_GOLD[1], VERMILION[1], turn) * lift,
            lerp(CHAIN_GOLD[2], VERMILION[2], turn) * lift,
        ];
        const fuller = 1 + 0.15 * deeper;
        this.surge.clear({
            lines: n, cascade: deeper + 1, combo, twist, perfect, b2b,
        }, birth);
        this.at(birth, () => {
            this.plunge(hx0, hz0, {
                amp: 0.06 + 0.02 * n + 0.008 * deeper, radius: 0.5 + 0.06 * n + 0.05 * deeper, rate: 7, foam: 0.4,
            });
            light.ring(hx0, hz0, this.time, strength, gold, 18 + 3 * deeper);
            this.swell('glow', (0.35 + 0.2 * n + (quad ? 0.4 : 0)) * fuller);
            this.swell('flashLight', 0.06 + 0.04 * n);
            this.swell('kick', 0.16 + 0.07 * n);
            this.swell('stir', Math.min(1, 0.35 + 0.2 * n));
            this.swell('gust', 0.4 + 0.2 * n);
            this.wakeLilies(quad ? this.lily.count : n + deeper, quad ? 1.6 : 1.3 + 0.1 * deeper);
        });

        // ── The koi go over the water ──
        const first = this.counts.clears % 2 ? 1 : -1;
        if (quad) {
            for (const side of [-1, 1]) {
                this.trace('quad', side, birth);
                if (perfect) this.trace('crown', side, birth + 0.86);
            }
            this.hushUntil = this.time + HUSH_HOLD;
            this.hushDepth = hushDepth;
            school?.holdBreath(HUSH_HOLD, hushDepth);
            const flights = perfect ? 8 : 6;
            for (let k = 0; k < flights; k += 1) {
                this.at(birth + 0.05 + k * 0.13, () => this.sendLeap(k % 2 ? first : -first, 1.25 + (k % 3) * 0.22, k % 3 === 2));
            }
            // The dragon comes up for it, and rears.
            this.dragonUntil = birth + DRAGON_VISIT;
            this.rearUntil = birth + DRAGON_REAR;
            this.rearHeight = 1;
            // The card itself throws water from both its sides, and every koi takes fire.
            this.at(birth, () => {
                const share = this.spray ? this.spray.count / 640 : 0;
                [-1, 1].forEach((side) => {
                    for (let k = 0; k < 3; k += 1) {
                        const at = this.bankWater(side, 0.41 + k * 0.17);
                        this.spray?.emit({
                            x: at.x,
                            z: at.z,
                            n: Math.round(18 * share),
                            out: [0.6, 3.0],
                            up: [2.0, 5.2],
                            dirX: side,
                            dirZ: 0,
                            lean: 0.55,
                            size: 0.09,
                            rgb: [1.0, 0.86, 0.55],
                        });
                        this.plunge(at.x, at.z, {
                            amp: 0.05, radius: 0.3, rate: 9, foam: 0.8,
                        });
                        if (k === 1) {
                            this.spray?.crest(at.x, at.z, {
                                radius: 0.74,
                                bearing: side,
                                sweep: TAU,
                                lobes: 8,
                                lift: this.reducedMotion ? 1.3 : 3.65,
                                rgb: AMBER,
                            });
                        }
                    }
                });
                school?.shine(1.2);
                if (perfect) this.crownLilies();
                // (Its second ring is the koi's vermilion-rose, not cream: the payoff in colour.)
                light.ring(hx0, hz0, this.time + 0.22, strength * 0.7, [1.45, 0.8, 0.45], 20);
            });
            this.counts.quads += 1;
        } else {
            if (!b2b) {
                this.trace(twist ? 'twist' : ['single', 'double', 'triple'][n - 1], first, birth);
                if (!twist && n === 2 && !deeper) this.trace('double', -first, birth);
            }
            if (deeper) this.trace('cascade', -first, birth + 0.16, deeper);
            this.at(birth, () => this.clearCrests(n, first, twist, deeper));
            // A cascade's later waves leap higher, and from the third on they turn in the air.
            const up = 0.12 * deeper;
            this.sendLeap(first, 0.9 + 0.12 * n + up, twist || deeper >= 2);
            if (n >= 2) this.at(this.time + 0.16, () => this.sendLeap(-first, 1.0 + 0.1 * n + up, false));
            if (n >= 3) this.at(this.time + 0.36, () => this.sendLeap(first, 1.35 + up, true));
        }
        if (b2b) this.backToBack(hx0, hz0, birth, first);
        this.counts.clears += 1;
    }

    /**
     * The second difficult clear in a row: a PAIR goes over together from both reaches, both
     * turning, under a rose ring from the board, and the lantern flares.
     */
    backToBack(x, z, at, side) {
        this.trace('b2b', side, at + 0.08);
        this.trace('b2b', -side, at + 0.19);
        this.at(at + 0.08, () => {
            this.light?.ring(x, z, this.time, 1.35, [ROSE[0] * 1.8, ROSE[1] * 1.5, ROSE[2] * 1.7], 22);
            this.sendLeap(side, 1.5, true);
            this.sendLeap(-side, 1.5, true);
            [-1, 1].forEach((bank) => this.breakWater(this.bankWater(bank, 0.48), {
                radius: 0.43, bearing: bank, sweep: bank * TAU * 0.88, lift: 2.3, curl: -bank, rgb: LOTUS_PINK,
            }));
            this.lanternFlare(0.8);
            this.swell('glow', 0.3);
        });
    }

    /**
     * A perfect clear, settled after the clear's last wave: the crown on the clear still playing,
     * never a second hush. Gold and then rose rings cross the whole pond, every lily blazes,
     * every koi takes fire, four more turn over in the air, the lantern flares and the dragon
     * rears again, higher.
     */
    crownClear(rows, player, screen) {
        const { light, school } = this;
        const { x, z } = this.clearHeart(rows, player, screen);
        const now = this.time;
        this.surge.crown(now);
        // Let the larger wave break first if this crown follows a quad.
        const bloom = now + (now < this.rearUntil ? 0.79 : 0.05);
        this.trace('crown', -1, bloom);
        this.trace('crown', 1, bloom + 0.13);
        this.plunge(x, z, {
            amp: 0.11, radius: 0.8, rate: 6, foam: 0.5,
        });
        // (Rose, not more gold: the quad's gold rings are still crossing the pond, and on top
        // of them another would burn to cream. The lantern answers in amber from the bank.)
        light.ring(x, z, now + 0.15, 1.35, [ROSE[0] * 1.6, ROSE[1] * 1.25, ROSE[2] * 1.5], 26);
        if (this.lily) this.wakeLilies(this.lily.count, 2.2);
        this.crownLilies();
        school?.shine(1.6);
        this.dragonUntil = Math.max(this.dragonUntil, now + DRAGON_VISIT);
        this.rearUntil = Math.max(this.rearUntil, now + DRAGON_REAR);
        this.rearHeight = 1.35;
        const first = this.counts.crowns % 2 ? 1 : -1;
        for (let k = 0; k < 4; k += 1) {
            this.at(now + 0.12 + k * 0.17, () => this.sendLeap(k % 2 ? first : -first, 1.5 + (k % 2) * 0.25, true));
        }
        this.lanternFlare(1);
        this.swell('glow', 0.45);
        this.swell('stir', 1);
        this.swell('gust', 0.5);
        this.swell('kick', 0.25);
        this.swell('flashLight', 0.1);
        this.counts.crowns += 1;
    }

    /** A twist that cleared nothing: one koi turns over at the surface, a rose swirl. */
    spinClear() {
        const { light } = this;
        const x = this.lastLockX;
        const z = this.lastLockZ;
        this.surge.spin(this.time);
        this.trace('spin', x < 0 ? -1 : 1);
        this.plunge(x, z, {
            amp: 0.05, radius: 0.3, rate: 11, foam: 0.3,
        });
        light.ring(x, z, this.time, 0.85, [ROSE[0] * 1.5, ROSE[1] * 1.3, ROSE[2] * 1.9], 9);
        this.breakWater(this.bankWater(x < 0 ? -1 : 1, 0.59), {
            radius: 0.38, bearing: 0, sweep: TAU * 1.3, lift: 1.45, curl: 1.4, rgb: LOTUS_PINK,
        });
        this.sendLeap(x < 0 ? -1 : 1, 0.7, true);
        this.swell('glow', 0.15);
        this.swell('stir', 0.3);
        this.counts.spins += 1;
    }

    /** The lantern flares, and its light crosses the pond. */
    lanternFlare(strength = 1) {
        const flame = this.light?.u.lantern.value;
        if (!flame || !this.light) return;
        this.light.ring(flame.x, flame.z + 0.6, this.time, 1.3 * strength, [1.6, 0.9, 0.34], 20);
        this.flashAt(flame.x, flame.z + 0.7, 2.2, 1.6 * strength, [1.0, 0.56, 0.2]);
    }

    /**
     * Send a koi over the water. When every free fish is already in the air or running up, the
     * leap waits and asks again (a few times) instead of being dropped.
     */
    sendLeap(side, power, twist, tries = 0) {
        const index = this.school?.leap({ side, power, twist }) ?? -1;
        if (index < 0 && side !== 0) return this.sendLeap(0, power, twist, tries);
        if (index >= 0) this.counts.leaps += 1;
        else if (this.school && tries < LEAP_TRIES) {
            this.at(this.time + LEAP_RETRY, () => this.sendLeap(0, power, twist, tries + 1));
        }
        return index;
    }

    /** The true combo changed (0 = the chain broke). */
    onCombo(combo) {
        const n = Math.max(0, Math.round(Number(combo) || 0));
        if (n === 0 && this.combo >= 4) this.exhale();
        if (n > this.combo && (n === 4 || (n >= DRAGON_CHAIN && this.combo < DRAGON_CHAIN))) {
            this.trace('chain', -1);
            this.trace('chain', 1, this.time + 0.2);
        }
        this.combo = n;
        this.school?.setChain(n);
    }

    /**
     * A long chain is over: one slow, wide breath of gold out from under the board and the
     * fireflies lift once more, then the ring fans out and the pond settles.
     */
    exhale() {
        if (!this.light) return;
        const heart = this.clearHeart(null, 0, null);
        this.trace('release', -1);
        this.trace('release', 1);
        const breath = [CHAIN_GOLD[0] * 1.3, CHAIN_GOLD[1] * 1.3, CHAIN_GOLD[2] * 1.3];
        this.light.ring(heart.x, heart.z, this.time, 0.9, breath, 26);
        this.swell('stir', 0.5);
    }

    /**
     * A new level: every lily opens, the fireflies rise, and the night steps one on round its
     * wheel (the maple turns leaf by leaf over the next few seconds).
     */
    levelUp(level, { silent = false } = {}) {
        this.level = Math.max(1, Math.min(9999, Math.round(Number(level) || 1)));
        if (silent) {
            this.moodPlace = turnToward(this.moodPlace, this.level, 1);
            return;
        }
        this.swell('glow', 0.5);
        this.swell('flashLight', 0.1);
        this.swell('stir', 1);
        this.swell('gust', 0.8);
        this.surge.levelUp(this.time);
        if (this.paper && !this.reducedMotion) this.paper.levelAt = this.time;
        if (this.lily) this.wakeLilies(this.lily.count, 1.1);
        this.lanternFlare(1);
    }

    /**
     * Where the pond stands on the wheel of nights: the level's eased place plus the slow drift
     * of the clock, one night every MOOD_DRIFT seconds, level or no level.
     */
    moodPhase() {
        return this.moodPlace + Math.max(0, this.time) / MOOD_DRIFT;
    }

    // ── Frame ───────────────────────────────────────────────────────────────────────────────

    /** One fixed step: the koi, the dragon, the spray, what they did to the water, the waves. */
    stepSimulation() {
        const {
            school, surface, dragon, spray,
        } = this;
        const now = (surface ? surface.simTime : this.time) + 1e-6;
        if (this.queue.length) {
            for (let i = 0; i < this.queue.length; i += 1) {
                const item = this.queue[i];
                if (item.time <= now) {
                    this.queue.splice(i, 1);
                    i -= 1;
                    item.fn();
                }
            }
        }
        let wakes = 0;
        if (school) {
            school.step(SIM_STEP);
            for (let i = 0; i < school.events.length; i += 1) this.onSchoolEvent(school.events[i]);
            wakes = school.writeWakes(this._wakes, SIM_STEP, WAKE_STRIDE);
        }
        if (this.drift) this.stepDrift();
        if (dragon) {
            // A long chain or a quad wakes it; a fever brings it up under the ring too, and as the
            // fever cools it sinks back slowly instead of on the lock that broke the chain.
            const called = this.combo >= DRAGON_CHAIN || now < this.dragonUntil ? 1 : 0;
            const wanted = Math.max(called, smooth(0.35, 0.85, this.heat.fever));
            const rear = now < this.rearUntil ? this.rearHeight : 0;
            dragon.step(SIM_STEP, now, wanted, Math.max(this.power, this.heat.fever), rear);
            if (dragon.presence > 0.05) wakes = this.writeDragonWakes(wakes);
        }
        spray?.step(SIM_STEP);
        if (surface) {
            // The moss-rain night has passing showers. Each drop uses the same wave field
            // as the fish; it dimples the moon and nudges leaves without lighting up the board.
            const shower = this._mood.drizzle;
            if (shower > 0 && now >= this.hushUntil && !this.reducedMotion) {
                const beat = Math.floor(now * 2.4);
                if (beat !== Math.floor((now - SIM_STEP) * 2.4)) {
                    const curtain = 0.61 + 0.38 * Math.sin(now * 0.16);
                    if (hash2(beat, 273) < shower * curtain) {
                        const z = -1.9 + hash2(beat, 95) * 4.2;
                        const width = Math.min(5.2, school.viewHalfAt(z) * 0.91);
                        const x = width * (0.42 + hash2(beat, 81) * 0.56) * (beat % 2 ? 1 : -1);
                        this.plunge(x, z, {
                            amp: 0.013, radius: 0.092, rate: 15, foam: 0.035, time: now,
                        });
                    }
                }
            }
            surface.setWakes(this._wakes, wakes);
            surface.stepOnce(this.renderer);
        }
        this.counts.steps += 1;
    }

    /**
     * What floats feels this step's air and water and moves: after the koi (it reads where they
     * swim) and the plunges of this step, before the waves.
     */
    stepDrift() {
        const { drift, school } = this;
        const { env } = drift;
        // (Everything here is read on the drift's own step clock, never the frame's, so the same
        // steps move what floats the same way however the frames fall.)
        const now = drift.time + SIM_STEP;
        const gust = this.swells.gust.valueAt(now);
        const warm = clamp01(this.surge.level.valueAt(now));
        // The breeze wanders slowly round the pond's long axis; a gust and warm play strengthen it.
        const bearing = 0.5 + Math.sin(now * 0.011) * 0.6 + Math.sin(now * 0.027 + 1.1) * 0.3;
        const breeze = 0.012 + gust * 0.09 + warm * 0.02;
        env.windX = Math.cos(bearing) * breeze;
        env.windZ = Math.sin(bearing) * breeze;
        env.stir = 1 + gust * 3 + warm * 1.2;
        // The hush before a four-line clear: the air dies.
        env.still = now < this.hushUntil ? this.hushDepth : 0;
        if (school) {
            // The chain's ring (and a fever's whirl) draws the water round the board.
            const radii = school.ringRadii(this._ringRadii || (this._ringRadii = { x: 0, z: 0 }));
            env.ringX = CHAIN_RING.x;
            env.ringZ = CHAIN_RING.z;
            env.ringRX = radii.x;
            env.ringRZ = radii.z;
            env.swirl = clamp01(Math.max(school.charge, school.rally));
        }
        drift.step(SIM_STEP);
        for (const i of drift.landings) {
            this.surface?.plunge(drift.x[i], drift.z[i], { amp: 0.0045, radius: 0.085, rate: 13 });
        }
    }

    /** Where the drift has carried what floats: into the pads', the leaves' and the lilies' buffers. */
    writeFloating() {
        const {
            drift, pads, floaters, lilies,
        } = this;
        if (!drift) return;
        if (pads) {
            drift.writePads(pads.live, PAD_LIVE_STRIDE);
            pads.commit();
        }
        if (floaters) {
            drift.writeLeaves(floaters.live, FLOATER_LIVE_STRIDE);
            floaters.commit();
        }
        if (lilies) drift.writeLilies(lilies.motion);
    }

    /** The dragon presses on the water where its back comes up, and leaves light all along. */
    writeDragonWakes(start) {
        const { dragon } = this;
        const out = this._wakes;
        let n = start;
        const stride = Math.max(1, Math.floor(dragon.segments / WAKE_EXTRA));
        for (let k = 0; k < WAKE_EXTRA && n < this.tier.koi + WAKE_EXTRA; k += 1) {
            const p = dragon.point(k * stride, this._p);
            const near = clamp01(1 - (-p[1] - 0.02) / 0.45);
            const o = n * WAKE_STRIDE;
            out[o] = p[0];
            out[o + 1] = p[2];
            out[o + 2] = near * near * 0.0011 * dragon.presence;
            out[o + 3] = 0.24;
            out[o + 4] = (k === 0 ? 0.028 : 0.01) * dragon.presence;
            out[o + 5] = k === 0 ? 0.2 : 0.15;
            n += 1;
            // Where an arch breaks the surface it throws a little spray.
            if (p[1] > -0.08 && this.spray && (this.counts.steps + k * 7) % 9 === 0) {
                this.spray.emit({
                    x: p[0], z: p[2], n: 2, out: [0.2, 0.9], up: [0.8, 2.0 + dragon.arch * 2], size: 0.065, rgb: [1.0, 0.86, 0.55],
                });
            }
        }
        return n;
    }

    /**
     * A koi broke the surface, fell back into it, or came up to kiss it. A kiss on something
     * floating mouths it: the leaf is tugged under and spun, the pad's rim dips, a few beads fly.
     */
    onSchoolEvent(event) {
        if (event.type === 'kiss') {
            const heading = this.school.heading[event.index] || 0;
            const took = this.drift ? this.drift.nibble(event.x, event.z, event.power, heading) : -1;
            // (Straight to the waves: a kiss is too small to shove what floats.)
            this.surface?.plunge(event.x, event.z, {
                amp: took >= 0 ? 0.0055 : 0.0035, radius: 0.07, rate: 15,
            });
            if (took >= 0) {
                this.counts.nibbles += 1;
                const share = this.spray ? this.spray.count / 640 : 0;
                this.spray?.emit({
                    x: event.x,
                    z: event.z,
                    n: Math.max(1, Math.round(5 * share)),
                    out: [0.05, 0.35],
                    up: [0.5, 1.2],
                    dirX: Math.cos(heading),
                    dirZ: Math.sin(heading),
                    lean: 0.3,
                    size: 0.035,
                    radius: 0.04,
                });
            }
            return;
        }
        const big = event.type === 'splash';
        this.plunge(event.x, event.z, {
            amp: (big ? 0.075 : 0.04) * event.power, radius: 0.24 + 0.14 * event.power, rate: big ? 7.5 : 10, foam: big ? 0.6 : 0.4,
        });
        this.light.ring(event.x, event.z, this.time, big ? 0.7 : 0.4, [
            CHAIN_GOLD[0] * 1.3, CHAIN_GOLD[1] * 1.3, CHAIN_GOLD[2] * 1.3,
        ], 5);
        const share = this.spray ? this.spray.count / 640 : 0;
        const heading = this.school.heading[event.index] || 0;
        this.spray?.emit({
            x: event.x,
            z: event.z,
            n: Math.round((big ? 34 : 22) * event.power * share),
            out: big ? [0.4, 2.2] : [0.3, 1.4],
            up: big ? [1.4, 3.6] : [1.6, 3.4],
            dirX: Math.cos(heading),
            dirZ: Math.sin(heading),
            lean: big ? 0.2 : 0.45,
            size: 0.08,
            radius: 0.16,
        });
        this.flashAt(event.x, event.z, 0.7 + 0.25 * event.power, big ? 0.3 : 0.2, MOONWHITE);
        this.counts.splashes += 1;
    }

    /** Ease the lilies toward what the chain and the last clears ask, and light their pools. */
    writeLilies(dt, snap = false) {
        const {
            lily, lilies, pools, flora,
        } = this;
        if (!lily || !lilies) return;
        // A chain opens them one by one: a gauge of how long it has run. A fever opens them all,
        // their hearts burning.
        const chainLit = this.combo >= 2 ? Math.min(lily.count, Math.ceil(((this.combo - 1) / (FULL_CHAIN - 1)) * lily.count)) : 0;
        const { fever } = this.heat;
        const feverLit = Math.ceil(smooth(0.3, 0.9, fever) * lily.count);
        for (let i = 0; i < lily.count; i += 1) {
            const awake = this.time < lily.until[i] || i < chainLit || i < feverLit;
            const breathing = this.reducedMotion ? 0 : Math.sin(this.time * 0.119 + i * 2.4) * 0.13;
            // Each flower catches the travelling wave of firefly light in turn.
            const visit = this.reducedMotion ? 0 : smooth(0.56, 1, Math.cos(this.time * 0.25 - i * 2.71));
            const target = awake ? 1 : Math.min(0.78, lily.rest[i] + breathing + visit * 0.25);
            lily.open[i] += (target - lily.open[i]) * (snap ? 1 : approach(target > lily.open[i] ? 2.4 : 0.5, dt));
            const floor = Math.max(i < chainLit ? 0.5 + this.power * 0.4 : 0, i < feverLit ? 0.3 + fever * 0.6 : 0);
            lily.heart[i] = Math.max(floor, lily.heart[i] * Math.exp(-dt / 2.4));
            const warm = i === this.runEndLily ? this.runEndWarmth : 0;
            lilies.openness[i] = lerp(lily.open[i], 1, warm);
            lilies.heart[i] = Math.max(lily.heart[i], warm * 1.28, visit * 0.34);
            // (Its pool of light goes where its pad has carried it.)
            const at = this.drift ? this.drift.lilyAt(i, this._lilyAt) : flora.lilies[i];
            const heart = lilies.heart[i];
            pools?.set(i, at.x, at.z, 0.8 + heart * 0.2, lilies.openness[i] * 0.047 + heart * 0.21, warm ? AMBER : LOTUS_PINK);
        }
    }

    update(sim, camera = this._camera) {
        const { light } = this;
        if (!light) return;
        const dt = Math.max(0, sim.delta || 0);
        this.time = sim.time;
        if (camera) this._camera = camera;
        const { renderer } = this;

        // ── How hot play runs: the school hears it before it swims this frame ──
        const sample = this.surge.sample(this.time);
        const H = this.heat;
        H.punch = sample.punch;
        H.level = sample.level;
        H.fever = sample.fever;
        H.stage = sample.stage;
        const { level, fever } = H;
        const motion = this.reducedMotion ? 0.35 : 1;
        this.school?.setSurge(level, fever, motion);

        // ── The fixed-step simulation ──
        const previous = renderer ? renderer.getRenderTarget() : null;
        this.accumulator += dt;
        const limit = this.capture ? Infinity : 5;
        let steps = 0;
        while (this.accumulator >= SIM_STEP - 1e-7 && steps < limit) {
            this.stepSimulation();
            this.accumulator -= SIM_STEP;
            steps += 1;
        }
        if (steps >= limit) this.accumulator = 0;

        // ── The charge ──
        const target = clamp01(this.combo / FULL_CHAIN);
        this.power += (target - this.power) * approach(target > this.power ? 2.2 : 0.8, dt);
        for (let k = 0; k < SWELL_KEYS.length; k += 1) {
            const key = SWELL_KEYS[k];
            this[key] = this.swells[key].valueAt(this.time);
        }
        // The hush: from cold the light sinks to HUSH_LEAST; the hotter play runs, the shallower.
        const hush = this.time < this.hushUntil ? 1 : 0;
        const held = hush * this.hushDepth;
        const flashGain = flashScale();
        const breathTarget = 1 - (1 - HUSH_LEAST) * held * flashGain;
        this.breath += (breathTarget - this.breath) * approach(hush ? 12 + 28 * this.hushDepth : 12, dt);
        if (dt === 0) this.breath = breathTarget;

        const { u } = light;
        light.update(this.time);
        this.updateRunEnd();
        // The gold in the water: the chain's charge (a fever without a chain lends it a little).
        u.power.value = Math.min(1, this.power + fever * 0.25);
        // What of the swell of light reaches what lies over the whole pond (the gold dust in the
        // water, the bloom, the mist): less the hotter play runs, so a long chain's light goes
        // into the koi, the lilies, the lantern and the fireflies, not into a haze over the bed.
        const haze = this.glow * (1 - 0.5 * level);
        this.haze = haze;
        u.glow.value = haze;
        u.breath.value = this.breath;
        // The garden answers the pace: the maple and the iris sway harder, leaves drift faster.
        if (this.maples) this.maples.gust.value = (1 + this.gust * 2.4 + this.power * 0.6 + level * 0.4) * motion;
        if (this.iris) this.iris.gust.value = (1 + this.gust * 2.2 + level * 0.3) * motion;
        // (What floats is moved by the drift, a step at a time: here it is handed to the GPU.)
        this.writeFloating();
        // The fireflies lift off the banks as play warms, and swarm alight in a fever.
        const gathering = this.reducedMotion ? 0 : smooth(-0.2, 0.84, Math.sin(this.time * 0.173 - 0.9));
        if (this.fireflies) {
            this.fireflies.gathering.value = gathering;
            const lift = this.stir + this.power * 0.3 + level * 0.3 + fever * 0.45 + H.punch * 0.15;
            this.fireflies.stir.value = Math.min(1, lift);
        }
        if (this.mist) this.mist.density.value = 0.82 + gathering * 0.93 - held * 0.6 + haze * 0.2;
        // The flame gutters a little, leaps with the pond and burns higher the hotter play runs.
        const flicker = this.lantern
            ? 1 + Math.sin(this.time * 11.3) * 0.035 + Math.sin(this.time * 4.7 + 1.3) * 0.05 + this.glow * 0.25
                + level * 0.15 + fever * 0.3 + H.punch * 0.12 + this.runEndWarmth * 0.17
            : 1;
        if (this.lantern) {
            this.lantern.flicker.value = flicker;
            u.lantern.value.w = LANTERN_REACH * (1 + level * 0.08 + fever * 0.22);
        }
        // The night: a new level's step is eased as a place on the wheel, never as colours, so
        // at rest the pond's light is a pure function of the clock.
        this.moodPlace = turnToward(this.moodPlace, this.level, approach(MOOD_TURN, dt));
        const mood = moodAt(this.moodPhase(), this._mood);
        light.setMood(mood, flicker);
        this.writeLilies(dt);
        if (this.flash && this.pools) {
            const { flash, lily } = this;
            const fade = Math.exp(-dt / 0.3);
            for (let i = 0; i < FLASH_POOLS; i += 1) {
                flash.strength[i] *= fade;
                this.pools.set(lily.count + i, flash.x[i], flash.z[i], flash.radius[i], flash.strength[i], flash.rgb, i * 3);
            }
        }
        this.paper?.update(
            this.time,
            this.pools,
            this.lily.count + FLASH_POOLS,
            this.aspect,
            this.reducedMotion,
            this.runEndAt !== null,
        );
        this.pools?.commit();
        this.spray?.commit();
        this.traces?.update(this.time, flashGain * (1 - 0.38 * level));
        if (this.surface) {
            this.surface.u.still.value = held;
            const wind = 0.91 + Math.sin(this.time * 0.093) * 0.16 + Math.sin(this.time * 0.23 + 0.4) * 0.08;
            this.surface.u.gust.value = mood.breeze * wind + this.gust * 0.8 + level * 0.35;
            this.surface.derive(renderer, this.time);
        }
        if (renderer) renderer.setRenderTarget(previous);
        if (this.school && this.koi) {
            this.school.writeLive(this.koi.live);
            this.koi.commit();
        }

        const post = this._post;
        post.flash = this.flashLight;
        // No more bloom for heat (it would haze the pond), and the iris closes as heat rises: the
        // gold and the koi's colours stay saturated and the night water stays dark.
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        post.thin = level * 0.45 + fever * 0.5;
        post.bloomBoost = haze * 0.25 + this.power * 0.15;
        post.exposure = 1 / (1 + haze * 0.22 + this.power * 0.14 + level * 0.12 + fever * 0.16);
        post.warm = clamp01(this.power * 0.6 + haze * 0.15 + fever * 0.15);
        for (let c = 0; c < 3; c += 1) {
            post.gradeMul[c] = mood.gradeMul[c];
            post.gradeLift[c] = mood.gradeLift[c];
        }
    }

    /** What the post stack reads each frame (a reused object). */
    getPostState() {
        return this._post;
    }

    getState() {
        const { school, lily } = this;
        let airborne = 0;
        let joined = 0;
        if (school) {
            for (let i = 0; i < school.count; i += 1) {
                if (school.airborne(i)) airborne += 1;
                if (school.joined[i] > 0.5) joined += 1;
            }
        }
        let open = 0;
        if (lily) for (let i = 0; i < lily.count; i += 1) if (lily.open[i] > 0.8) open += 1;
        return {
            quality: this.quality,
            time: this.time,
            combo: this.combo,
            power: this.power,
            glow: this.glow,
            breath: this.breath,
            hushDepth: this.hushDepth,
            heat: Math.round(this.heat.level * 1000) / 1000,
            fever: Math.round(this.heat.fever * 1000) / 1000,
            stage: this.heat.stage,
            level: this.level,
            // The night it stands in, the one it is turning toward, and how far it has turned.
            night: KOI_POND_MOODS[this._mood.from].name,
            nextNight: KOI_POND_MOODS[this._mood.to].name,
            nightMix: Math.round(this._mood.mix * 1000) / 1000,
            nightPhase: Math.round(this.moodPhase() * 1000) / 1000,
            counts: { ...this.counts },
            koi: school ? school.count : 0,
            airborne,
            joined,
            liliesOpen: open,
            lilies: lily ? lily.count : 0,
            lanternLilyWarmth: Math.round(this.runEndWarmth * 1000) / 1000,
            // What floats: fronts felt, things a koi mouthed, how far a pad swings and a leaf strays.
            floating: this.drift ? this.drift.state() : null,
            dragon: this.dragon ? this.dragon.presence : 0,
            drops: this.spray ? this.spray.alive : 0,
            waveSteps: this.surface ? this.surface.steps : 0,
            layoutLive: this.layoutLive,
            moon: this.light ? this.light.moonDirection.toArray().map((v) => Math.round(v * 1000) / 1000) : null,
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.scene?.remove(this.root);
        this.disposables.forEach((part) => {
            part.dispose?.();
            part.geometry?.dispose?.();
            part.material?.dispose?.();
        });
        this.surface?.dispose();
        this.light?.dispose();
        this.disposables = [];
        this.parts = {};
        this.surface = null;
        this.light = null;
        this.school = null;
        this.koi = null;
        this.pads = null;
        this.lilies = null;
        this.pools = null;
        this.spray = null;
        this.traces = null;
        this.paper = null;
        this.dragon = null;
        this.fireflies = null;
        this.mist = null;
        this.maples = null;
        this.floaters = null;
        this.drift = null;
        this.iris = null;
        this.lantern = null;
        this._camera = null;
    }
}

export { PARTS as KOI_POND_PARTS, DEG };
