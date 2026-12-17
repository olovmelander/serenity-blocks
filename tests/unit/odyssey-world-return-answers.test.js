/**
 * Coming back out of an orb (src/ui/odyssey/odyssey-world-return.js): the passage back is the
 * same visit seen from the other side, and as the world's gate opens the world answers the orb
 * just cleared (its stars land, the rail lights up toward the next orb).
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { returnToOdysseyWorld } from '../../src/ui/odyssey/odyssey-world-return.js';

/** What the theme manager holds paused after the return suspends it. */
const PAUSED_THEME = { name: 'moonlit-greenhouse' };

/** A mode with just what the return touches; its transition plays straight through. */
function createMode({ cleared = null, nextUnlocked = true, reducedMotion = false } = {}) {
    const played = [];
    const mode = {
        isActive: true,
        currentLevelId: 14,
        currentLevelConfig: { id: 14, chapter: 3, theme: { primary: 'moonlit-greenhouse' } },
        themeRevealToken: 0,
        _orbJustCleared: cleared,
        _journeyFlowOperation: null,
        deps: {
            settingsManager: { get: () => ({ reducedMotion }) },
            themeManager: { suspendThemes: vi.fn(), getSuspendedTheme: vi.fn(() => PAUSED_THEME) },
        },
        _restingDevice: { clearedOrbLeft: vi.fn() },
        _pickedThemeBuild: { orbCleared: vi.fn() },
        levelRegistry: { getNextLevel: vi.fn((id) => ({ id: id + 1 })) },
        odysseyState: { isLevelUnlocked: vi.fn(() => nextUnlocked) },
        boardController: {
            needsQualityRebuild: () => false,
            nodeManager: {
                landStars: vi.fn(),
                pulseNode: vi.fn(),
                getNodePathPosition: (id) => 0.1 + id * 0.01,
            },
            pathRenderer: { pathCurve: { getLength: () => 2500 }, playRipple: vi.fn(() => true) },
        },
        journeyReturnTransition: {
            play: vi.fn(async (config) => {
                played.push(config);
                await config.callbacks.onBlackoutReached();
                await config.callbacks.onRevealStart();
                await config.callbacks.onComplete();
                return { success: true };
            }),
        },
        _buildJourneyEntryPalette: vi.fn(() => ({ primary: '#123456', look: { kind: 'petals', seed: 7 } })),
        _buildJourneyReturnTimings: vi.fn(() => ({})),
        _resolveJourneyReturnDepartureAnchor: vi.fn(() => ({ x: 0.5, y: 0.5, radius: 0.2 })),
        _resolveJourneyReturnArrivalAnchor: vi.fn(() => ({
            x: 0.6, y: 0.4, radius: 0.1, onScreen: true,
        })),
        _retireLevelSession: vi.fn(() => null),
        _showBoardView: vi.fn(async () => true),
        onStop: vi.fn(async () => {}),
        _applyBoardAudioPolicy: vi.fn(async () => {}),
    };
    ['_perfMark', '_perfMeasure', '_lockOdysseyBoardForLaunch', '_setBoardOverlaySuppressed',
        '_clearNeutralThemeFallbackBackdrop', '_clearLevelThemePrefetchTimer', '_clearGameplayRevealState',
        '_clearLevelStartCue', '_clearBoardReturnFallbackVeil', '_hideGameplaySurfaceForBoardReturn',
        '_unlockOdysseyBoardAfterLaunchAttempt', 'setOdysseyNavigatorButtonVisible', '_restoreInputs',
        '_disposeOdysseyBoard'].forEach((name) => { mode[name] = vi.fn(); });
    return { mode, played };
}

