/**
 * The peer-owns-board backstop compares a peer's own board with the host's copy only at
 * the same piece. A host that is merely behind (a gravity lock it has yet to make) is
 * not a divergence; a different score at the same piece is.
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    PeerBoardHistory,
    checkPeerBoardAgreement,
    pieceSequenceKey,
} from '../../src/core/multiplayer/ffa/peer-board-agreement.js';
import { requestFfaAuthoritativeResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';

const BAG = ['T', 'O', 'S', 'Z', 'I', 'J', 'L', 'T', 'O'];

/** A board on piece `index` of the bag, with `locks` pieces locked so far. */
function board(index, score, lines = 0) {
    return {
        score,
        lines,
        isProcessingPhysics: false,
        currentPiece: { type: BAG[index] },
        nextPieces: BAG.slice(index + 1),
    };
}

function makeGame() {
    const own = { gameState: board(0, 0) };
    return {
        localPlayerId: 'ME',
        roundGeneration: 2,
        players: new Map([['ME', own]]),
        own,
        _requestResync: vi.fn(() => true),
    };
}

const snapshot = (hostView) => ({ players: [{ steamId: 'ME', ...hostView }] });

afterEach(() => {
    vi.restoreAllMocks();
});

describe('pieceSequenceKey', () => {
    it('names a point in the sequence by the falling piece and the queue', () => {
        expect(pieceSequenceKey(board(0, 0))).toBe('T|OSZI');
        expect(pieceSequenceKey(board(1, 0))).toBe('O|SZIJ');
        expect(pieceSequenceKey({ ...board(0, 0), currentPiece: null })).toBeNull();
    });
});

