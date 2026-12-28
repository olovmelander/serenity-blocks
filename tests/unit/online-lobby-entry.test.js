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
