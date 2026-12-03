/**
 * First Light — the world behind the opening, the title and the main menu.
 *
 * The parts (sky, veils, the murmuration, motes) are built once; this class owns their shared uniforms
 * and directs them:
 *   - the clocks: time, the breath, and the rise clock (the breath's integral) that paces
 *     everything that ascends;
 *   - the opening: from the frame the loading screen paints (low in the light, the veils not
 *     yet drawn) the eye rises and draws back while the veils unfurl, the murmuration pours up out
 *     of the light below and a wave of light leaves the logo;
 *   - the modes: the title (a halo behind the wordmark, the murmuration flying round it) and the
 *     menu (the light lower, calmer; the murmuration on a circuit round the stage card, down the
 *     free gutters of the layout, in the current mode's light, with a thread of light from the
 *     current row into the card), blended over a second and a half;
 *   - the gatherings: every few breaths on the title the whole flock pours into a formation of
 *     light fitted to the wordmark (a halo, a spiral, twin rings, a lotus, a frame, an eye, two
 *     arcs, a halo condensed like mist), each with its own way in and out and its own interval,
 *     and a wave of light leaves it as it closes; behind the menu the same breaths close it
 *     round the stage card into a frame, a frame of two streams, a frame a bead of light runs
 *     round, or draw it in to a comet that laps the card;
 *   - the modes: the current mode lends the flock, the veils and the glow from below its light,
 *     and gives the flock a temper of its own (intro-world-core.js `MODE_CHARACTERS`); a change
 *     of mode runs down the flock as a pulse of the new light;
 *   - the music: the flock swells and brightens with the soundtrack's level;
 *   - the player's touch: the pointer's parallax, the flock parting round the pointer, a click
 *     that sends a ripple through the sky and a pulse of light along the flock, the begin wave
 *     when the title is dismissed.
 * Everything is a function of time except what the player does, so `seek(t)` reproduces any
 * moment of the opening (the playground's fixed-time captures).
 */

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import {
    CALM_CHARACTER,
    CHARACTER_KEYS,
    FLOCK_POINTS,
    FORMATIONS,
    MENU_FORMS,
    MODE_CHARACTERS,
    MODE_HUES,
    MURMURATION,
    OPENING_RISE,
    OPENING_SECONDS,
    TAU,
    breathAt,
    cameraPoseAt,
    clamp01,
    easeInOutCubic,
    easeOutCubic,
    gatherPhase,
    gatherSlot,
    lerp,
    murmurationAt,
    openingState,
    riseClock,
    smoothstep,
    srgbToLinear,
    stageCircuit,
    writeFlockLine,
} from './intro-world-core.js';
import { bakeGrainTexture } from './intro-world-tsl.js';
import { createSky } from './intro-world-sky.js';
import { createVeils } from './intro-world-veils.js';
import { createMurmuration } from './intro-world-murmuration.js';
import { createMotes } from './intro-world-motes.js';

/**
 * Content per tier (the intro renderer maps its HIGH / MEDIUM / LOW budget onto these). `streak`:
 * how far the motes draw out along their flight (fewer motes each carry more light, and a long
 * bright dash reads as a grain of rice, not as silk).
 */
export const WORLD_TIERS = Object.freeze({
    High: {
        murmuration: 110000, motes: 1800, grain: true, glints: true, streak: 1, post: 'High', dprCap: 2,
    },
    Medium: {
        murmuration: 52000, motes: 1100, grain: true, glints: false, streak: 0.8, post: 'Medium', dprCap: 1.5,
    },
    Low: {
        murmuration: 18000, motes: 600, grain: false, glints: false, streak: 0.45, post: 'Low', dprCap: 1,
    },
});

const MODE_SECONDS = 1.6;
const BEGIN_WAVE_SECONDS = 1.7;
const TOUCH_WAVE_SECONDS = 1.5;
const GATHER_WAVE_SECONDS = 2.4;
/** How fast the flock takes a new mode's temper, and the sky its light. */
const CHARACTER_GLIDE = 4.6;
/** Its length comes on slower: the tail has a long way to travel round the card. */
const SPAN_GLIDE = 1.5;
const TINT_GLIDE = 3.2;
/** The pointer's hold on the flock: its reach (frame heights), and how long it lasts once still. */
const POINTER_REACH = 0.075;
const POINTER_LINGER = 2.4;
/** How far the motes draw out along their flight at rest. */
const STREAK = 1.15;
/** The murmuration's light at 110 000 motes; fewer motes each carry more (the same total light). */
const MURMUR_GAIN = 1.25;
const MURMUR_REFERENCE = 110000;

const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
/** How fast the flock's path follows the layout, and the current row's thread follows the row. */
const LAYOUT_GLIDE = 6;
const THREAD_GLIDE = 10;
/** A pastel deepened for light: added up in a dense flock the page's pastels wash to white. */
const deepen = (rgb) => {
    const c = rgb.map((v) => v ** 1.5);
    const peak = Math.max(...c, 1e-4);
    return c.map((v) => v / peak);
};
/** The rect keys of a menu layout. */
const LAYOUT_RECTS = ['stage', 'nav', 'brand', 'dock', 'row'];
/** The thread needs this much gutter (frame heights) between the row and the card. */
const THREAD_MIN_GAP = 0.05;

