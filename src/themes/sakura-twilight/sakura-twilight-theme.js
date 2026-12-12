/**
 * Sakura Twilight — a moonlit cherry garden shared with the isolated playground.
 * The theme owns lifecycle, renderer, asset loading and gameplay subscriptions; SakuraWorld
 * owns the artwork (Blender-grown cherries over a mirror lake, lanterns, the mountain, the
 * petals) and SakuraReactions owns bounded, seconds-based event envelopes. Both renderer
 * backends use the same node scene and RenderPipeline.
 */
import * as THREE from 'three/webgpu';
import { BaseTheme } from '../base-theme.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { registerGpuSurface } from '../../utils/gpu-loss-coordinator.js';
import { normalizeQuality } from '../../utils/quality.js';
import { getViewport } from '../../utils/viewport.js';
import { applyCameraBreath, prefersReducedMotion } from '../shared/camera-breath.js';
import { seededRandom } from '../../utils/helpers.js';
import { disposeSakuraAssets, loadSakuraAssets } from './sakura-assets.js';
import { readSakuraBoardRect, readSakuraHudRect } from './sakura-stage.js';
import { SAKURA_TWILIGHT_TETROMINOS } from './sakura-twilight-tetrominos.js';
import { SakuraWorld } from './sakura-world.js';
import { SAKURA_CALM_MOTION, SakuraReactions } from './sakura-reactions.js';
import { SakuraPost } from './sakura-post.js';
import { buildWorldBreathing } from '../shared/build-steps.js';
import { sakuraTier } from './sakura-quality.js';
import { canvasAntialias, sceneSamples } from '../shared/scene-antialias.js';

