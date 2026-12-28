/* eslint-disable no-await-in-loop, no-constant-condition */
import { performanceMonitor } from '../utils/performance-monitor.js';
import { markStartup } from './startup-debug.js';
import { setIdentArming } from './startup-ident-hold.js';

export const INTRO_RENDERER_READY_TIMEOUT_MS = 8000;
// How long the CSS fallback holds the ident for the intro's title to exist (waitForIntroTitle).
// A phone reaches the fallback while the intro is still fetching and starting its renderer; past
// this the ident fades out on its own rather than holding the boot.
export const INTRO_TITLE_READY_TIMEOUT_MS = 8000;
// Prewarm now waits for the GPU to actually EXECUTE the primed frames (see
// BootWarpTransition._prewarmInternal), so a cold Dawn/driver pipeline cache spends its
// real shader-compile time here — measured ~3s on a cold cache — instead of stalling the
// play loop. The budget is sized for that, not for the old "queue it and hope" prime.
export const BOOT_WARP_PREWARM_TIMEOUT_MS = 12000;
export const BOOT_WARP_MIN_VISIBLE_MS = 2000;
export const BOOT_WARP_DEFAULT_DURATION_MS = 3200;
// The existing wordmark moves into the title as the live background opens beneath it.
// The transparent aurora is a light accent throughout that same motion.
export const BOOT_WARP_REVEAL_PROGRESS = 0.02;
// Hold the aurora's opening until the ident begins its dissolve. A slow cadence gate
// must never let the reveal play out unseen behind the opaque cover.
export const BOOT_WARP_HOLD_PROGRESS = 0.03;
export const BOOT_WARP_FADE_PROGRESS = 0.94;
export const BOOT_WARP_TITLE_PROGRESS = 0.02;
export const BOOT_WARP_FADE_OUT_MS = 300;
export const BOOT_WARP_THEME_IDLE_STABLE_MS = 500;
export const BOOT_WARP_THEME_IDLE_POLL_MS = 100;
export const BOOT_WARP_THEME_IDLE_WARN_MS = 3000;
// Hard ceiling on the dynamic theme-idle wait. Real warms finish in a few seconds
// (heaviest observed ~10s total boot); the cap only exists so a stuck busy flag or a
// background-tab-throttled idle queue degrades to "warp runs a bit contended" instead
// of "studio ident forever". On expiry the caller proceeds — it does not skip the warp.
export const BOOT_WARP_THEME_IDLE_MAX_WAIT_MS = 45000;
// Bound the prewarm retry loop: retryable statuses are meant for transient stalls, but
// a DETERMINISTIC failure (same TSL codegen throw every attempt) must not retry forever.
export const BOOT_WARP_MAX_PREWARM_ATTEMPTS = 3;
export const BOOT_WARP_REQUIRED_TITLE_SAFETY_MS = 120000;
// Progress is advanced by RENDERED frames, and each frame's contribution is clamped to
// this. A frame-production stall (cold pipeline compile, background-tab throttle, another
// process grabbing the GPU) must never fast-forward the flight: with a wall clock, a 3s
// stall handed the ident straight to a mid-flight warp at progress ~0.48. 64ms ≈ 4 frames
// at 60Hz, so ordinary jitter still plays at true speed.
export const BOOT_WARP_MAX_FRAME_DELTA_MS = 64;
// A frame interval at or under this counts as a healthy cadence. Deliberately generous
// (12.5fps) — it is a stall detector, not a performance bar.
export const BOOT_WARP_HEALTHY_FRAME_DELTA_MS = 80;
// Consecutive healthy frames required before the ident may cross-dissolve to the warp.
// Each rAF callback proves the previous frame reached the compositor, so this is direct
// evidence the warp is actually animating on screen — never hand off into a frozen frame.
export const BOOT_WARP_HEALTHY_FRAMES_FOR_REVEAL = 3;
// Grace on that cadence gate. Hardware that simply runs slow (a sustained sub-12.5fps
// warp) would otherwise never satisfy the gate and would sit on the studio ident until the
// flight ran out. The gate exists to dodge a multi-second COMPILE stall, not to withhold the
// handoff from a slow machine, so after this long past the reveal point we hand over anyway
// — a janky warp beats an ident that overstays its welcome.
export const BOOT_WARP_CADENCE_GRACE_MS = 1500;
// Ceiling on the post-flight top-up used to satisfy the min-visible contract. Past the end
// of the flight there is no animation left, so every extra ms holds a DEAD final frame —
// which is what read as "it pauses just before the transition completes".
export const BOOT_WARP_MAX_FROZEN_TAIL_MS = 250;

function nowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}

function roundMs(value) {
    return Math.round(value * 10) / 10;
}

function getParam(params, key) {
    if (!params || typeof params.get !== 'function') {
        return null;
    }
    return params.get(key);
}

/**
 * Resolve the boot-warp play timings from URL params while preserving the visible
 * minimum. A short ?warpDur= is useful for repros, but it must not collapse the
 * production handoff into a half-second flash.
 *
 * @param {URLSearchParams} [params]
 * @returns {object}
 */
export function resolveBootWarpTiming(params = null) {
    const rawDuration = parseInt(getParam(params, 'warpDur') || '', 10);
    const requestedDurationMs = Number.isFinite(rawDuration) && rawDuration > 0
        ? rawDuration
        : null;
    const progressSpan = Math.max(0.01, BOOT_WARP_FADE_PROGRESS - BOOT_WARP_REVEAL_PROGRESS);
    const minDurationMs = Math.ceil(BOOT_WARP_MIN_VISIBLE_MS / progressSpan);
    const baseDurationMs = requestedDurationMs || BOOT_WARP_DEFAULT_DURATION_MS;
    const durationMs = Math.max(minDurationMs, baseDurationMs);

    return {
        durationMs,
        requestedDurationMs,
        minDurationMs,
        minVisibleMs: BOOT_WARP_MIN_VISIBLE_MS,
        revealProgress: BOOT_WARP_REVEAL_PROGRESS,
        fadeProgress: BOOT_WARP_FADE_PROGRESS,
        titleProgress: BOOT_WARP_TITLE_PROGRESS,
        fadeOutMs: BOOT_WARP_FADE_OUT_MS,
    };
}

/**
 * Play the committed WebGPU warp handoff with a hard visible-duration contract.
 * The shell and title begin their connected motion after a successful frame.
 * Input unlocks after the light accent clears and the visible minimum is met.
 *
 * @param {object} options
 * @returns {Promise<object>}
 */