export class IntroWorld {
    /**
     * @param {{ quality?: 'High'|'Medium'|'Low', seed?: number }} [options]
     */
    constructor({ quality = 'High', seed = 7 } = {}) {
        this.tierName = WORLD_TIERS[quality] ? quality : 'High';
        this.tier = WORLD_TIERS[this.tierName];
        this.seed = seed;
        this.u = {
            time: uniform(0),
            breath: uniform(0),
            rise: uniform(0),
            aspect: uniform(16 / 9),
            light: uniform(new THREE.Vector4(0, 1, 1, 1)),
            haloDir: uniform(new THREE.Vector3(0, 0.02, -1)),
            // The sky: the wake's front (an angle from the title), the river of stars' gain,
            // one pixel's angle. The mode's light on the glow: rgb, amount.
            sky: uniform(new THREE.Vector3(9, 1, 0.0007)),
            tint: uniform(new THREE.Vector4(0, 0, 0, 0)),
            unfurl: uniform(1),
            veilGain: uniform(1),
            moteGain: uniform(1),
        };
        this.time = 0;
        this.riseBase = 0;
        // A touch's pulse along the flock (its start and where), and the begin wave's flash.
        this.pulse = null;
        this.flockFlash = 0;
        this.viewport = {
            width: 1920, height: 1080, aspect: 16 / 9,
        };
        // Opening: null = not begun (the frame under the loading screen); else its start and length.
        this.opening = null;
        this.mode = 'title';
        this.menuBlend = 0;
        this.menuFrom = 0;
        this.menuAt = -Infinity;
        this.pointer = { x: 0, y: 0 };
        this.pointerTarget = { x: 0, y: 0 };
        // Where the pointer is on the screen (it parts the flock), and its hold while it moves.
        this.pointerAt = { x: 0, y: 0 };
        this.pointerMovedAt = -Infinity;
        this.pointerHold = 0;
        this.pointerHeld = null;
        // The clocks a mode's temper paces: the flock's flight, its folds, its beads of light.
        this.flight = 0;
        this.stir = 0;
        this.beadPhase = 0;
        this.character = { ...CALM_CHARACTER };
        this.characterLead = { ...CALM_CHARACTER };
        this.characterTarget = CALM_CHARACTER;
        this.modeKey = null;
        this.skyTint = [0, 0, 0];
        this.touchWave = null;
        this.audio = 0;
        this.motion = 1;
        this.motionTarget = 1;
        this.titleRect = null;
        // The menu as it stands, and the layout the flock flies (it glides to the real one).
        this.layout = null;
        this.flown = null;
        this.onStage = 0;
        this.threadAmount = 0;
        this.calmRects = [];
        // The flock's line and the light lent along it, written every frame.
        this.line = new Float32Array(FLOCK_POINTS * 4);
        this.hues = new Float32Array(FLOCK_POINTS * 4);
        this.modeHue = [0, 0, 0];
        this.modeHueOn = 0;
        this.closed = 0;
        this.threadPoints = new Float32Array(12);
        this._plane = [0, 0, 0];
        this.beginWave = null;
        this.logoOrigin = { x: 0.5, y: 0.47 };
        this.camera = null;
        this.parts = [];
        this._ndc = new THREE.Vector3();
        this._dir = new THREE.Vector3();
        this._lastPose = null;
    }

    /** Build the parts into `scene`. */
    build(scene) {
        this.scene = scene;
        this.grain = bakeGrainTexture(128);
        this.sky = createSky(this.u, this.grain, { grain: this.tier.grain, glints: this.tier.glints });
        this.veils = createVeils(this.u, this.grain);
        this.murmuration = createMurmuration(this.u, { count: this.tier.murmuration });
        this.murmuration.setGain(MURMUR_GAIN * (MURMUR_REFERENCE / this.tier.murmuration));
        this.murmuration.setViewport(this.viewport.height, this.viewport.aspect);
        this.motes = createMotes(this.u, { count: this.tier.motes });
        this.parts = [this.sky, this.veils, this.murmuration, this.motes];
        for (const p of this.parts) scene.add(p.mesh);
        return this;
    }

    bindCamera(camera) {
        this.camera = camera;
        camera.near = 0.1;
        camera.far = 1200;
        this.updateCamera();
    }

    setViewport(width, height) {
        if (!(width > 0 && height > 0)) return;
        this.viewport = { width, height, aspect: width / height };
        this.u.aspect.value = this.viewport.aspect;
        this.murmuration?.setViewport(height, this.viewport.aspect);
        if (this.camera) {
            this.camera.aspect = this.viewport.aspect;
            this.camera.updateProjectionMatrix();
        }
    }

    /** The wordmark's rect in CSS pixels (or null): the halo stands behind it, the flock keeps clear. */
    setTitleRect(rect) {
        this.titleRect = rect && rect.width > 0 && rect.height > 0 ? { ...rect } : null;
    }

