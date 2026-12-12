/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SHIFTING SANDS — twin-sun dusk over the dune sea
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * The twin suns sink over the far erg on the left; the dune ridges between the camera and the
 * suns burn along their crests, and the worm breaches there, a black arch against the light.
 * On the right the Sentinel, a monumental sandstone butte, takes the low sun on its flank under
 * two pale moons. The board is the drum: every lock sends a ring of lifted sand across the
 * erg, and every other event has an answer of its own (a gust front, geysers of sand, the worm
 * for a Quad, a dust devil for a twist, fire along the crests, far worms on the horizon for a
 * perfect clear, a wall of dust for a level, a hush when the run ends). Play builds: a quick
 * hand raises a sandstorm, a fever breaks it (shifting-sands-world.js, shared/gameplay-surge.js).
 * The evening walks through its hours to a night under the moons and back, and the weather
 * turns on a clock of its own, so the erg never stands in one light for long.
 *
 * Content lives in ShiftingSandsWorld (shifting-sands-world.js), shared with the playground
 * effect src/playground/effects/shifting-sands.effect.js, so what is iterated there ships. This
 * class owns the lifecycle (BaseTheme), the renderer (WebGPURenderer on WebGPU, else its WebGL2
 * backend; ?forceWebGL), the post stack, gameplay events, the layout watch (the post's calm
 * zones follow the live board/HUD rects on scheduled frames), pointer
 * parallax, reduced motion, settings, GPU-loss recovery and deterministic capture flags:
 *   ?shiftingSandsTime=<s>      seek to t and freeze the simulation (captures)
 *   ?shiftingSandsFixedDt=<ms>  fixed frame step
 *   ?shiftingSandsParts=dunes,sky,rocks,worm,fx   draw only these parts
 *   ?shiftingSandsFalseColor=1  post debug view
 *
 * Warm: none (every pool is always visible with zero-size dormant slots, so the first frame
 * compiles everything; the worm is collapsed to zero radius between breaches).
 */

import * as THREE from 'three/webgpu';

import { BaseTheme } from '../base-theme.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { registerGpuSurface } from '../../utils/gpu-loss-coordinator.js';
import { normalizeQuality } from '../../utils/quality.js';
import { getViewport } from '../../utils/viewport.js';
import { SHIFTING_SANDS_TETROMINOS } from './shifting-sands-tetrominos.js';
import { ShiftingSandsWorld, approach } from './shifting-sands-world.js';
import { POST_LOOK, ShiftingSandsPost, createPassThroughPipeline } from './shifting-sands-post.js';
import {
    REST_RIG, readLayoutRects, restVerticalFov,
} from './shifting-sands-composition.js';
import { buildWorldBreathing } from '../shared/build-steps.js';

const THEME_ID = 'shifting-sands';
const LOG_PREFIX = '[ShiftingSands]';
const RENDERER_INIT_TIMEOUT_MS = 5500;
const MAX_DELTA_S = 0.05;
const CLEAR_COLOR = 0x1a1420;

/** Layout re-reads after a trigger (seconds of frame time): immediately, +0.5 s, +1.5 s. */
const LAYOUT_REREAD_OFFSETS = Object.freeze([0, 0.5, 1.5]);

