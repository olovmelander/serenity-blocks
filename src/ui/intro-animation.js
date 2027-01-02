/**
 * @fileoverview Epic intro animation for SERENITY BLOCKS
 * Features cosmic particle effects, nebula clouds, stardust, 3D transforms, and galaxy colors
 * Uses WebGPU renderer with TSL shaders when available, falls back to WebGL
 */

import { INTRO_PHASES } from './intro-visual-config.js';
import { browserGPU } from '../rendering/webgpu-access.js';
import { readGamepads } from './gamepad-access.js';
import { DEFAULT_MUSIC_TRACK } from '../core/progression/theme-music-catalog.js';
import { ensurePreferredMenuMusic } from './startup-music.js';
import { performanceMonitor } from '../utils/performance-monitor.js';
import { readFlag } from '../core/flags.js';
import { markStartup } from './startup-debug.js';
import { connectStartupWordmark } from './startup-wordmark-handoff.js';
import { beginIntroMenuWordmarkHandoff } from './intro-menu-wordmark-handoff.js';
import { guardMenuArrival } from './intro-begin-input-guard.js';
import {
    beginAsyncRenderPipelines,
    preloadAsyncRenderPipelines,
} from '../rendering/async-render-pipelines.js';
import {
    createFramePacer, resetFramePacer, resolveTargetFps, shouldRenderAtTargetFps,
} from '../themes/theme-frame-pacer.js';

const INTRO_WORLD_BLOCKED_POINTER_SELECTOR = [
    'a[href]',
    'button',
    'input',
    'textarea',
    'select',
    'label[for]',
    'summary',
    '[contenteditable="true"]',
    '[role="button"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[role="switch"]',
    '[role="radio"]',
    '[role="checkbox"]',
    '[role="combobox"]',
    '[role="link"]',
    '[data-cursor-interactive="true"]',
    '.game-mode-card',
    '.main-menu-player-card',
    '.floating-settings-btn',
    '.serenity-hub-icon',
    '.replays-icon',
    '.highscores-icon',
    '.cosmic-select__trigger',
    '.cosmic-select__option',
    '.cosmic-select__listbox',
    '.cosmic-segmented__seg',
].join(', ');

function isElementVisible(element) {
    if (!element) return false;
    const style = typeof window !== 'undefined'
        ? window.getComputedStyle?.(element)
        : null;
    if (style?.display === 'none' || style?.visibility === 'hidden') return false;
    return element.getClientRects?.().length > 0;
}

/**
 * A mode's loading cover (cinematic-loading-overlay.js) is up and opaque over the menu: painted,
 * still loading and not yet asked to leave.
 * @returns {boolean}
 */
function loadingCoverUp() {
    if (typeof document === 'undefined') return false;
    const data = document.getElementById('cinematic-loading-overlay')?.dataset;
    return Boolean(data && data.phase === 'loading' && data.presented === 'true' && data.leaving !== 'true');
}

function hasBlockingIntroModal() {
    if (typeof document === 'undefined') return false;
    if (document.body?.classList.contains('serenity-hub-open')) return true;

    const modals = document.querySelectorAll('.modal.visible, [role="dialog"].visible');
    return Array.from(modals).some((modal) => modal.id !== 'start-modal' && isElementVisible(modal));
}

