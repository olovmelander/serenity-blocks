// =================================================================================
// MAIN.JS - Application Entry Point for Serenity Blocks
// =================================================================================

/**
 * Main application entry point that coordinates all modular systems
 * Integrates: Game Core, UI, Audio, Themes, Settings, Controls, High Scores
 */

// Core imports
import {
    COLS,
    ROWS,
    HIDDEN_ROWS,
    BLOCK_SIZE,
    setBlockSize,
    DEFAULT_SETTINGS,
    GAME_MODES,
    THEME_SFX_MAP,
} from './core/constants.js';
import {
    GameState,
    applyGarbage,
    spawnPiece,
    move as coreMove,
    rotate as coreRotate,
    hardDrop as coreHardDrop,
    softDrop as coreSoftDrop,
} from './core/game.js';
import { takeSpawnBlinds } from './core/blind.js';
import { VERSUS_GARBAGE_OPTIONS } from './core/multiplayer/versus-rules.js';
import { initPieceSystem } from './core/pieces.js';
import { GameModeManager } from './core/game-modes/GameModeManager.js';
import { createBoardEffectHandlers } from './core/game-modes/board-effect-callbacks.js';
import steamService from './core/steam/steam-service.js';
import { richPresenceManager } from './core/steam/rich-presence-manager.js';
import { SteamInviteManager } from './core/steam/steam-invite-manager.js';
import { initializeMainMenuPlayerCard } from './ui/components/main-menu-player-card.js';

// Rendering imports
import {
    updateStats,
    triggerLineClearFlash,
    createPieceLockRipple,
    triggerBackgroundPulse,
    showComboPopup,
    drawNextPieces,
    disposeHudStats,
    disposeNextPiecePreviews,
} from './rendering/draw.js';
import { disposeNextQueues, updateNextQueue } from './ui/next-queue-ui.js';
import { WebGLRenderer } from './rendering/renderer.js';
import { createBoardScene } from './rendering/phaser/board-scene.js';
import { createPhaserGame } from './rendering/phaser/game-boot.js';
import {
    applyPhaserFrameRate, phaserFrameRateConfig, installPhaserRuntime,
} from './rendering/phaser/frame-rate-policy.js';
import { createBackgroundScene } from './rendering/phaser/background-scene.js';
import { createMultiplayerBoardScene } from './rendering/phaser/multiplayer/board-panel.js';
import { eventBus, EVENTS } from './events/event-bus.js';
import { MULTIPLAYER_EVENTS } from './events/multiplayer-events.js';
import {
    emitLineClear, emitCombo, emitPieceLock, emitHardDrop,
} from './events/gameplay-events.js';
import { initViewportBroadcaster } from './utils/viewport.js';
import { cleanupApplication } from './utils/application-cleanup.js';
import { installPageTeardown } from './utils/page-teardown.js';
import { normalizeQuality } from './utils/quality.js';
import { DisplayManager } from './core/display-manager.js';
import { FrameRateController } from './core/frame-rate-controller.js';
import { applyGlobalRenderScale, setGlobalAntialias } from './themes/base-theme.js';

// UI imports
import {
    ModalManager,
    setupModalUI,
    showGameOverModal,
    showHighScoresModal,
    toggleFullScreen,
    closeHighScoresModal,
} from './ui/modals.js';
import { SettingsManager, initializeSettingsUI, updateGamepadControlsDisplay } from './ui/settings.js';
import { InputController, setupKeyboardControls } from './ui/controls.js';
import { createKeyboardGameProbes } from './ui/keyboard-game-probes.js';
import { GamepadController } from './ui/gamepad-controller.js';
import { explainGraphicsFailure, showStartupErrorBox } from './ui/startup-error-box.js';
import { HighScoreManager } from './ui/high-scores.js';
import { GameModeUI } from './ui/game-mode-ui.js';
import { introAnimation } from './ui/intro-animation.js';
import { playBootWarpStartupSequence } from './ui/boot-warp-orchestrator.js';
import {
    getStartupThemeBusyState,
    waitForStartupThemeIdle,
    waitForThemeContentLoaded,
} from './ui/boot-warp-startup.js';
import {
    STARTUP_IDENT_MIN_VISIBLE_MS,
    createStartupPipelineController,
} from './ui/startup-pipeline-controller.js';
import { markStartup } from './ui/startup-debug.js';
import {
    afterStartupShellReveal, applyReduceFlashingClass, markStartupShellShown, tracePhotosensitivityWarning,
    photosensitivityWarningActive, waitForStartupShellSeen,
} from './ui/startup-shell-clock.js';
import { identHoldIsStatic, onIdentHoldWarmPhase, probeWebGPUAdapter } from './ui/startup-ident-hold.js';
import { DemoManager } from './core/demo/DemoManager.js';
import { DemoBrowser } from './ui/demo-browser.js';
import {
    showCinematicLoadingOverlay,
    dismissCinematicLoadingOverlay,
    setCinematicLoadingOverlayBuilding,
    setCinematicLoadingProgress,
    waitForCinematicLoadingOverlayPresented,
} from './ui/cinematic-loading-overlay.js';
// Cosmic Serenity main-menu micro-interactions (cursor spotlight + parallax tilt).
// Side-effect import: self-initialises on the `start` modal.
import './ui/main-menu/main-menu.js';

// Audio imports
import { SoundManager } from './audio/sound-manager.js';

// Theme imports
import { ThemeManager } from './themes/theme-manager.js';
import { getThemeCollection } from './themes/theme-collection.js';
import { syncRandomThemeRotation } from './themes/random-theme-rotation.js';
import { scheduleBrowserIdleTask } from './utils/browser-idle-task.js';
import { adoptLateApp } from './utils/late-app-adoption.js';
import { ensurePreferredMenuMusic } from './ui/startup-music.js';
import {
    themeCollectionDependencies, sanitizeCollectionThemeSetting, focusThemeCollectionTarget, switchToRandomCollectedTheme,
} from './ui/theme-collection-integration.js';

// Utility imports
import { hexToRgb } from './utils/helpers.js';
import { performanceMonitor } from './utils/performance-monitor.js';
import {
    configureDesktopPerformanceReports,
    installDesktopBenchmarkReportHooks,
    installFirstInteractionPerformanceReport,
    storeDesktopPerformanceReport,
} from './utils/desktop-performance-report.js';
import { createRuntimeValidation, installPreloadErrorRecovery } from './utils/release-observability.js';
import {
    createDesktopPerformancePolicy,
    evaluateDynamicResolutionAdjustment,
    getPackagedWindowsRecommendedSettings,
    setActiveDesktopPerformancePolicy,
} from './utils/desktop-performance-policy.js';
import { createBootStageCoordinator } from './utils/boot-stage-coordinator.js';
import {
    warmThreeEarly, deferThemeWarmWhileOdysseyLoads, isOdysseyTheCurrentMode, warmOutsideHub, prepareMenuHub,
} from './utils/startup-warm.js';
import { warmWebGpuDevice, warmWebGpuDeviceMs } from './rendering/webgpu-device-warm.js';

import { CustomCursor } from './ui/components/custom-cursor.js';
import { formatGpuRemediationHtml } from './ui/desktop-gpu-remediation.js';
import { installCosmicSelects, uninstallCosmicSelects } from './ui/components/cosmic-select.js';
import { startStandaloneBreathing } from './ui/effects/breathing/standalone-breathing.js';
import { installFocusPause } from './ui/focus-pause.js';
import { installThemeKeys } from './ui/theme-keys.js';

const RIPPLE_BORDER_ALPHA = 0.8;
const RIPPLE_SHADOW_ALPHA = 0.6;

const loadSerenityHub = () => import('./ui/serenity-hub/SerenityHub.js');
const sharedSoundManager = new SoundManager();
if (typeof window !== 'undefined') {
    // Expose for lightweight UI modules that need SFX without importing the app
    // (e.g. the main-menu card micro-interactions: hover blip + confirm chime).
    window.__serenitySoundManager = sharedSoundManager;
}
let introMusicInitialized = false;
let phaserModulePromise = null;
let desktopBootCoordinator = null;
let desktopRuntimeConfig = {
    isElectron: typeof window !== 'undefined' && Boolean(window.electronAPI),
    appMode: typeof window !== 'undefined' && window.electronAPI ? 'electron-dev' : 'browser-dev',
    platform: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
    isPackaged: false,
    windowsProfile: 'current',
    safeMode: false,
    useStartupRevealGate: false,
    gpuSwitches: {},
    windowBounds: null,
    displayScaleFactor: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
    gpuFallbackActive: false,
    gpuHealth: {
        status: 'healthy',
        reasons: [],
        remediation: [],
    },
};
// Desktop performance-report plumbing lives in ./utils/desktop-performance-report.js
// (plan §3d line ceiling). It reads the live runtime config through this provider,
// which is re-read on every report — `desktopRuntimeConfig` is reassigned as the
// Electron handshake lands.
configureDesktopPerformanceReports({ getRuntimeConfig: () => desktopRuntimeConfig });

const GPU_REMEDIATION_PANEL_ID = 'desktop-gpu-remediation-panel';
const GAMEPLAY_DYNAMIC_RESOLUTION_MODES = new Set([
    GAME_MODES.SINGLE_PLAYER,
    GAME_MODES.LOCAL_MULTIPLAYER,
    GAME_MODES.ONLINE_MULTIPLAYER,
    GAME_MODES.INFINITY,
    GAME_MODES.ODYSSEY,
    GAME_MODES.STILLFALL,
]);

if (typeof window !== 'undefined') {
    const startupShell = window.__serenityStartupShell || window.__serenityStartupBridge;
    startupShell?.markBundleStarted?.('Renderer bundle started');
}

async function loadPhaserLibrary() {
    if (!phaserModulePromise) {
        phaserModulePromise = import('phaser').then((module) => module.default || module);
    }

    const PhaserLib = await phaserModulePromise;
    if (typeof window !== 'undefined' && !window.Phaser) {
        window.Phaser = PhaserLib;
    }
    return PhaserLib;
}

async function ensureIntroMusicIsPlaying() {
    sharedSoundManager.suspendThemeLinkedMusic();
    if (!introMusicInitialized) {
        const startedAt = typeof performance !== 'undefined' && performance.now
            ? performance.now()
            : Date.now();
        performanceMonitor.recordEvent('startup_intro_music_init_started');
        await sharedSoundManager.initializeTracks();
        introMusicInitialized = true;
        performanceMonitor.recordEvent('startup_intro_music_init_completed', {
            durationMs: (typeof performance !== 'undefined' && performance.now
                ? performance.now()
                : Date.now()) - startedAt,
        });
    }

    ensurePreferredMenuMusic(sharedSoundManager);
}

async function resolveDesktopRuntimeConfig() {
    if (typeof window === 'undefined') {
        return desktopRuntimeConfig;
    }

    const browserFallback = {
        isElectron: typeof window !== 'undefined' && Boolean(window.electronAPI),
        appMode: typeof window !== 'undefined' && window.electronAPI ? 'electron-dev' : 'browser-dev',
        platform: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
        isPackaged: false,
        windowsProfile: 'current',
        safeMode: false,
        useStartupRevealGate: false,
        gpuSwitches: {},
        windowBounds: null,
        displayScaleFactor: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
        gpuFallbackActive: false,
        gpuHealth: {
            status: 'healthy',
            reasons: [],
            remediation: [],
        },
    };

    if (!window.electronAPI?.getDesktopRuntimeConfig) {
        desktopRuntimeConfig = browserFallback;
        window.desktopRuntimeConfig = desktopRuntimeConfig;
        performanceMonitor.recordEvent('desktop_runtime_config', desktopRuntimeConfig);
        return desktopRuntimeConfig;
    }

    try {
        const runtimeConfig = await window.electronAPI.getDesktopRuntimeConfig();
        desktopRuntimeConfig = {
            ...browserFallback,
            ...runtimeConfig,
        };
    } catch (error) {
        console.warn('[DesktopRuntime] Failed to resolve runtime config:', error?.message || error);
        desktopRuntimeConfig = browserFallback;
    }

    if (typeof window !== 'undefined') {
        window.desktopRuntimeConfig = desktopRuntimeConfig;
    }

    updateDesktopRuntimeBodyClasses(desktopRuntimeConfig);
    updateDesktopGpuRemediationPanel(desktopRuntimeConfig.gpuHealth);

    performanceMonitor.recordEvent('desktop_runtime_config', desktopRuntimeConfig);
    return desktopRuntimeConfig;
}

function updateDesktopRuntimeBodyClasses(runtimeConfig = desktopRuntimeConfig, policy = null) {
    if (typeof document === 'undefined') {
        return;
    }

    const { body } = document;
    if (!body) {
        return;
    }

    body.classList.toggle('electron-app', runtimeConfig?.isElectron === true);
    body.classList.toggle('desktop-gpu-fallback-active', runtimeConfig?.gpuFallbackActive === true);

    ['healthy', 'degraded', 'unsafe'].forEach((status) => {
        body.classList.toggle(`desktop-gpu-${status}`, runtimeConfig?.gpuHealth?.status === status);
    });

    if (policy?.qualityTier) {
        body.dataset.desktopQualityTier = String(policy.qualityTier).toLowerCase();
    } else {
        delete body.dataset.desktopQualityTier;
    }
}

function reportPolicyFailure(error) {
    console.warn('[DesktopGPU] Could not apply the display policy:', error?.message || error);
}

function updateDesktopGpuRemediationPanel(gpuHealth = null) {
    if (typeof document === 'undefined' || !isPackagedWindowsRuntime()) {
        return;
    }

    const existingPanel = document.getElementById(GPU_REMEDIATION_PANEL_ID);
    if (!gpuHealth || gpuHealth.status === 'healthy') {
        existingPanel?.remove();
        return;
    }

    const panel = existingPanel || document.createElement('section');
    panel.id = GPU_REMEDIATION_PANEL_ID;
    panel.className = `desktop-gpu-remediation desktop-gpu-remediation--${gpuHealth.status || 'degraded'}`;
    panel.setAttribute('role', 'status');
    panel.innerHTML = formatGpuRemediationHtml(gpuHealth);

    panel.querySelector('.desktop-gpu-remediation__dismiss')?.addEventListener('click', () => {
        panel.remove();
    }, { once: true });

    if (!existingPanel) {
        document.body.appendChild(panel);
    }
}

function isPackagedWindowsRuntime() {
    return desktopRuntimeConfig.platform === 'win32' && desktopRuntimeConfig.isPackaged;
}

function isPackagedWindowsBaselineProfile() {
    return isPackagedWindowsRuntime() && desktopRuntimeConfig.windowsProfile === 'baseline';
}

function isPackagedWindowsWebParityProfile() {
    return isPackagedWindowsRuntime() && desktopRuntimeConfig.windowsProfile === 'webParity';
}

function isPackagedWindowsSafeMode() {
    return isPackagedWindowsRuntime() && desktopRuntimeConfig.safeMode === true;
}

function shouldUseBaselinePackagedStartup() {
    return isPackagedWindowsBaselineProfile() || isPackagedWindowsSafeMode();
}

function shouldDeferStartupAudio() {
    return shouldUseBaselinePackagedStartup();
}

function shouldDeferInitialThemeLoad() {
    return shouldUseBaselinePackagedStartup();
}

function shouldUseDesktopPerformancePolicy() {
    return desktopRuntimeConfig.isElectron
        && !isPackagedWindowsWebParityProfile();
}

function setPieceLockRippleCss(colorHex) {
    if (typeof document === 'undefined') {
        return;
    }

    const fallback = DEFAULT_SETTINGS.pieceLockRippleColor || '#64c8ff';
    const rgb = hexToRgb(colorHex) || hexToRgb(fallback);
    if (!rgb) {
        return;
    }

    const root = document.documentElement;
    root.style.setProperty(
        '--lock-ripple-border-color',
        `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${RIPPLE_BORDER_ALPHA})`,
    );
    root.style.setProperty(
        '--lock-ripple-shadow-color',
        `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${RIPPLE_SHADOW_ALPHA})`,
    );
}

