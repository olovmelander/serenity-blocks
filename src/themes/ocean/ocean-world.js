/**
 * Ocean — the world.
 *
 * Owns the shared uniforms, the light pattern, every scene part, the camera rig and the
 * choreography. Shared by the theme (ocean-theme.js) and the playground effect
 * (src/playground/effects/ocean.effect.js), so what is iterated there ships.
 *
 * The viewer rests in the mouth of a reef canyon, looking out and a little upward. Overhead the
 * surface rolls; the sun stands somewhere above the frame and its light comes down through the
 * water in shafts that wander over sand and coral. A garden of coral rises on either side, kelp
 * climbs the shoulders behind, a silver school streams through the canyon and, now and then,
 * something large comes out of the blue and passes (ocean-visits.js: a humpback and her calf, a
 * blue whale, a whale shark, mantas, eagle rays, a turtle, hammerheads, dolphins, a sunfish, at
 * irregular times). The board stands in the canyon's mouth:
 *
 *   lock     the piece's light sinks from the card to the reef on its side: where it lands a
 *            ring of its colour runs out over sand and coral, bubbles go up, the fish nearby
 *            dart away, and the colonies round that place light up in the piece's colour and
 *            hold it. A hard drop lands as a blow: a ring of pressure crosses the picture and a
 *            ring of bubbles is thrown out flat over the reef.
 *   clear    a current crosses the canyon: kelp and grass lean as its front passes, a band of
 *            light rides on the front over everything it crosses (ocWash), and every colony
 *            holding a colour lets it go as the front reaches it — a slow upward snow of beads
 *            in the colours of the pieces that fed it. Two lines bring the school past the
 *            lens. Three split it around a pod of dolphins racing the current. A cascade
 *            progresses from a fork to a bait ball and then a descending spiral.
 *   twist    bubbles climb in a helix as the shoal gathers into a rolling ball.
 *   combo    the sea's large animals are called in from the blue, one more with each step of a
 *            chain: a turtle, then mantas, then a whale far out, and at the top the whale comes
 *            through the canyon over the board, its shadow cutting the shafts, and sings.
 *   four     the sea holds its breath; then a crown of light comes down round the board, pillar
 *            by pillar (ocean-fx.js createCrown), the school winds itself round inside it, the
 *            shafts round about stand back, and the whole reef spawns at once.
 *   perfect  the crown splits into the colours of the spectrum, every thread of the net on the
 *            sand a rainbow, each garden spawning in a colour of its own, three mantas over.
 *   level    the light turns to its next hour (six of them on a wheel), a long swell passes
 *            overhead, a tide of the new hour's light comes up the canyon from the blue to the
 *            eye, and the reef breathes out: a column of bubbles from every garden.
 *
 * Fast play BUILDS (shared/gameplay-surge.js: the heat of play, fed by every event). Nothing a
 * later event does cuts what an earlier one lit: a second four restarts no shaft and no hush, a
 * current still crossing is made stronger rather than cut, a far whale never keeps the near one
 * away (a whale already in the water answers by singing). Calm play looks as it always did; as
 * the hands quicken the reef wakes (its own light and the colours it holds burn brighter, the
 * caustics sharpen, the current leans harder); hot, the surface steepens, the plankton stirs and
 * a current only lets go of part of each colony's colour, so the canyon walls burn on in the
 * chain's colours; in a fever the light comes down over the board as a standing shaft and the
 * school winds round it. A four's hush is as deep as play is cold; a cascade's waves cross ever
 * stronger; a back-to-back rings the sea like a bell; a perfect clear is the crown (the whole
 * reef spawns at once, the water clears), and the chain's end lets go what it kept alight.
 *
 * The light also moves on by itself, whatever the level: an hour every 100 s of the world's
 * clock, so the colour of the water is never quite the same twice. And the sea has weather of
 * its own on a second clock (ocean-weather.js): six sea states, 73 s each (the trade wind, glass,
 * the long swell, a plankton bloom, a squall with rain on the surface, crystal water), clouds
 * that cross the sun so the shafts fade and burst back, and small happenings at irregular times
 * (a vent's bubbles, a garden's fish darting, the school flashing, the corals spawning at night).
 *
 * Everything is a function of the world clock and event timestamps (nothing is created at event
 * time), so seek(t) plus a fixed-step replay reproduces any frame.
 */

import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { drainSteps } from '../shared/build-steps.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import {
    CALLS,
    DEG,
    EYE,
    HOURS,
    HOUR_COLOURS,
    HOUR_SECONDS,
    HOUR_TURN,
    HUSH_HOLD,
    LANES,
    MOUNDS,
    NEVER,
    NOISE_SIZE,
    PASS_SECONDS,
    RING_LIVE,
    RING_SLOTS,
    SCARE_LIVE,
    SCARE_SLOTS,
    SCHOOL_PACE,
    SCHOOL_REST,
    SHADE_SLOTS,
    SONG_LIVE,
    SONG_SLOTS,
    STAIN_FADE,
    STAIN_SLOTS,
    SURFACE,
    SURGE_COOL,
    SURGE_LIVE,
    SURGE_SLOTS,
    TAU,
    VORTEX,
    VORTEX_HOLD,
    approach,
    happenSlot,
    happeningAt,
    seaAt,
    seaPlace,
    sunGain,
    bakeNoiseSteps,
    clamp01,
    createLightPass,
    createNoiseTexture,
    createOceanUniforms,
    fovForAspect,
    hourAt,
    hourPlace,
    lerp,
    mulberry32,
    nearestTurn,
    pieceColor,
    powerForCombo,
    refractToAir,
    seabedHeight,
    skyDirection,
    smooth,
    squeezeFor,
    surgePassTime,
} from './ocean-tsl.js';
import { tierFor } from './ocean-quality.js';
import { createBackdrop, createSurface } from './ocean-surface.js';
import { createSeabed } from './ocean-seabed.js';
import {
    gardensOf, planGrass, planKelp, planReef, planReefFish,
} from './ocean-plan.js';
import { COLONY_KINDS, createColonies } from './ocean-reef.js';
import { createGrass, createKelp } from './ocean-flora.js';
import { createJellies, createReefFish, createSchool } from './ocean-fauna.js';
import { flashScale } from '../../utils/photosensitivity.js';
import {
    newSchoolCourse, OBSTACLES, sendSchool, swimSchool,
} from './ocean-school.js';
import { createWakes } from './ocean-wakes.js';
import { createGiants } from './ocean-giants.js';
import { creaturesLoaded, loadCreatures } from './ocean-creatures.js';
import {
    CAST, KINDS, laneVisit, makeVisit, planVisits, poseOnRoute,
} from './ocean-visits.js';
import {
    createCrown, createMotes, createNearMotes, createPool,
} from './ocean-fx.js';
import {
    boardFor, boardPoint, cardUnion, fallbackLayout,
} from './ocean-composition.js';
import { OCEAN_TETROMINOS } from './ocean-tetrominos.js';

/** The rest camera's lens (the theme builds its camera from it). */
export const REST_RIG = Object.freeze({
    hFov: EYE.hFov,
    minFov: EYE.minFov,
    maxFov: EYE.maxFov,
    near: EYE.near,
    far: EYE.far,
});

export { fovForAspect };

/** Pressure rings the post can show at once. */
const SHOCKS = 2;

/** Minimum seconds the school rides a clear's current. */
const RUN_HOLD = 3.4;

/** The overdrive a run of four-line clears can stack to. */
const SURGE_MAX = 1.5;
/** Seconds a current's front takes to cross the frame and let go of it: its row may make way. */
const SURGE_CROSS = 5.5;
/** The strongest a current grows when later clears ride on it. */
const SURGE_FRONT_MAX = 2.0;
/** Seconds after it was let go that a colour has all but gone out: its row may make way. */
const STAIN_SPENT = 1.8;
/** Seconds a colony takes to settle to the share of its colour it keeps (or takes up a new one). */
const STAIN_SETTLE = 0.5;
/** A whale already in the water answers a call by singing, at most this often (seconds). */
const ENCORE_GAP = 1.1;
/** The pod of dolphins a three-line clear sends racing its current: their lane, and how long they take. */
const POD_LANE = Object.freeze({
    side: 1, z: -7.5, y: 7.65, bow: 3.2, reach: 27, lift: 0.85,
});
const POD_SECONDS = 8.5;
/** A new level's tide of light: where its front sets out (z), metres a second, and how long it lives. */
const TIDE_FROM = -46;
const TIDE_SPEED = 21;
const TIDE_SECONDS = 3;
/** Seconds a perfect clear's light stays split into its colours. */
const PRISM_HOLD = 4.5;
/** The pieces' colours as light, in the order of the spectrum: what a perfect clear's spawning is dealt from. */
const SPECTRUM = Object.freeze(['L', 'J', 'I', 'T', 'O', 'Z', 'S'].map((k) => pieceColor(OCEAN_TETROMINOS.colors[k])));

/**
 * The heat of play as the sea wears it (the shared GameplaySurge's level, 0..1): `warm` is the
 * world taking notice (nothing under casual play), `hot` the sea alive with the player.
 */
const warmOf = (level) => smooth(0.15, 0.6, level);
const hotOf = (level) => smooth(0.45, 0.9, level);

/** A colony's hold on its colour at `t` (1 = all of it): eased from one share to the next. */
function holdAt(s, t) {
    if (t < s.holdAt) return s.holdFrom;
    return s.holdTo + (s.holdFrom - s.holdTo) * Math.exp(-(t - s.holdAt) / STAIN_SETTLE);
}

/** Ease a colony's hold to `to` from `at` on, from wherever it stands then. */
function settleHold(s, to, at) {
    if (at < s.holdAt) {
        // Two fronts on their way: the later settles on from where the first leaves it.
        s.holdTo = Math.min(s.holdTo, to);
        return;
    }
    s.holdFrom = holdAt(s, at);
    s.holdTo = to;
    s.holdAt = at;
}

/** The large animals' parts: one per kind (giant:humpback, giant:manta, ...). */
const GIANT_PARTS = KINDS.map((kind) => `giant:${kind}`);

const PARTS = [
    'backdrop', 'surface', 'seabed', 'branching', 'tables', 'brains', 'sponges', 'fans', 'anemones', 'kelp', 'grass',
    'school', 'reefFish', ...GIANT_PARTS, 'jellies', 'crown', 'motes', 'nearMotes', 'pool', 'wakes',
];