describe('coming back out of an orb', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { settings: { effectQuality: 'High' }, matchMedia: () => ({ matches: false }) });
        vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(callback, 0));
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('asks for the passage of the same visit seen from the other side', async () => {
        const { mode, played } = createMode();
        expect(await returnToOdysseyWorld(mode)).toBe(true);
        expect(mode._buildJourneyEntryPalette).toHaveBeenCalledWith(mode._buildJourneyEntryPalette.mock.calls[0][0], { returning: true });
        expect(mode._buildJourneyEntryPalette.mock.calls[0][0]).toMatchObject({ id: 14, chapter: 3 });
        // The look rides with the palette into the transition.
        expect(played[0].palette.look).toEqual({ kind: 'petals', seed: 7 });
    });

    it('hands a cleared orb\'s paused theme to the resting map, to let go there and not under a gate', async () => {
        const { mode } = createMode({ cleared: 14 });
        await returnToOdysseyWorld(mode);
        const { suspendThemes, getSuspendedTheme } = mode.deps.themeManager;
        const { clearedOrbLeft } = mode._restingDevice;
        expect(clearedOrbLeft).toHaveBeenCalledOnce();
        expect(clearedOrbLeft).toHaveBeenCalledWith(PAUSED_THEME);
        // Read once the theme is suspended: before that it is the running theme, not a held one.
        expect(suspendThemes.mock.invocationCallOrder[0]).toBeLessThan(getSuspendedTheme.mock.invocationCallOrder[0]);
    });

    it('keeps the theme of an orb left unfinished, for a quick way back in', async () => {
        const { mode } = createMode();
        await returnToOdysseyWorld(mode);
        expect(mode.deps.themeManager.suspendThemes).toHaveBeenCalledOnce();
        expect(mode._restingDevice.clearedOrbLeft).not.toHaveBeenCalled();
        expect(mode._pickedThemeBuild.orbCleared).not.toHaveBeenCalled();
    });

    it('tells the map\'s theme builder which orb was cleared, so its theme is not built again', async () => {
        const { mode } = createMode({ cleared: 14 });
        await returnToOdysseyWorld(mode);
        expect(mode._pickedThemeBuild.orbCleared).toHaveBeenCalledOnce();
        expect(mode._pickedThemeBuild.orbCleared).toHaveBeenCalledWith(14);
    });

    it('comes back without a keeper on the map (both pieces of its work rolled back)', async () => {
        const { mode } = createMode({ cleared: 14 });
        mode._restingDevice = null;
        mode._pickedThemeBuild = null;
        expect(await returnToOdysseyWorld(mode)).toBe(true);
    });

    it('lands the stars on the orb just cleared and lights the rail to the next, once', async () => {
        const { mode } = createMode({ cleared: 14 });
        await returnToOdysseyWorld(mode);
        const { nodeManager, pathRenderer } = mode.boardController;
        expect(nodeManager.landStars).toHaveBeenCalledWith(14);
        expect(nodeManager.pulseNode).toHaveBeenCalledWith(14, 760);
        expect(pathRenderer.playRipple).toHaveBeenCalledOnce();
        expect(pathRenderer.playRipple.mock.calls[0][0].from).toBeCloseTo(0.24);
        expect(pathRenderer.playRipple.mock.calls[0][0].to).toBeCloseTo(0.25);
        // Answered: the next return (a retry backed out of, say) lands nothing.
        expect(mode._orbJustCleared).toBeNull();
        nodeManager.landStars.mockClear();
        mode.currentLevelId = 14;
        mode.currentLevelConfig = { id: 14, chapter: 3 };
        await returnToOdysseyWorld(mode);
        expect(nodeManager.landStars).not.toHaveBeenCalled();
    });

    it('answers nothing for an orb left without a clear', async () => {
        const { mode } = createMode({ cleared: null });
        await returnToOdysseyWorld(mode);
        expect(mode.boardController.nodeManager.landStars).not.toHaveBeenCalled();
        expect(mode.boardController.pathRenderer.playRipple).not.toHaveBeenCalled();
    });

    it('starts the newly earned stretch under the gate and tells the ride it has started', async () => {
        const { mode } = createMode({ cleared: 14 });
        const { nodeManager, pathRenderer } = mode.boardController;
        const operation = {};
        mode._journeyFlowOperation = operation;
        nodeManager.frontierLevelId = 14;
        await returnToOdysseyWorld(mode, {
            preserveJourneyFlow: operation,
            scenicJourney: true,
            focusLevelId: 14,
            onWorldReady: () => { nodeManager.frontierLevelId = 15; },
        });
        expect(pathRenderer.playRipple).toHaveBeenCalledOnce();
        expect(pathRenderer.playRipple).toHaveBeenCalledWith(expect.objectContaining({
            unveiling: true, delayMs: expect.any(Number),
        }));
        expect(operation.railStarted).toBe(true);
    });

    it('leaves an already unlocked stretch lit on another visit', async () => {
        const { mode } = createMode({ cleared: 14 });
        const operation = {};
        mode._journeyFlowOperation = operation;
        mode.boardController.nodeManager.frontierLevelId = 15;
        await returnToOdysseyWorld(mode, { preserveJourneyFlow: operation, scenicJourney: true, focusLevelId: 14 });
        expect(mode.boardController.pathRenderer.playRipple).not.toHaveBeenCalled();
        expect(operation.railStarted).toBeFalsy();
    });

    it('still unveils what a first clear opened when Play again came before the map', async () => {
        /** The return retires a replay: the orb was played again straight after its first clear. */
        const returnAfterReplay = async ({ firstClear }) => {
            const { mode } = createMode({ cleared: 14 });
            if (firstClear) mode._orbJustClearedFirst = true;
            mode._retireLevelSession = vi.fn(() => ({ isReplay: true, retirementGeneration: 2 }));
            mode._isLevelSessionCurrent = vi.fn(() => true);
            const { nodeManager } = mode.boardController;
            nodeManager.frontierLevelId = 14; // the parked map, from before the first clear
            mode._showBoardView = vi.fn(async () => { nodeManager.frontierLevelId = 15; return true; });
            expect(await returnToOdysseyWorld(mode)).toBe(true);
            return mode;
        };

        const afterFirst = await returnAfterReplay({ firstClear: true });
        expect(afterFirst.boardController.pathRenderer.playRipple).toHaveBeenCalledOnce();
        expect(afterFirst.boardController.pathRenderer.playRipple)
            .toHaveBeenCalledWith(expect.objectContaining({ unveiling: true }));
        // Answered once: the next return is not a first clear again.
        expect(afterFirst._orbJustCleared).toBeNull();
        expect(afterFirst._orbJustClearedFirst).toBe(false);

        // Without a first clear behind it a replay only lights the rail, as before.
        const replayOnly = await returnAfterReplay({ firstClear: false });
        expect(replayOnly.boardController.pathRenderer.playRipple).toHaveBeenCalledOnce();
        expect(replayOnly.boardController.pathRenderer.playRipple)
            .toHaveBeenCalledWith(expect.objectContaining({ unveiling: false }));
    });

    it('leaves the rail to the ride when the journey goes on, and lights no rail toward a locked orb', async () => {
        const riding = createMode({ cleared: 14 });
        const operation = {};
        riding.mode._journeyFlowOperation = operation;
        await returnToOdysseyWorld(riding.mode, { preserveJourneyFlow: operation, scenicJourney: true, focusLevelId: 14 });
        expect(riding.mode.boardController.nodeManager.landStars).toHaveBeenCalledWith(14);
        expect(riding.mode.boardController.pathRenderer.playRipple).not.toHaveBeenCalled();

        const locked = createMode({ cleared: 14, nextUnlocked: false });
        await returnToOdysseyWorld(locked.mode);
        expect(locked.mode.boardController.nodeManager.landStars).toHaveBeenCalledWith(14);
        expect(locked.mode.boardController.pathRenderer.playRipple).not.toHaveBeenCalled();
    });

    it('moves nothing under reduced motion: the stars are simply there', async () => {
        const { mode, played } = createMode({ cleared: 14, reducedMotion: true });
        await returnToOdysseyWorld(mode);
        expect(played[0].reducedMotion).toBe(true);
        expect(mode.boardController.nodeManager.landStars).not.toHaveBeenCalled();
        expect(mode.boardController.pathRenderer.playRipple).not.toHaveBeenCalled();
        expect(mode._orbJustCleared).toBeNull();
    });
});