/** Pixel-ratio cap per quality tier (the global render scale and DPR still apply). */
const PIXEL_RATIO_CAP = Object.freeze({
    Minimal: 0.75,
    Low: 0.9,
    Medium: 1.0,
    High: 1.25,
    Ultra: 1.5,
    Extreme: 1.75,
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
    const t = num('shiftingSandsTime');
    const dt = num('shiftingSandsFixedDt');
    return {
        forceWebGL: bool('forceWebGL') || bool('shiftingSandsForceWebGL'),
        time: t !== null && t >= 0 ? t : null,
        fixedDt: dt !== null && dt > 0 ? dt / (dt > 1 ? 1000 : 1) : null,
        parts: params.get('shiftingSandsParts')
            ? params.get('shiftingSandsParts').split(',').map((p) => p.trim())
            : null,
        falseColor: bool('shiftingSandsFalseColor'),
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

export default class ShiftingSandsTheme extends BaseTheme {
    constructor() {
        super(THEME_ID);
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.world = null;
        this.post = null;
        this.passThrough = null;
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
        this.layout = {
            applied: null, live: false, strength: 0, checkedLock: false,
        };
        this.pointer = {
            x: 0, y: 0, sx: 0, sy: 0,
        };
        this.reducedMotion = false;
        this.reducedMotionQuery = null;
        this.comboEffects = true;
        this.lockRipple = true;
        this.appliedSize = null;
        this.bufferSize = new THREE.Vector2();
        this.rebuildQueued = false;
        this.rebuildPending = false;
        this._sim = {
            time: 0, delta: 0, pointerX: 0, pointerY: 0,
        };
        this._post = {
            time: 0, sunUV: null, sunVis: 1, horizonY: 0.42, flash: 0, bloomBoost: 0, exposure: 1,
        };
    }

    getTetrominoConfig() {
        return SHIFTING_SANDS_TETROMINOS;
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
        this.quality = this.pendingQuality ?? normalizeQuality(readSetting(null, 'effectQuality'));
        this.pendingQuality = null;

        const renderer = await this.createRenderer(ownerGeneration);
        if (!renderer) return; // cancelled: BaseTheme retires the stale start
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
        this.camera = new THREE.PerspectiveCamera(REST_RIG.fov, aspect, REST_RIG.near, REST_RIG.far);

        try {
            const world = new ShiftingSandsWorld({
                scene: this.scene,
                quality: this.quality,
                capture: this.flags.time !== null || this.flags.fixedDt !== null,
            });
            // Built in steps with a breath between them (one long task otherwise), and the theme's only
            // once whole: a stop meanwhile, or a part that throws half-way, disposes it there.
            if (!(await buildWorldBreathing(world, isCurrent))) return;
            this.world = world;
            if (this.flags.parts) this.world.showOnlyParts(this.flags.parts);
            this.setupPost();
        } catch (error) {
            console.error(`${LOG_PREFIX} Scene creation failed:`, error);
            if (generation === this.runtimeGeneration) this.disposeRuntime();
            throw error; // current-attempt failure -> start() rejects -> manager falls back
        }
        if (!isCurrent()) return;

        this.appliedSize = null;
        this.resize(width, height);
        this.applyReactionSettings(null);
        this.setupEvents();
        this.layout = {
            applied: null, live: false, strength: 0, checkedLock: false,
        };
        this.modeManager = null;

        this.time = this.flags.time ?? this.takeRestartTime(0);
        this.scheduleLayoutReads();
        this.world.seek(this.time);
        this.world.updateCamera(this.camera, this.buildSim(0));
        this.world.update(this.buildSim(0), this.camera);

        if (!this.isPaused) this.animate();
        const backend = this.isWebGPU ? 'WebGPU' : 'WebGL2';
        console.log(`${LOG_PREFIX} Scene ready (${backend}, ${this.quality})`, this.world.terrain?.stats);
    }

    async createRenderer(ownerGeneration) {
        const wantWebGL = this.forceWebGL || this.flags.forceWebGL;
        const canTryWebGPU = !wantWebGL && typeof navigator !== 'undefined' && !!navigator.gpu;
        const stillOwned = () => ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        // MSAA and depth live in the scene pass; the canvas only receives the output quad.
        const attempt = (forceWebGL) => this.initializeRendererCandidate(
            new THREE.WebGPURenderer({
                antialias: false, depth: false, alpha: false, forceWebGL, powerPreference: 'high-performance',
            }),
            {
                timeoutMs: RENDERER_INIT_TIMEOUT_MS,
                label: `Shifting Sands ${forceWebGL ? 'WebGL2' : 'WebGPU'} renderer init`,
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
            throw new Error('Shifting Sands could not initialize WebGPU or WebGL2.', { cause: error });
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
                if (this.gpuRecoveryAttempted) throw new Error('Shifting Sands WebGPU recovery already attempted.');
                this.gpuRecoveryAttempted = true;
                this.forceWebGL = true; // one-shot retry on the WebGL2 backend
                if (this.isActive) await this.createScene();
            },
        });
    }

    setupPost() {
        const look = POST_LOOK[this.quality] || POST_LOOK.High;
        this.post = null;
        this.passThrough = null;
        try {
            this.post = new ShiftingSandsPost(this.renderer, this.scene, this.camera, {
                look,
                shared: this.world.shared,
                samples: this.getAntialiasEnabled() ? look.msaa : 0,
                antialias: this.getAntialiasEnabled(),
                grain: this.flags.time === null,
                falseColor: this.flags.falseColor,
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
        const allowed = () => this.isActive && !this.isPaused && this.comboEffects
            && (typeof window === 'undefined' || window.settings?.backgroundComboEffects !== false);
        const player = (d) => (Number.isInteger(d?.player) ? d.player : undefined);

        // The true combo and the cascade depth are bookkeeping: kept while the theme is active even
        // with the reactions off (react: false), so they are right the moment they come back on.
        this.eventUnsubscribers.push(
            eventBus.on(EVENTS.HARD_DROP, () => {
                if (this.isActive) this.world?.onHardDrop();
            }),
            eventBus.on(EVENTS.PIECE_LOCK, (d) => {
                if (!this.isActive) return;
                // A local match can spend the entire initial layout window
                // behind the setup screen. Retry once when play actually starts.
                if (!this.layout.live && !this.layout.checkedLock) {
                    this.layout.checkedLock = true;
                    this.layoutDue[0] = this.layoutClock;
                }
                const react = allowed();
                this.world?.onPieceLock({ react, ring: react && this.lockRipple, player: player(d) });
            }),
            eventBus.on(EVENTS.LINE_CLEAR, (d) => {
                if (!this.isActive) return;
                this.world?.onLineClear(Number.isFinite(d?.lineCount) ? d.lineCount : 1, {
                    cascade: Number.isFinite(d?.cascadeCount) ? d.cascadeCount : undefined,
                    react: allowed(),
                    player: player(d),
                });
            }),
            eventBus.on(EVENTS.COMBO, (d) => {
                if (this.isActive) {
                    this.world?.onCombo(Number.isFinite(d?.comboCount) ? d.comboCount : 0, { react: allowed() });
                }
            }),
            eventBus.on(EVENTS.TWIST, (d) => {
                if (allowed()) this.world?.onTwist(Number.isFinite(d?.lineCount) ? d.lineCount : undefined);
            }),
            eventBus.on(EVENTS.B2B, (d) => {
                if (allowed() && d?.active !== false) this.world?.onBackToBack();
            }),
            eventBus.on(EVENTS.PERFECT_CLEAR, () => {
                if (allowed()) this.world?.onPerfectClear();
            }),
            eventBus.on(EVENTS.LEVEL_UP, (d) => {
                if (this.isActive) {
                    this.world?.onLevelUp(Number.isFinite(d?.level) ? d.level : undefined, { react: allowed() });
                }
            }),
            eventBus.on(EVENTS.SETTINGS_CHANGED, (p) => this.handleSettingsChanged(p)),
            eventBus.on(EVENTS.VIEWPORT_RESIZED, (v) => {
                const view = v?.width > 0 && v?.height > 0 ? v : getViewport();
                this.resize(view.width, view.height);
            }),
        );
        this.registerEventListener(window, 'settingsChanged', (p) => this.handleSettingsChanged(p));
        this.registerEventListener(window, 'gameOver', () => {
            this.world?.resetSession();
            // The erg goes still (not a reaction to play: it falls whatever the effects setting).
            this.world?.endRun();
            this.scheduleLayoutReads();
        });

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

    applyReactionSettings(payload) {
        const mq = this.reducedMotionQuery
            || (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
                ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
        this.reducedMotion = boolSetting(readSetting(payload, 'reducedMotion'), false) || mq?.matches === true;
        this.comboEffects = boolSetting(readSetting(payload, 'backgroundComboEffects'), true);
        this.lockRipple = boolSetting(readSetting(payload, 'pieceLockRipple'), true);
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

    // ── layout: the post's calm zones follow the live board/HUD ─────────────────

    /**
     * No polling and no observers (a ResizeObserver plus a 1 s DOM poll cost ~30 % of the frames
     * in the theme perf lane): the board/HUD rects are re-read inside the frame loop, on frame
     * time, at 0 s, +0.5 s and +1.5 s after a trigger — scene build, resize, resume, the mode
     * manager's modeStarted/modeActivated/modeStopped, game over. One more read on the
     * first lock catches a late board reveal. Never read in the event handler itself.
     */
    scheduleLayoutReads() {
        this.layout.checkedLock = false;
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
        // Once the board is gone the last rects stay, so the eased strength fades them out.
        if (rects) ls.applied = rects;
        ls.live = Boolean(rects);
        // The worm breaches anywhere in the erg that the boards and the HUD leave in view.
        this.world?.setKeepOutRects(rects ? [...rects.cards, rects.hud] : []);
    }

    /** The mode manager may appear after the first build (boot prewarm); subscribe once it does. */
    ensureModeManagerListeners() {
        const manager = typeof window !== 'undefined' ? window.serenityBlocks?.gameModeManager : null;
        if (!manager?.on || manager === this.modeManager) return;
        this.modeManager = manager;
        const relayout = () => this.scheduleLayoutReads();
        this.eventUnsubscribers.push(
            manager.on('modeStarted', () => {
                this.world?.onSessionStart();
                relayout();
            }),
            manager.on('modeActivated', relayout),
            manager.on('modeStopped', () => {
                this.world?.resetSession();
                relayout();
            }),
        );
    }

    /** Per frame: ease the calm zones in while a board is on screen, out when it leaves. */
    easeCalmZones(dt) {
        if (!this.post) return;
        const ls = this.layout;
        ls.strength += ((ls.live ? 1 : 0) - ls.strength) * approach(3, dt);
        if (!this._calmRects) this._calmRects = [];
        const list = this._calmRects;
        list.length = 0;
        if (ls.applied) {
            for (let i = 0; i < ls.applied.cards.length; i++) list.push(ls.applied.cards[i]);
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
        this.camera.fov = restVerticalFov(w / h);
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(pixelRatio);
        this.renderer.setSize(w, h, false);
        this.renderer.getDrawingBufferSize(this.bufferSize);
        this.world?.setViewport(this.bufferSize.y, this.camera);
        this.post?.setSize(w, h, this.bufferSize.x, this.bufferSize.y);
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
            world.setViewport(this.bufferSize.y, camera);
            const { w, h } = this.appliedSize || { w: window.innerWidth, h: window.innerHeight };
            this.post?.setSize(w, h, this.bufferSize.x, this.bufferSize.y);
        }

        const sim = this.buildSim(delta);
        world.updateCamera(camera, sim);
        world.update(sim, camera);
        this.processLayoutReads();
        this.easeCalmZones(wall);

        if (this.post) {
            const sun = world.getSunScreen();
            const p = this._post;
            p.time = this.time;
            p.sunUV = sun;
            p.sunVis = sun.visible;
            p.horizonY = sun.horizonY;
            p.flash = world.flash;
            p.bloomBoost = world.bloomBoost;
            p.exposure = world.exposure;
            this.post.update(p);
            this.post.render();
        } else if (this.passThrough) {
            this.passThrough.render();
        } else {
            renderer.render(this.scene, camera);
        }
    }

    // ── lifecycle hooks ─────────────────────────────────────────────────────────

    async whenCriticalReady() {
        return !!(this.world && this.renderer && this.scene && this.camera);
    }

    /** No parked drawables: every pool is always visible with zero-size dormant slots. */
    getWarmupRoots() {
        return [];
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
            terrain: this.world?.terrain?.stats ?? null,
            worm: this.world?.director?.state?.slots?.some((slot) => slot.show) ? 'breaching' : 'below',
            reducedMotion: this.reducedMotion,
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
