/**
 * Fall — an enchanted autumn grove shared with the isolated playground.
 * The theme owns lifecycle, renderer, asset loading and gameplay subscriptions; FallWorld
 * owns the artwork (Blender-grown trees, living leaves, light and air) and FallReactions
 * owns bounded, seconds-based event envelopes. Both renderer backends use the same node
 * scene and RenderPipeline.
 */
import * as THREE from 'three/webgpu';
import { BaseTheme } from '../base-theme.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { registerGpuSurface } from '../../utils/gpu-loss-coordinator.js';
import { normalizeQuality } from '../../utils/quality.js';
import { getViewport } from '../../utils/viewport.js';
import { applyCameraBreath, prefersReducedMotion } from '../shared/camera-breath.js';
import { seededRandom } from '../../utils/helpers.js';
import { disposeFallAssets, loadFallAssets } from './fall-assets.js';
import { readFallBoardRect } from './fall-stage.js';
import { FALL_TETROMINOS } from './fall-tetrominos.js';
import { FallWorld } from './fall-world.js';
import { FALL_REDUCED_MOTION, FallReactions } from './fall-reactions.js';
import { FallPost } from './fall-post.js';
import { fallTier } from './fall-quality.js';
import { canvasAntialias, sceneSamples } from '../shared/scene-antialias.js';
import { warmParkedSoon } from '../shared/warm-hidden-drawables.js';
import { breathe, buildWorldBreathing } from '../shared/build-steps.js';

const INIT_TIMEOUT_MS = 5500;
const MAX_DELTA_S = 0.05;
const BOARD_POLL_S = 0.75;
const PIXEL_RATIO_CAP = Object.freeze({
    Extreme: 1.5, Ultra: 1.35, High: 1.25, Medium: 1, Low: 0.9, Minimal: 0.75,
});

// Kept only for historical preset readers; these numbers no longer describe the scene.
// What a tier really draws is set by FALL_TIERS in fall-quality.js and reported by
// world.getDiagnostics().
export const QUALITY_PRESETS = Object.freeze({
    Extreme: {
        leafCount: 4000, treeCount: 150, enablePost: true, enablePostProcessing: true,
    },
    Ultra: {
        leafCount: 3000, treeCount: 100, enablePost: true, enablePostProcessing: true,
    },
    High: {
        leafCount: 2000, treeCount: 80, enablePost: true, enablePostProcessing: true,
    },
    Medium: {
        leafCount: 1000, treeCount: 40, enablePost: true, enablePostProcessing: true,
    },
    Low: {
        leafCount: 500, treeCount: 20, enablePost: false, enablePostProcessing: false,
    },
    Minimal: {
        leafCount: 500, treeCount: 20, enablePost: false, enablePostProcessing: false,
    },
});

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

function settingUpdate(payload, key) {
    const detail = eventDetail(payload);
    if (!detail || typeof detail !== 'object') return { present: false };
    if (detail.type === key) {
        return { present: true, value: detail.value ?? detail[key] ?? detail.settings?.[key] };
    }
    for (const source of [detail, detail.changed, detail.settings]) {
        if (source && Object.prototype.hasOwnProperty.call(source, key)) {
            return { present: true, value: source[key] };
        }
    }
    return { present: false };
}

function enabledSetting(value, fallback = true) {
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['false', '0', 'off', 'no'].includes(normalized)) return false;
        if (['true', '1', 'on', 'yes'].includes(normalized)) return true;
    }
    return value !== false;
}

/** Accept the bus's canonical fields, historical aliases and DOM detail envelopes. */
export function readFallEventCount(payload, keys, fallback) {
    const detail = eventDetail(payload);
    const candidates = typeof detail === 'number' || typeof detail === 'string'
        ? [detail] : keys.map((key) => detail?.[key]);
    for (const value of candidates) {
        if (typeof value !== 'number' && typeof value !== 'string') continue;
        if (typeof value === 'string' && value.trim() === '') continue;
        const count = Number(value);
        if (Number.isFinite(count)) return Math.floor(count);
    }
    return fallback;
}

