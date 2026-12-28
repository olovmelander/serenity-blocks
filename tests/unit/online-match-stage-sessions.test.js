/**
 * The online mode's instance is cached for the whole app run, so what one session leaves behind
 * meets the next one. Each of these left the next match running with no stage: inputs hooked and
 * the game live, but no boards, the waiting room up and the match container hidden.
 */
import { EventEmitter } from 'node:events';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

import Phaser from 'phaser';
import { eventBus } from '../../src/events/event-bus.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { pulseFfaSession } from '../../src/core/multiplayer/ffa/presence.js';
import { OnlineMultiplayerMode } from '../../src/core/game-modes/OnlineMultiplayerMode.js';
import { SteamInviteManager } from '../../src/core/steam/steam-invite-manager.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../src/events/multiplayer-events.js';

vi.mock('phaser', () => ({ default: { Scale: {}, Game: vi.fn() } }));
vi.mock('../../src/rendering/phaser/board-scene.js', () => ({ createBoardScene: () => vi.fn() }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({
    BoardJuice: vi.fn(),
}));

/** The real session lifecycle; only what draws or reaches the DOM's far corners is stubbed. */
const STUBBED_METHODS = [
    '_hideOtherContainers', '_createOpponentBoards', '_initializeRightPanel',
    '_registerNetworkHandlers', '_setupInputHandlers', '_setupScoreboardOverlayHotkey',
    '_clearDeathState', '_suspendThemeForMatch', '_hookInputs', '_setupVisibilityHandler',
    '_clearLobbyRichPresence',
];

function makeMode() {
    const mode = new OnlineMultiplayerMode({});
    STUBBED_METHODS.forEach((name) => { mode[name] = vi.fn(); });
    mode.hud = { reset: vi.fn(), setPlayerName: vi.fn() };
    mode.boards = 0;
    mode.boardDelay = null;
    mode._createMainBoard = vi.fn(async () => {
        mode.boards += 1;
        mode.mainPhaserGame = { destroy: vi.fn() };
        if (mode.boardDelay) await mode.boardDelay;
    });
    return mode;
}

/** What a lobby entry gives the cached mode, a fresh game state each session. */
function enterLobby(mode) {
    mode.ffaGameState = { cleanup: vi.fn(), players: new Map() };
    mode.lobbyWaitingRoom = {
        show: vi.fn(), hide: vi.fn(), destroy: vi.fn(), setLobbyType: vi.fn(), gameState: mode.ffaGameState,
    };
    mode.showWaitingRoom();
}

async function prepareMatch() {
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_PREPARING, {});
    await vi.waitFor(() => {});
}