function onNextPaint() {
    return new Promise((resolve) => {
        if (typeof requestAnimationFrame !== 'function') {
            setTimeout(resolve, 16);
            return;
        }

        requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
}

function updateStartupShellStatus() {
    // No-op. The studio ident is a pure logo splash — the loading status line was
    // removed. Kept as a harmless no-op so existing call sites don't break.
}

async function reportDesktopStartupPhase(phase, payload = {}) {
    performanceMonitor.recordEvent(`startup_${phase}`, payload);
    try {
        await window.electronAPI?.invoke?.('desktop:startup-mark', { phase, payload });
    } catch (error) {
        console.warn(`[Startup] Failed to report desktop startup phase "${phase}":`, error?.message || error);
    }
}

let startupShellDismissed = false;
let startupShellReadyReported = false;
let startupShellDismissPromise = null;

/**
 * If a studio-logo image `src` is set on #startup-logo-image, reveal it and hide the
 * text placeholder — lets branding be swapped with just an HTML src, no JS edits.
 */
function initStartupLogo() {
    const img = document.getElementById('startup-logo-image');
    if (!img) return;
    const src = (img.getAttribute('src') || '').trim();
    if (src) {
        img.hidden = false;
        // Hide the whole text placeholder (mark + glow + name + sheen) when a real
        // studio logo image is provided.
        ['.startup-logo__markwrap', '.startup-logo__name'].forEach((sel) => {
            const el = document.querySelector(sel);
            if (el) el.style.display = 'none';
        });
        // The warp's match frame replicates the text ident, not an image: dissolve instead.
        document.getElementById('startup-shell')?.classList.add('has-image-logo');
    }
}

async function revealStartupShell() {
    if (startupShellReadyReported) {
        return;
    }

    document.body.classList.add('startup-shell-active');
    // Seen from now, or from when the photosensitivity warning lifts (ui/startup-shell-clock.js).
    markStartupShellShown();
    initStartupLogo();
    await onNextPaint();
    startupShellReadyReported = true;
    await reportDesktopStartupPhase('startup-shell-ready');
}

function dismissStartupShell(reason = 'ready', options = {}) {
    if (startupShellDismissed) {
        return startupShellDismissPromise || Promise.resolve();
    }

    startupShellDismissed = true;
    document.body.classList.remove('startup-shell-active');

    const shell = document.getElementById('startup-shell');
    if (!shell) {
        startupShellDismissPromise = Promise.resolve();
        return startupShellDismissPromise;
    }

    // Move the ident wordmark into the title while revealing the live background.
    if (options.quick === true) {
        const durationMs = options.durationMs || 3200;
        shell.style.setProperty('--sb-opening-duration', `${durationMs}ms`);
        shell.classList.add('is-warp-out');
        performanceMonitor.recordEvent('startup_shell_dismissed', { reason, quick: true });
        // Keep the moving wordmark until it has landed on the live intro title.
        startupShellDismissPromise = new Promise((resolve) => {
            setTimeout(() => {
                shell.remove();
                resolve();
            }, durationMs + 80);
        });
        return startupShellDismissPromise;
    }

    shell.classList.add('is-hidden');
    performanceMonitor.recordEvent('startup_shell_dismissed', { reason });
    // The CSS fallback is a soft fade; reduced motion only needs a brief dissolve.
    const fadeMs = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 340 : 1280;
    startupShellDismissPromise = new Promise((resolve) => {
        setTimeout(() => {
            shell.remove();
            resolve();
        }, fadeMs);
    });
    return startupShellDismissPromise;
}

/**
 * Main application class that orchestrates all systems
 */
class SerenityBlocks {
    constructor(soundManager = null, settingsManager = null) {
        // Core systems (deprecated - will be managed by GameModeManager)
        this.gameState = null;
        this.multiplayerState = null;
        this.nextCanvases = [];

        // Managers
        this.modalManager = null;
        this.settingsManager = settingsManager;
        this.inputController = null;
        this.highScoreManager = null;
        this.soundManager = soundManager;
        this.themeManager = null;
        this.webglRenderer = null;
        this.phaserGame = null;
        this.boardScene = null;
        this.multiplayerBoardScenes = [];
        this.gameModeUI = null;
        this.gameModeManager = null; // NEW: Central game mode orchestrator
        this.serenityHub = null; // Global Serenity Hub (accessible from all modes)
        this.demoManager = null;
        this.demoBrowser = null;
        this.displayManager = null; // Phase 1: Display management
        this.cloudSyncManager = null;
        this.frameRateController = new FrameRateController(); // Phase 2: FPS & VSync control
        this.customCursor = null;
        this.customCursorMountAllowed = false;
        this.cleanupHandlers = [];
        this.isCleaningUp = false;
        this.currentEffectQuality = normalizeQuality(DEFAULT_SETTINGS.effectQuality);
        this.globalSerenityHubInitPromise = null;
        this.desktopPerformancePolicy = null;
        this.desktopPerformanceOverrides = {};
        this.desktopPerformanceAdjustmentState = {
            currentRenderScale: null,
            baselineRenderScale: null,
            lastScaleChangeAt: 0,
            stableSince: 0,
            lastPersistedRenderScale: null,
            intervalId: null,
        };
        this.bootCoordinator = null;
        this.postMenuRendererStarted = false;
        this.essentialDesktopServicesStarted = false;
        this.essentialDesktopServicesPromise = null;
        this.deferredDesktopServicesStarted = false;
        this.deferredDesktopServicesTimer = null;
        this.steamInviteManager = null;
        this.deferredStartupTasksEnabled = false;
        this.deferredStartupTaskQueue = [];

        // Game loop (deprecated - will be managed by individual modes)
        this.lastTime = 0;
        this.animationFrameId = null;

        // Initialization flag
        this.isInitialized = false;

        // FPS Counter
        this.fpsCounter = {
            element: null,
            frames: 0,
            lastTime: performance.now(),
            fps: 0,
            rafId: null,
        };

        // Background Tab Throttling
        this.isTabVisible = true;
        this.backgroundTabBehavior = 'reduce'; // 'pause' | 'reduce' | 'continue'
        this.reducedFrameInterval = 100; // 10 FPS when reduced (1000ms / 10)
        this.lastReducedFrameTime = 0;
    }

    /**
     * Initialize the application
     */
    async init() {
        if (this.isInitialized) {
            console.warn('Application already initialized');
            return;
        }

        console.log('🎮 Initializing Serenity Blocks...');

        try {
            // 1. Initialize canvas
            this.initializeCanvas();

            // 2. Register the shared background surface before Phaser starts.
            updateStartupShellStatus('Initializing renderer');
            const backgroundCanvas = document.getElementById('background-canvas');
            this.webglRenderer = new WebGLRenderer(backgroundCanvas, { deferContext: true });

            // 3. Initialize Phaser game instance
            updateStartupShellStatus('Initializing game engine');
            try {
                await this.initializePhaserGame();
            } catch (error) {
                this.webglRenderer.cleanup();
                throw error;
            }

            // 4. Initialize caches
            // Grid cache initialized when needed

            // 5. Initialize piece system
            initPieceSystem();

            // 6. Initialize managers
            await this.initializeManagers();

            // 7. Initialize GameModeManager (NEW: replaces direct gameState creation)
            this.initializeGameModeManager();

            // 8. Setup event listeners
            this.setupEventListeners();

            // 8. Initial theme loading is now deferred until after intro dismissal
            // to ensure smooth transition without CPU/GPU initialization spikes.

            // 9. Setup UI
            this.setupUI();

            // 12. Expose game controls as globals for controls.js
            this.exposeGlobalControls();

            // Keep the intro as the only GPU-heavy surface until the first
            // usable menu frame. Post-menu systems are activated later.
            this.setupVisibilityThrottling();
            this.setupBuildResilienceHandlers();

            this.isInitialized = true;
            console.log('✅ Serenity Blocks initialized successfully!');

            // Start modal visibility is orchestrated by bootstrap/intro handshake.
            // Showing it here causes a startup flash before intro dismissal.
        } catch (error) {
            console.error('Failed to initialize application:', error);
            throw error;
        }
    }

    setBootCoordinator(coordinator = null) {
        this.bootCoordinator = coordinator;
    }

    markBootStage(stage, detail = null) {
        return this.bootCoordinator?.mark?.(stage, detail) || null;
    }

    startPostMenuRenderer() {
        if (this.postMenuRendererStarted) {
            return;
        }

        updateStartupShellStatus('Preparing visual renderer');
        this.webglRenderer?.prepareForThemes?.();
        this.postMenuRendererStarted = true;
        this.startBackgroundScene();
    }

    allowCustomCursorMount() {
        this.customCursorMountAllowed = true;
        this.mountCustomCursor();
    }

    /**
     * Mount the cosmic cursor only after startup has exposed an interactive surface.
     * Deferred services may call this earlier, but the gate keeps the ident and warp clean.
     */
    mountCustomCursor() {
        if (!this.customCursorMountAllowed || this.customCursor) {
            return;
        }
        this.customCursor = new CustomCursor({
            settingsManager: this.settingsManager,
        });
        this.customCursor.mount();
        this.customCursor.applySettings(this.settingsManager.get());
        this.cleanupHandlers.push(() => {
            this.customCursor?.destroy?.();
            this.customCursor = null;
        });
    }

    initializeDeferredUiSystems() {
        if (typeof window !== 'undefined' && !window.breathingIndicator) {
            window.breathingIndicator = startStandaloneBreathing(this);
        }

        this.mountCustomCursor();

        // Game-wide cosmic cursor over dropdowns: NON-DESTRUCTIVE overlay enhancement
        // for every <select> (now + future). Leaves each menu's native select box and
        // layout untouched — only the open option list is themed + portaled so the
        // cosmic cursor paints over it. (The local-MP modal opts into its own
        // purpose-built CosmicSelects, which this skips as already-enhanced.)
        installCosmicSelects();
        this.cleanupHandlers.push(() => uninstallCosmicSelects());
    }

    enableDeferredStartupTasks() {
        if (this.deferredStartupTasksEnabled) {
            return;
        }

        this.deferredStartupTasksEnabled = true;
        const queuedTasks = [...this.deferredStartupTaskQueue];
        this.deferredStartupTaskQueue.length = 0;
        queuedTasks.forEach((entry) => entry.start());
    }

    isDynamicResolutionEligible() {
        const currentModeId = this.gameModeManager?.getCurrentModeId?.();
        const currentMode = this.gameModeManager?.getCurrentMode?.();
        return GAMEPLAY_DYNAMIC_RESOLUTION_MODES.has(currentModeId) && currentMode?.isRunning === true;
    }

    async startEssentialDesktopServices(reason = 'core-ready') {
        if (this.isCleaningUp) return false;
        if (this.essentialDesktopServicesStarted) {
            return this.essentialDesktopServicesPromise;
        }

        this.essentialDesktopServicesStarted = true;
        this.essentialDesktopServicesPromise = (async () => {
            if (!desktopRuntimeConfig.isElectron) {
                return false;
            }

            performanceMonitor.recordEvent('startup_essential_desktop_services_started', {
                reason,
            });

            if (!this.steamInviteManager) {
                this.steamInviteManager = new SteamInviteManager(this.gameModeManager);
                if (typeof window !== 'undefined') {
                    window.steamInviteManager = this.steamInviteManager;
                }
            }

            const connected = await steamService.initialize();
            performanceMonitor.recordEvent('startup_steam_service_initialized', {
                reason,
                connected,
                connectionState: steamService.getConnectionState?.() || null,
            });
            return connected;
        })().catch((error) => {
            performanceMonitor.recordEvent('startup_essential_desktop_services_failed', {
                reason,
                message: error?.message || String(error),
            });
            throw error;
        });

        return this.essentialDesktopServicesPromise;
    }

    async startDeferredDesktopServices(reason = 'menu-idle') {
        if (this.isCleaningUp || this.deferredDesktopServicesStarted) {
            return;
        }

        this.deferredDesktopServicesStarted = true;
        if (this.deferredDesktopServicesTimer) {
            clearTimeout(this.deferredDesktopServicesTimer);
            this.deferredDesktopServicesTimer = null;
        }

        this.initializeDeferredUiSystems();

        if (desktopRuntimeConfig.isElectron) {
            this.setupObservabilityHooks();
            installDesktopBenchmarkReportHooks(this);
        }

        this.enableDeferredStartupTasks();

        this.scheduleDeferredStartupTask('initial-theme-warmup', async () => {
            if (this.coveredThemeWarm) await this.coveredThemeWarm;
            if (await this.loadInitialTheme()) await reportDesktopStartupPhase('initial-theme-ready');
        }, {
            delayMs: 120,
            timeout: 2200,
        });

        // Warm the first world's pipelines behind the menu unless ?noThemeWarm=1.
        // The animated loading cover protects a click that beats this task.
        this.scheduleDeferredStartupTask('initial-theme-prewarm', () => this.coveredThemeWarm || warmOutsideHub(this), {
            delayMs: 1800,
            timeout: 12000,
        });

        this.scheduleDeferredStartupTask('main-menu-player-card', async () => {
            await initializeMainMenuPlayerCard();
        }, {
            delayMs: 320,
            timeout: 1800,
        });

        this.themeManager?.releaseStartupPreload?.(650);
        this.markBootStage('deferred-services-ready', { reason });
        await reportDesktopStartupPhase('deferred-services-ready', { reason });
    }

    setupBuildResilienceHandlers() {
        if (typeof window === 'undefined') return;
        this.cleanupHandlers.push(installPreloadErrorRecovery({ windowRef: window }));
    }

    setupObservabilityHooks() {
        if (typeof window === 'undefined' || this.isCleaningUp) return;

        // The two startup reads may finish after a more recent driver event.
        let receivedInfo = false;
        let receivedHealth = false;
        const applyHealth = (gpuHealth) => {
            desktopRuntimeConfig = {
                ...desktopRuntimeConfig,
                gpuHealth,
                gpuFallbackActive: gpuHealth.status !== 'healthy',
            };
            window.desktopRuntimeConfig = desktopRuntimeConfig;
            updateDesktopRuntimeBodyClasses(desktopRuntimeConfig, this.desktopPerformancePolicy);
            updateDesktopGpuRemediationPanel(gpuHealth);
        };

        const runtimeUnsubscribe = window.electronAPI?.onRuntimeEvent?.((payload) => {
            if (this.isCleaningUp || !payload) return;
            if (payload?.type === 'gpu-info-updated' && payload?.diagnostics) {
                receivedInfo = true;
                performanceMonitor.setDesktopGpuDiagnostics(payload.diagnostics);
            }
            if (payload?.type === 'gpu-health-updated' && payload?.gpuHealth) {
                receivedHealth = true;
                applyHealth(payload.gpuHealth);
                const nextPolicy = this.resolveDesktopPerformancePolicy();
                this.applyDesktopPerformancePolicy(nextPolicy, {
                    persist: false,
                    reason: 'gpu-health-update',
                }).catch(reportPolicyFailure);
            }
            performanceMonitor.recordEvent(`desktop_${payload.type}`, payload);
        });

        if (runtimeUnsubscribe) {
            this.cleanupHandlers.push(runtimeUnsubscribe);
        }

        const gpuDiagnosticsPromise = window.electronAPI?.getGPUDiagnostics?.();
        gpuDiagnosticsPromise?.then((diagnostics) => {
            if (!this.isCleaningUp && !receivedInfo && diagnostics) {
                performanceMonitor.setDesktopGpuDiagnostics(diagnostics);
            }
        }).catch((error) => {
            console.warn('[DesktopGPU] Failed to fetch bootstrap diagnostics:', error?.message || error);
        });

        const gpuHealthPromise = window.electronAPI?.getGPUHealth?.();
        gpuHealthPromise?.then((gpuHealth) => {
            if (!this.isCleaningUp && !receivedHealth && gpuHealth) applyHealth(gpuHealth);
        }).catch((error) => {
            console.warn('[DesktopGPU] Failed to fetch GPU health:', error?.message || error);
        });

        const validation = createRuntimeValidation({
            themeManager: this.themeManager,
            performanceMonitor,
            storeDesktopBenchmark: (stage, extra) => storeDesktopPerformanceReport(stage, this, extra),
        });
        window.runtimeValidation = validation;
        this.cleanupHandlers.push(() => {
            if (window.runtimeValidation === validation) delete window.runtimeValidation;
        });
    }

    /**
     * Apply frame rate settings (Phase 2)
     * @param {Object} settings
     */
    async applyFrameRateSettings(settings = {}) {
        if (!this.frameRateController) {
            this.frameRateController = new FrameRateController();
        }

        const resolvedSettings = this.getResolvedDesktopSettings(settings);
        const {
            vsyncEnabled = true,
            targetFrameRate = 60,
        } = resolvedSettings;

        try {
            this.frameRateController.setVSync(vsyncEnabled);
            this.frameRateController.setTargetFPS(targetFrameRate || 0);
            this.frameRateController.resetStats();

            const mode = this.gameModeManager?.getCurrentMode?.();
            const games = new Set([
                this.phaserGame,
                mode?.mainPhaserGame,
                ...(mode?.phaserGames || []),
            ]);
            games.forEach((game) => applyPhaserFrameRate(game, targetFrameRate || 0));

            this.backgroundScene?.setTargetFrameRate?.(targetFrameRate || 60);

            if (this.displayManager?.isElectron) {
                try {
                    await window.electronDisplay?.setVSync?.(!!vsyncEnabled);
                } catch (ipcError) {
                    console.warn('[FrameRate] Failed to sync VSync with Electron main process:', ipcError);
                }
            }

            console.log('[Settings] Frame rate settings applied:', {
                vsyncEnabled,
                targetFrameRate,
            });
        } catch (error) {
            console.error('[FrameRate] Failed to apply frame settings:', error);
        }
    }

    getResolvedDesktopSettings(baseSettings = this.settingsManager?.get?.() || {}) {
        return {
            ...baseSettings,
            ...this.desktopPerformanceOverrides,
        };
    }

    resolveDesktopPerformancePolicy() {
        const settingsSnapshot = this.settingsManager?.get?.() || {};
        const policy = createDesktopPerformancePolicy({
            settingsSnapshot,
            runtimeConfig: desktopRuntimeConfig,
            gpuHealth: desktopRuntimeConfig.gpuHealth,
            monitorRefreshRate: this.frameRateController?.monitorRefreshRate || 60,
            windowSize: {
                width: window.innerWidth,
                height: window.innerHeight,
            },
            devicePixelRatio: window.devicePixelRatio || 1,
        });

        return policy;
    }

    async applyDesktopPerformancePolicy(policy, {
        persist = false,
        reason = 'manual',
    } = {}) {
        if (!policy) {
            return null;
        }

        this.desktopPerformancePolicy = policy;
        this.desktopPerformanceOverrides = {
            renderScale: policy.renderScale,
            effectQuality: policy.qualityTier,
        };
        setActiveDesktopPerformancePolicy(policy);
        updateDesktopRuntimeBodyClasses(desktopRuntimeConfig, policy);
        updateDesktopGpuRemediationPanel(desktopRuntimeConfig.gpuHealth);
        performanceMonitor.setDesktopPerformancePolicy?.(policy);
        performanceMonitor.setQualityMode(policy.qualityTier);
        window.desktopPerformancePolicy = policy;
        window.dispatchEvent(new CustomEvent('desktopPerformancePolicyChanged', {
            detail: policy,
        }));

        applyGlobalRenderScale(policy.renderScale, this.themeManager);
        this.applyEffectQuality(policy.qualityTier);
        this.desktopPerformanceAdjustmentState.currentRenderScale = policy.renderScale;
        this.desktopPerformanceAdjustmentState.baselineRenderScale = policy.baseRenderScale;
        this.desktopPerformanceAdjustmentState.lastPersistedRenderScale = this.settingsManager?.get?.()?.renderScale ?? null;

        if (this.webglRenderer?.resize) {
            this.webglRenderer.resize();
        }

        if (this.gameModeManager?.getCurrentModeId?.() === GAME_MODES.ODYSSEY) {
            this.gameModeManager.getCurrentMode()?.boardController?.onResize?.();
        }

        if (persist && this.settingsManager) {
            this.settingsManager.persistDesktopPolicy(policy);
        }

        performanceMonitor.recordEvent('desktop_performance_policy_applied', {
            reason,
            renderScale: policy.renderScale,
            qualityTier: policy.qualityTier,
            runtimeProfile: policy.runtimeProfile,
            gpuHealthStatus: policy.gpuHealth?.status || null,
        });

        return policy;
    }

    startDynamicResolutionMonitoring() {
        if (this.desktopPerformanceAdjustmentState.intervalId
            || !desktopRuntimeConfig.isElectron
            || !shouldUseDesktopPerformancePolicy()) {
            return;
        }

        const tick = () => {
            const policy = this.desktopPerformancePolicy;
            if (!policy || !performanceMonitor.enabled || !this.isDynamicResolutionEligible()) return;

            const now = Date.now();
            const adjustment = evaluateDynamicResolutionAdjustment({
                currentRenderScale: this.desktopPerformanceAdjustmentState.currentRenderScale ?? policy.renderScale,
                baselineRenderScale: this.desktopPerformanceAdjustmentState.baselineRenderScale ?? policy.baseRenderScale,
                releaseGates: { frameTime: performanceMonitor.getRecentFrameTimePercentiles(5000) }, // since last tick
                targetFrameRate: policy.targetFrameRate,
                lastScaleChangeAt: this.desktopPerformanceAdjustmentState.lastScaleChangeAt,
                stableSince: this.desktopPerformanceAdjustmentState.stableSince,
                now,
                refreshRate: this.frameRateController?.monitorRefreshRate || 0, // see displayBoundCadence
                lastTickPressure: this.desktopPerformanceAdjustmentState.lastTickPressure === true,
            });
            this.desktopPerformanceAdjustmentState.lastTickPressure = adjustment.pressure === true;

            if (adjustment.changed && adjustment.nextRenderScale !== this.desktopPerformanceAdjustmentState.currentRenderScale) {
                this.desktopPerformanceAdjustmentState.currentRenderScale = adjustment.nextRenderScale;
                this.desktopPerformanceAdjustmentState.lastScaleChangeAt = now;
                this.desktopPerformanceAdjustmentState.stableSince = 0;
                const nextPolicy = {
                    ...policy,
                    renderScale: adjustment.nextRenderScale,
                    internalRenderResolution: createDesktopPerformancePolicy({
                        settingsSnapshot: {
                            ...this.settingsManager.get(),
                            renderScale: adjustment.nextRenderScale,
                            effectQuality: policy.qualityTier,
                            targetFrameRate: policy.targetFrameRate,
                        },
                        runtimeConfig: desktopRuntimeConfig,
                        gpuHealth: desktopRuntimeConfig.gpuHealth,
                        monitorRefreshRate: this.frameRateController?.monitorRefreshRate || 60,
                        windowSize: { width: window.innerWidth, height: window.innerHeight },
                        devicePixelRatio: window.devicePixelRatio || 1,
                    }).internalRenderResolution,
                };
                this.applyDesktopPerformancePolicy(nextPolicy, {
                    persist: false,
                    reason: `dynamic:${adjustment.reason}`,
                }).catch(reportPolicyFailure);
                return;
            }

            if (adjustment.persistEligible) {
                const activeScale = this.desktopPerformanceAdjustmentState.currentRenderScale ?? policy.renderScale;
                if (this.desktopPerformanceAdjustmentState.lastPersistedRenderScale !== activeScale) {
                    this.desktopPerformanceAdjustmentState.lastPersistedRenderScale = activeScale;
                    this.applyDesktopPerformancePolicy({
                        ...policy,
                        renderScale: activeScale,
                    }, {
                        persist: true,
                        reason: 'dynamic:persist-stable',
                    }).catch(reportPolicyFailure);
                }
                return;
            }

            if (adjustment.reason === 'stable' && this.desktopPerformanceAdjustmentState.stableSince === 0) {
                this.desktopPerformanceAdjustmentState.stableSince = now;
            }
        };

        this.desktopPerformanceAdjustmentState.intervalId = window.setInterval(tick, 5000);
        this.cleanupHandlers.push(() => {
            if (this.desktopPerformanceAdjustmentState.intervalId) {
                window.clearInterval(this.desktopPerformanceAdjustmentState.intervalId);
                this.desktopPerformanceAdjustmentState.intervalId = null;
            }
        });
    }

    /**
     * Setup visibility change detection for background tab throttling
     */
    setupVisibilityThrottling() {
        // Load behavior from settings.
        // Electron packaged builds have Chromium anti-throttling flags and
        // backgroundThrottling: false — default to 'continue' to prevent
        // freeze when the user alt-tabs and returns.
        const settings = this.settingsManager.get();
        const isPackagedElectron = desktopRuntimeConfig.isElectron && desktopRuntimeConfig.isPackaged;
        const defaultBehavior = isPackagedElectron ? 'continue' : 'reduce';
        this.backgroundTabBehavior = settings.backgroundTabBehavior || defaultBehavior;

        const handleVisibilityChange = () => {
            this.isTabVisible = !document.hidden;
            this.handleVisibilityChange(this.isTabVisible);
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        this.cleanupHandlers.push(() => document.removeEventListener('visibilitychange', handleVisibilityChange));
        installFocusPause(this); // the run itself pauses on alt-tab, minimize or pad loss (R-08)
        installThemeKeys(this); // N / Shift+N (RB / LB on a pad) step the theme in play

        // Listen for main-process window focus/blur events — more reliable than
        // visibilitychange for alt-tab on Windows where focus changes may not
        // trigger a visibility state update in Electron.
        const focusUnsubscribe = window.electronAPI?.onRuntimeEvent?.((payload) => {
            if (payload?.type !== 'window-focus-changed') return;
            const isFocused = !!payload.focused;
            if (isFocused && !this.isTabVisible) {
                this.isTabVisible = true;
                this.handleVisibilityChange(true);
            } else if (!isFocused && this.isTabVisible && this.backgroundTabBehavior !== 'continue') {
                this.isTabVisible = false;
                this.handleVisibilityChange(false);
            }
        });
        if (focusUnsubscribe) this.cleanupHandlers.push(focusUnsubscribe);

        console.log('[Visibility] Background tab throttling initialized:', this.backgroundTabBehavior);
    }

    /**
     * Update background tab behavior setting
     * @param {string} behavior - 'pause' | 'reduce' | 'continue'
     */
    updateBackgroundTabBehavior(behavior) {
        this.backgroundTabBehavior = behavior;
        console.log('[Visibility] Background tab behavior updated to:', behavior);

        // If tab is currently hidden, apply the new behavior immediately
        if (!this.isTabVisible) {
            this.handleVisibilityChange(false);
        }
    }

    /**
     * Handle tab visibility change
     * @param {boolean} isVisible - Whether tab is visible
     */
    handleVisibilityChange(isVisible) {
        console.log(`[Visibility] Tab ${isVisible ? 'visible' : 'hidden'}, behavior: ${this.backgroundTabBehavior}`);

        // ONLINE MP carve-out: while a live online match is active the game must NEVER pause or
        // throttle (pausing/freezing the sim desyncs the netcode and can trigger false host
        // migration). Keep everything running regardless of the configured background behavior.
        let onlineMatchLive = false;
        try {
            const mode = this.gameModeManager?.getCurrentMode?.();
            onlineMatchLive = !!(mode && mode.isInMatch
                && this.gameModeManager?.getCurrentModeId?.() === GAME_MODES.ONLINE_MULTIPLAYER);
        } catch (e) { /* default false */ }

        if (isVisible) {
            // Tab became visible - resume full rendering
            this.resumeFullRendering();
        } else if (onlineMatchLive) {
            console.log('[Visibility] Online match live — never pausing/throttling (netcode sync)');
        } else {
            // Tab became hidden - apply throttling based on behavior
            switch (this.backgroundTabBehavior) {
            case 'pause':
                this.pauseAllRendering();
                break;
            case 'reduce':
                this.reduceRenderingFrameRate();
                break;
            case 'continue':
            default:
                // Do nothing - continue as normal
                break;
            }
        }

        syncRandomThemeRotation(this);

        // Emit event for other systems to respond
        window.dispatchEvent(new CustomEvent('tabVisibilityChanged', {
            detail: { isVisible, behavior: this.backgroundTabBehavior },
        }));
    }

    /**
     * Pause all rendering when tab is hidden (maximum battery savings)
     */
    pauseAllRendering() {
        console.log('[Visibility] Pausing all rendering');

        // Pause theme animations (stops Three.js RAF loops to save GPU)
        if (this.themeManager?.activeTheme?.pause) {
            this.themeManager.activeTheme.pause();
        }

        // Pause any active game loops
        const currentMode = this.gameModeManager?.getCurrentMode();
        if (currentMode?.pauseRendering) {
            currentMode.pauseRendering();
        }

        // Set a flag that will be checked by animation loops
        window.isRenderingPaused = true;
    }

    /**
     * Reduce rendering to 10 FPS when tab is hidden (balanced approach)
     */
    reduceRenderingFrameRate() {
        console.log('[Visibility] Reducing rendering to 10 FPS');

        // Pause theme RAF loops (Three.js scenes) — they check shouldRenderFrame() anyway,
        // but stopping their RAF chains fully prevents GPU work in background tabs
        if (this.themeManager?.activeTheme?.pause) {
            this.themeManager.activeTheme.pause();
        }

        // Set a flag that animation loops can check
        window.isRenderingReduced = true;
        window.reducedFrameInterval = this.reducedFrameInterval;
        window.isRenderingPaused = false;
    }

    /**
     * Resume full rendering when tab becomes visible
     */
    resumeFullRendering() {
        console.log('[Visibility] Resuming full rendering');

        // Clear throttling flags
        window.isRenderingPaused = false;
        window.isRenderingReduced = false;

        // Resume theme animations (restarts Three.js RAF loops)
        this.themeManager?.resumeActiveThemeAfterHiddenTab();

        // Resume any paused game loops
        const currentMode = this.gameModeManager?.getCurrentMode();
        if (currentMode?.resumeRendering) {
            currentMode.resumeRendering();
        }
    }

    /**
     * Check if current frame should be rendered (for use in animation loops)
     * @returns {boolean} True if frame should be rendered
     */
    shouldRenderFrame() {
        // Always render if tab is visible
        if (this.isTabVisible) return true;

        // Check behavior
        if (this.backgroundTabBehavior === 'continue') return true;
        if (this.backgroundTabBehavior === 'pause') return false;

        // For 'reduce' mode, check if enough time has passed
        const now = performance.now();
        if (now - this.lastReducedFrameTime >= this.reducedFrameInterval) {
            this.lastReducedFrameTime = now;
            return true;
        }
        return false;
    }

    /**
     * Initialize canvas and context
     */
    initializeCanvas() {
        // Initialize next piece preview canvases
        this.nextCanvases = Array.from({ length: 5 }, (_, i) => document.getElementById(`next-${i}`));

        // Multiplayer canvases
        this.p1Canvas = document.getElementById('p1-canvas');
        this.p1Ctx = this.p1Canvas ? this.p1Canvas.getContext('2d') : null;
        this.p2Canvas = document.getElementById('p2-canvas');
        this.p2Ctx = this.p2Canvas ? this.p2Canvas.getContext('2d') : null;

        // Multiplayer next piece canvases
        this.p1NextCanvases = Array.from({ length: 3 }, (_, i) => document.getElementById(`p1-next-${i}`));
        this.p2NextCanvases = Array.from({ length: 3 }, (_, i) => document.getElementById(`p2-next-${i}`));

        // Block size is now fixed, and scaling is handled by Phaser's Scale.FIT mode.
        const calculatedBlockSize = 40;
        setBlockSize(calculatedBlockSize);

        // Phaser board sizing is driven by CSS (player card variables) and is 400x800
        const boardWidth = COLS * BLOCK_SIZE;
        const boardHeight = ROWS * BLOCK_SIZE;

        // Set multiplayer canvas dimensions (same size as single player)
        if (this.p1Canvas && this.p2Canvas) {
            this.p1Canvas.width = boardWidth;
            this.p1Canvas.height = boardHeight;
            this.p2Canvas.width = boardWidth;
            this.p2Canvas.height = boardHeight;

            console.log(
                `Multiplayer canvases: ${this.p1Canvas.width}x${this.p1Canvas.height}, block size: ${BLOCK_SIZE}px`,
            );
        }

        console.log(
            `Canvas initialized: Phaser container ready, block size: ${BLOCK_SIZE}px`,
        );
    }

    /**
     * Calculate optimal block size based on viewport
     */

    /**
     * Initialize Phaser 4 game instance with WebGL rendering
     */
    async initializePhaserGame() {
        const Phaser = await loadPhaserLibrary();

        if (!Phaser?.Game || !Phaser.Scene) {
            throw new Error('Phaser core classes are unavailable.');
        }

        const PhaserRef = Phaser;
        console.log('[Phaser 4 Init] Starting initialization...', {
            version: PhaserRef.VERSION || 'Unknown',
            webglSupport: typeof PhaserRef.WEBGL !== 'undefined',
        });

        const BackgroundScene = createBackgroundScene(PhaserRef);
        const BoardScene = createBoardScene(PhaserRef);
        const MultiplayerBoardScene = createMultiplayerBoardScene(PhaserRef);

        const singleBoardWidth = COLS * BLOCK_SIZE;
        // Use only visible playfield for Phaser world (excludes hidden rows)
        const singleBoardHeight = ROWS * BLOCK_SIZE;

        this.singleBoardWidth = singleBoardWidth;
        this.phaserBaseWidth = singleBoardWidth;
        this.phaserBaseHeight = singleBoardHeight;

        // Phaser 4 Game Configuration
        const config = {
            // Renderer: Phaser 4 is WebGL-only (no Canvas renderer)
            type: PhaserRef.WEBGL,

            // Canvas dimensions: 10 blocks × 20 blocks (300×600 px)
            width: singleBoardWidth,
            height: singleBoardHeight,

            // Parent DOM container for Phaser canvas
            parent: 'phaser-game-container',

            // Transparent canvas to show WebGL theme backgrounds
            transparent: true,

            // Disable Phaser audio system (using custom SoundManager)
            audio: { noAudio: true },

            // Frame rate target
            fps: phaserFrameRateConfig(this.getResolvedDesktopSettings().targetFrameRate ?? 60),

            // Register initial scenes (multiplayer scenes added dynamically)
            scene: [BoardScene, BackgroundScene],

            // Scale Manager: NONE mode for pixel-perfect rendering
            scale: {
                mode: PhaserRef.Scale?.NONE ?? 0, // NONE = 0 (no scaling, exact pixel size)
                autoCenter: PhaserRef.Scale?.NO_CENTER ?? 0, // NO_CENTER = 0 (CSS handles positioning)
                width: singleBoardWidth,
                height: singleBoardHeight,
            },

            // High DPI support for crisp rendering on Retina displays
            resolution: window.devicePixelRatio || 1,

            // Disable Phaser physics (using custom physics system)
            physics: {
                default: false,
            },

            // WebGL render settings
            render: {
                antialias: true, // Smooth edges for blocks
                pixelArt: false, // Not pixel art style
                powerPreference: 'high-performance', // Prefer discrete GPU (e.g., NVIDIA over integrated)
            },

            // Post-boot callback for scene initialization
            callbacks: {
                postBoot: (game) => {
                    // Report the board GPU even when the theme needs no shared WebGL layers.
                    this.webglRenderer?.reportActiveRenderer?.(game.renderer?.gl);
                    // Online has its own canvas. Keep BackgroundScene updating on the hidden main game.
                    installPhaserRuntime(game, () => this.gameModeManager?.getCurrentMode()?.isActive
                        && this.gameModeManager.getCurrentModeId() === GAME_MODES.ONLINE_MULTIPLAYER);
                    console.log('[Phaser 4 Init] Post-boot callback started');

                    // Validate scene manager
                    if (!game.scene) {
                        console.error('[Phaser 4 Init] Scene manager not available');
                        return;
                    }

                    // Get scene references
                    this.backgroundScene = game.scene.getScene('BackgroundScene');
                    this.boardScene = game.scene.getScene('BoardScene');

                    // Validate scenes loaded correctly
                    if (!this.boardScene || !this.backgroundScene) {
                        console.error('[Phaser 4 Init] Scenes not found:', {
                            boardScene: !!this.boardScene,
                            backgroundScene: !!this.backgroundScene,
                        });
                        return;
                    }

                    // Store on both game object (for mode access) and this (for internal use)
                    game.BoardSceneClass = BoardScene;
                    this.BoardSceneClass = BoardScene;
                    game.MultiplayerBoardSceneClass = MultiplayerBoardScene;
                    this.MultiplayerBoardSceneClass = MultiplayerBoardScene;

                    // Log successful initialization
                    console.log('✅ Phaser 4 game initialized successfully');
                    console.log('  ├─ Canvas dimensions:', game.canvas.width, 'x', game.canvas.height);
                    console.log('  ├─ Logical size:', singleBoardWidth, 'x', singleBoardHeight);
                    console.log('  ├─ Device pixel ratio:', window.devicePixelRatio || 1);
                    console.log('  ├─ Board config: ROWS:', ROWS, 'HIDDEN_ROWS:', HIDDEN_ROWS);
                    console.log('  └─ Scenes loaded: BoardScene, BackgroundScene');

                    // Add CSS class for HUD styling
                    document.body.classList.add('phaser-hud-ready');

                    // Initialize HUD if game already started
                    if (this.gameState) {
                        this.updatePhaserStats();
                        this.refreshNextQueue();
                    }

                    // Apply quality settings to all scenes
                    this.applyEffectQuality(
                        this.settingsManager?.get().effectQuality ?? this.currentEffectQuality,
                    );
                },
            },
        };

        console.log('[Phaser 4 Init] Creating game with config:', {
            width: config.width,
            height: config.height,
            parent: config.parent,
            type: 'WEBGL',
            transparent: config.transparent,
        });

        // The board requires WebGL. Let startup surface the original failure.
        this.phaserGame = createPhaserGame(PhaserRef, config);
        console.log('[Phaser 4 Init] Game instance created successfully');
    }

    /**
     * Safely retrieve the active game state.
     * Prefers the current game mode, falls back to the legacy single-player state.
     * @returns {GameState|null}
     */
    getActiveGameState() {
        const currentMode = this.gameModeManager?.getCurrentMode?.();
        return currentMode?.gameState ?? this.gameState ?? null;
    }

    /**
     * Update Phaser HUD (score, level, lines).
     * @param {GameState|null} gameState
     */
    updatePhaserStats(gameState = this.getActiveGameState()) {
        if (!gameState) return;
        if (this.boardScene && typeof this.boardScene.updateStats === 'function') {
            this.boardScene.updateStats(gameState);
        }
    }

    /**
     * Update the next piece display via Phaser, falling back to canvas previews when necessary.
     * @param {GameState|null} gameState
     */
    refreshNextQueue(gameState = this.getActiveGameState()) {
        if (!gameState) return;
        if (this.boardScene && typeof this.boardScene.updateNextQueue === 'function') {
            this.boardScene.updateNextQueue(gameState.nextPieces);
        }
        updateNextQueue(gameState.nextPieces);
    }

    applyEffectQuality(level) {
        const quality = normalizeQuality(level || this.currentEffectQuality);
        this.currentEffectQuality = quality;

        if (this.boardScene?.setEffectQuality) {
            this.boardScene.setEffectQuality(quality);
        }

        if (this.multiplayerBoardScenes?.length) {
            this.multiplayerBoardScenes.forEach((scene) => scene?.setEffectQuality?.(quality));
        }

        // Local MP's live per-player boards hang off the ACTIVE MODE, not the
        // legacy array above — they never received the user's effect-quality
        // setting and ran at the BaseBoardScene default forever.
        const modeScenes = this.gameModeManager?.getCurrentMode()?.boardScenes;
        if (Array.isArray(modeScenes)) {
            modeScenes.forEach((scene) => scene?.setEffectQuality?.(quality));
        }

        if (this.webglRenderer?.setEffectQuality) {
            this.webglRenderer.setEffectQuality(quality);
        }

        if (this.backgroundScene) {
            this.backgroundScene.effectQuality = quality;
        }
    }

    /**
     * Apply display settings (Phase 1)
     * Resolution is always auto (native) - use renderScale for performance tuning
     * @param {Object} settings - Settings object with display configuration
     */
    async applyDisplaySettings(settings) {
        const resolvedSettings = this.getResolvedDesktopSettings(settings);
        const request = Symbol('display settings');
        this.displayRequest = request;

        const {
            displayMode, showFPSCounter, renderScale, enableAntialiasing,
        } = resolvedSettings;

        // Apply render scale for Three.js themes (affects GPU load significantly)
        if (renderScale !== undefined) {
            applyGlobalRenderScale(renderScale, this.themeManager);
            console.log(`[Display] Render scale set to: ${renderScale} (effective DPR: ${this.displayManager.getEffectivePixelRatio(renderScale)})`);
        }

        // Apply antialiasing setting for Three.js themes (setGlobalAntialias logs it)
        if (enableAntialiasing !== undefined) setGlobalAntialias(enableAntialiasing);

        try {
            const displays = await this.displayManager.getAvailableDisplays();
            if (this.displayRequest !== request) return false;
            const primary = displays[0];
            const width = primary?.workArea?.width ?? 1920;
            const height = primary?.workArea?.height ?? 1080;

            this.webglRenderer?.setInternalResolution(width, height, 'auto');

            // Apply display mode (only when it changed: quality and FPS edits come here too)
            const applied = await this.displayManager.applyDisplayMode(displayMode, { width, height });
            if (this.displayRequest !== request) return false;

            // Apply FPS counter visibility
            if (showFPSCounter !== undefined) {
                if (showFPSCounter) {
                    this.showFPSCounter();
                } else {
                    this.hideFPSCounter();
                }
            }

            if (!applied) return false;
            window.dispatchEvent(new CustomEvent('displaySettingsChanged', {
                detail: { displayMode, width, height },
            }));

            console.log('[Display] Display settings applied successfully');
            return true;
        } catch (error) {
            console.error('[Display] Failed to apply display settings:', error);
            return false;
        }
    }

    /**
     * Show FPS counter
     */
    showFPSCounter() {
        // Use enhanced performance monitor instead of legacy FPS counter
        performanceMonitor.enable();
        performanceMonitor.showPerformanceOverlay();

        // Update quality mode in performance monitor
        const settings = this.settingsManager?.settings;
        if (settings?.effectQuality) {
            performanceMonitor.setQualityMode(settings.effectQuality);
        }

        // Legacy FPS counter (keep for compatibility)
        if (!this.fpsCounter.element) {
            this.fpsCounter.element = document.getElementById('fps-counter');
        }

        if (this.fpsCounter.element) {
            this.fpsCounter.element.classList.add('hidden'); // Hide legacy counter
            this.stopFPSMonitor();
            console.log('[FPS] Enhanced performance monitor shown');
        }
    }

    /**
     * Hide FPS counter
     */
    hideFPSCounter() {
        // Hide enhanced performance monitor
        performanceMonitor.hidePerformanceOverlay();

        // Legacy FPS counter (keep for compatibility)
        if (!this.fpsCounter.element) {
            this.fpsCounter.element = document.getElementById('fps-counter');
        }

        if (this.fpsCounter.element) {
            this.fpsCounter.element.classList.add('hidden');
            this.stopFPSMonitor();
            console.log('[FPS] Performance monitor hidden');
        }
    }

    syncPerformanceMonitorSampling() {
        if (!desktopRuntimeConfig.isElectron || !performanceMonitor.enabled) {
            return;
        }

        const hasRunningMode = !!this.gameModeManager?.getCurrentMode()?.isRunning;
        performanceMonitor.setSamplingReason('gameplay', hasRunningMode);
    }

    /**
     * Update FPS counter
     */
    updateFPSCounter(currentTime = performance.now(), { recordFrame = true } = {}) {
        if (!this.fpsCounter.element) {
            this.fpsCounter.element = document.getElementById('fps-counter');
        }

        let stats = null;

        if (this.frameRateController) {
            const shouldRecord = recordFrame && !this.frameRateController.isRunning;
            stats = shouldRecord
                ? this.frameRateController.recordFrame(currentTime)
                : this.frameRateController.getStats();
            const currentFPS = stats.current;

            if (Number.isFinite(currentFPS) && currentFPS > 0) {
                this.fpsCounter.fps = currentFPS;
            }
        } else if (recordFrame) {
            this.fpsCounter.frames++;
            const elapsed = currentTime - this.fpsCounter.lastTime;

            if (elapsed >= 1000) {
                this.fpsCounter.fps = Math.round((this.fpsCounter.frames * 1000) / elapsed);
                this.fpsCounter.frames = 0;
                this.fpsCounter.lastTime = currentTime;
            }
        }

        this.fpsCounter.lastTime = currentTime;

        if (this.fpsCounter.element && !this.fpsCounter.element.classList.contains('hidden')) {
            const displayFPS = Number.isFinite(this.fpsCounter.fps) && this.fpsCounter.fps > 0
                ? Math.round(this.fpsCounter.fps)
                : '--';

            let gpuText = '';
            if (window.activeGPURenderer) {
                // Shorten renderer string for display
                // remove ANGLE (...) wrapper if present
                let simpleName = window.activeGPURenderer;
                const angleMatch = simpleName.match(/ANGLE \((.+)\)/);
                if (angleMatch) simpleName = angleMatch[1];

                // take first part if comma separated (often "Vendor, Card")
                const parts = simpleName.split(',');
                if (parts.length > 1) simpleName = parts[1].trim(); // Usually the card name is second
                else simpleName = parts[0];

                gpuText = ` | ${simpleName}`;
            }

            this.fpsCounter.element.textContent = `${displayFPS} FPS${gpuText}`;
        }
    }

    startFPSMonitor() {
        if (this.fpsCounter.rafId != null) {
            return;
        }

        const tick = (time) => {
            this.updateFPSCounter(time, { recordFrame: false });
            this.fpsCounter.rafId = requestAnimationFrame(tick);
        };

        this.fpsCounter.rafId = requestAnimationFrame(tick);
    }

    stopFPSMonitor() {
        if (this.fpsCounter.rafId != null) {
            cancelAnimationFrame(this.fpsCounter.rafId);
            this.fpsCounter.rafId = null;
        }
    }

    startBackgroundScene() {
        if (!this.phaserGame || !this.backgroundScene || !this.webglRenderer) {
            return;
        }

        if (!this.phaserGame.scene.isActive('BackgroundScene')) {
            const targetFrameRate = this.settingsManager?.get?.()?.targetFrameRate ?? 60;
            this.phaserGame.scene.start('BackgroundScene', {
                webglRenderer: this.webglRenderer,
                themeManager: this.themeManager,
                effectQuality: this.currentEffectQuality,
                targetFrameRate,
            });
        }
    }

    activatePhaserMultiplayerUI() {
        if (typeof document !== 'undefined') {
            document.body.classList.add('phaser-multiplayer-active');
        }
    }

    deactivatePhaserMultiplayerUI() {
        if (typeof document !== 'undefined') {
            document.body.classList.remove('phaser-multiplayer-active');
        }
    }

    resizePhaserGame(width, height, disableAutoCenter = false) {
        if (this.phaserGame) {
            const PhaserRef = typeof window !== 'undefined' ? window.Phaser : null;

            // Disable auto-centering for multiplayer mode to allow proper viewport positioning
            if (disableAutoCenter && PhaserRef) {
                this.phaserGame.scale.autoCenter = PhaserRef.Scale.NO_CENTER;
            } else if (PhaserRef) {
                // Re-enable auto-centering for single-player mode
                this.phaserGame.scale.autoCenter = PhaserRef.Scale.CENTER_BOTH;
            }

            this.phaserGame.scale.resize(width, height);
        }
    }

    movePhaserGameToContainer(containerId) {
        if (!this.phaserGame || !this.phaserGame.canvas) return;

        const targetContainer = document.getElementById(containerId);
        if (targetContainer && this.phaserGame.canvas.parentElement) {
            // Move the Phaser canvas to the new container
            targetContainer.appendChild(this.phaserGame.canvas);
            console.log(`[Phaser] Moved game canvas to ${containerId}`);
        }
    }

    pauseSinglePlayerScene() {
        if (this.phaserGame && this.phaserGame.scene.isActive('BoardScene')) {
            this.phaserGame.scene.pause('BoardScene');
        }
    }

    resumeSinglePlayerScene() {
        if (this.phaserGame && !this.phaserGame.scene.isActive('BoardScene')) {
            this.phaserGame.scene.resume('BoardScene');
        }
    }

    getMultiplayerViewports() {
        const width = this.singleBoardWidth;
        const height = this.phaserBaseHeight;
        const gap = this.multiplayerBoardGap;
        const borderWidth = 4; // Border width from CSS

        // Viewports define where on the canvas each scene renders
        // The borders are overlays on top of the content, so we need to position
        // the viewports to account for the border width to prevent clipping
        const viewports = [
            {
                x: borderWidth, // Start after left border
                y: 0,
                width: width - (borderWidth * 2), // Account for both left and right borders
                height,
            },
            {
                x: width + gap + borderWidth, // Start after left border for second player
                y: 0,
                width: width - (borderWidth * 2), // Account for both left and right borders
                height,
            },
        ];
        console.log('[Multiplayer] Calculated viewports:', viewports);
        console.log('[Multiplayer] Board width:', width, 'height:', height, 'gap:', gap, 'border width:', borderWidth);
        return viewports;
    }

    ensureMultiplayerBoardScenes() {
        return new Promise((resolve, reject) => {
            if (!this.phaserGame || !this.MultiplayerBoardSceneClass) {
                console.error('[Multiplayer] Phaser game or MultiplayerBoardScene class not available');
                reject(new Error('Phaser game or scene class not available'));
                return;
            }

            const sceneManager = this.phaserGame.scene;
            const viewports = this.getMultiplayerViewports();

            // Stop and remove existing scenes if they exist
            ['MultiplayerBoardScene1', 'MultiplayerBoardScene2'].forEach((key) => {
                const existingScene = sceneManager.getScene(key);
                if (existingScene) {
                    if (sceneManager.isActive(key)) {
                        sceneManager.stop(key);
                    }
                    sceneManager.remove(key);
                }
            });

            console.log('[Multiplayer] Creating multiplayer board scene instances...');

            // Create scene instances manually with unique keys
            const scene1 = new this.MultiplayerBoardSceneClass('MultiplayerBoardScene1');
            const scene2 = new this.MultiplayerBoardSceneClass('MultiplayerBoardScene2');

            console.log('[Multiplayer] Scene instances created:', scene1, scene2);
            console.log('[Multiplayer] Scene keys:', scene1.scene?.key, scene2.scene?.key);

            // Add the scene instances to Phaser
            const addResult1 = sceneManager.add('MultiplayerBoardScene1', scene1, false);
            const addResult2 = sceneManager.add('MultiplayerBoardScene2', scene2, false);

            console.log('[Multiplayer] Add results:', addResult1, addResult2);

            // Store scene references
            this.multiplayerBoardScenes = [scene1, scene2];

            // Configuration data for init()
            const scene1Config = {
                playerId: 1,
                viewport: viewports[0],
                playerLabel: 'PLAYER 1',
                getPendingGarbage: () => this.multiplayerState?.getGarbageQueue(1).getTotalLines() ?? 0,
            };

            const scene2Config = {
                playerId: 2,
                viewport: viewports[1],
                playerLabel: 'PLAYER 2',
                getPendingGarbage: () => this.multiplayerState?.getGarbageQueue(2).getTotalLines() ?? 0,
            };

            console.log('[Multiplayer] About to start scenes...');
            console.log('[Multiplayer] Scene manager keys:', sceneManager.keys);

            // Start the scenes with their configuration
            sceneManager.start('MultiplayerBoardScene1', scene1Config);
            sceneManager.start('MultiplayerBoardScene2', scene2Config);

            console.log('[Multiplayer] Scenes started');
            console.log(
                '[Multiplayer] Active scenes:',
                sceneManager.isActive('MultiplayerBoardScene1'),
                sceneManager.isActive('MultiplayerBoardScene2'),
            );

            // Scenes are created synchronously, so they're already ready!
            // Just do the setup immediately
            console.log('[Multiplayer] Both scenes created successfully');

            // Debug: Check canvas state
            if (this.phaserGame.canvas) {
                const { canvas } = this.phaserGame;
                const computedStyle = window.getComputedStyle(canvas);
                const rect = canvas.getBoundingClientRect();

                console.log('[Multiplayer] Canvas dimensions:', canvas.width, 'x', canvas.height);
                console.log('[Multiplayer] Canvas style:', canvas.style.width, 'x', canvas.style.height);
                console.log('[Multiplayer] Canvas parent:', canvas.parentElement?.id);
                console.log('[Multiplayer] Canvas display:', computedStyle.display);
                console.log('[Multiplayer] Canvas visibility:', computedStyle.visibility);
                console.log('[Multiplayer] Canvas opacity:', computedStyle.opacity);
                console.log('[Multiplayer] Canvas position on screen:', rect);
                console.log('[Multiplayer] Canvas z-index:', computedStyle.zIndex);

                // Check viewport settings
                console.log(
                    '[Multiplayer] Scene 1 viewport:',
                    scene1.cameras?.main?.x,
                    scene1.cameras?.main?.y,
                    scene1.cameras?.main?.width,
                    scene1.cameras?.main?.height,
                );
                console.log(
                    '[Multiplayer] Scene 2 viewport:',
                    scene2.cameras?.main?.x,
                    scene2.cameras?.main?.y,
                    scene2.cameras?.main?.width,
                    scene2.cameras?.main?.height,
                );
            }

            // Set effect quality
            this.multiplayerBoardScenes.forEach((sceneInstance) => {
                sceneInstance?.setEffectQuality?.(this.currentEffectQuality);
            });

            // Initial sync
            this.syncMultiplayerBoardScenes();

            // Resolve immediately
            resolve();
        });
    }

    teardownMultiplayerBoardScenes() {
        if (!this.phaserGame) return;
        const sceneManager = this.phaserGame.scene;
        ['MultiplayerBoardScene1', 'MultiplayerBoardScene2'].forEach((key) => {
            if (sceneManager.isActive(key)) {
                sceneManager.stop(key);
            }
        });
        this.multiplayerBoardScenes = [];
    }

    syncMultiplayerBoardScenes() {
        if (!this.multiplayerBoardScenes || this.multiplayerBoardScenes.length === 0) return;
        const [scene1, scene2] = this.multiplayerBoardScenes;
        if (scene1 && this.multiplayerState?.player1) {
            scene1.syncFromGameState(this.multiplayerState.player1);
        }
        if (scene2 && this.multiplayerState?.player2) {
            scene2.syncFromGameState(this.multiplayerState.player2);
        }
    }

    /**
     * Initialize all manager systems
     */
    scheduleDeferredStartupTask(label, task, options = {}) {
        let cancelTask = null;
        let cancelled = false;
        const queueEntry = {
            start: () => {
                if (cancelled || cancelTask) {
                    return cancelTask;
                }

                cancelTask = scheduleBrowserIdleTask(async () => {
                    performanceMonitor.recordEvent('startup_deferred_task_started', { label });
                    await task();
                    performanceMonitor.recordEvent('startup_deferred_task_completed', { label });
                }, options);
                return cancelTask;
            },
        };

        if (this.deferredStartupTasksEnabled || !desktopRuntimeConfig.isElectron) {
            queueEntry.start();
        } else {
            this.deferredStartupTaskQueue.push(queueEntry);
        }

        const cleanup = () => {
            cancelled = true;
            cancelTask?.();
            this.deferredStartupTaskQueue = this.deferredStartupTaskQueue.filter((entry) => entry !== queueEntry);
        };

        this.cleanupHandlers.push(cleanup);
        return cleanup;
    }

    applyPackagedWindowsFirstRunDisplayPolicy() {
        if (!isPackagedWindowsRuntime() || !this.displayManager || !this.settingsManager) {
            return;
        }

        if (isPackagedWindowsWebParityProfile()) {
            return;
        }

        if (this.settingsManager.hasPersistedSettings?.()) {
            return;
        }

        const currentSettings = this.settingsManager.get();
        const recommendedSettings = getPackagedWindowsRecommendedSettings({
            screenWidth: typeof window !== 'undefined' ? window.screen.width : 1920,
            screenHeight: typeof window !== 'undefined' ? window.screen.height : 1080,
            devicePixelRatio: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
            monitorRefreshRate: this.frameRateController?.monitorRefreshRate || 60,
        });

        if (!recommendedSettings) {
            return;
        }

        const hasChanges = currentSettings.renderScale !== recommendedSettings.renderScale
            || currentSettings.effectQuality !== recommendedSettings.qualityTier
            || currentSettings.targetFrameRate !== recommendedSettings.targetFrameRate;
        if (!hasChanges) return;

        this.settingsManager.persistDesktopPolicy(recommendedSettings);
        performanceMonitor.recordEvent('desktop_first_run_display_policy_applied', {
            renderScale: recommendedSettings.renderScale,
            qualityTier: recommendedSettings.qualityTier,
            targetFrameRate: recommendedSettings.targetFrameRate,
            screenWidth: typeof window !== 'undefined' ? window.screen.width : null,
            screenHeight: typeof window !== 'undefined' ? window.screen.height : null,
            devicePixelRatio: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : null,
        });
    }

    async initializeManagers() {
        // High score and demo managers lazily initialize their IndexedDB handles on first use.
        // Do not block desktop startup on storage availability.
        this.highScoreManager = new HighScoreManager();
        steamService.records.manager = this.highScoreManager;
        this.highScoreManager.recoverPendingRuns();
        this.demoManager = new DemoManager();

        // Settings
        if (!this.settingsManager) {
            this.settingsManager = new SettingsManager();
            this.settingsManager.load();
        } else {
            this.settingsManager.ensureStorageReady();
        }
        if (typeof window !== 'undefined') {
            window.settingsManager = this.settingsManager;
        }
        let currentSettings = this.settingsManager.get();
        setPieceLockRippleCss(currentSettings.pieceLockRippleColor);
        applyReduceFlashingClass(currentSettings.reduceFlashing === true);
        document.documentElement?.classList?.toggle('sb-reduce-motion', currentSettings.reducedMotion === true);

        // Display manager (Phase 1)
        this.displayManager = new DisplayManager();
        console.log('[DisplayManager] Initialized', {
            isElectron: this.displayManager.isElectron,
        });
        this.applyPackagedWindowsFirstRunDisplayPolicy();
        if (shouldUseDesktopPerformancePolicy()) {
            const startupPerformancePolicy = this.resolveDesktopPerformancePolicy();
            await this.applyDesktopPerformancePolicy(startupPerformancePolicy, {
                persist: false,
                reason: 'startup',
            });
        } else {
            this.desktopPerformancePolicy = null;
            this.desktopPerformanceOverrides = {};
            setActiveDesktopPerformancePolicy(null);
            if (typeof window !== 'undefined') {
                window.desktopPerformancePolicy = null;
            }
        }

        // Initialize FPS counter element
        this.fpsCounter.element = document.getElementById('fps-counter');

        // Apply display/frame settings immediately
        const resolvedSettings = this.getResolvedDesktopSettings(this.settingsManager.get());
        currentSettings = resolvedSettings;
        await this.applyDisplaySettings(resolvedSettings);
        await this.applyFrameRateSettings(resolvedSettings);
        if (shouldUseDesktopPerformancePolicy()) {
            this.startDynamicResolutionMonitoring();
        }

        // Modal manager (gamepad controller will be set after it's created)
        this.modalManager = new ModalManager();

        // Audio
        if (!this.soundManager) {
            this.soundManager = new SoundManager();
        }
        const deferStartupAudio = shouldDeferStartupAudio();
        // Sync volume settings immediately after creation/loading
        if (this.soundManager) {
            this.soundManager.setMusicVolume(currentSettings.musicVolume);
            this.soundManager.setSFXVolume(currentSettings.sfxVolume);
            this.soundManager.setSoundSet(currentSettings.soundSet);
        }
        if (!Array.isArray(this.soundManager.songsData) || this.soundManager.songsData.length === 0) {
            if (deferStartupAudio) {
                performanceMonitor.recordEvent('startup_audio_init_deferred', {
                    profile: desktopRuntimeConfig.windowsProfile,
                });
            } else {
                await this.soundManager.initializeTracks();
                introMusicInitialized = true;
            }
        } else {
            this.soundManager.populateMusicDropdown();
            introMusicInitialized = true;
        }
        if (!deferStartupAudio
            && typeof this.soundManager.isMusicPlaying === 'function'
            && !this.soundManager.isMusicPlaying()) {
            this.soundManager.startBackgroundMusic();
        }

        const audioUnlockController = new AbortController();
        this.cleanupHandlers.push(() => audioUnlockController.abort());
        const resumeAudio = () => {
            this.soundManager.resumeAudioContext();
            if (this.soundManager?.ensureTrackPlaybackSynced) {
                this.soundManager.ensureTrackPlaybackSynced({
                    reason: 'user-gesture-audio-unlock',
                    force: true,
                }).catch((error) => {
                    console.warn('[Audio] Failed to resync background music after user gesture:', error);
                });
            } else if (this.soundManager?.startBackgroundMusic) {
                this.soundManager.startBackgroundMusic();
            }
            audioUnlockController.abort();
        };
        document.addEventListener('click', resumeAudio, { signal: audioUnlockController.signal });
        document.addEventListener('keydown', resumeAudio, { signal: audioUnlockController.signal });
        // Theme manager
        this.themeCollection = getThemeCollection();
        sanitizeCollectionThemeSetting(this);
        this.themeManager = new ThemeManager(this.webglRenderer, {
            audioManager: this.soundManager,
            themeCollection: this.themeCollection,
            runtimeConfig: desktopRuntimeConfig,
        });
        if (typeof window !== 'undefined') {
            window.themeManager = this.themeManager;
        }
        if (this.themeManager?.suspendThemes) {
            this.themeManager.suspendThemes();
        }

        // Set cross-references between managers
        this.soundManager.settingsManager = this.settingsManager;
        this.soundManager.themeManager = this.themeManager;

        // Input controller
        this.inputController = new InputController();

        // Gamepad controller
        this.gamepadController = new GamepadController();
        this.gamepadController.initialize();
        // Plan §1.5: updateGame advances pad DAS via window.gamepadController
        // (same idiom as window.inputController below) — this assignment was
        // missing, so pad hold-to-repeat never ticked in any single-board mode.
        // Phase 5.4 replaces the global with per-player DAS state in GameState.
        window.gamepadController = this.gamepadController;

        // Connect gamepad controller to modal manager
        this.modalManager.setGamepadController(this.gamepadController);

        // Set pause/resume callbacks for gamepad
        this.gamepadController.setPauseCallbacks(
            () => this.pauseGame(),
            () => this.resumeGame(),
        );

        // Initialize gamepad with custom bindings from settings
        const settings = this.settingsManager.get();
        this.gamepadController.updateBindings(
            settings.gamepadBindings,
            settings.player2GamepadBindings,
            settings.player3GamepadBindings,
            settings.player4GamepadBindings,
        );
        if (settings.gamepadDeadzone !== undefined) {
            this.gamepadController.updateDeadzone(settings.gamepadDeadzone);
        }
        if (settings.gamepadEnabled) {
            this.gamepadController.enable();
        }

        // Game mode UI
        this.gameModeUI = new GameModeUI();

        // Set initial mode from settings
        const savedMode = this.settingsManager.get().gameMode || 'single';
        this.gameModeUI.setModeFromSettings(savedMode);

        console.log('✅ All managers initialized');

        const isBaselineProfile = isPackagedWindowsBaselineProfile();
        const isSafeMode = isPackagedWindowsSafeMode();

        if (!isSafeMode) {
            this.scheduleDeferredStartupTask('steam-cloud-sync', async () => {
                const { default: SteamCloudSyncManager } = await import('./core/steam/steam-cloud-sync.js');
                if (this.isCleaningUp) return;
                this.cloudSyncManager = new SteamCloudSyncManager({
                    themeCollection: this.themeCollection,
                    getOdysseyState: () => this.gameModeManager?.getMode?.('odyssey')?.odysseyState,
                    settingsManager: this.settingsManager,
                    highScoreManager: this.highScoreManager,
                });
                this.cloudSyncManager.initialize();
                if (typeof window !== 'undefined') {
                    window.cloudSyncManager = this.cloudSyncManager;
                }
            }, {
                delayMs: isBaselineProfile ? 4200 : 1200,
                timeout: isBaselineProfile ? 4500 : 2500,
            });
        }

        this.scheduleDeferredStartupTask('local-storage-warmup', async () => {
            const results = await Promise.allSettled([
                this.highScoreManager?.init?.(),
                this.demoManager?.init?.(),
            ]);
            results.forEach((result, index) => {
                if (result.status !== 'rejected') {
                    return;
                }

                const label = index === 0 ? 'high-score-db' : 'demo-db';
                console.warn(`[Startup] Deferred ${label} initialization failed:`, result.reason);
            });
        }, {
            delayMs: isBaselineProfile ? 2400 : 450,
            timeout: isBaselineProfile ? 3200 : 2000,
        });

        if (!isSafeMode) {
            const desktopHub = isBaselineProfile ? [1800, 2400] : [220, 1800];
            const browserHub = isBaselineProfile ? [4800, 5000] : [1600, 3000];
            const [hubDelayMs, hubTimeoutMs] = desktopRuntimeConfig.isElectron ? desktopHub : browserHub;
            this.scheduleDeferredStartupTask('global-serenity-hub', async () => {
                const hub = await this.initializeGlobalSerenityHub();
                if (isBaselineProfile && !this.isCleaningUp && document.body.classList.contains('start-modal-open')) {
                    hub?.prepareWorlds();
                }
            }, {
                delayMs: hubDelayMs,
                timeout: hubTimeoutMs,
            });
        } else {
            performanceMonitor.recordEvent('startup_global_hub_deferred', {
                safeMode: true,
            });
        }

        // this.startBackgroundScene(); // Moved to end of init
        this.applyEffectQuality(this.settingsManager.get().effectQuality);
    }

    /**
     * Initialize global Serenity Hub (works in all game modes)
     */
    async initializeGlobalSerenityHub() {
        if (this.serenityHub) {
            return this.serenityHub;
        }
        if (this.globalSerenityHubInitPromise) {
            return this.globalSerenityHubInitPromise;
        }

        console.log('[Main] Initializing global Serenity Hub...');
        this.globalSerenityHubInitPromise = (async () => {
            const { SerenityHub } = await loadSerenityHub();
            if (this.isCleaningUp) return null;

            this.serenityHub = SerenityHub.forGame(this, themeCollectionDependencies(this), toggleFullScreen);
            console.log('✅ Global Serenity Hub initialized');
            return this.serenityHub;
        })();

        try {
            return await this.globalSerenityHubInitPromise;
        } finally {
            if (!this.serenityHub) {
                this.globalSerenityHubInitPromise = null;
            }
        }
    }

    /**
     * Initialize GameModeManager with all dependencies
     */
    initializeGameModeManager() {
        console.log('[Main] Initializing GameModeManager...');

        this.gameModeManager = new GameModeManager({
            ...themeCollectionDependencies(this),
            phaserGame: this.phaserGame,
            soundManager: this.soundManager,
            themeManager: this.themeManager,
            prepareInitialTheme: () => !isPackagedWindowsSafeMode() && this.loadInitialTheme(),
            settingsManager: this.settingsManager,
            highScoreManager: this.highScoreManager,
            modalManager: this.modalManager,
            gamepadController: this.gamepadController,
            inputController: this.inputController,
            frameRateController: this.frameRateController,
            BoardSceneClass: this.BoardSceneClass || null,
            MultiplayerBoardSceneClass: this.MultiplayerBoardSceneClass || null,
            getMultiplayerPhysicsCallbacks: (...args) => this.getMultiplayerPhysicsCallbacks(...args),
        });

        const savedMode = this.settingsManager?.get()?.gameMode || GAME_MODES.SINGLE_PLAYER;
        // Odyssey warms like the other modes (perf audit 2026-10-28). It was skipped as
        // 'odyssey-loads-on-start', but nothing starts it on launch: the menu opens on its card,
        // and its code (the mode and the board's ~0.8 MB chunk) then loaded on Play, inside the
        // loading cover. Its constructor only reads the save.
        if (!isPackagedWindowsSafeMode()) {
            this.scheduleDeferredStartupTask('warm-selected-mode', async () => {
                await this.gameModeManager.preloadMode(savedMode);
            }, {
                delayMs: isPackagedWindowsBaselineProfile() ? 3600 : 900,
                timeout: isPackagedWindowsBaselineProfile() ? 4200 : 2500,
            });
        } else {
            performanceMonitor.recordEvent('startup_mode_warmup_skipped', {
                safeMode: true,
                mode: savedMode,
            });
        }

        // Initialize RichPresenceManager with GameModeManager for automatic updates
        richPresenceManager.initialize(this.gameModeManager);

        // Subscribe to mode events
        this.gameModeManager.on('modeActivated', ({ modeId }) => {
            console.log(`[Main] Mode activated: ${modeId}`);
            this.serenityHub?.cancelGuidedSession();
        });
        this.gameModeManager.on('modeStarted', ({ modeId }) => {
            console.log(`[Main] Mode started: ${modeId}`);
            this.syncPerformanceMonitorSampling();
            syncRandomThemeRotation(this);
        });

        this.gameModeManager.on('modeStopped', ({ modeId }) => {
            console.log(`[Main] Mode stopped: ${modeId}`);
            this.serenityHub?.cancelGuidedSession();
            this.syncPerformanceMonitorSampling();
            syncRandomThemeRotation(this);
        });
        // Setup start button click handler (for old button-based UI)
        const startGameBtn = document.getElementById('start-game-btn');
        if (startGameBtn) {
            const onStart = async () => {
                try {
                    // Get the currently selected mode from UI
                    const selectedMode = this.gameModeUI.getMode();

                    // Activate the mode (if not already active)
                    this.startPostMenuRenderer();
                    await this.gameModeManager.activateMode(selectedMode);
                    if (!this.gameModeManager.isModeActive(selectedMode)) return;

                    // Start the game
                    await this.gameModeManager.startCurrentMode();
                    if (this.soundManager?.ensureTrackPlaybackSynced) {
                        await this.soundManager.ensureTrackPlaybackSynced({
                            reason: 'legacy-start-button',
                            force: true,
                        });
                    }

                    // Hide start modal
                    this.modalManager.hideAll();
                } catch (error) {
                    console.error('[Main] Failed to start game:', error);
                    window.dispatchEvent(new CustomEvent('serenity:toast', { detail: { type: 'error', message: `The game could not start. ${error.message}` } }));
                }
            };
            startGameBtn.addEventListener('click', onStart);
            this.cleanupHandlers.push(() => startGameBtn.removeEventListener('click', onStart));
        }

        // Deprecated: Keep legacy gameState for backward compatibility
        // This will be removed once all code is migrated to use GameModeManager
        this.gameState = new GameState();

        console.log('✅ GameModeManager initialized');
    }

    /** Intro, idle work and a fast first click share the same initial selection. */
    async loadInitialTheme() {
        const tm = this.themeManager;
        if (this.isCleaningUp || !tm || tm.isDisposed) return null;
        if (tm.switchDrainPromise) return tm.switchDrainPromise;
        // A later menu selection owns the world even while its scene is parked or rebuilding.
        if (tm.themeIntentGeneration || tm.activeTheme || tm.pendingThemeInstance || tm.pendingThemeName) return null;
        this.webglRenderer?.prepareForThemes?.();
        const settings = this.settingsManager.get();
        let initialTheme = 'forest'; // default
        const startedAt = typeof performance !== 'undefined' && performance.now
            ? performance.now()
            : Date.now();

        switch (settings.backgroundMode) {
        case 'Specific':
            initialTheme = settings.backgroundTheme || 'forest';
            break;
        case 'Level':
            initialTheme = this.themeManager.restartLevelJourney(1, settings.backgroundTheme);
            break;
        case 'Random':
            // Its timer starts with a game (syncRandomThemeRotation), never on the menu.
            initialTheme = this.themeManager.getRandomTheme();
            break;
        default:
            break;
        }

        performanceMonitor.recordEvent('startup_initial_theme_started', { theme: initialTheme });
        await this.themeManager.switchTheme(initialTheme);
        if (this.isCleaningUp || tm.isDisposed || tm !== this.themeManager) return null;
        performanceMonitor.recordEvent('startup_initial_theme_ready', {
            theme: initialTheme,
            durationMs: (typeof performance !== 'undefined' && performance.now
                ? performance.now()
                : Date.now()) - startedAt,
        });
        console.log(`✅ Initial theme loaded: ${initialTheme}`);
        return initialTheme;
    }

    /**
     * Race a promise against a time budget that RESOLVES (never rejects) on timeout,
     * so a slow/hung step can never stall boot. Used for the pre-intro theme warm.
     * @param {Promise} promise
     * @param {number} ms
     * @param {string} label
     * @returns {Promise<void>}
     */
    _withStartupBudget(promise, ms, label) {
        let timer;
        return Promise.race([
            Promise.resolve(promise).catch((error) => {
                console.warn(`[Main] ${label} failed (non-fatal):`, error?.message || error);
            }),
            new Promise((resolve) => {
                timer = setTimeout(() => {
                    console.warn(`[Main] ${label} exceeded ${ms}ms budget — continuing boot`);
                    resolve();
                }, ms);
            }),
        ]).finally(() => clearTimeout(timer));
    }

    /**
     * AAA "compile shaders during the studio-logo / loading splash" step: while the
     * startup splash covers the screen and the intro renderer has NOT started yet
     * (uncontested GPU), load + fully warm the first gameplay theme's WebGPU pipelines
     * and park it, so the first mode entry is an instant resume. Fully time-budgeted so
     * it can never stall boot; on timeout/failure the deferred warm and animated loading
     * cover still protect entry. Disable with ?noThemeWarm=1.
     * @returns {Promise<void>}
     */
    async prepareFirstThemeBeforeIntro() {
        try {
            // LOAD + fully WARM the selected theme BEFORE the intro/warp, on the uncontested
            // GPU, so first mode entry is an instant resume. This keeps the theme's WebGPU
            // renderer alive during the warp — SAFE now because the warp REUSES the intro's
            // GPUDevice (BootWarpTransition({ device })), so it's theme-device + shared-intro/
            // warp-device = 2 contexts (works), not 3 (which blanked the warp on heavy themes).
            // Async render-pipeline sessions need the WebGPU backend prototype resolved before a
            // theme starts (the app has loaded 'three/webgpu' early, so this settles at once).
            const asyncPipelinesReady = Promise.all([
                this.themeManager?.preloadAsyncRenderPipelines?.(),
                probeWebGPUAdapter(), // navigator.gpu can exist with no adapter: the ident hold's style
            ]);
            await this._withStartupBudget(this.loadInitialTheme(), 6500, 'pre-intro initial theme load');

            if (typeof window !== 'undefined') {
                const params = new URLSearchParams(window.location.search || '');
                if (params.get('noThemeWarm') === '1') {
                    return; // skip only the warm; theme is already loaded above
                }
            }

            // Finish the ident REVEAL, then switch the splash to its looping hold (.sb-lit):
            // the one-shot reveal keyframes are parked and transform/opacity loops keep it
            // moving on the compositor while the warm runs behind it.
            await this._withStartupBudget(asyncPipelinesReady, 2000, 'async pipeline preload');
            await this._finishStartupRevealBeforeWarm();

            // Generous budget (15s) so heavy themes (neon-district) actually FINISH compiling
            // and stabilize before the warp — the user accepts a longer logo splash for this.
            await this._withStartupBudget(this.warmInitialThemeForFirstEntry(), 15000, 'pre-intro theme warm');
        } catch (error) {
            console.warn('[Main] prepareFirstThemeBeforeIntro failed (non-fatal):', error);
        }
    }

    /**
     * Wait until the studio-ident entrance reveal (~1.65s) has played out, then add
     * `.sb-lit`: the one-shot reveal keyframes are parked and the hold loops (orbiting
     * arcs, glow breathe, glint, sheen — transform/opacity only) take over, so the splash
     * keeps moving on the compositor while the theme warm runs behind it.
     * @returns {Promise<void>}
     */
    async _finishStartupRevealBeforeWarm() {
        try {
            // Under the photosensitivity warning the loading screen is covered: the hold is parked
            // for when the warning lifts and the warm begins now (ui/startup-shell-clock.js).
            await afterStartupShellReveal(1650, () => {
                const shell = document.getElementById('startup-shell');
                if (!shell) return;
                // No async pipelines (rollback / no WebGPU): the warm compiles synchronously,
                // which stalls the compositor itself, so moving loops would stop and jump. Keep
                // the old static hold there (a sync-renderer theme pauses it: startup-ident-hold).
                if (identHoldIsStatic(this.themeManager)) shell.classList.add('sb-lit--static');
                shell.classList.add('sb-lit');
            });
        } catch (error) {
            // non-fatal
        }
    }

    /**
     * Warm the first gameplay theme's WebGPU pipelines during the idle window, so the
     * first mode entry is an instant quick-resume instead of a ~1s cold createScene
     * freeze. Heavy themes only (light ones already enter instantly). Best-effort +
     * non-blocking; disable with ?noThemeWarm=1.
     * @returns {Promise<void>}
     */
    async warmInitialThemeForFirstEntry() {
        try {
            if (typeof window !== 'undefined') {
                const params = new URLSearchParams(window.location.search || '');
                if (params.get('noThemeWarm') === '1') {
                    return;
                }
            }

            const tm = this.themeManager;
            if (!tm || typeof tm.prewarmTheme !== 'function') {
                return;
            }

            // The theme the first mode entry will resume — WHATEVER the user selected.
            const themeName = tm.pendingThemeName || tm.activeThemeName;
            if (!themeName) {
                return;
            }

            // Straight-into-Odyssey: stay out of the board's ~20s post-reveal compile window
            // (a concurrent second WebGPU scene compile = mid-play freezes; see startup-warm.js).
            await deferThemeWarmWhileOdysseyLoads(this.gameModeManager, 25000);

            // Warm the selected theme regardless of its performance class. Heavy WebGPU
            // themes avoid a ~0.4-0.8s cold-build freeze on first entry; light themes are
            // already fast, but warming them too keeps first-entry uniform for ALL ~70
            // themes and is robust to a theme being (mis)classified or growing heavier over
            // time. Cost for light themes is small and absorbed by the ident-hold window;
            // prewarmTheme() has its own guards and the resume safety-net makes the worst
            // case identical to no-warm. (Disable everything with ?noThemeWarm=1.)
            // Boots that skipped the intro never ran its preload; the warm and later loading
            // surfaces need the backend prototype resolved to create pipelines async.
            await this._withStartupBudget(tm.preloadAsyncRenderPipelines?.(), 2000, 'async pipeline preload');
            const warmStartedAt = typeof performance !== 'undefined' && performance.now
                ? performance.now()
                : Date.now();
            const warmed = await tm.prewarmTheme(themeName, {
                isThemeBusy: (theme) => getStartupThemeBusyState(theme).busy,
                standDown: () => this.serenityHub?.isOpen || isOdysseyTheCurrentMode(this.gameModeManager),
                onPhase: (phase, payload) => {
                    markStartup(`theme-warm:${phase}`, payload);
                    onIdentHoldWarmPhase(phase, payload);
                },
            });
            performanceMonitor.recordEvent('startup_theme_prewarm', {
                theme: themeName,
                warmed,
                durationMs: (typeof performance !== 'undefined' && performance.now
                    ? performance.now()
                    : Date.now()) - warmStartedAt,
            });
            console.log(`[Main] First-entry theme warm-up ${warmed ? 'complete' : 'skipped'}: ${themeName}`);
        } catch (error) {
            console.warn('[Main] Initial theme warm-up failed (non-fatal):', error);
        }
    }

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        // Window resize — the ONE debounced source is the viewport broadcaster
        // (plan §4.4): it owns the single window listener, debounces 150ms, dedups
        // identical dimensions, and broadcasts EVENTS.VIEWPORT_RESIZED. Without
        // that funnel, 30+ theme/renderer resize listeners fire simultaneously
        // doing sync GPU framebuffer reallocation (setSize, EffectComposer, bloom)
        // — the F11/fullscreen freeze. New consumers subscribe to the event (or
        // pull getViewport()); never add a raw window resize listener.
        initViewportBroadcaster();
        const unsubscribeViewport = eventBus.on(
            EVENTS.VIEWPORT_RESIZED,
            () => this.handleResize(),
        );

        // Theme change events (from event bus)
        const unsubscribeThemeChanged = eventBus.on(EVENTS.THEME_CHANGED, ({ themeName }) => {
            console.log(`Theme changed to: ${themeName}`);

            // Update music if theme-linked mode is enabled
            const settings = this.settingsManager.get();
            if (settings.themeLinkedMode) {
                this.soundManager.applyThemeLinkedMusic(themeName);
            }

            // Update sound set based on theme (only if theme-linked SFX is enabled)
            if (settings.themeLinkedSfx) {
                const soundSet = THEME_SFX_MAP[themeName] || 'Zen';
                console.log(`[Main] Theme-Linked SFX: Switching to ${soundSet} for theme ${themeName}`);
                this.soundManager.setSoundSet(soundSet);
            }
        });

        // Settings change events
        const settingsHandler = (e) => {
            this.handleSettingsChange(e.detail);
        };
        window.addEventListener('settingsChanged', settingsHandler);

        const gameModeHandler = (e) => {
            console.log('[Main] Game mode changed from UI:', e.detail.mode);
            this.settingsManager.update({ gameMode: e.detail.mode });
            this.settingsManager.save();
        };
        window.addEventListener('gameModeChanged', gameModeHandler);

        // Handle card-based mode selection (new UI)
        const MODE_DISPLAY_NAMES = {
            [GAME_MODES.SINGLE_PLAYER]: 'SINGLE PLAYER',
            [GAME_MODES.ONLINE_MULTIPLAYER]: 'ONLINE VERSUS',
            [GAME_MODES.INFINITY]: 'INFINITY',
            [GAME_MODES.SERENITY]: 'SERENITY',
            [GAME_MODES.STILLFALL]: 'STILLFALL',
        };
        const MODES_WITH_INTERNAL_STARTUP_OVERLAY = new Set([
            GAME_MODES.LOCAL_MULTIPLAYER,
            GAME_MODES.ODYSSEY,
        ]);

        const startGameWithModeHandler = async (e) => {
            const selection = this.gameModeManager.beginSelection();
            let releaseLoadingSurface = () => {};
            let cover;
            const retireCover = () => {
                if (cover && document.getElementById('cinematic-loading-overlay') === cover) {
                    dismissCinematicLoadingOverlay({ fadeOutMs: 0, minVisibleMs: 0, releaseInput: true });
                }
                // A superseded selection can still be waiting on a library or
                // streamed content. Stop covering new theme work immediately.
                const release = releaseLoadingSurface;
                releaseLoadingSurface = () => {};
                release();
            };
            try {
                const { mode } = e.detail;
                console.log('[Main] Starting game with mode from card selection:', mode);
                const modeHandlesStartupOverlay = MODES_WITH_INTERNAL_STARTUP_OVERLAY.has(mode);

                this.soundManager?.resumeAudioContext?.();

                // Disable gamepad mode selection
                if (this.gamepadController) {
                    this.gamepadController.disableGameModeSelection();
                }

                // --- Phase 1: Show cinematic loading overlay + fade out intro music ---
                const displayName = MODE_DISPLAY_NAMES[mode];
                const overlayShown = !modeHandlesStartupOverlay && Boolean(displayName);
                if (overlayShown) {
                    showCinematicLoadingOverlay(displayName);
                } else if (mode === GAME_MODES.ODYSSEY) {
                    // Odyssey owns its cover, but builds it only after its chunk has loaded and
                    // its audio has settled: cover the menu now, and it adopts this one.
                    showCinematicLoadingOverlay('ODYSSEY');
                }
                if (overlayShown || mode === GAME_MODES.ODYSSEY) {
                    cover = document.getElementById('cinematic-loading-overlay');
                    selection.signal.addEventListener('abort', retireCover, { once: true });
                }

                // While the overlay covers the screen, a theme started or resumed below creates
                // its render pipelines async, so the overlay keeps animating through a cold
                // build instead of freezing on a synchronous compile.
                releaseLoadingSurface = (overlayShown && this.themeManager?.beginLoadingSurface)
                    ? this.themeManager.beginLoadingSurface('mode-start')
                    : () => {};

                // Paint and promote the cover before scene/board creation can block JS.
                if (overlayShown || mode === GAME_MODES.ODYSSEY) await waitForCinematicLoadingOverlayPresented();
                if (!selection.isCurrent()) return;
                // The cover's progress line follows this entry's milestones (never back).
                const progress = (step) => { if (overlayShown) setCinematicLoadingProgress(step); };

                // Now safe to hide modal (invisible behind overlay)
                this.modalManager.hideAll();

                this.startPostMenuRenderer();

                // Resolve a pending menu theme switch before checking its readiness.
                const tm = this.themeManager;
                if (overlayShown) {
                    await this._withStartupBudget(tm?.preloadAsyncRenderPipelines?.(), 2000, 'mode pipeline preload');
                    if (!selection.isCurrent()) return;
                }
                // After a skipped intro, load the saved world before resumeThemes can select Forest.
                const switching = tm?.switchDrainPromise
                    || (overlayShown && tm?.themesSuspended && !isPackagedWindowsSafeMode() && this.loadInitialTheme());
                if (switching) {
                    await this._withStartupBudget(switching, 3000, 'theme switch drain');
                    if (!selection.isCurrent()) return;
                }
                progress('prepared');
                const pendingThemeWarm = tm?.pendingThemeInstance?.hasStarted === true;
                const asyncFirstEntry = tm?.canUseAsyncLoadingSurface?.() === true;
                const targetThemeName = tm?.pendingThemeName || tm?.activeThemeName;
                const coldEntry = overlayShown && !pendingThemeWarm;
                // Cold builds keep the same visible compositor-only loading feedback.
                // The loading surface above protects async theme render compilation.
                if (overlayShown) setCinematicLoadingOverlayBuilding(coldEntry);

                // Activate the mode (sets up UI/DOM elements)
                await this.gameModeManager.activateMode(mode, selection);
                if (!selection.isCurrent()) return;
                progress('activated');

                // Start the game (includes theme resume)
                await this.gameModeManager.startCurrentMode();
                if (!selection.isCurrent()) return;
                await focusThemeCollectionTarget(this, e.detail);
                if (!selection.isCurrent()) return;
                progress('started');
                if (overlayShown) setCinematicLoadingOverlayBuilding(false);

                // --- Phase 3: Wait for theme to be ready ---
                if (!modeHandlesStartupOverlay && this.themeManager?.waitForThemeReady) {
                    const themeReady = await this.themeManager.waitForThemeReady(
                        asyncFirstEntry && !pendingThemeWarm ? 6000 : 3000,
                        selection.signal,
                    );
                    if (!selection.isCurrent()) return;
                    console.log('[Main] Theme ready:', themeReady);
                    progress('themeReady');
                    // Lift the overlay onto a complete frame, not objects popping in: first the
                    // theme's streamed content (a cold neon-district builds its city in chunks, so
                    // its pipelines read quiet before most are even requested), then its pipelines.
                    // The overlay keeps animating meanwhile; a warm entry passes in a few frames.
                    // One ~9 s budget: past it the retained session keeps late pipelines async
                    // (they appear a moment later), which beats holding the overlay much longer.
                    const settleT0 = performance.now();
                    // Rollback / no overlay: HEAD's timing (no content wait).
                    const contentLoaded = !(asyncFirstEntry && overlayShown) || await waitForThemeContentLoaded(
                        () => this.themeManager?.activeTheme || null,
                        { maxWaitMs: 7500, signal: selection.signal },
                    );
                    if (!selection.isCurrent()) return;
                    progress('contentLoaded');
                    const settleBudgetMs = Math.max(1500, 9000 - (performance.now() - settleT0));
                    const settled = await this.themeManager.whenLoadingSurfacePipelinesSettled?.(settleBudgetMs);
                    if (!selection.isCurrent()) return;
                    progress('settled');
                    performanceMonitor.recordEvent('mode_entry_pipelines_settle', {
                        mode,
                        theme: targetThemeName,
                        contentLoaded,
                        settled: settled !== false,
                        ms: Math.round(performance.now() - settleT0),
                        calmHold: false,
                        coldBuild: coldEntry,
                    });
                }

                // Keep the online fade running through reveal, as at mode start.
                if (this.soundManager?.ensureTrackPlaybackSynced) {
                    await this.soundManager.ensureTrackPlaybackSynced({
                        reason: 'card-start',
                        force: true,
                        waitForFade: mode !== GAME_MODES.ONLINE_MULTIPLAYER,
                    });
                    if (!selection.isCurrent()) return;
                }

                // --- Phase 5: Dismiss cinematic overlay + dismiss intro ---
                // Local multiplayer owns the cinematic overlay lifecycle once the
                // match config modal is confirmed. Dismissing the shared overlay
                // here races with the in-mode countdown and can hide it mid-count.
                //
                // The async-pipeline session outlives the overlay until the theme is idle:
                // themes that stream content in progressively (neon-district builds its city
                // in chunks) would otherwise compile that content synchronously during the
                // first seconds of play (measured: 41 sync creations, a 2.4 s hitch). Late
                // scenery now appears a moment later instead of freezing the game. Bounded.
                const releaseNow = releaseLoadingSurface;
                releaseLoadingSurface = () => {};
                waitForStartupThemeIdle(() => this.themeManager?.activeTheme || null, {
                    maxWaitMs: 20000,
                    stableMs: 1000,
                })
                    .then(() => this.themeManager?.whenLoadingSurfacePipelinesSettled?.(5000))
                    .catch(() => {})
                    .finally(releaseNow);
                // Off screen from here: themes started later (another mode's own reveal) are not
                // armed by this surface; the ones it already armed keep their sessions.
                releaseNow.uncover?.();
                if (!modeHandlesStartupOverlay) {
                    dismissCinematicLoadingOverlay(800);
                }

                const activeMode = this.gameModeManager.getCurrentMode();
                const modeStarted = !!activeMode
                    && activeMode.getModeId() === mode
                    && activeMode.isRunning;

                const shouldDismissIntroHere = modeStarted && !modeHandlesStartupOverlay;
                if (shouldDismissIntroHere && introAnimation) {
                    introAnimation.dismiss();
                }
            } catch (error) {
                if (!selection.isCurrent()) return;
                console.error('[Main] Failed to start game from card selection:', error);
                dismissCinematicLoadingOverlay(300);
                this.modalManager.show('start');
                window.dispatchEvent(new CustomEvent('serenity:toast', { detail: { type: 'error', message: `The game could not start. ${error.message}` } }));
            } finally {
                selection.signal.removeEventListener('abort', retireCover);
                releaseLoadingSurface();
            }
        };
        window.addEventListener('startGameWithMode', startGameWithModeHandler);

        const startModalShownHandler = (event) => {
            if (event?.detail?.modalName !== 'start' || !this.themeManager?.suspendThemes) {
                return;
            }
            // Only suspend the theme on the MENU (prepping for a mode entry). If a game
            // mode is already running (e.g. Serenity, where the live theme IS the
            // experience), suspending pauses its render loop and freezes it — so skip.
            const activeMode = this.gameModeManager?.getCurrentMode?.();
            if (activeMode?.isRunning) {
                return;
            }
            this.themeManager.suspendThemes();
        };
        window.addEventListener('modalShown', startModalShownHandler);
        const boardCovers = new Set();
        const updateCoveredBoards = () => {
            const mode = this.gameModeManager?.getCurrentMode?.();
            const pausableBoardMode = ['single', 'local-multiplayer', 'infinity', 'odyssey', 'stillfall']
                .includes(mode?.getModeId?.());
            const covered = pausableBoardMode && mode?.isPaused && boardCovers.size > 0;
            const scenes = new Set([
                mode?.boardScene,
                mode?._getBoardScene?.(),
                ...(mode?.boardScenes || []),
            ]);
            scenes.forEach((scene) => scene?.setPresentationCovered?.(covered));
        };
        const boardModalShownHandler = (event) => {
            boardCovers.add(event?.detail?.modalName);
            updateCoveredBoards();
        };
        const boardModalHiddenHandler = (event) => {
            boardCovers.delete(event?.detail?.modalName);
            updateCoveredBoards();
        };
        const boardHubVisibilityHandler = (event) => {
            if (event?.detail?.visible) boardCovers.add('serenity-hub');
            else boardCovers.delete('serenity-hub');
            updateCoveredBoards();
        };
        window.addEventListener('modalShown', boardModalShownHandler);
        window.addEventListener('modalHidden', boardModalHiddenHandler);
        window.addEventListener('serenityHubVisibilityChange', boardHubVisibilityHandler);

        this.cleanupHandlers.push(() => {
            unsubscribeThemeChanged();
            unsubscribeViewport();
            window.removeEventListener('settingsChanged', settingsHandler);
            window.removeEventListener('startGameWithMode', startGameWithModeHandler);
            window.removeEventListener('gameModeChanged', gameModeHandler);
            window.removeEventListener('modalShown', startModalShownHandler);
            window.removeEventListener('modalShown', boardModalShownHandler);
            window.removeEventListener('modalHidden', boardModalHiddenHandler);
            window.removeEventListener('serenityHubVisibilityChange', boardHubVisibilityHandler);
        });
    }

    /**
     * Setup UI buttons and interactions
     */
    setupUI() {
        const demoBrowser = new DemoBrowser(this.demoManager, this.gameModeManager);
        this.demoBrowser = demoBrowser;
        const showReplays = () => demoBrowser.show();
        const replaysBtn = document.getElementById('open-replays-btn');
        replaysBtn?.addEventListener('click', showReplays);
        this.cleanupHandlers.push(() => {
            replaysBtn?.removeEventListener('click', showReplays);
            demoBrowser.destroy();
        });
        this.cleanupHandlers.push(eventBus.on(EVENTS.OPEN_DEMO_BROWSER, showReplays));

        // Listen for return to main menu requests
        this.cleanupHandlers.push(eventBus.on(EVENTS.EXIT_TO_MAIN_MENU, (payload) => {
            this._returnToMainMenu();
            // A GPU loss used to drop the player at the menu with no word why (audit 2026-10-18).
            if (payload?.reason === 'gpu-loss-unrecoverable') window.dispatchEvent(new CustomEvent('serenity:toast', { detail: { type: 'warning', message: 'The graphics device stopped responding, so the game returned to the menu.' } }));
        }));

        // Listen for "Watch Again" replay requests from the Demo Complete modal
        this.cleanupHandlers.push(eventBus.on(EVENTS.PLAY_DEMO, ({ demo }) => {
            this._playDemoData(demo).catch((err) => {
                console.error('[Main] Failed to replay demo:', err);
            });
        }));

        // Setup modal UI with callbacks (pass gameModeManager for Serenity Hub icon)
        setupModalUI(this.modalManager, {
            onSettingsOpen: () => {
                this.pauseGame();
            },
            onSettingsClose: () => {
                this.resumeGame();
            },
            onHighScoresOpen: () => {
                showHighScoresModal(this.modalManager, this.highScoreManager, (demoId) => this._playDemoById(demoId), {
                    mode: this._runningModeId(),
                });
            },
            onHighScoresClose: () => {
                // Modal closes automatically
            },
            onFullscreenToggle: () => {
                toggleFullScreen();
            },
            onNextTrack: () => {
                this.soundManager.nextTrack();
            },
            onRandomTheme: () => {
                this.switchToRandomTheme();
            },
        }, this.gameModeManager);

        // Initialize settings UI (includes tab switching)
        initializeSettingsUI(this.settingsManager, {
            onSoundSetChange: (soundSet) => {
                console.log('[Main] Sound set changed to:', soundSet);
                this.soundManager.setSoundSet(soundSet);
            },
            onThemeLinkedModeChange: (enabled) => {
                console.log('[Main] Theme-linked mode:', enabled);
                // Theme-linked mode is handled automatically by sound manager
            },
            onAutoThemeChangeToggle: (enabled) => {
                console.log('[Main] Auto theme change:', enabled);
                // Auto theme change is handled automatically by sound manager
            },
            onGamepadEnabledChange: (enabled) => {
                console.log('[Main] Gamepad enabled:', enabled);
                if (enabled) {
                    this.gamepadController.enable();
                } else {
                    this.gamepadController.disable();
                }
            },
            onGamepadDeadzoneChange: (deadzone) => {
                console.log('[Main] Gamepad deadzone:', deadzone);
                this.gamepadController.updateDeadzone(deadzone);
            },
            onGamepadRescan: () => {
                this.gamepadController.rescan();
                this.updateGamepadStatusDisplay();
            },
            onResetGamepadBindings: () => {
                const defaults = DEFAULT_SETTINGS;
                this.settingsManager.update({
                    gamepadBindings: { ...defaults.gamepadBindings },
                    player2GamepadBindings: { ...defaults.player2GamepadBindings },
                    player3GamepadBindings: { ...defaults.player3GamepadBindings },
                    player4GamepadBindings: { ...defaults.player4GamepadBindings },
                });
                this.settingsManager.save();
                const refreshedSettings = this.settingsManager.get();
                updateGamepadControlsDisplay(refreshedSettings);
                this.gamepadController.updateBindings(
                    refreshedSettings.gamepadBindings,
                    refreshedSettings.player2GamepadBindings,
                    refreshedSettings.player3GamepadBindings,
                    refreshedSettings.player4GamepadBindings,
                );
                this.updateGamepadStatusDisplay();
            },
            // The Random timer follows from handleSettingsChange (syncRandomThemeRotation).
            onBackgroundModeChange: (mode) => {
                const settings = this.settingsManager.get();
                if (mode === 'Specific') {
                    this.themeManager.switchTheme(settings.backgroundTheme);
                } else if (mode === 'Level') {
                    // The journey goes on from the theme on screen: no switch now.
                    this.themeManager.restartLevelJourney(this.getActiveGameState()?.level || 1);
                }
            },
            onThemeLinkedSfxChange: (enabled) => {
                // On: the current theme's set, at once. Off: back to the player's own.
                const currentTheme = this.themeManager.activeThemeName;
                if (!enabled) this.soundManager.setSoundSet(this.settingsManager.get().soundSet);
                else if (currentTheme) this.soundManager.setSoundSet(THEME_SFX_MAP[currentTheme] || 'Zen');
            },
            onGameModeChange: async (mode) => {
                console.log('[Main] Game mode changed to:', mode);

                // Map settings mode values to GAME_MODES constants
                const modeMap = {
                    single: GAME_MODES.SINGLE_PLAYER,
                    'local-multiplayer': GAME_MODES.LOCAL_MULTIPLAYER,
                    'online-multiplayer': GAME_MODES.ONLINE_MULTIPLAYER,
                    serenity: GAME_MODES.SERENITY,
                };

                const targetMode = modeMap[mode] || GAME_MODES.SINGLE_PLAYER;
                const currentMode = this.gameModeManager.getCurrentModeId();

                // Check if a game is currently running
                const currentModeInstance = this.gameModeManager.getCurrentMode();
                const isGameActive = currentModeInstance && currentModeInstance.isRunning;

                // Stop and deactivate current mode if active
                if (currentMode) {
                    console.log(`[Main] Stopping current mode: ${currentMode}`);
                    await this.gameModeManager.stopCurrentMode();
                    await this.gameModeManager.deactivateCurrentMode();
                }

                // Activate the new mode
                try {
                    console.log(`[Main] Activating new mode: ${targetMode}`);
                    await this.gameModeManager.activateMode(targetMode);
                    if (!this.gameModeManager.isModeActive(targetMode)) return;

                    // Update UI to reflect the new mode
                    this.gameModeUI.setModeFromSettings(mode);

                    // Show a notification about the mode switch
                    const modeNames = {
                        single: 'Single Player',
                        'local-multiplayer': 'Local MP',
                        'online-multiplayer': 'Online Multiplayer',
                        serenity: 'Serenity Mode',
                    };
                    const modeName = modeNames[mode] || mode;

                    // If a game was active, automatically start the new mode
                    if (isGameActive) {
                        console.log(`[Main] Auto-starting new mode: ${targetMode}`);
                        await this.gameModeManager.startCurrentMode();
                        if (!this.gameModeManager.isModeActive(targetMode)) return;
                        this.modalManager.hideAll();

                        // Show a brief notification (if the mode has this feature)
                        const activeMode = this.gameModeManager.getMode(targetMode);
                        if (activeMode && activeMode._showNotification) {
                            activeMode._showNotification(`Switched to ${modeName}`);
                        }
                    } else {
                        // Otherwise show the start modal
                        this.modalManager.show('start');
                        console.log('[Main] Showing start modal for new game mode');
                    }
                } catch (error) {
                    console.error('[Main] Failed to switch game mode:', error);
                    this.modalManager.show('start');
                }
            },
            onChangeGameMode: async () => {
                console.log('[Main] Change Game Mode button clicked - returning to start modal');

                // Stop and deactivate current game mode if active
                const currentMode = this.gameModeManager?.getCurrentMode();
                if (currentMode) {
                    console.log('[Main] Stopping and deactivating current mode');
                    await this.gameModeManager.stopCurrentMode();
                    await this.gameModeManager.deactivateCurrentMode();
                }

                // Hide all game UI containers
                const singlePlayerContainer = document.getElementById('single-player-container');
                if (singlePlayerContainer) singlePlayerContainer.style.display = 'none';

                const multiplayerContainer = document.getElementById('multiplayer-container');
                if (multiplayerContainer) multiplayerContainer.style.display = 'none';

                const statsBar = document.querySelector('.single-player-stats-bar');
                if (statsBar) statsBar.style.display = 'none';

                const singlePlayerStage = document.querySelector('.single-player-stage');
                if (singlePlayerStage) singlePlayerStage.style.display = 'none';

                // Show intro animation background (without title text)
                if (introAnimation) {
                    await introAnimation.showBackgroundOnly(this.soundManager);
                    await introAnimation.waitForMenuBgReady?.(1500);
                }

                // Close settings modal and show start modal
                this.modalManager.hide('settings');
                this.modalManager.show('start');
            },
            // Display Settings (Phase 1)
            onDisplaySettingsApply: async (settings) => {
                console.log('[Settings] Applying display settings:', settings);
                await this.applyDisplaySettings(settings);
            },
            onFrameRateSettingsApply: async (settings) => {
                console.log('[Settings] Applying frame rate settings:', settings);
                await this.applyFrameRateSettings(settings);
            },
            onBackgroundTabBehaviorChange: (behavior) => {
                console.log('[Settings] Background tab behavior changed to:', behavior);
                // Update the visibility manager with new behavior
                this.updateBackgroundTabBehavior(behavior);
            },
        });

        // ModalManager owns the next-track and random-theme buttons.
        const start = document.getElementById('start-btn');
        if (start) {
            const onStart = () => this.startGame();
            start.addEventListener('click', onStart);
            this.cleanupHandlers.push(() => start.removeEventListener('click', onStart));
        }
    }

    /**
     * Get physics callbacks for piece locking
     */
    getPhysicsCallbacks() {
        const currentMode = this.gameModeManager?.getCurrentMode();
        if (currentMode && typeof currentMode.getPhysicsCallbacks === 'function') {
            const modeCallbacks = currentMode.getPhysicsCallbacks();
            if (modeCallbacks) {
                return modeCallbacks;
            }
        }

        const getState = () => this.getActiveGameState();

        return {
            draw: () => {
                // The board is rendered by the Phaser board scene; there is no
                // canvas fallback renderer.
            },
            onLevelUp: () => {
                const gameState = getState();
                if (!gameState) return;
                updateStats(gameState);
                this.updatePhaserStats(gameState);
            },
            onScoreAdd: () => {
                const gameState = getState();
                if (!gameState) return;
                updateStats(gameState);
                this.updatePhaserStats(gameState);
            },
            onLineClear: (count, holeColumns, ...rest) => {
                const clearedRows = Array.isArray(rest[1]) ? rest[1] : [];
                // Visual feedback handled in draw
                // holeColumns parameter not used in single-player mode

                // Emit event for theme reactions
                console.log('[Main] Emitting LINE_CLEAR event, count:', count);
                emitLineClear({ lineCount: count, clearedRows });
            },
            playLineClear: () => this.soundManager.sfxPlayer.playLineClear(),
            playLevelUp: () => this.soundManager.sfxPlayer.playLevelUp(),
            triggerFlash: (clearedRows) => {
                const settings = this.settingsManager.get();
                if (settings.lineClearEffects) {
                    if (this.boardScene) {
                        this.boardScene.triggerLineClearFlash(clearedRows);
                    } else {
                        triggerLineClearFlash(clearedRows);
                    }
                }
            },
            triggerBackgroundPulse: (lineCount) => triggerBackgroundPulse(lineCount),
            onLineClearImpact: (lineCount, cascadeCount) => {
                const settings = this.settingsManager.get();
                if (
                    settings.lineClearEffects
                    && this.boardScene
                    && typeof this.boardScene.playLineClearImpact === 'function'
                ) {
                    this.boardScene.playLineClearImpact(lineCount, cascadeCount);
                }
            },
            triggerCombo: (comboCount) => {
                const settings = this.settingsManager.get();
                if (settings.comboPopupEffect) {
                    if (this.boardScene) {
                        this.boardScene.showComboPopup(comboCount);
                    } else {
                        showComboPopup(comboCount);
                    }
                }

                // Emit event for theme reactions
                console.log('[Main] Emitting COMBO event, comboCount:', comboCount);
                emitCombo({ comboCount });
            },
            onPieceLock: (piece) => {
                const gameState = getState();
                if (!gameState) return;
                const settings = this.settingsManager.get();
                if (settings.pieceLockRipple) {
                    if (this.boardScene) {
                        this.boardScene.createPieceLockRipple(piece);
                    } else {
                        createPieceLockRipple(piece, gameState.lockedPieces);
                    }
                }

                // Emit event for theme reactions
                emitPieceLock({ piece });
            },
            updateBackground: (level) => {
                if (this.settingsManager.get().backgroundMode === 'Level') {
                    this.themeManager.followLevelJourney(level);
                }
            },
            spawnPiece: () => {
                const gameState = getState();
                if (!gameState) return;
                spawnPiece(
                    gameState,
                    () => this.refreshNextQueue(gameState),
                    () => this.endGame(gameState),
                );
            },
        };
    }

    /**
     * Expose game controls as globals for controls.js
     */
    exposeGlobalControls() {
        // Game functions are already imported at the top

        // Expose settings
        window.settings = this.settingsManager.get();

        // Expose game actions object (legacy - use gameModeManager instead)
        window.gameActions = this.gameState;

        // Expose input controller
        window.inputController = this.inputController;

        // Helper to get current game state from active mode
        const getCurrentGameState = () => {
            const currentMode = this.gameModeManager?.getCurrentMode();
            // For local multiplayer, return player1
            if (currentMode && currentMode.multiplayerState) {
                const { multiplayerState } = currentMode;
                // Support both new (players array) and old (player1/player2) structure
                return multiplayerState.players ? multiplayerState.players[0] : multiplayerState.player1;
            }
            // For other modes, return gameState
            if (currentMode && currentMode.gameState) {
                return currentMode.gameState;
            }
            // Fallback to legacy state
            return this.gameState;
        };

        const isPlayerPaused = (multiplayerState, playerNum) => (
            Boolean(multiplayerState?.playerPaused?.[playerNum - 1])
        );

        // Expose game control functions
        window.move = (dir) => {
            const gameState = getCurrentGameState();
            if (!gameState || !gameState.currentPiece || gameState.hitStopRemaining > 0) return false;

            // Check if game is paused (important for multiplayer round transitions)
            const currentMode = this.gameModeManager?.getCurrentMode();
            if (currentMode?.multiplayerState?.isPaused || gameState.isPaused) return false;
            if (isPlayerPaused(currentMode?.multiplayerState, 1)) return false;

            return coreMove(
                gameState,
                dir,
                () => this.soundManager.sfxPlayer.playMove(),
            );
        };

        window.rotate = (dir) => {
            const gameState = getCurrentGameState();
            if (!gameState || !gameState.currentPiece || gameState.hitStopRemaining > 0) return;

            // Check if game is paused (important for multiplayer round transitions)
            const currentMode = this.gameModeManager?.getCurrentMode();
            if (currentMode?.multiplayerState?.isPaused || gameState.isPaused) return;
            if (isPlayerPaused(currentMode?.multiplayerState, 1)) return;

            coreRotate(
                gameState,
                dir,
                () => this.soundManager.sfxPlayer.playRotate(),
            );
        };

        window.softDrop = () => {
            const gameState = getCurrentGameState();
            if (!gameState || !gameState.currentPiece || gameState.hitStopRemaining > 0) return false;

            // Check if we're in multiplayer mode and use appropriate callbacks
            const currentMode = this.gameModeManager?.getCurrentMode();

            // Check if game is paused (important for multiplayer round transitions)
            if (currentMode?.multiplayerState?.isPaused || gameState.isPaused) return false;
            if (isPlayerPaused(currentMode?.multiplayerState, 1)) return false;

            const callbacks = (currentMode && currentMode.multiplayerState)
                ? this.getMultiplayerPhysicsCallbacks(1)
                : this.getPhysicsCallbacks();

            return coreSoftDrop(
                gameState,
                () => this.soundManager.sfxPlayer.playDrop(),
                callbacks,
            );
        };

        window.hardDrop = () => {
            const gameState = getCurrentGameState();
            if (!gameState || !gameState.currentPiece || gameState.hitStopRemaining > 0) return;

            // Check if we're in multiplayer mode and use appropriate callbacks
            const currentMode = this.gameModeManager?.getCurrentMode();

            // Check if game is paused (important for multiplayer round transitions)
            if (currentMode?.multiplayerState?.isPaused || gameState.isPaused) return;
            if (isPlayerPaused(currentMode?.multiplayerState, 1)) return;

            const callbacks = (currentMode && currentMode.multiplayerState)
                ? this.getMultiplayerPhysicsCallbacks(1)
                : this.getPhysicsCallbacks();

            coreHardDrop(
                gameState,
                () => this.soundManager.sfxPlayer.playDrop(),
                callbacks,
            );
        };

        window.togglePause = () => {
            this.togglePause();
        };

        window.openSettingsMenu = () => {
            this.openSettingsMenu();
        };

        window.startGame = () => {
            this.startGame();
        };

        window.initSound = () => {
            // Sound is already initialized
        };

        window.nextTrack = () => {
            this.soundManager.nextTrack();
        };

        window.randomTheme = () => {
            this.switchToRandomTheme();
        };

        window.toggleFullscreen = () => {
            toggleFullScreen();
        };

        window.showHighScores = () => {
            // Don't show high scores in Serenity Mode (it has its own hub)
            const currentMode = this.gameModeManager?.getCurrentMode();
            if (currentMode && currentMode.getModeId() === GAME_MODES.SERENITY) {
                return;
            }

            if (this.modalManager.isVisible('highScores')) {
                closeHighScoresModal(this.modalManager);
            } else {
                showHighScoresModal(this.modalManager, this.highScoreManager, (demoId) => this._playDemoById(demoId), {
                    mode: this._runningModeId(),
                });
            }
        };

        // Helper to get multiplayer state from active mode
        const getMultiplayerState = () => {
            const currentMode = this.gameModeManager?.getCurrentMode();
            if (currentMode && currentMode.multiplayerState) {
                return currentMode.multiplayerState;
            }
            // Fallback to legacy state
            return this.multiplayerState;
        };

        // Helper to get player state (supports both old and new structure)
        const getPlayerState = (playerNum) => {
            const multiplayerState = getMultiplayerState();
            if (!multiplayerState) return null;

            // New structure uses players array (0-based), old structure uses player1/player2
            if (multiplayerState.players) {
                return multiplayerState.players[playerNum - 1];
            }
            return playerNum === 1 ? multiplayerState.player1 : multiplayerState.player2;
        };

        // Expose Player 2 controls for multiplayer
        window.moveP2 = (dir) => {
            const multiplayerState = getMultiplayerState();
            const player2State = getPlayerState(2);
            // Check if game is paused or game over
            if (!multiplayerState || !player2State || multiplayerState.isGameOver || multiplayerState.isPaused || player2State.hitStopRemaining > 0) return false;
            if (isPlayerPaused(multiplayerState, 2)) return false;

            return coreMove(
                player2State,
                dir,
                () => this.soundManager.sfxPlayer.playMove(),
            );
        };

        window.rotateP2 = (dir) => {
            const multiplayerState = getMultiplayerState();
            const player2State = getPlayerState(2);
            // Check if game is paused or game over
            if (!multiplayerState || !player2State || multiplayerState.isGameOver || multiplayerState.isPaused || player2State.hitStopRemaining > 0) return;
            if (isPlayerPaused(multiplayerState, 2)) return;

            coreRotate(
                player2State,
                dir,
                () => this.soundManager.sfxPlayer.playRotate(),
            );
        };

        window.softDropP2 = () => {
            const multiplayerState = getMultiplayerState();
            const player2State = getPlayerState(2);
            // Check if game is paused or game over
            if (!multiplayerState || !player2State || multiplayerState.isGameOver || multiplayerState.isPaused || player2State.hitStopRemaining > 0) return false;
            if (isPlayerPaused(multiplayerState, 2)) return false;

            return coreSoftDrop(
                player2State,
                () => this.soundManager.sfxPlayer.playDrop(),
                this.getMultiplayerPhysicsCallbacks(2),
            );
        };

        window.hardDropP2 = () => {
            const multiplayerState = getMultiplayerState();
            const player2State = getPlayerState(2);
            // Check if game is paused or game over
            if (!multiplayerState || !player2State || multiplayerState.isGameOver || multiplayerState.isPaused || player2State.hitStopRemaining > 0) return;
            if (isPlayerPaused(multiplayerState, 2)) return;

            coreHardDrop(
                player2State,
                () => this.soundManager.sfxPlayer.playDrop(),
                this.getMultiplayerPhysicsCallbacks(2),
            );
        };

        // Expose Player 3 controls for multiplayer (Gamepad only)
        window.moveP3 = (dir) => {
            const multiplayerState = getMultiplayerState();
            const player3State = getPlayerState(3);
            // Check if game is paused or game over
            if (!multiplayerState || !player3State || multiplayerState.isGameOver || multiplayerState.isPaused || player3State.hitStopRemaining > 0) return false;
            if (isPlayerPaused(multiplayerState, 3)) return false;

            return coreMove(
                player3State,
                dir,
                () => this.soundManager.sfxPlayer.playMove(),
            );
        };

        window.rotateP3 = (dir) => {
            const multiplayerState = getMultiplayerState();
            const player3State = getPlayerState(3);
            // Check if game is paused or game over
            if (!multiplayerState || !player3State || multiplayerState.isGameOver || multiplayerState.isPaused || player3State.hitStopRemaining > 0) return;
            if (isPlayerPaused(multiplayerState, 3)) return;

            coreRotate(
                player3State,
                dir,
                () => this.soundManager.sfxPlayer.playRotate(),
            );
        };

        window.softDropP3 = () => {
            const multiplayerState = getMultiplayerState();
            const player3State = getPlayerState(3);
            // Check if game is paused or game over
            if (!multiplayerState || !player3State || multiplayerState.isGameOver || multiplayerState.isPaused || player3State.hitStopRemaining > 0) return false;
            if (isPlayerPaused(multiplayerState, 3)) return false;

            return coreSoftDrop(
                player3State,
                () => this.soundManager.sfxPlayer.playDrop(),
                this.getMultiplayerPhysicsCallbacks(3),
            );
        };

        window.hardDropP3 = () => {
            const multiplayerState = getMultiplayerState();
            const player3State = getPlayerState(3);
            // Check if game is paused or game over
            if (!multiplayerState || !player3State || multiplayerState.isGameOver || multiplayerState.isPaused || player3State.hitStopRemaining > 0) return;
            if (isPlayerPaused(multiplayerState, 3)) return;

            coreHardDrop(
                player3State,
                () => this.soundManager.sfxPlayer.playDrop(),
                this.getMultiplayerPhysicsCallbacks(3),
            );
        };

        // Expose Player 4 controls for multiplayer (Gamepad only)
        window.moveP4 = (dir) => {
            const multiplayerState = getMultiplayerState();
            const player4State = getPlayerState(4);
            // Check if game is paused or game over
            if (!multiplayerState || !player4State || multiplayerState.isGameOver || multiplayerState.isPaused || player4State.hitStopRemaining > 0) return false;
            if (isPlayerPaused(multiplayerState, 4)) return false;

            return coreMove(
                player4State,
                dir,
                () => this.soundManager.sfxPlayer.playMove(),
            );
        };

        window.rotateP4 = (dir) => {
            const multiplayerState = getMultiplayerState();
            const player4State = getPlayerState(4);
            // Check if game is paused or game over
            if (!multiplayerState || !player4State || multiplayerState.isGameOver || multiplayerState.isPaused || player4State.hitStopRemaining > 0) return;
            if (isPlayerPaused(multiplayerState, 4)) return;

            coreRotate(
                player4State,
                dir,
                () => this.soundManager.sfxPlayer.playRotate(),
            );
        };

        window.softDropP4 = () => {
            const multiplayerState = getMultiplayerState();
            const player4State = getPlayerState(4);
            // Check if game is paused or game over
            if (!multiplayerState || !player4State || multiplayerState.isGameOver || multiplayerState.isPaused || player4State.hitStopRemaining > 0) return false;
            if (isPlayerPaused(multiplayerState, 4)) return false;

            return coreSoftDrop(
                player4State,
                () => this.soundManager.sfxPlayer.playDrop(),
                this.getMultiplayerPhysicsCallbacks(4),
            );
        };

        window.hardDropP4 = () => {
            const multiplayerState = getMultiplayerState();
            const player4State = getPlayerState(4);
            // Check if game is paused or game over
            if (!multiplayerState || !player4State || multiplayerState.isGameOver || multiplayerState.isPaused || player4State.hitStopRemaining > 0) return;
            if (isPlayerPaused(multiplayerState, 4)) return;

            coreHardDrop(
                player4State,
                () => this.soundManager.sfxPlayer.playDrop(),
                this.getMultiplayerPhysicsCallbacks(4),
            );
        };

        const runGameplayCommand = (command) => {
            if (typeof command !== 'function') return false;
            try {
                return command();
            } catch (error) {
                console.error('[Main] Gameplay command failed:', error);
                return false;
            }
        };

        const enqueueSinglePlayerCommand = (command) => {
            const execute = () => {
                if (typeof window.singlePlayerCommandDispatcher === 'function') {
                    return window.singlePlayerCommandDispatcher(command);
                }

                if (this.gameState?.isProcessingPhysics) {
                    if (command.type === 'move' || command.type === 'rotate') {
                        const queued = {
                            type: command.type,
                            dir: command.value,
                        };
                        if (Array.isArray(this.gameState.inputQueue)) {
                            if (this.gameState.inputQueue.length < 4) {
                                this.gameState.inputQueue.push(queued);
                                return true;
                            }
                        } else if (this.gameState.inputQueue) {
                            this.gameState.inputQueue = [this.gameState.inputQueue, queued].slice(0, 4);
                            return true;
                        } else {
                            this.gameState.inputQueue = queued;
                            return true;
                        }
                    }
                    return false;
                }

                if (command.type === 'move') return window.move?.(command.value);
                if (command.type === 'rotate') return window.rotate?.(command.value);
                if (command.type === 'softDrop') return window.softDrop?.();
                if (command.type === 'hardDrop') return window.hardDrop?.();
                return false;
            };

            // Execute immediately so input works across mode-specific loops.
            // Only the physics-busy branch above defers by writing to gameState.inputQueue.
            return runGameplayCommand(execute);
        };

        // Setup keyboard and touch controls with the exposed gameActions
        // Use arrow functions to ensure we always call the CURRENT window functions (allows modes to hook them)
        const gameActions = {
            move: (...args) => window.move?.(...args),
            rotate: (...args) => window.rotate?.(...args),
            softDrop: (...args) => window.softDrop?.(...args),
            hardDrop: (...args) => window.hardDrop?.(...args),
            requestMove: (dir) => enqueueSinglePlayerCommand({ type: 'move', value: dir }),
            requestRotate: (dir) => enqueueSinglePlayerCommand({ type: 'rotate', value: dir }),
            requestSoftDrop: () => enqueueSinglePlayerCommand({ type: 'softDrop' }),
            requestHardDrop: () => enqueueSinglePlayerCommand({ type: 'hardDrop' }),
            togglePause: (...args) => window.togglePause?.(...args),
            openSettingsMenu: (...args) => window.openSettingsMenu?.(...args),
            startGame: (...args) => window.startGame?.(...args),
            initSound: (...args) => window.initSound?.(...args),
            nextTrack: (...args) => window.nextTrack?.(...args),
            randomTheme: (...args) => window.randomTheme?.(...args),
            toggleFullscreen: (...args) => window.toggleFullscreen?.(...args),
            showHighScores: (...args) => window.showHighScores?.(...args),
            ...createKeyboardGameProbes(this),
            // Player 2 actions
            moveP2: (...args) => window.moveP2?.(...args),
            rotateP2: (...args) => window.rotateP2?.(...args),
            softDropP2: (...args) => window.softDropP2?.(...args),
            hardDropP2: (...args) => window.hardDropP2?.(...args),
            requestMoveP2: (dir) => runGameplayCommand(() => window.moveP2?.(dir)),
            requestRotateP2: (dir) => runGameplayCommand(() => window.rotateP2?.(dir)),
            requestSoftDropP2: () => runGameplayCommand(() => window.softDropP2?.()),
            requestHardDropP2: () => runGameplayCommand(() => window.hardDropP2?.()),
            // Player 3 actions (Gamepad only)
            moveP3: (...args) => window.moveP3?.(...args),
            rotateP3: (...args) => window.rotateP3?.(...args),
            softDropP3: (...args) => window.softDropP3?.(...args),
            hardDropP3: (...args) => window.hardDropP3?.(...args),
            requestMoveP3: (dir) => runGameplayCommand(() => window.moveP3?.(dir)),
            requestRotateP3: (dir) => runGameplayCommand(() => window.rotateP3?.(dir)),
            requestSoftDropP3: () => runGameplayCommand(() => window.softDropP3?.()),
            requestHardDropP3: () => runGameplayCommand(() => window.hardDropP3?.()),
            // Player 4 actions (Gamepad only)
            moveP4: (...args) => window.moveP4?.(...args),
            rotateP4: (...args) => window.rotateP4?.(...args),
            softDropP4: (...args) => window.softDropP4?.(...args),
            hardDropP4: (...args) => window.hardDropP4?.(...args),
            requestMoveP4: (dir) => runGameplayCommand(() => window.moveP4?.(dir)),
            requestRotateP4: (dir) => runGameplayCommand(() => window.rotateP4?.(dir)),
            requestSoftDropP4: () => runGameplayCommand(() => window.softDropP4?.()),
            requestHardDropP4: () => runGameplayCommand(() => window.hardDropP4?.()),
        };

        setupKeyboardControls(this.inputController, this.settingsManager.get(), gameActions);

        // Setup gamepad controls
        this.gamepadController.setGameActions(gameActions);
        const settings = this.settingsManager.get();
        if (settings.gamepadEnabled) {
            this.gamepadController.enable();
        }
        if (settings.gamepadDeadzone !== undefined) {
            this.gamepadController.deadzone = settings.gamepadDeadzone;
        }
        if (settings.dasDelay !== undefined && settings.dasInterval !== undefined) {
            this.gamepadController.updateDasSettings(
                settings.dasDelay,
                settings.dasInterval,
                settings.softDropInterval ?? 50,
            );
        }

        // Listen for gamepad status changes to update UI
        const updateStatus = () => this.updateGamepadStatusDisplay();
        window.addEventListener('gamepadStatusChanged', updateStatus);
        this.cleanupHandlers.push(() => window.removeEventListener('gamepadStatusChanged', updateStatus));

        // Initial gamepad status update
        this.updateGamepadStatusDisplay();
    }

    /**
     * Get multiplayer state from active mode
     * @returns {Object|null} Multiplayer state
     */
    getMultiplayerState() {
        const currentMode = this.gameModeManager?.getCurrentMode();
        if (currentMode && currentMode.multiplayerState) {
            return currentMode.multiplayerState;
        }
        return this.multiplayerState; // Fallback
    }

    /**
     * Update gamepad status display in settings UI
     */
    updateGamepadStatusDisplay() {
        const status = this.gamepadController.getConnectionStatus();
        const controllerStatuses = [
            {
                element: document.getElementById('controller-1-status'),
                summary: status.controller1,
            },
            {
                element: document.getElementById('controller-2-status'),
                summary: status.controller2,
            },
            {
                element: document.getElementById('controller-3-status'),
                summary: status.controller3,
            },
            {
                element: document.getElementById('controller-4-status'),
                summary: status.controller4,
            },
        ];

        const accentColors = ['#38bdf8', '#a78bfa', '#fbbf24', '#f472b6'];

        controllerStatuses.forEach((entry, index) => {
            const { element, summary } = entry;
            if (!element || !summary) return;

            const connected = Boolean(summary.connected);
            // A pad without the standard layout reports its own button numbers: the
            // bindings and the on-screen button names may not match it.
            const layout = connected && summary.standard === false ? ' · layout not recognised' : '';
            element.textContent = connected
                ? `Controller ${index + 1}: ${summary.name ?? 'Connected'}${layout}`
                : `Controller ${index + 1}: Not connected`;
            element.style.color = connected ? accentColors[index] : 'rgba(224, 231, 255, 0.5)';

            const statusDot = document.querySelector(`.controls-status-dot[data-controller-status="${index + 1}"]`);
            if (statusDot) {
                statusDot.classList.toggle('connected', connected);
            }
        });
    }

    /**
     * Handle window resize
     */
    handleResize() {
        // Use fixed block size (40) as elsewhere
        setBlockSize(40);

        if (this.themeManager) {
            this.themeManager.resize(window.innerWidth, window.innerHeight);
        }

        // Forward resize to GameModeManager so multiplayer boards scale correctly
        if (this.gameModeManager) {
            this.gameModeManager.handleResize();
        }
    }

    /**
     * Handle settings changes
     */
    handleSettingsChange(changes) {
        sanitizeCollectionThemeSetting(this);
        const settings = this.settingsManager.get();

        // Update global settings reference
        window.settings = settings;

        // Reduce flashing effects: the worlds read it live; the stylesheet's hook follows here.
        if (changes.reduceFlashing !== undefined) applyReduceFlashingClass(settings.reduceFlashing === true);
        if (changes.reducedMotion !== undefined) {
            document.documentElement?.classList?.toggle('sb-reduce-motion', settings.reducedMotion === true);
        }
        // Anti-aliasing, from every way in (the switch, Steam Cloud, a preset): the worlds restart at
        // it (BaseTheme.watchAntialiasSetting) once this change's listeners have run.
        if (changes.enableAntialiasing !== undefined) setGlobalAntialias(settings.enableAntialiasing !== false);

        // Handle theme mode changes
        if ((changes.backgroundMode || changes.backgroundTheme) && settings.backgroundMode === 'Specific') {
            this.themeManager.switchTheme(settings.backgroundTheme);
        }
        // Every way in (the select, Steam Cloud, a preset): the Random timer runs only in a game.
        if (changes.backgroundMode !== undefined || changes.randomThemeInterval !== undefined) {
            syncRandomThemeRotation(this);
        }

        if (changes.effectQuality) {
            this.applyEffectQuality(settings.effectQuality);
        }

        if (
            (
                changes.effectQuality
                || changes.renderScale
                || changes.targetFrameRate
                || changes.vsyncEnabled
                || changes.displayMode
            )
            && shouldUseDesktopPerformancePolicy()
        ) {
            const nextPolicy = this.resolveDesktopPerformancePolicy();
            this.applyDesktopPerformancePolicy(nextPolicy, {
                persist: false,
                reason: 'settings-change',
            }).catch(reportPolicyFailure);
        }

        // Handle audio changes
        if (changes.musicVolume !== undefined) {
            this.soundManager.setMusicVolume(settings.musicVolume);
        }
        if (changes.sfxVolume !== undefined) {
            this.soundManager.setSFXVolume(settings.sfxVolume);
        }
        if (changes.musicTrack) {
            this.soundManager.setTrack(settings.musicTrack);
        }
        if (changes.soundSet) {
            this.soundManager.setSoundSet(settings.soundSet);
        }

        if (changes.pieceLockRippleColor) {
            setPieceLockRippleCss(settings.pieceLockRippleColor);
        }

        if (
            this.customCursor
            && (
                changes.customCursorEnabled !== undefined
                || changes.customCursorIntensity
                || changes.customCursorVisibilityPreset
                || changes.customCursorReducedMotion
            )
        ) {
            this.customCursor.applySettings(settings);
        }

        // Handle gamepad binding changes
        if (
            changes.gamepadBindings
            || changes.player2GamepadBindings
            || changes.player3GamepadBindings
            || changes.player4GamepadBindings
        ) {
            this.gamepadController.updateBindings(
                settings.gamepadBindings,
                settings.player2GamepadBindings,
                settings.player3GamepadBindings,
                settings.player4GamepadBindings,
            );
        }

        if (
            changes.dasDelay !== undefined
            || changes.dasInterval !== undefined
            || changes.softDropInterval !== undefined
        ) {
            this.gamepadController.updateDasSettings(
                settings.dasDelay,
                settings.dasInterval,
                settings.softDropInterval ?? 50,
            );
        }
    }

    /**
     * Switch to a random theme
     */
    async switchToRandomTheme() {
        return switchToRandomCollectedTheme(this);
    }

    /**
     * Start a new game
     */
    async startGame() {
        if (!this.isInitialized) {
            console.error('Application not initialized');
            return;
        }

        this.inputController?.clearTimers?.();
        this.gamepadController?.clearAllDasTimers?.();

        // Hide modals
        this.modalManager.hideAll();

        // Resume audio context without emitting a synthetic click sound.
        this.soundManager?.resumeAudioContext?.();
        this.soundManager?.startBackgroundMusic?.({
            reason: 'start-game-bootstrap',
        });

        // Check game mode
        const currentMode = this.gameModeUI.getMode();

        // Use GameModeManager for all game modes
        try {
            const activeMode = this.gameModeManager.getCurrentMode();

            // Special handling for demo playback:
            // If user presses Space/Enter (Restart) during demo playback game over,
            // we want to return to demo browser, not start a new game.
            if (activeMode && activeMode.getModeId() === 'single' && activeMode.isPlayingDemo) {
                console.log('[Main] In demo playback mode, showing demo browser instead of starting new game');
                // Navigate to demo browser (with Start screen under)
                this.modalManager.show('start');
                if (this.demoBrowser) {
                    this.demoBrowser.show();
                }
                return;
            }

            // If a mode is already running, stop it first
            if (activeMode?.isRunning) {
                console.log('[Main] Stopping active game before restart');
                await this.gameModeManager.stopCurrentMode();
            }

            // Activate and start the selected mode
            this.startPostMenuRenderer();
            await this.gameModeManager.activateMode(currentMode);
            if (!this.gameModeManager.isModeActive(currentMode)) return;
            await this.gameModeManager.startCurrentMode();
            if (this.soundManager?.ensureTrackPlaybackSynced) {
                await this.soundManager.ensureTrackPlaybackSynced({
                    reason: 'start-game',
                    force: true,
                });
            }

            console.log(`[Main] Started game mode: ${currentMode}`);
        } catch (error) {
            console.error('[Main] Failed to start game:', error);
        }
    }

    /**
     * Toggle pause state
     */
    togglePause() {
        if (this.gameState.isGameOver) return;

        // If we're on the start modal, open settings
        if (this.modalManager.isVisible('start')) {
            console.log('[Main] Start modal visible, opening settings');
            this.pauseGame();
            return;
        }

        const currentMode = this.gameModeManager?.getCurrentMode();

        if (currentMode && currentMode.isRunning) {
            if (currentMode.isPaused) {
                this.resumeGame();
            } else {
                this.pauseGame();
            }
            return;
        }

        if (this.gameState.isPaused) {
            this.resumeGame();
        } else {
            this.pauseGame();
        }
    }

    /**
     * Pause the game without opening settings modal (used by Serenity Hub)
     */
    pauseGameOnly() {
        console.log('[Main] Pausing game only (no settings modal)');
        this.inputController?.clearTimers?.();
        this.gamepadController?.clearAllDasTimers?.();

        // Check if GameModeManager has a running mode
        if (this.gameModeManager && this.gameModeManager.getCurrentMode()?.isRunning) {
            this.gameModeManager.pauseCurrentMode({ endLook: true });
            return;
        }

        // Fallback to old game state for classic modes
        if (!this.gameState.isGameOver && !this.gameState.isPaused) {
            this.gameState.isPaused = true;
        }
    }

    /**
     * Play a demo by its ID (used by high scores modal)
     * @param {number} demoId - The demo ID to play
     */
    async _playDemoData(demo) {
        if (!demo) return;

        this.modalManager.hideAll();

        if (introAnimation) {
            introAnimation.dismiss();
        }

        await this.gameModeManager.activateMode('single');
        if (!this.gameModeManager.isModeActive('single')) return;
        await this.gameModeManager.startCurrentMode({ demo });
    }

    /** The mode being played, for Records to open on (the menu's own mode otherwise). */
    _runningModeId() {
        const mode = this.gameModeManager?.getCurrentMode?.();
        return mode?.isRunning ? mode.getModeId?.() || null : null;
    }

    async _playDemoById(demoId) {
        try {
            const demo = await this.demoManager.loadDemo(demoId);
            if (!demo) {
                console.error('[Main] Demo not found:', demoId);
                return;
            }
            await this._playDemoData(demo);
        } catch (err) {
            console.error('[Main] Failed to play demo:', err);
        }
    }

    /**
     * Return to main menu (exit current mode and show start screen)
     */
    async _returnToMainMenu() {
        console.log('[Main] Returning to main menu');

        try {
            this.gameModeManager.cancelSelection();
            const currentMode = this.gameModeManager.getCurrentMode();
            if (currentMode) {
                console.log('[Main] Deactivating current mode:', currentMode.getModeId());
                await this.gameModeManager.stopCurrentMode();
                await this.gameModeManager.deactivateCurrentMode();
            }

            // Hide UI containers explicitly (safeguard)
            const singlePlayerContainer = document.getElementById('single-player-container');
            if (singlePlayerContainer) singlePlayerContainer.style.display = 'none';

            const multiplayerContainer = document.getElementById('multiplayer-container');
            if (multiplayerContainer) multiplayerContainer.style.display = 'none';

            const statsBar = document.querySelector('.single-player-stats-bar');
            if (statsBar) statsBar.style.display = 'none';

            // Hide performance overlay (if active)
            if (performanceMonitor) {
                performanceMonitor.hidePerformanceOverlay();
            }

            // Hide lingering demo indicator
            const demoIndicator = document.getElementById('demo-indicator');
            if (demoIndicator) {
                demoIndicator.classList.remove('visible');
            }

            // Show intro animation background
            if (introAnimation) {
                await introAnimation.showBackgroundOnly(this.soundManager);
                await introAnimation.waitForMenuBgReady?.(1500);
            }

            // Show start modal
            this.modalManager.hideAll();
            this.modalManager.show('start');
        } catch (err) {
            console.error('[Main] Error returning to main menu:', err);
            // Fallback
            this.modalManager.show('start');
        }
    }

    /**
     * Pause the game
     */
    pauseGame() {
        this.inputController?.clearTimers?.();
        this.gamepadController?.clearAllDasTimers?.();

        // Check if settings modal is already open to avoid double-show
        if (this.modalManager.isVisible('settings')) {
            console.log('[Main] Settings already open, just pausing game');
            // Just pause the game without showing modal again
            if (this.gameModeManager && this.gameModeManager.getCurrentMode()?.isRunning) {
                this.gameModeManager.pauseCurrentMode({ endLook: true });
                return;
            }
            if (!this.gameState.isPaused) {
                this.gameState.isPaused = true;
            }
            return;
        }

        // If we're on the start modal, just open settings without changing game state
        if (this.modalManager.isVisible('start')) {
            console.log('[Main] Opening settings from start modal');
            this.modalManager.show('settings');
            return;
        }

        // Check if GameModeManager has a running mode (Serenity, etc.)
        if (this.gameModeManager && this.gameModeManager.getCurrentMode()?.isRunning) {
            const currentMode = this.gameModeManager.getCurrentMode();

            // Looking around the tower (Infinity, or an Odyssey tall well) already holds the
            // game: P is ignored while the look lasts.
            if (currentMode.isInExplorationMode) {
                console.log('[Main] Looking around the tower - P key ignored');
                return;
            }

            // Pause and show settings modal (same behavior for all modes)
            this.gameModeManager.pauseCurrentMode();
            this.modalManager.show('settings');
            return;
        }

        // Fallback to old game state for classic modes
        if (this.gameState.isGameOver || this.gameState.isPaused) return;

        this.gameState.isPaused = true;
        this.modalManager.show('settings');
    }

    /**
     * Open settings menu (used by Escape key)
     */
    openSettingsMenu() {
        if (this.gameState.isGameOver) return;

        this.inputController?.clearTimers?.();
        this.gamepadController?.clearAllDasTimers?.();

        // Pause the game if not already paused
        if (this.gameModeManager && this.gameModeManager.getCurrentMode()?.isRunning) {
            const currentMode = this.gameModeManager.getCurrentMode();

            // Infinity's exploration ends through the mode, so its camera, sky and sound go home;
            // the game stays paused under the menu.
            currentMode.endExplorationForMenu?.();

            if (!currentMode.isPaused) {
                this.gameModeManager.pauseCurrentMode();
            }
        } else if (!this.gameState.isPaused) {
            this.gameState.isPaused = true;
        }

        // Always show settings modal
        this.modalManager.show('settings');
        console.log('[Main] Settings menu opened');
    }

    /**
     * Resume the game
     */
    resumeGame() {
        // Settings and guided breathwork retain pause ownership through every resume route.
        if (this.serenityHub?.holdsGameplay?.() || this.modalManager.isVisible('settings')) {
            console.log('[Main] Settings or guided session active, keeping gameplay paused');
            return;
        }

        // If start modal is visible, we're in the initial menu - don't resume game
        if (this.modalManager.isVisible('start')) {
            console.log('[Main] Start modal visible, not resuming game');
            return;
        }

        // Check if GameModeManager has a paused mode (Serenity, etc.)
        if (this.gameModeManager && this.gameModeManager.getCurrentMode()?.isPaused) {
            this.gameModeManager.resumeCurrentMode();
            this.modalManager.hideAll();
            return;
        }

        // Fallback to old game state for classic modes
        if (this.gameState.isGameOver || !this.gameState.isPaused) return;

        this.gameState.isPaused = false;
        this.inputController?.clearTimers?.();
        this.gamepadController?.clearAllDasTimers?.();
        // A results sheet that arrived under Settings stays: it is the way on from a finished run.
        if (!this.modalManager.isVisible('gameOver')) this.modalManager.hideAll();
        this.lastTime = performance.now();
    }

    /**
     * Get physics callbacks for multiplayer (with garbage system)
     */
    getMultiplayerPhysicsCallbacks(playerNum, options = {}) {
        // Get multiplayerState from the active mode
        const currentMode = this.gameModeManager?.getCurrentMode();
        const multiplayerState = currentMode?.multiplayerState || this.multiplayerState;

        if (!multiplayerState) {
            console.error('[Main] getMultiplayerPhysicsCallbacks called but no multiplayerState available');
            return this.getPhysicsCallbacks(); // Fallback to single player callbacks
        }

        const isHumanSeat = (player) => !currentMode?._isBotPlayer?.(player - 1);
        // Support both old structure (player1/player2) and new structure (players array)
        const legacyKey = playerNum === 1 ? 'player1' : 'player2';
        const playerState = multiplayerState.players
            ? multiplayerState.players[playerNum - 1] : multiplayerState[legacyKey];
        const sceneRef = () => {
            // Get board scenes from the current mode or fallback to main.js
            const boardScenes = currentMode?.boardScenes || this.multiplayerBoardScenes;
            return boardScenes[playerNum - 1];
        };
        const handlePlayerTopOut = typeof options.onPlayerTopOut === 'function'
            ? () => options.onPlayerTopOut(playerNum - 1, playerState)
            : () => this.endMultiplayerGame(playerNum);

        // Shared four-beat visual handlers (lock/clear/combo/cascade) — ONE
        // wiring with the mode classes (board-effect-callbacks.js), memoized per
        // player on the mode instance so ComboTracker tint state survives the
        // legacy MP loop rebuilding this callbacks object every frame.
        const effectHandlers = (() => {
            if (!currentMode) return createBoardEffectHandlers({ getScene: sceneRef });
            if (!currentMode._boardEffectHandlers) currentMode._boardEffectHandlers = new Map();
            let handlers = currentMode._boardEffectHandlers.get(playerNum);
            if (!handlers) {
                handlers = createBoardEffectHandlers({
                    getScene: sceneRef,
                    // BoardJuice guards its own `disabled` flag internally.
                    getJuice: () => currentMode[`boardJuiceP${playerNum}`],
                });
                currentMode._boardEffectHandlers.set(playerNum, handlers);
            }
            return handlers;
        })();

        const callbacks = {
            draw: () => {
                // Sync board scenes from the active mode
                if (currentMode?._syncBoardScenes) {
                    currentMode._syncBoardScenes();
                }
            },
            onLevelUp: () => currentMode?._syncBoardScenes?.(),
            onScoreAdd: () => currentMode?._syncBoardScenes?.(),
            // Last Standing's play cameras (local-versus-cameras.js) hear the board's beats.
            onCascadeComplete: (count) => count > 0 && currentMode?._infinityCameraEvent?.(playerNum - 1, 'settled'),
            onLineClear: (count, _holeColumns, _rowMasks, ...rest) => {
                const clearedRows = Array.isArray(rest[0]) ? rest[0] : [];
                // Emit event for theme reactions
                emitLineClear({ lineCount: count, player: playerNum, clearedRows });
            },
            onGarbageReady: (summary) => {
                // Convert playerNum to appropriate format based on multiplayerState structure
                const playerIdentifier = multiplayerState.players
                    ? playerNum - 1 // New structure uses 0-based index
                    : playerNum; // Old structure uses 1-based player number

                multiplayerState.handleGarbageSummary(
                    playerIdentifier,
                    summary,
                    (player, targetsOrAmount, maybeGarbageAmount) => {
                        const targetCount = Array.isArray(targetsOrAmount) ? targetsOrAmount.length : 1;
                        const garbageAmount = Array.isArray(targetsOrAmount)
                            ? maybeGarbageAmount
                            : targetsOrAmount;
                        if (garbageAmount > 0) {
                            const displayPlayer = multiplayerState.players ? player + 1 : player;
                            eventBus.emit(MULTIPLAYER_EVENTS.GARBAGE_SENT, {
                                player: displayPlayer, isLocal: isHumanSeat(displayPlayer), totalLines: garbageAmount,
                            });
                            this.soundManager.sfxPlayer.playGarbageSend();
                            console.log(
                                `[Garbage] Player ${displayPlayer} CASCADE attack ready: ${garbageAmount} line(s) to ${targetCount} target(s), depth=${summary.totalLines}, combo=${summary.comboStages}, clean=${summary.cleanField}`,
                            );
                        }
                    },
                );
            },
            playLineClear: () => this.soundManager.sfxPlayer.playLineClear(),
            playLevelUp: () => this.soundManager.sfxPlayer.playLevelUp(),
            onHardDrop: (dropData) => {
                const settings = this.settingsManager.get();
                const prefersReducedMotion = settings.reducedMotion || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
                if (!prefersReducedMotion && playerState) {
                    playerState.hitStopRemaining = Math.max(playerState.hitStopRemaining || 0, 30);
                }
                this.soundManager.sfxPlayer.playDrop();
                currentMode?._infinityCameraEvent?.(playerNum - 1, 'input');
                const scene = sceneRef();
                if (scene?.playHardDropEffect) {
                    scene.playHardDropEffect(dropData);
                }

                // Emit for theme reactions — every other mode already does; this
                // emit previously lived only in the mode's DEAD builder, so
                // themes never actually received hard drops in local MP.
                emitHardDrop({ ...dropData, player: playerNum });
            },
            // Settings gating happens once, inside SharedEffects — the former
            // call-site gate here double-gated MP while SP had none.
            triggerFlash: (clearedRows) => {
                currentMode?._infinityCameraEvent?.(playerNum - 1, 'clear', clearedRows);
                effectHandlers.clearFlashBeat(clearedRows);
            },
            triggerBackgroundPulse: () => {}, // no per-player background pulse
            onLineClearImpact: (lineCount, cascadeCount) => {
                const settings = this.settingsManager.get();
                const prefersReducedMotion = settings.reducedMotion || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
                if (!prefersReducedMotion && playerState) {
                    const scene = sceneRef();
                    let hitStop = 0;
                    if (scene?.sharedEffects) {
                        const tier = scene.sharedEffects.getClearTier(lineCount);
                        hitStop = tier?.hitStop || 0;
                    } else if (lineCount >= 4) {
                        hitStop = 70;
                    }
                    if (hitStop > 0) {
                        playerState.hitStopRemaining = hitStop;
                    }
                }
                effectHandlers.clearImpactBeat(lineCount, cascadeCount);
            },
            triggerCombo: (comboCount) => {
                effectHandlers.comboBeat(comboCount);

                // Emit event for theme reactions
                emitCombo({ comboCount, player: playerNum });
            },
            triggerCascadeWave: (cascadeCount) => {
                // Mega-only inside SharedEffects; silent below 10.
                effectHandlers.cascadeWaveBeat(cascadeCount);
            },
            onPerfectClear: (depth) => sceneRef()?.sharedEffects?.playPerfectClear(depth),
            onPieceLock: (piece) => {
                effectHandlers.lockBeat(piece);
                currentMode?._infinityCameraEvent?.(playerNum - 1, 'lock', piece);

                // Handicap and crowd stamps, and the attackers' fading frag credit (versus-rules.js).
                multiplayerState?.notePiecePlaced?.(playerNum - 1);

                // Emit event for theme reactions
                emitPieceLock({ piece, player: playerNum });
            },
            updateBackground: () => {
                // Background updates can be shared between players
            },
        };

        const drainGarbageEntries = (queue, drainAll) => {
            if (!queue || queue.isEmpty()) {
                return [];
            }
            if (!drainAll) {
                return queue.dequeueLineBurst();
            }

            const entries = [];
            let burst = queue.dequeueLineBurst();
            while (burst.length > 0) {
                entries.push(...burst);
                burst = queue.dequeueLineBurst();
            }
            return entries;
        };

        callbacks.spawnPiece = async () => {
            // Convert playerNum to appropriate format based on multiplayerState structure
            const playerIdentifier = multiplayerState.players
                ? playerNum - 1 // New structure uses 0-based index
                : playerNum; // Old structure uses 1-based player number

            currentMode?._maybeExpandPlayerGrid?.(playerState, sceneRef());

            // Insert any pending garbage before spawning next piece
            const garbageQueue = multiplayerState.getGarbageQueue(playerIdentifier);

            // Blind attacks at the head of the queue (blind.js): a full blind hides the board
            // now, a blind piece hides the piece spawning now once it lands. Rows behind them
            // still go in below.
            takeSpawnBlinds(playerState, garbageQueue);

            if (!garbageQueue.isEmpty()) {
                const queuedEntries = drainGarbageEntries(garbageQueue, !!multiplayerState.players);

                if (queuedEntries.length > 0) {
                    console.log(`[Garbage] Inserting ${queuedEntries.length} rows into Player ${playerNum}'s board`);

                    // Versus garbage never tops out; rows its settle closes are this player's clear.
                    const result = applyGarbage(playerState, queuedEntries, VERSUS_GARBAGE_OPTIONS);
                    if (result?.rowsAdded > 0) {
                        eventBus.emit(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, {
                            player: playerNum, isLocal: isHumanSeat(playerNum), linesInserted: result.rowsAdded,
                        });
                        currentMode?._compensatePlayerGridExpansion?.(playerState, sceneRef(), result.rowsAdded);
                    }
                    if (result?.settleSummary) callbacks.onGarbageReady?.(result.settleSummary);

                    if (result?.topOut) {
                        console.log(`[Garbage] Player ${playerNum} topped out from garbage!`);
                        handlePlayerTopOut();
                        return; // Don't spawn next piece
                    }

                    if (result && result.garbagePieces) {
                        sceneRef()?.sharedEffects?.playGarbageArrival?.(queuedEntries.length); // the stack heaves up
                        // Start animating the garbage pieces rising from bottom
                        if (result.garbagePieces.length > 0 && this.animateGarbageRise) {
                            this.animateGarbageRise(result.garbagePieces);
                        }
                    }
                }
            }

            currentMode?._maybeExpandPlayerGrid?.(playerState, sceneRef());
            const nextCanvases = currentMode?.playerNextCanvases?.get(playerNum)
                || (playerNum === 1 ? this.p1NextCanvases : this.p2NextCanvases);

            spawnPiece(
                playerState,
                () => {
                    drawNextPieces(nextCanvases, playerState.nextPieces);
                    if (currentMode?._syncBoardScenes) {
                        currentMode._syncBoardScenes();
                    }
                },
                handlePlayerTopOut,
            );
        };

        return callbacks;
    }

    /**
     * End the game
     */
    async endGame(gameState = this.getActiveGameState()) {
        if (!gameState) return;

        gameState.isGameOver = true;

        // Cancel animation frame
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }

        // Save high score
        await this.highScoreManager.saveScore({
            score: gameState.score,
            level: gameState.level,
            lines: gameState.lines,
            timestamp: Date.now(),
        });

        // Show game over modal with stats
        await showGameOverModal(this.modalManager, gameState, this.highScoreManager);

        console.log('💀 Game over!');
    }

    /**
     * End multiplayer game
     */
    async endMultiplayerGame(losingPlayer) {
        // Get multiplayerState from the current mode or fallback to legacy
        const currentMode = this.gameModeManager?.getCurrentMode();
        const multiplayerState = currentMode?.multiplayerState || this.multiplayerState;

        if (!multiplayerState) {
            console.error('[Main] endMultiplayerGame called but no multiplayerState exists!');
            return;
        }

        if (multiplayerState.isGameOver) return;

        // New MultiPlayerState uses handlePlayerDeath with 0-based index
        // The legacy two-player state uses setGameOver with 1-based playerNum
        if (multiplayerState.players && typeof multiplayerState.handlePlayerDeath === 'function') {
            // New structure: Convert 1-based losingPlayer to 0-based index
            const losingPlayerIndex = losingPlayer - 1;
            if (currentMode?.multiplayerState === multiplayerState
                && typeof currentMode._handleGameOver === 'function') {
                // The active mode counts simultaneous deaths before deciding the outcome.
                await currentMode._handleGameOver(losingPlayerIndex);
                return;
            }
            multiplayerState.handlePlayerDeath(losingPlayerIndex);
        } else if (typeof multiplayerState.setGameOver === 'function') {
            // Old structure
            multiplayerState.setGameOver(losingPlayer);
        }

        // Cancel animation frame
        if (multiplayerState.animationId) {
            cancelAnimationFrame(multiplayerState.animationId);
            multiplayerState.animationId = null;
        }

        const { winner } = multiplayerState;
        const winnerName = winner === 'player1' ? 'Player 1' : 'Player 2';

        console.log(`🏆 Round over! ${winnerName} wins this round!`);

        // If using new game mode system, let it handle the round end
        if (currentMode && typeof currentMode.handleRoundEnd === 'function') {
            await currentMode.handleRoundEnd(winner);
            return;
        }

        // Legacy fallback: Show game over modal with winner
        const finalStats = document.getElementById('final-stats');
        finalStats.innerHTML = `
            <div style="font-size:32px;margin-bottom:20px;color:#10b981;font-weight:bold;">
                ${winnerName} wins
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:20px;">
                <div style="border:2px solid rgba(0,255,255,0.5);padding:15px;border-radius:8px;">
                    <div style="font-size:20px;color:#00ffff;margin-bottom:10px;">Player 1</div>
                    <div>Score: ${multiplayerState.player1.score}</div>
                    <div>Lines: ${multiplayerState.player1.lines}</div>
                    <div>Level: ${multiplayerState.player1.level}</div>
                </div>
                <div style="border:2px solid rgba(255,0,255,0.5);padding:15px;border-radius:8px;">
                    <div style="font-size:20px;color:#ff00ff;margin-bottom:10px;">Player 2</div>
                    <div>Score: ${multiplayerState.player2.score}</div>
                    <div>Lines: ${multiplayerState.player2.lines}</div>
                    <div>Level: ${multiplayerState.player2.level}</div>
                </div>
            </div>
        `;

        this.modalManager.show('gameOver');

        console.log(`💀 Multiplayer game over! ${winnerName} wins!`);

        this.deactivatePhaserMultiplayerUI();
        this.teardownMultiplayerBoardScenes();

        // Move Phaser canvas back to single-player container
        this.movePhaserGameToContainer('phaser-game-container');

        // Resize back to single-player dimensions
        const singleBoardWidth = COLS * BLOCK_SIZE;
        const singleBoardHeight = ROWS * BLOCK_SIZE;
        this.resizePhaserGame(singleBoardWidth, singleBoardHeight);

        this.resumeSinglePlayerScene();
        this.applyEffectQuality(this.currentEffectQuality);
    }

    /**
     * Animate garbage lines rising from the bottom
     * @param {Array<Object>} garbagePieces - Array of garbage pieces to animate
     */
    animateGarbageRise(garbagePieces) {
        if (!garbagePieces || garbagePieces.length === 0) return;

        const animationDuration = 300; // 300ms total animation
        const startTime = Date.now();
        const initialOffset = garbagePieces[0].animationOffset || 0;

        const animate = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / animationDuration, 1.0);

            // Ease-out cubic function for smooth deceleration
            const easeOut = 1 - (1 - progress) ** 3;

            // Update offset for all garbage pieces
            garbagePieces.forEach((piece) => {
                if (piece.isAnimating) {
                    piece.animationOffset = initialOffset * (1 - easeOut);

                    // Stop animation when complete
                    if (progress >= 1.0) {
                        piece.animationOffset = 0;
                        piece.isAnimating = false;
                    }
                }
            });

            // Continue animation if not complete
            if (progress < 1.0) {
                requestAnimationFrame(animate);
            }
        };

        // Start the animation
        requestAnimationFrame(animate);
    }

    cleanupBoardPreviews() {
        disposeHudStats();
        try {
            disposeNextQueues();
        } finally {
            disposeNextPiecePreviews();
        }
    }

    /**
     * Cleanup and destroy application
     */
    cleanup() {
        return cleanupApplication(this);
    }
}