export async function playBootWarpHandoff(options = {}) {
    const {
        warpTransition,
        urlParams = null,
        introAnimation = null,
        soundManager = null,
        dismissStartupShell = null,
        setTimeoutFn = setTimeout,
        clearTimeoutFn = clearTimeout,
        signal = null,
    } = options;
    const timing = resolveBootWarpTiming(urlParams);
    const startedAt = nowMs();

    if (!warpTransition || typeof warpTransition.play !== 'function') {
        return {
            status: 'missing-transition',
            shellDismissed: false,
            firstFrameRendered: false,
            visibleMs: 0,
            timing,
        };
    }

    let shellDismissed = false;
    let titleRevealed = false;
    let fadePromise = null;
    let visibleStartedAt = null;
    let minVisibleMarked = false;
    let latestProgress = 0;
    let warpAudioStarted = false;
    // When the flight first became eligible to hand over — the clock the cadence grace runs on.
    let revealReadyAt = null;

    const visibleMs = () => (visibleStartedAt === null ? 0 : Math.max(0, nowMs() - visibleStartedAt));
    const interruptedStatus = (playResult = {}) => ({
        ...playResult,
        status: 'startup-pipeline-aborted',
        shellDismissed,
        titleRevealed: false,
        firstFrameRendered: playResult.firstFrameRendered === true,
        visibleMs: roundMs(visibleMs()),
        durationMs: timing.durationMs,
        timing,
    });

    const markMinVisibleIfReady = () => {
        if (minVisibleMarked || visibleStartedAt === null || visibleMs() < timing.minVisibleMs) {
            return false;
        }

        minVisibleMarked = true;
        const elapsedVisibleMs = roundMs(visibleMs());
        markStartup('boot-warp:min-visible-met', {
            visibleMs: elapsedVisibleMs,
            minVisibleMs: timing.minVisibleMs,
        });
        return true;
    };

    const revealTitle = (source) => {
        if (titleRevealed) {
            return;
        }
        titleRevealed = true;
        markStartup('intro:title-reveal-request', { source });
        introAnimation?.revealTitle?.(source, {
            deferInteraction: true,
            connectDurationMs: timing.durationMs,
        });
    };

    const beginFade = () => {
        if (fadePromise) {
            return fadePromise;
        }
        fadePromise = typeof warpTransition.fadeOut === 'function'
            ? warpTransition.fadeOut(timing.fadeOutMs)
            : Promise.resolve();
        return fadePromise;
    };

    const maybeRelease = (source) => {
        if (!shellDismissed) {
            return;
        }
        markMinVisibleIfReady();
        if (visibleMs() < timing.minVisibleMs) {
            return;
        }
        if (latestProgress >= timing.fadeProgress) {
            beginFade();
        }
        if (latestProgress >= timing.titleProgress) {
            revealTitle(source);
        }
    };

    markStartup('boot-warp:handoff-start', {
        durationMs: timing.durationMs,
        minVisibleMs: timing.minVisibleMs,
        requestedDurationMs: timing.requestedDurationMs,
    });

    if (signal?.aborted) {
        return interruptedStatus();
    }

    // Settle the ident's glow before its wordmark moves into the live title.
    setIdentArming(true);

    let playResult;
    try {
        playResult = await warpTransition.play({
            durationMs: timing.durationMs,
            holdAtProgress: BOOT_WARP_HOLD_PROGRESS,
            isHeld: () => !shellDismissed && !signal?.aborted,
            onProgress: (progress, state = {}) => {
                if (signal?.aborted) return;
                latestProgress = progress;
                // The handoff needs three proofs: progress has started, a frame
                // was drawn (firstFrameRendered), and frames are actually reaching the screen
                // (cadenceHealthy). Without the last one the ident could cross-dissolve onto a
                // warp that was about to freeze for seconds on a cold pipeline compile.
                const readyToReveal = state.firstFrameRendered !== false
                    && progress >= timing.revealProgress;
                if (readyToReveal && revealReadyAt === null) {
                    revealReadyAt = nowMs();
                }
                const cadenceGraceExpired = revealReadyAt !== null
                    && (nowMs() - revealReadyAt) >= BOOT_WARP_CADENCE_GRACE_MS;
                if (!shellDismissed
                    && readyToReveal
                    && (state.cadenceHealthy !== false || cadenceGraceExpired)) {
                    if (state.cadenceHealthy === false) {
                        markStartup('boot-warp:reveal-cadence-grace-expired', {
                            progress,
                            waitedMs: roundMs(nowMs() - revealReadyAt),
                            frameDeltaMs: state.frameDeltaMs,
                        }, { level: 'warn' });
                    }
                    shellDismissed = true;
                    visibleStartedAt = nowMs();
                    // Measure the ident before its exit class starts moving the wordmark.
                    revealTitle('warp-progress');
                    markStartup('boot-warp:visible-start', {
                        progress,
                        durationMs: timing.durationMs,
                        firstFrameRendered: state.firstFrameRendered === true,
                    });
                    if (!warpAudioStarted) {
                        warpAudioStarted = true;
                        soundManager?.playLaunchSound?.('warp', { volume: 0.9 });
                    }
                    markStartup('startup-shell:dismiss-request', { reason: 'warp-handoff' });
                    dismissStartupShell?.('warp-handoff', { quick: true, durationMs: timing.durationMs });
                }
                maybeRelease('warp-progress');
            },
        });
    } finally {
        // No handoff happened (play failed, or ended before the reveal): the ident stays up for
        // the CSS fallback, with its loops back on.
        if (!shellDismissed) setIdentArming(false);
    }

    const normalizedResult = playResult || {
        status: 'unknown',
        firstFrameRendered: false,
        durationMs: timing.durationMs,
    };

    if (signal?.aborted) {
        return interruptedStatus(normalizedResult);
    }

    if (!shellDismissed) {
        const fallbackStatus = {
            ...normalizedResult,
            shellDismissed: false,
            titleRevealed: false,
            visibleMs: 0,
            timing,
        };
        markStartup('boot-warp:handoff-status', fallbackStatus, { level: 'warn' });
        return fallbackStatus;
    }

    // play() has resolved, so the flight is over and nothing is animating any more. A
    // top-up here holds a FROZEN final frame, so it is capped hard: on a correct reveal
    // (progress ~0.02-0.03) the visible span is already ~3.1s and the top-up is zero, and if
    // the reveal was late for any reason a short beat beats a dead multi-second hold.
    const remainingVisibleMs = timing.minVisibleMs - visibleMs();
    if (remainingVisibleMs > 0) {
        const topUpMs = Math.min(remainingVisibleMs, BOOT_WARP_MAX_FROZEN_TAIL_MS);
        if (remainingVisibleMs > topUpMs) {
            markStartup('boot-warp:min-visible-truncated', {
                requestedMs: roundMs(remainingVisibleMs),
                appliedMs: topUpMs,
                visibleMs: roundMs(visibleMs()),
                minVisibleMs: timing.minVisibleMs,
            }, { level: 'warn' });
        }
        const completed = await waitMsOrAbort(
            topUpMs,
            setTimeoutFn,
            clearTimeoutFn,
            signal,
        );
        if (!completed) {
            return interruptedStatus(normalizedResult);
        }
    }

    markMinVisibleIfReady();
    beginFade();
    revealTitle('warp-progress');
    await fadePromise;
    if (!signal?.aborted) introAnimation?.enableInteraction?.();

    const elapsedVisibleMs = roundMs(visibleMs());
    performanceMonitor.recordEvent('startup_boot_warp_visible_ms', {
        visibleMs: elapsedVisibleMs,
        minVisibleMs: timing.minVisibleMs,
        durationMs: timing.durationMs,
        status: normalizedResult.status,
    });
    markStartup('boot-warp:visible-duration', {
        visibleMs: elapsedVisibleMs,
        minVisibleMs: timing.minVisibleMs,
        durationMs: timing.durationMs,
    });

    const handoffStatus = {
        ...normalizedResult,
        status: normalizedResult.status || 'complete',
        shellDismissed: true,
        titleRevealed,
        firstFrameRendered: normalizedResult.firstFrameRendered === true,
        visibleMs: elapsedVisibleMs,
        durationMs: timing.durationMs,
        totalHandoffMs: roundMs(nowMs() - startedAt),
        timing,
    };
    markStartup('boot-warp:handoff-status', handoffStatus);
    markStartup('boot-warp:handoff-complete', handoffStatus);
    return handoffStatus;
}

