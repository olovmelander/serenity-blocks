/**
 * Abyme — the world: the player's board carved in black stone at every scale at once, the
 * camera falling for ever into its keystone, and every change to the board rolling outward
 * through the scales, each larger one later and slower than the one inside it.
 *
 * The playground and the theme build exactly this. The owner hands it simulation seconds
 * and gameplay (through `lock`, `clear`, `combo`, `levelUp`, `resetSession`); it owns the
 * board model, the echo, the board texture, the trace material, the camera and the mood.
 */
import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { easeStep } from '../shared/mood-clock.js';
import {
    ABYME, ANCHOR_SLOT, AbymeBoard, AbymeEcho, DIVE_POINT, FALL_HEIGHT, LEVEL_SLOTS, PIECE_CODE, ancientState,
    copyState, divePose, encodeState, fallingMasks, smooth, stateHeight,
} from './abyme-core.js';
import { MOOD_COUNT, moodAt, moodClock } from './abyme-moods.js';
import { resolveAbymeQuality } from './abyme-quality.js';
import {
    ANIM_ROWS, createTraceMaterial, createTraceMesh, createTraceUniforms,
} from './abyme-trace.js';

export const ABYME_SEED = 20261031;

/** Seconds the camera takes to drift one scale deeper when nothing happens. */
export const DRIFT_SECONDS = 150;
/** Seconds a plunge (a four-line clear) takes to fall one whole scale. */
export const PLUNGE_SECONDS = 2.8;
const BASE_FOV = 52;
/** The spiral at a full chain: radians the view turns per e-fold out from the keystone. */
const TWIST_MAX = 0.42;
const TWIST_EASE = 0.9;
const MOOD_EASE = 0.7;

/**
 * The camera's rest pose in the anchor's units (a board is 10 × 20 cells): low in front of the
 * wells, looking up across them toward the keystone, so the monoliths loom and the light
 * pours down over their tops. Every pose of the dive is this one scaled toward DIVE_POINT.
 */
