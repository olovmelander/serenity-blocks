import {
    afterAll, afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('../../src/ui/online-play-notice.js', async (original) => ({
    ...await original(), hasSeenOnlinePlayNotice: () => true,
}));
vi.mock('../../src/core/multiplayer/ffa-p2p-game-state.js', () => ({
    FFAGameStateP2P: class Session {
        announceJoin = vi.fn();

        cleanup = vi.fn();
    },
}));

// Use the SteamNetworking IPC path. The native process has only one current
// lobby, including while its owner and the host's initial settings are pending.
const invoke = vi.fn();
vi.stubGlobal('window', { electronAPI: { invoke, on: vi.fn() } });
const { OnlineMultiplayerMode } = await import('../../src/core/game-modes/OnlineMultiplayerMode.js');
const { GameModeManager } = await import('../../src/core/game-modes/GameModeManager.js');
const { SteamNetworking } = await import('../../src/core/steam/steam-networking.js');

describe('online mode and Steam lobby ownership', () => {
    let mode;
    let network;
    let native;
    let calls;
    let reached;
    let answer;

    function delayFirst(channel) {
        let delay = true;
        invoke.mockImplementation(async (name, id, key) => {
            if (name === channel && delay) {
                delay = false;
                reached.resolve();
                await answer.promise;
            }
            switch (name) {
            case 'steam:createLobby':
                native = 'created';
                calls.push('create');
                return native;
            case 'steam:joinLobby':
                native = id;
                calls.push(`join ${id}`);
                return true;
            case 'steam:leaveLobby':
                calls.push(`leave ${native}`);
                native = null;
                return true;
            case 'steam:setLobbyData':
                if (id !== native) calls.push(`wrong write ${key}`);
                return true;
            case 'steam:getLobbyOwner':
                return `owner ${id}`;
            case 'steam:getLobbyData':
                return key === 'game_name' ? `room ${id}` : 'private';
            default:
                return null;
            }
        });
    }

    beforeEach(() => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        calls = [];
        native = null;
        reached = Promise.withResolvers();
        answer = Promise.withResolvers();
        network = new SteamNetworking();
        network.mockMode = false;
        network.steamId = 'ME';
        network._sendLeaveNotice = vi.fn();
        mode = new OnlineMultiplayerMode({});
        mode.steamNetworking = network;
        mode.lobbyBrowser = { hide: vi.fn(), lists: () => false, showError: vi.fn() };
        mode.showWaitingRoom = vi.fn();
        mode.showLobbyBrowser = vi.fn();
        mode._configureLocalInputHooks = vi.fn();
        mode._clearLobbyRichPresence = vi.fn();
        mode._setLobbyRichPresence = vi.fn();
    });

    afterEach(() => {
        mode.cleanupHandlers.forEach((cleanup) => cleanup());
        invoke.mockReset();
        vi.restoreAllMocks();
    });
    afterAll(() => vi.unstubAllGlobals());

    const create = () => mode.handleCreateLobby({
        gameName: 'New', lobbyType: 'friends', endCondition: 'frags', endConditionValue: 5,
    });

    function runtime() {
        delayFirst(null);
        const theme = Promise.withResolvers();
        const loading = Promise.withResolvers();
        const manager = new GameModeManager({
            themeManager: {
                resumeThemes: vi.fn(() => {
                    loading.resolve();
                    return theme.promise;
                }),
            },
        });
        manager.currentMode = mode;
        manager.currentModeId = mode.getModeId();
        mode.isActive = true;
        return { manager, theme, loading: loading.promise };
    }

    it('does not put an invited player on the lobby clock while the theme starts', async () => {
        const { manager, theme, loading } = runtime();
        const start = manager.startCurrentMode({ lobbyId: 'invited', invite: true });
        await loading;
        expect(calls).toEqual([]);
        theme.resolve();
        await start;
        expect(calls).toEqual(['join invited']);
        expect(mode.showWaitingRoom).toHaveBeenCalledOnce();
    });

    it.each(['invite', 'create'])('keeps a newer %s from the match list while loading', async (kind) => {
        const { manager, theme, loading } = runtime();
        const start = manager.startCurrentMode({ lobbyId: 'old', invite: true });
        await loading;
        const selection = kind === 'invite' ? mode.joinLobbyFromInvite('B') : create();
        await new Promise((resolve) => { setTimeout(resolve, 0); });
        expect(calls).toEqual([]);
        theme.resolve();
        await Promise.all([start, selection]);
        expect(calls).toEqual([kind === 'invite' ? 'join B' : 'create']);
        expect(mode.showWaitingRoom).toHaveBeenCalledOnce();
    });

    it('cancels a selection without joining when theme startup is interrupted', async () => {
        const { manager, theme, loading } = runtime();
        const start = manager.startCurrentMode();
        await loading;
        const selection = mode.joinLobbyFromInvite('old');
        await manager.stopCurrentMode();
        await selection;
        theme.resolve();
        await start;
        expect(calls).toEqual([]);
        expect(mode.showWaitingRoom).not.toHaveBeenCalled();
        expect(mode.currentLobbyId).toBeNull();
    });

    const delays = ['joinLobby', 'getLobbyOwner', 'createLobby', 'setLobbyData'];
    it.each(delays)('keeps the newest invite after a delayed steam:%s', async (channel) => {
        delayFirst(`steam:${channel}`);
        const creating = channel === 'createLobby' || channel === 'setLobbyData';
        const first = creating ? create() : mode.handleJoinLobby('A');
        await reached.promise;
        const second = mode.joinLobbyFromInvite('B');
        const third = mode.joinLobbyFromInvite('C');
        answer.resolve();
        await Promise.all([first, second, third]);
        expect(calls).toEqual(creating ? ['create', 'leave created', 'join C'] : ['join A', 'leave A', 'join C']);
        expect(native).toBe('C');
        expect(network.currentLobbyId).toBe('C');
        expect(network.hostSteamId).toBe('owner C');
        expect(mode.currentLobbyId).toBe('C');
        expect(mode.ffaGameState.lobbyName).toBe('room C');
        expect(mode.showWaitingRoom).toHaveBeenCalledOnce();
        expect(mode.showLobbyBrowser).not.toHaveBeenCalled();
    });

    it('leaves each native lobby before retiring the poll on a reused transport', async () => {
        delayFirst(null);
        mode._cleanupGameRendering = vi.fn();
        const leave = vi.spyOn(network, 'leaveLobby');
        const stop = vi.spyOn(network, 'stopP2PPolling');
        vi.useFakeTimers();
        try {
            const visit = async (id) => {
                leave.mockClear();
                stop.mockClear();
                network.startP2PPolling();
                await mode.handleJoinLobby(id);
                expect(native).toBe(id);
                expect(network.pollInterval).toBeTruthy();
                await mode.onDeactivate();
                expect(leave).toHaveBeenCalledOnce();
                expect(stop).toHaveBeenCalledOnce();
                expect(leave).toHaveBeenCalledBefore(stop);
                expect(native).toBeNull();
                expect(network.currentLobbyId).toBeNull();
                expect(network.pollInterval).toBeNull();
                expect(network.p2pPollingSession).toBeNull();
                const count = invoke.mock.calls.length;
                await vi.advanceTimersByTimeAsync(64);
                expect(invoke).toHaveBeenCalledTimes(count);
            };
            await visit('A');
            await visit('B');
            expect(calls).toEqual(['join A', 'leave A', 'join B', 'leave B']);
        } finally {
            network.stopP2PPolling();
            vi.useRealTimers();
        }
    });

    it('deactivating while Steam joins cannot open a room behind the main menu', async () => {
        delayFirst('steam:joinLobby');
        mode._cleanupGameRendering = vi.fn();
        const join = mode.handleJoinLobby('A');
        await reached.promise;
        await mode.onDeactivate();
        answer.resolve();
        await join;
        expect(native).toBeNull();
        expect(mode.currentLobbyId).toBeNull();
        expect(network.currentLobbyId).toBeNull();
        expect(mode.ffaGameState).toBeNull();
        expect(mode.showLobbyBrowser).not.toHaveBeenCalled();
        expect(mode.showWaitingRoom).not.toHaveBeenCalled();
    });

    it('can create after a join without the old host overwriting the new room', async () => {
        delayFirst('steam:getLobbyOwner');
        const join = mode.handleJoinLobby('A');
        await reached.promise;
        const host = create();
        answer.resolve();
        await Promise.all([join, host]);
        expect(calls).toEqual(['join A', 'leave A', 'create']);
        expect(mode.currentLobbyId).toBe('created');
        expect(network.hostSteamId).toBe('ME');
        expect(mode.ffaGameState.lobbyName).toBe('New');
        expect(mode.showWaitingRoom).toHaveBeenCalledOnce();
    });

    it.each(['joinLobby', 'setLobbyData'])('retires a pending steam:%s when leaving', async (channel) => {
        delayFirst(`steam:${channel}`);
        const opening = channel === 'joinLobby' ? mode.handleJoinLobby('A') : create();
        await reached.promise;
        mode.handleLeaveLobby();
        answer.resolve();
        await opening;
        expect(native).toBeNull();
        expect(network.currentLobbyId).toBeNull();
        expect(mode.currentLobbyId).toBeNull();
        expect(mode.ffaGameState).toBeNull();
        expect(mode.showWaitingRoom).not.toHaveBeenCalled();
        expect(mode.showLobbyBrowser).toHaveBeenCalledOnce();
    });

    it('a stale failure cannot open the browser over a successful join to the same ID', async () => {
        delayFirst('steam:getLobbyOwner');
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const first = mode.handleJoinLobby('A');
        await reached.promise;
        const second = mode.handleJoinLobby('A');
        answer.reject(new Error('old owner unavailable'));
        await Promise.all([first, second]);
        expect(calls).toEqual(['join A', 'leave A', 'join A']);
        expect(mode.currentLobbyId).toBe('A');
        expect(mode.showWaitingRoom).toHaveBeenCalledOnce();
        expect(mode.showLobbyBrowser).not.toHaveBeenCalled();
        expect(mode.lobbyBrowser.showError).not.toHaveBeenCalled();
    });

    it('leaves a partially joined room and reports its owner lookup error once', async () => {
        delayFirst('steam:getLobbyOwner');
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const joining = mode.handleJoinLobby('A');
        await reached.promise;
        answer.reject(new Error('no owner'));
        await joining;
        expect(native).toBeNull();
        expect(network.currentLobbyId).toBeNull();
        expect(mode.showLobbyBrowser).toHaveBeenCalledOnce();
        expect(mode.lobbyBrowser.showError).toHaveBeenCalledWith(expect.stringContaining('no owner'));
    });
});
