import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { captureResultBoards, resultBoardFrame } from '../../src/core/multiplayer/ffa/result-boards.js';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { seededRandom } from '../../src/utils/helpers.js';
import { buildSession, disposeSession, installSessionDom } from './helpers/session-wire.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: class {} }));

let session;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(5630));
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const advance = (ms) => advanceFrames(vi, session.wire, ms);

function display(game) {
    const mode = new OnlineMultiplayerMode({});
    const update = vi.fn();
    Object.assign(mode, {
        ffaGameState: game,
        steamNetworking: game.network,
        opponentWatchManager: { updateFromState: update, setPlayers: vi.fn() },
        mainBoardScene: game.isSpectator ? null : { syncFromGameState: vi.fn() },
        _updateMatchBar: vi.fn(),
        _updateLocalStats: vi.fn(),
        _updateGarbageMeter: vi.fn(),
        _reconcileDeathOverlay: vi.fn(),
    });
    return { mode, update };
}

describe('the board under the victory crest', () => {
    it.each(['H0', 'P1'])('shows the winning lock from %s even without a last playing snapshot', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'], watcherIds: ['W1'] });
        const { host, peers } = session;
        await startPlaying(vi, session, {
            gameType: 'ffa', endCondition: 'lines', endConditionValue: 2, attackRules: { disableAttacks: true },
        }, 1630);
        const winner = id === 'H0' ? host : peers[0];
        const place = async (x) => {
            dropAtColumn(winner, x);
            await advance(512);
        };
        await place(0);
        await place(2);
        await place(6);
        await place(8);
        const prior = structuredClone(host.buildStateSnapshot());
        const views = [host, ...peers].map(display);
        dropAtColumn(winner, 4);
        await advance(1300);
        for (const { mode, update } of views) {
            const result = mode.ffaGameState.lastMatchResults;
            expect(result.winner).toBe(id);
            mode._latestSnapshotPlayers = prior.players;
            mode.snapshotInterpolator.addSnapshot(prior);
            mode._showFinalStandings(result.finalStats);
            expect(mode._latestSnapshotPlayers).toBeNull();
            expect(update).toHaveBeenCalledOnce();
            const local = mode.steamNetworking.steamId === id;
            const board = local ? mode.mainBoardScene.syncFromGameState.mock.calls[0][0]
                : update.mock.calls[0][0].find((p) => p.steamId === id);
            expect(board.currentPiece).toBeNull();
            const rows = (board.boardGrid || board.grid).slice(-2);
            expect(rows.map((row) => row.filter(Boolean).length)).toEqual([10, 10]);
            mode._handleStateUpdate(prior);
            mode._processRenderFrame({ players: [] });
            expect(update).toHaveBeenCalledOnce();
            expect(mode._latestSnapshotPlayers).toBeNull();
        }
        expect(console.error).not.toHaveBeenCalled();
    });
});

describe('optional result frame', () => {
    it('holds eight full boards, including mixed garbage colours, blind cells and raised pieces', () => {
        const ids = Array.from({ length: 8 }, (_, i) => `P${i}`);
        const makeCell = (x, y) => ({
            x,
            y,
            id: y * 10 + x,
            type: 'GARBAGE',
            color: x % 2 ? '#cc2277' : '#2266ff',
            shape: [[1]],
            blindTicks: 17,
        });
        const boardGrid = Array.from({ length: 24 }, (_, y) => Array.from({ length: 10 }, (v, x) => makeCell(x, y)));
        const currentPiece = {
            shapeKey: 'T', type: 'T', x: 3, y: -1, rotation: 1,
        };
        const gameState = {
            boardGrid, lockedPieces: boardGrid.flat(), currentPiece, nextPieces: ['J', 'I'],
        };
        const players = new Map(ids.map((steamId) => [steamId, { gameState }]));
        const boards = captureResultBoards({ players });
        expect(boards.length).toBeLessThan(20 * 1024);
        boardGrid[23][3] = null;
        currentPiece.x = 8;
        const game = { players, lastMatchResults: { boards } };
        const stats = ids.map((steamId) => ({ steamId, score: 10000000000 })).reverse();
        const frame = resultBoardFrame(game, stats);
        expect(frame.players.map((p) => p.steamId)).toEqual(ids);
        for (const seat of frame.players) {
            const gs = seat.gameState;
            expect(gs.boardGrid[23][3]).toMatchObject({ color: '#cc2277', blind: 17 });
            expect(gs.boardGrid[23][4]).toMatchObject({ color: '#2266ff', blind: 17 });
            expect(gs.currentPiece).toMatchObject({
                type: 'T', rotation: 1, x: 3, y: -1,
            });
            expect(gs.nextPieces).toEqual(['J', 'I']);
            expect(gs.score).toBe(10000000000);
        }
        expect(resultBoardFrame(game, [...stats.slice(1), stats[1]])).toBeNull();
        expect(resultBoardFrame(game, stats.slice(1))).toBeNull();
    });

    it.each([undefined, '', 'not a board', 'U0JORQ==', 'a'.repeat(33000)])(
        'keeps the standings when an older or damaged result has no usable board (%#)',
        (boards) => {
            const { mode, update } = display({ network: { steamId: 'LOCAL' }, lastMatchResults: { boards } });
            mode._showFinalStandings([{ steamId: 'LOCAL', score: 310 }]);
            expect(mode._updateLocalStats).toHaveBeenCalledWith({ steamId: 'LOCAL', score: 310 });
            expect(update).not.toHaveBeenCalled();
        },
    );
});
