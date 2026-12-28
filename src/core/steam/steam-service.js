/**
 * SteamService - Unified Steam API Facade
 *
 * Provides a clean, event-driven interface for all Steam functionality.
 * Handles initialization, connection monitoring, and offline queue management.
 *
 * Usage:
 *   const steam = SteamService.getInstance();
 *   await steam.initialize();
 *   steam.on('steam:ready', () => console.log('Steam ready!'));
 */

import {
    STEAM_APP_ID,
    STEAM_EVENTS,
    STEAM_RETRY,
    steamRetryDelayMs,
    STEAM_CONNECTION,
    STEAM_STORAGE_KEYS,
    STEAM_DEFAULTS,
    AVATAR_CACHE,
    PERSONA_STATE,
    PERSONA_STATE_LABELS,
    STEAM_STATS,
    STEAM_IPC,
} from './steam-config.js';
import { isOdysseyTimeBoardName } from './steam-catalogue.js';
import { RecordPublisher } from './record-publisher.js';
import { normalizeScoreDetails, SCORE_DETAIL_FLAGS } from './leaderboard-score-details.js';

const OFFLINE_QUEUE_BACKOFF = {
    BASE_MS: 2000,
    MAX_MS: 60000,
    JITTER_MS: 750,
};

const electronApi = typeof window !== 'undefined' ? window.electronAPI : null;
const ipcRenderer = electronApi
    ? {
        invoke: (...args) => electronApi.invoke(...args),
        on: (channel, callback) => electronApi.on(channel, (payload) => callback(null, payload)),
    }
    : null;

/**
 * SteamService Singleton
 * Central point for all Steam API interactions
 */
class SteamService {
    static instance = null;

    constructor() {
        // State
        this.initialized = false;
        this.isOnline = false;
        this.steamId = null;
        this.playerName = STEAM_DEFAULTS.PLAYER_NAME;
        this.avatar = null;
        this.appId = STEAM_APP_ID;

        // Event system
        this.listeners = new Map();

        // Offline queue
        this.offlineQueue = this._loadOfflineQueue();
        this._cloudReplays = new Map();
        this.connectionState = electronApi ? 'offline' : 'no_steam';
        this.capabilities = {
            leaderboards: false,
            cloud: false,
            friends: false,
            achievements: false,
        };
        this.capabilitiesLoaded = false;

        // Connection monitoring
        this.connectionCheckInterval = null;
        this._connectionCheck = null;
        this.wasOnline = false;

        // Initialization state
        this.initPromise = null;
        this.initComplete = false;
        this.initPending = false;
        this.readyEmitted = false;

        this.avatarCache = new Map(); // insertion order is least to most recently used
        this.avatarRequests = new Map();
        this.avatarWaiters = [];
        this.activeAvatarRequests = 0;
        this.avatarStorageSnapshot = undefined;

        // Friends cache
        this.friendsCache = null;
        this.friendsCacheTimestamp = 0;
        this.FRIENDS_CACHE_TTL = 60000; // 1 minute

        // Stats cache (local mirror for leaderboards + offline)
        this._profile = null;
        this.statsCache = this._loadStatsCache();
        this.statsCacheTimestamp = 0;

        // Invite queue (for events that arrive before listeners attach)
        this.pendingInvites = [];
        this._ipcListenersInitialized = false;
        this._unsubscribeIpc = [];
        this._closed = false;
        this._statusRevision = 0;
        this._wakeStartup = null;
        this._listenerQuery = null;

        // Pending resolution poll (handles race between main-process bootstrap
        // completion and renderer IPC listener registration)
        this._pendingPollTimer = null;
        this.records = new RecordPublisher(this, ipcRenderer?.invoke, typeof localStorage === 'undefined' ? null : localStorage);

        this._setupIpcListeners();
    }

    /**
     * Get the singleton instance
     */
    static getInstance() {
        if (!SteamService.instance) {
            SteamService.instance = new SteamService();
        }
        return SteamService.instance;
    }

    /**
     * Initialize Steam connection (non-blocking)
     * Returns immediately, fires events on completion
     */
    async initialize() {
        if (this._closed) return false;
        // Prevent multiple initializations
        if (this.initPromise) {
            return this.initPromise;
        }

        if (this.initComplete && !this._listenerQuery) return this.isOnline;
        if (!this.initComplete) this.initPending = !!electronApi;
        this._updateConnectionState();
        this.initPromise = this._doInitialize();
        return this.initPromise;
    }

    async _syncFromMainProcessStatus(status = {}, {
        emitInitFailed = false,
        source = 'unknown',
    } = {}) {
        if (this._closed) return false;
        const revision = ++this._statusRevision;
        this._wakeStartup?.();
        // A pushed status takes precedence over a check still waiting on IPC.
        this._cancelConnectionCheck();
        const nextInitialized = !!status?.initialized;
        const nextPending = !!status?.pending;
        const hasIdentity = Boolean(
            status?.steamId
            || this.steamId
            || status?.playerName
            || this.playerName,
        );
        const nextConnected = !!(status?.connected ?? status?.isOnline)
            || (nextInitialized && nextPending && hasIdentity);
        const prevInitialized = this.initialized;
        const prevOnline = this.isOnline;

        if (!nextInitialized && !nextPending) {
            this.initPending = false;
            this._stopPendingResolutionPoll();
            this._enterOfflineMode();
            this.initComplete = true;
            this._updateConnectionState();
            if (emitInitFailed) {
                this.emit(STEAM_EVENTS.INIT_FAILED, { source });
            }
            return false;
        }

        if (status?.steamId !== undefined) {
            this.steamId = status.steamId;
        }
        if (status?.playerName) {
            this.playerName = status.playerName;
        }
        if (status?.appId) {
            this.appId = Number(status.appId);
        }

        this._selectProfile();
        this.initialized = nextInitialized;
        this.initPending = nextPending && !nextConnected;
        this.isOnline = nextConnected;
        this.wasOnline = nextConnected;
        this.initComplete = true;

        // Stop pending poll once we have a definitive state
        if (this.initPending) this._startPendingResolutionPoll();
        else this._stopPendingResolutionPoll();

        if (nextInitialized) {
            this._cachePlayerData();
            this._startConnectionMonitoring();
        }

        if (!nextConnected && this.records) this.records.cloudOwner = null;
        if (nextConnected) {
            await this.refreshCapabilities();
            if (revision !== this._statusRevision) return this.isOnline;
            await this._flushOfflineQueue();
            if (revision !== this._statusRevision) return this.isOnline;
            await this.refreshStatsCache();
            if (revision !== this._statusRevision) return this.isOnline;
            this.records.flush();
        } else if (!nextPending) {
            await this.refreshCapabilities();
        }

        if (revision !== this._statusRevision) return this.isOnline;
        this._updateConnectionState();

        // Allow re-emit of READY when sync comes from a fallback or post-listener
        // path — the earlier emission may have occurred while still in a partial
        // state, leaving the UI unaware that Steam is fully ready.
        const isFallbackSync = typeof source === 'string'
            && (source.includes('fallback') || source.includes('post-listener'));
        if (nextInitialized && (!this.readyEmitted || isFallbackSync)) {
            this.readyEmitted = true;
            this.emit(STEAM_EVENTS.READY, {
                steamId: this.steamId,
                playerName: this.playerName,
                source,
            });
        }

        if (nextConnected && !prevOnline) {
            if (prevInitialized) {
                this.emit(STEAM_EVENTS.RECONNECTED, { source });
            }
            this.emit(STEAM_EVENTS.CONNECTED, { source });
        } else if (!nextConnected && prevOnline) {
            this.emit(STEAM_EVENTS.DISCONNECTED, { source });
        }

        return nextConnected;
    }

