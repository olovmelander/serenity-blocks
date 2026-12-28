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

    const connectedClient = {
        initialized: true, connected: true, pending: false, steamId: '23',
    };

    async function boot(status) {
        const harness = createElectronApiHarness(status);
        vi.stubGlobal('window', { electronAPI: harness.electronAPI });
        const { SteamService } = await import('../../src/core/steam/steam-service.js');
        const service = SteamService.getInstance();
        const ready = vi.fn();
        service.on(STEAM_EVENTS.READY, ready);
        const { invoke } = harness.electronAPI;
        const reads = () => invoke.mock.calls.filter(([channel]) => channel === STEAM_IPC.GET_CONNECTION_STATUS);
        return {
            service, harness, invoke, reads, ready,
        };
    }

    it('reads startup status once after binding listeners and announces readiness once', async () => {
        const { service, reads, ready } = await boot(connectedClient);
        expect(await service.initialize()).toBe(true);
        await vi.advanceTimersByTimeAsync(1);
        expect(reads()).toHaveLength(1);
        expect(ready).toHaveBeenCalledOnce();
    });

    it('stops retrying a failed read once a live connection arrives', async () => {
        const { service, harness, reads } = await boot({ initialized: false, pending: false });
        const starting = service.initialize();
        await vi.advanceTimersByTimeAsync(100);
        await harness.emit('steam:status', connectedClient);
        await vi.advanceTimersByTimeAsync(4000);
        expect(await starting).toBe(true);
        expect(service.isOnline).toBe(true);
        expect(reads()).toHaveLength(1);
    });

    it('ignores a stale pending-poll failure after the desktop signals ready', async () => {
        const { service, harness, invoke } = await boot({ initialized: false, pending: true });
        await service.initialize();
        const poll = setInterval.mock.calls.find(([, ms]) => ms === 1500)[0];
        const deferred = Promise.withResolvers();
        invoke.mockReturnValueOnce(deferred.promise);
        const polling = poll();
        await harness.emit('steam:status', connectedClient);
        deferred.resolve({ initialized: false, pending: false });
        await polling;
        expect(service.isOnline).toBe(true);
        expect(service.getStatus().pending).toBe(false);
    });

    it('cancels the pending fallback and detaches desktop listeners on shutdown', async () => {
        const { service, harness } = await boot({ initialized: false, pending: true });
        await service.initialize();
        expect(vi.getTimerCount()).toBeGreaterThan(0);
        await service.shutdown();
        await harness.emit('steam:status', connectedClient);
        await harness.emit('steam:lobbyJoinRequested', { lobbyId: 'stale' });
        expect(service.isOnline).toBe(false);
        expect(service.pendingInvites).toEqual([]);
        expect(clearInterval).toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('ends a pending retry on shutdown without requesting a new status', async () => {
        const { service, reads } = await boot({ initialized: false, pending: false });
        const starting = service.initialize();
        await vi.advanceTimersByTimeAsync(100);
        await service.shutdown();
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(4000);
        expect(await starting).toBe(false);
        expect(reads()).toHaveLength(1);
    });

    it('settles when a startup bridge never responds and releases the final timeout', async () => {
        const { service, invoke, reads } = await boot({ initialized: false, pending: false });
        const hanging = Promise.withResolvers();
        invoke.mockImplementation((channel) => (
            channel === STEAM_IPC.GET_CONNECTION_STATUS ? hanging.promise : Promise.resolve(null)
        ));
        const result = vi.fn();
        const starting = service.initialize().then(result);
        await vi.advanceTimersByTimeAsync(20000);
        expect(result).toHaveBeenCalledExactlyOnceWith(false);
        expect(reads()).toHaveLength(3);
        expect(vi.getTimerCount()).toBe(0);
        hanging.resolve(connectedClient);
        await starting;
        expect(service.isOnline).toBe(false);
    });

    it('preserves a desktop connection that arrived before an explicit initialization', async () => {
        const { service, harness, reads } = await boot({ initialized: false, pending: false });
        await vi.advanceTimersByTimeAsync(1);
        await harness.emit('steam:status', connectedClient);
        const starting = service.initialize();
        await vi.advanceTimersByTimeAsync(4000);
        expect(await starting).toBe(true);
        expect(reads()).toHaveLength(1);
    });

    it('keeps cached stats separate when the active profile changes', async () => {
        const { service, status } = await onlineService();
        service._setCachedStat('lines', 12);
        await service._syncFromMainProcessStatus({ ...status, steamId: '44' });
        expect(service.getCachedStat('lines')).toBe(0);
        service._setCachedStat('lines', 7);
        await service._syncFromMainProcessStatus(status);
        expect(service.getCachedStat('lines')).toBe(12);
    });

    it('discards delayed stat and capability reads from the previous profile', async () => {
        const { service, status, invoke } = await onlineService();
        const deferred = Promise.withResolvers();
        invoke.mockReturnValueOnce(deferred.promise);
        const stats = service.refreshStatsCache();
        const single = Promise.withResolvers();
        invoke.mockReturnValueOnce(single.promise);
        const value = service.getStat('lines');
        const slow = Promise.withResolvers();
        invoke.mockReturnValueOnce(slow.promise);
        const caps = service.refreshCapabilities();
        await service._syncFromMainProcessStatus({ ...status, steamId: '44' });
        service._setCachedStat('lines', 7);
        deferred.resolve({ lines: 9999 });
        single.resolve(901);
        slow.resolve({ cloud: false });
        await Promise.all([stats, value, caps]);
        expect(service.getCachedStat('lines')).toBe(7);
        expect(service.capabilities.cloud).toBe(true);
    });

    it('keeps offline changes with the profile that made them across account switches', async () => {
        const { service, status, invoke } = await onlineService();
        await service._syncFromMainProcessStatus({ ...status, connected: false });
        await service.cloudDelete('settings.json');
        await service._syncFromMainProcessStatus({ ...status, steamId: '44' });
        expect(invoke).not.toHaveBeenCalledWith(STEAM_IPC.CLOUD_DELETE, 'settings.json');
        await service._syncFromMainProcessStatus(status);
        expect(invoke).toHaveBeenCalledWith(STEAM_IPC.CLOUD_DELETE, 'settings.json');
    });

    it('rechecks the active profile before every queued operation in a slow batch', async () => {
        const { service, status, invoke } = await onlineService();
        await service._syncFromMainProcessStatus({ ...status, appId: 480, connected: false });
        service._setCachedStat('lines', 10);
        await service.cloudWrite('first.json', '{}');
        await service.cloudDelete('second.json');
        const delayed = Promise.withResolvers();
        invoke.mockResolvedValueOnce({ cloud: true }).mockReturnValueOnce(delayed.promise);
        const flushing = service._syncFromMainProcessStatus({ ...status, appId: 480 });
        await vi.waitFor(() => expect(invoke).toHaveBeenCalledWith(STEAM_IPC.CLOUD_WRITE, 'first.json', '{}'));
        await service._syncFromMainProcessStatus({ ...status, appId: 481 });
        delayed.resolve(true);
        await flushing;
        expect(invoke).not.toHaveBeenCalledWith(STEAM_IPC.CLOUD_DELETE, 'second.json');
        expect(service.getCachedStat('lines')).toBe(0);
        await service._syncFromMainProcessStatus({ ...status, appId: 480 });
        expect(invoke).toHaveBeenCalledWith(STEAM_IPC.CLOUD_DELETE, 'second.json');
        expect(service.getCachedStat('lines')).toBe(10);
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
