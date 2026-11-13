/**
 * Abyme — the board inside the board. The player's board is carved in black stone at every
 * scale at once: every cell's face carries a whole board 1/24 the size, and the board itself is
 * carved on a cell of a board 24 times larger. The camera falls for ever into one keystone
 * cell; each larger scale replays the board's changes a beat later and slower (bigger is
 * older), and a four-line clear plunges the camera one whole scale deeper.
 *
 * Both backends render the artwork proven in the playground (abyme-world.js, abyme-post.js):
 * one fullscreen trace, its post and dynamic resolution. This owner handles generation-safe
 * startup, gameplay events (staged by abyme-director.js), layout reads, sizing, dynamic
 * resolution and disposal.
 */
import * as THREE from 'three/webgpu';
import { BaseTheme } from '../base-theme.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { registerGpuSurface } from '../../utils/gpu-loss-coordinator.js';
import { getViewport } from '../../utils/viewport.js';
import { calmRectsOf, readLayoutRects } from './abyme-board-rects.js';
import { AbymeDirector } from './abyme-director.js';
import { AbymePost } from './abyme-post.js';
import { QUALITY_PRESETS, normalizeAbymeQuality } from './abyme-quality.js';
import { ResolutionController } from './abyme-resolution.js';
import { ABYME_TETROMINOS } from './abyme-tetrominos.js';
import { AbymeWorld } from './abyme-world.js';

export { QUALITY_PRESETS } from './abyme-quality.js';

const LOG_PREFIX = '[Abyme]';
/** The stone's own black: the renderer's clear colour and the container's CSS background. */
const CLEAR_COLOR = 0x020203;
const INIT_TIMEOUT_MS = 5500;
const MAX_DELTA_S = 0.05;
/** Cards settle over a few frames after a layout change; re-read them at these delays. */
const LAYOUT_READ_DELAYS_S = [0, 0.6, 1.8];
/** Seconds between GPU render-time samples for dynamic resolution. */
const GPU_SAMPLE_INTERVAL_S = 1 / 15;
/** How fast the calm boxes round the cards fade in and out (per second). */
const CALM_RATE = 3;
/** Modes whose board the world's model can follow: a new run empties the carved board. */
const CARVED_MODES = new Set(['single', 'local-multiplayer', 'online-multiplayer', 'odyssey', 'stillfall']);
/** Meditation has no board: a new run there brings the old finished stack back if the well is empty. */
const MEDITATION_MODE = 'serenity';

function searchParams() {
    return new URLSearchParams(typeof window === 'undefined' ? '' : window.location?.search || '');
}

function enabledParam(params, ...keys) {
    return keys.some((key) => params.has(key)
        && ['', '1', 'true', 'yes', 'on'].includes((params.get(key) || '').toLowerCase()));
}

function eventDetail(payload) {
    return payload?.detail ?? payload;
}

/**
 * The frame rate dynamic resolution holds the theme to: the player's target, but never more
 * than the display can show — on a 50 Hz panel a 60 fps target would read as late for ever.
 */
function targetFrameRate() {
    const settings = typeof window === 'undefined' ? null : window.settings;
    const configured = Number(settings?.targetFrameRate) || 60;
    const refresh = typeof window === 'undefined' ? NaN
        : Number(window.serenityBlocks?.frameRateController?.monitorRefreshRate);
    return Math.max(30, Math.min(configured, refresh > 0 ? refresh : configured));
}

export default class AbymeTheme extends BaseTheme {
    constructor() {
        super('abyme');
        this.resourceProfile = 'heavy-gpu';
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.world = null;
        this.post = null;
        this.director = null;
        this.timer = null;
        this.time = 0;
        /** The game's level (LEVEL_UP's payload): each is one mood of the stone forward. */
        this.level = 1;
        this.qualityPresets = QUALITY_PRESETS;
        this.quality = 'High';
        this.currentQuality = 'High';
        this.qualityPreset = QUALITY_PRESETS.High;
        this.pendingQuality = null;
        this.pointer = { x: 0, y: 0 };
        this.isWebGPU = false;
        this.usesNodeMaterials = false;
        this.forceWebGL = false;
        this.runtimeGeneration = 0;
        this.animationLoopStarted = false;
        this.animationFrameId = null;
        this.eventUnsubscribers = [];
        this.gpuSurfaceUnregister = null;
        this.gpuRecoveryAttempted = false;
        this.rebuildQueued = false;
        this.rebuildPending = false;
        this.appliedSize = null;
        this.drawingBuffer = new THREE.Vector2();
        this.layoutReads = [];
        /** The boxes the post calms (cards, then the HUD), and how calm it is now (0..1). */
        this.calm = { rects: [], live: false, strength: 0 };
        this.modeManager = null;
        this.reducedMotionQuery = null;
        this.resolution = new ResolutionController();
        this.gpuTiming = { enabled: false, pending: false, nextSampleAt: 0 };
        /** Animation frames the browser delivered since the last one this theme drew. */
        this.framesSinceDraw = 0;
    }