export const REST_EYE = Object.freeze([14.0, -8.0, 8.5]);
export const REST_LOOK = Object.freeze([9.5, 11.0, -1.0]);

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
        this.twist = 0;
        this.twistOverride = null;
        this.flash = 0;
        this.perfectAt = -Infinity;
        this.pulseAt = -Infinity;
        this.pulseScreen = [0.5, 0.5];
        this.layout = null;
        this.shake = 0;
        this.pointer = [0, 0];
        this.pointerTarget = [0, 0];
        this.moodStep = 0;
        this.mood = moodAt(0);
        this.pose = null;
        this.viewHeight = 1080;
        this.eye = [0, 0, 0];
        this.look = [0, 0, 0];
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
     *   the piece is set in place without its drop or its flare
     */
    lock(cells, code, { drop = 0, quiet = false } = {}) {
        if (!Array.isArray(cells) || cells.length === 0) return;
        const placed = this.board.lock(cells, code);
        const visible = placed.cells.filter(([, y]) => y < ABYME.ROWS).slice(0, 4);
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
     * @param {{ lines?: number, tspin?: boolean, b2b?: boolean, cascade?: number }} [options]
     */
    clear(rows, {
        lines = rows?.length ?? 1, tspin = false, b2b = false, cascade = 1,
    } = {}) {
        const cleared = Array.isArray(rows) && rows.length > 0 ? this.board.clear(rows) : [];
        const strength = Math.min(4, Math.max(1, lines)) / 4;
        this.kick(0.35 + strength * 0.5 + (tspin ? 0.25 : 0) + (b2b ? 0.2 : 0) + Math.max(0, cascade - 1) * 0.1);
        if (cleared.length === 0) return;
        this.echo.push({
            time: this.time, kind: 'clear', state: this.board.snapshot(), rows: cleared.slice(0, 4), lines, tspin, b2b,
        });
    }

    /**
     * Fall `levels` scales deeper (negative climbs out) over `seconds`. Plunges in a row follow
     * one another (each starts half way through the last), so a run of four-line clears is a
     * steady fall, and only the first of a run rushes at full strength.
     */
    plunge(levels = 1, seconds = PLUNGE_SECONDS) {
        const last = this.plunges[this.plunges.length - 1];
        const after = last ? last.start + last.duration * 0.5 : -Infinity;
        const start = Math.max(this.time, after);
        this.plunges.push({
            start, duration: seconds, levels, rush: start > this.time + 1e-6 ? 0.45 : 1,
        });
    }

    /** A new game: the board empties, and the emptiness rolls outward through the scales. */
    resetBoard() {
        this.board.reset();
        this.echo.push({ time: this.time, kind: 'reset', state: this.board.snapshot() });
    }

    /**
     * A run with no board of its own (meditation) or the menus after one: the old, finished
     * stack rises back out of the stone, scale by scale. Nothing happens if it is already shown.
     */
    restoreAncient() {
        if (this.board.height() > 0) return;
        this.board.load(this.ancient);
        this.echo.push({ time: this.time, kind: 'rise', state: this.board.snapshot() });
    }

    /** The true combo (0 when the chain broke): the seams burn hotter as it climbs. */
    combo(count) {
        this.comboCount = Math.max(0, Math.min(20, Math.round(Number(count) || 0)));
    }

    /** The board emptied by a clear: every scale floods with light as the emptiness rolls out. */
    perfect() {
        this.kick(1.2);
        this.perfectAt = this.time;
    }

    /** A game ended: the world climbs one scale out, slowly, as if stepping back from it. */
    gameOver() {
        this.plunge(-1, PLUNGE_SECONDS * 2.2);
    }

    /** A meditation tap at a screen point (fractions, y down): a breath of light from there. */
    pulse(x, y, strength = 1) {
        this.kick(0.25 + 0.25 * Math.min(2, Math.max(0, strength)));
        this.pulseAt = this.time;
        this.pulseScreen[0] = Number.isFinite(x) ? x : 0.5;
        this.pulseScreen[1] = Number.isFinite(y) ? y : 0.5;
    }

    /** An event's light: it builds on what is still burning rather than restarting it. */
    kick(amount) {
        this.flash = Math.min(2, this.flash + Math.max(0, amount) * (1 - this.flash * 0.35));
    }

    setLevel(level, { silent = false } = {}) {
        const asked = Math.round(Number(level));
        this.gameLevel = Number.isFinite(asked) ? Math.max(1, asked) : 1;
        if (silent) this.stepMood(1);
        else this.kick(0.6);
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
        this.uniforms.zoom.value = ABYME.SCALE ** -phase;
        this.echo.update(time, phase);
        this.writeBoards(false);
        this.writeAnimation();
        this.feelLandings(dt, phase);
        // A perfect clear floods every scale with light, fading over a few seconds.
        const radiance = this.time >= this.perfectAt ? Math.exp(-(this.time - this.perfectAt) / 2.4) : 0;
        this.uniforms.radiance.value = radiance;

        // The combo winds the spiral: a quarter turn per e-fold at a chain of ten.
        const wind = this.reducedMotion ? 0 : Math.min(1, Math.max(0, this.comboCount - 1) / 9) * TWIST_MAX;
        this.twist += (wind - this.twist) * (1 - Math.exp(-TWIST_EASE * Math.max(0, dt)));
        if (Math.abs(this.twist) < 1e-4 && wind === 0) this.twist = 0;
        this.uniforms.twist.value = this.twistOverride ?? this.twist;
        this.stepMood(1 - Math.exp(-MOOD_EASE * Math.max(0, dt)));
        this.applyMood();
        this.updateCamera(time, phase);
        this.uniforms.time.value = time % 4096;
        this.postState.time = time;
        this.flash *= Math.exp(-1.6 * Math.max(0, dt));
        this.postState.flash = this.flash;
        this.postState.flashColor = this.mood.key;
        const rushing = this.plunges.reduce((sum, p) => {
            const x = (time - p.start) / p.duration;
            return sum + (x > 0 && x < 1 ? Math.sin(Math.PI * x) ** 2 * (p.rush ?? 1) : 0);
        }, 0);
        this.postState.rush = this.reducedMotion ? 0 : Math.min(1, rushing);
        // A meditation tap: a ring of the keystone's light spreading from where it was.
        const since = time - this.pulseAt;
        const { pulse } = this.postState;
        pulse[0] = this.pulseScreen[0];
        pulse[1] = this.pulseScreen[1];
        // (Never an infinite radius before the first tap: Inf / Inf in the ring is a NaN that
        // the bloom spreads over the whole frame.)
        const live = since >= 0 && since < 4;
        pulse[2] = live ? since * 0.55 : 0;
        pulse[3] = live ? Math.exp(-since * 1.3) : 0;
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

    applyMood() {
        const { mood, uniforms: u } = this;
        u.lightColor.value.setRGB(...mood.light);
        u.skyColor.value.setRGB(...mood.sky);
        u.hazeColor.value.setRGB(...mood.haze);
        u.fogColor.value.setRGB(...mood.fog);
        u.keyGlow.value.setRGB(...mood.key);
        u.stone.value.setRGB(...mood.stone);
        // The seams burn hotter as a combo climbs.
        u.seamGain.value = mood.seam * (1 + Math.min(10, this.comboCount) * 0.09);
        const az = mood.az + Math.sin(this.time * 0.013) * 0.12;
        // Low over the far rows (+y), swung across them by the mood: the light the empty rows let in.
        const el = 0.46 * mood.el;
        u.lightDir.value.set(Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
        // The sky over the stack shuts as the largest scale's stack climbs.
        const height = stateHeight(this.echo.slots[0].shown);
        u.open.value = 1 - smooth((height - 9) / 9) * 0.7;
    }

    updateCamera(time, phase) {
        const { camera } = this;
        if (!camera) return;
        const restEye = this.pose?.eye ?? REST_EYE;
        const restLook = this.pose?.look ?? REST_LOOK;
        divePose(restEye, phase, this.eye);
        divePose(restLook, phase, this.look);
        camera.up.set(0, 0, 1);
        camera.position.set(this.eye[0], this.eye[1], this.eye[2]);
        camera.lookAt(this.look[0], this.look[1], this.look[2]);
        const distance = Math.hypot(this.eye[0] - this.look[0], this.eye[1] - this.look[1], this.eye[2] - this.look[2]);
        applyCameraBreath(camera, time, { distance, scale: this.reducedMotion || this.pose ? 0 : 1 });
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
        u.twistCentre.value.set(this.scratch.x * tanY * camera.aspect, this.scratch.y * tanY);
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

    /** Each slot's change in flight, as the trace reads it. */
    writeAnimation() {
        const rows = this.uniforms.anim.array;
        for (let i = 0; i < LEVEL_SLOTS; i += 1) {
            const slot = this.echo.slots[i];
            const r0 = rows[i * ANIM_ROWS];
            const r1 = rows[i * ANIM_ROWS + 1];
            const r2 = rows[i * ANIM_ROWS + 2];
            const r3 = rows[i * ANIM_ROWS + 3];
            r0.set(-1, 0, -1, 0);
            r1.set(-1, -1, -1, -1);
            r2.set(99, 99, 99, 99);
            // The piece that landed last at this scale flares as the echo reaches it: fainter
            // and shorter the larger the scale (a giant's whole face is a quarter of the frame).
            // The trace reads exp(-2.4 · age), so the gain rides in the age as an offset.
            const age = slot.clock - slot.landedAt;
            const glowing = slot.landedKind === 'lock' && age >= 0 && age < 2.5;
            const larger = Math.max(0, ANCHOR_SLOT - i + (this.depth - this.anchorIndex));
            const gain = 1 / (1 + larger * 0.9);
            const flareAge = age * (1 + larger * 0.8) - Math.log(gain) / 2.4;
            r3.set(0, -1, glowing ? idByte(slot.landedId) : -1, glowing ? flareAge : -1);
            const entry = slot.active;
            if (!entry) continue;
            const p = slot.progress;
            if (entry.kind === 'lock') {
                r0.set(p, entry.drop ?? 1.5, -1, 0);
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
            slots: this.echo.slots.map((slot) => ({
                version: slot.version, active: slot.active?.kind ?? null, progress: slot.progress,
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
        this.twist = 0;
        this.flash = 0;
        this.shake = 0;
        this.perfectAt = -Infinity;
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

/** The byte of a piece id the board texture keeps (encodeState's B channel). */
function idByte(id) {
    return (Math.imul(id, 2654435761) >>> 24) & 255;
}

function smootherstep(x) {
    const t = Math.min(1, Math.max(0, x));
    return t * t * t * (t * (t * 6 - 15) + 10);
}

export { copyState, ANCHOR_SLOT };
