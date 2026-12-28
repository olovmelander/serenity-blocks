import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { STEAM_CONNECTION, STEAM_EVENTS, STEAM_IPC } from '../../src/core/steam/steam-config.js';

function createLocalStorageMock() {
    const store = new Map();
    return {
        getItem: vi.fn((key) => (store.has(key) ? store.get(key) : null)),
        setItem: vi.fn((key, value) => {
            store.set(key, String(value));
        }),
        removeItem: vi.fn((key) => {
            store.delete(key);
        }),
        clear: vi.fn(() => {
            store.clear();
        }),
    };
}

function createElectronApiHarness(initialStatus) {
    const listeners = new Map();
    let status = { ...initialStatus };

    const emit = async (channel, payload) => {
        const channelListeners = listeners.get(channel) || [];
        await Promise.all(channelListeners.map((listener) => listener(payload)));
    };

    return {
        electronAPI: {
            invoke: vi.fn(async (channel) => {
                const usable = Boolean(status.connected || (status.initialized && status.pending));
                if (channel === STEAM_IPC.GET_CONNECTION_STATUS) {
                    return {
                        ...status,
                        isOnline: usable,
                    };
                }
                if (channel === STEAM_IPC.GET_CAPABILITIES) {
                    return {
                        leaderboards: usable,
                        cloud: usable,
                        friends: usable,
                        achievements: usable,
                    };
                }
                if (channel === STEAM_IPC.GET_STATS) {
                    return {};
                }
                if (channel === STEAM_IPC.CHECK_CONNECTION) {
                    return usable;
                }
                if (channel === STEAM_IPC.IS_INITIALIZED) {
                    return Boolean(status.initialized);
                }
                return null;
            }),
            on: vi.fn((channel, callback) => {
                const channelListeners = listeners.get(channel) || [];
                channelListeners.push(callback);
                listeners.set(channel, channelListeners);
                return () => {
                    const nextListeners = (listeners.get(channel) || []).filter((entry) => entry !== callback);
                    listeners.set(channel, nextListeners);
                };
            }),
        },
        setStatus(nextStatus) {
            status = {
                ...status,
                ...nextStatus,
            };
        },
        emit,
    };
}