    getTetrominoConfig() {
        return ABYME_TETROMINOS;
    }

    usesMrtScenePass() {
        return false;
    }

    /** One fullscreen trace, always drawn: nothing is parked for an event to wake. */
    getWarmupRoots() {
        return [];
    }

    /** The tier the player chose; `Minimum` is the legacy label for the cheapest one. */
    getGraphicsQuality() {
        const settings = typeof window === 'undefined' ? null : window.settings;
        return normalizeAbymeQuality(settings?.effectQuality || settings?.graphicsQuality);
    }

    applyQualityPreset(quality) {
        this.quality = normalizeAbymeQuality(quality);
        this.currentQuality = this.quality;
        this.qualityPreset = QUALITY_PRESETS[this.quality];
    }

    async createScene(ownerGeneration = this.lifecycleGeneration) {
        const container = document.getElementById('abyme-theme');
        if (!container) throw new Error(`${LOG_PREFIX} Theme container not found.`);
        this.disposeRuntime();
        const runtimeGeneration = ++this.runtimeGeneration;
        const current = () => runtimeGeneration === this.runtimeGeneration
            && ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        this.applyQualityPreset(this.pendingQuality ?? this.getGraphicsQuality());
        this.pendingQuality = null;

        const renderer = await this.createRenderer(ownerGeneration);
        if (!renderer) return;
        if (!current()) {
            this.disposeRenderer(renderer, { nullInstance: false });
            return;
        }
        this.renderer = renderer;
        this.usesNodeMaterials = renderer.isWebGPURenderer === true;
        this.isWebGPU = renderer.backend?.isWebGPUBackend === true;
        renderer.setClearColor(CLEAR_COLOR, 1);
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.setAttribute('aria-hidden', 'true');
        renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        // The registry's static container is never registered for removal.
        container.appendChild(renderer.domElement);
        this.setupGpuResilience();
        this.setupGpuTiming();
        try {
            this.buildScene();
            const { width, height } = getViewport();
            this.resize(width, height);
            this.setupEventListeners();
            this.time = this.takeRestartTime(0);
            // A rebuild carries the level on too (BaseTheme.applyRestartRun): the same mood.
            const carried = Number(this.restartRun?.level);
            this.level = Number.isFinite(carried) ? Math.max(1, Math.round(carried)) : this.level;
            this.director.level = this.level;
            this.world.setLevel(this.level, { silent: true });
            this.update(0);
            this.timer = new THREE.Timer();
            this.timer.connect(document);
            this.timer.reset();
            if (enabledParam(searchParams(), 'themeValidation')) window.__ABYME_THEME__ = this;
            if (!this.isPaused && current()) this.startAnimation();
        } catch (error) {
            if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
            throw error;
        }
    }

    async createRenderer(ownerGeneration) {
        const forceWebGL = this.forceWebGL || enabledParam(searchParams(), 'forceWebGL', 'abymeForceWebGL');
        const current = () => ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        const attempt = (force) => this.initializeRendererCandidate(new THREE.WebGPURenderer({
            // Every edge in the picture is traced analytically in one fullscreen material, so
            // multisampling would only multiply the cost of the march.
            antialias: false,
            alpha: false,
            forceWebGL: force,
            powerPreference: 'high-performance',
        }), {
            timeoutMs: INIT_TIMEOUT_MS,
            label: `Abyme ${force ? 'WebGL2' : 'WebGPU'} renderer init`,
            ownerGeneration,
        });
        if (!forceWebGL && typeof navigator !== 'undefined' && navigator.gpu) {
            try {
                return await attempt(false);
            } catch (error) {
                if (!current()) return null;
                console.warn(`${LOG_PREFIX} WebGPU initialization failed; trying node WebGL2.`, error);
            }
        }
        if (!current()) return null;
        try {
            return await attempt(true);
        } catch (error) {
            if (!current()) return null;
            throw new Error('Abyme could not initialize WebGPU or WebGL2.', { cause: error });
        }
    }