describe('the peer-owns-board backstop', () => {
    it('does not read a host one lock behind as a divergence (the 50-point false alarm)', () => {
        const game = makeGame();
        checkPeerBoardAgreement(game, snapshot(board(0, 0)), 10_000);
        // We locked the T (+50) and play the O; the host's copy still drops the T.
        game.own.gameState = board(1, 50);
        for (let i = 0; i < 5; i += 1) {
            expect(checkPeerBoardAgreement(game, snapshot(board(0, 0)), 10_000 + i * 33)).toBe('agree');
        }
        expect(game._requestResync).not.toHaveBeenCalled();
    });

    it('waits for the local gravity lock when the host is one piece ahead after recovery', () => {
        const game = makeGame();
        game.inputSequence = 365;
        game.own.gameState = { ...board(3, 21705, 37), piecesPlaced: 94, boardGrid: [[null, null]] };
        const locked = { ...board(4, 21755, 37), piecesPlaced: 95 };
        const host = snapshot({ ...locked, lastInputSeq: 365, grid: [[1, null]] });

        // A shared input fence does not synchronize gravity. The host can lock
        // first while the peer is still playing the piece from its recovery.
        for (const t of [64624, 64704, 64816]) {
            expect(checkPeerBoardAgreement(game, host, t)).toBeNull();
        }
        expect(game._requestResync).not.toHaveBeenCalled();
        game.own.gameState = { ...locked, boardGrid: [[1, null]] };
        expect(checkPeerBoardAgreement(game, host, 64848)).toBe('agree');
        game.own.gameState.boardGrid[0][1] = 1;
        expect(checkPeerBoardAgreement(game, host, 64864)).toBe('differ');
    });

    it('compares the correct placement even when six consecutive O pieces repeat the preview', () => {
        const game = makeGame();
        const first = {
            ...board(0, 0), currentPiece: { type: 'O' }, nextPieces: ['O', 'O', 'O', 'O'], piecesPlaced: 1,
        };
        const second = { ...first, piecesPlaced: 2, score: 50 };
        game.own.gameState = first;
        checkPeerBoardAgreement(game, snapshot(first), 10_000);

        game.own.gameState = second;
        for (let i = 1; i <= 5; i += 1) {
            expect(checkPeerBoardAgreement(game, snapshot(first), 10_000 + i * 33)).toBe('agree');
        }
        expect(game._requestResync).not.toHaveBeenCalled();
        expect(checkPeerBoardAgreement(game, snapshot(second), 10_200)).toBe('agree');
        const wrong = snapshot({ ...second, score: 0 });
        for (let i = 1; i <= 3; i += 1) {
            expect(checkPeerBoardAgreement(game, wrong, 10_200 + i * 33)).toBe('differ');
        }
        expect(game._requestResync).toHaveBeenCalledTimes(1);
    });

    it('uses unambiguous previews on snapshots missing the placement count', () => {
        const history = new PeerBoardHistory(2);
        history.record({ ...board(1, 50), piecesPlaced: 2 });
        expect(history.compare(board(1, 50))).toBe('agree');
        history.record({ ...board(1, 400), piecesPlaced: 9 });
        expect(history.compare(board(1, 50))).toBeNull();
        history.record({ ...board(2, 450), piecesPlaced: 10 });
        expect(history.compare({ ...board(1, 50), piecesPlaced: 2 })).toBeNull();
        expect(history.compare(board(1, 400))).toBe('agree');
    });

    it('asks for one resync when the host\'s copy differs at the same piece', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const game = makeGame();
        game.own.gameState = board(1, 50);
        const verdicts = [0, 1, 2].map((i) => checkPeerBoardAgreement(game, snapshot(board(1, 100)), 10_000 + i));
        expect(verdicts).toEqual(['differ', 'differ', 'differ']);
        expect(game._requestResync).toHaveBeenCalledTimes(1);
        // Rate-limited, and the history starts over after asking.
        checkPeerBoardAgreement(game, snapshot(board(1, 100)), 10_100);
        expect(game._requestResync).toHaveBeenCalledTimes(1);
    });

    it('can repair a new life immediately after mismatches on the eliminated board', () => {
        const game = makeGame();
        const requestResync = vi.fn(() => true);
        Object.assign(game, {
            isHost: false,
            joinState: 'live',
            gamePhase: 'playing',
            network: { hostSteamId: 'HOST', requestResync },
            _requestResync: vi.fn(() => requestFfaAuthoritativeResync(game)),
        });
        game.own.isAlive = false;
        const finished = snapshot({ ...board(0, 100), isAlive: false });
        for (let i = 0; i < 4; i++) checkPeerBoardAgreement(game, finished, 10_000 + i * 33);
        expect(requestResync).not.toHaveBeenCalled();

        game.own.isAlive = true;
        game.own.gameState = board(1, 150);
        game._peerBoardHistory?.clear();
        game._desyncCount = 0;
        const live = snapshot({ ...board(1, 200), isAlive: true });
        for (let i = 0; i < 3; i++) checkPeerBoardAgreement(game, live, 10_500 + i * 33);
        expect(requestResync).toHaveBeenCalledExactlyOnceWith('HOST', 'desync_detected');
        expect(game._requestResync).toHaveBeenCalledTimes(1);
    });

    it.each([{ isAlive: false }, { isAlive: true, awaitingSpawn: true }])(
        'clears a partial mismatch run on an inactive board %o',
        (status) => {
            const game = makeGame();
            const bad = snapshot(board(0, 100));
            checkPeerBoardAgreement(game, bad, 20);
            checkPeerBoardAgreement(game, bad, 40);
            Object.assign(game.own, status);
            expect(checkPeerBoardAgreement(game, bad, 60)).toBeNull();
            expect(game._desyncCount).toBe(0);
            expect(game._requestResync).not.toHaveBeenCalled();
        },
    );

    it('keeps the previous placement available if a request is declined', () => {
        const game = makeGame();
        game._requestResync.mockReturnValueOnce(false);
        const bad = snapshot(board(0, 100));
        checkPeerBoardAgreement(game, bad, 20);
        checkPeerBoardAgreement(game, bad, 40);
        checkPeerBoardAgreement(game, bad, 60);
        game.own.gameState = board(1, 50);
        expect(checkPeerBoardAgreement(game, snapshot(board(0, 0)), 80)).toBe('agree');
        expect(game._requestResync).toHaveBeenCalledTimes(1);
    });

    it('rechecks a suppressed request after three fresh differences and rate limits a sent one', () => {
        const game = makeGame();
        const bad = snapshot(board(0, 100));
        game._requestResync.mockReturnValueOnce(false);
        for (let i = 0; i < 5; i++) checkPeerBoardAgreement(game, bad, 10_000 + i * 100);
        expect(game._requestResync).toHaveBeenCalledTimes(1);
        checkPeerBoardAgreement(game, bad, 10_500);
        expect(game._requestResync).toHaveBeenCalledTimes(2);
        for (let i = 0; i < 4; i++) checkPeerBoardAgreement(game, bad, 13_200 + i * 100);
        expect(game._requestResync).toHaveBeenCalledTimes(2);
        checkPeerBoardAgreement(game, bad, 13_501);
        expect(game._requestResync).toHaveBeenCalledTimes(3);
    });

    it('lets an agreeing comparison clear a run of differences', () => {
        const game = makeGame();
        game.own.gameState = board(1, 50);
        checkPeerBoardAgreement(game, snapshot(board(1, 100)), 1);
        checkPeerBoardAgreement(game, snapshot(board(1, 100)), 2);
        expect(checkPeerBoardAgreement(game, snapshot(board(1, 50)), 3)).toBe('agree');
        checkPeerBoardAgreement(game, snapshot(board(1, 100)), 4);
        expect(game._requestResync).not.toHaveBeenCalled();
    });

    it('forgets the last round: a new round\'s sequence starts over', () => {
        const history = new PeerBoardHistory();
        history.record(board(0, 900), 1);
        history.record(board(0, 0), 2);
        expect(history.compare(board(0, 0))).toBe('agree');
    });

    it('remembers holes without treating theme colours or cell IDs as gameplay', () => {
        const history = new PeerBoardHistory();
        const grid = [[null, { color: 'blue', id: 7 }]];
        history.record({ ...board(1, 50), boardGrid: grid });
        grid[0].reverse(); // same cell count, different hole in the live grid
        expect(history.compare({ ...board(1, 50), grid })).toBe('differ');
        expect(history.compare({ ...board(1, 50), grid: [[null, { color: 'red' }]] })).toBe('agree');
    });

    it('does not rewrite unchanged history during a fall or a cosmetic change', () => {
        const history = new PeerBoardHistory();
        const grid = [[null, null], [null, { color: 'blue' }]];
        const piece = { ...board(1, 50), boardGrid: grid, piecesPlaced: 5 };
        const write = vi.spyOn(history.byPiece, 'set');
        history.record(piece);
        for (let y = 0; y < 15; y++) {
            piece.currentPiece.y = y;
            grid[1][1] = { color: 'red', id: y };
            history.record(piece);
            expect(history.compare({ ...piece, grid })).toBe('agree');
        }
        expect(write).toHaveBeenCalledTimes(1);
    });

    it('finds an in-place hole change after a matching prefix and the same board version', () => {
        const history = new PeerBoardHistory();
        const grid = Array.from({ length: 24 }, () => Array(10).fill(null));
        grid[0][9] = { type: 'I' };
        grid[23][2] = { type: 'Z' };
        const state = {
            ...board(1, 50), boardGrid: grid, piecesPlaced: 5, boardVersion: 1,
        };
        const original = structuredClone(grid);
        history.record(state);
        grid[23].reverse();
        history.record(state);
        expect(history.compare({ ...state, grid: original })).toBe('differ');
        expect(history.compare({ ...state, grid })).toBe('agree');
        grid[0][9] = null;
        expect(history.compare({ ...state, grid })).toBe('differ');
        history.record(state);
        expect(history.compare({ ...state, grid })).toBe('agree');
    });

    it('refreshes score, lines, blind and missing grids for the same piece', () => {
        const history = new PeerBoardHistory();
        const live = {
            ...board(1, 50), piecesPlaced: 5, boardGrid: [[null]], blind: { pieceTicks: 1 },
        };
        history.record(live);
        for (const change of [{ score: 100 }, { lines: 1 }, { blind: { pieceTicks: 0 } }]) {
            const previous = { ...live };
            Object.assign(live, change);
            history.record(live);
            expect(history.compare(previous)).toBe('differ');
            expect(history.compare(live)).toBe('agree');
        }
        history.record({ ...live, boardGrid: null });
        expect(history.compare({ ...live, grid: [[1]] })).toBe('agree');
        history.record(live);
        expect(history.compare({ ...live, grid: [[1]] })).toBe('differ');
    });

    it('refreshes an older placement before eviction and forgets the newest on clear', () => {
        const history = new PeerBoardHistory(2);
        const first = { ...board(0, 0), piecesPlaced: 1 };
        const second = { ...first, piecesPlaced: 2 };
        const third = { ...first, piecesPlaced: 3 };
        for (const state of [first, second, first, first, third]) history.record(state);
        expect(history.compare(first)).toBe('agree');
        expect(history.compare(second)).toBeNull();
        expect(history.compare(third)).toBe('agree');
        expect(history.compare(board(0, 0))).toBeNull();
        history.clear();
        history.record(third);
        expect(history.compare(board(0, 0))).toBe('agree');
        history.record(third, 2);
        expect(history.compare(third)).toBe('agree');
    });

    it('compares the blind on the next lock independently of animation clocks', () => {
        const history = new PeerBoardHistory();
        history.record({ ...board(0, 0), blind: { pieceTicks: 30, clockMs: 42 } });
        expect(history.compare({ ...board(0, 0), blind: { pieceTicks: 30, clockMs: 11 } })).toBe('agree');
        expect(history.compare({ ...board(0, 0), blind: { pieceTicks: 0, clockMs: 42 } })).toBe('differ');
    });

    it('keeps stale and barrier-blocked frames out of the mismatch threshold', () => {
        const game = makeGame();
        const bad = snapshot(board(0, 100));
        checkPeerBoardAgreement(game, bad, 10_000);
        checkPeerBoardAgreement(game, bad, 10_001);
        expect(checkPeerBoardAgreement(game, { ...bad, roundGeneration: 1 }, 10_002)).toBeNull();
        game._pendingRoundStart = () => {};
        expect(checkPeerBoardAgreement(game, bad, 10_003)).toBeNull();
        game._pendingRoundStart = null;
        game.roundGeneration += 1;
        expect(checkPeerBoardAgreement(game, bad, 10_004)).toBe('differ');
        expect(game._requestResync).not.toHaveBeenCalled();
    });

    it('does not record or compare mid-cascade', () => {
        const history = new PeerBoardHistory();
        history.record({ ...board(0, 0), isProcessingPhysics: true }, 0);
        expect(history.compare(board(0, 0))).toBeNull();
    });
});