export default class FallTheme extends BaseTheme {
    constructor() {
        super('fall');
        this.resourceProfile = 'heavy-gpu';
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.world = null;
        this.reactions = null;
        this.post = null;
        this.assets = null;
        this.timer = null;
        this.time = 0;
        // The level the grove's light stands on (every level is one light on), and the seconds
        // of day lived: kept by the theme, so a world rebuilt for another quality tier, or this
        // theme coming back, picks the light up where the last world left it.
        this.level = 1;
        this.moodLived = 0;
        this.boardPoll = 0;
        this.quality = 'High';
        this.qualityPreset = QUALITY_PRESETS.High;
        this.pendingQuality = null;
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
        this.pointer = {
            x: 0, y: 0, sx: 0, sy: 0,
        };
        this.restPosition = new THREE.Vector3(0, 4, 18);
        this.restTarget = new THREE.Vector3(0, 4, -35);
        this.cameraDirection = new THREE.Vector3();
        this.reducedMotion = false;
        this.comboEffects = true;
        this.lockRipple = true;
        this.renderFailureReported = false;
    }

    getTetrominoConfig() {
        return FALL_TETROMINOS;
    }

    getWarmupRoots() {
        return this.world?.group ? [this.world.group] : [];
    }

    usesMrtScenePass() {
        return false;
    }

    getCurrentQualityLevel() {
        return normalizeQuality(typeof window === 'undefined' ? undefined
            : window.settings?.effectQuality || window.settings?.graphicsQuality);
    }

    applyQualityPreset(quality) {
        this.quality = normalizeQuality(quality);
        this.qualityPreset = QUALITY_PRESETS[this.quality];
    }

    async createScene(ownerGeneration = this.lifecycleGeneration) {
        const container = document.getElementById('fall-theme');
        if (!container) throw new Error('[Fall] Theme container not found.');
        this.disposeRuntime();
        const runtimeGeneration = ++this.runtimeGeneration;
        const current = () => runtimeGeneration === this.runtimeGeneration
            && ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        const initialSettingsQuality = this.getCurrentQualityLevel();
        this.applyQualityPreset(this.pendingQuality ?? initialSettingsQuality);
        this.pendingQuality = null;
        this.rebuildPending = false;
        this.renderFailureReported = false;
        this.pointer.x = 0;
        this.pointer.y = 0;
        this.pointer.sx = 0;
        this.pointer.sy = 0;

        const renderer = await this.createRenderer(ownerGeneration);
        if (!renderer) return;
        if (!current()) {
            this.disposeRenderer(renderer, { nullInstance: false });
            return;
        }
        // Settings listeners are detached while the replacement renderer starts.
        // Reconcile an intervening settings change before any artwork is built,
        // while retaining an explicit event target if global settings stayed put.
        let seenSettingsQuality = this.getCurrentQualityLevel();
        if (seenSettingsQuality !== initialSettingsQuality) this.applyQualityPreset(seenSettingsQuality);
        this.renderer = renderer;
        this.usesNodeMaterials = renderer.isWebGPURenderer === true;
        this.isWebGPU = renderer.backend?.isWebGPUBackend === true;
        renderer.setClearColor(0x121522, 1);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        // The grove is lit through one static shadow map of the low sun.
        renderer.shadowMap.enabled = true;
        renderer.domElement.setAttribute('aria-hidden', 'true');
        renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        // The registry's static container is never registered for removal.
        container.appendChild(renderer.domElement);
        this.setupGpuResilience();
        let assets = null;
        try {
            assets = await this.loadAssets(current);
        } catch (error) {
            if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
            throw error;
        }
        if (!assets || !current()) {
            // A newer start, stop or cleanup owns the theme now; this one keeps nothing.
            disposeFallAssets(assets);
            if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
            return;
        }
        this.assets = assets;
        // The same reconciliation again: the pack is the same for every tier, so a change
        // made while it loaded only has to pick the tier the grove is built at.
        const loadedSettingsQuality = this.getCurrentQualityLevel();
        if (loadedSettingsQuality !== seenSettingsQuality) {
            seenSettingsQuality = loadedSettingsQuality;
            this.applyQualityPreset(loadedSettingsQuality);
        }
        try {
            // The grove in steps (a stop meanwhile disposes it there and leaves nothing to build on).
            if (await this.buildScene(current) === false) return;
            const { width, height } = getViewport();
            this.resize(width, height);
            this.setupEventListeners();
            this.time = this.takeRestartTime(0);
            this.update(0);
            // The squirrel's warm frame in a task of its own, after the post's.
            await breathe();
            if (!current()) {
                if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
                return;
            }
            this.warmSquirrel();
            this.timer = new THREE.Timer();
            this.timer.connect(document);
            this.timer.reset();
            if (enabledParam(searchParams(), 'themeValidation')) window.__FALL__ = this;
            if (!this.isPaused && current()) this.startAnimation();
        } catch (error) {
            if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
            throw error;
        }
    }

