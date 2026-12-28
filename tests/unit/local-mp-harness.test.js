import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { GAME_MODES } from '../../src/core/constants.js';
import { installConsoleHarness } from '../../src/dev/console-harness.js';

vi.mock('../../src/ui/intro-animation.js', () => ({ introAnimation: null }));

describe('local multiplayer browser controls', () => {
    let mode;
    let manager;

    function enter(isHost = false) {
        mode.currentLobbyId = 'lobby';
        mode.lobbyWaitingRoom = { startMatch: vi.fn() };
        mode.ffaGameState = {
            isHost,
            gamePhase: 'waiting',
            players: new Map([['A', {}], ['B', {}]]),
            setReady: vi.fn(),
            allPlayersReady: () => true,
        };
        return mode.ffaGameState;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', { location: { search: '' } });
        vi.stubGlobal('document', { getElementById: () => null, body: { classList: { remove: vi.fn() } } });
        vi.spyOn(console, 'log').mockImplementation(() => {});
        mode = {
            isRunning: true,
            isActive: true,
            handleJoinLobby: vi.fn(async () => enter()),
            handleCreateLobby: vi.fn(async () => enter(true)),
            steamNetworking: { getLobbies: vi.fn(async () => [{ id: 'lobby' }]) },
        };
        manager = {
            getCurrentModeId: () => GAME_MODES.ONLINE_MULTIPLAYER,
            getCurrentMode: vi.fn(() => mode),
            getMode: () => mode,
            startCurrentMode: vi.fn(),
        };
        installConsoleHarness({ gameModeManager: manager });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('never readies a replacement session, even on a rejoin of the same lobby', async () => {
        const joined = window.localMpJoin();
        await vi.advanceTimersByTimeAsync(100);
        expect(await joined).toBe('lobby');
        const old = mode.ffaGameState;
        const fresh = enter();
        await vi.advanceTimersByTimeAsync(800);
        expect(fresh.setReady).not.toHaveBeenCalled();
        expect(old.setReady).not.toHaveBeenCalled();
    });

    it.each(['rejoin', 'countdown', 'migration', 'success'])('ends the host poll on %s', async (action) => {
        const opened = window.localMpHost();
        await vi.advanceTimersByTimeAsync(100);
        expect(await opened).toBe('lobby');
        const old = mode.ffaGameState;
        if (action === 'rejoin') enter(true);
        if (action === 'countdown') old._matchStarting = true;
        if (action === 'migration') old.isHost = false;
        await vi.advanceTimersByTimeAsync(1200);
        const expected = action === 'success' ? 1 : 0;
        expect(old.setReady).toHaveBeenCalledTimes(expected);
        expect(mode.lobbyWaitingRoom.startMatch).toHaveBeenCalledTimes(expected);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('readies only the session it joined, exactly once', async () => {
        const joined = window.localMpJoin();
        await vi.advanceTimersByTimeAsync(2000);
        expect(await joined).toBe('lobby');
        expect(mode.ffaGameState.setReady).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('can wait for a late host and spectate without sending ready', async () => {
        mode.steamNetworking.getLobbies.mockResolvedValueOnce([]);
        const joined = window.localMpWatch();
        await vi.advanceTimersByTimeAsync(2000);
        expect(await joined).toBe('lobby');
        expect(mode.handleJoinLobby).toHaveBeenCalledExactlyOnceWith('lobby', { asSpectator: true });
        expect(mode.ffaGameState.setReady).not.toHaveBeenCalled();
    });

    it('stops polling when no host appears', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        mode.steamNetworking.getLobbies.mockResolvedValue([]);
        const joined = window.localMpJoin();
        await vi.advanceTimersByTimeAsync(21000);
        expect(await joined).toBeNull();
        expect(mode.steamNetworking.getLobbies).toHaveBeenCalledTimes(40);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('does not start an unrelated mode that replaced multiplayer during warmup', async () => {
        const joined = expect(window.localMpHost()).rejects.toThrow('not available');
        manager.getCurrentMode.mockReturnValue({ isRunning: false });
        await vi.advanceTimersByTimeAsync(100);
        await joined;
        expect(manager.startCurrentMode).not.toHaveBeenCalled();
        expect(mode.handleCreateLobby).not.toHaveBeenCalled();
    });

    it.each(['localMpJoin', 'localMpWatch'])('does not report a failed %s as a joined seat', async (action) => {
        mode.handleJoinLobby.mockResolvedValue(undefined);
        const joined = window[action]();
        await vi.advanceTimersByTimeAsync(100);
        expect(await joined).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['localMpJoin', 'localMpWatch'])('abandons a late listing after leaving %s', async (action) => {
        const listing = Promise.withResolvers();
        mode.steamNetworking.getLobbies.mockReturnValue(listing.promise);
        const joined = window[action]();
        await vi.advanceTimersByTimeAsync(100);
        manager.getCurrentMode.mockReturnValue(null);
        listing.resolve([{ id: 'lobby' }]);
        expect(await joined).toBeNull();
        expect(mode.handleJoinLobby).not.toHaveBeenCalled();
    });
});