    /**
     * The main menu as it stands (screen fractions, y down), or null when it is covered: `stage`
     * the card the flock circles, `nav`, `brand` and `dock` the panels it flows round, `row` the
     * current row its thread starts from, `mode` the current mode (it lends the flock its light),
     * `calm` the rects whose light the post softens, with a level each.
     */
    setMenuLayout(layout) {
        const next = layout?.stage ? layout : null;
        this.layout = next;
        this.calmRects = Array.isArray(layout?.calm) ? layout.calm.filter(Boolean) : [];
        const hue = next && MODE_HUES[next.mode];
        if (hue) {
            this.modeHue = deepen(srgbToLinear(hue));
            this.modeHueOn = 1;
        } else {
            this.modeHueOn = 0;
        }
        const mode = next?.mode ?? null;
        // A new mode: its light runs down the flock as a pulse, from its head.
        if (mode && this.modeKey && mode !== this.modeKey && this.onStage > 0.5) {
            this.pulse = { at: this.time, s: 0, amp: 0.75 };
            this.flockFlash = Math.max(this.flockFlash, 0.16);
        }
        this.modeKey = mode;
        this.characterTarget = (mode && MODE_CHARACTERS[mode]) || CALM_CHARACTER;
        if (next && !this.flown) this.flown = LAYOUT_RECTS.reduce((all, key) => ({ ...all, [key]: next[key] ? { ...next[key] } : null }), {});
    }

    setPointer(x, y) {
        this.pointerTarget.x = Math.max(-1, Math.min(1, x || 0));
        this.pointerTarget.y = Math.max(-1, Math.min(1, y || 0));
        this.pointerMovedAt = this.time;
    }

    /** Hold the pointer's grip on the flock at a strength (fixed-time captures), or null to free it. */
    holdPointer(strength) {
        this.pointerHeld = Number.isFinite(strength) ? clamp01(strength) : null;
    }

    setAudio(level) {
        this.audio = Math.max(0, Math.min(1, level || 0));
    }

    setReducedMotion(reduced, immediate = false) {
        this.motionTarget = reduced ? 0.12 : 1;
        if (immediate) this.motion = this.motionTarget;
    }

    /** 'title' or 'menu'. Immediate skips the blend (a return to the menu). */
    setMode(mode, { immediate = false } = {}) {
        const next = mode === 'menu' ? 'menu' : 'title';
        if (next === this.mode && !immediate) return;
        this.mode = next;
        this.menuFrom = this.menuBlend;
        this.menuAt = this.time;
        if (immediate) {
            this.menuBlend = next === 'menu' ? 1 : 0;
            this.menuAt = -Infinity;
        }
    }

    /** Has the opening begun (or been skipped)? */
    get opened() {
        return this.opening !== null;
    }

    /**
     * Begin the opening now. `durationMs` is the loading screen's own dissolve (the world takes a
     * little longer to settle); `origin` the logo's centre (screen fraction, y down).
     */
    beginOpening({ durationMs = 3200, origin = null } = {}) {
        if (this.opening) return;
        const seconds = Math.max(OPENING_SECONDS, (durationMs / 1000) * 1.55);
        if (origin) this.logoOrigin = { x: origin.x, y: origin.y };
        this.opening = { at: this.time, seconds };
    }

    /** Skip the opening (a return to the menu, a reveal with no cover). */
    finishOpening() {
        this.opening = { at: this.time - 1000, seconds: OPENING_SECONDS };
    }

    /** The player began: a wave of light leaves the title's centre (screen fraction, y down). */
    pulseBegin(origin = null) {
        const o = origin || this.titleCentre() || { x: 0.5, y: 0.47 };
        this.beginWave = { at: this.time, x: o.x, y: o.y };
        // Everything takes a small breath outward and the flock catches the light.
        this.flockFlash = Math.max(this.flockFlash, 0.35);
    }

    titleCentre() {
        if (!this.titleRect) return null;
        const r = this.titleRect;
        return {
            x: (r.x + r.width / 2) / this.viewport.width,
            y: (r.y + r.height / 2) / this.viewport.height,
        };
    }

    openingProgress() {
        if (!this.opening) return 0;
        return clamp01((this.time - this.opening.at) / this.opening.seconds);
    }

    /**
     * A click at a point (NDC, y up): a pulse of light runs both ways along the flock from the
     * part of it nearest the click (if the click is near it at all).
     */
    pick(ndcX, ndcY) {
        if (!this.camera || !this._flockLine) return false;
        this.touchWave = { at: this.time, x: ndcX * 0.5 + 0.5, y: 0.5 - ndcY * 0.5 };
        let best = -1;
        let bestD = Infinity;
        this._flockLine.forEach((p, i) => {
            const d = Math.hypot((p.x - ndcX) * this.viewport.aspect, p.y - ndcY);
            if (d < bestD) {
                best = i;
                bestD = d;
            }
        });
        if (best < 0 || bestD > 0.5) return false;
        this.pulse = { at: this.time, s: best / (this._flockLine.length - 1), amp: 1 };
        return true;
    }

    // ── The frame ───────────────────────────────────────────────────────────────

