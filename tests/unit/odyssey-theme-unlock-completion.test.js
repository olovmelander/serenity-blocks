import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { completeOdysseyLevel } from '../../src/core/game-modes/odyssey-completion.js';
import { DEMO_FIXED_SIMULATION_CLOCK, DEMO_LEGACY_SIMULATION_CLOCK } from '../../src/core/demo/DemoRecorder.js';

function fixture({ persisted = true, clock = DEMO_LEGACY_SIMULATION_CLOCK } = {}) {
    const receipt = {
        persisted: true, themeIds: ['cinder-drift'], totalOwned: 2, totalThemes: 69, sourceLevelId: 1,
    };
    const session = {
        levelId: 1,
        levelConfig: { id: 1, theme: { primary: 'cinder-drift', pathIcon: 'pyrestorm' } },
        retirementGeneration: 4,
        simulationClock: clock,
        gameState: { score: 2000 },
        hybridEngine: { updateScore: vi.fn(), getMetrics: () => ({ time: 40, lines: 20 }) },
    };
    const mode = {
        deps: { themeCollection: { awardCompletion: vi.fn(() => receipt) } },
        levelRegistry: { getAllLevels: () => [], getAllChapters: () => [] },
        odysseyState: { completeLevel: vi.fn(() => ({ stars: 1, persisted })) },
        _activeLevelSession: session,
        _isLevelSessionActive: (candidate) => candidate === mode._activeLevelSession,
        _isLevelSessionCurrent: (candidate) => candidate === mode._activeLevelSession,
        _retireLevelSession: () => ({ retirementGeneration: 4 }),
        _drainLevelSession: vi.fn().mockResolvedValue(),
        _calculateStars: () => 1,
        _evaluateBonuses: () => [],
        _syncSteamStats: vi.fn().mockResolvedValue(),
        _showLevelResults: vi.fn().mockResolvedValue('map'),
        _getJourneyFlowDestination: () => null,
        returnToBoard: vi.fn().mockResolvedValue(),
    };
    return {
        mode, session, receipt, collection: mode.deps.themeCollection,
    };
}