    /**
     * Internal initialization with retry logic
     */
    async _doInitialize() {
        if (!electronApi) {
            // A browser build: there is no Steam client to wait for, so say so at once.
            // Listeners that wait for READY or INIT_FAILED (the menu's player card, the
            // Online Versus gate) would otherwise stay in their "connecting" state forever.
            console.log('[SteamService] No IPC available - running in offline mode');
            this._enterOfflineMode();
            this._updateConnectionState();
            this.initComplete = true;
            this.emit(STEAM_EVENTS.INIT_FAILED, { source: 'no-ipc' });
            return false;
        }

        console.log('[SteamService] Initializing...');
        this._setupIpcListeners();

        return this._attemptStartup(1);
    }

    // Only one initial query or retry delay can be pending. A pushed status
    // or shutdown wakes the caller immediately, even if the bridge is hung.
    _startupDelay(ms) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => this._wakeStartup?.(), ms);
            this._wakeStartup = () => {
                clearTimeout(timer);
                this._wakeStartup = null;
                resolve(null);
            };
        });
    }

    async _readStartupStatus(source) {
        const revision = this._statusRevision;
        let status;
        try {
            status = await Promise.race([
                this._startupDelay(STEAM_CONNECTION.TIMEOUT_MS),
                electronApi.invoke(STEAM_IPC.GET_CONNECTION_STATUS),
            ]);
        } catch (error) {
            console.warn('[SteamService] Startup status failed:', error.message);
        } finally {
            this._wakeStartup?.();
        }
        if (this._closed || revision !== this._statusRevision) return this.isOnline;
        if (!status?.initialized && !status?.pending) return null;
        return this._syncFromMainProcessStatus(status, { source });
    }

    async _attemptStartup(attempt) {
        const revision = this._statusRevision;
        const first = this._listenerQuery;
        this._listenerQuery = null;
        const result = await (first ?? this._readStartupStatus(`initialize:attempt-${attempt}`));
        if (this._closed) return false;
        if (this.initComplete || result !== null || revision !== this._statusRevision) return this.isOnline;

        if (attempt < STEAM_RETRY.MAX_ATTEMPTS) {
            await this._startupDelay(STEAM_RETRY.BASE_DELAY_MS * 2 ** (attempt - 1));
            if (this._closed) return false;
            if (revision !== this._statusRevision) return this.isOnline;
            return this._attemptStartup(attempt + 1);
        }

        // All retries failed
        console.log('[SteamService] ⚠️ Steam unavailable after retries - entering offline mode');
        this.initPending = false;
        this._enterOfflineMode();
        this.initComplete = true;
        this._updateConnectionState();
        this.emit(STEAM_EVENTS.INIT_FAILED, { source: 'initialize:retries-exhausted' });
        return false;
    }

    /**
     * Setup IPC listeners for main-process events
     */
    _setupIpcListeners() {
        if (!ipcRenderer || this._ipcListenersInitialized) {
            return;
        }

        this._ipcListenersInitialized = true;

        // A desktop status may have arrived before renderer modules loaded.
        // Share this read with initialize() instead of racing it.
        queueMicrotask(() => {
            if (this._closed || this.initPromise || this.initComplete) return;
            this._listenerQuery = this._readStartupStatus('post-listener-registration-sync').catch((error) => {
                console.warn('[SteamService] Post-listener sync failed:', error.message);
                return null;
            });
        });

        const listen = (channel, handler) => {
            const unsubscribe = ipcRenderer.on(channel, (event, payload) => {
                if (this._closed) return undefined;
                return handler(event, payload);
            });
            if (typeof unsubscribe === 'function') this._unsubscribeIpc.push(unsubscribe);
        };
        const acceptInvite = (payload) => {
            if (this._closed) return;
            const invite = {
                lobbyId: payload?.lobbyId ? String(payload.lobbyId) : null,
                friendSteamId: payload?.friendSteamId ? String(payload.friendSteamId) : null,
                source: payload?.source || 'unknown',
                receivedAt: payload?.receivedAt || Date.now(),
            };

            if (!invite.lobbyId) {
                return;
            }

            if (!this.pendingInvites.some((existing) => existing.lobbyId === invite.lobbyId && existing.receivedAt === invite.receivedAt)) {
                this.pendingInvites.push(invite);
                this.emit(STEAM_EVENTS.INVITE_RECEIVED, invite);
            }
            Promise.resolve(ipcRenderer.invoke('steam:ackInvite', invite.lobbyId)).catch(() => {});
        };
        listen('steam:lobbyJoinRequested', (_event, payload) => acceptInvite(payload));
        const pullInvites = () => Promise.resolve(ipcRenderer.invoke('steam:pendingInvites')).then((pending) => {
            if (Array.isArray(pending)) pending.forEach(acceptInvite);
        }).catch(() => {});

        pullInvites();
        listen('steam:status', async (event, payload) => {
            if (payload?.initialized) pullInvites();
            const shouldEmitInitFailed = this.initPending
                && !payload?.pending
                && !payload?.initialized;
            await this._syncFromMainProcessStatus(payload, {
                emitInitFailed: shouldEmitInitFailed,
                source: payload?.source || 'status-event',
            });
        });

        listen('steam:serverConnection', async (event, payload) => {
            if (!this.initialized && !this.initPending) {
                return;
            }

            await this._syncFromMainProcessStatus({
                initialized: this.initialized,
                connected: !!payload?.connected,
                pending: false,
                steamId: this.steamId,
                playerName: this.playerName,
                appId: this.appId,
            }, {
                source: `server-connection:${payload?.source || 'unknown'}`,
            });
        });
    }

    /**
     * Enter offline mode with cached/default data
     */
    _enterOfflineMode() {
        this._cancelConnectionCheck();
        this.wasOnline = false;
        this.initialized = false;
        this.isOnline = false;
        this.initPending = false;

        // Load cached player data if available
        const cached = this._loadCachedPlayerData();
        if (cached) {
            this.steamId = cached.steamId;
            this.appId = cached.appId || null;
            this.playerName = cached.playerName;
            console.log(`[SteamService] Using cached player: ${this.playerName}`);
        } else {
            this.steamId = STEAM_DEFAULTS.STEAM_ID;
            this.playerName = STEAM_DEFAULTS.PLAYER_NAME;
        }
        this._selectProfile();
        this.capabilities = {
            leaderboards: false,
            cloud: false,
            friends: false,
            achievements: false,
        };
        this.capabilitiesLoaded = true;
    }

    /**
     * Cache player data for offline use
     */
    _cachePlayerData() {
        try {
            localStorage.setItem(STEAM_STORAGE_KEYS.CACHED_PLAYER, JSON.stringify({
                steamId: this.steamId,
                playerName: this.playerName,
                appId: this.appId,
                timestamp: Date.now(),
            }));
        } catch (err) {
            console.warn('[SteamService] Failed to cache player data:', err.message);
        }
    }

    /**
     * Load cached player data
     */
    _loadCachedPlayerData() {
        try {
            const cached = localStorage.getItem(STEAM_STORAGE_KEYS.CACHED_PLAYER);
            return cached ? JSON.parse(cached) : null;
        } catch (err) {
            return null;
        }
    }

    // ============================================================
    // Connection Monitoring
    // ============================================================

    /**
     * Start periodic connection checks
     */
    _startConnectionMonitoring() {
        if (this.connectionCheckInterval) {
            return;
        }

        this.connectionCheckInterval = setInterval(async () => {
            const current = await this._checkConnection();
            if (current && this.isOnline) this.records.flush();
        }, STEAM_CONNECTION.CHECK_INTERVAL_MS);

        console.log(`[SteamService] Connection monitoring started (every ${STEAM_CONNECTION.CHECK_INTERVAL_MS / 1000}s)`);
    }

    /**
     * Stop connection monitoring
     */
    _stopConnectionMonitoring() {
        this._cancelConnectionCheck();
        if (this.connectionCheckInterval) {
            clearInterval(this.connectionCheckInterval);
            this.connectionCheckInterval = null;
        }
    }

    _cancelConnectionCheck() {
        this._connectionCheck?.cancel();
        this._connectionCheck = null;
    }

    /** A retired poll must neither publish a stale result nor flush records. */
    async _checkConnection() {
        if (!ipcRenderer) return false;
        this._cancelConnectionCheck();
        const check = {};
        this._connectionCheck = check;
        const deadline = new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Timeout')), STEAM_CONNECTION.TIMEOUT_MS);
            check.cancel = () => {
                clearTimeout(timer);
                resolve(false);
            };
        });

        try {
            const isOnline = await Promise.race([
                (async () => {
                    try {
                        return await ipcRenderer.invoke(STEAM_IPC.CHECK_CONNECTION);
                    } catch (err) {
                        if (this._connectionCheck !== check) return false;
                        return ipcRenderer.invoke(STEAM_IPC.IS_INITIALIZED);
                    }
                })(),
                deadline,
            ]);
            check.cancel();
            if (this._connectionCheck !== check) return false;

            if (isOnline && !this.wasOnline) {
                // Reconnected
                console.log('[SteamService] ✅ Reconnected to Steam');
                this.isOnline = true;
                this.wasOnline = true;
                this.emit(STEAM_EVENTS.RECONNECTED);
                this.emit(STEAM_EVENTS.CONNECTED);
                await this._flushOfflineQueue();
                if (this._connectionCheck !== check) return false;
                await this.refreshStatsCache();
                if (this._connectionCheck !== check) return false;
                await this.refreshCapabilities();
                if (this._connectionCheck !== check) return false;
                this._updateConnectionState();
            } else if (!isOnline && this.wasOnline) {
                // Disconnected
                console.log('[SteamService] ⚠️ Disconnected from Steam');
                this.isOnline = false;
                this.wasOnline = false;
                this.emit(STEAM_EVENTS.DISCONNECTED);
                this._updateConnectionState();
            }
        } catch (err) {
            if (this._connectionCheck === check && this.wasOnline) {
                console.log('[SteamService] ⚠️ Lost connection to Steam:', err.message);
                this.isOnline = false;
                this.wasOnline = false;
                this.emit(STEAM_EVENTS.DISCONNECTED);
                this._updateConnectionState();
            }
        } finally {
            check.cancel();
        }
        if (this._connectionCheck !== check) return false;
        this._connectionCheck = null;
        return true;
    }

    /**
     * Poll main process for definitive Steam status when initial query
     * returned a pending state. Handles the race condition where push
     * events from main are missed because renderer IPC listeners weren't
     * registered yet (ES modules load asynchronously after did-finish-load).
     */
    _startPendingResolutionPoll() {
        if (this._pendingPollTimer) {
            return;
        }

        const POLL_INTERVAL_MS = 1500;
        const MAX_POLLS = 10; // 15 seconds max
        let pollCount = 0;

        this._pendingHardFallbackTimer = setTimeout(async () => {
            if (!this.initPending || this._closed) return;
            const revision = this._statusRevision;
            try {
                const status = await electronApi.invoke(STEAM_IPC.GET_CONNECTION_STATUS);
                if (revision !== this._statusRevision || !this.initPending) return;
                if (status) await this._syncFromMainProcessStatus(status, { source: 'pending-hard-fallback-20s' });
            } catch (_) { /* best-effort */ }
            if (this.initPending && !this._closed) {
                this._stopPendingResolutionPoll();
                this._enterOfflineMode();
                this._updateConnectionState();
                this.emit(STEAM_EVENTS.INIT_FAILED, { source: 'hard-fallback-timeout' });
            }
        }, 20000);

        this._pendingPollTimer = setInterval(async () => {
            if (this._closed) return;
            pollCount++;

            if (!this.initPending || this.isOnline || pollCount > MAX_POLLS) {
                this._stopPendingResolutionPoll();

                if (pollCount > MAX_POLLS && this.initPending) {
                    console.log('[SteamService] Pending resolution timed out after polling');
                    this.initPending = false;
                    this._updateConnectionState();
                    this.emit(STEAM_EVENTS.INIT_FAILED, { source: 'pending-poll-timeout' });
                }
                return;
            }

            const revision = this._statusRevision;
            try {
                const status = await electronApi.invoke(STEAM_IPC.GET_CONNECTION_STATUS);
                if (revision !== this._statusRevision || !this.initPending || status?.pending) return;
                await this._syncFromMainProcessStatus(status, {
                    emitInitFailed: true,
                    source: status?.initialized ? `pending-poll:${pollCount}` : 'pending-poll-failed',
                });
            } catch (err) {
                console.warn('[SteamService] Pending poll error:', err.message);
            }
        }, POLL_INTERVAL_MS);
    }

    _stopPendingResolutionPoll() {
        if (this._pendingPollTimer) {
            clearInterval(this._pendingPollTimer);
            this._pendingPollTimer = null;
        }
        if (this._pendingHardFallbackTimer) {
            clearTimeout(this._pendingHardFallbackTimer);
            this._pendingHardFallbackTimer = null;
        }
    }

    // ============================================================
    // Capability & State Model
    // ============================================================

    _setConnectionState(nextState) {
        if (this.connectionState === nextState) {
            return;
        }
        this.connectionState = nextState;
        this.emit(STEAM_EVENTS.STATE_CHANGED, { state: nextState });
    }

    _updateConnectionState() {
        if (!ipcRenderer) {
            this._setConnectionState('no_steam');
            return;
        }

        if (this.initPending) {
            this._setConnectionState('connecting');
            return;
        }

        if (!this.initialized) {
            this._setConnectionState('no_steam');
            return;
        }

        if (!this.isOnline) {
            this._setConnectionState('offline');
            return;
        }

        if (!this.capabilitiesLoaded) {
            this._setConnectionState('connected');
            return;
        }

        // Leaderboards are not counted: where the Steam client has none, the game shows none
        // (ui/components/steam-leaderboard-panel.js), so nothing is missing for the player.
        const capabilities = this.capabilities || {};
        const anyMissing = !capabilities.cloud
            || !capabilities.friends
            || !capabilities.achievements;

        this._setConnectionState(anyMissing ? 'partial' : 'connected');
    }

    async refreshCapabilities() {
        if (!ipcRenderer || !this.isOnline) {
            this.capabilities = {
                leaderboards: false,
                cloud: false,
                friends: false,
                achievements: false,
            };
            this.capabilitiesLoaded = true;
            this.emit(STEAM_EVENTS.CAPABILITIES_UPDATED, { ...this.capabilities });
            return this.capabilities;
        }

        const revision = this._statusRevision;
        try {
            const caps = await ipcRenderer.invoke(STEAM_IPC.GET_CAPABILITIES);
            if (revision !== this._statusRevision || !this.isOnline) return this.capabilities;
            if (caps && typeof caps === 'object') {
                this.capabilities = {
                    leaderboards: !!caps.leaderboards,
                    cloud: !!caps.cloud,
                    friends: !!caps.friends,
                    achievements: !!caps.achievements,
                };
                this.capabilitiesLoaded = true;
                this.emit(STEAM_EVENTS.CAPABILITIES_UPDATED, { ...this.capabilities });
                this._updateConnectionState();
            }
        } catch (err) {
            if (revision !== this._statusRevision || !this.isOnline) return this.capabilities;
            console.warn('[SteamService] Failed to refresh capabilities:', err.message);
            this.capabilitiesLoaded = true;
            this.capabilities = {
                leaderboards: false,
                cloud: false,
                friends: false,
                achievements: false,
            };
            this.emit(STEAM_EVENTS.CAPABILITIES_UPDATED, { ...this.capabilities });
            this._updateConnectionState();
        }

        return this.capabilities;
    }

    getCapabilities() {
        return { ...this.capabilities };
    }

    getConnectionState() {
        return this.connectionState;
    }

    async retryConnection() {
        if (!ipcRenderer || this._closed) {
            return false;
        }

        const revision = this._statusRevision;
        try {
            this.initPending = true;
            this._updateConnectionState();
            const status = await ipcRenderer.invoke(STEAM_IPC.GET_CONNECTION_STATUS);
            if (this._closed || revision !== this._statusRevision) return this.isOnline;
            if (status?.initialized || status?.pending) {
                return this._syncFromMainProcessStatus(status, {
                    source: 'retry-connection',
                });
            }
        } catch (err) {
            if (this._closed || revision !== this._statusRevision) return this.isOnline;
            console.warn('[SteamService] Retry connection failed:', err.message);
        }

        this.initPending = false;
        this._enterOfflineMode();
        this._updateConnectionState();
        return false;
    }

    // ============================================================
    // Event System
    // ============================================================

    /**
     * Subscribe to an event
     */
    on(event, callback) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event).add(callback);
        return () => this.off(event, callback);
    }

    /**
     * Unsubscribe from an event
     */
    off(event, callback) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).delete(callback);
        }
    }

    /**
     * Emit an event to all listeners
     */
    emit(event, data = {}) {
        console.log(`[SteamService] Event: ${event}`, data);
        if (this.listeners.has(event)) {
            for (const callback of this.listeners.get(event)) {
                try {
                    callback(data);
                } catch (err) {
                    console.error(`[SteamService] Event handler error for ${event}:`, err);
                }
            }
        }
    }

    /**
     * Consume any pending invites that arrived before listeners attached
     */
    consumePendingInvites() {
        if (this.pendingInvites.length === 0) {
            return [];
        }
        const invites = [...this.pendingInvites];
        this.pendingInvites.length = 0;
        return invites;
    }

    // ============================================================
    // Offline Queue
    // ============================================================

    /**
     * Queue an action for when Steam reconnects
     */
    queueAction(action, data) {
        const entry = {
            action,
            data,
            profile: this._profile,
            timestamp: Date.now(),
            attempts: 0,
            nextAttemptAt: 0,
        };

        if (!this._coalesceQueueEntry(entry)) {
            this.offlineQueue.push(entry);
        }
        this._saveOfflineQueue();
        console.log(`[SteamService] Queued action: ${action}`);
    }

    _getLeaderboardSort(leaderboardName) {
        // Old offline scores still belong to their original campaign's boards, and to the
        // generation of the orb's board they were set on.
        return isOdysseyTimeBoardName(leaderboardName) ? 'asc' : 'desc';
    }

    _getQueueBackoffMs(attempts) {
        return steamRetryDelayMs(attempts, OFFLINE_QUEUE_BACKOFF);
    }

    _normalizeQueueEntry(entry) {
        if (!entry || typeof entry !== 'object') return null;
        return {
            ...entry,
            attempts: Number.isFinite(entry.attempts) ? entry.attempts : 0,
            nextAttemptAt: Number.isFinite(entry.nextAttemptAt) ? entry.nextAttemptAt : 0,
            timestamp: Number.isFinite(entry.timestamp) ? entry.timestamp : Date.now(),
        };
    }

    _isQueueActionSupported(action) {
        if (!this.capabilitiesLoaded) return true;
        if (action === 'uploadScore') return this.capabilities?.leaderboards !== false;
        if (action === 'cloudWrite' || action === 'cloudDelete') return this.capabilities?.cloud !== false;
        if (action === 'unlockAchievement') return this.capabilities?.achievements !== false;
        return true;
    }

    _isFlushResultSuccess(action, result) {
        if (typeof result === 'boolean') return result;
        if (!result) return false;
        if (result.queued) return false;
        if (result.success === false) return false;
        if (result.supported === false) return false;
        return true;
    }

    // A file has one current intent, whether a write or a delete. An older
    // request may still return from IPC, but it no longer owns a retry.
    _retireCloudReplay(filename) {
        this._cloudReplays.delete(`${this._profile}:${filename}`);
        const before = this.offlineQueue.length;
        this.offlineQueue = this.offlineQueue.filter((item) => (
            item.profile !== this._profile || item.data?.filename !== filename
            || (item.action !== 'cloudWrite' && item.action !== 'cloudDelete')
        ));
        if (this.offlineQueue.length !== before) this._saveOfflineQueue();
    }

    _coalesceQueueEntry(entry) {
        const { action, data } = entry;
        if (!action) return false;

        const findIndex = (predicate) => {
            for (let i = this.offlineQueue.length - 1; i >= 0; i--) {
                if (this.offlineQueue[i].profile === entry.profile && predicate(this.offlineQueue[i])) return i;
            }
            return -1;
        };

        if ((action === 'cloudWrite' || action === 'cloudDelete') && data?.filename) {
            this._retireCloudReplay(data.filename);
            return false;
        }

        if ((action === 'setStat' || action === 'setStatMax') && data?.name) {
            const idxIncrement = findIndex((item) => item.action === 'incrementStat' && item.data?.name === data.name);
            if (idxIncrement >= 0) {
                this.offlineQueue.splice(idxIncrement, 1);
            }
            const idx = findIndex((item) => item.action === action && item.data?.name === data.name);
            if (idx >= 0) {
                const existing = this.offlineQueue[idx];
                if (action === 'setStatMax') {
                    existing.data.value = Math.max(existing.data.value || 0, data.value || 0);
                } else {
                    existing.data.value = data.value;
                }
                existing.timestamp = Date.now();
                existing.attempts = 0;
                existing.nextAttemptAt = 0;
                return true;
            }
            return false;
        }

        if (action === 'incrementStat' && data?.name) {
            const idxSet = findIndex((item) => (item.action === 'setStat' || item.action === 'setStatMax')
                && item.data?.name === data.name);
            if (idxSet >= 0) {
                const existing = this.offlineQueue[idxSet];
                const delta = Number(data.amount || 0);
                existing.data.value = Number(existing.data.value || 0) + delta;
                existing.timestamp = Date.now();
                existing.attempts = 0;
                existing.nextAttemptAt = 0;
                return true;
            }
            const idx = findIndex((item) => item.action === action && item.data?.name === data.name);
            if (idx >= 0) {
                const existing = this.offlineQueue[idx];
                existing.data.amount = Number(existing.data.amount || 0) + Number(data.amount || 0);
                existing.timestamp = Date.now();
                existing.attempts = 0;
                existing.nextAttemptAt = 0;
                return true;
            }
            return false;
        }

        if (action === 'uploadScore' && data?.leaderboardName) {
            const idx = findIndex((item) => item.action === action
                && item.data?.leaderboardName === data.leaderboardName);
            if (idx >= 0) {
                const existing = this.offlineQueue[idx];
                const sort = this._getLeaderboardSort(data.leaderboardName);
                const existingScore = Number(existing.data.score || 0);
                const incomingScore = Number(data.score || 0);
                const isBetter = sort === 'asc'
                    ? incomingScore < existingScore
                    : incomingScore > existingScore;
                if (isBetter) {
                    existing.data = data;
                    existing.timestamp = Date.now();
                    existing.attempts = 0;
                    existing.nextAttemptAt = 0;
                }
                return true;
            }
            return false;
        }

        if (action === 'unlockAchievement' && data?.name) {
            const idx = findIndex((item) => item.action === action && item.data?.name === data.name);
            if (idx >= 0) {
                return true;
            }
            return false;
        }

        return false;
    }

    /**
     * Flush queued actions to Steam
     */
    async _flushOfflineQueue() {
        if (this.offlineQueue.length === 0 || !this.isOnline) {
            return;
        }

        const now = Date.now();
        const pending = [];
        const deferred = [];

        for (const entry of this.offlineQueue) {
            const normalized = this._normalizeQueueEntry(entry);
            if (!normalized) continue;

            if (normalized.nextAttemptAt && normalized.nextAttemptAt > now) {
                deferred.push(normalized);
                continue;
            }

            if (normalized.profile !== this._profile || !this._isQueueActionSupported(normalized.action)) {
                deferred.push(normalized);
                continue;
            }

            if (normalized.action === 'cloudWrite' || normalized.action === 'cloudDelete') {
                this._cloudReplays.set(`${normalized.profile}:${normalized.data?.filename}`, normalized);
            }
            pending.push(normalized);
        }

        if (pending.length === 0) {
            this.offlineQueue = deferred;
            this._saveOfflineQueue();
            return;
        }

        console.log(`[SteamService] Flushing ${pending.length} queued actions...`);
        this.offlineQueue = deferred;

        // Preserve queue order across dependent stats and cloud actions.
        let chain = Promise.resolve();
        for (const item of pending) chain = chain.then(() => this._replayOfflineAction(item));
        await chain;

        this._saveOfflineQueue();

        if (pending.length > 0) {
            this.emit(STEAM_EVENTS.QUEUE_FLUSHED, { count: pending.length });
        }
    }

    async _replayOfflineAction(item) {
        const cloud = item.action === 'cloudWrite' || item.action === 'cloudDelete';
        const key = `${item.profile}:${item.data?.filename}`;
        const current = () => this._cloudReplays.get(key) === item;
        if (cloud && !current()) return;
        try {
            // An earlier IPC request can outlast the account that started this flush.
            if (item.profile !== this._profile || !this.isOnline) {
                this.offlineQueue.push(item);
                return;
            }
            const result = await this._invokeQueuedAction(item);
            if (!this._isFlushResultSuccess(item.action, result)) {
                throw new Error(result?.error || 'Steam API unavailable');
            }
        } catch (err) {
            if (cloud && !current()) return;
            console.warn(`[SteamService] Failed to flush: ${item.action}`, err.message);
            item.attempts = Number(item.attempts || 0) + 1;
            item.nextAttemptAt = Date.now() + this._getQueueBackoffMs(item.attempts);
            this.offlineQueue.push(item);
        } finally {
            if (cloud && current()) this._cloudReplays.delete(key);
        }
    }

    _invokeQueuedAction(item) {
        if (item.action === 'cloudWrite') return this._writeCloudFile(item.data.filename, item.data.data);
        if (item.action === 'cloudDelete') return this._deleteCloudFile(item.data.filename);
        return ipcRenderer.invoke(`steam:${item.action}`, item.data);
    }

    /**
     * Load offline queue from localStorage
     */
    _loadOfflineQueue() {
        try {
            const stored = localStorage.getItem(STEAM_STORAGE_KEYS.OFFLINE_QUEUE);
            const parsed = stored ? JSON.parse(stored) : [];
            if (!Array.isArray(parsed)) return [];
            // Only the cloud synchronizer can reconcile a saved intent with a
            // newer remote file. An old raw delete is as unsafe as a raw write.
            // Preserve the first unowned legacy queue for inspection.
            const unowned = new Set([
                'cloudWrite', 'cloudDelete', 'uploadScore', 'incrementStat', 'setStat', 'setStatMax', 'unlockAchievement',
            ]);
            if (parsed.some((item) => unowned.has(item?.action)) && !localStorage.getItem('steamLegacyPendingArchive')) {
                localStorage.setItem('steamLegacyPendingArchive', stored);
            }
            const ttlMs = 7 * 24 * 60 * 60 * 1000;
            const now = Date.now();
            return parsed
                .map((item) => this._normalizeQueueEntry(item))
                .filter((item) => item && !unowned.has(item.action) && now - (item.timestamp || now) <= ttlMs);
        } catch (err) {
            return [];
        }
    }

    /**
     * Save offline queue to localStorage
     */
    _saveOfflineQueue() {
        try {
            const maxEntries = 500;
            if (this.offlineQueue.length > maxEntries) {
                this.offlineQueue = this.offlineQueue.slice(-maxEntries);
            }
            localStorage.setItem(STEAM_STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify(this.offlineQueue));
        } catch (err) {
            console.warn('[SteamService] Failed to save offline queue:', err.message);
        }
    }

    // ============================================================
    // Stats Cache (local mirror)
    // ============================================================

    _selectProfile() {
        const profile = this.steamId ? `${this.appId ?? ''}/${this.steamId}` : null;
        if (profile === this._profile) return;
        this._profile = profile;
        this.statsCache = this._loadStatsCache();
        this.statsCacheTimestamp = 0;
    }

    // Leave the pre-profile mirror intact. Its owner is unknown.
    _statsCacheKey() {
        return `${STEAM_STORAGE_KEYS.STATS_CACHE}/${this._profile ?? 'offline'}`;
    }

    _loadStatsCache() {
        try {
            const stored = localStorage.getItem(this._statsCacheKey());
            return stored ? JSON.parse(stored) : {};
        } catch (err) {
            return {};
        }
    }

    _saveStatsCache() {
        try {
            localStorage.setItem(this._statsCacheKey(), JSON.stringify(this.statsCache || {}));
        } catch (err) {
            console.warn('[SteamService] Failed to save stats cache:', err.message);
        }
    }

    _setCachedStat(name, value) {
        if (!name) return;
        const safeValue = Number.isFinite(value) ? Math.floor(value) : 0;
        this.statsCache = this.statsCache || {};
        this.statsCache[name] = safeValue;
        this.statsCacheTimestamp = Date.now();
        this._saveStatsCache();
    }

    getCachedStat(name, fallback = 0) {
        if (!name) return fallback;
        const value = this.statsCache?.[name];
        return Number.isFinite(value) ? value : fallback;
    }

    async refreshStatsCache() {
        if (!ipcRenderer || !this.isOnline) {
            return this.statsCache || {};
        }

        // getStats owns the guarded merge and persists it once.
        await this.getStats();
        return this.statsCache || {};
    }

    // ============================================================
    // Public API
    // ============================================================

    /**
     * Get current connection status
     */
    getStatus() {
        return {
            initialized: this.initialized,
            isOnline: this.isOnline,
            pending: this.initPending,
            steamId: this.steamId,
            playerName: this.playerName,
            queuedActions: this.offlineQueue.length,
            connectionState: this.connectionState,
            capabilities: { ...this.capabilities },
        };
    }

    /**
     * Check if Steam features are available
     */
    isAvailable() {
        return this.initialized && this.isOnline;
    }

    /**
     * Wait for initialization to complete
     */
    async waitForInit() {
        if (this.initComplete) {
            return this.initialized;
        }

        if (this.initPromise) {
            return this.initPromise;
        }

        return this.initialize();
    }

    /**
     * Shutdown and cleanup
     */
    async shutdown() {
        console.log('[SteamService] Shutting down...');
        if (this._closed) return;
        this._closed = true;
        this._statusRevision += 1;
        this.isOnline = false;
        this.wasOnline = false;
        this.initPending = false;
        this._wakeStartup?.();
        this._stopPendingResolutionPoll();
        this._stopConnectionMonitoring();
        this._unsubscribeIpc.splice(0).forEach((unsubscribe) => unsubscribe());
        this._saveOfflineQueue();
        this.listeners.clear();

        // Clear Rich Presence on shutdown
        await this.clearRichPresence();
    }

    // ============================================================
    // Avatar API (3-tier cache: memory → localStorage → IPC)
    // ============================================================

    /**
     * Get player avatar with caching
     * @param {string} steamId - Steam ID to fetch avatar for (null = local player)
     * @param {string} size - 'small' (32), 'medium' (64), 'large' (184)
     * @returns {Promise<string|null>} - Base64 data URL or null
     */
    async getAvatar(steamId = null, size = 'medium') {
        const targetId = steamId || this.steamId;
        if (!targetId) return null;

        const cacheKey = `${targetId}_${size}`;
        const pending = this.avatarRequests.get(cacheKey);
        if (pending) return pending;

        const recent = this.avatarCache.get(cacheKey);
        const fresh = (entry) => entry?.url && Date.now() - entry.timestamp < AVATAR_CACHE.TTL_MS;
        const cached = fresh(recent) ? recent : this._loadAvatarCache()?.[cacheKey];
        if (fresh(cached)) {
            this._rememberAvatar(cacheKey, cached);
            return cached.url;
        }
        if (!ipcRenderer || !this.isOnline) return null;

        const request = this._fetchAvatar(targetId, size, cacheKey);
        this.avatarRequests.set(cacheKey, request);
        try {
            return await request;
        } finally {
            this.avatarRequests.delete(cacheKey);
        }
    }

    _rememberAvatar(cacheKey, entry) {
        this.avatarCache.delete(cacheKey);
        this.avatarCache.set(cacheKey, entry);
        if (this.avatarCache.size > AVATAR_CACHE.MAX_MEMORY_ENTRIES) {
            this.avatarCache.delete(this.avatarCache.keys().next().value);
        }
    }

    async _fetchAvatar(targetId, size, cacheKey) {
        // Cards, results and explicit batches all share the same IPC allowance.
        if (this.activeAvatarRequests < AVATAR_CACHE.BATCH_CONCURRENCY) {
            this.activeAvatarRequests++;
        } else {
            await new Promise((resolve) => { this.avatarWaiters.push(resolve); });
        }
        try {
            if (!this.isOnline) return null;
            const url = await ipcRenderer.invoke('steam:getAvatar', targetId, size);
            if (url) {
                const entry = { url, timestamp: Date.now() };
                this._rememberAvatar(cacheKey, entry);
                // Other replies can have landed while the native request was pending.
                const cache = this._loadAvatarCache();
                if (cache) {
                    cache[cacheKey] = entry;
                    this._saveAvatarCache(cache);
                }
            }
            return url;
        } catch (err) {
            console.warn('[SteamService] Failed to fetch avatar:', err?.message || err);
            return null;
        } finally {
            const next = this.avatarWaiters.shift();
            if (next) next();
            else this.activeAvatarRequests--;
        }
    }

    /** Parse the stored portraits once for cards built together. Never retain across an IPC wait. */
    _loadAvatarCache() {
        if (this.avatarStorageSnapshot !== undefined) return this.avatarStorageSnapshot;
        queueMicrotask(() => { this.avatarStorageSnapshot = undefined; });
        let stored;
        try {
            stored = localStorage.getItem(STEAM_STORAGE_KEYS.AVATAR_CACHE);
        } catch {
            // We cannot safely merge new portraits if this read was denied.
            this.avatarStorageSnapshot = null;
            return null;
        }
        let cache;
        try {
            cache = stored && JSON.parse(stored);
        } catch {
            // A malformed cache can be replaced when a portrait arrives.
        }
        this.avatarStorageSnapshot = cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {};
        return this.avatarStorageSnapshot;
    }

    /**
     * Save avatar cache to localStorage
     */
    _saveAvatarCache(cache) {
        try {
            // Enforce storage limit
            const keys = Object.keys(cache);
            if (keys.length > AVATAR_CACHE.MAX_STORAGE_ENTRIES) {
                // Sort by timestamp (oldest first) and remove excess
                const sorted = keys.sort((a, b) => (cache[a]?.timestamp || 0) - (cache[b]?.timestamp || 0));
                const toRemove = sorted.slice(0, keys.length - AVATAR_CACHE.MAX_STORAGE_ENTRIES);
                toRemove.forEach((key) => delete cache[key]);
            }
            localStorage.setItem(STEAM_STORAGE_KEYS.AVATAR_CACHE, JSON.stringify(cache));
        } catch (err) {
            console.warn('[SteamService] Failed to save avatar cache:', err.message);
        }
    }

    /**
     * Batch load avatars for multiple Steam IDs
     * More efficient than loading one-by-one for lobbies/results screens
     * @param {string[]} steamIds - Array of Steam IDs
     * @param {string} size - Avatar size
     * @returns {Promise<Map<string, string|null>>} - Map of steamId -> avatar URL
     */
    async getAvatarsBatch(steamIds, size = 'medium') {
        const ids = [...new Set(steamIds)];
        return new Map(await Promise.all(ids.map(async (id) => [id, await this.getAvatar(id, size)])));
    }

    // ============================================================
    // Friends & Social API
    // ============================================================

    /**
     * Get list of Steam friends with status
     * @returns {Promise<Array>} - Array of friend objects
     */
    async getFriends() {
        if (!ipcRenderer || !this.isOnline) {
            return [];
        }

        // Check cache
        if (this.friendsCache && Date.now() - this.friendsCacheTimestamp < this.FRIENDS_CACHE_TTL) {
            return this.friendsCache;
        }

        try {
            const friends = await ipcRenderer.invoke('steam:getFriends');
            this.friendsCache = friends || [];
            this.friendsCacheTimestamp = Date.now();
            return this.friendsCache;
        } catch (err) {
            console.warn('[SteamService] Failed to get friends:', err.message);
            return [];
        }
    }

    /**
     * Get friends currently playing this game
     * @returns {Promise<Array>} - Friends playing Serenity Blocks
     */
    async getFriendsPlayingGame() {
        const friends = await this.getFriends();
        // Filter to friends in-game (gameId matches our app)
        if (!this.appId) return [];
        const appId = String(this.appId);
        return friends.filter((f) => f.gameId && f.inGame && f.gameId === appId);
    }

    /**
     * Get persona state for a friend
     * @param {string} steamId
     * @returns {Promise<Object>} - Persona state info
     */
    async getPersonaState(steamId) {
        if (!ipcRenderer || !this.isOnline) {
            return { state: PERSONA_STATE.OFFLINE, label: 'Offline' };
        }

        try {
            const state = await ipcRenderer.invoke('steam:getPersonaState', steamId);
            return {
                state,
                label: PERSONA_STATE_LABELS[state] || 'Unknown',
                isOnline: state !== PERSONA_STATE.OFFLINE,
            };
        } catch (err) {
            return { state: PERSONA_STATE.OFFLINE, label: 'Offline', isOnline: false };
        }
    }

    /**
     * Send a game invite to a friend
     * @param {string} steamId - Friend's Steam ID
     * @param {string} lobbyId - Current lobby ID
     * @returns {Promise<boolean>}
     */
    async inviteFriend(steamId, lobbyId) {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            return await ipcRenderer.invoke('steam:inviteToLobby', steamId, lobbyId);
        } catch (err) {
            console.warn('[SteamService] Failed to invite friend:', err.message);
            return false;
        }
    }

    /**
     * Open Steam's invite dialog for the current lobby
     * @param {string} lobbyId
     * @returns {Promise<boolean>}
     */
    async openLobbyInviteDialog(lobbyId) {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.OPEN_LOBBY_INVITE_DIALOG, lobbyId);
        } catch (err) {
            console.warn('[SteamService] Failed to open invite dialog:', err.message);
            return false;
        }
    }

    // ============================================================
    // Steam Overlay API
    // ============================================================

    /**
     * Activate Steam overlay to a specific page
     * @param {string} type - 'Friends', 'Community', 'Players', 'Settings', 'OfficialGameGroup', 'Stats', 'Achievements'
     */
    async activateOverlay(type = 'Friends') {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            return await ipcRenderer.invoke('steam:activateOverlay', type);
        } catch (err) {
            console.warn('[SteamService] Failed to activate overlay:', err.message);
            return false;
        }
    }

    /**
     * Activate Steam overlay to a user's profile
     * @param {string} steamId - User's Steam ID
     */
    async activateOverlayToUser(steamId) {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            return await ipcRenderer.invoke('steam:activateOverlayToUser', 'steamid', steamId);
        } catch (err) {
            console.warn('[SteamService] Failed to open user profile:', err.message);
            return false;
        }
    }

    // ============================================================
    // Rich Presence API
    // ============================================================

    /**
     * Set Rich Presence status (shows in Steam Friends)
     * @param {string} status - The line as plain text, for the `status` key (game info)
     * @param {{ token?: string|null, params?: Record<string, string> }} [display] - The
     *   friends-list line: a `#token` from steam/rich-presence/english.vdf and the keys it
     *   fills in. Steam shows `steam_display` only as a token the uploaded file defines.
     */
    async setRichPresence(status, { token = null, params = {} } = {}) {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            // The keys first, so the line never names a token whose values are missing.
            const results = await Promise.all(Object.entries(params).map(
                ([key, value]) => ipcRenderer.invoke('steam:setRichPresence', key, value),
            ));
            if (token) results.push(await ipcRenderer.invoke('steam:setRichPresence', 'steam_display', token));
            results.push(await ipcRenderer.invoke('steam:setRichPresence', 'status', status));
            if (results.some((ok) => ok === false || ok === null)) return false;
            console.log(`[SteamService] Rich Presence: ${status}`);
            return true;
        } catch (err) {
            console.warn('[SteamService] Failed to set Rich Presence:', err.message);
            return false;
        }
    }

    /**
     * Clear Rich Presence
     */
    async clearRichPresence() {
        if (!ipcRenderer) return false;

        try {
            await ipcRenderer.invoke('steam:clearRichPresence');
            return true;
        } catch (err) {
            return false;
        }
    }

    /**
     * Set an arbitrary Rich Presence key/value pair
     * @param {string} key
     * @param {string|null} value
     */
    async setRichPresenceKey(key, value) {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            await ipcRenderer.invoke('steam:setRichPresence', key, value);
            return true;
        } catch (err) {
            console.warn('[SteamService] Failed to set Rich Presence key:', err.message);
            return false;
        }
    }

    /**
     * Clear a Rich Presence key
     * @param {string} key
     */
    async clearRichPresenceKey(key) {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            await ipcRenderer.invoke('steam:setRichPresence', key, null);
            return true;
        } catch (err) {
            console.warn('[SteamService] Failed to clear Rich Presence key:', err.message);
            return false;
        }
    }

    // ============================================================
    // Steam Stats API
    // ============================================================

    async getStat(name) {
        if (!ipcRenderer || !this.isOnline) {
            return null;
        }

        const revision = this._statusRevision;
        try {
            const value = await ipcRenderer.invoke(STEAM_IPC.GET_STAT, name);
            if (revision !== this._statusRevision || !this.isOnline) return null;
            if (value !== null && value !== undefined) {
                this._setCachedStat(name, value);
            }
            return value;
        } catch (err) {
            console.warn('[SteamService] Failed to get stat:', err.message);
            return null;
        }
    }

    async setStat(name, value) {
        const safeValue = Number.isFinite(value) ? Math.floor(value) : 0;
        this._setCachedStat(name, safeValue);

        if (!ipcRenderer || !this.isOnline) {
            this.queueAction('setStat', { name, value: safeValue });
            return false;
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.SET_STAT, name, safeValue);
        } catch (err) {
            console.warn('[SteamService] Failed to set stat:', err.message);
            return false;
        }
    }

    async setStatMax(name, value) {
        const safeValue = Number.isFinite(value) ? Math.floor(value) : 0;
        const cached = this.getCachedStat(name, null);
        if (cached === null || safeValue > cached) {
            this._setCachedStat(name, safeValue);
        }

        if (!ipcRenderer || !this.isOnline) {
            this.queueAction('setStatMax', { name, value: safeValue });
            return false;
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.SET_STAT_MAX, name, safeValue);
        } catch (err) {
            console.warn('[SteamService] Failed to set max stat:', err.message);
            return false;
        }
    }

    async incrementStat(name, amount = 1) {
        const delta = Number.isFinite(amount) ? Math.floor(amount) : 1;
        const nextValue = this.getCachedStat(name, 0) + delta;
        this._setCachedStat(name, nextValue);

        if (!ipcRenderer || !this.isOnline) {
            this.queueAction('incrementStat', { name, amount: delta });
            return false;
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.INCREMENT_STAT, name, delta);
        } catch (err) {
            console.warn('[SteamService] Failed to increment stat:', err.message);
            return false;
        }
    }

    async storeStats() {
        if (!ipcRenderer || !this.isOnline) {
            return false;
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.STORE_STATS);
        } catch (err) {
            console.warn('[SteamService] Failed to store stats:', err.message);
            return false;
        }
    }

    async getStats(names = STEAM_STATS) {
        if (!ipcRenderer || !this.isOnline) {
            return {};
        }

        const revision = this._statusRevision;
        try {
            const stats = await ipcRenderer.invoke(STEAM_IPC.GET_STATS, names);
            if (revision !== this._statusRevision || !this.isOnline) return {};
            if (stats && typeof stats === 'object') {
                this.statsCache = { ...(this.statsCache || {}), ...stats };
                this.statsCacheTimestamp = Date.now();
                this._saveStatsCache();
            }
            return stats;
        } catch (err) {
            console.warn('[SteamService] Failed to get stats:', err.message);
            return {};
        }
    }

    // ============================================================
    // Steam Leaderboards API (feature-detected)
    // ============================================================

    async uploadScore(leaderboardName, score, scoreDetails = {}) {
        const details = { ...(scoreDetails || {}) };
        if (!ipcRenderer || !this.isOnline) {
            details.flags = (details.flags || 0) | SCORE_DETAIL_FLAGS.OFFLINE_SUBMISSION;
            const detailsPayload = normalizeScoreDetails(details);
            this.queueAction('uploadScore', {
                leaderboardName,
                score,
                ...detailsPayload,
            });
            return { queued: true };
        }

        try {
            const detailsPayload = normalizeScoreDetails(details);
            return await ipcRenderer.invoke(STEAM_IPC.UPLOAD_SCORE, {
                leaderboardName,
                score,
                ...detailsPayload,
            });
        } catch (err) {
            console.warn('[SteamService] Failed to upload score:', err.message);
            return { supported: false, success: false, error: err.message };
        }
    }

    cloudList() { return ipcRenderer?.invoke('steam:cloudList'); }

    async getLeaderboard(name, type = 'global', start = 0, count = 10) {
        if (!ipcRenderer || !this.isOnline) {
            return { supported: false, entries: [] };
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.GET_LEADERBOARD, {
                leaderboardName: name, type, start, end: start + count - 1,
            });
        } catch (err) {
            console.warn('[SteamService] Failed to get leaderboard:', err.message);
            return { supported: false, entries: [], error: err.message };
        }
    }

    async getLeaderboardEntry(name, steamId) {
        if (!ipcRenderer || !this.isOnline) {
            return { supported: false, entry: null };
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.GET_LEADERBOARD_ENTRY, { leaderboardName: name, steamId });
        } catch (err) {
            console.warn('[SteamService] Failed to get leaderboard entry:', err.message);
            throw err;
        }
    }

    // ============================================================
    // Steam Cloud (Remote Storage) API
    // ============================================================

    async cloudWrite(filename, data, options = {}) {
        if (!filename) {
            return { supported: false, success: false, error: 'Missing filename' };
        }
        const payload = {
            filename,
            data,
            ...options,
        };

        if (!ipcRenderer || !this.isOnline) {
            const queued = options.queueIfOffline !== false;
            if (queued) this.queueAction('cloudWrite', payload);
            return { supported: false, success: false, queued };
        }

        this._retireCloudReplay(filename);
        return this._writeCloudFile(filename, data);
    }

    async _writeCloudFile(filename, data) {
        if (!ipcRenderer || !this.isOnline) return { supported: false, success: false };
        try {
            const result = await ipcRenderer.invoke(STEAM_IPC.CLOUD_WRITE, filename, data);
            if (typeof result === 'boolean') return { supported: true, success: result };
            return result || { supported: false, success: false };
        } catch (err) {
            console.warn('[SteamService] Failed to write cloud file:', err.message);
            return { supported: false, success: false, error: err.message };
        }
    }

    async cloudRead(filename) {
        if (!ipcRenderer || !this.isOnline) {
            return { supported: false, data: null };
        }

        try {
            const result = await ipcRenderer.invoke(STEAM_IPC.CLOUD_READ, filename);
            if (typeof result === 'string') return { supported: true, success: true, data: result };
            // A boot stub / older raw null response is not proof of a missing
            // file; the native handler explicitly identifies safe absence.
            return result || { supported: false, success: false, data: null };
        } catch (err) {
            console.warn('[SteamService] Failed to read cloud file:', err.message);
            return { supported: false, data: null, error: err.message };
        }
    }

    async cloudDelete(filename) {
        if (!filename) {
            return { supported: false, success: false, error: 'Missing filename' };
        }

        if (!ipcRenderer || !this.isOnline) {
            this.queueAction('cloudDelete', { filename });
            return { queued: true };
        }

        this._retireCloudReplay(filename);
        return this._deleteCloudFile(filename);
    }

    async _deleteCloudFile(filename) {
        if (!ipcRenderer || !this.isOnline) return { supported: false, success: false };
        try {
            const result = await ipcRenderer.invoke(STEAM_IPC.CLOUD_DELETE, filename);
            return { supported: typeof result === 'boolean', success: result === true };
        } catch (err) {
            console.warn('[SteamService] Failed to delete cloud file:', err.message);
            return { supported: false, success: false, error: err.message };
        }
    }

    async cloudExists(filename) {
        if (!ipcRenderer || !this.isOnline) {
            return { supported: false, exists: false };
        }

        try {
            const result = await ipcRenderer.invoke(STEAM_IPC.CLOUD_EXISTS, filename);
            return { supported: typeof result === 'boolean', exists: result === true };
        } catch (err) {
            console.warn('[SteamService] Failed to check cloud file:', err.message);
            return { supported: false, exists: false, error: err.message };
        }
    }

    async cloudGetQuota() {
        if (!ipcRenderer || !this.isOnline) {
            return { supported: false };
        }

        try {
            return await ipcRenderer.invoke(STEAM_IPC.CLOUD_GET_QUOTA);
        } catch (err) {
            console.warn('[SteamService] Failed to get cloud quota:', err.message);
            return { supported: false, error: err.message };
        }
    }

    async cloudGetTimestamp(filename) {
        if (!ipcRenderer || !this.isOnline) {
            return { supported: false, timestamp: null };
        }

        try {
            const timestamp = await ipcRenderer.invoke(STEAM_IPC.CLOUD_GET_TIMESTAMP, filename);
            return { supported: Number.isFinite(timestamp), timestamp: Number.isFinite(timestamp) ? timestamp : null };
        } catch (err) {
            console.warn('[SteamService] Failed to get cloud timestamp:', err.message);
            return { supported: false, timestamp: null, error: err.message };
        }
    }
}

// Export singleton instance getter and class
export { SteamService };
export default SteamService.getInstance();
