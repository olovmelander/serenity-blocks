/**
 * Cosmic Noir — the world.
 *
 * Owns the shared uniforms, the picture (the sky, the sea of smoke, the lighthouse and the light in
 * the air), the camera rig and the choreography. Shared by the theme (cosmic-noir-theme.js) and the
 * playground effect (src/playground/effects/cosmic-noir.effect.js), so what is iterated there ships.
 *
 * "The last lighthouse": a lighthouse on a low, wet skerry in a dark sea, the home galaxy rising
 * over the sea's horizon. A captive pulsar turns in its lantern room behind a ring of shutter
 * slats: one beam rakes the sea, its opposite searches the sky, and the lamp's own light leaves
 * between the slats as a fan of shafts. A beam that looks toward us blazes and the lens glares.
 * The sea is black mirror water with white water on it; rollers break on the rock. The picture is
 * a black-and-white print.
 *
 *   lock     two rings of light run out over the water beside the card, over an ember that burns
 *            under the sea for a moment (the lower the piece locked, the nearer the eye; a hard
 *            drop throws a fan of spray and a third ring), and a puff rises off it.
 *   clear    the pulsar flares and a light echo per line leaves it: a ring of light that runs out
 *            over the sea from the rock, under the eye and on toward the horizon, and a shell in
 *            the air that flashes down the tower. Each wave of a cascade rings deeper, wider and
 *            quicker than the last. Two lines wake the twin beams on the far skerry.
 *            Three lines send a meteor across the sky over the board.
 *   combo    each step of a chain spins the lighthouse up (the sweep quickens) and opens the
 *            blinds (the slats turn edge-on: wider shafts); a broken chain lets them close, and
 *            a long one lets one slow ring go (the lighthouse exhales).
 *   four     the flashbulb: the print turns to its own negative for a moment (in hot play a
 *            solarisation: the mid-tones reverse, the blacks stay black), the pulsar flares, four
 *            echoes leave it, the cage's slats spin, and a great wave breaks over the rock at
 *            once, harder than any roller.
 *   twist    the beam whips once round the sea (a turn it pays off smoothly) and the cage spins
 *            (a twist that clears nothing: half a turn and a faint ring).
 *   B2B      a fork of lightning falls to the sea beside the board, once the flashbulb has gone;
 *            a double ring, the cage turns, and the print leans toward its heat tone.
 *   perfect  the crown adds two axial jets and an expanding ring. The galaxy lets a shower of
 *            meteors go, a great wave breaks, the blinds open edge-on, the star filter's spikes
 *            blaze, two wide rings go out. Never a second flashbulb.
 *   level    a reel change: two cue marks flash at the corner of the picture, the film's gate
 *            rolls once, the far light greets it, and the night turns one act on (the print takes
 *            the next paper too).
 *   over     the iris closes on the lamp; the next run opens it (or it opens by itself).
 *   time     by itself, the night goes round its five acts of weather (cosmic-noir-night.js: a
 *            clear night, scud, a squall with rain and lightning, the clearing, fog), one every
 *            NIGHT_STEP seconds, and the print's paper tone drifts on its own clock. A level's
 *            step and the clock simply add. Lightning and a lone meteor fall on grids of moments.
 *
 * Every answer ACCUMULATES (src/themes/shared/swell.js): a weak hit after a strong one only adds to
 * the light. Underneath, the shared GameplaySurge (src/themes/shared/gameplay-surge.js) reads the
 * heat of play and the world wears it, in its own terms:
 *   calm     as it always was: a dark room, a slow lighthouse, the blinds half shut.
 *   warm     the room takes notice: locks fill it with smoke, the blinds begin to open, the beams
 *            carry more light.
 *   waves    by itself, the sea rolls: long rollers run in from the open sea, in sets, rear up as
 *            they near the rock and break on it, throwing their water up its face (a wave between
 *            sets throws a low burst, the tallest of a set reaches half-way up the tower). Four
 *            lines, a crown, a back-to-back and a deep cascade make the sea surge: the next waves
 *            break hard.
 *   storm    hot play brews one, slowly (half a minute to come, a minute to go): the cloud closes,
 *            it rains, and lightning walks the sea, whatever act the night stands on.
 *   hot      the lighthouse runs: the sweep quickens, the blinds open, the beams cut solid blades
 *            through the thickened smoke while the lantern's all-round glow holds back, the sea
 *            heaves higher and runs faster, and the print goes to a harder paper grade (the haze
 *            sinks into the black), its grain coarser.
 *   fever    the showpiece: the blinds stand nearly edge-on, the beams blaze through a room full of
 *            smoke, the star filter's spikes stretch, the print gains contrast,
 *            dust runs on the print and the iris and the vignette close in.
 * When the hands rest the surge breathes back to calm over a few seconds, the smoke a little slower.
 *
 * Nothing is created at event time: events write numbers into preallocated slots and a small queue
 * of timed moments, so seek(t) plus a fixed-step replay reproduces any frame. What a rate changes
 * (the beams' spin, the cage's turn, the wind's drift) is integrated, never clock × rate.
 */

import * as THREE from 'three/webgpu';
import {
    CAGE,
    DEG,
    ECHO_LIFE,
    ECHO_SLOTS,
    CUE_SPAN,
    HEAT_TONE,
    METEOR_GAP,
    METEOR_SLOTS,
    FAR_LAMP,
    GALAXY,
    NEGATIVE_GAP,
    PULSAR,
    PUFF_LIFE,
    PUFF_SLOTS,
    CALLED_WAVE,
    ROCK,
    ROLLERS,
    ROLLER_RATE,
    ROLLER_SLOTS,
    ROLLER_SET_RATE,
    SEA,
    SEA_LAYERS,
    SEA_SEED,
    SEA_WIND,
    SHORE_TURN,
    SPLASH,
    SPLASH_SLOTS,
    SMOKE,
    SMOKE_SEED,
    TAU,
    approach,
    LACE_SEED,
    LACE_SIZE,
    ROCK_SEED,
    bakeRockField,
    createRockTexture,
    bakeFoamLace,
    bakeSeaField,
    bakeSmokeNoise,
    beamDirection,
    beamLight,
    cageTransmit,
    createNoirUniforms,
    createLaceTexture,
    createSeaTexture,
    createSmokeTexture,
    cueAt,
    echoRadius,
    echoSeaRadius,
    farLampAt,
    lampPose,
    negativeAt,
    pulsarAnchor,
    smooth,
    spinBasis,
    stockAt,
    stockName,
    stockPhase,
    rollerSet,
    splashStrength,
    stockPlace,
    supportsFloatTargets,
} from './cosmic-noir-tsl.js';
import { tierFor } from './cosmic-noir-quality.js';
import { createTerns } from './cosmic-noir-terns.js';
import { createBeacon } from './cosmic-noir-beacon.js';
import { createSmoke } from './cosmic-noir-volume.js';
import { createBurst, createDrops } from './cosmic-noir-spray.js';
import {
    boardFor, boardPoint, cardUnion, fallbackLayout,
} from './cosmic-noir-composition.js';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import { CLOUD_RATES, galaxyFrame } from './cosmic-noir-sky.js';
import {
    NIGHT_ACTS, flashAt, lightningAt, nightAt, nightName, nightPhase, nightPlace, strikeHash,
} from './cosmic-noir-night.js';
import { flashScale } from '../../utils/photosensitivity.js';

/** The rest camera. */
export const REST_RIG = Object.freeze({
    near: 0.05,
    far: 200,
    /** The widest horizontal lens a very wide frame gets (degrees). */
    maxHFov: 104,
});

/** Vertical field of view (degrees) for an aspect ratio (Hor+, capped wide). */
export function fovForAspect(aspect) {
    const a = Math.max(0.3, Number.isFinite(aspect) ? aspect : 16 / 9);
    const v = pulsarAnchor(a).vFov;
    const h = (2 * Math.atan(Math.tan((v * DEG) / 2) * a)) / DEG;
    if (h <= REST_RIG.maxHFov) return v;
    return (2 * Math.atan(Math.tan((REST_RIG.maxHFov * DEG) / 2) / a)) / DEG;
}

/** The beams' turn at rest (rad/s), and how much each step of a chain adds (share of it). */
export const SPIN_REST = TAU / PULSAR.period;
export const SPIN_PER_COMBO = 0.32;
export const SPIN_MAX_COMBO = 9;
/** The cage's own slow turn (rad/s, the other way), and how a spin impulse dies away. */
export const CAGE_TURN = -TAU / CAGE.period;
const CAGE_SPIN_FADE = 0.8;
/** The slow field's own drift (tiles/s): the smoke curls as it moves. */
const CURL_RATE = Object.freeze([0.011, 0.006, 0.009]);
/** The furthest out on the sea a lock's ember is set (scene units from the eye). */
const PUFF_REACH = 34;
/**
 * How fast each of the sea's layers runs before the wind, as a share of SEA.wind: the billows run
 * ahead of the swells, the wisps ahead of both, so the sea's shape is never the same twice.
 */