export function getStartupThemeBusyState(theme) {
    if (!theme) {
        return {
            busy: false,
            theme: null,
            reasons: [],
        };
    }

    const hasOwn = (prop) => Object.prototype.hasOwnProperty.call(theme, prop);
    const hasBuildingLoadSignal = Boolean(theme.buildingLoadPromise)
        || theme.buildingLoadInProgress === true
        || hasOwn('buildingLoadComplete');
    const hasBackgroundLoadSignal = Boolean(theme.backgroundLoadPromise)
        || theme.backgroundLoadInProgress === true
        || hasOwn('backgroundLoadComplete');
    const hasDeferredMaterialLoadSignal = Boolean(theme.deferredMaterialLoadPromise)
        || theme.deferredMaterialLoadInProgress === true
        || hasOwn('deferredMaterialLoadComplete');
    const reasons = [];
    if (theme.buildingLoadInProgress === true) reasons.push('building-load');
    if (theme.backgroundLoadInProgress === true) reasons.push('background-load');
    if (theme.deferredMaterialLoadInProgress === true) reasons.push('deferred-material-load');
    if (theme.isPrewarming === true) reasons.push('shader-prewarm');
    if (theme.isCreatingScene === true) reasons.push('scene-creation');
    if (theme.buildingLoadPromise && theme.buildingLoadComplete !== true) {
        reasons.push('building-load-promise');
    }
    if (theme.backgroundLoadPromise && theme.backgroundLoadComplete !== true) {
        reasons.push('background-load-promise');
    }
    if (theme.deferredMaterialLoadPromise && theme.deferredMaterialLoadComplete !== true) {
        reasons.push('deferred-material-load-promise');
    }
    if (theme.prewarmPromise && theme.isPrewarming !== false) {
        reasons.push('shader-prewarm-promise');
    }
    // Render pipelines still compiling on Dawn's workers (rendering/async-render-pipelines.js).
    if (Number(theme.asyncPipelinesInFlight) > 0) reasons.push('async-pipelines');

    return {
        busy: reasons.length > 0,
        theme: theme.name || theme.id || null,
        reasons,
        buildingLoadInProgress: theme.buildingLoadInProgress === true,
        buildingLoadComplete: hasBuildingLoadSignal ? theme.buildingLoadComplete === true : true,
        backgroundLoadInProgress: theme.backgroundLoadInProgress === true,
        backgroundLoadComplete: hasBackgroundLoadSignal ? theme.backgroundLoadComplete === true : true,
        deferredMaterialLoadInProgress: theme.deferredMaterialLoadInProgress === true,
        deferredMaterialLoadComplete: hasDeferredMaterialLoadSignal
            ? theme.deferredMaterialLoadComplete === true
            : true,
        isPrewarming: theme.isPrewarming === true,
        isCreatingScene: theme.isCreatingScene === true,
    };
}

