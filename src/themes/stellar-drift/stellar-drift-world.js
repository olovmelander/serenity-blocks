/**
 * Stellar Drift — the world.
 *
 * Owns the shared uniforms, every scene part, the camera rig and the choreography. Shared by the
 * theme (stellar-drift-theme.js) and the playground effect
 * (src/playground/effects/stellar-drift.effect.js), so what is iterated there ships.
 *
 * A ringed giant fills the left of the frame, its weather running in bands, its rings sweeping
 * behind the card and throwing their shadow on its cloud tops; two moons stand far off on the
 * other side, one of ice that vents into the dark, one of rust; and the camera drifts in the
 * thin outer haze of the rings, among slow shards of ice. The board plays on it:
 *
 *   lock     a comet of the piece's colour leaves the card and falls into the rings: a white-hot
 *            impact, the ringlet it lands on lit along its orbit, a splash of ice chips and a
 *            density wave that brightens and thins the rings as it runs out, wound into a
 *            spiral by their own turning. A hard drop forks into two rails and two fans of ice.
 *   clear    the rings chime: light runs out through the whole system, one front per line, and
 *            every cleared row is written round the giant as a hairline of light with a
 *            white-hot head; lightning branches under the night side's cloud.
 *   combo    the rings are the chain: every step raises their hum in the chain's colour,
 *            two arcs race round the rings at 3, a fan of ice lights up at 5 and waves
 *            spread across the outer haze at 8. Breaking a long chain releases one slow sweep.
 *   cascade  a segmented echo returns from the outer ring and the far star cluster flares.
 *   four     a storm of bolides strikes the cloud tops (fireball, shock, embers, a dark scar
 *            the wind shears), the icy moon vents, a corona of light leaves the giant and the
 *            whole ring system rings four times over.
 *   twist   a cyclone is spun into the cloud bands, its arms lit, and a two-armed spiral of
 *            light winds round through the rings.
 *   b2b      the rings' outer strand blazes, braided and knotted with light; a streak of them
 *            keeps it smouldering, and each one blazes brighter.
 *   perfect  the crown on the clear still playing (it settles a beat after it): every ringlet
 *            gilded, a gold surge round the rings, a second shell inside the first, the strand
 *            ablaze in gold and the icy moon venting at full. The sun sets behind the giant
 *            and reappears through the corona.
 *   level    the hour turns: the picture moves one palette round its wheel of six (the giant's
 *            bands take the new colours one by one, like weather), and the sun moves with it.
 *   time     by itself, with no level change, the picture drifts round the same wheel: one
 *            palette every PALETTE_STEP seconds. The two simply add.
 *
 * Nothing pops or restarts under fast play: two surges and two shells can run at once, a second
 * cyclone or blaze of the strand feeds the one still burning, every pool gives up its dimmest
 * event first, and a cascade's waves each ring deeper than the last. And the giant keeps the
 * memory of play (src/themes/shared/gameplay-surge.js): as the hands quicken its bands stream
 * faster, the rings hum and their spokes stand out, lightning breaks into many cells over the
 * night side and meteors begin to fall; in a fever its ovals wind tight and burn in their
 * hearts, the air along its limb burns as a plasma corona, the icy moon's jets climb, the ice
 * streams past and the camera leans in. When the hands rest it all breathes back to calm.
 *
 * Everything is a function of the world clock and event timestamps (nothing is created at event
 * time), so seek(t) plus a fixed-step replay reproduces any frame.
 */

import * as THREE from 'three/webgpu';
import {
    BOLT_SLOTS,
    CHIME_LIVE,
    CHIME_SLOTS,
    COMET_CROSS,
    COMET_FIRST,
    COMET_PATHS,
    COMET_PERIOD,
    DEG,
    ECLIPSE,
    ECLIPSE_LIFE,
    EVENT_ROWS,
    GIANT,
    HALO_LIFE,
    JET_LIFE,
    JET_SLOTS,
    METEOR_SLOTS,
    MOTE_FLIGHT,
    NIGHTFALL_HOLD,
    PALETTES,
    PALETTE_KEYS,
    RINGS,
    RIPPLE_LIFE,
    RIPPLE_SLOTS,
    SHOCK_LIFE,
    STRIKE_LIFE,
    STRIKE_SLOTS,
    SUN_RADIUS,
    SURGE_LIFE,
    SURGE_SPEED,
    TAU,
    approach,
    chainHeat,
    bakeBandColors,
    bakeBandMeta,
    bakeFbm,
    bakeLattice,
    bakeMoon,
    bakeRingProfile,
    bandPlace,
    clamp01,
    eclipseAt,
    createBandBlurTexture,
    createBandColorTexture,
    createBandMetaTexture,
    createFbmTextureSteps,
    createLatticeTexture,
    createMoonTexture,
    createRingTexture,
    createStellarDriftUniforms,
    giantAnchors,
    innerMoonAt,
    INNER_MOON,
    lerp,
    mulberry32,
    outbreakAt,
    paletteAt,
    paletteName,
    palettePhase,
    palettePlace,
    pieceColor,
    ringOmega,
    ringTau,
    rowLatitude,
    smooth,
    sunDirection,
} from './stellar-drift-tsl.js';
import { WORLD_SEED } from './stellar-drift-bake.js';
import { MOON_SIZES, moonSeed } from './stellar-drift-moon-bake.js';
import { tierFor } from './stellar-drift-quality.js';
import { EventPool } from './stellar-drift-pool.js';
import { createSpace } from './stellar-drift-space.js';
import {
    createHeads, createIce, createMeteors, createSparks,
} from './stellar-drift-fx.js';
import {
    BOARD_GRID, PLAYER_SLOTS, boardFor, boardPoint, fallbackLayout,
} from './stellar-drift-composition.js';
import { prefersReducedFlashing } from '../../utils/photosensitivity.js';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { drainSteps } from '../shared/build-steps.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';

/** The rest camera: a long lens, so the giant keeps its roundness off-centre. */
export const REST_RIG = Object.freeze({
    /** Horizontal field of view the rig holds; the vertical one follows the aspect, clamped. */
    hFov: 52,
    minFov: 26,
    maxFov: 60,
    near: 0.004,
    far: 90,
});

/** Vertical field of view (degrees) for an aspect ratio. */
export function fovForAspect(aspect) {
    const a = Math.max(0.2, Number.isFinite(aspect) ? aspect : 16 / 9);
    const v = (2 * Math.atan(Math.tan((REST_RIG.hFov * DEG) / 2) / a)) / DEG;
    return Math.max(REST_RIG.minFov, Math.min(REST_RIG.maxFov, v));
}

/** The giant's own turn, radians per second (one turn in about nineteen minutes). */
export const SPIN_RATE = TAU / 1150;
/** How fast the level's place on the wheel is taken up (1/s). */
const PLACE_RATE = 0.42;
/** Seconds the rings' flare after a clear takes to fade to 1/e. */
const SURGE_FADE = 2.6;
/** Seconds the icy moon's great vent after a four-line clear takes to fade to 1/e. */
const VENT_FADE = 7;
/** The moon's vents at rest. */
const VENT_REST = 0.22;
/** Seconds between two of the giant's own lightning storms' chances, and of its own meteors. */
const BOLT_TICK = 0.31;
const METEOR_PERIOD = 12.5;
/** How long a bolt's light lasts. */
const BOLT_LIFE = 0.62;
/** The gold a perfect clear gilds the giant with (scene-linear). */
const GOLD = Object.freeze([1.0, 0.5, 0.08]);
/** Below this a fed flourish (a cyclone, the strand) is out: the next one starts afresh. */
const FLOURISH_OUT = 0.06;

const PARTS = ['space', 'boulders', 'shards', 'heroes', 'motes', 'sparks', 'meteors', 'heads'];
const COMBO_MILESTONES = [3, 5, 8];
const MAX_TIMED_MOMENTS = RIPPLE_SLOTS + METEOR_SLOTS;
/** The flourishes (stellar-drift-core.js) and what each milestone of a chain plays. */
const FLOURISH_KINDS = ['cyclone', 'surge', 'crown', 'strand', 'shock'];
/** The flourishes that travel (two of each may be in flight), and those that are fed. */
const LANED = ['surge', 'shock'];
const MILESTONE_SURGES = [
    { power: 0.75, tall: 0.25 },
    { power: 1.0, tall: 0.6 },
    { power: 1.4, tall: 1.2 },
];

/** A flourish at rest: born long ago. */
const idleFlourish = () => ({
    birth: -1e6, lastHit: -1e6, power: 0, rgb: [1, 1, 1], lon: 0, lat: 0, dir: 1, tall: 0, seed: 0,
});

/** A fed light's tail eased to nothing, so it never steps out. */
const tail = (v) => v * smooth(0.008, 0.05, v);

/** What a chime still has to show at a time: a spiral lingers, a run of fronts passes. */
const chimeLeft = (item, time) => {
    const age = time - item.birth;
    if (age < 0) return item.strength * 2;
    return item.strength * Math.exp(-age * (item.arms > 0 ? 0.55 : 1.1));
};