const INIT_TIMEOUT_MS = 5500;
const MAX_DELTA_S = 0.05;
const BOARD_POLL_S = 0.75;
const DEFAULT_SEED = 271;
const PIXEL_RATIO_CAP = Object.freeze({
    Extreme: 1.5, Ultra: 1.35, High: 1.25, Medium: 1, Low: 0.9, Minimal: 0.75,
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
export function readSakuraEventCount(payload, keys, fallback) {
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

export default class SakuraTwilightTheme extends BaseTheme {
    constructor() {
        super('sakura-twilight');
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
        /** The run's level: every level is one hour of the night on (SakuraWorld.setLevel). */
        this.level = 1;
        this.boardPoll = 0;
        this.quality = 'High';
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
        this.restPosition = new THREE.Vector3(0, 4.3, 16);
        this.restTarget = new THREE.Vector3(0, 4.9, -40);
        this.cameraDirection = new THREE.Vector3();
        this.reducedMotion = false;
        this.comboEffects = true;
        this.lockRipple = true;
        this.renderFailureReported = false;
    }

    getTetrominoConfig() {
        return SAKURA_TWILIGHT_TETROMINOS;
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
    }

    async createScene(ownerGeneration = this.lifecycleGeneration) {
        const container = document.getElementById('sakura-twilight-theme');
        if (!container) throw new Error('[Sakura] Theme container not found.');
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
        renderer.setClearColor(0x0a0818, 1);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        // The garden is lit through one static shadow map of the low moon.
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
            disposeSakuraAssets(assets);
            if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
            return;
        }
        this.assets = assets;
        // The same reconciliation again: the pack is the same for every tier, so a change
        // made while it loaded only has to pick the tier the garden is built at.
        const loadedSettingsQuality = this.getCurrentQualityLevel();
        if (loadedSettingsQuality !== seenSettingsQuality) {
            seenSettingsQuality = loadedSettingsQuality;
            this.applyQualityPreset(loadedSettingsQuality);
        }
        try {
            // The world builds in steps with a breath between them (0.17 s of main thread in one
            // task otherwise): stopped meanwhile, this start keeps nothing.
            if (await this.buildScene(current) === false) {
                if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
                return;
            }
            const { width, height } = getViewport();
            this.resize(width, height);
            this.setupEventListeners();
            this.time = this.takeRestartTime(0);
            this.update(0);
            this.timer = new THREE.Timer();
            this.timer.connect(document);
            this.timer.reset();
            if (enabledParam(searchParams(), 'themeValidation')) window.__SAKURA__ = this;
            if (!this.isPaused && current()) this.startAnimation();
        } catch (error) {
            if (runtimeGeneration === this.runtimeGeneration) this.disposeRuntime();
            throw error;
        }
    }

    async createRenderer(ownerGeneration) {
        const forceWebGL = this.forceWebGL || enabledParam(searchParams(), 'forceWebGL', 'sakuraForceWebGL');
        const current = () => ownerGeneration === this.lifecycleGeneration && this.isActive && !this.cleanupComplete;
        // The canvas is multisampled only where the scene is drawn to it (post off); under the post
        // stack it receives one full-screen quad (shared/scene-antialias.js canvasAntialias).
        const attempt = (force) => this.initializeRendererCandidate(new THREE.WebGPURenderer({
            antialias: canvasAntialias(this.getAntialiasEnabled(), !sakuraTier(this.quality).post),
            alpha: false,
            forceWebGL: force,
            powerPreference: 'high-performance',
        }), {
            timeoutMs: INIT_TIMEOUT_MS,
            label: `Sakura Twilight ${force ? 'WebGL2' : 'WebGPU'} renderer init`,
            ownerGeneration,
        });
        if (!forceWebGL && typeof navigator !== 'undefined' && navigator.gpu) {
            try {
                return await attempt(false);
            } catch (error) {
                if (!current()) return null;
                console.warn('[Sakura] WebGPU initialization failed; trying node WebGL2.', error);
            }
        }
        if (!current()) return null;
        try {
            return await attempt(true);
        } catch (error) {
            if (!current()) return null;
            throw new Error('Sakura Twilight could not initialize WebGPU or WebGL2.', { cause: error });
        }
    }

    /** Trees, blossom, garden furniture and the mountain authored in Blender; see sakura-assets.js. */
    loadAssets(isCurrent = () => true) {
        return loadSakuraAssets({ isCurrent });
    }

    /**
     * The scene, the world (in steps: false when the start stopped meanwhile) and the post.
     * @param {() => boolean} [isCurrent]
     */
    async buildScene(isCurrent = () => true) {
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 4000);
        this.camera.position.copy(this.restPosition);
        this.camera.lookAt(this.restTarget);
        const rawSeed = searchParams().get('sakuraSeed');
        const seed = rawSeed === null || rawSeed === '' ? DEFAULT_SEED : Number(rawSeed);
        const rng = seededRandom(Number.isFinite(seed) ? seed : DEFAULT_SEED);
        this.reactions = new SakuraReactions({ quality: this.quality, rng });
        // The scene pass's samples (4× MSAA from High up with the game's antialiasing on).
        const samples = sceneSamples(this.quality, this.getAntialiasEnabled());
        const world = new SakuraWorld({
            scene: this.scene,
            camera: this.camera,
            quality: this.quality,
            rng,
            assets: this.assets,
            // The petals step in a worker in play (2-3 ms of a storm frame on the page otherwise);
            // ?sakuraSyncPetals=1 keeps them on the page.
            petalWorker: !enabledParam(searchParams(), 'sakuraSyncPetals'),
            samples,
        });
        // Built in steps with a breath between them (one long task otherwise), and the theme's only
        // once whole: a stop meanwhile, or a part that throws half-way, disposes it there.
        if (!(await buildWorldBreathing(world, isCurrent))) return false;
        this.world = world;
        // The night takes up the level the run is on (a rebuild carries it, and the clock).
        this.world.setLevel(this.level || 1, { silent: true });
        // SakuraPost retains the same artwork on both node backends.
        this.post = new SakuraPost({
            renderer: this.renderer,
            scene: this.scene,
            camera: this.camera,
            quality: this.quality,
            light: this.world.light,
            samples,
            antialias: this.getAntialiasEnabled(),
            prime: () => this.world.primeShadows(this.renderer),
        });
        this.boardPoll = 0;
        return true;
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
                if (this.gpuRecoveryAttempted) throw new Error('Sakura Twilight WebGPU recovery already attempted.');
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
            this.reactions?.onGameOver();
            // The run is over: the next begins at the first level, and so does the night.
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
            // The garden's reactions are calmed too: the wind, the fronts, the stream, the fox.
            this.reactions?.setMotion?.(this.reducedMotion ? SAKURA_CALM_MOTION : 1);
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
     * The level the night is on. The theme keeps it, so a world rebuilt for another quality tier
     * takes up the hour the last one had reached.
     */
    setLevel(level) {
        const wanted = Number(level);
        this.level = Number.isFinite(wanted) ? Math.max(1, Math.round(wanted)) : (this.level || 1) + 1;
        this.world?.setLevel?.(this.level);
    }

    /**
     * A level-up turns the night an hour on whatever the effects setting says: a slow change of
     * colour is the theme, not an effect. The flourish that goes with it (the surge, the sky
     * lanterns, the sweep) is one, and keeps its gate.
     */
    onLevelUp(payload) {
        this.setLevel(eventDetail(payload)?.level);
        this.onFlourish('onLevelUp', payload);
    }

    /** Twists, back-to-backs, perfect clears and level-ups share one gate. */
    onFlourish(method, payload) {
        if (!this.effectsAllowed()) return;
        this.reactions?.[method]?.(eventDetail(payload));
    }

    onLineClear(payload) {
        if (!this.effectsAllowed()) return;
        const count = readSakuraEventCount(payload, ['lineCount', 'count', 'lines'], 1);
        if (count <= 0) return;
        this.reactions?.onLineClear(Math.max(1, Math.min(4, count)), eventDetail(payload));
    }

    onCombo(payload) {
        if (!this.effectsAllowed()) return;
        const count = readSakuraEventCount(payload, ['comboCount', 'combo', 'count'], 0);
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
        const frame = this.reactions?.advance(dt);
        this.boardPoll -= dt;
        if (this.boardPoll <= 0) {
            // The board card can move (mode, resize, multiplayer); follow it cheaply.
            this.boardPoll = BOARD_POLL_S;
            this.world?.setBoard?.(readSakuraBoardRect(), readSakuraHudRect());
        }
        this.updateCamera(dt);
        this.world?.update(this.time, dt, frame);
        this.post?.update?.(frame);
    }

    updateCamera(dt) {
        if (!this.camera) return;
        const blend = 1 - Math.exp(-dt * 3.2);
        this.pointer.sx += (this.pointer.x - this.pointer.sx) * blend;
        this.pointer.sy += (this.pointer.y - this.pointer.sy) * blend;
        const x = this.reducedMotion ? 0 : this.pointer.sx;
        const y = this.reducedMotion ? 0 : this.pointer.sy;
        this.camera.position.copy(this.restPosition);
        this.camera.position.x += x * 0.42;
        this.camera.position.y -= y * 0.16;
        this.camera.lookAt(this.restTarget.x + x * 0.2, this.restTarget.y - y * 0.08, this.restTarget.z);
        // The shared breath (shared/camera-breath.js) on top of the pointer lean: an eye-level
        // view out over the land, so it only turns. Off under reduced motion (system or Settings).
        applyCameraBreath(this.camera, this.time, {
            scale: this.reducedMotion || prefersReducedMotion() ? 0 : 1,
        });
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
                    console.error('[Sakura] Render failed.', error);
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
            try { value?.dispose?.(); } catch (error) { console.warn(`[Sakura] ${label} disposal failed.`, error); }
        };
        release('Post', this.post);
        this.post = null;
        release('World', this.world);
        this.world = null;
        release('Assets', { dispose: () => disposeSakuraAssets(this.assets) });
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
        if (typeof window !== 'undefined' && window.__SAKURA__ === this) delete window.__SAKURA__;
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
