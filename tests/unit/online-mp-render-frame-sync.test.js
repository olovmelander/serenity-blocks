/**
 * @fileoverview Pinning tests for P0-2 (ONLINE_MP_PERFORMANCE_REVIEW_2026-07-18
 * §2.2): RENDER_FRAME payloads emitted from the unified loop's own rAF
 * (detail.fromLoopFrame) must be processed SYNCHRONOUSLY — deferring them to a
 * fresh rAF settled into a 2-frame cycle that halved MP's render rate.
 * Out-of-frame emits keep the rAF-batched path, and a pending deferred detail
 * plus a loop-frame detail must never double-process. Also pins the producer
 * side: the pre-allocated payload is REUSED every frame, so renderAllPlayers
 * must stamp fromLoopFrame unconditionally (a stale true must never leak).
 */

import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as queueUI from '../../src/ui/next-queue-ui.js';
import { OpponentWatchManager } from '../../src/ui/opponent-watch-manager.js';
import { UnifiedMultiplayerLoop } from '../../src/core/multiplayer/unified-game-loop.js';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { FFAGameStateP2P } from '../../src/core/multiplayer/ffa-p2p-game-state.js';
import {
    MULTIPLAYER_EVENTS,
    emitMultiplayerEvent,
    onMultiplayerEvent,
} from '../../src/events/multiplayer-events.js';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({
    BoardJuice: class BoardJuice {},
}));

