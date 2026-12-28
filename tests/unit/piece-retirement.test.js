import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { GameState, spawnPiece } from '../../src/core/game.js';
import { piecePool } from '../../src/utils/object-pool.js';
import { SinglePlayerMode } from '../../src/core/game-modes/SinglePlayerMode.js';
import { InfinityMode } from '../../src/core/game-modes/InfinityMode.js';
import { LocalMultiplayerMode } from '../../src/core/game-modes/LocalMultiplayerMode.js';
import { MultiPlayerState } from '../../src/core/multi-player-state.js';
import { OdysseyBotMatch } from '../../src/core/odyssey/OdysseyBotMatch.js';
import { GameplayHybridEngine } from '../../src/core/odyssey/GameplayHybridEngine.js';
import { getLevelById } from '../../src/core/odyssey/data/levels.js';
import { retireOdysseyLevelSession } from '../../src/core/odyssey/odyssey-level-session.js';
import { showOdysseyGoalReached } from '../../src/ui/odyssey/odyssey-goal-flourish.js';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch,
} from './helpers/session-wire.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));

function spawn(state) {
    state.nextPieces.unshift('T');
    spawnPiece(state);
    return state;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('window', {});
    installSessionDom(vi);
});

afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('piece lifetime on leaving a mode', () => {
    it.each([
        ['Single Player', SinglePlayerMode],
        ['Infinity', InfinityMode],
    ])('preserves the final pose in %s after pool reuse', async (_, Mode) => {
        const state = spawn(new GameState());
        const pose = structuredClone(state.currentPiece);
        const borrowed = state.currentPiece;
        const mode = Object.assign(new Mode({}), {
            isActive: true,
            isRunning: true,
            isRecording: false,
            gameState: state,
            _activeSession: { generation: 1, gameState: state, simulationClock: 'legacy-variable-v1' },
        });
        const result = await mode.onStop({ keepBoard: true });
        expect(piecePool.active.has(borrowed)).toBe(false);
        const fresh = spawn(new GameState());
        expect(fresh.currentPiece).toBe(borrowed);
        fresh.currentPiece.y += 4;
        fresh.currentPiece.shape[0].fill(9);
        expect(result.gameState.currentPiece).toEqual(pose);
        await mode.onStop();
        expect(piecePool.active.has(fresh.currentPiece)).toBe(true);
        fresh.reset();
    });

    it('releases only the captured local seats before pending physics settles', async () => {
        const mode = new LocalMultiplayerMode({});
        const old = new MultiPlayerState(4);
        old.reset();
        old.players.forEach(spawn);
        const poses = old.players.map((p) => structuredClone(p.currentPiece));
        const barrier = Promise.withResolvers();
        old.players[0].latestPhysicsPromise = barrier.promise;
        mode.multiplayerState = old;
        mode.isRunning = true;
        const before = piecePool.active.size;
        const stop = mode.onStop();
        expect(piecePool.active.size).toBe(before - 4);
        const replacement = new MultiPlayerState(2);
        replacement.reset();
        replacement.players.forEach(spawn);
        mode.multiplayerState = replacement;
        barrier.resolve();
        await stop;
        expect(old.players.map((p) => p.currentPiece)).toEqual(poses);
        expect(replacement.players.every((p) => piecePool.active.has(p.currentPiece))).toBe(true);
        replacement.reset();
    });

    it('releases the last solo piece on a goal and both boards on retiring an Odyssey duel', () => {
        const before = piecePool.active.size;
        const gameState = spawn(new GameState());
        showOdysseyGoalReached(null, { gameState });
        expect(gameState.currentPiece).toBeNull();
        expect(piecePool.active.size).toBe(before);
        const levelConfig = getLevelById(60);
        const hybridEngine = new GameplayHybridEngine();
        hybridEngine.configure(levelConfig);
        const session = { levelConfig, hybridEngine, gameState: hybridEngine.createGameState() };
        session.duel = new OdysseyBotMatch(session, { seed: 17 });
        spawn(session.gameState);
        session.duel.prepareBot();
        expect(piecePool.active.size).toBe(before + 2);
        retireOdysseyLevelSession(session);
        expect(piecePool.active.size).toBe(before);
    });

    it('retires removed online seats and all boards on session exit', async () => {
        const before = piecePool.active.size;
        const session = await buildSession(vi);
        try {
            await startSessionMatch(vi, session);
            const { host, peers: [peer], wire } = session;
            const hostSeat = host.players.get('P2').gameState;
            const peerSeat = peer.players.get('P2').gameState;
            spawn(peerSeat);
            const dropped = [hostSeat.currentPiece, peerSeat.currentPiece];
            expect(dropped.every((p) => piecePool.active.has(p))).toBe(true);
            host._finalizeRemovePlayer('P2');
            wire.drain();
            expect(peer.players.has('P2')).toBe(false);
            expect(dropped.every((p) => !piecePool.active.has(p))).toBe(true);
        } finally {
            disposeSession(session);
        }
        expect(piecePool.active.size).toBe(before);
    });
});