export class IntroAnimation {
    constructor() {
        this.container = null;
        this.isActive = false;
        this.isAnimating = false;
        this.hasCompleted = false;
        /** Dismissed with its renderer kept, hidden, for the next return to the menu (parkRenderer()). */
        this.parked = false;
        this.boundHandlers = {};
        /** Holds back the begin input from the menu it reveals (guardMenuArrival). */
        this.releaseMenuArrivalGuard = null;
        this.soundManager = null;
        this.introMusicTrack = DEFAULT_MUSIC_TRACK;
        this.isLoadingMasked = false;
        this.loadingIndicator = null;
        this.loadingPromise = null;
        this.loadingPromiseLabel = 'LOADING ASSETS';
        this.smoothedAudioPulse = 0;
        this.dismissPromise = null;
        // Begin-input is held until a connected title arrival lands (revealTitle, enableInteraction).
        this.interactionLockedUntil = 0;
        this.interactionUnlockTimer = null;

        // Three.js Renderer
        this.threeCanvas = null;
        this.threeRenderer = null;
        this.animationFrameId = null;
        this.boundAnimate = this.animate.bind(this);
        // Paces the background to the Target Frame Rate (shouldDrawFrame()).
        this.framePacer = createFramePacer();
        this.lastDrawAt = null;
        this.phaseTimers = [];
        this.lastTitleBoundsSync = 0;
        // Title-bounds sync settling: the 3D title glow only needs the wordmark's rect while
        // the title is animating (intro reveal + shrink-to-logo). Once it stops moving, its rect
        // is static, so we stop the per-frame getBoundingClientRect() — that read (landing after
        // the cursor/renderer dirty layout each frame) forced a synchronous reflow every frame on
        // the idle menu. Re-armed by scheduleMenuLogoLayoutUpdate() on any layout-affecting event.
        this._titleBoundsSettled = false;
        this._lastTitleRect = null;
        this._titleStableCount = 0;
        this.currentPhase = INTRO_PHASES.BOOT;
        this.menuBgReady = false;
        this.menuLayoutRaf = null;
        this.menuCurrentRaf = null;
        this.menuLayoutTrackingInstalled = false;
        this.menuLayoutResizeObserver = null;
        this.menuLayoutObservedElement = null;
        this.worldPointerListenerInstalled = false;
        this.boundMenuLayoutUpdate = this.scheduleMenuLogoLayoutUpdate.bind(this);
        this.boundMenuModalChange = this.handleMenuModalChange.bind(this);
        this.boundMenuCurrentChange = this.onMenuCurrentChange.bind(this);
        this.boundIntroWorldPointerDown = this.handleIntroWorldPointerDown.bind(this);
        const params = typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search)
            : new URLSearchParams();
        this.flags = {
            // Keep v2 on by default for active development, allow explicit opt-out.
            introV2: params.get('introV2') !== '0' && params.get('forceWebGL') !== '1',
        };
    }

    /**
     * Initialize and show the intro animation
     * @returns {Promise<void>} Resolves when user dismisses the intro
     */
    async show(soundManager = null, options = {}) {
        if (this.hasCompleted) {
            return Promise.resolve();
        }

        if (soundManager) {
            this.setSoundManager(soundManager);
        }
        // The boot warp's sound and the begin confirm render in a worker, well before either plays.
        this.soundManager?.prewarmLaunchSounds?.();

        this.ensureIntroMusic();

        this.menuBgReady = false;
        this.clearPhaseTimers();
        this.isActive = true;
        this.isAnimating = true;
        // When deferred, hold the "SERENITY BLOCKS" title hidden + un-animated until
        // revealTitle() — the opening controller starts the connected wordmark reveal
        // only once the background is ready and rendering reliably.
        this.titleDeferred = options.deferTitle === true;
        this.onInteractionBegin = options.onInteractionBegin || null;
        this.inputListenersReady = false;
        this.onInteractive = null;
        this.titleRevealed = !this.titleDeferred;
        // "Press any key / click / tap to begin" is LOCKED until the title reveals, so the
        // boot transition can't be skipped before "SERENITY BLOCKS" appears; the prompt +
        // interaction then unlock IN SYNC with the title. Non-deferred intros allow it
        // immediately, as before.
        this.interactionEnabled = !this.titleDeferred;
        // Readiness gate: resolves once initRenderer() has settled (WebGPU device created,
        // or WebGL fallback, or failure) so callers can reliably read getWebGPUDevice()
        // BEFORE deciding whether the boot warp can share the intro's device. Without this,
        // a cold/slow WebGPU init that outruns the 1500ms boot race leaves getWebGPUDevice()
        // null → the warp makes a 3rd context → blank on heavy themes.
        this._rendererReadyResolve = null;
        this.rendererReady = new Promise((resolve) => { this._rendererReadyResolve = resolve; });
        // Resolves once the title is in the document: the loading wordmark can only travel into
        // a title that exists. The renderer settles first and the title is built after it, so on
        // a phone (no warp; a cold renderer fetch + init) the CSS fallback waits on this one.
        this._titleReadyResolve = null;
        this.titleReady = new Promise((resolve) => { this._titleReadyResolve = resolve; });
        // Safety net: never let a deferred title stay hidden if the external reveal trigger
        // is somehow missed (warp error, etc.). Armed HERE, in show()'s synchronous prefix,
        // NOT after createIntroHTML — the boot flow calls postponeTitleSafety() while
        // createIntroHTML may still be awaiting a cold renderer init, and re-arming the
        // 4500ms default afterwards would silently CLOBBER that postpone (title +
        // PRESS-ANY-KEY would then unlock behind the opaque ident/warp on a cold first
        // run). Arming synchronously guarantees any later postpone is the last writer.
        // A too-early 'safety' fire is harmless: revealTitle before the DOM exists makes
        // createIntroHTML build the title visible (state-aware hold classes).
        this.clearTitleRevealSafety();
        if (this.titleDeferred) {
            this._titleRevealSafety = setTimeout(() => this.revealTitle('safety'), 4500);
        }
        await this.createIntroHTML();
        if (options.signal?.aborted || this.hasCompleted) {
            this.skip();
            return Promise.resolve();
        }
        // A title that is not held (or was revealed while the renderer was still starting) has no
        // cover to dissolve: the world opens now.
        if (this.titleRevealed) this.beginWorldOpening(1280);
        this.setupEventListeners();

        this.setRendererPhase(INTRO_PHASES.BOOT, true);
        this.schedulePhase(INTRO_PHASES.REVEAL, 220);
        this.schedulePhase(INTRO_PHASES.IDLE, 1900);

        // Start animation loop
        this.startRenderLoop();

        this.startAnimations();
        this.inputListenersReady = true;
        this.notifyInteractive();

        // Return a promise that resolves when the intro is dismissed
        return new Promise((resolve) => {
            this.onComplete = resolve;
        });
    }

    /**
     * Play the deferred "SERENITY BLOCKS" title reveal now. Idempotent — safe to call
     * from any handoff branch (and a safety timer). The WebGPU path calls this once its
     * background is ready, connecting the ident's wordmark to the live title.
     * Interaction can stay locked until the opening animation has cleared.
     * @returns {boolean} true when the loading wordmark is now travelling into the title; false
     *   when it cannot (no title yet, no ident, already revealed), and the cover must not run the
     *   connected exit, or its wordmark would stay where it is beside the title.
     */
    revealTitle(source = 'manual', { deferInteraction = false, connectDurationMs = 0 } = {}) {
        if (this.titleRevealed) {
            if (!deferInteraction && this.isActive) this.enableInteraction();
            return false;
        }
        this.titleRevealed = true;
        this.clearTitleRevealSafety();
        performanceMonitor.recordEvent('startup_intro_title_revealed', { source });
        // The loading screen begins to dissolve over the world: the world opens, its first wave of
        // light leaving the loading logo.
        this.beginWorldOpening(connectDurationMs > 0 ? connectDurationMs : 1280);
        const titleContainer = this.container?.querySelector('.intro-title-container');
        let connected = false;
        if (titleContainer) {
            if (connectDurationMs > 0) {
                this.stopWordmarkHandoff?.();
                this.stopWordmarkHandoff = connectStartupWordmark(titleContainer, connectDurationMs);
                connected = titleContainer.classList.contains('intro-title-connected');
                // Begin-input waits until the travelling wordmark has landed as the title.
                this.interactionLockedUntil = performance.now() + connectDurationMs * 0.86;
            }
            titleContainer.classList.remove('intro-title-hold');
            // Force a reflow so the (previously animation:none) reveal restarts from 0%.
            this._titleReflow = titleContainer.offsetWidth;
        }

        if (!deferInteraction) this.enableInteraction();
        return connected;
    }

    /**
     * Push the deferred-title safety timer out to `ms` from now. Called by the boot
     * flow once the warp transition is COMMITTED: on a cold first run the warp's
     * prewarm compile can exceed the default 4500ms safety, which would otherwise
     * reveal the title + unlock "PRESS ANY KEY" behind the still-opaque warp canvas
     * (wasted reveal animation + invisible intro dismissal on a stray keypress).
     * The warp path reveals explicitly at p>=0.9 and again after the handoff, so the
     * postponed timer is purely the stalled-warp backstop.
     * @param {number} ms
     */
    /**
     * Open the world behind the title (First Light): the camera rises out of the light while the
     * veils unfurl and a wave leaves the loading logo. Idempotent (the world opens once).
     * @param {number} durationMs the cover's own dissolve
     */
    beginWorldOpening(durationMs) {
        const renderer = this.threeRenderer;
        if (!renderer?.beginOpening) return;
        let origin = null;
        try {
            const mark = document.querySelector('#startup-shell .startup-logo__name');
            const rect = mark?.getBoundingClientRect?.();
            const w = window.innerWidth || 1;
            const h = window.innerHeight || 1;
            if (rect?.width > 0 && rect?.height > 0) {
                origin = { x: (rect.left + rect.width / 2) / w, y: (rect.top + rect.height / 2) / h };
            }
        } catch {
            origin = null;
        }
        renderer.beginOpening({ durationMs, origin });
        markStartup('intro:world-opening', { durationMs, measured: Boolean(origin) });
    }

    postponeTitleSafety(ms) {
        if (this.titleRevealed) return;
        this.clearTitleRevealSafety();
        this._titleRevealSafety = setTimeout(() => this.revealTitle('postponed-safety'), ms);
        performanceMonitor.recordEvent('startup_intro_title_safety_postponed', { ms });
    }

    clearTitleRevealSafety() {
        if (this._titleRevealSafety) {
            clearTimeout(this._titleRevealSafety);
            this._titleRevealSafety = null;
        }
        // Teardown (dismiss, skip, reset) also drops a pending unlock of begin-input.
        if (this.interactionUnlockTimer) {
            clearTimeout(this.interactionUnlockTimer);
            this.interactionUnlockTimer = null;
        }
    }

    resolveRendererReady() {
        this._rendererReadyResolve?.();
        this._rendererReadyResolve = null;
    }

    // The title may reveal before a cold renderer has created the DOM. Conversely, listeners
    // can be installed while the wordmark is still in flight. Guard startup until both settle.
    whenInteractive(callback) {
        if (!this.isActive) return;
        this.onInteractive = callback;
        this.notifyInteractive();
    }

    notifyInteractive() {
        if (!this.isActive || !this.inputListenersReady || !this.interactionEnabled) return;
        const notify = this.onInteractive;
        this.onInteractive = null;
        notify?.();
    }

    /**
     * Unlock begin-interaction and reveal the "PRESS ANY KEY" prompt in sync with the
     * title. Idempotent.
     */
    enableInteraction() {
        if (this.interactionEnabled) {
            return;
        }
        // A connected arrival still in flight: unlock when the wordmark lands, not mid-flight.
        const wait = (this.interactionLockedUntil ?? 0) - performance.now();
        if (wait > 16) {
            clearTimeout(this.interactionUnlockTimer);
            this.interactionUnlockTimer = setTimeout(() => {
                this.interactionUnlockTimer = null;
                if (this.isActive) this.enableInteraction();
            }, wait);
            return;
        }
        this.interactionEnabled = true;
        const prompt = this.container?.querySelector('.intro-prompt.intro-prompt-hold');
        if (prompt) {
            prompt.disabled = false;
            prompt.classList.remove('intro-prompt-hold');
            // Reflow, then run the no-delay reveal so the prompt fades in WITH the title
            // (its base rule has a 3s animation-delay that would otherwise hold it back).
            this._promptReflow = prompt.offsetWidth;
            prompt.classList.add('intro-prompt-shown');
        }
        this.notifyInteractive();
    }

    /**
     * Animation loop for Three.js renderer
     */
    animate(time) {
        if (!this.isAnimating) {
            this.animationFrameId = null;
            return;
        }

        this.animationFrameId = requestAnimationFrame(this.boundAnimate);
        if (!this.shouldDrawFrame()) return;

        // Pass time in seconds
        if (this.threeRenderer) {
            const now = typeof time === 'number' ? time : performance.now();
            const dt = this.lastDrawAt === null ? 1 / 60 : Math.min(0.1, Math.max(0, (now - this.lastDrawAt) / 1000));
            this.lastDrawAt = now;
            const pulse = this.getMusicPulse(dt);
            this.threeRenderer.setAudioPulse?.(pulse);
            this.threeRenderer.update(typeof time === 'number' ? time / 1000 : undefined);
            const menuLogoActive = Boolean(this.container?.querySelector('.intro-title-container.shrink-to-logo'));
            if (this.isActive || this.container?.classList?.contains('background-only') || menuLogoActive) {
                this.syncTitleBounds(time);
            }
        }
    }

    /**
     * Whether this display refresh draws. The intro and menu background drew on every refresh, about
     * 131 times a second on a 165 Hz laptop panel (theme and rendering audit 2026-10: REND-02), and
     * kept drawing under the Odyssey map, whose entry hides this container but never stopped the loop
     * (ODYR-27: two full-rate WebGPU renderers during play). It now draws at the player's Target Frame
     * Rate, with the themes' pacer, and not at all while hidden. The loop keeps ticking, so a container
     * shown again (showBackgroundOnly() on a menu return) draws on the next refresh.
     * @returns {boolean}
     */
    shouldDrawFrame() {
        const { container } = this;
        if (container?.style?.display === 'none' || container?.classList?.contains('hidden')) return false;
        // A mode's loading cover is up over the menu: nothing of the world shows, and the frames
        // it would draw only take the GPU from the mode that is loading.
        if (!this.isActive && loadingCoverUp()) return false;
        if (this.fpsCapEnabled === undefined) this.fpsCapEnabled = !readFlag('noThemeFpsCap', false);
        if (!this.fpsCapEnabled) return true;
        return shouldRenderAtTargetFps(this.framePacer, performance.now(), resolveTargetFps());
    }

    startRenderLoop() {
        if (this.animationFrameId !== null) return;
        // A start follows a gap: the cadence estimate from before it says nothing about now.
        resetFramePacer(this.framePacer);
        this.lastDrawAt = null;
        this.animationFrameId = requestAnimationFrame(this.boundAnimate);
    }

    handleMenuModalChange(event) {
        if (event?.detail?.modalName === 'start') {
            this.scheduleMenuLogoLayoutUpdate();
        }
    }

    setupMenuLogoLayoutTracking() {
        if (this.menuLayoutTrackingInstalled || typeof window === 'undefined') {
            return;
        }

        window.addEventListener('resize', this.boundMenuLayoutUpdate, { passive: true });
        window.addEventListener('modalShown', this.boundMenuModalChange);
        window.addEventListener('modalHidden', this.boundMenuModalChange);
        window.addEventListener('menu:currentChanged', this.boundMenuCurrentChange);
        this.menuLayoutTrackingInstalled = true;
        this.refreshMenuLogoLayoutObserver();
        this.scheduleMenuLogoLayoutUpdate();
    }

    teardownMenuLogoLayoutTracking() {
        if (this.menuLayoutRaf !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.menuLayoutRaf);
            this.menuLayoutRaf = null;
        }
        if (this.menuCurrentRaf !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.menuCurrentRaf);
            this.menuCurrentRaf = null;
        }

        if (this.menuLayoutResizeObserver) {
            this.menuLayoutResizeObserver.disconnect();
            this.menuLayoutResizeObserver = null;
            this.menuLayoutObservedElement = null;
        }

        if (this.menuLayoutTrackingInstalled && typeof window !== 'undefined') {
            window.removeEventListener('resize', this.boundMenuLayoutUpdate);
            window.removeEventListener('modalShown', this.boundMenuModalChange);
            window.removeEventListener('modalHidden', this.boundMenuModalChange);
            window.removeEventListener('menu:currentChanged', this.boundMenuCurrentChange);
            this.menuLayoutTrackingInstalled = false;
        }
    }

    refreshMenuLogoLayoutObserver() {
        if (typeof ResizeObserver === 'undefined') {
            return;
        }

        const cardsContainer = document.querySelector('.game-mode-cards-container');
        if (this.menuLayoutObservedElement === cardsContainer) {
            return;
        }

        if (this.menuLayoutResizeObserver) {
            this.menuLayoutResizeObserver.disconnect();
        }

        this.menuLayoutObservedElement = cardsContainer;
        if (!cardsContainer) {
            this.menuLayoutResizeObserver = null;
            return;
        }

        this.menuLayoutResizeObserver = new ResizeObserver(() => {
            this.scheduleMenuLogoLayoutUpdate();
        });
        this.menuLayoutResizeObserver.observe(cardsContainer);
    }

    scheduleMenuLogoLayoutUpdate() {
        // Any layout-affecting event (resize, modal open/close, cards ResizeObserver, or the
        // shrink-to-logo transition) can move/resize the title, so re-arm the per-frame
        // title-bounds sync until it settles again.
        this._titleBoundsSettled = false;
        this._titleStableCount = 0;
        if (typeof requestAnimationFrame !== 'function') {
            this.updateMenuLogoLayout();
            return;
        }

        if (this.menuLayoutRaf !== null) {
            cancelAnimationFrame(this.menuLayoutRaf);
        }

        this.menuLayoutRaf = requestAnimationFrame(() => {
            this.menuLayoutRaf = null;
            this.updateMenuLogoLayout();
        });
    }

    /**
     * Tell the world where the main menu stands (screen fractions): its murmuration circles the
     * stage card down the free gutters, flows round the navigation, the logo and the dock, wears
     * the current mode's light and runs a thread from the current row into the card, and the
     * world's light is softened behind all of them. Measured on layout changes and when the
     * current mode moves, never per frame.
     */
    syncMenuLayout() {
        const renderer = this.threeRenderer;
        if (!renderer?.setMenuLayout || typeof document === 'undefined') return;
        if (!document.body.classList.contains('start-modal-open')) {
            renderer.setMenuLayout({});
            return;
        }
        const w = (typeof window !== 'undefined' && window.innerWidth) || 1;
        const h = (typeof window !== 'undefined' && window.innerHeight) || 1;
        const frac = (selector, pad = 0) => {
            const r = document.querySelector(selector)?.getBoundingClientRect?.();
            if (!r || !(r.width > 0 && r.height > 0)) return null;
            return {
                x0: (r.left - pad) / w, y0: (r.top - pad) / h, x1: (r.right + pad) / w, y1: (r.bottom + pad) / h,
            };
        };
        const nav = frac('.sb-modes', 14);
        const brand = frac('.sb-menu__brand', 14);
        const stage = frac('.sb-stage');
        const dock = frac('.sb-menu__footer');
        // The stacked layout has no stage card: the column itself is the panel the flock circles.
        const column = [brand, nav, dock].filter(Boolean);
        const panel = stage || (column.length ? {
            x0: Math.min(...column.map((r) => r.x0)),
            y0: Math.min(...column.map((r) => r.y0)),
            x1: Math.max(...column.map((r) => r.x1)),
            y1: Math.max(...column.map((r) => r.y1)),
        } : null);
        renderer.setMenuLayout({
            stage: panel,
            nav: stage ? nav : null,
            brand: stage ? brand : null,
            dock: stage ? dock : null,
            row: frac('.sb-modes .game-mode-card.is-current'),
            mode: document.querySelector('.sb-menu')?.dataset?.current ?? null,
            calm: [
                nav && { ...nav, level: 0.9 },
                stage && { ...stage, level: 0.8 },
                dock && { ...dock, level: 0.6 },
                brand && { ...brand, level: 0.7 },
            ].filter(Boolean),
        });
    }

    /** The current mode moved: the flock's thread and its light follow, a frame later. */
    onMenuCurrentChange() {
        if (this.menuCurrentRaf !== null || typeof requestAnimationFrame !== 'function') return;
        this.menuCurrentRaf = requestAnimationFrame(() => {
            this.menuCurrentRaf = null;
            this.syncMenuLayout();
        });
    }

    updateMenuLogoLayout() {
        this.refreshMenuLogoLayoutObserver();
        this.syncMenuLayout();

        const titleContainer = this.container?.querySelector('.intro-title-container.shrink-to-logo');
        if (!titleContainer) {
            return;
        }

        if (!document.body.classList.contains('start-modal-open')) {
            titleContainer.style.removeProperty('--menu-logo-top');
            titleContainer.style.removeProperty('--menu-logo-scale');
            return;
        }

        const cardsContainer = document.querySelector('.game-mode-cards-container');
        const firstCard = cardsContainer?.querySelector('.game-mode-card');
        if (!cardsContainer || !firstCard) {
            return;
        }

        // Measure the vector wordmark at its natural width before applying the
        // menu scale. Measuring the already-sized logo would shrink it again on
        // every layout pass. The final width renders the SVG at device resolution.
        const prevScale = titleContainer.style.getPropertyValue('--menu-logo-scale');
        titleContainer.style.setProperty('--menu-logo-scale', '1');
        const naturalWidth = titleContainer.offsetWidth;
        const naturalHeight = titleContainer.offsetHeight;
        if (naturalWidth <= 0 || naturalHeight <= 0) {
            // Restore the prior scale so a transient zero-size measurement can't leave
            // the wordmark stuck at full (unscaled) size.
            if (prevScale) titleContainer.style.setProperty('--menu-logo-scale', prevScale);
            else titleContainer.style.removeProperty('--menu-logo-scale');
            return;
        }

        const viewportWidth = Math.max(window.innerWidth || 0, document.documentElement?.clientWidth || 0);
        const viewportHeight = Math.max(window.innerHeight || 0, document.documentElement?.clientHeight || 0);
        // Card entrance/hover transforms must not move the logo's destination.
        const firstCardTop = cardsContainer.getBoundingClientRect().top + firstCard.offsetTop;

        const sidePadding = Math.max(16, Math.round(viewportWidth * 0.02));
        const topPadding = Math.max(6, Math.min(18, viewportHeight * 0.018));
        // The tagline sits below the measured artwork and needs its own clearance.
        const bottomGap = 22 + Math.max(6, Math.min(12, viewportHeight * 0.012));

        const availableWidth = Math.max(120, viewportWidth - sidePadding * 2);
        const availableHeight = Math.max(24, firstCardTop - topPadding - bottomGap);
        // Match the 180px menu asset cap; still shrink further if its slot is smaller.
        const maxScale = Math.min(0.42, 180 / naturalWidth);
        const scale = Math.max(
            0.12,
            Math.min(
                maxScale,
                availableWidth / naturalWidth,
                availableHeight / naturalHeight,
            ),
        );

        const scaledHeight = naturalHeight * scale;
        const preferredTop = topPadding + Math.max(0, (availableHeight - scaledHeight) * 0.5);
        const maxTop = Math.max(topPadding, firstCardTop - scaledHeight - bottomGap);
        const resolvedTop = Math.min(preferredTop, maxTop);

        titleContainer.style.setProperty('--menu-logo-top', `${Math.round(resolvedTop)}px`);
        titleContainer.style.setProperty('--menu-logo-scale', scale.toFixed(4));

        this.lastTitleBoundsSync = 0;
        this.syncTitleBounds(performance.now());
    }

    emitPhaseChanged(phase) {
        this.currentPhase = phase;
        window.dispatchEvent(new CustomEvent('intro:phaseChanged', {
            detail: { phase },
        }));
    }

    setRendererPhase(phase, immediate = false) {
        this.threeRenderer?.setPhase?.(phase, immediate);
        this.emitPhaseChanged(phase);

        if (phase === INTRO_PHASES.MENU_BG) {
            this.menuBgReady = true;
            window.dispatchEvent(new CustomEvent('intro:menuBgReady', {
                detail: { phase },
            }));
        }
    }

    clearPhaseTimers() {
        this.phaseTimers.forEach((timerId) => clearTimeout(timerId));
        this.phaseTimers.length = 0;
    }

    schedulePhase(phase, delayMs) {
        const timerId = setTimeout(() => {
            this.setRendererPhase(phase);
        }, delayMs);
        this.phaseTimers.push(timerId);
    }

    syncTitleBounds(timeMs = performance.now()) {
        if (!this.threeRenderer?.setTitleBounds || !this.container) return;
        // Once the title has settled (menu idle / logo at rest) its rect is static, so stop
        // reading layout every frame — that per-frame getBoundingClientRect(), landing right
        // after the cursor/renderer dirty layout, forced a synchronous reflow on every frame.
        // scheduleMenuLogoLayoutUpdate() re-arms this on resize/modal/observer/shrink so the
        // glow keeps tracking the wordmark smoothly whenever it actually moves.
        if (this._titleBoundsSettled) return;
        // Sync ~every frame while animating so the renderer's title glow tracks the wordmark
        // smoothly during the fast shrink-to-logo move (a coarse throttle made the glow lag).
        if (timeMs - this.lastTitleBoundsSync < 16) return;

        const titleContainer = this.menuWordmarkFlight?.element
            || this.container.querySelector('.intro-title-container');
        if (!titleContainer) return;
        const rect = titleContainer.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        // The begin prompt below it is kept clear of the flock too.
        const promptRect = this.container.querySelector('.intro-prompt')?.getBoundingClientRect();
        this.threeRenderer.setTitleBounds({
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height,
            prompt: promptRect && promptRect.width > 0 ? {
                x: promptRect.left, y: promptRect.top, width: promptRect.width, height: promptRect.height,
            } : null,
        });
        this.lastTitleBoundsSync = timeMs;

        // Settle detection: when the rect stops changing between syncs the title has finished
        // moving, so after a few stable frames we stop the per-frame reads (until re-armed).
        const last = this._lastTitleRect;
        const stable = last
            && Math.abs(last.x - rect.left) < 0.5 && Math.abs(last.y - rect.top) < 0.5
            && Math.abs(last.w - rect.width) < 0.5 && Math.abs(last.h - rect.height) < 0.5;
        if (stable) {
            this._titleStableCount += 1;
            if (this._titleStableCount >= 6) this._titleBoundsSettled = true;
        } else {
            this._titleStableCount = 0;
            this._lastTitleRect = {
                x: rect.left,
                y: rect.top,
                w: rect.width,
                h: rect.height,
            };
        }
    }

    waitForMenuBgReady(timeoutMs = 2200) {
        if (this.menuBgReady) return Promise.resolve();

        return new Promise((resolve) => {
            let settled = false;
            let timerId = null;
            const done = () => {
                if (settled) return;
                settled = true;
                if (timerId !== null) clearTimeout(timerId);
                resolve();
            };
            const onReady = () => done();
            timerId = setTimeout(() => {
                window.removeEventListener('intro:menuBgReady', onReady);
                done();
            }, timeoutMs);
            window.addEventListener('intro:menuBgReady', onReady, { once: true });
        });
    }

    /**
     * Derive a simple beat pulse from current music playback time.
     * Returns a stable 0..1 envelope that can drive visual accents.
     */
    /**
     * @param {number} [dt] seconds since the last drawn frame
     */
    getMusicPulse(dt = 1 / 60) {
        const audioEl = this.soundManager?.audioElement;
        if (!audioEl || audioEl.paused || audioEl.ended) return 0;

        if (this.soundManager?.hasAudioAnalyzer?.() && this.soundManager?.getAudioAnalysis) {
            const analysis = this.soundManager.getAudioAnalysis(dt);
            const weightedEnergy = (analysis.bassEnergy * 0.6)
                + (analysis.midEnergy * 0.25)
                + (analysis.trebleEnergy * 0.15);
            // Smoothed by time: it kept 0.78 a frame, tuned at 60 fps.
            const keep = 0.78 ** (dt * 60);
            this.smoothedAudioPulse = this.smoothedAudioPulse * keep + weightedEnergy * (1 - keep);
            const beatBoost = analysis.beatDetected ? 0.18 : 0;
            return Math.min(1, this.smoothedAudioPulse * 1.6 + beatBoost);
        }

        const t = audioEl.currentTime;
        const primary = Math.max(0, Math.sin(t * Math.PI * 2 * 1.85));
        const secondary = Math.max(0, Math.sin(t * Math.PI * 2 * 3.7));
        return Math.min(1, primary * 0.7 + secondary * 0.3);
    }

    setLoadingPromise(promise, label = 'LOADING ASSETS') {
        if (!promise || typeof promise.then !== 'function') {
            this.loadingPromise = null;
            return;
        }
        this.loadingPromiseLabel = label;
        this.loadingPromise = Promise.resolve(promise)
            .catch((error) => {
                console.error('[IntroAnimation] Loading promise failed:', error);
            })
            .finally(() => {
                this.loadingPromise = null;
            });
    }

    async waitForLoadingPromise() {
        if (!this.loadingPromise) return;
        await this.loadingPromise;
    }

    /**
     * Initialize the 3D renderer. Tries WebGPU first, falls back to WebGL.
     */
    replaceRendererCanvasForFallback(canvas, reason = 'webgpu-timeout') {
        if (!canvas || typeof document === 'undefined') {
            return canvas;
        }

        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.id = canvas.id || 'intro-webgl-canvas';
        if (canvas.style && fallbackCanvas.style) {
            fallbackCanvas.style.cssText = canvas.style.cssText;
            if (!fallbackCanvas.style.cssText) {
                fallbackCanvas.style.position = canvas.style.position || 'absolute';
                fallbackCanvas.style.top = canvas.style.top || '0';
                fallbackCanvas.style.left = canvas.style.left || '0';
                fallbackCanvas.style.width = canvas.style.width || '100%';
                fallbackCanvas.style.height = canvas.style.height || '100%';
                fallbackCanvas.style.zIndex = canvas.style.zIndex || '0';
            }
        }

        const parent = canvas.parentNode;
        if (parent?.replaceChild) {
            parent.replaceChild(fallbackCanvas, canvas);
        } else if (parent?.appendChild) {
            parent.appendChild(fallbackCanvas);
        }

        if (this.threeCanvas === canvas) {
            this.threeCanvas = fallbackCanvas;
        }
        performanceMonitor.recordEvent('startup_intro_renderer_canvas_replaced', {
            reason,
        });
        return fallbackCanvas;
    }

    async initRenderer(canvas) {
        const initStartedAt = typeof performance !== 'undefined' && performance.now
            ? performance.now()
            : Date.now();
        const hasWebGPU = Boolean(browserGPU());
        let rendererCanvas = canvas;
        let fallbackReason = 'none';
        performanceMonitor.recordEvent('startup_intro_renderer_init_started', {
            introV2: this.flags.introV2,
            hasWebGPU,
        });

        // Keep a fallback path for rollout / regression checks.
        if (this.flags.introV2 && hasWebGPU) {
            let webgpuRenderer = null;
            try {
                const { default: WebGPURenderer } = await import('./threejs-intro-renderer-webgpu.js');
                webgpuRenderer = new WebGPURenderer(rendererCanvas);
                // Budget the init: a stalled requestAdapter/requestDevice would otherwise
                // hang createIntroHTML -> show() -> the whole boot at `await introPromise`.
                const initPromise = webgpuRenderer.init();
                let initTimedOut = false;
                let timeoutId = null;
                let success = false;
                try {
                    success = await Promise.race([
                        initPromise,
                        new Promise((resolve) => {
                            timeoutId = setTimeout(() => { initTimedOut = true; resolve(false); }, 10000);
                        }),
                    ]);
                } finally {
                    if (timeoutId !== null) {
                        clearTimeout(timeoutId);
                    }
                }
                if (initTimedOut) {
                    fallbackReason = 'webgpu-timeout';
                    rendererCanvas = this.replaceRendererCanvasForFallback(rendererCanvas);
                    // Stop the late init before it can build a world on the detached canvas.
                    // Three r188's dispose() drains an in-flight renderer.init() itself.
                    webgpuRenderer.destroy();
                    performanceMonitor.recordEvent('startup_intro_renderer_webgpu_timeout', {
                        timeoutMs: 10000,
                    });
                    console.warn('[IntroAnimation] WebGPU init timed out, falling back to WebGL');
                }
                if (success) {
                    this.threeRenderer = webgpuRenderer;
                    this.isWebGPU = true;
                    this.threeRenderer.setVisualProfile?.('cinematic_clean');
                    await this.beginIntroPipelineSession(webgpuRenderer);
                    performanceMonitor.recordEvent('startup_intro_renderer_init_completed', {
                        backend: 'webgpu',
                        durationMs: (typeof performance !== 'undefined' && performance.now
                            ? performance.now()
                            : Date.now()) - initStartedAt,
                    });
                    console.log('[IntroAnimation] WebGPU renderer initialized');
                    return 'webgpu';
                }
                if (!initTimedOut) {
                    fallbackReason = 'webgpu-init-failed';
                    webgpuRenderer.destroy?.();
                    // Canvas context types stay bound even after renderer disposal. A
                    // mobile device can acquire WebGPU and then reject device/scene
                    // setup; trying WebGL on that canvas leaves the intro blank.
                    rendererCanvas = this.replaceRendererCanvasForFallback(
                        rendererCanvas,
                        fallbackReason,
                    );
                }
            } catch (err) {
                fallbackReason = 'webgpu-exception';
                webgpuRenderer?.destroy?.();
                rendererCanvas = this.replaceRendererCanvasForFallback(
                    rendererCanvas,
                    fallbackReason,
                );
                console.warn('[IntroAnimation] WebGPU init failed, falling back to WebGL:', err);
            }
        }

        try {
            // The same node world on three's WebGL2 backend: the opening looks the same everywhere.
            const { default: IntroRenderer } = await import('./threejs-intro-renderer-webgpu.js');
            const webglRenderer = new IntroRenderer(rendererCanvas, { forceWebGL: true });
            if (await webglRenderer.init()) {
                this.threeRenderer = webglRenderer;
                this.isWebGPU = false;
                performanceMonitor.recordEvent('startup_intro_renderer_init_completed', {
                    backend: 'webgl',
                    fallbackReason,
                    durationMs: (typeof performance !== 'undefined' && performance.now
                        ? performance.now()
                        : Date.now()) - initStartedAt,
                });
                console.log('[IntroAnimation] WebGL renderer initialized (fallback)');
                return 'webgl';
            }

            webglRenderer.destroy?.();
            fallbackReason = 'webgl-init-failed';
        } catch (error) {
            fallbackReason = 'webgl-exception';
            console.warn('[IntroAnimation] WebGL fallback init failed:', error);
        }

        this.threeRenderer = null;
        this.isWebGPU = false;
        performanceMonitor.recordEvent('startup_intro_renderer_init_completed', {
            backend: 'failed',
            fallbackReason,
            durationMs: (typeof performance !== 'undefined' && performance.now
                ? performance.now()
                : Date.now()) - initStartedAt,
        });
        return 'failed';
    }

    /**
     * Set the shared sound manager used for intro music
     * @param {?Object} soundManager
     */
    setSoundManager(soundManager) {
        this.soundManager = soundManager;
    }

    /**
     * Until the intro's render pipelines have been created, create them asynchronously
     * (createRenderPipelineAsync) instead of synchronously on its first frames: a synchronous
     * create compiles on the GPU-process main thread and froze the whole screen — the studio
     * ident in front of the intro included — for several seconds on a cold shader cache.
     * Pending pipelines only skip their draws, and the intro is hidden under the ident/warp
     * meanwhile. The session ends once no pipeline is in flight or requested for 30 frames.
     * Rollback: ?themeWarmAsync=0.
     * @param {object} visual the WebGPU intro renderer wrapper
     */
    async beginIntroPipelineSession(visual) {
        const renderer = visual?.renderer;
        if (!renderer || !readFlag('themeWarmAsync', true)) return;
        try {
            await preloadAsyncRenderPipelines(); // 'three/webgpu' is already loaded: settles at once
        } catch {
            return;
        }
        this.endIntroPipelineSession?.();
        const session = beginAsyncRenderPipelines({ name: 'intro', renderer }, { label: 'intro' });
        if (!session) return;
        markStartup('intro:pipelines-async-start');
        const startedAt = performance.now();
        let ended = false;
        const end = (reason) => {
            if (ended) return;
            ended = true;
            const stats = session.end();
            markStartup('intro:pipelines-async-end', {
                reason, ms: Math.round(performance.now() - startedAt), ...stats,
            });
        };
        this.endIntroPipelineSession = () => end('replaced');
        session.settle({ maxMs: 15000, quietFrames: 30 })
            .then((quiet) => end(quiet ? 'quiet' : 'timeout'), () => end('error'));
    }

    /**
     * The intro's live GPUDevice (or null on WebGL/uninited) — shared with the boot warp so
     * it doesn't create a 3rd WebGPU context (which blanked the warp when a heavy theme was
     * already warmed). See BootWarpTransition({ device }).
     * @returns {GPUDevice|null}
     */
    getWebGPUDevice() {
        return this.threeRenderer?.getDevice?.() || null;
    }

    /**
     * Ensure the intro music track is playing
     */
    ensureIntroMusic() {
        ensurePreferredMenuMusic(this.soundManager);
    }

    /**
     * Create the intro animation HTML structure
     */
    async createIntroHTML() {
        // Create container
        this.container = document.createElement('div');
        this.container.id = 'intro-animation';

        // Create canvas for Three.js (Background & core visuals)
        this.threeCanvas = document.createElement('canvas');
        this.threeCanvas.id = 'intro-webgl-canvas';
        this.threeCanvas.style.position = 'absolute';
        this.threeCanvas.style.top = '0';
        this.threeCanvas.style.left = '0';
        this.threeCanvas.style.width = '100%';
        this.threeCanvas.style.height = '100%';
        this.threeCanvas.style.zIndex = '0'; // Behind CSS overlays
        this.container.appendChild(this.threeCanvas);
        this.createStarfield();

        // Initialize renderer: try WebGPU first, fall back to WebGL. This must never
        // prevent the DOM/CSS title + prompt from being created.
        try {
            await this.initRenderer(this.threeCanvas);
        } catch (error) {
            this.threeRenderer = null;
            this.isWebGPU = false;
            console.warn('[IntroAnimation] Renderer init crashed, continuing with DOM fallback:', error);
            performanceMonitor.recordEvent('startup_intro_renderer_init_completed', {
                backend: 'failed',
                fallbackReason: 'unhandled-exception',
                message: error?.message || String(error),
            });
        } finally {
            // Signal readiness: the renderer settled (or definitively failed), so
            // getWebGPUDevice() is reliable for the boot-warp device-share decision.
            this.resolveRendererReady();
        }
        // No renderer at all: the container's own sky and the CSS stars are the picture.
        this.markWorldPresence();
        this.setLoadingState(false);

        // Phase 5: CSS particles/orbs removed; visuals are now GPU-native in both WebGPU and WebGL paths.
        this.threeRenderer?.setBackgroundMode?.(false);

        // PERFORMANCE: Removed foreground particles - WebGL handles foreground particles

        // Create title container
        const titleContainer = document.createElement('div');
        titleContainer.className = 'intro-title-container';
        if (this.titleDeferred && !this.titleRevealed) {
            // Applied BEFORE the element is laid out, so the CSS reveal never fires
            // early; revealTitle() removes it to play the animation fresh. The
            // !titleRevealed guard covers the cold-boot race where the CSS-fallback
            // path calls revealTitle() before this DOM exists — then the title must
            // be created VISIBLE (its reveal plays on insertion), never held forever.
            titleContainer.classList.add('intro-title-hold');
        }

        // Keep the same vector identity from loading through the title and menu.
        const title = this.createAnimatedTitle();
        titleContainer.appendChild(title);

        // Add shimmer effect
        const shimmer = document.createElement('div');
        shimmer.className = 'intro-shimmer';
        titleContainer.appendChild(shimmer);

        this.container.appendChild(titleContainer);

        // Create chromatic aberration overlay
        const chromatic = document.createElement('div');
        chromatic.className = 'intro-chromatic';
        this.container.appendChild(chromatic);

        // Warp overlay for dismiss transition polish
        const warpOverlay = document.createElement('div');
        warpOverlay.className = 'intro-warp-overlay';
        this.container.appendChild(warpOverlay);

        // Create prompt text
        const prompt = document.createElement('button');
        prompt.type = 'button';
        prompt.className = 'intro-prompt';
        prompt.disabled = this.titleDeferred && !this.interactionEnabled;
        if (this.titleDeferred && !this.interactionEnabled) {
            // Don't invite "press to begin" until the title has appeared + interaction
            // unlocks. Same cold-boot race guard as the title above: if interaction was
            // already unlocked before this DOM existed, create the prompt visible.
            prompt.classList.add('intro-prompt-hold');
        }
        // Say what the player's own hands can do: a tap on a touch screen, a key, a controller's
        // button (or a click) elsewhere.
        const touchFirst = typeof window !== 'undefined'
            && Boolean(window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches);
        prompt.innerHTML = touchFirst
            ? '<span>Tap to begin</span>'
            : '<span>Press any key or button</span><small>or click to begin</small>';
        this.container.appendChild(prompt);

        // Loading mask indicator (Phase 7 loading integration)
        this.loadingIndicator = document.createElement('div');
        this.loadingIndicator.className = 'intro-loading-indicator';
        this.loadingIndicator.textContent = 'Preparing your space';
        this.loadingIndicator.style.display = 'none';
        this.container.appendChild(this.loadingIndicator);

        // Add to body
        document.body.appendChild(this.container);
        this._titleReadyResolve?.();
        this._titleReadyResolve = null;
        this.setupMenuLogoLayoutTracking();
        this.syncTitleBounds(performance.now());
        this.installWorldPointerListener();
    }

    /** `.no-world` when no renderer started: the CSS sky and stars are then the whole picture. */
    markWorldPresence() {
        if (!this.container?.classList) return;
        if (this.threeRenderer) this.container.classList.remove('no-world');
        else this.container.classList.add('no-world');
    }

    createStarfield() {
        const stars = document.createElement('div');
        stars.className = 'intro-starfield sb-starfield';
        stars.ariaHidden = 'true';
        this.container.appendChild(stars);
    }

    /**
     * Create the shared vector wordmark inside an accessible heading.
     * @returns {HTMLElement}
     */
    createAnimatedTitle() {
        const title = document.createElement('h1');
        title.className = 'intro-title';

        title.ariaLabel = 'SERENITY BLOCKS';
        const wordmark = document.createElement('img');
        wordmark.className = 'intro-wordmark';
        wordmark.src = './assets/branding/serenity-blocks-logo.svg';
        wordmark.alt = '';
        wordmark.width = 650;
        wordmark.height = 248;
        wordmark.ariaHidden = 'true';
        title.appendChild(wordmark);

        const tagline = document.createElement('span');
        tagline.className = 'intro-subtitle';
        tagline.textContent = 'Stack · Breathe · Ascend';
        title.appendChild(tagline);

        return title;
    }

    /**
     * Setup event listeners for user input
     */
    setupEventListeners() {
        // Mouse click
        this.boundHandlers.click = (event) => this.handleInteraction(event);
        this.container.addEventListener('click', this.boundHandlers.click);

        // Keyboard
        this.boundHandlers.keydown = (event) => this.handleInteraction(event);
        window.addEventListener('keydown', this.boundHandlers.keydown);

        // Touch
        this.boundHandlers.touchstart = (event) => this.handleInteraction(event);
        this.container.addEventListener('touchstart', this.boundHandlers.touchstart, { passive: true });

        // Optional external loading mask hook:
        // window.dispatchEvent(new CustomEvent('intro-loading-state', { detail: { loading: true, label: '...' } }))
        this.boundHandlers.loadingState = (event) => {
            const detail = event?.detail || {};
            this.setLoadingState(Boolean(detail.loading), detail.label);
        };
        window.addEventListener('intro-loading-state', this.boundHandlers.loadingState);

        // Gamepad (check for button press)
        this.gamepadCheckInterval = setInterval(() => {
            const gamepads = readGamepads();
            if (!gamepads) {
                clearInterval(this.gamepadCheckInterval);
                this.gamepadCheckInterval = null;
                return;
            }
            for (let i = 0; i < gamepads.length; i++) {
                const gp = gamepads[i];
                if (gp) {
                    // Check if any button is pressed
                    for (let j = 0; j < gp.buttons.length; j++) {
                        if (gp.buttons[j].pressed) {
                            this.handleInteraction();
                            break;
                        }
                    }
                }
            }
        }, 100);
    }

    installWorldPointerListener() {
        if (this.worldPointerListenerInstalled || typeof window === 'undefined') {
            return;
        }

        window.addEventListener('pointerdown', this.boundIntroWorldPointerDown, {
            capture: true,
            passive: true,
        });
        this.worldPointerListenerInstalled = true;
    }

    removeWorldPointerListener() {
        if (!this.worldPointerListenerInstalled || typeof window === 'undefined') {
            return;
        }

        window.removeEventListener('pointerdown', this.boundIntroWorldPointerDown, true);
        this.worldPointerListenerInstalled = false;
    }

    shouldHandleWorldPointer(event) {
        if (!event
            || this.isActive
            || !this.isAnimating
            || !this.container
            || !document.body.contains(this.container)
            || !this.threeRenderer?.touchWorldAt) {
            return false;
        }

        if (event.isPrimary === false || (Number.isInteger(event.button) && event.button !== 0)) {
            return false;
        }

        if (hasBlockingIntroModal()) {
            return false;
        }

        const pathTarget = typeof event.composedPath === 'function'
            ? event.composedPath()[0]
            : event.target;
        const target = pathTarget instanceof Element ? pathTarget : null;
        if (!target) {
            return true;
        }

        if (target.closest(INTRO_WORLD_BLOCKED_POINTER_SELECTOR)) {
            return false;
        }

        const modal = target.closest('.modal.visible, [role="dialog"].visible');
        if (modal && modal.id !== 'start-modal') {
            return false;
        }

        return true;
    }

    handleIntroWorldPointerDown(event) {
        if (!this.shouldHandleWorldPointer(event)) {
            return;
        }

        try {
            const result = this.threeRenderer.touchWorldAt(event.clientX, event.clientY);
            if (result && typeof result.catch === 'function') {
                result.catch((error) => {
                    console.warn('[IntroAnimation] World touch failed:', error);
                });
            }
        } catch (error) {
            console.warn('[IntroAnimation] World touch failed:', error);
        }
    }

    /**
     * Handle user interaction (click, key press, tap, gamepad)
     * @param {Event} [event] the begin input (none for a gamepad press)
     */
    handleInteraction(event = null) {
        if (!this.isActive) return;
        // Ignore begin-input until the title has appeared (locked through the boot transition).
        if (!this.interactionEnabled) return;
        // Single-shot: once "begin" fires, ignore further presses (no double sound/dismiss).
        this.interactionEnabled = false;
        // The menu appears under this input while still invisible: it must not choose on it.
        this.releaseMenuArrivalGuard?.();
        this.releaseMenuArrivalGuard = guardMenuArrival(event);
        this.onInteractionBegin?.();

        // "Begin" confirm — dark-space start pulse, in sync with the dismiss/warp-out
        // (synthesised: src/audio/launch-sounds.js). Honors mute/volume; best-effort.
        this.soundManager?.playLaunchSound?.('begin', { volume: 0.8 });
        // The world answers: a wave of light leaves the title as it rises to the menu.
        try {
            this.threeRenderer?.pulseBegin?.();
        } catch (error) {
            console.warn('[IntroAnimation] Begin pulse failed:', error);
        }

        // Dismiss only the text, keep the background
        const prompt = this.container?.querySelector('.intro-prompt');
        if (prompt) {
            prompt.remove();
        }
        if (this.loadingIndicator) {
            this.loadingIndicator.remove();
            this.loadingIndicator = null;
        }

        this.setLoadingState(false);
        this.dismissText();
    }

    setLoadingState(isLoading, label = 'LOADING ASSETS') {
        this.isLoadingMasked = Boolean(isLoading);
        if (!this.loadingIndicator) return;

        if (this.isLoadingMasked) {
            this.loadingIndicator.textContent = label;
            this.loadingIndicator.style.display = '';
            this.loadingIndicator.classList.add('visible');
        } else {
            this.loadingIndicator.classList.remove('visible');
            this.loadingIndicator.style.display = 'none';
        }
    }

    /**
     * Create ripple effect at position
     */
    createRipple(x, y) {
        const ripple = document.createElement('div');
        ripple.className = 'intro-ripple';
        ripple.style.left = `${x}px`;
        ripple.style.top = `${y}px`;
        ripple.style.transform = 'translate(-50%, -50%)';
        this.container.appendChild(ripple);

        setTimeout(() => ripple.remove(), 1500);
    }

    /**
     * Create particle burst effect at position with vibrant colors (CSS)
     * PERFORMANCE: Reduced burst particles from 30 to 15
     */
    createBurstParticles(x, y) {
        const particleCount = 15;

        // Vibrant color palette for burst particles
        const burstColors = [
            '#64c8ff', // Cyan
            '#9333ea', // Purple
            '#3b82f6', // Blue
            '#ec4899', // Pink
            '#10b981', // Emerald
            '#8b5cf6', // Violet
            '#14b8a6', // Teal
            '#ff9900', // Orange
            '#ffff00', // Yellow
            '#00ffff', // Cyan
        ];

        for (let i = 0; i < particleCount; i++) {
            const particle = document.createElement('div');
            particle.className = 'intro-burst-particle';
            particle.style.left = `${x}px`;
            particle.style.top = `${y}px`;

            // Random direction
            const angle = (i / particleCount) * Math.PI * 2;
            const distance = Math.random() * 150 + 50;
            const burstX = Math.cos(angle) * distance;
            const burstY = Math.sin(angle) * distance;

            particle.style.setProperty('--burst-x', `${burstX}px`);
            particle.style.setProperty('--burst-y', `${burstY}px`);

            // Assign random color
            const color = burstColors[i % burstColors.length];
            particle.style.backgroundColor = color;
            particle.style.boxShadow = `0 0 10px ${color}`;

            this.container.appendChild(particle);

            setTimeout(() => particle.remove(), 1000);
        }
    }

    /**
     * Start animation effects
     */
    startAnimations() {
        // All animations are CSS-based or managed by Three.js renderer
    }

    /**
     * Dismiss only the text elements (title and prompt) while keeping the background
     */
    dismissText() {
        if (!this.isActive) return;
        this.stopWordmarkHandoff?.();

        this.clearPhaseTimers();
        this.clearTitleRevealSafety();
        this.isActive = false;

        // Remove event listeners
        this.container.removeEventListener('click', this.boundHandlers.click);
        window.removeEventListener('keydown', this.boundHandlers.keydown);
        this.container.removeEventListener('touchstart', this.boundHandlers.touchstart);
        window.removeEventListener('intro-loading-state', this.boundHandlers.loadingState);

        if (this.gamepadCheckInterval) {
            clearInterval(this.gamepadCheckInterval);
        }

        // Get text elements
        const titleContainer = this.container.querySelector('.intro-title-container');
        const prompt = this.container.querySelector('.intro-prompt');
        const chromatic = this.container.querySelector('.intro-chromatic');

        // Hide bottom prompt immediately to avoid residual glow smear on dismiss.
        if (prompt) prompt.style.display = 'none';
        if (chromatic) chromatic.classList.add('fade-out-text');

        // Transition title to top as logo
        if (titleContainer) {
            this.menuWordmarkFlight = beginIntroMenuWordmarkHandoff(titleContainer, {
                getTarget: () => {
                    if (!document.body.classList.contains('start-modal-open')) return null;
                    this.updateMenuLogoLayout();
                    const desktop = titleContainer.querySelector('.intro-wordmark');
                    return desktop?.offsetWidth ? desktop : document.querySelector('.main-menu-logo img');
                },
                onGeometryChange: () => { this._titleBoundsSettled = false; this._titleStableCount = 0; },
            });
            titleContainer.classList.add('shrink-to-logo');
            this.scheduleMenuLogoLayoutUpdate();
        }

        // Lower the z-index so modal cards can appear on top
        if (this.container) {
            this.container.style.zIndex = '100';
            // Remove cursor pointer since we don't want clicks anymore
            this.container.style.cursor = 'default';
            this.container.style.pointerEvents = 'none';
        }

        this.threeRenderer?.setBackgroundMode?.(true);
        this.installWorldPointerListener();
        // Let the menu establish its real layout while the visible wordmark stays
        // in the handoff layer. Its flight owns the full move, including the landing.
        this.setRendererPhase(INTRO_PHASES.MENU_BG);
        if (chromatic) chromatic.style.display = 'none';
        this.onComplete?.();
        this.onComplete = null;
    }

    /**
     * Dismiss the intro animation completely
     */
    dismiss() {
        this.stopWordmarkHandoff?.();
        this.menuWordmarkFlight?.cancel();
        if (this.dismissPromise) {
            return this.dismissPromise;
        }

        // Allow dismissal even if not active anymore (or already parked: nothing left to fade)
        if (!this.container || this.parked) {
            return Promise.resolve();
        }

        this.clearPhaseTimers();
        this.isActive = false;
        this.isAnimating = false;
        this.hasCompleted = true;
        this.removeWorldPointerListener();

        // Remove event listeners if still attached
        if (this.container) {
            this.container.removeEventListener('click', this.boundHandlers.click);
            this.container.removeEventListener('touchstart', this.boundHandlers.touchstart);
        }
        window.removeEventListener('keydown', this.boundHandlers.keydown);
        window.removeEventListener('intro-loading-state', this.boundHandlers.loadingState);

        if (this.gamepadCheckInterval) {
            clearInterval(this.gamepadCheckInterval);
        }

        // Fade out
        if (this.container) {
            this.container.classList.add('fade-out');
        }

        this.dismissPromise = new Promise((resolve) => {
            // Park (or remove) after the fade
            setTimeout(() => {
                if (this.animationFrameId) {
                    cancelAnimationFrame(this.animationFrameId);
                    this.animationFrameId = null;
                }
                if (this.threeRenderer && this.container?.parentNode) {
                    this.parkRenderer();
                } else {
                    this.discardRenderer();
                }
                this.loadingPromise = null;
                this.smoothedAudioPulse = 0;

                // Resolve the promise if not already resolved
                if (this.onComplete) {
                    this.onComplete();
                    this.onComplete = null;
                }

                this.dismissPromise = null;
                resolve();
            }, 1000);
        });

        return this.dismissPromise;
    }

    /**
     * Keep the menu renderer, hidden and stopped, for the next return to the menu. Every return used
     * to build it again: a new GPU device, scene and pipelines, and a menu that came back on a cold
     * renderer (theme and rendering audit 2026-10: REND-02). showBackgroundOnly() revives the parked
     * container, as it already did for the one Odyssey hides on entry.
     */
    parkRenderer() {
        this.container.style.display = 'none';
        this.parked = true;
        // Its screen-sized buffers are most of what it holds; it keeps only the device and pipelines.
        this.threeRenderer?.setParked?.(true);
        this.teardownMenuLogoLayoutTracking();
    }

    /**
     * Destroy the renderer and remove its container, so the next showBackgroundOnly() builds afresh.
     */
    discardRenderer() {
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.threeRenderer) {
            this.threeRenderer.destroy();
            this.threeRenderer = null;
        }
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
        this.teardownMenuLogoLayoutTracking();
        this.container = null;
        this.loadingIndicator = null;
        this.parked = false;
    }

    /**
     * Skip the intro animation (for development/testing)
     */
    skip() {
        this.stopWordmarkHandoff?.();
        this.menuWordmarkFlight?.cancel();
        this.clearPhaseTimers();
        this.clearTitleRevealSafety();
        this.onInteractive = null;
        this.removeWorldPointerListener();
        this.isActive = false;
        if (this.container) {
            this.container.classList.add('hidden');
            this.container.removeEventListener('click', this.boundHandlers.click);
            this.container.removeEventListener('touchstart', this.boundHandlers.touchstart);
        }
        window.removeEventListener('keydown', this.boundHandlers.keydown);
        window.removeEventListener('intro-loading-state', this.boundHandlers.loadingState);
        if (this.gamepadCheckInterval) {
            clearInterval(this.gamepadCheckInterval);
            this.gamepadCheckInterval = null;
        }
        this.teardownMenuLogoLayoutTracking();

        // Cleanup Three.js
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.threeRenderer) {
            this.threeRenderer.destroy();
            this.threeRenderer = null;
        }

        this.hasCompleted = true;
        this.isAnimating = false;
        this.dismissPromise = null;
        if (this.onComplete) {
            this.onComplete();
            this.onComplete = null;
        }
    }

    /**
     * Reset the intro animation (for replay)
     */
    reset() {
        this.menuWordmarkFlight?.cancel();
        this.releaseMenuArrivalGuard?.();
        this.releaseMenuArrivalGuard = null;
        this.clearPhaseTimers();
        this.clearTitleRevealSafety();
        this.onInteractive = null;
        this.removeWorldPointerListener();
        this.hasCompleted = false;
        this.isActive = false;
        this.isAnimating = false;

        // Cleanup Three.js
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.threeRenderer) {
            this.threeRenderer.destroy();
            this.threeRenderer = null;
        }

        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
        this.teardownMenuLogoLayoutTracking();
        this.container = null;
        this.parked = false;
        this.loadingIndicator = null;
        this.loadingPromise = null;
        this.smoothedAudioPulse = 0;
        this.dismissPromise = null;
    }

    /**
     * True when the cinematic should be suppressed for motion comfort. Honors the
     * OS `prefers-reduced-motion`, mirroring the boot warp's own gate
     * (boot-warp-transition.js) so the whole boot behaves consistently.
     */
    _prefersReducedMotion() {
        return typeof window !== 'undefined'
            && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    }

    /**
     * The cinematic intro title has become the live menu logo again. Clear the
     * terminal `startup-intro-skipped` flag so the CSS keeps hiding the static
     * DOM `.main-menu-logo`. Without this, the skipped-intro CSS override keeps
     * the static logo visible while `showBackgroundOnly()` re-creates the
     * animated title, so the menu renders the "Serenity Blocks" header twice
     * (repro: skip the intro, enter Local Multiplayer, return to the menu).
     */
    _claimMenuLogoIdentity() {
        if (typeof document !== 'undefined') {
            document.body.classList.remove('startup-intro-skipped');
        }
    }

    /**
     * Show only the background animation with shrunken logo at top
     * (for returning to start modal from gameplay)
     */
    async showBackgroundOnly(soundManager = null) {
        // Reduced motion: never run the animated cinematic background. Keep the
        // static DOM menu logo as the identity (leave `startup-intro-skipped` set
        // so CSS shows it) and report the menu background as ready immediately so
        // callers awaiting waitForMenuBgReady() don't stall on the timeout.
        if (this._prefersReducedMotion()) {
            this.menuBgReady = true;
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('intro:menuBgReady', { detail: { reducedMotion: true } }));
            }
            return;
        }

        // A dismissal still fading would park or remove the container under the menu: let it finish.
        if (this.dismissPromise) await this.dismissPromise;
        // A parked renderer whose device (or WebGL context) was lost during play can't draw again.
        if (this.container && this.threeRenderer?.isLost?.()) this.discardRenderer();

        // If already showing, check if it's hidden (parked, or hidden by Odyssey) and revive it
        if (this.container && document.body.contains(this.container)) {
            if (this.container.style.display === 'none') {
                console.log('[IntroAnimation] Reviving hidden container');
                this.container.style.removeProperty('display');
                this.container.style.display = '';
                this.container.classList.remove('fade-out');
                if (this.parked) this.threeRenderer?.setParked?.(false);
                this.parked = false;
                this.setupMenuLogoLayoutTracking();

                // Ensure correct state for background only
                this.container.classList.add('background-only');
                this.container.classList.remove('warp-dismiss');
                this.container.style.zIndex = '100';
                this.container.style.pointerEvents = 'none';

                const titleContainer = this.container.querySelector('.intro-title-container');
                if (titleContainer) {
                    titleContainer.classList.add('shrink-to-logo');
                    this.scheduleMenuLogoLayoutUpdate();
                }
                this._claimMenuLogoIdentity();

                // Hide prompt/chromatic if they exist (cleanup from full intro)
                const prompt = this.container.querySelector('.intro-prompt');
                if (prompt) prompt.style.display = 'none';
                const chromatic = this.container.querySelector('.intro-chromatic');
                if (chromatic) chromatic.style.display = 'none';
                this.setLoadingState(false);

                // Ensure music
                this.ensureIntroMusic();
                this.isAnimating = true;
                this.threeRenderer?.setBackgroundMode?.(true);
                this.setRendererPhase(INTRO_PHASES.MENU_BG, true);
                this.startRenderLoop();
            }
            this.installWorldPointerListener();
            return;
        }

        if (soundManager) {
            this.setSoundManager(soundManager);
        }

        this.ensureIntroMusic();
        this.isActive = false; // Not active for interaction
        this.isAnimating = true; // Keep animating
        this.hasCompleted = true; // Mark as completed so show() won't work

        // Create container
        this.container = document.createElement('div');
        this.container.id = 'intro-animation';
        this.container.classList.add('background-only'); // Add class for background-only mode
        this.container.style.zIndex = '100';
        this.container.style.pointerEvents = 'none';

        // Create WebGL canvas for Three.js
        this.threeCanvas = document.createElement('canvas');
        this.threeCanvas.id = 'intro-webgl-canvas';
        this.threeCanvas.style.position = 'absolute';
        this.threeCanvas.style.top = '0';
        this.threeCanvas.style.left = '0';
        this.threeCanvas.style.width = '100%';
        this.threeCanvas.style.height = '100%';
        this.threeCanvas.style.zIndex = '0'; // Behind everything
        this.container.appendChild(this.threeCanvas);
        this.createStarfield();

        // Initialize renderer (WebGPU with WebGL fallback)
        await this.initRenderer(this.threeCanvas);
        this.markWorldPresence();
        this.threeRenderer?.setBackgroundMode?.(true);
        this.setRendererPhase(INTRO_PHASES.MENU_BG, true);

        // Start animation loop
        this.startRenderLoop();

        // Create title container with shrunken logo
        const titleContainer = document.createElement('div');
        titleContainer.className = 'intro-title-container shrink-to-logo';

        // Create title with individual letters
        const title = this.createAnimatedTitle();
        titleContainer.appendChild(title);

        // Add shimmer effect
        const shimmer = document.createElement('div');
        shimmer.className = 'intro-shimmer';
        titleContainer.appendChild(shimmer);

        this.container.appendChild(titleContainer);

        const warpOverlay = document.createElement('div');
        warpOverlay.className = 'intro-warp-overlay';
        this.container.appendChild(warpOverlay);

        this.loadingIndicator = document.createElement('div');
        this.loadingIndicator.className = 'intro-loading-indicator';
        this.loadingIndicator.textContent = 'LOADING ASSETS';
        this.loadingIndicator.style.display = 'none';
        this.container.appendChild(this.loadingIndicator);
        this.setLoadingState(false);

        // Add to DOM
        document.body.appendChild(this.container);
        this._claimMenuLogoIdentity();
        this.setupMenuLogoLayoutTracking();
        this.scheduleMenuLogoLayoutUpdate();
        this.syncTitleBounds(performance.now());
        this.installWorldPointerListener();

        // Trigger animations
        requestAnimationFrame(() => {
            this.container.classList.add('active');
        });
    }
}

// Create singleton instance
export const introAnimation = new IntroAnimation();
