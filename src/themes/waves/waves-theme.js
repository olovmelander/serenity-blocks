/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  WAVES — the green room
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * The board hangs like a pane of dark glass inside the barrel of a breaking wave at the end of
 * the day: the eye of the barrel on the left with the low sun in it and its road of light on
 * the sea, the lip falling across it as a tearing curtain, the roof thrown overhead with the
 * sky burning through it, and the face of the wave on the right, deep glass drawn up and over in
 * long streaks. Everything the board does goes into the water: a locking piece falls into the
 * trough under its column (a crown of drops in its own colour, refracting rings that climb the
 * walls) and stains the wave behind it with its colour, a comet the flow draws up the face and
 * over the roof; a clear makes the lip throw a sheet of spray and sends a band of light down the
 * tube for every line; a chain of clears holds the barrel open and its water lit, leans the
 * evening toward gold and calls the dolphins over the water (the first of a long chain crosses
 * the sun) and into the wall beside the rider; every line makes the white water heave where the
 * lip lands on the sea; a twist is answered by a spinner dolphin; four lines make the wave hold (its clock slows almost
 * to a stop with the biggest throw of all hanging in the air, and the tube spits its mist) before
 * everything runs on; and a perfect clear throws a humpback out of the sea in the eye of the barrel.
 *
 * And the sea is never empty or the same for long, whatever the board does: pods ride the wall
 * and roll through the trough, a turtle or a manta passes under the glass, a whale blows far out,
 * shearwaters cross the opening (waves-ambient.js), and the sea itself goes from glass to an
 * offshore wind to a heavy swell to a sparkling chop on a clock of its own (waves-hours.js).
 *
 * And the day turns. The end of the day is only where it starts: a new level sends a set wave
 * down the tube and brings the next hour with it (sunset, afterglow, moonrise, first light, the
 * trade-wind day, and round again to golden hour), and the clock turns the same wheel by itself,
 * slowly, so the light never stands still in a mode that has no levels (waves-hours.js).
 *
 * Content lives in WavesWorld (waves-world.js), shared with the playground effect
 * src/playground/effects/waves.effect.js, so what is iterated there ships. This class owns
 * the lifecycle (BaseTheme), the renderer (WebGPURenderer on WebGPU, else its WebGL2 backend;
 * ?forceWebGL or ?wavesForceWebGL), the post stack, gameplay events (through WavesDirector), the
 * layout watch (events aim at the live board, and the post's calm zones follow the card and HUD;
 * read on frame time, never from a handler), pointer parallax, reduced motion, settings, GPU-loss
 * recovery and deterministic capture flags:
 *   ?wavesTime=<s>      play the wave up to t (from at most 6 s before it, in fixed 1/60 s
 *                     steps), then freeze it (captures)
 *   ?wavesFixedDt=<ms>  fixed frame step
 *   ?wavesParts=sky,water,life,...   draw only these parts (sky, water, life, mist, rain,
 *                                    whitewater, landing, spray, foam)
 *   ?wavesFalseColor=1  post debug view
 *
 * The wave is a function of its clock plus a little eased state (how far the barrel is open,
 * where the lens points), so a capture time is played up to in a few fixed steps and the same
 * seek reproduces the same frame.
 *
 * Warm: event foam, the animals' skin and their reflections, through the shipped post stack.
 * Loaded: the sea life's bodies only (assets/sea-life.glb, built in Blender from numbers:
 * waves-cast.js); the wave, its sky and everything in the air are generated, and the wave runs
 * without the animals until they arrive, or for good if they never do.
 */

import * as THREE from 'three/webgpu';

import { BaseTheme } from '../base-theme.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { MULTIPLAYER_EVENTS } from '../../events/multiplayer-events.js';
import { registerGpuSurface } from '../../utils/gpu-loss-coordinator.js';
import { normalizeQuality } from '../../utils/quality.js';
import { getViewport } from '../../utils/viewport.js';
import { postLookWithAntialias, sceneSamples } from '../shared/scene-antialias.js';
import { warmParkedSoon } from '../shared/warm-hidden-drawables.js';
import { WAVES_TETROMINOS } from './waves-tetrominos.js';
import { WavesWorld, REST_RIG, fovForAspect } from './waves-world.js';
import { POST_LOOK, WavesPost, createPassThroughPipeline } from './waves-post.js';
import { PLAYER_SLOTS, readLayoutRects, watchBoardLayout } from './waves-composition.js';
import { WAVES_EVENT_HANDLERS, WavesDirector } from './waves-director.js';
import { approach } from './waves-core.js';
import { wavesBakes } from './waves-bakes.js';