    /** Advance by dt seconds (clamped) and pose everything. */
    update(dt) {
        const step = Math.max(0, Math.min(dt || 0, 1 / 20));
        // The rise is integrated, not a clock times a pace: the pace changes (reduced motion).
        this.riseBase += (riseClock(this.time + step) - riseClock(this.time)) * (0.35 + 0.65 * this.motion);
        this.time += step;
        this.pointer.x = damp(this.pointer.x, this.pointerTarget.x, 2.2, step);
        this.pointer.y = damp(this.pointer.y, this.pointerTarget.y, 2.2, step);
        this.pointerAt.x = damp(this.pointerAt.x, this.pointerTarget.x, 16, step);
        this.pointerAt.y = damp(this.pointerAt.y, this.pointerTarget.y, 16, step);
        const moving = this.time - this.pointerMovedAt < POINTER_LINGER;
        this.pointerHold = this.pointerHeld ?? damp(this.pointerHold, moving ? 1 : 0, moving ? 5 : 1.4, step);
        this.motion = damp(this.motion, this.motionTarget, 2.5, step);
        this.flockFlash *= Math.exp(-step * 2.4);
        // The mode's temper comes on over a breath of a second, and paces the flock's clocks. It
        // follows a value that itself follows the mode, so it starts and lands softly: a flock
        // that took a new length at full speed from the first frame lurched.
        const c = this.character;
        const lead = this.characterLead;
        const to = this.characterTarget;
        for (const key of CHARACTER_KEYS) {
            const rate = key === 'span' ? SPAN_GLIDE : CHARACTER_GLIDE;
            lead[key] = damp(lead[key], to[key], rate, step);
            c[key] = damp(c[key], lead[key], rate, step);
        }
        this.flight += step * c.pace;
        this.stir += step * c.stir;
        this.beadPhase += step * c.beadPace;
        const lend = this.modeHueOn * this.onStage;
        for (let i = 0; i < 3; i++) this.skyTint[i] = damp(this.skyTint[i], this.modeHue[i] * lend, TINT_GLIDE, step);
        this.glideLayout(step);
        this.pose();
    }

    /** The flock's path follows the layout (a resize, the current row moving down the list). */
    glideLayout(step) {
        const { layout } = this;
        const onMenu = this.mode === 'menu' && layout;
        this.onStage = damp(this.onStage, onMenu ? 1 : 0, 2.4, step);
        if (!layout || !this.flown) {
            this.threadAmount = damp(this.threadAmount, 0, 3, step);
            this.tintLine(step);
            return;
        }
        for (const key of LAYOUT_RECTS) {
            const target = layout[key];
            // (A panel can leave the layout: the stacked menu has no card beside its list.)
            if (!target || !this.flown[key]) {
                this.flown[key] = target ? { ...target } : null;
                continue;
            }
            const rate = key === 'row' ? THREAD_GLIDE : LAYOUT_GLIDE;
            for (const side of ['x0', 'y0', 'x1', 'y1']) {
                this.flown[key][side] = damp(this.flown[key][side], target[side], rate, step);
            }
        }
        this.threadAmount = damp(this.threadAmount, onMenu && this.threadFits(layout) ? 1 : 0, 2.2, step);
        this.tintLine(step);
    }

    /** The current mode's light reaches the flock's head first and runs down it to the tail. */
    tintLine(step) {
        const { hues, modeHue } = this;
        const lent = this.modeHueOn * this.onStage;
        for (let i = 0; i < FLOCK_POINTS; i++) {
            const s = clamp01((i - 1) / (FLOCK_POINTS - 3));
            const k = step === null ? 1 : 1 - Math.exp(-lerp(6, 1.1, s) * step);
            const row = i * 4;
            hues[row] += (modeHue[0] - hues[row]) * k;
            hues[row + 1] += (modeHue[1] - hues[row + 1]) * k;
            hues[row + 2] += (modeHue[2] - hues[row + 2]) * k;
            // (Evenly when it closes round the card, where its head meets its tail.)
            const share = lerp(lerp(0.86, 0.62, s), 0.74, this.closed);
            hues[row + 3] += (lent * share - hues[row + 3]) * k;
        }
    }

    /** Is there a gutter between the current row and the card for the thread to cross? */
    threadFits(layout) {
        const { row, stage } = layout;
        return Boolean(row && stage && (stage.x0 - row.x1) * this.viewport.aspect >= THREAD_MIN_GAP);
    }