function waitMs(ms, setTimeoutFn = setTimeout) {
    return new Promise((resolve) => {
        setTimeoutFn(resolve, ms);
    });
}

function waitMsOrAbort(ms, setTimeoutFn, clearTimeoutFn, signal) {
    if (!signal) return waitMs(ms, setTimeoutFn).then(() => true);
    if (signal.aborted) return Promise.resolve(false);

    return new Promise((resolve) => {
        let timerId = null;
        let onAbort = null;
        let settled = false;
        const finish = (completed) => {
            if (settled) return;
            settled = true;
            signal.removeEventListener('abort', onAbort);
            if (!completed && timerId !== null) clearTimeoutFn(timerId);
            resolve(completed);
        };
        onAbort = () => finish(false);
        signal.addEventListener('abort', onAbort, { once: true });
        timerId = setTimeoutFn(() => finish(true), ms);
    });
}

const CONTENT_LOAD_REASONS = new Set([
    'building-load',
    'background-load',
    'deferred-material-load',
    'scene-creation',
    'building-load-promise',
    'background-load-promise',
    'deferred-material-load-promise',
]);

/**
 * Wait (bounded) until a theme's own content loads are done — its streamed buildings,
 * background and deferred materials; not its shader prewarm or pipelines in flight. A loading
 * surface that lifts before them reveals a half-built scene even when every pipeline requested
 * so far has landed.
 * @param {() => object|null} getTheme
 * @param {{ maxWaitMs?: number, pollMs?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<boolean>} true when the loads finished within the budget
 */
export async function waitForThemeContentLoaded(getTheme, { maxWaitMs = 6000, pollMs = 100, signal } = {}) {
    const startedAt = nowMs();
    for (;;) {
        if (signal?.aborted) return false;
        const { reasons } = getStartupThemeBusyState(typeof getTheme === 'function' ? getTheme() : null);
        if (!reasons.some((reason) => CONTENT_LOAD_REASONS.has(reason))) return true;
        if (nowMs() - startedAt >= maxWaitMs) return false;
        await waitMsOrAbort(pollMs, setTimeout, clearTimeout, signal);
    }
}

/**
 * Wait until the currently warmed startup theme has stopped doing deferred work.
 * This is intentionally dynamic: heavy themes can keep the studio ident visible
 * longer, while light themes pass through almost immediately.
 *
 * @param {() => object|null} getTheme
 * @param {object} [options]
 * @param {number} [options.pollMs]
 * @param {number} [options.stableMs]
 * @param {number} [options.warnEveryMs]
 * @param {(event: string, state: object) => void} [options.onProgress]
 * @param {typeof setTimeout} [options.setTimeoutFn]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<object>}
 */
export async function waitForStartupThemeIdle(getTheme, options = {}) {
    const pollMs = Math.max(16, options.pollMs ?? BOOT_WARP_THEME_IDLE_POLL_MS);
    const stableMs = Math.max(0, options.stableMs ?? BOOT_WARP_THEME_IDLE_STABLE_MS);
    const warnEveryMs = Math.max(250, options.warnEveryMs ?? BOOT_WARP_THEME_IDLE_WARN_MS);
    const maxWaitMs = Math.max(1000, options.maxWaitMs ?? BOOT_WARP_THEME_IDLE_MAX_WAIT_MS);
    const setTimeoutFn = options.setTimeoutFn || setTimeout;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
    const startedAt = nowMs();
    let idleSince = null;
    let lastReasonsKey = '';
    let lastWarnAt = startedAt;

    while (true) {
        const theme = typeof getTheme === 'function' ? getTheme() : null;
        const state = {
            ...getStartupThemeBusyState(theme),
            waitMs: Math.round(nowMs() - startedAt),
            stableForMs: idleSince === null ? 0 : Math.round(nowMs() - idleSince),
        };

        if (options.signal?.aborted) {
            const finalState = { ...state, aborted: true };
            onProgress?.('aborted', finalState);
            return finalState;
        }

        // Hard ceiling: never let a stuck busy flag hold the boot hostage. Proceeding
        // (slightly contended) is strictly better than an ident that never dismisses.
        if (state.waitMs >= maxWaitMs) {
            const finalState = { ...state, timedOut: true };
            onProgress?.('idle-timeout', finalState);
            return finalState;
        }
        const reasonsKey = state.reasons.join(',');

        if (reasonsKey !== lastReasonsKey) {
            lastReasonsKey = reasonsKey;
            onProgress?.(state.busy ? 'busy-change' : 'idle-change', state);
        }

        if (!state.busy) {
            if (idleSince === null) {
                idleSince = nowMs();
                onProgress?.('idle-start', {
                    ...state,
                    stableForMs: 0,
                });
            }

            const stableForMs = nowMs() - idleSince;
            if (stableForMs >= stableMs) {
                const finalState = {
                    ...state,
                    waitMs: Math.round(nowMs() - startedAt),
                    stableForMs: Math.round(stableForMs),
                };
                onProgress?.('idle-ready', finalState);
                return finalState;
            }
        } else {
            idleSince = null;
            const currentTime = nowMs();
            if (currentTime - lastWarnAt >= warnEveryMs) {
                lastWarnAt = currentTime;
                onProgress?.('still-busy', state);
            }
        }

        await waitMs(pollMs, setTimeoutFn);
    }
}