const THEME_ID = 'waves';
const LOG_PREFIX = '[Waves]';
const RENDERER_INIT_TIMEOUT_MS = 5500;
const MAX_DELTA_S = 0.05;
const CLEAR_COLOR = 0x04202a;

/** ?wavesTime: the wave is played from at most this long before the capture time... */
const REPLAY_LEAD_S = 6;
/** ...in steps of this length. */
const REPLAY_STEP_S = 1 / 60;

/** Layout re-reads after a trigger (seconds of frame time): immediately, +0.5 s, +1.5 s. */
const LAYOUT_REREAD_OFFSETS = Object.freeze([0, 0.5, 1.5]);

/** Pixel-ratio cap per quality tier (the global render scale and DPR still apply). */
const PIXEL_RATIO_CAP = Object.freeze({
    Minimal: 0.75,
    Low: 0.9,
    Medium: 1.0,
    High: 1.2,
    Ultra: 1.4,
    Extreme: 1.6,
});

function readFlags() {
    const empty = {
        forceWebGL: false, time: null, fixedDt: null, parts: null, falseColor: false,
    };
    if (typeof window === 'undefined') return empty;
    const params = new URLSearchParams(window.location?.search || '');
    const bool = (k) => params.has(k) && ['', '1', 'true', 'yes', 'on'].includes((params.get(k) || '').toLowerCase());
    const num = (k) => {
        const raw = params.get(k);
        if (raw === null || raw === '') return null;
        const v = Number(raw);
        return Number.isFinite(v) ? v : null;
    };
    const t = num('wavesTime');
    const dt = num('wavesFixedDt');
    return {
        forceWebGL: bool('forceWebGL') || bool('wavesForceWebGL'),
        time: t !== null && t >= 0 ? t : null,
        fixedDt: dt !== null && dt > 0 ? dt / (dt > 1 ? 1000 : 1) : null,
        parts: params.get('wavesParts')
            ? params.get('wavesParts').split(',').map((p) => p.trim())
            : null,
        falseColor: bool('wavesFalseColor'),
    };
}

/**
 * Settings payloads arrive in three shapes: the window 'settingsChanged' detail holds only the
 * changed keys; the bus SETTINGS_CHANGED carries `{ settings, source }` or `{ type, value }`.
 */
function readSettingUpdate(payload, key) {
    const detail = payload?.detail || payload || null;
    if (!detail) return { present: false, value: undefined };
    if (detail.type === key) return { present: true, value: detail.value ?? detail[key] ?? detail.settings?.[key] };
    const sources = [detail, detail.changed, detail.settings];
    for (let i = 0; i < sources.length; i += 1) {
        const src = sources[i];
        if (src && typeof src === 'object' && Object.prototype.hasOwnProperty.call(src, key)) {
            return { present: true, value: src[key] };
        }
    }
    return { present: false, value: undefined };
}

function readSetting(payload, key) {
    const update = readSettingUpdate(payload, key);
    if (update.present) return update.value;
    return typeof window !== 'undefined' ? window.settings?.[key] : undefined;
}

function boolSetting(value, fallback) {
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'string') {
        const v = value.trim().toLowerCase();
        if (['false', '0', 'off', 'no'].includes(v)) return false;
        if (['true', '1', 'on', 'yes'].includes(v)) return true;
    }
    return value === true;
}