describe('the online match stage across sessions', () => {
    let container;

    beforeEach(() => {
        container = { style: { display: 'none' }, classList: { add: vi.fn(), remove: vi.fn() } };
        const getElementById = (id) => (id === 'online-multiplayer-container' ? container : null);
        vi.stubGlobal('document', {
            getElementById,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: () => {},
            removeEventListener: () => {},
            createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }),
            body: { classList: { add() {}, remove() {} }, appendChild() {} },
            documentElement: { style: {} },
        });
        vi.stubGlobal('window', globalThis);
        vi.stubGlobal('addEventListener', () => {});
        vi.stubGlobal('removeEventListener', () => {});
        vi.stubGlobal('dispatchEvent', () => {});
        vi.stubGlobal('CustomEvent', class {
            constructor(type, init) { this.type = type; this.detail = init?.detail; }
        });
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it.each(['rematch', 'lobby', 'stop', 'exit'])('cancels a delayed victory after %s', async (action) => {
        vi.useFakeTimers();
        const mode = makeMode();
        enterLobby(mode);
        mode.matchResultsModal = {
            isVisible: false, hide: vi.fn(), show: vi.fn(), destroy: vi.fn(),
        };
        mode._showVictory = vi.fn();
        mode._showFinalStandings = vi.fn();
        mode.hud.victoryBeatMs = () => 2400;
        const { show } = mode.matchResultsModal;
        try {
            await mode._setupMatchUI();
            mode._activateMatch();
            const old = mode.mainPhaserGame;
            mode._recordAndShowResults({ finalStats: [], isGameOver: true });
            expect(mode._victoryBeatTimer).toBeTruthy();
            await vi.advanceTimersByTimeAsync(1800);
            if (action === 'rematch') {
                await mode._setupMatchUI();
                mode._activateMatch();
            } else if (action === 'lobby') mode._returnToLobbyLocal();
            else if (action === 'stop') await mode.onStop();
            else await mode.onDeactivate();
            await vi.advanceTimersByTimeAsync(50000);
            expect(show).not.toHaveBeenCalled();
            expect(mode._victoryBeatTimer).toBeNull();
            expect(old.destroy).toHaveBeenCalledOnce();
            if (action === 'rematch') {
                expect(mode.mainPhaserGame.destroy).not.toHaveBeenCalled();
                expect(mode.isInMatch).toBe(true);
            }
        } finally {
            await mode.onDeactivate();
            vi.useRealTimers();
        }
    });

    it.each(['countdown', 'playing', 'return'])('queues an invite during %s until the stage closes', async (phase) => {
        vi.useFakeTimers();
        const mode = makeMode();
        mode.isActive = true;
        mode.isRunning = true;
        enterLobby(mode);
        const invites = new SteamInviteManager({
            getCurrentMode: () => mode,
            getCurrentModeId: () => mode.getModeId(),
            on: () => () => {},
        });
        const toast = vi.spyOn(invites.toastManager, 'showInvite').mockImplementation(() => {});
        mode.handleJoinLobby = vi.fn();
        mode._showVictory = vi.fn();
        mode._showFinalStandings = vi.fn();
        mode.hud.victoryBeatMs = () => 2400;
        mode.matchResultsModal = { hide: vi.fn(), show: vi.fn(), destroy: vi.fn() };
        try {
            await mode._setupMatchUI();
            if (phase !== 'countdown') mode._activateMatch();
            await invites._handleInvite({ lobbyId: 'invited' });
            const invitation = toast.mock.calls[0][0];
            expect(invitation.acceptText).toBe('Queue');
            invitation.onAccept();
            expect(mode.handleJoinLobby).not.toHaveBeenCalled();
            if (phase === 'countdown') mode._activateMatch();
            const result = { finalStats: [], isGameOver: true };
            mode._recordAndShowResults(result);
            emitMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, result);
            await vi.advanceTimersByTimeAsync(2300);
            expect(mode.handleJoinLobby).not.toHaveBeenCalled();
            if (phase === 'return') mode._returnToLobbyLocal();
            else await vi.advanceTimersByTimeAsync(100);
            expect(mode.handleJoinLobby).toHaveBeenCalledExactlyOnceWith('invited');
            expect(mode._matchStage).toBeNull();
            expect(invites.pendingInvites).toEqual([]);
        } finally {
            invites.destroy();
            await mode.onDeactivate();
            vi.useRealTimers();
        }
    });

    it('leaving the results for another room cannot auto-return the next host session', async () => {
        vi.useFakeTimers();
        const mode = makeMode();
        enterLobby(mode);
        mode.steamNetworking = { isHost: true, broadcastToAll: vi.fn(), stopP2PPolling: vi.fn() };
        mode.matchResultsModal = { hide: vi.fn(), show: vi.fn(), destroy: vi.fn() };
        try {
            mode._presentMatchResults({ finalStats: [], isGameOver: true });
            mode.matchResultsModal.isVisible = true;
            expect(mode._resultsAutoAdvanceTimer).toBeTruthy();
            mode._releaseLobby();
            enterLobby(mode);
            await vi.advanceTimersByTimeAsync(46000);
            expect(mode.steamNetworking.broadcastToAll).not.toHaveBeenCalled();
            expect(mode.matchResultsModal.hide).toHaveBeenCalledOnce();
        } finally {
            await mode.onDeactivate();
            vi.useRealTimers();
        }
    });

    it('broadcasts the returning round and takes only its own stage down once', async () => {
        const mode = makeMode();
        enterLobby(mode);
        mode.steamNetworking = { isHost: true, broadcastToAll: vi.fn() };
        mode.ffaGameState.roundGeneration = 7;
        await mode._setupMatchUI();
        mode._activateMatch();
        mode._handleReturnToLobby();
        expect(mode.steamNetworking.broadcastToAll).toHaveBeenCalledWith(
            MessageTypes.RETURN_TO_LOBBY,
            { roundGeneration: 7 },
        );
        expect(mode.isInMatch).toBe(false);

        mode.steamNetworking.isHost = false;
        mode.ffaGameState.roundGeneration = 8;
        await mode._setupMatchUI();
        mode._activateMatch();
        const board = mode.mainPhaserGame;
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.RETURNED_TO_LOBBY, { gameState: {} });
        expect(mode.isInMatch).toBe(true);
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.RETURNED_TO_LOBBY, { gameState: mode.ffaGameState });
        expect(mode.isInMatch).toBe(false);
        expect(board.destroy).toHaveBeenCalledOnce();
        mode.steamNetworking = null;
        await mode.onDeactivate();
    });

    it('stops the hidden simulation when Return to lobby overtakes the result', async () => {
        const mode = makeMode();
        enterLobby(mode);
        Object.assign(mode.ffaGameState, {
            gamePhase: 'playing', stopGameLoop: vi.fn(), stopStateSyncLoop: vi.fn(),
        });
        await mode._setupMatchUI();
        mode._activateMatch();
        mode._returnToLobbyLocal();
        expect(mode.ffaGameState.gamePhase).toBe('waiting');
        expect(mode.ffaGameState.stopGameLoop).toHaveBeenCalledOnce();
        expect(mode.ffaGameState.stopStateSyncLoop).toHaveBeenCalledOnce();
        expect(mode.isInMatch).toBe(false);
        await mode.onDeactivate();
    });

    it.each([-3600000, 0, 3600000])('times pings and missing replies across a %i ms wall jump', async (jump) => {
        vi.useFakeTimers();
        const mode = makeMode();
        delete mode._registerNetworkHandlers;
        mode.hud.updateHotPotato = vi.fn();
        mode._registerEffectHandlers = vi.fn();
        const handlers = new Map();
        const network = {
            steamId: 'P1',
            hostSteamId: 'H0',
            sessionProtocolVersion: 1,
            sendP2PMessage: vi.fn(),
            sendUnreliable: vi.fn(),
            on: (type, handle) => handlers.set(type, handle),
            off: (type) => handlers.delete(type),
        };
        mode.steamNetworking = network;
        mode.ffaGameState = { players: new Map(), getLocalPlayer: () => null, network };
        const pulse = () => pulseFfaSession(mode.ffaGameState, Date.now());
        try {
            await mode._setupMatchUI();
            mode._activateMatch();
            pulse();
            const { sentAt } = network.sendUnreliable.mock.calls[0][2];
            vi.setSystemTime(Date.now() + jump);
            vi.advanceTimersByTime(65);
            handlers.get(MessageTypes.NET_PONG)({ from: 'H0', data: { sentAt } });
            expect(mode.networkStats.rttMs).toBe(65);
            handlers.get(MessageTypes.NET_PONG)({ from: 'H0', data: { sentAt: sentAt + 500 } });
            expect(mode.networkStats.rttMs).toBe(65);
            // Hold back delivery to the session handler for two full intervals.
            vi.advanceTimersByTime(935);
            pulse();
            expect(network.sendP2PMessage).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1000);
            pulse();
            const probe = expect.objectContaining({ presenceOnly: true });
            expect(network.sendP2PMessage).toHaveBeenCalledExactlyOnceWith('H0', MessageTypes.NET_PING, probe);
        } finally {
            mode._cleanupGameRendering();
            mode.cleanupHandlers.forEach((cleanup) => cleanup());
            vi.useRealTimers();
        }
    });

    it.each([-3600000, 3600000])('measures arrival rate across a %i ms wall correction', async (jump) => {
        vi.useFakeTimers();
        const mode = makeMode();
        delete mode._registerNetworkHandlers;
        mode.hud.updateHotPotato = vi.fn();
        mode._registerEffectHandlers = vi.fn();
        mode._handleStateUpdate = vi.fn();
        mode.steamNetworking = { steamId: 'P1', on: vi.fn(), off: vi.fn() };
        mode.ffaGameState = { players: new Map(), getLocalPlayer: () => null };
        const receive = () => emitMultiplayerEvent(MULTIPLAYER_EVENTS.SNAPSHOT_APPLIED, {
            gameState: mode.ffaGameState, state: { players: [] },
        });
        try {
            await mode._setupMatchUI();
            mode._activateMatch();
            receive();
            vi.setSystemTime(Date.now() + jump);
            vi.advanceTimersByTime(35);
            receive();
            expect(mode.snapshotStats).toMatchObject({ count: 2, drops: 0, avgInterval: 35 });
            expect(mode.networkStats.snapshotRate).toBeCloseTo(1000 / 35);
        } finally {
            mode._cleanupGameRendering();
            mode.cleanupHandlers.forEach((cleanup) => cleanup());
            vi.useRealTimers();
        }
    });

    it('keeps one snapshot listener and fresh stats across six matches in the same room', async () => {
        const mode = makeMode();
        delete mode._registerNetworkHandlers;
        mode.hud.updateHotPotato = vi.fn();
        mode._registerEffectHandlers = vi.fn();
        mode._handleStateUpdate = vi.fn();
        const handlers = new Map();
        mode.steamNetworking = {
            steamId: 'P1',
            on: vi.fn((type, fn) => handlers.set(type, fn)),
            off: (type) => handlers.delete(type),
        };
        mode.ffaGameState = { players: new Map(), getLocalPlayer: () => null };
        const event = MULTIPLAYER_EVENTS.SNAPSHOT_APPLIED;
        const previous = eventBus.listenerCount(event);
        const frame = (roundGeneration, gameState = mode.ffaGameState) => emitMultiplayerEvent(event, {
            gameState, state: { players: [], roundGeneration },
        });
        const playRound = async (round) => {
            mode.ffaGameState.roundGeneration = round;
            await mode._setupMatchUI();
            mode._activateMatch();
            frame(round, { roundGeneration: round }); // different room
            frame(round);
            expect(mode.snapshotStats).toMatchObject({ count: 1, drops: 0, avgInterval: null });
            if (round > 1) frame(round - 1);
            expect(mode._handleStateUpdate).toHaveBeenCalledTimes(round);
            mode._cleanupGameRendering();
            mode.isInMatch = false;
            frame(round);
            handlers.get(MessageTypes.NET_PONG)({ data: { sentAt: Date.now() } });
            expect(mode.networkStats).toBeNull();
            expect(mode.snapshotStats).toBeNull();
            if (round < 6) await playRound(round + 1);
        };
        try {
            await playRound(1);
            const registrations = mode.steamNetworking.on.mock.calls.map(([type]) => type);
            expect(registrations).not.toContain(MessageTypes.GAME_STATE_FULL);
            expect(eventBus.listenerCount(event)).toBe(previous + 1);
        } finally {
            mode.cleanupHandlers.forEach((cleanup) => cleanup());
        }
        expect(handlers.size).toBe(0);
        expect(eventBus.listenerCount(event)).toBe(previous);
    });

    it('sets the match up in a session after an exit to the menu', async () => {
        const mode = makeMode();
        enterLobby(mode);
        await prepareMatch();
        expect(mode.boards).toBe(1);

        await mode.onDeactivate();

        enterLobby(mode);
        await prepareMatch();
        expect(mode.boards).toBe(2);
        expect(container.style.display).toBe('grid');
        expect(mode.lobbyWaitingRoom.hide).toHaveBeenCalled();
        await mode.onDeactivate();
    });

    it('answers one MATCH_PREPARING once, however many sessions came before', async () => {
        const mode = makeMode();
        enterLobby(mode);
        await mode.onDeactivate();
        enterLobby(mode);
        await mode.onDeactivate();
        enterLobby(mode);

        await prepareMatch();

        expect(mode.boards).toBe(1);
        await mode.onDeactivate();
    });

    it('builds the next match for a drop-in whose match went live while its board loaded', async () => {
        const mode = makeMode();
        let boardReady;
        mode.boardDelay = new Promise((resolve) => { boardReady = resolve; });
        mode.ffaGameState = { isSpectator: false, players: new Map(), getLocalPlayer: () => null };
        mode.steamNetworking = { steamId: 'P9', playerName: 'P9' };

        // A drop-in has no countdown: the match activates inside setup's await on the board.
        const setup = mode._setupMatchUI();
        mode._activateMatch();
        boardReady();
        await setup;
        expect(mode.isInMatch).toBe(true);

        // Its results tear the stage down, and the host starts the next match.
        mode._cleanupGameRendering();
        mode.isInMatch = false;
        mode.boardDelay = null;
        await mode._setupMatchUI();

        expect(mode.boards).toBe(2);
        expect(container.style.display).toBe('grid');
    });

    it.each(['stop', 'lobby', 'exit'])('retires a loading stage on %s before its board resolves', async (action) => {
        const mode = makeMode();
        enterLobby(mode);
        let finish;
        mode.boardDelay = new Promise((resolve) => { finish = resolve; });
        const pending = mode.handleMatchStart();
        const old = mode.mainPhaserGame;
        if (action === 'stop') await mode.onStop();
        else if (action === 'lobby') mode._returnToLobbyLocal();
        else await mode.onDeactivate();
        finish();
        await pending;
        expect(mode.isInMatch).toBe(false);
        expect(mode._uiSetupComplete).toBe(false);
        expect(old.destroy).toHaveBeenCalledOnce();
        expect(mode._initializeRightPanel).not.toHaveBeenCalled();
        expect(mode._hookInputs).not.toHaveBeenCalled();
        if (action === 'exit') enterLobby(mode);
        await mode._setupMatchUI();
        expect(mode.boards).toBe(2);
        expect(mode._initializeRightPanel).toHaveBeenCalledOnce();
        await mode.onDeactivate();
    });

    it('shares a pending board load and ignores an old completion after a new start', async () => {
        const mode = makeMode();
        enterLobby(mode);
        let finish;
        mode.ffaGameState.roundGeneration = 1;
        mode.boardDelay = new Promise((resolve) => { finish = resolve; });
        const earlier = [mode._setupMatchUI(), mode._setupMatchUI()];
        const old = mode.mainPhaserGame;
        expect(mode.boards).toBe(1);
        mode.ffaGameState.roundGeneration = 2;
        mode.boardDelay = null;
        await mode._setupMatchUI();
        const current = mode.mainPhaserGame;
        finish();
        await Promise.all(earlier);
        expect(mode.boards).toBe(2);
        expect(mode._initializeRightPanel).toHaveBeenCalledOnce();
        expect(old.destroy).toHaveBeenCalledOnce();
        expect(current.destroy).not.toHaveBeenCalled();
        expect(mode.mainPhaserGame).toBe(current);
        await mode.onDeactivate();
    });

    it('detaches Phaser ready listeners, including on cancellation before the import completes', async () => {
        const mode = makeMode();
        enterLobby(mode);
        delete mode._createMainBoard;
        const boardSlot = { innerHTML: '' };
        const get = document.getElementById;
        document.getElementById = (id) => (id === 'online-main-board' ? boardSlot : get(id));
        Phaser.Game.mockClear().mockImplementation(function Game() {
            this.events = new EventEmitter();
            this.scene = { getScene: vi.fn(() => ({})) };
            this.destroy = vi.fn();
        });
        const early = mode._setupMatchUI();
        mode._returnToLobbyLocal();
        await early;
        expect(Phaser.Game).not.toHaveBeenCalled();
        const second = mode._setupMatchUI();
        await vi.waitFor(() => expect(mode.mainPhaserGame).toBeTruthy());
        const old = mode.mainPhaserGame;
        expect(old.events.listenerCount('ready')).toBe(1);
        mode._returnToLobbyLocal();
        expect(old.events.listenerCount('ready')).toBe(0);
        await second;
        expect(Phaser.Game).toHaveBeenCalledOnce();
        const last = mode._setupMatchUI();
        await vi.waitFor(() => expect(mode.mainPhaserGame).toBeTruthy());
        const current = mode.mainPhaserGame;
        old.events.emit('ready');
        expect(current.scene.getScene).not.toHaveBeenCalled();
        current.events.emit('ready');
        await last;
        expect(current.scene.getScene).toHaveBeenCalledOnce();
        expect(mode._initializeRightPanel).toHaveBeenCalledOnce();
        await mode.onDeactivate();
        expect(current.destroy).toHaveBeenCalledOnce();
    });

    it('ignores stale preparation, activation and load errors in another room', async () => {
        const mode = makeMode();
        enterLobby(mode);
        const old = mode.ffaGameState;
        let fail;
        mode.boardDelay = new Promise((resolve, reject) => { fail = reject; });
        const pending = mode._setupMatchUI();
        await mode.onDeactivate();
        enterLobby(mode);
        mode._handleExitToMenu = vi.fn();
        mode.boardDelay = null;
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_PREPARING, { gameState: old });
        emitMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_STARTED, { gameState: old });
        expect(mode.boards).toBe(1);
        expect(mode.isInMatch).toBe(false);
        await mode._setupMatchUI();
        const current = mode.mainPhaserGame;
        fail(new Error('Old module failed'));
        await pending;
        expect(mode._handleExitToMenu).not.toHaveBeenCalled();
        expect(current.destroy).not.toHaveBeenCalled();
        await mode.onDeactivate();
    });

    it('leaves an unrenderable match once if the board fails to load', async () => {
        const mode = makeMode();
        enterLobby(mode);
        mode._handleExitToMenu = vi.fn(() => mode.onDeactivate());
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mode._createMainBoard.mockRejectedValueOnce(new Error('Scene module unavailable'));
        await mode.handleMatchStart();
        expect(mode._handleExitToMenu).toHaveBeenCalledOnce();
        expect(mode._hookInputs).not.toHaveBeenCalled();
        expect(mode.isInMatch).toBe(false);
        expect(container.style.display).toBe('none');
    });

    it('takes the stage down when the player leaves during the countdown', async () => {
        const mode = makeMode();
        enterLobby(mode);
        await prepareMatch();
        const board = mode.mainPhaserGame;
        expect(container.style.display).toBe('grid');
        expect(mode.isInMatch).toBe(false); // the countdown is still running

        await mode.onDeactivate();

        expect(board.destroy).toHaveBeenCalledOnce();
        expect(mode.mainPhaserGame).toBeNull();
        expect(container.style.display).toBe('none');

        enterLobby(mode);
        await prepareMatch();
        expect(mode.boards).toBe(2);
        await mode.onDeactivate();
    });

    it('builds the next match after a return to the lobby during the countdown', async () => {
        const mode = makeMode();
        enterLobby(mode);
        await prepareMatch();

        mode._returnToLobbyLocal();

        await prepareMatch();
        expect(mode.boards).toBe(2);
        expect(container.style.display).toBe('grid');
        await mode.onDeactivate();
    });

    it('still skips a repeat setup while the countdown waits on a stage that is up', async () => {
        const mode = makeMode();
        enterLobby(mode);
        await prepareMatch();

        await prepareMatch();

        expect(mode.boards).toBe(1);
        await mode.onDeactivate();
    });

    it('leaves from the lobby, with no stage ever built, without a fault', async () => {
        const mode = makeMode();
        enterLobby(mode);

        await expect(mode.onDeactivate()).resolves.toBeUndefined();

        expect(mode.isInMatch).toBe(false);
        expect(mode._uiSetupComplete).toBe(false);
    });
});

describe('a session this player hosts', () => {
    it('starts with a clean exit latch, whatever an earlier session left', async () => {
        // The mode is cached for the app run. A refused join leaves its reason on the latch, and
        // only a later join used to clear it: a host's own exit was then swallowed, leaving a
        // finished board with no results and no way out (online-departure-win.js).
        const mode = makeMode();
        mode._handledSessionExit = 'lobby_full';
        mode.steamNetworking = { createLobby: vi.fn(async () => { throw new Error('Steam is not running'); }) };

        await expect(mode.handleCreateLobby({ gameName: 'Mine' })).rejects.toThrow('Steam is not running');

        expect(mode.steamNetworking.createLobby).toHaveBeenCalledOnce();
        expect(mode._handledSessionExit).toBe(null);
    });
});