    /**
     * Jump to time t (deterministic). `opening` (seconds since the opening began, or null for
     * none yet) and `menu` (0..1) place the moment.
     */
    seek(t, { opening = undefined, menu = undefined } = {}) {
        this.time = Math.max(0, t);
        if (opening === null) this.opening = null;
        else if (Number.isFinite(opening)) this.opening = { at: this.time - opening, seconds: OPENING_SECONDS };
        if (Number.isFinite(menu)) {
            this.menuBlend = clamp01(menu);
            this.mode = menu >= 0.5 ? 'menu' : 'title';
            this.menuAt = -Infinity;
        }
        this.pointer = { ...this.pointerTarget };
        this.pointerAt = { ...this.pointerTarget };
        this.pointerHold = this.pointerHeld ?? 0;
        this.motion = this.motionTarget;
        this.riseBase = riseClock(this.time) * (0.35 + 0.65 * this.motion);
        // A seek lands where the mode's temper has long since come on.
        this.character = { ...this.characterTarget };
        this.characterLead = { ...this.characterTarget };
        this.flight = this.time * this.character.pace;
        this.stir = this.time * this.character.stir;
        this.beadPhase = this.time * this.character.beadPace;
        // A seek lands where the layout has long since settled.
        const onMenu = this.mode === 'menu' && this.layout;
        this.onStage = onMenu ? 1 : 0;
        if (this.layout) {
            this.flown = LAYOUT_RECTS.reduce((all, key) => ({
                ...all, [key]: this.layout[key] ? { ...this.layout[key] } : null,
            }), {});
        }
        this.threadAmount = onMenu && this.threadFits(this.layout) ? 1 : 0;
        this.tintLine(null);
        const lend = this.modeHueOn * this.onStage;
        this.skyTint = this.modeHue.map((v) => v * lend);
        this.pose();
    }

    pose() {
        const { u } = this;
        const t = this.time;
        const breath = breathAt(t);
        const open = this.opening ? openingState(this.openingProgress()) : openingState(0);
        // The menu blend runs on its own clock (from wherever it was).
        if (Number.isFinite(this.menuAt)) {
            const k = easeInOutCubic((t - this.menuAt) / MODE_SECONDS);
            const target = this.mode === 'menu' ? 1 : 0;
            this.menuBlend = this.menuFrom + (target - this.menuFrom) * k;
            if (k >= 1) this.menuAt = -Infinity;
        }
        const menu = this.menuBlend;

        u.time.value = t;
        u.breath.value = breath;
        // While the world opens everything rises past a little faster (it starts lower).
        const extraRise = OPENING_RISE * (open.rise - 1) * Math.max(0.2, this.motion);
        u.rise.value = this.riseBase + extraRise * 0.7;
        u.unfurl.value = open.unfurl;
        // The world is luminous from its first frame (the eye starts in the light below); the
        // opening adds the veils, the halo and the last of the light.
        // The veils are the murmuration's sky now, not the show: they keep to a quieter light.
        u.veilGain.value = (0.7 + 0.3 * open.light) * (1 - 0.4 * menu) * 0.62 * (1 + this.audio * 0.2);
        u.moteGain.value = (0.7 + 0.3 * open.light) * (1 - 0.25 * menu) * (1 + this.audio * 0.35);
        const haloGain = (1 - menu) * open.halo * (this.titleRect ? 1 : 0.6);
        // The first light: the glow from below swells as the world opens, and settles.
        const hazeGain = (0.85 + 0.15 * open.light) * (1 - 0.18 * menu) * (1 + 0.8 * open.dawn);
        u.light.value.set(breath, hazeGain, haloGain * (1 + this.audio * 0.4), 0.7 + 0.3 * open.light);
        // The current mode's light on the glow and the veils.
        const tint = this.skyTint;
        const lent = Math.max(tint[0], tint[1], tint[2]);
        u.tint.value.set(tint[0], tint[1], tint[2], 0.22 * clamp01(lent));

        this.updateCamera(open, breath, menu);
        this.updateHalo();
        this.poseSky(open, menu);
        this.poseMurmuration(open, breath, menu);
        this.sky.follow(this.camera);
    }

    updateCamera(open = openingState(this.opened ? 1 : 0), breath = breathAt(this.time), menu = this.menuBlend) {
        const cam = this.camera;
        if (!cam) return;
        const pose = cameraPoseAt({
            travel: open.travel,
            menu,
            breath,
            time: this.time,
            pointerX: this.pointer.x,
            pointerY: this.pointer.y,
            motion: this.motion,
            gather: this.gatheringNow(menu)?.join ?? 0,
        });
        cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        cam.up.set(0, 1, 0);
        cam.lookAt(pose.look[0], pose.look[1], pose.look[2]);
        if (Math.abs(cam.fov - pose.fov) > 1e-4) {
            cam.fov = pose.fov;
            cam.updateProjectionMatrix();
        }
        cam.updateMatrixWorld();
        this._lastPose = pose;
    }

    /** The halo looks at the title's centre through the live camera. */
    updateHalo() {
        const centre = this.titleCentre() || { x: 0.5, y: 0.46 };
        this._ndc.set(centre.x * 2 - 1, 1 - centre.y * 2, 0.5).unproject(this.camera);
        this._dir.copy(this._ndc).sub(this.camera.position).normalize();
        this.u.haloDir.value.copy(this._dir);
    }

    /**
     * The sky: the wake's front as the world opens (the stars and the river come up behind it),
     * the river of stars (quieter behind the menu) and one pixel's angle (the stars are sized by
     * it).
     */
    poseSky(open, menu) {
        const cam = this.camera;
        if (!cam) return;
        const tanHalf = Math.tan((cam.fov * Math.PI) / 360);
        const px = (2 * tanHalf) / Math.max(1, this.viewport.height);
        let wake = 0;
        if (this.opening) {
            const reach = Math.atan((0.04 + open.wave * 1.25) * 2 * tanHalf);
            wake = reach + smoothstep(0.9, 1, open.wave) * 8;
        }
        this.u.sky.value.set(wake, 1 - 0.4 * menu, px);
    }