/**
 * Wait for the intro renderer readiness gate without letting a stalled WebGPU
 * init make the boot warp create its own device from stale information.
 *
 * @param {object} introAnimation
 * @param {object} [options]
 * @param {number} [options.timeoutMs]
 * @param {typeof setTimeout} [options.setTimeoutFn]
 * @param {typeof clearTimeout} [options.clearTimeoutFn]
 * @returns {Promise<{canAttemptWarp: boolean, reason: string}>}
 */
export async function waitForIntroRendererDecision(introAnimation, options = {}) {
    const timeoutMs = options.timeoutMs ?? INTRO_RENDERER_READY_TIMEOUT_MS;
    const setTimeoutFn = options.setTimeoutFn || setTimeout;
    const clearTimeoutFn = options.clearTimeoutFn || clearTimeout;
    const rendererReady = introAnimation?.rendererReady;

    if (!rendererReady || typeof rendererReady.then !== 'function') {
        return { canAttemptWarp: true, reason: 'intro-renderer-ready-missing' };
    }

    let timerId = null;
    const settled = await Promise.race([
        Promise.resolve(rendererReady).then(() => true, () => true),
        new Promise((resolve) => {
            timerId = setTimeoutFn(() => resolve(false), timeoutMs);
        }),
    ]);

    if (timerId !== null) {
        clearTimeoutFn(timerId);
    }

    if (!settled) {
        return { canAttemptWarp: false, reason: 'intro-renderer-timeout' };
    }

    // navigator.gpu can be exposed on a phone while its adapter/device is
    // unavailable. Once the intro has fallen back, retrying the same GPU-only
    // transition holds the ident until the startup watchdog skips the intro.
    if (typeof introAnimation?.getWebGPUDevice === 'function'
        && !introAnimation.getWebGPUDevice()) {
        return { canAttemptWarp: false, reason: 'intro-webgpu-unavailable' };
    }

    return { canAttemptWarp: true, reason: 'intro-renderer-settled' };
}

/**
 * Wait (bounded) for the intro's title to be in the document, so the loading wordmark has a
 * title to travel into. An intro without the gate (older callers, test doubles) counts as ready.
 *
 * @param {object} introAnimation
 * @param {{ timeoutMs?: number, setTimeoutFn?: Function, clearTimeoutFn?: Function }} [options]
 * @returns {Promise<boolean>} false when the wait ran out
 */
export async function waitForIntroTitle(introAnimation, options = {}) {
    const titleReady = introAnimation?.titleReady;
    if (!titleReady || typeof titleReady.then !== 'function') return true;
    const timeoutMs = options.timeoutMs ?? INTRO_TITLE_READY_TIMEOUT_MS;
    const setTimeoutFn = options.setTimeoutFn || setTimeout;
    const clearTimeoutFn = options.clearTimeoutFn || clearTimeout;

    let timerId = null;
    const ready = await Promise.race([
        Promise.resolve(titleReady).then(() => true, () => true),
        new Promise((resolve) => {
            timerId = setTimeoutFn(() => resolve(false), timeoutMs);
        }),
    ]);
    if (timerId !== null) clearTimeoutFn(timerId);
    return ready;
}
