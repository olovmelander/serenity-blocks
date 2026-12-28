import { DEMO_LEGACY_SIMULATION_CLOCK } from '../demo/DemoRecorder.js';
import { canWriteLegacySimulationResults } from './single-player-result-compatibility.js';
import { getOdysseyCampaignSummary } from '../odyssey/odyssey-campaign-summary.js';
import { odysseyCharmsUsed } from '../odyssey/odyssey-charm-use.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';

/** The goal belongs to this attempt, even while another orb's assets are loading. */
export function announceOdysseyGoal(session) {
    eventBus.emit(EVENTS.ODYSSEY_GOAL_COMPLETE, {
        levelId: session.levelId,
        metrics: session.hybridEngine?.getMetrics() || {},
    });
}

/**
 * An orb's end that throws (the save, the campaign summary, the results sheet) must not leave
 * the attempt retired under a frozen well with no sheet: it is logged and the journey goes
 * back to the map.
 */
export async function settleOdysseyLevelEnd(mode, ending) {
    try {
        return await ending;
    } catch (error) {
        console.error('[Odyssey] Ending the orb failed:', error);
        try {
            await mode.returnToBoard();
        } catch (returnError) {
            console.error('[Odyssey] Returning to the map failed:', returnError);
        }
        return undefined;
    }
}

/**
 * A Finish pressed mid-cascade waits for the cascade, then finishes. Retiring the attempt
 * fences its callbacks, so the cascade's waves added their score but not their cascades or
 * depth, and an orb's third star can need them.
 * @returns {boolean} whether the finish was put off
 */
export function deferFinishPastCascade(mode, session) {
    const { gameState } = session;
    if (!gameState.isProcessingPhysics || !gameState.latestPhysicsPromise) return false;
    if (!session.finishAfterCascade) {
        session.finishAfterCascade = Promise.resolve(gameState.latestPhysicsPromise)
            .catch(() => {})
            .then(() => {
                session.finishAfterCascade = null;
                if (mode._isLevelSessionActive(session)) mode._finishVictoryLap();
            });
    }
    return true;
}

/**
 * Work one retired attempt's clear out and save it. Nothing here presents anything, so a player
 * on their way out keeps the clear as well.
 * @returns {Object} the results the sheet shows
 */
