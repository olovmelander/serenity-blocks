import { answerOrbFinished, lightRailAhead } from '../../rendering/odyssey/odyssey-flow-answers.js';
import { JourneyReturnTransition } from '../../rendering/transitions/JourneyReturnTransition.js';
import { prefersOdysseyReducedMotion } from '../../core/game-modes/odyssey-physics-callbacks.js';
import { waitForSteadyFrames } from './odyssey-cover-paint.js';
import { wearOdysseyChapterInView } from './odyssey-chapter-look.js';
import { presentOdysseyJourneyEnding } from './odyssey-journey-ending.js';
import { isOdysseyScenicJourney } from './odyssey-world-interlude.js';

export { isOdysseyScenicJourney, isOdysseyWorldInterlude } from './odyssey-world-interlude.js';

/** Return presentation stays in UI; the mode retains simulation/session ownership. */
export async function returnToOdysseyWorld(mode, returnOptions = {}) {
    // The journey's ending (odyssey-journey-ending.js) opens on the end of the rail, not on the
    // last orb's close-up: the eye rests there in follow mode and the world plays its ending.
    const options = returnOptions.journeyEnding ? { ...returnOptions, settlePath: true } : returnOptions;
    console.log('[Odyssey] Returning to board view...');
    mode._perfMark('odyssey-return-start');
    const operation = {};
    mode._boardReturnOperation = operation;
    const journeyOwner = options.preserveJourneyFlow === mode._journeyFlowOperation
        ? options.preserveJourneyFlow : null;
    const scenicOwner = options.scenicJourney ? journeyOwner : null;
    mode._scenicJourneyOperation = scenicOwner;
    const ownsReturn = () => mode._boardReturnOperation === operation;
    const isCurrent = () => ownsReturn()
        && (!journeyOwner || (journeyOwner === mode._journeyFlowOperation && !journeyOwner.cancelled))
        && (!scenicOwner || isOdysseyScenicJourney(mode));
    // A journey that rides on from here keeps the map locked and its button away.
    const ridesOn = () => Boolean(options.preserveJourneyFlow)
        && options.preserveJourneyFlow === mode._journeyFlowOperation;
    if (scenicOwner) {
        mode._lockOdysseyBoardForLaunch();
        mode._setBoardOverlaySuppressed(true);
    }
    const completedLevelId = options.focusLevelId ?? mode.currentLevelId;
    const completedLevelConfig = mode.currentLevelConfig;
    // The parked map still knows the frontier before the clear. Once
    // resumed, the save has already moved it to the next unlocked orb.
    const previousFrontier = mode.boardController?.nodeManager?.frontierLevelId;
    const departureAnchor = mode._resolveJourneyReturnDepartureAnchor();
    const palette = mode._buildJourneyEntryPalette(completedLevelConfig, { returning: true });
    const timings = mode._buildJourneyReturnTimings(completedLevelConfig);
    const qualityPreset = window.settings?.effectQuality || 'High';
    const reducedMotion = prefersOdysseyReducedMotion(mode, mode.deps.settingsManager?.get?.() || {});
    const session = mode._retireLevelSession();
    const retirementGeneration = session?.retirementGeneration;
    if (session?.gameState?.latestPhysicsPromise) {
        await mode._drainLevelSession(session);
    }
    if (!isCurrent() || (session && !mode._isLevelSessionCurrent(session, retirementGeneration))) return false;

    mode.entryPhase = 'idle';
    mode.themeRevealToken += 1;
    mode.pendingThemeFullReadyPromise = null;
    mode._clearNeutralThemeFallbackBackdrop({ immediate: true });
    mode._clearLevelThemePrefetchTimer();
    mode._clearGameplayRevealState();
    mode._clearLevelStartCue({ resolveValue: false });
    mode._clearBoardReturnFallbackVeil({ immediate: true });

    if (!mode.journeyReturnTransition) {
        mode.journeyReturnTransition = new JourneyReturnTransition();
    }

    const transitionResult = await mode.journeyReturnTransition.play({
        departureAnchor,
        arrivalAnchor: {
            x: 0.5, y: 0.5, radius: 0.14, onScreen: true,
        },
        // The world's camera settles on the finished orb as its gate opens: keep the gate on it.
        trackArrivalAnchor: Number.isFinite(completedLevelId)
            ? () => mode._resolveJourneyReturnArrivalAnchor(completedLevelId) : null,
        palette,
        timings,
        qualityPreset,
        // A journey's own overlay answers Escape (Map); a plain return has no other owner.
        captureEscape: !journeyOwner,
        reducedMotion,
        callbacks: {
            onBlackoutReached: async () => {
                if (!isCurrent()) return false;
                mode._hideGameplaySurfaceForBoardReturn();
                options.onCovered?.();
                mode.deps?.themeManager?.suspendThemes?.();
                // A cleared orb's theme is not the one entered next: it is let go once the map
                // rests (odyssey-resting-device.js), not under the next orb's gate, and not
                // under this one, whose passage is streaming too. An orb left unfinished keeps
                // its theme for a quick way back in.
                if (Number.isFinite(mode._orbJustCleared)) {
                    mode._restingDevice?.clearedOrbLeft(mode.deps?.themeManager?.getSuspendedTheme?.());
                    mode._pickedThemeBuild?.orbCleared(mode._orbJustCleared); // and it is not built again
                }

                await mode.onStop(options);
                if (!isCurrent()) return false;

                mode.currentLevelId = null;
                mode.currentLevelConfig = null;
                mode.gameState = null;
                mode.isInBoardView = true;

                if (!scenicOwner) await mode._applyBoardAudioPolicy({ restoreTrack: true });
                if (!isCurrent()) return false;
                // A new tier or antialiasing chosen while the orb played shows only on a new build
                // (OdysseyBoardController.needsQualityRebuild): make it here, under the shut gate,
                // framed on the orb just played, as ?odysseyKeepBoard=0 rebuilds on every return.
                const rebuild = Boolean(mode.boardController?.needsQualityRebuild?.());
                if (rebuild) mode._disposeOdysseyBoard();
                // The map's header and the rail wear its chapter again now: with the overlay still
                // out of the page its header comes up in the chapter's night, and the rail's tray
                // turns here, not on a frame of the gate's opening.
                wearOdysseyChapterInView(mode);
                const shown = await mode._showBoardView({
                    showLoadingOverlay: false,
                    minOverlayDisplayMs: 0,
                    focusLevelId: options.settlePath ? null : completedLevelId,
                    keepBoardLocked: true,
                    ...(rebuild && !options.settlePath ? { seatOnFocus: true } : {}),
                });
                if (shown === false || !isCurrent()) return false;
                if (options.settlePath && Number.isFinite(completedLevelId)) {
                    const settled = await mode.boardController?.travelToLevel?.(completedLevelId, {
                        pathTravel: true,
                        focus: false,
                        travelDuration: 0,
                        isCurrent,
                    });
                    if (settled === false || !isCurrent()) return false;
                    mode.selectedLevelId = completedLevelId;
                }
                if (await options.onWorldReady?.() === false || !isCurrent()) return false;
                wearOdysseyChapterInView(mode); // a rebuilt map, or one that settled across a seam
                // The map's own button comes back under the gate too (the gate covers the rail and
                // takes the pointer until it opens): the header makes room for it, and laid out
                // here that is not a second layout and raster of the header on the first open frame.
                if (!ridesOn()) mode.setOdysseyNavigatorButtonVisible(true);
                // The world opens the frame after this resolves. Let the resumed map draw and the
                // map's overlay paint while the gate is still shut (it draws in a worker and keeps
                // moving), and wait until the frames come evenly again, so none of it lands on
                // the frames the world opens on (0.1 s at 240 Hz, measured 2026-12-09).
                await waitForSteadyFrames();
                if (!isCurrent()) return false;
                // Phase 0 metric: how long the board took to become ready on return.
                // Parked (kept-alive) = a few hundred ms; full rebuild = ~3.5-4.2s.
                mode._perfMeasure('odyssey-return-board-ready', 'odyssey-return-start');

                return {
                    arrivalAnchor: mode._resolveJourneyReturnArrivalAnchor(completedLevelId),
                };
            },
            onRevealStart: async () => {
                if (!isCurrent()) return false;
                if (!ridesOn()) {
                    mode._unlockOdysseyBoardAfterLaunchAttempt();
                    mode.setOdysseyNavigatorButtonVisible(true);
                }
                // The world answers the orb just cleared as its gate opens: the stars land on
                // it and the rail lights up toward the next (odyssey-flow-answers.js).
                const cleared = mode._orbJustCleared;
                const firstClear = mode._orbJustClearedFirst === true;
                mode._orbJustCleared = null;
                mode._orbJustClearedFirst = false;
                if (Number.isFinite(cleared)) {
                    const next = mode.levelRegistry?.getNextLevel?.(cleared);
                    const nextId = next && mode.odysseyState?.isLevelUnlocked?.(next.id) ? next.id : null;
                    // A replay leaves the rail as it was, unless it was played straight after this
                    // orb's first clear (Play again): the map has not yet shown what that opened.
                    const unveiling = nextId != null && previousFrontier === cleared
                        && (firstClear || !session?.isReplay)
                        && mode.boardController?.nodeManager?.frontierLevelId === nextId;
                    answerOrbFinished(mode.boardController, {
                        finishedId: cleared,
                        nextId,
                        ripple: !journeyOwner && !unveiling,
                        reducedMotion,
                    });
                    if (unveiling) {
                        // Arm the dark stretch before the first view through the glass.
                        // Let the stars land, then light it without holding the camera.
                        const started = lightRailAhead(mode.boardController, {
                            fromId: cleared,
                            toId: nextId,
                            ride: journeyOwner && (scenicOwner ? 'orb' : 'chapter'),
                            unveiling: true,
                            reducedMotion,
                        });
                        if (journeyOwner) journeyOwner.railStarted = started;
                    }
                }
                return true;
            },
            onComplete: async () => {
                if (!isCurrent()) return;
                mode.entryPhase = 'idle';
                mode._clearBoardReturnFallbackVeil({ immediate: true });
                if (!scenicOwner) mode._restoreInputs();
            },
            onAbort: async (abortResult) => {
                if (!isCurrent()) return;
                console.warn(
                    '[Odyssey] Journey return aborted:',
                    abortResult?.reason || 'unknown',
                    abortResult?.error || '',
                );
                mode.entryPhase = 'idle';
                // Fallback intentionally ends the journey in onStop. Its map
                // recovery remains owned by this return until exit/replacement.
                await mode._fallbackToBoardAfterReturnAbort(completedLevelId, ownsReturn);
                if (ownsReturn()) mode._restoreInputs();
            },
        },
    });

    const succeeded = isCurrent() && !!transitionResult?.success;
    if (succeeded && options.journeyEnding && mode.isInBoardView) presentOdysseyJourneyEnding(mode, completedLevelId);
    if (mode._boardReturnOperation === operation) mode._boardReturnOperation = null;
    return succeeded;
}