    buildScene() {
        this.scene = new THREE.Scene();
        // The world drives the camera (pose, field of view, the dive) every frame.
        this.camera = new THREE.PerspectiveCamera(52, 1, 0.001, 100);
        this.world = new AbymeWorld({ scene: this.scene, camera: this.camera, quality: this.quality });
        this.post = new AbymePost({
            renderer: this.renderer,
            scene: this.scene,
            camera: this.camera,
            preset: this.world.preset,
        });
        this.director = new AbymeDirector();
        this.calm = { rects: [], live: false, strength: 0 };
        this.resolution = new ResolutionController({
            minScale: this.qualityPreset.minScale,
            targetFps: targetFrameRate(),
            enabled: !enabledParam(searchParams(), 'abymeNoDrs', 'abymeNoDRS'),
        });
        this.applyMotionPreference();
    }

    getDiagnostics() {
        return {
            quality: this.quality,
            backend: this.isWebGPU ? 'WebGPU' : 'WebGL2',
            level: this.level,
            resolution: this.resolution.getDiagnostics(),
            director: this.director?.getDiagnostics() ?? null,
            world: this.world?.getDiagnostics() ?? null,
            post: this.post?.getDiagnostics() ?? null,
        };
    }

    setupGpuResilience() {
        const { renderer } = this;
        this.setupRendererResilience(renderer, {
            webgpuDevice: this.isWebGPU ? renderer.backend?.device : null,
        });
        this.gpuSurfaceUnregister?.();
        this.gpuSurfaceUnregister = null;
        if (!this.isWebGPU) return;
        this.gpuSurfaceUnregister = registerGpuSurface(this.name, {
            recover: async () => {
                if (this.gpuRecoveryAttempted) throw new Error('Abyme WebGPU recovery already attempted.');
                this.gpuRecoveryAttempted = true;
                this.forceWebGL = true;
                if (this.isActive) {
                    await this.start(this.webglRenderer, {
                        assetManager: this.assetManager,
                        audioManager: this.audioManager,
                        onRuntimeFailure: this.onRuntimeFailure,
                    });
                }
            },
        });
    }

    /** Measured render time steers dynamic resolution wherever the backend can report it. */
    setupGpuTiming() {
        this.gpuTiming = { enabled: false, pending: false, nextSampleAt: 0 };
        const { renderer } = this;
        if (!this.isWebGPU || !renderer?.backend || enabledParam(searchParams(), 'abymeNoGpuDrs')) return;
        if (renderer.hasFeature?.('timestamp-query') !== true) return;
        renderer.backend.trackTimestamp = true;
        this.gpuTiming.enabled = true;
    }