async function saveOdysseyClear(mode, session, results) {
    const { gameState, hybridEngine, levelId } = session;
    const writesLegacyResults = canWriteLegacySimulationResults(session.simulationClock);

    // Calculate final metrics
    hybridEngine?.updateScore(session.duel?.score ?? (gameState.score || 0));
    const metrics = hybridEngine?.getMetrics() || {};
    const finalResults = {
        score: session.duel?.score ?? gameState.score,
        time: metrics.time,
        lines: metrics.lines,
        cascades: metrics.cascades,
        maxCascadeDepth: metrics.maxCascadeDepth,
        combo: metrics.maxCombo,
        quads: metrics.quads,
        rubbleCleared: metrics.rubbleCleared,
        // The bonus figures the outcome sheets show beside "Finish within 70 pieces" and
        // "No single-line clears"; the evaluator judged the bonuses on the same readings.
        piecesPlaced: metrics.piecesPlaced,
        singles: metrics.singles,
        ...(session.duel ? { duel: session.duel.getResult() } : {}),
        ...results,
    };

    // Calculate stars
    const stars = mode._calculateStars(finalResults, hybridEngine);
    finalResults.stars = stars;
    // The charms this attempt used: a fact on the results sheet, and the time board's exclusion.
    finalResults.charms = odysseyCharmsUsed(session);

    // Evaluate bonuses
    const bonuses = mode._evaluateBonuses(finalResults, hybridEngine);
    finalResults.bonuses = bonuses;

    if (writesLegacyResults) {
        // The campaign save and Steam boards do not yet carry a simulation
        // version. Unknown clocks fail closed alongside fixed60-v1.
        const wasComplete = getOdysseyCampaignSummary(mode.levelRegistry, mode.odysseyState).complete;
        // The sheets say what this clear did to the save: a first clear, a new best or a match.
        const before = mode.odysseyState.getLevelCompletion?.(levelId);
        const previousBestStars = before ? Number(before.stars) || 0 : null;
        const completion = mode.odysseyState.completeLevel(levelId, finalResults, {
            themeId: session.levelConfig?.theme?.primary,
        });
        finalResults.previousBestStars = previousBestStars;
        finalResults.bestStars = Number(completion?.stars ?? Math.max(stars, previousBestStars || 0));
        // What the clear left in the bag, for the ceremony, and which of them the journey had never
        // held: each of those is taught once, there.
        finalResults.charmsFound = completion?.charmsFound?.slice() || [];
        finalResults.charmsNew = completion?.charmsNew?.slice() || [];
        // Ownership is durable before any outcome view can celebrate it. The
        // exact attempt's authored theme stays authoritative through prefetch.
        const collection = mode.deps?.themeCollection;
        if (completion?.persisted === false && collection) {
            finalResults.themeUnlock = { persisted: false, failure: 'progress' };
        }
        if (completion?.persisted === true && collection) {
            try {
                const receipt = collection.awardCompletion({
                    levelId,
                    themeId: session.levelConfig?.theme?.primary,
                    odysseyState: mode.odysseyState,
                    progressPersisted: true,
                });
                if (receipt?.persisted === true && receipt.themeIds?.length) finalResults.themeUnlock = receipt;
                else if (receipt?.persisted === false) {
                    finalResults.themeUnlock = { persisted: false, failure: 'collection' };
                }
            } catch (error) {
                // Saved orb progress allows the collection to reconcile later.
                console.warn('[Odyssey] Theme collection could not be saved:', error);
                finalResults.themeUnlock = { persisted: false, failure: 'collection' };
            }
        }
        // A finished chapter opens a breathing world and the Sukha session that features it. Only
        // what this save opened is announced; a replayed orb opens nothing new.
        const breath = mode.deps?.breathCollection;
        if (completion?.persisted === true && breath) {
            try {
                const opened = breath.reconcile({ source: 'odyssey' });
                if (opened?.worlds?.length || opened?.sessions?.length) finalResults.breathUnlock = opened;
            } catch (error) {
                console.warn('[Odyssey] Breathing worlds could not be updated:', error);
            }
        }
        finalResults.campaignCompleted = !wasComplete
            && getOdysseyCampaignSummary(mode.levelRegistry, mode.odysseyState).complete;
        await mode._syncSteamStats(finalResults, session).catch((err) => {
            finalResults.recordPending = true;
            console.warn('[Odyssey] Local finish receipt pending:', err.message);
        });
    }

    return finalResults;
}

/**
 * Drain an attempt that is being stopped. A player who leaves a showcase lap for the main menu, or
 * closes the game, has met the goal: the clear is saved on the way out, with no sheet. (The pause
 * sheet's ways out end the orb as Finish does, ui/odyssey/odyssey-pause-actions.js.) The drain
 * comes first so a cascade's waves count, and a save that fails never holds up leaving.
 */
export async function drainAndBankOdysseyLap(mode, session) {
    const board = session?.gameState;
    const banking = board?.victoryLapActive && session.simulationClock === DEMO_LEGACY_SIMULATION_CLOCK;
    const elapsed = banking && mode.levelStartTime ? mode._elapsedLevelMs() : null;
    if (banking && board.isProcessingPhysics && board.latestPhysicsPromise) {
        session.closingCascade = {
            physics: board.latestPhysicsPromise,
            metrics: session.hybridEngine.buildWaveCallbacks(),
        };
    }
    try {
        await mode._drainLevelSession(session);
    } finally {
        if (session) session.closingCascade = null;
    }
    // Finish has already lowered the lap flag. Stop retires that same attempt again
    // and cancels its sheet, so claim its pending result here before any other exit.
    const pending = session?.pendingClear;
    if (!board?.victoryLapActive && !pending) return;
    session.pendingClear = null;
    board.victoryLapActive = false;
    try {
        if (elapsed !== null) session.hybridEngine.updateTime(elapsed / 1000);
        await saveOdysseyClear(mode, session, pending?.results ?? {});
    } catch (error) {
        console.error('[Odyssey] Could not save the clear on the way out:', error);
    }
}

