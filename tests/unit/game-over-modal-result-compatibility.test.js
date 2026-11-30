import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { ModalManager, showGameOverModal } from '../../src/ui/modals.js';
import { SteamLeaderboardPanel } from '../../src/ui/components/steam-leaderboard-panel.js';

function createModalHarness() {
    const finalStats = { innerHTML: '' };
    const buttons = { innerHTML: '' };
    const mainMenuButton = { addEventListener: vi.fn() };
    const elements = new Map([
        ['final-stats', finalStats],
        ['game-over-buttons', buttons],
        ['game-over-main-menu', mainMenuButton],
    ]);
    const getElementById = vi.fn((id) => elements.get(id) || null);
    vi.stubGlobal('document', { getElementById });

    return {
        buttons,
        finalStats,
        getElementById,
        modalManager: {
            hide: vi.fn(),
            show: vi.fn(),
        },
    };
}

function createResultState() {
    return {
        dropInterval: 500,
        level: 4,
        lines: 17,
        piecesPlaced: 80,
        score: 4321,
        startTime: Date.now() - 10000,
    };
}

describe('game-over modal result compatibility', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('renders experimental session stats without touching legacy result views', async () => {
        const harness = createModalHarness();
        const mountLeaderboard = vi.spyOn(SteamLeaderboardPanel.prototype, 'mount');
        const highScoreManager = {
            getRank: vi.fn(),
            getStatistics: vi.fn(),
        };

        const presented = await showGameOverModal(
            harness.modalManager,
            createResultState(),
            highScoreManager,
            {},
            { includeLegacyResults: false },
        );

        expect(presented).toBe(true);
        expect(highScoreManager.getRank).not.toHaveBeenCalled();
        expect(highScoreManager.getStatistics).not.toHaveBeenCalled();
        expect(harness.finalStats.innerHTML).toContain('Experimental Session · Unranked');
        expect(harness.finalStats.innerHTML).toContain('Not added to legacy rankings');
        expect(harness.finalStats.innerHTML).not.toContain('Career Best');
        expect(harness.finalStats.innerHTML).not.toContain('steam-leaderboard-host');
        expect(harness.getElementById).not.toHaveBeenCalledWith('steam-leaderboard-host');
        expect(mountLeaderboard).not.toHaveBeenCalled();
        expect(harness.modalManager.show).toHaveBeenCalledWith('gameOver');
    });

    it('keeps the ranked legacy presentation as the default', async () => {
        const harness = createModalHarness();
        const highScoreManager = {
            getRank: vi.fn().mockResolvedValue(7),
            getStatistics: vi.fn().mockResolvedValue({
                highestLevel: 8,
                highestScore: 9000,
                totalGames: 12,
                totalLines: 240,
                totalScore: 48000,
            }),
        };

        const presented = await showGameOverModal(
            harness.modalManager,
            createResultState(),
            highScoreManager,
        );

        expect(presented).toBe(true);
        expect(highScoreManager.getRank).toHaveBeenCalledWith(4321, { mode: 'single' });
        expect(highScoreManager.getStatistics).toHaveBeenCalledOnce();
        expect(harness.finalStats.innerHTML).toContain('Rank #7');
        expect(harness.finalStats.innerHTML).toContain('Career Best');
        expect(harness.modalManager.show).toHaveBeenCalledWith('gameOver');
    });

    it('measures an Infinity run against Infinity alone, and a Single Player game against its own', async () => {
        const stats = {
            highestLevel: 30,
            highestScore: 987654,
            totalGames: 3,
            totalLines: 330,
            totalScore: 1000000,
            byMode: {
                single: {
                    totalGames: 2, totalScore: 12346, totalLines: 30, highestScore: 8025, highestLevel: 4,
                },
                infinity: {
                    totalGames: 1, totalScore: 987654, totalLines: 300, highestScore: 987654, highestLevel: 30,
                },
            },
        };
        const single = createModalHarness();
        const singleScores = {
            getRank: vi.fn().mockResolvedValue(2),
            getStatistics: vi.fn().mockResolvedValue(stats),
        };
        await showGameOverModal(single.modalManager, createResultState(), singleScores);
        expect(singleScores.getRank).toHaveBeenCalledWith(4321, { mode: 'single' });
        // The career card is Single Player's: its best is 8,025, not the Infinity run's 987,654.
        expect(single.finalStats.innerHTML).toContain((8025).toLocaleString());
        expect(single.finalStats.innerHTML).not.toContain((987654).toLocaleString());

        const infinity = createModalHarness();
        const infinityScores = {
            getRank: vi.fn().mockResolvedValue(1),
            getStatistics: vi.fn().mockResolvedValue(stats),
        };
        await showGameOverModal(
            infinity.modalManager,
            { ...createResultState(), isInfinityMode: true, score: 987654 },
            infinityScores,
        );
        expect(infinityScores.getRank).toHaveBeenCalledWith(987654, { mode: 'infinity' });
        expect(infinity.finalStats.innerHTML).toContain('New record');
        expect(infinity.finalStats.innerHTML).not.toContain((8025).toLocaleString());
    });

    it('abandons presentation when async ownership expires', async () => {
        const harness = createModalHarness();
        const rank = createDeferred();
        let ownsUi = true;
        const highScoreManager = {
            getRank: vi.fn(() => rank.promise),
            getStatistics: vi.fn().mockResolvedValue({}),
        };

        const presentation = showGameOverModal(
            harness.modalManager,
            createResultState(),
            highScoreManager,
            {},
            { shouldPresent: () => ownsUi },
        );
        ownsUi = false;
        rank.resolve(1);

        expect(await presentation).toBe(false);
        expect(harness.finalStats.innerHTML).toBe('');
        expect(harness.modalManager.show).not.toHaveBeenCalled();
    });

    it('does not render the error fallback after a rejected stale lookup', async () => {
        const harness = createModalHarness();
        const rank = createDeferred();
        let ownsUi = true;
        const highScoreManager = {
            getRank: vi.fn(() => rank.promise),
            getStatistics: vi.fn(),
        };

        const presentation = showGameOverModal(
            harness.modalManager,
            createResultState(),
            highScoreManager,
            {},
            { shouldPresent: () => ownsUi },
        );
        ownsUi = false;
        rank.reject(new Error('stale lookup failed'));

        expect(await presentation).toBe(false);
        expect(harness.finalStats.innerHTML).toBe('');
        expect(harness.modalManager.show).not.toHaveBeenCalled();
    });

    it('retires the previous ranked panel before replacing it with experimental results', async () => {
        const harness = createModalHarness();
        const previous = { destroy: vi.fn() };
        harness.modalManager.gameOverLeaderboardPanel = previous;
        await showGameOverModal(harness.modalManager, createResultState(), {}, {}, { includeLegacyResults: false });
        expect(previous.destroy).toHaveBeenCalledOnce();
        expect(harness.modalManager.gameOverLeaderboardPanel).toBeNull();
    });

    it('connects the panel presentation lifecycle to game-over modal visibility and manager teardown', () => {
        vi.stubGlobal('CustomEvent', class {});
        vi.stubGlobal('window', { dispatchEvent: vi.fn() });
        const panel = { show: vi.fn(), hide: vi.fn(), destroy: vi.fn() };
        const manager = Object.create(ModalManager.prototype);
        Object.assign(manager, {
            modals: { gameOver: { classList: { add: vi.fn(), remove: vi.fn() } } },
            menuCoverage: { refresh: vi.fn(), destroy: vi.fn() },
            gameOverLeaderboardPanel: panel,
        });
        manager.show('gameOver');
        manager.hide('gameOver');
        manager.destroy();
        expect(panel.show).toHaveBeenCalledOnce();
        expect(panel.hide).toHaveBeenCalledOnce();
        expect(panel.destroy).toHaveBeenCalledOnce();
        expect(manager.gameOverLeaderboardPanel).toBeNull();
    });
});