export default class WavesTheme extends BaseTheme {
    constructor() {
        super(THEME_ID);
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.world = null;
        this.post = null;
        this.passThrough = null;
        this.director = null;
        this.isWebGPU = false;
        this.forceWebGL = false;
        this.quality = 'High';
        this.pendingQuality = null;
        this.flags = readFlags();
        this.time = 0;
        this.lastFrameMs = null;
        this.animationLoopStarted = false;
        this.runtimeGeneration = 0;
        this.eventUnsubscribers = [];
        this.gpuSurfaceUnregister = null;
        this.gpuRecoveryAttempted = false;
        this.layoutDue = new Float64Array(LAYOUT_REREAD_OFFSETS.length).fill(Infinity);
        this.layoutClock = 0; // wall time: reads still land while a capture freezes the sim
        this.modeManager = null;
        this.layout = { applied: null, live: false, strength: 0 };
        this.pointer = {
            x: 0, y: 0, sx: 0, sy: 0,
        };
        this.reducedMotion = false;
        this.reducedMotionQuery = null;
        this.appliedSize = null;
        this.bufferSize = new THREE.Vector2();
        this.rebuildQueued = false;
        this.rebuildPending = false;
        /** The true combo per director player slot: the wave answers the longest chain. */
        this.combos = new Map();
        this._sim = {
            time: 0, delta: 0, pointerX: 0, pointerY: 0,
        };
        this._calmRects = [];
    }

    getTetrominoConfig() {
        return WAVES_TETROMINOS;
    }

    // ── build ───────────────────────────────────────────────────────────────────

    async createScene(ownerGeneration = this.lifecycleGeneration) {
        const container = document.getElementById(`${this.name}-theme`);
        if (!container) throw new Error(`${LOG_PREFIX} Theme container not found.`);

        this.disposeRuntime();
        const generation = ++this.runtimeGeneration;
        const isCurrent = () => generation === this.runtimeGeneration
            && ownerGeneration === this.lifecycleGeneration
            && this.isActive
            && !this.cleanupComplete;

        container.replaceChildren();
        this.flags = readFlags();
        this.quality = this.pendingQuality ?? normalizeQuality(readSetting(null, 'effectQuality'));
        this.pendingQuality = null;

        // The water's noise (~58 ms on a first visit) bakes in a worker while the renderer comes
        // up; the build below finds it kept.
        const baking = wavesBakes(this.quality);
        const renderer = await this.createRenderer(ownerGeneration);
        if (!renderer) return; // cancelled: BaseTheme retires the stale start
        await baking;
        if (!isCurrent()) {
            this.disposeRenderer(renderer, { nullInstance: false });
            return;
        }
        this.renderer = renderer;
        this.isWebGPU = renderer.backend?.isWebGPUBackend === true;
        renderer.setClearColor(CLEAR_COLOR, 1);
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.setAttribute('aria-hidden', 'true');
        renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
            + 'z-index:0;pointer-events:none';
        container.appendChild(renderer.domElement);
        this.setupGpuResilience();

        const { width, height } = getViewport();
        this.scene = new THREE.Scene();
        const aspect = Math.max(1, width) / Math.max(1, height);
        this.camera = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, REST_RIG.near, REST_RIG.far);

        try {
            const capture = this.flags.time !== null || this.flags.fixedDt !== null;
            // Another sea every time the theme is started (which visits come, in what order, where
            // each leap leaves the water); the same one through a rebuild, and a capture's own.
            if (!capture && !Number.isFinite(this.seaSeed)) this.seaSeed = 1 + Math.floor(Math.random() * 65535);
            this.world = new WavesWorld({
                scene: this.scene,
                quality: this.quality,
                capture,
                ...(capture ? {} : { seed: this.seaSeed }),
            }).build();
            this.world.bindCamera(this.camera);
            if (this.flags.parts) this.world.showOnlyParts(this.flags.parts);
            this.setupPost();
        } catch (error) {
            console.error(`${LOG_PREFIX} Scene creation failed:`, error);
            if (generation === this.runtimeGeneration) this.disposeRuntime();
            throw error; // current-attempt failure -> start() rejects -> manager falls back
        }
        if (!isCurrent()) return;

        this.combos.clear();
        this.director = new WavesDirector({
            sink: {
                lock: (c) => this.world?.onLock(c),
                clear: (c) => this.world?.onClear(c),
                spin: (c) => this.world?.onSpin(c),
                combo: (n, player) => this.reportCombo(n, player),
                levelUp: (level) => this.world?.levelUp(level),
                seaCue: (kind, lines) => this.world?.onSeaCue(kind, lines),
            },
        });
        this.appliedSize = null;
        this.resize(width, height);
        this.applyReactionSettings(null);
        this.setupEvents();
        this.layout = { applied: null, live: false, strength: 0 };
        this.modeManager = null;