    /** Sample the last frame's GPU render time; a late answer never reaches a newer runtime. */
    sampleGpuTiming() {
        const timing = this.gpuTiming;
        const { renderer } = this;
        if (!timing.enabled || timing.pending || this.time < timing.nextSampleAt) return;
        if (!renderer?.backend?.trackTimestamp || typeof renderer.resolveTimestampsAsync !== 'function') return;
        timing.nextSampleAt = this.time + GPU_SAMPLE_INTERVAL_S;
        const generation = this.runtimeGeneration;
        const { resolution } = this;
        const owned = () => generation === this.runtimeGeneration && renderer === this.renderer
            && timing === this.gpuTiming && this.isActive && !this.cleanupComplete;
        let query;
        try {
            query = renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER);
        } catch {
            return;
        }
        timing.pending = true;
        Promise.resolve(query).then((duration) => {
            if (!owned()) return;
            timing.pending = false;
            if (typeof duration === 'number') resolution.noteGpuTime(duration, this.time);
        }).catch(() => {
            if (owned()) timing.pending = false;
        });
    }

    effectsAllowed() {
        return this.isActive && !this.isPaused && !this.cleanupComplete && Boolean(this.world && this.director)
            && (typeof window === 'undefined' || window.settings?.backgroundComboEffects !== false);
    }

    /**
     * A level moves the stone one mood on whatever the settings (they gate reactions, not the
     * look); the light that comes with it is a reaction, so without reactions it moves quietly.
     */
    onLevelUp(payload) {
        if (!this.isActive || !this.director) return;
        this.director.onLevelUp(payload, !this.effectsAllowed());
        this.level = this.director.level;
    }

    setupEventListeners() {
        this.teardownEventListeners();
        const whenAllowed = (handler) => (payload) => {
            if (this.effectsAllowed()) handler(eventDetail(payload));
        };
        this.eventUnsubscribers.push(
            eventBus.on(EVENTS.HARD_DROP, whenAllowed((payload) => this.director.onHardDrop(payload))),
            eventBus.on(EVENTS.PIECE_LOCK, (payload) => this.onPieceLock(eventDetail(payload))),
            eventBus.on(EVENTS.LINE_CLEAR, whenAllowed((payload) => this.director.onLineClear(payload))),
            eventBus.on(EVENTS.COMBO, whenAllowed((payload) => this.director.onCascade(payload))),
            eventBus.on(EVENTS.TWIST, whenAllowed((payload) => this.director.onTwist(payload))),
            eventBus.on(EVENTS.B2B, whenAllowed((payload) => this.director.onBackToBack(payload))),
            eventBus.on(EVENTS.PERFECT_CLEAR, whenAllowed((payload) => this.director.onPerfectClear(payload))),
            eventBus.on(EVENTS.LEVEL_UP, (payload) => this.onLevelUp(eventDetail(payload))),
            eventBus.on(EVENTS.VIEWPORT_RESIZED, (view) => this.resize(view?.width, view?.height)),
            eventBus.on(EVENTS.SETTINGS_CHANGED, (payload) => this.handleSettingsChanged(payload)),
        );
        this.registerEventListener(window, 'settingsChanged', (payload) => this.handleSettingsChanged(payload));
        this.registerEventListener(window, 'gameOver', () => this.onGameOver());
        this.registerEventListener(window, 'pointermove', (event) => {
            if (!this.isActive || this.isPaused || event.pointerType === 'touch') return;
            this.pointer.x = THREE.MathUtils.clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1);
            this.pointer.y = THREE.MathUtils.clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1);
        }, { passive: true });
        this.reducedMotionQuery = typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        if (typeof this.reducedMotionQuery?.addEventListener === 'function') {
            this.registerEventListener(this.reducedMotionQuery, 'change', () => this.applyMotionPreference());
        }
        // The scene was built before this query existed; apply what it says now.
        this.applyMotionPreference();
        this.ensureModeManagerListeners();
    }

    /** The mode manager may appear after the first build (boot prewarm); subscribe once it does. */
    ensureModeManagerListeners() {
        const manager = typeof window !== 'undefined' ? window.serenityBlocks?.gameModeManager : null;
        if (!manager?.on || manager === this.modeManager) return;
        this.modeManager = manager;
        this.eventUnsubscribers.push(
            manager.on('modeStarted', (event) => this.onRunStarted(event)),
            manager.on('modeActivated', () => this.scheduleLayoutReads()),
            manager.on('modeStopped', () => {
                this.director?.calm();
                this.scheduleLayoutReads();
            }),
        );
    }

    /**
     * A new run: the chains and the board's owner start afresh. Where the run has a board the
     * model can follow, the board empties (its emptiness rolls outward through the scales).
     * Meditation has no board at all, so an emptied well rises back into the old finished stack
     * (a no-op when a board is shown). Infinity's tower is a board the world cannot carve, so
     * there the world keeps the board it shows rather than an empty well for the run.
     */
    onRunStarted(event) {
        if (!this.isActive || !this.world || !this.director) return;
        this.director.reset();
        const modeId = event?.modeId;
        if (CARVED_MODES.has(modeId)) this.world.resetBoard();
        else if (modeId === MEDITATION_MODE) this.world.restoreAncient();
        this.scheduleLayoutReads();
    }

    /** Game over (single player, Infinity): the chains end and the world steps back a scale. */
    onGameOver() {
        if (!this.isActive || !this.world || !this.director) return;
        this.director.calm();
        if (this.effectsAllowed()) this.world.gameOver();
        this.scheduleLayoutReads();
    }

    teardownEventListeners() {
        this.clearEventUnsubscribers();
        this.clearTrackedResources();
        this.modeManager = null;
        this.reducedMotionQuery = null;
    }

    applyMotionPreference() {
        const reduced = this.reducedMotionQuery?.matches === true
            || (typeof window !== 'undefined' && window.settings?.reducedMotion === true);
        this.world?.setReducedMotion(reduced);
    }

    /** `pieceLockRipple` quiets the landing; the piece is still carved, so the board stays true. */
    onPieceLock(payload) {
        if (!this.effectsAllowed()) return;
        const visible = typeof window === 'undefined' || window.settings?.pieceLockRipple !== false;
        this.director.onPieceLock(payload, visible);
    }

    handleSettingsChanged(payload) {
        if (!this.isActive || !this.renderer) return;
        const detail = eventDetail(payload) || {};
        const quality = detail.type === 'effectQuality' ? detail.value
            : detail.effectQuality ?? detail.settings?.effectQuality ?? detail.changed?.effectQuality;
        if (quality !== undefined && normalizeAbymeQuality(quality) !== this.quality) {
            this.pendingQuality = normalizeAbymeQuality(quality);
            this.queueRebuild();
            return;
        }
        if (typeof window !== 'undefined' && window.settings?.backgroundComboEffects === false) {
            this.director?.calm();
        }
        this.applyMotionPreference();
        this.resolution.setTargetFps(targetFrameRate());
        // renderScale = pixel ratio only. resize() compares the ratio, so only a real change
        // resizes: every save carries all the settings, and a forced resize set the canvas's
        // size again out of the frame loop.
        if (detail.type === 'renderScale' || detail.renderScale !== undefined
            || detail.settings?.renderScale !== undefined || detail.changed?.renderScale !== undefined) {
            const generation = this.runtimeGeneration;
            queueMicrotask(() => {
                if (!this.isActive || generation !== this.runtimeGeneration) return;
                const { width, height } = getViewport();
                this.resize(width, height);
            });
        }
    }

    queueRebuild() {
        if (this.rebuildQueued) return;
        this.rebuildQueued = true;
        const generation = this.runtimeGeneration;
        queueMicrotask(() => {
            this.rebuildQueued = false;
            if (!this.isActive || generation !== this.runtimeGeneration) return;
            if (this.isPaused) {
                this.rebuildPending = true;
                return;
            }
            this.start(this.webglRenderer, {
                assetManager: this.assetManager,
                audioManager: this.audioManager,
                onRuntimeFailure: this.onRuntimeFailure,
            }).catch((error) => this.onRuntimeFailure?.(error));
        });
    }

    /** The device-pixel ratio in force: the tier's cap, scaled by dynamic resolution. */
    getPixelRatio() {
        const base = this.getEffectivePixelRatio(this.qualityPreset.pixelRatio);
        return Math.max(0.25, Math.round(base * this.resolution.scale * 100) / 100);
    }

    resize(width, height) {
        if (!this.renderer || !this.camera || !this.world) return;
        const view = width > 0 && height > 0 ? { width, height } : getViewport();
        if (!(view.width > 0) || !(view.height > 0)) return;
        const dpr = this.getPixelRatio();
        if (this.appliedSize?.width === view.width && this.appliedSize?.height === view.height
            && this.appliedSize?.dpr === dpr) return;
        const layoutChanged = this.appliedSize?.width !== view.width || this.appliedSize?.height !== view.height;
        this.appliedSize = { width: view.width, height: view.height, dpr };
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(view.width, view.height);
        this.world.prepareCamera(view.width / view.height);
        this.renderer.getDrawingBufferSize(this.drawingBuffer);
        this.world.setViewport(this.drawingBuffer.x, this.drawingBuffer.y);
        this.post?.setSize(view.width, view.height);
        this.director?.setViewport(view.width, view.height);
        if (layoutChanged) this.scheduleLayoutReads();
    }

    /** Queue layout reads on simulation time; the frame loop performs them. */
    scheduleLayoutReads() {
        this.layoutReads = LAYOUT_READ_DELAYS_S.map((delay) => this.time + delay);
    }

    /** Where the cards and the HUD are: the world frames round them, the post calms them. */
    readLayout() {
        if (!this.world) return;
        const layout = readLayoutRects();
        this.world.setLayout(layout);
        // A layout that went away keeps its boxes while the calm fades out.
        if (layout) this.calm.rects = calmRectsOf(layout);
        this.calm.live = layout !== null;
    }

    /** Ease the calm toward the layout's presence and hand the boxes to the post. */
    easeCalm(dt) {
        const target = this.calm.live ? 1 : 0;
        this.calm.strength += (target - this.calm.strength) * (1 - Math.exp(-CALM_RATE * dt));
        if (Math.abs(target - this.calm.strength) < 1e-3) this.calm.strength = target;
        this.post?.setCalmRects(this.calm.rects, this.calm.strength);
    }

    update(delta) {
        if (!this.world) return;
        const dt = Math.max(0, Math.min(MAX_DELTA_S, Number.isFinite(delta) ? delta : 0));
        this.time += dt;
        if (this.layoutReads.length > 0 && this.time >= this.layoutReads[0]) {
            this.layoutReads.shift();
            this.readLayout();
        }
        // The load reading is the browser's own cadence: under a frame-rate cap this theme
        // draws on only some animation frames, and its own spacing would read as lateness.
        const cadence = dt / Math.max(1, this.framesSinceDraw);
        this.framesSinceDraw = 0;
        if (this.resolution.update(dt, this.time, cadence)) {
            this.appliedSize = { ...this.appliedSize, dpr: -1 };
            const { width, height } = getViewport();
            this.resize(width, height);
        }
        try {
            this.director?.flush(this.world);
        } catch (error) {
            // Staged events are delivered once; the frame still draws.
            console.warn(`${LOG_PREFIX} A gameplay cue failed.`, error);
        }
        this.world.setPointer(this.pointer.x, this.pointer.y);
        this.world.update(this.time, dt);
        this.post?.update(this.world.getPostState());
        this.easeCalm(dt);
    }

    renderFrame() {
        if (!this.renderer || !this.scene || !this.camera || !this.world) return;
        if (this.post) this.post.render();
        else this.renderer.render(this.scene, this.camera);
    }

    startAnimation() {
        if (this.animationLoopStarted || !this.isActive || this.isPaused || !this.timer) return;
        this.animationLoopStarted = true;
        this.timer.reset();
        const generation = this.runtimeGeneration;
        const animate = (timestamp) => {
            if (generation !== this.runtimeGeneration || !this.isActive || this.isPaused) return;
            this.animationFrameId = requestAnimationFrame(animate);
            this.registerAnimation(this.animationFrameId);
            this.framesSinceDraw += 1;
            if (!this.shouldRenderFrame() || document.hidden === true) {
                // FPS skips accumulate elapsed time; a hidden/paused surface does not.
                if (document.hidden === true || window.isRenderingPaused) {
                    this.timer.reset();
                    this.framesSinceDraw = 0;
                }
                return;
            }
            this.timer.update(timestamp);
            this.update(this.timer.getDelta());
            this.renderFrame();
            this.sampleGpuTiming();
        };
        this.animationFrameId = requestAnimationFrame(animate);
        this.registerAnimation(this.animationFrameId);
    }

    pause() {
        const paused = super.pause();
        if (paused) this.timer?.reset();
        return paused;
    }

    resume() {
        if (!this.renderer || !this.scene || !this.world) return false;
        const resumed = super.resume();
        if (resumed) {
            this.timer?.reset();
            this.ensureModeManagerListeners();
            const { width, height } = getViewport();
            this.resize(width, height);
            this.scheduleLayoutReads();
            this.startAnimation();
        }
        return resumed;
    }

    disposeRuntime() {
        this.runtimeGeneration += 1;
        this.cancelAnimationFrames();
        this.animationLoopStarted = false;
        this.teardownEventListeners();
        this.removeRendererResilience();
        this.gpuSurfaceUnregister?.();
        this.gpuSurfaceUnregister = null;
        // Quiesce timestamp sampling before the backend goes away.
        this.gpuTiming = { enabled: false, pending: false, nextSampleAt: 0 };
        if (this.renderer?.backend) this.renderer.backend.trackTimestamp = false;
        const release = (label, value) => {
            try {
                value?.dispose?.();
            } catch (error) {
                console.warn(`${LOG_PREFIX} ${label} disposal failed.`, error);
            }
        };
        release('Post', this.post);
        this.post = null;
        release('World', this.world);
        this.world = null;
        this.director = null;
        release('Timer', this.timer);
        this.timer = null;
        this.scene?.clear();
        this.scene = null;
        this.camera = null;
        if (this.renderer) this.disposeRenderer(this.renderer);
        this.isWebGPU = false;
        this.usesNodeMaterials = false;
        this.appliedSize = null;
        this.layoutReads = [];
        this.calm = { rects: [], live: false, strength: 0 };
        if (typeof window !== 'undefined' && window.__ABYME_THEME__ === this) delete window.__ABYME_THEME__;
    }

    releaseManagedGpuResources() {
        this.disposeRuntime();
        super.releaseManagedGpuResources();
    }

    stop() {
        super.stop();
        this.disposeRuntime();
    }

    /** Release everything this theme built; safe to call more than once. */
    dispose() {
        this.disposeRuntime();
    }

    cleanup() {
        if (this.cleanupComplete) return;
        try {
            this.dispose();
        } finally {
            // BaseTheme owns the terminal lifecycle contract; it runs even when this
            // theme's own disposal meets an already-lost renderer or scene resource.
            super.cleanup();
        }
    }
}