describe('SteamService startup state handling', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', createLocalStorageMock());
        vi.stubGlobal('setInterval', vi.fn(() => 1));
        vi.stubGlobal('clearInterval', vi.fn());
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    async function onlineService() {
        const status = { initialized: true, connected: true, steamId: '23' };
        const harness = createElectronApiHarness(status);
        vi.stubGlobal('window', { electronAPI: harness.electronAPI });
        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = new SteamService();
        await service._syncFromMainProcessStatus(status);
        return { service, status, invoke: harness.electronAPI.invoke };
    }

    it('disarms the timeout as soon as the connection check succeeds or falls back', async () => {
        const { service, invoke } = await onlineService();
        const before = vi.getTimerCount();
        await service._checkConnection();
        invoke.mockRejectedValueOnce(new Error('older bridge'));
        await service._checkConnection();
        expect(invoke).toHaveBeenLastCalledWith(STEAM_IPC.IS_INITIALIZED);
        expect(service.isOnline).toBe(true);
        expect(vi.getTimerCount()).toBe(before);
    });

    it('keeps a fresh connection status when an older check reports disconnection', async () => {
        const { service, status, invoke } = await onlineService();
        const disconnected = vi.fn();
        service.on(STEAM_EVENTS.DISCONNECTED, disconnected);
        const deferred = Promise.withResolvers();
        invoke.mockReturnValueOnce(deferred.promise);
        const poll = service._checkConnection();
        await service._syncFromMainProcessStatus(status);
        deferred.resolve(false);
        await poll;
        expect(disconnected).not.toHaveBeenCalled();
        expect(service.isOnline).toBe(true);
    });

    it('retires a pending check and its timer when monitoring stops', async () => {
        const { service, invoke } = await onlineService();
        const before = vi.getTimerCount();
        const deferred = Promise.withResolvers();
        invoke.mockReturnValueOnce(deferred.promise);
        const poll = service._checkConnection();
        service._stopConnectionMonitoring();
        expect(vi.getTimerCount()).toBe(before);
        deferred.resolve(false);
        await poll;
        expect(service.isOnline).toBe(true);
    });

    it('still reports a real timeout once and ignores the belated success', async () => {
        const { service, invoke } = await onlineService();
        const disconnected = vi.fn();
        service.on(STEAM_EVENTS.DISCONNECTED, disconnected);
        const deferred = Promise.withResolvers();
        invoke.mockReturnValueOnce(deferred.promise);
        const poll = service._checkConnection();
        await vi.advanceTimersByTimeAsync(STEAM_CONNECTION.TIMEOUT_MS);
        await poll;
        deferred.resolve(true);
        await vi.advanceTimersByTimeAsync(1);
        expect(service.isOnline).toBe(false);
        expect(disconnected).toHaveBeenCalledOnce();
    });

    it('reports connecting while main-process Steam bootstrap is still pending', async () => {
        const harness = createElectronApiHarness({
            initialized: false,
            connected: false,
            pending: true,
            steamId: null,
            playerName: 'Player',
            appId: 480,
        });
        vi.stubGlobal('window', {
            electronAPI: harness.electronAPI,
        });

        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = new SteamService();

        const connected = await service.initialize();

        expect(connected).toBe(false);
        expect(service.getConnectionState()).toBe('connecting');
        expect(service.getStatus().pending).toBe(true);
    });

    it('treats an initialized Steam client as connected even while startup verification is pending', async () => {
        const harness = createElectronApiHarness({
            initialized: true,
            connected: false,
            pending: true,
            steamId: '76561198000000000',
            playerName: 'Melolo',
            appId: 480,
        });
        vi.stubGlobal('window', {
            electronAPI: harness.electronAPI,
        });

        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = new SteamService();

        const connected = await service.initialize();

        expect(connected).toBe(true);
        expect(service.getConnectionState()).toBe('connected');
        expect(service.getStatus()).toMatchObject({
            initialized: true,
            isOnline: true,
            pending: false,
            steamId: '76561198000000000',
            playerName: 'Melolo',
        });
    });

    it('becomes connected from a delayed main-process steam:status event without polling', async () => {
        const harness = createElectronApiHarness({
            initialized: false,
            connected: false,
            pending: true,
            steamId: null,
            playerName: 'Player',
            appId: 480,
        });
        vi.stubGlobal('window', {
            electronAPI: harness.electronAPI,
        });

        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = new SteamService();
        const readySpy = vi.fn();
        const connectedSpy = vi.fn();
        service.on(STEAM_EVENTS.READY, readySpy);
        service.on(STEAM_EVENTS.CONNECTED, connectedSpy);

        await service.initialize();
        harness.setStatus({
            initialized: true,
            connected: true,
            pending: false,
            steamId: '76561198000000000',
            playerName: 'Melolo',
            appId: 480,
        });
        await harness.emit('steam:status', {
            initialized: true,
            connected: true,
            pending: false,
            steamId: '76561198000000000',
            playerName: 'Melolo',
            appId: 480,
            source: 'test-status',
        });

        expect(service.getConnectionState()).toBe('connected');
        expect(service.getStatus()).toMatchObject({
            initialized: true,
            isOnline: true,
            pending: false,
            steamId: '76561198000000000',
            playerName: 'Melolo',
        });
        expect(readySpy).toHaveBeenCalledTimes(1);
        expect(connectedSpy).toHaveBeenCalledTimes(1);
    });

    it('settles at once in a browser build (no IPC) and says so with INIT_FAILED', async () => {
        vi.stubGlobal('window', {});

        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = new SteamService();
        const failedSpy = vi.fn();
        const readySpy = vi.fn();
        service.on(STEAM_EVENTS.INIT_FAILED, failedSpy);
        service.on(STEAM_EVENTS.READY, readySpy);

        const connected = await service.initialize();

        expect(connected).toBe(false);
        expect(service.initComplete).toBe(true);
        expect(service.getConnectionState()).toBe('no_steam');
        expect(failedSpy).toHaveBeenCalledTimes(1);
        expect(failedSpy).toHaveBeenCalledWith({ source: 'no-ipc' });
        expect(readySpy).not.toHaveBeenCalled();
        // A second call is the same settled promise: no second event.
        await service.initialize();
        expect(failedSpy).toHaveBeenCalledTimes(1);
    });

    it('falls back to no_steam after init failure', async () => {
        const harness = createElectronApiHarness({
            initialized: false,
            connected: false,
            pending: false,
            steamId: null,
            playerName: 'Player',
            appId: 480,
        });
        vi.stubGlobal('window', {
            electronAPI: harness.electronAPI,
        });

        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = new SteamService();

        const initPromise = service.initialize();
        await vi.advanceTimersByTimeAsync(4000);
        const connected = await initPromise;

        expect(connected).toBe(false);
        expect(service.getConnectionState()).toBe('no_steam');
        expect(service.getStatus().pending).toBe(false);
    });
});