    /**
     * The gathering in progress, if any: its formation, how far the flock has poured into it and
     * the flash as it closes. On the title only (behind the menu the same breath closes it round
     * the card); never during the opening or under reduced motion.
     */
    gatheringNow(menu) {
        const slot = gatherSlot(this.time);
        if (!slot || !this.opening || this.openingProgress() < 1 || this.motion < 0.5) return null;
        // It lets go as the menu comes in.
        const phase = gatherPhase(slot.tau, slot.form);
        const away = 1 - smoothstep(0, 0.5, menu);
        if (away <= 0) return null;
        return {
            ...phase, join: phase.join * away, tau: slot.tau, k: slot.k, form: slot.form,
        };
    }

    /** A screen fraction (y down) on the plane z, through the live camera. */
    toPlane(x, y, z) {
        const cam = this.camera;
        const hit = this._plane;
        this._ndc.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(cam);
        this._dir.copy(this._ndc).sub(cam.position);
        const t = (z - cam.position.z) / this._dir.z;
        hit[0] = cam.position.x + this._dir.x * t;
        hit[1] = cam.position.y + this._dir.y * t;
        hit[2] = z;
        return hit;
    }

    /**
     * The panels the flock flows round. The wordmark and its prompt on the title; the menu's
     * card, navigation, logo and dock behind the menu: each comes in with its screen, so a mote
     * is never shoved.
     */
    panels(menu) {
        const { aspect, width: W, height: H } = this.viewport;
        const list = [];
        const add = (r, law, on) => {
            if (on <= 0.001) return;
            const x0 = r.x0 * aspect;
            const x1 = r.x1 * aspect;
            list.push({
                cx: (x0 + x1) / 2,
                cy: (r.y0 + r.y1) / 2,
                hx: (x1 - x0) / 2,
                hy: (r.y1 - r.y0) / 2,
                radius: law.radius,
                reach: law.reach * on,
                fadeFrom: lerp(-2, law.fadeFrom, on),
                fadeTo: lerp(-1.9, law.fadeTo, on),
            });
        };
        const title = 1 - smoothstep(0, 0.5, menu);
        const r = this.titleRect;
        if (r) {
            add({
                x0: r.x / W, y0: r.y / H, x1: (r.x + r.width) / W, y1: (r.y + r.height) / H,
            }, {
                radius: 0.03, reach: 0.06, fadeFrom: -0.012, fadeTo: 0.05,
            }, title);
            const q = r.prompt;
            if (q) {
                add({
                    x0: q.x / W, y0: q.y / H, x1: (q.x + q.width) / W, y1: (q.y + q.height) / H,
                }, {
                    radius: 0.02, reach: 0, fadeFrom: 0, fadeTo: 0.05,
                }, title);
            }
        }
        const f = this.flown;
        if (f) {
            const on = this.onStage;
            add(f.stage, {
                radius: 28 / H, reach: 0.03, fadeFrom: -0.014, fadeTo: 0.004,
            }, on);
            if (f.nav) {
                add(f.nav, {
                    radius: 0.02, reach: 0.045, fadeFrom: -0.006, fadeTo: 0.03,
                }, on);
            }
            if (f.brand) {
                add(f.brand, {
                    radius: 0.02, reach: 0.045, fadeFrom: -0.006, fadeTo: 0.03,
                }, on);
            }
            if (f.dock) {
                add(f.dock, {
                    radius: 0.01, reach: 0.022, fadeFrom: -0.012, fadeTo: 0.018,
                }, on);
            }
        }
        return list;
    }

    /**
     * The formation stands round the wordmark and its tagline, wherever the camera has drifted:
     * its ring is fitted to them, and each formation takes its own size against that ring.
     */
    fitRing(m) {
        const r = this.titleRect;
        const [sx, sy] = m.form.scale;
        if (!r) {
            m.ring[2] *= sx;
            m.ring[3] *= sy;
            return;
        }
        const { width: W, height: H } = this.viewport;
        const { z } = MURMURATION;
        const cx = (r.x + r.width / 2) / W;
        const cy = (r.y + r.height * 0.56) / H;
        const ax = Math.min((r.width * 0.73 + 30) / W, 0.47) * m.ringBreath * sx;
        const ay = Math.min((r.height * 0.73 + 100) / H, 0.44) * m.ringBreath * sy;
        const [x, y] = this.toPlane(cx, cy, z);
        const [xr] = this.toPlane(cx + ax, cy, z);
        const yt = this.toPlane(cx, cy - ay, z)[1];
        m.ring = [x, y, Math.abs(xr - x), Math.abs(yt - y)];
    }