/** Save one retired attempt before choosing the next step of the journey. */
export async function completeOdysseyLevel(mode, results) {
    // Prevent multiple completions
    const session = mode._activeLevelSession;
    if (mode.levelCompleting || !mode._isLevelSessionActive(session)) return;
    mode.levelCompleting = true;
    session.pendingClear = { results };
    if (session.simulationClock === DEMO_LEGACY_SIMULATION_CLOCK && mode.levelStartTime) {
        session.hybridEngine.updateTime(mode._elapsedLevelMs() / 1000);
    }
    // The loop that fed the HUD stops with the attempt: the goal's last reading goes out first,
    // so the counter the player watched reaches its goal. Cosmetic: it can never block the save.
    try {
        mode._showGoalReached?.(session);
    } catch (error) {
        console.warn('[Odyssey] The goal reading could not be shown:', error);
    }
    const { retirementGeneration } = mode._retireLevelSession(session);
    const writesLegacyResults = canWriteLegacySimulationResults(session.simulationClock);

    console.log(`[Odyssey] Level ${session.levelId} completed!`, results);
    // The well answers the goal while the attempt drains and saves beneath it. It is cosmetic:
    // a failure here can never block or delay the save.
    const flourish = new Promise((resolve) => { resolve(mode._celebrateGoalReached?.(session)); })
        .catch(() => {});
    await mode._drainLevelSession(session);
    if (!mode._isLevelSessionCurrent(session, retirementGeneration)) return;

    // A showcase announced the goal on lap entry. No-lap and duel wins first reach it here.
    if (!session.gameState.goalComplete) announceOdysseyGoal(session);
    session.pendingClear = null;
    const finalResults = await saveOdysseyClear(mode, session, results);
    if (!mode._isLevelSessionCurrent(session, retirementGeneration)) return;
    // The final missing clear can be any orb. Only the recorded completion can
    // change the words over the well, and only while this attempt still owns it.
    if (finalResults.campaignCompleted) {
        try {
            mode._markFinalGoal?.(session);
        } catch (error) {
            console.warn('[Odyssey] The final goal could not be shown.', error);
        }
    }
    // The world answers this clear when its gate opens back onto it (odyssey-world-return.js).
    // A first clear unveils the rail ahead there, and it stays this orb's first clear through
    // any Play again until the map has answered it.
    const clearedId = Number(session.levelId);
    mode._orbJustClearedFirst = session.isReplay !== true
        || (mode._orbJustCleared === clearedId && mode._orbJustClearedFirst === true);
    mode._orbJustCleared = clearedId;

    // The ceremony arrives through the showpiece's afterglow when the well played one.
    if (await flourish === true) finalResults.showpiece = true;
    if (!mode._isLevelSessionCurrent(session, retirementGeneration)) return;

    // Show results
    const choice = await mode._showLevelResults({
        ...finalResults,
        ...(!writesLegacyResults ? {
            simulationClock: session.simulationClock,
            unranked: true,
        } : {}),
    }, session);
    const releaseView = session.releaseFinaleView;
    session.releaseFinaleView = null;
    try {
        if (!mode._isLevelSessionCurrent(session, retirementGeneration)) return;
        if (choice?.choice === 'replay') {
            // Play again: the clear is banked above; the orb restarts in place under the retry
            // veil, and the sheet the choice came from leaves once the veil covers it.
            await mode._restartLevelInPlace(choice.sheet);
            return;
        }

        const nextLevel = mode._getJourneyFlowDestination(session);
        if (choice === 'next' && nextLevel) await mode._continueJourney(nextLevel);
        else {
            // The campaign's last orb, just finished: the map opens on the world's ending.
            const journeyEnding = finalResults.campaignCompleted === true && choice === 'map';
            await mode.returnToBoard({
                focusLevelId: choice?.focusLevelId ?? nextLevel?.id,
                ...(releaseView ? { onCovered: releaseView } : {}),
                ...(journeyEnding ? { journeyEnding: true } : {}),
            });
        }
    } finally {
        // A cancelled or replaced return might never reach the covered frame.
        releaseView?.();
    }
}
