/**
 * The legacy Local Multiplayer loop treats a stalled frame like single player does
 * (gameplay-frame-tail-hardening.test.js §4; audit 2026-10-13: INPUT-11). DAS and
 * gravity advance by at most MAX_SIMULATION_DELTA_MS per frame, so a hitch cannot
 * teleport a held piece. Wall-clock timers still see the real elapsed time.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { startLocalMultiplayerModeLoop } from '../../src/core/game-modes/local-multiplayer-loop.js';
import { GameState, MAX_SIMULATION_DELTA_MS, spawnPiece } from '../../src/core/game.js';
import { createBoardGrid } from '../../src/core/board.js';

let frame;
let updateDAS;

beforeEach(() => {
    frame = null;
    updateDAS = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (callback) => { frame = callback; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('window', {
        inputController: { updateDAS },
        gamepadController: { advanceGameplayInput: vi.fn() },
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function fallingPlayer(overrides = {}) {
    return {
        isAlive: true,
        hitStopRemaining: 0,
        isProcessingPhysics: false,
        currentPiece: { shape: [[1]], x: 0, y: 0 },
        boardGrid: createBoardGrid(),
        lockedPieces: [],
        dropCounter: 0,
        dropInterval: 1000,
        blind: null,
        ...overrides,
    };
}

/** Start the legacy loop with its previous frame at t = 1000 ms. */
function startLoop(players) {
    const mode = {
        _gameLoopGeneration: 0,
        isRunning: true,
        multiplayerState: {
            isGameOver: false,
            isPaused: false,
            lastTime: 1000,
            numPlayers: players.length,
            players,
            playerPaused: players.map(() => false),
        },
        matchConfig: {},
        deps: { soundManager: { sfxPlayer: { playDrop: vi.fn() } } },
        botManager: { update: vi.fn() },
        _localSimulationLoop: { fixedTickEnabled: false, transitionGeneration: 0 },
        _getPhysicsCallbacks: () => null,
        _updateMultiplayerStats: vi.fn(),
        _syncBoardScenes: vi.fn(),
    };
    startLocalMultiplayerModeLoop(mode);
    return mode;
}

describe('Local Multiplayer legacy loop frame clamp', () => {
    it('keeps gravity deadlines independent across active and paused seats', async () => {
        const players = [0, 5, 10, 0].map((hitStopRemaining) => {
            const player = new GameState({ lockStyle: 'gravity' });
            player.isAlive = true;
            player.hitStopRemaining = hitStopRemaining;
            player.dropInterval = 20;
            player.nextPieces = ['O', 'O'];
            spawnPiece(player);
            player.currentPiece.y = player.boardGrid.length - 3;
            return player;
        });
        const mode = startLoop(players);
        mode._getPhysicsCallbacks = (seat) => ({ spawnPiece: () => spawnPiece(players[seat - 1]) });
        mode.multiplayerState.playerPaused[3] = true;
        frame(1049);
        await Promise.all(players.map((player) => player.latestPhysicsPromise));
        expect(players.map((player) => player.pieceSpawnTime)).toEqual([40, 45, 0, 0]);
        expect(players.map((player) => player.lockedPieces.length)).toEqual([1, 1, 0, 0]);
        mode.multiplayerState.playerPaused[3] = false;
        frame(1061);
        await Promise.all(players.map((player) => player.latestPhysicsPromise));
        expect(players.map((player) => player.pieceSpawnTime)).toEqual([40, 45, 50, 0]);
        expect(players.map((player) => player.dropCounter)).toEqual([1, 16, 0, 12]);
    });

    it('clamps a stalled frame for DAS and gravity, as single player does', () => {
        const player = fallingPlayer();
        startLoop([player]);

        frame(1500); // a 500 ms hitch

        expect(updateDAS).toHaveBeenCalledExactlyOnceWith(MAX_SIMULATION_DELTA_MS);
        expect(window.gamepadController.advanceGameplayInput)
            .toHaveBeenCalledExactlyOnceWith(1500, MAX_SIMULATION_DELTA_MS);
        expect(player.dropCounter).toBe(MAX_SIMULATION_DELTA_MS);
        expect(player.currentPiece.y).toBe(0);
    });

    it('leaves ordinary frames untouched', () => {
        const player = fallingPlayer();
        startLoop([player]);

        frame(1016);

        expect(updateDAS).toHaveBeenCalledExactlyOnceWith(16);
        expect(player.dropCounter).toBe(16);
    });

    it('resumes each seat at its own hit-stop boundary without holding DAS', () => {
        const players = [0, 10, 30, 70].map((hitStopRemaining) => fallingPlayer({ hitStopRemaining }));
        startLoop(players);
        frame(1016);
        expect(players.map((p) => p.dropCounter)).toEqual([16, 6, 0, 0]);
        frame(1031);
        expect(players.map((p) => p.dropCounter)).toEqual([31, 21, 1, 0]);
        expect(players.map((p) => p.hitStopRemaining)).toEqual([0, 0, 0, 39]);
        expect(updateDAS.mock.calls).toEqual([[16], [15]]);
        frame(1140);
        expect(players.map((p) => p.dropCounter)).toEqual([81, 71, 51, 50]);
    });

    it('excludes a menu pause from bot reaction time, including a pause without any frames', () => {
        const mode = startLoop([fallingPlayer()]);
        frame(1016);
        mode.multiplayerState.isPaused = true;
        frame(5016);
        // BaseGameMode.onResume rebases the simulation clock.
        mode.multiplayerState.lastTime = 11016;
        mode.multiplayerState.isPaused = false;
        frame(11032);
        mode.multiplayerState.lastTime = 12032;
        frame(12048);
        expect(mode.botManager.update.mock.calls).toEqual([[16, 1016], [16, 1032], [16, 1048]]);
        expect(window.gamepadController.advanceGameplayInput).toHaveBeenLastCalledWith(12048, 16);
    });

    it('expires wall-clock timers on the real elapsed time', () => {
        const stopped = fallingPlayer({ hitStopRemaining: 70 });
        // A hidden cell whose blind clock stands 100 ms into a 160 ms blind tick.
        const blinded = fallingPlayer({
            blind: { clockMs: 100, pieceTicks: 0, version: 0 },
            lockedPieces: [{ pieceId: 1, x: 0, y: 23, shape: [[1]], blindTicks: 2 }],
        });
        const mode = startLoop([stopped, blinded]);

        frame(1108);

        expect(stopped.hitStopRemaining).toBe(0);
        expect(blinded.lockedPieces[0].blindTicks).toBe(1); // 208 ms: one blind tick passed
        expect(blinded.blind.clockMs).toBeCloseTo(48, 6);
        expect(mode.botManager.update).toHaveBeenCalledExactlyOnceWith(108, 1108);
    });
});