const SEA_RUN = Object.freeze({ swell: 1, billow: 1.7, wisp: 2.6 });
const WIND_SPEED = Math.hypot(SEA.wind[0], SEA.wind[1]);
/** The rain's clock comes round after this many seconds (the streaks are redrawn; nobody can tell). */
const RAIN_WRAP = 64;
/** How bright lightning stands in the cloud, and how much of it the sea, the rock and the spray take. */
const FLASH_CLOUD = 1.3;
const FLASH_WORLD = 0.26;
/** A fork of lightning: how bright its channel is, and how much of its light the world takes. */
const BOLT_LINE = 1.6;
const BOLT_WORLD = 0.3;
/** A back-to-back's fork of lightning falls this long after the clear (the flashbulb, if any, has gone). */
const BOLT_AFTER = 0.55;
/** A twist's whip: the share of the turn the beam still owes that it pays off each second. */
const WHIP_RATE = 2.8;
/** The film's gate rolls once on a reel change: a frame line crosses the picture in this many seconds. */
const ROLL_SPAN = 0.6;
/** When a run ends the iris closes on the lamp and stays closed this long, unless a new run opens it. */
const IRIS_HOLD = 7;
/** A perfect clear's shower: how many meteors leave the galaxy, and over how long. */
const SHOWER = Object.freeze({ count: 13, span: 2.42 });
/** A direction in the sky from a bearing right of the lighthouse and an altitude (radians). */
const skyDir = (bearing, altitude, out = [0, 0, 0]) => {
    const c = Math.cos(altitude);
    out[0] = Math.sin(bearing) * c;
    out[1] = Math.sin(altitude);
    out[2] = -Math.cos(bearing) * c;
    return out;
};
/** A layer's drift through its tile (tiles/s, along its own two axes) for a wind speed. */
const layerRun = (layer, speed) => {
    const vx = SEA_WIND[0] * speed;
    const vz = SEA_WIND[1] * speed;
    return [-(vx * layer.ax + vz * layer.az) * layer.iu, -(vx * layer.bx + vz * layer.bz) * layer.iv];
};
const DRIFT_RATES = Object.freeze([
    ...layerRun(SEA_LAYERS.swell, WIND_SPEED * SEA_RUN.swell),
    ...layerRun(SEA_LAYERS.billow, WIND_SPEED * SEA_RUN.billow),
    ...layerRun(SEA_LAYERS.wisp, WIND_SPEED * SEA_RUN.wisp),
]);
const wrap1 = (v) => v - Math.floor(v);
/** The chain's share of the beams' light eases at the spin's rates (up, down): never a cut. */
const CHAIN_GAIN_RISE = 1.4;
const CHAIN_GAIN_FALL = 0.5;
/** A chain at least this long lets one slow ring go when it breaks (the lighthouse exhales). */
const EXHALE_COMBO = 3;
/** The smallest share of a pitch a slat ever covers (the blinds edge-on). */
const FILL_MIN = 0.06;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** The acts of play as smooth weights (0..1) from the surge's level. */
const warmOf = (level) => smooth(0.15, 0.5, level);
const hotOf = (level) => smooth(0.45, 0.85, level);

const PARTS = ['sky', 'smoke', 'sea', 'tower'];