export class OceanWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]
     * @param {boolean} [params.capture=false]  deterministic captures: no wall-clock anywhere
     * @param {object} [params.creatures]  the large animals' bodies (ocean-creatures.js); without
     *        it the world uses the pack once the page has it, or loads it and lets them in after
     * @param {number} [params.visitSeed]  which of the sea's schedules of visits this world
     *        keeps (captures: 1; otherwise a new one, unless a rebuild hands its last one on)
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, creatures = null, visitSeed = null,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.creaturesPack = creatures;
        /** Resolves once the large animals are in the water (or the pack could not be had). */
        this.creaturesReady = Promise.resolve(null);
        this._onlyParts = null;
        // (A capture keeps one schedule; a session draws its own, unless a rebuild hands one on.)
        let seed = capture ? 1 : Math.floor(Math.random() * 1e9) + 1;
        if (Number.isFinite(visitSeed)) seed = visitSeed;
        this.visitSeed = seed;
        this.visits = planVisits(seed);
        /** Visits a capture asks for by name, besides the sea's own (playground). */
        this.extraVisits = [];
        this.visitsOn = true;
        this._live = [];
        this._giantCounts = Object.fromEntries(KINDS.map((k) => [k, 0]));
        /** World space: the water, the surface, the animals and everything gameplay throws about. */
        this.root = new THREE.Group();
        this.root.name = 'Ocean';
        /** Stage space: the canyon and all that grows on it, drawn in on a narrow frame. */
        this.stage = new THREE.Group();
        this.stage.name = 'OceanStage';
        this.root.add(this.stage);
        this.parts = {};
        this.disposables = [];
        this.textures = [];
        this.u = null;
        this.light = null;
        this.backdrop = null;
        this.pool = null;
        this.wakes = null;
        this.giants = null;
        /** Stage points the reef's colonies gather round: where the reef spawns from. */
        this.gardens = MOUNDS.slice(0, 8).map((m) => [m[0], m[1]]);
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.squeeze = 1;
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        this.hourDrift = true;
        this._camera = null;
        this._look = new THREE.Vector3();
        this._ray = new THREE.Vector3();
        this._point = { x: 0.5, y: 0.5 };
        this._from = [0, 0, 0];
        this._sun = [0, 1, 0];
        this._air = [0, 1, 0];
        this._hour = hourAt(0);
        /** The sea state as last read (ocean-weather.js), a held place on its wheel (captures), the sun's gain under the clouds. */
        this._sea = seaAt(0);
        this.seaHold = null;
        this.sunLight = 1;
        this._happening = {};
        this._pose = {};
        this._post = {
            flash: 0,
            kick: 0,
            shafts: 1,
            bloomBoost: 0,
            exposure: 1,
            shade: [0.004, 0.03, 0.07],
            shocks: Array.from({ length: SHOCKS }, () => ({
                x: 0.5, y: 0.5, radius: 0, strength: 0,
            })),
        };
        /**
         * The heat of play (shared/gameplay-surge.js), fed by every event on the world clock: the
         * reef wakes, the light comes down and the school winds in as it builds, and the sea
         * breathes back to rest when the hands do.
         */
        this.heat = new GameplaySurge();
        this.resetState(0);
    }

    /** Everything the choreography remembers. */
    resetState(time) {
        this.time = time;
        this.combo = 0;
        this.power = 0;
        /** The reef's charge as everything reads it: the chain's power, or the heat of play's floor. */
        this.charge = 0;
        this.surge = 0;
        /** An overdrive on its way: it rises to `surgeTo` when the light comes down (`surgeAt`). */
        this.surgeAt = NEVER;
        this.surgeTo = 0;
        this.level = 1;
        /** The level's place on the wheel of hours, turning from one to the next. */
        this.turn = { from: 0, to: 0, time: -100 };
        this.flash = 0;
        this.kick = 0;
        this.breath = 1;
        this.lift = 0;
        this.flare = 0;
        this.swell = 1;
        this.current = 0.25;
        this.hushUntil = -1;
        /** How far the last four-line clear's hush dims the sea (0.7 in cold play, shallow in a fever). */
        this.hushDepth = 0.7;
        // The heat of play, as last sampled (update()).
        this.heat?.reset();
        this.heatLevel = 0;
        this.fever = 0;
        this.punch = 0;
        this.warm = 0;
        this.hot = 0;
        this.act = 0;
        this.rings = [];
        /**
         * Colonies holding a colour: { x, y, z, rgb, birth, gain, release }, and how much of it
         * they still hold (hold*, eased between shares), the flare they give as a current passes
         * (a Swell), and a colour they are taking up (tint, from tintAt).
         */
        this.stains = [];
        this.surges = [];
        this.scares = [];
        this.songs = [];
        this.shocks = [];
        this.surgeDir = -1;
        this.lastLanding = null;
        /**
         * The great shaft: standing from `from` to `until` (a second four-line clear while it stands
         * holds it longer and wider, never restarts it); `level` is how far down it is (eased).
         */
        this.beam = {
            x: 0, z: 0, from: -100, until: -100, strength: 0, wide: 0, level: 0,
        };
        // The school keeps its place on the open-water route during a turn or vortex.
        this.school = {
            phase: time * SCHOOL_PACE * (this.reducedMotion ? 0.4 : 1),
            shape: SCHOOL_REST,
            ribbon: { from: -100, until: -100, high: SCHOOL_REST.high },
            ribbonK: 0,
            vortexUntil: -100,
            vortexFrom: -100,
            vortex: 0,
            spin: time * 0.54 * (this.reducedMotion ? 0.3 : 1),
            course: newSchoolCourse(this.visitSeed, time),
            excite: 0,
        };
        /**
         * Passes the board has called for: { start, side } per animal, null when none. The whale
         * far out and the whale over the board are two passes: a far one never keeps the near one away.
         */
        this.calls = {
            turtle: null, mantas: [null, null, null], whale: null, whaleFar: null, pod: null,
        };
        /** A perfect clear's split light: standing from `prismFrom` to `prismUntil`, eased in `prism`. */
        this.prism = 0;
        this.prismFrom = -100;
        this.prismUntil = -100;
        /** When the last level's tide of light set out up the canyon. */
        this.tideAt = -100;
        this.counts = {
            locks: 0, clears: 0, quads: 0, crowns: 0, spins: 0, stains: 0, released: 0, kept: 0, passes: 0,
        };
        // The slow clock and the flora's own phase are functions of the world clock until gameplay bends them.
        this.drift = time * (this.reducedMotion ? 0.3 : 1);
        this.sway = time * 0.975;
        /** Metres the steady current has carried what drifts. */
        this.flow = time * 0.25 * (this.reducedMotion ? 0.3 : 1);
        // The sea's small happenings: the next slot whose moment is still to come.
        this.happenNext = happenSlot(time);
        if (happeningAt(this.happenNext, this.visitSeed, this._happening).at <= time) this.happenNext += 1;
        this.pool?.reset();
        this.wakes?.reset();
        this.lastDrop = -100;
        this.dropStreak = 0;
        if (this.u) {
            this.u.counts.value.set(0, 0, 0, 0);
            this.u.counts2.value.set(0, 0, 0, 0);
            this.u.beam.value.w = 0;
            this.u.prism.value = 0;
        }
    }

    build() {
        return drainSteps(this.buildSteps());
    }

    /**
     * The build as steps, a few parts to a step (the theme breathes between them:
     * shared/build-steps.js), the same work in the same order: the noise, the water and the
     * seabed, the reef, the kelp and the grass, the life. Built in one task with its noise bake and
     * the plans, it held the first-visit switch's worst frame at ~53 ms (2026-10-31).
     */
    * buildSteps() {
        const noiseField = yield* bakeNoiseSteps();
        yield 'noise';
        const noise = createNoiseTexture(noiseField, NOISE_SIZE);
        this.textures.push(noise);
        const u = createOceanUniforms({ noise, light: null });
        this.u = u;
        const { tier } = this;
        // The light pattern needs the uniforms (it reads the slow clock and the noise) and they need its texture.
        this.light = createLightPass(u, tier.light);
        u.lightTex = this.light.texture;
        /** The pattern's edge in texels: the shafts' march reads it no finer than its steps. */
        u.lightTexels = tier.light;

        this.backdrop = createBackdrop(u);
        this.addPart('backdrop', this.backdrop);
        this.addPart('surface', createSurface(u, { waves: tier.waves, clouds: tier.clouds, light: tier.light }));
        this.addPart('seabed', createSeabed(u, { detail: tier.seabed }), { stage: true });
        yield 'water and seabed';

        // ── What grows on the canyon ──
        const reef = planReef(tier.corals);
        this.reef = reef;
        this.gardens = gardensOf(reef);
        COLONY_KINDS.forEach((kind) => {
            this.addPart(kind, createColonies(u, kind, reef[kind], tier.corals >= 1), { stage: true });
        });
        yield 'reef';
        this.addPart('kelp', createKelp(u, planKelp(tier.kelp), tier.blades), { stage: true });
        this.addPart('grass', createGrass(u, planGrass(tier.grass)), { stage: true });
        yield 'kelp and grass';

        // ── What lives in the water (world space: each places itself with the squeeze) ──
        this.addPart('school', createSchool(u, tier.school, { glints: tier.glints }));
        this.addPart('reefFish', createReefFish(u, planReefFish(reef, tier.reefFish)));
        const pack = this.creaturesPack || creaturesLoaded();
        if (pack) this.attachCreatures(pack);
        else {
            this.creaturesReady = loadCreatures().then((loaded) => {
                if (loaded && !this.disposed && !this.giants) this.attachCreatures(loaded);
                return loaded;
            });
        }
        if (tier.jellies > 0) this.addPart('jellies', createJellies(u, tier.jellies));
        this.addPart('crown', createCrown(u, tier.crown));
        this.addPart('motes', createMotes(u, tier.motes));
        this.addPart('nearMotes', createNearMotes(u, tier.near));
        this.pool = createPool(u, tier.pool);
        this.addPart('pool', this.pool);
        this.wakes = createWakes(u, tier.crown * 2);
        this.addPart('wakes', this.wakes);

        this.applySqueeze();
        this.applyHour();
        this.scene.add(this.root);
        return this;
    }

    /** Add a part. `stage` parts belong to the canyon and are drawn in with it on a narrow frame. */
    addPart(name, part, { stage = false } = {}) {
        if (!part) return;
        this.parts[name] = part;
        (stage ? this.stage : this.root).add(part.mesh);
        this.disposables.push(part);
    }

    /** Let the large animals in: one part per kind, all sharing one material. */
    attachCreatures(pack) {
        if (!this.u || this.giants || !pack) return;
        this.giants = createGiants(this.u, pack);
        Object.entries(this.giants.parts).forEach(([kind, part]) => this.addPart(`giant:${kind}`, part));
        if (this._onlyParts) this.showOnlyParts(this._onlyParts);
        this.placeGiants();
    }

    /** Draw only the named parts (captures, bisecting a look). */
    showOnlyParts(names) {
        this._onlyParts = [...names];
        const keep = new Set(names);
        Object.keys(this.parts).forEach((name) => {
            this.parts[name].mesh.visible = keep.has(name);
        });
    }

    setViewport(bufferWidth, bufferHeight, aspect) {
        if (this.u && bufferWidth > 0 && bufferHeight > 0) {
            this.u.viewport.value.set(bufferWidth, bufferHeight);
        }
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) {
            this.aspect = aspect;
            // With no board on screen the events aim at where the solo board would be in THIS frame.
            if (!this.layoutLive) this.layout = fallbackLayout(this.aspect * 1000, 1000);
            this.applySqueeze();
        }
    }

    /** The frame's width decides how far the stage is drawn in. */
    applySqueeze() {
        this.squeeze = squeezeFor(this.aspect);
        this.stage.scale.x = this.squeeze;
        this.stage.updateMatrixWorld(true);
        if (this.u) this.u.squeeze.value = this.squeeze;
    }

    /**
     * The live board / card / HUD rects (screen fractions), or null when no board is on screen:
     * events then aim at where the solo board would be.
     */
    setLayout(rects, aspect) {
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) {
            this.aspect = aspect;
            this.applySqueeze();
        }
        this.layoutLive = Boolean(rects);
        this.layout = rects || fallbackLayout(this.aspect * 1000, 1000);
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
    }

    /** Let the light move on by itself (the default), or hold it at the level's own hour. */
    setHourDrift(drifting) {
        this.hourDrift = drifting !== false;
    }

    /** Hold the sea state at a place on its wheel (captures), or let it turn again (null). */
    holdSea(place) {
        this.seaHold = Number.isFinite(place) ? place : null;
    }

    /** Hold the light at a place on the wheel of hours (captures). */
    holdHour(place) {
        const p = Number.isFinite(place) ? place : 0;
        this.hourDrift = false;
        this.turn = { from: p, to: p, time: -100 };
        this.applyHour();
    }

    /**
     * Where the light stands on the wheel now: the level's place (turning for a few seconds
     * after a level-up), plus how far the clock has moved it on.
     */
    hourNow() {
        const k = smooth(0, 1, (this.time - this.turn.time) / HOUR_TURN);
        return hourPlace(this.turn.from + (this.turn.to - this.turn.from) * k, this.time, this.hourDrift);
    }

    /** Jump the clock (captures): drops every event in flight. */
    seek(time) {
        const { level } = this;
        this.resetState(Math.max(0, time));
        this.level = level;
        this.turn = { from: level - 1, to: level - 1, time: -100 };
        this.applyHour();
    }

    /**
     * A new run. The sea goes back to rest the way it would by itself: a chain still standing
     * breaks, every colony lets its colour go, the school leaves the board. What is already in
     * the water runs out; the hour stays.
     */
    resetSession() {
        if (this.combo > 0) this.onCombo(0);
        this.combo = 0;
        this.hushUntil = -1;
        this.school.vortexUntil = Math.min(this.school.vortexUntil, this.time);
        this.lastDrop = -100;
        this.dropStreak = 0;
        this.school.course.end = Math.min(this.school.course.end, this.time);
        this.releaseAll(this.time, 0.6, 0.5);
        this.counts = {
            locks: 0, clears: 0, quads: 0, crowns: 0, spins: 0, stains: 0, released: 0, kept: 0, passes: 0,
        };
        // A new run is at level one again, but the light stays where the clock and the last run
        // left it: the next level-up steps on from there.
        this.level = 1;
    }

    /** The run ended: the chain breaks, the reef lets its colours go. */
    onGameOver() {
        if (this.combo > 0) this.onCombo(0);
        this.releaseAll(this.time, 1.2, 1);
    }

    bindCamera(camera) {
        this._camera = camera;
    }

    // ── Camera ──────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        if (this.disposed) return;
        const t = sim.time;
        const calm = this.reducedMotion ? 0 : 1;
        const fov = fovForAspect(this.aspect) - this.kick * 0.5 * calm;
        if (camera.fov !== fov || camera.near !== EYE.near || camera.far !== EYE.far) {
            camera.fov = fov;
            camera.near = EYE.near;
            camera.far = EYE.far;
            camera.updateProjectionMatrix();
        }
        // The viewer hangs in the water and is rocked by it; the pointer leans the view.
        const swayX = (Math.sin(t * 0.17) * 0.13 + Math.sin(t * 0.083 + 1.3) * 0.08) * calm;
        const swayY = (Math.sin(t * 0.23 + 0.7) * 0.07 + Math.sin(t * 0.11) * 0.04) * calm;
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        camera.position.set(
            EYE.x + swayX + px * 0.4,
            EYE.y + swayY - py * 0.15,
            EYE.z + (this.kick * 0.1 + 0.38 * Math.sin(t * 0.11) + 0.16 * Math.sin(t * 0.037)) * calm,
        );
        const yaw = (Math.sin(t * 0.091 + 2.1) * 0.006 + px * 0.014) * calm;
        const pitch = EYE.pitch + (Math.sin(t * 0.103) * 0.004 - py * 0.01) * calm;
        this._look.set(
            camera.position.x + Math.sin(yaw) * 100,
            camera.position.y + Math.tan(pitch) * 100,
            camera.position.z - Math.cos(yaw) * 100,
        );
        // A slow roll: the surge rocks the diver a hair.
        const roll = Math.sin(t * 0.19 + 0.4) * 0.006 * calm;
        camera.up.set(Math.sin(roll), Math.cos(roll), 0);
        camera.lookAt(this._look);
        // The shared breath (shared/camera-breath.js) on top of the rocking above: the view is
        // aimed out into open water, not at a point, so it only turns. Off under reduced motion.
        applyCameraBreath(camera, t, { scale: this.reducedMotion ? 0 : 1 });
        camera.updateMatrixWorld();
        this._camera = camera;
        this.backdrop?.follow(camera);
    }

    /** The world point `depth` metres along the ray through a screen point (fractions, y down). */
    screenToWorld(sx, sy, depth, out = this._from) {
        const camera = this._camera;
        if (!camera) {
            out[0] = 0;
            out[1] = EYE.y;
            out[2] = EYE.z - depth;
            return out;
        }
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        out[0] = camera.position.x + this._ray.x * depth;
        out[1] = camera.position.y + this._ray.y * depth;
        out[2] = camera.position.z + this._ray.z * depth;
        return out;
    }

    /** Where a world point stands on screen (fractions, y down), into `out`. */
    worldToScreen(x, y, z, out = this._point) {
        const camera = this._camera;
        if (!camera) {
            out.x = 0.5;
            out.y = 0.5;
            return out;
        }
        this._ray.set(x, y, z).project(camera);
        out.x = this._ray.x * 0.5 + 0.5;
        out.y = 0.5 - this._ray.y * 0.5;
        return out;
    }

    /** The seabed under a world point. */
    groundAt(x, z) {
        return seabedHeight(x / this.squeeze, z);
    }

    /**
     * Where the ray through a screen point meets the seabed (world), or null when it runs out
     * into the blue first or meets it further off than `far`.
     */
    screenToSeabed(sx, sy, out = [0, 0, 0], far = 40) {
        const camera = this._camera;
        if (!camera) return null;
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const o = camera.position;
        const d = this._ray;
        const over = (t) => o.y + d.y * t - this.groundAt(o.x + d.x * t, o.z + d.z * t);
        let prev = 1.5;
        if (over(prev) <= 0) return null;
        for (let t = 2.2; t <= far; t += 0.35 + t * 0.03) {
            if (over(t) <= 0) {
                let lo = prev;
                let hi = t;
                for (let i = 0; i < 7; i++) {
                    const mid = (lo + hi) / 2;
                    if (over(mid) > 0) lo = mid;
                    else hi = mid;
                }
                out[0] = o.x + d.x * hi;
                out[2] = o.z + d.z * hi;
                out[1] = this.groundAt(out[0], out[2]);
                return out;
            }
            prev = t;
        }
        return null;
    }

    /**
     * Where a lock's light lands: a point of the reef on the piece's side of the card, nearer
     * the viewer the lower the piece locked. `salt` gives different points for the same lock.
     */
    pickLanding(side, wy, salt = 0) {
        const rand = mulberry32(0x0cea + (this.counts.locks * 7 + salt + 1) * 2654435761);
        const card = cardUnion(this.layout);
        const hud = this.layout?.hud;
        const left = card ? card.x0 : 0.4;
        const right = Math.max(card ? card.x1 : 0.6, side > 0 && hud ? hud.x1 : 0);
        const top = card ? card.y0 : 0.1;
        const bottom = card ? card.y1 : 0.9;
        const low = clamp01((wy - top) / Math.max(1e-3, bottom - top));
        const out = [0, 0, 0];
        for (let i = 0; i < 10; i++) {
            let sx = side < 0 ? lerp(0.04, left - 0.03, rand()) : lerp(right + 0.03, 0.96, rand());
            let sy = lerp(0.54, 0.9, low) + (rand() - 0.5) * 0.14 + i * 0.012;
            // A frame with no room beside the card (a tall phone): the strip of reef under it.
            if ((side < 0 && left < 0.16) || (side > 0 && right > 0.84)) {
                sx = side < 0 ? lerp(0.08, 0.46, rand()) : lerp(0.54, 0.92, rand());
                sy = lerp(Math.min(0.97, bottom + 0.015), 0.985, rand());
            }
            const hit = this.screenToSeabed(sx, Math.max(0.4, Math.min(0.985, sy)), out, 34);
            if (hit) return hit;
        }
        const x = side * 7.5;
        out[0] = x * this.squeeze;
        out[1] = seabedHeight(x, -3);
        out[2] = -3;
        return out;
    }

    // ── What the board lays on the reef ─────────────────────────────────────────

    /** Start a ring of light on the reef at (x, z) at `time`. */
    ring(x, z, time, strength, rgb, reach = 1) {
        if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(time)) return;
        if (this.rings.length >= RING_SLOTS) {
            // The ring with the least light left makes way (one still to land counts as whole).
            let weakest = 0;
            let least = Infinity;
            for (let i = 0; i < this.rings.length; i++) {
                const r = this.rings[i];
                const left = r.strength * (1 - smooth(RING_LIVE * 0.45, RING_LIVE, this.time - r.time));
                if (left < least) {
                    least = left;
                    weakest = i;
                }
            }
            this.rings.splice(weakest, 1);
        }
        this.rings.push({
            x, z, time, strength, rgb: [rgb[0], rgb[1], rgb[2]], reach,
        });
    }

    /** Light the colonies round (x, z) in a colour from `time`; they hold it until a clear lets it go. */
    stain(x, z, time, rgb, gain = 1) {
        if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(time)) return;
        const { stains } = this;
        if (stains.length >= STAIN_SLOTS) {
            // A colour let go that has all but gone out makes way (the one let go longest ago).
            let spent = -1;
            for (let i = 0; i < stains.length; i++) {
                const s = stains[i];
                if (s.release !== NEVER && this.time - s.release > STAIN_SPENT
                    && (spent < 0 || s.release < stains[spent].release)) spent = i;
            }
            if (spent >= 0) stains.splice(spent, 1);
        }
        if (stains.length >= STAIN_SLOTS) {
            // Still no room: the reef overflows. The oldest colony still holding lets its colour go
            // by itself (it flares and spawns), and this light is taken up by the held colony
            // nearest where it lands: that one turns to the new colour as it arrives. Nothing is
            // cut off mid-glow.
            const oldest = stains.find((s) => s.release === NEVER);
            if (oldest) this.release(oldest, Math.max(this.time, oldest.birth), 0.5);
            let near = null;
            let best = Infinity;
            for (let i = 0; i < stains.length; i++) {
                const s = stains[i];
                if (s.release !== NEVER || s === oldest) continue;
                const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
                if (d < best) {
                    best = d;
                    near = s;
                }
            }
            if (near) {
                near.tint = [rgb[0], rgb[1], rgb[2]];
                near.tintAt = Math.max(time, near.birth);
                near.gain = Math.max(near.gain, gain);
                settleHold(near, 1, near.tintAt);
                near.flare.hit(1.2, near.tintAt);
                this.counts.stains += 1;
                return;
            }
            // Every row is a colour still fading: the one let go longest ago makes way.
            let first = 0;
            for (let i = 1; i < stains.length; i++) if (stains[i].release < stains[first].release) first = i;
            stains.splice(first, 1);
        }
        stains.push({
            x,
            y: this.groundAt(x, z),
            z,
            rgb: [rgb[0], rgb[1], rgb[2]],
            birth: time,
            gain,
            release: NEVER,
            holdFrom: 1,
            holdTo: 1,
            holdAt: -100,
            kept: false,
            flare: new Swell({ release: 0.3 }),
            tint: null,
            tintAt: NEVER,
        });
        this.counts.stains += 1;
    }

    /** Let a colony's colour go at `time`: it flares, and beads of that colour rise from it. */
    release(stain, time, share = 1) {
        if (stain.release !== NEVER) return;
        stain.release = Math.max(time, stain.birth);
        this.counts.released += 1;
        const held = Math.max(0.35, holdAt(stain, stain.release));
        this.spawn(stain.x, stain.y, stain.z, stain.rgb, stain.release, share * stain.gain * held);
    }

    /**
     * Let PART of a colony's colour go at `time` as a current passes it in hot play: it flares and
     * spawns what it lets go, and keeps `keep` of what it held (never less than `floor`), so the
     * reef's record of the chain burns on under the caustics instead of emptying on every clear.
     */
    letSome(stain, time, share, keep, floor) {
        if (stain.release !== NEVER) return;
        const at = Math.max(time, stain.birth);
        const held = holdAt(stain, at);
        const to = Math.max(Math.min(held, floor), held * keep);
        settleHold(stain, to, at);
        stain.kept = true;
        stain.flare.hit(0.6 + 1.4 * (1 - keep), at);
        this.counts.kept += 1;
        this.spawn(stain.x, stain.y, stain.z, stain.rgb, at, share * stain.gain * Math.max(0.35, held));
    }

    /** Let every colony go, one after another over `over` seconds. */
    releaseAll(time, over = 0.5, share = 1) {
        const held = this.stains.filter((s) => s.release === NEVER);
        held.forEach((s, i) => this.release(s, Math.max(time, s.birth) + (over * i) / Math.max(1, held.length), share));
    }

    /**
     * What the reef kept through a chain lets go: the colonies a current has already passed (the
     * ones hot play made hold on), one after another over `over` seconds. Lights still sinking,
     * and colonies no current has reached yet, keep theirs for the next clear, as in calm play.
     */
    releaseKept(time, over = 1.2, share = 0.8) {
        const kept = this.stains.filter((s) => s.release === NEVER && s.kept);
        kept.forEach((s, i) => this.release(s, Math.max(time, s.birth) + (over * i) / Math.max(1, kept.length), share));
        return kept.length;
    }

    /** Beads rising from a place on the reef: the corals spawning. */
    spawn(x, y, z, rgb, time, share = 1) {
        if (!this.pool) return;
        this.pool.emit({
            mode: 'bead',
            at: [x, y + 0.35, z],
            n: Math.round(16 * share * this.poolShare()),
            rgb,
            time,
            vel: [this.surgeDir * 0.12, 0.42, 0],
            spread: 0.16,
            scatter: 1.5,
            life: [6.5, 11],
            size: 0.085,
            stagger: 1.6,
        });
    }

    /** Startle the fish round a world point at `time`. */
    scare(x, y, z, time, strength = 1, radius = 6) {
        if (this.scares.length >= SCARE_SLOTS) this.scares.shift();
        this.scares.push({
            x, y, z, time, strength, radius,
        });
    }

    /** A ring of pressure through the picture from a world point at `time`. */
    shock(x, y, z, time, strength) {
        const at = this.worldToScreen(x, y, z, { x: 0.5, y: 0.5 });
        if (this.shocks.length >= SHOCKS) {
            // The ring with the least left in it makes way (one still to come counts as whole).
            let weakest = 0;
            let least = Infinity;
            for (let i = 0; i < this.shocks.length; i++) {
                const s = this.shocks[i];
                const left = s.strength * Math.exp(-Math.max(0, this.time - s.time) / 0.65);
                if (left < least) {
                    least = left;
                    weakest = i;
                }
            }
            this.shocks.splice(weakest, 1);
        }
        this.shocks.push({
            x: at.x, y: at.y, time, strength: this.reducedMotion ? strength * 0.4 : strength,
        });
    }

    /**
     * A shell of light sent out through the water from a world point at `time` (a whale's song;
     * the sea ringing like a bell on a back-to-back). When every row is taken the song that has
     * faded furthest makes way.
     */
    sing(x, y, z, time) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(time)) return;
        if (this.songs.length >= SONG_SLOTS) {
            let first = 0;
            for (let i = 1; i < this.songs.length; i++) if (this.songs[i].time < this.songs[first].time) first = i;
            this.songs.splice(first, 1);
        }
        this.songs.push({
            x, y, z, time,
        });
    }

    /** How full the pool is against the tier it was tuned on (High). */
    poolShare() {
        return this.pool ? Math.min(1.6, this.pool.count / 960) : 0;
    }

    // ── What the sea does by itself ─────────────────────────────────────────────

    /** Fire the small happenings whose moment has come (ocean-weather.js deals one to a slot). */
    happenings(t) {
        for (let guard = 0; guard < 3; guard++) {
            const h = happeningAt(this.happenNext, this.visitSeed, this._happening);
            if (h.at > t) return;
            this.happenNext += 1;
            // (One whose moment is long past, after a jump of the clock, is not played late.)
            if (t - h.at < 4) this.happen(h);
        }
        // A clock that leapt far ahead: go on from here.
        this.happenNext = Math.max(this.happenNext, happenSlot(t));
    }

    /** One small happening at a garden of the reef. */
    happen(h) {
        const g = this.gardens[Math.floor(h.a * this.gardens.length) % this.gardens.length];
        if (!g) return;
        const x = g[0] * this.squeeze;
        const z = g[1];
        const y = this.groundAt(x, z);
        const night = this._hour.night > 0.3;
        const kind = h.kind === 'spawn' && !night ? 'vent' : h.kind;
        if (kind === 'vent' && this.pool) {
            // A vent in the reef lets go a string of bubbles, in puffs.
            const share = this.poolShare();
            const puffs = 5 + Math.round(h.b * 5);
            for (let i = 0; i < puffs; i++) {
                this.pool.emit({
                    mode: 'bubble', at: [x, y + 0.3, z], n: Math.round(5 * share), rgb: [0.8, 0.95, 1], time: h.at + i * 0.65, vel: [0, 0.85, 0], spread: 0.16, scatter: 0.14, life: [4, 7.5], size: 0.06, stagger: 0.6,
                });
            }
        } else if (kind === 'dart') {
            this.scare(x, y + 1, z, h.at, 0.5 + 0.3 * h.b, 5.5);
        } else if (kind === 'flash') {
            this.school.excite = Math.max(this.school.excite, 0.95);
        } else if (kind === 'spawn') {
            // At night the corals spawn a little by themselves, in the hour's own light.
            const { glow } = this._hour;
            const peak = Math.max(glow[0], glow[1], glow[2], 1e-4);
            const rgb = glow.map((c) => (c / peak) * 0.85 + 0.15);
            this.spawn(x, y, z, rgb, h.at, 0.7 + 0.5 * h.b);
        }
    }

    // ── Gameplay ────────────────────────────────────────────────────────────────

    /**
     * A piece locked. `u` = its column as a fraction of the board width, `rows` = the visible
     * rows it covers, `color` = the piece's colour; `screen` (fractions) replaces the board point.
     */
    onLock({
        u = 0.5, rows = null, hardDrop = false, color = null, player = 0, screen = null,
    } = {}) {
        if (!this.u) return;
        const rgb = pieceColor(color);
        let wx = 0.5;
        let wy = 0.6;
        let side = u < 0.5 ? -1 : 1;
        if (Math.abs(u - 0.5) < 0.03) side = this.counts.locks % 2 ? 1 : -1;
        if (screen) {
            wx = screen.x;
            wy = screen.y;
            side = screen.x < 0.5 ? -1 : 1;
        } else {
            const board = boardFor(this.layout, player);
            const card = cardUnion(this.layout);
            if (board) {
                const middle = Array.isArray(rows) && rows.length ? rows[Math.floor(rows.length / 2)] : 19;
                boardPoint(board, Number.isFinite(u) ? u : 0.5, Number.isFinite(middle) ? middle : 19, this._point);
                // The light leaves the card's edge on the piece's side, at the piece's height.
                const edges = card || board;
                wx = side < 0 ? edges.x0 : edges.x1;
                wy = this._point.y;
            }
        }
        if (hardDrop) {
            this.dropStreak = this.time - this.lastDrop < 0.47 ? this.dropStreak + 1 : 1;
            this.lastDrop = this.time;
        } else this.dropStreak = 0;
        this.lockAt(wx, wy, side, rgb, hardDrop);
        this.kick = Math.max(this.kick, hardDrop ? 0.45 : 0.08);
        this.flash = Math.max(this.flash, hardDrop ? 0.06 : 0.012);
        this.heat.lock({ hardDrop }, this.time);
        this.counts.locks += 1;
    }

    /** What a lock does to the scene. (wx, wy) = where on screen the piece's light leaves the card. */
    lockAt(wx, wy, side, rgb, hardDrop) {
        const t = this.time;
        const from = this.screenToWorld(wx, wy, 6.5, [0, 0, 0]);
        const to = this.pickLanding(side, wy, 0);
        const span = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
        const flight = this.reducedMotion ? 0.15 : Math.min(0.95, 0.42 + span * 0.022);
        const lands = t + flight;
        const strength = hardDrop ? 1 : 0.5;
        const share = this.poolShare() * (this.dropStreak >= 4 ? 0.63 : 1);
        this.wakes?.land(t, flight, from, to, rgb, hardDrop, this.dropStreak, this.squeeze);
        if (this.pool) {
            // A breath of bubbles where the piece set down, at the card's edge.
            this.pool.emit({
                mode: 'bubble', at: from, n: Math.round((hardDrop ? 9 : 4) * share), rgb, time: t, vel: [side * 0.5, 0.5, 0], spread: 0.45, scatter: 0.12, life: [1.6, 3.2], size: 0.06, stagger: 0.25,
            });
            // The piece's light on its way down to the reef: a bright head with its wake behind it.
            const home = [to[0], to[1] + 0.15, to[2]];
            this.pool.emit({
                mode: 'home', at: from, home, n: 1, rgb, time: t, life: [flight, flight], size: 0.42 + strength * 0.16,
            });
            this.pool.emit({
                mode: 'home', at: from, home, n: Math.round(12 * share) + 3, rgb, time: t + 0.02, life: [flight, flight], size: 0.13 + strength * 0.05, stagger: 0.22, scatter: 0.06,
            });
            // Where it lands, the light bursts: a crown of sparks of its colour thrown up off the reef.
            this.pool.emit({
                mode: 'drift', at: [to[0], to[1] + 0.25, to[2]], n: Math.round((14 + 12 * strength) * share), rgb, time: lands, vel: [0, 1.3 + strength * 0.8, 0], spread: 1.5 + strength * 0.8, scatter: 0.15, life: [0.7, 1.6], size: 0.09,
            });
            // Bubbles go up out of the coral, and sand lifts.
            this.pool.emit({
                mode: 'bubble', at: [to[0], to[1] + 0.2, to[2]], n: Math.round((10 + 14 * strength) * share), rgb, time: lands, vel: [0, 0.9 + strength * 0.5, 0], spread: 0.7 + strength * 0.4, scatter: 0.35, life: [2.4, 5.5], size: 0.07 + strength * 0.02, stagger: 0.5,
            });
            this.pool.emit({
                mode: 'puff', at: [to[0], to[1] + 0.1, to[2]], n: Math.round((5 + 6 * strength) * share), rgb: [0.9, 0.82, 0.62], time: lands, vel: [0, 0.25, 0], spread: 0.5 + strength * 0.5, scatter: 0.3, life: [1.4, 2.6], size: 0.5 + strength * 0.25,
            });
        }
        this.ring(to[0], to[2], lands, 0.55 + strength * 0.6, rgb, 0.7 + strength * 0.5);
        this.stain(to[0], to[2], lands, rgb, hardDrop ? 1.3 : 1);
        this.scare(to[0], to[1] + 0.8, to[2], lands, 0.6 + strength * 0.5, 4.5 + strength * 3);
        this.lastLanding = [to[0], to[1], to[2]];
        if (hardDrop) {
            sendSchool(this.school, 'scatter', lands);
            this.shock(to[0], to[1] + 0.3, to[2], lands, 0.8);
            this.scare(from[0], from[1], from[2], t, 0.7, 5);
            // It lands as a blow: a ring of bubbles is thrown out flat over the reef.
            this.pool?.emit({
                mode: 'bubble', at: [to[0], to[1] + 0.25, to[2]], n: Math.round(24 * share), rgb, time: lands, vel: [0, 0.3, 0], spread: 0.03, ring: 0.3, ringSpeed: 2.2, life: [1.5, 2.5], size: 0.075, scatter: 0.02,
            });
        }
    }

    /**
     * A current across the canyon from `birth` for a clear of `n` lines, or, when every row is
     * still crossing the frame (a chain faster than a front crosses), the youngest one made
     * stronger: a current already running is never cut off mid-frame. Returns the front this
     * clear rides on, { time, dir }.
     */
    sendCurrent(birth, n, strength) {
        let at = birth;
        // No two currents share a birth (two boards can clear in one frame).
        for (let i = 0; i < this.surges.length; i++) {
            if (this.surges[i].time === at) {
                at += 1e-6;
                i = -1;
            }
        }
        if (this.surges.length >= SURGE_SLOTS) {
            let spent = -1;
            for (let i = 0; i < this.surges.length; i++) {
                const s = this.surges[i];
                if (this.time - s.time > SURGE_CROSS && (spent < 0 || s.time < this.surges[spent].time)) spent = i;
            }
            if (spent >= 0) this.surges.splice(spent, 1);
            else {
                let young = 0;
                for (let i = 1; i < this.surges.length; i++) {
                    if (this.surges[i].time > this.surges[young].time) young = i;
                }
                const s = this.surges[young];
                s.strength = Math.min(SURGE_FRONT_MAX, s.strength + strength * 0.4);
                s.lines = Math.max(s.lines, n);
                return s;
            }
        }
        this.surgeDir = -this.surgeDir;
        const front = {
            time: at, dir: this.surgeDir, strength, lines: n,
        };
        this.surges.push(front);
        return front;
    }

    /**
     * Lines cleared. `lines` 1..4; `twist`, `perfect`, `b2b`; `cascade` = which wave of one
     * lock's cascade this is (each builds on the last); `combo` = the true combo.
     */
    onClear({
        rows = null, lines = 1, perfect = false, twist = false, b2b = false, cascade = 1, combo = 1, player = 0,
        screen = null,
    } = {}) {
        if (!this.u) return;
        const t = this.time;
        const n = Math.max(1, Math.min(4, Math.round(Number(lines) || 1)));
        const wave = Math.max(1, Math.min(12, Math.round(Number(cascade) || 1)));
        // How deep into a cascade: each wave crosses stronger, spawns more, flares higher.
        const deep = clamp01((wave - 1) / 4);
        const quad = n >= 4 || perfect;
        const share = this.poolShare();
        const { glow } = this._hour;
        const peak = Math.max(glow[0], glow[1], glow[2], 1e-4);
        const rgb = glow.map((c) => (c / peak) * 0.85 + 0.15);
        const birth = quad ? t + HUSH_HOLD : t;
        // The heat of play: read before this clear adds to it (the share a colony keeps).
        const keep = this.keepShare();
        this.heat.clear({
            lines: n, cascade: wave, combo, twist, perfect, b2b,
        }, t);
        const front = this.sendCurrent(birth, n, Math.min(1.6, 0.6 + 0.22 * n + (quad ? 0.25 : 0)) + 0.35 * deep);
        const { dir } = front;
        this.flare = Math.max(this.flare, 0.35 + 0.15 * n + 0.25 * deep);
        this.flash = Math.max(this.flash, 0.03 + 0.02 * n);

        // ── Every colony the front passes lets its colour go: all of it in calm play; in hot play
        // only a share, so the reef's record of the chain burns on ──
        const floor = 0.75 * keep;
        for (let i = 0; i < this.stains.length; i++) {
            const s = this.stains[i];
            if (s.release !== NEVER) continue;
            const pass = Math.max(t, surgePassTime(front.time, dir, s.x / this.squeeze));
            // (A light still on its way down leaves its colony for the next current.)
            if (s.birth > pass) continue;
            if (keep > 0.04) this.letSome(s, pass, (0.7 + 0.25 * n) * (1 - keep * 0.6), keep, floor);
            else this.release(s, pass, 0.7 + 0.25 * n);
        }
        // The reef spawns a little by itself as the front goes by, more for more lines and for
        // each wave of a cascade.
        const gardens = quad ? this.gardens.length : Math.min(this.gardens.length, n + wave);
        for (let i = 0; i < gardens; i++) {
            const g = this.gardens[(i * 3 + this.counts.clears) % this.gardens.length];
            const x = g[0] * this.squeeze;
            const pass = Math.max(t, surgePassTime(front.time, dir, g[0]));
            this.spawn(x, this.groundAt(x, g[1]), g[1], rgb, pass, quad ? 1.1 : 0.45 + 0.3 * deep);
        }

        // ── The school draws out and streams across at the cleared rows' height ──
        const board = boardFor(this.layout, player);
        const card = cardUnion(this.layout);
        let { high } = SCHOOL_REST;
        if (board && !screen) {
            const list = Array.isArray(rows) && rows.length ? rows : Array.from({ length: n }, (_, i) => 19 - i);
            const mid = list[Math.floor(list.length / 2)];
            const { y } = boardPoint(board, 0.5, mid, this._point);
            high = Math.max(1.6, Math.min(SURFACE - 2.5, this.screenToWorld(0.5, y, 15.5, [0, 0, 0])[1]));
        }
        // A ribbon still streaming streams on (it never eases out for a quad's hush); a new one
        // starts when the last has let go.
        // (One line is the current alone; from two lines up, or deep in a cascade, the school rides it.)
        const { ribbon } = this.school;
        const until = birth + RUN_HOLD + 0.4 * n + 0.6 * deep;
        const streaming = t >= ribbon.from && t < ribbon.until;
        if (streaming) ribbon.until = Math.max(ribbon.until, until);
        else if (n >= 2 || deep > 0) {
            ribbon.from = birth;
            ribbon.until = until;
        }
        if (streaming || n >= 2 || deep > 0) ribbon.high = high;
        if (quad) sendSchool(this.school, 'whirl', birth, VORTEX_HOLD);
        else if (wave >= 10) {
            sendSchool(this.school, 'whirl', t, 4.8);
            if (t >= this.school.vortexUntil) this.school.vortexFrom = t;
            this.school.vortexUntil = Math.max(this.school.vortexUntil, t + 4.8);
            this.school.course.diveAt = t;
        } else if (twist || wave >= 6) sendSchool(this.school, 'ball', t, 4.65);
        else if (n >= 2 || deep > 0) sendSchool(this.school, n === 3 || deep > 0 ? 'fork' : 'run', t, until - t);
        else this.school.excite = Math.max(this.school.excite, 0.54);
        if (b2b) sendSchool(this.school, 'part', birth);
        this.wakes?.clear(birth, n, wave, dir, twist, b2b, this.school, this.squeeze);
        // Three lines: a pod of dolphins races the current across the canyon.
        if (n === 3 && !quad) this.call('pod', t + 0.1);

        // ── The cleared rows leave the card as sheets of bubbles, carried off by the current ──
        if (this.pool && board && card && !screen) {
            const list = Array.isArray(rows) && rows.length ? rows : Array.from({ length: n }, (_, i) => 19 - i);
            const at = [0, 0, 0];
            for (let i = 0; i < list.length && i < 4; i++) {
                const { y } = boardPoint(board, 0.5, list[i], this._point);
                [-1, 1].forEach((edge) => {
                    this.screenToWorld(edge < 0 ? card.x0 : card.x1, y, 7, at);
                    this.pool.emit({
                        mode: 'bubble', at, n: Math.round((8 + (quad ? 5 : 0)) * (1 + deep) * share), rgb, time: birth + i * 0.04, vel: [dir * (2.2 + deep) + edge * 1.1, 0.35, -0.3], spread: 0.6, scatter: 0.12, life: [1.8, 4], size: 0.06, stagger: 0.3,
                    });
                });
            }
        }

        if (quad) {
            // The sea holds its breath: as deep as play is cold. Mid-fever it only inhales.
            this.hushUntil = Math.max(this.hushUntil, t + HUSH_HOLD);
            this.hushDepth = 0.7 * (1 - 0.8 * clamp01(this.heatLevel));
            // The overdrive stacks with each four-line clear instead of being set back.
            // It rises as the light comes down, after the hush (the iris must not close on a held breath).
            this.surgeTo = Math.min(SURGE_MAX, Math.max(this.surge + 0.3, this.surgeTo + 0.3, perfect ? 1.3 : 1));
            this.surgeAt = Math.min(this.surgeAt, birth);
            // The school winds round the board; still winding, it winds on (no unwinding in the hush).
            const sc = this.school;
            if (t >= sc.vortexFrom && t < sc.vortexUntil) {
                sc.vortexUntil = Math.max(sc.vortexUntil, birth + VORTEX_HOLD);
            } else {
                sc.vortexFrom = birth;
                sc.vortexUntil = birth + VORTEX_HOLD;
            }
            // The great shaft comes down over the board; one still standing holds on, wider.
            const b = this.beam;
            b.x = 0;
            b.z = VORTEX.z - 1;
            b.strength = 1;
            if (t < b.until && b.level > 0.02) {
                b.until = Math.max(b.until, birth + VORTEX_HOLD - 1);
                b.wide = Math.min(2, b.wide + 1);
            } else {
                b.from = birth;
                b.until = birth + VORTEX_HOLD - 1;
                b.wide = 0;
            }
            this.shock(0, 3, VORTEX.z, birth, 1);
            this.scare(0, 4, VORTEX.z, birth, 0.6, 9);
            this.counts.quads += 1;
            // The whale answers it: she comes over the board, or, already here, sings.
            this.call('whale', birth + 0.6);
        }
        if (perfect) this.crown(birth);
        if (b2b) {
            // Back-to-back: the sea rings like a bell from the board. A shell of light runs out
            // through the water, a ring of the hour's light crosses the whole floor, the shafts
            // flare: the second hard clear answers the first.
            this.sing(0, 3.6, VORTEX.z, birth + 0.12);
            this.ring(0, -4, birth + 0.12, 1.2, rgb, 2.6);
            if (!quad) this.shock(0, 3, VORTEX.z, birth + 0.12, 0.7);
            this.flare = Math.max(this.flare, 0.95);
        }
        if (twist) {
            // A ring of bubbles blown where the piece went in, widening as it climbs.
            const at = this.lastLanding || [-6 * this.squeeze, this.groundAt(-6 * this.squeeze, -2), -2];
            this.helix(at, t, rgb, 1);
            this.ring(at[0], at[2], t, 1.1, rgb, 1.2);
            if (!quad) this.shock(at[0], at[1] + 0.5, at[2], t, 0.5);
        }
        this.counts.clears += 1;
    }

    /**
     * A twist's helix: strings of bubbles let go one after another round a ring, each a little
     * further round, so they wind into three strands that turn as they climb.
     */
    helix(at, time, rgb, gain = 1) {
        if (!this.pool) return;
        const turns = Math.max(4, Math.round(16 * gain * Math.min(1, this.poolShare())));
        for (let i = 0; i < turns; i++) {
            this.pool.emit({
                mode: 'bubble', at: [at[0], at[1] + 0.35, at[2]], n: 3, rgb, time: time + i * 0.085, vel: [0, 1.25, 0], spread: 0.02, ring: 0.42, ringSpeed: 0.3, ringPhase: i * 0.36, life: [4, 5.5], size: 0.1, scatter: 0.015,
            });
        }
    }

    /** How much of its colour a colony keeps as a current passes: none in calm play, most of it hot. */
    keepShare() {
        return 0.72 * smooth(0.2, 0.75, this.heatLevel);
    }

    /**
     * The crown on a perfect clear, layered on the clear still playing (never a second clear, never
     * a second hush): the whole reef lets go at once, a mass spawning in the colours it held; the
     * water clears; the sea rings from the board; a great shaft still standing holds on longer.
     */
    crown(at) {
        this.wakes?.crown(at, SPECTRUM, this.squeeze);
        this.releaseAll(at, 0.9, 1.2);
        this.lift = Math.max(this.lift, 0.6);
        // The light splits into its colours: the crown round the board a glory, every thread of
        // the net on the sand a band of the spectrum; a crown still standing only holds on.
        if (!(at < this.prismUntil && at >= this.prismFrom)) this.prismFrom = at;
        this.prismUntil = at + PRISM_HOLD;
        // Every garden of the reef spawns, each in a colour of its own: the spectrum again, rising.
        this.gardens.forEach((g, i) => {
            const x = g[0] * this.squeeze;
            this.spawn(x, this.groundAt(x, g[1]), g[1], SPECTRUM[i % SPECTRUM.length], at + 0.25 + 0.12 * i, 1.1);
        });
        // And the mantas come over, three of them.
        for (let i = 0; i < 3; i++) this.call('manta', at + 0.5 + i * 1.1);
        this.sing(0, 3.6, VORTEX.z, at + 0.2);
        this.flare = Math.max(this.flare, 0.8);
        const b = this.beam;
        if (at < b.until && b.level > 0.02) b.until = Math.max(b.until, at + 2.5);
        this.counts.crowns += 1;
    }

    /** A perfect clear on a moment of its own, after its clear's last wave: the crown. */
    onPerfect() {
        if (!this.u) return;
        this.heat.crown(this.time);
        this.crown(this.time);
    }

    /** A twist that cleared nothing: one ring of bubbles where the piece went in, and a ring of its light. */
    onSpin() {
        if (!this.u) return;
        const t = this.time;
        this.heat.spin(t);
        sendSchool(this.school, 'part', t);
        const at = this.lastLanding || [-6 * this.squeeze, this.groundAt(-6 * this.squeeze, -2), -2];
        const { glow } = this._hour;
        const peak = Math.max(glow[0], glow[1], glow[2], 1e-4);
        const rgb = glow.map((c) => (c / peak) * 0.85 + 0.15);
        this.helix(at, t, rgb, 0.6);
        this.ring(at[0], at[2], t, 0.8, rgb, 0.9);
        this.counts.spins += 1;
    }

    /**
     * Send for one of the large animals at `time`. A turtle or a manta still passing is not sent
     * again; a whale is never refused: a far one never keeps the one over the board away, and a
     * whale already in the water answers a further call by singing.
     */
    call(kind, time, far = false) {
        const member = (extra = {}) => ({
            lag: 0, off: [0, 0, 0], weave: 0, weaveRate: 0, weavePhase: 0, scale: 1, phase: 0, variant: 0.3, roll: 0, ...extra,
        });
        if (kind === 'turtle') {
            const c = this.calls.turtle;
            if (c && time < c.start + PASS_SECONDS.turtle) return false;
            const side = this.counts.passes % 2 ? 1 : -1;
            this.calls.turtle = {
                start: time, side, visit: laneVisit('turtle', LANES.turtle, time, PASS_SECONDS.turtle, side, [member({ variant: 0.2 })]),
            };
        } else if (kind === 'pod') {
            const c = this.calls.pod;
            if (c && time < c.start + POD_SECONDS) return false;
            // They swim the way the current runs (a pass crosses from its side to the other).
            const side = this.surgeDir > 0 ? -1 : 1;
            const members = [0, 1, 2, 3].map((i) => member({
                lag: i * 0.035, off: [0, (i % 2) * 1.0 - 0.4, -i * 1.2], scale: 1 - i * 0.06, phase: i * 1.3, variant: 0.2 + i * 0.2,
            }));
            this.calls.pod = {
                start: time, side, visit: laneVisit('dolphin', POD_LANE, time, POD_SECONDS, side, members),
            };
        } else if (kind === 'manta') {
            const slot = this.calls.mantas.findIndex((c) => !c || time >= c.start + PASS_SECONDS.manta);
            if (slot < 0) return false;
            const side = this.counts.passes % 2 ? -1 : 1;
            // Each further manta a little higher or lower, further out, smaller; out of step.
            const one = member({
                off: [side * slot * 2.4, (slot - 1) * 1.3, 0],
                scale: 1 - slot * 0.08,
                phase: slot * 0.9,
                variant: 0.2 + slot * 0.2,
                roll: side * (0.25 + slot * 0.1),
                weave: 1.15,
                weaveRate: 0.085,
                weavePhase: 2 * slot,
            });
            this.calls.mantas[slot] = {
                start: time, side, visit: laneVisit('manta', LANES.manta, time, PASS_SECONDS.manta, side, [one]),
            };
        } else {
            const passing = (c, lane) => Boolean(c && time < c.start + PASS_SECONDS[lane]);
            const near = this.calls.whale;
            const farOne = this.calls.whaleFar;
            // A whale already on her way answers: the one over the board first.
            const answering = far
                ? (passing(near, 'whale') && near) || (passing(farOne, 'whaleFar') && farOne)
                : passing(near, 'whale') && near;
            if (answering) {
                if (!(time - answering.encore < ENCORE_GAP)) answering.encore = time;
                return false;
            }
            const side = this.counts.passes % 2 ? 1 : -1;
            const here = far ? 'whaleFar' : 'whale';
            const members = [member({ variant: 0.55 })];
            // Over the board she brings her calf, under her flank, a little behind and nearer.
            if (!far) {
                members.push(member({
                    lag: 0.052,
                    off: [-side * 2.1, -3.2, 0.6],
                    scale: 0.45,
                    phase: 1.7,
                    variant: 0.7,
                    weave: 0.85,
                    weaveRate: 0.12,
                    weavePhase: 1.2,
                    roll: -side * 0.16,
                }));
            }
            this.calls[here] = {
                start: time,
                side,
                far,
                sung: false,
                encore: -100,
                sangAt: -100,
                visit: laneVisit('humpback', LANES[here], time, PASS_SECONDS[here], side, members),
            };
        }
        this.counts.passes += 1;
        return true;
    }

    /**
     * A capture's own visitor: the named act (ocean-visits.js ACTS) starting at `time`, made the
     * way the sea's schedule makes them from `seed`, from `side` (±1). Returns it, or null.
     */
    addVisit(name, time, seed = 1, side = 1) {
        const visit = makeVisit(name, time, seed, side);
        if (visit) this.extraVisits.push(visit);
        return visit;
    }

    /** Whether the sea sends its own visitors (captures of one act switch them off). */
    setVisits(on) {
        this.visitsOn = on !== false;
    }

    /**
     * The true combo changed. A higher number sends for the next of the large animals (past the
     * whale over the board, each further link makes her sing); a lower one means the chain broke
     * (0), or broke and a new one has already begun: what the reef held on to through it lets go.
     */
    onCombo(combo) {
        const n = Math.max(0, Math.round(Number(combo) || 0));
        if (!this.u) {
            this.combo = n;
            return;
        }
        if (n < this.combo) {
            // The chain's release: no dimming, the sea exhales, the colonies the chain kept alight
            // spawning their colours as it goes.
            this.releaseKept(this.time);
        } else if (n > this.combo) {
            if (n >= 2) this.wakes?.chain(this.time, n, SPECTRUM[(n - 2) % SPECTRUM.length], this.squeeze);
            if (n >= CALLS.whale) this.call('whale', this.time);
            else if (n >= CALLS.whaleFar) this.call('whale', this.time, true);
            if (n >= CALLS.mantas) this.call('manta', this.time);
            if (n >= CALLS.turtle) this.call('turtle', this.time);
        }
        this.combo = n;
    }

    /** A new level: the light turns to its next hour, and a long swell passes overhead. */
    levelUp(level, { silent = false, place = null } = {}) {
        const k = smooth(0, 1, (this.time - this.turn.time) / HOUR_TURN);
        const from = this.turn.from + (this.turn.to - this.turn.from) * k;
        const n = Number(level);
        const next = Number.isFinite(n) ? Math.max(1, Math.round(n)) : 1;
        if (silent) {
            // A rebuild in place: back at the place the last world had reached (or, for a world
            // that never had one, the level's own), without the ceremony.
            const to = Number.isFinite(place) ? place : nearestTurn(from, next);
            this.level = next;
            this.turn = { from: to, to, time: -100 };
            this.applyHour();
            return;
        }
        // Forward by the levels gained, from where the last turn was headed. The place is the
        // light's own, not the level's number: after a long run the next run's level 2 is one hour
        // on from wherever the light stands, never several hours back to "level 2's colours".
        const gained = next - this.level;
        this.level = next;
        if (gained <= 0) return;
        const to = this.turn.to + gained;
        this.turn = { from, to, time: this.time };
        this.swell = Math.max(this.swell, 1.9);
        this.tideAt = this.time;
        this.flare = Math.max(this.flare, 0.7);
        this.flash = Math.max(this.flash, 0.1);
        this.school.excite = 1;
        sendSchool(this.school, 'rise', this.time);
        this.heat.levelUp(this.time);
        // A ring of the new hour's light runs out over the whole canyon floor, and its echo.
        const { glow } = hourAt(hourPlace(to, this.time, this.hourDrift));
        this.wakes?.tide(this.time, glow, this.squeeze);
        this.ring(0, -4, this.time, 2.0, glow, 2.6);
        this.ring(0, -4, this.time + 0.5, 1.1, glow, 2.6);
        // The reef breathes out: every garden lets go a column of bubbles, the far ones first, so
        // a curtain of them climbs through the whole canyon toward the viewer; the fish start.
        if (this.pool) {
            const share = this.poolShare();
            const order = [...this.gardens].sort((a, b) => a[1] - b[1]);
            order.forEach((g, i) => {
                const x = g[0] * this.squeeze;
                const at = [x, this.groundAt(x, g[1]) + 0.3, g[1]];
                for (let puff = 0; puff < 4; puff++) {
                    this.pool.emit({
                        mode: 'bubble', at, n: Math.round(6 * share), rgb: glow, time: this.time + 0.14 * i + puff * 0.32, vel: [0, 1.25, 0], spread: 0.3, scatter: 0.45, life: [3.5, 6.5], size: 0.075, stagger: 0.3,
                    });
                }
            });
        }
        this.scare(0, 3, -4, this.time, 0.35, 16);
    }

    /** Write the hour's light into the shared uniforms. */
    applyHour() {
        const h = hourAt(this.hourNow(), this._hour);
        const { u } = this;
        if (!u) return;
        for (let i = 0; i < HOUR_COLOURS.length; i++) {
            const key = HOUR_COLOURS[i];
            u[key].value.set(h[key][0], h[key][1], h[key][2]);
        }
        // On a narrow frame the light stands nearer the middle, so its glow stays in the picture.
        // A slow shift of the underwater light between clouds. The net on the sand,
        // the rays and the rippled ceiling all use this same refracted direction.
        const sweep = 7 * Math.sin(this.drift * 0.092) + 4 * Math.sin(this.drift * 0.16);
        const bearing = (h.azimuth + sweep) * DEG * Math.max(0.45, this.squeeze);
        skyDirection(bearing, h.elevation * DEG, this._sun);
        refractToAir(this._sun, this._air);
        // The crown's light: the hour's shafts, lifted toward white.
        const peak = Math.max(h.shaft[0], h.shaft[1], h.shaft[2], 1e-4);
        u.crown.value.set(
            (h.shaft[0] / peak) * 0.65 + 0.35,
            (h.shaft[1] / peak) * 0.65 + 0.35,
            (h.shaft[2] / peak) * 0.65 + 0.35,
        );
        u.sunDir.value.set(this._sun[0], this._sun[1], this._sun[2]);
        u.sunAir.value.set(this._air[0], this._air[1], this._air[2]);
        // The reef's own light: with the hour, the chain's charge, the overdrive, and the heat of
        // play (it wakes as the hands quicken and burns through a fever).
        const play = this.warm * 0.22 + this.fever * 0.3;
        u.fluor.value = Math.min(1.6, h.fluor + this.charge * 0.3 + this.surge * 0.35 + play);
        u.night.value = h.night;
        // ── The weather on the light: the sun goes in and out behind cloud, a squall greys the
        // sky, a bloom fills the water with specks ──
        const sea = this._sea;
        const sun = this.sunLight;
        u.sun.value.multiplyScalar(sun);
        u.disc.value.multiplyScalar(sun);
        u.halo.value.multiplyScalar(0.5 + 0.5 * sun);
        u.spark.value.multiplyScalar(sea.motes);
        const sky = 0.55 + 0.45 * sun;
        const grey = 0.7 * sea.rain;
        [u.zenith.value, u.horizon.value].forEach((c) => {
            const luma = c.x * 0.2126 + c.y * 0.7152 + c.z * 0.0722;
            c.set(
                lerp(c.x, luma * 0.85, grey) * sky,
                lerp(c.y, luma * 0.95, grey) * sky,
                lerp(c.z, luma * 1.1, grey) * sky,
            );
        });
    }

    // ── The large animals ───────────────────────────────────────────────────────

    /** Stand every animal where its pass has it at the world clock, and lay their shadows. */
    placeGiants() {
        const { giants, u } = this;
        if (u) u.counts2.value.z = 0;
        if (!giants) {
            if (u) u.counts2.value.y = 0;
            return;
        }
        const t = this.time;
        const pose = this._pose;
        let shades = 0;
        const shade = (ax, ay, az, bx, by, bz, radius, strength) => {
            if (shades >= SHADE_SLOTS) return;
            u.shadeRows[shades * 2].set(ax, ay, az, radius);
            u.shadeRows[shades * 2 + 1].set(bx, by, bz, strength);
            shades += 1;
        };
        const counts = this._giantCounts;
        KINDS.forEach((kind) => {
            counts[kind] = 0;
        });
        // Stand one member of a visit where it is now; false when it is not in the water (or
        // every slot of its kind is taken: the board's calls come first, then the sea's own).
        const place = (visit, member) => {
            const tau = t - visit.start;
            if (tau < 0 || tau > visit.seconds * (1 + member.lag) + 0.5) return false;
            poseOnRoute(visit, member, tau, this.squeeze, pose);
            if (!(pose.k >= 0 && pose.k <= 1)) return false;
            const { kind } = visit;
            const i = counts[kind];
            if (i >= CAST[kind].slots) return false;
            counts[kind] = i + 1;
            giants.set(kind, i, pose);
            // The body, not its shadow. Keep the calf and the sea's own visits in the table.
            if (u.counts2.value.z < OBSTACLES
                && (kind === 'humpback' || kind === 'blueWhale' || kind === 'whaleShark' || kind === 'manta')) {
                const j = u.counts2.value.z * 2;
                const ray = kind === 'manta';
                const half = pose.scale * (ray ? 0.1 : 0.36);
                u.obstacleRows[j].set(pose.x, pose.y, pose.z, pose.scale * (ray ? 0.33 : 0.12) + 0.68);
                u.obstacleRows[j + 1].set(pose.fx, pose.fy, pose.fz, half);
                u.counts2.value.z++;
            }
            return true;
        };

        // ── The board's calls: the whale over the board (and her calf), the whale far out, up to
        // three mantas, the turtle ──
        const whale = (w) => {
            if (!w || !place(w.visit, w.visit.members[0])) return;
            const { fx, fy, fz } = pose;
            shade(
                pose.x - fx * 5.5,
                pose.y - fy * 5.5,
                pose.z - fz * 5.5,
                pose.x + fx * 5,
                pose.y + fy * 5,
                pose.z + fz * 5,
                1.7,
                w.far ? 0.4 : 0.85,
            );
            // She sings as she comes over the board.
            const wk = (t - w.start) / w.visit.seconds;
            if (!w.far && !w.sung && wk > 0.4) {
                w.sung = true;
                w.sangAt = w.start + 0.4 * w.visit.seconds;
                this.sing(pose.x, pose.y, pose.z, w.sangAt);
            }
            // A further call answered: she sings where she is.
            if (w.encore > w.sangAt && t >= w.encore) {
                w.sangAt = w.encore;
                this.sing(pose.x, pose.y, pose.z, w.encore);
            }
            for (let m = 1; m < w.visit.members.length; m++) place(w.visit, w.visit.members[m]);
        };
        whale(this.calls.whale);
        whale(this.calls.whaleFar);
        for (let i = 0; i < this.calls.mantas.length; i++) {
            const c = this.calls.mantas[i];
            if (c && place(c.visit, c.visit.members[0])) {
                // (Its shadow lies across its wings: along its right, heading × up.)
                const rx = pose.fy * pose.uz - pose.fz * pose.uy;
                const rz = pose.fx * pose.uy - pose.fy * pose.ux;
                shade(pose.x - rx * 1.6, pose.y, pose.z - rz * 1.6, pose.x + rx * 1.6, pose.y, pose.z + rz * 1.6, 1.3, 0.55);
            }
        }
        if (this.calls.turtle) place(this.calls.turtle.visit, this.calls.turtle.visit.members[0]);
        const { pod } = this.calls;
        if (pod) for (let m = 0; m < pod.visit.members.length; m++) place(pod.visit, pod.visit.members[m]);

        // ── The sea's own visitors ──
        const live = this._live;
        if (this.visitsOn) this.visits.at(t, live);
        else live.length = 0;
        for (let v = 0; v < this.extraVisits.length; v++) live.push(this.extraVisits[v]);
        for (let v = 0; v < live.length; v++) {
            const visit = live[v];
            for (let m = 0; m < visit.members.length; m++) place(visit, visit.members[m]);
        }

        KINDS.forEach((kind) => giants.clear(kind, counts[kind]));
        giants.commit(counts);
        u.counts2.value.y = shades;
    }

    // ── Frame ───────────────────────────────────────────────────────────────────

    update(sim) {
        const { u } = this;
        if (!u) return;
        const dt = Math.max(0, sim.delta || 0);
        this.time = sim.time;
        const t = this.time;
        const motion = this.reducedMotion ? 0.3 : 1;

        // ── The heat of play: calm (as the sea always was), warm (the reef wakes), hot (the
        // sea alive with the player), fever (the light comes down over the board) ──
        const heat = this.heat.sample(t);
        this.heatLevel = heat.level;
        this.fever = heat.fever;
        this.punch = heat.punch;
        this.warm = warmOf(heat.level);
        this.hot = hotOf(heat.level);
        const { warm, hot, fever } = this;
        // ── The sea's own weather: the state on its wheel, the clouds over the sun ──
        const sea = seaAt(this.seaHold ?? seaPlace(t, this.visitSeed), this._sea);
        this.sunLight = sea.sun * sunGain(t, sea.clouds, this.visitSeed);
        this.happenings(t);
        // Stepping up into an act calls the sea's own: a manta glides over as play turns hot, and
        // the whale comes over the board for a fever (or, already here, sings).
        if (heat.stage > this.act) {
            if (heat.stage >= 2 && this.act < 2) this.call('manta', t);
            if (heat.stage >= 3 && this.act < 3) this.call('whale', t);
        }
        this.act = heat.stage;

        // ── The charge ──
        const target = powerForCombo(this.combo);
        this.power += (target - this.power) * approach(target > this.power ? 2.4 : 0.8, dt);
        // A quick hand charges the reef as a chain does: the heat of play is its floor.
        this.charge = Math.max(this.power, 0.42 * warm + 0.3 * hot);
        const { charge } = this;
        this.surge *= Math.exp(-dt / SURGE_COOL);
        if (t >= this.surgeAt) {
            this.surge = Math.max(this.surge, this.surgeTo);
            this.surgeAt = NEVER;
            this.surgeTo = 0;
        }
        this.flash *= Math.exp(-dt / 0.25);
        this.kick *= Math.exp(-dt / 0.16);
        // Every event's punch is a floor under the camera's kick: rapid locks ride on it.
        this.kick = Math.max(this.kick, heat.punch * 0.24 * motion);
        this.lift *= Math.exp(-dt / 6);
        this.flare *= Math.exp(-dt / 1.1);
        // The surface stands steeper as play heats, and rolls in a fever.
        this.swell += (sea.swell * (1 + this.surge * 0.5 + (0.3 * hot + 0.35 * fever) * motion) - this.swell) * approach(0.45, dt);
        const hush = t < this.hushUntil ? 1 : 0;
        const breathTarget = hush ? 1 - this.hushDepth : 1;
        this.breath += (breathTarget - this.breath) * approach(hush ? 40 : 14, dt);
        // How far the sea is holding its breath (0..1 of a cold quad's hush).
        const inhale = clamp01((1 - this.breath) / 0.7);

        // ── The currents ──
        let pull = 0;
        for (let i = this.surges.length - 1; i >= 0; i--) {
            const s = this.surges[i];
            const age = t - s.time;
            if (age > SURGE_LIVE) this.surges.splice(i, 1);
            else if (age >= 0) pull = Math.max(pull, s.strength * Math.exp(-age / 2.2));
        }
        // (The sea state names the current's side and strength; play makes it pull harder.)
        this.current += (sea.current * (1 + charge * 0.5 + hot * 0.4) - this.current) * approach(1.2, dt);
        this.flow += dt * motion * this.current;
        // The slow clock, and the flora's own phase (integrated: their pace follows the water, gently).
        this.drift += dt * motion * (1 + charge * 0.25 + this.surge * 0.5 + fever * 0.3);
        this.sway += dt * motion * (0.9 + this.current * 0.4 + pull * 0.25);

        // ── The school ──
        const sc = this.school;
        const inRibbon = t >= sc.ribbon.from && t < sc.ribbon.until;
        sc.ribbonK += ((inRibbon ? 1 : 0) - sc.ribbonK) * approach(inRibbon ? 3.2 : 1.1, dt);
        const k = sc.ribbonK;
        // In a fever the school winds round the light over the board, quad or not.
        const winding = Math.max(t >= sc.vortexFrom && t < sc.vortexUntil ? 1 : 0, 0.75 * smooth(0.3, 0.95, fever));
        sc.vortex += (winding - sc.vortex) * approach(winding > sc.vortex ? 1.7 : 0.8, dt);
        sc.excite += (Math.max(charge * 0.6, k, sc.vortex, 0.45 * warm + 0.35 * hot) - sc.excite) * approach(1.5, dt);
        // (Integrated: the pace changes with the game, so the place on the loop must be summed.)
        sc.phase += dt * motion * SCHOOL_PACE * (1 + sc.excite * 0.6 + k * 2.6);
        sc.spin += dt * motion * (0.54 + sc.vortex * 0.68 + sc.excite * 0.31);
        // Sample the giants first so the shoal sees their bodies at this frame's time.
        if (this.visitsOn) this.visits.prepare(t + 60, this.squeeze);
        this.placeGiants();
        swimSchool(u.spineRows, sc, this, dt);
        this.wakes?.expire(t);
        u.school.value.set(sc.course.beat, sc.excite, sc.vortex, flashScale() * motion);

        this.applyHour();

        // ── Event tables: live rows packed at the front ──
        let rings = 0;
        for (let i = this.rings.length - 1; i >= 0; i--) {
            if (t - this.rings[i].time > RING_LIVE) this.rings.splice(i, 1);
        }
        for (let i = 0; i < this.rings.length && rings < RING_SLOTS; i++) {
            const r = this.rings[i];
            if (t - r.time < -3) continue;
            u.ringRows[rings * 2].set(r.x, r.z, r.time, r.strength);
            u.ringRows[rings * 2 + 1].set(r.rgb[0], r.rgb[1], r.rgb[2], r.reach);
            rings += 1;
        }
        let stains = 0;
        for (let i = this.stains.length - 1; i >= 0; i--) {
            if (t - this.stains[i].release > STAIN_FADE) this.stains.splice(i, 1);
        }
        // The colonies burn brighter in the colours they hold as play heats.
        const burn = 1 + 0.31 * warm + 0.23 * fever;
        for (let i = 0; i < this.stains.length && stains < STAIN_SLOTS; i++) {
            const s = this.stains[i];
            if (s.tint && t >= s.tintAt) {
                // A new light has landed on it: it takes up that colour now.
                s.rgb = s.tint;
                s.tint = null;
                s.tintAt = NEVER;
            }
            if (t - s.birth < -3) continue;
            const gain = s.gain * holdAt(s, t) * (1 + s.flare.rawAt(t)) * burn;
            u.stainRows[stains * 2].set(s.x, s.z, s.birth, gain);
            u.stainRows[stains * 2 + 1].set(s.rgb[0], s.rgb[1], s.rgb[2], s.release);
            stains += 1;
        }
        let surges = 0;
        for (let i = 0; i < this.surges.length && surges < SURGE_SLOTS; i++) {
            const s = this.surges[i];
            if (t - s.time < -3) continue;
            u.surgeRows[surges].set(s.time, s.dir, s.strength * motion, s.lines);
            surges += 1;
        }
        let scares = 0;
        for (let i = this.scares.length - 1; i >= 0; i--) {
            if (t - this.scares[i].time > SCARE_LIVE) this.scares.splice(i, 1);
        }
        for (let i = 0; i < this.scares.length && scares < SCARE_SLOTS; i++) {
            const s = this.scares[i];
            if (t - s.time < -3) continue;
            u.scareRows[scares * 2].set(s.x, s.y, s.z, s.time);
            u.scareRows[scares * 2 + 1].set(s.strength, s.radius, 0, 0);
            scares += 1;
        }
        let songs = 0;
        for (let i = this.songs.length - 1; i >= 0; i--) {
            if (t - this.songs[i].time > SONG_LIVE) this.songs.splice(i, 1);
        }
        for (let i = 0; i < this.songs.length && songs < SONG_SLOTS; i++) {
            const s = this.songs[i];
            if (t < s.time) continue;
            u.songRows[songs].set(s.x, s.y, s.z, s.time);
            songs += 1;
        }
        u.counts.value.set(rings, stains, surges, scares);
        u.counts2.value.x = songs;

        // ── The great shaft: down for a four-line clear (a second one holds it longer and wider),
        // and, in a fever, standing over the board on its own, softer ──
        const b = this.beam;
        const standing = t >= b.from && t < b.until ? 1 : 0;
        b.level += (standing - b.level) * approach(standing ? 4.5 : 0.95, dt);
        if (b.level < 1e-3 && !standing) b.level = 0;
        const feverShaft = 0.36 * smooth(0.3, 0.95, fever);
        const beamOn = Math.max(b.level * b.strength, feverShaft);
        // (Its ring stands where the school winds; on a narrow frame both are drawn in.)
        const beamWide = (3.3 + beamOn * 0.2 + b.wide * 0.45 * b.level) * Math.max(this.squeeze, 0.6);
        u.beam.value.set(0, VORTEX.z - 1, beamWide, beamOn);
        // A perfect clear's split light.
        const split = t >= this.prismFrom && t < this.prismUntil ? 1 : 0;
        this.prism += (split - this.prism) * approach(split ? 3.5 : 0.9, dt);
        if (this.prism < 1e-3 && !split) this.prism = 0;
        u.prism.value = this.prism;
        // A new level's tide: its front comes up the canyon from the blue to the eye.
        const tideAge = t - this.tideAt;
        const tideOn = tideAge >= 0 && tideAge < TIDE_SECONDS
            ? smooth(0, 0.35, tideAge) * (1 - smooth(TIDE_SECONDS - 0.8, TIDE_SECONDS, tideAge)) : 0;
        u.tide.value.set(TIDE_FROM + tideAge * TIDE_SPEED, tideOn * 1.5, 0, 0);

        // ── Uniforms ──
        u.time.value = t;
        u.drift.value = this.drift;
        u.sway.value = this.sway;
        u.power.value = charge;
        // (The motes stir with the overdrive, and with the heat of play.)
        u.surge.value = this.surge + 0.4 * hot + 0.6 * fever;
        u.breath.value = this.breath;
        // (A perfect clear clears the water whatever the weather; the weather has it otherwise.)
        const lifted = clamp01(this.lift);
        u.lift.value = lifted + sea.clarity * (1 - lifted);
        u.current.value = this.current;
        u.flow.value = this.flow;
        u.chop.value = sea.chop;
        u.rain.value = sea.rain;
        u.swell.value = this.swell;

        // ── Post ──
        const h = this._hour;
        const post = this._post;
        post.flash = this.flash;
        post.kick = this.kick;
        // The light comes down with the play: the shafts stand stronger as it heats, and the sea's
        // breath (a quad's hush) takes them away only as far as it is held.
        const lit = 1 + charge * 0.25 + this.flare * 0.5 + this.surge * 0.3 + warm * 0.08 + fever * 0.12;
        const shafts = h.shafts * lit * sea.shafts * this.sunLight ** 1.5;
        post.shafts = lerp(shafts * (1 - 0.45 * beamOn), 0.25, inhale);
        post.bloomBoost = this.surge * 0.15 + this.flare * 0.15;
        // The iris closes a little as the sea flares and heats, so its colours survive the surge.
        const iris = this.surge * 0.35 + this.flare * 0.12 + beamOn * 0.25 + this.lift * 0.3
            + warm * 0.12 + fever * 0.16;
        post.exposure = h.exposure / (1 + iris);
        for (let c = 0; c < 3; c++) post.shade[c] = h.abyss[c] * 0.7 + h.deep[c] * 0.12;
        for (let i = this.shocks.length - 1; i >= 0; i--) {
            if (t - this.shocks[i].time > 2.4) this.shocks.splice(i, 1);
        }
        for (let i = 0; i < SHOCKS; i++) {
            const s = this.shocks[i];
            const row = post.shocks[i];
            const age = s ? t - s.time : -1;
            if (s && age >= 0) {
                row.x = s.x;
                row.y = s.y;
                row.radius = age * 0.85 + 0.02;
                row.strength = s.strength * Math.exp(-age / 0.65);
            } else {
                row.radius = 0;
                row.strength = 0;
            }
        }
    }

    /** Paint this frame's light pattern (after update(), before the scene is drawn). */
    paint(renderer = this.renderer) {
        if (this.disposed || !this.light) return false;
        return this.light.render(renderer);
    }

    /** What the post stack reads each frame (a reused object). */
    getPostState() {
        return this._post;
    }

    getState() {
        const h = this._hour;
        const visiting = this.visitsOn ? this.visits.at(this.time, []) : [];
        const upcoming = this.visits.until(this.time + 200).find((v) => v.start > this.time);
        return {
            quality: this.quality,
            time: this.time,
            combo: this.combo,
            power: this.power,
            charge: this.charge,
            /** The heat of play as the sea last sampled it (shared/gameplay-surge.js). */
            heat: {
                level: this.heatLevel,
                fever: this.fever,
                punch: this.punch,
                stage: this.act,
                warm: this.warm,
                hot: this.hot,
            },
            surge: this.surge,
            breath: this.breath,
            level: this.level,
            hour: this.hourNow(),
            /** The levels' share of the place (without the clock's): what a rebuild in place keeps. */
            levelPlace: this.turn.to,
            hourName: h.name,
            hourNext: h.next,
            hourMix: h.mix,
            hourSeconds: HOUR_SECONDS,
            /** The sea's weather: the state it stands nearer to, the one it is turning to, the sun under the clouds. */
            sea: this._sea.name,
            seaNext: this._sea.next,
            seaMix: this._sea.mix,
            sunLight: this.sunLight,
            hours: HOURS.length,
            squeeze: this.squeeze,
            counts: { ...this.counts },
            rings: this.u ? this.u.counts.value.x : 0,
            stains: this.u ? this.u.counts.value.y : 0,
            surges: this.u ? this.u.counts.value.z : 0,
            scares: this.u ? this.u.counts.value.w : 0,
            songs: this.u ? this.u.counts2.value.x : 0,
            shades: this.u ? this.u.counts2.value.y : 0,
            school: {
                cue: this.school.course.cue,
                rush: this.school.course.rush,
                obstacles: this.u?.counts2.value.z || 0,
                phase: this.school.phase,
                ribbon: this.school.ribbonK,
                vortex: this.school.vortex,
                excite: this.school.excite,
            },
            calls: {
                turtle: Boolean(this.calls.turtle && this.time < this.calls.turtle.start + PASS_SECONDS.turtle),
                mantas: this.calls.mantas.filter((c) => c && this.time < c.start + PASS_SECONDS.manta).length,
                /** A whale the board called is in the water (over the board, or far out). */
                whale: Boolean((this.calls.whale && this.time < this.calls.whale.start + PASS_SECONDS.whale)
                    || (this.calls.whaleFar && this.time < this.calls.whaleFar.start + PASS_SECONDS.whaleFar)),
                whaleNear: Boolean(this.calls.whale && this.time < this.calls.whale.start + PASS_SECONDS.whale),
                whaleFar: Boolean(this.calls.whaleFar && this.time < this.calls.whaleFar.start + PASS_SECONDS.whaleFar),
                /** The dolphins a three-line clear sent are in the water. */
                pod: Boolean(this.calls.pod && this.time < this.calls.pod.start + POD_SECONDS),
            },
            prism: this.prism,
            /** The sea's own visitors in the water now (act names), and the next to come. */
            visits: visiting.map((v) => v.act),
            nextVisit: upcoming ? { act: upcoming.act, start: upcoming.start } : null,
            /** What a rebuild in place hands on, so the same visitors keep coming. */
            visitSeed: this.visitSeed,
            /** How many of each large animal are in the water (null until their bodies arrive). */
            giants: this.giants ? this.giants.live() : null,
            beam: this.u ? this.u.beam.value.w : 0,
            pool: this.pool ? this.pool.count : 0,
            parts: Object.keys(this.parts),
            layoutLive: this.layoutLive,
            sun: [...this._sun],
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
        this.giants?.dispose();
        this.light?.dispose();
        this.textures.forEach((t) => t.dispose());
        this.disposables = [];
        this.textures = [];
        this.parts = {};
        this.light = null;
        this.backdrop = null;
        this.pool = null;
        this.wakes = null;
        this.giants = null;
        this.u = null;
        this._camera = null;
    }
}

export { PARTS as OCEAN_PARTS, TAU };