    async createRenderer(ownerGeneration) {
        const forceWebGL = this.forceWebGL || enabledParam(searchParams(), 'forceWebGL', 'fallForceWebGL');
        const current = () => ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        // The canvas is multisampled only where the scene is drawn to it (post off); under the post
        // stack it receives one full-screen quad (shared/scene-antialias.js canvasAntialias).
        const attempt = (force) => this.initializeRendererCandidate(new THREE.WebGPURenderer({
            antialias: canvasAntialias(this.getAntialiasEnabled(), !fallTier(this.quality).post),
            alpha: false,
            forceWebGL: force,
            powerPreference: 'high-performance',
        }), {
            timeoutMs: INIT_TIMEOUT_MS,
            label: `Fall ${force ? 'WebGL2' : 'WebGPU'} renderer init`,
            ownerGeneration,
        });
        if (!forceWebGL && typeof navigator !== 'undefined' && navigator.gpu) {
            try {
                return await attempt(false);
            } catch (error) {
                if (!current()) return null;
                console.warn('[Fall] WebGPU initialization failed; trying node WebGL2.', error);
            }
        }
        if (!current()) return null;
        try {
            return await attempt(true);
        } catch (error) {
            if (!current()) return null;
            throw new Error('Fall could not initialize WebGPU or WebGL2.', { cause: error });
        }
    }

    /** Trees, sprays and sprites authored in Blender; see fall-assets.js. */
    loadAssets(isCurrent = () => true) {
        return loadFallAssets({ isCurrent });
    }