export class StellarDriftWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]
     * @param {boolean} [params.capture=false]  deterministic captures: no wall-clock anywhere
     * @param {number} [params.seed]
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, seed = WORLD_SEED,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.seed = seed;
        this.root = new THREE.Group();
        this.root.name = 'StellarDrift';
        this.parts = {};
        this.disposables = [];
        this.textures = [];
        this.u = null;
        this.ice = null;
        this.sparks = null;
        this.meteors = null;
        this.heads = null;
        /**
         * The flourishes in play. Surges and shells travel: two of each may be in flight, and a
         * new one takes the place of the one with least light left (`lanes`), never one still
         * bright. A second cyclone or blaze of the strand feeds the one still burning (their light
         * is a Swell). `flourish` names the newest of each kind.
         */
        this.lanes = {
            surge: [idleFlourish(), idleFlourish()],
            shock: [idleFlourish(), idleFlourish()],
        };
        this.flourish = {
            cyclone: idleFlourish(), surge: this.lanes.surge[0], strand: idleFlourish(), shock: this.lanes.shock[0],
        };
        this.cycloneLight = new Swell({
            attack: 0.45, release: 2.6, ceiling: 1.5, knee: 1.0,
        });
        this.strandLight = new Swell({
            attack: 0.12, release: 1.4, ceiling: 2.0, knee: 1.3,
        });
        /** A perfect clear's gold in every ringlet: it lingers, then lets go slowly. */
        this.gilt = new Swell({
            attack: 0.15, release: 3.2, ceiling: 1.0, knee: 0.75,
        });
        /** How deep a cascade runs, as the rings carry it: each wave stirs them harder. */
        this.depth = new Swell({ release: 1.6, ceiling: 1.5, knee: 1.0 });
        /**
         * How hot play runs (src/themes/shared/gameplay-surge.js), and its reading this frame:
         * `warm` and `hot` are the level eased into the acts the giant stages (0 under casual
         * play, so at rest and at a gentle pace it looks as it always has).
         */
        this.drive = new GameplaySurge();
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0, warm: 0, hot: 0,
        };
        /** How many of each kind have been played since the session began. */
        this.flourishes = Object.fromEntries(FLOURISH_KINDS.map((kind) => [kind, 0]));
        this.chains = Array.from({ length: PLAYER_SLOTS }, () => ({ player: null, combo: 0, milestone: 0 }));
        this.ringProfile = null;
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        /** Game over's nightfall: how far it has fallen (0..1) and until when it holds. */
        this.nightfall = { level: 0, until: -1e6 };
        this._sunHour = [0, 0, 1];
        this._ecl = { w: 0, rho: 1.2, psi: 0 };
        /** The giant on screen (fractions, y down), and its radius in screen heights. */
        this.heart = { x: 0.2, y: 0.47 };
        this.heartRadius = 0.26;
        this.anchors = giantAnchors(this.aspect);
        /** The camera's distance from the giant's centre (radii). */
        this.distance = 5;
        this._camera = null;
        this._rest = new THREE.PerspectiveCamera(30, 16 / 9, REST_RIG.near, REST_RIG.far);
        this._iceRest = new THREE.Vector4();
        this._rustRest = new THREE.Vector4();
        this._home = new THREE.Vector3(0, 1, 5);
        this._right = new THREE.Vector3(1, 0, 0);
        this._up = new THREE.Vector3(0, 1, 0);
        this._fwd = new THREE.Vector3(0, 0, -1);
        this._a = new THREE.Vector3();
        this._b = new THREE.Vector3();
        this._c = new THREE.Vector3();
        this._ray = new THREE.Vector3();
        this._m = new THREE.Matrix4();
        this._n = new THREE.Matrix4();
        this._q = new THREE.Quaternion();
        this._lean = new THREE.Quaternion();
        this._euler = new THREE.Euler();
        this._point = { x: 0.5, y: 0.5 };
        this._site = {
            x: 1.8, z: 0, r: 1.8, seen: true,
        };
        this._sun = [0, 0, 1];
        this._palette = {};
        this._shine = [0, 0, 0];
        this._accent = [0.4, 0.9, 1.0];
        this._accentTarget = [0.4, 0.9, 1.0];
        this._lastColor = [0.4, 0.9, 1.0];
        this._post = {
            heart: this.heart,
            heartRadius: 0.26,
            flash: 0,
            kick: 0,
            bloomBoost: 0,
            thin: 0,
            exposure: 1,
        };
        // Each pool gives up the event with least light left (its stain, its fronts, its trail, its
        // scar) when it is full: under fast play a bright one is never cut for a new one.
        this.ripples = new EventPool(RIPPLE_SLOTS, RIPPLE_LIFE, () => ({
            x: 0, z: 0, strength: 0, rgb: [1, 1, 1], omega: 0,
        }), 1 / 0.12);
        this.chimes = new EventPool(CHIME_SLOTS, CHIME_LIVE, () => ({
            strength: 0, fronts: 1, arms: 0, echo: 0, rgb: [1, 1, 1],
        }), chimeLeft);
        this.jets = new EventPool(JET_SLOTS, JET_LIFE, () => ({
            lat: 0, strength: 0, lon: 0, rgb: [1, 1, 1],
        }), 1 / 0.45);
        this.strikes = new EventPool(STRIKE_SLOTS, STRIKE_LIFE, () => ({
            lon: 0, lat: 0, strength: 0, bearing: 0, rgb: [1, 1, 1],
        }), 11);
        this.bolts = new EventPool(BOLT_SLOTS, BOLT_LIFE, () => ({
            lon: 0, lat: 0, strength: 0, size: 0.05, seed: 0,
        }), 0.25);
        this.resetState(0);
    }

    /** Everything the choreography remembers. */
    resetState(time) {
        this.time = time;
        this.combo = 0;
        this.level = 1;
        /** The level's place on the wheel (level − 1), eased when a level changes. */
        this.levelPlace = 0;
        this.place = palettePlace(0, time);
        this.surge = 0;
        this.crown = 0;
        this.hum = 0;
        this.vent = 0;
        this.flash = 0;
        this.kick = 0;
        this.glow = 0;
        /** Back-to-back clears in a row, and the smoulder a streak of them keeps in the strand. */
        this.b2bStreak = 0;
        this.strandHold = 0;
        this.drive.reset();
        Object.assign(this.heat, {
            punch: 0, level: 0, fever: 0, stage: 0, warm: 0, hot: 0,
        });
        this.gilt.reset();
        this.depth.reset();
        /** A perfect clear's eclipse (its birth), a chain's crown in the haze, the comet in the sky. */
        this.eclipseBirth = -1e6;
        this.halo = { birth: -1e6, power: 0, rgb: [1, 1, 1] };
        this.comet = {
            birth: -1e6, path: 0, power: 0, seed: 0,
        };
        this.cometTick = Math.floor((time - COMET_FIRST) / COMET_PERIOD);
        this._post.flash = 0;
        this._post.kick = 0;
        this._post.bloomBoost = 0;
        this._post.exposure = 1;
        /** Timed moments still ahead: a mote's landing, a meteor's strike. */
        this.queue = [];
        this.counts = {
            locks: 0,
            clears: 0,
            quads: 0,
            twists: 0,
            perfects: 0,
            b2b: 0,
            milestones: 0,
            cascades: 0,
            meteors: 0,
            bolts: 0,
        };
        // The slow clocks are functions of the world clock until gameplay bends them.
        const motion = this.reducedMotion ? 0.3 : 1;
        this.spin = time * SPIN_RATE * motion;
        this.flow = (time / GIANT.flowCycle) * motion;
        this.flutter = time * 0.6 * motion;
        this.boltTick = Math.floor(time / BOLT_TICK);
        /** The giant's own meteors: a phase that runs faster the hotter play runs. */
        this.meteorPhase = time / METEOR_PERIOD;
        this.meteorTick = Math.floor(this.meteorPhase);
        /** The ice's own drift clock (it streams past faster in hot play). */
        this.iceClock = time * motion;
        this.ripples?.reset();
        this.chimes?.reset();
        this.jets?.reset();
        this.strikes?.reset();
        this.bolts?.reset();
        this.sparks?.reset();
        this.meteors?.reset();
        this.retireFlourishes();
        this.chains.forEach((chain) => {
            chain.player = null;
            chain.combo = 0;
            chain.milestone = 0;
        });
        for (let c = 0; c < 3; c++) {
            const base = [0.4, 0.9, 1.0][c];
            this._lastColor[c] = base;
            this._accentTarget[c] = base;
            this._accent[c] = base;
        }
    }

    build() {
        return drainSteps(this.buildSteps());
    }

    /**
     * The build as steps, a few parts to a step (the theme breathes between them:
     * shared/build-steps.js), the same work in the same order from the same draws. Built in one
     * task, it held the first-visit switch's worst frame at ~34 ms (2026-10-31).
     */
    * buildSteps() {
        const { tier } = this;
        const lattice = createLatticeTexture(bakeLattice(this.seed + 11));
        // A first visit derives the fBm's mip chain a slice to a step.
        const fbm = yield* createFbmTextureSteps(bakeFbm(this.seed + 23, tier.fbmSize, tier.fbmOctaves), tier.fbmSize);
        yield 'fbm';
        this.ringProfile = bakeRingProfile(tier.ringSize, this.seed + 37);
        const rings = createRingTexture(this.ringProfile);
        const meta = bakeBandMeta(512, this.seed + 41);
        const colors = bakeBandColors(meta, PALETTES);
        this.bandMeta = meta;
        const bandMeta = createBandMetaTexture(meta);
        const bands = createBandColorTexture(colors);
        const bandsFar = createBandBlurTexture(colors);
        const iceMap = bakeMoon('ice', tier.moonSize, moonSeed(this.seed));
        const rustMap = bakeMoon('rust', MOON_SIZES.rust, moonSeed(this.seed));
        const moonIce = createMoonTexture(iceMap, 'stellar-drift-moon-ice');
        const moonRust = createMoonTexture(rustMap, 'stellar-drift-moon-rust');
        this.textures.push(lattice, fbm, rings, bandMeta, bands, bandsFar, moonIce, moonRust);
        this.noiseTexture = fbm;
        const u = createStellarDriftUniforms({
            lattice, fbm, rings, bandMeta, bands, bandsFar, moonIce, moonRust,
        }, {
            fbmSize: tier.fbmSize,
            ringSize: tier.ringSize,
            bandSize: meta.size,
            moonIceSize: iceMap.width,
            moonRustSize: rustMap.width,
        });
        this.u = u;

        this.addPart('space', createSpace(u, tier));
        yield 'space';
        this.ice = createIce(u, tier.ice, this.seed + 53, { detail: tier.rockDetail });
        this.addPart('boulders', this.ice.boulders);
        this.addPart('shards', this.ice.shards);
        this.addPart('heroes', this.ice.heroes);
        this.addPart('motes', this.ice.motes);
        this.sparks = createSparks(u, tier.sparks);
        this.addPart('sparks', this.sparks);
        this.meteors = createMeteors(u);
        this.addPart('meteors', this.meteors);
        this.heads = createHeads(u, this.meteors);
        this.addPart('heads', this.heads);
        yield 'ice and fx';

        this.resetState(this.time);
        this.compose();
        this.applyPalette();
        this.scene.add(this.root);
        return this;
    }

    addPart(name, part) {
        this.parts[name] = part;
        this.root.add(part.mesh);
        this.disposables.push(part);
    }

    /** Draw only the named parts (captures, bisecting a look). `ice` names all four classes of rock. */
    showOnlyParts(names) {
        const keep = new Set(names);
        if (keep.has('ice')) ['boulders', 'shards', 'heroes', 'motes'].forEach((name) => keep.add(name));
        Object.keys(this.parts).forEach((name) => {
            this.parts[name].mesh.visible = keep.has(name);
        });
    }

    setViewport(bufferWidth, bufferHeight, aspect) {
        if (this.u && bufferWidth > 0 && bufferHeight > 0) this.u.viewport.value.set(bufferWidth, bufferHeight);
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) {
            this.aspect = aspect;
            this.compose();
        }
        if (!this.layoutLive) this.layout = fallbackLayout(this.aspect * 1000, 1000);
        this.updatePixelAngle();
    }

    /**
     * The live board / card / HUD rects (screen fractions), or null when no board is on screen:
     * events then aim at where the solo board would be.
     */
    setLayout(rects, aspect) {
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) {
            this.aspect = aspect;
            this.compose();
            this.updatePixelAngle();
        }
        this.layoutLive = Boolean(rects);
        this.layout = rects || fallbackLayout(this.aspect * 1000, 1000);
    }

    setReducedMotion(reduced) {
        const entering = reduced === true && !this.reducedMotion;
        this.reducedMotion = reduced === true;
        if (this.reducedMotion) {
            this.flash = 0;
            this.kick = 0;
            this._post.flash = 0;
            this._post.kick = 0;
        }
        if (entering) {
            // These pools retain their launch speed. Retire them when the preference changes.
            this.meteors?.reset();
            this.sparks?.reset();
            this.retireFlourishes();
            this.bolts.reset();
            this.eclipseBirth = -1e6;
            this.halo.power = 0;
            this.queue.length = 0;
        }
    }

    /** Jump the clock (captures): drops every event in flight. */
    seek(time) {
        this.resetState(Math.max(0, time));
        this.nightfall.level = 0;
        this.nightfall.until = -1e6;
        // A seek can start inside a crossing, after the beat that launched it.
        const birth = COMET_FIRST + this.cometTick * COMET_PERIOD;
        if (this.cometTick >= 0 && this.time - birth < COMET_CROSS) {
            this.cometAt(birth, 0.62, 0xc0 + this.cometTick);
        }
        this.applyPalette();
    }

    /** A new run: the giant at rest again (it keeps turning, and the hour keeps its place). */
    resetSession() {
        const {
            time, spin, flow, flutter, levelPlace, boltTick, meteorTick, meteorPhase, iceClock, comet, cometTick,
        } = this;
        this.resetState(time);
        // The wheel eases back to the first level's place; it does not jump. A comet in the sky
        // finishes its crossing, and nightfall (game over) keeps falling: the menu after a run shows it.
        Object.assign(this, {
            spin, flow, flutter, levelPlace, boltTick, meteorTick, meteorPhase, iceClock, comet, cometTick,
        });
    }

    /** A run ended: nightfall over the giant (it lifts by itself, or when the next run starts). */
    onGameOver() {
        if (!this.u) return;
        this.nightfall.until = this.time + NIGHTFALL_HOLD;
        // The run's level ends with it (the wheel eases back under the night): a next run straight
        // from the result screen counts its levels from one again, each a new hour and a comet.
        this.level = 1;
    }

    /** A run starts: the hour comes back at once (nightfall lifts over a second or two). */
    onSessionStart() {
        this.nightfall.until = Math.min(this.nightfall.until, this.time);
    }

    /** Nothing here is layered; kept so the theme and the playground bind every world alike. */
    bindCamera(camera) {
        this._camera = camera;
    }

    updatePixelAngle() {
        if (!this.u) return;
        const height = Math.max(1, this.u.viewport.value.y);
        this.u.pixelAngle.value = (2 * Math.tan((fovForAspect(this.aspect) * DEG) / 2)) / height;
    }

    // ── The giant's place in the frame ──────────────────────────────────────────

    /** The rest camera for the current aspect (what the composition is measured in). */
    restCamera() {
        const cam = this._rest;
        cam.fov = fovForAspect(this.aspect);
        cam.aspect = this.aspect;
        cam.near = REST_RIG.near;
        cam.far = REST_RIG.far;
        cam.updateProjectionMatrix();
        cam.position.copy(this._home);
        cam.quaternion.copy(this._q);
        cam.updateMatrixWorld();
        return cam;
    }

    /**
     * Stand the camera where the composition wants the giant for this aspect: at the distance
     * that gives it its size, at its height over the ring plane, turned so the giant's centre
     * falls on its anchor and its axis leans as asked. Then hang the moons.
     */
    compose() {
        const { u } = this;
        const a = giantAnchors(this.aspect);
        this.anchors = a;
        const tanV = Math.tan((fovForAspect(this.aspect) * DEG) / 2);
        const tanH = tanV * this.aspect;
        this.distance = 1 / Math.sin(Math.atan(a.radius * 2 * tanV));
        this._home.set(0, Math.sin(a.elevation), Math.cos(a.elevation)).multiplyScalar(this.distance);

        // The way to the giant in the world, and the world's "up" as the frame should see it there.
        const toGiant = this._a.copy(this._home).normalize().negate();
        const upW = this._b.set(0, 1, 0).addScaledVector(toGiant, -toGiant.y).normalize()
            .applyAxisAngle(toGiant, a.roll);
        const sideW = this._c.copy(toGiant).cross(upW).normalize();
        this._m.makeBasis(toGiant, upW, sideW);
        // The same three in the camera's own frame, for the pixel the giant is asked to stand on.
        const dc = new THREE.Vector3((a.x * 2 - 1) * tanH, (1 - a.y * 2) * tanV, -1).normalize();
        const upC = new THREE.Vector3(0, 1, 0).addScaledVector(dc, -dc.y).normalize();
        const sideC = new THREE.Vector3().copy(dc).cross(upC).normalize();
        this._n.makeBasis(dc, upC, sideC).transpose();
        this._m.multiply(this._n);
        this._q.setFromRotationMatrix(this._m);
        this._right.set(1, 0, 0).applyQuaternion(this._q);
        this._up.set(0, 1, 0).applyQuaternion(this._q);
        this._fwd.set(0, 0, -1).applyQuaternion(this._q);
        this.heart.x = a.x;
        this.heart.y = a.y;
        this.heartRadius = a.radius;
        if (!u) return;

        u.skyRight.value.copy(this._right);
        u.skyUp.value.copy(this._up);
        u.skyFwd.value.copy(this._fwd);
        u.skyScale.value = 1 / (2 * tanV);
        // The nebula's bank runs from the far side of the card (where the moons are) down
        // toward the giant; on an upright phone from below the card up to the giant.
        const m0 = a.moons[0];
        const half = this.aspect * 0.5;
        if (this.aspect >= 0.95) {
            u.skyBank.value.set((m0.x - 0.5) * this.aspect - 0.05, 0.5 - m0.y - 0.16, -half * 0.42, -0.34);
        } else {
            u.skyBank.value.set(half * 0.5, -0.36, -half * 0.4, 0.3);
        }
        const cam = this.restCamera();
        const moons = [u.moonA, u.moonB];
        for (let i = 0; i < 2; i++) {
            const m = a.moons[i];
            const dist = this.distance * (0.95 + m.depth);
            this._ray.set(m.x * 2 - 1, 1 - m.y * 2, 0.5).unproject(cam).sub(this._home).normalize();
            const along = this._ray.dot(this._fwd);
            const radius = (dist * along) * m.radius * 2 * tanV;
            moons[i].value.set(
                this._home.x + this._ray.x * dist,
                this._home.y + this._ray.y * dist,
                this._home.z + this._ray.z * dist,
                radius,
            );
        }
        // The icy moon vents away from the sun's side of the frame, a little toward the camera.
        this._iceRest.copy(u.moonA.value);
        this._rustRest.copy(u.moonB.value);
        u.plumeDir.value.copy(this._up).multiplyScalar(-0.86).addScaledVector(this._right, 0.34)
            .addScaledVector(this._fwd, -0.36)
            .normalize();
        this.ice?.setFrame(this._home, this._right, this._up, this._fwd, this.distance, tanV, this.aspect);
    }

    // ── Camera ──────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        const t = sim.time;
        // The staged gameplay is flushed between this and update(): it must carry this frame's time.
        this.time = t;
        const calm = this.reducedMotion ? 0 : 1;
        // An impact kicks the lens (riding on the punch of play, so rapid locks hold it rather
        // than flicker it), and hot play leans the camera in toward the giant, a degree at most.
        const { punch, hot, fever } = this.heat;
        const lean = hot * 0.3 + fever * 0.7;
        const fov = fovForAspect(this.aspect) - (this.kick + punch * 0.25) * 0.35 * calm - lean * calm;
        if (camera.fov !== fov || camera.near !== REST_RIG.near || camera.far !== REST_RIG.far) {
            camera.fov = fov;
            camera.near = REST_RIG.near;
            camera.far = REST_RIG.far;
            camera.updateProjectionMatrix();
        }
        // Adrift: the view breathes by a fraction of a degree, and the pointer leans it, so the
        // near ice slides across the giant and the giant against the sky.
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        const swayX = (Math.sin(t * 0.057) * 0.012 + Math.sin(t * 0.026 + 1.3) * 0.008) * calm;
        const swayY = (Math.sin(t * 0.041 + 0.7) * 0.009 + Math.sin(t * 0.018) * 0.006) * calm;
        camera.position.copy(this._home)
            .addScaledVector(this._right, swayX + px * 0.05)
            .addScaledVector(this._up, swayY - py * 0.03);
        const yaw = (Math.sin(t * 0.034 + 2.1) * 0.004 - px * 0.011) * calm;
        const pitch = (Math.sin(t * 0.027) * 0.003 + py * 0.007) * calm;
        this._lean.setFromEuler(this._euler.set(pitch, yaw, Math.sin(t * 0.021) * 0.004 * calm, 'YXZ'));
        camera.quaternion.copy(this._q).multiply(this._lean);
        // The shared breath (shared/camera-breath.js) on top of the lean above, turning the
        // view only (the rig is turned, not aimed at the giant): off under reduced motion.
        applyCameraBreath(camera, t, { scale: this.reducedMotion ? 0 : 1 });
        camera.updateMatrixWorld();
        this._camera = camera;
    }

    /** The view ray through a screen point (fractions, y down), from the live camera. */
    screenRay(sx, sy, out = this._ray) {
        const camera = this._camera || this.restCamera();
        return out.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    }

    /** True when the giant stands between the camera and a point `t` along a ray. */
    hidden(origin, ray, t) {
        const b = origin.dot(ray);
        const disc = b * b - (origin.lengthSq() - 1);
        if (disc <= 0 || -b <= 0) return false;
        return -b - Math.sqrt(disc) < t;
    }

    // ── Gameplay ────────────────────────────────────────────────────────────────

    /**
     * Where in the rings a lock lands. The rings straight behind a piece are behind the card, so
     * the board is laid over the arc of the rings that shows, the near one that sweeps in front
     * of the giant: the piece's column (`u`, 0..1) chooses the bearing along that arc, left to
     * right as on the board, and its row how far out from the giant, the floor outermost (which
     * is lowest on screen).
     */
    pickRingSite(u, row, salt = 0, out = this._site) {
        const origin = (this._camera || this.restCamera()).position;
        const rand = mulberry32(0x9e37 + (this.counts.locks + 1) * 2654435761 + salt * 977);
        // The bearing of the camera from the giant is the arc's nearest point; the card hides
        // the arc further round to the right than to the left.
        const bearing = Math.atan2(origin.x, origin.z) + lerp(-0.7, 0.6, clamp01(u)) + (rand() - 0.5) * 0.06;
        const depth = clamp01(row / (BOARD_GRID.rows - 1));
        let r = lerp(RINGS.bInner + 0.07, RINGS.aOuter - 0.04, depth);
        // Keep it on ice that can carry the light: step off a gap or the division.
        for (let i = 0; i < 5 && ringTau(this.ringProfile, r) < 0.35; i++) r += (rand() - 0.35) * 0.08;
        r = Math.max(RINGS.bInner + 0.04, Math.min(RINGS.aOuter - 0.03, r));
        out.x = Math.sin(bearing) * r;
        out.z = Math.cos(bearing) * r;
        out.r = r;
        return out;
    }

    /** The board row/column of an event as a screen point (fractions, y down). */
    eventPoint(c, row) {
        if (c.screen) {
            this._point.x = c.screen.x;
            this._point.y = c.screen.y;
            return this._point;
        }
        const board = boardFor(this.layout, c.player) || fallbackLayout(this.aspect * 1000, 1000).boards[0];
        return boardPoint(board, c.u ?? 0.5, row, this._point);
    }

    /** The longitude (sky frame) of the giant's limb on the card's side: where a jet starts. */
    jetStart() {
        const camera = this._camera || this.restCamera();
        const toCam = this._a.copy(camera.position).normalize();
        const p = this._b.copy(this._right).multiplyScalar(0.92).addScaledVector(toCam, 0.39);
        return Math.atan2(p.z, p.x);
    }

    schedule(time, kind, data = null) {
        // A burst cannot leave unbounded delayed work behind. When the queue is full the moment
        // due soonest is played now, at its own time (every pool takes a birth ahead of the
        // clock): a meteor in flight still strikes, a mote still splashes. Nothing is dropped.
        const { queue } = this;
        if (queue.length >= MAX_TIMED_MOMENTS) {
            let first = 0;
            for (let i = 1; i < queue.length; i++) if (queue[i].time < queue[first].time) first = i;
            this.fire(queue.splice(first, 1)[0]);
        }
        queue.push({ time, kind, data });
    }

    /** Play one timed moment at its own time. */
    fire({ time, kind, data }) {
        if (kind === 'splash') {
            this.sparks?.burst(data.x, 0, data.z, data.rgb, data.amount, time, this.counts.locks, data.hard);
        } else if (kind === 'strike') this.strikeAt(data, time);
    }

    /** Fire the moments the clock has reached. */
    drain(t) {
        const { queue } = this;
        for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].time > t) continue;
            this.fire(queue.splice(i, 1)[0]);
        }
    }

    /** A lock: `c` = { player, rows, u, hardDrop, color, screen }. */
    onLock(c) {
        if (!this.u) return;
        const t = this.time;
        const rows = c.rows?.length ? c.rows : [BOARD_GRID.rows - 1];
        let mean = 0;
        for (let i = 0; i < rows.length; i++) mean += rows[i];
        mean /= rows.length;
        const from = this.eventPoint(c, mean);
        const fx = from.x;
        const fy = from.y;
        const rgb = pieceColor(c.color);
        this._lastColor[0] = rgb[0];
        this._lastColor[1] = rgb[1];
        this._lastColor[2] = rgb[2];
        const hard = c.hardDrop === true;
        // Hot play lands harder: the motes burn brighter and the rings ring louder under them.
        const { hot, fever } = this.heat;
        const louder = 1 + hot * 0.3 + fever * 0.35;
        const site = this.pickRingSite(c.screen ? fx : (c.u ?? 0.5), c.screen ? fy * (BOARD_GRID.rows - 1) : mean, 0);
        const land = t + MOTE_FLIGHT;
        const ripple = this.ripples.take(land);
        ripple.x = site.x;
        ripple.z = site.z;
        ripple.strength = (hard ? 1.7 : 1.0) * (this.reducedMotion ? 0.4 : 1) * louder;
        ripple.omega = ringOmega(site.r);
        ripple.rgb[0] = rgb[0];
        ripple.rgb[1] = rgb[1];
        ripple.rgb[2] = rgb[2];
        // The mote that carries it from the card to the rings.
        const camera = this._camera || this.restCamera();
        const ray = this.screenRay(fx, fy);
        const reach = Math.hypot(site.x - camera.position.x, camera.position.y, site.z - camera.position.z);
        this._a.copy(camera.position).addScaledVector(ray, reach * 0.5);
        if (!this.reducedMotion) {
            this.meteors?.launch({
                from: this._a,
                to: this._b.set(site.x, 0, site.z),
                birth: t,
                flight: MOTE_FLIGHT,
                rgb,
                size: (hard ? 1.5 : 1.0) * louder,
                mote: true,
                hard,
            });
        }
        this.schedule(land, 'splash', {
            x: site.x,
            z: site.z,
            rgb,
            hard: hard && !this.reducedMotion,
            amount: (hard ? 1.0 : 0.5) * (this.reducedMotion ? 0.2 : 1) * (1 + fever * 0.4),
        });
        if (hard && !this.reducedMotion) this.kick = Math.min(1, this.kick + 0.3);
        this.drive.lock(c, t);
        this.counts.locks += 1;
    }

    /** Echo channel: 0 ordinary, positive for a returning cascade wave, -1 for a chain release. */
    ringChime(time, strength, fronts, arms, rgb, echo = 0) {
        const chime = this.chimes.take(time);
        chime.strength = strength * (this.reducedMotion ? 0.45 : 1);
        chime.fronts = fronts;
        chime.arms = arms;
        chime.echo = echo;
        chime.rgb = [...rgb];
    }

    // ── Flourishes ──────────────────────────────────────────────────────────────

    /** Drop every flourish in play (a new run, a seek, reduced motion switched on). */
    retireFlourishes() {
        if (!this.flourish) return;
        Object.keys(this.flourish).forEach((key) => Object.assign(this.flourish[key], idleFlourish()));
        LANED.forEach((key) => this.lanes[key].forEach((f) => Object.assign(f, idleFlourish())));
        FLOURISH_KINDS.forEach((kind) => { this.flourishes[kind] = 0; });
        this.crownBoost = 0;
        this.cycloneLight.reset();
        this.strandLight.reset();
        this.strandHold = 0;
    }

    /** What a travelling flourish (a surge, a shell) still has to show at `time`. */
    flourishLeft(key, f, time) {
        const age = time - f.birth;
        // One not yet born has all of its light still to come.
        if (age < 0) return f.power * 2;
        if (key === 'surge') return age < SURGE_LIFE ? f.power * Math.exp(-age * 0.7) : 0;
        return age < SHOCK_LIFE ? f.power * Math.exp(-age * 1.6) : 0;
    }

    /** The light a fed flourish (the cyclone, the strand) gives at `time`. */
    flourishLight(key, time) {
        if (key === 'cyclone') return this.cycloneLight.valueAt(time);
        return this.strandLight.valueAt(time) + this.strandHold;
    }

    /**
     * Play the flourish `key` (cyclone, surge, strand, shock), counted under `kind`. Nothing that
     * is still running is wiped: a surge or a shell takes the lane with least light left, so the
     * one before runs on beside it; a cyclone or a blaze of the strand that is still lit is FED
     * (it keeps its place and its turn, takes on some of the new colour and burns brighter and
     * longer), and only one that has gone out starts afresh where `extra` aims it.
     */
    flourishAt(key, kind, time, power, rgb, extra = {}) {
        const scaled = power * (this.reducedMotion ? 0.4 : 1);
        let f;
        if (LANED.includes(key)) {
            const [a, b] = this.lanes[key];
            f = this.flourishLeft(key, b, time) < this.flourishLeft(key, a, time) ? b : a;
            Object.assign(f, idleFlourish(), extra);
            f.birth = time;
            f.power = scaled;
            f.rgb = [...rgb];
            this.flourish[key] = f;
        } else {
            f = this.flourish[key];
            const light = key === 'cyclone' ? this.cycloneLight : this.strandLight;
            const lit = time - f.lastHit < 0.6 || this.flourishLight(key, time) > FLOURISH_OUT;
            if (lit && f.birth > -1e5) {
                for (let i = 0; i < 3; i++) f.rgb[i] = lerp(f.rgb[i], rgb[i], 0.6);
                f.power = Math.max(f.power, scaled);
            } else {
                light.reset();
                Object.assign(f, idleFlourish(), extra);
                f.birth = time;
                f.power = scaled;
                f.rgb = [...rgb];
            }
            f.lastHit = Math.max(f.lastHit, time);
            light.hit(scaled, time);
        }
        this.flourishes[kind] += 1;
        return f;
    }

    /** A chain's surge round the rings, from the bearing that faces the camera. */
    surgeAt(time, kind, power, tall, rgb) {
        const camera = this._camera || this.restCamera();
        this.flourishAt('surge', kind, time, power, rgb, {
            lon: Math.atan2(camera.position.z, camera.position.x),
            tall: tall * (this.reducedMotion ? 0.3 : 1),
        });
    }

    /** A twist's cyclone, wound into the cloud somewhere on the day side the camera sees. */
    cycloneAt(time, power, rgb, seed) {
        const rand = mulberry32(0xc1c1 + seed * 7919);
        const camera = this._camera || this.restCamera();
        const sun = this.u.sunDir.value;
        const toCam = this._a.copy(camera.position).normalize();
        let lon = Math.atan2(toCam.z, toCam.x);
        let lat = 0.3;
        for (let i = 0; i < 16; i++) {
            lat = lerp(0.21, 0.77, rand());
            lon = Math.atan2(toCam.z, toCam.x) + (rand() - 0.62) * 1.5;
            const c = Math.cos(lat);
            const p = this._b.set(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon));
            if (p.dot(sun) > 0.3 && p.dot(toCam) > 0.6) break;
        }
        // Stored in the giant's own frame, so the storm rides round with the cloud.
        this.flourishAt('cyclone', 'cyclone', time, power, rgb, {
            lon: lon + this.spin, lat, dir: rand() < 0.5 ? -1 : 1,
        });
    }

    /**
     * A chain's crown: the haze of ice round the whole system lights in the chain's colour, and
     * soft, torn waves of it roll out through the haze past the camera. A second crown while one
     * still burns feeds it.
     */
    haloAt(time, power, rgb) {
        const h = this.halo;
        const scaled = power * (this.reducedMotion ? 0.35 : 1);
        if (time - h.birth < HALO_LIFE * 0.4) {
            h.power = Math.min(1.6, h.power + scaled * 0.5);
            for (let i = 0; i < 3; i++) h.rgb[i] = lerp(h.rgb[i], rgb[i], 0.5);
        } else {
            h.birth = time;
            h.power = scaled;
            for (let i = 0; i < 3; i++) h.rgb[i] = rgb[i];
        }
    }

    /** A comet: one crosses the far sky; `power` 1 for a new level, less for one that comes by itself. */
    cometAt(time, power, salt, path = null) {
        const c = this.comet;
        if (time - c.birth >= 0 && time - c.birth < COMET_CROSS) {
            // One is already crossing: it brightens for the new level.
            c.power = Math.max(c.power, power);
            return;
        }
        c.birth = time;
        c.power = power * (this.reducedMotion ? 0.6 : 1);
        c.path = Number.isInteger(path) ? path % COMET_PATHS.length
            : Math.floor(mulberry32(0xc0e7 + salt * 7919)() * COMET_PATHS.length) % COMET_PATHS.length;
        c.seed = (salt % 97) * 0.37;
    }

    /** A shell of light thrown off the giant. */
    shockAt(time, power, rgb) {
        this.flourishAt('shock', 'shock', time, power, rgb);
    }

    /**
     * A perfect clear: the crown on the clear still playing (physics settles it a beat after the
     * clear's last wave, and the director hands it on with no lines of its own). The giant's
     * whole answer in gold, layered on what is lit: every ringlet gilded, a gold surge round the
     * rings, a second shell inside the first, the strand ablaze, the rings ringing four times
     * over and the icy moon venting at full, then a slow fade. It adds no rows, jets or meteors,
     * and it is not counted as a clear.
     */
    crownPerfect(t, rgb, seed) {
        const calm = this.reducedMotion;
        const gold = [lerp(rgb[0], GOLD[0], 0.85), lerp(rgb[1], GOLD[1], 0.85), lerp(rgb[2], GOLD[2], 0.85)];
        this.gilt.hit(calm ? 0.35 : 1, t);
        this.ringChime(t + 0.04, 1.3, 4, 0, gold);
        this.surgeAt(t + 0.1, 'crown', 1.5, 1.3, gold);
        this.crownBoost = Math.max(this.crownBoost, calm ? 0.3 : 1);
        // The eclipse: the sun swings behind the giant (not under reduced motion: the light would
        // sweep the whole face in a second). Its gold corona stands round the dark disc at totality,
        // and the sun comes back out past the limb as a diamond ring.
        const eclipsing = t - this.eclipseBirth < ECLIPSE_LIFE;
        if (!calm && !eclipsing) this.eclipseBirth = t;
        this.shockAt(t + (calm || eclipsing ? 0.05 : ECLIPSE.dusk * 0.85), 0.9, gold);
        this.flourishAt('strand', 'strand', t + 0.25, 1.3, gold, { seed: (seed % 1000) * 0.53 });
        this.vent = Math.max(this.vent, calm ? 0.3 : 1);
        this.surge = Math.min(1.4, this.surge + (calm ? 0.2 : 0.5));
        if (!calm) this.flash = Math.min(1, this.flash + 0.15);
        this.counts.perfects += 1;
    }

    /** Celebrate a threshold once per player's chain, even across multiple cascade waves. */
    comboMilestone(player, combo, time, rgb) {
        const id = Number.isFinite(player) ? player : 0;
        const chain = this.chains.find((entry) => entry.player === id)
            || this.chains.find((entry) => entry.player === null);
        if (!chain) return;
        chain.player = id;
        if (combo < chain.combo) chain.milestone = 0;
        chain.combo = combo;
        let tier = 0;
        for (let i = 0; i < COMBO_MILESTONES.length; i++) {
            if (combo >= COMBO_MILESTONES[i]) tier = i + 1;
        }
        if (tier <= chain.milestone) return;
        chain.milestone = tier;
        const { power, tall } = MILESTONE_SURGES[tier - 1];
        // The highest milestone crowns the chain: the inner oval blazes and a shell of light
        // leaves the giant in the chain's colour.
        const crown = tier === COMBO_MILESTONES.length;
        this.surgeAt(time + 0.08, crown ? 'crown' : 'surge', power, tall, rgb);
        if (crown) {
            this.crownBoost = Math.max(this.crownBoost, this.reducedMotion ? 0.3 : 1);
            this.haloAt(time + 0.1, 1, rgb);
        }
        this.counts.milestones += 1;
    }

    /**
     * A clear: `c` = { player, rows, lines, combo, cascade, twist, perfect, b2b, color, screen }.
     * Each wave of a cascade arrives as a clear of its own (`cascade` = its depth), and each rings
     * deeper than the last. A perfect clear with no lines is the crown on the clear before it.
     */
    onClear(c) {
        if (!this.u) return;
        const t = this.time;
        const lines = Math.max(0, Math.min(4, Math.trunc(Number(c.lines ?? 1) || 0)));
        const twist = c.twist === true;
        const perfect = c.perfect === true;
        if (lines === 0 && !twist && !perfect) return;
        const quad = lines >= 4;
        const combo = Math.max(0, Math.trunc(Number(c.combo) || 0));
        // How deep in its cascade this wave is (1 = the lock's own clear), and how much deeper
        // than the first: every wave builds on the last, brighter, wider and whiter.
        const depth = Math.max(1, Math.min(12, Math.trunc(Number(c.cascade) || 1)));
        const deeper = Math.min(6, depth - 1);
        const calm = this.reducedMotion;
        const rgb = c.color ? pieceColor(c.color) : [...this._lastColor];
        const pale = rgb.map((v) => lerp(v, 1, 0.35 + deeper * 0.06));
        const seed = this.seed + this.counts.clears * 977 + this.counts.twists * 131;

        // How hot play runs: a clear adds to it, a spin that cleared nothing a little, and a
        // perfect clear settling after its clear crowns it.
        if (lines > 0) this.drive.clear(c, t);
        else if (twist) this.drive.spin(t);
        else this.drive.crown(t);
        if (lines === 0 && !twist) {
            this.crownPerfect(t, rgb, seed);
            return;
        }
        if (lines > 0) this.b2bStreak = c.b2b ? this.b2bStreak + 1 : 0;

        // A clear sends fronts across the rings (one per line, and one more per wave of a
        // cascade); a spin winds a spiral through them and a cyclone into the cloud (a zero-line
        // spin too, more gently).
        if (lines > 0) {
            const ring = 0.7 + lines * 0.2 + (quad ? 0.25 : 0) + deeper * 0.12;
            this.ringChime(t, ring, Math.min(4, lines + deeper), 0, pale);
        }
        if (twist) {
            this.ringChime(t + 0.05, lines > 0 ? 1.1 : 0.7, 1, 2, rgb);
            this.cycloneAt(t, lines > 0 ? 1.0 : 0.7, rgb, seed + 11);
            this.counts.twists += 1;
        }

        // Every cleared row is written round the giant on its own latitude.
        const rows = c.rows?.length ? c.rows.slice(0, lines) : [];
        // Some callers only know the line count. Keep the signature of a
        // double or triple even when the bus omits some or all row indices.
        for (let row = BOARD_GRID.rows - 1; rows.length < lines && row >= 0; row--) {
            if (!rows.includes(row)) rows.push(row);
        }
        // A double sends its lights in opposite directions. The three
        // tracks of a triple meet in the middle before the meteor lands.
        const start = this.jetStart();
        for (let i = 0; i < rows.length; i++) {
            const counter = (lines === 2 || lines === 3) && i === 1;
            const stagger = lines === 3 ? Number(counter) * 0.08 : i * 0.07;
            const jet = this.jets.take(t + stagger);
            jet.lat = rowLatitude(rows[i]);
            jet.strength = (0.8 + lines * 0.15 + deeper * 0.1) * (calm ? 0.4 : 1);
            jet.lon = counter ? Math.PI - start : start;
            jet.rgb = lines === 3 && counter ? [...pale] : [...rgb];
        }
        // Lightning answers under the cloud (more cells the deeper the cascade), and the rings flare.
        const bolts = calm || prefersReducedFlashing()
            ? Math.min(1, lines)
            : Math.min(BOLT_SLOTS, lines * 2 + (quad ? 4 : 0) + deeper * 2);
        for (let i = 0; i < bolts; i++) {
            this.throwBolt(t + i * 0.09, seed + i, rows.length ? rows[i % rows.length] : -1);
        }
        const flare = 0.3 + lines * 0.14 + (quad ? 0.4 : 0) + deeper * 0.08;
        this.surge = Math.min(1.4, this.surge + flare * (calm ? 0.4 : 1));
        for (let i = 0; i < 3; i++) this._accentTarget[i] = rgb[i];

        // Cascades echo in time, each wave's echo a front wider than the last, and they stir the
        // rings' hum faster and their spokes brighter. They never raise the true consecutive-clear
        // combo tier.
        const echo = lines > 0 && deeper > 0;
        if (echo) {
            this.ringChime(t + 0.24, 0.55 + deeper * 0.1, Math.min(4, deeper), 0, rgb, deeper);
            this.depth.hit((0.3 + deeper * 0.1) * (calm ? 0.4 : 1), t);
            this.counts.cascades += 1;
        }
        if (lines > 0) this.comboMilestone(c.player, combo, t, rgb);

        // A difficult clear sets the rings' outer strand ablaze, a beat after the clear itself;
        // every one of a streak blazes brighter, and the streak keeps it smouldering between.
        if (c.b2b && lines > 0) {
            const streak = Math.min(5, Math.max(1, this.b2bStreak));
            const blaze = 1.0 + (streak - 1) * 0.3;
            this.flourishAt('strand', 'strand', t + 0.3, blaze, pale, { seed: (seed % 1000) * 0.37 });
            this.counts.b2b += 1;
        }
        // A perfect clear staged with its clear: the crown on top of it.
        if (perfect) this.crownPerfect(t, rgb, seed);

        // Varying approach bearings keep the meteor rewards from looking like the same salvo.
        const chainFall = lines > 0 ? Math.max(0, Math.min(3, Math.floor((combo - 1) / 2))) : 0;
        const echoFall = echo ? Math.min(2, deeper) : 0;
        const fall = calm ? 0 : Math.min(8, (quad ? 0 : Math.max(0, lines - 2) + chainFall) + echoFall);
        for (let i = 0; i < fall; i++) {
            this.throwMeteor(t + 0.12 + i * 0.2, seed + i, rgb, 0.8);
        }
        // Four lines: a string of pearls, a broken comet's fragments striking in a row.
        if (quad && !calm) this.throwPearls(t, seed, rgb);
        if (quad) {
            this.vent = Math.max(this.vent, calm ? 0.3 : 1);
            this.counts.quads += 1;
        }
        if (!calm && lines > 0) {
            // The frame's flash: in hot play the giant already burns, so each clear lifts it less
            // (the light is held in the world instead of strobing the frame).
            const held = 1 - this.heat.hot * 0.45;
            this.flash = Math.min(1, this.flash + (0.16 + lines * 0.07 + (quad ? 0.18 : 0) + deeper * 0.03) * held);
            this.kick = Math.min(1, this.kick + 0.08 + lines * 0.08);
        }
        if (lines > 0) this.counts.clears += 1;
    }

    /** The chain the board is holding (0 = it broke). Only clears trigger milestone bursts. */
    onCombo(combo) {
        const was = this.combo;
        this.combo = Math.max(0, combo | 0);
        if (this.combo === 0) {
            this.chains.forEach((chain) => {
                chain.combo = 0;
                chain.milestone = 0;
            });
            if (was >= 4) this.exhale(was);
        }
    }

    /**
     * The end of a long chain is a breath out: one slow front of the chain's own colour runs out
     * through the rings and the icy moon sighs, while the hum and the heat let go over seconds.
     */
    exhale(was) {
        if (!this.u) return;
        const k = smooth(3, 10, was);
        const soft = [lerp(this._accent[0], 1, 0.25), lerp(this._accent[1], 1, 0.25), lerp(this._accent[2], 1, 0.25)];
        this.ringChime(this.time, 0.45 + k * 0.5, 1, 0, soft, -1);
        this.vent = Math.max(this.vent, (0.25 + k * 0.35) * (this.reducedMotion ? 0.3 : 1));
    }

    /** A point on the giant's visible night side: (longitude in the sky frame, latitude). */
    nightSite(rand, row = -1, out = this._point) {
        const camera = this._camera || this.restCamera();
        const sun = this.u.sunDir.value;
        const toCam = this._a.copy(camera.position).normalize();
        let lon = 0;
        let lat = 0;
        for (let i = 0; i < 12; i++) {
            lat = row >= 0 && i < 6 ? rowLatitude(row) + (rand() - 0.5) * 0.1 : (rand() - 0.42) * 1.7;
            lon = Math.atan2(toCam.z, toCam.x) + (rand() - 0.5) * 2.6;
            const c = Math.cos(lat);
            const p = this._b.set(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon));
            if (p.dot(sun) < -0.06 && p.dot(toCam) > 0.22) break;
        }
        out.x = lon;
        out.y = lat;
        return out;
    }

    /**
     * A flash of lightning under the night side's cloud; `near` = { lon, lat } (the giant's own
     * frame) puts it in a cell beside one already flickering. Returns the bolt.
     */
    throwBolt(time, salt, row = -1, near = null) {
        const rand = mulberry32(0xb017 + salt * 7919);
        let lon;
        let lat;
        if (near) {
            lon = near.lon + (rand() - 0.5) * 0.18;
            lat = near.lat + (rand() - 0.5) * 0.12;
        } else {
            const site = this.nightSite(rand, row);
            // Stored in the giant's own frame, so the storm rides round with the cloud.
            lon = site.x + this.spin;
            lat = site.y;
        }
        const bolt = this.bolts.take(time);
        bolt.lon = lon;
        bolt.lat = lat;
        bolt.strength = (0.35 + rand() * 0.55) * (this.reducedMotion ? 0.2 : 1) * (1 + this.heat.fever * 0.3);
        bolt.size = 0.012 + rand() * 0.02;
        bolt.seed = rand();
        this.counts.bolts += 1;
        return bolt;
    }

    /**
     * Four lines: a string of pearls. A comet broken by the giant's pull comes back as a train of
     * fragments, one behind another on one track, and they strike one after another in a row across
     * the cloud tops on the face the camera sees: a march of fireballs, then a row of scars the wind
     * shears (as the train that struck Jupiter in 1994 did).
     */
    throwPearls(time, salt, rgb, count = 7) {
        if (!this.meteors) return;
        const rand = mulberry32(this.seed + 0x9ea7 + salt * 7919);
        const camera = this._camera || this.restCamera();
        const toCam = this._c.copy(camera.position).normalize();
        const camLon = Math.atan2(toCam.z, toCam.x);
        const lat0 = lerp(0.14, 0.5, rand());
        const way = rand() < 0.5 ? -1 : 1;
        const span = 1.15 + rand() * 0.2;
        const start = camLon - way * span * 0.5 + (rand() - 0.5) * 0.25;
        // One approach for all: over one shoulder of the giant, toward the camera.
        const bearing = lerp(0.35, Math.PI - 0.35, rand());
        const reach = 2.1 + rand() * 0.4;
        const near = 0.45 + rand() * 0.4;
        const ax = this._right.x * Math.cos(bearing) + this._up.x * Math.sin(bearing);
        const ay = this._right.y * Math.cos(bearing) + this._up.y * Math.sin(bearing);
        const az = this._right.z * Math.cos(bearing) + this._up.z * Math.sin(bearing);
        const flight = 0.62;
        for (let i = 0; i < count; i++) {
            const k = count > 1 ? i / (count - 1) : 0.5;
            const lon = start + way * span * k;
            const lat = lat0 + (rand() - 0.5) * 0.06;
            const c = Math.cos(lat);
            const to = this._b.set(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon));
            const from = this._a.copy(to).multiplyScalar(1.02);
            from.x += ax * reach + toCam.x * near;
            from.y += ay * reach + toCam.y * near;
            from.z += az * reach + toCam.z * near;
            // The middle fragments are the great ones.
            const strength = 0.55 + Math.sin(k * Math.PI) * 0.45 + rand() * 0.15;
            const birth = time + 0.12 + i * 0.17;
            const ember = k * k * 0.8;
            const hue = [lerp(rgb[0], 1, ember), lerp(rgb[1], 0.59, ember), lerp(rgb[2], 0.18, ember)];
            const way3 = this._ray.copy(to).sub(from);
            const east = way3.x * -Math.sin(lon) + way3.z * Math.cos(lon);
            const north = -way3.x * Math.sin(lat) * Math.cos(lon) + way3.y * c - way3.z * Math.sin(lat) * Math.sin(lon);
            this.meteors.launch({
                from, to, birth, flight, rgb: hue, size: strength * 1.6, mote: false,
            });
            this.schedule(birth + flight, 'strike', {
                lon, lat, rgb: hue, strength, bearing: Math.atan2(north, east),
            });
            this.counts.meteors += 1;
        }
    }

    /** A meteor: it crosses the sky and burns into the cloud tops. */
    throwMeteor(time, salt, rgb, strength = 0.8) {
        if (!this.meteors) return;
        const rand = mulberry32(this.seed + 0x3e7e + salt * 104729);
        const camera = this._camera || this.restCamera();
        const toCam = this._a.copy(camera.position).normalize();
        // Where it strikes: anywhere on the face the camera sees.
        const lat = (rand() - 0.28) * 1.3;
        const lon = Math.atan2(toCam.z, toCam.x) + (rand() - 0.5) * 2.0;
        const c = Math.cos(lat);
        const to = this._b.set(c * Math.cos(lon), Math.sin(lat), c * Math.sin(lon));
        // Fan in from either upper quarter or steeply overhead, chosen by the event seed.
        const bearing = lerp(0.22, Math.PI - 0.22, rand());
        const reach = 1.5 + rand() * 1.1;
        const from = this._c.copy(to).multiplyScalar(1.02)
            .addScaledVector(this._right, Math.cos(bearing) * reach)
            .addScaledVector(this._up, Math.sin(bearing) * reach)
            .addScaledVector(toCam, 0.3 + rand() * 0.8);
        const flight = 0.5 + rand() * 0.3;
        // Which way it crosses the cloud where it strikes (east and north there): its ejecta are
        // thrown downrange.
        const way = this._ray.copy(to).sub(from);
        const east = way.x * -Math.sin(lon) + way.z * Math.cos(lon);
        const north = -way.x * Math.sin(lat) * Math.cos(lon) + way.y * c - way.z * Math.sin(lat) * Math.sin(lon);
        this.meteors.launch({
            from, to, birth: time, flight, rgb, size: strength, mote: false,
        });
        this.schedule(time + flight, 'strike', {
            lon, lat, rgb: [...rgb], strength, bearing: Math.atan2(north, east),
        });
        this.counts.meteors += 1;
    }

    strikeAt(data, time) {
        const strike = this.strikes.take(time);
        strike.lon = data.lon + this.spin;
        strike.lat = data.lat;
        strike.strength = data.strength;
        strike.bearing = data.bearing;
        strike.rgb = data.rgb;
        if (!this.reducedMotion) {
            // Ejecta start at the strike on the visible surface. Let only
            // the stronger bodies spend the ring's shared splinter budget.
            if (data.strength > 0.67) {
                const c = Math.cos(data.lat);
                this.sparks?.burst(
                    c * Math.cos(data.lon),
                    Math.sin(data.lat),
                    c * Math.sin(data.lon),
                    data.rgb,
                    data.strength * 0.57,
                    time,
                    this.counts.meteors,
                );
            }
            this.flash = Math.min(1, this.flash + 0.05);
        }
    }

    /** A new level: the hour turns one palette on. `silent` = a rebuilt scene taking it up. */
    levelUp(level, { silent = false } = {}) {
        const next = Math.max(1, Math.round(Number(level) || 1));
        const rose = next > this.level;
        this.level = next;
        if (silent) {
            this.levelPlace = next - 1;
            this.applyPalette();
            return;
        }
        if (!rose) return;
        this.drive.levelUp(this.time);
        // The new hour is rung in: one clear front through the rings in the star's own colour.
        const chime = this.chimes.take(this.time);
        chime.strength = this.reducedMotion ? 0.45 : 1.2;
        chime.fronts = 2;
        chime.arms = 0;
        chime.echo = 0;
        chime.rgb = [1.0, 0.94, 0.82];
        // ...and a comet crosses the far sky to herald it.
        this.cometAt(this.time + 0.3, 1, 0x1e7e1 + next);
        this.surge = Math.min(1.4, this.surge + (this.reducedMotion ? 0.2 : 0.5));
        if (!this.reducedMotion) this.flash = Math.min(1, this.flash + 0.3);
    }

    /** Set every palette colour, the bands' place and the sun for where the wheel stands. */
    applyPalette() {
        const { u } = this;
        if (!u) return;
        this.place = palettePlace(this.levelPlace, this.time);
        const pal = paletteAt(this.place, this._palette);
        for (let i = 0; i < PALETTE_KEYS.length; i++) {
            const key = PALETTE_KEYS[i];
            u[key].value.set(pal[key][0], pal[key][1], pal[key][2]);
        }
        const { index, next, mix } = palettePhase(this.place);
        for (let c = 0; c < 3; c++) {
            this._shine[c] = lerp(PALETTES[index].zoneB[c], PALETTES[next].zoneB[c], mix) * pal.sun[c];
        }
        u.shine.value.set(this._shine[0], this._shine[1], this._shine[2]);
        u.bandPlace.value = bandPlace(this.place);
        sunDirection(this.place, this._sunHour);
        this.stageSun(this.time);
        u.sunDir.value.set(this._sun[0], this._sun[1], this._sun[2]);
    }

    /**
     * Where the sun stands now: the hour's own direction, unless an eclipse (a perfect clear) or
     * nightfall (game over) has swung it. Also how much of its disc shows past the giant, for the
     * diamond ring's glare. Fills this._sun.
     */
    stageSun(t) {
        const { u } = this;
        const out = this._sun;
        out[0] = this._sunHour[0];
        out[1] = this._sunHour[1];
        out[2] = this._sunHour[2];
        // The camera's way to the giant, and the giant's angular radius from there.
        const dist = Math.max(1.001, this._home.length());
        const bx = -this._home.x / dist;
        const by = -this._home.y / dist;
        const bz = -this._home.z / dist;
        const alpha = Math.asin(1 / dist);
        const R = this._right;
        const U = this._up;
        const toward = (rho, psi, w) => {
            const a = rho * alpha;
            const cr = Math.cos(psi);
            const sr = Math.sin(psi);
            const tx = bx * Math.cos(a) + (R.x * cr + U.x * sr) * Math.sin(a);
            const ty = by * Math.cos(a) + (R.y * cr + U.y * sr) * Math.sin(a);
            const tz = bz * Math.cos(a) + (R.z * cr + U.z * sr) * Math.sin(a);
            const x = lerp(out[0], tx, w);
            const y = lerp(out[1], ty, w);
            const z = lerp(out[2], tz, w);
            const l = Math.hypot(x, y, z) || 1;
            out[0] = x / l;
            out[1] = y / l;
            out[2] = z / l;
        };
        // Nightfall: round toward the far side, until only a thin crescent on the left is lit.
        const nf = this.nightfall.level;
        if (nf > 1e-4) toward(2.5, 188 * DEG, smooth(0, 1, nf) * 0.94);
        const e = eclipseAt(t - this.eclipseBirth, this._ecl);
        if (e.w > 0) toward(e.rho, e.psi, e.w);
        // How much of the sun's disc shows past the giant's limb (seen from the resting camera).
        const sep = Math.acos(Math.max(-1, Math.min(1, out[0] * bx + out[1] * by + out[2] * bz)));
        const show = smooth(alpha - SUN_RADIUS, alpha + SUN_RADIUS, sep);
        // The disc is drawn only near the limb, so it is never seen sweeping across the frame.
        const nearLimb = 1 - smooth(1.6 * alpha, 2.6 * alpha, sep);
        if (u) u.sunShow.value.set(show, e.w * nearLimb, e.w, nf);
    }

    /**
     * The giant's own weather: lightning now and then, and a meteor every so often. Hot play
     * stirs it: the night side's storm flickers more often and breaks into many cells at once,
     * and the meteors come faster until, in a fever, they rain into the cloud tops.
     */
    ambient(t, dt) {
        const { warm, hot, fever } = this.heat;
        const tick = Math.floor(t / BOLT_TICK);
        if (tick !== this.boltTick) {
            // One tick per frame at most: a long pause must not release a salvo.
            this.boltTick = tick;
            const rand = mulberry32(0x5f3 + tick * 2654435761);
            const chance = Math.min(0.96, 0.2 + chainHeat(this.combo) * 0.55 + warm * 0.1 + hot * 0.12 + fever * 0.2
                + this.nightfall.level * 0.45);
            if (rand() < chance) {
                const first = this.throwBolt(t, 0x4000 + tick);
                const near = { lon: first.lon, lat: first.lat };
                const cells = this.reducedMotion || prefersReducedFlashing()
                    ? 0 : Math.floor(hot * 1.2 + fever * 2.2 + rand() * 0.8);
                for (let i = 0; i < cells; i++) {
                    this.throwBolt(t + 0.06 + i * 0.08 + rand() * 0.05, 0x6000 + tick * 7 + i, -1, near);
                }
            }
        }
        // A comet now and then, by itself.
        const cometTick = Math.floor((t - COMET_FIRST) / COMET_PERIOD);
        if (cometTick !== this.cometTick) {
            this.cometTick = cometTick;
            if (cometTick >= 0) this.cometAt(t, 0.62, 0xc0 + cometTick);
        }
        this.meteorPhase += dt * (1 / METEOR_PERIOD + warm * 0.06 + hot * 0.22 + fever * 0.55);
        const beat = Math.floor(this.meteorPhase);
        if (beat !== this.meteorTick) {
            this.meteorTick = beat;
            if (!this.reducedMotion) {
                const k = hot * 0.6;
                const tint = [
                    lerp(0.86, this._accent[0], k), lerp(0.94, this._accent[1], k), lerp(1.0, this._accent[2], k),
                ];
                this.throwMeteor(t + 0.4, 0x8000 + beat, tint, 0.55 + hot * 0.25);
            }
        }
    }

    update(sim, camera = this._camera) {
        const { u } = this;
        if (!u || this.disposed) return;
        const t = sim.time;
        const dt = Math.max(0, Math.min(0.1, sim.delta || 0));
        this.time = t;
        if (camera) this._camera = camera;
        const motion = this.reducedMotion ? 0.3 : 1;

        // How hot play runs, read once a frame on the world's clock.
        const play = this.drive.sample(t);
        const { heat } = this;
        heat.punch = play.punch;
        heat.level = play.level;
        heat.fever = play.fever;
        heat.stage = play.stage;
        heat.warm = smooth(0.2, 0.5, play.level);
        heat.hot = smooth(0.45, 0.85, play.level);
        const {
            warm, hot, fever, punch,
        } = heat;

        this.ambient(t, dt);
        this.drain(t);

        // The slow clocks. The bands' wind quickens with play: a quick hand sets the weather
        // streaming, a fever drives it; a cascade stirs the rings' hum faster wave by wave.
        const chain = chainHeat(this.combo);
        const deep = this.depth.valueAt(t);
        this.spin += dt * SPIN_RATE * motion;
        this.flow += (dt / GIANT.flowCycle) * motion * (1 + warm * 1.2 + hot * 2 + fever * 3);
        const stir = 0.6 + chain * 1.6 + this.surge * 1.4 + play.level * 1.0 + fever * 1.2 + deep * 1.5;
        this.flutter += dt * stir * motion;
        // The ice the camera drifts through streams past faster, its motes catching the sun more often.
        this.iceClock += dt * motion * (1 + warm * 0.4 + hot * 0.8 + fever * 1.6);

        // The hour: the level's place is eased, the clock's is not.
        const target = this.level - 1;
        this.levelPlace += (target - this.levelPlace) * approach(PLACE_RATE, dt);
        if (Math.abs(target - this.levelPlace) < 1e-4) this.levelPlace = target;
        // Nightfall falls over a few seconds and lifts a little faster.
        const nf = this.nightfall;
        const night = t < nf.until ? 1 : 0;
        nf.level += (night - nf.level) * approach(night > nf.level ? 0.75 : 0.9, dt);
        if (nf.level < 1e-4 && night === 0) nf.level = 0;
        this.applyPalette();

        // The chain.
        // The inner oval: lit by a long chain, and blazing for a while after a crown; a fever
        // keeps it lit.
        this.crownBoost *= Math.exp(-dt / 2.4);
        const crowned = Math.max(smooth(3.5, 8, this.combo), this.crownBoost, fever * 0.7);
        this.crown += (crowned - this.crown) * approach(1.2, dt);
        // The hum rises with the chain and, when it breaks, lets go over a couple of seconds.
        this.hum += (chain - this.hum) * approach(chain > this.hum ? 1.4 : 0.6, dt);
        this.surge *= Math.exp(-dt / SURGE_FADE);
        this.vent *= Math.exp(-dt / VENT_FADE);
        this.flash *= Math.exp(-dt * 3.2);
        this.kick *= Math.exp(-dt * 4.5);
        // A streak of back-to-back clears keeps the strand smouldering between its blazes.
        const smoulder = this.b2bStreak >= 2
            ? Math.min(0.5, 0.1 + this.b2bStreak * 0.1) * (this.reducedMotion ? 0.4 : 1)
            : 0;
        this.strandHold += (smoulder - this.strandHold) * approach(smoulder > this.strandHold ? 1.5 : 0.5, dt);
        // The rings take each clear's colour; in hot play more slowly, so a chain wears a blend.
        const take = approach(2.2 - hot * 1.2, dt);
        for (let c = 0; c < 3; c++) this._accent[c] += (this._accentTarget[c] - this._accent[c]) * take;
        const gilt = Math.min(0.85, this.gilt.valueAt(t));

        u.time.value = t;
        u.spin.value = this.spin % TAU;
        u.flow.value = this.flow;
        // The chain's glow: the rings hum, their spokes stand out, more so under a crown, in hot
        // play and wave by wave through a cascade; a perfect clear gilds every ringlet.
        this.glow = this.hum + this.surge * 0.35 + this.crown * 0.25
            + warm * 0.08 + hot * 0.14 + fever * 0.24 + gilt * 0.5;
        u.ringGlow.value.set(
            this.glow,
            0.5 + this.hum * 0.6 + this.crown * 0.4 + hot * 0.25 + fever * 0.35 + deep * 0.5,
            this.flutter,
            this.crown,
        );
        u.accent.value.set(
            lerp(this._accent[0], GOLD[0], gilt),
            lerp(this._accent[1], GOLD[1], gilt),
            lerp(this._accent[2], GOLD[2], gilt),
        );
        // The inner moon on its orbit, and whether it stands in the giant's shadow.
        this.placeInnerMoon(t);
        this.updateSky(this.spin / SPIN_RATE);
        // Nightfall dims the sun; the eclipse tints it gold.
        const nightfall = this.nightfall.level;
        u.sunGain.value = 1 - nightfall * 0.4;
        const eclipse = u.sunShow.value.z;
        if (eclipse > 0) {
            const g = eclipse * 0.55;
            u.sun.value.set(lerp(u.sun.value.x, 1.0, g), lerp(u.sun.value.y, 0.74, g), lerp(u.sun.value.z, 0.42, g));
        }
        this.writeHalo(t);
        this.writeComet(t);
        this.writeOutbreak(t);
        // The icy moon's jets climb with play, from wisps to a tall fan in a fever.
        // Intermittent tidal venting along the ice moon's fault system, even
        // in modes without a board. Independent of the hour or player pace.
        const tide = smooth(0.69, 1, Math.sin(u.weather.value.x * 0.084 - 2.8));
        u.plume.value = VENT_REST * (0.52 + 0.15 * Math.sin(t * 0.23))
            + tide * 0.5 + this.vent * 0.9 + this.surge * 0.12
            + warm * 0.06 + hot * 0.14 + fever * 0.4;
        // The giant wears the heat: its ovals wind tighter and, in a fever, burn in their hearts,
        // and its air burns along the limb (a plasma corona that throbs with each hit).
        u.drive.value.set(
            1 + hot * 0.15 + fever * 0.5,
            fever * 0.3,
            warm * 0.06 + hot * 0.12 + fever * 0.75 + gilt * 0.35 + punch * 0.2 * hot,
            deep,
        );

        // The event table: live rows compacted to the front of each block.
        const rows = u.events.array;
        const nRipples = this.ripples.flush(t, (e, i) => {
            rows[EVENT_ROWS.ripple + i * 2].set(e.x, e.z, e.birth, e.strength);
            rows[EVENT_ROWS.ripple + i * 2 + 1].set(e.rgb[0], e.rgb[1], e.rgb[2], e.omega);
        });
        const nChimes = this.chimes.flush(t, (e, i) => {
            rows[EVENT_ROWS.chime + i * 2].set(e.birth, e.strength, e.fronts, e.arms);
            rows[EVENT_ROWS.chime + i * 2 + 1].set(e.rgb[0], e.rgb[1], e.rgb[2], e.echo);
        });
        const nJets = this.jets.flush(t, (e, i) => {
            rows[EVENT_ROWS.jet + i * 2].set(e.lat, e.birth, e.strength, e.lon);
            rows[EVENT_ROWS.jet + i * 2 + 1].set(e.rgb[0], e.rgb[1], e.rgb[2], 0);
        });
        const nStrikes = this.strikes.flush(t, (e, i) => {
            rows[EVENT_ROWS.strike + i * 2].set(e.lon, e.lat, e.birth, e.strength);
            rows[EVENT_ROWS.strike + i * 2 + 1].set(e.rgb[0], e.rgb[1], e.rgb[2], e.bearing);
        });
        const gentle = prefersReducedFlashing() || this.reducedMotion;
        const nBolts = this.bolts.flush(t, (e, i) => {
            // A bolt stutters: a hard first stroke, then two fainter returns.
            const age = t - e.birth;
            let now = 0;
            if (age >= 0) {
                now = gentle ? 0.17 * Math.exp(-age / 0.18) : Math.exp(-age / 0.07)
                    + 0.6 * Math.exp(-(((age - 0.17 - e.seed * 0.06) / 0.035) ** 2))
                    + 0.35 * Math.exp(-(((age - 0.36 - e.seed * 0.1) / 0.05) ** 2));
            }
            rows[EVENT_ROWS.bolt + i * 2].set(e.lon, e.lat, e.birth, now * e.strength * 2.6);
            rows[EVENT_ROWS.bolt + i * 2 + 1].set(e.size, e.seed, 0, 0);
        });
        u.counts.value.set(nRipples, nChimes, nJets, nStrikes);
        u.bolts.value = nBolts;
        this.writeFlourishes(t);

        // The camera, as the full-screen pass traces it.
        const cam = this._camera;
        if (cam) {
            u.camPos.value.copy(cam.position);
            const e = cam.matrixWorld.elements;
            u.camRight.value.set(e[0], e[1], e[2]);
            u.camUp.value.set(e[4], e[5], e[6]);
            u.camFwd.value.set(-e[8], -e[9], -e[10]);
            const tanV = Math.tan((cam.fov * DEG) / 2);
            u.tanHalf.value.set(tanV * cam.aspect, tanV);
        }

        this.ice?.update(this.iceClock, dt, 1);
        this.sparks?.update(t);
        this.meteors?.update(t);
        this.heads?.update(t);

        // What the post needs: where the giant is on screen now.
        if (cam) {
            this._a.set(0, 0, 0).project(cam);
            this.heart.x = this._a.x * 0.5 + 0.5;
            this.heart.y = 0.5 - this._a.y * 0.5;
        }
        const post = this._post;
        post.heartRadius = this.heartRadius;
        post.flash = this.reducedMotion ? 0 : this.flash;
        // The kick rides on the punch of play: under rapid locks it holds a floor, never flickers.
        post.kick = this.reducedMotion ? 0 : this.kick + punch * 0.2;
        post.bloomBoost = clamp01(this.surge * 0.5 + this.hum * 0.3 + hot * 0.06 + fever * 0.12 + gilt * 0.2);
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        post.thin = this.surge * 0.05 + hot * 0.03 + fever * 0.06 + gilt * 0.05;
        // An iris: it closes a little as the heat of play adds light, so the colours stay
        // saturated and space stays dark.
        post.exposure = 1 - warm * 0.04 - hot * 0.07 - fever * 0.1;
    }

    /** The inner moon at `t`: its centre, its radius, and how much sunlight reaches it. */
    placeInnerMoon(t) {
        const { u } = this;
        const p = innerMoonAt(t, this._moonAt || (this._moonAt = [0, 0, 0]));
        u.innerMoon.value.set(p[0], p[1], p[2], INNER_MOON.radius);
        const s = u.sunDir.value;
        const along = -(p[0] * s.x + p[1] * s.y + p[2] * s.z);
        let lit = 1;
        if (along > 0) {
            const ax = p[0] + s.x * along;
            const ay = p[1] + s.y * along;
            const az = p[2] + s.z * along;
            const away = Math.hypot(ax, ay, az);
            const pen = INNER_MOON.radius + along * SUN_RADIUS;
            lit = smooth(1 - pen, 1 + pen, away);
        }
        u.innerMoonLit.value = lit;
    }

    /** Apply an offset from the composed position, measured in apparent moon radii. */
    driftMoon(target, rest, dx, dy) {
        const x = rest.w * dx;
        const y = rest.w * dy;
        target.set(
            rest.x + this._right.x * x + this._up.x * y,
            rest.y + this._right.y * x + this._up.y * y,
            rest.z + this._right.z * x + this._up.z * y,
            rest.w,
        );
    }

    // Independent periods keep the sky changing between palette turns.
    // Pull the apparent motion in on compact layouts.
    updateSky(seconds) {
        const { u } = this;
        const arc = smooth(0.9, 1.65, this.aspect);
        this.driftMoon(
            u.moonA.value,
            this._iceRest,
            -0.5 * arc * Math.sin(seconds * 0.027),
            (0.12 + 0.34 * arc) * Math.sin(seconds * 0.041),
        );
        this.driftMoon(
            u.moonB.value,
            this._rustRest,
            (0.48 + 1.28 * arc) * Math.sin(seconds * 0.023),
            (0.34 + 1.15 * arc) * Math.sin(seconds * 0.034),
        );
        u.weather.value.set(
            seconds,
            0.5 + 0.5 * Math.sin(seconds * 0.073),
            0.5 + 0.5 * Math.sin(seconds * 0.047 - 1.6),
            0.5 + 0.5 * Math.sin(seconds * 0.103 + 1.2),
        );
    }

    /** The flourishes in play, as the full-screen pass reads them. */
    writeFlourishes(t) {
        const { u, flourish, lanes } = this;
        const { cyclone, strand } = flourish;
        u.cyclone.value.set(cyclone.lon, cyclone.lat, cyclone.birth, tail(this.flourishLight('cyclone', t)));
        u.cycloneTint.value.set(cyclone.rgb[0], cyclone.rgb[1], cyclone.rgb[2], cyclone.dir);
        this.writeSurge(lanes.surge[0], u.surge, u.surgeTint, t);
        this.writeSurge(lanes.surge[1], u.surgeB, u.surgeTintB, t);
        u.strand.value.set(strand.birth, tail(this.flourishLight('strand', t)), strand.seed, 0);
        u.strandTint.value.set(strand.rgb[0], strand.rgb[1], strand.rgb[2]);
        const [shockA, shockB] = lanes.shock;
        u.shock.value.set(shockA.birth, shockA.power, 0, 0);
        u.shockTint.value.set(shockA.rgb[0], shockA.rgb[1], shockA.rgb[2]);
        u.shockB.value.set(shockB.birth, shockB.power, 0, 0);
        u.shockTintB.value.set(shockB.rgb[0], shockB.rgb[1], shockB.rgb[2]);
    }

    /** The great white storm in progress (if any), in the giant's own frame. */
    writeOutbreak(t) {
        const { u } = this;
        const o = outbreakAt(t);
        if (!o) {
            u.outbreak.value.w = 0;
            return;
        }
        // Its tail spreads the way its band's wind blows (toward a greater longitude, the camera's
        // left, for an eastward wind), so it rises on the side that leaves the tail the lit face.
        const meta = this.bandMeta;
        let dir = 1;
        if (meta) {
            const i = Math.max(0, Math.min(meta.size - 1, Math.round((o.lat / Math.PI + 0.5) * (meta.size - 1))));
            dir = meta.data[i * 4 + 1] >= 128 ? 1 : -1;
        }
        const lonSky = Math.PI / 2 + (dir > 0 ? lerp(0.0, 0.25, o.pick) : lerp(0.62, 0.85, o.pick));
        // Where it rose, carried round with the cloud since: the giant's frame holds it still.
        const lon = lonSky + this.spin - o.age * SPIN_RATE * (this.reducedMotion ? 0.3 : 1);
        u.outbreak.value.set(lon, o.lat, o.age, o.strength);
        u.outbreakDir.value = dir;
    }

    /** The crown's halo as the full-screen pass reads it. */
    writeHalo(t) {
        const h = this.halo;
        const age = t - h.birth;
        const live = age >= 0 && age < HALO_LIFE;
        this.u.halo.value.set(h.birth, live ? h.power : 0, 0, 0);
        this.u.haloTint.value.set(h.rgb[0], h.rgb[1], h.rgb[2]);
    }

    /** The comet: where its head is on the sky's sheet, which way its tail streams, how bright. */
    writeComet(t) {
        const { u, comet } = this;
        const age = t - comet.birth;
        if (!(age >= 0 && age < COMET_CROSS) || comet.power <= 0) {
            u.cometB.value.set(0, 0.5, 0, 0);
            return;
        }
        const p = age / COMET_CROSS;
        const [[x0, y0], [x1, y1]] = COMET_PATHS[comet.path];
        const halfW = (this.aspect >= 0.95 ? this.aspect : Math.max(0.5, this.aspect)) * 0.5;
        const hx = lerp(x0, x1, p) * halfW;
        const hy = lerp(y0, y1, p) * 0.5;
        // Its tails stream away from the sun, as the sky's sheet sees that way.
        const s = u.sunDir.value;
        let tx = -(s.x * u.skyRight.value.x + s.y * u.skyRight.value.y + s.z * u.skyRight.value.z);
        let ty = -(s.x * u.skyUp.value.x + s.y * u.skyUp.value.y + s.z * u.skyUp.value.z);
        const tl = Math.hypot(tx, ty);
        if (tl < 0.15) {
            tx = 0.96;
            ty = 0.28;
        } else {
            tx /= tl;
            ty /= tl;
        }
        const env = smooth(0, 0.077, p) * (1 - smooth(0.82, 1, p)) * comet.power;
        u.cometA.value.set(hx, hy, tx, ty);
        u.cometB.value.set(env, 0.32 + comet.power * 0.12, comet.seed, smooth(0.62, 1, comet.power));
    }

    /** One surge laid out: how far round it has run, and how strong it still is. */
    writeSurge(surge, at, tint, t) {
        const age = t - surge.birth;
        if (age >= 0 && age < SURGE_LIFE) {
            const env = smooth(0, 0.15, age) * Math.exp(-age * 0.7);
            const tall = surge.tall * smooth(0, 0.4, age) * (1 - smooth(SURGE_LIFE * 0.45, SURGE_LIFE, age));
            at.value.set(surge.lon, age * SURGE_SPEED, env * surge.power, tall);
            tint.value.set(surge.rgb[0], surge.rgb[1], surge.rgb[2]);
        } else {
            at.value.set(0, 0, 0, 0);
        }
    }

    /** What is in play of each flourish at `time`, and how many of each have been played. */
    flourishState(time = this.time) {
        const lives = { surge: SURGE_LIFE, shock: SHOCK_LIFE };
        const active = ['cyclone', 'surge', 'strand', 'shock'].filter((key) => {
            if (LANED.includes(key)) {
                return this.lanes[key].some((f) => {
                    const age = time - f.birth;
                    return age >= 0 && age < lives[key];
                });
            }
            const f = this.flourish[key];
            if (time < f.birth) return false;
            return time - f.lastHit < 0.6 || this.flourishLight(key, time) > FLOURISH_OUT;
        });
        return { active, played: { ...this.flourishes } };
    }

    getPostState() {
        return this._post;
    }

    getState() {
        const phase = palettePhase(this.place);
        return {
            time: this.time,
            quality: this.quality,
            level: this.level,
            combo: this.combo,
            palette: paletteName(this.place),
            paletteNext: PALETTES[phase.next].name,
            paletteMix: Number(phase.mix.toFixed(3)),
            place: Number(this.place.toFixed(3)),
            glow: Number(this.glow.toFixed(3)),
            heat: {
                level: Number(this.heat.level.toFixed(3)),
                fever: Number(this.heat.fever.toFixed(3)),
                stage: this.heat.stage,
            },
            heart: { x: Number(this.heart.x.toFixed(4)), y: Number(this.heart.y.toFixed(4)) },
            heartRadius: this.heartRadius,
            distance: Number(this.distance.toFixed(3)),
            sun: this._sun.map((v) => Number(v.toFixed(3))),
            live: this.u ? {
                ripples: this.u.counts.value.x,
                chimes: this.u.counts.value.y,
                jets: this.u.counts.value.z,
                strikes: this.u.counts.value.w,
                bolts: this.u.bolts.value,
            } : null,
            counts: { ...this.counts },
            flourishes: this.flourishState(this.time),
            queued: this.queue.length,
            parts: Object.keys(this.parts).filter((name) => this.parts[name].mesh.visible),
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.root.removeFromParent();
        this.disposables.forEach((part) => {
            part.geometry?.dispose();
            part.material?.dispose();
            part.dispose?.();
        });
        this.textures.forEach((tex) => tex.dispose());
        this.disposables.length = 0;
        this.textures.length = 0;
        this.parts = {};
        this.root.clear();
        this.u = null;
    }
}

export { PARTS as STELLAR_DRIFT_PARTS };
