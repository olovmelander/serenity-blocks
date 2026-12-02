/**
 * Abyme — the world: the player's board carved in black stone at every scale at once, the
 * camera falling for ever into its keystone, and every change to the board rolling outward
 * through the scales, each larger one later and slower than the one inside it.
 *
 * The playground and the theme build exactly this. The owner hands it simulation seconds
 * and gameplay (through `lock`, `clear`, `combo`, `setLevel`, `resetBoard`); it owns the
 * board model, the echo, the board texture, the trace material, the camera and the mood.
 *
 * What turns by itself (so the picture is never the same for long): the mood (seven lights,
 * abyme-moods.js), the dive (a scale every DRIFT_SECONDS), the orbit (the camera circles the
 * keystone once every ORBIT_SECONDS, so the same light is met from behind, from the side and
 * head on), the crane (the eye sinks to skim the tops and rises to look down on them), the
 * sky's turn, the light's own sway and height, and the tide (a wave of light through the
 * seams every TIDE_SECONDS, outward or back in).
 *
 * What play does, each its own:
 *   lock           the piece drops onto its cells at every scale in turn; where it lands it
 *                  flares, and a ring of light runs out over the board from it
 *   hard drop      it falls from higher, its ring is stronger and the camera takes the knock
 *   clear          the rows burn white-hot (on every face that carries them), sink and close
 *   cascade        every wave past the first sends an aftershock out through the scales
 *   twist          the light itself swings once round the wells: every shadow turns a circle
 *   back-to-back   the seams are gilded, and stay gold while the run of them holds
 *   quad           the plunge: a scale deeper in under three seconds, the picture streaming
 *                  into the keystone, and its call running out through every scale
 *   combo          the view winds into a spiral about the keystone; the beacon quickens
 *   perfect clear  every scale floods with light, three white waves, the beacon's crown
 *   level          the dawn: a front of light crosses the wells, and the mood moves one on
 *   game over      the world climbs a scale back out and its seams die down to embers
 *   tap            (meditation) a ring of light from where it landed, and the beacon answers
 * All of it rides the shared surge of play (gameplay-surge.js): the heat of play is worn by
 * the seams, the beacon and the mist, so fast play builds a brighter world, never a strobe.
 */
import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import { easeStep } from '../shared/mood-clock.js';
import {
    ABYME, ANCHOR_SLOT, AbymeBoard, AbymeEcho, DIVE_POINT, FALL_HEIGHT, KEY_ORIGIN, LEVEL_SLOTS, PIECE_CODE,
    ancientState, copyState, divePose, encodeState, fallingMasks, smooth, stateHeight,
} from './abyme-core.js';
import { MOOD_COUNT, moodAt, moodClock } from './abyme-moods.js';
import { resolveAbymeQuality } from './abyme-quality.js';
import {
    ANIM_ROWS, LANDING_LIFE, LANDING_ROWS, WAVE_SLOTS, createTraceMaterial, createTraceMesh, createTraceUniforms,
} from './abyme-trace.js';

export const ABYME_SEED = 20261031;

/** Seconds the camera takes to drift one scale deeper when nothing happens. */
export const DRIFT_SECONDS = 150;
/** Seconds a plunge (a four-line clear) takes to fall one whole scale. */
export const PLUNGE_SECONDS = 2.8;
/** Seconds the camera takes to circle the keystone once, and to sink and rise once. */
export const ORBIT_SECONDS = 560;
export const CRANE_SECONDS = 210;
/** Seconds between two tides of light through the seams. */
export const TIDE_SECONDS = 19;
const BASE_FOV = 52;
/** The spiral at a full chain: radians the view turns per e-fold out from the keystone. */
const WHIRL_MAX = 0.42;
const WHIRL_EASE = 0.9;
const MOOD_EASE = 0.7;
/** How fast the light swings round after a twist (per second, toward the turns it owes). */
const SPIN_EASE = 2.3;
/** Seconds a level's dawn takes to cross the wells. */
const DAWN_SECONDS = 2.8;
const TAU = Math.PI * 2;

/**
 * The camera's rest poses in the anchor's units (a board is 10 × 20 cells), low and high: the
 * crane moves between them. Low, the eye skims the tops and half the frame is sky; high, it
 * looks down into the wells. Every pose of the dive is one of these scaled toward DIVE_POINT
 * and turned about it by the orbit. The eye never comes lower than a falling piece's top
 * (BLOCK + FALL_HEIGHT), so nothing of its own scale ever drops through it.
 */
export const LOW_EYE = Object.freeze([13.4, -7.4, 5.7]);
export const LOW_LOOK = Object.freeze([9.2, 11.0, 2.3]);
export const HIGH_EYE = Object.freeze([14.4, -8.4, 10.6]);
export const HIGH_LOOK = Object.freeze([9.6, 11.0, -1.8]);
/** The pose half way between them: what a still frame shows. */
export const REST_EYE = Object.freeze(LOW_EYE.map((v, i) => (v + HIGH_EYE[i]) / 2));
export const REST_LOOK = Object.freeze(LOW_LOOK.map((v, i) => (v + HIGH_LOOK[i]) / 2));