        this.scheduleLayoutReads();
        this.playTo(this.flags.time ?? this.takeRestartTime(0));
        const { world } = this;
        const warm = (roots) => warmParkedSoon(this, () => roots, () => this.renderPicture());
        warm(this.getWarmupRoots());
        // On a first visit the pack can still be in flight. Warm its newly attached meshes
        // without delaying the opening picture or drawing into a replacement world.
        if (!world.pod.fauna) {
            world.lifeReady.then(() => {
                if (isCurrent() && world.pod?.fauna) warm([world.pod.mesh]);
            });
        }

        if (!this.isPaused) this.animate();
        const backend = this.isWebGPU ? 'WebGPU' : 'WebGL2';
        console.log(`${LOG_PREFIX} Scene ready (${backend}, ${this.quality})`);
    }

    /**
     * Put the wave at `time` and hold it there. Its eased state (the lens, the barrel's opening)
     * has to settle, so the world is put at most REPLAY_LEAD_S before the time (the lead the
     * playground effect plays before a plain ?t= capture) and played forward in whole steps. A
     * start at 0 plays nothing.
     */
    playTo(time) {
        const { world, camera } = this;
        const start = Math.max(0, time - REPLAY_LEAD_S);
        world.seek(start);
        // Whole steps only: a last fraction of a step is not played, the clock still lands on `time`.
        const steps = Math.floor((time - start) / REPLAY_STEP_S + 1e-6);
        for (let i = 1; i <= steps; i += 1) {
            this.time = start + i * REPLAY_STEP_S;
            const sim = this.buildSim(REPLAY_STEP_S);
            world.updateCamera(camera, sim);
            world.update(sim, camera);
        }
        this.time = time;
        world.updateCamera(camera, this.buildSim(0));
        world.update(this.buildSim(0), camera);
    }

    async createRenderer(ownerGeneration) {
        const wantWebGL = this.forceWebGL || this.flags.forceWebGL;
        const canTryWebGPU = !wantWebGL && typeof navigator !== 'undefined' && !!navigator.gpu;
        const stillOwned = () => ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        // The canvas only receives the output quad (the scene pass owns depth; nothing is multisampled).
        const attempt = (forceWebGL) => this.initializeRendererCandidate(
            new THREE.WebGPURenderer({
                antialias: false, depth: false, alpha: false, forceWebGL, powerPreference: 'high-performance',
            }),
            {
                timeoutMs: RENDERER_INIT_TIMEOUT_MS,
                label: `Waves ${forceWebGL ? 'WebGL2' : 'WebGPU'} renderer init`,
                ownerGeneration,
            },
        );
        if (canTryWebGPU) {
            try {
                return await attempt(false);
            } catch (error) {
                if (!stillOwned()) return null;
                console.warn(`${LOG_PREFIX} WebGPU init failed; trying the WebGL2 backend:`, error);
            }
        }
        if (!stillOwned()) return null;
        try {
            return await attempt(true);
        } catch (error) {
            if (!stillOwned()) return null;
            throw new Error('Waves could not initialize WebGPU or WebGL2.', { cause: error });
        }
    }

    setupGpuResilience() {
        const { renderer } = this;
        this.setupRendererResilience(renderer, {
            webgpuDevice: this.isWebGPU ? renderer.backend?.device : null,
        });
        this.gpuSurfaceUnregister?.();
        this.gpuSurfaceUnregister = null;
        if (!this.isWebGPU) return; // WebGL2: BaseTheme's CONTEXT_RESTORED restart covers it
        this.gpuSurfaceUnregister = registerGpuSurface(this.name, {
            recover: async () => {
                if (this.gpuRecoveryAttempted) throw new Error('Waves WebGPU recovery already attempted.');
                this.gpuRecoveryAttempted = true;
                this.forceWebGL = true; // one-shot retry on the WebGL2 backend
                if (this.isActive) await this.createScene();
            },
        });
    }

    setupPost() {
        const look = postLookWithAntialias(POST_LOOK[this.quality] || POST_LOOK.High, this.getAntialiasEnabled());
        this.post = null;
        this.passThrough = null;
        try {
            this.post = new WavesPost(this.renderer, this.scene, this.camera, {
                look,
                falseColor: this.flags.falseColor,
                // 4× MSAA from High up with the game's antialiasing on (the lip's torn edge is
                // smoothed by coverage); FXAA below that.
                samples: sceneSamples(this.quality, this.getAntialiasEnabled()),
            });
        } catch (error) {
            console.warn(`${LOG_PREFIX} Post stack failed; rendering pass-through:`, error);
            this.post = null;
            this.renderer.toneMapping = THREE.AgXToneMapping;
            this.passThrough = createPassThroughPipeline(this.renderer, this.scene, this.camera);
        }
    }

    // ── gameplay + input ────────────────────────────────────────────────────────

    setupEvents() {
        // createScene re-runs on every start() and rebuild: never stack a second set.
        this.clearEventUnsubscribers();
        this.clearTrackedResources();
        this.eventUnsubscribers = [];
        const playing = () => this.isActive && !this.isPaused;
        const cue = (kind, { local = false, lines = null } = {}) => (detail) => {
            if (playing() && (!local || detail?.isLocal)) this.director?.onSeaCue(kind, lines ? detail?.[lines] : 1);
        };
        const endRun = () => {
            this.resetSession();
            if (playing()) this.director?.onSeaCue('end');
        };

        Object.keys(WAVES_EVENT_HANDLERS).forEach((key) => {
            const handler = WAVES_EVENT_HANDLERS[key];
            if (!EVENTS[key]) return;
            this.eventUnsubscribers.push(eventBus.on(EVENTS[key], (payload) => {
                if (playing()) this.director?.[handler](payload);
            }));
        });
        this.eventUnsubscribers.push(
            watchBoardLayout(() => this.scheduleLayoutReads()),
            eventBus.on(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, cue('incoming', { local: true, lines: 'linesInserted' })),
            eventBus.on(MULTIPLAYER_EVENTS.GARBAGE_SENT, cue('outgoing', { local: true, lines: 'totalLines' })),
            eventBus.on(MULTIPLAYER_EVENTS.GARBAGE_COUNTERED, cue('counter', { local: true, lines: 'linesCanceled' })),
            eventBus.on(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, cue('topout', { local: true })),
            eventBus.on(MULTIPLAYER_EVENTS.PLAYER_RESPAWNED, cue('respawn', { local: true })),
            eventBus.on(MULTIPLAYER_EVENTS.ROUND_OVER, cue('round')),
            eventBus.on(MULTIPLAYER_EVENTS.ROUND_RESTART, () => this.resetSession()),
            eventBus.on(MULTIPLAYER_EVENTS.GAME_OVER, (data) => { if (data?.isGameOver) endRun(); }),
            eventBus.on(EVENTS.ODYSSEY_GOAL_COMPLETE, cue('goal')),
            eventBus.on(EVENTS.ODYSSEY_VICTORY_LAP_END, cue('victory')),
            eventBus.on(EVENTS.ODYSSEY_LEVEL_FAILED, endRun),
            eventBus.on(EVENTS.SETTINGS_CHANGED, (p) => this.handleSettingsChanged(p)),
            eventBus.on(EVENTS.VIEWPORT_RESIZED, (v) => {
                const view = v?.width > 0 && v?.height > 0 ? v : getViewport();
                this.resize(view.width, view.height);
            }),
        );
        this.registerEventListener(window, 'settingsChanged', (p) => this.handleSettingsChanged(p));
        this.registerEventListener(window, 'gameOver', endRun);

        const resetPointer = () => {
            this.pointer.x = 0;
            this.pointer.y = 0;
        };
        const onPointerMove = (event) => {
            const { w, h } = this.appliedSize || { w: window.innerWidth, h: window.innerHeight };
            const cx = Number(event?.clientX);
            const cy = Number(event?.clientY);
            if (!this.isActive || this.isPaused || this.reducedMotion || event?.pointerType === 'touch'
                || event?.isPrimary === false || !Number.isFinite(cx) || !Number.isFinite(cy) || !(w > 0) || !(h > 0)) {
                resetPointer();
                return;
            }
            this.pointer.x = Math.max(-1, Math.min(1, (cx / w) * 2 - 1));
            this.pointer.y = Math.max(-1, Math.min(1, (cy / h) * 2 - 1));
        };
        this.registerEventListener(window, 'pointermove', onPointerMove, { passive: true });
        this.registerEventListener(window, 'pointerleave', resetPointer, { passive: true });
        this.registerEventListener(window, 'blur', resetPointer);
        const mq = typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null;
        this.reducedMotionQuery = mq;
        if (typeof mq?.addEventListener === 'function') {
            this.registerEventListener(mq, 'change', () => this.applyReactionSettings(null));
        }
    }

    /** The barrel opens to the longest chain any board is holding. */
    reportCombo(combo, player = 0) {
        if (combo > 0) this.combos.set(player, combo);
        else this.combos.delete(player);
        let best = 0;
        this.combos.forEach((n) => {
            if (n > best) best = n;
        });
        this.world?.onCombo(best);
    }

    /** A new run: the barrel back at rest, no chain in flight. */
    resetSession() {
        this.director?.reset();
        this.combos.clear();
        this.world?.resetSession();
        this.scheduleLayoutReads();
    }

    applyReactionSettings(payload) {
        const mq = this.reducedMotionQuery
            || (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
        this.reducedMotion = boolSetting(readSetting(payload, 'reducedMotion'), false) || mq?.matches === true;
        this.director?.configure({
            enabled: boolSetting(readSetting(payload, 'backgroundComboEffects'), true),
            lockRipple: boolSetting(readSetting(payload, 'pieceLockRipple'), true),
        });
        this.world?.setReducedMotion(this.reducedMotion);
    }

    handleSettingsChanged(payload) {
        if (!this.renderer) return;
        const q = readSettingUpdate(payload, 'effectQuality');
        const current = this.pendingQuality ?? this.quality;
        if (q.present && normalizeQuality(q.value) !== current) {
            this.pendingQuality = normalizeQuality(q.value);
            this.queueRebuild();
            return;
        }
        this.applyReactionSettings(payload);
        // renderScale (incl. the adaptive PERFORMANCE_DOWNSCALE re-emit) = pixel ratio only;
        // deferred a microtask so main.js has applied setGlobalRenderScale() first. resize()
        // compares the ratio, so only a real change resizes: every save carries all the settings,
        // and a forced resize set the canvas's size again out of the frame loop (black flashes
        // as a theme picked in play came in).
        if (readSettingUpdate(payload, 'renderScale').present) {
            queueMicrotask(() => {
                if (!this.isActive) return;
                const { width, height } = getViewport();
                this.resize(width, height);
            });
        }
    }

    queueRebuild() {
        if (this.rebuildQueued) return;
        this.rebuildQueued = true;
        const scheduled = this.runtimeGeneration;
        queueMicrotask(() => {
            this.rebuildQueued = false;
            if (!this.isActive || scheduled !== this.runtimeGeneration) return;
            if (this.isPaused) {
                this.rebuildPending = true; // rebuild on resume, never behind the menu
                return;
            }
            this.createScene().catch((error) => {
                console.error(`${LOG_PREFIX} Settings rebuild failed:`, error);
                this.onRuntimeFailure?.(error);
            });
        });
    }

    // ── layout: events aim at the live board, the calm zones follow the card/HUD ──

    /**
     * Measure the board and HUD in the next frame and again while the UI settles. Mode changes,
     * a resize and the actual mount of a delayed multiplayer board all use the same schedule.
     */
    scheduleLayoutReads() {
        for (let i = 0; i < LAYOUT_REREAD_OFFSETS.length; i += 1) {
            this.layoutDue[i] = this.layoutClock + LAYOUT_REREAD_OFFSETS[i];
        }
    }

    processLayoutReads() {
        let due = false;
        for (let i = 0; i < this.layoutDue.length; i += 1) {
            if (this.layoutClock >= this.layoutDue[i]) {
                this.layoutDue[i] = Infinity;
                due = true;
            }
        }
        if (!due) return;
        this.ensureModeManagerListeners();
        const rects = readLayoutRects();
        const ls = this.layout;
        // Once the board is gone the last rects stay for the calm zones to fade out on; the world
        // goes back to aiming at where the solo board would be.
        if (rects) ls.applied = rects;
        ls.live = Boolean(rects);
        this.world?.setLayout(rects);
    }

    /** The mode manager may appear after the first build (boot prewarm); subscribe once it does. */
    ensureModeManagerListeners() {
        const manager = typeof window !== 'undefined' ? window.serenityBlocks?.gameModeManager : null;
        if (!manager?.on || manager === this.modeManager) return;
        this.modeManager = manager;
        const relayout = () => this.scheduleLayoutReads();
        this.eventUnsubscribers.push(
            manager.on('modeStarted', relayout),
            manager.on('modeActivated', relayout),
            manager.on('modeStopped', () => this.resetSession()),
        );
    }

    /** Per frame: ease the calm zones in while a board is on screen, out when it leaves. */
    easeCalmZones(dt) {
        if (!this.post) return;
        const ls = this.layout;
        ls.strength += ((ls.live ? 1 : 0) - ls.strength) * approach(3, dt);
        const list = this._calmRects;
        list.length = 0;
        if (ls.applied) {
            for (let i = 0; i < ls.applied.cards.length && i < PLAYER_SLOTS - 1; i++) list.push(ls.applied.cards[i]);
            if (ls.applied.hud) list.push(ls.applied.hud);
        }
        this.post.setCalmRects(list, ls.applied ? ls.strength : 0);
    }

    // ── size ────────────────────────────────────────────────────────────────────

    /** The ThemeManager resize funnel (CSS px). Deduplicated. */
    resize(width, height) {
        if (!this.renderer || !this.camera) return;
        const w = Math.max(1, Math.round(Number(width) || 1));
        const h = Math.max(1, Math.round(Number(height) || 1));
        const pixelRatio = this.getEffectivePixelRatio(PIXEL_RATIO_CAP[this.quality] ?? PIXEL_RATIO_CAP.High, 'theme');
        const last = this.appliedSize;
        if (last && last.w === w && last.h === h && last.pixelRatio === pixelRatio) return;
        this.appliedSize = { w, h, pixelRatio };
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(pixelRatio);
        this.renderer.setSize(w, h, false);
        this.renderer.getDrawingBufferSize(this.bufferSize);
        this.world?.setViewport(this.bufferSize.x, this.bufferSize.y, w / h);
        this.post?.setSize(w, h, this.bufferSize.x, this.bufferSize.y);
        this.director?.setViewport(w, h);
        this.scheduleLayoutReads();
    }

    // ── frame loop ──────────────────────────────────────────────────────────────

    animate() {
        if (this.animationLoopStarted || !this.world || !this.renderer) return;
        this.animationLoopStarted = true;
        this.lastFrameMs = null;
        const loop = this.safeAnimate((now) => this.stepFrame(now), { maxConsecutiveErrors: 3 });
        this.registerAnimation(requestAnimationFrame(loop));
    }

    buildSim(delta) {
        const sim = this._sim;
        sim.time = this.time;
        sim.delta = delta;
        sim.pointerX = this.pointer.sx;
        sim.pointerY = this.pointer.sy;
        return sim;
    }

    stepFrame(now) {
        const { world, renderer, camera } = this;
        if (!world || !renderer || !camera) return;
        const t = Number.isFinite(now) ? now : performance.now();
        const wall = this.lastFrameMs === null
            ? 1 / 60
            : Math.min(MAX_DELTA_S, Math.max(0, (t - this.lastFrameMs) / 1000));
        this.lastFrameMs = t;
        let delta = wall;
        if (this.flags.time !== null) delta = 0;
        else if (this.flags.fixedDt !== null) delta = this.flags.fixedDt;
        this.time += delta;
        this.layoutClock += wall;

        const k = approach(2.2, wall);
        this.pointer.sx += (this.pointer.x - this.pointer.sx) * k;
        this.pointer.sy += (this.pointer.y - this.pointer.sy) * k;

        // Other code may resize our renderer: pixel-sized content follows the real buffer.
        const bw = this.bufferSize.x;
        const bh = this.bufferSize.y;
        renderer.getDrawingBufferSize(this.bufferSize);
        if (this.bufferSize.x !== bw || this.bufferSize.y !== bh) {
            const { w, h } = this.appliedSize || { w: window.innerWidth, h: window.innerHeight };
            world.setViewport(this.bufferSize.x, this.bufferSize.y, w / h);
            this.post?.setSize(w, h, this.bufferSize.x, this.bufferSize.y);
        }

        this.processLayoutReads();
        const sim = this.buildSim(delta);
        // The camera first (events aim through it), then the gameplay staged since the last
        // frame, then the world.
        world.updateCamera(camera, sim);
        this.director?.flush();
        world.update(sim, camera);
        this.easeCalmZones(wall);

        this.renderPicture();
    }

    renderPicture() {
        if (this.post) {
            this.post.update(this.world.getPostState());
            this.post.update({ time: this.time });
            this.post.render();
        } else if (this.passThrough) {
            this.passThrough.render();
        } else {
            this.renderer.render(this.scene, this.camera);
        }
    }

    // ── lifecycle hooks ─────────────────────────────────────────────────────────

    async whenCriticalReady() {
        return !!(this.world && this.renderer && this.scene && this.camera);
    }

    /** The water is itself drawable and must stay visible for the event mesh it parents. */
    getWarmupRoots() {
        const { world } = this;
        if (!world) return [];
        return [world.parts.water?.mesh, world.spray?.mesh, world.foam?.mesh, world.pod?.fauna && world.pod.mesh]
            .filter(Boolean);
    }

    /** Single-output scene pass: the manager's bare prewarm compileAsync has nothing to poison. */
    usesMrtScenePass() {
        return false;
    }

    getDiagnostics() {
        return {
            lifecycle: this.lifecycleState,
            backend: this.isWebGPU ? 'WebGPU' : 'WebGL2',
            quality: this.quality,
            pixelRatio: this.renderer?.getPixelRatio?.() ?? null,
            world: this.world?.getState() ?? null,
            reducedMotion: this.reducedMotion,
            droppedEvents: this.director?.droppedEvents ?? 0,
        };
    }

    pause() {
        const paused = super.pause();
        if (paused) {
            this.lastFrameMs = null;
        }
        return paused;
    }

    resume() {
        if (!this.world || !this.renderer || !this.scene || !this.camera) return false; // full restart
        const resumed = super.resume();
        if (resumed) {
            this.lastFrameMs = null;
            // ThemeManager.resize reaches only the ACTIVE theme: catch up on resizes missed while parked.
            const { width, height } = getViewport();
            this.resize(width, height);
            this.ensureModeManagerListeners();
            this.scheduleLayoutReads();
        }
        return resumed;
    }

    disposeRuntime() {
        this.runtimeGeneration += 1;
        this.cancelAnimationFrames();
        this.animationLoopStarted = false;
        this.layoutDue.fill(Infinity);
        this.modeManager = null;
        this.clearEventUnsubscribers();
        this.eventUnsubscribers = [];
        this.clearTrackedResources();
        this.removeRendererResilience(); // before the device goes: a dispose is not a loss
        this.gpuSurfaceUnregister?.();
        this.gpuSurfaceUnregister = null;
        this.director = null;

        try {
            this.post?.dispose();
            this.passThrough?.dispose();
        } catch (error) {
            console.warn(`${LOG_PREFIX} Post dispose failed:`, error);
        }
        this.post = null;
        this.passThrough = null;
        try {
            this.world?.dispose();
        } catch (error) {
            console.warn(`${LOG_PREFIX} World dispose failed:`, error);
        }
        this.world = null;
        this.scene?.clear?.();
        this.scene = null;
        this.camera = null;

        if (this.renderer) {
            const { renderer } = this;
            this.renderer = null;
            let canvas = null;
            try {
                canvas = renderer.domElement;
            } catch {
                canvas = null;
            }
            // Stops the loop, quiesces timestamp queries, destroys the owned device.
            this.disposeRenderer(renderer, { nullInstance: false });
            if (canvas?.parentNode) canvas.parentNode.removeChild(canvas);
        }
        this.isWebGPU = false;
        this.appliedSize = null;
        this.lastFrameMs = null;
    }

    stop() {
        super.stop();
        this.disposeRuntime();
    }

    cleanup() {
        this.stop();
        super.cleanup();
    }
}