function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, reject, resolve };
}

describe('game-over ledger and ways back (UI audit 2026-11-30)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    const scoresWith = (recordBook) => ({
        getRank: vi.fn().mockResolvedValue(1),
        getStatistics: vi.fn().mockResolvedValue({
            highestLevel: 4, highestScore: 4321, totalGames: 1, totalLines: 17, totalScore: 4321, recordBook,
        }),
    });

    it('calls a first game the first record, never "Previous best 0"', async () => {
        const harness = createModalHarness();
        const state = createResultState();
        await showGameOverModal(harness.modalManager, state, scoresWith({ base: {}, runs: {} }));
        expect(harness.finalStats.innerHTML).toContain('Your first record');
        expect(harness.finalStats.innerHTML).not.toContain('Previous best');
    });

    it('measures a later game against the best before it', async () => {
        const harness = createModalHarness();
        const runs = { earlier: { mode: 'single', score: 8025 }, infinity: { mode: 'infinity', score: 99999 } };
        await showGameOverModal(harness.modalManager, createResultState(), scoresWith({ base: {}, runs }));
        const line = `Previous best ${(8025).toLocaleString()} · ${(3704).toLocaleString()} lower`;
        expect(harness.finalStats.innerHTML).toContain(line);
        expect(harness.finalStats.innerHTML).not.toContain('Your first record');
    });

    it('shows Main menu its keycaps, Esc and the pad\'s B, as Play again has Enter and A', async () => {
        const harness = createModalHarness();
        await showGameOverModal(harness.modalManager, createResultState(), scoresWith(undefined));
        const mainMenu = harness.buttons.innerHTML.slice(harness.buttons.innerHTML.indexOf('id="game-over-main-menu"'));
        expect(mainMenu).toContain('<kbd class="sb-kbd" data-key aria-hidden="true">Esc</kbd>');
        expect(mainMenu).toContain('<kbd class="sb-kbd" data-pad aria-hidden="true">B</kbd>');
    });
});

describe('game-over modal when the score was not saved (audit SCORE-05)', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('says so plainly, instead of a rank that leaves this game out', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const harness = createModalHarness();
        const highScoreManager = {
            getRank: vi.fn().mockResolvedValue(1),
            getStatistics: vi.fn().mockResolvedValue({
                highestLevel: 8, highestScore: 9000, totalGames: 12, totalLines: 240, totalScore: 48000,
            }),
        };

        await showGameOverModal(harness.modalManager, createResultState(), highScoreManager, {}, { scoreSaved: false });
        expect(harness.finalStats.innerHTML).toContain("Couldn't save this score");
        expect(harness.finalStats.innerHTML).not.toContain('New record');

        highScoreManager.getRank.mockRejectedValue(new Error('database closed'));
        await showGameOverModal(harness.modalManager, createResultState(), highScoreManager, {}, { scoreSaved: false });
        expect(harness.finalStats.innerHTML).toContain("Couldn't save this score");
    });
});
