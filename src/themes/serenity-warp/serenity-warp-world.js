/**
 * Serenity Warp — the world.
 *
 * Owns the shared uniforms, every scene part, the camera rig and the choreography. Shared by the
 * theme (serenity-warp-theme.js) and the playground effect
 * (src/playground/effects/serenity-warp.effect.js), so what is iterated there ships.
 *
 * A wormhole hangs far ahead, left of the board (above it on a phone), and space runs into it:
 * the gas winds round it in two arms and flows in, and through its throat another sky shows, in
 * the colours the drift is heading for. Pieces of glass in the shapes of the game drift on the
 * current and spiral into it. The board feeds it:
 *
 *   lock     the piece lifts off the board in glass, in its own shape, orientation and colour,
 *            white hot; it comes out at the card's edge with a flare and a ripple through
 *            space, cools to stained glass and joins the current. A hard drop splits its
 *            light into two flanking streams.
 *   clear    the throat breathes out: one ring of light per line leaves its rim and crosses
 *            the sky, and every piece flares as a ring passes through it; the cleared rows
 *            send streams of light from the card into the throat; and one piece per line, the
 *            nearest the gate, falls in — drawn out into a streak of its colour, a flash on
 *            the rim as it goes.
 *   combo    each step lights the arms from the outside in. The current runs faster,
 *            the near stars draw out into trails and the glass glows from within.
 *            When a long chain breaks, a slow wave leaves the rim.
 *   four     the warp holds its breath, then the throat opens round us: we fall through,
 *            rings of its light rushing past, and come out under the sky we saw in it.
 *   twist   the vortex twists round the gate and springs back; the glass tumbles.
 *   level    the sky moves one palette along its line of six as petals open in the new light.
 *   time     by itself, with no level change, the sky drifts along the same line: one palette
 *            every PALETTE_STEP seconds, there and back. The two simply add.
 *
 * The third pass (serenity-warp-living.js) gave the warp a life of its own and every event its
 * own shape: the warp's moods turn on their own clock (two arms or three, wound tight or loose,
 * the streamers of light down the arms, the open sky's lit nebula, the throat's width, the hot
 * spots on its ring); wandering stars are caught by the current and torn round the throat; a
 * comet crosses the open sky beyond the board; the open sky turns slowly round the gate and its
 * clouds form and melt. A twist unwinds a pinwheel out of the rim, a back-to-back lights the
 * Einstein cross, a crown a corona of rays across the sky, a level a lotus of the new light, a
 * chain's step a surge down the arms into the throat; and a run's end closes the gate to a
 * pinhole until it opens again by itself.
 *
 * Nothing is created at event time: events write numbers into preallocated slots and a small
 * queue of timed moments, so seek(t) plus a fixed-step replay reproduces any frame. What is
 * integrated (how far the gas has flowed, how far each piece has come) is integrated because
 * the speeds change; the clock is never multiplied by a rate that moves.
 */

import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { drainSteps } from '../shared/build-steps.js';
import { GameplaySurge } from '../shared/gameplay-surge.js';
import { flashScale } from '../../utils/photosensitivity.js';
import {
    AMBIENT_FADE,
    BIRTH_COOL,
    CLOSED_LIGHT,
    CLOSED_THROAT,
    COMET_EVERY,
    COMET_FIRST,
    COMET_LIFE,
    FORM_KINDS,
    FORM_SLOTS,
    INFALL_CLEAR,
    INFALL_EVERY,
    INFALL_FIRST,
    INFALL_RIDE,
    INFALL_TEAR,
    CLOUD_DRIFT,
    SKY_TURN,
    SURGE_RUN,
    TAU,
    VISITOR_SLOTS,
    closedAt,
    cometPath,
    cometProgress,
    formLight,
    formReach,
    infallPlace,
    infallVisitor,
    moodAt,
    moodPlace,
    surgePlace,
    BIRTH_DEPTH,
    BIRTH_FLIGHT,
    BIRTH_SIZE,
    CELL,
    DEG,
    DIVE_LOCK,
    FALL_AT,
    FALL_NATURAL,
    FALL_PULLED,
    GATE,
    HUSH_HOLD,
    JOURNEY,
    JUMP_AFTERGLOW,
    JUMP_EXIT,
    JUMP_TUNNEL,
    JUMP_TUNNEL_PERFECT,
    LAUNCH_BOOST,
    LAUNCH_EASE,
    PALETTE_KEYS,
    PALETTE_HOME,
    PIECE_SLOTS,
    RIPPLE_LIFE,
    RIPPLE_SLOTS,
    SHAPES,
    SHAPE_KEYS,
    SKY_PALETTES,
    THERE_AHEAD,
    WARPLIGHT,
    WAVE_SLOTS,
    EVENT_ROWS,
    approach,
    bakeFbm,
    bakeGasNoise,
    cellsFromMatrix,
    clamp01,
    createFbmTexture,
    createGasTexture,
    createWarpUniforms,
    currentFor,
    gateAnchors,
    jumpPhase,
    jumpRadius,
    mulberry32,
    packCells,
    paletteAt,
    paletteName,
    palettePhase,
    palettePlace,
    pathAt,
    pieceColor,
    placeToWorld,
    quatAxis,
    quatMul,
    smooth,
    supportsFloatTargets,
    warpForCombo,
    waveAngle,
    waveLight,
    worldToPlace,
} from './serenity-warp-tsl.js';
import { tierFor } from './serenity-warp-quality.js';
import { GAS_SEED, GAS_SIZE } from './serenity-warp-bake.js';
import { WIND_REST, WIND_WARP, createSky } from './serenity-warp-sky.js';
import { createGlassSteps, matchShape } from './serenity-warp-glass.js';
import { MOTE_DEPTH, STAR_DEPTH, createStreakField } from './serenity-warp-stars.js';
import { createFlares, createStreams, createWakes } from './serenity-warp-fx.js';
import {
    BOARD_GRID, boardFor, boardPoint, cardUnion, fallbackLayout,
} from './serenity-warp-composition.js';
import { SERENITY_WARP_TETROMINOS } from './serenity-warp-tetrominos.js';

/** The rest camera. */
export const REST_RIG = Object.freeze({
    minFov: 30,
    maxFov: 78,
    near: 0.05,
    far: 400,
});

/** Vertical field of view (degrees) for an aspect ratio. */
export function fovForAspect(aspect) {
    const a = Math.max(0.2, Number.isFinite(aspect) ? aspect : 16 / 9);
    const v = (2 * Math.atan(Math.tan((gateAnchors(a).hFov * DEG) / 2) / a)) / DEG;
    return Math.max(REST_RIG.minFov, Math.min(REST_RIG.maxFov, v));
}

/** How fast the gas flows in (log-angle units a second) and the vortex turns (radians a second) at rest. */
export const INFLOW_REST = 0.045;
export const SPIN_REST = 0.018;
/** Warp units a second we drift toward the gate at rest (the near stars and the dust show it). */
export const DRIFT_REST = 0.7;
/** How much faster the current runs when the field is crowded (many pieces in flight). */
const CROWD_GAIN = 3.2;
/** The vortex's twist: how hard it pulls back and how fast it settles. */
const TWIST_STIFFNESS = 20;
const TWIST_DAMPING = 4.2;
/** Seconds the thrust of a clear takes to fade to 1/e. */
const BOOST_COOL = 1.6;
/** The most the warp winds up in a second (it lets go at its own pace). */
const WARP_RISE = 0.24;
/**
 * A jump already running is never restarted: another four lines inside the throat stretch the
 * tunnel (at least this share of a new one is still ahead, never past JUMP_LONGEST in all), and
 * the perfect clear that settles after its quad crowns it with CROWN_STRETCH seconds more.
 */
const JUMP_STRETCH = 0.6;
const JUMP_LONGEST = 6;
const CROWN_STRETCH = 0.5;
/** Seconds the memory of the run's falls through the throat takes to fade to 1/e. */
const JUMP_MEMORY = 25;
/** Seconds a clear's pull waits for a piece that has left the card before it tries again, and how often. */
const PULL_RETRY = 0.25;
const PULL_TRIES = 4;
/** The fever's heartbeat on the photon ring (beats a second at the fever's edge and at its height). */
const BEAT_SLOW = 1.1;
const BEAT_FAST = 1.9;

const PARTS = ['sky', 'glass', 'wakes', 'stars', 'motes', 'streams', 'flares'];
const KEYS = PALETTE_KEYS;

/** The theme's own piece colours, for the pieces that drift by themselves. */
const AMBIENT_COLORS = SHAPE_KEYS.map((k) => SERENITY_WARP_TETROMINOS.colors?.[k] || '#35e6ef');

function emptyPiece() {
    return {
        live: false,
        lock: false,
        shape: 2,
        turns: 0,
        codes: [0, 0, 0, 0],
        extent: 1,
        rgb: [1, 1, 1],
        seed: 0,
        birth: -1e6,
        flight: 0,
        from: [0, 0, 0],
        fromScale: 0,
        start: {
            theta0: 0.2, phi0: 0, depth0: 10, spin: 1,
        },
        s: 0,
        scale: CELL,
        hot: 0,
        q0: [0, 0, 0, 1],
        axis: [0, 1, 0],
        rate: 0.1,
        tumble: 0,
        fallStart: Infinity,
        fallLength: FALL_NATURAL,
        fallFrom: { theta: 0, phi: 0, depth: 10 },
        charge: 0,
        place: [0, 0, 0],
        seen: { theta: 0, phi: 0, depth: 10 },
    };
}