    /**
     * Build the grove and its post. Called by a start with its `current` check, the grove builds
     * in steps with a breath between them and the post in a task after them, resolving false when
     * the start stopped meanwhile (the world disposed, nothing kept); called without one, all at
     * once.
     */
    buildScene(current = null) {
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 240);
        this.camera.position.set(0, 4, 18);
        this.camera.lookAt(0, 4, -35);
        const rawSeed = searchParams().get('fallSeed');
        const seed = rawSeed === null || rawSeed === '' ? 271 : Number(rawSeed);
        const rng = seededRandom(Number.isFinite(seed) ? seed : 271);
        this.reactions = new FallReactions({ quality: this.quality, rng });
        // The scene pass's samples (4× MSAA from High up with the game's antialiasing on).
        const samples = sceneSamples(this.quality, this.getAntialiasEnabled());
        // The squirrel's day is its own every time the grove opens: a seed of the moment and an opening
        // drawn from it (?fallSquirrelSeed=<n> pins one for a capture).
        const rawSquirrel = searchParams().get('fallSquirrelSeed');
        const pinned = rawSquirrel === null || rawSquirrel === '' ? NaN : Number(rawSquirrel);
        const squirrelSeed = Number.isFinite(pinned) ? pinned : Math.floor(Math.random() * 0x7fffffff) + 1;
        const world = new FallWorld({
            scene: this.scene,
            camera: this.camera,
            quality: this.quality,
            rng,
            assets: this.assets,
            squirrelSeed,
            squirrelStart: 'visit',
        });
        if (!current) {
            // Keep ownership even if an art module throws halfway through its build.
            this.world = world;
            world.build();
            this.finishScene(samples);
            return undefined;
        }
        // Never a half-built this.world between the breaths; buildWorldBreathing disposes the
        // world itself when the start stops meanwhile or a part throws.
        return buildWorldBreathing(world, current).then(async (whole) => {
            if (!whole) return false;
            this.world = world;
            await breathe();
            if (!current()) return false;
            this.finishScene(samples);
            return true;
        });
    }

    /** What follows a whole grove: its day and the post over it. */
    finishScene(samples) {
        // The day goes on where the last world left it: its level, and its light's clock (less the
        // clock a restart carries, which the world counts again).
        this.world.setLevel?.(this.level || 1, { silent: true });
        this.world.moodStart = Math.max(0, (this.moodLived || 0) - this.takeRestartTime(0));
        // FallPost retains the same artwork on both node backends.
        this.post = new FallPost({
            renderer: this.renderer,
            scene: this.scene,
            camera: this.camera,
            quality: this.quality,
            light: this.world.light,
            samples,
            antialias: this.getAntialiasEnabled(),
        });
        this.boardPoll = 0;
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
                if (this.gpuRecoveryAttempted) throw new Error('Fall WebGPU recovery already attempted.');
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

    effectsAllowed() {
        return this.isActive && !this.isPaused && !this.cleanupComplete
            && (typeof document === 'undefined' || document.hidden !== true)
            && (typeof window === 'undefined' || window.isRenderingPaused !== true)
            && this.comboEffects;
    }

    setupEventListeners() {
        this.teardownEventListeners();
        this.comboEffects = enabledSetting(window.settings?.backgroundComboEffects);
        this.lockRipple = enabledSetting(window.settings?.pieceLockRipple);
        this.eventUnsubscribers.push(
            eventBus.on(EVENTS.HARD_DROP, (payload) => this.onHardDrop(payload)),
            eventBus.on(EVENTS.PIECE_LOCK, (payload) => this.onPieceLock(payload)),
            eventBus.on(EVENTS.LINE_CLEAR, (payload) => this.onLineClear(payload)),
            eventBus.on(EVENTS.COMBO, (payload) => this.onCombo(payload)),
            eventBus.on(EVENTS.TWIST, (payload) => this.onFlourish('onTwist', payload)),
            eventBus.on(EVENTS.B2B, (payload) => this.onFlourish('onBackToBack', payload)),
            eventBus.on(EVENTS.PERFECT_CLEAR, (payload) => this.onFlourish('onPerfectClear', payload)),
            eventBus.on(EVENTS.LEVEL_UP, (payload) => this.onLevelUp(payload)),
            eventBus.on(EVENTS.VIEWPORT_RESIZED, (view) => this.resize(view?.width, view?.height)),
            eventBus.on(EVENTS.SETTINGS_CHANGED, (payload) => this.handleSettingsChanged(payload)),
        );
        this.registerEventListener(window, 'settingsChanged', (payload) => this.handleSettingsChanged(payload));
        this.registerEventListener(window, 'gameOver', () => {
            // The run's state ends whatever the settings say; the hush that goes with it is an effect.
            this.reactions?.onGameOver({ effects: this.effectsAllowed() });
            this.world?.onGameOver?.();
            // The run is over: the next begins at the first level, and so does the grove's light.
            this.setLevel(1);
        });
        this.registerEventListener(window, 'pointermove', (event) => {
            if (!this.isActive || this.isPaused || this.reducedMotion) return;
            if (event.pointerType && event.pointerType !== 'mouse') return;
            this.pointer.x = THREE.MathUtils.clamp((event.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
            this.pointer.y = THREE.MathUtils.clamp((event.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1);
        });
        // Settings > Reduce motion or the system preference, whichever is on, live.
        const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const updateMotion = (inGame = window.settings?.reducedMotion) => {
            this.reducedMotion = enabledSetting(inGame, false) || motionQuery?.matches === true;
            if (this.reducedMotion) {
                this.pointer.x = 0;
                this.pointer.y = 0;
                this.pointer.sx = 0;
                this.pointer.sy = 0;
            }
        };
        this.updateMotion = updateMotion;
        updateMotion();
        if (motionQuery?.addEventListener) {
            this.registerEventListener(motionQuery, 'change', () => updateMotion());
        }
    }

    teardownEventListeners() {
        this.clearEventUnsubscribers();
        // (The session listener went with them: the next build subscribes again.)
        this.modeManager = null;
        this.clearTrackedResources();
    }

    onHardDrop(payload) {
        if (!this.effectsAllowed() || !this.lockRipple) return;
        // The payload's piece is pooled and reset after this call: read it synchronously.
        this.reactions?.onHardDrop(eventDetail(payload));
    }

    onPieceLock(payload) {
        if (!this.effectsAllowed() || !this.lockRipple) return;
        this.reactions?.onPieceLock(eventDetail(payload));
    }

    /**
     * The level the grove's light stands on. The theme keeps it, so a world rebuilt for another
     * quality tier takes up the light the last one had reached.
     * @param {number} [level]
     */
    setLevel(level) {
        const wanted = Number(level);
        this.level = Number.isFinite(wanted) ? Math.max(1, Math.round(wanted)) : (this.level || 1) + 1;
        this.world?.setLevel?.(this.level);
    }

    /**
     * A level-up turns the grove one light on whatever the effects setting says: a slow change of
     * colour is the theme, not an effect. The flourish that goes with it is one, and keeps its gate.
     */
    onLevelUp(payload) {
        if (this.isActive && !this.cleanupComplete) this.setLevel(eventDetail(payload)?.level);
        this.onFlourish('onLevelUp', payload);
    }

    /** Twists, back-to-backs, perfect clears and level-ups share one gate. */
    onFlourish(method, payload) {
        if (!this.effectsAllowed()) return;
        this.reactions?.[method]?.(eventDetail(payload));
    }

    onLineClear(payload) {
        if (!this.effectsAllowed()) return;
        const count = readFallEventCount(payload, ['lineCount', 'count', 'lines'], 1);
        if (count <= 0) return;
        this.reactions?.onLineClear(Math.max(1, Math.min(4, count)), eventDetail(payload));
    }

    onCombo(payload) {
        if (!this.effectsAllowed()) return;
        const count = readFallEventCount(payload, ['comboCount', 'combo', 'count'], 0);
        this.reactions?.onCombo(Math.max(0, Math.min(32, count)), eventDetail(payload));
    }

    handleSettingsChanged(payload) {
        const motion = settingUpdate(payload, 'reducedMotion');
        if (motion.present) this.updateMotion?.(motion.value);
        if (!this.isActive || !this.renderer) return;
        const effects = settingUpdate(payload, 'backgroundComboEffects');
        if (effects.present) {
            this.comboEffects = enabledSetting(effects.value);
            if (!this.comboEffects) {
                this.reactions?.reset();
                this.world?.resetEffects?.();
            }
        }
        const lock = settingUpdate(payload, 'pieceLockRipple');
        if (lock.present) this.lockRipple = enabledSetting(lock.value);
        const quality = settingUpdate(payload, 'effectQuality');
        const legacyQuality = settingUpdate(payload, 'graphicsQuality');
        let requestedQuality = { present: false };
        if (quality.present) requestedQuality = quality;
        else if (window.settings?.effectQuality === undefined) requestedQuality = legacyQuality;
        if (requestedQuality.present
            && normalizeQuality(requestedQuality.value) !== (this.pendingQuality ?? this.quality)) {
            const nextQuality = normalizeQuality(requestedQuality.value);
            if (nextQuality === this.quality) {
                this.pendingQuality = null;
                this.rebuildPending = false;
            } else {
                this.pendingQuality = nextQuality;
                this.queueRebuild();
            }
            return;
        }
        // renderScale = pixel ratio only. resize() compares the ratio, so only a real change
        // resizes: every save carries all the settings, and a forced resize set the canvas's
        // size again out of the frame loop (black flashes as a theme picked in play came in).
        if (settingUpdate(payload, 'renderScale').present) {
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
            if (!this.isActive || generation !== this.runtimeGeneration
                || this.pendingQuality === null || this.pendingQuality === this.quality) return;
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

    resize(width, height) {
        if (!this.renderer || !this.camera) return;
        const view = width > 0 && height > 0 ? { width, height } : getViewport();
        if (!(view.width > 0) || !(view.height > 0)) return;
        const dpr = this.getEffectivePixelRatio(PIXEL_RATIO_CAP[this.quality]);
        if (this.appliedSize?.width === view.width && this.appliedSize?.height === view.height
            && this.appliedSize?.dpr === dpr) return;
        this.appliedSize = { width: view.width, height: view.height, dpr };
        this.camera.aspect = view.width / view.height;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(view.width, view.height);
        this.post?.setSize?.(view.width, view.height);
        this.world?.prepareCamera?.(this.camera.aspect);
        this.restPosition.copy(this.camera.position);
        this.camera.getWorldDirection(this.cameraDirection);
        this.restTarget.copy(this.camera.position).addScaledVector(this.cameraDirection, 60);
    }

    update(delta) {
        const dt = Math.max(0, Math.min(MAX_DELTA_S, Number.isFinite(delta) ? delta : 0));
        this.time += dt;
        // Reduced motion calms the grove's answers too, not only the camera: the breeze, the
        // storm, every throw and gust come gentler (FallReactions.motion).
        if (this.reactions) {
            this.reactions.motion = this.reducedMotion || prefersReducedMotion() ? FALL_REDUCED_MOTION : 1;
        }
        this.reactions?.update(dt);
        const frame = this.reactions?.getFrame();
        this.boardPoll -= dt;
        if (this.boardPoll <= 0) {
            // The board card can move (mode, resize, multiplayer); follow it cheaply.
            this.boardPoll = BOARD_POLL_S;
            this.world?.setBoard?.(readFallBoardRect());
            this.ensureSessionListener();
        }
        this.updateCamera(dt);
        this.world?.update(this.time, dt, frame);
        if (typeof this.world?.moodLived === 'function') this.moodLived = this.world.moodLived(this.time);
        this.post?.update?.({ ...frame, time: this.time, board: this.world?.stage?.board });
    }

    /**
     * A new run is a fresh start for the grove: nothing of the last run's chain is carried into it
     * (FallReactions.onSessionStart). The mode manager may appear after the theme's first build
     * (boot prewarm), so it is looked for with the board and subscribed to once.
     */
    ensureSessionListener() {
        const manager = typeof window !== 'undefined' ? window.serenityBlocks?.gameModeManager : null;
        if (!manager?.on || manager === this.modeManager) return;
        this.modeManager = manager;
        const off = manager.on('modeStarted', () => {
            if (!this.isActive || this.cleanupComplete) return;
            this.reactions?.onSessionStart({ effects: this.effectsAllowed() });
        });
        if (typeof off === 'function') this.eventUnsubscribers.push(off);
    }

    updateCamera(dt) {
        if (!this.camera) return;
        const blend = 1 - Math.exp(-dt * 3.2);
        this.pointer.sx += (this.pointer.x - this.pointer.sx) * blend;
        this.pointer.sy += (this.pointer.y - this.pointer.sy) * blend;
        const x = this.reducedMotion ? 0 : this.pointer.sx;
        const y = this.reducedMotion ? 0 : this.pointer.sy;
        this.camera.position.copy(this.restPosition);
        this.camera.position.x += x * 0.48;
        this.camera.position.y -= y * 0.22;
        this.camera.lookAt(this.restTarget.x + x * 0.2, this.restTarget.y - y * 0.08, this.restTarget.z);
        // The shared breath (shared/camera-breath.js) on top of the pointer lean: an eye-level
        // view out over the land, so it only turns. Off under reduced motion (system or Settings).
        applyCameraBreath(this.camera, this.time, {
            scale: this.reducedMotion || prefersReducedMotion() ? 0 : 1,
        });
    }

    /**
     * The squirrel stays out of sight until it first comes down a trunk, so nothing compiled its
     * pipelines while the theme was built: they compiled synchronously in the GPU process on the
     * frame it first showed (its plume hair 140-240 ms, with the game running;
     * docs/THEME_FLEET_240_2026-10.md §12). Draw it once, alone, in a task of its own just after the build,
     * with only the squirrel let past the switch's build budget (shared/warm-hidden-drawables.js).
     */
    warmSquirrel() {
        const squirrel = this.world?.squirrel;
        if (!squirrel?.group || !this.camera) return Promise.resolve(0);
        this.warming = warmParkedSoon(this, () => [squirrel.group, squirrel.shade], () => this.renderFrame());
        return this.warming;
    }

    renderFrame() {
        if (!this.renderer || !this.scene || !this.camera) return;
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
            if (!this.shouldRenderFrame() || document.hidden === true) {
                // FPS skips accumulate elapsed time; a hidden/paused surface does not.
                if (document.hidden === true || window.isRenderingPaused) this.timer.reset();
                return;
            }
            try {
                this.timer.update(timestamp);
                this.update(this.timer.getDelta());
                this.renderFrame();
            } catch (error) {
                this.pause();
                if (!this.renderFailureReported) {
                    this.renderFailureReported = true;
                    console.error('[Fall] Render failed.', error);
                    this.onRuntimeFailure?.(error);
                }
            }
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
            const { width, height } = getViewport();
            this.resize(width, height);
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
        const release = (label, value) => {
            try { value?.dispose?.(); } catch (error) { console.warn(`[Fall] ${label} disposal failed.`, error); }
        };
        release('Post', this.post);
        this.post = null;
        release('World', this.world);
        this.world = null;
        release('Assets', { dispose: () => disposeFallAssets(this.assets) });
        this.assets = null;
        this.reactions?.reset();
        release('Reactions', this.reactions);
        this.reactions = null;
        release('Timer', this.timer);
        this.timer = null;
        this.scene?.clear();
        this.scene = null;
        this.camera = null;
        if (this.renderer) this.disposeRenderer(this.renderer);
        this.isWebGPU = false;
        this.usesNodeMaterials = false;
        this.appliedSize = null;
        if (typeof window !== 'undefined' && window.__FALL__ === this) delete window.__FALL__;
    }

    releaseManagedGpuResources() {
        this.disposeRuntime();
        super.releaseManagedGpuResources();
    }

    stop() {
        super.stop();
        this.disposeRuntime();
    }

    cleanup() {
        if (this.cleanupComplete) return;
        this.stop();
        super.cleanup();
    }
}