describe('Odyssey theme award boundary', () => {
    afterEach(() => vi.restoreAllMocks());

    it('persists the authored completed theme before passing the same receipt to results', async () => {
        const {
            mode, session, receipt, collection,
        } = fixture();
        await completeOdysseyLevel(mode, {});
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledWith(
            1,
            expect.objectContaining({ stars: 1 }),
            { themeId: 'cinder-drift' },
        );
        expect(collection.awardCompletion).toHaveBeenCalledExactlyOnceWith({
            levelId: 1,
            themeId: 'cinder-drift',
            odysseyState: mode.odysseyState,
            progressPersisted: true,
        });
        expect(mode.odysseyState.completeLevel.mock.invocationCallOrder[0])
            .toBeLessThan(collection.awardCompletion.mock.invocationCallOrder[0]);
        expect(collection.awardCompletion.mock.invocationCallOrder[0])
            .toBeLessThan(mode._showLevelResults.mock.invocationCallOrder[0]);
        expect(mode._showLevelResults.mock.calls[0][0].themeUnlock).toBe(receipt);
        expect(mode._showLevelResults.mock.calls[0][1]).toBe(session);
        await completeOdysseyLevel(mode, {});
        expect(collection.awardCompletion).toHaveBeenCalledOnce();
    });

    it.each([
        { clock: DEMO_FIXED_SIMULATION_CLOCK },
        { clock: 'future-clock' },
    ])('does not grant or announce a reward for ineligible persistence: %j', async (options) => {
        const { mode, collection } = fixture(options);
        await completeOdysseyLevel(mode, {});
        expect(collection.awardCompletion).not.toHaveBeenCalled();
        expect(mode._showLevelResults.mock.calls[0][0].themeUnlock).toBeUndefined();
    });

    it('shows an honest progress-save notice without awarding anything when the orb save fails', async () => {
        const { mode, collection } = fixture({ persisted: false });
        await completeOdysseyLevel(mode, {});
        expect(collection.awardCompletion).not.toHaveBeenCalled();
        expect(mode._showLevelResults.mock.calls[0][0].themeUnlock).toEqual({
            persisted: false, failure: 'progress',
        });
        expect(mode.returnToBoard).toHaveBeenCalledOnce();
    });

    it('keeps older callers without a persistence result free of fabricated save warnings', async () => {
        const { mode, collection } = fixture();
        mode.odysseyState.completeLevel.mockReturnValue({ stars: 1 });
        await completeOdysseyLevel(mode, {});
        expect(collection.awardCompletion).not.toHaveBeenCalled();
        expect(mode._showLevelResults.mock.calls[0][0].themeUnlock).toBeUndefined();
    });

    it('rejects an attempt replaced while its physics was draining', async () => {
        const { mode, collection } = fixture();
        mode._drainLevelSession.mockImplementation(async () => { mode._activeLevelSession = {}; });
        await completeOdysseyLevel(mode, {});
        expect(mode.odysseyState.completeLevel).not.toHaveBeenCalled();
        expect(collection.awardCompletion).not.toHaveBeenCalled();
        expect(mode._showLevelResults).not.toHaveBeenCalled();
    });

    it.each([
        { persisted: true, themeIds: [] },
        { persisted: false, themeIds: ['cinder-drift'] },
    ])('does not celebrate an already-owned or unpersisted collection receipt: %j', async (receipt) => {
        const { mode, collection } = fixture();
        collection.awardCompletion.mockReturnValue(receipt);
        await completeOdysseyLevel(mode, {});
        expect(mode._showLevelResults.mock.calls[0][0].themeUnlock).toEqual(receipt.persisted === false
            ? { persisted: false, failure: 'collection' } : undefined);
        expect(mode.returnToBoard).toHaveBeenCalledOnce();
    });

    it('preserves saved completion and navigation when collection persistence throws', async () => {
        const { mode, collection } = fixture();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        collection.awardCompletion.mockImplementation(() => { throw new Error('storage unavailable'); });
        await completeOdysseyLevel(mode, {});
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledOnce();
        expect(mode._showLevelResults.mock.calls[0][0].themeUnlock).toEqual({
            persisted: false, failure: 'collection',
        });
        expect(mode.returnToBoard).toHaveBeenCalledOnce();
    });

    it('awards a duel completion through the same saved outcome boundary', async () => {
        const { mode, session, collection } = fixture();
        session.duel = { score: 3000, getResult: () => ({ playerFrags: 7, botFrags: 3 }) };
        await completeOdysseyLevel(mode, {});
        expect(collection.awardCompletion).toHaveBeenCalledOnce();
        expect(mode._showLevelResults.mock.calls[0][0]).toMatchObject({
            score: 3000,
            duel: { playerFrags: 7, botFrags: 3 },
            themeUnlock: { themeIds: ['cinder-drift'] },
        });
    });
});

describe('Odyssey breath openings', () => {
    afterEach(() => vi.restoreAllMocks());

    it('passes on the world and session a finished chapter opened, once the orb is saved', async () => {
        const { mode } = fixture();
        const opened = { worlds: ['ocean-breath'], sessions: ['TIDE'] };
        mode.deps.breathCollection = { reconcile: vi.fn(() => opened) };
        await completeOdysseyLevel(mode, {});
        expect(mode.deps.breathCollection.reconcile).toHaveBeenCalledExactlyOnceWith({ source: 'odyssey' });
        expect(mode.odysseyState.completeLevel.mock.invocationCallOrder[0])
            .toBeLessThan(mode.deps.breathCollection.reconcile.mock.invocationCallOrder[0]);
        expect(mode._showLevelResults.mock.calls[0][0].breathUnlock).toBe(opened);
    });

    it('announces nothing for an orb that opened nothing, an unsaved orb, or a collection that fails', async () => {
        const quiet = fixture();
        quiet.mode.deps.breathCollection = { reconcile: vi.fn(() => null) };
        await completeOdysseyLevel(quiet.mode, {});
        expect(quiet.mode._showLevelResults.mock.calls[0][0].breathUnlock).toBeUndefined();

        const unsaved = fixture({ persisted: false });
        unsaved.mode.deps.breathCollection = { reconcile: vi.fn() };
        await completeOdysseyLevel(unsaved.mode, {});
        expect(unsaved.mode.deps.breathCollection.reconcile).not.toHaveBeenCalled();

        const failing = fixture();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        failing.mode.deps.breathCollection = { reconcile: vi.fn(() => { throw new Error('storage full'); }) };
        await completeOdysseyLevel(failing.mode, {});
        expect(failing.mode._showLevelResults).toHaveBeenCalledOnce();
        expect(failing.mode._showLevelResults.mock.calls[0][0].breathUnlock).toBeUndefined();
        expect(warn).toHaveBeenCalled();
    });
});