// =================================================================================
// Application Bootstrap
// =================================================================================

// Global app instance
let app = null;

/**
 * Initialize and start the application
 */
async function bootstrap() {
    let startupPipeline = null;
    // APP BOOT (2026-08-21): request the three chunk first thing (off the static boot path).
    warmThreeEarly();
    // ITEM 2.5: the GPUDevice costs ~0.3-0.4 s to request and depends on nothing but the adapter,
    // so it CAN be requested here, while the menu (which is DOM-only) is up —
    // rendering/webgpu-device-warm.js, and the board injects whatever is ready.
    //
    // OPT-IN (?gpuWarm=1) UNTIL THE WORLD BAKE STARTS EARLIER. Measured n=3 on 2026-08-22: the
    // renderer bucket falls 323 -> 42 ms and the whole saving is eaten twice over (startup total
    // 2,847 -> 3,267; nodes 88 -> 406, world 150 -> 798). The reason is that Odyssey's startup is
    // BAKE-BOUND: `await initRenderer()` was 320 ms during which the main thread sat idle and the
    // world-bake workers ran unimpeded, so deleting that wait does not shorten the critical path —
    // it just moves the same time into `nodes` (which awaits the relief stage) and `world`, and
    // costs extra core contention on top. Switch this on together with a menu-time bake start.
    try {
        if (new URLSearchParams(window.location?.search || '').get('gpuWarm') === '1') {
            warmWebGpuDevice().then((device) => {
                if (device) performanceMonitor.recordEvent('startup_gpu_device_warmed', { ms: warmWebGpuDeviceMs() });
            });
        }
    } catch { /* no location / no navigator.gpu — the renderer requests its own */ }

    try {
        console.log('🚀 Bootstrapping Serenity Blocks...');
        startupPipeline = createStartupPipelineController({
            introAnimation,
        });
        startupPipeline.start();
        if (typeof window !== 'undefined') {
            window.startupPipeline = startupPipeline;
        }

        // The photosensitivity warning (the first screen, ADR-0021) is traced like any milestone.
        tracePhotosensitivityWarning();

        await resolveDesktopRuntimeConfig();
        if (typeof window !== 'undefined') {
            desktopBootCoordinator = createBootStageCoordinator({
                dispatchTarget: window,
            });
            window.desktopBootCoordinator = desktopBootCoordinator;
        }
        performanceMonitor.recordEvent('startup_bootstrap_begin', {
            appMode: desktopRuntimeConfig.appMode,
            windowsProfile: desktopRuntimeConfig.windowsProfile,
            safeMode: desktopRuntimeConfig.safeMode,
        });
        const startupShell = window.__serenityStartupShell || window.__serenityStartupBridge;
        startupShell?.markBootstrapStarted?.('Preparing desktop renderer');
        updateStartupShellStatus('Preparing desktop renderer');

        const earlyStartModal = document.getElementById('start-modal');
        if (earlyStartModal) {
            earlyStartModal.classList.remove('visible');
        }
        document.body.classList.remove('start-modal-open');
        document.body.classList.remove('startup-intro-skipped');
        await revealStartupShell();

        // The intro plays in parallel with Phaser startup. Give it the same
        // profile as the app before it can fade up to the factory volume.
        const startupSettings = new SettingsManager();
        const initial = startupSettings.load();
        sharedSoundManager.setMusicVolume(startupSettings.storageReadBlocked ? 0 : initial.musicVolume);
        sharedSoundManager.setSFXVolume(startupSettings.storageReadBlocked ? 0 : initial.sfxVolume);

        const deferStartupAudio = shouldDeferStartupAudio();
        const deferInitialThemeLoad = shouldDeferInitialThemeLoad();
        const safeMode = isPackagedWindowsSafeMode();

        if (deferStartupAudio) {
            performanceMonitor.recordEvent('startup_intro_music_deferred', {
                windowsProfile: desktopRuntimeConfig.windowsProfile,
                safeMode,
            });
            updateStartupShellStatus(safeMode ? 'Preparing safe startup shell' : 'Preparing minimal menu shell');
        } else {
            updateStartupShellStatus('Loading audio systems');
            ensureIntroMusicIsPlaying().catch((error) => {
                performanceMonitor.recordEvent('startup_intro_music_failed', {
                    message: error?.message || String(error),
                });
                console.warn('[Startup] Intro music initialization failed:', error);
            });
        }

        updateStartupShellStatus('Loading game systems');
        const appInitStartedAt = typeof performance !== 'undefined' && performance.now
            ? performance.now()
            : Date.now();
        performanceMonitor.recordEvent('startup_app_init_started', {
            windowsProfile: desktopRuntimeConfig.windowsProfile,
            safeMode,
        });
        const appInitPromise = (async () => {
            try {
                const nextApp = new SerenityBlocks(sharedSoundManager, startupSettings);
                await nextApp.init();
                performanceMonitor.recordEvent('startup_app_init_completed', {
                    durationMs: (typeof performance !== 'undefined' && performance.now
                        ? performance.now()
                        : Date.now()) - appInitStartedAt,
                });
                return nextApp;
            } catch (error) {
                performanceMonitor.recordEvent('startup_app_init_failed', {
                    message: error?.message || String(error),
                });
                throw error;
            }
        })();
        introAnimation.setLoadingPromise?.(appInitPromise, 'LOADING SYSTEMS');

        const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
        const localMpFlag = urlParams.get('localMp');
        const skipIntro = urlParams.get('skipIntro') === '1' || urlParams.get('wolfhourBaseline') === '1' || urlParams.get('goldenForestBaseline') === '1'
            || localMpFlag === 'host' || localMpFlag === 'join' || localMpFlag === 'watch' || localMpFlag === 'browse' || (typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches); // local-MP test + OS reduced-motion auto-skip the cinematic (matches the boot warp)
        const useMinimalPackagedStartup = shouldUseBaselinePackagedStartup();

        if (skipIntro || useMinimalPackagedStartup) {
            if (useMinimalPackagedStartup) {
                console.log('[Startup] Using minimal packaged Windows startup profile');
            } else {
                console.log('⏭️ Skipping intro animation (URL flag or reduced motion)...');
            }
            startupPipeline.skipIntro(
                useMinimalPackagedStartup ? 'minimal-startup-profile' : 'url-flag',
            );
        }

        app = await Promise.race([appInitPromise, startupPipeline.waitForMenuVisible().then(() => null)]); // stalled init can't hang the ident: the watchdog's degraded MENU_VISIBLE wins the race and yields null (normal/skip boots let init win)
        startupPipeline.markAppReady({
            windowsProfile: desktopRuntimeConfig.windowsProfile,
            safeMode,
        });
        const startupMenuModal = document.getElementById('start-modal');
        if (!app?.modalManager && !startupMenuModal) {
            throw new Error('Start menu surface was not initialized');
        }
        startupPipeline.markMenuReady({
            modalManagerReady: Boolean(app?.modalManager),
            modalDomReady: Boolean(startupMenuModal),
        });
        app?.setBootCoordinator?.(desktopBootCoordinator);

        // A skipped cinematic can still have a real desktop warning. Start the
        // usual first-world preparation under that cover, without delaying its
        // dismissal. The old idle timer could begin compiling during the first click.
        if (app && skipIntro && !useMinimalPackagedStartup && !safeMode && photosensitivityWarningActive()) {
            app.coveredThemeWarm = app.prepareFirstThemeBeforeIntro();
        }

        if (startupPipeline.snapshot().introStatus !== 'skipped') {
            startupPipeline.markIntroRunning({ mode: 'interactive' });
            const waitForPipelineStep = startupPipeline.waitForStep;

            // AAA boot order: finish app init, load + warm the first gameplay theme while
            // the studio ident covers the screen, then start the intro behind that shell.
            // The optional warp may only run after the intro renderer has settled, because
            // it must reuse the intro GPUDevice when a warmed heavy theme is already alive.
            await waitForPipelineStep(app?.prepareFirstThemeBeforeIntro?.());

            // Hold the studio ident on screen for at least 4s (reveal ~1.5s + a held
            // beat) before the reveal transition, so it lands as a deliberate, tone-
            // setting ident even when the warm above was fast/skipped.
            await waitForPipelineStep(waitForStartupShellSeen(STARTUP_IDENT_MIN_VISIBLE_MS));

            desktopBootCoordinator?.mark('intro-started', {
                mode: 'interactive',
            });
            console.log('✨ Playing intro animation...');

            // Start the intro rendering BEHIND everything FIRST (intro canvas z:10000
            // sits under the warp canvas z:15000 and the shell z:20000). The intro is
            // the core experience, so it claims its WebGPU context before the optional
            // warp does — on a context-limited GPU the warp yields, never the intro.
            // The intro's cold setup is masked by the ident either way.
            // Defer the "SERENITY BLOCKS" title reveal: the intro nebula warms/develops
            // behind the covering transition, but the title's reveal animation is held so
            // it plays FRESH once the transition (warp or CSS) finishes — see revealTitle()
            // after the handoff below.
            markStartup('intro:show-start', { deferTitle: true });
            const introPromise = introAnimation.show(sharedSoundManager, {
                deferTitle: true,
                signal: startupPipeline.signal,
                onInteractionBegin: () => startupPipeline.markIntroDismissing(),
            });
            const introPhaseGate = await startupPipeline.waitForIntroPhase(introPromise);
            markStartup('intro:first-phase-gate', { result: introPhaseGate });

            const bootWarpResult = await playBootWarpStartupSequence({
                app,
                urlParams,
                introAnimation,
                soundManager: sharedSoundManager,
                dismissStartupShell,
                isStartupShellDismissed: () => startupShellDismissed,
                startupPipeline,
            });
            // The covering transition is done (warp faded, or CSS shell dismissed) — now play
            // the held "SERENITY BLOCKS" title reveal fresh on the settled, already-warm intro.
            // (Theme is warmed BEFORE the warp; the warp shared the intro's GPU device, so no
            // 3rd context blanked it. First entry is an instant resume.)
            if (startupPipeline.snapshot().introStatus === 'running') {
                markStartup('intro:title-reveal-request', { source: 'post-transition' });
                introAnimation.revealTitle?.('post-transition');
                if (introAnimation.isActive) startupPipeline.markIntroInteractive();
                Promise.resolve(bootWarpResult.surfaceReadyPromise)
                    .then(() => app?.allowCustomCursorMount?.())
                    .catch((error) => {
                        console.warn('[Startup] Cursor reveal gate failed:', error);
                        app?.allowCustomCursorMount?.();
                    });
                await waitForPipelineStep(introPromise);
            }
            if (startupPipeline.snapshot().introStatus === 'running') {
                await waitForPipelineStep(introAnimation.waitForMenuBgReady?.(2200));
                startupPipeline.markIntroDone();
                markStartup('intro:complete');
                console.log('✨ Intro animation complete!');
            }
        }

        if (!app) {
            app = await Promise.race([appInitPromise, startupPipeline.waitForMenuVisible().then(() => null)]); // degraded path: menu already visible → resolves null now instead of re-blocking on the stalled init
        }
        app?.setBootCoordinator?.(desktopBootCoordinator);
        app?.markBootStage?.('core-ready', {
            appMode: desktopRuntimeConfig.appMode,
        });
        const reportServiceFailure = (error) => console.warn('[Startup] Desktop services failed:', error);
        app?.startEssentialDesktopServices?.('core-ready').catch(reportServiceFailure);

        if (useMinimalPackagedStartup) {
            performanceMonitor.recordEvent('startup_initial_theme_deferred', {
                windowsProfile: desktopRuntimeConfig.windowsProfile,
                safeMode,
            });
        }

        const menuPipelineSnapshot = await startupPipeline.waitForMenuVisible();

        // Show the start modal only after intro transitions into menu background.
        if (app?.modalManager) {
            app.modalManager.show('start');
        } else {
            const startModal = document.getElementById('start-modal');
            if (startModal) {
                startModal.classList.add('visible');
            }
        }

        // Let the browser fetch the chunk while drawing the menu. A long first
        // raster can otherwise postpone the request until the player's click.
        // Leave the actual tab and image work for the first idle slot below.
        const warmMenuHub = !safeMode && !isPackagedWindowsBaselineProfile();
        if (warmMenuHub) {
            loadSerenityHub().catch(() => { /* On-demand initialization handles import errors. */ });
        }

        await onNextPaint();
        const shellDismissalPromise = dismissStartupShell(
            menuPipelineSnapshot.introStatus === 'skipped' ? 'menu-ready' : 'intro-complete',
        );
        Promise.resolve(shellDismissalPromise)
            .then(() => app?.allowCustomCursorMount?.())
            .catch((error) => console.warn('[Startup] Menu cursor gate failed:', error));
        await reportDesktopStartupPhase('first-usable-frame', {
            windowsProfile: desktopRuntimeConfig.windowsProfile,
            safeMode,
        });
        if (typeof window !== 'undefined') {
            window.startupPipelineSnapshot = startupPipeline.snapshot();
        }
        console.log(
            `[Startup] Menu ready in ${Math.round(menuPipelineSnapshot.metrics.timeToMenuReadyMs)}ms; `
            + `intro ${menuPipelineSnapshot.introStatus} in `
            + `${Math.round(menuPipelineSnapshot.metrics.introDurationMs || 0)}ms`,
        );
        const releaseInteractionReport = installFirstInteractionPerformanceReport(
            app,
            (event) => app?.startDeferredDesktopServices?.(`first-interaction:${event?.type || 'unknown'}`),
        );
        // What needs the app once the menu is up: run now, or for an app the watchdog's degraded
        // menu beat, when it arrives (utils/late-app-adoption.js).
        const wireStartedApp = (startedApp) => {
            startedApp.cleanupHandlers.push(releaseInteractionReport);
            startedApp.markBootStage?.('menu-ready', {
                safeMode,
            });
            if (typeof window !== 'undefined') {
                installPageTeardown(startedApp); // pagehide, and the desktop quit's save flush (LIFE-14)

                // Start after the menu is usable. A press during import joins the same promise.
                if (warmMenuHub) {
                    startedApp.cleanupHandlers.push(scheduleBrowserIdleTask(
                        () => prepareMenuHub(startedApp),
                        { timeout: 80 },
                    ));
                }

                startedApp.deferredDesktopServicesTimer = window.setTimeout(() => {
                    startedApp.startDeferredDesktopServices('menu-idle').catch(reportServiceFailure);
                }, 2000);
                startedApp.cleanupHandlers.push(() => {
                    if (startedApp.deferredDesktopServicesTimer) {
                        clearTimeout(startedApp.deferredDesktopServicesTimer);
                        startedApp.deferredDesktopServicesTimer = null;
                    }
                });
            }
            if (!safeMode && deferInitialThemeLoad && startedApp.loadInitialTheme) {
                startedApp.cleanupHandlers.push(scheduleBrowserIdleTask(async () => {
                    if (await startedApp.loadInitialTheme()) await reportDesktopStartupPhase('initial-theme-ready');
                }, { delayMs: 900, timeout: 3200 }));
            }
            // Enable gamepad navigation for game mode selection
            startedApp.gamepadController?.enableGameModeSelection();
            startedApp.syncPerformanceMonitorSampling?.();
        };
        if (app) {
            wireStartedApp(app);
        } else {
            adoptLateApp(appInitPromise, (lateApp) => {
                app = lateApp;
                lateApp.setBootCoordinator?.(desktopBootCoordinator);
                lateApp.markBootStage?.('core-ready', { appMode: desktopRuntimeConfig.appMode });
                lateApp.startEssentialDesktopServices?.('late-init').catch(reportServiceFailure);
                lateApp.modalManager?.show('start');
                lateApp.allowCustomCursorMount?.();
                wireStartedApp(lateApp);
                if (typeof window !== 'undefined') window.serenityBlocks = lateApp;
            });
        }
        if (safeMode) {
            performanceMonitor.recordEvent('startup_initial_theme_skipped', {
                safeMode: true,
            });
        }

        if (deferStartupAudio) {
            const cancelAudio = scheduleBrowserIdleTask(async () => {
                if (!app?.isCleaningUp) await ensureIntroMusicIsPlaying();
            }, { delayMs: 650, timeout: 2600 });
            app?.cleanupHandlers.push(cancelAudio);
        }

        performanceMonitor.setSamplingReason?.('startup', false);

        // Expose to window for debugging (can be removed in production)
        if (typeof window !== 'undefined') {
            window.serenityBlocks = app;
            window.performanceMonitor = performanceMonitor;
            window.steamService = steamService;

            console.log('💡 Steam service available: window.steamService.getStatus()');

            // Console test helpers (testMultiplayer, ?localMp=..., __getFfa): dev builds only,
            // or a build made with VITE_DEV_HARNESS=1 (src/dev/console-harness.js).
            if (import.meta.env.DEV || import.meta.env.VITE_DEV_HARNESS === '1') {
                import('./dev/console-harness.js')
                    .then(({ installConsoleHarness }) => installConsoleHarness(app))
                    .catch((error) => console.warn('Console test helpers unavailable:', error));
            }
        }
    } catch (error) {
        startupPipeline?.dispose();
        console.error('❌ Failed to bootstrap application:', error);
        const startupShell = window.__serenityStartupShell || window.__serenityStartupBridge;
        startupShell?.fail?.('Failed to start Serenity Blocks', error?.message || error);
        // While the startup shell is up, its failure panel shows this with a Restart.
        const failurePanel = document.getElementById('startup-shell-failure');
        if (startupShellDismissed || !failurePanel || failurePanel.hidden) {
            dismissStartupShell('bootstrap-error');
            showStartupErrorBox(error);
        } else {
            explainGraphicsFailure(failurePanel.querySelector('.startup-failure__lead'), error);
        }
    }
}

// Start when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
} else {
    bootstrap();
}

// Export for module usage
export { SerenityBlocks, bootstrap };