    /** The thread from the current row into the card: level out of the row, level into the card. */
    poseThread() {
        const f = this.flown;
        if (!f?.row || !f.stage || this.threadAmount <= 0.001) {
            this.murmuration.writeThread({
                points: this.threadPoints, amount: 0, width: 0, flow: 0,
            });
            return;
        }
        const { row, stage } = f;
        const { z } = MURMURATION;
        const y0 = (row.y0 + row.y1) / 2;
        const cardMid = (stage.y0 + stage.y1) / 2;
        const y1 = Math.max(stage.y0 + 0.08, Math.min(stage.y1 - 0.08, lerp(y0, cardMid, 0.3)));
        const x0 = row.x1;
        const x1 = stage.x0;
        const gap = x1 - x0;
        const out = this.threadPoints;
        const put = (i, x, y) => {
            const p = this.toPlane(x, y, z);
            out[i] = p[0];
            out[i + 1] = p[1];
            out[i + 2] = p[2];
        };
        put(0, x0, y0);
        put(3, x0 + gap * 0.5, y0);
        put(6, x1 - gap * 0.5, y1);
        put(9, x1, y1);
        this.murmuration.writeThread({
            points: out, amount: this.threadAmount, width: 0.2, flow: this.riseBase * 0.17,
        });
    }

    /**
     * Behind the menu the same breaths gather the flock round the stage card, each in its turn
     * (intro-world-core.js `MENU_FORMS`): a frame, a comet that laps the card, a frame of two
     * streams, a frame a bead of light runs round.
     */
    closingNow() {
        const slot = gatherSlot(this.time);
        if (!slot || this.motion < 0.5 || this.onStage <= 0) return null;
        const phase = gatherPhase(slot.tau, slot.form);
        const here = smoothstep(0.5, 1, this.onStage);
        return {
            join: phase.join * here,
            flash: phase.flash * here,
            through: phase.through,
            here,
            form: MENU_FORMS[slot.k % MENU_FORMS.length],
        };
    }

    poseMurmuration(open, breath, menu) {
        const cam = this.camera;
        if (!cam) return;
        const { aspect } = this.viewport;
        const c = this.character;
        const gathering = this.gatheringNow(menu);
        const closing = this.closingNow();
        const round = closing?.form ?? MENU_FORMS[0];
        const framed = closing ? closing.join * round.close : 0;
        const comet = closing ? closing.join * round.comet : 0;
        this.closed = framed;
        this._gatherWave = null;
        this.murmuration.setRects(this.panels(menu));
        const form = gathering?.form ?? FORMATIONS[0];
        const m = murmurationAt({
            time: this.time,
            breath,
            aspect,
            menu,
            motion: this.motion,
            gather: gathering ? gathering.join : 0,
            close: framed,
            flight: this.flight,
            stir: this.stir,
            character: c,
            form,
            // Each gathering turns at its own pace, from its own place.
            swirl: gathering ? gathering.tau * 0.3 * form.spin + gathering.k * 2.4 : this.time * 0.3,
            lap: this.opening ? open.lap : 1,
            comet,
            // The comet runs one lap of the card while it lasts.
            ahead: closing && round.comet ? TAU * easeInOutCubic(closing.through) * closing.here : 0,
        });
        this.fitRing(m);
        // The music: the flock swells and brightens with the soundtrack's level.
        m.width *= 1 + this.audio * 0.12;
        const flash = Math.max(this.flockFlash, gathering ? gathering.flash * 0.6 : 0, closing ? closing.flash * 0.45 : 0);
        m.light *= (0.3 + 0.7 * open.light) * (1 + flash * 1.2) * (1 + this.audio * 0.55)
            * lerp(1, form.light, gathering ? gathering.join : 0);
        // Its motes draw out along their flight: more as it sweeps in, pours across to the card
        // or runs its lap, less under reduced motion.
        const crossing = Math.sin(Math.PI * clamp01(this.onStage));
        m.streak = STREAK * this.tier.streak * c.streak * (0.3 + 0.7 * this.motion)
            * (1 + 1.6 * open.surge + 0.9 * crossing + 1.4 * comet);
        // A frame of two streams stays parted all the way round.
        const twinned = closing ? closing.join * round.twin : 0;
        m.split = Math.max(m.split, 0.9 * twinned);
        m.parted = twinned;
        m.beads = Math.max(c.beads, closing ? closing.join * round.bead : 0);
        m.beadPhase = this.beadPhase;
        m.shed = c.shed * (0.2 + 0.8 * this.motion) * (1 - framed);
        m.shedWay = c.shedWay;
        if (this.pulse) {
            m.pulse = this.time - this.pulse.at;
            m.pulseAt = this.pulse.s;
            m.pulseAmp = this.pulse.amp ?? 1;
            if (m.pulse > 4) this.pulse = null;
        } else if (comet > 0.001) {
            // The comet's light stands in its head.
            m.pulse = 0;
            m.pulseAt = 0.1;
            m.pulseAmp = comet * 0.7;
        }
        this.murmuration.write(m, MURMURATION.z);
        // The pointer: where it is on the screen (frame heights, y down) and its hold.
        this.murmuration.writePointer(
            (this.pointerAt.x * 0.5 + 0.5) * aspect,
            0.5 - this.pointerAt.y * 0.5,
            POINTER_REACH,
            this.pointerHold * (0.25 + 0.75 * this.motion),
        );
        const circuit = this.onStage > 0.001 && this.flown?.stage ? stageCircuit(this.flown, aspect) : null;
        const frame = 2 * (cam.position.z - MURMURATION.z) * Math.tan((cam.fov * Math.PI) / 360);
        writeFlockLine(m, this.line, {
            circuit,
            onCircuit: this.onStage,
            risen: this.openingProgress(),
            toWorld: this._toWorld || (this._toWorld = (x, y, z) => this.toPlane(x, y, z)),
            worldPerFrame: frame,
        });
        this.murmuration.writeLine(this.line);
        this.murmuration.writeHues(this.hues);
        this.poseThread();
        // Where the flock's line is on screen, for a touch.
        const line = this._flockLine
            || (this._flockLine = Array.from({ length: FLOCK_POINTS - 2 }, () => ({ x: 0, y: 0 })));
        const v = this._ndc;
        line.forEach((p, i) => {
            const row = (i + 1) * 4;
            v.set(this.line[row], this.line[row + 1], this.line[row + 2]).project(cam);
            p.x = v.x;
            p.y = v.y;
        });
        if (gathering && gathering.sinceLock >= 0 && gathering.sinceLock < GATHER_WAVE_SECONDS) {
            const centre = this.titleCentre() || { x: 0.5, y: 0.47 };
            this._gatherWave = { x: centre.x, y: centre.y, age: gathering.sinceLock };
        }
        this._formName = gathering ? form.name : null;
        this._roundName = closing ? round.name : null;
    }