export class SerenityWarpWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]
     * @param {boolean} [params.capture=false]  deterministic captures: no wall-clock anywhere
     * @param {number} [params.seed]
     * @param {boolean} [params.floatTarget]  paint the environment into a half-float target
     *                                        (default: ask the renderer)
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, seed = 0x5e7e, floatTarget,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.seed = seed;
        this.floatTarget = floatTarget ?? supportsFloatTargets(renderer);
        this.root = new THREE.Group();
        this.root.name = 'SerenityWarp';
        this.parts = {};
        this.disposables = [];
        this.textures = [];
        this.u = null;
        this.sky = null;
        this.glass = null;
        this.wakes = null;
        this.stars = null;
        this.motes = null;
        this.streams = null;
        this.flares = null;
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        /** The gate on screen (fractions, y down). */
        this.heart = { x: 0.22, y: 0.42 };
        this.anchors = gateAnchors(this.aspect);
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
        this._place = { theta: 0, phi: 0, depth: 0 };
        this._q = [0, 0, 0, 1];
        this._qa = [0, 0, 0, 1];
        this._tanH = 1;
        this._tanV = 0.56;
        this._palette = {};
        this._there = {};
        this._ahead = {};
        KEYS.forEach((key) => {
            this._palette[key] = [...SKY_PALETTES[PALETTE_HOME][key]];
            this._there[key] = [...SKY_PALETTES[PALETTE_HOME + 1][key]];
        });
        this._post = {
            heart: this.heart,
            flash: 0,
            flashTint: [1, 1, 1],
            kick: 0,
            rays: 0.2,
            blur: 0,
            bloomBoost: 0,
            bloomEase: 0,
            thin: 0,
            exposure: 1,
            jump: 0,
            warp: 0,
        };
        this.pieces = Array.from({ length: PIECE_SLOTS }, emptyPiece);
        this.waveSlots = Array.from({ length: WAVE_SLOTS }, () => ({
            birth: -1e6, rgb: [1, 1, 1], strength: 0, slow: 1,
        }));
        this.rippleSlots = Array.from({ length: RIPPLE_SLOTS }, () => ({
            birth: -1e6, dir: [0, 0, -1], rgb: [1, 1, 1], strength: 0,
        }));
        this._write = {
            shape: 0, place: [0, 0, 0], scale: 0, turn: [0, 0, 0, 1], rgb: [1, 1, 1], charge: 0, hot: 0, fall: 0, seed: 0,
        };
        /**
         * How hot play runs (src/themes/shared/gameplay-surge.js), fed by every lock, clear, crown
         * and level and read once a frame on the world's clock. Warm, the gate takes notice: its
         * ring brightens and the gas pours in quicker. Hot, the arms wind past any chain's reach,
         * the stars draw out and the glass glows from within. In a fever the gate opens: the
         * throat dilates, its ring beats in the nebula's third colour, the vortex pours in at
         * full tilt and the glass burns on its way in. Four lines then take us through.
         */
        this.pace = new GameplaySurge();
        /** The surge as of the last frame (the camera, which runs before the frame, reads it). */
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0,
        };
        this._rim = [1, 1, 1];
        this._ember = new THREE.Vector3(1, 0.21, 0.055);
        /** The shapes events throw round the gate (serenity-warp-living.js FORM_KINDS). */
        this.formSlots = Array.from({ length: FORM_SLOTS }, () => ({
            kind: 0, birth: -1e6, strength: 0, rgb: [1, 1, 1], seed: 0, params: [0, 0, 0, 0],
        }));
        /** A chain's surges down the arms (the two latest). */
        this.surges = [{ birth: -1e6, strength: 0 }, { birth: -1e6, strength: 0 }];
        /** The warp's mood this frame, and a fixed offset on its clock (captures). */
        this.mood = moodAt(0);
        this.moodOffset = 0;
        /** The run's end: when the gate began to close, and when a new run began to open it again. */
        this.closeStart = -1e6;
        this.reopenStart = Infinity;
        this.reopenFrom = 0;
        this.closed = 0;
        /** The last wandering star whose fall into the throat has flared the ring, and the comets' ways. */
        this.swallowed = -1;
        this._comet = { k: -1, path: null };
        this._cometDir = [0, 0, 0];
        this._cometNext = [0, 0, 0];
        this._visitor = null;
        this.visitorsLive = 0;
        this.cometLive = 0;
        this.formsLive = 0;
        this.resetState(0);
    }

    /** How many pieces this tier holds, and how many drift there with no play. */
    get capacity() {
        return Math.min(PIECE_SLOTS, this.tier.pieces);
    }

    /** Everything the choreography remembers. */
    resetState(time) {
        this.time = time;
        this.combo = 0;
        this.warp = 0;
        this.boost = 0;
        this.surge = 0;
        this.level = 1;
        /** The level's place on the palettes' line (level − 1), eased when a level changes. */
        this.levelPlace = 0;
        this.flash = 0;
        this.flashTint = [1, 1, 1];
        this.kick = 0;
        this.breath = 1;
        this.twist = 0;
        this.twistVelocity = 0;
        this.tumbleBoost = 0;
        this.rimFlash = 0;
        this.rimTint = [1, 1, 1];
        this.hushUntil = -1;
        /** How deep the hush before four lines goes (1 from cold; a quad mid-fever only inhales). */
        this.hushDepth = 1;
        this.jumpStart = -100;
        this.jumpLength = JUMP_TUNNEL;
        /** A jump still closing when the next one opened: it finishes beside it. */
        this.prevJumpStart = -100;
        this.prevJumpLength = JUMP_TUNNEL;
        /** How many times the jump running now was deepened (a quad inside it, its crown). */
        this.jumpDepth = 0;
        this.crownStart = Infinity;
        this.jumpClock = 0;
        this.jumps = 0;
        /** The run's falls through the throat, remembered for a while: the gate stands wider after. */
        this.jumpMemory = 0;
        /** Difficult clears in a row (back-to-back), and the fever's heartbeat on the ring. */
        this.b2bRun = 0;
        this.beat = 0;
        this.pace?.reset();
        if (this.heat) {
            this.heat.punch = 0;
            this.heat.level = 0;
            this.heat.fever = 0;
            this.heat.stage = 0;
        }
        /** 1 while the sky seen through the throat has become our own (a jump), easing back to 0. */
        this.thereMix = 0;
        this.waveCursor = 0;
        this.rippleCursor = 0;
        /** Event shapes and chain surges sent so far (tests count them as they count rings). */
        this.formCursor = 0;
        this.surgeCursor = 0;
        this.spawnClock = 0;
        this.spawned = 0;
        this.current = 1;
        /** Timed moments still ahead: a jump, an arrival, a pull. */
        this.queue = [];
        this.counts = {
            locks: 0, clears: 0, quads: 0, crowns: 0, spins: 0, b2b: 0, falls: 0, spawned: 0,
        };
        // How far the gas has flowed and turned is a function of the clock until gameplay bends it.
        const motion = this.reducedMotion ? 0.5 : 1;
        this.inflow = time * INFLOW_REST * motion;
        this.spin = time * SPIN_REST * motion;
        this.drift = time * DRIFT_REST * motion;
        this.moteRun = time * (DRIFT_REST * 0.6 + 0.35) * motion;
        this.speed = DRIFT_REST * motion;
        this.waveSlots?.forEach((slot) => {
            slot.birth = -1e6;
            slot.strength = 0;
        });
        this.rippleSlots?.forEach((slot) => {
            slot.birth = -1e6;
            slot.strength = 0;
        });
        this.pieces?.forEach((piece) => {
            piece.live = false;
        });
        this.formSlots?.forEach((slot) => {
            slot.birth = -1e6;
            slot.strength = 0;
        });
        this.surges?.forEach((slot) => {
            slot.birth = -1e6;
            slot.strength = 0;
        });
        this.closeStart = -1e6;
        this.reopenStart = Infinity;
        this.closed = 0;
        // A star already torn before this moment has flared the ring before it: only those to come do.
        this.swallowed = Math.floor((time - INFALL_FIRST - INFALL_RIDE - INFALL_TEAR) / INFALL_EVERY);
        this.streams?.reset();
        this.flares?.reset();
        if (this.u) {
            this.u.hereShift.value.set(0, 0, 0);
            this.u.thereShift.value.set(0.37, 0.61, 0.23);
        }
        // The field is never empty: the drifting pieces are already on their way.
        if (this.u) this.prefill(time);
    }

    build() {
        return drainSteps(this.buildSteps());
    }

    /**
     * The build as steps, a few parts to a step (the theme breathes between them:
     * shared/build-steps.js), the same work in the same order from the same draws. Built in one
     * task, it held the first-visit switch's worst frame at ~38 ms (2026-10-31).
     */
    * buildSteps() {
        const { tier } = this;
        const gas = createGasTexture(bakeGasNoise(GAS_SEED, GAS_SIZE), GAS_SIZE);
        const fbm = createFbmTexture(bakeFbm());
        const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
        placeholder.needsUpdate = true;
        this.textures.push(gas, fbm, placeholder);
        const u = createWarpUniforms({
            gas, fbm, env: placeholder, floatTarget: this.floatTarget,
        });
        this.u = u;

        this.sky = createSky(u, tier);
        this.addPart('sky', this.sky);
        yield 'textures and sky';
        this.glass = yield* createGlassSteps(u, { count: this.capacity, bevel: tier.bevel });
        this.addPart('glass', this.glass);
        this.wakes = createWakes(u, this.capacity);
        this.addPart('wakes', this.wakes);
        yield 'glass';
        this.stars = createStreakField(u, { count: tier.stars, kind: 'stars', seed: this.seed + 11 });
        this.addPart('stars', this.stars);
        this.motes = createStreakField(u, { count: tier.motes, kind: 'motes', seed: this.seed + 23 });
        this.addPart('motes', this.motes);
        this.streams = createStreams(u);
        this.addPart('streams', this.streams);
        this.flares = createFlares(u);
        this.addPart('flares', this.flares);

        this.compose();
        this.resetState(this.time);
        this.applyPalette(1);
        this.scene.add(this.root);
        return this;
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
            this.updatePixelAngle();
        }
        this.layoutLive = Boolean(rects);
        this.layout = rects || fallbackLayout(this.aspect * 1000, 1000);
        this.compose();
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
    }

    /** Jump the clock (captures): drops every event in flight. */
    seek(time) {
        this.resetState(Math.max(0, time));
        this.applyPalette(1);
    }

    /** A new run: back to rest (the gas keeps flowing, the sky keeps its place on the clock). */
    resetSession() {
        const {
            time, inflow, spin, drift, moteRun, levelPlace, closeStart, reopenStart, reopenFrom, swallowed, warp,
        } = this;
        const here = this.u ? this.u.hereShift.value.clone() : null;
        const there = this.u ? this.u.thereShift.value.clone() : null;
        const kept = this.pieces.map((p) => ({ ...p }));
        this.resetState(time);
        // The sky eases back to the first level's place; it does not jump. The glass in flight
        // stays in flight.
        // A gate shut at the run's end stays shut through the menu (it opens by itself, or at
        // once when the next run starts: onSessionStart).
        // The warp unwinds at its own pace (snapped to rest, the arms unwound in one frame).
        Object.assign(this, {
            inflow, spin, drift, moteRun, levelPlace, closeStart, reopenStart, reopenFrom, swallowed, warp,
        });
        if (here) this.u.hereShift.value.copy(here);
        if (there) this.u.thereShift.value.copy(there);
        for (let i = 0; i < this.pieces.length; i++) Object.assign(this.pieces[i], kept[i]);
    }

    /** Kept so the theme and the playground bind every world alike. */
    bindCamera(camera) {
        this._camera = camera;
    }

    updatePixelAngle() {
        if (!this.u) return;
        const height = Math.max(1, this.u.viewport.value.y);
        this.u.pixelAngle.value = (2 * Math.tan((fovForAspect(this.aspect) * DEG) / 2)) / height;
    }

    // ── The gate's place in the frame ───────────────────────────────────────────

    /**
     * Stand a camera so the gate (the far end of −Z) hangs at the anchor for this aspect: it
     * looks aside by exactly what puts the gate there, with no roll.
     */
    aim(camera, fov, yawOff = 0, pitchOff = 0, roll = 0) {
        const a = this.anchors;
        const tanV = Math.tan((fov * DEG) / 2);
        const tanH = tanV * this.aspect;
        const nx = a.x * 2 - 1;
        const ny = 1 - a.y * 2;
        const pitch = Math.atan(-ny * tanV) + pitchOff;
        const yaw = Math.atan(-nx * tanH * Math.cos(pitch)) + yawOff;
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
        this._tanH = tanH;
        this._tanV = tanV;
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

    /** Where the composition wants the gate for this aspect. */
    compose() {
        const a = gateAnchors(this.aspect);
        const card = this.layoutLive && this.layout.cards[0];
        if (card && this.layout.cards.length === 1 && this.aspect < 1.2) {
            // The queue is part of the card. A phone has a narrow strip ABOVE it,
            // while a tablet usually has more sky beside the well. Compare in frame
            // heights, then fit the angular radius at the off-axis projection.
            const tanV = Math.tan(fovForAspect(this.aspect) * DEG * 0.5);
            const side = card.x0 * this.aspect;
            const above = side < Math.max(0.13, card.y0);
            a.x = above ? 0.44 : Math.min(0.215, card.x0 * 0.5);
            a.y = above ? Math.min(0.13, Math.max(0.024, card.y0 * 0.5)) : 0.42;
            const halfGap = above ? a.y : a.x * this.aspect;
            const slope = (above ? 1 - 2 * a.y : (1 - 2 * a.x) * this.aspect) * tanV;
            a.radius = Math.min(a.radius, (1.54 * halfGap * tanV) / (1 + slope * slope));
        }
        this.anchors = a;
        this.heart.x = a.x;
        this.heart.y = a.y;
    }

    /**
     * The throat's angular radius right now (radians): its rest radius, opened wider by the heat
     * of play and by the run's recent falls through it (`gateWiden`, set each frame), and the jump.
     */
    gateRadiusAt(t) {
        return jumpRadius(t - this.jumpStart, this.anchors.radius * (this.gateWiden || 1), this.jumpLength);
    }

    /** How far into a jump we are (0..1): the one running, or the one still closing beside it. */
    jumpPhaseAt(t) {
        return Math.max(
            jumpPhase(t - this.jumpStart, this.jumpLength),
            jumpPhase(t - this.prevJumpStart, this.prevJumpLength),
        );
    }

    /** True while the jump running now has not arrived yet (its tunnel is open round us). */
    inTunnel(t) {
        const since = t - this.jumpStart;
        return since >= 0 && since < this.jumpLength;
    }

    /** A jump waiting in the queue (its quad's hush is still being held), or null. */
    queuedJump() {
        const q = this.queue;
        for (let i = 0; i < q.length; i++) if (q[i].kind === 'jump') return q[i];
        return null;
    }

    // ── Camera ──────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        const t = sim.time;
        // The staged gameplay is flushed between this and update(): it must carry this frame's time.
        this.time = t;
        // Keep the eye of a small gate inside its strip, even at full pointer tilt.
        const calm = this.reducedMotion ? 0 : Math.min(1, this.anchors.radius / (GATE.radiusPortrait * DEG));
        const phase = this.jumpPhaseAt(t);
        const share = Math.min(1, this.warp / 0.9);
        // The heat of play leans us toward the gate: a fever widens the lens as it pulls, and
        // every event's punch nudges it on a floor that holds under rapid play.
        const { punch, fever } = this.heat;
        const fov = Math.min(
            REST_RIG.maxFov + 8,
            fovForAspect(this.aspect) + (share * 4 + phase * 7 + this.kick * 1.2 + fever * 2.2 + punch * 0.5) * calm,
        );
        if (camera.fov !== fov || camera.near !== REST_RIG.near || camera.far !== REST_RIG.far) {
            camera.fov = fov;
            camera.near = REST_RIG.near;
            camera.far = REST_RIG.far;
            camera.updateProjectionMatrix();
        }
        // A slow sway, as of something adrift, plus the pointer leaning the view: the glass
        // slides against the sky.
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        camera.position.set(
            (Math.sin(t * 0.043) * 0.08 + Math.sin(t * 0.019 + 1.3) * 0.05 + px * 0.12) * calm,
            (Math.sin(t * 0.037 + 0.7) * 0.06 + Math.sin(t * 0.015) * 0.04 - py * 0.08) * calm,
            this.kick * 0.04 * calm,
        );
        const yaw = (Math.sin(t * 0.029 + 2.1) * 0.008 - px * 0.02) * calm;
        const pitch = (Math.sin(t * 0.025) * 0.006 + py * 0.014) * calm;
        const roll = (Math.sin(t * 0.017) * 0.01 + this.twist * 0.08) * calm;
        this.aim(camera, fov, yaw, pitch, roll);
        // The shared breath (shared/camera-breath.js) on top of the sway above: off under reduced motion.
        applyCameraBreath(camera, t, { scale: calm });
        camera.updateMatrixWorld();
        this._camera = camera;
    }

    /** The world point `depth` along the view ray through a screen point (fractions, y down). */
    screenToWorld(sx, sy, depth, out = this._from) {
        const camera = this._camera || this.restCamera();
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        out[0] = camera.position.x + this._ray.x * depth;
        out[1] = camera.position.y + this._ray.y * depth;
        out[2] = camera.position.z + this._ray.z * depth;
        return out;
    }

    /** Where a world point is on screen (fractions, y down), or null behind the lens. */
    worldToScreen(p, out = this._point) {
        const camera = this._camera || this.restCamera();
        this._v.set(p[0], p[1], p[2]).project(camera);
        if (this._v.z > 1) return null;
        out.x = this._v.x * 0.5 + 0.5;
        out.y = 0.5 - this._v.y * 0.5;
        return out;
    }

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
     * Where the line from (px, py) to the gate leaves `card` (screen fractions). A point that is
     * not inside the card, or a gate that is, leaves from the point itself.
     */
    cardExit(px, py, card, out = this._point) {
        out.x = px;
        out.y = py;
        if (!card || px < card.x0 || px > card.x1 || py < card.y0 || py > card.y1) return out;
        const hx = this.heart.x;
        const hy = this.heart.y;
        if (hx > card.x0 && hx < card.x1 && hy > card.y0 && hy < card.y1) return out;
        const dx = hx - px;
        const dy = hy - py;
        let best = 1;
        if (dx > 1e-6) best = Math.min(best, (card.x1 - px) / dx);
        if (dx < -1e-6) best = Math.min(best, (card.x0 - px) / dx);
        if (dy > 1e-6) best = Math.min(best, (card.y1 - py) / dy);
        if (dy < -1e-6) best = Math.min(best, (card.y0 - py) / dy);
        const k = Math.max(0, Math.min(1, best));
        out.x = px + dx * k;
        out.y = py + dy * k;
        return out;
    }

    // ── Timed moments ───────────────────────────────────────────────────────────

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
            if (kind === 'wave') this.wave(time, data);
            else if (kind === 'pull') this.pull(time, data);
            else if (kind === 'kick') this.kick = Math.max(this.kick, data);
            else if (kind === 'boost') this.boost = Math.min(2, this.boost + data * Math.exp(-(t - time) / BOOST_COOL));
            else if (kind === 'jump') this.enterThroat(time, data);
            else if (kind === 'arrive') this.arrive(time, data);
        }
    }

    /** Light the frame for a moment in a colour (the strongest of what is live wins the tint). */
    tintFlash(amount, rgb = WARPLIGHT) {
        if (amount >= this.flash) {
            this.flashTint[0] = rgb[0];
            this.flashTint[1] = rgb[1];
            this.flashTint[2] = rgb[2];
        }
        this.flash = Math.max(this.flash, amount);
    }

    /**
     * A ring of light leaves the throat's rim. It takes a spent slot, else the one with the least
     * light left: a burst of rings never cuts one off in the middle of the sky.
     */
    wave(time, { rgb, strength, slow = 1 }) {
        let pick = 0;
        let least = Infinity;
        for (let i = 0; i < WAVE_SLOTS; i++) {
            const s = this.waveSlots[i];
            const age = time - s.birth;
            // One not yet out holds all its light.
            const left = age < 0 ? s.strength : waveLight(age / s.slow) * s.strength;
            if (left < least) {
                least = left;
                pick = i;
            }
        }
        const slot = this.waveSlots[pick];
        this.waveCursor += 1;
        slot.birth = time;
        slot.rgb = rgb;
        slot.strength = strength;
        slot.slow = slow;
    }

    /** A ring in space round a direction (a newborn piece): a spent slot, else the faintest. */
    ripple(time, dir, rgb, strength) {
        let pick = 0;
        let least = Infinity;
        for (let i = 0; i < RIPPLE_SLOTS; i++) {
            const s = this.rippleSlots[i];
            const age = time - s.birth;
            let left = s.strength;
            if (age > RIPPLE_LIFE) left = 0;
            else if (age > 0) left *= Math.exp(-age / 0.45);
            if (left < least) {
                least = left;
                pick = i;
            }
        }
        const slot = this.rippleSlots[pick];
        this.rippleCursor += 1;
        slot.birth = time;
        slot.dir = [dir[0], dir[1], dir[2]];
        slot.rgb = rgb;
        slot.strength = strength;
    }

    // ── The glass ───────────────────────────────────────────────────────────────

    /**
     * A slot for a new piece: an empty one, else the one furthest into its fall, else the one
     * nearest the throat (a drifting piece before a lock's). The piece it takes goes in early, with
     * its flash on the rim: under rapid locks the glass is swallowed, it never blinks out.
     */
    freeSlot() {
        const cap = this.capacity;
        let best = -1;
        let score = -Infinity;
        for (let i = 0; i < cap; i++) {
            const p = this.pieces[i];
            if (!p.live) return i;
            const falling = p.fallStart < Infinity ? 10 + (this.time - p.fallStart) / p.fallLength : 0;
            const s = falling || p.s + (p.lock ? 0 : 0.25);
            if (s > score) {
                score = s;
                best = i;
            }
        }
        if (best >= 0) this.finishFall(this.pieces[best], this.time);
        return best;
    }

    /** Pieces in flight (not falling), and all live ones. */
    liveCount() {
        let live = 0;
        for (let i = 0; i < this.capacity; i++) if (this.pieces[i].live) live += 1;
        return live;
    }

    /**
     * Where an ambient piece starts for a turn φ round the gate: just past the frame's edge that
     * way (so it drifts in), at `depth`. Returns θ (radians).
     */
    edgeAngle(phi, depth, extent) {
        const camera = this.restCamera();
        const p = this._from;
        const v = this._v;
        for (let deg = 4; deg <= 86; deg += 1.5) {
            placeToWorld(deg * DEG, phi, depth, p);
            v.set(p[0], p[1], p[2]).project(camera);
            // Past the edge by the piece's own half-size (in NDC, roughly).
            const margin = ((extent * CELL) / depth / this._tanV) * 1.1;
            if (Math.abs(v.x) > 1 + margin / this.aspect || Math.abs(v.y) > 1 + margin || v.z > 1) return deg * DEG;
        }
        return 86 * DEG;
    }

    /** A drifting piece: a shape and colour of the game, adrift from the edge of the frame. */
    spawnAmbient(slot, time, progress = 0) {
        const piece = this.pieces[slot];
        const rand = mulberry32(this.seed + (this.spawned + 1) * 7919);
        this.spawned += 1;
        // Deal a full colour set before repeating. The offset and stride change per
        // group of seven, independently of the random tumble on each piece.
        const group = Math.floor((this.spawned - 1) / SHAPE_KEYS.length);
        const deck = mulberry32(this.seed + group * 1093);
        const stride = 1 + Math.floor(deck() * (SHAPE_KEYS.length - 1));
        const key = SHAPE_KEYS[(Math.floor(deck() * SHAPE_KEYS.length) + this.spawned * stride) % SHAPE_KEYS.length];
        const cells = cellsFromMatrix(SHAPES[key]);
        packCells(cells, piece.codes);
        piece.shape = SHAPE_KEYS.indexOf(key);
        piece.turns = 0;
        piece.extent = key === 'I' ? 2 : 1.5;
        piece.rgb = pieceColor(AMBIENT_COLORS[SHAPE_KEYS.indexOf(key)]);
        piece.seed = rand() * 7;
        piece.lock = false;
        // One in four flies in across the open sky, the rest approach from all sides.
        const sweep = this.spawned % 4 === 1;
        const spin = rand() < 0.5 ? -1 : 1;
        const axisAngle = this.anchors.y < 0.25 ? -Math.PI * 0.5 : 0;
        const phi = sweep ? axisAngle - spin * (0.03 + rand() * 0.16) : rand() * TAU;
        const depth = (sweep ? 6.2 : 7.8) + rand() * (sweep ? 3.2 : 7.4);
        piece.start = {
            theta0: this.edgeAngle(phi, depth, piece.extent), phi0: phi, depth0: depth, spin, sweep,
        };
        piece.s = progress;
        piece.scale = CELL * (0.85 + rand() * 0.45);
        piece.birth = time - progress * JOURNEY;
        piece.flight = 0;
        piece.hot = 0;
        piece.charge = 0;
        const ax = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
        const n = Math.hypot(ax[0], ax[1], ax[2]) || 1;
        piece.axis = [ax[0] / n, ax[1] / n, ax[2] / n];
        quatAxis(piece.axis[0], piece.axis[1], piece.axis[2], rand() * Math.PI * 2, piece.q0);
        piece.rate = 0.115 + rand() * 0.21;
        piece.tumble = piece.rate * progress * JOURNEY;
        piece.fallStart = Infinity;
        piece.live = true;
        this.counts.spawned += 1;
    }

    /** The field as it stands at `time` with no play: the drifting pieces spread along their runs. */
    prefill(time) {
        const want = Math.min(this.capacity, this.tier.ambient);
        for (let i = 0; i < want; i++) {
            // Spread evenly along the run, turned by the clock, so a seek shows a settled field.
            const along = ((i + 0.5) / want + time / JOURNEY) % 1;
            this.spawnAmbient(i, time, 0.06 + along * 0.86);
        }
    }

    /**
     * A piece locked. `u` = its column as a fraction of the board width, `rows` = the visible
     * rows it covers, `color` = its colour, `cells` = its cells in the orientation it locked in;
     * `screen` (fractions) replaces the board point.
     */
    onLock({
        u = 0.5, rows = null, hardDrop = false, color = null, cells = null, player = 0, screen = null,
    } = {}) {
        if (!this.u || !this.glass) return;
        const t = this.time;
        const rgb = pieceColor(color);
        let px = 0.5;
        let py = 0.6;
        let boardCell = 0.035;
        let ex;
        let ey;
        const overhead = !screen && this.layoutLive && this.anchors.y < 0.2;
        if (screen && Number.isFinite(screen.x) && Number.isFinite(screen.y)) {
            px = screen.x;
            py = screen.y;
            ex = px;
            ey = py;
        } else {
            const board = boardFor(this.layout, player);
            if (board) {
                const row = Array.isArray(rows) && rows.length ? rows[Math.floor(rows.length / 2)] : 19;
                boardPoint(board, u, row, this._point);
                px = this._point.x;
                py = this._point.y;
                boardCell = (board.y1 - board.y0) / BOARD_GRID.rows;
            }
            // It comes out of its own card's edge, on the way to the gate.
            const card = this.cardFor(board);
            this.cardExit(px, py, card, this._point);
            ex = this._point.x;
            ey = this._point.y;
            if (card && overhead) {
                // In the thin strip above the queue all exit rays converge on the
                // core. Fan them out on either side, leaving the gate itself clear.
                let side = Math.sign(u - 0.5);
                if (Math.abs(u - 0.5) <= 0.05) side = this.counts.locks % 2 ? -1 : 1;
                const offset = 0.2 + 0.28 * Math.abs(u - 0.5);
                ex = clamp01(this.heart.x + side * offset);
                ey = card.y0;
            }
        }
        // The shape it locked as, and how many quarter turns from its spawn orientation.
        const matched = (cells && cells.length >= 8 ? matchShape(Array.from(cells)) : null) || { shape: 2, turns: 0 };
        const own = cellsFromMatrix(SHAPES[SHAPE_KEYS[matched.shape]]);
        let extent = 0;
        for (let i = 0; i < 8; i += 2) extent = Math.max(extent, Math.abs(own[i]) + 0.5, Math.abs(own[i + 1]) + 0.5);
        // Size the echo from the live cells, within bounds.
        const fit = boardCell * 2 * this._tanV * BIRTH_DEPTH * BIRTH_SIZE;
        const scale = Math.max(CELL * 0.55, Math.min(CELL * 0.83, fit)) * (hardDrop ? 1.08 : 1);
        // Clear of the card: on toward the gate by the piece's own half-size and a little more.
        const frameCell = (scale / BIRTH_DEPTH) / (2 * this._tanV);
        const dx = (this.heart.x - ex) * this.aspect;
        const dy = this.heart.y - ey;
        const away = Math.hypot(dx, dy) || 1;
        const clear = Math.min(away * 0.55, frameCell * (extent + 0.6) * 1.15);
        const bx = overhead ? ex : ex + ((dx / away) * clear) / this.aspect;
        let by = overhead ? this.heart.y : ey + (dy / away) * clear;
        if (this.layoutLive && !screen && !overhead && !this.reducedMotion) {
            // Quick drops in the same column would land on top of one another.
            // Keep the exit on the row, but fan the destinations along the wall.
            let neighbours = 0;
            for (const other of this.pieces) {
                if (!other.live || !other.lock || t - other.birth > 1.65) continue;
                if (Math.abs(other.exitY - ey) < frameCell * 2.4 && Math.abs(other.exitX - ex) < 0.05) neighbours++;
            }
            if (neighbours) {
                const gap = Math.min(0.115, frameCell * 2.5);
                const step = Math.min(2, Math.ceil(neighbours / 2)) * gap;
                const shift = (neighbours % 2 ? -1 : 1) * (by < 0.5 ? -step : step);
                by = Math.max(0.075, Math.min(0.925, by + shift));
            }
        }

        const slot = this.freeSlot();
        if (slot < 0) return;
        const piece = this.pieces[slot];
        packCells(own, piece.codes);
        piece.shape = matched.shape;
        piece.turns = matched.turns;
        piece.extent = extent;
        piece.rgb = rgb;
        piece.seed = (this.counts.locks * 0.618) % 7;
        piece.lock = true;
        piece.exitX = ex;
        piece.exitY = ey;
        // Where it settles, in the gate's frame.
        const at = this.screenToWorld(bx, by, BIRTH_DEPTH, [0, 0, 0]);
        worldToPlace(at[0], at[1], at[2], this._place);
        piece.start = {
            theta0: this._place.theta,
            phi0: this._place.phi,
            depth0: this._place.depth,
            spin: this.counts.locks % 2 ? -1 : 1,
            // It dives toward the gate at once: a run of hard drops does not pile up by the card.
            dive: DIVE_LOCK,
        };
        // Where it lifts off: the piece itself on the board, at the board's own cell size.
        const liftDepth = BIRTH_DEPTH * 0.8;
        piece.from = this.screenToWorld(px, py, liftDepth, [0, 0, 0]);
        piece.fromScale = boardCell * 2 * this._tanV * liftDepth;
        piece.flight = this.reducedMotion ? 0.15 : BIRTH_FLIGHT * (hardDrop ? 0.65 : 1);
        piece.birth = t;
        piece.s = 0;
        piece.scale = scale;
        piece.hot = hardDrop ? 1.15 : 1;
        piece.charge = 0;
        // Facing us, in the orientation it locked in (its quarter turns about its own face).
        const cam = this._camera;
        const face = cam ? [cam.quaternion.x, cam.quaternion.y, cam.quaternion.z, cam.quaternion.w] : [0, 0, 0, 1];
        quatMul(face, quatAxis(0, 0, 1, matched.turns * (Math.PI / 2), this._qa), piece.q0);
        const rand = mulberry32(this.seed + this.counts.locks * 104729 + 3);
        const ax = [rand() - 0.5, rand() - 0.5, (rand() - 0.5) * 0.4];
        const n = Math.hypot(ax[0], ax[1], ax[2]) || 1;
        piece.axis = [ax[0] / n, ax[1] / n, ax[2] / n];
        piece.rate = 0.1 + rand() * 0.14;
        piece.tumble = 0;
        piece.fallStart = Infinity;
        piece.live = true;

        // Light where it comes out: a flare in its colour, and a ring through space round it.
        const lens = this._camera || this.restCamera();
        const out = this._ray.set(bx * 2 - 1, 1 - by * 2, 0.5).unproject(lens).sub(lens.position).normalize();
        this.flares?.fire(ex, ey, rgb, t + piece.flight * 0.55, hardDrop ? 0.13 : 0.085, hardDrop ? 2.4 : 1.4);
        this.ripple(t + piece.flight * 0.6, [out.x, out.y, out.z], rgb, hardDrop ? 1.2 : 0.7);
        if (hardDrop) {
            this.streams?.impact(ex, ey, rgb, t + 0.04, this.reducedMotion ? 0.55 : 1.4);
            this.schedule(t, 'kick', 0.5);
        }
        this.tintFlash(hardDrop ? 0.06 : 0.025, rgb);
        this.boost = Math.min(2, this.boost + (hardDrop ? 0.08 : 0.04));
        this.pace.lock({ hardDrop }, t);
        this.counts.locks += 1;
    }

    /** Pull the piece furthest along (not already falling) into the throat. Returns it, or null. */
    pullNext(time, length = FALL_PULLED) {
        let best = null;
        for (let i = 0; i < this.capacity; i++) {
            const p = this.pieces[i];
            if (!p.live || p.fallStart < Infinity) continue;
            // A piece still leaving the card is not taken.
            if (p.lock && time - p.birth < p.flight + 0.4) continue;
            if (!best || p.s > best.s) best = p;
        }
        if (best) this.startFall(best, time, length);
        return best;
    }

    /**
     * A clear's piece falls in. When every piece is still leaving the card (rapid clears right after
     * locks) it waits a moment and tries again rather than dropping the fall.
     */
    pull(time, { length, tries = 0 }) {
        if (!this.pullNext(time, length) && tries < PULL_TRIES) {
            this.schedule(time + PULL_RETRY, 'pull', { length, tries: tries + 1 });
        }
    }

    startFall(piece, time, length) {
        if (piece.fallStart < Infinity) return;
        this.placeOf(piece, time, piece.fallFrom);
        piece.fallStart = time;
        piece.fallLength = length;
    }

    /** A piece is gone into the throat: the rim flares in its colour. */
    finishFall(piece, time, quiet = false) {
        piece.live = false;
        piece.fallStart = Infinity;
        this.counts.falls += 1;
        if (quiet) return;
        // The strongest flash on the rim keeps its colour (a back-to-back's, a crowned arrival's).
        if (this.rimFlash <= 0.9) this.rimTint = [piece.rgb[0], piece.rgb[1], piece.rgb[2]];
        this.rimFlash = Math.max(this.rimFlash, 0.9);
        this.flares?.fire(this.heart.x, this.heart.y, piece.rgb, time, 0.05, 0.9);
    }

    /**
     * Lines cleared. `lines` 1..4; `cascade` = which wave of a cascade this is (each wave past the
     * first builds on the last); `combo` = the chain it belongs to; `twist`, `b2b`, `perfect`;
     * `rows` = the visible rows that went.
     */
    onClear({
        rows = null, lines = 1, cascade = 1, combo = 1, twist = false, b2b = false, perfect = false, player = 0,
        screen = null,
    } = {}) {
        if (!this.u) return;
        const n = Math.max(1, Math.min(4, Math.round(Number(lines) || 1)));
        const depth = Math.max(0, Math.min(6, Math.round(Number(cascade) || 1) - 1));
        const quad = n >= 4 || perfect;
        const t = this.time;
        const { level, fever } = this.heat;
        // Four lines inside a jump still running (or one whose hush is still held) feed that jump:
        // never a second hush, never a restart.
        const feeding = quad && (this.inTunnel(t) || this.queuedJump() !== null);
        const hush = quad && !feeding;
        const at = hush ? t + HUSH_HOLD : t;
        // The light of the clear: the gate's own, with the nebula's glow in it. The hotter play runs
        // the more of the nebula's own colour its rings carry (in a fever, its third colour too):
        // saturation, not a paler haze.
        const g = this._palette.gate;
        const { glow, accent } = this._palette;
        const gp = Math.max(glow[0], glow[1], glow[2], 1e-4);
        const ap = Math.max(accent[0], accent[1], accent[2], 1e-4);
        const sat = Math.min(0.85, level * 0.55 + fever * 0.3);
        const rgb = [0, 1, 2].map((c) => {
            const pale = WARPLIGHT[c] * 0.12 + g[c] * 0.33 + (glow[c] / gp) * 0.55;
            const own = (glow[c] / gp) * (1 - fever * 0.5) + (accent[c] / ap) * fever * 0.5;
            return pale + (own - pale) * sat;
        });

        // ── A ring per line leaves the rim; the nearest pieces fall in ──
        // A cascade's waves build on the last: brighter rings, closer together, and more of the
        // glass drains into the throat, faster each wave.
        const build = 1 + 0.2 * depth;
        const strength = Math.min(1.7, (0.75 + 0.12 * n) * build);
        const rings = Math.min(5, (perfect ? 4 : n) + (depth > 0 ? 1 : 0));
        const spacing = 0.14 / (1 + 0.2 * depth);
        // The first crest carries the gate light, the second the nebula, the
        // third a warm glint, the fourth a clear blue. Cascades advance through those colours as well.
        const spectrum = [rgb, this.accentLight(0.06), [1, 0.5, 0.1], [0.24, 0.72, 1]];
        const ray = (i) => spectrum[(i + depth) % spectrum.length];
        for (let i = 0; i < rings; i++) {
            this.schedule(at + i * spacing, 'wave', { rgb: ray(i), strength, slow: 1 });
        }
        const pulls = quad ? 0 : n + Math.min(depth, 3);
        const fallFor = FALL_PULLED / (1 + 0.18 * depth);
        for (let i = 0; i < pulls; i++) this.schedule(at + i * 0.1, 'pull', { length: fallFor });
        this.schedule(at, 'boost', (0.35 + 0.18 * n) * (1 + 0.35 * depth));
        this.schedule(at + 0.04, 'kick', 0.22 + 0.1 * n + 0.06 * depth);
        this.tintFlash(0.08 + 0.04 * n + 0.02 * depth, rgb);
        // Each wave of a cascade counts as one more clear of its lines (the director resolves
        // them a frame apart), never as the whole depth again.
        this.pace.clear({
            lines: n, cascade: depth > 0 ? 2 : 1, combo, twist, b2b, perfect,
        }, at);

        // ── The cleared rows send streams of light into the throat ──
        const board = boardFor(this.layout, player);
        const ownCard = this.cardFor(board);
        if (screen && Number.isFinite(screen.x) && Number.isFinite(screen.y)) {
            // A meditation tap supplies a position, with no row or card. The
            // director reuses its point, so copy its coordinates into the pools now.
            this.flares?.fire(screen.x, screen.y, rgb, t, 0.15, 1.65);
            this.streams?.fire([screen], rgb, t, this.reducedMotion ? 0.45 : 0.9);
        } else if (board && ownCard && this.streams) {
            const list = Array.isArray(rows) && rows.length ? rows : Array.from({ length: n }, (_, i) => 19 - i);
            const points = [];
            for (let i = 0; i < list.length && i < 4; i++) {
                boardPoint(board, 0.5, list[i], this._point);
                this.cardExit(this._point.x, this._point.y, ownCard, this._point);
                points.push({ x: this._point.x, y: this._point.y, rgb: ray(i) });
            }
            this.streams.fire(points, rgb, t, Math.min(1.5, (0.75 + 0.18 * n) * (1 + 0.15 * depth)));
        }

        if (quad) {
            const tunnel = perfect ? JUMP_TUNNEL_PERFECT : JUMP_TUNNEL;
            if (hush) {
                // The warp holds its breath; then the throat opens round us. From cold it holds it
                // fully; mid-fever it only inhales (and under Reduce flashing it never dims the frame).
                this.hushUntil = t + HUSH_HOLD;
                this.hushDepth = (1 - 0.8 * level) * flashScale();
            }
            this.schedule(at, 'jump', { length: this.reducedMotion ? 1.1 : tunnel, perfect });
            this.counts.quads += 1;
        }
        if (depth > 0) {
            // The vortex winds round the gate a little further with every wave: the twists stack.
            this.twistVelocity += 0.18 * Math.min(depth, 4);
            this.tumbleBoost = Math.max(this.tumbleBoost, 0.5 + 0.2 * depth);
        }
        if (twist) {
            // The vortex twists round the gate and springs back; the glass tumbles; and an open
            // pinwheel of light unwinds out of the rim, turning the way the vortex was twisted.
            this.twistVelocity += 0.9;
            this.tumbleBoost = Math.max(this.tumbleBoost, 1.6);
            this.kick = Math.max(this.kick, 0.3);
            this.pinwheel(at, Math.min(1.4, 0.95 + 0.12 * n));
        }
        // Let the cross stand clear of the rim before a quad opens it.
        if (b2b) this.backToBack(t);
        else if (depth === 0) this.b2bRun = 0;
        this.counts.clears += 1;
    }

    /** The nebula's third colour, as a light (peak-normalised, lifted a little toward white). */
    accentLight(lift = 0.15) {
        const a = this._palette.accent;
        const peak = Math.max(a[0], a[1], a[2], 1e-4);
        return [0, 1, 2].map((c) => (a[c] / peak) * (1 - lift) + lift);
    }

    /**
     * Back-to-back: the Einstein cross. Bright images of one light stand round the photon ring in
     * the nebula's third colour (four, two more for each difficult clear in a row, up to eight)
     * and drift a little out as they fade, and the ring flares in that colour. Not another ring:
     * the clear itself already sent its rings.
     */
    backToBack(at) {
        this.b2bRun += 1;
        const run = Math.min(4, this.b2bRun);
        const tint = this.accentLight();
        this.addForm(FORM_KINDS.cross, at + 0.05, {
            strength: Math.min(1.5, 0.95 + 0.14 * run),
            rgb: tint.slice(),
            seed: ((this.counts.b2b * 0.382) % 1),
            params: [Math.min(8, 2 + 2 * run), 0, 0, 0],
        });
        this.rimTint = tint;
        this.rimFlash = Math.min(1.4, Math.max(this.rimFlash, 0.75 + 0.15 * run));
        this.boost = Math.min(2, this.boost + 0.12 * run);
        this.tintFlash(0.05 + 0.02 * run, tint);
        this.counts.b2b += 1;
    }

    /** A twist without lines turns over the glass and winds up a compact three-arm spiral. */
    onSpin() {
        if (!this.u) return;
        const t = this.time;
        this.twistVelocity += 0.45;
        this.tumbleBoost = Math.max(this.tumbleBoost, 0.9);
        this.kick = Math.max(this.kick, 0.15);
        this.pinwheel(t, 0.75, true);
        this.pace.spin(t);
        this.counts.spins += 1;
    }

    /**
     * A perfect clear that settled after its clear (physics sends it ~360 ms after the last wave,
     * in a frame of its own): the crown on the jump that clear began, never a clear of its own.
     * Inside the throat the tunnel runs on a little longer and rushes faster, lit gold by the gate,
     * and we arrive crowned. With no jump running (a perfect clear of fewer than four lines) the
     * throat opens round us now, without a hush.
     */
    onPerfect() {
        if (!this.u) return;
        const t = this.time;
        this.pace.crown(t);
        const queued = this.queuedJump();
        if (queued) {
            queued.data.perfect = true;
            queued.data.crown = true;
            if (!this.reducedMotion) queued.data.length = Math.max(queued.data.length, JUMP_TUNNEL + CROWN_STRETCH);
        } else if (this.inTunnel(t)) {
            this.enterThroat(t, { length: 0, perfect: true, crown: true });
        } else {
            const length = this.reducedMotion ? 1.1 : JUMP_TUNNEL_PERFECT;
            this.schedule(t, 'jump', { length, perfect: true, crown: true });
        }
        this.counts.crowns += 1;
    }

    /**
     * The throat opens round us; the field goes in ahead of us. A jump already running is fed,
     * never restarted: four more lines (or the crown) stretch its tunnel, rush it faster, and we
     * still arrive once. A jump still closing when a new one opens finishes beside it.
     */
    enterThroat(time, { length, perfect = false, crown = false }) {
        if (this.inTunnel(time)) {
            if (perfect) this.crownStart = Math.min(this.crownStart, time);
            const since = time - this.jumpStart;
            const want = crown ? this.jumpLength + CROWN_STRETCH : since + length * JUMP_STRETCH;
            this.jumpLength = Math.min(JUMP_LONGEST, Math.max(this.jumpLength, want));
            this.jumpDepth += 1;
            this.retimeArrival(this.jumpStart + this.jumpLength, perfect);
            this.tintFlash(0.3, crown ? this._palette.gate : WARPLIGHT);
            this.kick = Math.max(this.kick, 0.6);
            // More of the glass follows us in.
            const live = this.liveCount();
            for (let i = 0; i < Math.ceil(live / 4); i++) this.pullNext(time + i * 0.05, 0.6);
            return;
        }
        this.prevJumpStart = this.jumpStart;
        this.prevJumpLength = this.jumpLength;
        this.jumpStart = time;
        this.jumpLength = length;
        this.jumpDepth = crown ? 1 : 0;
        this.crownStart = perfect ? time : Infinity;
        // Wrap the tunnel clock between flights. A wrap inside a flight would
        // move every streak at once, as individual lanes have different speeds.
        if (time >= this.prevJumpStart + this.prevJumpLength + JUMP_EXIT) this.jumpClock = 0;
        this.tintFlash(0.5);
        this.kick = Math.max(this.kick, 0.9);
        // The older half of the glass goes in first.
        const live = this.liveCount();
        for (let i = 0; i < Math.ceil(live / 2); i++) this.pullNext(time + i * 0.05, 0.6);
        this.schedule(time + length, 'arrive', { perfect });
    }

    /** The running jump arrives at `time` instead (once, however often it was fed). */
    retimeArrival(time, perfect) {
        const q = this.queue;
        let crowned = perfect;
        for (let i = q.length - 1; i >= 0; i--) {
            if (q[i].kind !== 'arrive') continue;
            crowned = crowned || q[i].data?.perfect === true;
            q.splice(i, 1);
        }
        this.schedule(time, 'arrive', { perfect: crowned });
    }

    /**
     * We come out under the sky we saw in the throat; a new one shows in it. The run remembers its
     * falls for a while (the gate stands a little wider after each), and a crowned arrival sends
     * two more rings after the first, in the gate's light and the nebula's third colour.
     */
    arrive(time, { perfect }) {
        this.jumps += 1;
        this.jumpMemory = Math.min(3, this.jumpMemory + 1);
        const rand = mulberry32(this.seed + this.jumps * 7919);
        if (this.u) {
            this.u.hereShift.value.copy(this.u.thereShift.value);
            this.u.thereShift.value.set(rand() * 7, rand() * 7, rand() * 7);
        }
        this.thereMix = 1;
        this.surge = Math.max(this.surge, perfect ? 1.3 : 1);
        // The light we come out into: the gate's, with the new sky's own glow in it (a paler flash
        // laid a grey veil over the whole frame while the iris was closed for the afterglow).
        const { gate, glow } = this._palette;
        const gp = Math.max(glow[0], glow[1], glow[2], 1e-4);
        this.tintFlash(0.5, [0, 1, 2].map((c) => gate[c] * 0.5 + (glow[c] / gp) * 0.5));
        this.kick = Math.max(this.kick, 0.6);
        this.wave(time, {
            rgb: [0, 1, 2].map((c) => gate[c] * 0.25 + (glow[c] / gp) * 0.75),
            strength: 1.6 + 0.1 * this.jumpMemory,
            slow: 0.7,
        });
        if (perfect) {
            // Crowned: a corona of rays bursts out of the gate across the whole sky, in the gate's
            // own light warmed toward gold (a frame-wide light: Reduce flashing keeps a share of it).
            const gold = [1.0, 0.54, 0.12];
            this.addForm(FORM_KINDS.corona, time + 0.08, {
                strength: 1.25 * flashScale(),
                rgb: gold,
                seed: (this.jumps * 0.618) % 1,
                params: [...this.accentLight(0.25), 0],
            });
            this.rimTint = [gate[0], gate[1], gate[2]];
            this.rimFlash = Math.max(this.rimFlash, 1.2);
        }
    }

    // ── The shapes events throw round the gate ──────────────────────────────────

    /**
     * A shape is born at `time` (it may be a moment ahead): a spent slot, else the one with the least
     * light left. A slot keeps its shape until it is taken, so nothing alive re-randomises.
     */
    addForm(kind, time, {
        strength = 1, rgb = WARPLIGHT, seed = 0, params = [0, 0, 0, 0],
    } = {}) {
        let pick = 0;
        let least = Infinity;
        for (let i = 0; i < FORM_SLOTS; i++) {
            const s = this.formSlots[i];
            const age = time - s.birth;
            const left = age < 0 ? s.strength : formLight(s.kind, age) * s.strength;
            if (left < least) {
                least = left;
                pick = i;
            }
        }
        const slot = this.formSlots[pick];
        this.formCursor += 1;
        slot.kind = kind;
        slot.birth = time;
        slot.strength = strength;
        slot.rgb = [rgb[0], rgb[1], rgb[2]];
        slot.seed = seed;
        for (let c = 0; c < 4; c++) slot.params[c] = params[c] ?? 0;
        return slot;
    }

    /** A twist's open pinwheel, turning the way the vortex twists (alternating, as the vortex does). */
    pinwheel(time, strength, compact = false) {
        const way = this.counts.spins + this.counts.clears;
        this.addForm(FORM_KINDS.pinwheel, time, {
            strength,
            rgb: this.accentLight(0.1),
            seed: (way * 0.437) % 1,
            params: [way % 2 ? -1 : 1, compact ? 1 : 0, 0, 0],
        });
    }

    /** A chain's surge down the arms: it takes the older of the two. */
    addSurge(time, strength) {
        const slot = this.surges[0].birth <= this.surges[1].birth ? this.surges[0] : this.surges[1];
        this.surgeCursor += 1;
        slot.birth = time;
        slot.strength = strength;
    }

    /**
     * The run is over: the gate closes to a pinhole, its light sinks to an ember and the gas it
     * drew in stalls. It holds a few seconds and opens again by itself (closedAt), or at once when
     * the next run starts (onSessionStart). A session reset (the menu) keeps it shut.
     */
    onGameOver() {
        this.closeStart = this.time;
        this.reopenStart = Infinity;
    }

    /** A new run: a gate a run's end left shut opens now. */
    onSessionStart() {
        const closed = this.closedNow(this.time);
        if (closed > 1e-3 && this.reopenStart === Infinity) {
            this.reopenFrom = closed;
            this.reopenStart = this.time;
            this.addSurge(this.time, 0.8 * closed);
        }
    }

    /** How shut the gate is at `t` (0 open → 1 shut). */
    closedNow(t) {
        let c = closedAt(t - this.closeStart);
        if (this.reopenStart < Infinity) c = Math.min(c, this.reopenFrom * (1 - smooth(0, 1.2, t - this.reopenStart)));
        return c;
    }

    /** The true combo changed (0 = the chain broke). */
    onCombo(combo) {
        const n = Math.max(0, Math.round(Number(combo) || 0));
        if (n === 0 && this.combo >= 4 && this.u) {
            // A long chain lets go: one slow, wide ring in the nebula's glow, the warp easing out behind it.
            const p = this._palette.glow;
            const peak = Math.max(p[0], p[1], p[2], 1e-4);
            this.wave(this.time, {
                rgb: p.map((c) => (c / peak) * 0.75 + 0.25),
                strength: Math.min(1.1, 0.4 + 0.06 * this.combo),
                slow: 1.5,
            });
        }
        // Another step of the chain: a surge of light runs down the arms INTO the throat (the
        // clears' rings go out; the chain pulls in).
        if (n >= 2 && n > this.combo) {
            this.boost = Math.min(2, this.boost + 0.18);
            this.tintFlash(0.05);
            this.addSurge(this.time, Math.min(1.3, 0.55 + 0.09 * n));
        }
        this.combo = n;
    }

    /**
     * A new level: the sky moves one palette along (it also drifts there by itself, a step every
     * PALETTE_STEP seconds), and a lotus opens in the new light.
     */
    levelUp(level, { silent = false } = {}) {
        this.level = Math.max(1, Math.round(Number(level) || 1));
        if (silent) this.applyPalette(1);
        else if (this.u) {
            const tint = paletteAt(palettePlace(this.level - 1, this.time), this._ahead).glow;
            const peak = Math.max(tint[0], tint[1], tint[2], 1e-4);
            const light = tint.map((c) => (c / peak) * 0.85 + 0.15);
            // A lotus of the new palette's light opens out of the rim (the warp also moves one
            // mood on: the moods' clock reads the level's place).
            this.addForm(FORM_KINDS.petals, this.time, {
                strength: 1.15, rgb: light, seed: (this.level * 0.271) % 1,
            });
            this.tintFlash(0.12, light);
            this.pace.levelUp(this.time);
        }
    }

    /**
     * The live palettes: the level's place on the line, eased toward level − 1 (k = 1 snaps),
     * plus the clock's own drift; the throat shows the one THERE_AHEAD further along (blended
     * toward ours while a jump makes it ours). The PLACE is eased, never the colours.
     */
    applyPalette(k) {
        const target = this.level - 1;
        this.levelPlace += (target - this.levelPlace) * Math.min(1, k);
        if (Math.abs(target - this.levelPlace) < 1e-3) this.levelPlace = target;
        const place = palettePlace(this.levelPlace, this.time);
        paletteAt(place, this._palette);
        paletteAt(place + THERE_AHEAD, this._there);
        if (this.thereMix > 0) {
            for (let i = 0; i < KEYS.length; i++) {
                const a = this._there[KEYS[i]];
                const b = this._palette[KEYS[i]];
                for (let c = 0; c < 3; c++) a[c] += (b[c] - a[c]) * this.thereMix;
            }
        }
    }

    // ── Where each piece is ─────────────────────────────────────────────────────

    /** A piece's place in the gate's frame right now (not counting a fall). */
    pathPlace(piece, out) {
        pathAt(piece.start, piece.s, out);
        return out;
    }

    /** A piece's place right now, its fall included. Fills `out` ({ theta, phi, depth }). */
    placeOf(piece, t, out) {
        if (piece.fallStart < Infinity && t >= piece.fallStart) {
            const f = clamp01((t - piece.fallStart) / piece.fallLength);
            const e = f * f * (3 - 2 * f);
            const from = piece.fallFrom;
            out.theta = from.theta * (1 - e) ** 1.4;
            out.phi = from.phi + piece.start.spin * e * 1.4;
            out.depth = from.depth + (GATE.distance * 0.985 - from.depth) * e * e;
            return out;
        }
        return this.pathPlace(piece, out);
    }

    /** Advance every piece by dt (the current's speed is integrated: it changes). */
    stepPieces(dt, t) {
        const cap = this.capacity;
        const run = (this.current * dt) / JOURNEY;
        for (let i = 0; i < cap; i++) {
            const p = this.pieces[i];
            if (!p.live) continue;
            const age = t - p.birth;
            if (p.fallStart < Infinity) {
                if (t - p.fallStart >= p.fallLength) this.finishFall(p, t);
                continue;
            }
            if (p.lock && age < p.flight) continue;
            // A lock's piece is launched: it clears the card's edge quickly, then drifts.
            const launch = p.lock ? 1 + LAUNCH_BOOST * Math.exp(-(age - p.flight) / LAUNCH_EASE) : 1;
            p.s += run * launch;
            const ramp = p.lock ? smooth(0.12, 1.6, age - p.flight) : 1;
            p.tumble += dt * ((p.rate * ramp * (1 + this.warp * 0.85) + this.tumbleBoost * 0.9 + (this.tumbleHeat || 0))
                * (this.reducedMotion ? 0.28 : 1));
            if (p.s >= FALL_AT) this.startFall(p, t, FALL_NATURAL);
        }
        // Keep room for the next lock: when the field is full the piece furthest along goes in.
        // The quicker the hand, the earlier and the faster, so a run of locks never has to take a
        // piece in mid-flight.
        let live = 0;
        let falling = 0;
        for (let i = 0; i < cap; i++) {
            if (this.pieces[i].live) live += 1;
            if (this.pieces[i].live && this.pieces[i].fallStart < Infinity) falling += 1;
        }
        const pace = this.heat.level;
        if (live - falling > cap - 3 - Math.round(pace * 3)) this.pullNext(t, pace > 0.35 ? FALL_PULLED : FALL_NATURAL);
        // The drifting pieces come back, one at a time, while the field is thin.
        this.spawnClock -= dt;
        if (live < Math.min(cap, this.tier.ambient) && this.spawnClock <= 0) {
            for (let i = 0; i < cap; i++) {
                if (!this.pieces[i].live) {
                    this.spawnAmbient(i, t, 0);
                    break;
                }
            }
            this.spawnClock = 1.6;
        }
        this.liveNow = live;
        this.fallingNow = falling;
    }

    /** Write every piece for this frame. */
    writePieces(t) {
        const { glass } = this;
        if (!glass) return;
        const w = this._write;
        const place = this._place;
        const cap = this.capacity;
        // A chain charges the glass; a hot hand and a fever set it glowing from within on its way in.
        const charge = Math.min(1, this.warp / 0.9) * 0.7 + this.surge * 0.3
            + smooth(0.45, 0.85, this.heat.level) * 0.2 + this.heat.fever * 0.35;
        glass.begin();
        this.wakes.begin();
        for (let i = 0; i < cap; i++) {
            const p = this.pieces[i];
            if (!p.live) continue;
            const age = t - p.birth;
            let { scale } = p;
            let fall = 0;
            if (p.lock && age < p.flight) {
                // Lifting off the board: from the piece's own place and size to its place outside.
                const k = clamp01(age / Math.max(p.flight, 1e-3));
                const e = 1 - (1 - k) ** 3;
                this.pathPlace(p, place);
                const to = placeToWorld(place.theta, place.phi, place.depth, this._from);
                w.place[0] = p.from[0] + (to[0] - p.from[0]) * e;
                w.place[1] = p.from[1] + (to[1] - p.from[1]) * e;
                w.place[2] = p.from[2] + (to[2] - p.from[2]) * e;
                scale = p.fromScale + (p.scale - p.fromScale) * e;
                worldToPlace(w.place[0], w.place[1], w.place[2], p.seen);
            } else {
                this.placeOf(p, t, place);
                placeToWorld(place.theta, place.phi, place.depth, w.place);
                p.seen.theta = place.theta;
                p.seen.phi = place.phi;
                p.seen.depth = place.depth;
                if (p.fallStart < Infinity && t >= p.fallStart) {
                    fall = clamp01((t - p.fallStart) / p.fallLength);
                    scale *= 1 - fall * fall * fall * 0.85;
                }
            }
            // Ambient pieces come in from the edge: nothing to fade, but a new one starts small.
            if (!p.lock) scale *= smooth(0, AMBIENT_FADE, age) * 0.4 + 0.6;
            // Each wave flares the glass it passes through.
            let flare = 0;
            for (let k = 0; k < WAVE_SLOTS; k++) {
                const wv = this.waveSlots[k];
                const wage = t - wv.birth;
                const light = waveLight(wage / wv.slow) * wv.strength;
                if (light <= 0.01) continue;
                const angle = waveAngle(wage / wv.slow, this.u.gateRadius.value);
                const x = (p.seen.theta - angle) / 0.06;
                flare += light * Math.exp(-x * x);
            }
            p.charge = Math.min(2.5, charge + flare * 1.4);
            quatAxis(p.axis[0], p.axis[1], p.axis[2], p.tumble, this._qa);
            quatMul(this._qa, p.q0, w.turn);
            w.shape = p.shape;
            // Keep the glass in proportion to the gate on a narrow phone, even
            // when a landscape board is rotated with pieces already in flight.
            w.scale = scale * Math.min(1, this.anchors.radius / (GATE.radiusPortrait * DEG));
            w.rgb = p.rgb;
            w.charge = p.charge;
            w.hot = p.lock ? Math.min(1.2, p.hot * Math.exp(-Math.max(0, age - p.flight * 0.5) / BIRTH_COOL)) : 0;
            w.fall = fall;
            w.seed = p.seed;
            glass.write(w);
            // Sample an earlier point of the orbit analytically. During a fall
            // the tail follows the last stretch of orbit into the dive, avoiding
            // a pop or a history buffer when we seek, resize or recycle a slot.
            if (!this.reducedMotion && age >= p.flight) {
                const length = 0.066 + 0.038 * this.warp;
                const trail = fall / 0.42;
                if (trail < 1) pathAt(p.start, p.s - length * (1 - trail), place);
                else this.placeOf(p, t - p.fallLength * 0.42, place);
                const glow = (0.32 + p.charge * 0.47 + fall * 2.4) * (1 - smooth(0.58, 1, fall));
                this.wakes.write(p, place, w.scale, glow);
            }
            p.place[0] = w.place[0];
            p.place[1] = w.place[1];
            p.place[2] = w.place[2];
        }
        glass.commit();
        this.wakes.commit();
    }

    /** Write the waves and ripples as they stand at this moment. */
    writeEvents(t) {
        const { u } = this;
        const rows = u.tables.events;
        const alpha = u.gateRadius.value;
        let live = 0;
        for (let i = 0; i < WAVE_SLOTS; i++) {
            const slot = this.waveSlots[i];
            const age = (t - slot.birth) / slot.slow;
            const light = waveLight(age) * slot.strength;
            if (light <= 0.004) continue;
            const r = EVENT_ROWS.waves + live * 2;
            rows[r].set(waveAngle(age, alpha), 0.007 + age * 0.014, light * 1.1, 0);
            rows[r + 1].set(slot.rgb[0], slot.rgb[1], slot.rgb[2], 0);
            live += 1;
        }
        u.waveCount.value = live;
        this.wavesLive = live;
        let ripples = 0;
        for (let i = 0; i < RIPPLE_SLOTS; i++) {
            const slot = this.rippleSlots[i];
            const age = t - slot.birth;
            if (age < 0 || age > RIPPLE_LIFE || slot.strength <= 0) continue;
            const light = slot.strength * Math.exp(-age / 0.45) * smooth(0, 0.05, age) * (1 - smooth(RIPPLE_LIFE - 0.3, RIPPLE_LIFE, age));
            const r = EVENT_ROWS.ripples + ripples * 2;
            rows[r].set(slot.dir[0], slot.dir[1], slot.dir[2], 0.015 + age * 0.17);
            rows[r + 1].set(slot.rgb[0], slot.rgb[1], slot.rgb[2], light * 0.9);
            ripples += 1;
        }
        u.rippleCount.value = ripples;
        this.ripplesLive = ripples;
        this.writeForms(t);
        this.writeVisitors(t);
        this.writeSurges(t);
    }

    /** The shapes alive, packed at the front of their rows (a slot's own order: nothing reshuffles). */
    writeForms(t) {
        const { u } = this;
        const rows = u.tables.events;
        let live = 0;
        for (let i = 0; i < FORM_SLOTS; i++) {
            const s = this.formSlots[i];
            const age = t - s.birth;
            const light = formLight(s.kind, age) * s.strength;
            if (light <= 0.004) continue;
            const r = EVENT_ROWS.forms + live * 3;
            rows[r].set(s.kind, age, light, formReach(s.kind, age));
            rows[r + 1].set(s.rgb[0], s.rgb[1], s.rgb[2], s.seed);
            rows[r + 2].set(s.params[0], s.params[1], s.params[2], s.params[3]);
            live += 1;
        }
        u.formCount.value = live;
        this.formsLive = live;
    }

    /**
     * The wandering stars the current has caught, from the clock (a pure function of the time, so
     * a seek shows the same sky). Each comes in along the arm it rides, so its place is written in
     * the vortex's own frame: the turn of the arm (which the spin and a twist carry round, as they
     * carry the gas) and its log angle off the axis. When one goes in, the ring flares in its colour.
     */
    writeVisitors(t) {
        const { u } = this;
        const rows = u.tables.events;
        const rim = u.gateRadius.value;
        const wind = (WIND_REST + this.warp * WIND_WARP) * this.mood.wind;
        let live = 0;
        const last = Math.floor((t - INFALL_FIRST + 6) / INFALL_EVERY) + 1;
        for (let k = Math.max(0, last - 2); k <= last && live < VISITOR_SLOTS; k++) {
            if (!this._visitor || this._visitor.k !== k) this._visitor = infallVisitor(k, this.seed);
            const v = this._visitor;
            const age = t - v.birth;
            if (age < 0 || age > INFALL_RIDE + INFALL_TEAR) continue;
            const { L, tear } = infallPlace(age, rim);
            // Where it leaves the board's shadow (φ, 0 = screen right, up positive): on the open
            // side of the gate, above and left of it; further out the arm it rides reaches round
            // the far side, and further in it whips round the throat to the ring.
            const clear = Math.log(INFALL_CLEAR);
            const phiClear = (0.55 + 0.12 * (v.turn / TAU)) * Math.PI;
            const twist = this.twist * (this.reducedMotion ? 0.25 : 1) * (1.6 - L * 0.25);
            const turn = phiClear - clear * wind + this.spin + twist;
            const fade = smooth(0, 2, age) * (1 - smooth(0.75, 1, tear));
            const r = EVENT_ROWS.visitors + live * 2;
            rows[r].set(turn, L, tear, v.light * fade * (1 - 0.5 * this.closed));
            rows[r + 1].set(v.rgb[0], v.rgb[1], v.rgb[2], v.size);
            live += 1;
            if (tear >= 0.8 && k > this.swallowed) {
                this.swallowed = k;
                if (this.rimFlash <= 0.75) this.rimTint = [v.rgb[0], v.rgb[1], v.rgb[2]];
                this.rimFlash = Math.max(this.rimFlash, 0.75);
                this.flares?.fire(this.heart.x, this.heart.y, v.rgb, t, 0.045, 0.7);
            }
        }
        u.visitorCount.value = live;
        this.visitorsLive = live;
    }

    /** A chain's surges as (log angle, light) × 2. */
    writeSurges(t) {
        const rim = this.u.gateRadius.value;
        const out = [0, 0, 0, 0];
        for (let i = 0; i < 2; i++) {
            const s = this.surges[i];
            const age = t - s.birth;
            const L = surgePlace(age, rim);
            if (L === null) continue;
            out[i * 2] = L;
            out[i * 2 + 1] = s.strength * smooth(0, 0.08, age) * (1 - smooth(SURGE_RUN * 0.7, SURGE_RUN + 0.25, age));
        }
        this.u.surge.value.set(out[0], out[1], out[2], out[3]);
    }

    /**
     * The comet now in the sky, if any (one every COMET_EVERY s): its way is laid in screen fractions
     * of the rest frame (cometPath) and turned into far directions once a crossing (and again if
     * the frame changes shape), so it is a far thing the camera's sway does not carry.
     */
    writeComet(t) {
        const { u } = this;
        const k = Math.floor((t - COMET_FIRST) / COMET_EVERY);
        const age = t - (COMET_FIRST + k * COMET_EVERY);
        if (k < 0 || age > COMET_LIFE) {
            u.cometLight.value = 0;
            this.cometLive = 0;
            return;
        }
        const c = this._comet;
        if (c.k !== k || c.aspect !== this.aspect) {
            const path = cometPath(k, this.aspect, this.seed);
            const keepH = this._tanH;
            const keepV = this._tanV;
            const cam = this.restCamera();
            const at = (x, y) => {
                const r = this._v.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(cam).sub(cam.position).normalize();
                return [r.x, r.y, r.z];
            };
            // The middle of the crossing bends a little toward the gate (its pull).
            const mx = (path.from.x + path.to.x) / 2;
            const my = (path.from.y + path.to.y) / 2;
            const hx = this.anchors.x - mx;
            const hy = this.anchors.y - my;
            const hl = Math.hypot(hx * this.aspect, hy) || 1;
            const d0 = at(path.from.x, path.from.y);
            const dm = at(mx + (hx / hl) * path.bend, my + (hy / hl) * path.bend * this.aspect);
            const d1 = at(path.to.x, path.to.y);
            // A quadratic through the middle point.
            c.p0 = d0;
            c.p1 = [0, 1, 2].map((i) => 2 * dm[i] - (d0[i] + d1[i]) / 2);
            c.p2 = d1;
            c.path = path;
            c.k = k;
            c.aspect = this.aspect;
            this._tanH = keepH;
            this._tanV = keepV;
        }
        const point = (p, out) => {
            const a = (1 - p) * (1 - p);
            const b = 2 * p * (1 - p);
            const e = p * p;
            for (let i = 0; i < 3; i++) out[i] = c.p0[i] * a + c.p1[i] * b + c.p2[i] * e;
            const n = Math.hypot(out[0], out[1], out[2]) || 1;
            out[0] /= n;
            out[1] /= n;
            out[2] /= n;
            return out;
        };
        const p = cometProgress(age);
        const d = point(p, this._cometDir);
        const ahead = point(Math.min(1, p + 0.01), this._cometNext);
        const g = u.gateDir.value;
        const cosG = d[0] * g.x + d[1] * g.y + d[2] * g.z;
        // Its tails point away from the gate (the gate's light and wind blow them, as a sun's).
        let ax = d[0] * cosG - g.x;
        let ay = d[1] * cosG - g.y;
        let az = d[2] * cosG - g.z;
        const al = Math.hypot(ax, ay, az) || 1;
        ax /= al;
        ay /= al;
        az /= al;
        let vx = ahead[0] - d[0];
        let vy = ahead[1] - d[1];
        let vz = ahead[2] - d[2];
        const vl = Math.hypot(vx, vy, vz) || 1;
        vx /= vl;
        vy /= vl;
        vz /= vl;
        const rows = u.tables.events;
        rows[EVENT_ROWS.comet].set(d[0], d[1], d[2], 0);
        rows[EVENT_ROWS.comet + 1].set(ax, ay, az, 0.15 * c.path.tail);
        rows[EVENT_ROWS.comet + 2].set(vx, vy, vz, 1.4);
        const light = c.path.light * smooth(0, 1.2, age) * (1 - smooth(COMET_LIFE - 1.5, COMET_LIFE, age));
        u.cometLight.value = light * (1 - 0.5 * this.closed);
        this.cometLive = light > 0.001 ? 1 : 0;
    }

    // ── Frame ───────────────────────────────────────────────────────────────────

    update(sim, camera = this._camera) {
        const { u } = this;
        if (!u) return;
        const dt = Math.max(0, sim.delta || 0);
        this.time = sim.time;
        const t = this.time;
        const calm = this.reducedMotion;
        // Reduce flashing (ADR-0021): what lights the whole frame at once keeps only this much.
        const fs = flashScale();

        this.boost *= Math.exp(-dt / BOOST_COOL);
        this.surge *= Math.exp(-dt / JUMP_AFTERGLOW);
        this.jumpMemory *= Math.exp(-dt / JUMP_MEMORY);
        this.flash *= Math.exp(-dt / 0.22);
        this.kick *= Math.exp(-dt / 0.16);
        this.rimFlash *= Math.exp(-dt / 0.35);
        this.tumbleBoost *= Math.exp(-dt / 0.9);
        this.drain(t);

        // ── The warp's own life: its mood, and how shut the gate stands after a run's end ──
        moodAt(moodPlace(this.levelPlace, t) + this.moodOffset, this.mood);
        const { mood } = this;
        const closed = this.closedNow(t);
        this.closed = closed;

        // ── How hot play runs ──
        const heat = this.pace.sample(t);
        this.heat.punch = heat.punch;
        this.heat.level = heat.level;
        this.heat.fever = heat.fever;
        this.heat.stage = heat.stage;
        const { punch, level, fever } = heat;
        // Casual play wears the world as it is; warm, the gate takes notice; hot, it is alive with
        // the player; and what a long hot run adds past any chain's reach (less of it reduced).
        const warm = smooth(0.18, 0.55, level);
        const hot = smooth(0.45, 0.85, level);
        const over = (hot * 0.5 + fever * 0.5) * (calm ? 0.3 : 1);

        // ── How hard the warp pulls ──
        // The hush before four lines, as deep as play is cold (0 = none).
        const hush = t < this.hushUntil ? this.hushDepth : 0;
        const phase = this.jumpPhaseAt(t);
        const warpTarget = Math.min(
            0.98,
            warpForCombo(this.combo) + Math.min(0.2, this.boost * 0.12) + this.surge * 0.06 + warm * 0.08 + hot * 0.1,
        ) * (calm ? 0.3 : 1) * (1 - closed);
        // It winds up over the chain, not in its first three clears: each step's thrust (`boost`)
        // is felt at once, the wind itself climbs at most WARP_RISE a second.
        const wind = (warpTarget - this.warp) * approach(warpTarget > this.warp ? 2.6 : 0.7, dt);
        this.warp += Math.min(wind, WARP_RISE * dt);
        if (dt === 0 && this.queue.length === 0 && this.boost === 0) this.warp = warpTarget;
        // The field crowded with glass runs in faster, so the gate keeps up with the board.
        const cap = this.capacity;
        const crowd = clamp01(((this.liveNow || 0) - this.tier.ambient) / Math.max(1, cap - this.tier.ambient));
        const flow = currentFor(this.warp) * (1 + crowd * CROWD_GAIN) * (1 + over * 0.6)
            + this.boost * 1.5 + phase * 10;
        this.current = (calm ? 0.5 : 1) * flow * (1 - 0.85 * hush) * (1 - 0.7 * closed);
        const motion = calm ? 0.5 : 1;
        // A long hot run pours the gas in and turns the vortex past what any chain alone does.
        // The mood pours it in faster or slower; a shut gate draws almost nothing.
        this.inflow += dt * INFLOW_REST * motion * mood.inflow * (1 - 0.85 * closed)
            * (1 + this.warp * 7 + this.boost * 2 + phase * 14 + over * 6);
        this.spin += dt * SPIN_REST * motion * (1 - 0.6 * closed) * (1 + this.warp * 4 + phase * 6 + over * 3);
        this.speed = DRIFT_REST * motion * (1 + this.warp * 12 + this.boost * 3 + phase * 40 + over * 6)
            * (1 - 0.8 * hush);
        this.drift += this.speed * dt;
        this.moteRun += dt * (this.speed * 0.6 + 0.35 * this.current);
        // The tunnel rushes faster each time a jump is fed (four lines inside it, its crown).
        if (t < this.jumpStart + this.jumpLength + JUMP_EXIT) {
            this.jumpClock += dt * (calm ? 0.24 : 1) * (1 + 0.45 * Math.min(3, this.jumpDepth) + 0.3 * fever);
        }
        if (phase === 0 && t - this.jumpStart > this.jumpLength) this.thereMix *= Math.exp(-dt / 2.5);
        else if (phase > 0) this.thereMix = Math.max(this.thereMix, smooth(0.35, 0.95, (t - this.jumpStart) / this.jumpLength));
        // The glass turns over in a fever, as if the current had grown rough.
        this.tumbleHeat = fever * 0.3 * motion;
        // The gate opens: the throat dilates as play heats, and stands a little wider for a while
        // after each fall through it.
        // The mood breathes it wider or narrower; a run's end closes it to a pinhole.
        this.gateWiden = (1 + hot * 0.08 + fever * 0.2 + Math.min(3, this.jumpMemory) * 0.04)
            * mood.throat * (1 + (CLOSED_THROAT - 1) * closed);
        // The fever's heartbeat on the photon ring (integrated: it quickens with the fever).
        this.beat = (this.beat + dt * (BEAT_SLOW + (BEAT_FAST - BEAT_SLOW) * fever)) % 1;

        const breathTarget = 1 - 0.88 * hush;
        this.breath += (breathTarget - this.breath) * approach(hush > 0 ? 40 : 12, dt);
        if (dt === 0) this.breath = breathTarget;
        this.applyPalette(approach(1.1, dt));

        // The vortex's twist (semi-implicit, in small steps so a long frame cannot blow it up).
        let left = Math.min(dt, 0.1);
        while (left > 1e-5) {
            const h = Math.min(left, 1 / 120);
            this.twistVelocity += (-TWIST_STIFFNESS * this.twist - TWIST_DAMPING * this.twistVelocity) * h;
            this.twist += this.twistVelocity * h;
            left -= h;
        }

        this.stepPieces(dt, t);

        // ── Uniforms ──
        u.time.value = t;
        u.warp.value = this.warp;
        u.inflow.value = this.inflow % 4096;
        u.spin.value = this.spin % (Math.PI * 2 * 64);
        u.twist.value = this.twist * (calm ? 0.25 : 1);
        u.starTravel.value = this.drift % STAR_DEPTH;
        u.moteTravel.value = this.moteRun % MOTE_DEPTH;
        u.speed.value = this.speed;
        u.mood.value.set(mood.arms3, mood.wind, mood.streamers, mood.nebula);
        u.mood2.value.set(mood.knots, mood.reach, ((t / SKY_TURN) % 1) * TAU, closed);
        u.cloudDrift.value = (t * CLOUD_DRIFT) % 64;
        // At rest a star is a point; a chain draws it out, and a long hot run draws it out further.
        const drawn = Math.min(1, this.warp / 0.9);
        if (this.stars) this.stars.uniforms.shutter.value = 0.015 + drawn * 0.4 + phase * 0.3 + over * 0.12;
        if (this.motes) this.motes.uniforms.shutter.value = 0.04 + drawn * 0.3 + phase * 0.2 + over * 0.1;
        u.breath.value = this.breath;
        u.jump.value = phase;
        u.jumpClock.value = this.jumpClock;
        u.crown.value = phase * smooth(0, 0.36, t - this.crownStart);
        u.gateRadius.value = this.gateRadiusAt(t);
        // In a fever the photon ring beats in the nebula's third colour, a heartbeat that quickens
        // with it (held steady under Reduce flashing). The strongest flash on the rim leads its colour.
        const pulse = 0.5 - 0.5 * Math.cos(this.beat * Math.PI * 2);
        const beat = fever * (0.3 + 0.45 * pulse * pulse * fs);
        const rim = this.rimFlash;
        const weight = rim + beat;
        const { accent } = this._palette;
        const ap = Math.max(accent[0], accent[1], accent[2], 1e-4);
        for (let c = 0; c < 3; c++) {
            const own = (accent[c] / ap) * 0.8 + 0.2;
            this._rim[c] = weight > 1e-4 ? (this.rimTint[c] * rim + own * beat) / weight : this.rimTint[c];
        }
        // The surge after a jump lasts seconds: a gate held twice as bright that long greyed the sky.
        // The heat of play brightens it a little at a time (the iris below closes to keep the
        // colours), and every event's punch pulses it on a floor that rapid play holds up.
        u.gateGain.value = (1 + this.warp * 0.6 + this.surge * 0.4 + (this.flash * 1.1 + punch * 0.2) * fs
            + rim * 0.4 + beat * 0.2 + warm * 0.08 + hot * 0.1 + fever * 0.12) * (1 + (CLOSED_LIGHT - 1) * closed);
        u.rimFlash.value = Math.min(1, Math.max(rim, beat, closed));
        u.rimTint.value.set(this._rim[0], this._rim[1], this._rim[2]);
        if (closed > 0) u.rimTint.value.lerp(this._ember, closed);
        const p = this._palette;
        const q = this._there;
        u.glow.value.set(p.glow[0], p.glow[1], p.glow[2]);
        u.deep.value.set(p.deep[0], p.deep[1], p.deep[2]);
        u.accent.value.set(p.accent[0], p.accent[1], p.accent[2]);
        u.dust.value.set(p.dust[0], p.dust[1], p.dust[2]);
        u.gateCol.value.set(p.gate[0], p.gate[1], p.gate[2]);
        u.skyCol.value.set(p.sky[0], p.sky[1], p.sky[2]);
        u.thereGlow.value.set(q.glow[0], q.glow[1], q.glow[2]);
        if (closed > 0) {
            // Leave a single ember in a cold sky while the game-over panel is up.
            u.glow.value.multiplyScalar(1 - 0.6 * closed);
            u.accent.value.multiplyScalar(1 - 0.82 * closed);
            u.thereGlow.value.multiplyScalar(1 - 0.72 * closed);
        }
        u.starTint.value.set(p.star[0], p.star[1], p.star[2]);
        u.thereDeep.value.set(q.deep[0], q.deep[1], q.deep[2]);
        u.thereAccent.value.set(q.accent[0], q.accent[1], q.accent[2]);
        u.thereGate.value.set(q.gate[0], q.gate[1], q.gate[2]);
        this.writeEvents(t);

        // What follows the camera: its own frame for the sky, and the gate's direction and place on screen.
        if (camera) {
            const e = camera.matrixWorld.elements;
            u.camPos.value.copy(camera.position);
            u.camRight.value.set(e[0], e[1], e[2]);
            u.camUp.value.set(e[4], e[5], e[6]);
            u.camFwd.value.set(-e[8], -e[9], -e[10]);
            const tanV = Math.tan((camera.fov * DEG) / 2);
            const tanH = tanV * (camera.aspect || this.aspect);
            u.tanHalf.value.set(tanH, tanV);
            const g = this._v.set(-camera.position.x, -camera.position.y, -GATE.distance - camera.position.z).normalize();
            u.gateDir.value.copy(g);
            // Axes across the gate: x as near the world's x as it can be, y = x × gate.
            const gx = u.gateX.value.set(1 - g.x * g.x, -g.x * g.y, -g.x * g.z).normalize();
            u.gateY.value.copy(gx).cross(g).normalize();
            const sx = g.dot(this._r.set(e[0], e[1], e[2]));
            const sy = g.dot(this._up.set(e[4], e[5], e[6]));
            const sz = g.dot(this._f.set(-e[8], -e[9], -e[10]));
            if (sz > 1e-4) {
                this.heart.x = Math.max(-0.5, Math.min(1.5, 0.5 + (sx / sz / tanH) * 0.5));
                this.heart.y = Math.max(-0.5, Math.min(1.5, 0.5 - (sy / sz / tanV) * 0.5));
            }
            u.gateUv.value.set(this.heart.x, this.heart.y);
        }
        this.writeComet(t);
        this.writePieces(t);

        // ── Post ──
        const share = clamp01(this.warp / 0.9);
        const post = this._post;
        post.flash = this.flash;
        post.flashTint = this.flashTint;
        post.kick = this.kick;
        // The gate's rays reach further the hotter play runs; the hush draws them in (as deep as it is).
        const rays = Math.min(0.9, 0.22 + share * 0.14 + this.surge * 0.2 + this.flash * 0.3 * fs + this.rimFlash * 0.1
            + hot * 0.05 + fever * 0.08);
        post.rays = rays + (0.04 - rays) * hush;
        // In a jump the tunnel's own streaks carry the speed: the zoom blur only softens them. A
        // fever pulls the frame toward the gate a little.
        post.blur = calm ? 0 : Math.min(1, share * 0.4 + phase * 0.45 + this.kick * 0.1 + hush * 0.35 + fever * 0.12);
        post.bloomBoost = this.surge * 0.1 + this.flash * 0.3 * fs;
        // The bloom gives way as the fever burns: its wide glow would lay a veil over the gate.
        post.bloomEase = Math.min(0.6, share * 0.38 + this.surge * 0.4 + fever * 0.15);
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        post.thin = share * 0.03 + this.surge * 0.04 + fever * 0.05;
        post.jump = phase;
        post.warp = this.warp;
        // The iris closes as the gate burns brighter with play, so the colours stay saturated and
        // the deep sky stays deep.
        post.exposure = 1 / (1 + this.warp * 0.24 + this.surge * 0.5 + this.flash * 0.3 * fs + phase * 0.4
            + warm * 0.08 + fever * 0.3);
        u.iris.value = (1 / post.exposure) ** 0.8;

        // Paint the sky in every direction for the glass.
        if (this.sky && sim.draw !== false && this.glass?.mesh.visible) this.sky.render(this.renderer);
    }

    /** What the post stack reads each frame (a reused object). */
    getPostState() {
        return this._post;
    }

    getState() {
        const place = palettePlace(this.levelPlace, this.time);
        let falling = 0;
        let live = 0;
        let locks = 0;
        for (let i = 0; i < this.capacity; i++) {
            const p = this.pieces[i];
            if (!p.live) continue;
            live += 1;
            if (p.fallStart < Infinity) falling += 1;
            if (p.lock) locks += 1;
        }
        return {
            quality: this.quality,
            time: this.time,
            combo: this.combo,
            warp: this.warp,
            current: this.current,
            boost: this.boost,
            surge: this.surge,
            breath: this.breath,
            twist: this.twist,
            jump: this.jumpPhaseAt(this.time),
            jumpLength: this.jumpLength,
            jumpDepth: this.jumpDepth,
            jumps: this.jumps,
            jumpMemory: this.jumpMemory,
            hushDepth: this.hushDepth,
            heat: { ...this.heat },
            b2bRun: this.b2bRun,
            gateRadius: this.u ? this.u.gateRadius.value : this.anchors.radius,
            level: this.level,
            palette: paletteName(place),
            paletteMix: palettePhase(place).mix,
            there: paletteName(place + THERE_AHEAD),
            counts: { ...this.counts },
            pieces: live,
            falling,
            lockPieces: locks,
            capacity: this.capacity,
            waves: this.wavesLive || 0,
            ripples: this.ripplesLive || 0,
            mood: this.mood.name,
            closed: this.closed,
            forms: this.formsLive || 0,
            visitors: this.visitorsLive || 0,
            comet: this.cometLive || 0,
            queued: this.queue.length,
            stars: this.stars ? this.stars.count : 0,
            motes: this.motes ? this.motes.count : 0,
            floatTarget: this.u ? this.u.floatTarget : null,
            layoutLive: this.layoutLive,
            heart: { ...this.heart },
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
        this.sky = null;
        this.glass = null;
        this.wakes = null;
        this.stars = null;
        this.motes = null;
        this.streams = null;
        this.flares = null;
        this.u = null;
        this._camera = null;
    }
}

export { PARTS as SERENITY_WARP_PARTS };