function createMode() {
    const rafCallbacks = [];
    vi.stubGlobal('requestAnimationFrame', vi.fn((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
    }));
    const mode = Object.assign(Object.create(OnlineMultiplayerMode.prototype), {
        _renderFrameScheduled: false,
        _pendingRenderDetail: null,
        _processRenderFrame: vi.fn(),
    });
    const flushRaf = () => {
        const callbacks = rafCallbacks.splice(0);
        callbacks.forEach((cb) => cb());
    };
    return { mode, rafCallbacks, flushRaf };
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('OnlineMultiplayerMode._handleRenderFrame (§2.2 synchronous loop frames)', () => {
    it('processes a loop-frame detail synchronously with zero rAF use', () => {
        const { mode } = createMode();
        const detail = { players: [], playerCount: 0, fromLoopFrame: true };

        mode._handleRenderFrame(detail);

        expect(mode._processRenderFrame).toHaveBeenCalledTimes(1);
        expect(mode._processRenderFrame).toHaveBeenCalledWith(detail);
        expect(globalThis.requestAnimationFrame).not.toHaveBeenCalled();
        expect(mode._pendingRenderDetail).toBeNull();
        expect(mode._renderFrameScheduled).toBe(false);
    });

    it('keeps deferring out-of-frame details to the next rAF', () => {
        const { mode, flushRaf } = createMode();
        const detail = { players: [], playerCount: 0, fromLoopFrame: false };

        mode._handleRenderFrame(detail);
        expect(mode._processRenderFrame).not.toHaveBeenCalled();
        expect(mode._renderFrameScheduled).toBe(true);

        flushRaf();
        expect(mode._processRenderFrame).toHaveBeenCalledTimes(1);
        expect(mode._processRenderFrame).toHaveBeenCalledWith(detail);
        expect(mode._pendingRenderDetail).toBeNull();
        expect(mode._renderFrameScheduled).toBe(false);
    });

    it('a hand-built detail without the flag stays deferred', () => {
        const { mode } = createMode();

        mode._handleRenderFrame({ players: [] }); // no fromLoopFrame at all

        expect(mode._processRenderFrame).not.toHaveBeenCalled();
        expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(1);
    });

    it('never double-processes when a deferred detail is pending and a loop-frame detail arrives', () => {
        const { mode, flushRaf } = createMode();
        const deferred = { players: [], playerCount: 0, fromLoopFrame: false };
        const loopDetail = { players: [], playerCount: 0, fromLoopFrame: true };

        mode._handleRenderFrame(deferred); // schedules a rAF, sets pending
        mode._handleRenderFrame(loopDetail); // sync path clears pending

        expect(mode._processRenderFrame).toHaveBeenCalledTimes(1);
        expect(mode._processRenderFrame).toHaveBeenCalledWith(loopDetail);

        // The already-scheduled rAF callback must find pending === null and no-op.
        flushRaf();
        expect(mode._processRenderFrame).toHaveBeenCalledTimes(1);

        // And the scheduler flag reset so the NEXT out-of-frame emit re-schedules.
        expect(mode._renderFrameScheduled).toBe(false);
        mode._handleRenderFrame(deferred);
        flushRaf();
        expect(mode._processRenderFrame).toHaveBeenCalledTimes(2);
    });
});

describe('online boards follow the active room and authority', () => {
    const seat = (steamId, x = 1) => ({
        steamId,
        name: steamId,
        color: '#cf0123',
        gameState: { boardGrid: [[x]], currentPiece: { x } },
    });

    function stage() {
        vi.stubGlobal('document', { getElementById: () => null });
        return Object.assign(new OnlineMultiplayerMode({}), {
            steamNetworking: { steamId: 'A', isHost: false },
            ffaGameState: { players: new Map(), isHost: false },
            matchResultsModal: {},
            _standingsFinal: true,
            _clearDeathState: vi.fn(),
            opponentWatchManager: { updateFromState: vi.fn(), setPlayers: vi.fn(), destroy: vi.fn() },
        });
    }

    it.each(['host', 'peer', 'spectator'])('keeps the %s offline card in sync with held seats', (role) => {
        const { flushRaf } = createMode();
        const mode = stage();
        const { players } = mode.ffaGameState;
        const { updateFromState, setPlayers } = mode.opponentWatchManager;
        mode.ffaGameState.isHost = role === 'host';
        mode.ffaGameState.isSpectator = role === 'spectator';
        const held = { ...seat('B'), isAlive: false, isDisconnected: true };
        players.set('B', held);
        // Presence is in the reliable roster. A board sample can omit it
        // or outlive a reconnect, especially on the spectator's next draw.
        const sample = { steamId: 'B', isAlive: false, grid: [[1]] };
        const draw = role === 'spectator' ? flushRaf : () => {
            mode._processRenderFrame({ players: [{ ...seat('B'), isAlive: false }] });
        };
        if (role === 'spectator') mode._startSpectatorRenderLoop();
        const latest = () => updateFromState.mock.calls.at(-1)[0][0];
        mode._handleStateUpdate({ players: [sample] });
        expect(latest().isDisconnected).toBe(true);
        draw();
        expect(latest().isDisconnected).toBe(true);
        expect(setPlayers.mock.calls.at(-1)[0][0].isDisconnected).toBe(true);
        held.isDisconnected = false;
        draw();
        expect(latest().isDisconnected).toBe(false);
        mode._handleStateUpdate({ players: [{ ...sample, isDisconnected: true }] });
        expect(latest().isDisconnected).toBe(false);
        draw();
        expect(latest().isDisconnected).toBe(false);
    });

    it('clears the offline flag on reused slots without a roster entry', () => {
        const mode = stage();
        const { updateFromState } = mode.opponentWatchManager;
        mode._processRenderFrame({ players: [{ ...seat('B'), isDisconnected: true }] });
        expect(updateFromState.mock.calls.at(-1)[0][0].isDisconnected).toBe(true);
        mode._processRenderFrame({ players: [seat('C')] });
        expect(updateFromState.mock.calls.at(-1)[0][0].isDisconnected).toBe(false);
    });

    it.each([0, -3600000, 3600000])('paces both standings writers through a %i ms wall jump', (jump) => {
        vi.useFakeTimers();
        const mode = stage();
        mode._standingsFinal = false;
        const updatePlayers = vi.fn();
        mode.scoreboard = { updatePlayers };
        const received = {
            steamId: 'B', color: '#cf0123', grid: [[1]], score: 50,
        };
        const snapshot = { players: [received] };
        const live = seat('B', 2);
        live.gameState.score = 200;
        mode._handleStateUpdate(snapshot);
        const paint = () => mode._processRenderFrame({ players: [seat('A'), live] });
        vi.setSystemTime(Date.now() + jump);
        vi.advanceTimersByTime(100);
        paint();
        expect(updatePlayers).toHaveBeenCalledOnce();
        vi.advanceTimersByTime(151);
        paint();
        expect(updatePlayers).toHaveBeenCalledTimes(2);
        expect(updatePlayers.mock.calls.at(-1)[0].find((player) => player.id === 'B').score).toBe(200);
        mode._handleStateUpdate(snapshot);
        expect(updatePlayers).toHaveBeenCalledTimes(2);
    });

    it.each([0, -3600000, 3600000])('shows the latest settled grid after a %i ms wall jump', (jump) => {
        vi.useFakeTimers();
        const mode = stage();
        const receive = (seq) => mode._handleStateUpdate({
            snapshotSeq: seq, simTick: 2 * seq, players: [{ steamId: 'B', grid: [[seq]] }],
        });
        receive(1);
        vi.setSystemTime(Date.now() + jump);
        vi.advanceTimersByTime(35);
        receive(2);
        vi.advanceTimersByTime(300);
        mode._processRenderFrame({ players: [seat('A'), seat('B', 7)] });
        const [boards] = mode.opponentWatchManager.updateFromState.mock.calls.at(-1);
        expect(boards[0].grid).toEqual([[2]]);
    });

    it.each([false, true])('paints this frame’s sample after each driver start (spectator %s)', (spectator) => {
        const callbacks = new Map();
        let id = 0;
        vi.stubGlobal('requestAnimationFrame', (fn) => {
            id += 1;
            callbacks.set(id, fn);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (key) => callbacks.delete(key));
        const frame = () => {
            for (const key of [...callbacks.keys()]) {
                const draw = callbacks.get(key);
                callbacks.delete(key);
                draw?.(performance.now());
            }
        };
        const mode = stage();
        const loop = new UnifiedMultiplayerLoop();
        Object.assign(mode.ffaGameState, { unifiedLoop: loop, isSpectator: spectator });
        let sample;
        const paints = [];
        const watcher = Object.assign(Object.create(OpponentWatchManager.prototype), mode.opponentWatchManager, {
            updateFromState: ([board]) => { sample = board.grid[0][0]; },
            _animate: () => paints.push(sample),
        });
        mode.opponentWatchManager = watcher;
        let x = 1;
        loop.onRender = () => mode._handleRenderFrame({
            players: [seat('A'), seat('B', x)], fromLoopFrame: true,
        });
        const start = () => (spectator ? mode._startSpectatorRenderLoop() : loop.start());
        const stop = () => (spectator ? mode._stopSpectatorRenderLoop() : loop.stop());
        const present = (value) => {
            x = value;
            mode._latestSnapshotPlayers = [{ steamId: 'B', grid: [[x]] }];
            frame();
            expect(callbacks.size).toBe(2);
        };

        // MATCH_PREPARING starts the field first, before either render driver.
        watcher.startAnimationLoop();
        start();
        present(1);
        present(2);
        stop();
        start();
        present(3);
        present(4);
        stop();
        watcher.stopAnimationLoop();
        expect(callbacks.size).toBe(0);
        expect(paints).toEqual([1, 2, 3, 4]);
    });

    it('uses the sampled clear and blind cells on the first paint and subsequent draws', () => {
        const mode = stage();
        const watch = mode.opponentWatchManager;
        const blind = { cells: [[10, 4]] };
        const frame = {
            steamId: 'B', currentPiece: null, grid: [[1]], blind,
        };
        mode._handleStateUpdate({ players: [frame] });
        const [metadata] = watch.updateFromState.mock.calls[0];
        expect(metadata[0]).not.toHaveProperty('blind');
        const live = seat('B', 5);
        live.gameState.blind = { cells: [] };
        mode._processRenderFrame({ players: [seat('A'), live] });
        const expected = { currentPiece: null, grid: [[1]], blind };
        const [roster] = watch.setPlayers.mock.calls[0];
        expect(roster.find((p) => p.id === 'B')).toMatchObject(expected);
        mode._processRenderFrame({ players: [seat('A'), live] });
        const [boards] = watch.updateFromState.mock.calls.at(-1);
        expect(boards[0]).toMatchObject(expected);
    });

    it.each([false, true])('keeps a spectator seat through respawn (late delta %s)', (late) => {
        const mode = stage();
        const watch = mode.opponentWatchManager;
        mode.ffaGameState.isSpectator = true;
        const callbacks = [];
        vi.stubGlobal('requestAnimationFrame', (callback) => callbacks.push(callback));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const live = { ...seat('B', 4), isAlive: true };
        mode.ffaGameState.players.set('B', live);
        const snapshot = {
            roundGeneration: 1,
            snapshotSeq: 8,
            players: [
                { steamId: 'C', grid: [[1]], isAlive: true },
                {
                    steamId: 'B', grid: [[9]], currentPiece: null, isAlive: false,
                },
            ],
        };
        mode._startSpectatorRenderLoop();
        if (!late) mode._handleStateUpdate(snapshot);
        live._respawnFence = { roundGeneration: 1, snapshotSeq: 8 };
        mode.snapshotInterpolator.reset('B');
        if (late) mode._handleStateUpdate(snapshot);
        callbacks.shift()();
        const [first] = watch.updateFromState.mock.calls.at(-1);
        expect(first.map((p) => p.steamId)).toEqual(['C', 'B']);
        expect(first[1]).toMatchObject({ isAlive: true, grid: [[4]], currentPiece: { x: 4 } });
        expect(mode.snapshotInterpolator.playerBuffers.has('B')).toBe(false);
        mode._handleStateUpdate({
            ...snapshot,
            snapshotSeq: 9,
            players: [snapshot.players[0], { steamId: 'B', grid: [[5]], isAlive: true }],
        });
        callbacks.shift()();
        expect(watch.updateFromState.mock.calls.at(-1)[0][1].grid).toEqual([[5]]);
        expect(watch.setPlayers).toHaveBeenCalledOnce();
        mode._stopSpectatorRenderLoop();
    });

    it.each(['peer', 'spectator'])('keeps the %s preview with the sampled lock on roster and frame paints', (role) => {
        vi.useFakeTimers();
        const { flushRaf } = createMode();
        const mode = stage();
        const watch = mode.opponentWatchManager;
        const spectator = role === 'spectator';
        mode.ffaGameState.isSpectator = spectator;
        if (spectator) mode._startSpectatorRenderLoop();
        const before = {
            steamId: 'B', lockSeq: 4, grid: [[1]], currentPiece: { type: 'I' }, nextPieces: ['T', 'O', 'Z'],
        };
        const after = {
            steamId: 'B', lockSeq: 5, grid: [[2]], currentPiece: { type: 'T' }, nextPieces: ['O', 'Z', 'J'],
        };
        const draw = spectator ? flushRaf : () => {
            mode._processRenderFrame({ players: [{ ...seat('B'), gameState: after }] });
        };
        const sample = ({ grid, currentPiece, nextPieces }) => ({ grid, currentPiece, nextPieces });
        mode._handleStateUpdate({ snapshotSeq: 1, players: [before] });
        vi.advanceTimersByTime(33);
        mode._handleStateUpdate({ snapshotSeq: 2, players: [after] });
        draw();
        expect(watch.setPlayers.mock.calls[0][0][0]).toMatchObject(sample(before));
        expect(watch.updateFromState.mock.calls.at(-1)[0][0]).toMatchObject(sample(before));
        vi.advanceTimersByTime(100);
        draw();
        expect(watch.updateFromState.mock.calls.at(-1)[0][0]).toMatchObject(sample(after));
    });

    it('does not replace a buffered preview from the metadata path between draws', () => {
        const mode = stage();
        mode._handleStateUpdate({ players: [{ steamId: 'B', frags: 5, nextPieces: ['T'] }] });
        const [metadata] = mode.opponentWatchManager.updateFromState.mock.calls[0];
        expect(metadata[0].frags).toBe(5);
        expect(metadata[0]).not.toHaveProperty('nextPieces');
    });

    it('draws live opponent boards after promotion even with an older snapshot buffered', () => {
        const mode = stage();
        mode._handleStateUpdate({
            players: [{
                steamId: 'B', currentPiece: { x: 1 }, grid: [[1]], nextPieces: ['L'],
            }],
        });
        mode.ffaGameState.isHost = true;
        const live = seat('B', 5);
        live.gameState.nextPieces = ['S'];
        mode._processRenderFrame({ players: [seat('A'), live] });
        const [boards] = mode.opponentWatchManager.updateFromState.mock.calls.at(-1);
        expect(boards[0]).toMatchObject({ currentPiece: { x: 5 }, grid: [[5]], nextPieces: ['S'] });
    });

    it.each([
        MULTIPLAYER_EVENTS.HOST_MIGRATED, MULTIPLAYER_EVENTS.ROUND_RESTART,
    ])('retires the old spectator and player streams on %s', (event) => {
        const mode = stage();
        mode._ensureMatchResultsModal();
        mode._registerEffectHandlers();
        try {
            mode._handleStateUpdate({ players: [{ steamId: 'B', grid: [[1]] }] });
            emitMultiplayerEvent(event, { newHostId: 'B' });
            expect(mode._latestSnapshotPlayers).toBeNull();
            expect(mode.snapshotInterpolator.playerBuffers.size).toBe(0);
        } finally {
            mode.cleanupHandlers.forEach((cleanup) => cleanup());
        }
    });

    it('reuses the active seat list until its length changes and clears it on a reset', () => {
        const mode = stage();
        const watch = mode.opponentWatchManager;
        const frame = (...opponents) => {
            mode._processRenderFrame({ players: opponents.map((id) => seat(id)) });
            return watch.updateFromState.mock.calls.at(-1)[0];
        };
        const both = frame('B', 'C');
        expect(frame('B', 'C')).toBe(both);
        expect(frame('C', 'B').map((p) => p.id)).toEqual(['C', 'B']);
        const one = frame('B');
        expect(one.map((p) => p.id)).toEqual(['B']);
        expect(mode._opponentSlots[1].grid).toBeNull();
        expect(frame('B')).toBe(one);
        mode._resetRenderFrames();
        expect(frame('D')).not.toBe(one);
        expect(frame('D', 'E').map((p) => p.id)).toEqual(['D', 'E']);
    });

    it('checks only visible local previews and clears a previous round even when the new bag is empty', () => {
        const mode = stage();
        mode.mainBoardScene = { syncFromGameState: vi.fn() };
        const me = seat('A');
        const bag = ['T', 'O', 'Z', 'I', 'J'];
        me.gameState.nextPieces = bag;
        const paint = () => mode._processRenderFrame({ players: [me] });
        const draw = vi.spyOn(queueUI, 'updateNextQueue');
        const slice = vi.spyOn(bag, 'slice');
        try {
            paint();
            slice.mockClear();
            for (let frame = 0; frame < 60; frame++) paint();
            bag[3] = 'L';
            paint();
            expect(slice).not.toHaveBeenCalled();
            expect(draw).toHaveBeenCalledOnce();
            bag[1] = 'S';
            paint();
            expect(draw).toHaveBeenCalledTimes(2);
            mode._resetRenderFrames();
            me.gameState.nextPieces = [];
            paint();
            paint();
            expect(draw).toHaveBeenCalledTimes(3);
            expect(draw).toHaveBeenLastCalledWith([], 'online-next-queue-container');
        } finally {
            draw.mockRestore();
            slice.mockRestore();
        }
    });

    it('finds the local board after spectating and a roster reorder', () => {
        const mode = stage();
        const syncFromGameState = vi.fn();
        mode.mainBoardScene = { syncFromGameState };
        const me = seat('A');
        mode._processRenderFrame({ players: [seat('B')] });
        mode._processRenderFrame({ players: [me, seat('B')] });
        mode._processRenderFrame({ players: [seat('B'), me] });
        mode._processRenderFrame({ players: [seat('B'), me], playerCount: 1 });
        expect(syncFromGameState.mock.calls).toEqual([[me.gameState], [me.gameState]]);
    });

    it('releases departed seats and cancels pending draws when a stage closes', () => {
        const { flushRaf } = createMode();
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const mode = stage();
        for (let i = 0; i < 32; i++) {
            const steamId = String(i);
            mode._handleStateUpdate({ players: [{ steamId, grid: [[i]] }] });
            mode._processRenderFrame({ players: [seat(steamId)] });
        }
        expect([...mode.snapshotInterpolator.playerBuffers.keys()]).toEqual(['31']);
        expect([...mode.playerColors.keys()]).toEqual(['31']);
        mode._handleRenderFrame({ players: [seat('31')] });
        mode._cleanupGameRendering();
        mode._processRenderFrame = vi.fn();
        flushRaf();
        expect(mode._processRenderFrame).not.toHaveBeenCalled();
        expect(globalThis.cancelAnimationFrame).toHaveBeenCalledTimes(1);
        expect(mode.snapshotInterpolator.playerBuffers.size).toBe(0);
        expect(mode.playerColors.size).toBe(0);
        expect(mode._opponentSlots.every((slot) => !slot.grid && !slot.currentPiece)).toBe(true);
    });
});

describe('FFAGameStateP2P.renderAllPlayers fromLoopFrame stamping (reused payload)', () => {
    function createRenderState() {
        const player = {
            name: 'Host',
            color: '#fff',
            gameState: {},
            garbageQueue: null,
            isAlive: true,
            awaitingSpawn: false,
            frags: 0,
        };
        return Object.assign(Object.create(FFAGameStateP2P.prototype), {
            localPlayerId: 'HOST',
            players: new Map([['HOST', player]]),
            _renderPayload: {
                players: [{
                    steamId: null,
                    name: null,
                    color: null,
                    gameState: null,
                    garbageQueue: null,
                    isLocal: false,
                    isAlive: true,
                    awaitingSpawn: false,
                    frags: 0,
                }],
                playerCount: 0,
                fromLoopFrame: false,
            },
        });
    }

    it('leaves watch-only pages to the snapshot renderer, including on resync', () => {
        const state = createRenderState();
        state.isSpectator = true;
        const render = vi.fn();
        const unsubscribe = onMultiplayerEvent(MULTIPLAYER_EVENTS.RENDER_FRAME, render);
        try {
            state.renderAllPlayers();
            state.renderAllPlayers(true);
        } finally {
            unsubscribe();
        }
        expect(render).not.toHaveBeenCalled();
    });

    it('stamps the flag unconditionally so a stale true cannot leak into an out-of-frame emit', () => {
        const state = createRenderState();
        const seen = [];
        const unsubscribe = onMultiplayerEvent(
            MULTIPLAYER_EVENTS.RENDER_FRAME,
            (payload) => seen.push(payload.fromLoopFrame),
        );

        try {
            state.renderAllPlayers(true); // loop frame
            state.renderAllPlayers(); // out-of-frame (e.g. input echo) — same object
            state.renderAllPlayers(true);
            state.renderAllPlayers(false);
        } finally {
            unsubscribe();
        }

        expect(seen).toEqual([true, false, true, false]);
        expect(state._renderPayload.fromLoopFrame).toBe(false);
        expect(state._renderPayload.playerCount).toBe(1);
    });
});