export class CosmicNoirWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]
     * @param {boolean} [params.capture=false]  deterministic captures: no wall-clock anywhere
     * @param {boolean} [params.floatTarget]    paint the smoke into a half-float target (default: ask the renderer)
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, floatTarget,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.floatTarget = floatTarget ?? supportsFloatTargets(renderer);
        this.root = new THREE.Group();
        this.root.name = 'CosmicNoir';
        this.parts = {};
        this.disposables = [];
        this.textures = [];
        this.u = null;
        this.smoke = null;
        this.smokeOn = true;
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        this.anchor = pulsarAnchor(this.aspect);
        /** Where the sea's horizon lies on screen (fraction, y down): set with the camera. */
        this.horizonY = 0.66;
        this.basis = spinBasis();
        this._camera = null;
        this._rest = new THREE.PerspectiveCamera(50, 16 / 9, REST_RIG.near, REST_RIG.far);
        this._f = new THREE.Vector3(0, 0, -1);
        this._r = new THREE.Vector3(1, 0, 0);
        this._up = new THREE.Vector3(0, 1, 0);
        this._ray = new THREE.Vector3();
        this._v = new THREE.Vector3();
        this._basis = new THREE.Matrix4();
        this._point = { x: 0.5, y: 0.5 };
        this._from = [0, 0, 0];
        this._beam = [1, 0, 0];
        this._stock = {};
        this._night = {};
        this._strike = {};
        /** Hold the night on one act (captures, the playground's `night=`): a place on the round, or null. */
        this.nightHold = null;
        this.weather = {
            act: NIGHT_ACTS[0].name, cloud: 0, rain: 0, storm: 0, lightning: 0, bolt: 0,
        };
        this._post = {
            flash: 0,
            negative: 0,
            cue: 0,
            cuePos: { x: 0.88, y: 0.17 },
            bloomBoost: 0,
            exposure: 1,
            solar: 0,
            contrast: 0,
            vignette: 0.55,
            dust: 1,
            iris: 0,
            irisAt: { x: 0.2, y: 0.27 },
            roll: -1,
            stock: this._stock,
        };
        this.meteorSlots = Array.from({ length: METEOR_SLOTS }, () => ({
            birth: -1e6, life: 1, from: [0, 1, 0], to: [0, 1, 0], gain: 0, width: 0.002, tail: 0.3,
        }));
        this._head = [0, 0, 0];
        this._tail = [0, 0, 0];
        /** How far the weather hot play draws in has brewed (0 .. 1): slow to come, slower to go. */
        this.brew = 0;
        this.echoSlots = Array.from({ length: ECHO_SLOTS }, () => ({ birth: -1e6, strength: 0, width: 1 }));
        this.puffSlots = Array.from({ length: PUFF_SLOTS }, () => ({
            birth: -1e6, from: [0, 0, 0], vel: [0, 0, 0], smoke: 0, ember: 0,
        }));
        /** The heat of play (shared): what the world wears as it builds. */
        this.surge = new GameplaySurge();
        /** The pulsar's flare and the print's lift: every clear adds to what is still lit. */
        this.flareSwell = new Swell({ release: 0.6, ceiling: 2.2, knee: 1.4 });
        this.flashSwell = new Swell({ release: 0.3, ceiling: 0.5, knee: 0.3 });
        /** Smoke in the room: locks fill it; it clears slower than the surge cools. */
        this.smokeSwell = new Swell({
            release: 7, ceiling: 1, knee: 0.6, headroom: 1.3,
        });
        /** The perfect clear's crown, and a back-to-back's warmth in the print. */
        this.crownSwell = new Swell({
            attack: 0.1, release: 1.8, ceiling: 1.2, knee: 0.9,
        });
        this.tintSwell = new Swell({
            attack: 0.12, release: 2.2, ceiling: 1, knee: 0.7,
        });
        /** The far lighthouse answers the great moments (four lines, a crown, a new reel). */
        this.answerSwell = new Swell({
            attack: 0.12, release: 1.1, ceiling: 1.6, knee: 1.1,
        });
        /** The sea's surge: the great moments raise the rollers, so the next waves break hard. */
        this.surgeSwell = new Swell({
            attack: 1.3, release: 7, ceiling: 1.2, knee: 0.9,
        });
        this.crossSwell = new Swell({
            attack: 0.21, release: 0.85, ceiling: 1, knee: 0.74,
        });
        this.twistSwell = new Swell({
            attack: 0.16, release: 0.68, ceiling: 1, knee: 0.76,
        });
        this.cascadeSwell = new Swell({
            attack: 0.12, release: 1.24, ceiling: 1, knee: 0.84,
        });
        this.swells = [
            this.crossSwell, this.twistSwell, this.cascadeSwell, this.flareSwell, this.flashSwell,
            this.smokeSwell, this.crownSwell, this.tintSwell, this.answerSwell, this.surgeSwell,
        ];
        /**
         * The waves breaking on the rock. A wave keeps its row for as long as it lives (crest k
         * takes row k mod ROLLER_SLOTS; the last row is the wave a great moment calls up), so the
         * spray in the air never changes hands.
         */
        this.splashSlots = Array.from({ length: SPLASH_SLOTS }, () => ({
            age: 100, strength: 0, seed: 0, index: -1,
        }));
        this.heat = {
            level: 0, fever: 0, punch: 0, stage: 0, warm: 0, hot: 0,
        };
        this.resetState(0);
    }

    /** Everything the choreography remembers. */
    resetState(time) {
        this.time = time;
        this.combo = 0;
        this.level = 1;
        /** The steps the level-ups have taken (a level-up adds one), and the same eased (the print turns). */
        this.levelSteps = 0;
        this.levelPlace = 0;
        this.flash = 0;
        this.flare = 0;
        this.negativeBirth = -1e6;
        this.negativeAmp = 0;
        /** How far the last flashbulb was a solarisation (the heat it fired in). */
        this.negativeSolar = 0;
        /** Two reel changes' marks: a second inside the first waits its turn. */
        this.cueBirths = [-1e6, -1e6];
        /** The last fork of lightning an event called down: when, how bright, its seed and bearing. */
        this.crownBirth = -1e6;
        this.twistBirth = -1e6;
        this.boltBirth = -1e6;
        this.boltGain = 0;
        this.boltSeed = 0.5;
        this.boltBearing = 0.5;
        /** The turn the beam still has to whip round (a twist), and the reel change's gate roll. */
        this.whipTurn = 0;
        this.rollBirth = -1e6;
        /** When the last run ended (the iris closes on the lamp), and how far the iris has closed. */
        this.runOver = -1e6;
        this.iris = 0;
        this.brew = 0;
        this.meteorSlots?.forEach((slot) => {
            slot.birth = -1e6;
            slot.gain = 0;
        });
        this.chainGain = 0;
        /** Difficult clears in a row that were back-to-back. */
        this.b2bRun = 0;
        this.surge.reset();
        this.swells.forEach((swell) => swell.reset());
        Object.assign(this.heat, {
            level: 0, fever: 0, punch: 0, stage: 0, warm: 0, hot: 0,
        });
        this.queue = [];
        this.echoCursor = 0;
        this.puffCursor = 0;
        this.counts = {
            locks: 0,
            clears: 0,
            quads: 0,
            levels: 0,
            crowns: 0,
            spins: 0,
            negatives: 0,
            waves: 0,
            bolts: 0,
            meteors: 0,
            showers: 0,
            overs: 0,
            called: 0,
        };
        // The clocks a rate drives: closed form until gameplay bends them.
        const motion = this.reducedMotion ? 0.4 : 1;
        this.spinRate = SPIN_REST * motion;
        this.spinPhase = (SPIN_REST * motion * time) % TAU;
        this.cageSpin = 0;
        this.cageTurn = (CAGE_TURN * motion * time) % TAU;
        this.cageFill = CAGE.fillClosed;
        this.drift = SMOKE.wind.map((w) => w * motion * time);
        this.curl = CURL_RATE.map((c) => c * motion * time);
        /** How far the sea's layers have run through their tiles (swell u, v, billow u, v, wisp u, v). */
        this.seaRun = DRIFT_RATES.map((rate) => wrap1(rate * motion * time));
        /** How far the cloud's two fields have run (tiles), and the rain's clock. */
        this.cloudRun = CLOUD_RATES.map((rate) => wrap1(rate * motion * time));
        this.skyClock = motion * time;
        this.rainClock = (motion * time) % RAIN_WRAP;
        this.seaHeave = 1;
        // The rollers: the crests and the sets on their own clocks, and the waves breaking now.
        // All of it follows from the clock, so a seek lands on the same sea, plumes and all.
        const rollRate = ROLLER_RATE * motion;
        this.rollTurn = rollRate * time;
        this.setTurn = ROLLER_SET_RATE * motion * time;
        this.seaSurge = 0;
        const broken = Math.floor(this.rollTurn + SHORE_TURN);
        const called = this.splashSlots[ROLLER_SLOTS];
        called.age = 100;
        called.strength = 0;
        called.index = -1;
        for (let k = 0; k < ROLLER_SLOTS; k++) {
            const index = broken - k;
            const slot = this.splashSlots[((index % ROLLER_SLOTS) + ROLLER_SLOTS) % ROLLER_SLOTS];
            const met = (index - SHORE_TURN) / rollRate; // when that crest met the shore
            const live = index >= 1 && time - met <= SPLASH.life;
            slot.index = live ? index : -1;
            slot.age = live ? time - met : 100;
            slot.strength = live
                ? splashStrength(rollerSet(ROCK.shore, ROLLER_SET_RATE * motion * met), 0) * (this.reducedMotion ? 0.6 : 1)
                : 0;
            slot.seed = live ? (index * 0.618034) % 1 : 0;
        }
        this.echoSlots.forEach((slot) => {
            slot.birth = -1e6;
            slot.strength = 0;
        });
        this.puffSlots.forEach((slot) => {
            slot.birth = -1e6;
            slot.smoke = 0;
            slot.ember = 0;
        });
    }

    build() {
        const { tier } = this;
        const baked = bakeSmokeNoise(SMOKE_SEED, tier.noise);
        const smoke = createSmokeTexture(baked.near, tier.noise);
        const smokeFar = createSmokeTexture(baked.far, baked.farSize, 'cosmic-noir-smoke-far');
        const seaField = bakeSeaField(SEA_SEED, tier.sea);
        const sea = createSeaTexture(seaField.levels, seaField.size);
        const laceField = bakeFoamLace(LACE_SEED, LACE_SIZE);
        const lace = createLaceTexture(laceField.data, laceField.size);
        const rock = createRockTexture(bakeRockField(ROCK_SEED, tier.rock));
        const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
        placeholder.needsUpdate = true;
        this.textures.push(smoke, smokeFar, sea, lace, rock, placeholder);
        const u = createNoirUniforms({
            smoke,
            smokeFar,
            sea,
            seaSize: seaField.size,
            lace,
            rock,
            target: placeholder,
            floatTarget: this.floatTarget,
        });
        this.u = u;
        const { a, e1, e2 } = this.basis;
        u.spin.value.set(a[0], a[1], a[2]);
        u.spinE1.value.set(e1[0], e1[1], e1[2]);
        u.spinE2.value.set(e2[0], e2[1], e2[2]);
        u.pulsar.value.set(0, PULSAR.height, -PULSAR.depth);

        this.smoke = createSmoke(u, {
            march: tier.march,
            shadow: tier.shadow,
            fine: tier.fine,
            tower: tier.tower,
            air: tier.air,
            wisps: tier.wisps,
            detail: tier.detail,
            skyLayers: tier.skyLayers,
        });
        this.parts.tower = createBeacon(u, tier.detail);
        this.root.add(this.parts.tower.mesh);
        this.disposables.push(this.parts.tower);
        this.parts.terns = createTerns(u);
        this.root.add(this.parts.terns.mesh);
        this.disposables.push(this.parts.terns);
        this.parts.sky = this.smoke;
        this.root.add(this.smoke.mesh);
        this.disposables.push(this.smoke);
        // What a breaking wave throws up the rock: billows of spray laid over the backdrop, and
        // the drops it flings off, added to it.
        this.burst = createBurst(u, tier.burst);
        this.spray = createDrops(u, tier.spray);
        this.parts.burst = this.burst;
        this.parts.spray = this.spray;
        this.root.add(this.burst.mesh, this.spray.mesh);
        this.disposables.push(this.burst, this.spray);

        this.resetState(this.time);
        this.applyStock(1);
        this.compose();
        this.scene.add(this.root);
        return this;
    }

    /**
     * Draw only the named parts (captures, bisecting a look): `sky` (always drawn), `smoke` (the
     * light in the air), `sea` (with what its waves throw up), `tower`.
     */
    showOnlyParts(names) {
        const keep = new Set(names);
        this.smokeOn = keep.has('smoke');
        if (this.parts.tower) this.parts.tower.mesh.visible = keep.has('tower');
        this.smoke?.show({ sea: keep.has('sea'), tower: keep.has('tower') });
        if (this.spray) this.spray.mesh.visible = keep.has('sea');
        if (this.burst) this.burst.mesh.visible = keep.has('sea');
        if (!this.smokeOn && this.smoke) {
            // Paint the target clear once (no smoke, full transmittance).
            this._clearTarget = true;
        }
    }

    setViewport(bufferWidth, bufferHeight, aspect) {
        if (this.u && bufferWidth > 0 && bufferHeight > 0) {
            this.u.viewport.value.set(bufferWidth, bufferHeight);
            this.smoke?.resize(bufferWidth, bufferHeight, this.tier.scale);
        }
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
        // The reel change's cue mark sits top right of the picture, clear of the HUD.
        const hud = this.layout?.hud;
        this._post.cuePos.x = Math.min(0.93, Math.max(0.86, hud ? hud.x1 + 0.08 : 0.88));
        this._post.cuePos.y = this.aspect < 0.9 ? 0.07 : 0.17;
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
    }

    /** Jump the clock (captures): drops every event in flight. The level's steps are kept. */
    seek(time) {
        const { levelSteps, level } = this;
        this.resetState(Math.max(0, time));
        this.levelSteps = levelSteps;
        this.levelPlace = levelSteps;
        this.level = level;
        this.applyStock(1);
    }

    /**
     * A new run: no chain in flight. The clock, the print's stock and where the lighthouse stands
     * run on: a new run keeps the existing print grade.
     */
    resetSession() {
        this.combo = 0;
        this.level = 1;
        this.b2bRun = 0;
        this.queue = [];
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

    // ── The lantern's place in the frame ────────────────────────────────────────

    /**
     * Turn a camera at the origin so that the lamp hangs at the anchor for this aspect: it looks
     * aside and up by exactly what puts the lamp there, with no roll, so the sea's horizon is level.
     */
    aim(camera, fov, yawOff = 0, pitchOff = 0, roll = 0) {
        const a = this.anchor;
        const pose = lampPose(a.x, a.y, fov, this.aspect);
        this.horizonY = pose.horizon;
        const pitch = pose.pitch + pitchOff;
        const yaw = pose.yaw + yawOff;
        const f = this._f.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
        const r = this._r.set(Math.cos(yaw), 0, Math.sin(yaw));
        const up = this._up.copy(r).cross(f).normalize();
        if (roll) {
            const c = Math.cos(roll);
            const s = Math.sin(roll);
            const rx = r.x * c + up.x * s;
            const ry = r.y * c + up.y * s;
            const rz = r.z * c + up.z * s;
            up.set(up.x * c - r.x * s, up.y * c - r.y * s, up.z * c - r.z * s);
            r.set(rx, ry, rz);
        }
        this._ray.copy(f).negate();
        this._basis.makeBasis(r, up, this._ray);
        camera.quaternion.setFromRotationMatrix(this._basis);
    }

    /** The rest camera for the current aspect (what the composition is measured in). */
    restCamera() {
        const cam = this._rest;
        cam.fov = fovForAspect(this.aspect);
        cam.aspect = this.aspect;
        cam.near = REST_RIG.near;
        cam.far = REST_RIG.far;
        cam.updateProjectionMatrix();
        cam.position.set(0, 0, 0);
        this.aim(cam, cam.fov);
        cam.updateMatrixWorld();
        return cam;
    }

    /** Where the composition wants the pulsar for this aspect. */
    compose() {
        this.anchor = pulsarAnchor(this.aspect);
        if (!this.u) return;
        const { x, y } = this.anchor;
        const fov = fovForAspect(this.aspect);
        const { yaw } = lampPose(x, y, fov, this.aspect);
        const half = Math.tan((fov * DEG) / 2) * this.aspect;
        const narrow = 1 - smooth(0.65, 1.58, this.aspect);
        // A 4:3 window leaves little space beyond the score panel. Hold the
        // bright centre beyond its edge until the portrait layout takes over.
        const compact = smooth(0.94, 1.31, this.aspect) * (1 - smooth(1.36, 1.8, this.aspect));
        const bearing = yaw + Math.atan(half * (0.677 - 0.17 * narrow + 0.16 * compact));
        // On a phone the two lights share the small strip of sky above the queue.
        const portrait = 1 - smooth(0.54, 0.9, this.aspect);
        const altitude = (GALAXY.altitude - 5.2 * narrow + 9.8 * portrait) * DEG;
        this.disc = galaxyFrame(bearing, altitude);
        this.u.galaxyDir.value.fromArray(this.disc.dir);
        this.u.galaxyMajor.value.fromArray(this.disc.major);
        this.u.galaxyMinor.value.fromArray(this.disc.minor);
        this.u.discScale.value = Math.max(1 + 0.2 * compact, 0.75 / this.aspect);
        this.u.farDir.value.fromArray(skyDir(
            bearing + (FAR_LAMP.bearing - GALAXY.bearing) * DEG,
            FAR_LAMP.altitude * DEG,
        ));
    }

    // ── Camera ──────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        const t = sim.time;
        // The staged gameplay is flushed between this and update(): it must carry this frame's time.
        this.time = t;
        const calm = this.reducedMotion ? 0 : 1;
        const fov = fovForAspect(this.aspect);
        if (camera.fov !== fov || camera.near !== REST_RIG.near || camera.far !== REST_RIG.far) {
            camera.fov = fov;
            camera.near = REST_RIG.near;
            camera.far = REST_RIG.far;
            camera.updateProjectionMatrix();
        }
        // A slow drift, as of a camera on a dolly in a still room, and the pointer leaning the
        // view: the near smoke slides against the lantern.
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        camera.position.set(
            (Math.sin(t * 0.041) * 0.32 + Math.sin(t * 0.017 + 1.3) * 0.18 + px * 0.35) * calm,
            (Math.sin(t * 0.033 + 0.7) * 0.18 + Math.sin(t * 0.013) * 0.1 - py * 0.22) * calm,
            Math.sin(t * 0.021 + 2.0) * 0.4 * calm,
        );
        // Each hit of play jolts the picture a little in the gate (the punch rides on a floor under
        // rapid locks, so it never flickers): off under reduced motion.
        const jolt = this.heat.punch * calm;
        const yaw = (Math.sin(t * 0.027 + 2.1) * 0.006 - px * 0.012) * calm;
        const pitch = (Math.sin(t * 0.023) * 0.004 + py * 0.008) * calm - jolt * 0.005;
        const roll = Math.sin(t * 0.019) * 0.006 * calm + jolt * 0.0018;
        this.aim(camera, fov, yaw, pitch, roll);
        // The shared breath (shared/camera-breath.js) on top, turning the view only: off under
        // reduced motion.
        applyCameraBreath(camera, t, { scale: this.reducedMotion ? 0 : 1 });
        camera.updateMatrixWorld();
        this._camera = camera;
    }

    /** The world point `depth` in front of the camera along a screen point (fractions, y down). */
    screenToWorld(sx, sy, depth, out = this._from) {
        const camera = this._camera;
        if (!camera) {
            out[0] = 0;
            out[1] = 0;
            out[2] = -depth;
            return out;
        }
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const fwd = this._v.set(0, 0, -1).applyQuaternion(camera.quaternion);
        const k = depth / Math.max(0.2, this._ray.dot(fwd));
        out[0] = camera.position.x + this._ray.x * k;
        out[1] = camera.position.y + this._ray.y * k;
        out[2] = camera.position.z + this._ray.z * k;
        return out;
    }

    /**
     * The point of the sea of smoke under a screen point (fractions, y down), no further out than
     * PUFF_REACH; a point above the horizon is taken at that reach on its bearing.
     */
    seaAt(sx, sy, out = this._from) {
        const camera = this._camera;
        let dx = 0;
        let dy = -0.3;
        let dz = -1;
        let ox = 0;
        let oy = 0;
        let oz = 0;
        if (camera) {
            this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
            dx = this._ray.x;
            dy = this._ray.y;
            dz = this._ray.z;
            ox = camera.position.x;
            oy = camera.position.y;
            oz = camera.position.z;
        }
        const drop = Math.max(0.2, oy - SEA.level);
        const flat = Math.hypot(dx, dz) || 1;
        // Along the ground: as far as the ray goes before it meets the sea, capped.
        const reach = dy < -1e-3 ? Math.min(PUFF_REACH, (drop / -dy) * flat) : PUFF_REACH;
        out[0] = ox + (dx / flat) * reach;
        out[1] = SEA.level;
        out[2] = oz + (dz / flat) * reach;
        return out;
    }

    // ── Gameplay ────────────────────────────────────────────────────────────────

    /** The card a board sits in (several boards: each has its own), else every card as one. */
    cardFor(board) {
        const cards = this.layout?.cards;
        if (board && cards?.length > 1) {
            const cx = (board.x0 + board.x1) * 0.5;
            const cy = (board.y0 + board.y1) * 0.5;
            for (let i = 0; i < cards.length; i++) {
                const c = cards[i];
                if (cx >= c.x0 && cx <= c.x1 && cy >= c.y0 && cy <= c.y1) return c;
            }
        }
        return cardUnion(this.layout);
    }

    /**
     * Do something at `time`, which may be a moment ahead: the frame that reaches it fires it,
     * stamped with its own moment. Two events that fall in the same frame both happen.
     */
    schedule(time, kind, data = null) {
        const q = this.queue;
        let i = q.length;
        while (i > 0 && q[i - 1].time > time) i -= 1;
        q.splice(i, 0, { time, kind, data });
    }

    /** Fire everything the clock has reached. */
    drain(t) {
        const q = this.queue;
        while (q.length && q[0].time <= t) {
            const { time, kind, data } = q.shift();
            if (kind === 'echo') this.echo(time, data);
            else if (kind === 'bolt') this.strike(time, data);
        }
    }

    /**
     * A light echo leaves the pulsar. It takes the slot with the least light left (a spent one
     * first, the oldest of equals), so the rings still crossing the smoke run on: a quad's four
     * join them.
     */
    echo(time, { strength, width }) {
        let pick = 0;
        let least = Infinity;
        for (let i = 0; i < ECHO_SLOTS; i++) {
            const slot = this.echoSlots[i];
            const age = time - slot.birth;
            const left = age < 0 || age > ECHO_LIFE ? 0 : slot.strength * (1 - smooth(ECHO_LIFE * 0.5, ECHO_LIFE, age));
            if (left < least - 1e-9 || (Math.abs(left - least) <= 1e-9 && slot.birth < this.echoSlots[pick].birth)) {
                least = left;
                pick = i;
            }
        }
        const slot = this.echoSlots[pick];
        this.echoCursor += 1;
        slot.birth = time;
        slot.strength = strength;
        slot.width = width;
    }

    /** The direction of a screen point (fractions, y down) through the camera. */
    skyDirAt(sx, sy, out = [0, 0, 0]) {
        const camera = this._camera;
        if (!camera) return skyDir((sx - 0.2) * 1.4, (0.66 - sy) * 0.8, out);
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        out[0] = this._ray.x;
        out[1] = this._ray.y;
        out[2] = this._ray.z;
        return out;
    }

    /**
     * A meteor crosses the sky from one direction to another (unit vectors) in `life` seconds, from
     * `time` on (which may be a moment ahead). It takes a spent slot, else the oldest.
     */
    meteor(time, {
        from, to, life = 0.7, gain = 1, width = 0.0018, tail = 0.34,
    }) {
        // (The last row is kept for the meteor that falls by itself.)
        let pick = this.meteorSlots[0];
        for (let i = 0; i < METEOR_SLOTS - 1; i++) {
            const slot = this.meteorSlots[i];
            if (slot.birth + slot.life < pick.birth + pick.life) pick = slot;
        }
        pick.birth = time;
        pick.life = life;
        pick.gain = gain;
        pick.width = width;
        pick.tail = tail;
        for (let k = 0; k < 3; k++) {
            pick.from[k] = from[k];
            pick.to[k] = to[k];
        }
        this.counts.meteors += 1;
    }

    /** A shower out of the galaxy: every meteor leaves the same point of the sky, up and outward. */
    shower(time) {
        const base = this.counts.showers * 31 + 7;
        for (let i = 0; i < SHOWER.count; i++) {
            const h = (salt) => strikeHash(base + i, salt);
            // (Up and outward only: under the galaxy is the sea.)
            const turn = Math.PI * (0.11 + 0.92 * ((((i * 5) % SHOWER.count) + h(21)) / SHOWER.count));
            const c = Math.cos(turn);
            const s = Math.sin(turn);
            const { dir, right, up } = this.disc;
            const reach = (far) => dir.map((g, k) => g + (right[k] * c + up[k] * s) * far);
            this.meteor(time + (i / SHOWER.count) * SHOWER.span * (0.6 + 0.4 * h(22)) + 0.08 * h(23), {
                from: reach(0.07 + 0.12 * h(24)),
                to: reach(0.38 + 0.56 * h(25)),
                life: 0.75 + 0.45 * h(26),
                gain: 0.9 + 0.8 * h(27),
                width: 0.001 + 0.00094 * h(28),
                tail: 0.62,
            });
        }
        this.counts.showers += 1;
    }

    /** The beam whips round (a twist turns the lamp itself): `turns` of it, eased, on top of its own turn. */
    whip(turns = 1) {
        if (this.reducedMotion) return;
        this.whipTurn = Math.min(TAU * 2, this.whipTurn + TAU * turns);
    }

    /** A run has ended: the iris closes on the lamp, and the lighthouse lets one slow ring go. */
    onGameOver() {
        if (!this.u) return;
        this.runOver = this.time;
        this.schedule(this.time, 'echo', { strength: 0.3, width: 1.9 });
        this.counts.overs += 1;
    }

    /** A new run begins: the iris opens. */
    onSessionStart() {
        this.runOver = -1e6;
    }

    /** The smoke a puff still holds at `time` (0 once it is gone). */
    puffLeft(slot, time) {
        const age = time - slot.birth;
        if (age < 0 || age > PUFF_LIFE || slot.smoke <= 0) return 0;
        return slot.smoke * Math.exp(-age / 1.9);
    }

    /**
     * A piece locked: it goes under the sea of smoke beside the card. An ember glows up through the
     * smoke, a puff rises off it and rings of ripples run out. `u` = its column as a fraction of
     * the board width (the left half lands left of the card, the right half right of it), `rows` =
     * the visible rows it covers (the lower it locked, the nearer the eye it lands); `screen`
     * (fractions) replaces the board point (the meditation mode's clicks).
     */
    onLock({
        u = 0.5, rows = null, hardDrop = false, player = 0, screen = null,
    } = {}) {
        if (!this.u) return;
        let px = 0.5;
        let depth = 1;
        let side = -1;
        // Each lands a little apart from the last (a fixed spread: a replay is the same sea).
        const spread = ((this.puffCursor + 1) * 0.618034) % 1;
        if (screen && Number.isFinite(screen.x) && Number.isFinite(screen.y)) {
            px = screen.x;
            depth = clamp01((screen.y - 0.2) / 0.7);
            side = px < 0.5 ? -1 : 1;
        } else {
            const board = boardFor(this.layout, player);
            const card = this.cardFor(board);
            side = u < 0.5 ? -1 : 1;
            if (board) {
                const row = Array.isArray(rows) && rows.length ? rows[Math.floor(rows.length / 2)] : 19;
                boardPoint(board, u, row, this._point);
                depth = clamp01((row + 1) / 20);
                // It lands beside the card's nearer side edge, where the sea shows.
                px = this._point.x;
                if (card) px = (side < 0 ? card.x0 : card.x1) + side * (0.02 + 0.07 * spread);
            }
        }
        // The sea runs from the horizon to the bottom of the frame: a low lock lands near the eye.
        const top = Math.min(0.9, this.horizonY + 0.05);
        const py = top + (0.955 - top) * (0.25 + 0.75 * depth) * (0.9 + 0.1 * spread);
        const t = this.time;
        // The puff with the least smoke left makes room; what it still held thins into the room.
        let slot = this.puffSlots[0];
        let least = Infinity;
        for (let i = 0; i < PUFF_SLOTS; i++) {
            const left = this.puffLeft(this.puffSlots[i], t);
            if (left < least - 1e-9 || (Math.abs(left - least) <= 1e-9 && this.puffSlots[i].birth < slot.birth)) {
                least = left;
                slot = this.puffSlots[i];
            }
        }
        if (least > 0) this.smokeSwell.hit(least * 0.25, t);
        this.puffCursor += 1;
        this.surge.lock({ hardDrop }, t);
        this.smokeSwell.hit(hardDrop ? 0.07 : 0.045, t);
        const from = this.seaAt(px, py, [0, 0, 0]);
        const out = this.seaAt(px + side * 0.05, py, [0, 0, 0]);
        const speed = (hardDrop ? 1.6 : 1.1) * (this.reducedMotion ? 0.4 : 1);
        const len = Math.hypot(out[0] - from[0], out[2] - from[2]) || 1;
        slot.birth = t;
        slot.from = from;
        // It rises off the sea and drifts away from the card.
        slot.vel = [((out[0] - from[0]) / len) * speed * 0.8, speed * 0.75, ((out[2] - from[2]) / len) * speed * 0.8];
        slot.smoke = hardDrop ? 1.0 : 0.75;
        // Each puff its own billows (a fixed spread: a replay is the same puff).
        slot.seed = ((this.puffCursor * 0.618034) % 1) * 7.0;
        slot.ember = hardDrop ? 7.2 : 3.6;
        slot.hard = hardDrop;
        this.counts.locks += 1;
    }

    /**
     * Lines cleared: the pulsar flares and an echo per line leaves it. Four lines: the flashbulb.
     * `cascade` = the wave's depth (each wave rings deeper, wider and quicker than the last);
     * `crown` = a perfect clear that settled after its clear's last wave (the director says so):
     * the crown alone, on the clear still ringing.
     */
    onClear({
        lines = 1, twist = false, perfect = false, cascade = 1, combo = 1, b2b = false, crown = false,
    } = {}) {
        if (!this.u) return;
        const t = this.time;
        if (crown) {
            this.surge.crown(t);
            this.crownLight(t);
            return;
        }
        const n = Math.max(1, Math.min(4, Math.round(Number(lines) || 1)));
        const quad = n >= 4 || perfect;
        const depth = Math.max(1, Math.min(10, Math.round(Number(cascade) || 1)));
        // The heat: a cascade's later waves count as waves of the clear already counted.
        if (n === 2 && !twist && !perfect) this.crossSwell.hit(1, t);
        if (depth >= 2) {
            this.surge.wave(t);
            this.cascadeSwell.hit(Math.min(1, 0.31 * depth), t);
        } else {
            this.surge.clear({
                lines: n, cascade: depth, combo, twist, perfect, b2b,
            }, t);
        }
        const deep = depth - 1;
        const { hot } = this.heat;
        const echoes = quad ? 4 : Math.min(4, n + (depth >= 3 ? 1 : 0));
        const gap = (quad ? 0.09 : 0.14) / (1 + 0.15 * deep);
        // Dim: the masses are mostly unlit and thick, so any light at all shows all of them. Deeper
        // waves ring brighter and wider; hot play draws its rings finer (crisper in the smoke).
        const strength = (quad ? 0.8 : 0.25 + 0.08 * n) * Math.min(1.8, 1 + 0.2 * deep);
        const width = (quad ? 1.3 : 1.0) * Math.min(1.7, 1 + 0.12 * deep) * (1 - 0.22 * hot);
        for (let i = 0; i < echoes; i++) {
            this.schedule(t + i * gap, 'echo', { strength, width });
        }
        let flare = (quad ? 1.6 : 0.5 + 0.15 * n) * (1 + 0.15 * deep);
        if (twist) flare += 0.3;
        if (b2b) flare += 0.3;
        this.flareSwell.hit(flare, t);
        this.flashSwell.hit(quad ? 0.3 : 0.08 + 0.04 * n, t);
        if (quad) {
            if (this.reducedMotion) {
                this.flashSwell.hit(0.15, t);
            } else if (t - this.negativeBirth >= NEGATIVE_GAP) {
                this.negativeBirth = t;
                this.negativeAmp = perfect ? 1 : 0.92;
                // Fired in hot play the flashbulb solarises: the blacks stay black.
                this.negativeSolar = smooth(0.3, 0.75, this.heat.level);
                this.counts.negatives += 1;
            } else {
                // Too soon for another frame-wide flip: its light goes into the lantern instead.
                this.flareSwell.hit(0.6, t);
                this.crownSwell.hit(0.25, t);
            }
            this.cageSpin += 1.4;
            // The far light answers, a breath later; a great wave breaks over the rock at once,
            // and the sea gathers itself: the next waves break hard.
            this.answerSwell.hit(1, t + 0.9);
            this.surgeSwell.hit(1, t);
            this.callWave();
            this.counts.quads += 1;
        }
        // A twist turns the lamp itself: the beam whips once round the sea, and the slats spin.
        if (twist) {
            this.cageSpin += 3.2;
            this.whip(1);
            this.twistBirth = t;
            this.twistSwell.hit(1, t);
        }
        // Three lines: a meteor crosses the sky over the board, from the galaxy's side.
        if (n === 3 && !quad && depth === 1) {
            this.meteor(t + 0.12, {
                from: this.skyDirAt(0.965, 0.099),
                to: this.skyDirAt(0.24, 0.366),
                life: 1.05,
                gain: 1.6,
                width: 0.0026,
                tail: 0.6,
            });
        }
        // A deeper wave turns the cage a little more.
        if (deep > 0) this.cageSpin += 0.4 * Math.min(4, deep);
        // A deep cascade and a back-to-back stir the sea too.
        if (depth >= 3) this.surgeSwell.hit(0.3, t);
        if (b2b) this.surgeSwell.hit(0.35, t);
        if (b2b) {
            // Consecutive back-to-backs increase contrast as the double ring rolls out.
            this.b2bRun += 1;
            this.schedule(t + 0.07, 'echo', { strength: strength * 0.9, width: width * 1.15 });
            this.tintSwell.hit(0.4 + 0.15 * Math.min(3, this.b2bRun - 1), t);
            this.cageSpin += 1.0;
            // And the sky answers: a fork of lightning to the sea beside the board, once the
            // flashbulb (if this was four lines) has gone.
            this.schedule(t + BOLT_AFTER, 'bolt', { gain: Math.min(1.3, 0.8 + 0.15 * this.b2bRun) });
        } else if (!quad && !twist && depth === 1) {
            this.b2bRun = 0;
        }
        if (perfect) this.crownLight(t);
        this.counts.clears += 1;
    }

    /** The perfect clear's crown: on whatever is still ringing, never a second flashbulb. */
    crownLight(t) {
        this.answerSwell.hit(0.8, t + 0.7);
        this.surgeSwell.hit(0.7, t);
        this.callWave();
        this.crownBirth = t;
        this.crownSwell.hit(1, t);
        this.flareSwell.hit(0.8, t);
        this.flashSwell.hit(0.1, t);
        this.schedule(t, 'echo', { strength: 0.6, width: 1.6 });
        this.schedule(t + 0.2, 'echo', { strength: 0.5, width: 1.9 });
        this.cageSpin += 1.0;
        // The galaxy blazes and lets a shower of meteors go.
        this.shower(t + 0.15);
        this.counts.crowns += 1;
    }

    /** A twist that cleared nothing: a smaller turn of the cage and a faint ring. */
    onSpin() {
        if (!this.u) return;
        const t = this.time;
        this.surge.spin(t);
        this.cageSpin += 1.6;
        this.whip(0.5);
        this.twistBirth = t;
        this.twistSwell.hit(0.52, t);
        this.flareSwell.hit(0.25, t);
        this.schedule(t, 'echo', { strength: 0.18, width: 0.8 });
        this.counts.spins += 1;
    }

    /** The true combo changed (0 = the chain broke). A long chain lets one slow ring go. */
    onCombo(combo) {
        const next = Math.max(0, Math.round(Number(combo) || 0));
        if (next === 0 && this.combo >= EXHALE_COMBO && this.u) {
            this.schedule(this.time, 'echo', {
                strength: 0.22 + 0.025 * Math.min(8, this.combo - EXHALE_COMBO), width: 1.7,
            });
        }
        this.combo = next;
    }

    /**
     * A new level: a reel change. The cue marks flash and the print turns one stock along the line
     * (it also drifts there by itself, a stock every STOCK_STEP seconds). A level jump counts at
     * most three steps; a LOWER level is a new game, whose first level-up is one step: a new run
     * never turns the print back.
     */
    levelUp(level, { silent = false } = {}) {
        const next = Math.max(1, Math.round(Number(level) || 1));
        let gained = 0;
        if (next > this.level) gained = Math.min(3, next - this.level);
        else if (next < this.level) gained = Math.min(1, next - 1);
        this.level = next;
        this.levelSteps += gained;
        if (silent) {
            this.levelPlace = this.levelSteps;
            this.applyStock(1);
            return;
        }
        const t = this.time;
        // The reel change's marks: one still running lets the next wait its turn (one already
        // waiting announces this level too).
        const [a, b] = this.cueBirths;
        const last = Math.max(a, b);
        if (last <= t) {
            const birth = t - last < CUE_SPAN ? last + CUE_SPAN : t;
            this.cueBirths[a <= b ? 0 : 1] = birth;
        }
        this.flareSwell.hit(0.5, t);
        this.echo(t, { strength: 0.45, width: 1.4 });
        // The gate rolls once as the new reel takes, and the far light greets it.
        if (!this.reducedMotion) this.rollBirth = t + 0.35;
        this.answerSwell.hit(0.7, t + 1.2);
        this.surge.levelUp(t);
        this.counts.levels += 1;
    }

    /**
     * The live toning: the level's steps, eased (k = 1 snaps), plus the clock's own drift. The PLACE
     * is eased, never the colours, so once a reel change has settled the print is a pure function of
     * the steps and the clock.
     */
    applyStock(k) {
        const target = this.levelSteps;
        this.levelPlace += (target - this.levelPlace) * Math.min(1, k);
        if (Math.abs(target - this.levelPlace) < 1e-3) this.levelPlace = target;
        stockAt(stockPlace(this.levelPlace, this.time), this._stock);
    }

    /**
     * The heat tone over the stock: shadows, highlights and paper toward HEAT_TONE by `k`, and
     * the grain × `grain` (the projector runs hot). Runs on the stock applyStock() just wrote.
     */
    heatTone(k, grain) {
        const stock = this._stock;
        if (k > 0) {
            ['shadow', 'high', 'paper'].forEach((key) => {
                const to = HEAT_TONE[key];
                const at = stock[key];
                for (let c = 0; c < 3; c++) at[c] += (to[c] - at[c]) * k;
            });
        }
        stock.grain *= grain;
    }

    /**
     * A roller has met the rock: it breaks, as hard as its set stood tall and the sea is surging.
     * `index` = which crest (counted from the clock's start), `rate` = the crests' turns a second.
     */
    breakWave(index, rate) {
        const fresh = this.splashSlots[((index % ROLLER_SLOTS) + ROLLER_SLOTS) % ROLLER_SLOTS];
        fresh.index = index;
        // It met the shore a part of this frame ago.
        fresh.age = rate > 0 ? (this.rollTurn + SHORE_TURN - index) / rate : 0;
        fresh.strength = splashStrength(rollerSet(ROCK.shore, this.setTurn), this.seaSurge)
            * (0.85 + 0.15 * this.seaHeave) * (this.reducedMotion ? 0.6 : 1);
        fresh.seed = (index * 0.618034) % 1;
        this.counts.waves += 1;
    }

    /** Where the night stands on its round: the level's steps, the clock, or the act it is held on. */
    nightNow() {
        return this.nightHold !== null ? this.nightHold : nightPlace(this.levelPlace, this.time);
    }

    /** The bearing (radians right of the lighthouse) of a screen column at the horizon. */
    bearingAt(sx) {
        const camera = this._camera;
        if (!camera) return (sx - 0.2) * 1.4;
        this._ray.set(sx * 2 - 1, 1 - this.horizonY * 2, 0.5).unproject(camera).sub(camera.position);
        return Math.atan2(this._ray.x, -this._ray.z);
    }

    /**
     * A fork of lightning falls to the sea, at a screen column clear of the board (fractions), or
     * wherever there is room when none is named.
     */
    strike(time, { gain = 1, column = null } = {}) {
        const seed = ((this.counts.bolts + 1) * 0.618034) % 1;
        // Between the lighthouse and the card, or between the HUD and the galaxy, by turns.
        const hud = this.layout?.hud;
        const card = cardUnion(this.layout);
        const left = card ? Math.max(0.27, card.x0 - 0.06) : 0.31;
        const right = Math.min(0.97, Math.max(hud ? hud.x1 : 0, card ? card.x1 : 0.62) + 0.07);
        const at = column ?? (this.counts.bolts % 2 === 0 ? right : left);
        this.boltBirth = time;
        this.boltGain = gain;
        this.boltSeed = seed;
        this.boltBearing = this.bearingAt(at);
        this.counts.bolts += 1;
    }

    /**
     * A great moment calls a wave up out of turn: it breaks on the rock now, harder than any
     * roller, and goes over the gallery. One at a time: while the last one is still climbing, the
     * call only feeds the sea's surge.
     */
    callWave(strength = CALLED_WAVE) {
        const slot = this.splashSlots[ROLLER_SLOTS];
        if (slot.strength > 0 && slot.age < 2.2) return false;
        slot.age = 0;
        slot.strength = strength * (this.reducedMotion ? 0.6 : 1);
        slot.seed = ((this.counts.called + 1) * 0.381966) % 1;
        slot.index = -1;
        this.counts.called += 1;
        return true;
    }

    /** Hand a rebuilt world (quality change, lost GPU) where this one stood. */
    getCarry() {
        return {
            level: this.level, levelSteps: this.levelSteps,
        };
    }

    takeCarry(carry) {
        if (!carry) return;
        this.level = Math.max(1, Math.round(carry.level || 1));
        this.levelSteps = Math.max(0, Number(carry.levelSteps) || 0);
        this.levelPlace = this.levelSteps;
        this.applyStock(1);
    }

    /** Write the echoes and the puffs as they stand at this moment. */
    writeEvents() {
        const { u } = this;
        const t = this.time;
        // In hot play the light belongs to the beams: the puffs' embers burn a little lower.
        const emberHeat = 1 - 0.3 * this.heat.hot;
        const { echoes } = u.tables;
        let live = 0;
        for (let i = 0; i < ECHO_SLOTS; i++) {
            const slot = this.echoSlots[i];
            const age = t - slot.birth;
            if (age < 0 || age > ECHO_LIFE || slot.strength <= 0) continue;
            const radius = echoRadius(age);
            const gain = slot.strength * smooth(0, 0.06, age) * (1 - smooth(ECHO_LIFE * 0.5, ECHO_LIFE, age));
            echoes[live].set(radius, slot.width * (1 + radius * 0.035), gain, echoSeaRadius(age));
            live += 1;
        }
        u.echoCount.value = live;
        this.echoesLive = live;

        const { puffs } = u.tables;
        let count = 0;
        for (let i = 0; i < PUFF_SLOTS; i++) {
            const slot = this.puffSlots[i];
            const age = t - slot.birth;
            if (age < 0 || age > PUFF_LIFE || slot.smoke <= 0) continue;
            // It drifts off as it slows, and spreads.
            const travel = 1.4 * (1 - Math.exp(-age / 1.4));
            const x = slot.from[0] + slot.vel[0] * travel;
            const y = slot.from[1] + slot.vel[1] * travel;
            const z = slot.from[2] + slot.vel[2] * travel;
            const radius = 0.55 + 1.5 * (1 - Math.exp(-age / 1.1));
            const smoke = slot.smoke * (1 - Math.exp(-age / 0.12)) * Math.exp(-age / 1.9);
            const ember = slot.ember * Math.exp(-age / 0.32) * emberHeat;
            puffs[count * 2].set(x, y, z, radius);
            // A signed seed tags a hard-drop plume without an extra uniform array.
            puffs[count * 2 + 1].set(smoke, ember, slot.hard ? -slot.seed - 1 : slot.seed, age);
            count += 1;
        }
        u.puffCount.value = count;
        this.puffsLive = count;

        // Meteors: the ones an event sent, then the one that may be falling by itself.
        const { meteors } = u.tables;
        let shown = 0;
        const write = (slot, age) => {
            const k = age / slot.life;
            const head = this._head;
            const tail = this._tail;
            const back = Math.max(0, k - slot.tail);
            let hl = 0;
            let tl = 0;
            for (let c = 0; c < 3; c++) {
                head[c] = slot.from[c] + (slot.to[c] - slot.from[c]) * k;
                tail[c] = slot.from[c] + (slot.to[c] - slot.from[c]) * back;
                hl += head[c] * head[c];
                tl += tail[c] * tail[c];
            }
            hl = Math.sqrt(hl) || 1;
            tl = Math.sqrt(tl) || 1;
            const light = slot.gain * smooth(0, 0.14, k) * (1 - smooth(0.68, 1, k));
            meteors[shown * 2].set(head[0] / hl, head[1] / hl, head[2] / hl, light);
            meteors[shown * 2 + 1].set(tail[0] / tl, tail[1] / tl, tail[2] / tl, slot.width);
            shown += 1;
        };
        for (let i = 0; i < METEOR_SLOTS - 1; i++) {
            const slot = this.meteorSlots[i];
            const age = t - slot.birth;
            if (age >= 0 && age <= slot.life && slot.gain > 0) write(slot, age);
        }
        // (A pure function of the clock: one moment in every METEOR_GAP seconds may hold one.)
        const turn = Math.floor(t / METEOR_GAP);
        const fell = (turn + 0.15 + 0.7 * strikeHash(turn, 31)) * METEOR_GAP;
        if (t >= fell && t <= fell + 0.75 && strikeHash(turn, 32) < 0.62 && shown < METEOR_SLOTS) {
            const own = this._ownMeteor || (this._ownMeteor = {
                life: 0.75, from: [0, 1, 0], to: [0, 1, 0], gain: 1, width: 0.0024, tail: 0.45,
            });
            const bearing = 0.15 + 1.2 * strikeHash(turn, 33);
            const altitude = 0.34 + 0.24 * strikeHash(turn, 34);
            skyDir(bearing, altitude, own.from);
            skyDir(bearing - 0.32 + 0.64 * strikeHash(turn, 35), altitude - 0.18, own.to);
            own.gain = 0.7 + 0.7 * strikeHash(turn, 36);
            write(own, t - fell);
        }
        u.meteorCount.value = shown;
        this.meteorsLive = shown;
    }

    // ── Frame ───────────────────────────────────────────────────────────────────

    update(sim, camera = this._camera) {
        const { u } = this;
        if (!u) return;
        const dt = Math.max(0, sim.delta || 0);
        this.time = sim.time;
        const t = this.time;
        const calm = this.reducedMotion;
        const motion = calm ? 0.4 : 1;

        this.cageSpin *= Math.exp(-dt / CAGE_SPIN_FADE);
        this.drain(t);

        // ── The heat of play, and what is still lit ──
        const heat = this.surge.sample(t);
        const warm = warmOf(heat.level);
        const hot = hotOf(heat.level);
        const { fever } = heat;
        Object.assign(this.heat, {
            level: heat.level, fever, punch: heat.punch, stage: heat.stage, warm, hot,
        });
        const flare = this.flareSwell.valueAt(t);
        this.flare = flare;
        this.flash = this.flashSwell.valueAt(t);
        const smokeLoad = this.smokeSwell.valueAt(t);
        const crown = this.crownSwell.valueAt(t);
        const tint = this.tintSwell.valueAt(t);
        this.smokeLoad = smokeLoad;
        this.crown = crown;

        // ── The lighthouse: spin up with the chain and the heat (integrated), open the blinds ──
        const chain = Math.min(SPIN_MAX_COMBO, Math.max(0, this.combo - 1));
        const spinUp = SPIN_PER_COMBO * chain + 0.35 * hot + 0.65 * fever;
        const spinTarget = SPIN_REST * (1 + (calm ? 0.25 : 1) * spinUp) * motion;
        this.spinRate += (spinTarget - this.spinRate) * approach(spinTarget > this.spinRate ? 1.4 : 0.5, dt);
        if (dt === 0) this.spinRate = spinTarget;
        this.spinPhase = (this.spinPhase + this.spinRate * dt) % TAU;
        // A twist's whip: the turn it owes, paid off quickly and smoothly.
        if (this.whipTurn > 1e-4) {
            const paid = this.whipTurn * approach(WHIP_RATE, dt);
            this.spinPhase = (this.spinPhase + paid) % TAU;
            this.whipTurn -= paid;
        }
        this.cageTurn = (this.cageTurn + (CAGE_TURN * motion + this.cageSpin * (calm ? 0.25 : 1)) * dt) % TAU;
        // The chain opens the blinds, and so does the heat; a fever turns them nearly edge-on and
        // the crown all the way.
        const opened = Math.max(Math.min(1, chain / 6), 0.45 * warm + 0.55 * hot);
        const fillTarget = Math.max(
            FILL_MIN,
            CAGE.fillClosed - (CAGE.fillClosed - CAGE.fillOpen) * opened - 0.1 * fever - 0.12 * Math.min(1, crown),
        );
        this.cageFill += (fillTarget - this.cageFill) * approach(1.2, dt);
        if (dt === 0) this.cageFill = fillTarget;
        // The chain's share of the beams' light: eased both ways (a broken chain never cuts it).
        const chainTarget = Math.min(0.5, chain * 0.06);
        const chainRate = chainTarget > this.chainGain ? CHAIN_GAIN_RISE : CHAIN_GAIN_FALL;
        this.chainGain += (chainTarget - this.chainGain) * approach(chainRate, dt);
        if (dt === 0) this.chainGain = chainTarget;
        for (let k = 0; k < 3; k++) {
            this.drift[k] += SMOKE.wind[k] * motion * dt;
            this.curl[k] += CURL_RATE[k] * motion * dt;
        }
        // ── The night's weather: the act the clock and the level have reached, and what play adds ──
        // (Hot play draws the weather in: the cloud closes, it rains, and lightning walks the sea.)
        const night = nightAt(this.nightNow(), this._night);
        // (A storm takes its time: half a minute of hot play to brew, a minute to blow over.)
        const brewTo = 0.45 * hot + 0.55 * fever;
        this.brew += (brewTo - this.brew) * approach(brewTo > this.brew ? 0.085 : 0.035, dt);
        const brewing = this.brew;
        const { weather } = this;
        weather.act = nightName(this.nightNow());
        weather.cloud = night.cloud + (1 - night.cloud) * 0.7 * brewing;
        weather.rain = clamp01(night.rain + 0.85 * brewing);
        weather.storm = clamp01(night.storm + 0.9 * brewing);
        const strike = lightningAt(t, weather.storm, this._strike);
        const dazzle = flashScale();
        weather.lightning = strike.light * dazzle;
        weather.bolt = flashAt(t - this.boltBirth) * this.boltGain * dazzle;
        for (let k = 0; k < 4; k++) this.cloudRun[k] = wrap1(this.cloudRun[k] + CLOUD_RATES[k] * motion * dt);
        this.rainClock = (this.rainClock + motion * dt) % RAIN_WRAP;

        // The sea runs before the wind, faster as play burns hot, and heaves higher.
        const gale = motion * (1 + 0.5 * hot + 0.4 * fever);
        for (let k = 0; k < 6; k++) this.seaRun[k] = wrap1(this.seaRun[k] + DRIFT_RATES[k] * gale * dt);
        const heaveTarget = (1 + 0.1 * warm + 0.14 * hot) * night.swell;
        this.seaHeave += (heaveTarget - this.seaHeave) * approach(0.6, dt);
        if (dt === 0) this.seaHeave = heaveTarget;
        // The rollers run in with it, taller under a surge; a crest that reaches the rock breaks.
        this.seaSurge = Math.min(1.3, this.surgeSwell.valueAt(t) + 0.35 * hot + 0.4 * fever);
        const rollRate = ROLLER_RATE * gale;
        const brokenBefore = Math.floor(this.rollTurn + SHORE_TURN);
        this.rollTurn += rollRate * dt;
        this.setTurn += ROLLER_SET_RATE * gale * dt;
        for (let k = 0; k < SPLASH_SLOTS; k++) this.splashSlots[k].age += dt;
        const brokenNow = Math.floor(this.rollTurn + SHORE_TURN);
        if (brokenNow > brokenBefore) this.breakWave(brokenNow, rollRate);
        this.applyStock(approach(1.1, dt));
        // Push the silver density on a crown, a back-to-back or a solarised frame.
        const flip = negativeAt(t - this.negativeBirth) * this.negativeAmp * this.negativeSolar;
        this.toneHeat = Math.min(0.92, 0.58 * fever + 0.55 * Math.min(1, crown) + 0.45 * tint + 0.5 * flip);
        this.heatTone(this.toneHeat, 1 + 0.3 * hot + 0.45 * fever);

        // ── Uniforms ──
        // Beam and shutter use independent clocks.
        const beam = beamDirection(this.spinPhase, this.basis, this._beam);
        u.time.value = t;
        this.skyClock += dt * motion;
        const skyTime = this.skyClock;
        const gust = 0.5 + 0.32 * Math.sin(skyTime * 0.193) + 0.18 * Math.sin(skyTime * 0.093 + 1.7);
        u.night.value.set(
            (skyTime * 0.014) % TAU,
            gust,
            (skyTime * 0.43) % TAU,
            night.mist * (0.66 + 0.59 * gust),
        );
        u.beam.value.set(beam[0], beam[1], beam[2]);
        u.cageTurn.value = this.cageTurn;
        u.cageFill.value = this.cageFill;
        // The drift wraps where the tile comes round (the noise is periodic per tile).
        const wrapX = SMOKE.tile * SMOKE.stretch * 64;
        const wrapY = SMOKE.tile * 64;
        const wrapZ = SMOKE.tile * 1.4 * 64;
        u.drift.value.set(this.drift[0] % wrapX, this.drift[1] % wrapY, this.drift[2] % wrapZ);
        u.curl.value.set(this.curl[0] % 64, this.curl[1] % 64, this.curl[2] % 64);
        u.seaDrift.value.set(this.seaRun[0], this.seaRun[1], this.seaRun[2], this.seaRun[3]);
        u.seaFine.value.set(this.seaRun[4], this.seaRun[5]);
        u.seaHeave.value = this.seaHeave;
        u.cloud.value = weather.cloud;
        u.cloudDrift.value.set(this.cloudRun[0], this.cloudRun[1], this.cloudRun[2], this.cloudRun[3]);
        u.stars.value = night.stars * (1 - 0.4 * brewing);
        // (A perfect clear's crown: the galaxy blazes.)
        u.galaxy.value = night.galaxy * (1 + 0.9 * Math.min(1, crown));
        u.signal.value.set(
            this.crossSwell.valueAt(t),
            this.twistSwell.valueAt(t),
            this.cascadeSwell.valueAt(t),
            this.chainGain * 2,
        );
        // Keep the evolving light separate from the flashbulb. No setting
        // changes a moving train into a bright still line.
        const crownAge = Math.max(0, t - this.crownBirth);
        const ring = smooth(0, 0.28, crownAge) * (1 - smooth(1.13, 3.8, crownAge));
        u.finale.value.set(
            ring * dazzle,
            calm ? 0.5 : Math.min(1, crownAge / 3.8),
            calm ? 0 : Math.min(3, Math.max(0, t - this.twistBirth)),
            Math.min(1, flare) * dazzle,
        );
        u.mist.value = night.mist;
        u.fringe.value = night.fringe;
        u.seaRough.value = night.rough + 0.6 * weather.rain;
        u.rain.value = weather.rain;
        if (sim.draw !== false) this.parts.terns.update(t, calm);
        u.rainSlant.value = 0.13 + 0.12 * night.wind;
        u.rainClock.value = this.rainClock;
        u.flash.value = weather.lightning * FLASH_CLOUD;
        const ca = Math.cos(strike.altitude);
        u.flashDir.value.set(Math.sin(strike.bearing) * ca, Math.sin(strike.altitude), -Math.cos(strike.bearing) * ca);
        u.bolt.value.set(0, weather.bolt * BOLT_LINE, this.boltSeed, this.boltBearing);
        u.skyGlow.value = night.glow + weather.lightning * FLASH_WORLD + weather.bolt * BOLT_WORLD;
        // The sea round the rock stays churned a few seconds after a wave has broken on it.
        let churn = 0;
        for (let k = 0; k < SPLASH_SLOTS; k++) {
            const slot = this.splashSlots[k];
            const live = slot.age < SPLASH.life ? slot.strength : 0;
            u.tables.splashes[k].set(slot.age, live, slot.seed, 0);
            churn += live * smooth(0, 0.5, slot.age) * Math.exp(-slot.age / 3.2);
        }
        u.seaSurge.value = Math.min(1, this.seaSurge);
        u.seaRoll.value.set(
            wrap1(this.rollTurn),
            wrap1(this.setTurn),
            ROLLERS.height * this.seaHeave * (1 + 0.7 * this.seaSurge),
            Math.min(1, churn),
        );
        // How squarely a beam looks toward the camera (0 side-on .. 1 straight at it): smoke
        // scatters a beam forward, so one that looks our way lights all the near smoke at once.
        this.facing = 0;
        if (camera) {
            const cx = camera.position.x;
            const cy = camera.position.y - PULSAR.height;
            const cz = camera.position.z + PULSAR.depth;
            const len = Math.hypot(cx, cy, cz) || 1;
            this.facing = Math.abs((beam[0] * cx + beam[1] * cy + beam[2] * cz) / len);
        }
        const face = smooth(0.35, 0.9, this.facing);
        // The light lives in the beams, the rings and the lens: the heat raises them, while the
        // lantern's all-round glow (what greys the whole room) holds back as play burns hot. The
        // heat's light goes to the blades seen side-on, not to a beam looking our way (whose
        // forward scatter would grey the whole frame).
        const beamHeat = (0.2 * warm + 0.35 * hot + 0.45 * fever + 0.5 * crown) * (1 - 0.75 * face);
        u.beamGain.value = PULSAR.beamGain * (0.85 + 0.34 * gust + flare * 0.7 + this.chainGain + beamHeat);
        u.coreGain.value = PULSAR.coreGain * (1 + flare * 1.2 * (1 - 0.6 * warm)) * (1 - 0.25 * hot);
        u.spikes.value = 1 + flare * 2.2 + 0.5 * hot + 0.8 * fever + 1.5 * crown;
        // The far light keeps its own character (held steady under reduced motion) and answers.
        u.farLamp.value = (calm ? 0.45 : farLampAt(t)) + 1.4 * this.answerSwell.valueAt(t) + u.signal.value.x;
        // Smoke fills the room: the beams become solid blades through it, seen side-on (the
        // forward scatter gives way, so a beam looking our way no longer greys the whole frame).
        u.haze.value = SMOKE.haze * night.haze * (1 + 1.0 * smokeLoad + 0.4 * hot + 0.6 * fever);
        u.forward.value = PULSAR.forward - 0.12 * hot - 0.06 * fever;
        this.writeEvents();

        // What follows the camera: its frame for the smoke's target, the pulsar on screen, and
        // whether a beam is looking at us.
        if (camera) {
            const e = camera.matrixWorld.elements;
            u.camPos.value.copy(camera.position);
            u.camRight.value.set(e[0], e[1], e[2]);
            u.camUp.value.set(e[4], e[5], e[6]);
            u.camFwd.value.set(-e[8], -e[9], -e[10]);
            const tanV = Math.tan((camera.fov * DEG) / 2);
            const tanH = tanV * (camera.aspect || this.aspect);
            u.tanHalf.value.set(tanH, tanV);
            const p = this._v.set(0, PULSAR.height, -PULSAR.depth).project(camera);
            u.pulsarUv.value.set(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
            const toCam = [camera.position.x, camera.position.y - PULSAR.height, camera.position.z + PULSAR.depth];
            const len = Math.hypot(toCam[0], toCam[1], toCam[2]) || 1;
            const v = [toCam[0] / len, toCam[1] / len, toCam[2] / len];
            const through = cageTransmit(v, this.cageTurn, this.cageFill, this.basis);
            u.coreSeen.value = through;
            this.glare = beamLight(v, beam) * through * (1 + Math.min(flare, 1.6));
            u.glare.value = this.glare * 1.1;
        }

        // ── Post ──
        const post = this._post;
        post.flash = this.flash;
        post.negative = negativeAt(t - this.negativeBirth) * this.negativeAmp;
        post.solar = this.negativeSolar;
        post.cue = Math.max(cueAt(t - this.cueBirths[0]), cueAt(t - this.cueBirths[1]));
        post.bloomBoost = Math.min(flare, 1.6) * 0.5 + this.flash;
        // The iris closes as the heat adds light, so the toning stays rich and the blacks deep;
        // the paper's grade hardens and the vignette and the dust come in with it.
        // While a beam looks our way in hot play the iris closes further (a smooth pull, at the
        // sweep's own pace): the blaze still reads, the frame never washes to paper white.
        // A beam sweeping past the lens closes it too, at rest as well (the eye adapts: the galaxy
        // dims for the moment the searchlight finds us).
        const iris = (1 + 0.12 * hot + 0.18 * fever + 0.1 * Math.min(1, crown)) * (1 + 0.85 * face * face)
            * (1 + face * (0.15 * warm + 0.35 * hot + 0.25 * fever));
        post.exposure = 1 / ((1 + this.glare * 0.12) * iris);
        post.contrast = clamp01(0.25 * warm + 0.35 * hot + 0.4 * fever);
        post.vignette = 0.55 + 0.08 * hot + 0.12 * fever;
        post.dust = 1 + 1.2 * hot + 1.8 * fever;
        // The reel change's gate roll, and the iris that closes on the lamp when a run ends.
        const rolled = (t - this.rollBirth) / ROLL_SPAN;
        post.roll = rolled >= 0 && rolled <= 1 ? rolled : -1;
        const over = t - this.runOver;
        const closing = over >= 0 && over < IRIS_HOLD ? 1 : 0;
        this.iris += (closing - this.iris) * approach(closing > this.iris ? 2.2 : 0.8, dt);
        post.iris = this.iris;
        post.irisAt.x = u.pulsarUv.value.x;
        post.irisAt.y = u.pulsarUv.value.y;

        // Paint the smoke for this frame.
        if (this.smoke && sim.draw !== false) {
            if (this.smokeOn) this.smoke.render(this.renderer);
            else if (this._clearTarget) this.clearTarget();
        }
    }

    /** With the smoke switched off (parts), the target holds no light and lets everything through. */
    clearTarget() {
        const { renderer } = this;
        const target = this.smoke?.target?.();
        if (!renderer || !target || typeof renderer.setRenderTarget !== 'function') return;
        const previous = renderer.getRenderTarget?.() ?? null;
        const clear = new THREE.Color();
        renderer.getClearColor(clear);
        const alpha = renderer.getClearAlpha();
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 1);
        renderer.clear(true, false, false);
        renderer.setClearColor(clear, alpha);
        renderer.setRenderTarget(previous);
        this._clearTarget = false;
    }

    /** What the post stack reads each frame (a reused object). */
    getPostState() {
        return this._post;
    }

    getState() {
        const place = stockPlace(this.levelPlace, this.time);
        return {
            quality: this.quality,
            time: this.time,
            combo: this.combo,
            level: this.level,
            levelSteps: this.levelSteps,
            stock: stockName(place),
            stockMix: stockPhase(place).mix,
            stockPlace: place,
            spinPeriod: this.spinRate > 0 ? TAU / this.spinRate : null,
            spinPhase: this.spinPhase,
            cageFill: this.cageFill,
            glare: this.glare || 0,
            coreSeen: this.u ? this.u.coreSeen.value : null,
            echoes: this.echoesLive || 0,
            puffs: this.puffsLive || 0,
            meteors: this.meteorsLive || 0,
            whip: this.whipTurn,
            iris: this.iris,
            negative: this._post.negative,
            cue: this._post.cue,
            surge: {
                level: this.heat.level, fever: this.heat.fever, punch: this.heat.punch, stage: this.heat.stage,
            },
            flare: this.flare,
            flash: this.flash,
            smokeLoad: this.smokeLoad || 0,
            crown: this.crown || 0,
            toneHeat: this.toneHeat || 0,
            chainGain: this.chainGain,
            beamGain: this.u ? this.u.beamGain.value : null,
            facing: this.facing || 0,
            haze: this.u ? this.u.haze.value : null,
            counts: { ...this.counts },
            queued: this.queue.length,
            march: this.tier.march,
            floatTarget: this.u ? this.u.floatTarget : null,
            layoutLive: this.layoutLive,
            horizon: this.horizonY,
            night: {
                act: this.weather.act,
                place: this.nightNow(),
                mix: nightPhase(this.nightNow()).mix,
                cloud: this.weather.cloud,
                rain: this.weather.rain,
                storm: this.weather.storm,
                lightning: this.weather.lightning,
                bolt: this.weather.bolt,
            },
            seaHeave: this.seaHeave,
            seaSurge: this.seaSurge,
            // (The latest first.)
            waves: this.splashSlots
                .map((slot) => ({ age: slot.age, strength: slot.age < SPLASH.life ? slot.strength : 0 }))
                .sort((a, b) => a.age - b.age),
            pulsarUv: this.u ? { x: this.u.pulsarUv.value.x, y: this.u.pulsarUv.value.y } : null,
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
        this.textures.forEach((t) => t.dispose());
        this.disposables = [];
        this.textures = [];
        this.parts = {};
        this.smoke = null;
        this.u = null;
        this._camera = null;
    }
}

export { PARTS as COSMIC_NOIR_PARTS };