    // ── What the post needs ─────────────────────────────────────────────────────

    getPostState() {
        const open = this.opening ? openingState(this.openingProgress()) : openingState(0);
        const menu = this.menuBlend;
        const waves = [];
        // The opening's exhale, from the logo.
        if (this.opening && open.waveFade > 0.001) {
            waves.push({
                x: this.logoOrigin.x,
                y: this.logoOrigin.y,
                radius: 0.04 + open.wave * 1.25,
                strength: open.waveFade * this.motion,
            });
        }
        if (this.beginWave) {
            const k = (this.time - this.beginWave.at) / BEGIN_WAVE_SECONDS;
            if (k >= 1) this.beginWave = null;
            else {
                waves.push({
                    x: this.beginWave.x,
                    y: this.beginWave.y,
                    radius: 0.03 + easeOutCubic(k) * 1.1,
                    strength: (1 - smoothstep(0.15, 1, k)) * 0.85 * Math.max(0.35, this.motion),
                });
            }
        }
        // A touch: a ripple through the sky from where the player touched it.
        if (this.touchWave) {
            const k = (this.time - this.touchWave.at) / TOUCH_WAVE_SECONDS;
            if (k >= 1) this.touchWave = null;
            else {
                waves.push({
                    x: this.touchWave.x,
                    y: this.touchWave.y,
                    radius: 0.01 + easeOutCubic(k) * 0.42,
                    strength: (1 - smoothstep(0.05, 1, k)) * 0.6 * Math.max(0.3, this.motion),
                });
            }
        }
        // The gathering: as the formation closes, a wave of light leaves the title.
        if (this._gatherWave) {
            const k = this._gatherWave.age / GATHER_WAVE_SECONDS;
            waves.push({
                x: this._gatherWave.x,
                y: this._gatherWave.y,
                radius: 0.05 + easeOutCubic(k) * 0.95,
                strength: (1 - smoothstep(0.1, 1, k)) * 0.7 * (1 - menu * 0.5),
            });
        }
        const calm = [...this.calmRects];
        if (this.titleRect && menu < 0.99) {
            const r = this.titleRect;
            const { width: W, height: H } = this.viewport;
            calm.push({
                x0: r.x / W, y0: r.y / H, x1: (r.x + r.width) / W, y1: (r.y + r.height) / H, level: 0.35 * (1 - menu),
            });
            // The begin prompt under it is small type: the light behind it is held lower.
            const q = r.prompt;
            if (q) {
                calm.push({
                    x0: q.x / W, y0: q.y / H, x1: (q.x + q.width) / W, y1: (q.y + q.height) / H, level: 0.6 * (1 - menu),
                });
            }
        }
        return {
            exposure: (0.88 + 0.12 * open.light) * (1 - 0.12 * menu),
            vignette: 0.5 + 0.08 * menu,
            waves,
            calm,
            time: this.time,
        };
    }

    getState() {
        return {
            tier: this.tierName,
            time: Math.round(this.time * 1000) / 1000,
            breath: Math.round(breathAt(this.time) * 1000) / 1000,
            opening: this.opening ? Math.round(this.openingProgress() * 1000) / 1000 : null,
            mode: this.mode,
            menu: Math.round(this.menuBlend * 1000) / 1000,
            murmuration: this.tier.murmuration,
            motes: this.tier.motes,
            onStage: Math.round(this.onStage * 1000) / 1000,
            thread: Math.round(this.threadAmount * 1000) / 1000,
            formation: this._formName ?? null,
            round: this._roundName ?? null,
            character: this.modeKey,
        };
    }

    dispose() {
        for (const p of this.parts) p.dispose();
        this.parts = [];
        this.grain?.dispose();
        this.grain = null;
    }
}