describe('Odyssey results: what the clear did, and Play again', () => {
    afterEach(() => vi.restoreAllMocks());

    /** The same orb played again, as the restart in place makes it (a new attempt, a replay). */
    function playAgain(mode, session, overrides = {}) {
        const next = {
            ...session, isReplay: true, gameState: { score: 1500 }, ...overrides,
        };
        mode._activeLevelSession = next;
        mode.levelCompleting = false;
        return next;
    }

    it('measures a replay against the best saved before it, with the figures its bonuses need', async () => {
        const { mode, session } = fixture();
        mode.odysseyState.getLevelCompletion = vi.fn(() => ({ stars: 2 }));
        mode.odysseyState.completeLevel.mockReturnValue({ stars: 2, persisted: true });
        session.hybridEngine.getMetrics = () => ({
            time: 40, lines: 20, piecesPlaced: 61, singles: 0,
        });
        await completeOdysseyLevel(mode, {});
        expect(mode.odysseyState.getLevelCompletion).toHaveBeenCalledWith(1);
        expect(mode.odysseyState.getLevelCompletion.mock.invocationCallOrder[0])
            .toBeLessThan(mode.odysseyState.completeLevel.mock.invocationCallOrder[0]);
        expect(mode._showLevelResults.mock.calls[0][0]).toMatchObject({
            stars: 1, previousBestStars: 2, bestStars: 2, piecesPlaced: 61, singles: 0,
        });
    });

    it('marks a first clear as having no best before it', async () => {
        const { mode } = fixture();
        mode.odysseyState.getLevelCompletion = vi.fn(() => null);
        await completeOdysseyLevel(mode, {});
        expect(mode._showLevelResults.mock.calls[0][0]).toMatchObject({
            stars: 1, previousBestStars: null, bestStars: 1,
        });
    });

    it('banks the clear, then restarts the orb in place on Play again instead of leaving it', async () => {
        const { mode } = fixture();
        const sheet = { remove: vi.fn() };
        mode._showLevelResults.mockResolvedValue({ choice: 'replay', sheet });
        mode._restartLevelInPlace = vi.fn().mockResolvedValue(true);
        mode._continueJourney = vi.fn();
        await completeOdysseyLevel(mode, {});
        expect(mode._restartLevelInPlace).toHaveBeenCalledExactlyOnceWith(sheet);
        expect(mode.odysseyState.completeLevel.mock.invocationCallOrder[0])
            .toBeLessThan(mode._restartLevelInPlace.mock.invocationCallOrder[0]);
        expect(mode.returnToBoard).not.toHaveBeenCalled();
        expect(mode._continueJourney).not.toHaveBeenCalled();
    });

    it('keeps a first clear for the map to answer through any Play again, and only that clear', async () => {
        const { mode, session } = fixture();
        await completeOdysseyLevel(mode, {});
        expect(mode._orbJustCleared).toBe(1);
        expect(mode._orbJustClearedFirst).toBe(true);

        // Played again before the map was seen: the map still owes the first clear's answer.
        playAgain(mode, session);
        await completeOdysseyLevel(mode, {});
        expect(mode._orbJustCleared).toBe(1);
        expect(mode._orbJustClearedFirst).toBe(true);

        // Once the map has answered it (odyssey-world-return.js), a replay is only a replay...
        mode._orbJustCleared = null;
        mode._orbJustClearedFirst = false;
        playAgain(mode, session);
        await completeOdysseyLevel(mode, {});
        expect(mode._orbJustClearedFirst).toBe(false);

        // ...and another orb's replay never inherits an unanswered first clear.
        mode._orbJustCleared = 1;
        mode._orbJustClearedFirst = true;
        playAgain(mode, session, { levelId: 2, levelConfig: { id: 2, theme: { primary: 'cinder-drift' } } });
        await completeOdysseyLevel(mode, {});
        expect(mode._orbJustCleared).toBe(2);
        expect(mode._orbJustClearedFirst).toBe(false);
    });
});