/** Piece colours as the seams glow (linear, by code). */
const DEFAULT_GLOW = Object.freeze([
    [0, 0, 0], // empty
    [1.0, 0.62, 0.18], // I
    [1.0, 0.22, 0.1], // O
    [0.12, 0.85, 0.66], // T
    [0.5, 0.36, 1.0], // S
    [1.0, 0.32, 0.6], // Z
    [0.22, 0.48, 1.0], // J
    [0.7, 0.92, 0.25], // L
    [0.7, 0.6, 0.5], // garbage
    [1.0, 0.6, 0.26], // keystone
]);

const clamp01 = (x) => Math.min(1, Math.max(0, x));

export class AbymeWorld {
    constructor({
        scene, camera, quality = 'High', seed = ABYME_SEED,
    }) {
        if (!scene?.add) throw new TypeError('AbymeWorld requires a Three.js scene');
        this.scene = scene;
        this.camera = camera;
        this.quality = resolveAbymeQuality(quality);
        this.preset = this.quality.preset;
        this.seed = seed;
        this.disposed = false;
        this.time = 0;
        this.reducedMotion = false;
        this.group = new THREE.Group();
        this.group.name = 'Abyme — world';
        scene.add(this.group);

        this.ancient = ancientState(seed % 1000);
        this.board = new AbymeBoard();
        this.board.load(this.ancient);
        this.echo = new AbymeEcho(this.ancient);

        const { COLS, ROWS } = ABYME;
        this.boardBytes = new Uint8Array(COLS * ROWS * LEVEL_SLOTS * 4);
        this.boardTexture = new THREE.DataTexture(
            this.boardBytes,
            COLS,
            ROWS * LEVEL_SLOTS,
            THREE.RGBAFormat,
            THREE.UnsignedByteType,
        );
        this.boardTexture.name = 'Abyme — boards';
        this.boardTexture.magFilter = THREE.NearestFilter;
        this.boardTexture.minFilter = THREE.NearestFilter;
        this.boardTexture.generateMipmaps = false;
        this.boardTexture.colorSpace = THREE.NoColorSpace;
        this.slotSeen = new Array(LEVEL_SLOTS).fill(null);
        this.slotVersion = new Array(LEVEL_SLOTS).fill(-1);
        this.writeBoards(true);

        this.uniforms = createTraceUniforms();
        this.uniforms.lodPixels.value = this.preset.lodPixels;
        DEFAULT_GLOW.forEach((rgb, code) => this.uniforms.palette.array[code].set(rgb[0], rgb[1], rgb[2], 1));
        this.material = createTraceMaterial({
            uniforms: this.uniforms, boardTex: this.boardTexture, preset: this.preset,
        });
        this.mesh = createTraceMesh(this.material);
        this.group.add(this.mesh);

        /** How deep the camera has fallen, in scales: the whole part is how many anchors passed. */
        this.depth = 0;
        this.anchorIndex = 0;
        /** Plunges in flight: { start, duration, levels }. Finished ones fold into `plunged`. */
        this.plunges = [];
        this.plunged = 0;
        this.gameLevel = 1;
        this.comboCount = 0;
        this.whirl = 0;
        this.whirlOverride = null;
        /** The surge of play (punch, level, fever): what every reaction rides on. */
        this.pace = new GameplaySurge();
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0,
        };
        /** Light an event adds on top of the surge's punch (a perfect clear, a tap). */
        this.glare = new Swell({
            attack: 0, release: 0.62, ceiling: 2, headroom: 1.2,
        });
        this.flash = 0;
        /** A back-to-back's gilding: it builds with every one in the run and fades after the last. */
        this.gilding = new Swell({
            attack: 0.3, release: 9, ceiling: 1, knee: 0.75,
        });
        /** A twist's turn of the light: whole turns owed, and turned so far. */
        this.spinTarget = 0;
        this.spin = 0;
        /** Waves of light through the scales, a fixed pool of them. */
        this.waves = Array.from({ length: WAVE_SLOTS }, () => ({
            start: -Infinity, from: 0, speed: 1, strength: 0, width: 0.15, white: 0, life: 0,
        }));
        this.wavesDropped = 0;
        this.rushTired = 0;
        this.tideSeen = 0;
        this.dawnAt = -Infinity;
        this.dawnDir = [0, 1];
        /** The seams' life: down to embers when a game ends, back with the next board. */
        this.ember = 1;
        this.emberTarget = 1;
        /** A perfect clear's flood of light: eased in, never frame-sharp; a second one adds to it. */
        this.glory = new Swell({
            attack: 0.14, release: 2.4, ceiling: 1, knee: 0.85, headroom: 1.3,
        });
        this.pulseAt = -Infinity;
        this.pulseScreen = [0.5, 0.5];
        this.layout = null;
        this.shake = 0;
        this.pointer = [0, 0];
        this.pointerTarget = [0, 0];
        /** The orbit's angle and the phases of the slow clocks (integrated, so they never jump). */
        this.orbit = 0;
        this.orbitOverride = null;
        this.crane = 0.5;
        this.craneOverride = null;
        this.beaconPhase = 0;
        this.moodStep = 0;
        this.mood = moodAt(0);
        this.pose = null;
        this.viewHeight = 1080;
        this.eye = [0, 0, 0];
        this.look = [0, 0, 0];
        this.restEye = [0, 0, 0];
        this.restLook = [0, 0, 0];
        this.scratch = new THREE.Vector3();
        this.keyScreen = [0.3, 0.6];
        this.postState = {
            exposure: 1,
            flash: 0,
            flashColor: [1, 0.8, 0.6],
            rush: 0,
            rushAt: this.keyScreen,
            time: 0,
            bloom: undefined,
            glory: 0,
            heat: 0,
            pulse: [0.5, 0.5, 0, 0],
        };
        this.prepareCamera(camera?.aspect || 16 / 9);
        this.update(0, 0);
    }

    // ── View ──────────────────────────────────────────────────────────────────────

    prepareCamera(aspect) {
        if (!this.camera || !(aspect > 0)) return;
        const { camera } = this;
        camera.fov = this.pose?.fov ?? (aspect < 0.8 ? BASE_FOV * 1.25 : BASE_FOV);
        camera.aspect = aspect;
        camera.near = 0.001;
        camera.far = 100;
        camera.updateProjectionMatrix();
        this.updatePixelAngle();
    }

    setViewport(width, height) {
        if (!(width > 0) || !(height > 0)) return;
        this.viewHeight = height;
        this.updatePixelAngle();
    }

    updatePixelAngle() {
        const fov = THREE.MathUtils.degToRad(this.camera?.fov ?? BASE_FOV);
        this.uniforms.pixelAngle.value = (2 * Math.tan(fov / 2)) / Math.max(1, this.viewHeight);
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
    }

    // ── Gameplay ──────────────────────────────────────────────────────────────────

    /**
     * A piece locked. `cells` are [column, absolute row] as the game counts them.
     * @param {Array<[number, number]>} cells
     * @param {number} code
     * @param {{ drop?: number, quiet?: boolean }} [options] `quiet` (the lock ripple switched off):
     *   the piece is set in place without its drop, its flare or its ring
     */
    lock(cells, code, { drop = 0, quiet = false } = {}) {
        if (!Array.isArray(cells) || cells.length === 0) return;
        const placed = this.board.lock(cells, code);
        const visible = placed.cells.filter(([, y]) => y < ABYME.ROWS).slice(0, 4);
        if (!quiet) this.pace.lock({ hardDrop: drop > 0 }, this.time);
        // A board is being played again: the seams come back to life.
        this.emberTarget = 1;
        this.echo.push({
            time: this.time,
            kind: 'lock',
            state: this.board.snapshot(),
            cells: visible,
            masks: fallingMasks(visible),
            box: visible.length > 0 ? [
                Math.min(...visible.map(([x]) => x)), Math.min(...visible.map(([, y]) => y)),
                Math.max(...visible.map(([x]) => x)), Math.max(...visible.map(([, y]) => y)),
            ] : null,
            code,
            id: placed.id,
            quiet,
            // It drops out of the air onto its cells, from higher the harder it was dropped.
            drop: quiet ? 0 : Math.min(FALL_HEIGHT, 1.4 + Math.max(0, drop) * 0.14),
        });
    }

    /**
     * Rows cleared (absolute rows as LINE_CLEAR names them). A clear the board model cannot
     * place (no rows: an Odyssey flourish) is light only.
     * @param {number[]} rows
     * @param {{ lines?: number, twist?: boolean, b2b?: boolean, cascade?: number }} [options]
     */
    clear(rows, {
        lines = rows?.length ?? 1, twist = false, b2b = false, cascade = 1,
    } = {}) {
        const cleared = Array.isArray(rows) && rows.length > 0 ? this.board.clear(rows) : [];
        const count = Math.min(4, Math.max(1, Math.round(Number(lines) || 1)));
        const depth = Math.min(12, Math.max(1, Math.round(Number(cascade) || 1)));
        this.pace.clear({
            lines: count, cascade: depth, combo: Math.max(1, this.comboCount + 1), twist, b2b,
        }, this.time);
        // A twist: the light swings once round the wells.
        if (twist) this.spinTarget += 1;
        // A back-to-back gilds the seams; a run of them holds the gold.
        if (b2b) this.gilding.hit(0.8, this.time);
        // Every wave of a cascade past the first sends an aftershock out through the scales.
        if (depth >= 2) {
            this.wave({
                from: -0.6, speed: 2.1, strength: Math.min(0.85, 0.3 + depth * 0.11), width: 0.11, white: 0.25, life: 2.2,
            });
        }
        if (cleared.length === 0) return;
        this.echo.push({
            time: this.time, kind: 'clear', state: this.board.snapshot(), rows: cleared.slice(0, 4), lines: count, twist, b2b,
        });
    }

    /**
     * Fall `levels` scales deeper (negative climbs out) over `seconds`. Plunges in a row follow
     * one another (each starts half way through the last), so a run of four-line clears is a
     * steady fall, and only the first of a run rushes at full strength. A fall sends its call
     * out through every scale.
     */
    plunge(levels = 1, seconds = PLUNGE_SECONDS) {
        const last = this.plunges[this.plunges.length - 1];
        const after = last ? last.start + last.duration * 0.5 : -Infinity;
        const start = Math.max(this.time, after);
        const first = !(start > this.time + 1e-6);
        this.plunges.push({
            start, duration: seconds, levels, rush: first ? 1 : 0.45,
        });
        if (levels > 0) {
            this.wave({
                from: -1.1, speed: 1.5, strength: first ? 1 : 0.6, width: 0.17, white: 0.8, life: 3.4,
            });
        }
    }

    /** A new game: the board empties, and the emptiness rolls outward through the scales. */
    resetBoard() {
        this.board.reset();
        this.emberTarget = 1;
        this.echo.push({ time: this.time, kind: 'reset', state: this.board.snapshot() });
    }

    /**
     * A run with no board of its own (meditation) or the menus after one: the old, finished
     * stack rises back out of the stone, scale by scale. Nothing happens if it is already shown.
     */
    restoreAncient() {
        this.emberTarget = 1;
        if (this.board.height() > 0) return;
        this.board.load(this.ancient);
        this.echo.push({ time: this.time, kind: 'rise', state: this.board.snapshot() });
    }

    /** The true combo (0 when the chain broke): the spiral winds and the seams burn hotter. */
    combo(count) {
        this.comboCount = Math.max(0, Math.min(20, Math.round(Number(count) || 0)));
    }

    /** The board emptied by a clear: every scale floods with light, and three white waves run out. */
    perfect() {
        this.pace.crown(this.time);
        this.kick(1.2);
        this.glory.hit(1, this.time);
        for (let k = 0; k < 3; k += 1) {
            this.wave({
                from: -1.2, speed: 1.25, strength: 1.1 - k * 0.2, width: 0.2, white: 1, life: 4.2, delay: k * 0.32,
            });
        }
    }

    /** A game ended: the world climbs one scale out, slowly, and its seams die down to embers. */
    gameOver() {
        this.plunge(-1, PLUNGE_SECONDS * 2.2);
        this.emberTarget = 0.16;
    }

    /** A meditation tap at a screen point (fractions, y down): a breath of light from there. */
    pulse(x, y, strength = 1) {
        const size = Math.min(2, Math.max(0, strength));
        this.kick(0.25 + 0.25 * size);
        this.pulseAt = this.time;
        this.pulseScreen[0] = Number.isFinite(x) ? x : 0.5;
        this.pulseScreen[1] = Number.isFinite(y) ? y : 0.5;
        this.wave({
            from: -0.9, speed: 1.0, strength: 0.3 + 0.15 * size, width: 0.16, white: 0.1, life: 3,
        });
    }

    /** An event's own light, on top of the surge: it builds on what is still lit, never restarts it. */
    kick(amount) {
        this.glare.hit(Math.max(0, amount), this.time);
    }

    /**
     * A wave of light through the scales: a band `width` scales wide that starts `from` scales
     * out from the keystone (0 is the camera's own scale, negative is deeper in) and runs at
     * `speed` scales a second (negative runs back in). The pool is fixed: with every slot busy a
     * new wave takes the faintest one only if that one is nearly spent, else it is let go, so
     * no wave is ever cut while it is bright.
     */
    wave({
        from = -1, speed = 1.4, strength = 1, width = 0.15, white = 0, life = 3, delay = 0,
    } = {}) {
        const start = this.time + Math.max(0, delay);
        let slot = null;
        let faintest = Infinity;
        for (const wave of this.waves) {
            const level = waveLevel(wave, this.time);
            if (wave.start > this.time) continue; // waiting its turn: never taken
            if (level < faintest) {
                faintest = level;
                slot = wave;
            }
        }
        if (!slot || faintest > 0.1) {
            this.wavesDropped += 1;
            return;
        }
        Object.assign(slot, {
            start, from, speed, strength: Math.max(0, strength), width, white, life: Math.max(0.2, life),
        });
    }

    setLevel(level, { silent = false } = {}) {
        const asked = Math.round(Number(level));
        this.gameLevel = Number.isFinite(asked) ? Math.max(1, asked) : 1;
        if (silent) {
            this.stepMood(1);
            return;
        }
        this.pace.levelUp(this.time);
        // The dawn: a front of light crosses the wells from under the light. One at a time (a
        // second level inside it only adds its punch).
        if (this.time - this.dawnAt > DAWN_SECONDS) {
            this.dawnAt = this.time;
            const { lightDir } = this.uniforms;
            const length = Math.hypot(lightDir.value.x, lightDir.value.y) || 1;
            this.dawnDir[0] = -lightDir.value.x / length;
            this.dawnDir[1] = -lightDir.value.y / length;
        }
    }

    /**
     * Where the boards and the HUD are on screen ({ cards: [{x0,y0,x1,y1}], hud } in screen
     * fractions, y down), or null when no board shows (menus, meditation).
     */
    setLayout(layout) {
        this.layout = layout ?? null;
    }

    /** Pointer parallax, -1..1 each way (y down). Ignored under reduced motion. */
    setPointer(x, y) {
        this.pointerTarget[0] = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
        this.pointerTarget[1] = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
    }

    // ── Frame ─────────────────────────────────────────────────────────────────────

    stepMood(k) {
        this.moodStep = easeStep(this.moodStep, this.gameLevel - 1, k, MOOD_COUNT);
        moodAt(this.moodStep + moodClock(this.time), this.mood);
    }

    /** How deep the dive is at `time`: the drift plus every plunge's eased share. */
    depthAt(time) {
        let depth = ((this.reducedMotion ? 0.25 : 1) * time) / DRIFT_SECONDS + this.plunged;
        for (const plunge of this.plunges) {
            const x = (time - plunge.start) / plunge.duration;
            depth += plunge.levels * smootherstep(x);
        }
        return depth;
    }

    update(time, dt = 0) {
        if (this.disposed || !Number.isFinite(time)) return;
        const step = Math.max(0, dt);
        this.time = time;
        // Fold plunges that have landed.
        for (let i = this.plunges.length - 1; i >= 0; i -= 1) {
            const plunge = this.plunges[i];
            if (time >= plunge.start + plunge.duration) {
                this.plunged += plunge.levels;
                this.plunges.splice(i, 1);
            }
        }
        this.depth = this.depthAt(time);
        const anchor = Math.floor(this.depth);
        while (anchor > this.anchorIndex) {
            this.anchorIndex += 1;
            this.echo.shift(1);
        }
        while (anchor < this.anchorIndex) {
            this.anchorIndex -= 1;
            this.echo.shift(-1);
        }
        const phase = this.depth - this.anchorIndex;
        const u = this.uniforms;
        u.zoom.value = ABYME.SCALE ** -phase;
        this.echo.update(time, phase);
        this.writeBoards(false);

        // The surge of play, sampled once: everything below spends it.
        const sample = this.pace.sample(time);
        this.heat.punch = sample.punch;
        this.heat.level = sample.level;
        this.heat.fever = sample.fever;
        this.heat.stage = sample.stage;
        // A perfect clear floods every scale with light, fading over a few seconds.
        const radiance = Math.min(1, this.glory.valueAt(time));
        u.radiance.value = radiance;
        const rushing = this.plunges.reduce((sum, p) => {
            const x = (time - p.start) / p.duration;
            return sum + (x > 0 && x < 1 ? Math.sin(Math.PI * x) ** 2 * (p.rush ?? 1) : 0);
        }, 0);
        // A run of plunges tires the rush: the first streams at full strength, and a fall that
        // never ends settles to a third of it, so frantic play keeps its blacks.
        this.rushTired += (Math.min(1, rushing) - this.rushTired) * (1 - Math.exp(-0.45 * step));
        const rush = Math.min(1, rushing) * (1 - 0.7 * Math.min(1, this.rushTired * 1.6));

        // The slow clocks (integrated: a change of pace never makes them jump).
        const still = this.reducedMotion ? 0 : 1;
        this.orbit = (this.orbit + (step * TAU * still) / ORBIT_SECONDS) % TAU;
        this.crane = 0.5 + 0.5 * Math.sin((time * TAU * still) / CRANE_SECONDS - 0.5) * still;
        this.beaconPhase = (this.beaconPhase
            + step * (0.1 + Math.min(10, this.comboCount) * 0.035 + this.heat.fever * 0.3 + rush * 0.5)) % 1;
        this.updateSpin(step);
        // The seams' life after a game: down slowly, back up quickly.
        const emberRate = this.emberTarget < this.ember ? 0.9 : 2.6;
        this.ember += (this.emberTarget - this.ember) * (1 - Math.exp(-emberRate * step));

        // The combo winds the spiral: a quarter turn per e-fold at a chain of ten.
        const wind = this.reducedMotion ? 0 : Math.min(1, Math.max(0, this.comboCount - 1) / 9) * WHIRL_MAX;
        this.whirl += (wind - this.whirl) * (1 - Math.exp(-WHIRL_EASE * step));
        if (Math.abs(this.whirl) < 1e-4 && wind === 0) this.whirl = 0;
        u.whirl.value = this.whirlOverride ?? this.whirl;
        this.stepMood(1 - Math.exp(-MOOD_EASE * step));
        this.applyMood(radiance, rush);
        this.updateCamera(time, phase, step);
        // (After the camera: a piece must know where the eye is so as never to fall through it.)
        this.writeAnimation();
        this.feelLandings(step, phase);
        this.writeWaves(time);
        this.writeDawn(time);
        u.time.value = time % 4096;
        u.gild.value = this.gilding.valueAt(time);
        u.ember.value = this.ember;
        u.beaconPhase.value = this.beaconPhase;
        u.skyTurn.value = (time / 2400) % 1;

        const post = this.postState;
        post.time = time;
        // The punch of play plus an event's own glare: both accumulate, neither restarts.
        this.flash = Math.min(2, this.heat.punch * 0.85 + this.glare.valueAt(time));
        post.flash = this.flash;
        post.flashColor = this.mood.key;
        post.rush = this.reducedMotion ? 0 : rush;
        post.glory = radiance;
        post.heat = this.heat.level;
        // A meditation tap: a ring of the keystone's light spreading from where it was.
        const since = time - this.pulseAt;
        const { pulse } = post;
        pulse[0] = this.pulseScreen[0];
        pulse[1] = this.pulseScreen[1];
        // (Never an infinite radius before the first tap: Inf / Inf in the ring is a NaN that
        // the bloom spreads over the whole frame.)
        const live = since >= 0 && since < 4;
        pulse[2] = live ? since * 0.55 : 0;
        pulse[3] = live ? clamp01(since / 0.12) * Math.exp(-since * 1.3) : 0;
    }

    /** The light's turn after a twist: it eases toward the whole turns it owes. */
    updateSpin(step) {
        this.spin += (this.spinTarget - this.spin) * (1 - Math.exp(-SPIN_EASE * step));
        if (this.spinTarget - this.spin < 1e-4) this.spin = this.spinTarget;
        // Whole turns are the same light: fold them away so the numbers stay small.
        if (this.spin >= 1 && this.spin === this.spinTarget) {
            this.spin = 0;
            this.spinTarget = 0;
        } else if (this.spin >= 8) {
            this.spin -= 8;
            this.spinTarget -= 8;
        }
    }

    /**
     * The thud: when a change lands at the camera's scale or a larger one, the camera takes a
     * knock, the harder the larger the scale (a giant's lock is felt more than seen).
     */
    feelLandings(dt, phase) {
        for (let i = 0; i <= ANCHOR_SLOT; i += 1) {
            const slot = this.echo.slots[i];
            if (slot.landedAt === slot.thudSeen) continue;
            const fresh = slot.thudSeen !== undefined && Number.isFinite(slot.landedAt);
            slot.thudSeen = slot.landedAt;
            if (!fresh || slot.landedKind === 'reset') continue;
            const rel = i - ANCHOR_SLOT - phase;
            const size = Math.min(1, 0.3 * 1.8 ** -rel) * (slot.landedKind === 'clear' ? 1.3 : 1);
            this.shake = Math.min(1.2, this.shake + size * (1 - this.shake * 0.4));
        }
        this.shake *= Math.exp(-3.2 * Math.max(0, dt));
        if (this.shake < 1e-3) this.shake = 0;
    }

    applyMood(radiance = 0, rush = 0) {
        const { mood, uniforms: u, heat } = this;
        u.lightColor.value.setRGB(...mood.light);
        u.skyColor.value.setRGB(...mood.sky);
        u.horizonColor.value.setRGB(...mood.horizon);
        u.hazeColor.value.setRGB(...mood.haze);
        u.fogColor.value.setRGB(...mood.fog);
        u.keyGlow.value.setRGB(...mood.key);
        u.stone.value.setRGB(...mood.stone);
        // The chasms' mist glows hotter as play does: the fever lights it from below.
        const glow = 1 + heat.level * 0.2 + heat.fever * 0.4;
        u.abyssColor.value.setRGB(mood.abyss[0] * glow, mood.abyss[1] * glow, mood.abyss[2] * glow);
        u.mist.value = mood.mist;
        u.stars.value = mood.stars * (1 + heat.fever * 0.5 + radiance * 2);
        // The seams burn hotter as a combo climbs and as play heats up.
        u.seamGain.value = mood.seam * (1 + Math.min(10, this.comboCount) * 0.06 + heat.level * 0.3 + heat.fever * 0.3);
        u.beacon.value = (0.42 + heat.level * 0.5 + heat.fever * 0.5 + radiance * 2.4 + rush * 0.8
            + this.postState.pulse[3] * 0.8) * (0.35 + 0.65 * this.ember);
        // Low over the far rows (+y), swung across them by the mood and by its own slow sway;
        // a twist turns it once right round.
        const az = mood.az + Math.sin(this.time * 0.013) * 0.16 + this.spin * TAU;
        const el = 0.46 * mood.el * (1 + 0.2 * Math.sin(this.time * 0.0087 + 1.3));
        u.lightDir.value.set(Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
        // The sky over the stack shuts as the largest scale's stack climbs.
        const height = stateHeight(this.echo.slots[0].shown);
        u.open.value = 1 - smooth((height - 9) / 9) * 0.7;
    }

    updateCamera(time, phase, step = 0) {
        const { camera } = this;
        if (!camera) return;
        if (this.pose) {
            copy3(this.pose.eye ?? REST_EYE, this.restEye);
            copy3(this.pose.look ?? REST_LOOK, this.restLook);
        } else {
            // The crane, then the orbit about the keystone.
            const c = this.craneOverride ?? smooth(this.crane);
            const angle = this.orbitOverride ?? this.orbit;
            for (let i = 0; i < 3; i += 1) {
                this.restEye[i] = LOW_EYE[i] + (HIGH_EYE[i] - LOW_EYE[i]) * c;
                this.restLook[i] = LOW_LOOK[i] + (HIGH_LOOK[i] - LOW_LOOK[i]) * c;
            }
            turnAboutDive(this.restEye, angle);
            turnAboutDive(this.restLook, angle);
        }
        divePose(this.restEye, phase, this.eye);
        divePose(this.restLook, phase, this.look);
        camera.up.set(0, 0, 1);
        camera.position.set(this.eye[0], this.eye[1], this.eye[2]);
        camera.lookAt(this.look[0], this.look[1], this.look[2]);
        const distance = Math.hypot(this.eye[0] - this.look[0], this.eye[1] - this.look[1], this.eye[2] - this.look[2]);
        const calm = this.reducedMotion || this.pose;
        // The pointer leans the view a little (eased; none under reduced motion).
        const ease = 1 - Math.exp(-2.2 * step);
        this.pointer[0] += ((calm ? 0 : this.pointerTarget[0]) - this.pointer[0]) * ease;
        this.pointer[1] += ((calm ? 0 : this.pointerTarget[1]) - this.pointer[1]) * ease;
        camera.rotateY(-this.pointer[0] * 0.012);
        camera.rotateX(-this.pointer[1] * 0.008);
        applyCameraBreath(camera, time, { distance, scale: calm ? 0 : 1 });
        if (this.shake > 0 && !this.reducedMotion) {
            // A knock, not a wobble: two incommensurate tremors that die with the shake.
            const k = this.shake * this.shake * 0.0065;
            camera.rotateX(Math.sin(time * 37.1) * Math.sin(time * 23.3 + 1.1) * k);
            camera.rotateY(Math.sin(time * 29.7 + 2.3) * Math.sin(time * 41.9) * k * 0.7);
        }
        camera.updateMatrixWorld();
        this.mesh.position.copy(camera.position);
        this.mesh.scale.setScalar(Math.max(1e-3, distance * 0.05));
        this.mesh.updateMatrixWorld();
        // Where the keystone's depths are on screen: the rush streams toward it.
        this.scratch.set(DIVE_POINT[0], DIVE_POINT[1], DIVE_POINT[2]).project(camera);
        this.keyScreen[0] = this.scratch.x * 0.5 + 0.5;
        this.keyScreen[1] = 0.5 - this.scratch.y * 0.5;
        // The camera's axes and the keystone in the image plane (tangent units), for the spiral.
        const u = this.uniforms;
        u.camRight.value.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        u.camUp.value.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        u.camForward.value.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
        const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        u.whirlCentre.value.set(this.scratch.x * tanY * camera.aspect, this.scratch.y * tanY);
    }

    /** Rewrite the texture rows of every slot whose shown board changed. */
    writeBoards(force) {
        let dirty = false;
        for (let i = 0; i < LEVEL_SLOTS; i += 1) {
            const slot = this.echo.slots[i];
            if (!force && this.slotSeen[i] === slot && this.slotVersion[i] === slot.version) continue;
            encodeState(slot.shown, this.boardBytes, i);
            this.slotSeen[i] = slot;
            this.slotVersion[i] = slot.version;
            dirty = true;
        }
        if (dirty) this.boardTexture.needsUpdate = true;
    }

    /**
     * The eye in a slot's own coordinates (each scale's board sits on the keystone of the one
     * above it), written to `out`.
     */
    eyeInSlot(slot, out) {
        const S = ABYME.SCALE;
        copy3(this.eye, out);
        for (let i = ANCHOR_SLOT; i > slot; i -= 1) {
            for (let k = 0; k < 3; k += 1) out[k] = out[k] / S + KEY_ORIGIN[k];
        }
        for (let i = ANCHOR_SLOT; i < slot; i += 1) {
            for (let k = 0; k < 3; k += 1) out[k] = (out[k] - KEY_ORIGIN[k]) * S;
        }
        return out;
    }

    /** Each slot's change in flight and its last landings, as the trace reads them. */
    writeAnimation() {
        const rows = this.uniforms.anim.array;
        const eye = this.scratchEye ?? (this.scratchEye = [0, 0, 0]);
        for (let i = 0; i < LEVEL_SLOTS; i += 1) {
            const slot = this.echo.slots[i];
            const base = i * ANIM_ROWS;
            const r0 = rows[base];
            const r1 = rows[base + 1];
            const r2 = rows[base + 2];
            const r3 = rows[base + 3];
            r0.set(-1, 0, -1, 0);
            r1.set(-1, -1, -1, -1);
            r2.set(99, 99, 99, 99);
            // A landing flares fainter and shorter the larger the scale (a giant's whole face is
            // a quarter of the frame): the gain and the rate of every flare at this scale.
            const larger = Math.max(0, ANCHOR_SLOT - i + (this.depth - this.anchorIndex));
            r3.set(0, -1, 1 / (1 + larger * 0.9), 2.4 * (1 + larger * 0.8));
            for (let k = 0; k < LANDING_ROWS; k += 1) {
                const landing = slot.landings[k];
                const age = landing ? slot.clock - landing.at : -1;
                const row = rows[base + 4 + k];
                if (landing && age >= 0 && age < LANDING_LIFE) {
                    row.set(idByte(landing.id) + 256 * Math.round(landing.power * 15), age, landing.x, landing.y);
                } else row.set(0, -1, 0, 0);
            }
            const entry = slot.active;
            if (!entry) continue;
            const p = slot.progress;
            if (entry.kind === 'lock') {
                r0.set(p, this.clearOfEye(entry, i, eye), -1, 0);
                const packed = [-1, -1, -1, -1];
                (entry.cells ?? []).forEach(([x, y], k) => {
                    if (k < 4) packed[k] = x + 16 * y + 512 * (entry.masks?.[k] ?? 0);
                });
                r1.set(packed[0], packed[1], packed[2], packed[3]);
                // Its bounding cells (the trace looks at the stones only near them).
                if (entry.box) r2.set(entry.box[0], entry.box[1], entry.box[2], entry.box[3]);
                r3.x = entry.code ?? PIECE_CODE.GARBAGE;
            } else if (entry.kind === 'clear') {
                const cleared = entry.rows ?? [];
                r0.set(-1, 0, p, Math.min(4, cleared.length));
                r2.set(cleared[0] ?? 99, cleared[1] ?? 99, cleared[2] ?? 99, cleared[3] ?? 99);
            } else if (entry.kind === 'reset') {
                r3.y = p;
            } else if (entry.kind === 'rise') {
                // The same sink, run backward: the stones grow out of their faces.
                r3.y = 1 - p;
            }
        }
    }

    /**
     * The height a lock drops from at a slot, lowered where the eye stands over one of its cells
     * so the stone starts its fall from under the eye: a giant never drops through the camera.
     */
    clearOfEye(entry, slotIndex, eye) {
        const drop = entry.drop ?? 1.5;
        if (!entry.cells?.length) return drop;
        this.eyeInSlot(slotIndex, eye);
        const over = entry.cells.some(([x, y]) => eye[0] > x - 0.25 && eye[0] < x + 1.25 && eye[1] > y - 0.25 && eye[1] < y + 1.25);
        if (!over) return drop;
        return Math.max(0, Math.min(drop, eye[2] - ABYME.BLOCK - 0.18));
    }

    /** The pool of waves, as the trace reads it: where each band stands and how strong. */
    writeWaves(time) {
        // The tide: by the clock, with no play at all. Every third one runs back in.
        const tide = Math.floor(time / TIDE_SECONDS);
        if (tide !== this.tideSeen) {
            const due = tide > this.tideSeen && time - tide * TIDE_SECONDS < 1;
            this.tideSeen = tide;
            if (due && tide > 0) {
                const inward = tide % 3 === 0;
                this.wave({
                    from: inward ? 2.6 : -1.3,
                    speed: inward ? -0.55 : 0.6,
                    strength: 0.34 * this.ember,
                    width: 0.22,
                    white: 0,
                    life: 6.5,
                });
            }
        }
        const rows = this.uniforms.waves.array;
        for (let i = 0; i < WAVE_SLOTS; i += 1) {
            const wave = this.waves[i];
            const level = waveLevel(wave, time);
            // (A spent or unborn wave is written as plain numbers: its age is infinite, and an
            // infinite place over an infinite width is a NaN on every stone in the frame.)
            if (!(level > 0)) {
                rows[i].set(0, 0, 1, 0);
                continue;
            }
            const age = time - wave.start;
            rows[i].set(wave.from + wave.speed * age, level, wave.width * (1 + age * 0.2), wave.white);
        }
    }

    writeDawn(time) {
        const age = time - this.dawnAt;
        const { dawn } = this.uniforms;
        if (!(age >= 0 && age < DAWN_SECONDS)) {
            dawn.value.set(this.dawnDir[0], this.dawnDir[1], -1e4, 0);
            return;
        }
        // The front starts behind the eye and gathers speed toward the far wells.
        const front = -30 + 26 * (Math.exp(2.1 * age) - 1);
        const strength = clamp01(age / 0.2) * (1 - smooth((age - DAWN_SECONDS * 0.6) / (DAWN_SECONDS * 0.4)));
        dawn.value.set(this.dawnDir[0], this.dawnDir[1], front, strength);
    }

    getPostState() {
        return this.postState;
    }

    getDiagnostics() {
        return {
            quality: this.quality.name,
            depth: this.depth,
            anchor: this.anchorIndex,
            mood: this.mood.name,
            plunges: this.plunges.length,
            history: this.echo.history.length,
            boardHeight: this.board.height(),
            heat: { ...this.heat },
            waves: this.waves.filter((wave) => waveLevel(wave, this.time) > 0).length,
            wavesDropped: this.wavesDropped,
            gild: this.uniforms.gild.value,
            ember: this.ember,
            orbit: this.orbit,
            crane: this.crane,
            slots: this.echo.slots.map((slot) => ({
                version: slot.version, active: slot.active?.kind ?? null, progress: slot.progress, landings: slot.landings.length,
            })),
        };
    }

    /** Rewind to a fresh start: the ancient board, no history, the dive at its top. */
    reset() {
        if (this.disposed) return;
        this.time = 0;
        this.board.load(this.ancient);
        this.echo.reset(this.ancient);
        this.slotSeen.fill(null);
        this.plunges.length = 0;
        this.plunged = 0;
        this.comboCount = 0;
        this.whirl = 0;
        this.pace.reset();
        this.glare.reset();
        this.gilding.reset();
        this.flash = 0;
        this.shake = 0;
        this.spin = 0;
        this.spinTarget = 0;
        for (const wave of this.waves) {
            wave.start = -Infinity;
            wave.strength = 0;
            wave.life = 0;
        }
        this.wavesDropped = 0;
        this.rushTired = 0;
        this.tideSeen = 0;
        this.dawnAt = -Infinity;
        this.ember = 1;
        this.emberTarget = 1;
        this.orbit = 0;
        this.beaconPhase = 0;
        this.pointer[0] = 0;
        this.pointer[1] = 0;
        this.glory.reset();
        this.pulseAt = -Infinity;
        this.depth = 0;
        this.anchorIndex = 0;
        this.stepMood(1);
        this.update(0, 0);
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.mesh.geometry.dispose();
        this.material.dispose();
        this.boardTexture.dispose();
        this.group.removeFromParent();
        this.group.clear();
    }
}

/** How strong a wave is at `time`: eased in (never frame-sharp), fading to nothing by its life's end. */
function waveLevel(wave, time) {
    const age = time - wave.start;
    if (!(age >= 0) || !(wave.life > 0) || age >= wave.life) return 0;
    return wave.strength * clamp01(age / 0.18) * (1 - smooth((age - wave.life * 0.55) / (wave.life * 0.45)));
}

/** Turn a point about the vertical through the dive point, in place. */
function turnAboutDive(point, angle) {
    const x = point[0] - DIVE_POINT[0];
    const y = point[1] - DIVE_POINT[1];
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    point[0] = DIVE_POINT[0] + x * c - y * s;
    point[1] = DIVE_POINT[1] + x * s + y * c;
}

function copy3(from, to) {
    to[0] = from[0];
    to[1] = from[1];
    to[2] = from[2];
    return to;
}

/** The byte of a piece id the board texture keeps (encodeState's B channel). */
function idByte(id) {
    return (Math.imul(id, 2654435761) >>> 24) & 255;
}

function smootherstep(x) {
    const t = Math.min(1, Math.max(0, x));
    return t * t * t * (t * (t * 6 - 15) + 10);
}

export { copyState, ANCHOR_SLOT };
